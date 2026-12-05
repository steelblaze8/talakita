/** Interim seller seed menu (DECISIONS D41): preselected on first setup, never duplicated. These test the setup flow. */
import { expect, test } from '../../fixtures/index.ts';
import { CheckPriceBadge } from '../../components/CheckPriceBadge.ts';

test.describe('seed menu on first setup', () => {
  test.beforeEach(async ({ app }) => {
    await app.onboarding.answerUntilProducts({ business: 'Juice & Wraps' });
  });

  test('a fresh install has the seller’s menu preselected, and using it saves 5 products at the real prices', { tag: '@regression' }, async ({ app, page }) => {
    const setup = app.onboarding;
    await expect(setup.heading('Choose a starter menu')).toBeVisible();
    const seed = setup.templates;
    for (const name of ['Piña Colada', 'Hibiscus', 'Lemon', 'Cheese & Beef Quesadilla', 'Pita Wrap']) {
      await expect(seed.checkbox(name)).toBeChecked();
    }
    await expect(seed.review('Our menu')).toBeVisible();
    await expect(seed.price('Piña Colada')).toHaveValue('130.00');
    await expect(seed.root).toContainText('Flavor: Plain, Flavored');
    await expect(seed.root).toContainText('These are your prices.');
    await expect(seed.root).not.toContainText(CheckPriceBadge.TEXT);
    await expect(setup.startBlankButton).toBeVisible();
    await expect(page).toHaveNoBannedWords();

    await seed.submit('Use this menu', 5);
    await expect(setup.notice('5 products added from your menu.')).toBeVisible();
    await expect(setup.productsAddedItems).toHaveText([
      /Piña Colada.*₱130\.00/,
      /Hibiscus.*₱100\.00/,
      /Lemon.*₱80\.00/,
      /Cheese & Beef Quesadilla.*₱150\.00/,
      /Pita Wrap.*₱120\.00/,
    ]);
    await expect(setup.productsAdded).not.toContainText(CheckPriceBadge.TEXT);
    await setup.finish();

    // Lemon + Flavored = ₱100.00 on the order line.
    const order = app.order;
    await expect(order.categoryTabs).toHaveText(['All', 'Drinks', 'Food']);
    await order.tapProduct('Lemon');
    await expect(order.optionSheet.option('Plain')).toHaveAttribute('aria-pressed', 'true');
    await order.optionSheet.choose('Flavored');
    await expect(order.optionSheet.unitPrice).toHaveText('₱100.00');
    await order.optionSheet.add([]);
    await order.cart.checkout();
    await expect(app.checkout.line('Lemon – Flavored')).toContainText('₱100.00 × 1');

    // A second launch doesn't add the seed again.
    await page.reload();
    await app.products.open();
    await expect(app.products.summary).toContainText('5 on the order screen');
    await expect(app.products.pricesToCheck).toHaveCount(0);
  });

  test('the preselected menu is editable, and an edited price survives reloads', { tag: '@regression' }, async ({ app, page }) => {
    const seed = app.onboarding.templates;
    await seed.untick('Pita Wrap');
    await seed.setPrice('Hibiscus', '105');
    await seed.submit('Use this menu', 4);
    await expect(app.onboarding.productsAddedItems).toHaveCount(4);
    await expect(app.onboarding.productsAdded).not.toContainText('Pita Wrap');
    await app.onboarding.finish();

    const products = app.products;
    await products.open();
    await expect(products.productRow('Hibiscus')).toContainText('₱105.00');
    await products.edit('Hibiscus');
    await app.editor('Hibiscus').setPrice('115');
    await app.editor('Hibiscus').save();
    await expect(products.productRow('Hibiscus')).toContainText('₱115.00');

    await page.reload();
    await products.open();
    await expect(products.productRow('Hibiscus')).toContainText('₱115.00');
    await expect(products.summary).toContainText('4 on the order screen');
    // Add from template shows the seller's menu with what's already on the phone marked.
    await products.openTemplate('Our menu');
    await expect(products.templates.submitButton('Add selected', 1)).toBeEnabled();
  });

  test('Start blank skips the seed', { tag: '@regression' }, async ({ app }) => {
    await app.onboarding.startBlank();
    await app.onboarding.addProduct({ name: 'Lugaw', price: '30', category: 'Meals' });
    await app.onboarding.finish();
    await app.products.open();
    await expect(app.products.summary).toContainText('1 on the order screen');
  });
});
