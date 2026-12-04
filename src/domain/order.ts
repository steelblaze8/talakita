/**
 * Order pricing (HANDOFF §5.2, §5.3) and append-only order lifecycle (§4).
 *
 * `computeOrder` is the single pricing entry point. Pricing is selected by
 * `PricingSettings.vatMode`; today only 'nonVat' exists. A future VAT mode
 * (price ÷ 1.12, then 20%) is added as another strategy in PRICING without
 * touching callers.
 */
import { SENIOR_PWD_RATE } from './constants.ts';
import { sumCentavos, applyRate, assertCentavos, multiplyCentavos } from './money.ts';
import { LEGACY_BUSINESS_ID } from './product.ts';
import { SCHEMA_VERSION } from './schema.ts';
import type { Beneficiary, DiscountType, Order, OrderItem, SelectedOption } from './types.ts';

export class OrderError extends Error {
  override name = 'OrderError';
}

/** A line in the cart, before it is saved. */
export interface CartLine {
  productId?: string;
  productName: string;
  unitPriceCentavos: number;
  qty: number;
  discountType: DiscountType;
  /** Options chosen (schema v3). unitPriceCentavos already includes their deltas. */
  selectedOptions?: SelectedOption[];
  /** Defaults to productName. */
  displayName?: string;
}

export interface PricedLine extends CartLine {
  lineTotalCentavos: number;
  discountCentavos: number;
}

export interface OrderTotals {
  lines: PricedLine[];
  grossCentavos: number;
  discountCentavos: number;
  netCentavos: number;
}

export type VatMode = 'nonVat';

export interface PricingSettings {
  vatMode: VatMode;
}

export const DEFAULT_PRICING: PricingSettings = { vatMode: 'nonVat' };

type LineDiscountFn = (lineTotalCentavos: number, discountType: DiscountType) => number;

/** Non-VAT seller: straight 20% off marked lines, half-up per line. */
const nonVatDiscount: LineDiscountFn = (lineTotal, discountType) =>
  discountType === 'none' ? 0 : applyRate(lineTotal, SENIOR_PWD_RATE);

const PRICING: Record<VatMode, LineDiscountFn> = {
  nonVat: nonVatDiscount,
};

function validateLine(line: CartLine, index: number): void {
  const at = `line ${index + 1}`;
  if (!line.productName.trim()) throw new OrderError(`${at}: product name is required`);
  assertCentavos(line.unitPriceCentavos, `${at} unit price`);
  if (line.unitPriceCentavos < 0) throw new OrderError(`${at}: price cannot be negative`);
  if (!Number.isSafeInteger(line.qty) || line.qty < 1) {
    throw new OrderError(`${at}: quantity must be a whole number ≥ 1`);
  }
}

export function computeOrder(lines: readonly CartLine[], settings: PricingSettings = DEFAULT_PRICING): OrderTotals {
  const discountFor = PRICING[settings.vatMode];
  const priced = lines.map((line, i): PricedLine => {
    validateLine(line, i);
    const lineTotalCentavos = multiplyCentavos(line.unitPriceCentavos, line.qty);
    return { ...line, lineTotalCentavos, discountCentavos: discountFor(lineTotalCentavos, line.discountType) };
  });
  const grossCentavos = sumCentavos(priced.map((l) => l.lineTotalCentavos));
  const discountCentavos = sumCentavos(priced.map((l) => l.discountCentavos));
  return { lines: priced, grossCentavos, discountCentavos, netCentavos: grossCentavos - discountCentavos };
}

export type ChangeResult =
  | { ok: true; changeCentavos: number }
  | { ok: false; shortByCentavos: number };

/** change = cash − net; not ok when cash is less than the amount due. */
export function computeChange(cashReceivedCentavos: number, netCentavos: number): ChangeResult {
  assertCentavos(cashReceivedCentavos, 'cash received');
  assertCentavos(netCentavos, 'amount due');
  const diff = cashReceivedCentavos - netCentavos;
  return diff >= 0 ? { ok: true, changeCentavos: diff } : { ok: false, shortByCentavos: -diff };
}

export interface NewOrderInput {
  lines: readonly CartLine[];
  beneficiaries?: readonly Beneficiary[];
  cashReceivedCentavos?: number;
  deviceId: string;
  staffName: string;
  /** Which business the sale belongs to (F1-06). Default LEGACY_BUSINESS_ID until the switcher (T3). */
  businessId?: string;
}

export interface NewOrderContext {
  now: string; // ISO UTC
  newId: () => string;
  pricing?: PricingSettings;
}

function cleanBeneficiary(b: Beneficiary): Beneficiary {
  const name = b.name?.trim();
  const idNumber = b.idNumber?.trim();
  return { type: b.type, ...(name ? { name } : {}), ...(idNumber ? { idNumber } : {}) };
}

/**
 * Builds the records to save for a new order. Pure: ids and time are injected.
 * Beneficiary details are optional and never block saving.
 */
export function createOrder(input: NewOrderInput, ctx: NewOrderContext): { order: Order; items: OrderItem[] } {
  if (input.lines.length === 0) throw new OrderError('an order needs at least one item');
  const totals = computeOrder(input.lines, ctx.pricing);
  if (input.cashReceivedCentavos !== undefined) {
    const change = computeChange(input.cashReceivedCentavos, totals.netCentavos);
    if (!change.ok) throw new OrderError('cash received is less than the amount due');
  }
  const orderId = ctx.newId();
  const order: Order = {
    id: orderId,
    businessId: input.businessId ?? LEGACY_BUSINESS_ID,
    // Paid at save until pay-later arrives (T7); paidAt = createdAt (F3-05).
    paymentStatus: 'paid',
    paidAt: ctx.now,
    deviceId: input.deviceId,
    staffName: input.staffName,
    createdAt: ctx.now,
    updatedAt: ctx.now,
    grossCentavos: totals.grossCentavos,
    discountCentavos: totals.discountCentavos,
    netCentavos: totals.netCentavos,
    ...(input.cashReceivedCentavos !== undefined ? { cashReceivedCentavos: input.cashReceivedCentavos } : {}),
    beneficiaries: (input.beneficiaries ?? []).map(cleanBeneficiary),
    voided: false,
    printStatus: 'none',
    schemaVersion: SCHEMA_VERSION,
  };
  const items = totals.lines.map(
    (l, lineNo): OrderItem => ({
      id: ctx.newId(),
      orderId,
      ...(l.productId !== undefined ? { productId: l.productId } : {}),
      productName: l.productName.trim(),
      unitPriceCentavos: l.unitPriceCentavos,
      qty: l.qty,
      lineTotalCentavos: l.lineTotalCentavos,
      lineNo,
      discountType: l.discountType,
      discountCentavos: l.discountCentavos,
      selectedOptions: (l.selectedOptions ?? []).map((s) => ({ ...s })),
      displayName: l.displayName?.trim() || l.productName.trim(),
      createdAt: ctx.now,
      updatedAt: ctx.now,
    }),
  );
  return { order, items };
}

/** Items grouped by order, each order's items in the order they were rung up. */
export function sortItems<T extends Pick<OrderItem, 'orderId' | 'lineNo'>>(items: readonly T[]): T[] {
  return [...items].sort((a, b) => a.orderId.localeCompare(b.orderId) || a.lineNo - b.lineNo);
}

/** Void is one of the only two allowed changes to a saved order. Reason required. */
export function voidOrder(order: Order, reason: string, now: string): Order {
  const trimmed = reason.trim();
  if (!trimmed) throw new OrderError('a reason is required to void an order');
  if (order.voided) throw new OrderError('this order is already voided');
  return { ...order, voided: true, voidReason: trimmed, voidedAt: now, updatedAt: now };
}

/** JSON with sorted keys and `undefined` dropped, for structural equality. */
function canonical(value: unknown): string {
  return JSON.stringify(value, (_k, v: unknown) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b)))
      : v,
  );
}

const ORDER_MUTABLE = new Set<keyof Order>(['voided', 'voidReason', 'voidedAt', 'printStatus', 'updatedAt']);

function withoutKeys<T extends object>(obj: T, keys: ReadonlySet<string>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(obj).filter(([k]) => !keys.has(k)));
}

/**
 * Append-only rule (§4) as a predicate: may `after` replace `before`?
 * Only void fields and printStatus may change; a void can't be undone or
 * rewritten. Used by the data layer and by merge import.
 */
export function isAllowedOrderChange(before: Order, after: Order): boolean {
  if (before.id !== after.id) return false;
  if (canonical(withoutKeys(before, ORDER_MUTABLE)) !== canonical(withoutKeys(after, ORDER_MUTABLE))) return false;
  if (before.voided) {
    return after.voided && before.voidReason === after.voidReason && before.voidedAt === after.voidedAt;
  }
  return !after.voided || (!!after.voidReason?.trim() && after.voidedAt !== undefined);
}

/** Saved order items never change (only `updatedAt` may differ). */
export function isAllowedItemChange(before: OrderItem, after: OrderItem): boolean {
  const ignore = new Set(['updatedAt']);
  return canonical(withoutKeys(before, ignore)) === canonical(withoutKeys(after, ignore));
}

/** The other allowed change (Phase 2 print queue). */
export function setPrintStatus(order: Order, printStatus: Order['printStatus'], now: string): Order {
  if (order.printStatus === printStatus) return order;
  return { ...order, printStatus, updatedAt: now };
}
