import { describe, expect, it } from 'vitest';
import { buildBackup, parseBackup } from './backup.ts';
import { importChangesAnything, importSummaryText, mergeRecords, planImport, type LocalData } from './merge.ts';
import { voidOrder } from './order.ts';
import { makeItem, makeOrder, makeProduct } from './testing/fixtures.ts';
import type { Order, OrderItem, Product } from './types.ts';

/** Applies a plan the way the data layer will: put = upsert by id. */
function apply(local: LocalData, plan: ReturnType<typeof planImport>): LocalData {
  const upsert = <T extends { id: string }>(rows: readonly T[], put: readonly T[]): T[] => {
    const m = new Map(rows.map((r) => [r.id, r]));
    for (const r of put) m.set(r.id, r);
    return [...m.values()];
  };
  return {
    products: upsert(local.products, plan.products.toPut),
    orders: upsert(local.orders, plan.orders.toPut),
    orderItems: upsert(local.orderItems, plan.orderItems.toPut),
    dayCloses: upsert(local.dayCloses, plan.dayCloses.toPut),
  };
}

/** Round-trips through JSON text exactly like a real file transfer. */
function exportFrom(phone: LocalData, staffName: string): string {
  return JSON.stringify(buildBackup({ deviceId: staffName, staffName, ...phone }, '2026-04-10T10:00:00.000Z'));
}

function importInto(phone: LocalData, fileText: string): { phone: LocalData; plan: ReturnType<typeof planImport> } {
  const parsed = parseBackup(fileText);
  if (!parsed.ok) throw new Error(parsed.error);
  const plan = planImport(phone, parsed.backup);
  return { phone: apply(phone, plan), plan };
}

const emptyBackup = () => buildBackup({ deviceId: 'd', staffName: 's', products: [] }, '2026-04-10T00:00:00.000Z');

const net = (d: LocalData): number => d.orders.filter((o) => !o.voided).reduce((s, o) => s + o.netCentavos, 0);

describe('mergeRecords', () => {
  const t1 = '2026-04-10T01:00:00.000Z';
  const t2 = '2026-04-10T02:00:00.000Z';

  it('adds unknown ids', () => {
    const plan = mergeRecords([], [{ id: 'a', updatedAt: t1 }]);
    expect(plan).toMatchObject({ added: 1, updated: 0, skipped: 0 });
    expect(plan.toPut).toHaveLength(1);
  });

  it('newer updatedAt wins', () => {
    const plan = mergeRecords([{ id: 'a', updatedAt: t1, v: 'old' }], [{ id: 'a', updatedAt: t2, v: 'new' }]);
    expect(plan).toMatchObject({ added: 0, updated: 1, skipped: 0, toPut: [{ v: 'new' }] });
  });

  it('older or equal incoming is skipped (local kept)', () => {
    expect(mergeRecords([{ id: 'a', updatedAt: t2 }], [{ id: 'a', updatedAt: t1 }])).toMatchObject({
      skipped: 1,
      toPut: [],
    });
    expect(mergeRecords([{ id: 'a', updatedAt: t1 }], [{ id: 'a', updatedAt: t1 }])).toMatchObject({
      skipped: 1,
      toPut: [],
    });
  });

  it('compares instants, not strings (different ISO precision)', () => {
    const plan = mergeRecords([{ id: 'a', updatedAt: '2026-04-10T02:00:00Z' }], [{ id: 'a', updatedAt: t2 }]);
    expect(plan.skipped).toBe(1);
  });

  it('collapses duplicate ids inside one file to the newest copy', () => {
    const plan = mergeRecords(
      [],
      [
        { id: 'a', updatedAt: t2, v: 2 },
        { id: 'a', updatedAt: t1, v: 1 },
      ],
    );
    expect(plan).toMatchObject({ added: 1, toPut: [{ v: 2 }] });
  });
});

describe('two-phone merge scenarios (§5.6)', () => {
  const menu: Product[] = [makeProduct({ id: 'p-pancit' }), makeProduct({ id: 'p-tea', name: 'Iced tea' })];

  function phoneWithOrder(orderId: string, deviceId: string, netCentavos: number): LocalData {
    const order: Order = makeOrder({ id: orderId, deviceId, netCentavos, grossCentavos: netCentavos });
    const item: OrderItem = makeItem({
      id: `${orderId}-i1`,
      orderId,
      unitPriceCentavos: netCentavos,
      lineTotalCentavos: netCentavos,
    });
    return { products: menu, orders: [order], orderItems: [item], dayCloses: [] };
  }

  it('B → A: totals combine; second import of the same file changes nothing', () => {
    let a = phoneWithOrder('o-a1', 'dev-a', 12_000);
    const b = phoneWithOrder('o-b1', 'dev-b', 7000);
    const file = exportFrom(b, "Ben's phone");

    const first = importInto(a, file);
    a = first.phone;
    expect(first.plan.orders).toMatchObject({ added: 1, updated: 0, skipped: 0 });
    expect(first.plan.products).toMatchObject({ added: 0, skipped: 2 }); // same menu
    expect(net(a)).toBe(19_000);
    expect(a.orders).toHaveLength(2);
    expect(a.orderItems).toHaveLength(2);

    const second = importInto(a, file);
    expect(importChangesAnything(second.plan)).toBe(false);
    expect(second.plan.orders).toMatchObject({ added: 0, updated: 0, skipped: 1 });
    expect(second.phone).toEqual(a);
  });

  it('a void on B propagates to A on re-import', () => {
    let a = phoneWithOrder('o-a1', 'dev-a', 12_000);
    let b = phoneWithOrder('o-b1', 'dev-b', 7000);
    a = importInto(a, exportFrom(b, 'B')).phone;
    expect(net(a)).toBe(19_000);

    const voided = voidOrder(b.orders[0]!, 'Customer cancelled', '2026-04-10T11:00:00.000Z');
    b = { ...b, orders: [voided] };
    const { phone, plan } = importInto(a, exportFrom(b, 'B'));
    expect(plan.orders).toMatchObject({ added: 0, updated: 1 });
    expect(net(phone)).toBe(12_000);
    expect(phone.orders.find((o) => o.id === 'o-b1')).toMatchObject({ voided: true, voidReason: 'Customer cancelled' });
  });

  it('a stale file cannot un-void an order', () => {
    const b = phoneWithOrder('o-b1', 'dev-b', 7000);
    const staleFile = exportFrom(b, 'B');
    const a: LocalData = { ...b, orders: [voidOrder(b.orders[0]!, 'x', '2026-04-10T11:00:00.000Z')] };
    const { phone } = importInto(a, staleFile);
    expect(phone.orders[0]!.voided).toBe(true);
  });

  it('backup → restore into an empty phone gives identical data', () => {
    const original = phoneWithOrder('o-1', 'dev-a', 12_000);
    const empty: LocalData = { products: [], orders: [], orderItems: [], dayCloses: [] };
    const { phone } = importInto(empty, exportFrom(original, 'A'));
    expect(phone).toEqual(original);
  });

  it('menu sharing: newer product edits from the menu phone win', () => {
    const a: LocalData = { products: menu, orders: [], orderItems: [], dayCloses: [] };
    const renamed = { ...menu[0]!, name: 'Pancit Canton', priceCentavos: 13_000, updatedAt: '2026-04-11T00:00:00.000Z' };
    const menuFile = JSON.stringify(
      buildBackup({ deviceId: 'main', staffName: 'Main', products: [renamed, menu[1]!] }, '2026-04-11T00:00:00Z', 'menu'),
    );
    const { phone, plan } = importInto(a, menuFile);
    expect(plan.products).toMatchObject({ added: 0, updated: 1, skipped: 1 });
    expect(phone.products.find((p) => p.id === 'p-pancit')).toMatchObject({ name: 'Pancit Canton' });
  });
});

describe('importSummaryText', () => {
  const plan = (o: [number, number, number], p: [number, number] = [0, 0], rejected = 0) => ({
    orders: { toPut: [], added: o[0], updated: o[1], skipped: o[2], rejected },
    products: { toPut: [], added: p[0], updated: p[1], skipped: 0, rejected: 0 },
    orderItems: { toPut: [], added: 0, updated: 0, skipped: 0, rejected: 0 },
    dayCloses: { toPut: [], added: 0, updated: 0, skipped: 0, rejected: 0 },
    businesses: { toPut: [], added: 0, updated: 0, skipped: 0, rejected: 0 },
    paymentGroups: { toPut: [], added: 0, updated: 0, skipped: 0, rejected: 0 },
  });

  it('pluralises and only mentions products when they changed', () => {
    expect(importSummaryText(plan([1, 0, 0]))).toBe('1 new order, 0 updated, 0 skipped');
    expect(importSummaryText(plan([3, 1, 5], [2, 1]))).toBe('3 new orders, 1 updated, 5 skipped; products: 2 new, 1 updated');
  });

  it('mentions rejected edits', () => {
    expect(importSummaryText(plan([0, 0, 0], [0, 0], 2))).toBe(
      "0 new orders, 0 updated, 0 skipped; 2 not applied (saved orders can't be edited)",
    );
  });
});

describe('append-only during merge', () => {
  it('a newer copy that edits amounts is rejected, not applied', () => {
    const o = makeOrder({ id: 'o1' });
    const tampered = { ...o, netCentavos: 1, updatedAt: '2026-05-01T00:00:00.000Z' };
    const p = planImport({ products: [], orders: [o], orderItems: [], dayCloses: [] }, { ...emptyBackup(), orders: [tampered] });
    expect(p.orders).toMatchObject({ rejected: 1, updated: 0, toPut: [] });
  });

  it('a newer copy of an item that edits it is rejected', () => {
    const it1 = makeItem({ id: 'i1' });
    const changed = { ...it1, qty: 5, updatedAt: '2026-05-01T00:00:00.000Z' };
    const p = planImport({ products: [], orders: [], orderItems: [it1], dayCloses: [] }, { ...emptyBackup(), orderItems: [changed] });
    expect(p.orderItems).toMatchObject({ rejected: 1 });
  });

  it('[F4-07][F4-08] edits to an unpaid order and its items merge in; the same edits to a paid order are rejected', () => {
    const later = '2026-05-01T00:00:00.000Z';
    const { paidAt: _p, ...rest } = makeOrder({ id: 'o1' });
    const open: Order = { ...rest, paymentStatus: 'unpaid', customerLabel: 'Ate Joy' };
    const item = makeItem({ id: 'i1', orderId: 'o1' });
    const edited = { order: { ...open, netCentavos: 24_000, grossCentavos: 24_000, updatedAt: later }, item: { ...item, qty: 2, lineTotalCentavos: 24_000, updatedAt: later } };
    const file = { ...emptyBackup(), orders: [edited.order], orderItems: [edited.item] };
    const unpaidHere = planImport({ products: [], orders: [open], orderItems: [item], dayCloses: [] }, file);
    expect([unpaidHere.orders.updated, unpaidHere.orderItems.updated]).toEqual([1, 1]);
    const paid = { ...open, paymentStatus: 'paid' as const, paidAt: rest.createdAt };
    const paidHere = planImport({ products: [], orders: [paid], orderItems: [item], dayCloses: [] }, file);
    expect([paidHere.orders.rejected, paidHere.orderItems.rejected]).toEqual([1, 1]);
  });
});
