import { expect, test, type Page } from '@playwright/test';
import { MENU, expectNoBannedWords, gotoTab, onboard, quickSale } from './support.ts';

const tile = (page: Page, name: string) => page.getByRole('button', { name: new RegExp(`^${name}, ₱`) });

/** Spec case A with a named senior: Pancit (senior) + Iced tea ×2 → ₱166 due. */
async function seniorSale(page: Page) {
  await gotoTab(page, 'Order');
  await page.getByRole('tab', { name: 'Meals' }).click();
  await tile(page, 'Pancit').click();
  await page.getByRole('tab', { name: 'Drinks' }).click();
  await tile(page, 'Iced tea').click();
  await tile(page, 'Iced tea').click();
  await page.getByRole('button', { name: /Checkout ›/ }).click();
  await page.getByRole('button', { name: 'Senior / PWD' }).click();
  await page.getByRole('radiogroup', { name: 'Discount for Pancit' }).getByRole('radio', { name: 'Senior' }).click();
  await page.getByRole('button', { name: '+ Add name / ID' }).click();
  await page.getByLabel('Name', { exact: true }).fill('Lola Nena');
  await page.getByLabel('ID number').fill('SC-12345');
  await page.getByRole('button', { name: /^Save/ }).click();
  await page.getByRole('button', { name: 'New order' }).click();
}

async function voidLatest(page: Page, reason: string) {
  await gotoTab(page, 'History');
  await page.getByRole('region', { name: /^\d{4}-/ }).first().getByRole('link').first().click();
  await page.getByRole('button', { name: 'Void order…' }).click();
  await page.getByRole('dialog').getByLabel('Reason').fill(reason);
  await page.getByRole('dialog').getByRole('button', { name: 'Void order' }).click();
  await expect(page.getByRole('article')).toContainText('VOIDED');
}

async function setSettings(page: Page, opts: { regime?: RegExp; base?: RegExp; staff?: string }) {
  await gotoTab(page, 'Settings');
  if (opts.regime) await page.getByRole('radio', { name: opts.regime }).check();
  if (opts.base) await page.getByRole('radio', { name: opts.base }).check();
  if (opts.staff) await page.getByLabel('Staff / phone name').fill(opts.staff);
  await page.getByRole('button', { name: 'Save settings' }).click();
  await expect(page.getByRole('status')).toHaveText('Settings saved.');
}

const summary = (page: Page) => page.getByRole('region', { name: /Today|Q\d \d{4}/ }).first();

test.describe('reports', () => {
  test.beforeEach(async ({ page }) => {
    await onboard(page, { products: MENU }); // 3% percentage tax, gross base
  });

  test('daily summary matches a hand tally; voided orders listed separately', async ({ page }) => {
    await seniorSale(page);
    await quickSale(page, ['Lomi']);
    await voidLatest(page, 'Entered twice');

    await gotoTab(page, 'Reports');
    const s = summary(page);
    await expect(s).toContainText('Orders1');
    await expect(s).toContainText('Gross sales₱190.00');
    await expect(s).toContainText('Senior/PWD discounts−₱24.00');
    await expect(page.getByTestId('net-sales')).toHaveText('₱166.00');
    await expect(page.getByTestId('voided')).toHaveText('1 (₱10.03)');

    const log = page.getByRole('region', { name: 'Senior/PWD log' });
    await expect(log).toBeVisible();
    const row = log.getByRole('row').nth(1);
    await expect(row).toContainText('Senior');
    await expect(row).toContainText('Lola Nena');
    await expect(row).toContainText('SC-12345');
    await expect(row).toContainText('Pancit ×1');
    await expect(row).toContainText('₱120.00₱24.00₱96.00');
    await expectNoBannedWords(page);
  });

  test('Senior/PWD log is hidden when the period has no discounted orders', async ({ page }) => {
    await quickSale(page, ['Pancit']);
    await gotoTab(page, 'Reports');
    await expect(page.getByTestId('net-sales')).toHaveText('₱120.00');
    await expect(page.getByRole('region', { name: 'Senior/PWD log' })).toHaveCount(0);

    // A past day with no orders: still no log, zero totals.
    const yesterday = await page.evaluate(() => {
      const d = new Date(Date.now() + 8 * 3600_000 - 86_400_000);
      return d.toISOString().slice(0, 10);
    });
    await page.getByLabel('Date').fill(yesterday);
    await expect(page.getByTestId('net-sales')).toHaveText('₱0.00');
    await expect(page.getByRole('region', { name: 'Senior/PWD log' })).toHaveCount(0);
  });

  test('quarterly 3% estimate on gross, then on net', async ({ page }) => {
    await seniorSale(page); // gross 190, net 166
    await gotoTab(page, 'Reports');
    await page.getByRole('radio', { name: 'Quarter' }).click();
    const tax = page.getByRole('region', { name: 'Tax estimate' });
    await expect(tax).toContainText('Quarter sales₱190.00');
    await expect(page.getByTestId('tax-estimate')).toHaveText('₱5.70');
    await expect(tax).toContainText('Based on gross sales (before Senior/PWD discounts)');
    await expect(tax).toContainText('2551Q is due by');
    await expect(tax.getByRole('note')).toHaveText('Estimate only. Confirm with your bookkeeper or the BIR.');
    await expect(page.getByRole('region', { name: 'Senior/PWD log' })).toBeVisible();

    await setSettings(page, { base: /^Net/ });
    await gotoTab(page, 'Reports');
    await page.getByRole('radio', { name: 'Quarter' }).click();
    await expect(page.getByTestId('tax-estimate')).toHaveText('₱4.98'); // 3% of 166, half up
    await expect(page.getByRole('region', { name: 'Tax estimate' })).toContainText('Based on net sales');
  });

  test('8% option shows year-to-date and this quarter; unset hides the estimate', async ({ page }) => {
    await quickSale(page, ['Pancit']);
    await setSettings(page, { regime: /8% option/ });
    await gotoTab(page, 'Reports');
    await page.getByRole('radio', { name: 'Quarter' }).click();
    await expect(page.getByTestId('tax-ytd')).toHaveText('₱0.00'); // below ₱250,000
    await expect(page.getByTestId('tax-estimate')).toHaveText('₱0.00');
    await expect(page.getByRole('region', { name: 'Tax estimate' })).toContainText('Sales Jan 1');

    await setSettings(page, { regime: /Not sure yet/ });
    await gotoTab(page, 'Reports');
    await page.getByRole('radio', { name: 'Quarter' }).click();
    await expect(page.getByRole('region', { name: 'Tax estimate' })).toContainText('Set your tax type in Settings');
    await page.getByRole('link', { name: 'Open Settings' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();
  });
});

test('settings: renaming the phone applies to new orders only', async ({ page }) => {
  await onboard(page, { products: MENU });
  await quickSale(page, ['Pancit']);
  await setSettings(page, { staff: 'Counter 1' });
  await quickSale(page, ['Lomi'], { stayOnSlip: true });
  await expect(page.getByRole('article')).toContainText('Counter 1');
  await gotoTab(page, 'History');
  const rows = page.getByRole('region', { name: /^\d{4}-/ }).first().getByRole('listitem');
  await expect(rows.nth(0)).toContainText('Counter 1');
  await expect(rows.nth(1)).toContainText("Ana's phone");

  await gotoTab(page, 'Settings');
  await page.getByLabel('Business name').fill('  ');
  await page.getByRole('button', { name: 'Save settings' }).click();
  await expect(page.getByRole('alert')).toHaveText('Business name is required');
});
