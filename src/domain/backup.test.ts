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
    expect(r).toEqual({ ok: false, error: expect.stringMatching(/no migration from schema version 4/) });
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
    expect(r.backup.schemaVersion).toBe(4);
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
    expect(r).toEqual({ ok: true, backup: { ...v3, schemaVersion: SCHEMA_VERSION } });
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
    expect(b.schemaVersion).toBe(4);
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
    ['product negative price', () => isProduct({ ...makeProduct(), priceCentavos: -1 })],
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
