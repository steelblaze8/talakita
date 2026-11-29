/** Interim seller seed menu (DECISIONS D41): preselected on first setup, never duplicated. */
import { expect, test, type Page } from '@playwright/test';
import { expectNoBannedWords, finishOnboarding, gotoProducts, onboardUntilProducts } from './support.ts';

const seed = (page: Page) => page.getByRole('region', { name: 'Review Our menu' });
const added = (page: Page) => page.getByRole('list', { name: 'Products added' });
const productRow = (page: Page, name: string) => page.getByRole('button', { name: `Edit ${name}` });

async function toProductsStep(page: Page) {
  await onboardUntilProducts(page, { business: 'Juice & Wraps' });
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Choose a starter menu' })).toBeVisible();
}

test('fresh install: the seller’s menu is preselected; using it saves 5 products at the real prices', async ({ page }) => {
  await toProductsStep(page);
  for (const name of ['Piña Colada', 'Hibiscus', 'Lemon', 'Cheese & Beef Quesadilla', 'Pita Wrap']) {
    await expect(seed(page).getByRole('checkbox', { name, exact: true })).toBeChecked();
  }
  await expect(seed(page).getByLabel('Price of Piña Colada')).toHaveValue('130.00');
  await expect(seed(page)).toContainText('Flavor: Plain, Flavored');
  await expect(seed(page)).toContainText('These are your prices.');
  await expect(seed(page)).not.toContainText('Check price');
  await expect(page.getByRole('button', { name: 'Start blank' })).toBeVisible();
  await expectNoBannedWords(page);

  await seed(page).getByRole('button', { name: 'Use this menu (5)' }).click();
  await expect(page.getByText('5 products added from your menu.')).toBeVisible();
  await expect(added(page).getByRole('listitem')).toHaveText([
    /Piña Colada.*₱130\.00/,
    /Hibiscus.*₱100\.00/,
    /Lemon.*₱80\.00/,
    /Cheese & Beef Quesadilla.*₱150\.00/,
    /Pita Wrap.*₱120\.00/,
  ]);
  await expect(added(page)).not.toContainText('Check price');
  await finishOnboarding(page);

  // Lemon + Flavored = ₱100.00 on the order line.
  await expect(page.getByRole('tab')).toHaveText(['Drinks', 'Food']);
  await page.getByRole('button', { name: /^Lemon, from ₱80\.00/ }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByRole('button', { name: 'Plain' })).toHaveAttribute('aria-pressed', 'true');
  await sheet.getByRole('button', { name: /^Flavored/ }).click();
  await expect(page.getByTestId('option-unit-price')).toHaveText('₱100.00');
  await sheet.getByRole('button', { name: 'Add to order' }).click();
  await page.getByRole('button', { name: /Checkout ›/ }).click();
  await expect(page.getByRole('listitem', { name: 'Lemon – Flavored', exact: true })).toContainText('₱100.00 × 1');

  // A second launch doesn't add the seed again.
  await page.reload();
  await gotoProducts(page);
  await expect(page.getByText('5 on the order screen')).toBeVisible();
  await expect(page.getByText(/prices? to check/)).toHaveCount(0);
});

test('the preselected menu is still editable, and an edited price survives reloads', async ({ page }) => {
  await toProductsStep(page);
  await seed(page).getByRole('checkbox', { name: 'Pita Wrap', exact: true }).uncheck();
  await seed(page).getByLabel('Price of Hibiscus').fill('105');
  await seed(page).getByRole('button', { name: 'Use this menu (4)' }).click();
  await expect(added(page).getByRole('listitem')).toHaveCount(4);
  await expect(added(page)).not.toContainText('Pita Wrap');
  await finishOnboarding(page);

  await gotoProducts(page);
  await expect(productRow(page, 'Hibiscus')).toContainText('₱105.00');
  await productRow(page, 'Hibiscus').click();
  await page.getByRole('listitem', { name: 'Editing Hibiscus' }).getByLabel('Price (₱)', { exact: true }).fill('115');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(productRow(page, 'Hibiscus')).toContainText('₱115.00');

  await page.reload();
  await gotoProducts(page);
  await expect(productRow(page, 'Hibiscus')).toContainText('₱115.00');
  await expect(page.getByText('4 on the order screen')).toBeVisible();
  // Add from template shows the seller's menu with what's already on the phone marked.
  await page.getByRole('button', { name: 'Add from template' }).click();
  await page.getByRole('button', { name: /^Our menu/ }).click();
  await expect(page.getByRole('region', { name: 'Review Our menu' }).getByRole('button', { name: 'Add selected (1)' })).toBeEnabled();
});

test('Start blank skips the seed', async ({ page }) => {
  await toProductsStep(page);
  await finishOnboarding(page, [{ name: 'Lugaw', price: '30', category: 'Meals' }]);
  await gotoProducts(page);
  await expect(page.getByText('1 on the order screen')).toBeVisible();
});
