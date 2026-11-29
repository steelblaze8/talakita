import { readFile } from 'node:fs/promises';
import { expect, type Download, type Page } from '@playwright/test';
import { SLIP_FOOTER } from '../src/copy.ts';

export interface ProductSpec {
  name: string;
  price: string;
  category?: string;
}

export interface OnboardOptions {
  business?: string;
  staff?: string;
  tax?: RegExp;
  mainPhone?: boolean;
  products?: ProductSpec[];
}

/** Forces the download fallback: headless browsers' share sheets can't be driven. */
export async function disableShareSheet(page: Page): Promise<void> {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
    Object.defineProperty(navigator, 'canShare', { value: undefined, configurable: true });
  });
}

/**
 * Replaces the share sheet with a fake that keeps the shared file in memory,
 * so tests can exercise the share path (what iPhones use) and read the file.
 */
export async function fakeShareSheet(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const w = window as unknown as { __shared: { name: string; type: string; bytes: number[] }[] };
    w.__shared = [];
    Object.defineProperty(navigator, 'canShare', { value: () => true, configurable: true });
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: async (data: { files: File[] }) => {
        // Raw bytes: File.text() would strip a UTF-8 BOM.
        for (const f of data.files) w.__shared.push({ name: f.name, type: f.type, bytes: [...new Uint8Array(await f.arrayBuffer())] });
      },
    });
  });
}

/** The most recent file given to the fake share sheet. */
export async function lastSharedFile(page: Page): Promise<{ name: string; mimeType: string; buffer: Buffer }> {
  const f = await page.evaluate(() => {
    const list = (window as unknown as { __shared: { name: string; type: string; bytes: number[] }[] }).__shared;
    return list[list.length - 1];
  });
  if (!f) throw new Error('nothing was shared');
  return { name: f.name, mimeType: f.type || 'application/json', buffer: Buffer.from(f.bytes) };
}

export interface CapturedFile {
  name: string;
  mimeType: string;
  buffer: Buffer;
}

/**
 * Android project: force the download fallback. iPhone project: a fake share
 * sheet (what Safari really uses; Playwright's WebKit can't save blob downloads).
 * Call before the first page.goto.
 */
export async function prepareFileSharing(page: Page, browserName: string): Promise<void> {
  await (browserName === 'webkit' ? fakeShareSheet(page) : disableShareSheet(page));
}

/** Runs `trigger` and returns the file it shared or downloaded. */
export async function captureFile(page: Page, browserName: string, trigger: () => Promise<void>): Promise<CapturedFile> {
  if (browserName === 'webkit') {
    const count = () => page.evaluate(() => (window as unknown as { __shared: unknown[] }).__shared.length);
    const before = await count();
    await trigger();
    await expect.poll(count).toBe(before + 1);
    return lastSharedFile(page);
  }
  const [download] = await Promise.all([page.waitForEvent('download'), trigger()]);
  return fileFromDownload(download);
}

/** All products/orders/items in this phone's database, sorted by id (for equality checks). */
export async function dumpData(page: Page): Promise<Record<string, unknown[]>> {
  return page.evaluate(
    () =>
      new Promise<Record<string, unknown[]>>((resolve, reject) => {
        const req = indexedDB.open('talakita');
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const names = ['products', 'orders', 'orderItems'];
          const tx = req.result.transaction(names);
          const out: Record<string, unknown[]> = {};
          let pending = names.length;
          for (const n of names) {
            const r = tx.objectStore(n).getAll();
            r.onsuccess = () => {
              out[n] = (r.result as { id: string }[]).sort((a, b) => a.id.localeCompare(b.id));
              if (--pending === 0) resolve(out);
            };
          }
        };
      }),
  );
}

export async function addProduct(page: Page, p: ProductSpec): Promise<void> {
  await page.getByLabel('Product name').fill(p.name);
  await page.getByLabel('Price (₱)').fill(p.price);
  if (p.category !== undefined) await page.getByLabel('Category').fill(p.category);
  await page.getByRole('button', { name: 'Add product', exact: true }).click();
  await expect(page.getByLabel('Product name')).toHaveValue('');
}

const next = (page: Page) => page.getByRole('button', { name: 'Next', exact: true }).click();

/** Walks the first-run setup up to (not including) the products step. */
export async function onboardUntilProducts(page: Page, o: OnboardOptions = {}): Promise<void> {
  await page.goto('./');
  await page.getByLabel('Business name').fill(o.business ?? "Aling Nena's Carinderia");
  await next(page);
  await page.getByLabel('Staff / phone name').fill(o.staff ?? "Ana's phone");
  await next(page);
  await page.getByRole('radio', { name: o.tax ?? /3% percentage tax/ }).check();
  await next(page);
  if (o.mainPhone === false) await page.getByRole('radio', { name: /No, another phone/ }).check();
}

/** Finishes setup from the products step. */
export async function finishOnboarding(page: Page, products: ProductSpec[] = []): Promise<void> {
  const stepTitle = page.getByRole('heading', { level: 2, name: /^(Choose a starter menu|Add your products)$/ });
  await expect(stepTitle).toBeVisible();
  if (products.length > 0 && (await stepTitle.textContent()) === 'Choose a starter menu') {
    await page.getByRole('button', { name: 'Start blank' }).click();
  }
  for (const p of products) await addProduct(page, p);
  await page.getByRole('button', { name: products.length ? 'Next' : /Next|Skip for now/ }).click();
  await page.getByRole('button', { name: 'Start selling' }).click();
}

export async function onboard(page: Page, o: OnboardOptions = {}): Promise<void> {
  await onboardUntilProducts(page, o);
  if (o.mainPhone !== false) await next(page);
  await finishOnboarding(page, o.products ?? []);
  await expect(page.getByRole('heading', { level: 1, name: o.business ?? "Aling Nena's Carinderia" })).toBeVisible();
}

export type Tab = 'Order' | 'History' | 'Reports' | 'Products' | 'Settings';

export async function gotoTab(page: Page, tab: Tab): Promise<void> {
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: tab, exact: true }).click();
  if (tab !== 'Order') await expect(page.getByRole('heading', { level: 1, name: tab })).toBeVisible();
}

export const gotoProducts = (page: Page) => gotoTab(page, 'Products');

const productTile = (page: Page, name: string) => page.getByRole('button', { name: new RegExp(`^${name}, ₱`) });

/** Taps each product (switching category tabs as needed), checks out, saves. */
export async function quickSale(page: Page, products: string[], opts: { stayOnSlip?: boolean } = {}): Promise<void> {
  await gotoTab(page, 'Order');
  for (const name of products) {
    const tile = productTile(page, name);
    const appears = () => tile.waitFor({ state: 'visible', timeout: 1500 }).then(() => true, () => false);
    if (!(await appears())) {
      for (const tab of await page.getByRole('tab').all()) {
        await tab.click();
        if (await appears()) break;
      }
    }
    await tile.click();
  }
  await page.getByRole('button', { name: /Checkout ›/ }).click();
  await page.getByRole('button', { name: /^Save/ }).click();
  await expect(page.getByRole('article', { name: 'Order slip' })).toBeVisible();
  if (!opts.stayOnSlip) await page.getByRole('button', { name: 'New order' }).click();
}

export const MENU: ProductSpec[] = [
  { name: 'Pancit', price: '120', category: 'Meals' },
  { name: 'Lomi', price: '10.03', category: 'Meals' },
  { name: 'Iced tea', price: '35', category: 'Drinks' },
];

export async function fileFromDownload(download: Download): Promise<{ name: string; mimeType: string; buffer: Buffer }> {
  const path = await download.path();
  return { name: download.suggestedFilename(), mimeType: 'application/json', buffer: await readFile(path) };
}

/** Banned UI words (HANDOFF §1). The mandatory slip footer is the one allowed mention. */
export async function expectNoBannedWords(page: Page): Promise<void> {
  const text = (await page.locator('body').innerText()).replaceAll(SLIP_FOOTER, '');
  expect(text).not.toMatch(/\bPOS\b/);
  expect(text).not.toMatch(/receipt|resibo|invoice|cash register/i);
}

/** Settings → Back up now; returns the shared/downloaded file. */
export async function backUp(page: Page, browserName: string): Promise<CapturedFile> {
  await gotoTab(page, 'Settings');
  const file = await captureFile(page, browserName, () =>
    page.getByRole('region', { name: 'Backup' }).getByRole('button', { name: 'Back up now' }).click(),
  );
  await expect(page.getByRole('region', { name: 'Backup' }).getByRole('status')).toBeVisible();
  return file;
}

/** Settings → Restore or merge: imports a file and returns the status message. */
export async function mergeIn(page: Page, file: CapturedFile): Promise<string> {
  await gotoTab(page, 'Settings');
  const region = page.getByRole('region', { name: 'Restore or merge' });
  const msg = region.getByRole('status').or(region.getByRole('alert'));
  const previous = (await msg.count()) ? await msg.textContent() : null;
  await region.getByTestId('file-input').setInputFiles(file);
  await expect(msg).toBeVisible();
  if (previous !== null) await expect(msg).not.toHaveText(previous);
  return (await msg.textContent()) ?? '';
}
