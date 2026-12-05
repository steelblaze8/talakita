import { describe, expect, it } from 'vitest';
import { OrderError, SCHEMA_VERSION, type CartLine } from '../domain/index.ts';
import {
  getOrderWithItems,
  listItemsForOrders,
  listOrders,
  listOrdersWithItems,
  recentCustomers,
  recordSale,
  setOrderPrintStatus,
  voidOrderById,
} from './orders.ts';
import { freshDb, onboardedDb, testDeps } from './testing/setup.ts';

const pancitSenior: CartLine = { productId: 'p1', productName: 'Pancit', unitPriceCentavos: 12_000, qty: 1, discountType: 'senior' };
const teaTwo: CartLine = { productName: 'Iced tea', unitPriceCentavos: 3500, qty: 2, discountType: 'none' };

describe('recordSale', () => {
  it('saves the order and its item snapshots with this phone’s device and staff', async () => {
    const deps = testDeps();
    const db = await onboardedDb(deps);
    const { order, items } = await recordSale(db, { lines: [pancitSenior, teaTwo], cashReceivedCentavos: 20_000 }, deps);
    expect(order).toMatchObject({
      deviceId: 'id-1',
      staffName: "Ana's phone",
      grossCentavos: 19_000,
      discountCentavos: 2400,
      netCentavos: 16_600,
      cashReceivedCentavos: 20_000,
      voided: false,
      printStatus: 'none',
      schemaVersion: SCHEMA_VERSION,
    });
    expect(await getOrderWithItems(db, order.id)).toEqual({ order, items });
    expect(items.map((i) => i.productName)).toEqual(['Pancit', 'Iced tea']);
  });

  it('keeps Senior/PWD details out of the order row, in the local table; voiding keeps them', async () => {
    const deps = testDeps();
    const db = await onboardedDb(deps);
    const lola = [{ type: 'senior' as const, name: 'Lola', idNumber: 'SC-1' }];
    const { order } = await recordSale(db, { lines: [pancitSenior], beneficiaries: lola }, deps);
    expect(order.beneficiaries).toEqual(lola);
    expect(await db.orders.get(order.id)).not.toHaveProperty('beneficiaries');
    expect(await db.beneficiaries.get(order.id)).toEqual({ orderId: order.id, beneficiaries: lola });

    const plain = await recordSale(db, { lines: [teaTwo] }, deps);
    expect(await db.beneficiaries.get(plain.order.id)).toBeUndefined();

    const voided = await voidOrderById(db, order.id, 'wrong item', deps);
    expect(voided.beneficiaries).toEqual(lola);
    expect(await db.orders.get(order.id)).not.toHaveProperty('beneficiaries');
    expect((await getOrderWithItems(db, order.id))?.order).toEqual(voided);
  });

  it('a void changes only the void fields of the stored row (update, not a whole-row put)', async () => {
    const deps = testDeps();
    const db = await onboardedDb(deps);
    const { order } = await recordSale(db, { lines: [teaTwo] }, deps);
    const seen: object[] = [];
    db.orders.hook('updating', (mods) => {
      seen.push(mods);
    });
    await voidOrderById(db, order.id, 'test', deps);
    expect(seen).toHaveLength(1);
    expect(Object.keys(seen[0]!).sort()).toEqual(['updatedAt', 'voidReason', 'voided', 'voidedAt']);
  });

  it('items come back in the order they were rung up, whatever their ids', async () => {
    const deps = testDeps();
    const db = await onboardedDb(deps);
    const ids = ['zz', 'mm', 'aa'][Symbol.iterator]();
    const lines: CartLine[] = ['First', 'Second', 'Third'].map((n) => ({ ...teaTwo, productName: n }));
    const { order } = await recordSale(db, { lines }, { now: deps.now, newId: () => ids.next().value ?? crypto.randomUUID() });
    expect((await getOrderWithItems(db, order.id))?.items.map((i) => i.productName)).toEqual(['First', 'Second', 'Third']);
    expect((await listItemsForOrders(db, [order.id])).map((i) => i.lineNo)).toEqual([0, 1, 2]);
  });

  it('refuses before onboarding', async () => {
    await expect(recordSale(freshDb(), { lines: [teaTwo] })).rejects.toThrow(/finish setup/);
  });

  it('is atomic: an invalid sale writes nothing', async () => {
    const deps = testDeps();
    const db = await onboardedDb(deps);
    await expect(recordSale(db, { lines: [teaTwo, { ...teaTwo, qty: 0 }] }, deps)).rejects.toThrow();
    await expect(recordSale(db, { lines: [teaTwo], cashReceivedCentavos: 100 }, deps)).rejects.toThrow(OrderError);
    expect(await db.orders.count()).toBe(0);
    expect(await db.orderItems.count()).toBe(0);
  });

  it('never overwrites an existing order id', async () => {
    const deps = testDeps();
    const db = await onboardedDb(deps);
    const { order } = await recordSale(db, { lines: [teaTwo] }, deps);
    const sameIds = { ...deps, newId: () => order.id };
    await expect(recordSale(db, { lines: [pancitSenior] }, sameIds)).rejects.toThrow();
    expect((await db.orders.get(order.id))?.grossCentavos).toBe(7000);
  });
});

describe('void and print status (the only allowed changes)', () => {
  it('voids with a reason; the order stays in history', async () => {
    const deps = testDeps();
    const db = await onboardedDb(deps);
    const { order } = await recordSale(db, { lines: [teaTwo] }, deps);
    const voided = await voidOrderById(db, order.id, 'Wrong item', deps);
    expect(voided).toMatchObject({ voided: true, voidReason: 'Wrong item', grossCentavos: 7000 });
    expect(voided.updatedAt > order.updatedAt).toBe(true);
    expect(await listOrders(db)).toEqual([voided]);
  });

  it('requires a reason, refuses double voids and unknown ids', async () => {
    const deps = testDeps();
    const db = await onboardedDb(deps);
    const { order } = await recordSale(db, { lines: [teaTwo] }, deps);
    await expect(voidOrderById(db, order.id, ' ', deps)).rejects.toThrow(/reason/);
    await voidOrderById(db, order.id, 'x', deps);
    await expect(voidOrderById(db, order.id, 'y', deps)).rejects.toThrow(/already/);
    await expect(voidOrderById(db, 'nope', 'x', deps)).rejects.toThrow(/not found/);
  });

  it('updates print status; same status is a no-op', async () => {
    const deps = testDeps();
    const db = await onboardedDb(deps);
    const { order } = await recordSale(db, { lines: [teaTwo] }, deps);
    const queued = await setOrderPrintStatus(db, order.id, 'queued', deps);
    expect(queued.printStatus).toBe('queued');
    expect(await setOrderPrintStatus(db, order.id, 'queued', deps)).toEqual(queued);
  });
});

describe('listing', () => {
  async function dbWithOrdersAt(...isoTimes: string[]) {
    const db = await onboardedDb(testDeps());
    for (const t of isoTimes) {
      await recordSale(db, { lines: [teaTwo] }, { now: () => t, newId: () => crypto.randomUUID() });
    }
    return db;
  }

  it('lists newest first', async () => {
    const db = await dbWithOrdersAt('2026-04-10T01:00:00.000Z', '2026-04-10T03:00:00.000Z', '2026-04-10T02:00:00.000Z');
    expect((await listOrders(db)).map((o) => o.createdAt)).toEqual([
      '2026-04-10T03:00:00.000Z',
      '2026-04-10T02:00:00.000Z',
      '2026-04-10T01:00:00.000Z',
    ]);
  });

  it('filters by Manila day, including the 16:00Z midnight boundary', async () => {
    const db = await dbWithOrdersAt(
      '2026-03-31T15:59:59.000Z', // Mar 31, 23:59 Manila
      '2026-03-31T16:00:00.000Z', // Apr 1, 00:00 Manila
      '2026-04-01T15:59:59.999Z', // Apr 1, 23:59 Manila
      '2026-04-01T16:00:00.000Z', // Apr 2, 00:00 Manila
    );
    const apr1 = await listOrders(db, { fromKey: '2026-04-01', toKey: '2026-04-01' });
    expect(apr1.map((o) => o.createdAt)).toEqual(['2026-04-01T15:59:59.999Z', '2026-03-31T16:00:00.000Z']);
    const q2 = await listOrders(db, { fromKey: '2026-04-01', toKey: '2026-06-30' });
    expect(q2).toHaveLength(3);
  });

  it('returns orders with their items for a range', async () => {
    const db = await dbWithOrdersAt('2026-04-10T01:00:00.000Z', '2026-05-10T01:00:00.000Z');
    const { orders, items } = await listOrdersWithItems(db, { fromKey: '2026-04-01', toKey: '2026-04-30' });
    expect(orders).toHaveLength(1);
    expect(items).toHaveLength(1);
    expect(items[0]!.orderId).toBe(orders[0]!.id);
    expect(await listItemsForOrders(db, [])).toEqual([]);
    expect((await listOrdersWithItems(db)).orders).toHaveLength(2);
  });

  it('unknown order id gives undefined', async () => {
    expect(await getOrderWithItems(freshDb(), 'nope')).toBeUndefined();
  });
});

describe('pay later and customers (specs/v4 F3)', () => {
  it('[F3-06] a pay-later sale is stored unpaid for its customer; [F3-03] suggestions come from recent orders', async () => {
    const deps = testDeps();
    const db = await onboardedDb(deps);
    const { order } = await recordSale(db, { lines: [teaTwo], businessId: 'grumpys', payLater: true, customerLabel: 'Ate Joy' }, deps);
    expect(await db.orders.get(order.id)).toMatchObject({ paymentStatus: 'unpaid', customerLabel: 'Ate Joy', businessId: 'grumpys' });
    await recordSale(db, { lines: [teaTwo], customerLabel: 'Table 2' }, deps);
    expect(await recentCustomers(db, new Date('2026-04-10T05:00:00.000Z'), 'a')).toEqual(['Table 2', 'Ate Joy']);
    await expect(recordSale(db, { lines: [teaTwo], payLater: true }, deps)).rejects.toThrow('Who will pay later?');
  });
});

describe('orders for Sold / Collected / Unpaid (specs/v4 F5)', () => {
  it('[F5-01] created in the period, paid in it, or still unpaid; nothing else', async () => {
    const { listFlowOrders } = await import('./orders.ts');
    const { markOrderPaid } = await import('./payments.ts');
    const deps = testDeps('2026-04-09T02:00:00.000Z'); // Apr 9, 10 AM Manila
    const db = await onboardedDb(deps);
    const old = await recordSale(db, { lines: [teaTwo] }, deps); // paid Apr 9: not in Apr 10
    const owedOld = await recordSale(db, { lines: [teaTwo], payLater: true, customerLabel: 'Ate Joy' }, deps);
    const paidLater = await recordSale(db, { lines: [teaTwo], payLater: true, customerLabel: 'Kuya Ben' }, deps);
    deps.advance(86_400_000); // Apr 10
    await markOrderPaid(db, paidLater.order.id, undefined, deps);
    const today = await recordSale(db, { lines: [teaTwo] }, deps);
    const ids = (await listFlowOrders(db, { fromKey: '2026-04-10', toKey: '2026-04-10' })).map((o) => o.id).sort();
    expect(ids).toEqual([owedOld.order.id, paidLater.order.id, today.order.id].sort());
    expect(ids).not.toContain(old.order.id);
  });
});
