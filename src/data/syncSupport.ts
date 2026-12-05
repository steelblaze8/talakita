/**
 * What the sync adapter needs from this phone's data (HANDOFF_E9 §6). Kept
 * here so src/sync stays free of TalaKita's tables beyond their names.
 */
import { DEVICE_KEY, LOCAL_ONLY_TABLES, SYNCED_TABLES, systemDeps, type TalaKitaDB } from './db.ts';
import { META_KEYS, getMeta, getOrCreateDeviceId, getStoreSettings, setMeta } from './settings.ts';

export interface LocalCounts {
  products: number;
  sales: number;
  dayCloses: number;
  detailsKeptOnPhone: number;
}

/**
 * Runs `action` (signing out) so that everything stays on the phone (HANDOFF_E9 §6.1).
 * Dexie Cloud's logout clears every table, local-only ones included (DECISIONS D49).
 * When it did, the whole snapshot is put back and the time is noted, so that
 * the next sign-in can drop those copies first (dropSignedOutCopies). Nothing is
 * put back when the action didn't clear anything (e.g. sign-out was refused):
 * rewriting old copies while still syncing could undo newer changes.
 */
export async function keepLocalData<T>(db: TalaKitaDB, action: () => Promise<T>, now: () => string = systemDeps.now): Promise<T> {
  const tables = [...LOCAL_ONLY_TABLES, ...SYNCED_TABLES].map((name) => db.table(name));
  const saved = await db.transaction('r', tables, async () => {
    const store = await getStoreSettings(db);
    const snapshot = await Promise.all(
      tables.map(async (t) => ({ t, keys: await t.toCollection().primaryKeys(), rows: await t.toArray() })),
    );
    return { store, snapshot, hadMeta: (await db.meta.count()) > 0 };
  });
  const restoreIfCleared = async () => {
    if (!saved.hadMeta || (await db.meta.count()) > 0) return;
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
      await setMeta(db, META_KEYS.signedOutAt, now());
    });
  };
  try {
    const result = await action();
    await restoreIfCleared();
    return result;
  } catch (err) {
    await restoreIfCleared(); // e.g. logout cleared, then its follow-up pull failed offline
    throw err;
  }
}

/** When a synced row last changed (phoneSyncs rows carry lastSyncedAt instead). */
const changedAt = (row: { updatedAt?: unknown; lastSyncedAt?: unknown }): string => String(row.updatedAt ?? row.lastSyncedAt ?? '');

/**
 * Before signing in again: drops the store copies that sign-out put back, so
 * the sign-in upload doesn't resend old versions over newer changes made on
 * other phones (they come back from the cloud). Keeps what changed while signed
 * out (new sales, voids), which the sign-in uploads. Returns how many were dropped.
 */
export async function dropSignedOutCopies(db: TalaKitaDB): Promise<number> {
  const signedOutAt = await getMeta(db, META_KEYS.signedOutAt);
  if (!signedOutAt) return 0;
  const tables = SYNCED_TABLES.map((name) => db.table(name));
  return db.transaction('rw', [...tables, db.meta], async () => {
    let dropped = 0;
    for (const t of tables) {
      const stale = await t
        .filter((row: { realmId?: string; updatedAt?: string; lastSyncedAt?: string }) => {
          // Rows made while signed out have no store yet ("unauthorized"): keep them.
          const fromCloud = Boolean(row.realmId) && row.realmId !== 'unauthorized';
          return fromCloud && changedAt(row) <= signedOutAt;
        })
        .primaryKeys();
      await t.bulkDelete(stale);
      dropped += stale.length;
    }
    await db.meta.delete(META_KEYS.signedOutAt);
    return dropped;
  });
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


/** Synced-table rows by table name, as stored (orders without Senior/PWD details). */
export type SyncedRows = Record<string, Record<string, unknown>[]>;

/**
 * Rows of the synced tables changed after `since` (every row when undefined).
 * Used by the FakeAdapter, which syncs like a server would; Dexie Cloud tracks
 * changes itself. Local-only tables are never read here.
 */
export async function syncedChangesSince(db: TalaKitaDB, since: string | undefined): Promise<SyncedRows> {
  const out: SyncedRows = {};
  await db.transaction('r', SYNCED_TABLES.map((t) => db.table(t)), async () => {
    for (const name of SYNCED_TABLES) {
      const rows = (await db.table(name).toArray()) as Record<string, unknown>[];
      out[name] = since === undefined ? rows : rows.filter((r) => changedAt(r) > since);
    }
  });
  return out;
}

/** Applies rows from the cloud with TalaKita's merge rule: the newer updatedAt wins. */
export async function applySyncedRows(db: TalaKitaDB, changes: SyncedRows): Promise<void> {
  const names = Object.keys(changes).filter((t) => (SYNCED_TABLES as readonly string[]).includes(t));
  if (names.length === 0) return;
  await db.transaction('rw', names.map((t) => db.table(t)), async () => {
    for (const name of names) {
      const t = db.table(name);
      const rows = changes[name] ?? [];
      const keyPath = t.schema.primKey.keyPath as string;
      const have = await t.bulkGet(rows.map((r) => r[keyPath] as string));
      const newer = rows.filter((r, i) => !have[i] || changedAt(r) > changedAt(have[i] as Record<string, unknown>));
      if (newer.length > 0) await t.bulkPut(newer);
    }
  });
}
