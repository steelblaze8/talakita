// Test-only helpers for the data layer. Excluded from coverage.
// fake-indexeddb is installed globally by vitest.config.ts setupFiles.
import { afterEach } from 'vitest';
import type { EditableSettings } from '../../domain/index.ts';
import { TalaKitaDB, type Deps } from '../db.ts';
import { saveSettings } from '../settings.ts';

const open: TalaKitaDB[] = [];

/** A fresh, isolated database per call. Deleted after each test. */
export function freshDb(): TalaKitaDB {
  const db = new TalaKitaDB(`test-${crypto.randomUUID()}`);
  open.push(db);
  return db;
}

afterEach(async () => {
  await Promise.all(open.splice(0).map((db) => db.delete()));
});

/** Deterministic clock (+1 minute per call) and ids. */
export function testDeps(start = '2026-04-10T02:00:00.000Z', prefix = 'id'): Deps & { advance: (ms: number) => void } {
  let t = Date.parse(start);
  let n = 0;
  return {
    now: () => {
      const iso = new Date(t).toISOString();
      t += 60_000;
      return iso;
    },
    newId: () => `${prefix}-${++n}`,
    advance: (ms) => {
      t += ms;
    },
  };
}

export const SETUP: EditableSettings = {
  businessName: "Aling Nena's Carinderia",
  staffName: "Ana's phone",
  taxRegime: 'percentage3',
  taxBase: 'gross',
  menuOwner: true,
  onboardingDone: true,
};

/** A database that has finished onboarding. */
export async function onboardedDb(deps: Deps, overrides: Partial<EditableSettings> = {}): Promise<TalaKitaDB> {
  const db = freshDb();
  await saveSettings(db, { ...SETUP, ...overrides }, deps);
  return db;
}
