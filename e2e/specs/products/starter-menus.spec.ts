/** Starter menus, Check price, Add from template, CSV import, custom menu file (HANDOFF_v2 §3.6). */
import { expect, test } from '../../fixtures/index.ts';
import { CheckPriceBadge } from '../../components/CheckPriceBadge.ts';
import { fromTemplate } from '../../data/builders.ts';
import { CSV_WITHOUT_HEADER, MENU_CSV } from '../../data/files.ts';
import { MILKTEA_SETUP, MILKTEA_SHOP } from '../../data/templates.ts';
import { captureFile } from '../../utils/files.ts';

test.describe('starter menus', () => {
  test('a template saves only the ticked items, an edited price has no badge, and "Price is correct" clears one', { tag: '@regression' }, async ({ app, page }) => {
    const setup = app.onboarding;
    await setup.answerUntilProducts({ business: 'Tea Corner' });
    await expect(setup.heading('Choose a starter menu')).toBeVisible();
    await expect(page).toHaveNoBannedWords();
    await setup.templates.open('Milktea shop');
    await expect(setup.templates.row('Classic Milktea')).toContainText('Flavor: Okinawa, Wintermelon');
    await setup.templates.untick(...MILKTEA_SETUP.untick);
    await setup.templates.setPrice('Fries', '65');
    await setup.templates.submit('Use this menu', 4);

    await expect(setup.productsAddedItems).toHaveCount(4);
    await expect(setup.productsAdded).not.toContainText('Yakult');
    await expect(setup.productsAdded).not.toContainText('Siomai');
    await expect(CheckPriceBadge.in(setup.addedItem('Fries'))).toHaveCount(0);
    await expect(CheckPriceBadge.in(setup.addedItem('Classic Milktea'))).toBeVisible();
    await setup.finish();
    await expect(app.order.heading).toHaveText('Tea Corner');

    // Order grid: unconfirmed prices get a subtle dot.
    await expect(app.order.categoryTabs).toHaveText(['All', 'Milktea', 'Fruit Tea', 'Snacks']);
    await app.order.chooseCategory('Milktea'); // v4 (F2-05): the All tab comes first and shows every product
    await expect(app.order.priceDots).toHaveCount(2); // Classic + Cream Cheese Milktea on this tab

    const products = app.products;
    await products.open();
    await expect(products.pricesToCheck).toContainText('3 prices to check');
    await expect(products.productRow('Fries')).not.toContainText(CheckPriceBadge.TEXT);
    await expect(products.productRow('Fruit Tea')).toContainText(CheckPriceBadge.TEXT);

    await products.edit('Fruit Tea');
    await app.editor('Fruit Tea').confirmPrice();
    await app.editor('Fruit Tea').cancel();
    await expect(products.pricesToCheck).toContainText('2 prices to check');
    await expect(products.productRow('Fruit Tea')).not.toContainText(CheckPriceBadge.TEXT);

    // Editing the price also clears it.
    await products.edit('Classic Milktea');
    await app.editor('Classic Milktea').setPrice('95');
    await app.editor('Classic Milktea').save();
    await expect(products.pricesToCheck).toContainText('1 price to check');
    await expect(page).toHaveNoBannedWords();
  });

  test('Add from template never duplicates: items already on the phone show "Already added"', { tag: '@regression' }, async ({ seedApp, app }) => {
    await seedApp({ products: fromTemplate(MILKTEA_SHOP, MILKTEA_SETUP) });
    const products = app.products;
    await products.open();
    await products.openTemplate('Milktea shop');
    await expect(products.templates.row('Classic Milktea')).toContainText('Already added');
    await expect(products.templates.checkbox('Classic Milktea')).toBeDisabled();
    await products.templates.submit('Add selected', 2); // Yakult + Siomai
    await expect(products.message('2 products added from Milktea shop.')).toBeVisible();

    await products.openTemplate('Milktea shop');
    await expect(products.templates.submitButton('Add selected', 0)).toBeDisabled();
    await products.templates.back();
    await products.closeForm();
    await expect(products.productRow('Classic Milktea')).toHaveCount(1);
    await expect(products.editButtons).toHaveCount(6);
  });

  test('Start blank still works, and Carinderia is offered', { tag: '@regression' }, async ({ app }) => {
    await app.onboarding.answerUntilProducts();
    await expect(app.onboarding.templates.card('Carinderia')).toBeVisible();
    await app.onboarding.startBlank();
    await app.onboarding.addProduct({ name: 'Lugaw', price: '30', category: 'Meals' });
    await app.onboarding.finish();
    await app.products.open();
    await expect(app.products.productRow('Lugaw')).not.toContainText(CheckPriceBadge.TEXT);
    await expect(app.products.pricesToCheck).toHaveCount(0);
  });
});

test.describe('CSV menu import', () => {
  test('the preview shows the bad row; valid rows are saved; duplicates are skipped or price-updated', { tag: '@regression' }, async ({ seedApp, app, page }) => {
    await seedApp({ menu: [{ name: 'Adobo', price: 90, category: 'Meals' }] });
    const products = app.products;
    await products.open();
    await products.chooseCsv(MENU_CSV);

    await expect(products.csvPreviewRows).toHaveCount(5);
    await expect(products.csvRow('Tea')).toContainText('Invalid price "abc"');
    await expect(products.csvRow('adobo')).toContainText('Already on menu');
    await expect(products.csvStatus).toHaveText('2 new, 1 already on the menu, 1 with errors (not imported).');
    await expect(page).toHaveNoBannedWords();

    await products.importCsv(3, { updatePrices: true });
    await expect(products.message('Imported: 2 added, 1 updated.')).toBeVisible();
    await expect(products.productRow('Adobo')).toContainText('₱95.00');
    await expect(products.productRow('Sinigang, pork')).toContainText('₱110.00');
    await expect(products.productRow('Party tray')).toContainText('₱1,089.00');
    await expect(products.productRow('Tea')).toHaveCount(0);
  });

  test('a file without the right header explains itself', { tag: '@regression' }, async ({ seedApp, app }) => {
    await seedApp({ menu: [] });
    await app.products.open();
    await app.products.chooseCsv(CSV_WITHOUT_HEADER);
    await expect(app.products.error).toContainText('The first line must name the columns: name, category, price');
  });
});

test('a menu prepared on the owner’s phone imports on a new phone with no badges and its options', { tag: '@regression' }, async ({ phoneA: owner, phoneB: seller, seedOn }) => {
  await seedOn(owner, { products: fromTemplate(MILKTEA_SHOP, MILKTEA_SETUP) });
  await owner.products.open();
  const file = await captureFile(owner.page, owner.browserName, () => owner.products.shareMenu());

  await seller.onboarding.answerUntilProducts({ business: 'Sari Tea' });
  await seller.onboarding.importMenu(file);
  await expect(seller.onboarding.notice('Menu imported: 4 new, 0 updated.')).toBeVisible();
  await expect(seller.onboarding.productsAdded).not.toContainText(CheckPriceBadge.TEXT);
  await seller.onboarding.finish();
  await seller.products.open();
  await expect(seller.products.pricesToCheck).toHaveCount(0);
  // Option groups came along.
  await seller.order.open();
  await seller.order.tapProduct('Classic Milktea');
  await expect(seller.order.optionSheet.option('Okinawa')).toBeVisible();
});
