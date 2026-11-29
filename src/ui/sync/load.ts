/**
 * Picks the sync adapter once, after the database is open (HANDOFF_E9 §3):
 * Dexie Cloud when the build turned sync on, the in-memory FakeAdapter when an
 * E2E test asks for it, otherwise "off" (the app as before). The two real
 * adapters are separate chunks, loaded only when used.
 */
import {
  SYNCED_TABLES,
  countLocal,
  getLastSyncedAt,
  getOrCreateDeviceId,
  hasCloud,
  keepPhoneOnlyData,
  openDb,
  recordPhoneSync,
  setCurrentStore,
  type TalaKitaDB,
} from '../../data/index.ts';
import { FAKE_SYNC_FLAG } from '../../sync/flags.ts';
import { createNoopAdapter } from '../../sync/noop.ts';
import type { SyncAdapter } from '../../sync/types.ts';


async function create(db: TalaKitaDB): Promise<SyncAdapter> {
  if ((globalThis as Record<string, unknown>)[FAKE_SYNC_FLAG] === true) {
    const { FakeCloud, createFakeAdapter } = await import('../../sync/fake.ts');
    return createFakeAdapter(new FakeCloud(), { countLocal: (whole) => countLocal(db, whole) });
  }
  if (import.meta.env.VITE_SYNC_ENABLED === 'true' && hasCloud(db)) {
    const { createDexieCloudAdapter } = await import('../../sync/dexie-cloud.ts');
    return createDexieCloudAdapter({
      db,
      cloud: db.cloud,
      syncedTables: SYNCED_TABLES,
      phone: {
        deviceId: () => getOrCreateDeviceId(db),
        lastSyncedAt: () => getLastSyncedAt(db),
        recordSync: (at) => recordPhoneSync(db, at),
        keepPhoneOnlyData: (action) => keepPhoneOnlyData(db, action),
        setCurrentStore: (id) => setCurrentStore(db, id),
        countLocal: (whole) => countLocal(db, whole),
      },
    });
  }
  return createNoopAdapter();
}

let loading: Promise<SyncAdapter> | undefined;

/** The app's sync adapter (created once). */
export function loadSyncAdapter(): Promise<SyncAdapter> {
  loading ??= openDb().then(create);
  return loading;
}
