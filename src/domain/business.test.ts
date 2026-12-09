import { describe, expect, it } from 'vitest';
import bundled from '../seed/seed-menu-v4.json';
import { BusinessError, SLIP_LOGO_MAX_DOTS, editBusiness, isSlipLogo, resolveBusinessId, setBusinessSlipLogo, sortBusinesses } from './business.ts';
import { pricedMenu } from './catalog.ts';
import { menuSeed, parseSeedMenu } from './seed.ts';
import { makeProduct } from './testing/fixtures.ts';

const seed = parseSeedMenu(bundled);
const businesses = seed.businesses;
const products = menuSeed(seed, '2026-12-04T02:00:00.000Z');
const stallOnly = [makeProduct({ perBusiness: { stall: { available: true, priceCentavos: 100 } } })];

describe('current business', () => {
  it('[F1-04] reopens on the last used business', () => {
    expect(resolveBusinessId('stall', businesses, products)).toBe('stall');
    expect(resolveBusinessId('grumpys', businesses, stallOnly)).toBe('grumpys');
  });

  it('[F1-04] otherwise the first business with a menu, then Grumpy’s, then the first', () => {
    expect(resolveBusinessId(undefined, businesses, products)).toBe('grumpys');
    expect(resolveBusinessId(undefined, businesses, stallOnly)).toBe('stall');
    expect(resolveBusinessId('gone', businesses, stallOnly)).toBe('stall');
    expect(resolveBusinessId(undefined, businesses, [])).toBe('grumpys');
    expect(resolveBusinessId(undefined, [{ id: 'x', label: 'X', sortOrder: 1 }], [])).toBe('x');
    expect(resolveBusinessId(undefined, [], [])).toBeUndefined();
  });

  it('[F1-01] businesses are shown in their order, then by label', () => {
    expect(sortBusinesses([{ id: 'b', label: 'B', sortOrder: 2 }, { id: 'a', label: 'Z', sortOrder: 1 }, { id: 'c', label: 'A', sortOrder: 2 }]).map((b) => b.id)).toEqual(['a', 'c', 'b']);
  });
});

describe('pricedMenu', () => {
  it('[F1-03][F2-02][F2-07] each product carries the business’s price and its menu name', () => {
    const menu = pricedMenu(products, 'grumpys', businesses[0]!.categories);
    expect(menu).toHaveLength(37);
    expect(menu.find((p) => p.templateKey === 'grumpys/beef-tapa')).toMatchObject({ name: 'Beef Tapa', priceCentavos: 10_900 });
    expect(menu.find((p) => p.templateKey === 'grumpys/dark-choco-milktea')!.name).toBe('Dark Choco (Milk Tea)');
    const both = makeProduct({ name: 'Iced Tea', perBusiness: { grumpys: { available: true, priceCentavos: 4500 }, stall: { available: true, priceCentavos: 5000 } } });
    expect(pricedMenu([both], 'grumpys', [])[0]!.priceCentavos).toBe(4500);
    expect(pricedMenu([both], 'stall', [])[0]!.priceCentavos).toBe(5000);
  });
});

describe('editing a business (Settings → Businesses)', () => {
  const stall = { ...seed.businesses[1]!, createdAt: 'a', updatedAt: 'a' };
  it('[F1-07] label, full name and colour can change; blanks and bad colours are refused', () => {
    const e = editBusiness(stall, { label: ' Stall ', fullName: 'Grumpy’s Stall  Pasig', color: '#0f766e' }, 'b');
    expect(e).toMatchObject({ id: 'stall', label: 'Stall', fullName: 'Grumpy’s Stall Pasig', color: '#0F766E', updatedAt: 'b' });
    expect(editBusiness(stall, { color: '#0F766E', label: 'Food Stall' }, 'b')).toBe(stall);
    expect(() => editBusiness(stall, { label: ' ' }, 'b')).toThrow(BusinessError);
    expect(() => editBusiness(stall, { color: 'teal' }, 'b')).toThrow('choose a colour');
    expect(() => editBusiness(stall, { fullName: 'x'.repeat(61) }, 'b')).toThrow(/longer/);
  });
});

describe('the slip logo on a business (specs/v4 F8-20, D80)', () => {
  const stall = { ...seed.businesses[1]!, createdAt: 'a', updatedAt: 'a' };
  // 16 × 2 dots = 4 bytes = 8 base64 characters.
  const logo = { width: 16, height: 2, data: btoa('ÿ') };

  it('[F8-20] a sound logo is up to 384 dots each way, whole bytes per row, exact base64', () => {
    expect(SLIP_LOGO_MAX_DOTS).toBe(384);
    expect(isSlipLogo(logo)).toBe(true);
    expect(isSlipLogo({ width: 384, height: 384, data: 'A'.repeat(Math.ceil((48 * 384) / 3) * 4) })).toBe(true);
    for (const bad of [null, 'x', { ...logo, width: 12 }, { ...logo, width: 392 }, { ...logo, height: 0 }, { ...logo, height: 385 },
      { ...logo, height: 1.5 }, { ...logo, data: logo.data.slice(4) }, { ...logo, data: '%%%%%%%%' }, { width: '16', height: 2, data: logo.data }]) {
      expect(isSlipLogo(bad), JSON.stringify(bad)).toBe(false);
    }
  });

  it('[F8-20] setting, changing and removing the logo bumps updatedAt; no change keeps the same object', () => {
    const withLogo = setBusinessSlipLogo(stall, logo, 'b');
    expect(withLogo).toMatchObject({ slipLogo: logo, updatedAt: 'b' });
    expect(setBusinessSlipLogo(withLogo, { ...logo }, 'c')).toBe(withLogo);
    const removed = setBusinessSlipLogo(withLogo, null, 'c');
    expect(removed).not.toHaveProperty('slipLogo');
    expect(removed.updatedAt).toBe('c');
    expect(setBusinessSlipLogo(stall, null, 'c')).toBe(stall);
    expect(() => setBusinessSlipLogo(stall, { ...logo, width: 12 }, 'b')).toThrow(BusinessError);
  });
});
