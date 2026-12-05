/**
 * @sync-live (HANDOFF_E9 §9.2): the core sync flows against the real Dexie Cloud
 * database, never in CI. Runs the dev server, which has sync on through the
 * git-ignored .env.development.local, on http://localhost:5173 (an allowed
 * origin of the database). Signs in with Dexie Cloud demo users (no emails, no
 * seats) imported from e2e/live/demo-users.json. Run: npm run e2e:live
 */
import { defineConfig } from '@playwright/test';
import { PHONES } from './e2e/utils/devices.ts';

const LIVE_URL = 'http://localhost:5173/';

export default defineConfig({
  testDir: './e2e/live',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 120_000,
  expect: { timeout: 30_000 }, // a sync round trip, not a render
  reporter: 'list',
  use: { baseURL: LIVE_URL, trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  projects: [{ name: 'android', use: { ...PHONES.android, baseURL: LIVE_URL } }],
  webServer: {
    command: 'npm run dev -- --port 5173 --strictPort',
    url: LIVE_URL,
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
