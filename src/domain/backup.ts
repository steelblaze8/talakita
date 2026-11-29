/**
 * TalaKita JSON backup / menu file format (HANDOFF §7.2) and import
 * validation + migration (§5.6). Hand-written guards instead of a schema
 * library to keep the bundle small.
 */
import { SCHEMA_VERSION } from './schema.ts';
import { manilaStamp, normalizeIso } from './time.ts';
import type {
  Beneficiary,
  DayClose,
  OptionGroup,
  Order,
  OrderItem,
  Product,
  ProductOption,
  SelectedOption,
  Settings,
} from './types.ts';

export const BACKUP_APP_ID = 'TalaKita';

/** 'backup' = everything; 'menu' = products only (menu sharing between phones). */
export type BackupKind = 'backup' | 'menu';

export interface BackupFile {
  app: typeof BACKUP_APP_ID;
  kind: BackupKind;
  schemaVersion: number;
  exportedAt: string;
  deviceId: string;
  staffName: string;
  products: Product[];
  orders: Order[];
  orderItems: OrderItem[];
  /** Schema v3 (E4). */
  dayCloses: DayClose[];
  settings?: Settings;
}

export interface BackupSource {
  deviceId: string;
  staffName: string;
  products: readonly Product[];
  orders?: readonly Order[];
  orderItems?: readonly OrderItem[];
  dayCloses?: readonly DayClose[];
  settings?: Settings;
}

export function buildBackup(src: BackupSource, now: string, kind: BackupKind = 'backup'): BackupFile {
  return {
    app: BACKUP_APP_ID,
    kind,
    schemaVersion: SCHEMA_VERSION,
    exportedAt: now,
    deviceId: src.deviceId,
    staffName: src.staffName,
    products: [...src.products],
    orders: kind === 'backup' ? [...(src.orders ?? [])] : [],
    orderItems: kind === 'backup' ? [...(src.orderItems ?? [])] : [],
    dayCloses: kind === 'backup' ? [...(src.dayCloses ?? [])] : [],
    ...(kind === 'backup' && src.settings ? { settings: src.settings } : {}),
  };
}

/** Lowercase, ASCII-ish, dash-separated; 'Ana’s phone' → 'anas-phone'. */
export function slugify(text: string): string {
  const slug = text
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'phone';
}

/** talakita-backup-<staff>-<YYYYMMDD-HHmm>.json (Manila time). */
export function backupFilename(staffName: string, now: string, kind: BackupKind = 'backup'): string {
  return `talakita-${kind}-${slugify(staffName)}-${manilaStamp(now)}.json`;
}

// ---------------------------------------------------------------------------
// Validation

export type ParseResult = { ok: true; backup: BackupFile } | { ok: false; error: string };

type Obj = Record<string, unknown>;

const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string';
const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v);
const isIso = (v: unknown): v is string => isStr(v) && !Number.isNaN(Date.parse(v));
const optStr = (v: unknown): boolean => v === undefined || isStr(v);
const oneOf =
  <T extends string>(...values: T[]) =>
  (v: unknown): v is T =>
    isStr(v) && (values as string[]).includes(v);

function hasBase(r: Obj): boolean {
  return isStr(r.id) && r.id.length > 0 && isIso(r.createdAt) && isIso(r.updatedAt);
}

const isNonNegInt = (v: unknown): v is number => isInt(v) && v >= 0;
const isBool = (v: unknown): v is boolean => typeof v === 'boolean';
const isDateKey = (v: unknown): v is string => isStr(v) && /^\d{4}-\d{2}-\d{2}$/.test(v);

function isProductOption(v: unknown): v is ProductOption {
  return (
    isObj(v) &&
    isStr(v.id) &&
    v.id.length > 0 &&
    isStr(v.name) &&
    isNonNegInt(v.priceDeltaCentavos) &&
    (v.isDefault === undefined || isBool(v.isDefault)) &&
    isBool(v.active)
  );
}

export function isOptionGroup(v: unknown): v is OptionGroup {
  return (
    isObj(v) &&
    isStr(v.id) &&
    v.id.length > 0 &&
    isStr(v.name) &&
    isBool(v.required) &&
    isBool(v.multi) &&
    isInt(v.sortOrder) &&
    Array.isArray(v.options) &&
    v.options.every(isProductOption)
  );
}

export function isProduct(v: unknown): v is Product {
  return (
    isObj(v) &&
    hasBase(v) &&
    isStr(v.name) &&
    isNonNegInt(v.priceCentavos) &&
    isStr(v.category) &&
    isInt(v.sortOrder) &&
    isBool(v.active) &&
    Array.isArray(v.optionGroups) &&
    v.optionGroups.every(isOptionGroup) &&
    isBool(v.needsPriceReview) &&
    optStr(v.templateKey)
  );
}

function isSelectedOption(v: unknown): v is SelectedOption {
  return isObj(v) && isStr(v.groupName) && isStr(v.optionName) && isNonNegInt(v.priceDeltaCentavos);
}

/** Field types plus the close's own arithmetic (expected = start + sales, variance = counted − expected). */
export function isDayClose(v: unknown): v is DayClose {
  return (
    isObj(v) &&
    hasBase(v) &&
    isStr(v.deviceId) &&
    isStr(v.staffName) &&
    isDateKey(v.businessDate) &&
    isNonNegInt(v.startingCashCentavos) &&
    isInt(v.expectedSalesCentavos) &&
    isInt(v.expectedCashCentavos) &&
    isNonNegInt(v.countedCashCentavos) &&
    isInt(v.varianceCentavos) &&
    v.expectedCashCentavos === v.startingCashCentavos + v.expectedSalesCentavos &&
    v.varianceCentavos === v.countedCashCentavos - v.expectedCashCentavos &&
    (v.denominations === undefined ||
      (isObj(v.denominations) && Object.values(v.denominations).every(isNonNegInt))) &&
    optStr(v.note) &&
    optStr(v.supersedesId)
  );
}

function isBeneficiary(v: unknown): v is Beneficiary {
  return isObj(v) && oneOf('senior', 'pwd')(v.type) && optStr(v.name) && optStr(v.idNumber);
}

export function isOrder(v: unknown): v is Order {
  return (
    isObj(v) &&
    hasBase(v) &&
    isStr(v.deviceId) &&
    isStr(v.staffName) &&
    isInt(v.grossCentavos) &&
    isInt(v.discountCentavos) &&
    isInt(v.netCentavos) &&
    (v.cashReceivedCentavos === undefined || isInt(v.cashReceivedCentavos)) &&
    Array.isArray(v.beneficiaries) &&
    v.beneficiaries.every(isBeneficiary) &&
    typeof v.voided === 'boolean' &&
    optStr(v.voidReason) &&
    (v.voidedAt === undefined || isIso(v.voidedAt)) &&
    oneOf('none', 'queued', 'printed')(v.printStatus) &&
    isInt(v.schemaVersion)
  );
}

export function isOrderItem(v: unknown): v is OrderItem {
  return (
    isObj(v) &&
    hasBase(v) &&
    isStr(v.orderId) &&
    optStr(v.productId) &&
    isStr(v.productName) &&
    isInt(v.unitPriceCentavos) &&
    isInt(v.qty) &&
    v.qty >= 1 &&
    isInt(v.lineTotalCentavos) &&
    isInt(v.lineNo) &&
    v.lineNo >= 0 &&
    oneOf('none', 'senior', 'pwd')(v.discountType) &&
    isInt(v.discountCentavos) &&
    Array.isArray(v.selectedOptions) &&
    v.selectedOptions.every(isSelectedOption) &&
    isStr(v.displayName)
  );
}

export function isSettings(v: unknown): v is Settings {
  return (
    isObj(v) &&
    isStr(v.businessName) &&
    isStr(v.staffName) &&
    isStr(v.deviceId) &&
    oneOf('percentage3', 'eight', 'unset')(v.taxRegime) &&
    oneOf('gross', 'net')(v.taxBase) &&
    typeof v.menuOwner === 'boolean' &&
    typeof v.onboardingDone === 'boolean'
  );
}

// ---------------------------------------------------------------------------
// Migration

/**
 * BACKUP_MIGRATIONS[n] upgrades a raw backup object from version n to n + 1.
 * Exported so tests can exercise the runner.
 */
export type BackupMigration = (raw: Obj) => Obj;

/** v1 → v2: number each order's items 0, 1, 2… in the order they appear (matches the Dexie upgrade). */
export function addLineNumbers<T extends { orderId: unknown; id: unknown }>(items: readonly T[]): (T & { lineNo: number })[] {
  const next = new Map<unknown, number>();
  const sorted = [...items].sort((a, b) => String(a.id).localeCompare(String(b.id)));
  const lineNoById = new Map<unknown, number>();
  for (const it of sorted) {
    const n = next.get(it.orderId) ?? 0;
    lineNoById.set(it.id, n);
    next.set(it.orderId, n + 1);
  }
  return items.map((it) => ({ ...it, lineNo: lineNoById.get(it.id) ?? 0 }));
}

/**
 * v2 → v3 defaults for one product (simple, price already confirmed). Shared
 * by the Dexie upgrade and the backup migration so a migrated local record and
 * a migrated imported copy of it come out identical.
 */
export function upgradeProductToV3<T extends object>(p: T): T & Pick<Product, 'optionGroups' | 'needsPriceReview'> {
  const r = p as T & Partial<Product>;
  return { ...p, optionGroups: r.optionGroups ?? [], needsPriceReview: r.needsPriceReview ?? false };
}

/** v2 → v3 defaults for one order item: no options, displayName = productName. */
export function upgradeItemToV3<T extends object>(it: T): T & Pick<OrderItem, 'selectedOptions' | 'displayName'> {
  const r = it as T & Partial<OrderItem>;
  return {
    ...it,
    selectedOptions: r.selectedOptions ?? [],
    displayName: r.displayName ?? (typeof r.productName === 'string' ? r.productName : ''),
  };
}

const mapObjects = (list: unknown, fn: (o: Obj) => Obj): unknown =>
  Array.isArray(list) ? list.map((r) => (isObj(r) ? fn(r) : r)) : list;

export const BACKUP_MIGRATIONS: Record<number, BackupMigration> = {
  1: (raw) => ({
    ...raw,
    orderItems: Array.isArray(raw.orderItems)
      ? addLineNumbers((raw.orderItems as unknown[]).filter(isObj) as { orderId: unknown; id: unknown }[])
      : raw.orderItems,
  }),
  2: (raw) => ({
    ...raw,
    products: mapObjects(raw.products, upgradeProductToV3),
    orderItems: mapObjects(raw.orderItems, upgradeItemToV3),
    dayCloses: raw.dayCloses ?? [],
  }),
  // v3 → v4 changed how the phone stores settings and Senior/PWD details, not
  // the file: a backup still embeds both (HANDOFF_E9 §4, DECISIONS D48).
  3: (raw) => raw,
};

export function migrateBackup(
  raw: Obj,
  targetVersion: number = SCHEMA_VERSION,
  migrations: Record<number, BackupMigration> = BACKUP_MIGRATIONS,
): Obj {
  let current = raw;
  let version = current.schemaVersion as number;
  while (version < targetVersion) {
    const step = migrations[version];
    if (!step) throw new Error(`no migration from schema version ${version}`);
    current = { ...step(current), schemaVersion: version + 1 };
    version += 1;
  }
  return current;
}

function checkList<T>(raw: Obj, key: string, guard: (v: unknown) => v is T): T[] | string {
  const list = raw[key] ?? [];
  if (!Array.isArray(list)) return `"${key}" must be a list`;
  const bad = list.findIndex((r) => !guard(r));
  return bad === -1 ? (list as T[]) : `${key} #${bad + 1} is not valid`;
}

/**
 * Field types alone don't stop a hand-edited or corrupted file from putting
 * wrong totals into the tax estimate, so the numbers must agree with each
 * other: each line = price × qty, each order's items add up to its gross and
 * discount, net = gross − discount, and every item belongs to an order in the
 * file. Returns a description of the first problem, or null.
 */
export function checkOrderTotals(orders: readonly Order[], items: readonly OrderItem[]): string | null {
  const byOrder = new Map<string, { gross: number; discount: number }>();
  for (const o of orders) byOrder.set(o.id, { gross: 0, discount: 0 });
  for (const [i, it] of items.entries()) {
    const at = `orderItems #${i + 1}`;
    if (it.unitPriceCentavos < 0 || it.discountCentavos < 0) return `${at} has a negative amount`;
    if (it.lineTotalCentavos !== it.unitPriceCentavos * it.qty) return `${at} total is not price × quantity`;
    if (it.discountCentavos > it.lineTotalCentavos) return `${at} discount is more than its total`;
    const sums = byOrder.get(it.orderId);
    if (!sums) return `${at} belongs to an order that isn't in the file`;
    sums.gross += it.lineTotalCentavos;
    sums.discount += it.discountCentavos;
  }
  for (const [i, o] of orders.entries()) {
    const at = `orders #${i + 1}`;
    const sums = byOrder.get(o.id);
    if (o.netCentavos !== o.grossCentavos - o.discountCentavos) return `${at} net is not gross minus discount`;
    if (!sums || sums.gross !== o.grossCentavos || sums.discount !== o.discountCentavos) {
      return `${at} totals don't match its items`;
    }
  }
  return null;
}

/** Canonical ISO timestamps so imported rows sort and range-query like local ones. */
function normalizeTimes<T extends { createdAt: string; updatedAt: string }>(r: T): T {
  return { ...r, createdAt: normalizeIso(r.createdAt), updatedAt: normalizeIso(r.updatedAt) };
}

/** Parses and validates file text. Migrates older versions; rejects newer ones. */
export function parseBackup(text: string, appVersion: number = SCHEMA_VERSION): ParseResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: 'This file is not a TalaKita backup (not valid JSON).' };
  }
  if (!isObj(raw) || raw.app !== BACKUP_APP_ID) {
    return { ok: false, error: 'This file is not a TalaKita backup.' };
  }
  if (!isInt(raw.schemaVersion) || raw.schemaVersion < 1) {
    return { ok: false, error: 'This backup has an unknown format version.' };
  }
  if (raw.schemaVersion > appVersion) {
    return { ok: false, error: 'This backup is from a newer version. Update TalaKita first.' };
  }

  let migrated: Obj;
  try {
    migrated = migrateBackup(raw, appVersion);
  } catch (e) {
    return { ok: false, error: `Could not upgrade this backup: ${(e as Error).message}` };
  }

  const kind = migrated.kind ?? 'backup';
  if (kind !== 'backup' && kind !== 'menu') return { ok: false, error: 'Unknown backup kind.' };

  const products = checkList(migrated, 'products', isProduct);
  const orders = checkList(migrated, 'orders', isOrder);
  const orderItems = checkList(migrated, 'orderItems', isOrderItem);
  const dayCloses = checkList(migrated, 'dayCloses', isDayClose);
  for (const r of [products, orders, orderItems, dayCloses]) {
    if (typeof r === 'string') return { ok: false, error: `Backup is damaged: ${r}.` };
  }
  const inconsistent = checkOrderTotals(orders as Order[], orderItems as OrderItem[]);
  if (inconsistent) return { ok: false, error: `Backup is damaged: ${inconsistent}.` };
  if (migrated.settings !== undefined && !isSettings(migrated.settings)) {
    return { ok: false, error: 'Backup is damaged: settings are not valid.' };
  }

  return {
    ok: true,
    backup: {
      app: BACKUP_APP_ID,
      kind,
      schemaVersion: appVersion,
      exportedAt: isStr(migrated.exportedAt) ? migrated.exportedAt : '',
      deviceId: isStr(migrated.deviceId) ? migrated.deviceId : '',
      staffName: isStr(migrated.staffName) ? migrated.staffName : '',
      products: (products as Product[]).map(normalizeTimes),
      orders: (orders as Order[]).map((o) => ({
        ...normalizeTimes(o),
        ...(o.voidedAt !== undefined ? { voidedAt: normalizeIso(o.voidedAt) } : {}),
      })),
      orderItems: (orderItems as OrderItem[]).map(normalizeTimes),
      dayCloses: (dayCloses as DayClose[]).map(normalizeTimes),
      ...(isSettings(migrated.settings) ? { settings: migrated.settings } : {}),
    },
  };
}
