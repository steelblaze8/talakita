/**
 * How late entries show (specs/v4 F9-10 – F9-12): the tag in History, the
 * entry time under the slip, the Reports line and the CSV column. Late
 * entries are seeded; recording one is covered in sale-time.spec.ts.
 * Real menus; the clock is fixed at Thu, Dec 10, 9:14 AM in Manila.
 */
import { REAL_MENU } from '../../data/businesses.ts';
import { expect, test } from '../../fixtures/index.ts';
import { csvLines } from '../../utils/files.ts';
import { manilaTime } from '../../utils/manila.ts';

const NOW = manilaTime('2026-12-10', '09:14');
const DEC9 = '2026-12-09';

test.beforeEach(async ({ manilaClock, seedApp }) => {
  await manilaClock(NOW);
  await seedApp({
    products: REAL_MENU,
    business: 'grumpys',
    orders: (p) => [
      { lines: [{ product: p('Chicken Tocino') }], at: manilaTime(DEC9, '08:00') },
      { lines: [{ product: p('Beef Tapa') }], at: manilaTime(DEC9, '18:30'), enteredAt: NOW },
    ],
  });
});

test('[F9-10] History tags the late entry on its sale day, and the slip view says when it was entered', { tag: '@regression' }, async ({ app }) => {
  await app.history.open();
  await expect(app.history.ordersOn(DEC9)).toHaveCount(2);
  await expect(app.history.orderLinkOnAnyDay(/late entry, ₱109\.00/)).toContainText('Late entry');
  await expect(app.history.orderLinkOnAnyDay(/₱79\.00/)).not.toContainText('Late entry');

  await app.history.openOrderOnAnyDay(/late entry, ₱109\.00/);
  await expect(app.slip.lateEntry).toHaveText('Late entry Entered Dec 10, 9:14 AM');
  await expect(app.slip.slip).toContainText('2026-12-09 18:30');
  await expect(app.slip.slip).not.toContainText('Late entry');

  await app.history.open();
  await app.history.openOrderOnAnyDay(/₱79\.00/);
  await expect(app.slip.lateEntry).toHaveCount(0);
});

test('[F9-11] Reports for a day with late entries say how many', { tag: '@regression' }, async ({ app }) => {
  await app.reports.open();
  await expect(app.reports.lateEntries).toHaveCount(0); // today has none
  await app.reports.pickDate(DEC9);
  await expect(app.reports.netSales).toHaveText('₱188.00');
  await expect(app.reports.lateEntries).toHaveText('Includes 1 late entry');
});

test('[F9-12] the orders CSV has entered_at after paid_at', { tag: '@regression' }, async ({ app, browserName }) => {
  await app.settings.open();
  const lines = csvLines(await app.settings.exportFile('Orders CSV', browserName)).lines;
  expect(lines[0]).toContain(',paid_at,entered_at,payment_group_id,payment_method,note');
  expect(lines.find((l) => l.includes(',109.00,'))).toContain(',2026-12-09 18:30,2026-12-10 09:14,');
  expect(lines.find((l) => l.includes(',79.00,'))).toMatch(/,2026-12-09 08:00,,,cash,$/);
});
