import { describe, expect, it } from 'vitest';
import type { CartLine } from '../domain/index.ts';
import { makeDayClose } from '../domain/testing/fixtures.ts';
import { exportCsv } from './backup.ts';
import { listDayCloses, saveDayClose } from './dayCloses.ts';
import { recordSale, voidOrderById } from './orders.ts';
import { getSettings } from './settings.ts';
import { freshDb, onboardedDb, testDeps } from './testing/setup.ts';

const pancit: CartLine = { productName: 'Pancit', unitPriceCentavos: 12_000, qty: 1, discountType: 'none' };
// testDeps' clock: 2026-04-10T02:00Z = 10:00 Manila on Apr 10.
const today = '2026-04-10';

describe('day closes repository', () => {
  it('saves a close for this phone from its own orders (voids excluded)', async () => {
    const deps = testDeps();
    const db = await onboardedDb(deps);
    await recordSale(db, { lines: [pancit, pancit] }, deps);
    const { order } = await recordSale(db, { lines: [pancit] }, deps);
    await voidOrderById(db, order.id, 'wrong', deps);
    // Another phone's order for the same day (e.g. merged in) doesn't count.
    await db.orders.add({ ...order, id: 'other', deviceId: 'dev-other' });

    const close = await saveDayClose(db, { businessDate: today, startingCashCentavos: 50_000, countedCashCentavos: 73_000 }, deps);
    const settings = await getSettings(db);
    expect(close).toMatchObject({
      deviceId: settings!.deviceId,
      staffName: settings!.staffName,
      expectedSalesCentavos: 24_000,
      expectedCashCentavos: 74_000,
      varianceCentavos: -1000,
    });
    expect(await listDayCloses(db)).toEqual([close]);
    expect(await listDayCloses(db, { fromKey: '2026-04-11', toKey: '2026-04-30' })).toEqual([]);
  });

  it('refuses a future date and a phone that is not set up', async () => {
    const deps = testDeps();
    const db = await onboardedDb(deps);
    await expect(saveDayClose(db, { businessDate: '2026-04-11', startingCashCentavos: 0, countedCashCentavos: 0 }, deps)).rejects.toThrow(
      /hasn’t happened yet/,
    );
    await expect(
      saveDayClose(freshDb(), { businessDate: today, startingCashCentavos: 0, countedCashCentavos: 0 }, deps),
    ).rejects.toThrow(/finish setup/);
    expect(await listDayCloses(db)).toEqual([]);
  });

  it('exports talakita-day-closes-<range>.csv', async () => {
    const deps = testDeps();
    const db = await onboardedDb(deps);
    await db.dayCloses.bulkAdd([makeDayClose({ id: 'c1' }), makeDayClose({ id: 'c2', businessDate: '2026-05-01' })]);
    const file = await exportCsv(db, 'day-closes', { fromKey: '2026-04-01', toKey: '2026-04-30' });
    expect(file.filename).toBe('talakita-day-closes-2026-04-01_to_2026-04-30.csv');
    expect(file.rows).toBe(1);
    expect(file.content).toContain('date,business,staff,device,starting_cash');
  });
});

describe('a close per business (specs/v4 F5-04)', () => {
  it('[F5-04] closing Grumpy’s counts what Grumpy’s collected today on this phone, not the stall or unpaid orders', async () => {
    const deps = testDeps();
    const db = await onboardedDb(deps);
    const tea = { productName: 'Tea', unitPriceCentavos: 10_000, qty: 1, discountType: 'none' as const };
    await recordSale(db, { lines: [tea], businessId: 'grumpys' }, deps);
    await recordSale(db, { lines: [tea], businessId: 'grumpys', payLater: true, customerLabel: 'Ate Joy' }, deps);
    await recordSale(db, { lines: [{ ...tea, unitPriceCentavos: 13_000 }], businessId: 'stall' }, deps);
    const close = await saveDayClose(db, { businessId: 'grumpys', businessDate: '2026-04-10', startingCashCentavos: 50_000, countedCashCentavos: 60_000 }, deps);
    expect(close).toMatchObject({ businessId: 'grumpys', expectedSalesCentavos: 10_000, expectedCashCentavos: 60_000, varianceCentavos: 0 });
  });
});
