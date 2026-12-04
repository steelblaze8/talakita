import { describe, expect, it } from 'vitest';
import { SENIOR_PWD_RATE } from './constants.ts';
import { SCHEMA_VERSION } from './schema.ts';
import {
  OrderError,
  computeChange,
  computeOrder,
  createOrder,
  isAllowedItemChange,
  isAllowedOrderChange,
  setPrintStatus,
  voidOrder,
  type CartLine,
} from './order.ts';
import { makeItem, makeOrder } from './testing/fixtures.ts';

const line = (name: string, unit: number, qty: number, discountType: CartLine['discountType'] = 'none'): CartLine => ({
  productName: name,
  unitPriceCentavos: unit,
  qty,
  discountType,
});

describe('computeOrder — Senior/PWD worked examples (HANDOFF §5.2)', () => {
  it('rate constant is 20%', () => {
    expect(SENIOR_PWD_RATE).toBe(0.2);
  });

  it('A: Pancit ₱120 ×1 (senior) + Iced tea ₱35 ×2', () => {
    const r = computeOrder([line('Pancit', 12_000, 1, 'senior'), line('Iced tea', 3500, 2)]);
    expect(r).toMatchObject({ grossCentavos: 19_000, discountCentavos: 2400, netCentavos: 16_600 });
    expect(r.lines.map((l) => l.discountCentavos)).toEqual([2400, 0]);
  });

  it('B: Lomi ₱10.03 ×1 (pwd) rounds 200.6 → 201', () => {
    const r = computeOrder([line('Lomi', 1003, 1, 'pwd')]);
    expect(r).toMatchObject({ grossCentavos: 1003, discountCentavos: 201, netCentavos: 802 });
  });

  it('C: no marked items → no discount, net = gross', () => {
    const r = computeOrder([line('Pancit', 12_000, 3), line('Iced tea', 3500, 1)]);
    expect(r).toMatchObject({ grossCentavos: 39_500, discountCentavos: 0, netCentavos: 39_500 });
  });

  it('D: two seniors, each marks own meal ₱95 and ₱85', () => {
    const r = computeOrder([line('Meal A', 9500, 1, 'senior'), line('Meal B', 8500, 1, 'senior')]);
    expect(r).toMatchObject({ grossCentavos: 18_000, discountCentavos: 3600, netCentavos: 14_400 });
  });
});

describe('computeOrder — rounding and validation', () => {
  it('rounds per line, not on the order total', () => {
    // Each line: 1003 × 20% = 200.6 → 201. Per-line = 402; on the total (2006) it would be 401.
    const r = computeOrder([line('Lomi', 1003, 1, 'pwd'), line('Lomi', 1003, 1, 'senior')]);
    expect(r.discountCentavos).toBe(402);
  });

  it('discounts the whole line total (unit × qty)', () => {
    const r = computeOrder([line('Lomi', 1003, 3, 'senior')]); // 3009 × 0.2 = 601.8 → 602
    expect(r.lines[0]).toMatchObject({ lineTotalCentavos: 3009, discountCentavos: 602 });
  });

  it('an empty cart totals zero', () => {
    expect(computeOrder([])).toMatchObject({ grossCentavos: 0, discountCentavos: 0, netCentavos: 0 });
  });

  it('allows free (₱0) items', () => {
    expect(computeOrder([line('Sauce', 0, 1, 'senior')]).netCentavos).toBe(0);
  });

  it.each([
    ['blank name', line('  ', 100, 1)],
    ['negative price', line('X', -100, 1)],
    ['fractional price', line('X', 100.5, 1)],
    ['zero qty', line('X', 100, 0)],
    ['fractional qty', line('X', 100, 1.5)],
  ])('rejects %s', (_label, bad) => {
    expect(() => computeOrder([bad])).toThrow();
  });

  it('names the offending line', () => {
    expect(() => computeOrder([line('ok', 100, 1), line('', 100, 1)])).toThrow(/line 2/);
  });
});

describe('computeChange (§5.3)', () => {
  it('returns change when cash covers the amount due', () => {
    expect(computeChange(20_000, 16_600)).toEqual({ ok: true, changeCentavos: 3400 });
    expect(computeChange(16_600, 16_600)).toEqual({ ok: true, changeCentavos: 0 });
  });

  it('returns an error state when cash < net', () => {
    expect(computeChange(10_000, 16_600)).toEqual({ ok: false, shortByCentavos: 6600 });
  });

  it('rejects non-integer amounts', () => {
    expect(() => computeChange(100.5, 100)).toThrow();
  });
});

describe('createOrder', () => {
  const ids = () => {
    let n = 0;
    return () => `id-${++n}`;
  };
  const now = '2026-04-10T02:00:00.000Z';
  const base = { deviceId: 'dev-a', staffName: "Ana's phone" };

  it('builds an order and snapshot items with shared timestamps', () => {
    const { order, items } = createOrder(
      { ...base, lines: [{ ...line('Pancit', 12_000, 1, 'senior'), productId: 'p1' }, line('Custom', 3500, 2)] },
      { now, newId: ids() },
    );
    expect(order).toEqual({
      id: 'id-1',
      businessId: 'stall', // until the business switcher (T3)
      paymentStatus: 'paid', // until pay-later (T7)
      paidAt: now,
      deviceId: 'dev-a',
      staffName: "Ana's phone",
      createdAt: now,
      updatedAt: now,
      grossCentavos: 19_000,
      discountCentavos: 2400,
      netCentavos: 16_600,
      beneficiaries: [],
      voided: false,
      printStatus: 'none',
      schemaVersion: SCHEMA_VERSION,
    });
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({ id: 'id-2', orderId: 'id-1', productId: 'p1', discountCentavos: 2400 });
    expect(items[1]).not.toHaveProperty('productId'); // custom item
    expect(items[1]).toMatchObject({ productName: 'Custom', lineTotalCentavos: 7000, createdAt: now });
  });

  it('keeps cash received when it covers the total', () => {
    const { order } = createOrder(
      { ...base, lines: [line('Pancit', 12_000, 1)], cashReceivedCentavos: 20_000 },
      { now, newId: ids() },
    );
    expect(order.cashReceivedCentavos).toBe(20_000);
  });

  it('refuses to save when cash received is short', () => {
    expect(() =>
      createOrder({ ...base, lines: [line('Pancit', 12_000, 1)], cashReceivedCentavos: 100 }, { now, newId: ids() }),
    ).toThrow(OrderError);
  });

  it('refuses an empty order', () => {
    expect(() => createOrder({ ...base, lines: [] }, { now, newId: ids() })).toThrow(OrderError);
  });

  it('trims beneficiary fields and drops blanks (never required)', () => {
    const { order } = createOrder(
      {
        ...base,
        lines: [line('Pancit', 12_000, 1, 'senior')],
        beneficiaries: [{ type: 'senior', name: '  Lola Nena ', idNumber: '   ' }, { type: 'pwd' }],
      },
      { now, newId: ids() },
    );
    expect(order.beneficiaries).toEqual([{ type: 'senior', name: 'Lola Nena' }, { type: 'pwd' }]);
  });
});

describe('append-only changes', () => {
  const later = '2026-04-10T05:00:00.000Z';

  it('void sets reason, voidedAt and bumps updatedAt', () => {
    const o = makeOrder();
    const v = voidOrder(o, '  Wrong item ', later);
    expect(v).toMatchObject({ voided: true, voidReason: 'Wrong item', voidedAt: later, updatedAt: later });
    expect(v.grossCentavos).toBe(o.grossCentavos);
    expect(o.voided).toBe(false); // input not mutated
  });

  it('void requires a reason', () => {
    expect(() => voidOrder(makeOrder(), '   ', later)).toThrow(/reason/);
  });

  it('cannot void twice', () => {
    const v = voidOrder(makeOrder(), 'dup', later);
    expect(() => voidOrder(v, 'again', later)).toThrow(/already/);
  });

  describe('isAllowedOrderChange', () => {
    const o = makeOrder({ beneficiaries: [{ type: 'senior', name: 'Lola' }] });
    const v = voidOrder(o, 'x', later);

    it('allows void and print status changes', () => {
      expect(isAllowedOrderChange(o, v)).toBe(true);
      expect(isAllowedOrderChange(o, setPrintStatus(o, 'printed', later))).toBe(true);
      expect(isAllowedOrderChange(v, setPrintStatus(v, 'printed', later))).toBe(true);
      expect(isAllowedOrderChange(o, { ...o, updatedAt: later })).toBe(true);
    });

    it('ignores key order and missing optional fields', () => {
      const reordered = Object.fromEntries(Object.entries(o).reverse()) as typeof o;
      expect(isAllowedOrderChange(o, reordered)).toBe(true);
    });

    it.each([
      ['amounts', { netCentavos: 1 }],
      ['staff', { staffName: 'someone else' }],
      ['created time', { createdAt: later }],
      ['beneficiaries', { beneficiaries: [{ type: 'pwd' as const }] }],
      ['cash received', { cashReceivedCentavos: 50_000 }],
    ])('rejects changing %s', (_l, patch) => {
      expect(isAllowedOrderChange(o, { ...o, ...patch })).toBe(false);
    });

    it('rejects a different id, un-voiding, rewriting a void, and voids without reason', () => {
      expect(isAllowedOrderChange(o, { ...o, id: 'other' })).toBe(false);
      expect(isAllowedOrderChange(v, { ...v, voided: false })).toBe(false);
      expect(isAllowedOrderChange(v, { ...v, voidReason: 'changed' })).toBe(false);
      expect(isAllowedOrderChange(o, { ...o, voided: true, voidedAt: later })).toBe(false);
      expect(isAllowedOrderChange(o, { ...o, voided: true, voidReason: 'x' })).toBe(false);
    });
  });

  it('order items never change except updatedAt', () => {
    const it1 = makeItem();
    expect(isAllowedItemChange(it1, { ...it1, updatedAt: later })).toBe(true);
    expect(isAllowedItemChange(it1, { ...it1, qty: 2 })).toBe(false);
  });

  it('print status change bumps updatedAt; same status is a no-op', () => {
    const o = makeOrder();
    expect(setPrintStatus(o, 'queued', later)).toMatchObject({ printStatus: 'queued', updatedAt: later });
    expect(setPrintStatus(o, 'none', later)).toBe(o);
  });
});
