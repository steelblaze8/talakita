/**
 * Products per business (specs/v4 F2-08, F2-09, F2-11, F1-07): the product
 * form's "Sold at …?" with a price for each business, and the business settings.
 * Seeded with the owner's real menus.
 */
import { REAL_MENU } from '../../data/businesses.ts';
import { expect, test } from '../../fixtures/index.ts';

test.describe('products per business', () => {
  test('[F2-08] a product added for both businesses shows on each at its own price', { tag: '@regression' }, async ({ seedApp, app }) => {
    await seedApp({ products: REAL_MENU, business: 'grumpys' });
    await app.products.open();
    await app.products.addProductButton.click();
    const form = app.products.productForm;
    await form.fill({ name: 'Iced Tea', category: 'Others' });
    await form.icon.fill('🧊');
    await form.soldAt('Food Stall').check();
    await form.priceAt("Grumpy's").fill('45');
    await form.priceAt('Food Stall').fill('50');
    await form.submit();
    await expect(app.products.productRow('Iced Tea')).toContainText("Grumpy's ₱45.00 · Food Stall ₱50.00");

    await app.order.open();
    await expect(app.order.productTile('Iced Tea')).toHaveAccessibleName('Iced Tea, ₱45.00');
    await expect(app.order.productTile('Iced Tea')).toContainText('🧊');
    await app.order.business.switchTo('Food Stall');
    await expect(app.order.productTile('Iced Tea')).toHaveAccessibleName('Iced Tea, ₱50.00');
  });

  test('[F2-09][F2-08] the add form opens with the current business ticked; at least one business is required', { tag: '@regression' }, async ({ seedApp, app }) => {
    await seedApp({ products: REAL_MENU, business: 'stall' });
    await app.products.open();
    await app.products.addProductButton.click();
    const form = app.products.productForm;
    await expect(form.soldAt('Food Stall')).toBeChecked();
    await expect(form.soldAt("Grumpy's")).not.toBeChecked();
    await expect(form.priceAt("Grumpy's")).toHaveCount(0);

    await form.fill({ name: 'Turon', category: 'Snacks' });
    await form.soldAt('Food Stall').uncheck();
    await form.submit();
    await expect(form.error).toHaveText('Tick at least one business that sells it.');
    await form.soldAt('Food Stall').check();
    await form.submit();
    await expect(form.error).toHaveText('Enter the price at Food Stall, like 120 or 35.50.');
    await form.priceAt('Food Stall').fill('25');
    await form.submit();
    await app.order.open();
    await expect(app.order.categoryTabs).toHaveText(['All', 'Drinks', 'Food', 'Snacks']); // a new category joins the end
  });

  test('[F2-11] unticking a business in the editor hides the product there only', { tag: '@regression' }, async ({ seedApp, app }) => {
    await seedApp({ products: REAL_MENU, business: 'grumpys' });
    await app.products.open();
    await app.products.addProduct({ name: 'Bottled Water', price: '20', category: 'Others' });
    await app.products.edit('Bottled Water');
    const editor = app.editor('Bottled Water');
    await editor.soldAt('Food Stall').check();
    await editor.priceAt('Food Stall').fill('25');
    await editor.save();
    await expect(app.products.productRow('Bottled Water')).toContainText("Grumpy's ₱20.00 · Food Stall ₱25.00");

    await app.products.edit('Bottled Water');
    await editor.soldAt("Grumpy's").uncheck();
    await editor.save();
    await expect(app.products.productRow('Bottled Water')).toContainText('₱25.00');
    await app.order.open();
    await expect(app.order.productTile('Bottled Water')).toHaveCount(0);
    await app.order.business.switchTo('Food Stall');
    await expect(app.order.productTile('Bottled Water')).toHaveAccessibleName('Bottled Water, ₱25.00');
  });
});

test('[F1-07] a business’s label and colour can be changed in Settings', { tag: '@regression' }, async ({ seedApp, app }) => {
  await seedApp({ products: REAL_MENU, business: 'grumpys' });
  await app.settings.open();
  await app.settings.renameBusiness('Food Stall', { label: 'Stall', color: '#1d4ed8' });
  await expect(app.settings.businessForm('Stall')).toBeVisible();
  await app.order.open();
  await expect(app.order.business.option('Stall')).toBeVisible();
  await expect(app.order.business.option('Stall')).toHaveCSS('color', 'rgb(29, 78, 216)');
});
