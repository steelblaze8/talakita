import Dexie from 'dexie';
import { describe, expect, it } from 'vitest';
import { SettingsError } from '../domain/index.ts';
import { makeItem, makeOrder, makeProduct } from '../domain/testing/fixtures.ts';
import { DB_NAME, DEVICE_KEY, LOCAL_ONLY_TABLES, SYNCED_TABLES, TalaKitaDB, getDb, openDatabase, openDb } from './db.ts';
import { getOrderWithItems } from './orders.ts';
import {
  META_KEYS,
  getMeta,
  getOrCreateDeviceId,
  getSettings,
  getSettingsOrDefault,
  saveSettings,
  setMeta,
  updateSettings,
} from './settings.ts';
import { SETUP, freshDb, testDeps } from './testing/setup.ts';

describe('schema', () => {
  it('opens at v5 with the expected tables and indexes', async () => {
    const db = freshDb();
    await db.open();
    expect(db.verno).toBe(5);
    const schema = Object.fromEntries(
      db.tables.map((t) => [t.name, [t.schema.primKey.keyPath ?? '(outbound)', ...t.schema.indexes.map((i) => i.name)]]),
    );
    expect(schema).toEqual({
      products: ['id', 'sortOrder', 'category', 'templateKey'],
      orders: ['id', 'createdAt', 'deviceId', 'updatedAt', 'businessId', 'paymentStatus', 'paidAt'],
      orderItems: ['id', 'orderId', '[orderId+lineNo]'],
      meta: ['key'],
      dayCloses: ['id', 'businessDate', 'deviceId', 'updatedAt', 'businessId'],
      storeSettings: ['id'],
      deviceSettings: ['(outbound)'],
      beneficiaries: ['orderId'],
      phoneSyncs: ['deviceId'],
      businesses: ['id'],
      paymentGroups: ['id', 'businessId', 'paidAt'],
    });
  });

  it('every table is either synced or local-only, never both (HANDOFF_E9 §4)', async () => {
    const db = freshDb();
    await db.open();
    const synced = new Set<string>(SYNCED_TABLES);
    const local = new Set<string>(LOCAL_ONLY_TABLES);
    expect([...synced].filter((t) => local.has(t))).toEqual([]);
    expect(db.tables.map((t) => t.name).sort()).toEqual([...synced, ...local].sort());
    expect(local).toContain('beneficiaries');
    expect(local).toContain('deviceSettings');
  });

  it('upgrades a v3 database to v4: settings split, Senior/PWD details moved out of orders', async () => {
    const name = `test-upgrade-${crypto.randomUUID()}`;
    const v3 = new Dexie(name);
    v3.version(1).stores({
      products: 'id, sortOrder, category',
      orders: 'id, createdAt, deviceId, updatedAt',
      orderItems: 'id, orderId',
      settings: '',
      meta: 'key',
    });
    v3.version(2).stores({ orderItems: 'id, orderId, [orderId+lineNo]' });
    v3.version(3).stores({ dayCloses: 'id, businessDate, deviceId, updatedAt' });
    const senior = makeOrder({ id: 'o-senior', beneficiaries: [{ type: 'senior', name: 'Lola', idNumber: 'SC-1' }] });
    const plain = makeOrder({ id: 'o-plain' });
    await v3.table('orders').bulkAdd([senior, plain]);
    await v3.table('settings').put({ ...SETUP, deviceId: 'dev-old' }, 'settings');
    await v3.table('meta').add({ key: 'deviceId', value: 'dev-old' });
    v3.close();

    const db = new TalaKitaDB(name);
    await db.open();
    expect(db.verno).toBe(5);
    expect(db.tables.map((t) => t.name)).not.toContain('settings');
    expect(await getSettings(db)).toEqual({ ...SETUP, deviceId: 'dev-old' });
    expect(await db.storeSettings.toArray()).toEqual([
      {
        id: expect.stringMatching(/^[0-9a-f-]{36}$/),
        businessName: SETUP.businessName,
        taxRegime: SETUP.taxRegime,
        taxBase: SETUP.taxBase,
        updatedAt: expect.any(String),
      },
    ]);
    // The synced orders table no longer holds names or IDs…
    for (const o of await db.orders.toArray()) expect(o).not.toHaveProperty('beneficiaries');
    // …they are in the local table, and orders read through the repository carry them again.
    expect(await db.beneficiaries.toArray()).toEqual([{ orderId: 'o-senior', beneficiaries: senior.beneficiaries }]);
    expect((await getOrderWithItems(db, 'o-senior'))?.order).toEqual(senior);
    expect((await getOrderWithItems(db, 'o-plain'))?.order).toEqual(plain);
    await db.delete();
  });

  it('upgrades a v3 database that never finished setup (no settings row)', async () => {
    const name = `test-upgrade-${crypto.randomUUID()}`;
    const v3 = new Dexie(name);
    v3.version(3).stores({
      products: 'id, sortOrder, category',
      orders: 'id, createdAt, deviceId, updatedAt',
      orderItems: 'id, orderId, [orderId+lineNo]',
      settings: '',
      meta: 'key',
      dayCloses: 'id, businessDate, deviceId, updatedAt',
    });
    await v3.open();
    v3.close();
    const db = new TalaKitaDB(name);
    expect(await getSettings(db)).toBeNull();
    expect(await db.storeSettings.count()).toBe(0);
    await db.delete();
  });

  it('upgrades a v2 database to v4: simple products, displayName = productName, empty dayCloses', async () => {
    const name = `test-upgrade-${crypto.randomUUID()}`;
    const v2 = new Dexie(name);
    v2.version(1).stores({
      products: 'id, sortOrder, category',
      orders: 'id, createdAt, deviceId, updatedAt',
      orderItems: 'id, orderId',
      settings: '',
      meta: 'key',
    });
    v2.version(2).stores({ orderItems: 'id, orderId, [orderId+lineNo]' });
    const { optionGroups: _o, needsPriceReview: _n, ...oldProduct } = makeProduct({ id: 'p1', name: 'Pancit' });
    const { selectedOptions: _s, displayName: _d, ...oldItem } = makeItem({ id: 'i1', orderId: 'o1', productName: 'Iced tea' });
    await v2.table('products').add(oldProduct);
    await v2.table('orderItems').add(oldItem);
    v2.close();

    const db = new TalaKitaDB(name);
    await db.open();
    expect(db.verno).toBe(5);
    const { priceCentavos: _p, ...withoutOldPrice } = oldProduct; // v5 drops the old single price
    expect(await db.products.get('p1')).toEqual({ ...withoutOldPrice, optionGroups: [], needsPriceReview: false });
    expect(await db.orderItems.get('i1')).toEqual({ ...oldItem, selectedOptions: [], displayName: 'Iced tea' });
    expect(await db.dayCloses.count()).toBe(0);
    await db.delete();
  });

  it('upgrades a v1 database: existing items get line numbers per order, data kept', async () => {
    const name = `test-upgrade-${crypto.randomUUID()}`;
    const v1 = new Dexie(name);
    v1.version(1).stores({
      products: 'id, sortOrder, category',
      orders: 'id, createdAt, deviceId, updatedAt',
      orderItems: 'id, orderId',
      settings: '',
      meta: 'key',
    });
    const item = (id: string, orderId: string) => {
      const { lineNo: _l, selectedOptions: _s, displayName: _d, ...v1Item } = makeItem({ id, orderId });
      return v1Item;
    };
    await v1.table('orderItems').bulkAdd([item('b', 'o1'), item('a', 'o1'), item('c', 'o2')]);
    await v1.table('meta').add({ key: 'deviceId', value: 'dev-old' });
    v1.close();

    const db = new TalaKitaDB(name);
    const items = await db.orderItems.orderBy('id').toArray();
    expect(items.map((i) => [i.id, i.orderId, i.lineNo, i.displayName, i.selectedOptions])).toEqual([
      ['a', 'o1', 0, 'Pancit', []],
      ['b', 'o1', 1, 'Pancit', []],
      ['c', 'o2', 0, 'Pancit', []],
    ]);
    expect(db.verno).toBe(5);
    expect(await getOrCreateDeviceId(db)).toBe('dev-old');
    await db.delete();
  });
});

describe('app database', () => {
  it('getDb returns one shared "talakita" database', () => {
    expect(getDb()).toBe(getDb());
    expect(getDb().name).toBe(DB_NAME);
  });

  it('openDb opens it once and caches the promise', async () => {
    expect(openDb()).toBe(openDb());
    expect(await openDb()).toBe(getDb());
    expect(getDb().isOpen()).toBe(true);
  });

  it('openDatabase rejects with the storage cause when IndexedDB refuses to open', async () => {
    const original = IDBFactory.prototype.open;
    IDBFactory.prototype.open = () => {
      throw new DOMException('blocked', 'SecurityError');
    };
    try {
      const err = (await openDatabase(freshDb()).catch((e: unknown) => e)) as Error;
      expect(err.name).toBe('SecurityError');
    } finally {
      IDBFactory.prototype.open = original;
    }
  });
});

describe('device id', () => {
  it('is created once and then stays the same', async () => {
    const db = freshDb();
    const deps = testDeps();
    const first = await getOrCreateDeviceId(db, deps);
    expect(first).toBe('id-1');
    expect(await getOrCreateDeviceId(db, deps)).toBe('id-1');
    expect(await getMeta(db, META_KEYS.deviceId)).toBe('id-1');
  });

  it('defaults to a random UUID', async () => {
    const id = await getOrCreateDeviceId(freshDb());
    expect(id).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('survives closing and reopening the database', async () => {
    const db = freshDb();
    const id = await getOrCreateDeviceId(db, testDeps());
    db.close();
    const reopened = new TalaKitaDB(db.name);
    expect(await getOrCreateDeviceId(reopened, testDeps('2026-01-01T00:00:00Z', 'other'))).toBe(id);
    reopened.close();
  });

  it('two concurrent first calls agree on one id', async () => {
    const db = freshDb();
    const deps = testDeps();
    const [a, b] = await Promise.all([getOrCreateDeviceId(db, deps), getOrCreateDeviceId(db, deps)]);
    expect(a).toBe(b);
  });
});

describe('settings', () => {
  it('is null before onboarding; defaults are available for early screens', async () => {
    const db = freshDb();
    expect(await getSettings(db)).toBeNull();
    expect(await getSettingsOrDefault(db, testDeps())).toMatchObject({
      deviceId: 'id-1',
      taxRegime: 'unset',
      taxBase: 'gross',
      onboardingDone: false,
    });
  });

  it('saves with this install’s device id and trims names', async () => {
    const db = freshDb();
    const deps = testDeps();
    const deviceId = await getOrCreateDeviceId(db, deps);
    const saved = await saveSettings(db, { ...SETUP, businessName: '  Aling   Nena  ' }, deps);
    expect(saved).toEqual({ ...SETUP, businessName: 'Aling Nena', deviceId });
    expect(await getSettings(db)).toEqual(saved);
    expect(await getSettingsOrDefault(db)).toEqual(saved);
  });

  it('rejects blank names', async () => {
    await expect(saveSettings(freshDb(), { ...SETUP, staffName: '  ' }, testDeps())).rejects.toThrow(SettingsError);
  });

  it('updates part of the settings but never the device id', async () => {
    const db = freshDb();
    const saved = await saveSettings(db, SETUP, testDeps());
    const patch = { taxRegime: 'eight', deviceId: 'hacked' } as Parameters<typeof updateSettings>[1];
    const next = await updateSettings(db, patch);
    expect(next).toMatchObject({ taxRegime: 'eight', deviceId: saved.deviceId });
  });

  it('stores the store part and the phone part apart; a phone-only change leaves the store row alone', async () => {
    const db = freshDb();
    const deps = testDeps();
    await saveSettings(db, SETUP, deps);
    const [before] = await db.storeSettings.toArray();
    expect(await db.deviceSettings.get(DEVICE_KEY)).toEqual({
      deviceId: 'id-1',
      staffName: SETUP.staffName,
      menuOwner: SETUP.menuOwner,
      onboardingDone: true,
    });

    await updateSettings(db, { staffName: 'Counter 2' }, deps);
    expect(await db.storeSettings.toArray()).toEqual([before]); // not rewritten (same updatedAt)

    await updateSettings(db, { taxBase: 'net' }, deps);
    const [after] = await db.storeSettings.toArray();
    expect(after).toMatchObject({ id: before!.id, taxBase: 'net' });
    expect(after!.updatedAt > before!.updatedAt).toBe(true);
    expect(await getSettings(db)).toMatchObject({ staffName: 'Counter 2', taxBase: 'net' });
  });

  it('cannot update before onboarding', async () => {
    await expect(updateSettings(freshDb(), { taxBase: 'net' })).rejects.toThrow(/not been set up/);
  });
});

describe('meta', () => {
  it('stores and overwrites values', async () => {
    const db = freshDb();
    expect(await getMeta(db, META_KEYS.lastBackupAt)).toBeUndefined();
    await setMeta(db, META_KEYS.lastBackupAt, 'a');
    await setMeta(db, META_KEYS.lastBackupAt, 'b');
    expect(await getMeta(db, META_KEYS.lastBackupAt)).toBe('b');
  });
});
