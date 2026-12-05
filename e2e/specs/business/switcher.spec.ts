/**
 * Business context (specs/v4 F1): the switcher, swapping menus, reopening on
 * the last business, the cart guard, and the business on saved orders.
 * Seeded with the owner's real menus.
 */
import { REAL_MENU } from '../../data/businesses.ts';
import { expect, test } from '../../fixtures/index.ts';

const GRUMPYS = 'rgb(180, 83, 9)'; // #B45309
const STALL = 'rgb(15, 118, 110)'; // #0F766E

test.describe('business switcher', () => {
  test('[F1-01][F1-02] both businesses are on the switcher; the active one is filled with its colour', { tag: '@smoke' }, async ({ seedApp, orderPage: order }) => {
    await seedApp({ products: REAL_MENU, business: 'grumpys' });
    await expect(order.business.options).toHaveText(["Grumpy's", 'Food Stall']);
    await expect(order.business.active).toHaveText("Grumpy's");
    await expect(order.business.option("Grumpy's")).toHaveCSS('background-color', GRUMPYS);
    await expect(order.business.option('Food Stall')).toHaveCSS('color', STALL);
    await expect(order.business.option('Food Stall')).not.toHaveCSS('background-color', STALL);
  });

  test('[F1-03] switching business swaps the menu, prices and categories at once', { tag: '@regression' }, async ({ seedApp, orderPage: order, page }) => {
    await seedApp({ products: REAL_MENU, business: 'grumpys' });
    await expect(order.categoryTabs).toHaveText(['All', 'Breakfast', 'Classic Coffee', 'Coffee Pro', 'Milk Tea', 'Non Coffee', 'Others']);
    await expect(order.productTile('Beef Tapa')).toContainText('₱109.00');

    const before = page.url();
    await order.business.switchTo('Food Stall');
    await expect(order.business.active).toHaveText('Food Stall');
    await expect(order.business.option('Food Stall')).toHaveCSS('background-color', STALL);
    await expect(order.productTile('Piña Colada')).toContainText('₱130.00');
    await expect(order.productTile('Beef Tapa')).toHaveCount(0);
    await expect(order.categoryTabs).toHaveText(['All', 'Drinks', 'Food']);
    expect(page.url()).toBe(before); // no reload or navigation
  });

  test('[F1-04] the app reopens on the last used business', { tag: '@regression' }, async ({ seedApp, orderPage: order, page }) => {
    await seedApp({ products: REAL_MENU, business: 'grumpys' });
    await order.business.switchTo('Food Stall');
    await expect(order.business.active).toHaveText('Food Stall');
    await page.reload();
    await expect(order.business.active).toHaveText('Food Stall');
    await expect(order.productTile('Piña Colada')).toBeVisible();
  });

  test('[F1-05] switching with items in the cart asks first; Keep cart stays, Clear & switch empties it', { tag: '@smoke' }, async ({ seedApp, orderPage: order }) => {
    await seedApp({ products: REAL_MENU, business: 'grumpys' });
    await order.tapProduct('Beef Tapa', 2);
    await expect(order.cart.checkoutButton).toContainText('2 items');

    await order.business.switchTo('Food Stall');
    await expect(order.business.confirm).toBeVisible();
    await expect(order.business.confirm).toContainText('Clear cart and switch to Food Stall?');
    await order.business.keepCartButton.click();
    await expect(order.business.confirm).toHaveCount(0);
    await expect(order.business.active).toHaveText("Grumpy's");
    await expect(order.cart.checkoutButton).toContainText('2 items');

    await order.business.switchTo('Food Stall');
    await order.business.clearAndSwitchButton.click();
    await expect(order.business.active).toHaveText('Food Stall');
    await expect(order.cart.emptyHint).toBeVisible();
  });
});

test('[F1-06] a sale belongs to the business it was made at; the slip and history show it in its colour', { tag: '@regression' }, async ({ seedApp, app }) => {
  await seedApp({ products: REAL_MENU, business: 'grumpys' });
  await app.recordSale(['Beef Tapa']);
  await app.order.business.switchTo('Food Stall');
  await app.recordSale(['Piña Colada'], { stayOnSlip: true });
  await expect(app.slip.businessTag).toHaveText('Food Stall');
  await expect(app.slip.businessTag).toHaveCSS('background-color', STALL);
  await expect(app.slip.amountDue).toHaveText('₱130.00');

  await app.history.open();
  const [newest, older] = [app.history.latestOrders.nth(0), app.history.latestOrders.nth(1)];
  await expect(app.history.businessOf(newest)).toHaveText('Food Stall');
  await expect(app.history.businessOf(older)).toHaveText("Grumpy's");
  await expect(app.history.businessOf(older)).toHaveCSS('background-color', GRUMPYS);
});
