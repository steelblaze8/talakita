import dexieCloud from 'dexie-cloud-addon';
import { describe, expect, it, vi } from 'vitest';
import { DB_NAME, DEVICE_KEY, LOCAL_ONLY_TABLES, SYNCED_TABLES, TalaKitaDB, cloudOptions, hasCloud } from './db.ts';
import { getOrderWithItems, recordSale } from './orders.ts';
import { META_KEYS, getMeta, getSettings, saveSettings, setMeta } from './settings.ts';
import { countLocal, getCurrentStore, getLastSyncedAt, keepPhoneOnlyData, setCurrentStore } from './syncSupport.ts';
import { recordPhoneSync } from './phoneSyncs.ts';
import { SETUP, freshDb, onboardedDb, testDeps } from './testing/setup.ts';

const lola = [{ type: 'senior' as const, name: 'Lola', idNumber: 'SC-1' }];
const pancit = { productName: 'Pancit', unitPriceCentavos: 12_000, qty: 1, discountType: 'senior' as const };

/** What Dexie Cloud's logout does to the database: clear every table (DECISIONS D49). */
async function clearLikeLogout(db: TalaKitaDB) {
  await db.transaction('rw', db.tables, async () => {
    for (const t of db.tables) await t.clear();
  });
}

describe('Dexie Cloud settings', () => {
  it('keep the existing database name, sync no phone-only table, and use TalaKita’s own sign-in screens', () => {
    const o = cloudOptions('https://example.dexie.cloud');
    expect(o).toMatchObject({ nameSuffix: false, requireAuth: false, customLoginGui: true, socialAuth: false });
    expect(o.unsyncedTables).toEqual([...LOCAL_ONLY_TABLES]);
  });

  it('with the real addon: the name stays "talakita", local tables are not marked for sync, synced ones are', async () => {
    const db = new TalaKitaDB(DB_NAME, { addons: [dexieCloud] });
    db.cloud.configure({ ...cloudOptions('https://example.dexie.cloud'), disableWebSocket: true, disableEagerSync: true });
    expect(db.name).toBe(DB_NAME);
    expect(hasCloud(db)).toBe(true);
    const schema = db.cloud.schema!;
    for (const t of LOCAL_ONLY_TABLES) expect(schema[t]?.markedForSync, t).toBe(false);
    for (const t of SYNCED_TABLES) expect(schema[t]?.markedForSync, t).toBe(true);
    db.close();
    expect(hasCloud(freshDb())).toBe(false);
  });
});

describe('turning sync on and off on a phone that already has sales (real addon, no network)', () => {
  it('the same database opens with its data, both ways, and the Senior/PWD details stay put', async () => {
    const fetch = vi.fn(() => Promise.reject(new TypeError('offline in tests')));
    vi.stubGlobal('fetch', fetch);
    const name = `phone-${crypto.randomUUID()}`;
    try {
      const deps = testDeps();
      const before = new TalaKitaDB(name);
      await saveSettings(before, SETUP, deps);
      const { order } = await recordSale(before, { lines: [pancit], beneficiaries: lola }, deps);
      before.close();

      const cloudDb = new TalaKitaDB(name, { addons: [dexieCloud] });
      cloudDb.cloud.configure({ ...cloudOptions('https://example.dexie.cloud'), disableWebSocket: true, disableEagerSync: true });
      await cloudDb.open();
      expect(cloudDb.name).toBe(name);
      expect(await getSettings(cloudDb)).toMatchObject({ businessName: SETUP.businessName });
      expect((await getOrderWithItems(cloudDb, order.id))?.order.beneficiaries).toEqual(lola);
      // A sale while sync is on but signed out still saves locally.
      await recordSale(cloudDb, { lines: [pancit] }, deps);
      cloudDb.close();

      const after = new TalaKitaDB(name); // sync turned off again
      await after.open();
      expect(await after.orders.count()).toBe(2);
      expect((await getOrderWithItems(after, order.id))?.order.beneficiaries).toEqual(lola);
      await after.delete();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('keepPhoneOnlyData (sign-out)', () => {
  it('puts back settings, Senior/PWD details and meta after a logout clears everything', async () => {
    const deps = testDeps();
    const db = await onboardedDb(deps);
    const { order } = await recordSale(db, { lines: [pancit], beneficiaries: lola }, deps);
    await setMeta(db, META_KEYS.lastBackupAt, '2026-04-01T00:00:00.000Z');

    await keepPhoneOnlyData(db, () => clearLikeLogout(db));

    expect(await db.deviceSettings.get(DEVICE_KEY)).toMatchObject({ staffName: SETUP.staffName });
    expect(await db.beneficiaries.get(order.id)).toEqual({ orderId: order.id, beneficiaries: lola });
    expect(await getMeta(db, META_KEYS.lastBackupAt)).toBe('2026-04-01T00:00:00.000Z');
    expect(await getMeta(db, META_KEYS.deviceId)).toBe('id-1');
    // The synced store data is gone from the phone (it is in the cloud)…
    expect(await db.orders.count()).toBe(0);
    expect(await db.storeSettings.count()).toBe(0);
    // …but the app still knows the business, so it doesn't fall back to setup.
    expect(await getSettings(db)).toMatchObject({ businessName: SETUP.businessName, staffName: SETUP.staffName });
    expect(await getOrderWithItems(db, order.id)).toBeUndefined();
  });

  it('the kept copy of store settings has no cloud sharing fields; a failed action still restores', async () => {
    const deps = testDeps();
    const db = await onboardedDb(deps);
    await db.storeSettings.toCollection().modify({ realmId: 'rlm-1', owner: 'usr-1' } as never);
    await expect(
      keepPhoneOnlyData(db, async () => {
        await clearLikeLogout(db);
        throw new Error('network');
      }),
    ).rejects.toThrow('network');
    const copy = JSON.parse((await getMeta(db, META_KEYS.storeSettingsCopy))!) as object;
    expect(Object.keys(copy).sort()).toEqual(['businessName', 'id', 'taxBase', 'taxRegime', 'updatedAt']);
    expect(await db.deviceSettings.count()).toBe(1);
  });

  it('before setup there is nothing to keep, and nothing breaks', async () => {
    const db = freshDb();
    await expect(keepPhoneOnlyData(db, async () => 'ok')).resolves.toBe('ok');
    expect(await getMeta(db, META_KEYS.storeSettingsCopy)).toBeUndefined();
  });
});

describe('store settings with more than one row (a staff phone that joined a store)', () => {
  it('the current store’s row wins; without one, the first row', async () => {
    const db = await onboardedDb(testDeps());
    const [own] = await db.storeSettings.toArray();
    await db.storeSettings.add({ ...own!, id: 'store-row', businessName: 'The Store', realmId: 'rlm-store' } as never);
    expect((await getSettings(db))?.businessName).toBe(SETUP.businessName);
    await setCurrentStore(db, 'rlm-store');
    expect(await getCurrentStore(db)).toBe('rlm-store');
    expect((await getSettings(db))?.businessName).toBe('The Store');
    await setCurrentStore(db, null);
    expect(await getCurrentStore(db)).toBeUndefined();
  });
});

describe('upload counts and last sync', () => {
  it('a new store sends everything; joining sends only this phone’s own sales', async () => {
    const deps = testDeps();
    const db = await onboardedDb(deps);
    await recordSale(db, { lines: [pancit], beneficiaries: lola }, deps);
    await db.orders.add({ ...(await db.orders.toArray())[0]!, id: 'other', deviceId: 'dev-b' });
    await db.products.add({ id: 'p1' } as never);
    expect(await countLocal(db, true)).toEqual({ products: 1, sales: 2, dayCloses: 0, detailsKeptOnPhone: 1 });
    expect(await countLocal(db, false)).toEqual({ products: 0, sales: 1, dayCloses: 0, detailsKeptOnPhone: 1 });
  });

  it('last synced comes from this phone’s own row', async () => {
    const db = await onboardedDb(testDeps());
    expect(await getLastSyncedAt(db)).toBeUndefined();
    await recordPhoneSync(db, '2026-11-29T10:00:00.000Z');
    expect(await getLastSyncedAt(db)).toBe('2026-11-29T10:00:00.000Z');
    expect(await getLastSyncedAt(freshDb())).toBeUndefined();
  });
});
