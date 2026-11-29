/** HANDOFF_v2 §3.6 E2E: starter menus, Check price, Add from template, CSV import, custom menu file. */
import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  captureFile,
  expectNoBannedWords,
  finishOnboarding,
  gotoProducts,
  gotoTab,
  onboard,
  onboardUntilProducts,
  prepareFileSharing,
} from './support.ts';

const next = (page: Page) => page.getByRole('button', { name: 'Next', exact: true }).click();
const review = (page: Page) => page.getByRole('region', { name: /^Review / });
const row = (scope: Page | Locator, name: string) => scope.getByRole('listitem').filter({ hasText: name });
const addedList = (page: Page) => page.getByRole('list', { name: 'Products added' });
const productRow = (page: Page, name: string) => page.getByRole('button', { name: `Edit ${name}` });

/** Onboarding with the Milktea template: untick 2, edit 1 price, use the menu, finish setup. */
async function onboardWithMilktea(page: Page) {
  await onboardUntilProducts(page, { business: 'Tea Corner' });
  await next(page);
  await expect(page.getByRole('heading', { name: 'Choose a starter menu' })).toBeVisible();
  await expectNoBannedWords(page);
  await page.getByRole('button', { name: /^Milktea shop/ }).click();
  await expect(review(page)).toBeVisible();
  await expect(row(review(page), 'Classic Milktea')).toContainText('Flavor: Okinawa, Wintermelon');
  await review(page).getByRole('checkbox', { name: 'Yakult Fruit Tea', exact: true }).uncheck();
  await review(page).getByRole('checkbox', { name: 'Siomai (4 pcs)', exact: true }).uncheck();
  await review(page).getByLabel('Price of Fries').fill('65');
  await review(page).getByRole('button', { name: 'Use this menu (4)' }).click();

  const added = page.getByRole('list', { name: 'Products added' });
  await expect(added.getByRole('listitem')).toHaveCount(4);
  await expect(added).not.toContainText('Yakult');
  await expect(added).not.toContainText('Siomai');
  await expect(row(addedList(page), 'Fries')).not.toContainText('Check price');
  await expect(row(addedList(page), 'Classic Milktea')).toContainText('Check price');
  await finishOnboarding(page);
  await expect(page.getByRole('heading', { level: 1, name: 'Tea Corner' })).toBeVisible();
}

test.describe('starter menus', () => {
  test('Milktea template: only checked items saved, edited price has no badge; "Price is correct" clears one', async ({ page }) => {
    await onboardWithMilktea(page);
    // Order grid: unconfirmed prices get a subtle dot; template options work.
    await expect(page.getByRole('tab')).toHaveText(['Milktea', 'Fruit Tea', 'Snacks']);
    await expect(page.locator('.product-tile .price-dot')).toHaveCount(2); // Classic + Cream Cheese Milktea on this tab

    await gotoProducts(page);
    await expect(page.getByText('3 prices to check')).toBeVisible();
    await expect(productRow(page, 'Fries')).not.toContainText('Check price');
    await expect(productRow(page, 'Fruit Tea')).toContainText('Check price');

    await productRow(page, 'Fruit Tea').click();
    await page.getByRole('button', { name: 'Price is correct' }).click();
    await page.getByRole('button', { name: 'Cancel' }).first().click();
    await expect(page.getByText('2 prices to check')).toBeVisible();
    await expect(productRow(page, 'Fruit Tea')).not.toContainText('Check price');

    // Editing the price also clears it.
    await productRow(page, 'Classic Milktea').click();
    await page.getByRole('listitem', { name: 'Editing Classic Milktea' }).getByLabel('Price (₱)', { exact: true }).fill('95');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByText('1 price to check')).toBeVisible();
    await expectNoBannedWords(page);
  });

  test('Add from template later never duplicates; Already added rows are shown', async ({ page }) => {
    await onboardWithMilktea(page);
    await gotoProducts(page);
    await page.getByRole('button', { name: 'Add from template' }).click();
    await page.getByRole('button', { name: /^Milktea shop/ }).click();
    await expect(row(review(page), 'Classic Milktea')).toContainText('Already added');
    await expect(review(page).getByRole('checkbox', { name: 'Classic Milktea', exact: true })).toBeDisabled();
    await review(page).getByRole('button', { name: 'Add selected (2)' }).click(); // Yakult + Siomai
    await expect(page.getByText('2 products added from Milktea shop.')).toBeVisible();

    await page.getByRole('button', { name: 'Add from template' }).click();
    await page.getByRole('button', { name: /^Milktea shop/ }).click();
    await expect(review(page).getByRole('button', { name: 'Add selected (0)' })).toBeDisabled();
    await review(page).getByRole('button', { name: 'Back' }).click();
    await page.getByRole('button', { name: 'Cancel' }).first().click();
    await expect(page.getByRole('button', { name: /^Edit Classic Milktea/ })).toHaveCount(1);
    await expect(page.getByRole('button', { name: /^Edit / })).toHaveCount(6);
  });

  test('Start blank still works and Carinderia is offered', async ({ page }) => {
    await onboardUntilProducts(page);
    await next(page);
    await expect(page.getByRole('button', { name: /^Carinderia/ })).toBeVisible();
    await finishOnboarding(page, [{ name: 'Lugaw', price: '30', category: 'Meals' }]);
    await gotoProducts(page);
    await expect(productRow(page, 'Lugaw')).not.toContainText('Check price');
    await expect(page.getByText(/prices? to check/)).toHaveCount(0);
  });
});

test.describe('CSV menu import', () => {
  test('preview shows the bad row; valid rows saved; duplicates skipped or price-updated', async ({ page }) => {
    await onboard(page, { products: [{ name: 'Adobo', price: '90', category: 'Meals' }] });
    await gotoProducts(page);
    const csv = '﻿Name,Category,Price\nadobo,meals,95\n"Sinigang, pork",Meals,₱110.00\nTea,Drinks,abc\nParty tray,Specials,"1,089.00"\n';
    await page.getByTestId('csv-file-input').setInputFiles({ name: 'menu.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });

    const preview = page.getByRole('table', { name: 'CSV preview' });
    await expect(preview.getByRole('row')).toHaveCount(5);
    await expect(preview.getByRole('row').filter({ hasText: 'Tea' })).toContainText('Invalid price "abc"');
    await expect(preview.getByRole('row').filter({ hasText: 'adobo' })).toContainText('Already on menu');
    await expect(page.getByRole('region', { name: 'Import from CSV' }).getByRole('status')).toHaveText(
      '2 new, 1 already on the menu, 1 with errors (not imported).',
    );
    await expectNoBannedWords(page);

    await page.getByLabel('Update their price').check();
    await page.getByRole('button', { name: 'Import 3 products' }).click();
    await expect(page.getByText('Imported: 2 added, 1 updated.')).toBeVisible();
    await expect(productRow(page, 'Adobo')).toContainText('₱95.00');
    await expect(productRow(page, 'Sinigang, pork')).toContainText('₱110.00');
    await expect(productRow(page, 'Party tray')).toContainText('₱1,089.00');
    await expect(productRow(page, 'Tea')).toHaveCount(0);
  });

  test('a file without the right header explains itself', async ({ page }) => {
    await onboard(page);
    await gotoProducts(page);
    await page.getByTestId('csv-file-input').setInputFiles({
      name: 'x.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from('product,cost\nA,1\n'),
    });
    await expect(page.getByRole('alert')).toContainText('The first line must name the columns: name, category, price');
  });
});

test('custom starter file: a menu prepared on the owner’s phone imports with no badges', async ({ browser, browserName }) => {
  const owner = await (await browser.newContext()).newPage();
  await prepareFileSharing(owner, browserName);
  await onboardWithMilktea(owner);
  await gotoProducts(owner);
  const file = await captureFile(owner, browserName, () => owner.getByRole('button', { name: 'Share menu' }).click());

  const seller = await (await browser.newContext()).newPage();
  await onboardUntilProducts(seller, { business: 'Sari Tea' });
  await next(seller);
  await seller.getByTestId('file-input').setInputFiles(file);
  await expect(seller.getByText('Menu imported: 4 new, 0 updated.')).toBeVisible();
  await expect(seller.getByRole('list', { name: 'Products added' })).not.toContainText('Check price');
  await finishOnboarding(seller);
  await gotoProducts(seller);
  await expect(seller.getByText(/prices? to check/)).toHaveCount(0);
  // Option groups came along.
  await gotoTab(seller, 'Order');
  await seller.getByRole('button', { name: /^Classic Milktea, from/ }).click();
  await expect(seller.getByRole('dialog').getByRole('button', { name: 'Okinawa' })).toBeVisible();
});
