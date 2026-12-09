import { describe, expect, it } from 'vitest';
import {
  BACKUP_MIGRATIONS,
  backupFilename,
  buildBackup,
  checkOrderTotals,
  isDayClose,
  isOptionGroup,
  isOrder,
  isOrderItem,
  isProduct,
  isSettings,
  migrateBackup,
  parseBackup,
  slugify,
  type BackupMigration,
} from './backup.ts';
import { SCHEMA_VERSION } from './schema.ts';
import { makeDayClose, makeItem, makeOrder, makeProduct } from './testing/fixtures.ts';
import type { Settings } from './types.ts';

const settings: Settings = {
  businessName: "Aling Nena's Carinderia",
  staffName: "Ana's phone",
  deviceId: 'dev-a',
  taxRegime: 'percentage3',
  taxBase: 'gross',
  menuOwner: true,
  onboardingDone: true,
};

const full = () =>
  buildBackup(
    {
      deviceId: 'dev-a',
      staffName: "Ana's phone",
      products: [makeProduct()],
      orders: [
        makeOrder({
          id: 'o-full',
          grossCentavos: 12_000,
          discountCentavos: 2400,
          netCentavos: 9600,
          beneficiaries: [{ type: 'senior', name: 'Lola', idNumber: 'SC-123' }],
        }),
      ],
      orderItems: [makeItem({ orderId: 'o-full', discountType: 'senior', discountCentavos: 2400 })],
      settings,
    },
    '2026-04-10T10:00:00.000Z',
  );

describe('buildBackup', () => {
  it('has the §7.2 envelope and includes beneficiaries', () => {
    const b = full();
    expect(b).toMatchObject({
      app: 'TalaKita',
      kind: 'backup',
      schemaVersion: SCHEMA_VERSION,
      exportedAt: '2026-04-10T10:00:00.000Z',
      deviceId: 'dev-a',
      staffName: "Ana's phone",
      settings,
    });
    expect(b.orders[0]!.beneficiaries[0]).toEqual({ type: 'senior', name: 'Lola', idNumber: 'SC-123' });
  });

  it('a menu file carries products only', () => {
    const m = buildBackup(
      { deviceId: 'd', staffName: 's', products: [makeProduct()], orders: [makeOrder()], settings },
      '2026-04-10T10:00:00Z',
      'menu',
    );
    expect(m).toMatchObject({ kind: 'menu', orders: [], orderItems: [] });
    expect(m).not.toHaveProperty('settings');
  });

  it('tolerates missing orders/items', () => {
    expect(buildBackup({ deviceId: 'd', staffName: 's', products: [] }, 'x')).toMatchObject({
      orders: [],
      orderItems: [],
    });
  });
});

describe('filenames', () => {
  it('talakita-backup-<staff>-<YYYYMMDD-HHmm>.json in Manila time', () => {
    expect(backupFilename("Ana's phone", '2026-11-28T15:34:00Z')).toBe('talakita-backup-anas-phone-20261128-2334.json');
    expect(backupFilename('Main', '2026-11-28T15:34:00Z', 'menu')).toBe('talakita-menu-main-20261128-2334.json');
  });

  it('slugify strips accents and falls back when empty', () => {
    expect(slugify('Niño’s  Phone!')).toBe('ninos-phone');
    expect(slugify('***')).toBe('phone');
  });
});

describe('parseBackup', () => {
  it('round-trips a full backup', () => {
    const b = full();
    expect(parseBackup(JSON.stringify(b))).toEqual({ ok: true, backup: b });
  });

  it('treats a missing kind as a full backup and missing lists as empty', () => {
    const r = parseBackup(JSON.stringify({ app: 'TalaKita', schemaVersion: 1 }));
    expect(r).toMatchObject({ ok: true, backup: { kind: 'backup', products: [], orders: [], exportedAt: '' } });
  });

  it.each([
    ['not JSON', '{oops', /not valid JSON/],
    ['another app', JSON.stringify({ app: 'Other', schemaVersion: 1 }), /not a TalaKita backup/],
    ['an array', '[]', /not a TalaKita backup/],
    ['missing version', JSON.stringify({ app: 'TalaKita' }), /unknown format/],
    ['version 0', JSON.stringify({ app: 'TalaKita', schemaVersion: 0 }), /unknown format/],
    ['newer version', JSON.stringify({ app: 'TalaKita', schemaVersion: SCHEMA_VERSION + 1 }), /Update TalaKita first/],
    ['bad kind', JSON.stringify({ app: 'TalaKita', schemaVersion: 1, kind: 'x' }), /Unknown backup kind/],
    ['list not array', JSON.stringify({ app: 'TalaKita', schemaVersion: 1, orders: {} }), /"orders" must be a list/],
    [
      'damaged order',
      JSON.stringify({ app: 'TalaKita', schemaVersion: 1, orders: [{ ...makeOrder(), grossCentavos: 1.5 }] }),
      /orders #1 is not valid/,
    ],
    [
      'damaged settings',
      JSON.stringify({ app: 'TalaKita', schemaVersion: 1, settings: { ...settings, taxBase: 'x' } }),
      /settings are not valid/,
    ],
  ])('rejects %s', (_label, text, message) => {
    const r = parseBackup(text);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(message);
  });

  it('migrates an older backup forward (simulated v2 app reading a v1 file)', () => {
    // No real migrations exist yet; prove the runner with an injected one.
    const v1 = { app: 'TalaKita', schemaVersion: 1, products: [{ ...makeProduct(), category: undefined }] };
    const addCategory: BackupMigration = (raw) => ({
      ...raw,
      products: (raw.products as object[]).map((p) => ({ ...p, category: 'Uncategorized' })),
    });
    const migrated = migrateBackup(v1, 2, { 1: addCategory });
    expect(migrated.schemaVersion).toBe(2);
    expect((migrated.products as { category: string }[])[0]!.category).toBe('Uncategorized');
  });

  it('reports a missing migration step instead of importing half-upgraded data', () => {
    const r = parseBackup(JSON.stringify({ app: 'TalaKita', schemaVersion: 1 }), SCHEMA_VERSION + 1);
    expect(r).toEqual({ ok: false, error: expect.stringMatching(/no migration from schema version 5/) });
  });

  it('real v1 file → v4: numbers each order’s items, adds option/close defaults, then validates', () => {
    const item = (id: string, orderId: string) => {
      const { lineNo: _l, selectedOptions: _s, displayName: _d, ...v1 } = makeItem({ id, orderId });
      return v1;
    };
    const { optionGroups: _o, needsPriceReview: _n, ...v1Product } = makeProduct({ id: 'p1' });
    const v1 = {
      app: 'TalaKita',
      schemaVersion: 1,
      products: [v1Product],
      orders: [
        makeOrder({ id: 'o1', schemaVersion: 1, grossCentavos: 24_000, netCentavos: 24_000 }),
        makeOrder({ id: 'o2', schemaVersion: 1, grossCentavos: 12_000, netCentavos: 12_000 }),
      ],
      orderItems: [item('z', 'o1'), item('c', 'o2'), item('a', 'o1')],
    };
    const r = parseBackup(JSON.stringify(v1));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.backup.schemaVersion).toBe(SCHEMA_VERSION);
    expect(r.backup.orderItems.map((i) => [i.id, i.lineNo, i.displayName, i.selectedOptions])).toEqual([
      ['z', 1, 'Pancit', []],
      ['c', 0, 'Pancit', []],
      ['a', 0, 'Pancit', []],
    ]);
    expect(r.backup.products[0]).toMatchObject({ optionGroups: [], needsPriceReview: false });
    expect(r.backup.dayCloses).toEqual([]);
  });

  it('real v2 file → v4: products become simple, items get displayName = productName', () => {
    const { selectedOptions: _s, displayName: _d, ...v2Item } = makeItem({ orderId: 'o1', productName: 'Iced tea' });
    const { optionGroups: _o, needsPriceReview: _n, ...v2Product } = makeProduct();
    const v2 = {
      app: 'TalaKita',
      schemaVersion: 2,
      products: [v2Product],
      orders: [makeOrder({ id: 'o1', schemaVersion: 2, grossCentavos: 12_000, netCentavos: 12_000 })],
      orderItems: [v2Item],
    };
    const r = parseBackup(JSON.stringify(v2));
    expect(r).toMatchObject({
      ok: true,
      backup: {
        schemaVersion: SCHEMA_VERSION,
        products: [{ optionGroups: [], needsPriceReview: false }],
        orderItems: [{ displayName: 'Iced tea', selectedOptions: [] }],
        dayCloses: [],
      },
    });
  });

  it('real v3 file → v4: nothing changes but the version; settings and Senior/PWD details stay in the file', () => {
    const v3 = { ...full(), schemaVersion: 3 };
    const r = parseBackup(JSON.stringify(v3));
    // The v4 → v5 step drops each product's old single price (design §3.1); nothing else changes.
    const products = v3.products.map((p) => {
      const { priceCentavos: _p, ...rest } = p as typeof p & { priceCentavos?: number };
      return rest;
    });
    expect(r).toEqual({ ok: true, backup: { ...v3, products, schemaVersion: SCHEMA_VERSION } });
    expect(r.ok && r.backup.orders[0]!.beneficiaries).toEqual([{ type: 'senior', name: 'Lola', idNumber: 'SC-123' }]);
  });

  it('the v2 → v3 step keeps values that are already there', () => {
    const migrated = BACKUP_MIGRATIONS[2]!({
      products: [{ id: 'p', optionGroups: [{ x: 1 }], needsPriceReview: true }, 'junk'],
      orderItems: [{ id: 'i', productName: 'A', displayName: 'A – Large', selectedOptions: [{ y: 1 }] }, { id: 'j' }],
      dayCloses: [{ id: 'c' }],
    });
    expect(migrated).toEqual({
      products: [{ id: 'p', optionGroups: [{ x: 1 }], needsPriceReview: true }, 'junk'],
      orderItems: [
        { id: 'i', productName: 'A', displayName: 'A – Large', selectedOptions: [{ y: 1 }] },
        { id: 'j', displayName: '', selectedOptions: [] },
      ],
      dayCloses: [{ id: 'c' }],
    });
    expect(BACKUP_MIGRATIONS[2]!({ products: 'x' })).toEqual({ products: 'x', orderItems: undefined, dayCloses: [] });
  });

  it('round-trips a v4 backup with option groups, option snapshots and day closes', () => {
    const milktea = makeProduct({
      id: 'p-mt',
      name: 'Milktea',
      priceCentavos: 8900,
      templateKey: 'milktea/milktea',
      needsPriceReview: true,
      optionGroups: [
        {
          id: 'g-size',
          name: 'Size',
          required: true,
          multi: false,
          sortOrder: 0,
          options: [
            { id: 'o-500', name: '500ml', priceDeltaCentavos: 0, isDefault: true, active: true },
            { id: 'o-700', name: '700ml', priceDeltaCentavos: 2000, active: true },
          ],
        },
        {
          id: 'g-add',
          name: 'Add-ons',
          required: false,
          multi: true,
          sortOrder: 1,
          options: [{ id: 'o-pearl', name: 'Pearls', priceDeltaCentavos: 1000, active: false }],
        },
      ],
    });
    const item = makeItem({
      orderId: 'o-mt',
      productId: 'p-mt',
      productName: 'Milktea',
      displayName: 'Milktea – 700ml, Pearls',
      unitPriceCentavos: 11_900,
      qty: 2,
      lineTotalCentavos: 23_800,
      discountType: 'senior',
      discountCentavos: 4760,
      selectedOptions: [
        { groupName: 'Size', optionName: '700ml', priceDeltaCentavos: 2000 },
        { groupName: 'Add-ons', optionName: 'Pearls', priceDeltaCentavos: 1000 },
      ],
    });
    const order = makeOrder({ id: 'o-mt', grossCentavos: 23_800, discountCentavos: 4760, netCentavos: 19_040 });
    const close = makeDayClose({ denominations: { '1000': 3, '500': 1, coins: 22_000 }, note: 'short', supersedesId: 'c0' });
    const b = buildBackup(
      { deviceId: 'd', staffName: 'S', products: [milktea], orders: [order], orderItems: [item], dayCloses: [close] },
      '2026-04-10T10:00:00.000Z',
    );
    expect(b.schemaVersion).toBe(SCHEMA_VERSION);
    expect(parseBackup(JSON.stringify(b))).toEqual({ ok: true, backup: b });
  });

  it('menu files carry option groups but never day closes', () => {
    const p = makeProduct({
      optionGroups: [{ id: 'g', name: 'Size', required: true, multi: false, sortOrder: 0, options: [] }],
    });
    const menu = buildBackup({ deviceId: 'd', staffName: 'S', products: [p], dayCloses: [makeDayClose()] }, 'now', 'menu');
    expect(menu.products[0]!.optionGroups).toHaveLength(1);
    expect(menu.dayCloses).toEqual([]);
  });

  it('a v2 file with an item missing lineNo is damaged', () => {
    const { lineNo: _drop, ...noLine } = makeItem();
    const r = parseBackup(JSON.stringify({ app: 'TalaKita', schemaVersion: 2, orderItems: [noLine] }));
    expect(r).toMatchObject({ ok: false, error: expect.stringMatching(/orderItems #1/) });
  });

  it('a damaged day close is reported', () => {
    const bad = { ...makeDayClose(), varianceCentavos: 0 };
    const r = parseBackup(JSON.stringify({ app: 'TalaKita', schemaVersion: 3, dayCloses: [bad] }));
    expect(r).toEqual({ ok: false, error: 'Backup is damaged: dayCloses #1 is not valid.' });
  });
});

describe('schema v3 guards', () => {
  const group = { id: 'g', name: 'Size', required: true, multi: false, sortOrder: 0, options: [] };
  const option = { id: 'o', name: '700ml', priceDeltaCentavos: 2000, active: true };

  it('accept valid v3 records', () => {
    expect(isOptionGroup({ ...group, options: [option, { ...option, id: 'o2', isDefault: true }] })).toBe(true);
    expect(isDayClose(makeDayClose())).toBe(true);
    expect(isDayClose(makeDayClose({ denominations: { '20': 0, coins: 550 }, note: '', supersedesId: 'x' }))).toBe(true);
  });

  it.each([
    ['option negative delta', () => isOptionGroup({ ...group, options: [{ ...option, priceDeltaCentavos: -1 }] })],
    ['option fractional delta', () => isOptionGroup({ ...group, options: [{ ...option, priceDeltaCentavos: 1.5 }] })],
    ['option no id', () => isOptionGroup({ ...group, options: [{ ...option, id: '' }] })],
    ['option bad isDefault', () => isOptionGroup({ ...group, options: [{ ...option, isDefault: 'yes' }] })],
    ['option no active', () => isOptionGroup({ ...group, options: [{ ...option, active: undefined }] })],
    ['group bad multi', () => isOptionGroup({ ...group, multi: 'no' })],
    ['group no id', () => isOptionGroup({ ...group, id: '' })],
    ['group options not list', () => isOptionGroup({ ...group, options: {} })],
    ['product no optionGroups', () => isProduct({ ...makeProduct(), optionGroups: undefined })],
    ['product bad group', () => isProduct({ ...makeProduct(), optionGroups: [{ ...group, required: 1 }] })],
    ['product no needsPriceReview', () => isProduct({ ...makeProduct(), needsPriceReview: undefined })],
    ['product bad templateKey', () => isProduct({ ...makeProduct(), templateKey: 5 })],
    ['item no displayName', () => isOrderItem({ ...makeItem(), displayName: undefined })],
    ['item no selectedOptions', () => isOrderItem({ ...makeItem(), selectedOptions: undefined })],
    [
      'item bad selected option',
      () => isOrderItem({ ...makeItem(), selectedOptions: [{ groupName: 'Size', optionName: 'L', priceDeltaCentavos: -5 }] }),
    ],
    ['close bad date', () => isDayClose(makeDayClose({ businessDate: '2026-4-1' }))],
    ['close expected ≠ start + sales', () => isDayClose({ ...makeDayClose(), expectedCashCentavos: 1 })],
    ['close variance ≠ counted − expected', () => isDayClose({ ...makeDayClose(), varianceCentavos: 1 })],
    ['close negative counted', () => isDayClose(makeDayClose({ countedCashCentavos: -1 }))],
    ['close negative starting cash', () => isDayClose(makeDayClose({ startingCashCentavos: -1 }))],
    ['close bad denominations', () => isDayClose(makeDayClose({ denominations: { '1000': -1 } }))],
    ['close denominations not object', () => isDayClose({ ...makeDayClose(), denominations: [1] })],
    ['close bad note', () => isDayClose({ ...makeDayClose(), note: 5 })],
  ])('reject %s', (_l, check) => {
    expect(check()).toBe(false);
  });
});

describe('checkOrderTotals (imported numbers must agree)', () => {
  const order = makeOrder({ id: 'o1', grossCentavos: 24_000, discountCentavos: 2400, netCentavos: 21_600 });
  const items = [
    makeItem({ orderId: 'o1', qty: 1 }),
    makeItem({ orderId: 'o1', lineNo: 1, discountType: 'pwd', discountCentavos: 2400 }),
  ];

  it('accepts consistent orders, voided ones and an empty file', () => {
    expect(checkOrderTotals([order], items)).toBeNull();
    expect(checkOrderTotals([{ ...order, voided: true, voidReason: 'x' }], items)).toBeNull();
    expect(checkOrderTotals([], [])).toBeNull();
  });

  it.each([
    ['net ≠ gross − discount', [{ ...order, netCentavos: 1 }], items, /orders #1 net is not gross minus discount/],
    ['gross ≠ items', [{ ...order, grossCentavos: 30_000, netCentavos: 27_600 }], items, /orders #1 totals don't match/],
    ['order with no items', [order], [], /orders #1 totals don't match/],
    ['line ≠ price × qty', [order], [{ ...items[0]!, qty: 2 }, items[1]!], /orderItems #1 total is not price × quantity/],
    ['negative price', [order], [{ ...items[0]!, unitPriceCentavos: -1 }], /orderItems #1 has a negative amount/],
    ['discount > line', [order], [{ ...items[0]!, discountCentavos: 99_999 }], /orderItems #1 discount is more/],
    ['orphan item', [order], [...items, makeItem({ orderId: 'nope' })], /orderItems #3 belongs to an order that isn't/],
  ])('rejects %s', (_label, orders, its, message) => {
    expect(checkOrderTotals(orders, its)).toMatch(message);
  });

  it('parseBackup reports it as a damaged backup', () => {
    const b = { ...full(), orders: [{ ...full().orders[0]!, netCentavos: 5 }] };
    expect(parseBackup(JSON.stringify(b))).toEqual({
      ok: false,
      error: 'Backup is damaged: orders #1 net is not gross minus discount.',
    });
  });
});

describe('record guards', () => {
  it('accept valid records', () => {
    expect(isProduct(makeProduct())).toBe(true);
    expect(isOrder(makeOrder({ cashReceivedCentavos: 500, voided: true, voidReason: 'x', voidedAt: '2026-01-01T00:00:00Z' }))).toBe(true);
    expect(isOrderItem(makeItem({ productId: 'p1' }))).toBe(true);
    expect(isSettings(settings)).toBe(true);
  });

  it.each([
    ['product negative price', () => isProduct({ ...makeProduct(), perBusiness: { stall: { available: true, priceCentavos: -1 } } })],
    ['product empty id', () => isProduct({ ...makeProduct(), id: '' })],
    ['product bad date', () => isProduct({ ...makeProduct(), updatedAt: 'yesterday' })],
    ['order bad beneficiary', () => isOrder({ ...makeOrder(), beneficiaries: [{ type: 'kid' }] })],
    ['order bad print status', () => isOrder({ ...makeOrder(), printStatus: 'maybe' })],
    ['order fractional cash', () => isOrder({ ...makeOrder(), cashReceivedCentavos: 1.5 })],
    ['item qty 0', () => isOrderItem({ ...makeItem(), qty: 0 })],
    ['item bad discount type', () => isOrderItem({ ...makeItem(), discountType: 'vip' })],
    ['settings null', () => isSettings(null)],
  ])('reject %s', (_label, check) => {
    expect(check()).toBe(false);
  });
});

describe('[F6-04] backup schema v5 (v4 Grumpy’s refactor; E9 used v4)', () => {
  const v4Order = () => {
    const { businessId: _b, paymentStatus: _s, paidAt: _p, ...o } = makeOrder({ id: 'o-old', createdAt: '2026-11-30T03:00:00.000Z', netCentavos: 13_000, grossCentavos: 13_000 });
    return o;
  };
  const v4Item = () => makeItem({ orderId: 'o-old', unitPriceCentavos: 13_000, lineTotalCentavos: 13_000 });
  const v4Product = () => {
    const { perBusiness: _pb, ...p } = makeProduct({ id: 'p-old', priceCentavos: 13_000 });
    return p;
  };
  const v4Close = () => {
    const { businessId: _b, ...c } = makeDayClose({ id: 'c-old' });
    return c;
  };

  it('[F6-04][F6-02][F6-03] a v4 file imports with the migration rules: stall prices, paid stall orders, stall closes (worked example 7)', () => {
    const v4 = { app: 'TalaKita', kind: 'backup', schemaVersion: 4, products: [v4Product()], orders: [v4Order()], orderItems: [v4Item()], dayCloses: [v4Close()] };
    const r = parseBackup(JSON.stringify(v4));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.backup.schemaVersion).toBe(SCHEMA_VERSION);
    expect(r.backup.products[0]).toMatchObject({ perBusiness: { stall: { available: true, priceCentavos: 13_000 } } });
    expect(r.backup.products[0]!.perBusiness).not.toHaveProperty('grumpys');
    expect(r.backup.orders[0]).toMatchObject({ businessId: 'stall', paymentStatus: 'paid', paidAt: '2026-11-30T03:00:00.000Z' });
    expect(r.backup.orders[0]).not.toHaveProperty('customerLabel');
    expect(r.backup.dayCloses[0]).toMatchObject({ businessId: 'stall' });
    expect(r.backup).toMatchObject({ businesses: [], paymentGroups: [] });
  });

  it('[F6-04] v1, v2 and v3 files still import, all the way to v5', () => {
    for (const schemaVersion of [1, 2, 3]) {
      const order = v4Order();
      const { selectedOptions: _s, displayName: _d, lineNo: _l, ...oldItem } = v4Item();
      const { optionGroups: _o, needsPriceReview: _n, ...oldProduct } = v4Product();
      const file = {
        app: 'TalaKita',
        schemaVersion,
        products: [schemaVersion >= 3 ? v4Product() : oldProduct],
        orders: [order],
        orderItems: [schemaVersion >= 3 ? v4Item() : schemaVersion === 2 ? { ...oldItem, lineNo: 0 } : oldItem],
      };
      const r = parseBackup(JSON.stringify(file));
      expect(r, `v${schemaVersion}`).toMatchObject({ ok: true, backup: { schemaVersion: SCHEMA_VERSION } });
      if (r.ok) expect(r.backup.orders[0]).toMatchObject({ businessId: 'stall', paymentStatus: 'paid' });
    }
  });

  it('[F6-04] a v5 backup round-trips businesses, per-business prices, payment fields, soft-removed items and payment groups', () => {
    const business = { id: 'grumpys', label: "Grumpy's", fullName: "Grumpy's All Day Breakfast", color: '#B45309', sortOrder: 1, categories: ['Breakfast'], createdAt: NOW5, updatedAt: NOW5 };
    const product = makeProduct({ id: 'p1', icon: '🥩', perBusiness: { grumpys: { available: true, priceCentavos: 10_900 }, stall: { available: false, priceCentavos: 12_000 } }, priceCentavos: 10_900 });
    const unpaid = makeOrder({ id: 'o1', businessId: 'grumpys', paymentStatus: 'unpaid', customerLabel: 'Ate Joy', grossCentavos: 10_900, netCentavos: 10_900 });
    delete (unpaid as Partial<typeof unpaid>).paidAt;
    const groupPaid = makeOrder({ id: 'o2', businessId: 'grumpys', paymentGroupId: 'g1', paidAt: NOW5, grossCentavos: 6900, netCentavos: 6900 });
    const items = [
      makeItem({ id: 'i1', orderId: 'o1', unitPriceCentavos: 10_900, lineTotalCentavos: 10_900 }),
      makeItem({ id: 'i1b', orderId: 'o1', unitPriceCentavos: 6900, lineTotalCentavos: 6900, removed: true }), // doesn't count
      makeItem({ id: 'i2', orderId: 'o2', unitPriceCentavos: 6900, lineTotalCentavos: 6900 }),
    ];
    const group = { id: 'g1', businessId: 'grumpys', orderIds: ['o2'], totalCentavos: 6900, cashReceivedCentavos: 10_000, changeCentavos: 3100, paidAt: NOW5, createdAt: NOW5, updatedAt: NOW5 };
    const b = buildBackup({ deviceId: 'd', staffName: 'S', products: [product], orders: [unpaid, groupPaid], orderItems: items, businesses: [business], paymentGroups: [group] }, NOW5);
    expect(b).toMatchObject({ schemaVersion: SCHEMA_VERSION, businesses: [business], paymentGroups: [group] });
    expect(parseBackup(JSON.stringify(b))).toEqual({ ok: true, backup: b });
  });

  it('[F8-20] a business’s slip logo travels in the backup', () => {
    const slipLogo = { width: 8, height: 3, data: btoa('ÿÿ') };
    const business = { id: 'grumpys', label: "Grumpy's", fullName: "Grumpy's All Day Breakfast", color: '#B45309', sortOrder: 1, categories: [], slipLogo, createdAt: NOW5, updatedAt: NOW5 };
    const b = buildBackup({ deviceId: 'd', staffName: 'S', products: [], orders: [], orderItems: [], businesses: [business], paymentGroups: [] }, NOW5);
    expect(parseBackup(JSON.stringify(b))).toMatchObject({ ok: true, backup: { businesses: [{ slipLogo }] } });
  });

  it('[F6-04] damaged v5 records are refused before anything is written', () => {
    const base = { app: 'TalaKita', schemaVersion: SCHEMA_VERSION };
    expect(parseBackup(JSON.stringify({ ...base, products: [{ ...makeProduct(), perBusiness: { stall: { available: 'yes', priceCentavos: 1 } } }] }))).toMatchObject({ ok: false, error: expect.stringMatching(/products #1/) });
    expect(parseBackup(JSON.stringify({ ...base, orders: [{ ...makeOrder(), paymentStatus: 'later' }] }))).toMatchObject({ ok: false, error: expect.stringMatching(/orders #1/) });
    expect(parseBackup(JSON.stringify({ ...base, businesses: [{ id: 'x' }] }))).toMatchObject({ ok: false, error: expect.stringMatching(/businesses #1/) });
    const business = { id: 'grumpys', label: "Grumpy's", fullName: "Grumpy's All Day Breakfast", color: '#B45309', sortOrder: 1, categories: [], createdAt: NOW5, updatedAt: NOW5 };
    expect(parseBackup(JSON.stringify({ ...base, businesses: [{ ...business, slipLogo: { width: 12, height: 1, data: 'AA==' } }] })))
      .toMatchObject({ ok: false, error: expect.stringMatching(/businesses #1/) });
    expect(parseBackup(JSON.stringify({ ...base, paymentGroups: [{ id: 'g', businessId: 'x', orderIds: 'o1' }] }))).toMatchObject({ ok: false, error: expect.stringMatching(/paymentGroups #1/) });
    expect(parseBackup(JSON.stringify({ ...base, dayCloses: [{ ...makeDayClose(), businessId: '' }] }))).toMatchObject({ ok: false, error: expect.stringMatching(/dayCloses #1/) });
  });
});

const NOW5 = '2026-12-04T02:00:00.000Z';
