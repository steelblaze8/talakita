/**
 * Pay later in the database (specs/v4 F4). Every change is checked by the
 * domain rules and written field by field with update(), never a
 * whole-object put, so two phones' changes merge per field (D47, F4-07 note).
 */
import {
  applyEdit,
  changeCustomer,
  markPaid,
  payGroup,
  type Beneficiary,
  type EditLine,
  type Order,
  type OrderItem,
  type PaymentGroup,
  type PaymentMethod,
} from '../domain/index.ts';
import { systemDeps, type Deps, type TalaKitaDB } from './db.ts';
import { changedFields, changeOrder, listItemsForOrders, loadOrder, withBeneficiaries, writeOrderChange } from './orders.ts';

/** Unpaid, non-voided orders of every business (F4-01). */
async function unpaidRows(db: TalaKitaDB) {
  return (await db.orders.where('paymentStatus').equals('unpaid').toArray()).filter((o) => !o.voided);
}

/** The number on the Unpaid tab's badge (F4-01). */
export async function unpaidCount(db: TalaKitaDB): Promise<number> {
  return (await unpaidRows(db)).length;
}

/** Every unpaid order with its items, for the Unpaid list (F4-02). */
export async function listUnpaid(db: TalaKitaDB): Promise<{ orders: Order[]; items: OrderItem[] }> {
  return db.transaction('r', [db.orders, db.orderItems, db.beneficiaries], async () => {
    const orders = await withBeneficiaries(db, await unpaidRows(db));
    return { orders, items: await listItemsForOrders(db, orders.map((o) => o.id)) };
  });
}

/** Mark paid (F4-04): paid today, with cash and change if entered, or by GCash or Maya (F10). */
export function markOrderPaid(
  db: TalaKitaDB,
  id: string,
  cashCentavos: number | undefined,
  deps: Deps = systemDeps,
  method: PaymentMethod = 'cash',
): Promise<Order> {
  return changeOrder(db, id, (o) => markPaid(o, { method, ...(cashCentavos !== undefined ? { cashCentavos } : {}), now: deps.now() }));
}

/** Pay all (F4-05, F4-12): one payment group per business; returns the groups. */
export async function payOrders(
  db: TalaKitaDB,
  orderIds: readonly string[],
  cash: number | undefined,
  deps: Deps = systemDeps,
  labels?: Readonly<Record<string, string>>,
  method: PaymentMethod = 'cash',
): Promise<PaymentGroup[]> {
  return db.transaction('rw', [db.orders, db.beneficiaries, db.paymentGroups], async () => {
    const current = await Promise.all(orderIds.map((id) => loadOrder(db, id)));
    const paid = payGroup(current, { method, ...(cash !== undefined ? { cash } : {}), now: deps.now(), newId: deps.newId, ...(labels ? { labels } : {}) });
    await db.paymentGroups.bulkAdd(paid.groups);
    for (const [i, next] of paid.orders.entries()) await writeOrderChange(db, current[i]!, next);
    return paid.groups;
  });
}

/** Change customer (F4-10). */
export function changeOrderCustomer(db: TalaKitaDB, id: string, label: string, deps: Deps = systemDeps): Promise<Order> {
  return changeOrder(db, id, (o) => changeCustomer(o, label, deps.now()));
}

/**
 * Save changes from edit mode (F4-06, F4-07): kept items updated, new ones
 * added, left-out ones soft-removed, totals recomputed. Senior/PWD details
 * are replaced in this phone's local table.
 */
export async function saveOrderEdit(
  db: TalaKitaDB,
  id: string,
  lines: readonly EditLine[],
  beneficiaries: readonly Beneficiary[],
  deps: Deps = systemDeps,
  /** The order's note (F11-05); omit to leave it. */
  note?: string,
): Promise<{ order: Order; items: OrderItem[] }> {
  return db.transaction('rw', [db.orders, db.orderItems, db.beneficiaries], async () => {
    const current = await loadOrder(db, id);
    const items = await db.orderItems.where('orderId').equals(id).toArray();
    const edit = applyEdit(current, items, lines, { now: deps.now(), newId: deps.newId, ...(note !== undefined ? { note } : {}) });
    const marked = edit.items.some((i) => !i.removed && i.discountType !== 'none');
    const details = marked ? beneficiaries.map((b) => ({ ...b })) : [];
    const next: Order = { ...edit.order, beneficiaries: details };
    if (JSON.stringify(details) !== JSON.stringify(current.beneficiaries)) {
      if (details.length) await db.beneficiaries.put({ orderId: id, beneficiaries: details });
      else await db.beneficiaries.delete(id);
      if (edit.changed.length === 0) next.updatedAt = deps.now(); // only the details changed
    }
    await writeOrderChange(db, current, next);
    const before = new Map(items.map((i) => [i.id, i]));
    for (const item of edit.changed) {
      const old = before.get(item.id);
      if (old) await db.orderItems.update(item.id, changedFields(old, item, []));
      else await db.orderItems.add(item);
    }
    return { order: next, items: edit.items };
  });
}
