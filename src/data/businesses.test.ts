import { describe, expect, it } from 'vitest';
import { DEVICE_KEY } from './db.ts';
import { getLastBusinessId, setCurrentBusiness } from './businesses.ts';
import { recordSale } from './orders.ts';
import { listBusinesses } from './seed.ts';
import { updateSettings } from './settings.ts';
import { freshDb, onboardedDb, testDeps } from './testing/setup.ts';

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
