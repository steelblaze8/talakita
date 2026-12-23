/**
 * CSV export (HANDOFF §7.1): UTF-8 with BOM, comma-separated, RFC 4180
 * quoting, CRLF line endings, pesos with 2 decimals, Manila 'YYYY-MM-DD HH:mm'.
 */
import { paymentMethodOf } from './paymentMethod.ts';
import { centavosToPlain } from './money.ts';
import { optionsText } from './options.ts';
import { ordersInRange, type SeniorPwdLogRow } from './reports.ts';
import { manilaDateTime, type DayRange } from './time.ts';
import { closeHistory } from './dayClose.ts';
import type { DayClose, Order, OrderItem } from './types.ts';

export const CSV_BOM = '﻿';

export type CsvCell = string | number | boolean;

const FORMULA_START = /^[=+\-@\t\r]/;
const PLAIN_NUMBER = /^-?\d+(\.\d+)?$/;

/**
 * Text Excel/Sheets would run as a formula (CSV injection, OWASP): leading
 * = + - @ tab or CR. Plain numbers like "-2.01" are left alone.
 */
export function neutraliseFormula(s: string): string {
  return FORMULA_START.test(s) && !PLAIN_NUMBER.test(s) ? `'${s}` : s;
}

/** Neutralises formula-like text, then quotes when it contains a comma, quote, CR or LF; doubles quotes. */
export function csvCell(value: CsvCell): string {
  const s = neutraliseFormula(typeof value === 'boolean' ? (value ? 'yes' : 'no') : String(value));
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(header: readonly string[], rows: readonly (readonly CsvCell[])[]): string {
  const lines = [header, ...rows].map((r) => r.map(csvCell).join(','));
  return `${CSV_BOM}${lines.join('\r\n')}\r\n`;
}

export type CsvKind = 'sales' | 'orders' | 'senior-pwd-log' | 'day-closes' | 'unpaid';

/** Business id → label ("Grumpy's") for the business column (specs/v4 F5-07); the id when unknown. */
export type BusinessLabels = Readonly<Record<string, string>>;
const labelOf = (labels: BusinessLabels, id: string): string => labels[id] ?? id;

/** '2026-04-01' for one day, '2026-04-01_to_2026-04-30' otherwise. */
export function rangeSlug(range: DayRange): string {
  return range.fromKey === range.toKey ? range.fromKey : `${range.fromKey}_to_${range.toKey}`;
}

/** talakita-<kind>-<range>.csv; pass quarterSlug() output for a quarter. */
export function csvFilename(kind: CsvKind, rangeLabel: string): string {
  return `talakita-${kind}-${rangeLabel}.csv`;
}

const byCreated = (a: Order, b: Order): number => a.createdAt.localeCompare(b.createdAt);

export const SALES_HEADER = [
  'order_id',
  'date',
  'business',
  'staff',
  'product',
  /** HANDOFF_v2 §2.7: "Size: 700ml; Flavor: Okinawa; Add-ons: Pearls"; empty for simple items. */
  'options',
  'unit_price',
  'qty',
  'line_total',
  'discount_type',
  'discount',
  'voided',
  'void_reason',
  /** The item's note (specs/v4 F11-07). */
  'note',
] as const;

/** One row per line item, order columns repeated. Voided orders included and flagged. */
export function salesCsv(orders: readonly Order[], items: readonly OrderItem[], range: DayRange, labels: BusinessLabels = {}): string {
  const itemsByOrder = new Map<string, OrderItem[]>();
  // Lines removed from an unpaid order aren't part of it (specs/v4 F4-07).
  for (const it of items) if (!it.removed) itemsByOrder.set(it.orderId, [...(itemsByOrder.get(it.orderId) ?? []), it]);
  const rows = ordersInRange(orders, range)
    .sort(byCreated)
    .flatMap((o) =>
      (itemsByOrder.get(o.id) ?? []).map((it): CsvCell[] => [
        o.id,
        manilaDateTime(o.createdAt),
        labelOf(labels, o.businessId),
        o.staffName,
        it.productName,
        optionsText(it.selectedOptions),
        centavosToPlain(it.unitPriceCentavos),
        it.qty,
        centavosToPlain(it.lineTotalCentavos),
        it.discountType,
        centavosToPlain(it.discountCentavos),
        o.voided,
        o.voidReason ?? '',
        it.note ?? '',
      ]),
    );
  return toCsv(SALES_HEADER, rows);
}

export const ORDERS_HEADER = [
  'order_id',
  'date',
  'business',
  'staff',
  'gross',
  'discount',
  'net',
  'voided',
  'void_reason',
  'customer',
  'payment_status',
  'paid_at',
  /** Late entries only (specs/v4 F9-12): when the order was really saved. */
  'entered_at',
  'payment_group_id',
  /** cash, gcash or maya; empty while unpaid (specs/v4 F10-09). */
  'payment_method',
  /** The order's note (F11-07). */
  'note',
] as const;

export function ordersCsv(orders: readonly Order[], range: DayRange, labels: BusinessLabels = {}): string {
  const rows = ordersInRange(orders, range)
    .sort(byCreated)
    .map((o): CsvCell[] => [
      o.id,
      manilaDateTime(o.createdAt),
      labelOf(labels, o.businessId),
      o.staffName,
      centavosToPlain(o.grossCentavos),
      centavosToPlain(o.discountCentavos),
      centavosToPlain(o.netCentavos),
      o.voided,
      o.voidReason ?? '',
      o.customerLabel ?? '',
      o.paymentStatus,
      o.paidAt ? manilaDateTime(o.paidAt) : '',
      o.enteredAt ? manilaDateTime(o.enteredAt) : '',
      o.paymentGroupId ?? '',
      paymentMethodOf(o) ?? '',
      o.note ?? '',
    ]);
  return toCsv(ORDERS_HEADER, rows);
}

export const SENIOR_PWD_HEADER = [
  'date',
  'business',
  'type',
  'name',
  'id_number',
  'discounted_items',
  'discounted_gross',
  'discount',
  'net',
] as const;

/** Only produced when the user explicitly asks for it (personal data). */
export function seniorPwdLogCsv(rows: readonly SeniorPwdLogRow[], labels: BusinessLabels = {}): string {
  return toCsv(
    SENIOR_PWD_HEADER,
    rows.map((r): CsvCell[] => [
      manilaDateTime(r.createdAt),
      labelOf(labels, r.businessId),
      r.types.join('; '),
      r.recordedOn ?? r.names.join('; '),
      r.idNumbers.join('; '),
      r.items.join('; '),
      centavosToPlain(r.discountedGrossCentavos),
      centavosToPlain(r.discountCentavos),
      centavosToPlain(r.netCentavos),
    ]),
  );
}

export const DAY_CLOSES_HEADER = [
  'date',
  'business',
  'staff',
  'device',
  'starting_cash',
  'expected_sales',
  'expected_cash',
  'counted_cash',
  'variance',
  'note',
  'superseded',
  'closed_at',
] as const;

/**
 * talakita-day-closes-<range>.csv (HANDOFF_v2 §4.3): every close for business
 * dates in the range, oldest date first, re-closes flagged as superseded.
 */
export function dayClosesCsv(closes: readonly DayClose[], range: DayRange, labels: BusinessLabels = {}): string {
  const rows = closeHistory(closes, range)
    .reverse()
    .map(({ close: c, superseded }): CsvCell[] => [
      c.businessDate,
      labelOf(labels, c.businessId),
      c.staffName,
      c.deviceId,
      centavosToPlain(c.startingCashCentavos),
      centavosToPlain(c.expectedSalesCentavos),
      centavosToPlain(c.expectedCashCentavos),
      centavosToPlain(c.countedCashCentavos),
      centavosToPlain(c.varianceCentavos),
      c.note ?? '',
      superseded,
      manilaDateTime(c.createdAt),
    ]);
  return toCsv(DAY_CLOSES_HEADER, rows);
}

export const UNPAID_HEADER = ['order_id', 'customer', 'business', 'created_at', 'items', 'amount'] as const;

/**
 * talakita-unpaid-<date>.csv (specs/v4 F5-09): who owes what right now, any
 * date, oldest first. Only unpaid, non-voided orders; removed lines left out.
 */
export function unpaidCsv(orders: readonly Order[], items: readonly OrderItem[], labels: BusinessLabels = {}): string {
  const rows = orders
    .filter((o) => o.paymentStatus === 'unpaid' && !o.voided)
    .sort(byCreated)
    .map((o): CsvCell[] => [
      o.id,
      o.customerLabel ?? '',
      labelOf(labels, o.businessId),
      manilaDateTime(o.createdAt),
      items
        .filter((i) => i.orderId === o.id && !i.removed)
        .sort((a, b) => a.lineNo - b.lineNo)
        .map((i) => `${i.displayName || i.productName} ×${i.qty}`)
        .join('; '),
      centavosToPlain(o.netCentavos),
    ]);
  return toCsv(UNPAID_HEADER, rows);
}
