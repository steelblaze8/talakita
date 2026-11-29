/**
 * Cloud sync build switch (HANDOFF_E9 §2). Off unless the build sets
 * VITE_SYNC_ENABLED=true and a database URL. When off, the Dexie Cloud addon
 * is never loaded and the app behaves exactly as before.
 */
const url = import.meta.env.VITE_DEXIE_CLOUD_URL?.trim() ?? '';

export const SYNC_CONFIG = {
  enabled: import.meta.env.VITE_SYNC_ENABLED === 'true' && url.startsWith('https://'),
  databaseUrl: url,
} as const;
