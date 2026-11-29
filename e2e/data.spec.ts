import { expect, test, type Page } from '@playwright/test';
import {
  MENU,
  captureFile,
  dumpData,
  expectNoBannedWords,
  gotoTab,
  onboard,
  prepareFileSharing,
  quickSale,
  type CapturedFile,
} from './support.ts';

async function backUp(page: Page, browserName: string): Promise<CapturedFile> {
  await gotoTab(page, 'Settings');
  const file = await captureFile(page, browserName, () =>
    page.getByRole('region', { name: 'Backup' }).getByRole('button', { name: 'Back up now' }).click(),
  );
  await expect(page.getByRole('region', { name: 'Backup' }).getByRole('status')).toBeVisible();
  return file;
}

async function mergeIn(page: Page, file: CapturedFile): Promise<string> {
  await gotoTab(page, 'Settings');
  const region = page.getByRole('region', { name: 'Restore or merge' });
  const msg = region.getByRole('status').or(region.getByRole('alert'));
  const previous = (await msg.count()) ? await msg.textContent() : null;
  await region.getByTestId('file-input').setInputFiles(file);
  await expect(msg).toBeVisible();
  if (previous !== null) await expect(msg).not.toHaveText(previous);
  return (await msg.textContent()) ?? '';
}

async function voidFirstOrder(page: Page, reason: string) {
  await gotoTab(page, 'History');
  await page.getByRole('region', { name: /^\d{4}-/ }).first().getByRole('link').first().click();
  await page.getByRole('button', { name: 'Void order…' }).click();
  await page.getByRole('dialog').getByLabel('Reason').fill(reason);
  await page.getByRole('dialog').getByRole('button', { name: 'Void order' }).click();
  await expect(page.getByRole('article')).toContainText('VOIDED');
}

const netToday = async (page: Page) => {
  await gotoTab(page, 'Reports');
  return page.getByTestId('net-sales');
};

test('backup → restore on a fresh phone gives identical data', async ({ browser, browserName }) => {
  const oldCtx = await browser.newContext();
  const oldPhone = await oldCtx.newPage();
  await prepareFileSharing(oldPhone, browserName);
  await onboard(oldPhone, { products: MENU, tax: /8% option/ });
  await quickSale(oldPhone, ['Pancit', 'Iced tea']);
  await quickSale(oldPhone, ['Lomi']);
  await voidFirstOrder(oldPhone, 'Entered twice');

  const file = await backUp(oldPhone, browserName);
  expect(file.name).toMatch(/^talakita-backup-anas-phone-\d{8}-\d{4}\.json$/);
  await expect(oldPhone.getByTestId('last-backup')).not.toContainText('never');
  const before = await dumpData(oldPhone);

  const newCtx = await browser.newContext();
  const newPhone = await newCtx.newPage();
  await newPhone.goto('./');
  const restore = newPhone.getByRole('region', { name: 'Restore from a backup' });
  await restore.getByTestId('file-input').setInputFiles(file);
  // Settings came back with the data, so setup is skipped.
  await expect(newPhone.getByRole('heading', { level: 1, name: "Aling Nena's Carinderia" })).toBeVisible();
  expect(await dumpData(newPhone)).toEqual(before);

  await gotoTab(newPhone, 'Settings');
  await expect(newPhone.getByRole('radio', { name: /8% option/ })).toBeChecked();
  await expect(await netToday(newPhone)).toHaveText('₱155.00'); // Pancit + Iced tea; Lomi voided

  await oldCtx.close();
  await newCtx.close();
});

test('two phones: merge combines totals, re-import adds nothing, a void on B reaches A', async ({ browser, browserName }) => {
  const ctxA = await browser.newContext();
  const ctxB = await browser.newContext();
  const a = await ctxA.newPage();
  const b = await ctxB.newPage();
  await prepareFileSharing(b, browserName);
  await onboard(a, { staff: 'Phone A', products: MENU });
  await onboard(b, { staff: 'Phone B', products: MENU, mainPhone: true });

  await quickSale(a, ['Pancit']); // 120
  await quickSale(b, ['Iced tea']); // 35
  await quickSale(b, ['Lomi']); // 10.03

  const fileB = await backUp(b, browserName);
  expect(await mergeIn(a, fileB)).toContain('Imported: 2 new orders, 0 updated, 0 skipped');
  await expect(await netToday(a)).toHaveText('₱165.03');
  const byPhone = a.getByRole('table', { name: 'By phone' });
  await expect(byPhone).toContainText('Phone A1₱120.00');
  await expect(byPhone).toContainText('Phone B2₱45.03');

  // Same file again: nothing changes.
  expect(await mergeIn(a, fileB)).toContain('0 new orders, 0 updated, 2 skipped');
  await expect(await netToday(a)).toHaveText('₱165.03');

  // History on A can be filtered by phone.
  await gotoTab(a, 'History');
  await a.getByLabel('Phone').selectOption({ label: 'Phone B' });
  await expect(a.getByRole('region', { name: /^\d{4}-/ }).first().getByRole('listitem')).toHaveCount(2);

  // Void the Lomi order on B, export again, merge into A.
  await voidFirstOrder(b, 'Wrong item');
  const fileB2 = await backUp(b, browserName);
  expect(await mergeIn(a, fileB2)).toContain('0 new orders, 1 updated, 1 skipped');
  await expect(await netToday(a)).toHaveText('₱155.00');
  await expect(a.getByTestId('voided')).toHaveText('1 (₱10.03)');

  await ctxA.close();
  await ctxB.close();
});

test.describe('exports and imports', () => {
  test.beforeEach(async ({ page, browserName }) => {
    await prepareFileSharing(page, browserName);
    await onboard(page, { products: MENU });
  });

  test('CSV exports open in Excel: BOM, pesos, Manila time; Senior/PWD log only on request', async ({ page, browserName }) => {
    await quickSale(page, ['Pancit', 'Pancit', 'Iced tea']);
    await gotoTab(page, 'Settings');
    const csv = page.getByRole('region', { name: 'Export CSV' });

    const sales = await captureFile(page, browserName, () => csv.getByRole('button', { name: 'Sales CSV' }).click());
    expect(sales.name).toMatch(/^talakita-sales-\d{4}-Q[1-4]\.csv$/);
    const text = sales.buffer.toString('utf8');
    expect(text.charCodeAt(0)).toBe(0xfeff);
    const lines = text.slice(1).trimEnd().split('\r\n');
    expect(lines[0]).toBe('order_id,date,staff,product,options,unit_price,qty,line_total,discount_type,discount,voided,void_reason');
    expect(lines).toHaveLength(3);
    expect(lines[1]).toMatch(/,\d{4}-\d{2}-\d{2} \d{2}:\d{2},Ana's phone,Pancit,,120\.00,2,240\.00,none,0\.00,no,$/);
    await expect(csv.getByRole('status')).toContainText('(2 rows)');

    const orders = await captureFile(page, browserName, () => csv.getByRole('button', { name: 'Orders CSV' }).click());
    expect(orders.buffer.toString('utf8')).toContain(',275.00,0.00,275.00,no,');

    await csv.getByLabel('Period').selectOption('custom');
    await expect(csv.getByLabel('From')).toBeVisible();
    const log = await captureFile(page, browserName, () => csv.getByRole('button', { name: 'Senior/PWD log CSV' }).click());
    expect(log.name).toMatch(/^talakita-senior-pwd-log-\d{4}-\d{2}-\d{2}\.csv$/);
    expect(log.buffer.toString('utf8').slice(1).trimEnd()).toBe('date,type,name,id_number,discounted_items,discounted_gross,discount,net');
    await expectNoBannedWords(page);
  });

  test('backup reminder: appears after the first sale, gone after backing up, back after 7 days', async ({ page, browserName }) => {
    await gotoTab(page, 'Order');
    await expect(page.getByRole('region', { name: 'Backup reminder' })).toHaveCount(0); // nothing to protect yet
    await quickSale(page, ['Pancit']);
    const reminder = page.getByRole('region', { name: 'Backup reminder' });
    await expect(reminder).toContainText('No backup yet.');

    await captureFile(page, browserName, () => reminder.getByRole('button', { name: 'Back up now' }).click());
    await expect(page.getByRole('status')).toContainText(/Backup (shared|saved)/);
    await gotoTab(page, 'History');
    await gotoTab(page, 'Order');
    await expect(page.getByRole('region', { name: 'Backup reminder' })).toHaveCount(0);

    // Pretend the last backup was 8 days ago.
    await page.evaluate(
      () =>
        new Promise<void>((resolve, reject) => {
          const req = indexedDB.open('talakita');
          req.onsuccess = () => {
            const tx = req.result.transaction('meta', 'readwrite');
            tx.objectStore('meta').put({ key: 'lastBackupAt', value: new Date(Date.now() - 8 * 86_400_000).toISOString() });
            tx.oncomplete = () => resolve();
            tx.onerror = () => reject(tx.error);
          };
        }),
    );
    await page.reload();
    await expect(page.getByRole('region', { name: 'Backup reminder' })).toContainText('Last backup 8 days ago.');
  });

  test('bad and newer-version files are rejected with a clear message', async ({ page }) => {
    const bad = { name: 'notes.json', mimeType: 'application/json', buffer: Buffer.from('{"hello":1}') };
    expect(await mergeIn(page, bad)).toBe('This file is not a TalaKita backup.');
    const newer = { name: 'future.json', mimeType: 'application/json', buffer: Buffer.from('{"app":"TalaKita","schemaVersion":99}') };
    expect(await mergeIn(page, newer)).toBe('This backup is from a newer version. Update TalaKita first.');
  });
});

test('restore on setup rejects a menu file', async ({ page }) => {
  await page.goto('./');
  const menu = { name: 'menu.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ app: 'TalaKita', schemaVersion: 1, kind: 'menu', products: [] })) };
  await page.getByRole('region', { name: 'Restore from a backup' }).getByTestId('file-input').setInputFiles(menu);
  await expect(page.getByRole('alert')).toContainText('This is not a full backup');
  await expect(page.getByText('Step 1 of 6')).toBeVisible();
});
