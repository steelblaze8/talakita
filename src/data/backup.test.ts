import { describe, expect, it } from 'vitest';
import { voidOrder, type CartLine } from '../domain/index.ts';
import { exportBackup, exportMenu, getLastBackupAt, importFile, importMenuFile, markBackupDone } from './backup.ts';
import { listOrders, recordSale, voidOrderById } from './orders.ts';
import { addProduct, listProducts, updateProduct } from './products.ts';
import { META_KEYS, getMeta, getSettings } from './settings.ts';
import { freshDb, onboardedDb, testDeps } from './testing/setup.ts';

const tea: CartLine = { productName: 'Iced tea', unitPriceCentavos: 3500, qty: 2, discountType: 'none' };
const pancitSenior: CartLine = { productName: 'Pancit', unitPriceCentavos: 12_000, qty: 1, discountType: 'senior' };

async function snapshot(db: Awaited<ReturnType<typeof onboardedDb>>) {
  const sortById = <T extends { id: string }>(rows: T[]) => rows.sort((a, b) => a.id.localeCompare(b.id));
  return {
    products: sortById(await db.products.toArray()),
    orders: sortById(await db.orders.toArray()),
    orderItems: sortById(await db.orderItems.toArray()),
  };
}

const activeNet = async (db: Awaited<ReturnType<typeof onboardedDb>>) =>
  (await listOrders(db)).filter((o) => !o.voided).reduce((s, o) => s + o.netCentavos, 0);

describe('backup export', () => {
  it('contains everything including settings and beneficiaries', async () => {
    const deps = testDeps();
    const db = await onboardedDb(deps);
    await addProduct(db, { name: 'Pancit', priceCentavos: 12_000 }, deps);
    await recordSale(db, { lines: [pancitSenior], beneficiaries: [{ type: 'senior', name: 'Lola', idNumber: 'SC-1' }] }, deps);
    const backup = await exportBackup(db, deps);
    expect(backup).toMatchObject({ app: 'TalaKita', kind: 'backup', deviceId: 'id-1', staffName: "Ana's phone" });
    expect(backup.settings?.businessName).toBe("Aling Nena's Carinderia");
    expect(backup.products).toHaveLength(1);
    expect(backup.orders[0]!.beneficiaries).toEqual([{ type: 'senior', name: 'Lola', idNumber: 'SC-1' }]);
    expect(backup.orderItems).toHaveLength(1);
  });

  it('works before onboarding (device id only, no settings)', async () => {
    const backup = await exportBackup(freshDb(), testDeps());
    expect(backup).toMatchObject({ deviceId: 'id-1', staffName: '', products: [], orders: [] });
    expect(backup).not.toHaveProperty('settings');
  });

  it('menu export has products only', async () => {
    const deps = testDeps();
    const db = await onboardedDb(deps);
    await addProduct(db, { name: 'Pancit', priceCentavos: 12_000 }, deps);
    await recordSale(db, { lines: [tea] }, deps);
    const menu = await exportMenu(db, deps);
    expect(menu).toMatchObject({ kind: 'menu', orders: [], orderItems: [] });
    expect(menu.products).toHaveLength(1);
  });

  it('records the last backup time only when told the backup was saved', async () => {
    const deps = testDeps();
    const db = freshDb();
    await exportBackup(db, deps);
    expect(await getLastBackupAt(db)).toBeUndefined();
    await markBackupDone(db, deps);
    expect(await getLastBackupAt(db)).toMatch(/^2026-04-10T/);
  });
});

describe('import (merge)', () => {
  it('backup → restore on a fresh phone gives identical data', async () => {
    const deps = testDeps();
    const a = await onboardedDb(deps);
    await addProduct(a, { name: 'Pancit', priceCentavos: 12_000 }, deps);
    const { order } = await recordSale(a, { lines: [pancitSenior, tea] }, deps);
    await voidOrderById(a, order.id, 'test', deps);
    await recordSale(a, { lines: [tea] }, deps);
    const file = JSON.stringify(await exportBackup(a, deps));

    const fresh = freshDb();
    const result = await importFile(fresh, file, testDeps('2026-04-11T00:00:00.000Z', 'f'));
    expect(result).toMatchObject({ ok: true, kind: 'backup', summary: '2 new orders, 0 updated, 0 skipped; products: 1 new, 0 updated' });
    expect(await snapshot(fresh)).toEqual(await snapshot(a));
    expect(await getMeta(fresh, META_KEYS.lastImportAt)).toBe('2026-04-11T00:00:00.000Z');
  });

  it('never overwrites local settings', async () => {
    const a = await onboardedDb(testDeps('2026-04-10T00:00:00Z', 'a'), { staffName: 'Phone A' });
    const b = await onboardedDb(testDeps('2026-04-10T00:00:00Z', 'b'), { staffName: 'Phone B', taxRegime: 'eight' });
    await importFile(a, JSON.stringify(await exportBackup(b)));
    expect(await getSettings(a)).toMatchObject({ staffName: 'Phone A', taxRegime: 'percentage3', deviceId: 'a-1' });
  });

  it('two phones: totals combine, re-import is a no-op, void on B reaches A', async () => {
    const depsA = testDeps('2026-04-10T01:00:00.000Z', 'a');
    const depsB = testDeps('2026-04-10T01:30:00.000Z', 'b');
    const a = await onboardedDb(depsA, { staffName: 'Phone A' });
    const b = await onboardedDb(depsB, { staffName: 'Phone B', menuOwner: false });
    await recordSale(a, { lines: [pancitSenior] }, depsA); // net 9600
    const { order: bOrder } = await recordSale(b, { lines: [tea] }, depsB); // net 7000

    const fileB = JSON.stringify(await exportBackup(b, depsB));
    const first = await importFile(a, fileB, depsA);
    expect(first.ok && first.plan.orders).toMatchObject({ added: 1, updated: 0, skipped: 0 });
    expect(await activeNet(a)).toBe(16_600);

    const before = await snapshot(a);
    const again = await importFile(a, fileB, depsA);
    expect(again.ok && again.plan.orders).toMatchObject({ added: 0, updated: 0, skipped: 1 });
    expect(await snapshot(a)).toEqual(before);

    await voidOrderById(b, bOrder.id, 'Customer left', depsB);
    const third = await importFile(a, JSON.stringify(await exportBackup(b, depsB)), depsA);
    expect(third.ok && third.plan.orders).toMatchObject({ updated: 1 });
    expect(await activeNet(a)).toBe(9600);
    expect((await a.orders.get(bOrder.id))?.voidReason).toBe('Customer left');
  });

  it('rejects edits to saved orders hidden in a newer file (append-only)', async () => {
    const deps = testDeps();
    const a = await onboardedDb(deps);
    const { order } = await recordSale(a, { lines: [tea] }, deps);
    const backup = await exportBackup(a, deps);
    const tampered = { ...order, netCentavos: 1, updatedAt: '2026-05-01T00:00:00.000Z' };
    const result = await importFile(a, JSON.stringify({ ...backup, orders: [tampered] }), deps);
    expect(result).toMatchObject({ ok: true, plan: { orders: { rejected: 1, updated: 0 } } });
    expect(result.ok && result.summary).toMatch(/1 not applied/);
    expect((await a.orders.get(order.id))?.netCentavos).toBe(7000);
  });

  it('a valid newer void in a file is applied', async () => {
    const deps = testDeps();
    const a = await onboardedDb(deps);
    const { order } = await recordSale(a, { lines: [tea] }, deps);
    const backup = await exportBackup(a, deps);
    const voided = voidOrder(order, 'from file', '2026-05-01T00:00:00.000Z');
    await importFile(a, JSON.stringify({ ...backup, orders: [voided] }), deps);
    expect((await a.orders.get(order.id))?.voided).toBe(true);
  });

  it('menu sharing updates products from the main phone', async () => {
    const depsMain = testDeps('2026-04-10T00:00:00.000Z', 'm');
    const main = await onboardedDb(depsMain);
    const p = await addProduct(main, { name: 'Pancit', priceCentavos: 12_000 }, depsMain);
    const other = await onboardedDb(testDeps('2026-04-10T00:00:00.000Z', 'o'), { menuOwner: false });
    await importFile(other, JSON.stringify(await exportMenu(main, depsMain)));
    await updateProduct(main, p.id, { priceCentavos: 13_000 }, depsMain);
    const r = await importFile(other, JSON.stringify(await exportMenu(main, depsMain)));
    expect(r.ok && r.plan.products).toMatchObject({ updated: 1 });
    expect((await listProducts(other))[0]?.priceCentavos).toBe(13_000);
  });

  it('importMenuFile takes only products, even from a full backup', async () => {
    const depsMain = testDeps('2026-04-10T00:00:00.000Z', 'm');
    const main = await onboardedDb(depsMain);
    await addProduct(main, { name: 'Pancit', priceCentavos: 12_000 }, depsMain);
    await recordSale(main, { lines: [tea] }, depsMain);
    const other = freshDb();
    const r = await importMenuFile(other, JSON.stringify(await exportBackup(main, depsMain)));
    expect(r).toMatchObject({ ok: true, plan: { added: 1 } });
    expect(await other.orders.count()).toBe(0);
    expect(await importMenuFile(other, JSON.stringify(await exportBackup(freshDb())))).toEqual({
      ok: false,
      error: 'This file has no products in it.',
    });
    expect(await importMenuFile(other, 'nope')).toMatchObject({ ok: false });
  });

  it('bad files change nothing and explain why', async () => {
    const deps = testDeps();
    const a = await onboardedDb(deps);
    await recordSale(a, { lines: [tea] }, deps);
    const before = await snapshot(a);
    expect(await importFile(a, 'not json')).toEqual({ ok: false, error: expect.stringMatching(/not a TalaKita backup/) });
    expect(await importFile(a, JSON.stringify({ app: 'TalaKita', schemaVersion: 99 }))).toEqual({
      ok: false,
      error: expect.stringMatching(/Update TalaKita first/),
    });
    expect(await snapshot(a)).toEqual(before);
    expect(await getMeta(a, META_KEYS.lastImportAt)).toBeUndefined();
  });
});
