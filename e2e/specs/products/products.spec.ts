/** Products tab (HANDOFF §6.5): add, edit, hide, reorder, option groups, menu sharing. */
import { expect, test } from '../../fixtures/index.ts';
import { MILKTEA, MENU } from '../../data/builders.ts';
import { EMPTY_JSON } from '../../data/files.ts';
import { captureFile } from '../../utils/files.ts';

test.describe('products screen', () => {
  test.beforeEach(async ({ seedApp, productsPage }) => {
    await seedApp();
    await productsPage.open();
  });

  test('a product added on the products screen shows in its category', { tag: '@regression' }, async ({ productsPage: products }) => {
    await products.addProduct({ name: 'Extra rice', price: '15', category: 'Add-ons' });
    await products.closeForm();
    await expect(products.category('Add-ons')).toContainText('Extra rice');
    await expect(products.summary).toContainText('4 on the order screen');
  });

  test('editing changes the price and name', { tag: '@regression' }, async ({ productsPage: products, app }) => {
    await products.edit('Pancit');
    const editor = app.editor('Pancit');
    await editor.rename('Pancit Canton');
    await editor.setPrice('130');
    await editor.save();
    await expect(products.rowsIn('Meals').first()).toHaveText(/Pancit Canton\s*₱130\.00/);
  });

  test('hidden products stay listed, marked Hidden, and can be shown again', { tag: '@regression' }, async ({ productsPage: products, app }) => {
    await products.edit('Lomi');
    await app.editor('Lomi').hide();
    await app.editor('Lomi').cancel();
    await expect(products.summary).toContainText('2 on the order screen, 1 hidden');
    await expect(products.rowsIn('Meals').nth(1)).toContainText('Hidden');

    await products.edit('Lomi');
    await app.editor('Lomi').show();
    await expect(products.summary).toContainText('3 on the order screen');
  });

  test('products can be reordered within a category, and the order is kept', { tag: '@regression' }, async ({ productsPage: products, app, page }) => {
    await products.edit('Pancit');
    await expect(app.editor('Pancit').moveUpButton).toBeDisabled();
    await app.editor('Pancit').moveDown();
    await app.editor('Pancit').cancel();
    await expect(products.rowsIn('Meals')).toHaveText([/Lomi/, /Pancit/]);
    await page.reload();
    await expect(products.rowsIn('Meals')).toHaveText([/Lomi/, /Pancit/]);
  });

  test('the products screen has no banned words', { tag: '@regression' }, async ({ productsPage: products, page }) => {
    await products.edit('Pancit');
    await expect(page).toHaveNoBannedWords();
  });
});

test('option groups built in the editor show the price range and work on the order screen', { tag: '@regression' }, async ({ seedApp, app }) => {
  await seedApp({ menu: [{ name: 'Milktea', price: 89, category: 'Meals' }] });
  await app.products.open();
  await app.products.edit('Milktea');
  const editor = app.editor('Milktea');
  for (const g of MILKTEA.optionGroups ?? []) await editor.addOptionGroup(g);
  await expect(editor.priceRange).toHaveText('Price: ₱89.00 – ₱129.00');
  await editor.saveOptions();

  await app.order.open();
  await expect(app.order.productTile('Milktea')).toContainText('from ₱89.00');
  await app.order.tapProduct('Milktea');
  await app.order.optionSheet.add(['Okinawa', '700ml', 'Pearls']);
  await expect(app.order.cart.reviewButton).toContainText('1 item · ₱119.00');
});

test('the menu moves from the main phone to a second phone during setup, then a price update follows', { tag: '@regression' }, async ({ phoneA: main, phoneB: second, seedOn }) => {
  await seedOn(main, { settings: { staffName: 'Main phone' }, menu: MENU });
  await main.products.open();
  const shareMenu = () => captureFile(main.page, main.browserName, () => main.products.shareMenu());
  const menuFile = await shareMenu();
  expect(menuFile.name).toMatch(/^talakita-menu-main-phone-\d{8}-\d{4}\.json$/);
  await expect(main.products.message(main.browserName === 'webkit' ? 'Menu file: Shared.' : 'Menu file: Saved to your Downloads.')).toBeVisible();

  await second.onboarding.answerUntilMenuQuestion({ staff: "Ben's phone", mainPhone: false });
  await second.onboarding.importMenu(menuFile);
  await expect(second.onboarding.notice('Menu imported: 3 new, 0 updated.')).toBeVisible();
  await second.onboarding.finish();
  // Setup opens on Grumpy's, seeded with its menu (v4.2); the imported menu is the Food Stall's.
  await second.order.business.switchTo('Food Stall');
  // v4 (F2-05): the Food Stall lists its seed categories first (Drinks, Food), then others in menu order (Meals).
  await expect(second.order.categoryTabs).toHaveText(['All', 'Drinks', 'Food', 'Meals']);

  // The main phone changes a price and shares again; the second phone picks it up.
  await main.products.edit('Pancit');
  await main.editor('Pancit').setPrice('125');
  await main.editor('Pancit').save();
  const menuFile2 = await shareMenu();

  await second.products.open();
  await second.products.importMenu(menuFile2);
  await expect(second.products.message('Menu imported: 0 new, 1 updated.')).toBeVisible();
  await expect(second.products.rowsIn('Meals').first()).toHaveText(/Pancit\s*₱125\.00/);

  // A file that isn't from TalaKita explains the problem.
  await second.products.importMenu(EMPTY_JSON);
  await expect(second.products.message('This file is not a TalaKita backup.')).toBeVisible();
});
