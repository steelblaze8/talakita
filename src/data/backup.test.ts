import { describe, expect, it } from 'vitest';
import { voidOrder, type CartLine, basePrice } from '../domain/index.ts';
import { makeDayClose, makeMilktea } from '../domain/testing/fixtures.ts';
import {
  exportBackup,
  exportCsv,
  exportMenu,
  getLastBackupAt,
  importFile,
  importMenuFile,
  markBackupDone,
  restoreFromFile,
} from './backup.ts';
import { listOrders, recordSale, toStoredOrder, voidOrderById } from './orders.ts';
import { addProduct, listProducts, repriceProduct } from './products.ts';
import { META_KEYS, getMeta, getSettings } from './settings.ts';
import { menuOf, seedMenus } from './seed.ts';
import { freshDb, onboardedDb, testDeps } from './testing/setup.ts';

const tea: CartLine = { productName: 'Iced tea', unitPriceCentavos: 3500, qty: 2, discountType: 'none' };
const pancitSenior: CartLine = { productName: 'Pancit', unitPriceCentavos: 12_000, qty: 1, discountType: 'senior' };

/** A snapshot without the products the seed added (restore seeds both menus, specs/v4 F2-03 v4.2). */
function withoutSeed<T extends { products: { id: string }[] }>(snap: T): T {
  return { ...snap, products: snap.products.filter((p) => !p.id.startsWith('seed-')) };
}

async function snapshot(db: Awaited<ReturnType<typeof onboardedDb>>) {
  const sortById = <T extends { id: string }>(rows: T[]) => rows.sort((a, b) => a.id.localeCompare(b.id));
  return {
    products: sortById(await db.products.toArray()),
    orders: sortById(await db.orders.toArray()),
    orderItems: sortById(await db.orderItems.toArray()),
    dayCloses: sortById(await db.dayCloses.toArray()),
    beneficiaries: await db.beneficiaries.orderBy('orderId').toArray(),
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
    const tampered = { ...order, staffName: 'Someone else', updatedAt: '2026-05-01T00:00:00.000Z' };
    const result = await importFile(a, JSON.stringify({ ...backup, orders: [tampered] }), deps);
    expect(result).toMatchObject({ ok: true, plan: { orders: { rejected: 1, updated: 0 } } });
    expect(result.ok && result.summary).toMatch(/1 not applied/);
    expect((await a.orders.get(order.id))?.staffName).toBe(order.staffName);
  });

  it('rejects a file whose totals were edited, before writing anything', async () => {
    const deps = testDeps();
    const a = await onboardedDb(deps);
    const { order } = await recordSale(a, { lines: [tea] }, deps);
    const backup = await exportBackup(a, deps);
    const tampered = { ...order, netCentavos: 1, updatedAt: '2026-05-01T00:00:00.000Z' };
    const result = await importFile(a, JSON.stringify({ ...backup, orders: [tampered] }), deps);
    expect(result).toEqual({ ok: false, error: 'Backup is damaged: orders #1 net is not gross minus discount.' });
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

  it('a custom starter menu file keeps option groups and arrives with no Check price badges', async () => {
    const depsMain = testDeps('2026-04-10T00:00:00.000Z', 'm');
    const main = await onboardedDb(depsMain);
    await addProduct(
      main,
      { name: 'Milktea', priceCentavos: 8900, optionGroups: makeMilktea().optionGroups, needsPriceReview: true, templateKey: 'milktea/x' },
      depsMain,
    );
    const file = JSON.stringify(await exportMenu(main, depsMain));
    const second = freshDb();
    expect(await importMenuFile(second, file)).toMatchObject({ ok: true, plan: { added: 1 } });
    const [p] = await listProducts(second);
    expect(p).toMatchObject({ name: 'Milktea', needsPriceReview: false, templateKey: 'milktea/x' });
    expect(p!.optionGroups.map((g) => g.name)).toEqual(['Size', 'Flavor', 'Add-ons']);
  });

  it('menu sharing updates products from the main phone', async () => {
    const depsMain = testDeps('2026-04-10T00:00:00.000Z', 'm');
    const main = await onboardedDb(depsMain);
    const p = await addProduct(main, { name: 'Pancit', priceCentavos: 12_000 }, depsMain);
    const other = await onboardedDb(testDeps('2026-04-10T00:00:00.000Z', 'o'), { menuOwner: false });
    await importFile(other, JSON.stringify(await exportMenu(main, depsMain)));
    await repriceProduct(main, p.id, 13_000, depsMain);
    const r = await importFile(other, JSON.stringify(await exportMenu(main, depsMain)));
    expect(r.ok && r.plan.products).toMatchObject({ updated: 1 });
    expect(basePrice((await listProducts(other))[0]!)).toBe(13_000);
  });

  it('restoreFromFile on a fresh phone: identical data, adopted settings, own device id', async () => {
    const deps = testDeps();
    const a = await onboardedDb(deps, { taxRegime: 'eight', taxBase: 'net' });
    await addProduct(a, { name: 'Pancit', priceCentavos: 12_000 }, deps);
    await recordSale(a, { lines: [pancitSenior], beneficiaries: [{ type: 'senior', name: 'Lola' }] }, deps);
    const file = JSON.stringify(await exportBackup(a, deps));

    const fresh = freshDb();
    const r = await restoreFromFile(fresh, file, testDeps('2026-05-01T00:00:00.000Z', 'new'));
    expect(r).toMatchObject({ ok: true, restoredSettings: true });
    expect(withoutSeed(await snapshot(fresh))).toEqual(await snapshot(a)); // restore also seeds both menus (v4.2)
    const s = await getSettings(fresh);
    expect(s).toMatchObject({ businessName: "Aling Nena's Carinderia", taxRegime: 'eight', taxBase: 'net', onboardingDone: true });
    expect(s?.deviceId).toBe('new-1');
  });

  describe('older backup files into this (schema v3) app', () => {
    /** Rewrites a current export into the shape an older app version wrote. */
    function asOldFile(backup: Awaited<ReturnType<typeof exportBackup>>, version: 1 | 2): string {
      const { dayCloses: _c, ...rest } = backup;
      return JSON.stringify({
        ...rest,
        schemaVersion: version,
        products: backup.products.map(({ optionGroups: _o, needsPriceReview: _n, ...p }) => p),
        orderItems: backup.orderItems.map(({ selectedOptions: _s, displayName: _d, lineNo, ...it }) =>
          version === 1 ? it : { ...it, lineNo },
        ),
      });
    }

    it.each([1, 2] as const)('a v%s backup restores into a fresh phone with v3 defaults', async (version) => {
      const deps = testDeps();
      const a = await onboardedDb(deps);
      await addProduct(a, { name: 'Pancit', priceCentavos: 12_000 }, deps);
      await recordSale(a, { lines: [tea, pancitSenior] }, deps);
      const old = asOldFile(await exportBackup(a, deps), version);

      const fresh = freshDb();
      const r = await restoreFromFile(fresh, old, testDeps('2026-05-01T00:00:00.000Z', 'new'));
      expect(r).toMatchObject({ ok: true, plan: { orders: { added: 1 }, orderItems: { added: 2 } } });
      expect(withoutSeed(await snapshot(fresh))).toEqual(await snapshot(a)); // restore also seeds both menus (v4.2)
    });

    it('re-importing an old v2 file into a phone that already has those orders changes nothing', async () => {
      const deps = testDeps();
      const a = await onboardedDb(deps);
      await recordSale(a, { lines: [tea] }, deps);
      const before = await snapshot(a);
      const r = await importFile(a, asOldFile(await exportBackup(a, deps), 2), deps);
      expect(r).toMatchObject({
        ok: true,
        plan: { orders: { skipped: 1, rejected: 0 }, orderItems: { skipped: 1, rejected: 0 } },
      });
      expect(await snapshot(a)).toEqual(before);
    });
  });

  it('Senior/PWD details: a file adds the ones this phone lacks and never removes any', async () => {
    const depsA = testDeps('2026-04-10T02:00:00.000Z', 'a');
    const a = await onboardedDb(depsA);
    const lola = [{ type: 'senior' as const, name: 'Lola', idNumber: 'SC-1' }];
    await recordSale(a, { lines: [pancitSenior], beneficiaries: lola }, depsA);
    const file = await exportBackup(a, depsA);

    // Phone B got the sale by sync: the order is there, the details are not.
    const b = await onboardedDb(testDeps('2026-04-10T02:00:00.000Z', 'b'), { staffName: 'B' });
    await b.orders.add(toStoredOrder(file.orders[0]!));
    await b.orderItems.bulkAdd(file.orderItems);
    expect((await listOrders(b))[0]!.beneficiaries).toEqual([]);

    const r = await importFile(b, JSON.stringify(file));
    expect(r).toMatchObject({ ok: true, plan: { orders: { added: 0 } } }); // same order, nothing new to merge…
    expect((await listOrders(b))[0]!.beneficiaries).toEqual(lola); // …but now B has the details too

    // A file whose copy of the order has no details never wipes the ones here.
    const bare = { ...file, orders: file.orders.map((o) => ({ ...o, beneficiaries: [] })) };
    await importFile(a, JSON.stringify(bare));
    expect((await listOrders(a))[0]!.beneficiaries).toEqual(lola);
  });

  it('day closes travel in backups and merge newer-wins between phones', async () => {
    const depsA = testDeps('2026-04-10T00:00:00.000Z', 'a');
    const depsB = testDeps('2026-04-10T00:00:00.000Z', 'b');
    const a = await onboardedDb(depsA);
    const b = await onboardedDb(depsB);
    const closeB = makeDayClose({ id: 'close-b', deviceId: 'dev-b', staffName: "Ben's phone" });
    await b.dayCloses.add(closeB);

    const fileB = await exportBackup(b, depsB);
    expect(fileB.dayCloses).toEqual([closeB]);
    expect((await exportMenu(b, depsB)).dayCloses).toEqual([]);

    const first = await importFile(a, JSON.stringify(fileB), depsA);
    expect(first).toMatchObject({ ok: true, plan: { dayCloses: { added: 1 } } });
    expect(first.ok && first.summary).toMatch(/day closes: 1 new/);
    expect(await a.dayCloses.get('close-b')).toEqual(closeB);

    const again = await importFile(a, JSON.stringify(fileB), depsA);
    expect(again).toMatchObject({ ok: true, plan: { dayCloses: { added: 0, skipped: 1 } } });
  });

  it('restoreFromFile is all-or-nothing: a failed settings write leaves no restored data', async () => {
    const deps = testDeps();
    const a = await onboardedDb(deps);
    await recordSale(a, { lines: [tea] }, deps);
    const file = JSON.stringify(await exportBackup(a, deps));
    const fresh = freshDb();
    fresh.deviceSettings.hook('creating', () => {
      throw new Error('disk full');
    });
    await expect(restoreFromFile(fresh, file, testDeps('2026-05-01T00:00:00.000Z', 'new'))).rejects.toThrow(/disk full/);
    expect(await fresh.orders.count()).toBe(0);
    expect(await fresh.orderItems.count()).toBe(0);
    expect(await getSettings(fresh)).toBeNull();
  });

  it('restoreFromFile keeps existing settings and refuses menu files', async () => {
    const deps = testDeps();
    const a = await onboardedDb(deps, { staffName: 'A' });
    const b = await onboardedDb(testDeps('2026-04-10T00:00:00Z', 'b'), { staffName: 'B' });
    expect(await restoreFromFile(a, JSON.stringify(await exportBackup(b)))).toMatchObject({ ok: true });
    expect((await getSettings(a))?.staffName).toBe('A');
    expect(await restoreFromFile(a, JSON.stringify(await exportMenu(b)))).toMatchObject({ ok: false, error: expect.stringMatching(/not a full backup/) });
    expect(await restoreFromFile(a, 'junk')).toMatchObject({ ok: false });
  });

  it('exportCsv builds each file for a range; log only when asked', async () => {
    const deps = testDeps('2026-04-10T02:00:00.000Z');
    const db = await onboardedDb(deps);
    await recordSale(db, { lines: [pancitSenior, tea] }, deps);
    await recordSale(db, { lines: [tea] }, deps);
    const range = { fromKey: '2026-04-01', toKey: '2026-06-30' };
    const sales = await exportCsv(db, 'sales', range, '2026-Q2');
    expect(sales).toMatchObject({ filename: 'talakita-sales-2026-Q2.csv', rows: 3 });
    expect(sales.content.startsWith('﻿order_id,date,business,staff,product')).toBe(true);
    expect(await exportCsv(db, 'orders', range)).toMatchObject({ filename: 'talakita-orders-2026-04-01_to_2026-06-30.csv', rows: 2 });
    const log = await exportCsv(db, 'senior-pwd-log', range, '2026-Q2');
    expect(log).toMatchObject({ filename: 'talakita-senior-pwd-log-2026-Q2.csv', rows: 1 });
    expect(log.content).toContain('Pancit ×1');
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

describe('[F6-04] backups with businesses and payment groups (schema v5)', () => {
  it('[F6-04] export carries businesses, per-business prices and payment groups; restoring brings them to a new phone', async () => {
    const deps = testDeps('2026-12-04T02:00:00.000Z');
    const a = await onboardedDb(deps);
    await seedMenus(a, deps);
    await a.paymentGroups.add({ id: 'g1', businessId: 'grumpys', orderIds: [], totalCentavos: 0, paidAt: '2026-12-04T02:00:00.000Z', createdAt: '2026-12-04T02:00:00.000Z', updatedAt: '2026-12-04T02:00:00.000Z' });
    const file = await exportBackup(a, deps);
    expect(file.businesses.map((b) => b.id)).toEqual(['grumpys', 'stall']);
    expect(file.paymentGroups.map((g) => g.id)).toEqual(['g1']);
    expect(file.products.find((p) => p.templateKey === 'grumpys/beef-tapa')!.perBusiness).toEqual({ grumpys: { available: true, priceCentavos: 10_900 } });

    const b = freshDb();
    const r = await restoreFromFile(b, JSON.stringify(file), testDeps('2026-12-04T03:00:00.000Z', 'b'));
    // The new phone already has both businesses (created with its database); the file adds the payment group.
    expect(r).toMatchObject({ ok: true, plan: { businesses: { added: 0 }, paymentGroups: { added: 1 } } });
    expect((await b.businesses.toArray()).map((x) => x.label).sort()).toEqual(['Food Stall', "Grumpy's"]);
    expect(await menuOf(b, 'grumpys')).toHaveLength(37);
  });

  it('[F6-04] a menu file carries the businesses with the products, never payment groups', async () => {
    const deps = testDeps('2026-12-04T02:00:00.000Z');
    const a = await onboardedDb(deps);
    await seedMenus(a, deps);
    await a.paymentGroups.add({ id: 'g1', businessId: 'grumpys', orderIds: [], totalCentavos: 0, paidAt: '2026-12-04T02:00:00.000Z', createdAt: '2026-12-04T02:00:00.000Z', updatedAt: '2026-12-04T02:00:00.000Z' });
    const menu = await exportMenu(a, deps);
    expect(menu.businesses).toHaveLength(2);
    expect(menu.paymentGroups).toEqual([]);
  });
});

describe('CSV per business and the Unpaid CSV (specs/v4 F5-07, F5-09)', () => {
  it('[F5-07][F5-09] a business’s files hold only its orders and say so in the name; the Unpaid CSV lists who owes now', async () => {
    const deps = testDeps('2026-04-10T02:00:00.000Z');
    const db = await onboardedDb(deps);
    await recordSale(db, { lines: [tea], businessId: 'grumpys' }, deps);
    await recordSale(db, { lines: [tea], businessId: 'stall' }, deps);
    await recordSale(db, { lines: [tea], businessId: 'grumpys', payLater: true, customerLabel: 'Ate Joy' }, deps);
    const range = { fromKey: '2026-04-10', toKey: '2026-04-10' };
    const g = await exportCsv(db, 'orders', range, undefined, 'grumpys');
    expect(g).toMatchObject({ filename: "talakita-orders-grumpys-2026-04-10.csv", rows: 2 });
    expect(g.content).toContain("Grumpy's");
    expect(g.content).not.toContain('Food Stall');
    expect(await exportCsv(db, 'orders', range)).toMatchObject({ rows: 3 });
    const unpaid = await exportCsv(db, 'unpaid', range, undefined, undefined, new Date('2026-04-12T02:00:00.000Z'));
    expect(unpaid).toMatchObject({ filename: 'talakita-unpaid-2026-04-12.csv', rows: 1 });
    expect(unpaid.content).toContain('Ate Joy');
  });
});
