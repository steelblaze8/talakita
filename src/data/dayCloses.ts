/** Day closes repository (HANDOFF_v2 §4). Each phone closes its own day. */
import {
  createDayClose,
  isInRange,
  manilaDateKey,
  type DayClose,
  type DayCloseInput,
  type DayRange,
} from '../domain/index.ts';
import { systemDeps, type Deps, type TalaKitaDB } from './db.ts';
import { getSettings } from './settings.ts';

export type NewDayClose = Omit<DayCloseInput, 'deviceId' | 'staffName'>;

/**
 * Saves a close for this phone. Expected sales are computed here from this
 * device's orders inside the same transaction, so the snapshot matches what
 * was in the database at that moment.
 */
export async function saveDayClose(db: TalaKitaDB, input: NewDayClose, deps: Deps = systemDeps): Promise<DayClose> {
  return db.transaction('rw', [db.orders, db.dayCloses, db.storeSettings, db.deviceSettings, db.meta], async () => {
    const settings = await getSettings(db);
    if (!settings) throw new Error('finish setup before closing a day');
    const orders = await db.orders.where('deviceId').equals(settings.deviceId).toArray();
    const now = deps.now();
    const close = createDayClose(
      { ...input, deviceId: settings.deviceId, staffName: settings.staffName },
      orders,
      { now, newId: deps.newId, today: manilaDateKey(now) },
    );
    await db.dayCloses.add(close);
    return close;
  });
}

/** All closes (every phone), optionally for business dates in a range. */
export async function listDayCloses(db: TalaKitaDB, range?: DayRange): Promise<DayClose[]> {
  const all = await db.dayCloses.toArray();
  return range ? all.filter((c) => isInRange(c.businessDate, range)) : all;
}
