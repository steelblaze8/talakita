import { describe, expect, it } from 'vitest';
import { productsFromTemplate, templateProblems, templateReviewRows } from '../domain/index.ts';
import { RAW_TEMPLATES, STARTER_TEMPLATES, findTemplate } from './index.ts';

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
