/** Repeat-last stepper (HANDOFF_v3 E6): [ − ] last line ×qty [ + ], with Undo when − removes a line. */
import { expect, test } from '../../fixtures/index.ts';
import { MENU, MILKTEA } from '../../data/builders.ts';

test.describe('Repeat-last stepper', () => {
  test.beforeEach(async ({ seedApp }) => {
    await seedApp({ menu: [...MENU, MILKTEA] });
  });

  test('is hidden on an empty cart and shows the last line once something is added', { tag: '@regression' }, async ({ orderPage: order }) => {
    await expect(order.cart.stepper.root).toHaveCount(0);
    await order.tapProduct('Pancit');
    await expect(order.cart.stepper.line).toHaveText('Pancit ×1');
    await expect(order.cart.stepper.increaseButtonFor('Pancit')).toBeVisible();
    await expect(order.cart.stepper.decreaseButtonFor('Pancit')).toBeVisible();
  });

  test('+ and − change the quantity and the total of a simple product', { tag: '@regression' }, async ({ orderPage: order }) => {
    const stepper = order.cart.stepper;
    await order.tapProduct('Pancit');
    await stepper.increase(2);
    await expect(stepper.line).toHaveText('Pancit ×3');
    await expect(order.cart.checkoutButton).toContainText('3 items · ₱360.00');
    await stepper.decrease();
    await expect(stepper.line).toHaveText('Pancit ×2');
    await expect(order.cart.checkoutButton).toContainText('2 items · ₱240.00');
  });

  test('− at ×1 removes the line, and Undo puts it back where it was', { tag: '@regression' }, async ({ orderPage: order, checkoutPage: checkout }) => {
    const stepper = order.cart.stepper;
    await order.tapProduct('Pancit');
    await order.tapProduct('Lomi');
    await order.tapProduct('Pancit'); // Pancit ×2 is the last line, listed first
    await stepper.decrease(2);
    await expect(stepper.undoToast).toHaveText(/^Removed Pancit\./);
    await expect(order.cart.checkoutButton).toContainText('1 item · ₱10.03');

    await stepper.undo();
    await expect(stepper.undoToast).toHaveCount(0);
    await expect(stepper.line).toHaveText('Pancit ×1');
    await expect(order.cart.checkoutButton).toContainText('2 items · ₱130.03');
    await order.cart.checkout();
    await expect(checkout.lineAt(0)).toContainText('Pancit');
    await expect(checkout.lineAt(1)).toContainText('Lomi');
  });

  test('after − removes the last line, the stepper moves to the previous line', { tag: '@regression' }, async ({ orderPage: order }) => {
    const stepper = order.cart.stepper;
    await order.tapProduct('Pancit');
    await order.chooseCategory('Drinks');
    await order.tapProduct('Iced tea');
    await expect(stepper.line).toHaveText('Iced tea ×1');
    await stepper.decrease();
    await expect(stepper.line).toHaveText('Pancit ×1');
    await stepper.decrease();
    await expect(stepper.root).toHaveCount(0);
    await expect(order.cart.emptyHint).toBeVisible();
    await expect(stepper.undoToast).toHaveText(/^Removed Pancit\./);
  });

  test('works on a product with options: + repeats the same choice, − takes it off', { tag: '@regression' }, async ({ orderPage: order, checkoutPage: checkout }) => {
    const stepper = order.cart.stepper;
    await order.tapProduct('Milktea');
    await order.optionSheet.add(['Okinawa', '700ml']);
    await expect(stepper.line).toHaveText('Milktea – Okinawa, 700ml ×1');
    await stepper.increase();
    await expect(order.cart.checkoutButton).toContainText('2 items · ₱218.00');
    await stepper.decrease();
    await expect(stepper.line).toHaveText('Milktea – Okinawa, 700ml ×1');
    await order.cart.checkout();
    await expect(checkout.quantityOf('Milktea – Okinawa, 700ml')).toHaveText('1');
  });

  test('a Senior-marked line keeps its discount and it recalculates', { tag: '@regression' }, async ({ orderPage: order, checkoutPage: checkout }) => {
    await order.tapProduct('Pancit');
    await order.cart.checkout();
    await checkout.showDiscounts();
    await checkout.markDiscount('Pancit', 'Senior');
    await expect(checkout.amountDue).toHaveText('₱96.00');

    await order.open();
    await expect(order.cart.stepper.line).toHaveText('Pancit (Senior) ×1');
    await order.cart.stepper.increase();
    await expect(order.cart.stepper.line).toHaveText('Pancit (Senior) ×2');
    await order.cart.checkout();
    await expect(checkout.totals).toContainText('Discount−₱48.00');
    await expect(checkout.amountDue).toHaveText('₱192.00');
  });

  test('the Undo offer goes away after about 5 seconds', { tag: '@regression' }, async ({ orderPage: order, page }) => {
    await page.clock.install();
    await order.tapProduct('Pancit');
    await order.cart.stepper.decrease();
    await expect(order.cart.stepper.undoToast).toBeVisible();
    await page.clock.runFor(4_000);
    await expect(order.cart.stepper.undoToast).toBeVisible();
    await page.clock.runFor(1_500);
    await expect(order.cart.stepper.undoToast).toHaveCount(0);
  });
});
