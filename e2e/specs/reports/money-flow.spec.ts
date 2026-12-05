/**
 * Sold, Collected, Unpaid now; combined tax; a close per business (specs/v4
 * F5-01..06). Real menus; the clock is fixed at noon in Manila.
 */
import { REAL_MENU } from '../../data/businesses.ts';
import { aDayClose, type OrderSpec } from '../../data/builders.ts';
import { expect, test, type ProductByName } from '../../fixtures/index.ts';
import { manilaTime } from '../../utils/manila.ts';

const NOW = manilaTime('2026-12-05', '12:00');
const ago = (hours: number) => new Date(NOW.getTime() - hours * 3_600_000);

/**
 * Grumpy's today: paid ₱218 + ₱79, Ate Joy owes ₱89, and Kuya Ben's ₱69 from yesterday (paid in the test).
 * Food Stall today: ₱130 paid.
 */
const day = (p: ProductByName): OrderSpec[] => [
  { lines: [{ product: p('Luncheon Meat') }], customer: 'Kuya Ben', payLater: true, at: ago(24) },
  { lines: [{ product: p('Beef Tapa'), qty: 2 }], at: ago(3) },
  { lines: [{ product: p('Chicken Tocino') }], at: ago(2) },
  { lines: [{ product: p('Pork Tocino') }], customer: 'Ate Joy', payLater: true, at: ago(1) },
  { lines: [{ product: p('Piña Colada') }], at: ago(1) },
];

test.beforeEach(async ({ manilaClock }) => {
  await manilaClock(NOW);
});

/** Kuya Ben pays yesterday's ₱69 today, from the Unpaid tab. */
async function kuyaBenPays(app: import('../../pages/App.ts').App): Promise<void> {
  await app.unpaid.open();
  await app.unpaid.openOrder('Kuya Ben');
  await app.slip.markPaid('Exact');
  await expect(app.slip.status).toHaveText('PAID');
}

test('[F5-01][F5-02] Sold, Collected and Unpaid now, per business plus All, and the business filter', { tag: '@smoke' }, async ({ seedApp, app }) => {
  await seedApp({ products: REAL_MENU, business: 'grumpys', orders: day });
  await kuyaBenPays(app);
  const reports = app.reports;
  await reports.open();

  await expect(reports.businessFilter('All')).toHaveAttribute('aria-pressed', 'true');
  await expect(reports.netSales).toHaveText('₱516.00');
  await expect(reports.collected).toHaveText('₱496.00');
  await expect(reports.unpaidNow).toHaveText('₱89.00');
  await expect(reports.businessRow("Grumpy's")).toHaveText("Grumpy's₱386.00₱366.00₱89.00");
  await expect(reports.businessRow('Food Stall')).toHaveText('Food Stall₱130.00₱130.00₱0.00');
  await expect(reports.businessRow('All')).toHaveText('All₱516.00₱496.00₱89.00');

  await reports.filterBy("Grumpy's");
  await expect(reports.netSales).toHaveText('₱386.00');
  await expect(reports.collected).toHaveText('₱366.00');
  await expect(reports.unpaidNow).toHaveText('₱89.00');
  await expect(reports.byBusiness).toHaveCount(0);

  await reports.filterBy('Food Stall');
  await expect(reports.netSales).toHaveText('₱130.00');
  await expect(reports.unpaidNow).toHaveText('₱0.00');
});

test('[F5-03] the quarterly tax estimate combines both businesses and counts unpaid sales when sold', { tag: '@regression' }, async ({ seedApp, app }) => {
  await seedApp({ products: REAL_MENU, business: 'grumpys', settings: { taxRegime: 'percentage3', taxBase: 'gross' }, orders: day });
  await app.reports.open();
  await app.reports.showQuarter();
  // ₱69 + ₱218 + ₱79 + ₱89 (unpaid) + ₱130 = ₱585.00 sold this quarter → 3% = ₱17.55
  await expect(app.reports.taxEstimateAmount).toHaveText('₱17.55');
  await app.reports.filterBy('Food Stall');
  await expect(app.reports.taxEstimateAmount).toHaveText('₱17.55');
  await expect(app.reports.taxEstimate).toContainText('Both businesses');
});

test('[F5-04][F5-05] each business closes its own cash box on what it collected; unpaid is shown, not short', { tag: '@smoke' }, async ({ seedApp, app }) => {
  await seedApp({ products: REAL_MENU, business: 'grumpys', orders: day });
  await kuyaBenPays(app);
  await app.openCloseDay();
  const close = app.dayClose;

  await expect(close.cashBox("Grumpy's")).toHaveAttribute('aria-pressed', 'true');
  await expect(close.expectedSales).toHaveText('₱366.00'); // collected today, incl. Kuya Ben's ₱69 from yesterday; not Ate Joy's ₱89
  await expect(close.unpaidOwed).toHaveText('1 unpaid order · ₱89.00 still owed');
  await close.closeWithTotal('866', '500');
  await expect(close.currentClose).toContainText('Balanced');

  await close.chooseCashBox('Food Stall');
  await expect(close.currentClose).toHaveCount(0);
  await expect(close.expectedSales).toHaveText('₱130.00');
  await expect(close.unpaidOwed).toHaveCount(0);

  await app.reports.open();
  await expect(app.reports.dayCloseStatus).toContainText("Grumpy's · Closed by Ana's phone · Balanced");
  await expect(app.reports.dayCloseStatus).toContainText('Food Stall · Not closed yet');
});

test('[F5-06] a close from before v4 is kept and shown as the Food Stall’s', { tag: '@regression' }, async ({ seedApp, app }) => {
  await seedApp({
    products: REAL_MENU,
    business: 'grumpys',
    dayCloses: [aDayClose({ businessDate: '2026-11-28', starting: 500, expectedSales: 1200, counted: 1700 })],
  });
  await app.openCloseDay();
  await expect(app.dayClose.historyRow(0)).toContainText('Food Stall');
  await expect(app.dayClose.historyRow(0)).toContainText('Balanced');
});
