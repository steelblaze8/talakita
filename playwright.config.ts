import { defineConfig } from '@playwright/test';
import { BASE_URL, PHONES } from './e2e/utils/devices.ts';

const isCI = !!process.env.CI;

export default defineConfig({
  testDir: './e2e',
  // The real-service suite has its own config (playwright.live.config.ts).
  testIgnore: ['live/**'],
  fullyParallel: true,
  forbidOnly: isCI,
  retries: isCI ? 2 : 0,
  workers: isCI ? 2 : undefined,
  reporter: isCI ? [['list'], ['html', { open: 'never' }], ['junit', { outputFile: 'test-results/junit.xml' }]] : 'list',
  use: {
    baseURL: BASE_URL,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
    serviceWorkers: 'allow',
  },
  projects: [
    { name: 'android', use: { ...PHONES.android } },
    { name: 'iphone', use: { ...PHONES.iphone } },
  ],
  // E2E always runs against the production build so the service worker is real.
  webServer: {
    command: 'npm run build && npm run preview',
    url: BASE_URL, // `npm run preview` serves on PORT
    reuseExistingServer: !isCI,
    timeout: 180_000,
    env: { VITE_BASE: '/' },
  },
});
