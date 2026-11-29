/**
 * Picks the sync adapter once, after the database is open (HANDOFF_E9 §3):
 * Dexie Cloud when the build turned sync on, the in-memory FakeAdapter when an
 * E2E test asks for it, otherwise "off" (the app as before). The two real
 * adapters are separate chunks, loaded only when used.
 */
import {
  SYNCED_TABLES,
  applySyncedRows,
  countLocal,
  getLastSyncedAt,
  getOrCreateDeviceId,
  hasCloud,
  dropSignedOutCopies,
  keepLocalData,
  openDb,
  recordPhoneSync,
  setCurrentStore,
  syncedChangesSince,
  type TalaKitaDB,
} from '../../data/index.ts';
import { FAKE_CLOUD_BINDING, FAKE_SYNC_FLAG } from '../../sync/flags.ts';
import { createNoopAdapter } from '../../sync/noop.ts';
import type { SyncAdapter } from '../../sync/types.ts';


async function create(db: TalaKitaDB): Promise<SyncAdapter> {
  if ((globalThis as Record<string, unknown>)[FAKE_SYNC_FLAG] === true) {
    const [{ FakeCloud, createFakeAdapter }, { bridgedFakeServer }] = await Promise.all([
      import('../../sync/fake.ts'),
      import('../../sync/fake-bridge.ts'),
    ]);
    const call = (globalThis as Record<string, unknown>)[FAKE_CLOUD_BINDING];
    const server = typeof call === 'function' ? bridgedFakeServer(call as Parameters<typeof bridgedFakeServer>[0]) : new FakeCloud();
    return createFakeAdapter(server, {
      countLocal: (whole) => countLocal(db, whole),
      pollMs: 1000,
      local: {
        changesSince: (since) => syncedChangesSince(db, since),
        apply: (changes) => applySyncedRows(db, changes),
        recordSync: (at) => recordPhoneSync(db, at),
        lastSyncedAt: () => getLastSyncedAt(db),
      },
    });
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
        keepLocalData: (action) => keepLocalData(db, action),
        dropSignedOutCopies: () => dropSignedOutCopies(db),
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
