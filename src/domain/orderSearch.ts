/** Finding past orders in History (specs/v4 F13-01, F13-02). */
import { searchKey } from './catalog.ts';
import { parsePesos } from './money.ts';
import { isCashless } from './paymentMethod.ts';
import { orderRef } from './slip.ts';
import type { Order, OrderItem } from './types.ts';

export type OrderStatusFilter = 'unpaid' | 'voided' | 'cashless';

export interface OrderFilter {
  query?: string;
  businessId?: string | undefined;
  status?: OrderStatusFilter | undefined;
}

/** How far back History looks while searching or filtering (F13-03). */
export const SEARCH_DAYS = 90;

export const isFiltering = (f: OrderFilter): boolean => !!f.query?.trim() || f.businessId !== undefined || f.status !== undefined;

function matches(o: Order, items: readonly OrderItem[], query: string): boolean {
  const q = searchKey(query);
  if (!q) return true;
  // "#A1B2C3", or at least 4 characters of it, so "109" stays an amount.
  const ref = q.replace(/^#/, '');
  if (ref && (q.startsWith('#') || ref.length >= 4) && orderRef(o.id).toLowerCase().includes(ref)) return true;
  if (q.startsWith('#')) return false;
  if (parsePesos(q) === o.netCentavos) return true;
  const texts = [o.customerLabel, o.note, ...items.flatMap((i) => (i.removed ? [] : [i.displayName || i.productName, i.note]))];
  return texts.some((t) => t !== undefined && searchKey(t).includes(q));
}

export function filterOrders(orders: readonly Order[], itemsByOrder: ReadonlyMap<string, readonly OrderItem[]>, f: OrderFilter): Order[] {
  return orders.filter(
    (o) =>
      (f.businessId === undefined || o.businessId === f.businessId) &&
      (f.status === undefined ||
        (f.status === 'voided' ? o.voided : !o.voided && (f.status === 'unpaid' ? o.paymentStatus === 'unpaid' : isCashless(o)))) &&
      matches(o, itemsByOrder.get(o.id) ?? [], f.query ?? ''),
  );
}
