/**
 * What the sync adapter needs from this phone's data (HANDOFF_E9 §6). Kept
 * here so src/sync stays free of TalaKita's tables beyond their names.
 */
import { DEVICE_KEY, LOCAL_ONLY_TABLES, type TalaKitaDB } from './db.ts';
import { META_KEYS, getMeta, getOrCreateDeviceId, getStoreSettings, setMeta } from './settings.ts';

export interface LocalCounts {
  products: number;
  sales: number;
  dayCloses: number;
  detailsKeptOnPhone: number;
}

/**
 * Runs `action` (signing out) and puts the phone-only tables back afterwards.
 * Dexie Cloud's logout clears every table, local-only ones included (DECISIONS D49),
 * which would lose Senior/PWD details and this phone's settings. A copy of the
 * store settings is kept too, so the app still knows its business name signed out.
 */
export async function keepPhoneOnlyData<T>(db: TalaKitaDB, action: () => Promise<T>): Promise<T> {
  const tables = LOCAL_ONLY_TABLES.map((name) => db.table(name));
  const saved = await db.transaction('r', [...tables, db.storeSettings], async () => {
    const store = await getStoreSettings(db);
    const snapshot = await Promise.all(
      tables.map(async (t) => ({ t, keys: await t.toCollection().primaryKeys(), rows: await t.toArray() })),
    );
    return { store, snapshot };
  });
  try {
    return await action();
  } finally {
    await db.transaction('rw', tables, async () => {
      for (const { t, keys, rows } of saved.snapshot) {
        if (t.schema.primKey.keyPath) await t.bulkPut(rows);
        else await t.bulkPut(rows, keys as string[]); // outbound keys here are strings (DEVICE_KEY)
      }
      if (saved.store) {
        // Business fields only: the copy must not carry the cloud's sharing fields.
        const { id, businessName, taxRegime, taxBase, updatedAt } = saved.store;
        await setMeta(db, META_KEYS.storeSettingsCopy, JSON.stringify({ id, businessName, taxRegime, taxBase, updatedAt }));
      }
    });
  }
}

/** Remembers which store this phone belongs to (null after signing out). */
export async function setCurrentStore(db: TalaKitaDB, storeId: string | null): Promise<void> {
  if (storeId === null) await db.meta.delete(META_KEYS.storeId);
  else await setMeta(db, META_KEYS.storeId, storeId);
}

export function getCurrentStore(db: TalaKitaDB): Promise<string | undefined> {
  return getMeta(db, META_KEYS.storeId);
}

/** What a first upload sends: everything for a new store, only this phone's sales when joining one. */
export async function countLocal(db: TalaKitaDB, whole: boolean): Promise<LocalCounts> {
  const deviceId = await getOrCreateDeviceId(db);
  return db.transaction('r', [db.products, db.orders, db.dayCloses, db.beneficiaries], async () => ({
    products: whole ? await db.products.count() : 0,
    sales: whole ? await db.orders.count() : await db.orders.where('deviceId').equals(deviceId).count(),
    dayCloses: whole ? await db.dayCloses.count() : await db.dayCloses.where('deviceId').equals(deviceId).count(),
    detailsKeptOnPhone: await db.beneficiaries.count(),
  }));
}

/** This phone's last finished sync, from its synced row. */
export async function getLastSyncedAt(db: TalaKitaDB): Promise<string | undefined> {
  const device = await db.deviceSettings.get(DEVICE_KEY);
  return device ? (await db.phoneSyncs.get(device.deviceId))?.lastSyncedAt : undefined;
}

