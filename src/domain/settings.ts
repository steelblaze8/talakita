/** Settings rules (HANDOFF §4, §6.1, §6.8). */
import type { DeviceSettings, Settings, StoreSettings } from './types.ts';

export class SettingsError extends Error {
  override name = 'SettingsError';
}

export const MAX_BUSINESS_NAME = 60;
export const MAX_STAFF_NAME = 40;

/** Settings fields the user can edit (deviceId is fixed per install). */
export type EditableSettings = Omit<Settings, 'deviceId'>;

export function defaultSettings(deviceId: string): Settings {
  return {
    businessName: '',
    staffName: '',
    deviceId,
    taxRegime: 'unset',
    taxBase: 'gross',
    menuOwner: true,
    onboardingDone: false,
  };
}

function cleanText(value: string, label: string, max: number): string {
  const v = value.trim().replace(/\s+/g, ' ');
  if (!v) throw new SettingsError(`${label} is required`);
  if (v.length > max) throw new SettingsError(`${label} is longer than ${max} characters`);
  return v;
}

/** Validates and normalises a full settings record before it is saved. */
export function cleanSettings(s: Settings): Settings {
  if (!s.deviceId) throw new SettingsError('device id is missing');
  return {
    ...s,
    businessName: cleanText(s.businessName, 'business name', MAX_BUSINESS_NAME),
    staffName: cleanText(s.staffName, 'staff / phone name', MAX_STAFF_NAME),
  };
}

/** Splits settings into the store's synced part and this phone's local part (schema v4). */
export function splitSettings(s: Settings, storeId: string, now: string): { store: StoreSettings; device: DeviceSettings } {
  return {
    store: { id: storeId, businessName: s.businessName, taxRegime: s.taxRegime, taxBase: s.taxBase, updatedAt: now },
    device: {
      deviceId: s.deviceId,
      staffName: s.staffName,
      menuOwner: s.menuOwner,
      onboardingDone: s.onboardingDone,
      ...(s.tipsShown ? { tipsShown: [...s.tipsShown] } : {}),
    },
  };
}

/** The settings the app works with, from the two stored parts. */
export function joinSettings(store: StoreSettings, device: DeviceSettings): Settings {
  return {
    businessName: store.businessName,
    taxRegime: store.taxRegime,
    taxBase: store.taxBase,
    deviceId: device.deviceId,
    staffName: device.staffName,
    menuOwner: device.menuOwner,
    onboardingDone: device.onboardingDone,
    // One-time tips this phone dismissed (specs/v4 F7-06).
    ...(device.tipsShown ? { tipsShown: [...device.tipsShown] } : {}),
  };
}
