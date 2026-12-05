/** First-run setup (HANDOFF §6.1). These specs test the setup flow itself, so they click through it. */
import { expect, test } from '../../fixtures/index.ts';
import { MENU, asTyped } from '../../data/builders.ts';
import { MENU_FILE } from '../../data/files.ts';
import { readSettings } from '../../utils/idb.ts';

test.describe('first-run setup', () => {
  test('first load shows the brand and setup step 1', { tag: '@regression' }, async ({ app, page }) => {
    await app.onboarding.open();
    await expect(app.onboarding.brandHeading).toBeVisible();
    await expect(app.onboarding.categoryLabel).toBeVisible();
    await expect(app.onboarding.stepCount(1)).toBeVisible();
    await expect(page).toHaveNoBannedWords();
  });

  test('full setup with products lands on the order screen and persists', { tag: '@regression' }, async ({ app, page }) => {
    await app.onboarding.complete({}, asTyped(MENU));
    await expect(app.order.today).toContainText('Today:');
    await expect(app.order.categoryTabs).toHaveText(['All', 'Meals', 'Drinks']);

    await page.reload();
    await expect(app.order.heading).toHaveText("Aling Nena's Carinderia");

    await app.products.open();
    await expect(app.products.rowsIn('Meals')).toHaveText([/Pancit\s*₱120\.00/, /Lomi\s*₱10\.03/]);
    await expect(app.products.rowsIn('Drinks')).toHaveText([/Iced tea\s*₱35\.00/]);
    await expect(page).toHaveNoBannedWords();
  });

  test('names are required, and Back keeps the answers', { tag: '@regression' }, async ({ app, page }) => {
    const setup = app.onboarding;
    await setup.open();
    await expect(setup.stepCount(1)).toBeVisible();
    await expect(page).toHaveNoBannedWords();
    await setup.next();
    await expect(setup.error).toHaveText('Please fill this in.');

    await setup.enterBusinessNameWithEnterKey('Kusina ni Ana'); // Enter also advances
    await expect(setup.stepCount(2)).toBeVisible();
    await setup.back();
    await expect(setup.businessName).toHaveValue('Kusina ni Ana');
  });

  test('products are optional', { tag: '@regression' }, async ({ app }) => {
    await app.onboarding.answerUntilProducts();
    await expect(app.onboarding.skipButton).toBeVisible();
    await app.onboarding.finish();
    await expect(app.order.noProductsHint).toBeVisible();
  });

  test('the product form checks names and prices (Start blank)', { tag: '@regression' }, async ({ app }) => {
    const setup = app.onboarding;
    await setup.answerUntilProducts();
    await expect(setup.heading('Choose a starter menu')).toBeVisible();
    await setup.startBlank();
    await setup.productForm.submit();
    await expect(setup.productForm.error).toHaveText('Enter a product name.');
    await setup.productForm.fill({ name: 'Halo-halo' });
    for (const bad of ['abc', '1.234', '-5']) {
      await setup.productForm.fill({ price: bad });
      await setup.productForm.submit();
      // v4 (F2-08): the price is per business, so the message names it.
      await expect(setup.productForm.error).toHaveText("Enter the price at Grumpy's, like 120 or 35.50.");
    }
    await setup.productForm.fill({ price: '₱1,250.5' });
    await setup.productForm.submit();
    await expect(setup.productsAdded).toContainText('₱1,250.50');
    await expect(setup.productsAdded).toContainText('Other'); // default category
  });

  test('the tax choice is saved', { tag: '@regression' }, async ({ app, page }) => {
    await app.onboarding.complete({ tax: /8% option/ });
    expect((await readSettings(page))?.taxRegime).toBe('eight');
  });

  test('restore during setup rejects a menu file and stays on step 1', { tag: '@regression' }, async ({ app }) => {
    await app.onboarding.open();
    await app.onboarding.restoreFrom(MENU_FILE);
    await expect(app.onboarding.error).toContainText('This is not a full backup');
    await expect(app.onboarding.stepCount(1)).toBeVisible();
  });
});
