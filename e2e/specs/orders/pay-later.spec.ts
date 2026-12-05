/**
 * Order taking (specs/v4 F3): Review, the Paid sheet, Pay later with a
 * customer, the confirmation after saving, and PAID/UNPAID on the slip.
 * Seeded with the owner's real menus.
 */
import { REAL_MENU } from '../../data/businesses.ts';
import { expect, test } from '../../fixtures/index.ts';

const DAY = 86_400_000;
const daysAgo = (n: number) => new Date(Date.now() - n * DAY);

test.describe('Review, Paid and Pay later', () => {
  test('[F3-01][F3-02] the cart bar opens Review: business, lines, totals, customer, Pay later and Paid', { tag: '@regression' }, async ({ seedApp, reviewPage: review }) => {
    const order = await seedApp({ products: REAL_MENU, business: 'grumpys' });
    await order.tapProduct('Luncheon Meat', 2);
    await expect(order.cart.reviewButton).toContainText('2 items · ₱138.00');
    await order.cart.review();

    await expect(review.businessTag).toHaveText("Grumpy's");
    await expect(review.line('Luncheon Meat')).toContainText('₱69.00 × 2');
    await expect(review.amountDue).toHaveText('₱138.00');
    await expect(review.seniorPwdButton).toBeVisible();
    await expect(review.customer).toBeEmpty();
    await expect(review.payLaterButton).toBeVisible();
    await expect(review.paidButton).toContainText('₱138.00');
  });

  test('[F3-04][F3-05] Paid with ₱200 shows ₱62.00 change and saves cash and change; short cash is blocked', { tag: '@smoke' }, async ({ seedApp, reviewPage: review, slipPage: slip }) => {
    const order = await seedApp({ products: REAL_MENU, business: 'grumpys' });
    await order.tapProduct('Luncheon Meat', 2);
    await order.cart.review();
    await review.paid();

    const sheet = review.paymentSheet;
    await expect(sheet.amountDue).toHaveText('₱138.00');
    await expect(sheet.chip('₱100')).toBeDisabled();
    await sheet.enterCash('100');
    await expect(sheet.problem).toHaveText('Short by ₱38.00');
    await expect(sheet.doneButton).toBeDisabled();
    await sheet.choose('₱200');
    await expect(sheet.cashReceived).toHaveValue('200.00');
    await expect(sheet.change).toHaveText('Change: ₱62.00');
    await sheet.done();

    await expect(order.savedNote).toContainText('Saved · Paid · Change ₱62.00');
    await order.viewSlip();
    await expect(slip.status).toHaveText('PAID');
    await expect(slip.change).toHaveText('₱62.00');
  });

  test('[F3-04] Exact fills the total; Done with no cash saves a paid order with no cash amount', { tag: '@regression' }, async ({ seedApp, reviewPage: review, slipPage: slip }) => {
    const order = await seedApp({ products: REAL_MENU, business: 'grumpys' });
    await order.tapProduct('Beef Tapa');
    await order.cart.review();
    await review.paid();
    await review.paymentSheet.choose('Exact');
    await expect(review.paymentSheet.cashReceived).toHaveValue('109.00');
    await expect(review.paymentSheet.change).toHaveText('Change: ₱0.00');
    await review.paymentSheet.enterCash('');
    await review.paymentSheet.done();

    await expect(order.savedNote).toContainText('Saved · Paid · ₱109.00');
    await order.viewSlip();
    await expect(slip.status).toHaveText('PAID');
    await expect(slip.change).toHaveCount(0);
  });

  test('[F3-06][F3-07][F3-09] Pay later asks who will pay, saves unpaid, stays on the business, and the slip says UNPAID', { tag: '@smoke' }, async ({ seedApp, reviewPage: review, slipPage: slip }) => {
    const order = await seedApp({ products: REAL_MENU, business: 'grumpys' });
    await order.tapProduct('Beef Tapa');
    await order.cart.review();
    await review.payLater();

    const prompt = review.customerPrompt;
    await expect(prompt.root).toBeVisible();
    await expect(prompt.customer).toBeFocused();
    await expect(prompt.saveButton).toBeDisabled();
    await prompt.customer.fill('Ate Joy');
    await prompt.save();

    await expect(order.savedNote).toContainText('Saved · Unpaid · Ate Joy · ₱109.00');
    await expect(order.cart.emptyHint).toBeVisible();
    await expect(order.business.active).toHaveText("Grumpy's");
    await expect(order.productTile('Beef Tapa')).toBeVisible();

    await order.viewSlip();
    await expect(slip.businessName).toHaveText("Grumpy's All Day Breakfast");
    await expect(slip.customer).toHaveText('Customer: Ate Joy');
    await expect(slip.status).toHaveText('UNPAID');
    await expect(slip.amountDue).toHaveText('₱109.00');
    await expect(slip.change).toHaveCount(0);
    await expect(slip.footer).toHaveText('This is not an official receipt/invoice.');
  });

  test('[F3-02][F3-06][F3-07] a customer typed on Review saves pay later at once; the next tap hides the note', { tag: '@regression' }, async ({ seedApp, reviewPage: review, slipPage: slip }) => {
    const order = await seedApp({ products: REAL_MENU, business: 'stall' });
    await order.tapProduct('Piña Colada');
    await order.cart.review();
    await review.enterCustomer('  Table 2 ');
    await review.payLater();
    await expect(review.customerPrompt.root).toHaveCount(0);
    await expect(order.savedNote).toContainText('Saved · Unpaid · Table 2 · ₱130.00');
    await order.tapProduct('Hibiscus');
    await expect(order.savedNote).toHaveCount(0);

    await order.cart.review();
    await review.enterCustomer('Kuya Ben');
    await review.save();
    await order.viewSlip();
    await expect(slip.status).toHaveText('PAID');
    await expect(slip.customer).toHaveText('Customer: Kuya Ben');
  });

  test('[F3-03] suggestions come from the last 30 days on any business, most recent first, matched ignoring case', { tag: '@regression' }, async ({ seedApp, reviewPage: review }) => {
    const order = await seedApp({
      products: REAL_MENU,
      business: 'stall',
      orders: (p) => [
        { lines: [{ product: p('Beef Tapa') }], customer: 'Table 9', at: daysAgo(40) },
        { lines: [{ product: p('Beef Tapa') }], customer: 'ate joy', at: daysAgo(10), payLater: true },
        { lines: [{ product: p('Beef Tapa') }], customer: 'Ate Joy', at: daysAgo(2), payLater: true },
        { lines: [{ product: p('Piña Colada') }], customer: 'Kuya Ben', at: daysAgo(1) },
      ],
    });
    await order.tapProduct('Hibiscus');
    await order.cart.review();
    await expect(review.customerSuggestions).toHaveText(['Kuya Ben', 'Ate Joy']);
    await review.enterCustomer('JO');
    await expect(review.customerSuggestions).toHaveText(['Ate Joy']);
    await review.customerSuggestion('Ate Joy').click();
    await expect(review.customer).toHaveValue('Ate Joy');
    await expect(review.customerSuggestions).toHaveCount(0);
  });

  test('[F3-08] a paid sale takes 4 taps; a pay-later sale with a suggested customer takes 5', { tag: '@smoke' }, async ({ seedApp, reviewPage: review }) => {
    const order = await seedApp({
      products: REAL_MENU,
      business: 'grumpys',
      orders: (p) => [{ lines: [{ product: p('Beef Tapa') }], customer: 'Ate Joy', at: daysAgo(1), payLater: true }],
    });
    let taps = 0;
    await order.tapProduct('Beef Tapa'); taps++;
    await order.cart.review(); taps++;
    await review.paid(); taps++;
    await review.paymentSheet.done(); taps++;
    await expect(order.savedNote).toContainText('Saved · Paid · ₱109.00');
    expect(taps).toBeLessThanOrEqual(4);

    taps = 0;
    await order.tapProduct('Beef Tapa'); taps++;
    await order.cart.review(); taps++;
    await review.payLater(); taps++;
    await review.customerPrompt.pick('Ate Joy'); taps++;
    await review.customerPrompt.save(); taps++;
    await expect(order.savedNote).toContainText('Saved · Unpaid · Ate Joy · ₱109.00');
    expect(taps).toBeLessThanOrEqual(5);
  });
});
