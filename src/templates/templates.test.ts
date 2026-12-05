import { describe, expect, it } from 'vitest';
import { productsFromTemplate, quickAddSelection, templateProblems, templateReviewRows, unitPriceFor } from '../domain/index.ts';
import { makeProduct } from '../domain/testing/fixtures.ts';
import { RAW_TEMPLATES, SEED_MENU, STARTER_TEMPLATES, findTemplate } from './index.ts';

describe('bundled starter templates (HANDOFF_v2 §3.1)', () => {
  it.each(RAW_TEMPLATES.map((t) => [(t as { key: string }).key, t]))('%s passes schema validation', (_key, t) => {
    expect(templateProblems(t)).toEqual([]);
  });

  it('ships Milktea and Carinderia only (others omitted, not stubbed)', () => {
    expect(STARTER_TEMPLATES.map((t) => t.key)).toEqual(['milktea', 'carinderia']);
    expect(findTemplate('coffee')).toBeUndefined();
  });

  it('every template says its prices are placeholders', () => {
    for (const t of STARTER_TEMPLATES) expect(t.note).toMatch(/placeholder/i);
  });

  it('Milktea models flavors as a Flavor group on one product, with size and add-ons', () => {
    const t = findTemplate('milktea')!;
    const classic = t.products.find((p) => p.templateKey === 'milktea/classic-milktea')!;
    expect(classic.optionGroups?.map((g) => g.name)).toEqual(['Flavor', 'Size', 'Add-ons']);
    expect(t.products.filter((p) => /okinawa/i.test(p.name))).toEqual([]);
  });

  it('every bundled template converts to valid products', () => {
    let n = 0;
    const newId = () => `id-${++n}`;
    for (const t of STARTER_TEMPLATES) {
      const products = productsFromTemplate(t, {}, [], newId);
      expect(products).toHaveLength(templateReviewRows(t, []).length);
      expect(products.every((p) => p.needsPriceReview && p.templateKey?.startsWith(`${t.key}/`))).toBe(true);
    }
  });
});

describe('interim seller seed menu (DECISIONS D41)', () => {
  const seed = SEED_MENU!;
  const products = () => {
    let n = 0;
    return productsFromTemplate(seed, {}, [], () => `id-${++n}`);
  };

  it('is valid, keyed seed-v1 with stable seed/… templateKeys, and not one of the generic picker cards', () => {
    expect(seed.key).toBe('seed-v1');
    expect(seed.pricesConfirmed).toBe(true);
    expect(seed.products.every((p) => p.templateKey.startsWith('seed/'))).toBe(true);
    expect(STARTER_TEMPLATES.map((t) => t.key)).not.toContain('seed-v1');
    expect(findTemplate('seed-v1')).toBe(seed);
  });

  it('gives the 5 products at the seller’s centavo prices, with no Check price', () => {
    expect(products().map((p) => [p.name, p.category, p.priceCentavos, p.needsPriceReview, p.templateKey])).toEqual([
      ['Piña Colada', 'Drinks', 13_000, false, 'seed/pina-colada'],
      ['Hibiscus', 'Drinks', 10_000, false, 'seed/hibiscus'],
      ['Lemon', 'Drinks', 8000, false, 'seed/lemon'],
      ['Cheese & Beef Quesadilla', 'Food', 15_000, false, 'seed/quesadilla'],
      ['Pita Wrap', 'Food', 12_000, false, 'seed/pita-wrap'],
    ]);
  });

  it('Lemon: Flavor is required, Plain by default; Flavored makes the line ₱100.00', () => {
    const lemon = products()[2]!;
    const product = { ...makeProduct(), priceCentavos: lemon.priceCentavos!, optionGroups: lemon.optionGroups! };
    const [flavor] = product.optionGroups;
    expect(flavor).toMatchObject({ name: 'Flavor', required: true, multi: false });
    const plain = flavor!.options.find((o) => o.name === 'Plain')!;
    const flavored = flavor!.options.find((o) => o.name === 'Flavored')!;
    expect(plain.isDefault).toBe(true);
    expect(quickAddSelection(product)).toEqual({ [flavor!.id]: [plain.id] });
    expect(unitPriceFor(product, { [flavor!.id]: [plain.id] })).toBe(8000);
    expect(unitPriceFor(product, { [flavor!.id]: [flavored.id] })).toBe(10_000);
  });

  it('dedupes by templateKey (e.g. after a backup merge brought them in)', () => {
    const existing = products().map((p, i) => makeProduct({ id: `p${i}`, templateKey: p.templateKey! }));
    expect(productsFromTemplate(seed, {}, existing, () => 'x')).toEqual([]);
  });
});
