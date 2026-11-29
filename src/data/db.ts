/**
 * Dexie (IndexedDB) schema. The only file that defines tables.
 *
 * Schema changes: add `this.version(n + 1).stores(...).upgrade(...)` below
 * (never edit an existing version), bump SCHEMA_VERSION in src/domain/schema.ts,
 * add a backup migration in src/domain/backup.ts, and add tests for both.
 */
import Dexie, { type EntityTable, type Table } from 'dexie';
import { addLineNumbers, type Meta, type Order, type OrderItem, type Product, type Settings } from '../domain/index.ts';

export const DB_NAME = 'talakita';
export const SETTINGS_KEY = 'settings';

export class TalaKitaDB extends Dexie {
  // `declare` (not `!`) so class-field semantics don't wipe the tables Dexie sets up.
  declare products: EntityTable<Product, 'id'>;
  declare orders: EntityTable<Order, 'id'>;
  declare orderItems: EntityTable<OrderItem, 'id'>;
  /** Single row stored under the out-of-line key 'settings'. */
  declare settings: Table<Settings, string>;
  declare meta: EntityTable<Meta, 'key'>;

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
