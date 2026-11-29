/**
 * Each phone's last finished sync (schema v4, HANDOFF_E9 §7). Synced, so every
 * phone of a store can tell whether the totals include the others
 * (syncCoverage in src/domain/sync.ts). Written by the sync adapter (M3–M4).
 */
import type { PhoneSync } from '../domain/index.ts';
import { DEVICE_KEY, type TalaKitaDB } from './db.ts';

/** Records that this phone finished a sync at `at`. Does nothing before setup. */
export async function recordPhoneSync(db: TalaKitaDB, at: string): Promise<PhoneSync | undefined> {
  return db.transaction('rw', [db.phoneSyncs, db.deviceSettings], async () => {
    const device = await db.deviceSettings.get(DEVICE_KEY);
    if (!device) return undefined;
    const row: PhoneSync = { deviceId: device.deviceId, staffName: device.staffName, lastSyncedAt: at };
    await db.phoneSyncs.put(row);
    return row;
  });
}

/** Every other phone of the store this phone has heard from. */
export async function listOtherPhoneSyncs(db: TalaKitaDB, thisDeviceId: string): Promise<PhoneSync[]> {
  return (await db.phoneSyncs.toArray()).filter((p) => p.deviceId !== thisDeviceId);
}
