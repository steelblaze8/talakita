/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** "true" turns on Cloud sync (HANDOFF_E9 §2). Anything else, or unset: off, the app behaves as before. */
  readonly VITE_SYNC_ENABLED?: string;
  /** Dexie Cloud database URL (not secret), e.g. https://xxxxxxxx.dexie.cloud. */
  readonly VITE_DEXIE_CLOUD_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

declare const __APP_VERSION__: string;
/** Manila date of the build, YYYY-MM-DD (vite.config.ts). */
declare const __BUILD_DATE__: string;
