/**
 * Unpaid orders (specs/v4 F4): the Unpaid tab and badge, filters, mark paid,
 * pay all per business, edit mode, void, change customer, copy summary.
 * Real menus; the clock is fixed at noon in Manila so ages are stable.
 */
import { REAL_MENU } from '../../data/businesses.ts';
import type { OrderSpec } from '../../data/builders.ts';
import { expect, test, type ProductByName } from '../../fixtures/index.ts';
import { manilaTime } from '../../utils/manila.ts';

const NOW = manilaTime('2026-12-05', '12:00');
const ago = (hours: number) => new Date(NOW.getTime() - hours * 3_600_000);

/** Ate Joy owes Grumpy's two orders and the Food Stall one; Kuya Ben owes the stall; plus a paid and a voided order. */
const owed = (p: ProductByName): OrderSpec[] => [
  { lines: [{ product: p('Okinawa'), options: ['500mL'] }], customer: 'ate joy', payLater: true, at: ago(48) },
  { lines: [{ product: p('Beef Tapa') }], customer: 'Ate Joy', payLater: true, at: ago(24) },
  { lines: [{ product: p('Piña Colada') }], customer: 'Ate Joy', payLater: true, at: ago(5) },
  { lines: [{ product: p('Hibiscus') }], customer: 'Kuya Ben', payLater: true, at: ago(3) },
  { lines: [{ product: p('Pita Wrap') }], at: ago(1) },
  { lines: [{ product: p('Pita Wrap') }], customer: 'Zed', payLater: true, voidReason: 'Mistake', at: ago(2) },
];

test.beforeEach(async ({ manilaClock }) => {
  await manilaClock(NOW);
});

test.describe('the Unpaid tab', () => {
  test('[F4-01][F4-02] the badge counts unpaid orders of both businesses; customers are grouped, oldest first, with total, count and age', { tag: '@smoke' }, async ({ seedApp, app, unpaidPage: unpaid }) => {
    await seedApp({ products: REAL_MENU, business: 'grumpys', orders: owed });
    await expect(app.nav.unpaidBadge).toHaveText('4');

    await unpaid.open();
    await expect(unpaid.customers).toHaveText(['Ate Joy', 'Kuya Ben']);
    await expect(unpaid.groupTotal('Ate Joy')).toHaveText('₱308.00');
    await expect(unpaid.groupMeta('Ate Joy')).toHaveText('3 orders · 2 days');
    await expect(unpaid.groupTotal('Kuya Ben')).toHaveText('₱100.00');
    await expect(unpaid.groupMeta('Kuya Ben')).toHaveText('1 order · 3 hrs');
    const first = unpaid.orderRows('Ate Joy').first();
    await expect(first).toContainText("Grumpy's");
    await expect(first).toContainText('Okinawa – 500mL ×1');
    await expect(first).toContainText('₱69.00');
  });

  test('[F4-03] business filter chips: All, Grumpy’s, Food Stall', { tag: '@regression' }, async ({ seedApp, unpaidPage: unpaid }) => {
    await seedApp({ products: REAL_MENU, business: 'grumpys', orders: owed });
    await unpaid.open();
    await expect(unpaid.filter('All')).toHaveAttribute('aria-pressed', 'true');

    await unpaid.filterBy("Grumpy's");
    await expect(unpaid.customers).toHaveText(['Ate Joy']);
    await expect(unpaid.groupTotal('Ate Joy')).toHaveText('₱178.00');
    await expect(unpaid.groupMeta('Ate Joy')).toHaveText('2 orders · 2 days');

    await unpaid.filterBy('Food Stall');
    await expect(unpaid.customers).toHaveText(['Ate Joy', 'Kuya Ben']);
    await expect(unpaid.groupTotal('Ate Joy')).toHaveText('₱130.00');
    await expect(unpaid.groupMeta('Ate Joy')).toHaveText('1 order · 5 hrs');
  });

  test('[F4-04] mark paid with exact cash: the order leaves the list and the badge', { tag: '@smoke' }, async ({ seedApp, app, unpaidPage: unpaid, slipPage: slip }) => {
    await seedApp({ products: REAL_MENU, business: 'stall', orders: owed });
    await unpaid.open();
    await unpaid.openOrder('Kuya Ben');
    await expect(slip.status).toHaveText('UNPAID');
    await slip.markPaid('Exact');
    await expect(slip.status).toHaveText('PAID');
    await expect(slip.change).toHaveText('₱0.00');
    await expect(slip.markPaidButton).toHaveCount(0);
    await expect(app.nav.unpaidBadge).toHaveText('3');

    await slip.backToUnpaid();
    await expect(unpaid.customers).toHaveText(['Ate Joy']);
  });

  test('[F4-05][F4-12] pay all lists each business, pays per business, and the slips say paid together', { tag: '@smoke' }, async ({ seedApp, app, unpaidPage: unpaid, slipPage: slip }) => {
    await seedApp({ products: REAL_MENU, business: 'grumpys', orders: owed });
    await unpaid.open();
    await unpaid.payAll('Ate Joy');

    const sheet = unpaid.paymentSheet;
    await expect(sheet.amountDue).toHaveText('₱308.00');
    await expect(unpaid.paymentBusinesses).toHaveText(["Grumpy's₱178.00", 'Food Stall₱130.00']);
    await sheet.choose('₱500');
    await expect(sheet.change).toHaveText('Change: ₱192.00');
    await sheet.done();

    await expect(unpaid.customers).toHaveText(['Kuya Ben']);
    await expect(app.nav.unpaidBadge).toHaveText('1');

    await app.history.open();
    await app.history.openOrderOnAnyDay(/₱109.00$/); // yesterday's Beef Tapa, paid with the Okinawa at Grumpy's
    await expect(slip.status).toHaveText('PAID');
    await expect(slip.paidTogether).toHaveText('Paid together with 1 other order');
  });

  test('[F4-06][F4-07] edit an unpaid order: add Beef Tapa to an Okinawa 500mL → ₱178.00, still unpaid', { tag: '@smoke' }, async ({ seedApp, unpaidPage: unpaid, slipPage: slip, reviewPage: review }) => {
    const order = await seedApp({
      products: REAL_MENU,
      business: 'stall',
      orders: (p) => [{ lines: [{ product: p('Okinawa'), options: ['500mL'] }], customer: 'Ate Joy', payLater: true, at: ago(2) }],
    });
    await unpaid.open();
    await unpaid.openOrder('Ate Joy');
    await slip.edit();

    await expect(order.editBanner).toContainText("Editing Ate Joy's order · ₱69.00");
    await expect(order.business.active).toHaveText("Grumpy's");
    await order.tapProduct('Beef Tapa');
    await expect(order.editBanner).toContainText('₱178.00');
    await order.cart.review();
    await expect(review.payLaterButton).toHaveCount(0);
    await review.saveChanges();

    await expect(slip.amountDue).toHaveText('₱178.00');
    await expect(slip.status).toHaveText('UNPAID');
    await expect(slip.slip).toContainText('1 × Beef Tapa');
    await expect(order.editBanner).toHaveCount(0);
  });

  test('[F4-06][F4-07][F4-09] Senior/PWD and removing lines; emptying the order asks to void it, with quick reasons', { tag: '@regression' }, async ({ seedApp, app, unpaidPage: unpaid, slipPage: slip, reviewPage: review }) => {
    const order = await seedApp({
      products: REAL_MENU,
      business: 'grumpys',
      orders: (p) => [{ lines: [{ product: p('Beef Tapa') }, { product: p('Okinawa'), options: ['500mL'] }], customer: 'Lola Nena', payLater: true, at: ago(1) }],
    });
    await unpaid.open();
    await unpaid.openOrder('Lola Nena');
    await slip.edit();
    await order.cart.review();
    await review.showDiscounts();
    await review.markDiscount('Beef Tapa', 'Senior');
    await review.remove('Okinawa – 500mL');
    await expect(review.amountDue).toHaveText('₱87.20');
    await review.saveChanges();
    await expect(slip.amountDue).toHaveText('₱87.20');
    await expect(slip.slip).not.toContainText('Okinawa');

    await slip.edit();
    await order.cart.review();
    await review.remove('Beef Tapa');
    await expect(review.nothingLeft).toBeVisible();
    await review.voidInsteadButton.click();
    await expect(slip.voidSheet.quickReason("Customer didn't pay")).toBeVisible();
    await slip.voidSheet.chooseQuickReason('Cancelled');
    await slip.voidSheet.confirm();
    await expect(slip.slip).toContainText('VOIDED: Cancelled');
    await expect(app.nav.unpaidBadge).toHaveCount(0);
  });

  test('[F4-06] Cancel leaves edit mode and the order as it was', { tag: '@regression' }, async ({ seedApp, unpaidPage: unpaid, slipPage: slip }) => {
    const order = await seedApp({ products: REAL_MENU, business: 'grumpys', orders: owed });
    await unpaid.open();
    await unpaid.openOrder('Kuya Ben');
    await slip.edit();
    await order.tapProduct('Hibiscus');
    await order.cancelEdit();
    await expect(slip.amountDue).toHaveText('₱100.00');
    await order.open();
    await expect(order.editBanner).toHaveCount(0);
    await expect(order.cart.emptyHint).toBeVisible();
  });

  test('[F4-08] a paid order has no Edit, Mark paid or Change customer; Void is still there', { tag: '@regression' }, async ({ seedApp, app, slipPage: slip }) => {
    await seedApp({ products: REAL_MENU, business: 'stall', orders: owed });
    await app.history.open();
    await app.history.openOrderAt(0); // the paid Pita Wrap
    await expect(slip.status).toHaveText('PAID');
    await expect(slip.editButton).toHaveCount(0);
    await expect(slip.markPaidButton).toHaveCount(0);
    await expect(slip.changeCustomerButton).toHaveCount(0);
    await expect(slip.voidButton).toBeVisible();
  });

  test('[F4-09] voiding an unpaid order with "Customer didn’t pay" takes it off the list', { tag: '@regression' }, async ({ seedApp, unpaidPage: unpaid, slipPage: slip }) => {
    await seedApp({ products: REAL_MENU, business: 'stall', orders: owed });
    await unpaid.open();
    await unpaid.openOrder('Kuya Ben');
    await slip.openVoid();
    await slip.voidSheet.chooseQuickReason("Customer didn't pay");
    await slip.voidSheet.confirm();
    await expect(slip.slip).toContainText("VOIDED: Customer didn't pay");
    await slip.backToUnpaid();
    await expect(unpaid.customers).toHaveText(['Ate Joy']);
  });

  test('[F4-10] change customer fixes a name and regroups', { tag: '@regression' }, async ({ seedApp, unpaidPage: unpaid, slipPage: slip }) => {
    await seedApp({
      products: REAL_MENU,
      business: 'stall',
      orders: (p) => [
        { lines: [{ product: p('Hibiscus') }], customer: 'Ate Joy', payLater: true, at: ago(5) },
        { lines: [{ product: p('Piña Colada') }], customer: 'Ate Joyy', payLater: true, at: ago(4) },
      ],
    });
    await unpaid.open();
    await expect(unpaid.customers).toHaveText(['Ate Joy', 'Ate Joyy']);
    await unpaid.openOrder('Ate Joyy');
    await slip.changeCustomer('Ate Joy');
    await expect(slip.customer).toHaveText('Customer: Ate Joy');
    await slip.backToUnpaid();
    await expect(unpaid.customers).toHaveText(['Ate Joy']);
    await expect(unpaid.groupMeta('Ate Joy')).toHaveText('2 orders · 5 hrs');
  });

  test('[F4-11] a long-press on a customer offers Copy summary', { tag: '@regression' }, async ({ seedApp, app, unpaidPage: unpaid }) => {
    await seedApp({ products: REAL_MENU, business: 'grumpys', orders: owed });
    await unpaid.open();
    await unpaid.longPress('Kuya Ben');
    await expect(unpaid.summaryText).toHaveValue('Kuya Ben · ₱100.00 · 1 order\nFood Stall · 2026-12-05 09:00 · ₱100.00\n  1 × Hibiscus');
    await unpaid.copySummary();
    await expect(app.toast.message(/^(Summary copied\.|Select the text and copy it\.)$/)).toBeVisible();
  });

  test('[F4-01] with nothing unpaid there is no badge and the list says so', { tag: '@regression' }, async ({ seededMenu, app, unpaidPage: unpaid }) => {
    await expect(seededMenu.cart.emptyHint).toBeVisible();
    await expect(app.nav.unpaidBadge).toHaveCount(0);
    await unpaid.open();
    await expect(unpaid.emptyHint).toBeVisible();
  });
});
