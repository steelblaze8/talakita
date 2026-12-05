/** End-of-day close (HANDOFF_v2 §4.4). Sales are seeded; closing, voiding and merging are clicked. */
import { expect, test } from '../../fixtures/index.ts';
import { DEVICE_B } from '../../data/builders.ts';
import { manilaDateKey, manilaTime } from '../../utils/manila.ts';

test.describe('end-of-day close', () => {
  test('closing with the bill counter shows the variance in the history and in Reports', { tag: '@smoke' }, async ({ seedApp, app, page }) => {
    await seedApp({
      orders: (p) => [{ lines: [{ product: p('Pancit') }] }, { lines: [{ product: p('Pancit') }, { product: p('Iced tea') }] }], // 120 + 155
    });
    await app.openCloseDay();
    const close = app.dayClose;
    await expect(close.form).toContainText('Every payment is counted as cash.'); // v4 (F5-04): what was collected
    await expect(close.expectedSales).toHaveText('₱275.00');
    await expect(close.form).toContainText('2 orders paid on this phone');
    await close.enterStartingCash('500');
    await expect(close.expectedCash).toHaveText('₱775.00');

    await close.countBills({ 500: 1, 100: 2, 50: 1 }, '20');
    await expect(close.countedTotal).toHaveText('₱770.00');
    await expect(close.form).toContainText('Short ₱5.00');
    await expect(close.varianceNote).toBeVisible();
    await close.writeNote('Sukli error');
    await expect(page).toHaveNoBannedWords();
    await close.save();
    await expect(close.currentClose).toContainText("Closed by Ana's phone · Short ₱5.00");

    const row = close.historyRow(0);
    await expect(row).toContainText('Today');
    await expect(row).toContainText('Expected ₱775.00 · Counted ₱770.00');
    await expect(row).toContainText('Short ₱5.00');
    await close.expandHistoryRow(0);
    await expect(row).toContainText('₱500 × 1, ₱100 × 2, ₱50 × 1, coins ₱20.00');
    await expect(row).toContainText('Sukli error');

    await app.reports.open();
    await expect(app.reports.dayCloseStatus).toContainText("Closed by Ana's phone · Short ₱5.00");
  });

  test('a void after closing marks "Sales changed", and re-closing keeps both records with the latest current', { tag: '@regression' }, async ({ seedApp, app }) => {
    await seedApp({ orders: (p) => [{ lines: [{ product: p('Pancit') }] }, { lines: [{ product: p('Iced tea') }] }] }); // 120 + 35
    const close = app.dayClose;
    await app.openCloseDay();
    await close.closeWithTotal('155', '0');
    await expect(close.currentClose).toContainText('Balanced');

    await app.history.open();
    await app.history.openOrder(/₱35\.00/);
    await app.slip.voidOrder('Entered twice');
    await app.openCloseDay();
    await expect(close.salesChanged).toContainText('Sales changed since this day was closed.');
    await close.reClose();
    await expect(close.countedCash).toBeFocused();
    await expect(close.expectedSales).toHaveText('₱120.00');
    await expect(close.startingCash).toHaveValue('0.00');
    await close.closeWithTotal('120');

    await expect(close.currentClose).toContainText('Balanced');
    await expect(close.salesChanged).toHaveCount(0);
    await expect(close.historyRows).toHaveCount(2);
    await expect(close.historyRow(0)).not.toContainText('Re-closed');
    await expect(close.historyRow(0)).toContainText('Counted ₱120.00');
    await expect(close.historyRow(1)).toContainText('Re-closed');
    await expect(close.historyRow(1)).toContainText('Counted ₱155.00');

    await app.reports.open();
    await expect(app.reports.dayCloseStatus).not.toContainText('Sales changed');
  });

  test('a past date can be closed, and a future date cannot be picked', { tag: '@regression' }, async ({ seedApp, app }) => {
    await seedApp();
    await app.openCloseDay();
    const close = app.dayClose;
    const today = manilaDateKey();
    await expect(close.date).toHaveValue(today);
    await expect(close.date).toHaveAttribute('max', today);

    await close.pickDate(manilaDateKey(1));
    await expect(close.date).toHaveValue(today);

    const past = manilaDateKey(-3);
    await close.pickDate(past);
    await expect(close.date).toHaveValue(past);
    await expect(close.expectedSales).toHaveText('₱0.00');
    await close.closeWithTotal('0', '0');
    await expect(close.historyRow(0)).not.toContainText('Today');
    await expect(close.historyRow(0)).toContainText('Balanced');
  });
});

test('after 8 PM Manila the order screen reminds to close until today is closed', { tag: '@regression' }, async ({ manilaClock, seedApp, app }) => {
  await manilaClock(manilaTime('2026-06-15', '20:30'));
  await seedApp();
  await expect(app.dayClose.reminder).toBeVisible();
  await app.dayClose.closeFromReminder();
  await app.dayClose.closeWithTotal('0', '0');
  await app.order.open();
  await expect(app.dayClose.reminder).toHaveCount(0);
});

test('two phones: each phone’s close shows separately, plus a combined line after a merge', { tag: '@regression' }, async ({ phoneA: a, phoneB: b, seedOn }) => {
  await seedOn(a, { settings: { staffName: 'Phone A' }, orders: (p) => [{ lines: [{ product: p('Pancit') }] }] }); // 120
  await seedOn(b, { settings: { staffName: 'Phone B', deviceId: DEVICE_B }, orders: (p) => [{ lines: [{ product: p('Iced tea') }] }] }); // 35

  await a.openCloseDay();
  await a.dayClose.closeWithTotal('600', '500'); // expected 620 → short 20
  await b.openCloseDay();
  await b.dayClose.closeWithTotal('45', '0'); // expected 35 → over 10

  const fileB = await b.settings.backUp(b.browserName);
  expect(await a.settings.mergeIn(fileB)).toContain('day closes: 1 new');

  await a.reports.open();
  await expect(a.reports.dayCloseStatus).toContainText('Closed by Phone A · Short ₱20.00');
  await expect(a.reports.dayCloseStatus).toContainText('Closed by Phone B · Over ₱10.00');
  await expect(a.reports.combinedClose).toHaveText('All phones · Expected ₱655.00 · Counted ₱645.00 · Short ₱10.00');
  // Phone A's own expected sales never include Phone B's orders.
  await a.openCloseDay();
  await expect(a.dayClose.currentClose).toContainText('Expected ₱620.00');
  await expect(a.dayClose.salesChanged).toHaveCount(0);
});
