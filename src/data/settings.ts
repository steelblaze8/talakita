/** Settings, device id and key-value meta. */
import {
  SettingsError,
  cleanSettings,
  defaultSettings,
  type EditableSettings,
  type Settings,
} from '../domain/index.ts';
import { SETTINGS_KEY, systemDeps, type Deps, type TalaKitaDB } from './db.ts';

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

/** null until onboarding has saved settings. */
export async function getSettings(db: TalaKitaDB): Promise<Settings | null> {
  return (await db.settings.get(SETTINGS_KEY)) ?? null;
}

/** Saves the full settings record (onboarding). deviceId comes from this install. */
export async function saveSettings(db: TalaKitaDB, input: EditableSettings, deps: Deps = systemDeps): Promise<Settings> {
  const deviceId = await getOrCreateDeviceId(db, deps);
  const settings = cleanSettings({ ...input, deviceId });
  await db.settings.put(settings, SETTINGS_KEY);
  return settings;
}

/** Changes some settings. Fails if onboarding hasn't saved settings yet. */
export async function updateSettings(db: TalaKitaDB, patch: Partial<EditableSettings>): Promise<Settings> {
  return db.transaction('rw', db.settings, async () => {
    const current = await db.settings.get(SETTINGS_KEY);
    if (!current) throw new SettingsError('settings have not been set up yet');
    const next = cleanSettings({ ...current, ...patch, deviceId: current.deviceId });
    await db.settings.put(next, SETTINGS_KEY);
    return next;
  });
}

/** Settings for screens that may render before onboarding (never null). */
export async function getSettingsOrDefault(db: TalaKitaDB, deps: Deps = systemDeps): Promise<Settings> {
  return (await getSettings(db)) ?? defaultSettings(await getOrCreateDeviceId(db, deps));
}
