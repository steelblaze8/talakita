import { expect, test, type Page } from '@playwright/test';
import { LONG_PRESS_MS } from '../src/ui/components/usePress.ts';
import { MENU, expectNoBannedWords, gotoProducts, onboard } from './support.ts';

const tile = (page: Page, name: string) => page.getByRole('button', { name: new RegExp(`^${name}, ₱`) });
const checkoutBar = (page: Page) => page.getByRole('button', { name: /Checkout ›/ });
const saveButton = (page: Page) => page.getByRole('button', { name: /^Save/ });
const slip = (page: Page) => page.getByRole('article', { name: 'Order slip' });

async function longPress(page: Page, name: string) {
  const box = await tile(page, name).boundingBox();
  if (!box) throw new Error(`no tile ${name}`);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(LONG_PRESS_MS + 200);
  await page.mouse.up();
}

test.describe('recording sales', () => {
  test.beforeEach(async ({ page }) => {
    await onboard(page, { products: MENU });
  });

  test('a typical sale takes 3 taps and shows the order slip', async ({ page }) => {
    await page.getByRole('tab', { name: 'Meals' }).click(); // already selected; not counted
    let taps = 0;
    await tile(page, 'Pancit').click(); taps++;
    await checkoutBar(page).click(); taps++;
    await saveButton(page).click(); taps++;
    expect(taps).toBeLessThanOrEqual(3);

    await expect(page.getByRole('status')).toHaveText('Order saved.');
    await expect(slip(page)).toContainText("Aling Nena's Carinderia");
    await expect(slip(page)).toContainText("Ana's phone");
    await expect(slip(page)).toContainText('1 × Pancit');
    await expect(page.getByTestId('slip-amount-due')).toHaveText('₱120.00');
    await expect(slip(page).locator('footer')).toHaveText('This is not an official receipt/invoice.');
    await expectNoBannedWords(page);

    await page.getByRole('button', { name: 'New order' }).click();
    await expect(page.getByText('Tap a product to start an order')).toBeVisible();
  });

  test('taps add up, the bar shows count and total, categories switch', async ({ page }) => {
    await tile(page, 'Pancit').click();
    await tile(page, 'Pancit').click();
    await tile(page, 'Lomi').click();
    await page.getByRole('tab', { name: 'Drinks' }).click();
    await expect(tile(page, 'Pancit')).toHaveCount(0);
    await tile(page, 'Iced tea').click();
    await expect(checkoutBar(page)).toContainText('4 items · ₱285.03');
    await page.getByRole('tab', { name: 'Meals' }).click();
    await expect(tile(page, 'Pancit')).toHaveAccessibleName(/2 in order/);
  });

  test('long-press sets the quantity', async ({ page }) => {
    await longPress(page, 'Pancit');
    const sheet = page.getByRole('dialog', { name: 'Pancit' });
    await expect(sheet).toBeVisible();
    await sheet.getByLabel('Quantity', { exact: true }).fill('5');
    await sheet.getByRole('button', { name: 'Set quantity' }).click();
    await expect(sheet).toBeHidden();
    await expect(checkoutBar(page)).toContainText('5 items · ₱600.00');

    // Long-press again and set 0 → removed.
    await longPress(page, 'Pancit');
    await page.getByRole('dialog', { name: 'Pancit' }).getByLabel('Quantity', { exact: true }).fill('0');
    await page.getByRole('button', { name: 'Remove' }).click();
    await expect(page.getByText('Tap a product to start an order')).toBeVisible();
  });

  test('custom item, and custom item saved to products', async ({ page }) => {
    await page.getByRole('button', { name: '+ Custom item' }).click();
    const sheet = page.getByRole('dialog', { name: 'Custom item' });
    await sheet.getByRole('button', { name: 'Add to order' }).click();
    await expect(sheet.getByRole('alert')).toHaveText('Enter a price like 120 or 35.50.');
    await sheet.getByLabel('Price (₱)').fill('25');
    await sheet.getByRole('button', { name: 'Quantity: more' }).click();
    await sheet.getByRole('button', { name: 'Add to order' }).click();
    await expect(checkoutBar(page)).toContainText('2 items · ₱50.00');

    await page.getByRole('button', { name: '+ Custom item' }).click();
    await sheet.getByLabel('Price (₱)').fill('15');
    await sheet.getByRole('checkbox', { name: 'Save to products' }).check();
    await sheet.getByRole('button', { name: 'Add to order' }).click();
    await expect(sheet.getByRole('alert')).toHaveText('Enter a name to save it to products.');
    await sheet.getByLabel(/^Name/).fill('Extra rice');
    await sheet.getByLabel('Category').fill('Add-ons');
    await sheet.getByRole('button', { name: 'Add to order' }).click();
    await expect(checkoutBar(page)).toContainText('3 items · ₱65.00');
    await expect(page.getByRole('tab', { name: 'Add-ons' })).toBeVisible();

    await checkoutBar(page).click();
    await expect(page.getByRole('listitem', { name: 'Custom item' })).toContainText('₱25.00 × 2');
    await saveButton(page).click();
    await expect(slip(page)).toContainText('2 × Custom item');
    await expect(slip(page)).toContainText('1 × Extra rice');

    await gotoProducts(page);
    await expect(page.getByRole('region', { name: 'Add-ons' })).toContainText('Extra rice');
  });

  test('Senior/PWD discount applies to marked items only (case A)', async ({ page }) => {
    await tile(page, 'Pancit').click();
    await page.getByRole('tab', { name: 'Drinks' }).click();
    await tile(page, 'Iced tea').click();
    await tile(page, 'Iced tea').click();
    await checkoutBar(page).click();

    await page.getByRole('button', { name: 'Senior / PWD' }).click();
    await page.getByRole('radiogroup', { name: 'Discount for Pancit' }).getByRole('radio', { name: 'Senior' }).click();
    await expect(page.getByLabel('Totals')).toContainText('Gross₱190.00');
    await expect(page.getByLabel('Totals')).toContainText('Discount−₱24.00');
    await expect(page.getByTestId('amount-due')).toHaveText('₱166.00');

    await page.getByRole('button', { name: '+ Add name / ID' }).click();
    await page.getByLabel('Name', { exact: true }).fill('Lola Nena');
    await page.getByLabel('ID number').fill('SC-12345');

    await page.getByLabel('Cash received (optional)').fill('150');
    await expect(page.getByRole('alert')).toHaveText('Short by ₱16.00');
    await expect(saveButton(page)).toBeDisabled();
    await page.getByLabel('Cash received (optional)').fill('200');
    await expect(page.getByTestId('change')).toHaveText('Change: ₱34.00');

    await saveButton(page).click();
    await expect(slip(page)).toContainText('Senior discount 20%');
    await expect(slip(page)).toContainText('Gross₱190.00');
    await expect(page.getByTestId('slip-amount-due')).toHaveText('₱166.00');
    await expect(page.getByTestId('slip-change')).toHaveText('₱34.00');
    await expect(slip(page).locator('footer')).toHaveText('This is not an official receipt/invoice.');
  });

  test('marking one of several splits the line; unmarking merges it back', async ({ page }) => {
    await longPress(page, 'Lomi');
    await page.getByRole('dialog', { name: 'Lomi' }).getByLabel('Quantity', { exact: true }).fill('3');
    await page.getByRole('button', { name: 'Set quantity' }).click();
    await checkoutBar(page).click();
    await page.getByRole('button', { name: 'Senior / PWD' }).click();
    await page.getByRole('radiogroup', { name: 'Discount for Lomi' }).getByRole('radio', { name: 'PWD' }).click();

    const lines = page.getByRole('list', { name: 'Order items' }).getByRole('listitem');
    await expect(lines).toHaveCount(2);
    await expect(lines.nth(0)).toContainText('₱10.03 × 2');
    await expect(lines.nth(1)).toContainText('PWD');
    await expect(lines.nth(1)).toContainText('−₱2.01'); // case B rounding: 200.6 → 201
    await expect(page.getByTestId('amount-due')).toHaveText('₱28.08');

    await lines.nth(1).getByRole('radio', { name: 'None' }).click();
    await expect(lines).toHaveCount(1);
    await expect(lines.first()).toContainText('₱10.03 × 3');
  });

  test('checkout edits: +/−, remove, and the cart survives leaving the screen', async ({ page }) => {
    await tile(page, 'Pancit').click();
    await tile(page, 'Lomi').click();
    await checkoutBar(page).click();
    await page.getByRole('button', { name: 'More Pancit' }).click();
    await page.getByRole('button', { name: 'Remove Lomi' }).click();
    await expect(page.getByTestId('amount-due')).toHaveText('₱240.00');

    await gotoProducts(page);
    await page.reload();
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Order' }).click();
    await expect(checkoutBar(page)).toContainText('2 items · ₱240.00');

    await checkoutBar(page).click();
    await page.getByRole('button', { name: 'Less Pancit' }).click();
    await page.getByRole('button', { name: 'Less Pancit' }).click();
    await expect(page.getByText('No items in this order yet.')).toBeVisible();
  });

  test('Back after saving does not return to a filled checkout', async ({ page }) => {
    await tile(page, 'Pancit').click();
    await checkoutBar(page).click();
    await saveButton(page).click();
    await expect(slip(page)).toBeVisible();
    await page.goBack();
    await expect(page.getByText('Tap a product to start an order')).toBeVisible();
  });
});

test('first sale with no products uses a custom item', async ({ page }) => {
  await onboard(page);
  await expect(page.getByText(/No products yet/)).toBeVisible();
  await page.getByRole('button', { name: '+ Custom item' }).click();
  await page.getByRole('dialog').getByLabel('Price (₱)').fill('50');
  await page.getByRole('dialog').getByRole('button', { name: 'Add to order' }).click();
  await checkoutBar(page).click();
  await saveButton(page).click();
  await expect(page.getByTestId('slip-amount-due')).toHaveText('₱50.00');
});
