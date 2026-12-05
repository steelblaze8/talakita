/** First launch with no setup screens (specs/v4 F7-01, F7-06). */
import { describe, expect, it } from 'vitest';
import { exportBackup, importFile } from './backup.ts';
import { menuOf } from './seed.ts';
import { dismissTip, firstLaunch, getSettings, updateSettings } from './settings.ts';
import { freshDb, onboardedDb, testDeps } from './testing/setup.ts';

describe('first launch', () => {
  it('[F7-01] saves the defaults and both menus without asking; running again changes nothing', async () => {
    const deps = testDeps();
    const db = freshDb();
    expect(await firstLaunch(db, deps)).toBe(true);
    expect(await getSettings(db)).toMatchObject({
      businessName: "Grumpy's",
      staffName: 'Main phone',
      taxRegime: 'unset',
      taxBase: 'gross',
      menuOwner: true,
      onboardingDone: true,
      tipsShown: [],
    });
    expect((await menuOf(db, 'grumpys')).length).toBe(37);
    expect(await firstLaunch(db, deps)).toBe(false);
    expect(await db.products.count()).toBe(42);
  });

  it('[F7-01] leaves a phone that is already set up alone', async () => {
    const deps = testDeps();
    const db = await onboardedDb(deps);
    expect(await firstLaunch(db, deps)).toBe(false);
    expect((await getSettings(db))?.businessName).toBe("Aling Nena's Carinderia");
    expect(await db.products.count()).toBe(0);
  });

  it('[F7-01] restoring a full backup on first-launch defaults takes its settings; after a Settings change it only merges', async () => {
    const deps = testDeps();
    const old = await onboardedDb(deps, { taxRegime: 'eight' });
    const file = JSON.stringify(await exportBackup(old, deps));

    const fresh = freshDb();
    await firstLaunch(fresh, testDeps('2026-05-01T00:00:00.000Z', 'new'));
    expect(await importFile(fresh, file, deps)).toMatchObject({ ok: true });
    expect(await getSettings(fresh)).toMatchObject({ businessName: "Aling Nena's Carinderia", staffName: "Ana's phone", taxRegime: 'eight', deviceId: 'new-1' });

    const changed = freshDb();
    await firstLaunch(changed, testDeps('2026-05-01T00:00:00.000Z', 'c'));
    await updateSettings(changed, { businessName: 'My stall' }, deps);
    await importFile(changed, file, deps);
    expect(await getSettings(changed)).toMatchObject({ businessName: 'My stall', taxRegime: 'unset' });
  });
});

describe('first-launch tips', () => {
  it('[F7-06] a dismissed tip is remembered on this phone and never comes back', async () => {
    const deps = testDeps();
    const db = freshDb();
    await firstLaunch(db, deps);
    await dismissTip(db, 'switcher');
    await dismissTip(db, 'switcher');
    expect((await getSettings(db))?.tipsShown).toEqual(['switcher']);
    await dismissTip(db, 'unpaid');
    expect((await getSettings(db))?.tipsShown).toEqual(['switcher', 'unpaid']);
  });
});
