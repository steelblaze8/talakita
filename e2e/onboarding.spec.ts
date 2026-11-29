import { expect, test } from '@playwright/test';
import { MENU, expectNoBannedWords, finishOnboarding, gotoProducts, onboard, onboardUntilProducts } from './support.ts';

test.describe('first-run setup', () => {
  test('full setup with products lands on the home screen and persists', async ({ page }) => {
    await onboard(page, { products: MENU });
    await expect(page.getByTestId('today')).toContainText('Today:');
    await expect(page.getByRole('tab')).toHaveText(['Meals', 'Drinks']);

    await page.reload();
    await expect(page.getByRole('heading', { level: 1, name: "Aling Nena's Carinderia" })).toBeVisible();

    await gotoProducts(page);
    const meals = page.getByRole('region', { name: 'Meals' });
    await expect(meals.getByRole('listitem')).toHaveText([/Pancit\s*₱120\.00/, /Lomi\s*₱10\.03/]);
    await expect(page.getByRole('region', { name: 'Drinks' }).getByRole('listitem')).toHaveText([/Iced tea\s*₱35\.00/]);
    await expectNoBannedWords(page);
  });

  test('required names, Back keeps answers', async ({ page }) => {
    await page.goto('./');
    await expect(page.getByText('Step 1 of 6')).toBeVisible();
    await expectNoBannedWords(page);
    await page.getByRole('button', { name: 'Next' }).click();
    await expect(page.getByRole('alert')).toHaveText('Please fill this in.');

    await page.getByLabel('Business name').fill('Kusina ni Ana');
    await page.getByLabel('Business name').press('Enter'); // Enter also advances
    await expect(page.getByText('Step 2 of 6')).toBeVisible();
    await page.getByRole('button', { name: 'Back' }).click();
    await expect(page.getByLabel('Business name')).toHaveValue('Kusina ni Ana');
  });

  test('products are optional', async ({ page }) => {
    await onboardUntilProducts(page);
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Skip for now' })).toBeVisible();
    await finishOnboarding(page);
    await expect(page.getByText(/No products yet/)).toBeVisible();
  });

  test('price and name validation on the product form (Start blank)', async ({ page }) => {
    await onboardUntilProducts(page);
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Choose a starter menu' })).toBeVisible();
    await page.getByRole('button', { name: 'Start blank' }).click();
    await page.getByRole('button', { name: 'Add product', exact: true }).click();
    await expect(page.getByRole('alert')).toHaveText('Enter a product name.');
    await page.getByLabel('Product name').fill('Halo-halo');
    for (const bad of ['abc', '1.234', '-5']) {
      await page.getByLabel('Price (₱)').fill(bad);
      await page.getByRole('button', { name: 'Add product', exact: true }).click();
      await expect(page.getByRole('alert')).toHaveText('Enter a price like 120 or 35.50.');
    }
    await page.getByLabel('Price (₱)').fill('₱1,250.5');
    await page.getByRole('button', { name: 'Add product', exact: true }).click();
    await expect(page.getByRole('list', { name: 'Products added' })).toContainText('₱1,250.50');
    await expect(page.getByRole('list', { name: 'Products added' })).toContainText('Other'); // default category
  });

  test('tax choice is saved', async ({ page }) => {
    await onboard(page, { tax: /8% option/ });
    const taxRegime = await page.evaluate(
      () =>
        new Promise<string>((resolve, reject) => {
          const req = indexedDB.open('talakita');
          req.onsuccess = () => {
            const get = req.result.transaction('settings').objectStore('settings').get('settings');
            get.onsuccess = () => resolve(get.result.taxRegime);
            get.onerror = () => reject(get.error);
          };
        }),
    );
    expect(taxRegime).toBe('eight');
  });
});
