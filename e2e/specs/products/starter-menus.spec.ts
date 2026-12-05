/** Starter menus, Check price, Add from template, CSV import, custom menu file (HANDOFF_v2 §3.6). */
import { expect, test } from '../../fixtures/index.ts';
import { CheckPriceBadge } from '../../components/CheckPriceBadge.ts';
import { fromTemplate } from '../../data/builders.ts';
import { CSV_WITHOUT_HEADER, MENU_CSV } from '../../data/files.ts';
import { MILKTEA_SETUP, MILKTEA_SHOP } from '../../data/templates.ts';
import { captureFile } from '../../utils/files.ts';

test.describe('starter menus', () => {
  // Setup no longer offers templates (specs/v4 v4.2): the template's products are seeded as "Use this menu" saved them.
  test('template products: an edited price has no badge, unconfirmed ones show a dot, and "Price is correct" clears one', { tag: '@regression' }, async ({ seedApp, app, page }) => {
    await seedApp({ settings: { businessName: 'Tea Corner' }, products: fromTemplate(MILKTEA_SHOP, MILKTEA_SETUP) });
    await expect(app.order.heading).toHaveText('Tea Corner');
    await expect(page).toHaveNoBannedWords();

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
});

test.describe('CSV menu import', () => {
  test('[F7-03] in Settings → Advanced: the preview shows the bad row; valid rows are saved; duplicates are skipped or price-updated', { tag: '@regression' }, async ({ seedApp, app, page }) => {
    await seedApp({ menu: [{ name: 'Adobo', price: 90, category: 'Meals' }] });
    const csv = app.settings.csvImport;
    await app.settings.open();
    await csv.choose(MENU_CSV);

    await expect(csv.previewRows).toHaveCount(5);
    await expect(csv.row('Tea')).toContainText('Invalid price "abc"');
    await expect(csv.row('adobo')).toContainText('Already on menu');
    await expect(csv.status).toHaveText('2 new, 1 already on the menu, 1 with errors (not imported).');
    await expect(page).toHaveNoBannedWords();

    await csv.import(3, { updatePrices: true });
    await expect(csv.message('Imported: 2 added, 1 updated.')).toBeVisible();
    const products = app.products;
    await products.open();
    await expect(products.productRow('Adobo')).toContainText('₱95.00');
    await expect(products.productRow('Sinigang, pork')).toContainText('₱110.00');
    await expect(products.productRow('Party tray')).toContainText('₱1,089.00');
    await expect(products.productRow('Tea')).toHaveCount(0);
  });

  test('a file without the right header explains itself', { tag: '@regression' }, async ({ seedApp, app }) => {
    await seedApp({ menu: [] });
    await app.settings.open();
    await app.settings.csvImport.choose(CSV_WITHOUT_HEADER);
    await expect(app.settings.csvImport.error).toContainText('The first line must name the columns: name, category, price');
  });
});

test('a menu prepared on the owner’s phone imports on a new phone with no badges and its options', { tag: '@regression' }, async ({ phoneA: owner, phoneB: seller, seedOn }) => {
  await seedOn(owner, { products: fromTemplate(MILKTEA_SHOP, MILKTEA_SETUP) });
  await owner.products.open();
  const file = await captureFile(owner.page, owner.browserName, () => owner.products.shareMenu());

  await seller.shell.open(); // first launch: both real menus, straight to the order screen (specs/v4 F7-01)
  await seller.products.open();
  await seller.products.importMenu(file);
  await expect(seller.products.message('Menu imported: 4 new, 0 updated.')).toBeVisible();
  await expect(seller.products.pricesToCheck).toHaveCount(0);
  // Option groups came along.
  await seller.order.open();
  await seller.order.business.switchTo('Food Stall'); // the imported menu is the stall's
  await seller.order.tapProduct('Classic Milktea');
  await expect(seller.order.optionSheet.option('Okinawa')).toBeVisible();
});
