/**
 * Schema v5 upgrade and seeding against real (fake-IndexedDB) databases
 * (specs/v4 F6-01..03, F2-03, F2-04, F7-05).
 */
import Dexie from 'dexie';
import { describe, expect, it } from 'vitest';
import { makeDayClose, makeItem, makeOrder, makeProduct } from '../domain/testing/fixtures.ts';
import type { Product } from '../domain/index.ts';
import { DEVICE_KEY, TalaKitaDB } from './db.ts';
import { getOrderWithItems } from './orders.ts';
import { exportBackup, restoreFromFile } from './backup.ts';
import { listBusinesses, menuOf, seedMenus } from './seed.ts';
import { completeSetup, getSettings } from './settings.ts';
import { SETUP, freshDb, testDeps } from './testing/setup.ts';

/** A phone's database as E9 left it (Dexie v4), with stall sales from before v4. */
async function v4Phone(name: string) {
  const v4 = new Dexie(name);
  v4.version(4).stores({
    products: 'id, sortOrder, category',
    orders: 'id, createdAt, deviceId, updatedAt',
    orderItems: 'id, orderId, [orderId+lineNo]',
    meta: 'key',
    dayCloses: 'id, businessDate, deviceId, updatedAt',
    storeSettings: 'id',
    deviceSettings: '',
    beneficiaries: 'orderId',
    phoneSyncs: 'deviceId',
  });
  const strip = <T extends object>(o: T, ...keys: string[]) => Object.fromEntries(Object.entries(o).filter(([k]) => !keys.includes(k)));
  const lemon = strip(makeProduct({ id: 'uuid-lemon', name: 'Lemon', priceCentavos: 8000, category: 'Drinks', templateKey: 'seed/lemon', createdAt: '2026-11-01T00:00:00.000Z', updatedAt: '2026-11-01T00:00:00.000Z' }), 'perBusiness');
  const hibiscusEdited = strip(makeProduct({ id: 'uuid-hib', name: 'Gumamela', priceCentavos: 9500, category: 'Drinks', templateKey: 'seed/hibiscus', createdAt: '2026-11-01T00:00:00.000Z', updatedAt: '2026-11-20T00:00:00.000Z' }), 'perBusiness');
  const handmade = strip(makeProduct({ id: 'uuid-turon', name: 'Turon', priceCentavos: 2500, category: 'Snacks' }), 'perBusiness');
  const order = strip(makeOrder({ id: 'o-old', createdAt: '2026-11-30T03:00:00.000Z', grossCentavos: 13_000, netCentavos: 13_000 }), 'businessId', 'paymentStatus', 'paidAt', 'beneficiaries');
  await v4.table('products').bulkAdd([lemon, hibiscusEdited, handmade]);
  await v4.table('orders').add(order);
  await v4.table('orderItems').add(makeItem({ orderId: 'o-old', unitPriceCentavos: 13_000, lineTotalCentavos: 13_000 }));
  await v4.table('dayCloses').add(strip(makeDayClose({ id: 'c-old' }), 'businessId'));
  await v4.table('storeSettings').add({ id: 'store-1', businessName: SETUP.businessName, taxRegime: SETUP.taxRegime, taxBase: SETUP.taxBase, updatedAt: '2026-11-01T00:00:00.000Z' });
  await v4.table('deviceSettings').put({ deviceId: 'dev-old', staffName: SETUP.staffName, menuOwner: true, onboardingDone: true }, DEVICE_KEY);
  await v4.table('meta').add({ key: 'deviceId', value: 'dev-old' });
  v4.close();
}

const names = (products: readonly Product[]) => products.map((p) => p.name);

describe('schema v5 (Dexie)', () => {
  it('[F6-01] opens at version 5 with the businesses and payment groups tables and the new indexes', async () => {
    const db = freshDb();
    await db.open();
    expect(db.verno).toBe(5);
    const schema = Object.fromEntries(db.tables.map((t) => [t.name, [t.schema.primKey.keyPath ?? '(outbound)', ...t.schema.indexes.map((i) => i.name)]]));
    expect(schema).toMatchObject({
      products: ['id', 'sortOrder', 'category', 'templateKey'],
      orders: ['id', 'createdAt', 'deviceId', 'updatedAt', 'businessId', 'paymentStatus', 'paidAt'],
      dayCloses: ['id', 'businessDate', 'deviceId', 'updatedAt', 'businessId'],
      businesses: ['id'],
      paymentGroups: ['id', 'businessId', 'paidAt'],
    });
  });

  it('[F6-02][F6-03][F2-03][F2-04] upgrading an E9 (v4) phone: stall data kept as Food Stall and paid, both menus present, edits kept', async () => {
    const name = `test-v5-${crypto.randomUUID()}`;
    await v4Phone(name);
    const db = new TalaKitaDB(name);
    await db.open();
    expect(db.verno).toBe(5);

    // F6-03 (and worked example 7): old order → Food Stall, paid when made, no customer.
    const { order } = (await getOrderWithItems(db, 'o-old'))!;
    expect(order).toMatchObject({ businessId: 'stall', paymentStatus: 'paid', paidAt: '2026-11-30T03:00:00.000Z' });
    expect(order).not.toHaveProperty('customerLabel');
    expect(await db.dayCloses.get('c-old')).toMatchObject({ businessId: 'stall' });

    // F6-02: old products sold at the stall at their old price, not at Grumpy's.
    expect((await db.products.get('uuid-turon'))!.perBusiness).toEqual({ stall: { available: true, priceCentavos: 2500 } });

    // F2-03: both menus, seed/* matched (no second Lemon), Grumpy's added.
    expect(names(await menuOf(db, 'grumpys'))).toHaveLength(37);
    const stall = await menuOf(db, 'stall');
    expect(names(stall).filter((n) => n === 'Lemon')).toHaveLength(1);
    expect(names(stall)).toEqual(expect.arrayContaining(['Lemon', 'Gumamela', 'Turon', 'Piña Colada', 'Cheese & Beef Quesadilla', 'Pita Wrap']));
    expect(stall).toHaveLength(6);
    expect((await db.products.get('uuid-lemon'))!.icon).toBe('🍋');

    // F2-04: the edited Hibiscus keeps its name and price; no seed Hibiscus is added.
    expect(await db.products.get('uuid-hib')).toMatchObject({ name: 'Gumamela', perBusiness: { stall: { available: true, priceCentavos: 9500 } } });
    expect(await db.products.get('uuid-hib')).not.toHaveProperty('priceCentavos'); // the old single price is gone
    expect(stall.some((p) => p.name === 'Hibiscus')).toBe(false);

    // Businesses, with the handmade product's category kept on the stall's menu.
    const businesses = await listBusinesses(db);
    expect(businesses.map((b) => [b.id, b.label])).toEqual([['grumpys', "Grumpy's"], ['stall', 'Food Stall']]);
    expect(businesses[1]!.categories).toEqual(['Drinks', 'Food', 'Snacks']);

    // The phone reopens on the stall (it's what it used), settings intact.
    expect(await db.deviceSettings.get(DEVICE_KEY)).toMatchObject({ lastBusinessId: 'stall' });
    expect(await getSettings(db)).toMatchObject({ businessName: SETUP.businessName, deviceId: 'dev-old' });
    await db.delete();
  });

  it('[F6-02][F2-03] upgrading an older v3 phone goes through the same rules', async () => {
    const name = `test-v5-from-v3-${crypto.randomUUID()}`;
    const v3 = new Dexie(name);
    v3.version(3).stores({
      products: 'id, sortOrder, category',
      orders: 'id, createdAt, deviceId, updatedAt',
      orderItems: 'id, orderId, [orderId+lineNo]',
      settings: '',
      meta: 'key',
      dayCloses: 'id, businessDate, deviceId, updatedAt',
    });
    const { perBusiness: _pb, ...pita } = makeProduct({ id: 'uuid-pita', name: 'Pita Wrap', priceCentavos: 12_000, category: 'Food', templateKey: 'seed/pita-wrap' });
    await v3.table('products').add(pita);
    await v3.table('settings').put({ ...SETUP, deviceId: 'dev-3' }, 'settings');
    v3.close();
    const db = new TalaKitaDB(name);
    await db.open();
    expect((await db.products.get('uuid-pita'))!.perBusiness).toEqual({ stall: { available: true, priceCentavos: 12_000 } });
    expect(await menuOf(db, 'stall')).toHaveLength(5);
    expect(await menuOf(db, 'grumpys')).toHaveLength(37);
    expect(await db.deviceSettings.get(DEVICE_KEY)).toMatchObject({ lastBusinessId: 'stall' });
    await db.delete();
  });
});

describe('seedMenus', () => {
  it('[F2-03][F7-05] an empty phone gets both menus with confirmed prices; running it again changes nothing', async () => {
    const db = freshDb();
    const deps = testDeps('2026-12-04T02:00:00.000Z');
    // The businesses exist from the start (created with the database, T3); seeding adds the products.
    expect(await seedMenus(db, deps)).toEqual({ businesses: 0, added: 42, updated: 0 });
    expect(await menuOf(db, 'grumpys')).toHaveLength(37);
    expect((await menuOf(db, 'stall')).map((p) => p.category)).toEqual(['Drinks', 'Drinks', 'Drinks', 'Food', 'Food']);
    expect((await db.products.toArray()).every((p) => !p.needsPriceReview)).toBe(true);
    const before = await db.products.toArray();
    expect(await seedMenus(db, deps)).toEqual({ businesses: 0, added: 0, updated: 0 });
    expect(await db.products.toArray()).toEqual(before);
  });

  it('[F2-04][F2-11] a product hidden at one business stays hidden there after seeding again', async () => {
    const db = freshDb();
    const deps = testDeps('2026-12-04T02:00:00.000Z');
    await seedMenus(db, deps);
    const tapa = (await menuOf(db, 'grumpys')).find((p) => p.name === 'Beef Tapa')!;
    await db.products.update(tapa.id, { perBusiness: { grumpys: { available: false, priceCentavos: 10_900 } } });
    await seedMenus(db, deps);
    expect((await menuOf(db, 'grumpys')).some((p) => p.name === 'Beef Tapa')).toBe(false);
    expect(await db.products.where('templateKey').equals('grumpys/beef-tapa').count()).toBe(1);
  });
});

describe('a fresh phone gets both menus with no import (v4.2)', () => {
  it('[F2-03][F7-05] finishing setup saves the settings and seeds both menus, prices confirmed', async () => {
    const deps = testDeps();
    const db = freshDb();
    expect(await db.products.count()).toBe(0); // nothing is seeded when the database is created
    await completeSetup(db, SETUP, deps);
    expect(await getSettings(db)).toMatchObject({ businessName: SETUP.businessName, onboardingDone: true });
    expect((await menuOf(db, 'grumpys')).length).toBe(37);
    expect((await menuOf(db, 'stall')).map((p) => p.name)).toContain('Piña Colada');
    expect((await db.products.toArray()).some((p) => p.needsPriceReview)).toBe(false);
  });

  it('[F2-03] restoring an older backup adds the Grumpy’s menu without duplicating the stall products it already has', async () => {
    const deps = testDeps();
    const old = freshDb();
    await completeSetup(old, SETUP, deps);
    // An older phone's stall product, under its own id (not the seed's).
    await old.products.clear();
    await old.products.add(makeProduct({ id: 'uuid-pina', name: 'Piña Colada', templateKey: 'seed/pina-colada', priceCentavos: 13_000, category: 'Drinks' }));
    const file = JSON.stringify(await exportBackup(old, deps));

    const fresh = freshDb();
    expect(await restoreFromFile(fresh, file, testDeps('2026-05-01T00:00:00.000Z', 'new'))).toMatchObject({ ok: true, restoredSettings: true });
    const products = await fresh.products.toArray();
    expect(products.filter((p) => p.templateKey === 'seed/pina-colada').map((p) => p.id)).toEqual(['uuid-pina']);
    expect((await menuOf(fresh, 'grumpys')).length).toBe(37);
  });
});
