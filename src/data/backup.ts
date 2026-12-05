/** Backup export and merge import against the database (HANDOFF §5.6, §7.2). */
import {
  buildBackup,
  csvFilename,
  dayClosesCsv,
  mergeRecords,
  ordersCsv,
  parseBackup,
  planImport,
  importSummaryText,
  rangeSlug,
  salesCsv,
  seniorPwdLog,
  seniorPwdLogCsv,
  slugify,
  unpaidCsv,
  manilaDateKey,
  type BackupFile,
  type CsvKind,
  type DayRange,
  type ImportPlan,
  type MergePlan,
  type Product,
} from '../domain/index.ts';
import { systemDeps, type Deps, type TalaKitaDB } from './db.ts';
import { listDayCloses } from './dayCloses.ts';
import { allOrders, listOrdersWithItems, toBeneficiaryRow, toStoredOrder } from './orders.ts';
import { listUnpaid } from './payments.ts';
import { listBusinesses, seedMenus } from './seed.ts';
import { META_KEYS, getMeta, getOrCreateDeviceId, getSettings, onFirstLaunchDefaults, saveSettings, setMeta, updateSettings } from './settings.ts';

const settingsTables = (db: TalaKitaDB) => [db.storeSettings, db.deviceSettings, db.meta];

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
  return db.transaction('rw', [db.products, db.orders, db.orderItems, db.dayCloses, db.beneficiaries, db.businesses, db.paymentGroups, ...settingsTables(db)], async () => {
    const { settings, deviceId, staffName } = await source(db, deps);
    return buildBackup(
      {
        deviceId,
        staffName,
        products: await db.products.toArray(),
        orders: await allOrders(db),
        orderItems: await db.orderItems.toArray(),
        dayCloses: await db.dayCloses.toArray(),
        businesses: await db.businesses.toArray(),
        paymentGroups: await db.paymentGroups.toArray(),
        ...(settings ? { settings } : {}),
      },
      deps.now(),
    );
  });
}

/** Products only, for sharing the menu with the other phone. */
export async function exportMenu(db: TalaKitaDB, deps: Deps = systemDeps): Promise<BackupFile> {
  return db.transaction('rw', [db.products, db.businesses, ...settingsTables(db)], async () => {
    const { deviceId, staffName } = await source(db, deps);
    return buildBackup(
      { deviceId, staffName, products: await db.products.toArray(), businesses: await db.businesses.toArray() },
      deps.now(),
      'menu',
    );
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
/**
 * Settings → "Restore or merge". On a phone still on its first-launch defaults
 * (specs/v4 F7-01), a full backup also brings its business, phone and tax
 * settings, as setup's restore did; otherwise this phone's settings stay.
 */
export async function importFile(db: TalaKitaDB, text: string, deps: Deps = systemDeps): Promise<ImportResult> {
  const parsed = parseBackup(text);
  if (!parsed.ok) return parsed;
  const result = await applyImport(db, parsed.backup, deps);
  const restored = parsed.backup.kind === 'backup' ? parsed.backup.settings : undefined;
  if (result.ok && restored && (await onFirstLaunchDefaults(db))) {
    const { businessName, staffName, taxRegime, taxBase, menuOwner } = restored;
    await updateSettings(db, { businessName, staffName, taxRegime, taxBase, menuOwner }, deps);
  }
  return result;
}

async function applyImport(db: TalaKitaDB, backup: BackupFile, deps: Deps): Promise<ImportResult> {
  const plan = await db.transaction('rw', [db.products, db.orders, db.orderItems, db.dayCloses, db.beneficiaries, db.businesses, db.paymentGroups, db.meta], async () => {
    const localOrders = await allOrders(db);
    const p = planImport(
      {
        products: await db.products.toArray(),
        orders: localOrders,
        orderItems: await db.orderItems.toArray(),
        dayCloses: await db.dayCloses.toArray(),
        businesses: await db.businesses.toArray(),
        paymentGroups: await db.paymentGroups.toArray(),
      },
      backup,
    );
    await db.products.bulkPut(p.products.toPut);
    await db.orders.bulkPut(p.orders.toPut.map(toStoredOrder));
    // Senior/PWD details never change after a sale, so a file only adds the
    // ones this phone lacks (e.g. for a sale that reached it by sync, without them).
    const known = new Set(localOrders.filter((o) => o.beneficiaries.length > 0).map((o) => o.id));
    await db.beneficiaries.bulkPut(backup.orders.filter((o) => !known.has(o.id)).flatMap((o) => toBeneficiaryRow(o) ?? []));
    await db.orderItems.bulkPut(p.orderItems.toPut);
    await db.dayCloses.bulkPut(p.dayCloses.toPut);
    await db.businesses.bulkPut(p.businesses.toPut);
    await db.paymentGroups.bulkPut(p.paymentGroups.toPut);
    await setMeta(db, META_KEYS.lastImportAt, deps.now());
    return p;
  });
  return { ok: true, kind: backup.kind, plan, summary: importSummaryText(plan) };
}

/**
 * Restore on a new or reset phone (from setup): merges everything and, when
 * this phone has no settings yet, takes the backup's business/tax settings.
 * Then adds whatever of the two menus the backup lacked (specs/v4 F2-03).
 * This install keeps its own device id, so it never pretends to be the old phone.
 */
export async function restoreFromFile(db: TalaKitaDB, text: string, deps: Deps = systemDeps): Promise<ImportResult & { restoredSettings?: boolean }> {
  const parsed = parseBackup(text);
  if (!parsed.ok) return parsed;
  const { backup } = parsed;
  if (backup.kind !== 'backup' || !backup.settings) {
    return { ok: false, error: 'This is not a full backup. Use “Import menu” for menu files.' };
  }
  const restored = backup.settings;
  // One transaction: either the data and the settings both land, or neither
  // does (no restored-but-not-set-up phone if the settings write fails).
  return db.transaction('rw', [db.products, db.orders, db.orderItems, db.dayCloses, db.beneficiaries, db.businesses, db.paymentGroups, ...settingsTables(db)], async () => {
    const result = await applyImport(db, backup, deps);
    // Then both menus (F2-03, v4.2): matched by templateKey, so the backup's own stall products aren't duplicated.
    await seedMenus(db, deps);
    if (await getSettings(db)) return result;
    const { businessName, staffName, taxRegime, taxBase, menuOwner } = restored;
    await saveSettings(db, { businessName, staffName, taxRegime, taxBase, menuOwner, onboardingDone: true }, deps);
    return { ...result, restoredSettings: true };
  });
}

export type CsvExport = { filename: string; content: string; rows: number };

/**
 * CSV files for a Manila day range (§7.1). The Senior/PWD log is only built
 * when asked for. Every file has a business column, and with `businessId`
 * holds only that business (specs/v4 F5-07); its file name then says so. The
 * Unpaid CSV (F5-09) is who owes what now, whatever the range.
 */
export async function exportCsv(
  db: TalaKitaDB,
  kind: CsvKind,
  range: DayRange,
  rangeLabel: string = rangeSlug(range),
  businessId?: string,
  now: Date = new Date(),
): Promise<CsvExport> {
  const businesses = await listBusinesses(db);
  const labels = Object.fromEntries(businesses.map((b) => [b.id, b.label]));
  const label = kind === 'unpaid' ? manilaDateKey(now) : rangeLabel;
  const business = businesses.find((b) => b.id === businessId);
  const filename = csvFilename(kind, business ? `${slugify(business.label)}-${label}` : label);
  const mine = <T extends { businessId: string }>(rows: readonly T[]): T[] => (businessId ? rows.filter((r) => r.businessId === businessId) : [...rows]);
  if (kind === 'day-closes') {
    const closes = mine(await listDayCloses(db, range));
    return { filename, content: dayClosesCsv(closes, range, labels), rows: closes.length };
  }
  const data = kind === 'unpaid' ? await listUnpaid(db) : await listOrdersWithItems(db, range);
  const orders = mine(data.orders);
  const ids = new Set(orders.map((o) => o.id));
  const items = data.items.filter((i) => ids.has(i.orderId) && !i.removed);
  switch (kind) {
    case 'sales':
      return { filename, content: salesCsv(orders, items, range, labels), rows: items.length };
    case 'orders':
      return { filename, content: ordersCsv(orders, range, labels), rows: orders.length };
    case 'unpaid':
      return { filename, content: unpaidCsv(orders, items, labels), rows: orders.length };
    case 'senior-pwd-log': {
      const log = seniorPwdLog(orders, items, range, await getOrCreateDeviceId(db));
      return { filename, content: seniorPwdLogCsv(log, labels), rows: log.length };
    }
  }
}

export type MenuImportResult = { ok: true; plan: MergePlan<Product> } | { ok: false; error: string };

/**
 * "Import menu": merges only the products from a menu file (or from a full
 * backup), never orders. Same newer-wins rule as a full merge. Option groups
 * come along. Prices in a menu file are the owner's real prices (the "custom
 * starter file", HANDOFF_v2 §3.4), so imported products never need a price check.
 */
export async function importMenuFile(db: TalaKitaDB, text: string): Promise<MenuImportResult> {
  const parsed = parseBackup(text);
  if (!parsed.ok) return parsed;
  const products = parsed.backup.products.map((p) => ({ ...p, needsPriceReview: false }));
  if (products.length === 0) return { ok: false, error: 'This file has no products in it.' };
  const plan = await db.transaction('rw', db.products, async () => {
    const p = mergeRecords(await db.products.toArray(), products);
    await db.products.bulkPut(p.toPut);
    return p;
  });
  return { ok: true, plan };
}
