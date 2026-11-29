/** History and void (HANDOFF §6.4). Orders are seeded; the void flow is clicked. */
import { expect, test } from '../../fixtures/index.ts';

test.describe('history and void', () => {
  test('orders appear under Today, newest first, and open as a slip', { tag: '@regression' }, async ({ seedApp, app }) => {
    await seedApp({ orders: (p) => [{ lines: [{ product: p('Pancit') }] }, { lines: [{ product: p('Lomi'), qty: 2 }] }] });
    const history = app.history;
    await history.open();
    await expect(history.latestDayHeading).toContainText('Today');
    await expect(history.latestDayHeading).toContainText('₱140.06');
    await expect(history.latestDay).toContainText('2 orders');
    await expect(history.latestOrders).toHaveCount(2);
    await expect(history.latestOrders.nth(0)).toContainText('Lomi ×2');
    await expect(history.latestOrders.nth(1)).toContainText('Pancit ×1');

    await history.openOrderAt(1);
    await expect(app.slip.slip).toContainText('1 × Pancit');
    await app.slip.backToHistory();
    await expect(history.latestDay).toBeVisible();
  });

  test('a void needs a reason; a voided order stays visible and leaves the totals', { tag: '@smoke' }, async ({ seedApp, app, page }) => {
    await seedApp({ orders: (p) => [{ lines: [{ product: p('Pancit') }] }, { lines: [{ product: p('Lomi') }] }] });
    const { history, slip } = app;
    await history.open();
    await history.openOrder(/₱120\.00/);

    await slip.openVoid();
    await slip.voidSheet.confirm();
    await expect(slip.voidSheet.error).toHaveText('Enter a reason for voiding.');
    await slip.voidSheet.keep();
    await expect(slip.voidSheet.root).toBeHidden();

    await slip.openVoid();
    await slip.voidSheet.chooseQuickReason('Entered twice');
    await expect(slip.voidSheet.reason).toHaveValue('Entered twice');
    await slip.voidSheet.confirm();

    await expect(slip.slip).toContainText('VOIDED: Entered twice');
    await expect(slip.footer).toHaveText('This is not an official receipt/invoice.');
    await expect(slip.voidButton).toHaveCount(0);

    await slip.backToHistory();
    await expect(history.latestDayHeading).toContainText('₱10.03');
    await expect(history.latestDay).toContainText('1 order · 1 voided');
    const voided = history.orderLink(/voided/);
    await expect(voided).toContainText('Voided: Entered twice');
    await expect(history.amountOf(voided)).toHaveCSS('text-decoration-line', 'line-through');
    await expect(page).toHaveNoBannedWords();

    // Survives a reload (it's in the database, not just on screen).
    await page.reload();
    await expect(history.latestDay).toContainText('1 order · 1 voided');
  });

  test('an order can be voided right after saving, from the slip', { tag: '@regression' }, async ({ seedApp, app }) => {
    await seedApp();
    await app.recordSale(['Pancit'], { stayOnSlip: true });
    await app.slip.voidOrder('Customer left');
    await expect(app.slip.slip).toContainText('VOIDED: Customer left');
    await expect(app.slip.savedMessage).toHaveCount(0); // "Order saved." hidden once voided
  });

  test('empty history says so and can show older days', { tag: '@regression' }, async ({ seedApp, app }) => {
    await seedApp();
    await app.history.open();
    await expect(app.history.emptyHint).toBeVisible();
    await app.history.showMoreDays();
    await expect(app.history.rangeLabel(14)).toBeVisible();
  });
});
