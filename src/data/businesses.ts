/** Which business this phone is on (specs/v4 F1-04). Phone-only: two phones can be on different businesses. */
import { BusinessError, editBusiness, type Business, type BusinessPatch } from '../domain/index.ts';
import { DEVICE_KEY, systemDeps, type Deps, type TalaKitaDB } from './db.ts';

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

/** Settings → Businesses (F1-07). */
export async function updateBusiness(db: TalaKitaDB, id: string, patch: BusinessPatch, deps: Deps = systemDeps): Promise<Business> {
  return db.transaction('rw', db.businesses, async () => {
    const current = await db.businesses.get(id);
    if (!current) throw new BusinessError('business not found');
    const next = editBusiness(current, patch, deps.now());
    if (next !== current) await db.businesses.put(next);
    return next;
  });
}
