/**
 * Order pricing (HANDOFF §5.2, §5.3) and append-only order lifecycle (§4).
 *
 * `computeOrder` is the single pricing entry point. Pricing is selected by
 * `PricingSettings.vatMode`; today only 'nonVat' exists. A future VAT mode
 * (price ÷ 1.12, then 20%) is added as another strategy in PRICING without
 * touching callers.
 */
import { SENIOR_PWD_RATE } from './constants.ts';
import { addCentavos, applyRate, assertCentavos, multiplyCentavos } from './money.ts';
import { SCHEMA_VERSION } from './schema.ts';
import type { Beneficiary, DiscountType, Order, OrderItem } from './types.ts';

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
  const grossCentavos = addCentavos(...priced.map((l) => l.lineTotalCentavos));
  const discountCentavos = addCentavos(...priced.map((l) => l.discountCentavos));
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
    (l): OrderItem => ({
      id: ctx.newId(),
      orderId,
      ...(l.productId !== undefined ? { productId: l.productId } : {}),
      productName: l.productName.trim(),
      unitPriceCentavos: l.unitPriceCentavos,
      qty: l.qty,
      lineTotalCentavos: l.lineTotalCentavos,
      discountType: l.discountType,
      discountCentavos: l.discountCentavos,
      createdAt: ctx.now,
      updatedAt: ctx.now,
    }),
  );
  return { order, items };
}

/** Void is one of the only two allowed changes to a saved order. Reason required. */
export function voidOrder(order: Order, reason: string, now: string): Order {
  const trimmed = reason.trim();
  if (!trimmed) throw new OrderError('a reason is required to void an order');
  if (order.voided) throw new OrderError('this order is already voided');
  return { ...order, voided: true, voidReason: trimmed, voidedAt: now, updatedAt: now };
}

/** The other allowed change (Phase 2 print queue). */
export function setPrintStatus(order: Order, printStatus: Order['printStatus'], now: string): Order {
  if (order.printStatus === printStatus) return order;
  return { ...order, printStatus, updatedAt: now };
}
