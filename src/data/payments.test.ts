/** Pay later in the database (specs/v4 F4): paying, paying together, renaming, editing, the unpaid list. */
import { describe, expect, it } from 'vitest';
import type { CartLine } from '../domain/index.ts';
import { getOrderWithItems, recordSale, voidOrderById } from './orders.ts';
import { changeOrderCustomer, listUnpaid, markOrderPaid, payOrders, saveOrderEdit, unpaidCount } from './payments.ts';
import { onboardedDb, testDeps } from './testing/setup.ts';

const tapa: CartLine = { productName: 'Beef Tapa', unitPriceCentavos: 10_900, qty: 1, discountType: 'none' };
const okinawa: CartLine = { productName: 'Okinawa', unitPriceCentavos: 6900, qty: 1, discountType: 'none' };

async function setup() {
  const deps = testDeps();
  const db = await onboardedDb(deps);
  const later = (lines: CartLine[], customerLabel: string, businessId = 'grumpys') =>
    recordSale(db, { lines, businessId, payLater: true, customerLabel }, deps);
  return { deps, db, later };
}

describe('the unpaid list', () => {
  it('[F4-01][F4-09] counts and lists unpaid, non-voided orders of every business, with their items', async () => {
    const { db, deps, later } = await setup();
    const a = await later([tapa], 'Ate Joy');
    await later([okinawa], 'Kuya Ben', 'stall');
    const c = await later([okinawa], 'Zed');
    await recordSale(db, { lines: [tapa] }, deps);
    await voidOrderById(db, c.order.id, "Customer didn't pay", deps);
    expect(await unpaidCount(db)).toBe(2);
    const list = await listUnpaid(db);
    expect(list.orders.map((o) => o.customerLabel).sort()).toEqual(['Ate Joy', 'Kuya Ben']);
    expect(list.items.filter((i) => i.orderId === a.order.id).map((i) => i.productName)).toEqual(['Beef Tapa']);
  });
});

describe('paying', () => {
  it('[F4-04] mark paid stores paid today, with cash and change, and writes only the changed fields', async () => {
    const { db, deps, later } = await setup();
    const { order } = await later([tapa], 'Kuya Ben');
    deps.advance(86_400_000);
    const paid = await markOrderPaid(db, order.id, 20_000, deps);
    expect(paid).toMatchObject({ paymentStatus: 'paid', cashReceivedCentavos: 20_000, changeCentavos: 9100, createdAt: order.createdAt });
    expect(paid.paidAt! > order.createdAt).toBe(true);
    expect(await db.orders.get(order.id)).toMatchObject({ paymentStatus: 'paid', paidAt: paid.paidAt });
    expect(await unpaidCount(db)).toBe(0);
    await expect(markOrderPaid(db, order.id, undefined, deps)).rejects.toThrow('already paid');
  });

  it('[F4-05][F4-12] pay all: one payment group per business, cash on the group, every order paid', async () => {
    const { db, deps, later } = await setup();
    const g1 = await later([okinawa], 'Ate Joy');
    const g2 = await later([okinawa], 'Ate Joy');
    const s1 = await later([tapa], 'Ate Joy', 'stall');
    const groups = await payOrders(db, [g1.order.id, g2.order.id, s1.order.id], 30_000, deps);
    expect(groups.map((g) => [g.businessId, g.totalCentavos, g.orderIds.length])).toEqual([['grumpys', 13_800, 2], ['stall', 10_900, 1]]);
    expect(await db.paymentGroups.count()).toBe(2);
    const stored = await db.orders.bulkGet([g1.order.id, g2.order.id, s1.order.id]);
    expect(stored.every((o) => o?.paymentStatus === 'paid' && o.paymentGroupId)).toBe(true);
    expect((await getOrderWithItems(db, g1.order.id))?.group).toMatchObject({ businessId: 'grumpys', cashReceivedCentavos: 13_800 });
    expect((await getOrderWithItems(db, s1.order.id))?.group).toMatchObject({ cashReceivedCentavos: 16_200, changeCentavos: 5300 });
  });
});

describe('changing an unpaid order', () => {
  it('[F4-10] change customer renames it; [F4-08] a paid order refuses', async () => {
    const { db, deps, later } = await setup();
    const { order } = await later([tapa], 'Ate Joyy');
    expect(await changeOrderCustomer(db, order.id, 'Ate Joy', deps)).toMatchObject({ customerLabel: 'Ate Joy' });
    await markOrderPaid(db, order.id, undefined, deps);
    await expect(changeOrderCustomer(db, order.id, 'X', deps)).rejects.toThrow('Paid orders');
  });

  it('[F4-06][F4-07] save changes: kept, added and soft-removed items; totals; Senior/PWD details stay local', async () => {
    const { db, deps, later } = await setup();
    const { order, items } = await later([okinawa, tapa], 'Ate Joy');
    const [oki] = items;
    const senior = [{ type: 'senior' as const, name: 'Lola' }];
    const saved = await saveOrderEdit(
      db,
      order.id,
      [{ ...okinawa, discountType: 'senior', itemId: oki!.id }, { ...tapa, qty: 2 }],
      senior,
      deps,
    );
    expect(saved.order).toMatchObject({ grossCentavos: 6900 + 21_800, discountCentavos: 1380, paymentStatus: 'unpaid', createdAt: order.createdAt });
    const after = await getOrderWithItems(db, order.id);
    expect(after?.items.map((i) => [i.productName, i.qty, i.removed ?? false])).toEqual([
      ['Okinawa', 1, false],
      ['Beef Tapa', 1, true],
      ['Beef Tapa', 2, false],
    ]);
    expect(after?.order.beneficiaries).toEqual(senior);
    expect(await db.orders.get(order.id)).not.toHaveProperty('beneficiaries');
    await saveOrderEdit(db, order.id, [{ ...okinawa, itemId: oki!.id }, { ...tapa, qty: 2, itemId: after!.items[2]!.id }], [], deps);
    expect(await db.beneficiaries.get(order.id)).toBeUndefined();
    await expect(saveOrderEdit(db, order.id, [], [], deps)).rejects.toThrow('Void the order instead');
  });
});
