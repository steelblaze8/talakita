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
  type StoreSettings,
} from '../domain/index.ts';
import { DEVICE_KEY, SEED_MENU, systemDeps, type Deps, type TalaKitaDB } from './db.ts';
import { seedMenus } from './seed.ts';

export const META_KEYS = {
  deviceId: 'deviceId',
  lastBackupAt: 'lastBackupAt',
  lastImportAt: 'lastImportAt',
  /** Cloud sync: id of the store this phone belongs to (HANDOFF_E9 §6). */
  storeId: 'storeId',
  /** Cloud sync: local copy of the store settings, kept when signing out clears the synced tables. */
  storeSettingsCopy: 'storeSettingsCopy',
  /** Cloud sync: when sign-out put the store's data back on the phone (dropSignedOutCopies). */
  signedOutAt: 'signedOutAt',
  /** Set while the settings are still the first-launch defaults (specs/v4 F7-01); any Settings change clears it. */
  firstLaunchDefaults: 'firstLaunchDefaults',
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

/** Dexie Cloud's sharing field on synced rows. Read here only to pick the right row; never business data. */
const realmOf = (row: object): string | undefined => (row as { realmId?: string }).realmId;

/**
 * The store's settings. A phone that joined a store can hold two rows (its own
 * from before, and the store's); the store's wins. Signed out, the rows are
 * gone (sign-out clears synced tables) and the local copy stands in.
 */
export async function getStoreSettings(db: TalaKitaDB): Promise<StoreSettings | undefined> {
  const [rows, storeId, copy] = await Promise.all([
    db.storeSettings.toArray(),
    getMeta(db, META_KEYS.storeId),
    getMeta(db, META_KEYS.storeSettingsCopy),
  ]);
  const row = (storeId !== undefined ? rows.find((r) => realmOf(r) === storeId) : undefined) ?? rows[0];
  if (row) return row;
  return copy ? (JSON.parse(copy) as StoreSettings) : undefined;
}

const storeRow = getStoreSettings;

/** null until onboarding has saved settings. */
export async function getSettings(db: TalaKitaDB): Promise<Settings | null> {
  return db.transaction('r', [db.storeSettings, db.deviceSettings, db.meta], async () => {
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
  // Merge: the device row also holds fields Settings doesn't carry (lastBusinessId, tipsShown).
  const existing = await db.deviceSettings.get(DEVICE_KEY);
  await db.deviceSettings.put({ ...existing, ...device }, DEVICE_KEY);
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

/**
 * Finishes setup: saves the settings and seeds both menus (specs/v4 F2-03,
 * v4.2), so the order screen opens with them and nothing has to be imported.
 * One transaction: a phone is never set up without its menus.
 */
export async function completeSetup(db: TalaKitaDB, input: EditableSettings, deps: Deps = systemDeps): Promise<Settings> {
  return db.transaction('rw', [db.meta, db.storeSettings, db.deviceSettings, db.products, db.businesses], async () => {
    const settings = await saveSettings(db, input, deps);
    await seedMenus(db, deps);
    return settings;
  });
}

/** Changes some settings. Fails if onboarding hasn't saved settings yet. */
export async function updateSettings(
  db: TalaKitaDB,
  patch: Partial<EditableSettings>,
  deps: Deps = systemDeps,
): Promise<Settings> {
  return db.transaction('rw', [db.storeSettings, db.deviceSettings, db.meta], async () => {
    const current = await getSettings(db);
    if (!current) throw new SettingsError('settings have not been set up yet');
    const next = cleanSettings({ ...current, ...patch, deviceId: current.deviceId });
    await writeSettings(db, next, deps);
    await db.meta.delete(META_KEYS.firstLaunchDefaults); // the seller chose these now
    return next;
  });
}

/**
 * First launch with no setup screens (specs/v4 F7-01): the overview Q9
 * defaults, changeable in Settings. The business name is the first
 * business's label ("Grumpy's").
 */
export const FIRST_LAUNCH_SETTINGS: EditableSettings = {
  businessName: SEED_MENU.businesses[0]?.label ?? 'My business',
  staffName: 'Main phone',
  taxRegime: 'unset',
  taxBase: 'gross',
  menuOwner: true,
  onboardingDone: true,
  tipsShown: [],
};

/**
 * On a phone with no settings yet: saves the first-launch defaults and seeds
 * both menus, in one transaction. Returns false (and changes nothing) when
 * the phone is already set up, so calling it on every start is safe.
 */
export async function firstLaunch(db: TalaKitaDB, deps: Deps = systemDeps): Promise<boolean> {
  return db.transaction('rw', [db.meta, db.storeSettings, db.deviceSettings, db.products, db.businesses], async () => {
    if (await getSettings(db)) return false;
    await completeSetup(db, FIRST_LAUNCH_SETTINGS, deps);
    await setMeta(db, META_KEYS.firstLaunchDefaults, deps.now());
    return true;
  });
}

/** True while nothing in Settings has been changed since first launch. */
export async function onFirstLaunchDefaults(db: TalaKitaDB): Promise<boolean> {
  return (await getMeta(db, META_KEYS.firstLaunchDefaults)) !== undefined;
}

/** Remembers on this phone that a first-launch tip was dismissed (F7-06). */
export async function dismissTip(db: TalaKitaDB, tip: string): Promise<void> {
  await db.transaction('rw', db.deviceSettings, async () => {
    const device = await db.deviceSettings.get(DEVICE_KEY);
    if (!device || device.tipsShown?.includes(tip)) return;
    await db.deviceSettings.put({ ...device, tipsShown: [...(device.tipsShown ?? []), tip] }, DEVICE_KEY);
  });
}

/** Settings for screens that may render before onboarding (never null). */
export async function getSettingsOrDefault(db: TalaKitaDB, deps: Deps = systemDeps): Promise<Settings> {
  return (await getSettings(db)) ?? defaultSettings(await getOrCreateDeviceId(db, deps));
}
