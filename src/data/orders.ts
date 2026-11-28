/**
 * Orders repository. Append-only (HANDOFF §4): the only writes are adding a
 * new order, voiding, and changing printStatus. There is no delete.
 */
import {
  OrderError,
  createOrder,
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
import { SETTINGS_KEY, systemDeps, type Deps, type TalaKitaDB } from './db.ts';

export interface Sale {
  lines: readonly CartLine[];
  beneficiaries?: readonly Beneficiary[];
  cashReceivedCentavos?: number;
}

export interface OrderWithItems {
  order: Order;
  items: OrderItem[];
}

/** Saves a sale as a new order. Device and staff come from this phone's settings. */
export async function recordSale(db: TalaKitaDB, sale: Sale, deps: Deps = systemDeps): Promise<OrderWithItems> {
  return db.transaction('rw', [db.orders, db.orderItems, db.settings], async () => {
    const settings = await db.settings.get(SETTINGS_KEY);
    if (!settings) throw new OrderError('finish setup before recording sales');
    const { order, items } = createOrder(
      {
        ...sale,
        deviceId: settings.deviceId,
        staffName: settings.staffName,
      },
      { now: deps.now(), newId: deps.newId },
    );
    await db.orders.add(order); // add() fails on an existing id: never overwrites
    await db.orderItems.bulkAdd(items);
    return { order, items };
  });
}

async function changeOrder(
  db: TalaKitaDB,
  id: string,
  change: (order: Order) => Order,
): Promise<Order> {
  return db.transaction('rw', db.orders, async () => {
    const current = await db.orders.get(id);
    if (!current) throw new OrderError('order not found');
    const next = change(current);
    if (next === current) return current;
    if (!isAllowedOrderChange(current, next)) throw new OrderError('saved orders cannot be edited');
    await db.orders.put(next);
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
  const order = await db.orders.get(id);
  if (!order) return undefined;
  return { order, items: sortItems(await db.orderItems.where('orderId').equals(id).toArray()) };
}

/** Newest first. With a range, only orders on those Manila days. Includes voided orders. */
export async function listOrders(db: TalaKitaDB, range?: DayRange): Promise<Order[]> {
  const query = range
    ? db.orders.where('createdAt').between(dayRangeToUtc(range).startUtc, dayRangeToUtc(range).endUtc, true, false)
    : db.orders.orderBy('createdAt');
  return (await query.toArray()).reverse();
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
  return db.transaction('r', [db.orders, db.orderItems], async () => {
    const orders = await listOrders(db, range);
    return { orders, items: await listItemsForOrders(db, orders.map((o) => o.id)) };
  });
}
