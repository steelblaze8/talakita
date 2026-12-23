/** Backup, restore, two-phone merge, CSV exports, backup reminder (HANDOFF §7–8). */
import { expect, test } from '../../fixtures/index.ts';
import { DEVICE_B } from '../../data/builders.ts';
import { FROM_NEWER_VERSION, NOT_A_BACKUP } from '../../data/files.ts';
import { captureFile, csvLines } from '../../utils/files.ts';
import { readDatabase, setMeta, withoutSeededMenu } from '../../utils/idb.ts';

test('[F7-01][F7-03] backup → restore on a fresh phone gives identical data', { tag: '@smoke' }, async ({ phoneA: oldPhone, phoneB: newPhone, seedOn }) => {
  await seedOn(oldPhone, {
    settings: { taxRegime: 'eight' },
    orders: (p) => [
      { lines: [{ product: p('Pancit') }, { product: p('Iced tea') }] },
      { lines: [{ product: p('Lomi') }], voidReason: 'Entered twice' },
    ],
  });
  const file = await oldPhone.settings.backUp(oldPhone.browserName);
  expect(file.name).toMatch(/^talakita-backup-anas-phone-\d{8}-\d{4}\.json$/);
  await expect(oldPhone.settings.lastBackup).not.toContainText('never');
  const before = await readDatabase(oldPhone.page);

  // A new phone opens straight on the order screen (specs/v4 F7-01); restore is in Settings.
  await newPhone.shell.open();
  await newPhone.settings.mergeIn(file);
  // Still on its first-launch defaults, so the backup's settings came back with the data.
  await newPhone.order.open();
  await expect(newPhone.order.heading).toHaveText("Aling Nena's Carinderia");
  // The same data, plus both menus, which restore seeds where the backup lacks them (specs/v4 F2-03, v4.2).
  expect(withoutSeededMenu(await readDatabase(newPhone.page))).toEqual(before);

  await newPhone.settings.open();
  await expect(newPhone.settings.option(/8% option/)).toBeChecked();
  await newPhone.reports.open();
  await expect(newPhone.reports.netSales).toHaveText('₱155.00'); // Pancit + Iced tea; Lomi voided
});

test('two phones: a merge combines totals, re-importing adds nothing, and a void on B reaches A', { tag: '@smoke' }, async ({ phoneA: a, phoneB: b, seedOn }) => {
  await seedOn(a, { settings: { staffName: 'Phone A' }, orders: (p) => [{ lines: [{ product: p('Pancit') }] }] }); // 120
  await seedOn(b, {
    settings: { staffName: 'Phone B', deviceId: DEVICE_B },
    orders: (p) => [{ lines: [{ product: p('Iced tea') }] }, { lines: [{ product: p('Lomi') }] }], // 35 + 10.03
  });

  const fileB = await b.settings.backUp(b.browserName);
  expect(await a.settings.mergeIn(fileB)).toContain('Imported: 2 new orders, 0 updated, 0 skipped');
  await a.reports.open();
  await expect(a.reports.netSales).toHaveText('₱165.03');
  await expect(a.reports.byPhone).toContainText('Phone A1₱120.00');
  await expect(a.reports.byPhone).toContainText('Phone B2₱45.03');

  // Same file again: nothing changes.
  expect(await a.settings.mergeIn(fileB)).toContain('0 new orders, 0 updated, 2 skipped');
  await a.reports.open();
  await expect(a.reports.netSales).toHaveText('₱165.03');

  // History on A can be filtered by phone.
  await a.history.open();
  await a.history.filterByPhone('Phone B');
  await expect(a.history.latestOrders).toHaveCount(2);

  // Void the Lomi order (B's newest) on B, back up again, merge into A.
  await b.voidOrderAt(0, 'Wrong item');
  const fileB2 = await b.settings.backUp(b.browserName);
  expect(await a.settings.mergeIn(fileB2)).toContain('0 new orders, 1 updated, 1 skipped');
  await a.reports.open();
  await expect(a.reports.netSales).toHaveText('₱155.00');
  await expect(a.reports.voided).toHaveText('1 (₱10.03)');
});

test.describe('exports and imports', () => {
  test('CSV exports open in Excel (BOM, pesos, Manila time), and the Senior/PWD log is only on request', { tag: '@regression' }, async ({ seedApp, app, browserName, page }) => {
    await seedApp({ orders: (p) => [{ lines: [{ product: p('Pancit'), qty: 2 }, { product: p('Iced tea') }] }] });
    const settings = app.settings;
    await settings.open();

    const sales = await settings.exportFile('Sales CSV', browserName);
    expect(sales.name).toMatch(/^talakita-sales-\d{4}-Q[1-4]\.csv$/);
    const { bom, lines } = csvLines(sales);
    expect(bom).toBe(true);
    expect(lines[0]).toBe('order_id,date,business,staff,product,options,unit_price,qty,line_total,discount_type,discount,voided,void_reason,note');
    expect(lines).toHaveLength(3);
    expect(lines[1]).toMatch(/,\d{4}-\d{2}-\d{2} \d{2}:\d{2},Food Stall,Ana's phone,Pancit,,120\.00,2,240\.00,none,0\.00,no,,$/);
    await expect(settings.exportStatus).toContainText('(2 rows)');

    const orders = await settings.exportFile('Orders CSV', browserName);
    expect(orders.buffer.toString('utf8')).toContain(',275.00,0.00,275.00,no,');

    await settings.chooseExportPeriod('custom');
    await expect(settings.exportFrom).toBeVisible();
    const log = await settings.exportFile('Senior/PWD log CSV', browserName);
    expect(log.name).toMatch(/^talakita-senior-pwd-log-\d{4}-\d{2}-\d{2}\.csv$/);
    expect(csvLines(log).lines).toEqual(['date,business,type,name,id_number,discounted_items,discounted_gross,discount,net']);
    await expect(page).toHaveNoBannedWords();
  });

  test('the backup reminder appears after the first sale, goes after backing up, and returns after 7 days', { tag: '@regression' }, async ({ seededMenu: order, app, browserName, page }) => {
    await expect(order.backupBanner.root).toHaveCount(0); // nothing to protect yet
    await app.recordSale(['Pancit']);
    await expect(order.backupBanner.root).toContainText('No backup yet.');

    await captureFile(page, browserName, () => order.backupBanner.backUpNow());
    await expect(app.toast.message(/Backup (shared|saved)/)).toBeVisible();
    await app.history.open();
    await order.open();
    await expect(order.backupBanner.root).toHaveCount(0);

    // Pretend the last backup was 8 days ago.
    await setMeta(page, 'lastBackupAt', new Date(Date.now() - 8 * 86_400_000).toISOString());
    await page.reload();
    await expect(order.backupBanner.root).toContainText('Last backup 8 days ago.');
  });

  test('bad and newer-version files are rejected with a clear message', { tag: '@regression' }, async ({ seedApp, app }) => {
    await seedApp();
    expect(await app.settings.mergeIn(NOT_A_BACKUP)).toBe('This file is not a TalaKita backup.');
    expect(await app.settings.mergeIn(FROM_NEWER_VERSION)).toBe('This backup is from a newer version. Update TalaKita first.');
  });
});
