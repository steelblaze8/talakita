/** Product options at the order screen (HANDOFF_v2 §2.8). Milktea's options are seeded, not built in the editor. */
import { expect, test } from '../../fixtures/index.ts';
import { MILKTEA } from '../../data/builders.ts';

test.describe('product options', () => {
  test.beforeEach(async ({ seedApp }) => {
    await seedApp({ menu: [{ name: 'Pancit', price: 120, category: 'Meals' }, MILKTEA] });
  });

  test('choosing options adds the right line, price and slip; a simple product is still one tap', { tag: '@smoke' }, async ({ orderPage: order, app, page }) => {
    const sheet = order.optionSheet;
    await expect(order.productTile('Milktea')).toContainText('from ₱89.00');
    await order.tapProduct('Milktea');
    await expect(sheet.root).toBeVisible();
    // Defaults preselected: 500ml; required Flavor still missing.
    await expect(sheet.option('500ml')).toHaveAttribute('aria-pressed', 'true');
    await expect(sheet.addButton).toBeDisabled();
    await expect(sheet.status).toHaveText('Choose Flavor to add.');
    await expect(sheet.unitPrice).toHaveText('₱89.00');

    await sheet.choose('Okinawa', '700ml', 'Pearls');
    await expect(sheet.unitPrice).toHaveText('₱119.00');
    await expect(sheet.addButton).toBeEnabled();
    await expect(page).toHaveNoBannedWords();
    await sheet.add([]);

    await order.tapProduct('Pancit'); // simple product: one tap, no sheet
    await expect(sheet.root).toBeHidden();
    await expect(order.cart.reviewButton).toContainText('2 items · ₱239.00');

    await order.cart.review();
    const line = app.review.line('Milktea – Okinawa, 700ml, Pearls');
    await expect(line).toContainText('Okinawa, 700ml, Pearls');
    await expect(line).toContainText('₱119.00 × 1');
    await app.review.save();
    await order.viewSlip();
    await expect(app.slip.slip).toContainText('1 × Milktea – Okinawa, 700ml, Pearls');
    await expect(app.slip.amountDue).toHaveText('₱239.00');
  });

  test('two flavors make two lines, the same choice merges, and the stepper + adds another', { tag: '@regression' }, async ({ orderPage: order, app }) => {
    await expect(order.cart.stepper.root).toHaveCount(0); // hidden when the cart is empty
    await order.tapProduct('Milktea');
    await order.optionSheet.add(['Okinawa']);
    await order.tapProduct('Milktea');
    await order.optionSheet.add(['Wintermelon', '700ml']);
    await order.tapProduct('Milktea');
    await order.optionSheet.add(['Okinawa'], 2); // merges with the first line → 3

    await expect(order.cart.stepper.increaseButtonFor('Milktea – Okinawa, 500ml')).toBeVisible();
    await order.cart.stepper.increase(); // → 4

    await order.cart.review();
    await expect(app.review.linesNamed(/^Milktea – /)).toHaveCount(2);
    await expect(app.review.quantityOf('Milktea – Okinawa, 500ml')).toHaveText('4');
    await expect(app.review.quantityOf('Milktea – Wintermelon, 700ml')).toHaveText('1');
  });

  test('long-press opens the sheet while a required group has no default, and adds at once when it has one', { tag: '@regression' }, async ({ orderPage: order, app }) => {
    await order.longPressToOpenSheet('Milktea');
    await expect(order.optionSheet.root).toBeVisible();
    await order.optionSheet.cancel();

    await app.products.open();
    await app.products.edit('Milktea');
    await app.editor('Milktea').makeDefault('Flavor', 0);
    await app.editor('Milktea').saveOptions();

    await order.open();
    await order.longPressToQuickAdd('Milktea');
    await expect(order.optionSheet.root).toBeHidden();
    await expect(order.cart.reviewButton).toContainText('1 item · ₱89.00');
    await expect(order.cart.stepper.line).toHaveText('Milktea – Okinawa, 500ml ×1');
  });

  test('a later option price change leaves history alone, and Sales by option counts the sale', { tag: '@regression' }, async ({ orderPage: order, app }) => {
    await order.tapProduct('Milktea');
    await order.optionSheet.add(['Okinawa', '700ml']);
    await order.cart.review();
    await app.review.save();
    await order.viewSlip();
    await expect(app.slip.amountDue).toHaveText('₱109.00');
    await app.slip.startNewOrder();

    await app.products.open();
    await app.products.edit('Milktea');
    await app.editor('Milktea').setOptionPrice('Size', 1, '30');
    await app.editor('Milktea').saveOptions();

    await app.history.open();
    await expect(app.history.latestOrders.first()).toContainText('Milktea – Okinawa, 700ml ×1');
    await expect(app.history.latestOrders.first()).toContainText('₱109.00');

    await order.open();
    await order.tapProduct('Milktea');
    await order.optionSheet.choose('Okinawa', '700ml');
    await expect(order.optionSheet.unitPrice).toHaveText('₱119.00');
    await order.optionSheet.cancel();

    await app.reports.open();
    await expect(app.reports.optionTable('Flavor')).toContainText('Okinawa1₱109.00');
    await expect(app.reports.optionTable('Size')).toContainText('700ml1₱109.00');
  });

  test('a hidden option is not offered for new orders', { tag: '@regression' }, async ({ orderPage: order, app }) => {
    await app.products.open();
    await app.products.edit('Milktea');
    await app.editor('Milktea').hideOption('Wintermelon'); // saved options can be hidden, not removed
    await app.editor('Milktea').saveOptions();
    await order.open();
    await order.tapProduct('Milktea');
    await expect(order.optionSheet.option('Okinawa')).toBeVisible();
    await expect(order.optionSheet.option('Wintermelon')).toHaveCount(0);
  });
});
