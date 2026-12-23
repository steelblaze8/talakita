/** Report periods, comparison, chart and best sellers (specs/v4 F12). Saturday Dec 5 2026, noon. */
import { REAL_MENU } from '../../data/businesses.ts';
import type { OrderSpec } from '../../data/builders.ts';
import { expect, test, type ProductByName } from '../../fixtures/index.ts';
import { manilaTime } from '../../utils/manila.ts';

const on = (date: string, time = '10:00') => manilaTime(date, time);
const sales = (p: ProductByName): OrderSpec[] => [
  { lines: [{ product: p('Beef Tapa'), qty: 2 }], at: on('2026-11-03') }, // 218: last month
  { lines: [{ product: p('Beef Tapa') }], at: on('2026-11-24') }, // 109: Tuesday last week
  { lines: [{ product: p('Beef Tapa') }], at: on('2026-11-28') }, // 109: last Saturday
  { lines: [{ product: p('Lemon'), qty: 4, options: ['Flavored'] }], at: on('2026-12-02') },
  { lines: [{ product: p('Beef Tapa') }, { product: p('Pork Tocino'), qty: 3 }], at: on('2026-12-05', '09:00') }, // 109 + 267
  { lines: [{ product: p('Beef Tapa') }], at: on('2026-12-05', '11:00') }, // 109
];

test.beforeEach(async ({ manilaClock, seedApp, app }) => {
  await manilaClock(on('2026-12-05', '12:00'));
  await seedApp({ products: REAL_MENU, business: 'grumpys', orders: sales });
  await app.reports.open();
  await app.reports.filterBy("Grumpy's");
});

test('[F12-05] Sold leads and is compared with the period before', { tag: '@regression' }, async ({ app }) => {
  const r = app.reports;
  await expect(r.netSales).toHaveText('₱485.00');
  await expect(r.comparison).toHaveText('Sat, Nov 28: ₱109.00 for the whole day');
  await r.showPeriod('Week');
  await expect(r.netSales).toHaveText('₱485.00');
  await expect(r.comparison).toHaveText('▲ 122% vs the same days of the week before (₱218.00)');
  await r.pickWeek(1);
  await expect(r.netSales).toHaveText('₱218.00');
  await expect(r.comparison).toHaveText('Nothing sold in the week before');
  await r.showPeriod('Month');
  await expect(r.comparison).toHaveText('▲ 122% vs the same days of the month before (₱218.00)');
});

test('[F12-04] a custom range takes From and To', { tag: '@regression' }, async ({ app, page }) => {
  const r = app.reports;
  await r.showPeriod('Custom');
  await r.from.fill('2026-11-24');
  await r.to.fill('2026-11-28');
  await expect(r.netSales).toHaveText('₱218.00');
  await expect(r.chartBars).toHaveCount(5);
  await expect(page).toHaveNoBannedWords();
});

test('[F12-06] the chart has a bar per hour, and tapping one reads its amount', { tag: '@regression' }, async ({ app }) => {
  const r = app.reports;
  await expect(r.chartBars).toHaveCount(3); // 9, 10 and 11 AM
  await expect(r.chartReadout).toHaveText('Best: 9 AM ₱376.00');
  await r.tapBar(/^11 AM/);
  await expect(r.chartReadout).toHaveText('11 AM ₱109.00');
  await r.pickDate('2026-12-01');
  await expect(r.netSales).toHaveText('₱0.00');
  await expect(r.chart).toHaveCount(0);
});

test('[F12-01][F12-02][F12-03][F12-07] best sellers by quantity or sales, filtered or split by business; tax stays on Quarter', { tag: '@regression' }, async ({ app }) => {
  const r = app.reports;
  await expect(r.bestSellerRows).toContainText(['Pork Tocino', 'Beef Tapa']);
  await expect(r.bestSellerRows.first()).toContainText('3 sold');
  await expect(r.taxEstimate).toHaveCount(0);
  await r.showQuarter();
  await expect(r.bestSellerRows).toContainText(['Beef Tapa', 'Pork Tocino']);
  await expect(r.taxEstimate).toBeVisible();
  await r.filterBy('Food Stall');
  await expect(r.bestSellerRows).toHaveCount(1);
  await expect(r.bestSellerRows.first()).toContainText('Lemon');
  await r.filterBy('All');
  await expect(r.bestSellerRows.first()).toContainText("Grumpy's");
  await r.rankBy('Sales');
  await expect(r.bestSellerRows.first()).toContainText('Beef Tapa');
});
