/** Backup export and merge import against the database (HANDOFF §5.6, §7.2). */
import {
  buildBackup,
  mergeRecords,
  parseBackup,
  planImport,
  importSummaryText,
  type BackupFile,
  type ImportPlan,
  type MergePlan,
  type Product,
} from '../domain/index.ts';
import { systemDeps, type Deps, type TalaKitaDB } from './db.ts';
import { META_KEYS, getMeta, getOrCreateDeviceId, getSettings, setMeta } from './settings.ts';

async function source(db: TalaKitaDB, deps: Deps) {
  const settings = await getSettings(db);
  return {
    settings,
    deviceId: settings?.deviceId ?? (await getOrCreateDeviceId(db, deps)),
    staffName: settings?.staffName ?? '',
  };
}

/** Everything on this phone, including Senior/PWD details. */
export async function exportBackup(db: TalaKitaDB, deps: Deps = systemDeps): Promise<BackupFile> {
  return db.transaction('rw', [db.products, db.orders, db.orderItems, db.settings, db.meta], async () => {
    const { settings, deviceId, staffName } = await source(db, deps);
    return buildBackup(
      {
        deviceId,
        staffName,
        products: await db.products.toArray(),
        orders: await db.orders.toArray(),
        orderItems: await db.orderItems.toArray(),
        ...(settings ? { settings } : {}),
      },
      deps.now(),
    );
  });
}

/** Products only, for sharing the menu with the other phone. */
export async function exportMenu(db: TalaKitaDB, deps: Deps = systemDeps): Promise<BackupFile> {
  return db.transaction('rw', [db.products, db.settings, db.meta], async () => {
    const { deviceId, staffName } = await source(db, deps);
    return buildBackup({ deviceId, staffName, products: await db.products.toArray() }, deps.now(), 'menu');
  });
}

/** Call after the backup file was actually shared/saved (not when the user cancels). */
export async function markBackupDone(db: TalaKitaDB, deps: Deps = systemDeps): Promise<void> {
  await setMeta(db, META_KEYS.lastBackupAt, deps.now());
}

export function getLastBackupAt(db: TalaKitaDB): Promise<string | undefined> {
  return getMeta(db, META_KEYS.lastBackupAt);
}

export type ImportResult =
  | { ok: true; kind: BackupFile['kind']; plan: ImportPlan; summary: string }
  | { ok: false; error: string };

/**
 * Merges a backup or menu file into this phone. Atomic: reading local data,
 * planning and writing happen in one transaction, so it all applies or none does.
 * Local settings are never overwritten by a merge.
 */
export async function importFile(db: TalaKitaDB, text: string, deps: Deps = systemDeps): Promise<ImportResult> {
  const parsed = parseBackup(text);
  if (!parsed.ok) return parsed;
  const { backup } = parsed;
  const plan = await db.transaction('rw', [db.products, db.orders, db.orderItems, db.meta], async () => {
    const p = planImport(
      {
        products: await db.products.toArray(),
        orders: await db.orders.toArray(),
        orderItems: await db.orderItems.toArray(),
      },
      backup,
    );
    await db.products.bulkPut(p.products.toPut);
    await db.orders.bulkPut(p.orders.toPut);
    await db.orderItems.bulkPut(p.orderItems.toPut);
    await setMeta(db, META_KEYS.lastImportAt, deps.now());
    return p;
  });
  return { ok: true, kind: backup.kind, plan, summary: importSummaryText(plan) };
}

export type MenuImportResult = { ok: true; plan: MergePlan<Product> } | { ok: false; error: string };

/**
 * "Import menu": merges only the products from a menu file (or from a full
 * backup), never orders. Same newer-wins rule as a full merge.
 */
export async function importMenuFile(db: TalaKitaDB, text: string): Promise<MenuImportResult> {
  const parsed = parseBackup(text);
  if (!parsed.ok) return parsed;
  const products = parsed.backup.products;
  if (products.length === 0) return { ok: false, error: 'This file has no products in it.' };
  const plan = await db.transaction('rw', db.products, async () => {
    const p = mergeRecords(await db.products.toArray(), products);
    await db.products.bulkPut(p.toPut);
    return p;
  });
  return { ok: true, plan };
}
