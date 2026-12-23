/**
 * End-of-day close (HANDOFF_v2 §4): count the cash and compare it with what
 * this phone collected for one Manila business date. Since v4 each business
 * has its own cash box and close (specs/v4 F5-04), and the expected cash
 * counts what was **collected** (paid) that day, not what was sold: a
 * pay-later sale brings no cash until it's paid, maybe another day.
 *
 * Only cash payments count (specs/v4 F10-05): GCash and Maya never reach the
 * cash box, so they are listed apart and never make a close stale.
 *
 * Closing never locks orders. A close is a snapshot; when this phone's sales
 * or voids for the date change afterwards it is "stale", and re-closing adds
 * a new DayClose that supersedes the old one (both stay in history).
 */
import { centavosToDisplay, sumCentavos } from './money.ts';
import { isInRange, manilaDateKey, manilaParts, type DayRange } from './time.ts';
import { LEGACY_BUSINESS_ID } from './product.ts';
import { isCashless, paymentMethodOf } from './paymentMethod.ts';
import type { DayClose, Order, PaymentMethod } from './types.ts';

export class DayCloseError extends Error {
  override name = 'DayCloseError';
}

/** Bill rows in the denomination counter (₱20 coins go in the coins amount). */
export const BILL_DENOMINATIONS = [1000, 500, 200, 100, 50, 20] as const;
export const COINS_KEY = 'coins';
/** Reminder banner after this Manila hour when today isn't closed [D40]. */
export const CLOSE_REMINDER_HOUR = 20;
export const MAX_CLOSE_NOTE = 200;

const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;

export interface ExpectedSales {
  salesCentavos: number;
  orderCount: number;
}

type CloseOrder = Pick<Order, 'deviceId' | 'createdAt' | 'voided' | 'netCentavos'> &
  Partial<Pick<Order, 'businessId' | 'paymentStatus' | 'paidAt' | 'voidedAt' | 'enteredAt' | 'paymentMethod'>>;

const businessOf = (o: Pick<CloseOrder, 'businessId'>) => o.businessId ?? LEGACY_BUSINESS_ID;

/** When its cash came in: paidAt (orders before v5 were paid when created); undefined while unpaid or when paid by GCash or Maya. */
function paidTime(o: CloseOrder): string | undefined {
  if (o.paymentStatus === 'unpaid' || isCashless(o)) return undefined;
  return o.paidAt ?? o.createdAt;
}

/**
 * What this device collected for a business on a Manila business date: the
 * non-voided orders it recorded that were paid that day (F5-04). Other phones'
 * orders never count (D36). A pay-later order counts on the day it's paid.
 */
export function expectedSalesFor(
  orders: readonly CloseOrder[],
  deviceId: string,
  businessDate: string,
  businessId: string = LEGACY_BUSINESS_ID,
): ExpectedSales {
  const mine = orders.filter((o) => {
    const paid = paidTime(o);
    return o.deviceId === deviceId && businessOf(o) === businessId && !o.voided && paid !== undefined && manilaDateKey(paid) === businessDate;
  });
  return { salesCentavos: sumCentavos(mine.map((o) => o.netCentavos)), orderCount: mine.length };
}

/** GCash and Maya payments this device took for a business that day: shown on Close day as "not in the cash box" (F10-05). */
export function cashlessFor(
  orders: readonly CloseOrder[],
  deviceId: string,
  businessDate: string,
  businessId: string = LEGACY_BUSINESS_ID,
): { method: PaymentMethod; totalCentavos: number; count: number }[] {
  const mine = orders.filter(
    (o) => o.deviceId === deviceId && businessOf(o) === businessId && !o.voided && isCashless(o) && manilaDateKey(o.paidAt ?? o.createdAt) === businessDate,
  );
  return (['gcash', 'maya'] as const).flatMap((method) => {
    const list = mine.filter((o) => paymentMethodOf(o) === method);
    return list.length ? [{ method, totalCentavos: sumCentavos(list.map((o) => o.netCentavos)), count: list.length }] : [];
  });
}

export interface UnpaidOwed {
  count: number;
  totalCentavos: number;
}

/** Unpaid, non-voided orders of a business, any date (F5-05): shown on the close, never as a shortfall. */
export function unpaidOwed(orders: readonly CloseOrder[], businessId: string): UnpaidOwed {
  const open = orders.filter((o) => o.paymentStatus === 'unpaid' && !o.voided && businessOf(o) === businessId);
  return { count: open.length, totalCentavos: sumCentavos(open.map((o) => o.netCentavos)) };
}

/** "2 unpaid orders · ₱238.00 still owed". */
export const unpaidOwedText = (u: UnpaidOwed): string =>
  `${u.count} unpaid ${u.count === 1 ? 'order' : 'orders'} · ${centavosToDisplay(u.totalCentavos)} still owed`;

/**
 * Bills × value plus the coins amount. Bill counts are whole numbers ≥ 0;
 * coins is centavos ≥ 0. Unknown keys are refused.
 */
export function denominationTotal(d: Readonly<Record<string, number>>): number {
  let total = 0;
  for (const [key, n] of Object.entries(d)) {
    if (!Number.isSafeInteger(n) || n < 0) throw new DayCloseError(`${key}: enter a whole number of 0 or more`);
    if (key === COINS_KEY) total += n;
    else if ((BILL_DENOMINATIONS as readonly number[]).includes(Number(key))) total += Number(key) * 100 * n;
    else throw new DayCloseError(`unknown denomination ${key}`);
  }
  return total;
}

export type VarianceKind = 'over' | 'short' | 'balanced';

export const varianceKind = (v: number): VarianceKind => (v > 0 ? 'over' : v < 0 ? 'short' : 'balanced');

/** "Over ₱20.00" · "Short ₱20.00" · "Balanced". */
export function varianceLabel(varianceCentavos: number): string {
  const kind = varianceKind(varianceCentavos);
  if (kind === 'balanced') return 'Balanced';
  return `${kind === 'over' ? 'Over' : 'Short'} ${centavosToDisplay(Math.abs(varianceCentavos))}`;
}

export interface DayCloseInput {
  /** Each business has its own cash box (F5-04). Default LEGACY_BUSINESS_ID. */
  businessId?: string;
  deviceId: string;
  staffName: string;
  businessDate: string;
  startingCashCentavos: number;
  countedCashCentavos: number;
  denominations?: Record<string, number>;
  note?: string;
  supersedesId?: string;
}

/**
 * Builds a close from this phone's orders. `today` is the Manila date key now;
 * future dates are refused. When denominations are given they must add up to
 * the counted cash.
 */
export function createDayClose(
  input: DayCloseInput,
  orders: readonly Omit<Order, 'beneficiaries'>[],
  ctx: { now: string; newId: () => string; today: string },
): DayClose {
  if (!DATE_KEY.test(input.businessDate) || Number.isNaN(Date.parse(input.businessDate))) {
    throw new DayCloseError('choose a valid date');
  }
  if (input.businessDate > ctx.today) throw new DayCloseError('you can’t close a day that hasn’t happened yet');
  for (const [label, v] of [
    ['starting cash', input.startingCashCentavos],
    ['counted cash', input.countedCashCentavos],
  ] as const) {
    if (!Number.isSafeInteger(v) || v < 0) throw new DayCloseError(`${label} must be ₱0.00 or more`);
  }
  if (input.denominations && denominationTotal(input.denominations) !== input.countedCashCentavos) {
    throw new DayCloseError('the bills and coins don’t add up to the counted cash');
  }
  const note = input.note?.trim();
  if (note && note.length > MAX_CLOSE_NOTE) throw new DayCloseError(`note is longer than ${MAX_CLOSE_NOTE} characters`);

  const businessId = input.businessId ?? LEGACY_BUSINESS_ID;
  const { salesCentavos } = expectedSalesFor(orders, input.deviceId, input.businessDate, businessId);
  const expectedCashCentavos = input.startingCashCentavos + salesCentavos;
  return {
    id: ctx.newId(),
    businessId,
    deviceId: input.deviceId,
    staffName: input.staffName,
    businessDate: input.businessDate,
    startingCashCentavos: input.startingCashCentavos,
    expectedSalesCentavos: salesCentavos,
    expectedCashCentavos,
    countedCashCentavos: input.countedCashCentavos,
    varianceCentavos: input.countedCashCentavos - expectedCashCentavos,
    ...(input.denominations ? { denominations: { ...input.denominations } } : {}),
    ...(note ? { note } : {}),
    ...(input.supersedesId ? { supersedesId: input.supersedesId } : {}),
    createdAt: ctx.now,
    updatedAt: ctx.now,
  };
}

/** Ids replaced by a later re-close. */
export function supersededIds(closes: readonly Pick<DayClose, 'supersedesId'>[]): Set<string> {
  return new Set(closes.flatMap((c) => (c.supersedesId ? [c.supersedesId] : [])));
}

const newestFirst = (a: DayClose, b: DayClose) =>
  b.businessDate.localeCompare(a.businessDate) || Date.parse(b.createdAt) - Date.parse(a.createdAt);

/** The close in force for a device, business and date: the newest one nothing supersedes. */
export function currentClose(
  closes: readonly DayClose[],
  deviceId: string,
  businessDate: string,
  businessId: string = LEGACY_BUSINESS_ID,
): DayClose | undefined {
  const gone = supersededIds(closes);
  return closes
    .filter((c) => c.deviceId === deviceId && c.businessDate === businessDate && c.businessId === businessId && !gone.has(c.id))
    .sort(newestFirst)[0];
}

/**
 * "Sales changed since this day was closed": what this device collected for
 * the business differs from the snapshot, or an order paid that day was paid
 * or voided after the close (catches a void plus an equal new payment). A
 * pay-later sale brings no cash, so it doesn't make a close stale.
 */
export function closeIsStale(close: DayClose, orders: readonly CloseOrder[]): boolean {
  const { salesCentavos } = expectedSalesFor(orders, close.deviceId, close.businessDate, close.businessId);
  if (salesCentavos !== close.expectedSalesCentavos) return true;
  const closedAt = Date.parse(close.createdAt);
  return orders.some((o) => {
    const paid = paidTime(o);
    return (
      o.deviceId === close.deviceId &&
      businessOf(o) === close.businessId &&
      paid !== undefined &&
      manilaDateKey(paid) === close.businessDate &&
      (Date.parse(paid) > closedAt || (o.voidedAt !== undefined && Date.parse(o.voidedAt) > closedAt))
    );
  });
}

export interface LateSinceClose {
  count: number;
  totalCentavos: number;
}

/**
 * Late entries saved into a day after it was closed (specs/v4 F9-09): this
 * phone's paid, non-voided orders of the close's business and day whose
 * `enteredAt` is after the close. Reports show "Closed before 1 late sale"
 * until the day is closed again (a new close is later than the entry).
 */
export function lateSinceClose(close: DayClose, orders: readonly CloseOrder[]): LateSinceClose {
  const closedAt = Date.parse(close.createdAt);
  const late = orders.filter((o) => {
    const paid = paidTime(o);
    return (
      o.deviceId === close.deviceId &&
      businessOf(o) === close.businessId &&
      !o.voided &&
      paid !== undefined &&
      manilaDateKey(paid) === close.businessDate &&
      o.enteredAt !== undefined &&
      Date.parse(o.enteredAt) > closedAt
    );
  });
  return { count: late.length, totalCentavos: sumCentavos(late.map((o) => o.netCentavos)) };
}

/** "Closed before 1 late sale" · "Closed before 2 late sales". */
export const lateSinceCloseText = (n: number): string => `Closed before ${n} late ${n === 1 ? 'sale' : 'sales'}`;

/** Starting cash to prefill: this device's most recent close of the business, else ₱0. */
export function lastStartingCash(closes: readonly DayClose[], deviceId: string, businessId: string = LEGACY_BUSINESS_ID): number {
  return closes.filter((c) => c.deviceId === deviceId && c.businessId === businessId).sort(newestFirst)[0]?.startingCashCentavos ?? 0;
}

export interface CloseHistoryRow {
  close: DayClose;
  /** Replaced by a later re-close ("re-closed" marker). */
  superseded: boolean;
}

/** Every close, newest date first, then newest close first; superseded ones flagged, never dropped. */
export function closeHistory(closes: readonly DayClose[], range?: DayRange): CloseHistoryRow[] {
  const gone = supersededIds(closes);
  return closes
    .filter((c) => !range || isInRange(c.businessDate, range))
    .sort(newestFirst)
    .map((close) => ({ close, superseded: gone.has(close.id) }));
}

export interface DateCloseSummary {
  /** Current close per device that closed this date, by staff name. */
  closes: DayClose[];
  /** Sums across devices (shown when more than one phone closed). */
  combined: { expectedCashCentavos: number; countedCashCentavos: number; varianceCentavos: number };
}

/**
 * Daily summary: each phone's current close for the date plus a combined line
 * (HANDOFF_v2 §4.2), for one business, or every business when none is given.
 */
export function closesForDate(closes: readonly DayClose[], businessDate: string, businessId?: string): DateCloseSummary {
  const onDate = closes.filter((c) => c.businessDate === businessDate && (businessId === undefined || c.businessId === businessId));
  const keys = [...new Map(onDate.map((c) => [`${c.deviceId} ${c.businessId}`, c])).values()];
  const current = keys
    .flatMap((k) => {
      const c = currentClose(closes, k.deviceId, businessDate, k.businessId);
      return c ? [c] : [];
    })
    .sort((a, b) => a.staffName.localeCompare(b.staffName) || a.businessId.localeCompare(b.businessId));
  return {
    closes: current,
    combined: {
      expectedCashCentavos: sumCentavos(current.map((c) => c.expectedCashCentavos)),
      countedCashCentavos: sumCentavos(current.map((c) => c.countedCashCentavos)),
      varianceCentavos: sumCentavos(current.map((c) => c.varianceCentavos)),
    },
  };
}

/** "Closed by Ana's phone · Short ₱20.00". */
export const closeStatusText = (c: Pick<DayClose, 'staffName' | 'varianceCentavos'>): string =>
  `Closed by ${c.staffName} · ${varianceLabel(c.varianceCentavos)}`;

/** Reminder banner: after 8 PM Manila when this phone hasn't closed today's business. */
export function closeReminderDue(now: string | Date, closes: readonly DayClose[], deviceId: string, businessId: string = LEGACY_BUSINESS_ID): boolean {
  return manilaParts(now).hour >= CLOSE_REMINDER_HOUR && !currentClose(closes, deviceId, manilaDateKey(now), businessId);
}
