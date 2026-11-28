/**
 * Report aggregates (HANDOFF §6.6). Voided orders are counted separately and
 * excluded from every total.
 */
import { addCentavos } from './money.ts';
import { isInRange, manilaDateKey, type DayRange } from './time.ts';
import type { BeneficiaryType, Order, OrderItem } from './types.ts';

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
    grossCentavos: addCentavos(...orders.map((o) => o.grossCentavos)),
    discountCentavos: addCentavos(...orders.map((o) => o.discountCentavos)),
    netCentavos: addCentavos(...orders.map((o) => o.netCentavos)),
  };
}

export function summarizeSales(orders: readonly Order[], range: DayRange): SalesSummary {
  const inRange = ordersInRange(orders, range);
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
    voidedNetCentavos: addCentavos(...voided.map((o) => o.netCentavos)),
    byStaff,
  };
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
      const sorted = [...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      const live = sorted.filter((o) => !o.voided);
      return {
        dateKey,
        orders: sorted,
        netCentavos: addCentavos(...live.map((o) => o.netCentavos)),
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
export function itemsSummary(items: readonly Pick<OrderItem, 'productName' | 'qty'>[], max = 3): string {
  const parts = items.slice(0, max).map((i) => `${i.productName} ×${i.qty}`);
  return items.length > max ? `${parts.join(', ')} +${items.length - max} more` : parts.join(', ');
}

export interface SeniorPwdLogRow {
  orderId: string;
  createdAt: string;
  types: BeneficiaryType[];
  names: string[];
  idNumbers: string[];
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
 */
export function seniorPwdLog(
  orders: readonly Order[],
  items: readonly OrderItem[],
  range: DayRange,
): SeniorPwdLogRow[] {
  const itemsByOrder = new Map<string, OrderItem[]>();
  for (const it of items) itemsByOrder.set(it.orderId, [...(itemsByOrder.get(it.orderId) ?? []), it]);

  return ordersInRange(orders, range)
    .filter((o) => !o.voided)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .flatMap((o): SeniorPwdLogRow[] => {
      const marked = (itemsByOrder.get(o.id) ?? []).filter((it) => it.discountType !== 'none');
      if (marked.length === 0) return [];
      const types = new Set<BeneficiaryType>();
      for (const it of marked) if (it.discountType !== 'none') types.add(it.discountType);
      for (const b of o.beneficiaries) types.add(b.type);
      const discountedGrossCentavos = addCentavos(...marked.map((it) => it.lineTotalCentavos));
      const discountCentavos = addCentavos(...marked.map((it) => it.discountCentavos));
      return [
        {
          orderId: o.id,
          createdAt: o.createdAt,
          types: [...types].sort(),
          names: o.beneficiaries.flatMap((b) => (b.name ? [b.name] : [])),
          idNumbers: o.beneficiaries.flatMap((b) => (b.idNumber ? [b.idNumber] : [])),
          items: marked.map((it) => `${it.productName} ×${it.qty}`),
          discountedGrossCentavos,
          discountCentavos,
          netCentavos: discountedGrossCentavos - discountCentavos,
        },
      ];
    });
}
