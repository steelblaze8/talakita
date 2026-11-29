import { describe, expect, it } from 'vitest';
import {
  OptionError,
  cleanOptionGroups,
  defaultSelection,
  displayNameFor,
  hasOptions,
  missingRequired,
  optionsText,
  priceRange,
  quickAddSelection,
  selectionKey,
  selectionProblems,
  selectionSnapshot,
  sortedGroups,
  unitPriceFor,
} from './options.ts';
import { makeMilktea, makeProduct } from './testing/fixtures.ts';
import type { OptionGroup } from './types.ts';

const milktea = makeMilktea();
const full = { 'g-flavor': ['o-okinawa'], 'g-size': ['o-700'], 'g-add': ['o-pearls'] };

describe('unit price = base + chosen deltas (§2.1)', () => {
  it.each([
    ['base only (500ml default, no add-ons)', { 'g-flavor': ['o-okinawa'], 'g-size': ['o-500'] }, 8900],
    ['one delta (700ml)', { 'g-flavor': ['o-okinawa'], 'g-size': ['o-700'] }, 10_900],
    ['several add-ons', { 'g-flavor': ['o-winter'], 'g-size': ['o-700'], 'g-add': ['o-pearls', 'o-nata'] }, 12_900],
  ])('%s', (_l, sel, expected) => {
    expect(unitPriceFor(milktea, sel)).toBe(expected);
  });

  it('a simple product is its own price', () => {
    expect(unitPriceFor(makeProduct({ priceCentavos: 3500 }), {})).toBe(3500);
    expect(hasOptions(makeProduct())).toBe(false);
    expect(hasOptions(milktea)).toBe(true);
  });
});

describe('selection validation (§2.2)', () => {
  it('accepts a complete choice', () => {
    expect(selectionProblems(milktea, full)).toEqual([]);
  });

  it('required choose-one needs exactly one', () => {
    expect(selectionProblems(milktea, { 'g-size': ['o-500'] })).toEqual(['Choose Flavor']);
    expect(selectionProblems(milktea, { ...full, 'g-size': ['o-500', 'o-700'] })).toEqual(['Size: choose only one']);
  });

  it('optional choose-one allows zero or one', () => {
    const p = makeMilktea({
      optionGroups: [{ ...milktea.optionGroups[0]!, required: false }],
    });
    expect(selectionProblems(p, {})).toEqual([]);
    expect(selectionProblems(p, { 'g-size': ['o-700'] })).toEqual([]);
    expect(selectionProblems(p, { 'g-size': ['o-500', 'o-700'] })).toEqual(['Size: choose only one']);
  });

  it('choose-several allows zero or more, no duplicates', () => {
    expect(selectionProblems(milktea, { ...full, 'g-add': [] })).toEqual([]);
    expect(selectionProblems(milktea, { ...full, 'g-add': ['o-pearls', 'o-nata'] })).toEqual([]);
    expect(selectionProblems(milktea, { ...full, 'g-add': ['o-pearls', 'o-pearls'] })).toEqual([
      'Add-ons: an option is chosen twice',
    ]);
  });

  it('a required choose-several group needs at least one', () => {
    const p = makeMilktea({ optionGroups: [{ ...milktea.optionGroups[2]!, required: true }] });
    expect(selectionProblems(p, {})).toEqual(['Choose Add-ons']);
  });

  it('refuses hidden options and unknown ids', () => {
    expect(selectionProblems(milktea, { ...full, 'g-add': ['o-pudding'] })).toEqual(['Add-ons: Pudding is not available']);
    expect(selectionProblems(milktea, { ...full, 'g-add': ['o-gone'] })).toEqual(['Add-ons: that option no longer exists']);
    expect(selectionProblems(milktea, { ...full, 'g-gone': ['x'] })).toEqual(['An option group no longer exists']);
  });

  it('a required group whose options are all hidden (a hidden group) no longer blocks a sale', () => {
    const hiddenFlavor = makeMilktea({
      optionGroups: milktea.optionGroups.map((g) =>
        g.id === 'g-flavor' ? { ...g, options: g.options.map((o) => ({ ...o, active: false })) } : g,
      ),
    });
    expect(selectionProblems(hiddenFlavor, { 'g-size': ['o-500'] })).toEqual([]);
    expect(missingRequired(hiddenFlavor, {})).toEqual(['Size']);
    expect(quickAddSelection(hiddenFlavor)).toEqual({ 'g-size': ['o-500'] });
  });

  it('a simple product with no selection is valid', () => {
    expect(selectionProblems(makeProduct(), {})).toEqual([]);
  });

  it('missingRequired names the groups still to choose, in display order', () => {
    expect(missingRequired(milktea, {})).toEqual(['Flavor', 'Size']);
    expect(missingRequired(milktea, defaultSelection(milktea))).toEqual(['Flavor']);
    expect(missingRequired(milktea, full)).toEqual([]);
  });
});

describe('display name and snapshot (§2.3)', () => {
  it('orders options by group sortOrder, then option order', () => {
    const sel = { 'g-add': ['o-nata', 'o-pearls'], 'g-size': ['o-700'], 'g-flavor': ['o-okinawa'] };
    const snap = selectionSnapshot(milktea, sel);
    expect(snap).toEqual([
      { groupName: 'Flavor', optionName: 'Okinawa', priceDeltaCentavos: 0 },
      { groupName: 'Size', optionName: '700ml', priceDeltaCentavos: 2000 },
      { groupName: 'Add-ons', optionName: 'Pearls', priceDeltaCentavos: 1000 },
      { groupName: 'Add-ons', optionName: 'Nata', priceDeltaCentavos: 1000 },
    ]);
    expect(displayNameFor('Milktea', snap)).toBe('Milktea – Okinawa, 700ml, Pearls, Nata');
    expect(optionsText(snap)).toBe('Flavor: Okinawa; Size: 700ml; Add-ons: Pearls; Add-ons: Nata');
  });

  it('the handoff example', () => {
    expect(displayNameFor('Milktea', selectionSnapshot(milktea, full))).toBe('Milktea – Okinawa, 700ml, Pearls');
  });

  it('no options → just the product name', () => {
    expect(displayNameFor('  Pancit ', [])).toBe('Pancit');
    expect(optionsText([])).toBe('');
  });

  it('sortedGroups keeps list order for equal sortOrder', () => {
    const g = (id: string): OptionGroup => ({ id, name: id, required: false, multi: true, sortOrder: 0, options: [] });
    expect(sortedGroups({ optionGroups: [g('b'), g('a')] }).map((x) => x.id)).toEqual(['b', 'a']);
  });
});

describe('defaults, quick add and merge key', () => {
  it('preselects choose-one defaults and multi defaults; skips hidden ones', () => {
    const p = makeMilktea({
      optionGroups: [
        milktea.optionGroups[0]!,
        {
          ...milktea.optionGroups[2]!,
          options: [
            { id: 'a', name: 'A', priceDeltaCentavos: 0, isDefault: true, active: true },
            { id: 'b', name: 'B', priceDeltaCentavos: 0, isDefault: true, active: false },
          ],
        },
      ],
    });
    expect(defaultSelection(p)).toEqual({ 'g-size': ['o-500'], 'g-add': ['a'] });
  });

  it('quick add uses defaults only when they make a complete choice', () => {
    expect(quickAddSelection(milktea)).toBeNull(); // Flavor has no default
    const withDefault = makeMilktea({
      optionGroups: milktea.optionGroups.map((g) =>
        g.id === 'g-flavor' ? { ...g, options: g.options.map((o, i) => ({ ...o, isDefault: i === 0 })) } : g,
      ),
    });
    expect(quickAddSelection(withDefault)).toEqual({ 'g-size': ['o-500'], 'g-flavor': ['o-okinawa'] });
    expect(quickAddSelection(makeProduct())).toEqual({});
  });

  it('merge key is the sorted option ids, regardless of group order', () => {
    expect(selectionKey({ b: ['z', 'a'], a: ['m'] })).toEqual(['a', 'm', 'z']);
  });
});

describe('price range (§2.6 preview)', () => {
  it('min = base + cheapest required choices; max = dearest choose-one + all add-ons', () => {
    expect(priceRange(milktea)).toEqual({ min: 8900, max: 8900 + 2000 + 2000 });
  });

  it('a required choose-several group adds its cheapest option to the minimum', () => {
    const p = makeMilktea({ optionGroups: [{ ...milktea.optionGroups[2]!, required: true }] });
    expect(priceRange(p)).toEqual({ min: 9900, max: 10_900 });
  });

  it('simple product and empty groups', () => {
    expect(priceRange(makeProduct({ priceCentavos: 3500 }))).toEqual({ min: 3500, max: 3500 });
    const empty = makeMilktea({ optionGroups: [{ ...milktea.optionGroups[0]!, options: [] }] });
    expect(priceRange(empty)).toEqual({ min: 8900, max: 8900 });
  });
});

describe('cleanOptionGroups (editor input)', () => {
  const group = (over: Partial<OptionGroup> = {}): OptionGroup => ({
    id: 'g',
    name: ' Size ',
    required: true,
    multi: false,
    sortOrder: 9,
    options: [
      { id: 'a', name: ' 500ml ', priceDeltaCentavos: 0, isDefault: true, active: true },
      { id: 'b', name: '700ml', priceDeltaCentavos: 2000, isDefault: false, active: true },
    ],
    ...over,
  });

  it('trims names, renumbers sortOrder, drops false defaults', () => {
    expect(cleanOptionGroups([group(), group({ id: 'h', name: 'Extra', multi: true })])).toEqual([
      {
        id: 'g',
        name: 'Size',
        required: true,
        multi: false,
        sortOrder: 0,
        options: [
          { id: 'a', name: '500ml', priceDeltaCentavos: 0, isDefault: true, active: true },
          { id: 'b', name: '700ml', priceDeltaCentavos: 2000, active: true },
        ],
      },
      expect.objectContaining({ id: 'h', name: 'Extra', sortOrder: 1 }),
    ]);
  });

  it.each([
    ['blank group name', [group({ name: '  ' })], /needs a name/],
    ['long group name', [group({ name: 'x'.repeat(31) })], /too long/],
    ['blank option name', [group({ options: [{ id: 'a', name: ' ', priceDeltaCentavos: 0, active: true }] })], /every option needs a name/],
    [
      'long option name',
      [group({ options: [{ id: 'a', name: 'y'.repeat(31), priceDeltaCentavos: 0, active: true }] })],
      /too long/,
    ],
    ['negative delta', [group({ options: [{ id: 'a', name: 'A', priceDeltaCentavos: -1, active: true }] })], /₱0.00 or more/],
    ['fractional delta', [group({ options: [{ id: 'a', name: 'A', priceDeltaCentavos: 0.5, active: true }] })], /₱0.00 or more/],
    [
      'duplicate option names',
      [
        group({
          options: [
            { id: 'a', name: 'Large', priceDeltaCentavos: 0, active: true },
            { id: 'b', name: 'large', priceDeltaCentavos: 0, active: true },
          ],
        }),
      ],
      /same name/,
    ],
    [
      'two defaults in a choose-one group',
      [group({ options: group().options.map((o) => ({ ...o, isDefault: true })) })],
      /only one default/,
    ],
  ])('rejects %s', (_l, groups, message) => {
    expect(() => cleanOptionGroups(groups)).toThrow(OptionError);
    expect(() => cleanOptionGroups(groups)).toThrow(message);
  });

  it('choose-several groups may have several defaults', () => {
    const g = group({ multi: true, options: group().options.map((o) => ({ ...o, isDefault: true })) });
    expect(cleanOptionGroups([g])[0]!.options.every((o) => o.isDefault)).toBe(true);
  });
});
