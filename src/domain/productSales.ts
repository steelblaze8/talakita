/** Best sellers and the Sold chart (specs/v4 F12-01..03, F12-06). */
import { sumCentavos } from './money.ts';
import { ordersInRange } from './reports.ts';
import { rangeDays } from './periods.ts';
import { addDays, manilaDateKey, manilaParts, type DayRange } from './time.ts';
import type { Order, OrderItem } from './types.ts';

export interface ProductSalesRow {
  key: string;
  /** Set when split per business (F12-03). */
  businessId?: string;
  /** The latest name it was sold under. */
  name: string;
  qty: number;
  /** Net of its lines (line total − Senior/PWD discount). */
  netCentavos: number;
}

export type ProductRank = 'qty' | 'sales';

/**
 * What sold in a period, one row per product, best first (F12-01, F12-02).
 * Voided orders and removed lines don't count. A product is known by its id,
 * so a renamed one stays one row; custom items go by their name.
 */
export function productSales(
  orders: readonly Order[],
  items: readonly OrderItem[],
  range: DayRange,
  opts: { byBusiness?: boolean; rank?: ProductRank } = {},
): ProductSalesRow[] {
  const live = new Map(ordersInRange(orders, range).filter((o) => !o.voided).map((o) => [o.id, o]));
  const rows = new Map<string, ProductSalesRow & { namedAt: string }>();
  for (const it of items) {
    const order = live.get(it.orderId);
    if (!order || it.removed) continue;
    const key = JSON.stringify([opts.byBusiness ? order.businessId : '', it.productId ?? '', it.productId ? '' : it.productName.toLowerCase()]);
    const row = rows.get(key);
    const newer = !row || order.createdAt >= row.namedAt;
    rows.set(key, {
      key,
      ...(opts.byBusiness ? { businessId: order.businessId } : {}),
      name: newer ? it.productName : row.name,
      namedAt: newer ? order.createdAt : row.namedAt,
      qty: (row?.qty ?? 0) + it.qty,
      netCentavos: sumCentavos([row?.netCentavos ?? 0, it.lineTotalCentavos - it.discountCentavos]),
    });
  }
  const byQty = (a: ProductSalesRow, b: ProductSalesRow) => b.qty - a.qty;
  const bySales = (a: ProductSalesRow, b: ProductSalesRow) => b.netCentavos - a.netCentavos;
  const [first, second] = opts.rank === 'sales' ? [bySales, byQty] : [byQty, bySales];
  return [...rows.values()]
    .map(({ namedAt: _at, ...row }): ProductSalesRow => row)
    .sort((a, b) => first(a, b) || second(a, b) || a.name.localeCompare(b.name));
}

export interface SalesBar {
  key: string;
  /** Short axis label: "9 AM", "Mon", "21", "Dec". */
  label: string;
  /** For reading out: "9 AM", "Mon 2026-12-21", "Dec 2026". */
  fullLabel: string;
  netCentavos: number;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const hourLabel = (h: number): string => `${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'}`;

/**
 * Sold over a period (F12-06): by hour for one day (first to last hour with
 * a sale), by day up to 31 days, else by month. Days after today are left
 * out. Empty when nothing sold.
 */
export function salesSeries(orders: readonly Order[], range: DayRange, todayKey: string): SalesBar[] {
  const live = ordersInRange(orders, range).filter((o) => !o.voided);
  if (live.length === 0) return [];
  const days = rangeDays(range);
  const totals = new Map<string, number>();
  const add = (key: string, net: number) => totals.set(key, (totals.get(key) ?? 0) + net);
  const bar = (key: string, label: string, fullLabel = label): SalesBar => ({ key, label, fullLabel, netCentavos: totals.get(key) ?? 0 });

  if (days === 1) {
    for (const o of live) add(String(manilaParts(o.createdAt).hour), o.netCentavos);
    const hours = [...totals.keys()].map(Number);
    const first = Math.min(...hours);
    return Array.from({ length: Math.max(...hours) - first + 1 }, (_, i) => bar(String(first + i), hourLabel(first + i)));
  }
  const last = todayKey < range.toKey && todayKey >= range.fromKey ? todayKey : range.toKey;
  if (days <= 31) {
    for (const o of live) add(manilaDateKey(o.createdAt), o.netCentavos);
    return Array.from({ length: rangeDays({ fromKey: range.fromKey, toKey: last }) }, (_, i) => {
      const key = addDays(range.fromKey, i);
      const weekday = WEEKDAYS[new Date(`${key}T00:00:00Z`).getUTCDay()]!;
      return bar(key, days <= 7 ? weekday : String(Number(key.slice(8))), `${weekday} ${key}`);
    });
  }
  for (const o of live) add(manilaDateKey(o.createdAt).slice(0, 7), o.netCentavos);
  const bars: SalesBar[] = [];
  for (let key = range.fromKey.slice(0, 7); key <= last.slice(0, 7); key = addDays(`${key}-01`, 31).slice(0, 7)) {
    const month = MONTHS[Number(key.slice(5)) - 1]!;
    bars.push(bar(key, month, `${month} ${key.slice(0, 4)}`));
  }
  return bars;
}
