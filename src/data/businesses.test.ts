import { describe, expect, it } from 'vitest';
import { DEVICE_KEY } from './db.ts';
import { getLastBusinessId, setCurrentBusiness, updateBusiness, updateBusinessSlipLogo } from './businesses.ts';
import { addProduct, updateProduct } from './products.ts';
import { recordSale } from './orders.ts';
import { listBusinesses } from './seed.ts';
import { updateSettings } from './settings.ts';
import { freshDb, onboardedDb, testDeps } from './testing/setup.ts';

describe('the slip logo (specs/v4 F8-20)', () => {
  it('[F8-20] is saved on the business (synced table) and can be removed', async () => {
    const deps = testDeps();
    const db = await onboardedDb(deps);
    const logo = { width: 8, height: 1, data: btoa('ÿ') };
    await updateBusinessSlipLogo(db, 'grumpys', logo, deps);
    expect((await db.businesses.get('grumpys'))?.slipLogo).toEqual(logo);
    await updateBusinessSlipLogo(db, 'grumpys', null, deps);
    expect(await db.businesses.get('grumpys')).not.toHaveProperty('slipLogo');
    await expect(updateBusinessSlipLogo(db, 'nope', null, deps)).rejects.toThrow('business not found');
  });
});

describe('businesses on this phone', () => {
  it('[F1-01] a fresh install starts with both businesses, label, full name, colour and order', async () => {
    const businesses = await listBusinesses(freshDb());
    expect(businesses.map((b) => [b.id, b.label, b.fullName, b.color, b.sortOrder])).toEqual([
      ['grumpys', "Grumpy's", "Grumpy's All Day Breakfast", '#B45309', 1],
      ['stall', 'Food Stall', "Grumpy's Food Stall", '#0F766E', 2],
    ]);
  });

  it('[F1-04] the last used business is remembered, and saving settings keeps it', async () => {
    const deps = testDeps();
    const db = await onboardedDb(deps);
    expect(await getLastBusinessId(db)).toBeUndefined();
    await setCurrentBusiness(db, 'stall');
    expect(await getLastBusinessId(db)).toBe('stall');
    await updateSettings(db, { staffName: 'Counter 2' }, deps);
    expect(await db.deviceSettings.get(DEVICE_KEY)).toMatchObject({ staffName: 'Counter 2', lastBusinessId: 'stall' });
    await setCurrentBusiness(freshDb(), 'stall'); // before setup: nothing to remember, no error
  });

  it('[F1-06] a sale stores the business it was made at', async () => {
    const deps = testDeps();
    const db = await onboardedDb(deps);
    const line = { productName: 'Beef Tapa', unitPriceCentavos: 10_900, qty: 1, discountType: 'none' as const };
    expect((await recordSale(db, { lines: [line], businessId: 'grumpys' }, deps)).order.businessId).toBe('grumpys');
    expect((await recordSale(db, { lines: [line] }, deps)).order.businessId).toBe('stall');
  });
});

describe('editing businesses and categories', () => {
  it('[F1-07] a business’s label and colour are saved', async () => {
    const db = freshDb();
    const deps = testDeps();
    await updateBusiness(db, 'stall', { label: 'Stall', color: '#123456' }, deps);
    expect((await listBusinesses(db)).find((b) => b.id === 'stall')).toMatchObject({ label: 'Stall', color: '#123456' });
    await expect(updateBusiness(db, 'nope', { label: 'X' }, deps)).rejects.toThrow('business not found');
  });

  it('[F2-08] a category typed for a new product joins the end of each business that sells it, not the others', async () => {
    const db = await onboardedDb(testDeps());
    const deps = testDeps();
    await addProduct(db, { name: 'Turon', category: 'Snacks', offers: { stall: { available: true, priceCentavos: 2500 } } }, deps);
    const [grumpys, stall] = await listBusinesses(db);
    expect(stall!.categories).toEqual(['Drinks', 'Food', 'Snacks']);
    expect(grumpys!.categories).not.toContain('Snacks');
    // Selling it at Grumpy's later adds the category there too.
    const turon = (await db.products.toArray()).find((p) => p.name === 'Turon')!;
    await updateProduct(db, turon.id, { perBusiness: { ...turon.perBusiness, grumpys: { available: true, priceCentavos: 2000 } } }, deps);
    expect((await listBusinesses(db))[0]!.categories.at(-1)).toBe('Snacks');
  });
});
