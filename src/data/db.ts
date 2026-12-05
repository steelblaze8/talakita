/**
 * Dexie (IndexedDB) schema. The only file that defines tables.
 *
 * Schema changes: add `this.version(n + 1).stores(...).upgrade(...)` below
 * (never edit an existing version), bump SCHEMA_VERSION in src/domain/schema.ts,
 * add a backup migration in src/domain/backup.ts, and add tests for both.
 */
import Dexie, { type DexieOptions, type EntityTable, type Table } from 'dexie';
// Types only: the addon itself is loaded on demand in openDb(), and only when sync is on.
import type {} from 'dexie-cloud-addon';
import { SYNC_CONFIG } from '../config/sync.ts';
import seedFile from '../seed/seed-menu-v4.json';
import {
  addLineNumbers,
  parseSeedMenu,
  planSeed,
  LEGACY_BUSINESS_ID,
  splitSettings,
  upgradeOrderToV5,
  upgradeProductToV5,
  upgradeItemToV3,
  upgradeProductToV3,
  type Beneficiary,
  type Business,
  type DayClose,
  type DeviceSettings,
  type Meta,
  type Order,
  type OrderItem,
  type PaymentGroup,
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
export const SYNCED_TABLES = [
  'products',
  'orders',
  'orderItems',
  'dayCloses',
  'storeSettings',
  'phoneSyncs',
  // v5 (specs/v4 F6-06)
  'businesses',
  'paymentGroups',
] as const;

/** The owner's two menus, bundled (specs/v4/seed-menu-v4.json; a test checks they're identical). */
export const SEED_MENU = parseSeedMenu(seedFile);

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
  /** Synced. The owner's businesses (v5, F1-01). */
  declare businesses: EntityTable<Business, 'id'>;
  /** Synced. Orders paid together (v5, F4-05). */
  declare paymentGroups: EntityTable<PaymentGroup, 'id'>;

  constructor(name: string = DB_NAME, options?: Pick<DexieOptions, 'addons'>) {
    super(name, options);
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
    // v5 — specs/v4 (Grumpy's refactor; v5 because E9 took v4): two businesses,
    // per-business prices, payment status. Everything before belonged to the
    // stall and was paid (F6-02, F6-03); then both menus are seeded (F2-03).
    // Same helpers as the backup migration, so a migrated phone and an
    // imported copy of it come out identical. updatedAt is left alone, so
    // products the seller edited still count as edited (F2-04).
    this.version(5)
      .stores({
        products: 'id, sortOrder, category, templateKey',
        orders: 'id, createdAt, deviceId, updatedAt, businessId, paymentStatus, paidAt',
        dayCloses: 'id, businessDate, deviceId, updatedAt, businessId',
        businesses: 'id',
        paymentGroups: 'id, businessId, paidAt',
      })
      .upgrade(async (tx) => {
        await tx.table('products').toCollection().modify((p: Record<string, unknown>) => {
          Object.assign(p, upgradeProductToV5(p));
          delete p.priceCentavos; // the old single price goes (design §3.1)
        });
        await tx.table('orders').toCollection().modify((o: Record<string, unknown>) => {
          Object.assign(o, upgradeOrderToV5(o));
        });
        await tx.table('dayCloses').toCollection().modify((c: Partial<DayClose>) => {
          c.businessId ??= LEGACY_BUSINESS_ID;
        });
        // The phone was used for the stall: it reopens there (F1-04).
        const device = await tx.table<DeviceSettings, string>('deviceSettings').get(DEVICE_KEY);
        if (device) await tx.table('deviceSettings').put({ ...device, lastBusinessId: LEGACY_BUSINESS_ID }, DEVICE_KEY);
        const plan = planSeed(
          SEED_MENU,
          { products: await tx.table<Product, string>('products').toArray(), businesses: [] },
          new Date().toISOString(),
        );
        await tx.table('businesses').bulkAdd(plan.businesses);
        await tx.table('products').bulkPut([...plan.update, ...plan.add]);
      });
    // A fresh install starts with the two businesses (F1-01; v4 T3). Its products
    // are seeded at first launch from T13, when onboarding goes (tasks.md v4.1).
    this.on('populate', (tx) => {
      const { businesses } = planSeed(SEED_MENU, { products: [], businesses: [] }, new Date().toISOString());
      void tx.table('businesses').bulkAdd(businesses);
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

/**
 * The app's database. With sync on it only exists once openDb() has loaded the
 * Dexie Cloud addon (the UI always waits for openDb first).
 */
export function getDb(): TalaKitaDB {
  if (!instance && SYNC_CONFIG.enabled) throw new Error('openDb() must finish before getDb() when sync is on');
  instance ??= new TalaKitaDB();
  return instance;
}

/**
 * Dexie Cloud settings (HANDOFF_E9 §3–4, DECISIONS D47/D49). Exported for the test
 * that pins them: these are the settings that keep existing phone data safe.
 */
export function cloudOptions(databaseUrl: string) {
  return {
    databaseUrl,
    // Keep the existing "talakita" database. The default (true) renames it, so a
    // phone with sales would open an empty app.
    nameSuffix: false,
    // Sync is optional: the app works signed out, as before.
    requireAuth: false,
    // TalaKita's own email → code screens; no Dexie-branded dialog, no social login buttons.
    customLoginGui: true,
    socialAuth: false,
    // Senior/PWD details, this phone's settings and meta never leave the phone.
    unsyncedTables: [...LOCAL_ONLY_TABLES],
    // The app's own service worker (vite-plugin-pwa) is kept; sync runs in the page.
    tryUseServiceWorker: false,
  };
}

/** Creates the database with Dexie Cloud wired in. Only called when sync is on. */
async function createCloudDb(databaseUrl: string): Promise<TalaKitaDB> {
  const { default: dexieCloud } = await import('dexie-cloud-addon');
  const db = new TalaKitaDB(DB_NAME, { addons: [dexieCloud] });
  db.cloud.configure(cloudOptions(databaseUrl));
  return db;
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
  opening ??= (async () => {
    // The env check is written out here (not only via SYNC_CONFIG) so a sync-off build drops the
    // addon chunk entirely; otherwise the service worker would still download it (DECISIONS D49).
    if (import.meta.env.VITE_SYNC_ENABLED === 'true' && SYNC_CONFIG.enabled && !instance) {
      instance = await createCloudDb(SYNC_CONFIG.databaseUrl);
    }
    return openDatabase(getDb());
  })();
  return opening;
}

/** True when this database syncs through Dexie Cloud. */
export function hasCloud(db: TalaKitaDB): boolean {
  return Boolean((db as { cloud?: unknown }).cloud);
}

/** Opens `db`, rejecting with Dexie's open error (its `inner` holds the IndexedDB cause). */
export async function openDatabase(db: TalaKitaDB): Promise<TalaKitaDB> {
  await db.open();
  return db;
}
