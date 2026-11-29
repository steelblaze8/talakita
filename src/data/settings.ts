/**
 * Settings, device id and key-value meta. Since schema v4 settings are stored
 * in two parts (store: synced; device: local); callers see one Settings record.
 */
import {
  SettingsError,
  cleanSettings,
  defaultSettings,
  joinSettings,
  splitSettings,
  type EditableSettings,
  type Settings,
} from '../domain/index.ts';
import { DEVICE_KEY, systemDeps, type Deps, type TalaKitaDB } from './db.ts';

export const META_KEYS = {
  deviceId: 'deviceId',
  lastBackupAt: 'lastBackupAt',
  lastImportAt: 'lastImportAt',
} as const;
export type MetaKey = (typeof META_KEYS)[keyof typeof META_KEYS];

export async function getMeta(db: TalaKitaDB, key: MetaKey): Promise<string | undefined> {
  return (await db.meta.get(key))?.value;
}

export async function setMeta(db: TalaKitaDB, key: MetaKey, value: string): Promise<void> {
  await db.meta.put({ key, value });
}

/** This install's id. Created once on first call; never changes afterwards. */
export async function getOrCreateDeviceId(db: TalaKitaDB, deps: Deps = systemDeps): Promise<string> {
  return db.transaction('rw', db.meta, async () => {
    const existing = await db.meta.get(META_KEYS.deviceId);
    if (existing) return existing.value;
    const id = deps.newId();
    await db.meta.add({ key: META_KEYS.deviceId, value: id });
    return id;
  });
}

/**
 * The store's settings row. One per phone today; with cloud sync (M3) the
 * phone keeps the row of the store it belongs to.
 */
function storeRow(db: TalaKitaDB) {
  return db.storeSettings.toCollection().first();
}

/** null until onboarding has saved settings. */
export async function getSettings(db: TalaKitaDB): Promise<Settings | null> {
  return db.transaction('r', [db.storeSettings, db.deviceSettings], async () => {
    const [store, device] = await Promise.all([storeRow(db), db.deviceSettings.get(DEVICE_KEY)]);
    return store && device ? joinSettings(store, device) : null;
  });
}

/**
 * Writes the device part always, the store part only when one of its fields
 * changed: once synced, rewriting an unchanged store row from a staff phone
 * could undo the owner's newer edit.
 */
async function writeSettings(db: TalaKitaDB, settings: Settings, deps: Deps): Promise<void> {
  const current = await storeRow(db);
  const { store, device } = splitSettings(settings, current?.id ?? deps.newId(), deps.now());
  const storeChanged =
    !current ||
    current.businessName !== store.businessName ||
    current.taxRegime !== store.taxRegime ||
    current.taxBase !== store.taxBase;
  if (storeChanged) await db.storeSettings.put(store);
  await db.deviceSettings.put(device, DEVICE_KEY);
}

/** Saves the full settings record (onboarding). deviceId comes from this install. */
export async function saveSettings(db: TalaKitaDB, input: EditableSettings, deps: Deps = systemDeps): Promise<Settings> {
  return db.transaction('rw', [db.meta, db.storeSettings, db.deviceSettings], async () => {
    const deviceId = await getOrCreateDeviceId(db, deps);
    const settings = cleanSettings({ ...input, deviceId });
    await writeSettings(db, settings, deps);
    return settings;
  });
}

/** Changes some settings. Fails if onboarding hasn't saved settings yet. */
export async function updateSettings(
  db: TalaKitaDB,
  patch: Partial<EditableSettings>,
  deps: Deps = systemDeps,
): Promise<Settings> {
  return db.transaction('rw', [db.storeSettings, db.deviceSettings], async () => {
    const current = await getSettings(db);
    if (!current) throw new SettingsError('settings have not been set up yet');
    const next = cleanSettings({ ...current, ...patch, deviceId: current.deviceId });
    await writeSettings(db, next, deps);
    return next;
  });
}

/** Settings for screens that may render before onboarding (never null). */
export async function getSettingsOrDefault(db: TalaKitaDB, deps: Deps = systemDeps): Promise<Settings> {
  return (await getSettings(db)) ?? defaultSettings(await getOrCreateDeviceId(db, deps));
}
