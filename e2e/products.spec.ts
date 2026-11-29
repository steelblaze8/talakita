import { expect, test, type Page } from '@playwright/test';
import {
  MENU,
  addProduct,
  disableShareSheet,
  expectNoBannedWords,
  fakeShareSheet,
  fileFromDownload,
  lastSharedFile,
  finishOnboarding,
  gotoProducts,
  onboard,
  onboardUntilProducts,
} from './support.ts';

const mealsRows = (page: Page) => page.getByRole('region', { name: 'Meals' }).getByRole('listitem');

test.describe('products screen', () => {
  test.beforeEach(async ({ page }) => {
    await onboard(page, { products: MENU });
    await gotoProducts(page);
  });

  test('add a product from the products screen', async ({ page }) => {
    await page.getByRole('button', { name: '+ Add product' }).click();
    await addProduct(page, { name: 'Extra rice', price: '15', category: 'Add-ons' });
    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect(page.getByRole('region', { name: 'Add-ons' })).toContainText('Extra rice');
    await expect(page.getByText('4 on the order screen')).toBeVisible();
  });

  test('edit price and name', async ({ page }) => {
    await page.getByRole('button', { name: 'Edit Pancit' }).click();
    const form = page.getByRole('listitem', { name: 'Editing Pancit' });
    await form.getByLabel('Product name').fill('Pancit Canton');
    await form.getByLabel('Price (₱)').fill('130');
    await form.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(mealsRows(page).first()).toHaveText(/Pancit Canton\s*₱130\.00/);
  });

  test('hide and show: hidden products stay listed but are marked', async ({ page }) => {
    await page.getByRole('button', { name: 'Edit Lomi' }).click();
    await page.getByRole('button', { name: 'Hide from order screen' }).click();
    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect(page.getByText('2 on the order screen, 1 hidden')).toBeVisible();
    await expect(mealsRows(page).nth(1)).toContainText('Hidden');

    await page.getByRole('button', { name: 'Edit Lomi' }).click();
    await page.getByRole('button', { name: 'Show on order screen' }).click();
    await expect(page.getByText('3 on the order screen')).toBeVisible();
  });

  test('reorder within a category', async ({ page }) => {
    await page.getByRole('button', { name: 'Edit Pancit' }).click();
    await expect(page.getByRole('button', { name: 'Move Pancit up' })).toBeDisabled();
    await page.getByRole('button', { name: 'Move Pancit down' }).click();
    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect(mealsRows(page)).toHaveText([/Lomi/, /Pancit/]);
    await page.reload();
    await expect(mealsRows(page)).toHaveText([/Lomi/, /Pancit/]);
  });

  test('no banned words on the products screen', async ({ page }) => {
    await page.getByRole('button', { name: 'Edit Pancit' }).click();
    await expectNoBannedWords(page);
  });
});

/**
 * Android: the download fallback. iPhone: the share sheet (what Safari uses;
 * Playwright's WebKit also can't save blob downloads).
 */
async function shareMenu(page: Page, browserName: string) {
  const click = () => page.getByRole('button', { name: 'Share menu' }).click();
  if (browserName === 'webkit') {
    const sharedCount = () => page.evaluate(() => (window as unknown as { __shared: unknown[] }).__shared.length);
    const before = await sharedCount();
    await click();
    await expect.poll(sharedCount).toBe(before + 1);
    await expect(page.getByText('Menu file: Shared.')).toBeVisible();
    return lastSharedFile(page);
  }
  const [download] = await Promise.all([page.waitForEvent('download'), click()]);
  await expect(page.getByText('Menu file: Saved to your Downloads.')).toBeVisible();
  return fileFromDownload(download);
}

test('menu sharing: main phone to second phone during setup, then a price update', async ({ browser, browserName }) => {
  const phoneA = await browser.newContext();
  const phoneB = await browser.newContext();
  const a = await phoneA.newPage();
  const b = await phoneB.newPage();
  await (browserName === 'webkit' ? fakeShareSheet(a) : disableShareSheet(a));

  await onboard(a, { staff: 'Main phone', products: MENU });
  await gotoProducts(a);
  const menuFile = await shareMenu(a, browserName);
  expect(menuFile.name).toMatch(/^talakita-menu-main-phone-\d{8}-\d{4}\.json$/);

  await onboardUntilProducts(b, { staff: "Ben's phone", mainPhone: false });
  await b.getByTestId('file-input').setInputFiles(menuFile);
  await expect(b.getByText('Menu imported: 3 new, 0 updated.')).toBeVisible();
  await b.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(b.getByRole('list', { name: 'Products added' }).getByRole('listitem')).toHaveCount(3);
  await finishOnboarding(b);
  await expect(b.getByRole('tab')).toHaveText(['Meals', 'Drinks']);

  // Main phone changes a price and shares again; second phone picks it up.
  await a.getByRole('button', { name: 'Edit Pancit' }).click();
  await a.getByRole('listitem', { name: 'Editing Pancit' }).getByLabel('Price (₱)').fill('125');
  await a.getByRole('button', { name: 'Save', exact: true }).click();
  const menuFile2 = await shareMenu(a, browserName);

  await gotoProducts(b);
  await b.getByTestId('file-input').setInputFiles(menuFile2);
  await expect(b.getByText('Menu imported: 0 new, 1 updated.')).toBeVisible();
  await expect(mealsRows(b).first()).toHaveText(/Pancit\s*₱125\.00/);

  // Importing a non-TalaKita file explains the problem.
  await b.getByTestId('file-input').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{}') });
  await expect(b.getByText('This file is not a TalaKita backup.')).toBeVisible();

  await phoneA.close();
  await phoneB.close();
});
