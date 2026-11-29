/** HANDOFF_v2 §4.4 E2E: end-of-day close. */
import { expect, test, type Page } from '@playwright/test';
import {
  MENU,
  backUp,
  expectNoBannedWords,
  gotoTab,
  mergeIn,
  onboard,
  prepareFileSharing,
  quickSale,
} from './support.ts';

const closeForm = (page: Page) => page.getByRole('region', { name: /^(Close|Re-close) this day$/ });
const history = (page: Page) => page.getByRole('region', { name: 'Close history' });

async function openCloseDay(page: Page) {
  await gotoTab(page, 'Reports');
  await page.getByRole('link', { name: 'Close day' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Close day' })).toBeVisible();
}

async function closeWithTotal(page: Page, counted: string, starting?: string) {
  const form = closeForm(page);
  if (starting !== undefined) await form.getByLabel('Starting cash (₱)').fill(starting);
  await form.getByLabel('Counted cash (₱)').fill(counted);
  await form.getByRole('button', { name: /^Save (re-)?close$/ }).click();
  // Saved: the form gives way to the Current close card.
  await expect(form).toBeHidden();
  await expect(page.getByRole('region', { name: 'Current close' })).toBeVisible();
}

async function voidOrderOf(page: Page, amount: RegExp, reason: string) {
  await gotoTab(page, 'History');
  await page.getByRole('link', { name: amount }).first().click();
  await page.getByRole('button', { name: 'Void order…' }).click();
  await page.getByRole('dialog').getByLabel('Reason').fill(reason);
  await page.getByRole('dialog').getByRole('button', { name: 'Void order' }).click();
  await expect(page.getByRole('article')).toContainText('VOIDED');
}

test.describe('end-of-day close', () => {
  test.beforeEach(async ({ page }) => {
    await onboard(page, { products: MENU });
  });

  test('record sales → close with the bill counter → history shows the variance', async ({ page }) => {
    await quickSale(page, ['Pancit']); // 120
    await quickSale(page, ['Pancit', 'Iced tea']); // 155
    await openCloseDay(page);
    const form = closeForm(page);
    await expect(form).toContainText('All sales are counted as cash.');
    await expect(page.getByTestId('expected-sales')).toHaveText('₱275.00');
    await expect(form).toContainText('2 orders on this phone');
    await form.getByLabel('Starting cash (₱)').fill('500');
    await expect(page.getByTestId('expected-cash')).toHaveText('₱775.00');

    await form.getByRole('radio', { name: 'Count bills and coins' }).click();
    await form.getByLabel('₱500 bills').fill('1');
    await form.getByLabel('₱100 bills').fill('2');
    await form.getByLabel('₱50 bills').fill('1');
    await form.getByLabel('Coins (₱)').fill('20');
    await expect(page.getByTestId('counted-total')).toHaveText('₱770.00');
    await expect(form).toContainText('Short ₱5.00');
    await expect(form.getByLabel('Note: why is it over or short?')).toBeVisible();
    await form.getByLabel('Note: why is it over or short?').fill('Sukli error');
    await expectNoBannedWords(page);
    await form.getByRole('button', { name: 'Save close' }).click();
    await expect(page.getByRole('region', { name: 'Current close' })).toContainText("Closed by Ana's phone · Short ₱5.00");

    const row = history(page).getByRole('listitem').first();
    await expect(row).toContainText('Today');
    await expect(row).toContainText('Expected ₱775.00 · Counted ₱770.00');
    await expect(row).toContainText('Short ₱5.00');
    await row.getByRole('button').click();
    await expect(row).toContainText('₱500 × 1, ₱100 × 2, ₱50 × 1, coins ₱20.00');
    await expect(row).toContainText('Sukli error');

    // Reports → daily summary shows the status; the next close prefills ₱500 starting cash.
    await gotoTab(page, 'Reports');
    await expect(page.getByRole('region', { name: 'Day close' })).toContainText("Closed by Ana's phone · Short ₱5.00");
  });

  test('a void after closing → "Sales changed" → re-close keeps both records, latest current', async ({ page }) => {
    await quickSale(page, ['Pancit']); // 120
    await quickSale(page, ['Iced tea']); // 35
    await openCloseDay(page);
    await closeWithTotal(page, '155', '0');
    await expect(page.getByRole('region', { name: 'Current close' })).toContainText('Balanced');

    await voidOrderOf(page, /₱35\.00/, 'Entered twice');
    await openCloseDay(page);
    const current = page.getByRole('region', { name: 'Current close' });
    await expect(current.getByRole('alert')).toContainText('Sales changed since this day was closed.');
    await current.getByRole('button', { name: 'Re-close' }).click();
    await expect(closeForm(page).getByLabel('Counted cash (₱)')).toBeFocused();
    await expect(page.getByTestId('expected-sales')).toHaveText('₱120.00');
    await expect(closeForm(page).getByLabel('Starting cash (₱)')).toHaveValue('0.00');
    await closeWithTotal(page, '120');

    await expect(current).toContainText('Balanced');
    await expect(current.getByRole('alert')).toHaveCount(0);
    const rows = history(page).getByRole('listitem');
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(0)).not.toContainText('Re-closed');
    await expect(rows.nth(0)).toContainText('Counted ₱120.00');
    await expect(rows.nth(1)).toContainText('Re-closed');
    await expect(rows.nth(1)).toContainText('Counted ₱155.00');

    await gotoTab(page, 'Reports');
    await expect(page.getByRole('region', { name: 'Day close' })).not.toContainText('Sales changed');
  });

  test('a past date can be closed; a future date cannot be picked', async ({ page }) => {
    await openCloseDay(page);
    const date = page.getByLabel('Date', { exact: true });
    const today = await date.inputValue();
    expect(await date.getAttribute('max')).toBe(today);

    const future = new Date(`${today}T00:00:00Z`);
    future.setUTCDate(future.getUTCDate() + 1);
    await date.fill(future.toISOString().slice(0, 10));
    await expect(date).toHaveValue(today);

    const past = new Date(`${today}T00:00:00Z`);
    past.setUTCDate(past.getUTCDate() - 3);
    const pastKey = past.toISOString().slice(0, 10);
    await date.fill(pastKey);
    await expect(date).toHaveValue(pastKey);
    await expect(page.getByTestId('expected-sales')).toHaveText('₱0.00');
    await closeWithTotal(page, '0', '0');
    await expect(history(page).getByRole('listitem').first()).not.toContainText('Today');
    await expect(history(page).getByRole('listitem').first()).toContainText('Balanced');
  });
});

test('reminder after 8 PM Manila until today is closed', async ({ page }) => {
  // 20:30 in Manila (UTC+8).
  await page.clock.setFixedTime(new Date('2026-06-15T12:30:00.000Z'));
  await onboard(page, { products: MENU });
  const reminder = page.getByRole('region', { name: 'Close day reminder' });
  await expect(reminder).toBeVisible();
  await reminder.getByRole('link', { name: 'Close day' }).click();
  await closeWithTotal(page, '0', '0');
  await gotoTab(page, 'Order');
  await expect(reminder).toHaveCount(0);
});

test('two phones: each phone’s close shows separately plus a combined line after a merge', async ({ browser, browserName }) => {
  const a = await (await browser.newContext()).newPage();
  const b = await (await browser.newContext()).newPage();
  await prepareFileSharing(b, browserName);
  await onboard(a, { staff: 'Phone A', products: MENU });
  await onboard(b, { staff: 'Phone B', products: MENU });

  await quickSale(a, ['Pancit']); // 120
  await openCloseDay(a);
  await closeWithTotal(a, '600', '500'); // expected 620 → short 20

  await quickSale(b, ['Iced tea']); // 35
  await openCloseDay(b);
  await closeWithTotal(b, '45', '0'); // expected 35 → over 10

  const fileB = await backUp(b, browserName);
  expect(await mergeIn(a, fileB)).toContain('day closes: 1 new');

  await gotoTab(a, 'Reports');
  const status = a.getByRole('region', { name: 'Day close' });
  await expect(status).toContainText('Closed by Phone A · Short ₱20.00');
  await expect(status).toContainText('Closed by Phone B · Over ₱10.00');
  await expect(a.getByTestId('combined-close')).toHaveText(
    'All phones · Expected ₱655.00 · Counted ₱645.00 · Short ₱10.00',
  );
  // Phone A's own expected sales never include Phone B's orders.
  await openCloseDay(a);
  await expect(a.getByRole('region', { name: 'Current close' })).toContainText('Expected ₱620.00');
  await expect(a.getByRole('region', { name: 'Current close' }).getByRole('alert')).toHaveCount(0);
});
