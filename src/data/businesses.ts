/** Which business this phone is on (specs/v4 F1-04). Phone-only: two phones can be on different businesses. */
import { DEVICE_KEY, type TalaKitaDB } from './db.ts';

export async function getLastBusinessId(db: TalaKitaDB): Promise<string | undefined> {
  return (await db.deviceSettings.get(DEVICE_KEY))?.lastBusinessId;
}

/** Remembers the business the app should reopen on. Does nothing before setup. */
export async function setCurrentBusiness(db: TalaKitaDB, businessId: string): Promise<void> {
  await db.transaction('rw', db.deviceSettings, async () => {
    const device = await db.deviceSettings.get(DEVICE_KEY);
    if (device && device.lastBusinessId !== businessId) await db.deviceSettings.put({ ...device, lastBusinessId: businessId }, DEVICE_KEY);
  });
}
