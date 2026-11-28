import { expect, test, type Page } from '@playwright/test';
import { MENU, expectNoBannedWords, onboard, quickSale, gotoTab } from './support.ts';

const todayGroup = (page: Page) => page.getByRole('region', { name: /^\d{4}-\d{2}-\d{2}$/ }).first();

test.describe('history and void', () => {
  test.beforeEach(async ({ page }) => {
    await onboard(page, { products: MENU });
  });

  test('orders appear under Today, newest first, and open as a slip', async ({ page }) => {
    await quickSale(page, ['Pancit']);
    await quickSale(page, ['Lomi', 'Lomi']);
    await gotoTab(page, 'History');
    const group = todayGroup(page);
    await expect(group.getByRole('heading')).toContainText('Today');
    await expect(group.getByRole('heading')).toContainText('₱140.06');
    await expect(group).toContainText('2 orders');
    const rows = group.getByRole('listitem');
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(0)).toContainText('Lomi ×2');
    await expect(rows.nth(1)).toContainText('Pancit ×1');

    await rows.nth(1).getByRole('link').click();
    await expect(page.getByRole('article', { name: 'Order slip' })).toContainText('1 × Pancit');
    await page.getByRole('link', { name: '‹ Back to history' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'History' })).toBeVisible();
  });

  test('void needs a reason; voided orders stay visible and leave the totals', async ({ page }) => {
    await quickSale(page, ['Pancit']);
    await quickSale(page, ['Lomi']);
    await gotoTab(page, 'History');
    await todayGroup(page).getByRole('link', { name: /₱120\.00/ }).click();

    await page.getByRole('button', { name: 'Void order…' }).click();
    const sheet = page.getByRole('dialog', { name: 'Void this order?' });
    await sheet.getByRole('button', { name: 'Void order' }).click();
    await expect(sheet.getByRole('alert')).toHaveText('Enter a reason for voiding.');
    await sheet.getByRole('button', { name: 'Keep order' }).click();
    await expect(sheet).toBeHidden();

    await page.getByRole('button', { name: 'Void order…' }).click();
    await sheet.getByRole('button', { name: 'Entered twice' }).click();
    await expect(sheet.getByLabel('Reason')).toHaveValue('Entered twice');
    await sheet.getByRole('button', { name: 'Void order' }).click();

    const slip = page.getByRole('article', { name: 'Order slip' });
    await expect(slip).toContainText('VOIDED: Entered twice');
    await expect(slip.locator('footer')).toHaveText('This is not an official receipt/invoice.');
    await expect(page.getByRole('button', { name: 'Void order…' })).toHaveCount(0);

    await page.getByRole('link', { name: '‹ Back to history' }).click();
    const group = todayGroup(page);
    await expect(group.getByRole('heading')).toContainText('₱10.03');
    await expect(group).toContainText('1 order · 1 voided');
    const voided = group.getByRole('link', { name: /voided/ });
    await expect(voided).toContainText('Voided: Entered twice');
    await expect(voided.locator('.money')).toHaveCSS('text-decoration-line', 'line-through');
    await expectNoBannedWords(page);

    // Survives a reload (it's in the database, not just on screen).
    await page.reload();
    await expect(todayGroup(page)).toContainText('1 order · 1 voided');
  });

  test('void right after saving, from the slip', async ({ page }) => {
    await quickSale(page, ['Pancit'], { stayOnSlip: true });
    await page.getByRole('button', { name: 'Void order…' }).click();
    await page.getByRole('dialog').getByLabel('Reason').fill('Customer left');
    await page.getByRole('dialog').getByRole('button', { name: 'Void order' }).click();
    await expect(page.getByRole('article', { name: 'Order slip' })).toContainText('VOIDED: Customer left');
    await expect(page.getByRole('status')).toHaveCount(0); // "Order saved." hidden once voided
  });

  test('empty history and older days', async ({ page }) => {
    await gotoTab(page, 'History');
    await expect(page.getByText('No orders in the last 7 days.')).toBeVisible();
    await page.getByRole('button', { name: 'Show 7 more days' }).click();
    await expect(page.getByText('Last 14 days', { exact: true })).toBeVisible();
  });
});
