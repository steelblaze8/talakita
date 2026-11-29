/** Reports (HANDOFF §6.6): daily summary, Senior/PWD log, tax estimates. Orders are seeded. */
import { expect, test, type ProductByName } from '../../fixtures/index.ts';
import type { OrderSpec } from '../../data/builders.ts';
import { manilaDateKey } from '../../utils/manila.ts';

/** Spec case A with a named senior: Pancit (senior) + Iced tea ×2 → gross ₱190, discount ₱24, due ₱166. */
const seniorOrder = (p: ProductByName): OrderSpec => ({
  lines: [{ product: p('Pancit'), discount: 'senior' }, { product: p('Iced tea'), qty: 2 }],
  beneficiaries: [{ type: 'senior', name: 'Lola Nena', idNumber: 'SC-12345' }],
});

test.describe('reports', () => {
  test('the daily summary matches a hand tally, with voided orders listed separately', { tag: '@regression' }, async ({ seedApp, app, page }) => {
    await seedApp({ orders: (p) => [seniorOrder(p), { lines: [{ product: p('Lomi') }], voidReason: 'Entered twice' }] });
    const reports = app.reports;
    await reports.open();
    await expect(reports.summary).toContainText('Orders1');
    await expect(reports.summary).toContainText('Gross sales₱190.00');
    await expect(reports.summary).toContainText('Senior/PWD discounts−₱24.00');
    await expect(reports.netSales).toHaveText('₱166.00');
    await expect(reports.voided).toHaveText('1 (₱10.03)');

    await expect(reports.seniorPwdLog).toBeVisible();
    const row = reports.seniorPwdLogRow(1);
    await expect(row).toContainText('Senior');
    await expect(row).toContainText('Lola Nena');
    await expect(row).toContainText('SC-12345');
    await expect(row).toContainText('Pancit ×1');
    await expect(row).toContainText('₱120.00₱24.00₱96.00');
    await expect(page).toHaveNoBannedWords();
  });

  test('a discounted sale from another phone, without its details here, says where they were recorded', { tag: '@regression' }, async ({ seedApp, app }) => {
    // How a synced sale arrives (HANDOFF_E9 §4): the order and its lines, but the names and IDs stay on Ben's phone.
    await seedApp({
      orders: (p) => [{ lines: [{ product: p('Pancit'), discount: 'senior' }], deviceId: 'device-ben', staffName: 'Ben' }],
    });
    const reports = app.reports;
    await reports.open();
    const row = reports.seniorPwdLogRow(1);
    await expect(row).toContainText('Senior');
    await expect(row).toContainText("Recorded on Ben's phone");
    await expect(row).toContainText('₱120.00₱24.00₱96.00');
  });

  test('the Senior/PWD log is hidden when the day has no discounted orders', { tag: '@regression' }, async ({ withOrders, app }) => {
    await withOrders(1); // one Pancit
    const reports = app.reports;
    await reports.open();
    await expect(reports.netSales).toHaveText('₱120.00');
    await expect(reports.seniorPwdLog).toHaveCount(0);

    // A past day with no orders: still no log, zero totals.
    await reports.pickDate(manilaDateKey(-1));
    await expect(reports.netSales).toHaveText('₱0.00');
    await expect(reports.seniorPwdLog).toHaveCount(0);
  });

  test('the quarterly 3% estimate is on gross sales, then on net after changing the setting', { tag: '@regression' }, async ({ seedApp, app }) => {
    await seedApp({ orders: (p) => [seniorOrder(p)] }); // gross 190, net 166
    const reports = app.reports;
    await reports.open();
    await reports.showQuarter();
    await expect(reports.taxEstimate).toContainText('Quarter sales₱190.00');
    await expect(reports.taxEstimateAmount).toHaveText('₱5.70');
    await expect(reports.taxEstimate).toContainText('Based on gross sales (before Senior/PWD discounts)');
    await expect(reports.taxEstimate).toContainText('2551Q is due by');
    await expect(reports.taxNote).toHaveText('Estimate only. Confirm with your bookkeeper or the BIR.');
    await expect(reports.seniorPwdLog).toBeVisible();

    await app.settings.change({ base: /^Net/ });
    await reports.open();
    await reports.showQuarter();
    await expect(reports.taxEstimateAmount).toHaveText('₱4.98'); // 3% of 166, half up
    await expect(reports.taxEstimate).toContainText('Based on net sales');
  });

  test('the 8% option shows year-to-date and this quarter, and "not sure" hides the estimate', { tag: '@regression' }, async ({ withOrders, app }) => {
    await withOrders(1);
    const reports = app.reports;
    await app.settings.change({ regime: /8% option/ });
    await reports.open();
    await reports.showQuarter();
    await expect(reports.taxYearToDate).toHaveText('₱0.00'); // below ₱250,000
    await expect(reports.taxEstimateAmount).toHaveText('₱0.00');
    await expect(reports.taxEstimate).toContainText('Sales Jan 1');

    await app.settings.change({ regime: /Not sure yet/ });
    await reports.open();
    await reports.showQuarter();
    await expect(reports.taxEstimate).toContainText('Set your tax type in Settings');
    await reports.openSettings();
    await expect(app.settings.saveButton).toBeVisible();
  });
});

test('renaming the phone applies to new orders only, and the business name is required', { tag: '@regression' }, async ({ withOrders, app }) => {
  await withOrders(1); // by "Ana's phone"
  await app.settings.change({ staff: 'Counter 1' });
  await app.recordSale(['Lomi'], { stayOnSlip: true });
  await expect(app.slip.slip).toContainText('Counter 1');
  await app.history.open();
  await expect(app.history.latestOrders.nth(0)).toContainText('Counter 1');
  await expect(app.history.latestOrders.nth(1)).toContainText("Ana's phone");

  await app.settings.change({ business: '  ' });
  await expect(app.settings.error).toHaveText('Business name is required');
});
