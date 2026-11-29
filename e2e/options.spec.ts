/** HANDOFF_v2 §2.8 E2E: product options (flavors, sizes, add-ons). */
import { expect, test, type Locator, type Page } from '@playwright/test';
import { LONG_PRESS_MS } from '../src/ui/components/usePress.ts';
import { addProduct, expectNoBannedWords, gotoProducts, gotoTab, onboard } from './support.ts';

interface OptionSpec {
  name: string;
  price?: string;
  isDefault?: boolean;
}
interface GroupSpec {
  name: string;
  required?: boolean;
  multi?: boolean;
  options: OptionSpec[];
}

const tile = (page: Page, name: string) => page.getByRole('button', { name: new RegExp(`^${name}, (from )?₱`) });
const sheet = (page: Page) => page.getByRole('dialog');
const chip = (scope: Locator, name: string) => scope.getByRole('button', { name: new RegExp(`^${name}( \\+₱|$)`) });
const addButton = (page: Page) => sheet(page).getByRole('button', { name: 'Add to order' });
const checkoutLine = (page: Page, name: string) => page.getByRole('listitem', { name, exact: true });

async function longPress(page: Page, target: Locator) {
  const box = await target.boundingBox();
  if (!box) throw new Error('no tile');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(LONG_PRESS_MS + 200);
  await page.mouse.up();
}

async function addOptionGroup(page: Page, g: GroupSpec) {
  await page.getByRole('button', { name: '+ Add option group' }).click();
  const group = page.getByRole('group', { name: /^Option group/ }).last();
  await group.getByLabel('Group name').fill(g.name);
  if (g.multi) await group.getByRole('radio', { name: 'Choose several' }).click();
  if (g.required) await group.getByLabel(/^Required/).check();
  for (const [i, o] of g.options.entries()) {
    await group.getByRole('button', { name: /^\+ Add option to/ }).click();
    await group.getByLabel('Option', { exact: true }).nth(i).fill(o.name);
    if (o.price) await group.getByLabel('+ Price (₱)').nth(i).fill(o.price);
    if (o.isDefault) await group.getByLabel('Default').nth(i).check();
  }
}

const MILKTEA_GROUPS: GroupSpec[] = [
  { name: 'Flavor', required: true, options: [{ name: 'Okinawa' }, { name: 'Wintermelon' }] },
  { name: 'Size', required: true, options: [{ name: '500ml', isDefault: true }, { name: '700ml', price: '20' }] },
  { name: 'Add-ons', multi: true, options: [{ name: 'Pearls', price: '10' }, { name: 'Nata', price: '10' }] },
];

/** Milktea ₱89 with Flavor (required, no default), Size (500ml default, 700ml +₱20), Add-ons. Also Pancit ₱120. */
async function setUpMenu(page: Page) {
  await onboard(page, { products: [{ name: 'Pancit', price: '120', category: 'Meals' }] });
  await gotoProducts(page);
  await page.getByRole('button', { name: '+ Add product' }).click();
  await addProduct(page, { name: 'Milktea', price: '89', category: 'Meals' });
  await page.getByRole('button', { name: 'Edit Milktea' }).click();
  for (const g of MILKTEA_GROUPS) await addOptionGroup(page, g);
  await expect(page.getByTestId('price-range')).toHaveText('Price: ₱89.00 – ₱129.00');
  await page.getByRole('button', { name: 'Save options' }).click();
  await expect(page.getByText('Options saved.')).toBeVisible();
  await gotoTab(page, 'Order');
}

async function chooseInSheet(page: Page, choices: string[], qty?: number) {
  for (const c of choices) await chip(sheet(page), c).click();
  if (qty !== undefined) await sheet(page).getByLabel('Quantity', { exact: true }).fill(String(qty));
  await addButton(page).click();
  await expect(sheet(page)).toBeHidden();
}

test.describe('product options', () => {
  test.beforeEach(async ({ page }) => {
    await setUpMenu(page);
  });

  test('tap opens the sheet → choose → Add → correct line, price and slip; simple product still one tap', async ({ page }) => {
    await expect(tile(page, 'Milktea')).toContainText('from ₱89.00');
    await tile(page, 'Milktea').click();
    await expect(sheet(page)).toBeVisible();
    // Defaults preselected: 500ml; required Flavor still missing.
    await expect(chip(sheet(page), '500ml')).toHaveAttribute('aria-pressed', 'true');
    await expect(addButton(page)).toBeDisabled();
    await expect(sheet(page).getByRole('status')).toHaveText('Choose Flavor to add.');
    await expect(page.getByTestId('option-unit-price')).toHaveText('₱89.00');

    await chip(sheet(page), 'Okinawa').click();
    await chip(sheet(page), '700ml').click();
    await chip(sheet(page), 'Pearls').click();
    await expect(page.getByTestId('option-unit-price')).toHaveText('₱119.00');
    await expect(addButton(page)).toBeEnabled();
    await expectNoBannedWords(page);
    await addButton(page).click();

    await tile(page, 'Pancit').click(); // simple product: one tap, no sheet
    await expect(sheet(page)).toBeHidden();
    await expect(page.getByRole('button', { name: /Checkout ›/ })).toContainText('2 items · ₱239.00');

    await page.getByRole('button', { name: /Checkout ›/ }).click();
    const line = checkoutLine(page, 'Milktea – Okinawa, 700ml, Pearls');
    await expect(line).toContainText('Okinawa, 700ml, Pearls');
    await expect(line).toContainText('₱119.00 × 1');
    await page.getByRole('button', { name: /^Save/ }).click();
    const slip = page.getByRole('article', { name: 'Order slip' });
    await expect(slip).toContainText('1 × Milktea – Okinawa, 700ml, Pearls');
    await expect(page.getByTestId('slip-amount-due')).toHaveText('₱239.00');
  });

  test('two flavors make two lines; the same choice merges; Repeat last adds another', async ({ page }) => {
    await expect(page.getByRole('button', { name: /^Repeat last/ })).toHaveCount(0); // hidden when cart is empty
    await tile(page, 'Milktea').click();
    await chooseInSheet(page, ['Okinawa']);
    await tile(page, 'Milktea').click();
    await chooseInSheet(page, ['Wintermelon', '700ml']);
    await tile(page, 'Milktea').click();
    await chooseInSheet(page, ['Okinawa'], 2); // merges with the first line → 3

    const repeat = page.getByRole('button', { name: 'Repeat last: add another Milktea – Okinawa, 500ml' });
    await expect(repeat).toBeVisible();
    await repeat.click(); // → 4

    await page.getByRole('button', { name: /Checkout ›/ }).click();
    await expect(page.getByRole('listitem', { name: /^Milktea – / })).toHaveCount(2);
    await expect(page.getByLabel('Quantity of Milktea – Okinawa, 500ml')).toHaveText('4');
    await expect(page.getByLabel('Quantity of Milktea – Wintermelon, 700ml')).toHaveText('1');
  });

  test('long-press: opens the sheet when a required group has no default; adds instantly once it has one', async ({ page }) => {
    await longPress(page, tile(page, 'Milktea'));
    await expect(sheet(page)).toBeVisible();
    await sheet(page).getByRole('button', { name: 'Cancel' }).click();

    await gotoProducts(page);
    await page.getByRole('button', { name: 'Edit Milktea' }).click();
    await page.getByRole('group', { name: 'Option group Flavor' }).getByLabel('Default').first().check();
    await page.getByRole('button', { name: 'Save options' }).click();
    await expect(page.getByText('Options saved.')).toBeVisible();

    await gotoTab(page, 'Order');
    await longPress(page, tile(page, 'Milktea'));
    await expect(sheet(page)).toBeHidden();
    await expect(page.getByRole('button', { name: /Checkout ›/ })).toContainText('1 item · ₱89.00');
    await expect(page.getByRole('button', { name: 'Repeat last: add another Milktea – Okinawa, 500ml' })).toBeVisible();
  });

  test('editing an option price later leaves history unchanged; Sales by option counts it', async ({ page }) => {
    await tile(page, 'Milktea').click();
    await chooseInSheet(page, ['Okinawa', '700ml']);
    await page.getByRole('button', { name: /Checkout ›/ }).click();
    await page.getByRole('button', { name: /^Save/ }).click();
    await expect(page.getByTestId('slip-amount-due')).toHaveText('₱109.00');
    await page.getByRole('button', { name: 'New order' }).click();

    await gotoProducts(page);
    await page.getByRole('button', { name: 'Edit Milktea' }).click();
    await page.getByRole('group', { name: 'Option group Size' }).getByLabel('+ Price (₱)').nth(1).fill('30');
    await page.getByRole('button', { name: 'Save options' }).click();
    await expect(page.getByText('Options saved.')).toBeVisible();

    await gotoTab(page, 'History');
    await expect(page.getByText('Milktea – Okinawa, 700ml ×1')).toBeVisible();
    await expect(page.getByRole('main')).toContainText('₱109.00');

    await gotoTab(page, 'Order');
    await tile(page, 'Milktea').click();
    await chip(sheet(page), 'Okinawa').click();
    await chip(sheet(page), '700ml').click();
    await expect(page.getByTestId('option-unit-price')).toHaveText('₱119.00');
    await sheet(page).getByRole('button', { name: 'Cancel' }).click();

    await gotoTab(page, 'Reports');
    const byOption = page.getByRole('region', { name: 'Sales by option' });
    await expect(byOption.getByRole('table', { name: 'By Flavor' })).toContainText('Okinawa1₱109.00');
    await expect(byOption.getByRole('table', { name: 'By Size' })).toContainText('700ml1₱109.00');
  });

  test('a hidden option is not offered for new orders', async ({ page }) => {
    await gotoProducts(page);
    await page.getByRole('button', { name: 'Edit Milktea' }).click();
    // Saved options can be hidden, not removed.
    await page.getByRole('button', { name: 'Hide Wintermelon' }).click();
    await page.getByRole('button', { name: 'Save options' }).click();
    await expect(page.getByText('Options saved.')).toBeVisible();
    await gotoTab(page, 'Order');
    await tile(page, 'Milktea').click();
    await expect(chip(sheet(page), 'Okinawa')).toBeVisible();
    await expect(chip(sheet(page), 'Wintermelon')).toHaveCount(0);
  });
});
