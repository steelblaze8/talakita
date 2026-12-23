/**
 * Report aggregates (HANDOFF §6.6). Voided orders are counted separately and
 * excluded from every total.
 */
import { sumCentavos } from './money.ts';
import { isInRange, manilaDateKey, type DayRange } from './time.ts';
import { PAYMENT_METHODS, paymentMethodOf } from './paymentMethod.ts';
import type { BeneficiaryType, Order, OrderItem, PaymentMethod } from './types.ts';

export interface Totals {
  orderCount: number;
  grossCentavos: number;
  discountCentavos: number;
  netCentavos: number;
}

export interface StaffTotals extends Totals {
  deviceId: string;
  staffName: string;
}

export interface SalesSummary extends Totals {
  range: DayRange;
  voidedCount: number;
  /** Net amount of the voided orders (what was taken off the books). */
  voidedNetCentavos: number;
  byStaff: StaffTotals[];
}

export function ordersInRange<T extends Pick<Order, 'createdAt'>>(orders: readonly T[], range: DayRange): T[] {
  return orders.filter((o) => isInRange(manilaDateKey(o.createdAt), range));
}

function totalsOf(orders: readonly Order[]): Totals {
  return {
    orderCount: orders.length,
    grossCentavos: sumCentavos(orders.map((o) => o.grossCentavos)),
    discountCentavos: sumCentavos(orders.map((o) => o.discountCentavos)),
    netCentavos: sumCentavos(orders.map((o) => o.netCentavos)),
  };
}

/** Sales created in the range (Sold, specs/v4 F5), for one business or all of them. */
export function summarizeSales(orders: readonly Order[], range: DayRange, businessId?: string): SalesSummary {
  const inRange = ordersInRange(orders, range).filter((o) => businessId === undefined || o.businessId === businessId);
  const live = inRange.filter((o) => !o.voided);
  const voided = inRange.filter((o) => o.voided);

  // Group by phone (deviceId); label with the most recent staff name used on it.
  const groups = new Map<string, Order[]>();
  for (const o of live) groups.set(o.deviceId, [...(groups.get(o.deviceId) ?? []), o]);
  const byStaff = [...groups.entries()]
    .map(([deviceId, list]): StaffTotals => {
      const latest = list.reduce((a, b) => (b.createdAt > a.createdAt ? b : a));
      return { deviceId, staffName: latest.staffName, ...totalsOf(list) };
    })
    .sort((a, b) => a.staffName.localeCompare(b.staffName));

  return {
    range,
    ...totalsOf(live),
    voidedCount: voided.length,
    voidedNetCentavos: sumCentavos(voided.map((o) => o.netCentavos)),
    byStaff,
  };
}

export interface MoneyFlow {
  /** Non-voided orders created in the period, paid or not. */
  soldCentavos: number;
  soldCount: number;
  /** Non-voided orders paid in the period, whenever created. */
  collectedCentavos: number;
  collectedCount: number;
  /** Non-voided unpaid orders now, any date. */
  unpaidCentavos: number;
  unpaidCount: number;
}

type FlowOrder = Pick<Order, 'createdAt' | 'voided' | 'netCentavos' | 'businessId' | 'paymentStatus'> & Partial<Pick<Order, 'paidAt'>>;

/**
 * Sold, Collected and Unpaid now (specs/v4 F5 definitions) for one business
 * or all. Pass every order that could count: created or paid in the period,
 * and all unpaid ones. A group payment counts each order once, on its paidAt.
 */
export function moneyFlow(orders: readonly FlowOrder[], range: DayRange, businessId?: string): MoneyFlow {
  const live = orders.filter((o) => !o.voided && (businessId === undefined || o.businessId === businessId));
  const sold = live.filter((o) => isInRange(manilaDateKey(o.createdAt), range));
  const collected = live.filter((o) => o.paymentStatus === 'paid' && isInRange(manilaDateKey(o.paidAt ?? o.createdAt), range));
  const unpaid = live.filter((o) => o.paymentStatus === 'unpaid');
  const sum = (list: FlowOrder[]) => sumCentavos(list.map((o) => o.netCentavos));
  return {
    soldCentavos: sum(sold),
    soldCount: sold.length,
    collectedCentavos: sum(collected),
    collectedCount: collected.length,
    unpaidCentavos: sum(unpaid),
    unpaidCount: unpaid.length,
  };
}

/** One row per business, then the All total (businessId null) (F5-01). */
export function moneyFlowByBusiness(
  orders: readonly FlowOrder[],
  range: DayRange,
  businessIds: readonly string[],
): (MoneyFlow & { businessId: string | null })[] {
  return [...businessIds.map((id) => ({ businessId: id, ...moneyFlow(orders, range, id) })), { businessId: null, ...moneyFlow(orders, range) }];
}

/** Collected in a period per payment method, cash first; methods with nothing are left out (specs/v4 F10-07). */
export function collectedByMethod(
  orders: readonly (FlowOrder & Partial<Pick<Order, 'paymentMethod'>>)[],
  range: DayRange,
  businessId?: string,
): { method: PaymentMethod; totalCentavos: number }[] {
  const paid = orders.filter(
    (o) =>
      !o.voided && o.paymentStatus === 'paid' && (businessId === undefined || o.businessId === businessId) && isInRange(manilaDateKey(o.paidAt ?? o.createdAt), range),
  );
  return PAYMENT_METHODS.flatMap((method) => {
    const list = paid.filter((o) => paymentMethodOf(o) === method);
    return list.length ? [{ method, totalCentavos: sumCentavos(list.map((o) => o.netCentavos)) }] : [];
  });
}

export function dailySummary(orders: readonly Order[], dateKey: string): SalesSummary {
  return summarizeSales(orders, { fromKey: dateKey, toKey: dateKey });
}

export interface DayGroup {
  dateKey: string;
  /** Newest first. Includes voided orders (shown struck through). */
  orders: Order[];
  /** Totals of the non-voided orders. */
  netCentavos: number;
  orderCount: number;
  voidedCount: number;
}

/** History view: orders grouped by Manila day, newest day and newest order first. */
export function groupOrdersByDay(orders: readonly Order[]): DayGroup[] {
  const byDay = new Map<string, Order[]>();
  for (const o of orders) {
    const key = manilaDateKey(o.createdAt);
    byDay.set(key, [...(byDay.get(key) ?? []), o]);
  }
  return [...byDay.entries()]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([dateKey, list]) => {
      // Newest first; late entries at the same sale time by when they were entered (specs/v4 F9).
      const entered = (o: Order) => o.enteredAt ?? o.createdAt;
      const sorted = [...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt) || entered(b).localeCompare(entered(a)));
      const live = sorted.filter((o) => !o.voided);
      return {
        dateKey,
        orders: sorted,
        netCentavos: sumCentavos(live.map((o) => o.netCentavos)),
        orderCount: live.length,
        voidedCount: sorted.length - live.length,
      };
    });
}

/** Distinct phones that recorded orders, for the history filter (latest name per device). */
export function listStaff(orders: readonly Pick<Order, 'deviceId' | 'staffName' | 'createdAt'>[]): {
  deviceId: string;
  staffName: string;
}[] {
  const latest = new Map<string, { staffName: string; createdAt: string }>();
  for (const o of orders) {
    const seen = latest.get(o.deviceId);
    if (!seen || o.createdAt > seen.createdAt) latest.set(o.deviceId, { staffName: o.staffName, createdAt: o.createdAt });
  }
  return [...latest.entries()]
    .map(([deviceId, v]) => ({ deviceId, staffName: v.staffName }))
    .sort((a, b) => a.staffName.localeCompare(b.staffName));
}

/** "Pancit ×2, Iced tea ×1" for list rows. */
export function itemsSummary(
  items: readonly (Pick<OrderItem, 'productName' | 'qty'> & { displayName?: string })[],
  max = 3,
): string {
  const parts = items.slice(0, max).map((i) => `${i.displayName || i.productName} ×${i.qty}`);
  return items.length > max ? `${parts.join(', ')} +${items.length - max} more` : parts.join(', ');
}

export interface SeniorPwdLogRow {
  orderId: string;
  /** Whose sale it was (specs/v4 F5-07). */
  businessId: string;
  createdAt: string;
  types: BeneficiaryType[];
  names: string[];
  idNumbers: string[];
  /**
   * Set when the names and IDs were entered on another phone and so are not on
   * this one (they never sync, HANDOFF_E9 §4): "Recorded on Ana's phone".
   */
  recordedOn?: string;
  /** e.g. ["Pancit ×1"] — only the discounted lines. */
  items: string[];
  discountedGrossCentavos: number;
  discountCentavos: number;
  /** Discounted lines' gross − discount. */
  netCentavos: number;
}

/**
 * One row per non-voided order that has at least one senior/PWD line,
 * oldest first. Types come from the discounted lines (and beneficiaries).
 * With `thisDeviceId`, rows for another phone's sale whose details this phone
 * doesn't have say where they were recorded.
 */
export function seniorPwdLog(
  orders: readonly Order[],
  items: readonly OrderItem[],
  range: DayRange,
  thisDeviceId?: string,
): SeniorPwdLogRow[] {
  const itemsByOrder = new Map<string, OrderItem[]>();
  // Lines removed from an unpaid order aren't part of it (F4-07).
  for (const it of items) if (!it.removed) itemsByOrder.set(it.orderId, [...(itemsByOrder.get(it.orderId) ?? []), it]);

  return ordersInRange(orders, range)
    .filter((o) => !o.voided)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .flatMap((o): SeniorPwdLogRow[] => {
      const marked = (itemsByOrder.get(o.id) ?? []).filter((it) => it.discountType !== 'none');
      if (marked.length === 0) return [];
      const types = new Set<BeneficiaryType>();
      for (const it of marked) if (it.discountType !== 'none') types.add(it.discountType);
      for (const b of o.beneficiaries) types.add(b.type);
      const discountedGrossCentavos = sumCentavos(marked.map((it) => it.lineTotalCentavos));
      const discountCentavos = sumCentavos(marked.map((it) => it.discountCentavos));
      return [
        {
          orderId: o.id,
          businessId: o.businessId,
          createdAt: o.createdAt,
          types: [...types].sort(),
          names: o.beneficiaries.flatMap((b) => (b.name ? [b.name] : [])),
          idNumbers: o.beneficiaries.flatMap((b) => (b.idNumber ? [b.idNumber] : [])),
          ...(thisDeviceId !== undefined && o.deviceId !== thisDeviceId && o.beneficiaries.length === 0
            ? { recordedOn: recordedOnText(o.staffName) }
            : {}),
          items: marked.map((it) => `${it.displayName || it.productName} ×${it.qty}`),
          discountedGrossCentavos,
          discountCentavos,
          netCentavos: discountedGrossCentavos - discountCentavos,
        },
      ];
    });
}

/** "Recorded on Ana's phone"; a staff name that already names a phone ("Counter phone") is used as is. */
export function recordedOnText(staffName: string): string {
  const name = staffName.trim();
  if (!name) return 'Recorded on another phone';
  return /phone$/i.test(name) ? `Recorded on ${name}` : `Recorded on ${name}'s phone`;
}

export interface OptionSalesRow {
  /** Set when split per business (specs/v4 F5-07). */
  businessId?: string;
  groupName: string;
  optionName: string;
  /** Units sold with this option (sum of line quantities). */
  qty: number;
  /** Net of the lines that had this option (line total − Senior/PWD discount). */
  netCentavos: number;
}

/**
 * "Sales by option" (HANDOFF_v2 §2.7): per group → option, the quantity and
 * net sales of the lines that included it. Voided orders excluded. Grouped by
 * the snapshot names, so renamed options show under the name they were sold as.
 * A line counts once under each of its options, so rows of different groups
 * don't add up to total sales (Size and Flavor each cover the same cups).
 * Sorted by group name, then net sales (highest first), then option name.
 */
export function salesByOption(
  orders: readonly Order[],
  items: readonly OrderItem[],
  range: DayRange,
  opts: { byBusiness?: boolean } = {},
): OptionSalesRow[] {
  const live = new Map(ordersInRange(orders, range).filter((o) => !o.voided).map((o) => [o.id, o.businessId]));
  const rows = new Map<string, OptionSalesRow>();
  for (const it of items) {
    const businessId = live.get(it.orderId);
    if (businessId === undefined || it.removed) continue;
    const net = it.lineTotalCentavos - it.discountCentavos;
    for (const s of it.selectedOptions) {
      const key = JSON.stringify([opts.byBusiness ? businessId : '', s.groupName, s.optionName]);
      const row = rows.get(key) ?? {
        ...(opts.byBusiness ? { businessId } : {}),
        groupName: s.groupName,
        optionName: s.optionName,
        qty: 0,
        netCentavos: 0,
      };
      rows.set(key, { ...row, qty: row.qty + it.qty, netCentavos: sumCentavos([row.netCentavos, net]) });
    }
  }
  return [...rows.values()].sort(
    (a, b) =>
      a.groupName.localeCompare(b.groupName) ||
      // Split per business: each option's businesses together; otherwise best seller first.
      (opts.byBusiness ? a.optionName.localeCompare(b.optionName) || (a.businessId ?? '').localeCompare(b.businessId ?? '') : 0) ||
      b.netCentavos - a.netCentavos ||
      a.optionName.localeCompare(b.optionName),
  );
}
