/** Review (HANDOFF §6.3, specs/v4 F3-02): Senior/PWD discounts, line edits, cash and change, saving. */
import { expect, test } from '../../fixtures/index.ts';

test.describe('review', () => {
  test('Senior/PWD discount applies to marked items only (case A)', { tag: '@smoke' }, async ({ seededMenu: order, reviewPage: review, slipPage }) => {
    await order.tapProduct('Pancit');
    await order.chooseCategory('Drinks');
    await order.tapProduct('Iced tea', 2);
    await order.cart.review();

    await review.showDiscounts();
    await review.markDiscount('Pancit', 'Senior');
    await expect(review.totals).toContainText('Gross₱190.00');
    await expect(review.totals).toContainText('Discount−₱24.00');
    await expect(review.amountDue).toHaveText('₱166.00');

    await review.addBeneficiary('Lola Nena', 'SC-12345');
    await review.paid();
    await review.paymentSheet.enterCash('150');
    await expect(review.paymentSheet.problem).toHaveText('Short by ₱16.00');
    await expect(review.paymentSheet.doneButton).toBeDisabled();
    await review.paymentSheet.enterCash('200');
    await expect(review.paymentSheet.change).toHaveText('Change: ₱34.00');

    await review.paymentSheet.done();
    await order.viewSlip();
    await expect(slipPage.slip).toContainText('Senior discount 20%');
    await expect(slipPage.slip).toContainText('Gross₱190.00');
    await expect(slipPage.amountDue).toHaveText('₱166.00');
    await expect(slipPage.change).toHaveText('₱34.00');
    await expect(slipPage.footer).toHaveText('This is not an official receipt/invoice.');
  });

  test('marking one of several splits the line, and unmarking merges it back', { tag: '@regression' }, async ({ seededMenu: order, reviewPage: review }) => {
    await order.setQuantity('Lomi', 3);
    await order.cart.review();
    await review.showDiscounts();
    await review.markDiscount('Lomi', 'PWD');

    await expect(review.lines).toHaveCount(2);
    await expect(review.lineAt(0)).toContainText('₱10.03 × 2');
    await expect(review.lineAt(1)).toContainText('PWD');
    await expect(review.lineAt(1)).toContainText('−₱2.01'); // case B rounding: 200.6 → 201
    await expect(review.amountDue).toHaveText('₱28.08');

    await review.markDiscountAt(1, 'None');
    await expect(review.lines).toHaveCount(1);
    await expect(review.lineAt(0)).toContainText('₱10.03 × 3');
  });

  test('+/− and remove change the order, and the cart survives leaving the screen and reloading', { tag: '@regression' }, async ({ seededMenu: order, reviewPage: review, productsPage, page }) => {
    await order.tapProduct('Pancit');
    await order.tapProduct('Lomi');
    await order.cart.review();
    await review.increase('Pancit');
    await review.remove('Lomi');
    await expect(review.amountDue).toHaveText('₱240.00');

    await productsPage.open();
    await page.reload();
    await order.open();
    await expect(order.cart.reviewButton).toContainText('2 items · ₱240.00');

    await order.cart.review();
    await review.decrease('Pancit');
    await review.decrease('Pancit');
    await expect(review.emptyHint).toBeVisible();
  });

  test('Back after saving does not return to a filled review', { tag: '@regression' }, async ({ seededMenu: order, reviewPage: review, page }) => {
    await order.tapProduct('Pancit');
    await order.cart.review();
    await review.save();
    await expect(order.savedNote).toBeVisible();
    await page.goBack();
    await expect(order.cart.emptyHint).toBeVisible();
  });
});
