import Dexie from 'dexie';
import { describe, expect, it } from 'vitest';
import { SettingsError } from '../domain/index.ts';
import { makeItem, makeProduct } from '../domain/testing/fixtures.ts';
import { DB_NAME, TalaKitaDB, getDb, openDatabase, openDb } from './db.ts';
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
  it('opens at v3 with the expected tables and indexes', async () => {
    const db = freshDb();
    await db.open();
    expect(db.verno).toBe(3);
    const schema = Object.fromEntries(
      db.tables.map((t) => [t.name, [t.schema.primKey.keyPath ?? '(outbound)', ...t.schema.indexes.map((i) => i.name)]]),
    );
    expect(schema).toEqual({
      products: ['id', 'sortOrder', 'category'],
      orders: ['id', 'createdAt', 'deviceId', 'updatedAt'],
      orderItems: ['id', 'orderId', '[orderId+lineNo]'],
      settings: ['(outbound)'],
      meta: ['key'],
      dayCloses: ['id', 'businessDate', 'deviceId', 'updatedAt'],
    });
  });

  it('upgrades a v2 database to v3: simple products, displayName = productName, empty dayCloses', async () => {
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
    expect(db.verno).toBe(3);
    expect(await db.products.get('p1')).toEqual({ ...oldProduct, optionGroups: [], needsPriceReview: false });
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
    expect(db.verno).toBe(3);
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
