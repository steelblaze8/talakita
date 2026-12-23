/**
 * Orders repository. Paid orders are append-only (HANDOFF §4): adding,
 * voiding and printStatus. Unpaid orders may also be edited and paid
 * (specs/v4 F4). There is no delete.
 *
 * Since schema v4 an order's Senior/PWD details are stored apart, in the
 * local-only `beneficiaries` table, so they never sync (HANDOFF_E9 §4).
 * Orders read from here carry them again; an order recorded on another phone
 * has none on this one.
 */
import {
  OrderError,
  createOrder,
  customerSuggestions,
  SUGGESTION_DAYS,
  dayRangeToUtc,
  isAllowedOrderChange,
  setPrintStatus,
  sortItems,
  voidOrder,
  type Beneficiary,
  type CartLine,
  type DayRange,
  type Order,
  type OrderItem,
  type PaymentGroup,
  type PaymentMethod,
  type PrintStatus,
} from '../domain/index.ts';
import { DEVICE_KEY, systemDeps, type Deps, type OrderBeneficiaries, type StoredOrder, type TalaKitaDB } from './db.ts';

export interface Sale {
  lines: readonly CartLine[];
  /** The business the sale belongs to (F1-06); default the stall (pre-v4 behaviour). */
  businessId?: string;
  beneficiaries?: readonly Beneficiary[];
  cashReceivedCentavos?: number;
  /** Cash unless given (specs/v4 F10). */
  paymentMethod?: PaymentMethod;
  /** The order's note (specs/v4 F11). */
  note?: string;
  /** "Ate Joy" (F3-02); required with payLater. */
  customerLabel?: string;
  /** Save unpaid (F3-06). */
  payLater?: boolean;
  /** Late entry (specs/v4 F9-03): when the sale happened, ISO UTC. Omit for now. */
  saleTime?: string;
}

export interface OrderWithItems {
  order: Order;
  items: OrderItem[];
  /** The payment it was paid with together with other orders (specs/v4 F4-05). */
  group?: PaymentGroup;
}

/** The order row to store: everything but the Senior/PWD details. */
export function toStoredOrder(order: Order): StoredOrder {
  const { beneficiaries: _details, ...stored } = order;
  return stored;
}

/** The details row for an order, or undefined when it has none. */
export function toBeneficiaryRow(order: Order): OrderBeneficiaries | undefined {
  return order.beneficiaries.length > 0 ? { orderId: order.id, beneficiaries: order.beneficiaries } : undefined;
}

/** Puts this phone's Senior/PWD details back on stored orders. */
export async function withBeneficiaries(db: TalaKitaDB, orders: readonly StoredOrder[]): Promise<Order[]> {
  if (orders.length === 0) return [];
  const rows = await db.beneficiaries.bulkGet(orders.map((o) => o.id));
  return orders.map((o, i) => ({ ...o, beneficiaries: rows[i]?.beneficiaries ?? [] }));
}

/** Saves a sale as a new order. Device and staff come from this phone's settings. */
export async function recordSale(db: TalaKitaDB, sale: Sale, deps: Deps = systemDeps): Promise<OrderWithItems> {
  return db.transaction('rw', [db.orders, db.orderItems, db.beneficiaries, db.deviceSettings], async () => {
    const device = await db.deviceSettings.get(DEVICE_KEY);
    if (!device) throw new OrderError('finish setup before recording sales');
    const { order, items } = createOrder(
      {
        ...sale,
        ...(sale.businessId ? { businessId: sale.businessId } : {}),
        deviceId: device.deviceId,
        staffName: device.staffName,
      },
      { now: deps.now(), newId: deps.newId },
    );
    await db.orders.add(toStoredOrder(order)); // add() fails on an existing id: never overwrites
    await db.orderItems.bulkAdd(items);
    const details = toBeneficiaryRow(order);
    if (details) await db.beneficiaries.add(details);
    return { order, items };
  });
}

/**
 * The stored fields that differ between two versions of an order; a field
 * that's gone is set to undefined, which update() deletes. Senior/PWD
 * details are left out: they live in the local table.
 */
export function changedFields<T extends object>(current: T, next: T, skip: readonly string[] = ['beneficiaries']): Partial<T> {
  const fields: Record<string, unknown> = {};
  const a = current as Record<string, unknown>;
  const b = next as Record<string, unknown>;
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (!skip.includes(k) && JSON.stringify(a[k]) !== JSON.stringify(b[k])) fields[k] = b[k];
  }
  return fields as Partial<T>;
}

/** Writes an allowed change to an order, field by field (no whole-object put). Call inside a transaction. */
export async function writeOrderChange(db: TalaKitaDB, current: Order, next: Order): Promise<Order> {
  if (next === current) return current;
  if (!isAllowedOrderChange(current, next)) throw new OrderError('saved orders cannot be edited');
  // update(), not put(): with cloud sync a whole-object put would race other
  // phones' changes, while update() merges per field (DECISIONS D47).
  await db.orders.update(current.id, changedFields(toStoredOrder(current), toStoredOrder(next)));
  return next;
}

/** One order with this phone's Senior/PWD details; throws when it isn't there. Call inside a transaction. */
export async function loadOrder(db: TalaKitaDB, id: string): Promise<Order> {
  const stored = await db.orders.get(id);
  if (!stored) throw new OrderError('order not found');
  const [order] = await withBeneficiaries(db, [stored]);
  return order!;
}

export async function changeOrder(db: TalaKitaDB, id: string, change: (order: Order) => Order): Promise<Order> {
  return db.transaction('rw', [db.orders, db.beneficiaries], async () => {
    const current = await loadOrder(db, id);
    return writeOrderChange(db, current, change(current));
  });
}

export function voidOrderById(db: TalaKitaDB, id: string, reason: string, deps: Deps = systemDeps): Promise<Order> {
  return changeOrder(db, id, (o) => voidOrder(o, reason, deps.now()));
}

export function setOrderPrintStatus(
  db: TalaKitaDB,
  id: string,
  status: PrintStatus,
  deps: Deps = systemDeps,
): Promise<Order> {
  return changeOrder(db, id, (o) => setPrintStatus(o, status, deps.now()));
}

export async function getOrderWithItems(db: TalaKitaDB, id: string): Promise<OrderWithItems | undefined> {
  return db.transaction('r', [db.orders, db.orderItems, db.beneficiaries, db.paymentGroups], async () => {
    const stored = await db.orders.get(id);
    if (!stored) return undefined;
    const [order] = await withBeneficiaries(db, [stored]);
    const items = sortItems(await db.orderItems.where('orderId').equals(id).toArray());
    const group = order!.paymentGroupId ? await db.paymentGroups.get(order!.paymentGroupId) : undefined;
    return { order: order!, items, ...(group ? { group } : {}) };
  });
}

/** Newest first. With a range, only orders on those Manila days. Includes voided orders. */
export async function listOrders(db: TalaKitaDB, range?: DayRange): Promise<Order[]> {
  return db.transaction('r', [db.orders, db.beneficiaries], async () => {
    const query = range
      ? db.orders.where('createdAt').between(dayRangeToUtc(range).startUtc, dayRangeToUtc(range).endUtc, true, false)
      : db.orders.orderBy('createdAt');
    return withBeneficiaries(db, (await query.toArray()).reverse());
  });
}

export async function listItemsForOrders(db: TalaKitaDB, orderIds: readonly string[]): Promise<OrderItem[]> {
  if (orderIds.length === 0) return [];
  return sortItems(await db.orderItems.where('orderId').anyOf([...orderIds]).toArray());
}

/** Orders in a range together with their items (reports, CSV). */
export async function listOrdersWithItems(
  db: TalaKitaDB,
  range?: DayRange,
): Promise<{ orders: Order[]; items: OrderItem[] }> {
  return db.transaction('r', [db.orders, db.orderItems, db.beneficiaries], async () => {
    const orders = await listOrders(db, range);
    return { orders, items: await listItemsForOrders(db, orders.map((o) => o.id)) };
  });
}

/** Every order on this phone, with this phone's Senior/PWD details (backup, merge). */
export async function allOrders(db: TalaKitaDB): Promise<Order[]> {
  return withBeneficiaries(db, await db.orders.toArray());
}

/** Customer suggestions from this phone's recent orders, synced ones included (F3-03). */
export async function recentCustomers(db: TalaKitaDB, now: Date, query = ''): Promise<string[]> {
  const since = new Date(now.getTime() - SUGGESTION_DAYS * 86_400_000).toISOString();
  const recent = await db.orders.where('createdAt').aboveOrEqual(since).toArray();
  return customerSuggestions(recent.map((o) => ({ ...o, beneficiaries: [] })), now, query);
}

/**
 * Every order that can count in Sold, Collected or Unpaid now for a Manila
 * day range (specs/v4 F5): created in it, paid in it, or unpaid (any date).
 */
export async function listFlowOrders(db: TalaKitaDB, range: DayRange): Promise<Order[]> {
  return db.transaction('r', [db.orders, db.beneficiaries], async () => {
    const { startUtc, endUtc } = dayRangeToUtc(range);
    const [created, paid, unpaid] = await Promise.all([
      db.orders.where('createdAt').between(startUtc, endUtc, true, false).toArray(),
      db.orders.where('paidAt').between(startUtc, endUtc, true, false).toArray(),
      db.orders.where('paymentStatus').equals('unpaid').toArray(),
    ]);
    const byId = new Map([...created, ...paid, ...unpaid].map((o) => [o.id, o]));
    return withBeneficiaries(db, [...byId.values()]);
  });
}
