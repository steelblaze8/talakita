import { describe, expect, it } from 'vitest';
import {
  countPricesToCheck,
  parseTemplate,
  productsFromTemplate,
  templateGroups,
  templateKeyPrefix,
  templateOptionSummary,
  templateProblems,
  templateReviewRows,
  type StarterTemplate,
} from './templates.ts';
import { makeProduct } from './testing/fixtures.ts';

const T: StarterTemplate = {
  templateVersion: 1,
  key: 'shop',
  name: 'Shop',
  note: 'placeholder prices',
  categories: ['Drinks', 'Food'],
  products: [
    { templateKey: 'shop/rice', name: 'Rice', category: 'Food', basePrice: '15' },
    {
      templateKey: 'shop/tea',
      name: 'Tea',
      category: 'Drinks',
      basePrice: '89.00',
      optionGroups: [
        {
          name: 'Size',
          required: true,
          multi: false,
          options: [
            { name: 'S', priceDelta: '0.00', isDefault: true },
            { name: 'L', priceDelta: '20.00' },
          ],
        },
        { name: 'Add-ons', required: false, multi: true, options: [{ name: 'Pearls', priceDelta: '10.50' }] },
      ],
    },
    { templateKey: 'shop/juice', name: 'Juice', category: 'Drinks', basePrice: '35.00' },
  ],
};

let n = 0;
const newId = () => `id-${++n}`;

describe('templateProblems', () => {
  it('accepts a valid template', () => {
    expect(templateProblems(T)).toEqual([]);
    expect(parseTemplate(T)).toBe(T);
  });

  const bad = (patch: Record<string, unknown>) => ({ ...T, ...patch });
  const badProduct = (patch: Record<string, unknown>) => bad({ products: [{ ...T.products[1]!, ...patch }] });
  const badGroup = (patch: Record<string, unknown>) =>
    badProduct({ optionGroups: [{ ...T.products[1]!.optionGroups![0]!, ...patch }] });

  it.each([
    ['not an object', [], /not an object/],
    ['wrong version', bad({ templateVersion: 2 }), /templateVersion must be 1/],
    ['bad key', bad({ key: 'Milk Tea' }), /key must be lowercase/],
    ['no name', bad({ name: ' ' }), /name is required/],
    ['bad description', bad({ description: 5 }), /description must be text/],
    ['bad note', bad({ note: 5 }), /note must be text/],
    ['no categories', bad({ categories: [] }), /categories must be/],
    ['blank category', bad({ categories: ['Drinks', ' '] }), /blank or too long/],
    ['no products', bad({ products: [] }), /products must be a non-empty list/],
    ['product not object', bad({ products: ['x'] }), /product #1 is not an object/],
    ['product no name', badProduct({ name: '' }), /name is blank or too long/],
    ['templateKey prefix', badProduct({ templateKey: 'other/tea' }), /must start with "shop\/"/],
    ['duplicate templateKey', bad({ products: [T.products[0], T.products[0]] }), /used twice/],
    ['unknown category', badProduct({ category: 'Snacks' }), /one of the listed categories/],
    ['price with peso sign', badProduct({ basePrice: '₱89' }), /basePrice must look like "89.00"/],
    ['price one decimal', badProduct({ basePrice: '89.5' }), /basePrice/],
    ['optionGroups not list', badProduct({ optionGroups: {} }), /optionGroups must be a list/],
    ['group no name', badGroup({ name: '' }), /option group has no valid name/],
    ['group flags', badGroup({ multi: 'no' }), /needs required and multi/],
    ['group no options', badGroup({ options: [] }), /needs options/],
    ['option no name', badGroup({ options: [{ priceDelta: '0.00' }] }), /option with no valid name/],
    ['option bad delta', badGroup({ options: [{ name: 'S', priceDelta: '-1' }] }), /priceDelta must look like/],
    ['option bad default', badGroup({ options: [{ name: 'S', priceDelta: '0', isDefault: 'y' }] }), /isDefault must be/],
    [
      'two defaults in choose-one',
      badGroup({ options: [{ name: 'S', priceDelta: '0', isDefault: true }, { name: 'L', priceDelta: '0', isDefault: true }] }),
      /more than one default/,
    ],
  ])('rejects %s', (_l, raw, message) => {
    expect(templateProblems(raw).join('; ')).toMatch(message);
  });

  it('a versioned key uses its base name as the templateKey prefix', () => {
    expect(templateKeyPrefix('milktea')).toBe('milktea/');
    expect(templateKeyPrefix('seed-v12')).toBe('seed/');
    const versioned = { ...T, key: 'shop-v2' };
    expect(templateProblems(versioned)).toEqual([]);
    expect(templateProblems({ ...versioned, products: [{ ...T.products[0]!, templateKey: 'shop-v2/rice' }] })).toEqual([
      '"Rice": templateKey must start with "shop/"',
    ]);
  });

  it('pricesConfirmed: real prices are never marked Check price; must be a boolean', () => {
    const confirmed = { ...T, pricesConfirmed: true };
    expect(templateProblems(confirmed)).toEqual([]);
    expect(productsFromTemplate(confirmed, {}, [], newId).every((p) => p.needsPriceReview === false)).toBe(true);
    expect(templateProblems({ ...T, pricesConfirmed: 'yes' })).toEqual(['pricesConfirmed must be true/false']);
  });

  it('parseTemplate throws with every problem', () => {
    expect(() => parseTemplate({ ...T, key: 'X', templateVersion: 9 })).toThrow(/templateVersion must be 1; key must be/);
  });
});

describe('template → products', () => {
  it('converts pesos to centavos and option groups with fresh ids', () => {
    const groups = templateGroups(T.products[1]!, newId);
    expect(groups).toMatchObject([
      {
        name: 'Size',
        required: true,
        multi: false,
        sortOrder: 0,
        options: [
          { name: 'S', priceDeltaCentavos: 0, isDefault: true, active: true },
          { name: 'L', priceDeltaCentavos: 2000, active: true },
        ],
      },
      { name: 'Add-ons', multi: true, sortOrder: 1, options: [{ name: 'Pearls', priceDeltaCentavos: 1050 }] },
    ]);
    expect(new Set([...groups.map((g) => g.id), ...groups.flatMap((g) => g.options.map((o) => o.id))]).size).toBe(5);
    expect(templateGroups(T.products[0]!, newId)).toEqual([]);
  });

  it('summarises option groups for the review list', () => {
    expect(templateOptionSummary(T.products[1]!)).toBe('Size: S, L · Add-ons: Pearls');
    expect(templateOptionSummary(T.products[0]!)).toBe('');
  });

  it('review rows follow category order, then product order', () => {
    expect(templateReviewRows(T, []).map((r) => [r.category, r.name, r.basePriceCentavos])).toEqual([
      ['Drinks', 'Tea', 8900],
      ['Drinks', 'Juice', 3500],
      ['Food', 'Rice', 1500],
    ]);
  });

  it('saves only checked rows; needsPriceReview unless the price was edited', () => {
    const products = productsFromTemplate(
      T,
      {
        'shop/tea': { checked: true, priceCentavos: 9500 }, // edited
        'shop/juice': { checked: false, priceCentavos: 3500 },
        'shop/rice': { checked: true, priceCentavos: 1500 }, // unchanged
      },
      [],
      newId,
    );
    expect(products.map((p) => [p.name, p.priceCentavos, p.needsPriceReview, p.templateKey])).toEqual([
      ['Tea', 9500, false, 'shop/tea'],
      ['Rice', 1500, true, 'shop/rice'],
    ]);
    expect(products[0]!.optionGroups).toHaveLength(2);
  });

  it('dedupes by templateKey: already added items are marked and never saved twice', () => {
    const existing = [makeProduct({ templateKey: 'shop/tea' }), makeProduct()];
    expect(templateReviewRows(T, existing).map((r) => [r.name, r.alreadyAdded])).toEqual([
      ['Tea', true],
      ['Juice', false],
      ['Rice', false],
    ]);
    expect(productsFromTemplate(T, {}, existing, newId).map((p) => p.name)).toEqual(['Juice', 'Rice']);
  });

  it('counts visible products whose price still needs checking', () => {
    expect(
      countPricesToCheck([
        makeProduct({ needsPriceReview: true }),
        makeProduct({ needsPriceReview: true, active: false }),
        makeProduct(),
      ]),
    ).toBe(1);
  });
});
