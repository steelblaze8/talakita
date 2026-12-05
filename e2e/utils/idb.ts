/**
 * Seeds and reads the app's IndexedDB directly, so tests that aren't about a
 * flow can start from a known state without clicking through it.
 *
 * The app creates the database (Dexie schema) on first load; we wait for that,
 * write rows into the existing stores, and reload so the app reads them.
 */
import type { Page } from '@playwright/test';
import {
  joinSettings,
  splitSettings,
  type Business,
  type DayClose,
  type DeviceSettings,
  type Order,
  type OrderItem,
  type Product,
  type Settings,
  type StoreSettings,
} from '../../src/domain/index.ts';

const DB_NAME = 'talakita';
/** Key of the single deviceSettings row (src/data/db.ts DEVICE_KEY). */
const DEVICE_KEY = 'device';
/** Dexie stores version n as n * 10. Schema v5: v4 (settings and Senior/PWD details apart) + businesses, per-business prices, payment status. */
const DEXIE_VERSION = 5 * 10;
const SEED_STORE_ID = 'seed-store';

export interface Seed {
  settings?: Settings;
  products?: Product[];
  orders?: Order[];
  orderItems?: OrderItem[];
  dayCloses?: DayClose[];
  /** meta rows, e.g. { lastBackupAt: '2026-11-29T00:00:00.000Z' }. */
  meta?: Record<string, string>;
  /** Replace the app's businesses (e.g. categories matching the test menu, e2e/data/businesses.ts). */
  businesses?: Business[];
  /** The business the app opens on (default: the first with a menu). */
  lastBusinessId?: string;
}

/** The rows the app stores for a seed (schema v4 layout). */
function toRows(seed: Seed) {
  const split = seed.settings ? splitSettings(seed.settings, SEED_STORE_ID, '2026-01-01T00:00:00.000Z') : undefined;
  return {
    store: split?.store,
    device: split?.device && seed.lastBusinessId ? { ...split.device, lastBusinessId: seed.lastBusinessId } : split?.device,
    businesses: seed.businesses ?? [],
    meta: { ...seed.meta, ...(seed.settings ? { deviceId: seed.settings.deviceId } : {}) },
    products: seed.products ?? [],
    orders: (seed.orders ?? []).map(({ beneficiaries: _b, ...o }) => o),
    beneficiaries: (seed.orders ?? [])
      .filter((o) => o.beneficiaries.length > 0)
      .map((o) => ({ orderId: o.id, beneficiaries: o.beneficiaries })),
    orderItems: seed.orderItems ?? [],
    dayCloses: seed.dayCloses ?? [],
  };
}

/**
 * Opens the app, waits until its first launch has finished (specs/v4 F7-01:
 * defaults and both real menus saved, main screens up), replaces that with
 * `seed`, then reloads.
 */
export async function seedDatabase(page: Page, seed: Seed): Promise<void> {
  await page.goto('./');
  await page.getByRole('navigation', { name: 'Main' }).waitFor();
  await page.waitForFunction(
    async ({ name, version }) => (await indexedDB.databases()).some((d) => d.name === name && (d.version ?? 0) >= version),
    { name: DB_NAME, version: DEXIE_VERSION },
  );
  await page.evaluate(
    ({ name, deviceKey, rows }) =>
      new Promise<void>((resolve, reject) => {
        const req = indexedDB.open(name);
        req.onerror = () => reject(req.error);
        req.onblocked = () => reject(new Error('seeding blocked by another connection'));
        req.onsuccess = () => {
          const db = req.result;
          const tables = ['storeSettings', 'deviceSettings', 'meta', 'products', 'orders', 'beneficiaries', 'orderItems', 'dayCloses', 'businesses'];
          const tx = db.transaction(tables, 'readwrite');
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
          // The test's menu replaces the real menus first launch seeded; settings are the test's own.
          tx.objectStore('products').clear();
          tx.objectStore('storeSettings').clear();
          tx.objectStore('meta').delete('firstLaunchDefaults');
          if (rows.store) tx.objectStore('storeSettings').put(rows.store);
          if (rows.device) tx.objectStore('deviceSettings').put(rows.device, deviceKey);
          for (const [key, value] of Object.entries(rows.meta)) tx.objectStore('meta').put({ key, value });
          for (const store of ['products', 'orders', 'beneficiaries', 'orderItems', 'dayCloses', 'businesses'] as const) {
            for (const row of rows[store]) tx.objectStore(store).put(row);
          }
        };
      }),
    { name: DB_NAME, deviceKey: DEVICE_KEY, rows: toRows(seed) },
  );
  await page.reload();
}

/** Writes one meta row (e.g. lastBackupAt) into a running app's database. Reload to apply. */
export async function setMeta(page: Page, key: string, value: string): Promise<void> {
  await page.evaluate(
    ({ name, key, value }) =>
      new Promise<void>((resolve, reject) => {
        const req = indexedDB.open(name);
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const tx = req.result.transaction('meta', 'readwrite');
          tx.objectStore('meta').put({ key, value });
          tx.oncomplete = () => {
            req.result.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
      }),
    { name: DB_NAME, key, value },
  );
}

/** The saved settings of a running app (its store and device rows, joined). */
export async function readSettings(page: Page): Promise<Settings | undefined> {
  const parts = await page.evaluate(
    ({ name, key }) =>
      new Promise<{ store?: StoreSettings; device?: DeviceSettings }>((resolve, reject) => {
        const req = indexedDB.open(name);
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const tx = req.result.transaction(['storeSettings', 'deviceSettings']);
          const store = tx.objectStore('storeSettings').getAll();
          const device = tx.objectStore('deviceSettings').get(key);
          tx.oncomplete = () => resolve({ store: (store.result as StoreSettings[])[0], device: device.result as DeviceSettings | undefined });
          tx.onerror = () => reject(tx.error);
        };
      }),
    { name: DB_NAME, key: DEVICE_KEY },
  );
  return parts.store && parts.device ? joinSettings(parts.store, parts.device) : undefined;
}

/** All products/orders/items in this phone's database, sorted by id (for equality checks). */
export async function readDatabase(page: Page): Promise<Record<'products' | 'orders' | 'orderItems', unknown[]>> {
  return page.evaluate(
    (name) =>
      new Promise<Record<'products' | 'orders' | 'orderItems', unknown[]>>((resolve, reject) => {
        const req = indexedDB.open(name);
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const names = ['products', 'orders', 'orderItems'] as const;
          const tx = req.result.transaction([...names]);
          const out: Record<string, unknown[]> = {};
          let pending = names.length;
          for (const n of names) {
            const r = tx.objectStore(n).getAll();
            r.onsuccess = () => {
              out[n] = (r.result as { id: string }[]).sort((a, b) => a.id.localeCompare(b.id));
              if (--pending === 0) resolve(out as Record<(typeof names)[number], unknown[]>);
            };
          }
        };
      }),
    DB_NAME,
  );
}

/** A readDatabase() result without the products the menu seed added (setup and restore seed both menus, specs/v4 F2-03 v4.2). */
export function withoutSeededMenu<T extends { products: unknown[] }>(data: T): T {
  return { ...data, products: data.products.filter((p) => !String((p as { id?: unknown }).id).startsWith('seed-')) };
}
