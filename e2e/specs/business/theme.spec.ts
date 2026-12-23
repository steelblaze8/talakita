/** The business's colour as the app's main colour, and the order screen's look (specs/v4 F14). */
import { REAL_MENU } from '../../data/businesses.ts';
import { expect, test } from '../../fixtures/index.ts';

const BLACK = 'rgb(17, 17, 17)';
const TEAL = 'rgb(15, 118, 110)';

test('[F14-01][F14-02] the app is black for Grumpy’s and changes with the business', { tag: '@regression' }, async ({ seedApp, orderPage: order }) => {
  await seedApp({ products: REAL_MENU, business: 'grumpys' });
  await expect(order.categoryTabs.first()).toHaveCSS('background-color', BLACK);
  await expect(order.nav.tab('Order')).toHaveCSS('color', BLACK);
  await order.business.switchTo('Food Stall');
  await expect(order.categoryTabs.first()).toHaveCSS('background-color', TEAL);
  await order.tapProduct('Piña Colada');
  await expect(order.cart.reviewButton).toHaveCSS('background-color', TEAL);
});

test('[F14-04][F14-05][F14-06][F14-07] one business name, date beside search, icons on every tab, category stripes, whole-peso prices', { tag: '@regression' }, async ({ seedApp, orderPage: order }) => {
  await seedApp({ products: REAL_MENU, business: 'grumpys' });
  const date = await order.today.boundingBox();
  const search = await order.searchBox.boundingBox();
  expect(date!.y).toBeGreaterThan(search!.y);
  expect(date!.y + date!.height).toBeLessThan(search!.y + search!.height);
  expect((await order.heading.boundingBox())!.width).toBeLessThanOrEqual(1); // for screen readers only
  for (const tab of ['Order', 'Unpaid', 'History', 'Reports', 'Products', 'Settings'] as const) await expect(order.nav.icon(tab)).toBeVisible();
  await expect(order.productTile('Beef Tapa')).toHaveCSS('border-left-color', 'rgb(37, 125, 224)');
  await expect(order.productTile('Spanish Latte')).toHaveCSS('border-left-color', 'rgb(244, 114, 48)');
  await expect(order.productTile('Beef Tapa')).toHaveAccessibleName('Beef Tapa, ₱109');
});
