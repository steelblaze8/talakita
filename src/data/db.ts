/**
 * Dexie (IndexedDB) schema. The only file that defines tables.
 *
 * Schema changes: add `this.version(n + 1).stores(...).upgrade(...)` below
 * (never edit an existing version), bump SCHEMA_VERSION in src/domain/schema.ts,
 * add a backup migration in src/domain/backup.ts, and add tests for both.
 */
import Dexie, { type EntityTable, type Table } from 'dexie';
import {
  addLineNumbers,
  splitSettings,
  upgradeItemToV3,
  upgradeProductToV3,
  type Beneficiary,
  type DayClose,
  type DeviceSettings,
  type Meta,
  type Order,
  type OrderItem,
  type PhoneSync,
  type Product,
  type Settings,
  type StoreSettings,
} from '../domain/index.ts';

export const DB_NAME = 'talakita';
/** Out-of-line key of the single deviceSettings row (schema v4). */
export const DEVICE_KEY = 'device';

/**
 * Tables that must never leave this phone (HANDOFF_E9 §4). M3 passes this to
 * Dexie Cloud as `unsyncedTables`; a test checks every table is either here or synced.
 */
export const LOCAL_ONLY_TABLES = ['deviceSettings', 'beneficiaries', 'meta'] as const;
/** Tables a store's phones share once cloud sync is on. */
export const SYNCED_TABLES = ['products', 'orders', 'orderItems', 'dayCloses', 'storeSettings', 'phoneSyncs'] as const;

/** An order as stored since v4: Senior/PWD details live in the local `beneficiaries` table. */
export type StoredOrder = Omit<Order, 'beneficiaries'>;

/** One order's Senior/PWD details (schema v4), keyed by orderId. Local only. */
export interface OrderBeneficiaries {
  orderId: string;
  beneficiaries: Beneficiary[];
}

export class TalaKitaDB extends Dexie {
  // `declare` (not `!`) so class-field semantics don't wipe the tables Dexie sets up.
  declare products: EntityTable<Product, 'id'>;
  declare orders: EntityTable<StoredOrder, 'id'>;
  declare orderItems: EntityTable<OrderItem, 'id'>;
  declare meta: EntityTable<Meta, 'key'>;
  declare dayCloses: EntityTable<DayClose, 'id'>;
  /** Synced. One row per store (v4). */
  declare storeSettings: EntityTable<StoreSettings, 'id'>;
  /** Local. Single row under the out-of-line key DEVICE_KEY (v4). */
  declare deviceSettings: Table<DeviceSettings, string>;
  /** Local. Senior/PWD names and IDs (v4). */
  declare beneficiaries: EntityTable<OrderBeneficiaries, 'orderId'>;
  /** Synced. Each phone's last finished sync, for "do totals include every phone?" (v4). */
  declare phoneSyncs: EntityTable<PhoneSync, 'deviceId'>;

  constructor(name: string = DB_NAME) {
    super(name);
    // v1 — HANDOFF §4. Only fields used in queries are indexed.
    this.version(1).stores({
      products: 'id, sortOrder, category',
      orders: 'id, createdAt, deviceId, updatedAt',
      orderItems: 'id, orderId',
      settings: '',
      meta: 'key',
    });
    // v2 — OrderItem.lineNo (keeps items in the order they were rung up).
    // Existing items are numbered per order by id, the same rule as the v1→v2 backup migration.
    this.version(2)
      .stores({ orderItems: 'id, orderId, [orderId+lineNo]' })
      .upgrade(async (tx) => {
        const items = tx.table<Omit<OrderItem, 'lineNo'> & { lineNo?: number }, string>('orderItems');
        const all = await items.toArray();
        const missing = all.filter((it) => it.lineNo === undefined);
        if (missing.length > 0) await items.bulkPut(addLineNumbers(missing));
      });
    // v3 — HANDOFF_v2 §1: product options + price review (E1/E5), item option
    // snapshots + displayName (E1), and the dayCloses table (E4). Defaults come
    // from the same domain functions as the v2 → v3 backup migration.
    this.version(3)
      .stores({ dayCloses: 'id, businessDate, deviceId, updatedAt' })
      .upgrade(async (tx) => {
        await tx.table('products').toCollection().modify((p: Record<string, unknown>) => {
          Object.assign(p, upgradeProductToV3(p));
        });
        await tx.table('orderItems').toCollection().modify((it: Record<string, unknown>) => {
          Object.assign(it, upgradeItemToV3(it));
        });
      });
    // v4 — HANDOFF_E9 §4–5: get the data ready for cloud sync before sync is
    // ever turned on (Dexie Cloud advises against upgrades of synced tables).
    // The old `settings` table is still readable here and dropped afterwards.
    this.version(4)
      .stores({
        settings: null,
        storeSettings: 'id',
        deviceSettings: '',
        beneficiaries: 'orderId',
        phoneSyncs: 'deviceId',
      })
      .upgrade(async (tx) => {
        const old = (await tx.table<Settings, string>('settings').get('settings')) ?? null;
        if (old) {
          const { store, device } = splitSettings(old, crypto.randomUUID(), new Date().toISOString());
          await tx.table('storeSettings').add(store);
          await tx.table('deviceSettings').put(device, DEVICE_KEY);
        }
        const details: OrderBeneficiaries[] = [];
        await tx.table('orders').toCollection().modify((o: Partial<Order>) => {
          if (o.beneficiaries?.length && o.id) details.push({ orderId: o.id, beneficiaries: o.beneficiaries });
          delete o.beneficiaries;
        });
        await tx.table('beneficiaries').bulkPut(details);
      });
  }
}

/** Clock and id source, injectable for tests. */
export interface Deps {
  now: () => string;
  newId: () => string;
}

export const systemDeps: Deps = {
  now: () => new Date().toISOString(),
  newId: () => crypto.randomUUID(),
};

let instance: TalaKitaDB | undefined;

/** The app's database (opened lazily on first use). */
export function getDb(): TalaKitaDB {
  instance ??= new TalaKitaDB();
  return instance;
}

let opening: Promise<TalaKitaDB> | undefined;

/**
 * Opens the app's database once and remembers the outcome. The UI waits on
 * this before any live query: when IndexedDB can't open (private mode,
 * blocked or full storage, failed upgrade), Dexie's liveQuery waits forever
 * instead of erroring, so this promise is the only place the failure shows.
 * A failure stays cached; reloading the page retries.
 */
export function openDb(): Promise<TalaKitaDB> {
  opening ??= openDatabase(getDb());
  return opening;
}

/** Opens `db`, rejecting with Dexie's open error (its `inner` holds the IndexedDB cause). */
export async function openDatabase(db: TalaKitaDB): Promise<TalaKitaDB> {
  await db.open();
  return db;
}
