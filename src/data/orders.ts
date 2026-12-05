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
  type PrintStatus,
} from '../domain/index.ts';
import { DEVICE_KEY, systemDeps, type Deps, type OrderBeneficiaries, type StoredOrder, type TalaKitaDB } from './db.ts';

export interface Sale {
  lines: readonly CartLine[];
  /** The business the sale belongs to (F1-06); default the stall (pre-v4 behaviour). */
  businessId?: string;
  beneficiaries?: readonly Beneficiary[];
  cashReceivedCentavos?: number;
  /** "Ate Joy" (F3-02); required with payLater. */
  customerLabel?: string;
  /** Save unpaid (F3-06). */
  payLater?: boolean;
}

export interface OrderWithItems {
  order: Order;
  items: OrderItem[];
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

/** The fields a void or print-status change may touch (the rest never change after save). */
const CHANGEABLE = ['voided', 'voidReason', 'voidedAt', 'printStatus', 'updatedAt'] as const;

async function changeOrder(db: TalaKitaDB, id: string, change: (order: Order) => Order): Promise<Order> {
  return db.transaction('rw', [db.orders, db.beneficiaries], async () => {
    const stored = await db.orders.get(id);
    if (!stored) throw new OrderError('order not found');
    const [current] = await withBeneficiaries(db, [stored]);
    const next = change(current!);
    if (next === current) return current;
    if (!isAllowedOrderChange(current!, next)) throw new OrderError('saved orders cannot be edited');
    // update(), not put(): with cloud sync a whole-object put would race other
    // phones' changes, while update() merges per field (DECISIONS D47).
    const fields: Partial<StoredOrder> = {};
    for (const k of CHANGEABLE) if (next[k] !== current![k]) Object.assign(fields, { [k]: next[k] });
    await db.orders.update(id, fields);
    return next;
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
  return db.transaction('r', [db.orders, db.orderItems, db.beneficiaries], async () => {
    const stored = await db.orders.get(id);
    if (!stored) return undefined;
    const [order] = await withBeneficiaries(db, [stored]);
    return { order: order!, items: sortItems(await db.orderItems.where('orderId').equals(id).toArray()) };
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
