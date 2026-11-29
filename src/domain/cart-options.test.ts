/** Cart, order and report behaviour for products with options (HANDOFF_v2 §2). */
import { describe, expect, it } from 'vitest';
import {
  EMPTY_CART,
  addConfiguredToCart,
  addCustomItem,
  addProductToCart,
  cartLines,
  cartTotals,
  entryName,
  isCart,
  lastAddedEntry,
  markEntry,
  repeatLast,
  setProductQty,
  setQty,
  type Cart,
} from './cart.ts';
import { CSV_BOM, salesCsv } from './csv.ts';
import { OptionError } from './options.ts';
import { createOrder, voidOrder } from './order.ts';
import { editProduct } from './product.ts';
import { salesByOption, seniorPwdLog } from './reports.ts';
import { buildSlip } from './slip.ts';
import { makeItem, makeMilktea, makeOrder, makeProduct } from './testing/fixtures.ts';

const keys = () => {
  let n = 0;
  return () => `k${++n}`;
};
const milktea = makeMilktea();
const pancit = makeProduct({ id: 'p-pancit', name: 'Pancit', priceCentavos: 12_000 });
const okinawa700 = { 'g-flavor': ['o-okinawa'], 'g-size': ['o-700'] };
const okinawa700Pearls = { ...okinawa700, 'g-add': ['o-pearls'] };
const winter500 = { 'g-flavor': ['o-winter'], 'g-size': ['o-500'] };

const rows = (c: Cart) => c.entries.map((e) => `${entryName(e)}×${e.qty}:${e.discountType}:${e.unitPriceCentavos}`);

describe('adding products with options', () => {
  it('builds a line with snapshot, display name and option price', () => {
    const c = addConfiguredToCart(EMPTY_CART, milktea, okinawa700Pearls, 1, keys());
    expect(c.entries).toEqual([
      {
        key: 'k1',
        productId: 'p-milktea',
        productName: 'Milktea',
        displayName: 'Milktea – Okinawa, 700ml, Pearls',
        unitPriceCentavos: 11_900,
        qty: 1,
        discountType: 'none',
        selectedOptions: [
          { groupName: 'Flavor', optionName: 'Okinawa', priceDeltaCentavos: 0 },
          { groupName: 'Size', optionName: '700ml', priceDeltaCentavos: 2000 },
          { groupName: 'Add-ons', optionName: 'Pearls', priceDeltaCentavos: 1000 },
        ],
        optionIds: ['o-700', 'o-okinawa', 'o-pearls'],
      },
    ]);
    expect(c.lastKey).toBe('k1');
  });

  it('same options merge (qty increments); different options make separate lines', () => {
    const k = keys();
    let c = addConfiguredToCart(EMPTY_CART, milktea, okinawa700, 1, k);
    c = addConfiguredToCart(c, milktea, winter500, 1, k);
    // Same choice listed in a different group order still merges.
    c = addConfiguredToCart(c, milktea, { 'g-size': ['o-700'], 'g-flavor': ['o-okinawa'] }, 2, k);
    expect(rows(c)).toEqual(['Milktea – Okinawa, 700ml×3:none:10900', 'Milktea – Wintermelon, 500ml×1:none:8900']);
    expect(c.lastKey).toBe('k1');
  });

  it('an option line never merges with the simple version of a product', () => {
    const k = keys();
    const simple = makeProduct({ id: 'p-milktea', name: 'Milktea', priceCentavos: 8900 });
    let c = addProductToCart(EMPTY_CART, simple, 1, k);
    c = addConfiguredToCart(c, milktea, winter500, 1, k);
    expect(c.entries).toHaveLength(2);
  });

  it('refuses an invalid selection with the reason', () => {
    expect(() => addConfiguredToCart(EMPTY_CART, milktea, { 'g-size': ['o-500'] }, 1, keys())).toThrow(OptionError);
    expect(() => addConfiguredToCart(EMPTY_CART, milktea, { ...okinawa700, 'g-add': ['o-pudding'] }, 1, keys())).toThrow(
      /Pudding is not available/,
    );
  });

  it('a simple product through addConfiguredToCart behaves exactly as before', () => {
    const a = addConfiguredToCart(EMPTY_CART, pancit, {}, 2, keys());
    const b = addProductToCart(EMPTY_CART, pancit, 2, keys());
    expect(a).toEqual(b);
    expect(a.entries[0]).not.toHaveProperty('displayName');
  });

  it('qty 0 adds nothing', () => {
    expect(addConfiguredToCart(EMPTY_CART, milktea, okinawa700, 0, keys())).toBe(EMPTY_CART);
  });

  it('setProductQty (simple long-press) ignores option lines of the same product', () => {
    const k = keys();
    const c = addConfiguredToCart(EMPTY_CART, milktea, okinawa700, 2, k);
    const next = setProductQty(c, milktea, 5, k);
    expect(rows(next)).toEqual(['Milktea – Okinawa, 700ml×2:none:10900', 'Milktea×5:none:8900']);
  });
});

describe('Repeat last', () => {
  it('adds one more of the most recently added line, even after merging', () => {
    const k = keys();
    let c = addConfiguredToCart(EMPTY_CART, milktea, okinawa700, 1, k);
    c = addProductToCart(c, pancit, 1, k);
    c = addConfiguredToCart(c, milktea, okinawa700, 1, k); // merges into k1 → last = k1
    expect(lastAddedEntry(c)?.key).toBe('k1');
    c = repeatLast(c, k);
    expect(rows(c)).toEqual(['Milktea – Okinawa, 700ml×3:none:10900', 'Pancit×1:none:12000']);
  });

  it('repeats a marked line as an unmarked unit', () => {
    const k = keys();
    let c = addConfiguredToCart(EMPTY_CART, milktea, okinawa700, 1, k);
    c = markEntry(c, 'k1', 'senior', k);
    c = { ...c, lastKey: 'k1' };
    c = repeatLast(c, k);
    expect(rows(c)).toEqual(['Milktea – Okinawa, 700ml×1:senior:10900', 'Milktea – Okinawa, 700ml×1:none:10900']);
  });

  it('repeats custom items too, and falls back to the last entry', () => {
    const k = keys();
    let c = addCustomItem(EMPTY_CART, { name: 'Extra rice', priceCentavos: 1500, qty: 1 }, k);
    c = repeatLast({ entries: c.entries }, k);
    expect(rows(c)).toEqual(['Extra rice×2:none:1500']);
  });

  it('does nothing on an empty cart; removing the last line forgets it', () => {
    expect(repeatLast(EMPTY_CART, keys())).toBe(EMPTY_CART);
    expect(lastAddedEntry(EMPTY_CART)).toBeUndefined();
    const k = keys();
    let c = addProductToCart(EMPTY_CART, pancit, 1, k);
    c = addConfiguredToCart(c, milktea, okinawa700, 1, k);
    c = setQty(c, 'k2', 0);
    expect(c.lastKey).toBeUndefined();
    expect(lastAddedEntry(c)?.key).toBe('k1');
  });
});

describe('Senior/PWD on option lines (§2.1) and the worked example (§2.8)', () => {
  it('Milktea 8900 + 700ml 2000 + Pearls 1000, qty 2, senior → unit 11900, line 23800, discount 4760, net 19040', () => {
    const k = keys();
    let c = addConfiguredToCart(EMPTY_CART, milktea, okinawa700Pearls, 2, k);
    // Both units belong to seniors: mark one (splits), then the other.
    c = markEntry(c, 'k1', 'senior', k);
    c = markEntry(c, 'k1', 'senior', k);
    const totals = cartTotals(c);
    expect(totals.grossCentavos).toBe(23_800);
    expect(totals.discountCentavos).toBe(4760);
    expect(totals.netCentavos).toBe(19_040);

    // As a single senior line of qty 2:
    const line = { ...cartLines(c)[0]!, qty: 2 };
    const one = createOrder(
      { lines: [line], deviceId: 'd', staffName: 'S' },
      { now: '2026-04-10T02:00:00.000Z', newId: keys() },
    );
    expect(one.items[0]).toMatchObject({
      unitPriceCentavos: 11_900,
      lineTotalCentavos: 23_800,
      discountCentavos: 4760,
      displayName: 'Milktea – Okinawa, 700ml, Pearls',
    });
    expect(one.order.netCentavos).toBe(19_040);
  });

  it('marking keeps the options on the split-off unit', () => {
    const k = keys();
    let c = addConfiguredToCart(EMPTY_CART, milktea, okinawa700, 3, k);
    c = markEntry(c, 'k1', 'pwd', k);
    expect(rows(c)).toEqual(['Milktea – Okinawa, 700ml×2:none:10900', 'Milktea – Okinawa, 700ml×1:pwd:10900']);
    c = markEntry(c, 'k2', 'none', k); // merges back
    expect(rows(c)).toEqual(['Milktea – Okinawa, 700ml×3:none:10900']);
  });
});

describe('saved snapshots (§2.1)', () => {
  it('editing an option price later never changes a saved order item', () => {
    const c = addConfiguredToCart(EMPTY_CART, milktea, okinawa700, 1, keys());
    const { items } = createOrder(
      { lines: cartLines(c), deviceId: 'd', staffName: 'S' },
      { now: '2026-04-10T02:00:00.000Z', newId: keys() },
    );
    const repriced = editProduct(
      milktea,
      {
        optionGroups: milktea.optionGroups.map((g) => ({
          ...g,
          options: g.options.map((o) => (o.id === 'o-700' ? { ...o, name: 'Large', priceDeltaCentavos: 3000 } : o)),
        })),
      },
      '2026-05-01T00:00:00.000Z',
    );
    expect(repriced.optionGroups.find((g) => g.id === 'g-size')!.options[1]).toMatchObject({ priceDeltaCentavos: 3000 });
    expect(items[0]).toMatchObject({
      unitPriceCentavos: 10_900,
      displayName: 'Milktea – Okinawa, 700ml',
      selectedOptions: [
        { groupName: 'Flavor', optionName: 'Okinawa', priceDeltaCentavos: 0 },
        { groupName: 'Size', optionName: '700ml', priceDeltaCentavos: 2000 },
      ],
    });
  });

  it('the saved snapshot is a copy, not shared with the cart', () => {
    const c = addConfiguredToCart(EMPTY_CART, milktea, okinawa700, 1, keys());
    const { items } = createOrder(
      { lines: cartLines(c), deviceId: 'd', staffName: 'S' },
      { now: '2026-04-10T02:00:00.000Z', newId: keys() },
    );
    expect(items[0]!.selectedOptions[0]).not.toBe(c.entries[0]!.selectedOptions![0]);
  });

  it('simple lines save displayName = productName and no options', () => {
    const { items } = createOrder(
      { lines: cartLines(addProductToCart(EMPTY_CART, pancit, 1, keys())), deviceId: 'd', staffName: 'S' },
      { now: '2026-04-10T02:00:00.000Z', newId: keys() },
    );
    expect(items[0]).toMatchObject({ displayName: 'Pancit', selectedOptions: [] });
  });

  it('slip and Senior/PWD log show the display name', () => {
    const order = makeOrder({ id: 'o1', grossCentavos: 10_900, discountCentavos: 2180, netCentavos: 8720 });
    const item = makeItem({
      orderId: 'o1',
      productName: 'Milktea',
      displayName: 'Milktea – Okinawa, 700ml',
      unitPriceCentavos: 10_900,
      lineTotalCentavos: 10_900,
      discountType: 'senior',
      discountCentavos: 2180,
    });
    expect(buildSlip(order, [item], 'Shop').lines[0]!.name).toBe('Milktea – Okinawa, 700ml');
    const log = seniorPwdLog([order], [item], { fromKey: '2026-04-10', toKey: '2026-04-10' });
    expect(log[0]!.items).toEqual(['Milktea – Okinawa, 700ml ×1']);
  });

  it('restored carts with option fields pass isCart; bad option fields fail', () => {
    const c = addConfiguredToCart(EMPTY_CART, milktea, okinawa700, 1, keys());
    expect(isCart(JSON.parse(JSON.stringify(c)))).toBe(true);
    expect(isCart({ entries: [{ ...c.entries[0], optionIds: 'x' }] })).toBe(false);
    expect(isCart({ entries: [{ ...c.entries[0], optionIds: [1] }] })).toBe(false);
    expect(isCart({ entries: [{ ...c.entries[0], selectedOptions: 'x' }] })).toBe(false);
    expect(isCart({ entries: [{ ...c.entries[0], displayName: 5 }] })).toBe(false);
  });
});

describe('Sales by option (§2.7) and the Sales CSV options column', () => {
  const day = { fromKey: '2026-04-10', toKey: '2026-04-10' };
  const opt = (groupName: string, optionName: string, priceDeltaCentavos = 0) => ({
    groupName,
    optionName,
    priceDeltaCentavos,
  });
  const o1 = makeOrder({ id: 'o1', createdAt: '2026-04-10T04:00:00.000Z' });
  const o2 = makeOrder({ id: 'o2', createdAt: '2026-04-10T05:00:00.000Z' });
  const voided = voidOrder(makeOrder({ id: 'o3', createdAt: '2026-04-10T06:00:00.000Z' }), 'wrong', '2026-04-10T06:05:00Z');
  const otherDay = makeOrder({ id: 'o4', createdAt: '2026-04-11T04:00:00.000Z' });
  const items = [
    makeItem({
      orderId: 'o1',
      qty: 2,
      lineTotalCentavos: 21_800,
      unitPriceCentavos: 10_900,
      selectedOptions: [opt('Flavor', 'Okinawa'), opt('Size', '700ml', 2000)],
    }),
    makeItem({
      orderId: 'o2',
      qty: 1,
      lineTotalCentavos: 10_900,
      unitPriceCentavos: 10_900,
      discountType: 'senior',
      discountCentavos: 2180,
      selectedOptions: [opt('Flavor', 'Okinawa'), opt('Size', '700ml', 2000)],
    }),
    makeItem({ orderId: 'o2', qty: 1, lineTotalCentavos: 8900, selectedOptions: [opt('Flavor', 'Wintermelon')] }),
    makeItem({ orderId: 'o2' }), // simple item: not in the report
    makeItem({ orderId: 'o3', qty: 5, lineTotalCentavos: 50_000, selectedOptions: [opt('Flavor', 'Okinawa')] }),
    makeItem({ orderId: 'o4', qty: 9, lineTotalCentavos: 90_000, selectedOptions: [opt('Flavor', 'Okinawa')] }),
  ];

  it('sums qty and net per group → option; excludes voided orders and other days', () => {
    expect(salesByOption([o1, o2, voided, otherDay], items, day)).toEqual([
      { groupName: 'Flavor', optionName: 'Okinawa', qty: 3, netCentavos: 21_800 + 10_900 - 2180 },
      { groupName: 'Flavor', optionName: 'Wintermelon', qty: 1, netCentavos: 8900 },
      { groupName: 'Size', optionName: '700ml', qty: 3, netCentavos: 21_800 + 10_900 - 2180 },
    ]);
  });

  it('is empty when nothing with options sold', () => {
    expect(salesByOption([o1], [makeItem({ orderId: 'o1' })], day)).toEqual([]);
  });

  it('the options column lists "Group: Option" pairs and is quoted when needed', () => {
    const order = makeOrder({ id: 'o1', createdAt: '2026-04-10T04:00:00.000Z' });
    const csv = salesCsv(
      [order],
      [
        makeItem({ orderId: 'o1', selectedOptions: [opt('Size', '700ml'), opt('Flavor', 'Okinawa')] }),
        makeItem({ orderId: 'o1', selectedOptions: [opt('Sugar', '50%, less "sweet"')] }),
      ],
      day,
    );
    const lines = csv.replace(CSV_BOM, '').trimEnd().split('\r\n');
    expect(lines[1]).toContain(',Pancit,Size: 700ml; Flavor: Okinawa,120.00,');
    expect(lines[2]).toContain(',Pancit,"Sugar: 50%, less ""sweet""",120.00,');
  });
});
