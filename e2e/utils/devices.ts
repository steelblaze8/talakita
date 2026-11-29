/** The two phones every E2E test runs on (HANDOFF_v3 §1.3). Shared by the config and the phoneA/phoneB fixtures. */
import { devices } from '@playwright/test';

export const PORT = 4173;
export const BASE_URL = `http://localhost:${PORT}/`;

export const PHONES = {
  android: devices['Pixel 7'],
  iphone: devices['iPhone 14'],
} as const;

export type PhoneName = keyof typeof PHONES;

export const isPhoneName = (name: string): name is PhoneName => name in PHONES;
