/** Cash, GCash or Maya (specs/v4 F10) and notes (F11), from Review to the slip, Close day and Reports. */
import { REAL_MENU } from '../../data/businesses.ts';
import { expect, test } from '../../fixtures/index.ts';
import { manilaTime } from '../../utils/manila.ts';

const NOW = manilaTime('2026-12-05', '12:00');

test.beforeEach(async ({ manilaClock }) => {
  await manilaClock(NOW);
});

test.describe('payment method', () => {
  test('[F10-01][F10-02][F10-08] cash is chosen by default; GCash hides the cash fields and is named on the confirmation, slip and History', { tag: '@regression' }, async ({ seededMenu: order, app, reviewPage: review, slipPage, page }) => {
    await order.tapProduct('Pancit');
    await order.cart.review();
    await review.paid();
    const sheet = review.paymentSheet;
    await expect(sheet.method('Cash')).toBeChecked();
    await expect(sheet.cashReceived).toBeVisible();
    await sheet.payBy('GCash');
    await expect(sheet.method('GCash')).toBeChecked();
    await expect(sheet.cashReceived).toBeHidden();
    await expect(sheet.chip('Exact')).toBeHidden();
    await expect(page).toHaveNoBannedWords();
    await sheet.done();
    await expect(order.savedNote).toContainText('Saved · Paid · GCash · ₱120.00');
    await order.viewSlip();
    await expect(slipPage.paidBy).toHaveText('Paid by GCash');
    await app.history.open();
    await expect(app.history.latestOrders.first()).toContainText('GCash');
  });

  test('[F10-01][F10-03] Mark paid and Pay all take a method too', { tag: '@regression' }, async ({ seedApp, app, unpaidPage: unpaid, slipPage }) => {
    await seedApp({
      orders: (p) => ['Ate Joy', 'Kuya Ben', 'Kuya Ben'].map((customer) => ({ lines: [{ product: p('Pancit') }], customer, payLater: true })),
    });
    await unpaid.open();
    await unpaid.openOrder('Ate Joy');
    await slipPage.markPaidButton.click();
    await slipPage.paymentSheet.payBy('Maya');
    await slipPage.paymentSheet.done();
    await expect(slipPage.paidBy).toHaveText('Paid by Maya');

    await unpaid.open();
    await unpaid.payAll('Kuya Ben');
    await unpaid.paymentSheet.payBy('GCash');
    await unpaid.paymentSheet.done();
    await expect(unpaid.emptyHint).toBeVisible();
    await app.reports.open();
    await expect(app.reports.collectedBy('gcash')).toHaveText('₱240.00');
    await expect(app.reports.collectedBy('maya')).toHaveText('₱120.00');
  });

  test('[F10-05][F10-07] Close day counts only the cash; Reports splits Collected', { tag: '@regression' }, async ({ seedApp, app }) => {
    await seedApp({ orders: (p) => [{ lines: [{ product: p('Pancit') }], at: NOW }, { lines: [{ product: p('Iced tea') }], paymentMethod: 'gcash', at: NOW }] });
    await app.openCloseDay();
    await expect(app.dayClose.expectedSales).toHaveText('₱120.00');
    await expect(app.dayClose.cashless).toContainText('GCash ₱35.00');
    await app.reports.open();
    await expect(app.reports.collected).toHaveText('₱155.00');
    await expect(app.reports.collectedBy('cash')).toHaveText('₱120.00');
    await expect(app.reports.collectedBy('gcash')).toHaveText('₱35.00');
  });
});

test.describe('notes', () => {
  test('[F11-01][F11-02][F11-03][F11-04] a noted item stays its own line, and both notes show on the slip', { tag: '@regression' }, async ({ seededMenu: order, reviewPage: review, slipPage }) => {
    await order.tapProduct('Pancit');
    await order.cart.review();
    await review.writeNote('Pancit', '  no   egg ');
    await expect(review.noteButton('Pancit')).toHaveText('“no egg”');
    await order.open();
    await order.tapProduct('Pancit');
    await order.cart.review();
    await expect(review.lines).toHaveCount(2);
    await review.addOrderNote('Deliver at 3');
    await review.save();
    await order.viewSlip();
    await expect(slipPage.slip).toContainText('no egg');
    await expect(slipPage.slip).toContainText('Deliver at 3');
  });

  test('[F11-05] Edit order changes and removes the notes of an unpaid order', { tag: '@regression' }, async ({ seedApp, unpaidPage: unpaid, slipPage, orderPage: order, reviewPage: review }) => {
    await seedApp({ products: REAL_MENU, business: 'grumpys', orders: (p) => [{ lines: [{ product: p('Beef Tapa'), note: 'no egg' }], note: 'Deliver at 3', customer: 'Ate Joy', payLater: true }] });
    await unpaid.open();
    await unpaid.openOrder('Ate Joy');
    await slipPage.edit();
    await order.cart.review();
    await expect(review.orderNote).toHaveValue('Deliver at 3');
    await review.orderNote.fill('');
    await review.writeNote('Beef Tapa', 'extra rice');
    await review.saveChanges();
    await expect(slipPage.slip).toContainText('extra rice');
    await expect(slipPage.slip).not.toContainText('no egg');
    await expect(slipPage.slip).not.toContainText('Deliver at 3');
  });
});
