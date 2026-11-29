import { describe, expect, it } from 'vitest';
import { listOtherPhoneSyncs, recordPhoneSync } from './phoneSyncs.ts';
import { freshDb, onboardedDb, testDeps } from './testing/setup.ts';

describe('phone sync rows', () => {
  it('one row per phone, updated in place; the list leaves this phone out', async () => {
    const db = await onboardedDb(testDeps());
    expect(await recordPhoneSync(db, '2026-11-29T10:00:00.000Z')).toEqual({
      deviceId: 'id-1',
      staffName: "Ana's phone",
      lastSyncedAt: '2026-11-29T10:00:00.000Z',
    });
    await recordPhoneSync(db, '2026-11-29T10:05:00.000Z');
    expect(await db.phoneSyncs.count()).toBe(1);
    await db.phoneSyncs.put({ deviceId: 'dev-b', staffName: 'B', lastSyncedAt: '2026-11-29T09:00:00.000Z' });
    expect(await listOtherPhoneSyncs(db, 'id-1')).toEqual([{ deviceId: 'dev-b', staffName: 'B', lastSyncedAt: '2026-11-29T09:00:00.000Z' }]);
  });

  it('nothing is recorded before setup', async () => {
    const db = freshDb();
    expect(await recordPhoneSync(db, '2026-11-29T10:00:00.000Z')).toBeUndefined();
    expect(await db.phoneSyncs.count()).toBe(0);
  });
});
