/** Order screen (HANDOFF §6.2): tap to add, long-press for quantity, custom items, the cart bar. */
import { expect, test } from '../../fixtures/index.ts';

test.describe('order screen', () => {
  test('[F3-08] a typical sale takes 4 taps (item, Review, Paid, Done) and the slip is one tap away', { tag: '@smoke' }, async ({ seededMenu: order, reviewPage, slipPage, page }) => {
    let taps = 0;
    await order.tapProduct('Pancit'); taps++;
    await order.cart.review(); taps++;
    await reviewPage.paid(); taps++;
    await reviewPage.paymentSheet.done(); taps++;
    expect(taps).toBeLessThanOrEqual(4);

    await expect(order.savedNote).toContainText('Saved · Paid · ₱120.00');
    await order.viewSlip();
    await expect(slipPage.savedMessage).toBeVisible();
    await expect(slipPage.slip).toContainText("Grumpy's Food Stall"); // the business's full name (specs/v4 F3-09)
    await expect(slipPage.slip).toContainText("Ana's phone");
    await expect(slipPage.slip).toContainText('1 × Pancit');
    await expect(slipPage.amountDue).toHaveText('₱120.00');
    await expect(slipPage.footer).toHaveText('This is not an official receipt/invoice.');
    await expect(page).toHaveNoBannedWords();

    await slipPage.startNewOrder();
    await expect(order.cart.emptyHint).toBeVisible();
  });

  test('taps add up, the bar shows count and total, and categories switch', { tag: '@regression' }, async ({ seededMenu: order }) => {
    await order.tapProduct('Pancit', 2);
    await order.tapProduct('Lomi');
    await order.chooseCategory('Drinks');
    await expect(order.productTile('Pancit')).toHaveCount(0);
    await order.tapProduct('Iced tea');
    await expect(order.cart.reviewButton).toContainText('4 items · ₱285.03');
    await order.chooseCategory('Meals');
    await expect(order.productTile('Pancit')).toHaveAccessibleName(/2 in order/);
  });

  test('long-press sets the quantity, and quantity 0 removes the product', { tag: '@regression' }, async ({ seededMenu: order }) => {
    await order.longPressToOpenSheet('Pancit');
    await expect(order.quantitySheet('Pancit').root).toBeVisible();
    await order.quantitySheet('Pancit').quantity.fill('5');
    await order.quantitySheet('Pancit').setButton.click();
    await expect(order.quantitySheet('Pancit').root).toBeHidden();
    await expect(order.cart.reviewButton).toContainText('5 items · ₱600.00');

    await order.setQuantity('Pancit', 0);
    await expect(order.cart.emptyHint).toBeVisible();
  });

  test('a custom item is added to the order, and can be saved to products', { tag: '@regression' }, async ({ seededMenu: order, reviewPage, slipPage, productsPage }) => {
    const sheet = order.customItemSheet;
    await order.openCustomItem();
    await sheet.submit();
    await expect(sheet.error).toHaveText('Enter a price like 120 or 35.50.');
    await sheet.fill({ price: '25', qty: 2 });
    await sheet.submit();
    await expect(order.cart.reviewButton).toContainText('2 items · ₱50.00');

    await order.openCustomItem();
    await sheet.fill({ price: '15', saveToProducts: { category: 'Add-ons' } });
    await sheet.submit();
    await expect(sheet.error).toHaveText('Enter a name to save it to products.');
    await sheet.fill({ name: 'Extra rice' });
    await sheet.submit();
    await expect(order.cart.reviewButton).toContainText('3 items · ₱65.00');
    await expect(order.categoryTab('Add-ons')).toBeVisible();

    await order.cart.review();
    await expect(reviewPage.line('Custom item')).toContainText('₱25.00 × 2');
    await reviewPage.save();
    await order.viewSlip();
    await expect(slipPage.slip).toContainText('2 × Custom item');
    await expect(slipPage.slip).toContainText('1 × Extra rice');

    await productsPage.open();
    await expect(productsPage.category('Add-ons')).toContainText('Extra rice');
  });

  test('with no products yet, the first sale uses a custom item', { tag: '@regression' }, async ({ onboardedApp: order, reviewPage, slipPage }) => {
    await expect(order.noProductsHint).toBeVisible();
    await order.addCustomItem({ price: '50' });
    await order.cart.review();
    await reviewPage.save();
    await order.viewSlip();
    await expect(slipPage.amountDue).toHaveText('₱50.00');
  });
});
