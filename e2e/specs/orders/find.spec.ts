/** Finding orders in History and products in Products (specs/v4 F13), and the empty screens (F14-09). */
import { REAL_MENU } from '../../data/businesses.ts';
import type { OrderSpec } from '../../data/builders.ts';
import { expect, test, type ProductByName } from '../../fixtures/index.ts';
import { manilaTime } from '../../utils/manila.ts';

const NOW = manilaTime('2026-12-05', '12:00');
const ago = (days: number) => new Date(NOW.getTime() - days * 86_400_000);
const orders = (p: ProductByName): OrderSpec[] => [
  { lines: [{ product: p('Piña Colada') }], at: ago(60) },
  { lines: [{ product: p('Beef Tapa') }], customer: 'Ate Joy', payLater: true, at: ago(2) },
  { lines: [{ product: p('Pork Tocino') }], paymentMethod: 'gcash', at: ago(1) },
  { lines: [{ product: p('Hibiscus') }], voidReason: 'Mistake', at: ago(0) },
];

test.beforeEach(async ({ manilaClock }) => {
  await manilaClock(NOW);
});

test('[F13-01][F13-02][F13-03] History finds orders by text or amount, filters them, and looks back 90 days while doing so', { tag: '@regression' }, async ({ seedApp, app }) => {
  await seedApp({ products: REAL_MENU, business: 'grumpys', orders });
  const history = app.history;
  await history.open();
  await expect(history.allOrders).toHaveCount(3);

  await history.search('pina');
  await expect(history.allOrders).toHaveCount(1);
  await expect(history.allOrders.first()).toContainText('Piña Colada');
  await history.search('ate joy');
  await expect(history.allOrders).toContainText(['Beef Tapa']);
  await history.search('89');
  await expect(history.allOrders).toContainText(['Pork Tocino']);
  await history.search('lomi');
  await expect(history.nothingFound(90)).toBeVisible();
  await history.showMoreDays();
  await expect(history.nothingFound(97)).toBeVisible();

  await history.search('');
  await history.toggleFilter('Unpaid');
  await expect(history.allOrders).toContainText(['Beef Tapa']);
  await history.toggleFilter('GCash/Maya');
  await expect(history.allOrders).toContainText(['Pork Tocino']);
  await history.toggleFilter('Voided');
  await expect(history.allOrders).toContainText(['Hibiscus']);
  await history.toggleFilter("Grumpy's");
  await expect(history.nothingFound(97)).toBeVisible();
});

test('[F13-04] Products searches and filters by business, hiding empty categories', { tag: '@regression' }, async ({ seedApp, productsPage: products }) => {
  await seedApp({ products: REAL_MENU, business: 'grumpys' });
  await products.open();
  await products.search('tapa');
  await expect(products.editButtons).toHaveCount(1);
  await expect(products.productRow('Beef Tapa')).toBeVisible();
  await expect(products.category('Breakfast')).toBeVisible();
  await expect(products.category('Drinks')).toHaveCount(0);
  await products.filterBy('Food Stall');
  await expect(products.noMatches).toBeVisible();
  await products.search('');
  await expect(products.editButtons).toHaveCount(5);
});

test('[F14-09] empty Unpaid and History explain themselves and lead to the order screen', { tag: '@regression' }, async ({ seededMenu: order, app, page }) => {
  await app.unpaid.open();
  await expect(app.unpaid.emptyHint).toBeVisible();
  await app.unpaid.takeOrderLink.click();
  await expect(order.customItemButton).toBeVisible();
  await app.history.open();
  await expect(app.history.emptyHint).toBeVisible();
  await expect(page).toHaveNoBannedWords();
  await app.history.takeOrderLink.click();
  await expect(order.customItemButton).toBeVisible();
});
