/** Checkout (HANDOFF §6.3): Senior/PWD discounts, line edits, cash and change, saving. */
import { expect, test } from '../../fixtures/index.ts';

test.describe('checkout', () => {
  test('Senior/PWD discount applies to marked items only (case A)', { tag: '@smoke' }, async ({ seededMenu: order, checkoutPage: checkout, slipPage }) => {
    await order.tapProduct('Pancit');
    await order.chooseCategory('Drinks');
    await order.tapProduct('Iced tea', 2);
    await order.cart.checkout();

    await checkout.showDiscounts();
    await checkout.markDiscount('Pancit', 'Senior');
    await expect(checkout.totals).toContainText('Gross₱190.00');
    await expect(checkout.totals).toContainText('Discount−₱24.00');
    await expect(checkout.amountDue).toHaveText('₱166.00');

    await checkout.addBeneficiary('Lola Nena', 'SC-12345');
    await checkout.enterCash('150');
    await expect(checkout.shortBy).toHaveText('Short by ₱16.00');
    await expect(checkout.saveButton).toBeDisabled();
    await checkout.enterCash('200');
    await expect(checkout.change).toHaveText('Change: ₱34.00');

    await checkout.save();
    await expect(slipPage.slip).toContainText('Senior discount 20%');
    await expect(slipPage.slip).toContainText('Gross₱190.00');
    await expect(slipPage.amountDue).toHaveText('₱166.00');
    await expect(slipPage.change).toHaveText('₱34.00');
    await expect(slipPage.footer).toHaveText('This is not an official receipt/invoice.');
  });

  test('marking one of several splits the line, and unmarking merges it back', { tag: '@regression' }, async ({ seededMenu: order, checkoutPage: checkout }) => {
    await order.setQuantity('Lomi', 3);
    await order.cart.checkout();
    await checkout.showDiscounts();
    await checkout.markDiscount('Lomi', 'PWD');

    await expect(checkout.lines).toHaveCount(2);
    await expect(checkout.lineAt(0)).toContainText('₱10.03 × 2');
    await expect(checkout.lineAt(1)).toContainText('PWD');
    await expect(checkout.lineAt(1)).toContainText('−₱2.01'); // case B rounding: 200.6 → 201
    await expect(checkout.amountDue).toHaveText('₱28.08');

    await checkout.markDiscountAt(1, 'None');
    await expect(checkout.lines).toHaveCount(1);
    await expect(checkout.lineAt(0)).toContainText('₱10.03 × 3');
  });

  test('+/− and remove change the order, and the cart survives leaving the screen and reloading', { tag: '@regression' }, async ({ seededMenu: order, checkoutPage: checkout, productsPage, page }) => {
    await order.tapProduct('Pancit');
    await order.tapProduct('Lomi');
    await order.cart.checkout();
    await checkout.increase('Pancit');
    await checkout.remove('Lomi');
    await expect(checkout.amountDue).toHaveText('₱240.00');

    await productsPage.open();
    await page.reload();
    await order.open();
    await expect(order.cart.checkoutButton).toContainText('2 items · ₱240.00');

    await order.cart.checkout();
    await checkout.decrease('Pancit');
    await checkout.decrease('Pancit');
    await expect(checkout.emptyHint).toBeVisible();
  });

  test('Back after saving does not return to a filled checkout', { tag: '@regression' }, async ({ seededMenu: order, checkoutPage: checkout, slipPage, page }) => {
    await order.tapProduct('Pancit');
    await order.cart.checkout();
    await checkout.save();
    await expect(slipPage.slip).toBeVisible();
    await page.goBack();
    await expect(order.cart.emptyHint).toBeVisible();
  });
});
