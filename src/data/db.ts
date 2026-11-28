/**
 * Dexie (IndexedDB) schema. The only file that defines tables.
 *
 * Schema changes: add `this.version(n + 1).stores(...).upgrade(...)` below
 * (never edit an existing version), bump SCHEMA_VERSION in src/domain/schema.ts,
 * add a backup migration in src/domain/backup.ts, and add tests for both.
 */
import Dexie, { type EntityTable, type Table } from 'dexie';
import type { Meta, Order, OrderItem, Product, Settings } from '../domain/index.ts';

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
