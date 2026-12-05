/** First-run setup (HANDOFF §6.1, 5 steps since specs/v4 v4.2). These specs test the setup flow itself, so they click through it. */
import { expect, test } from '../../fixtures/index.ts';
import { MENU_FILE } from '../../data/files.ts';
import { readSettings } from '../../utils/idb.ts';

test.describe('first-run setup', () => {
  test('first load shows the brand and setup step 1', { tag: '@regression' }, async ({ app, page }) => {
    await app.onboarding.open();
    await expect(app.onboarding.brandHeading).toBeVisible();
    await expect(app.onboarding.categoryLabel).toBeVisible();
    await expect(app.onboarding.stepCount(1)).toBeVisible();
    await expect(page).toHaveNoBannedWords();
  });

  test('[F2-03] full setup lands on the order screen with the menus, and persists', { tag: '@regression' }, async ({ app, page }) => {
    await app.onboarding.complete();
    await expect(app.order.today).toContainText('Today:');
    await expect(app.order.categoryTabs).toHaveText(['All', 'Breakfast', 'Classic Coffee', 'Coffee Pro', 'Milk Tea', 'Non Coffee', 'Others']);

    await page.reload();
    await expect(app.order.heading).toHaveText("Aling Nena's Carinderia");
    await expect(page).toHaveNoBannedWords();
  });

  test('names are required, and Back keeps the answers', { tag: '@regression' }, async ({ app, page }) => {
    const setup = app.onboarding;
    await setup.open();
    await expect(setup.stepCount(1)).toBeVisible();
    await expect(page).toHaveNoBannedWords();
    await setup.next();
    await expect(setup.error).toHaveText('Please fill this in.');

    await setup.enterBusinessNameWithEnterKey('Kusina ni Ana'); // Enter also advances
    await expect(setup.stepCount(2)).toBeVisible();
    await setup.back();
    await expect(setup.businessName).toHaveValue('Kusina ni Ana');
  });

  test('the tax choice is saved', { tag: '@regression' }, async ({ app, page }) => {
    await app.onboarding.complete({ tax: /8% option/ });
    expect((await readSettings(page))?.taxRegime).toBe('eight');
  });

  test('restore during setup rejects a menu file and stays on step 1', { tag: '@regression' }, async ({ app }) => {
    await app.onboarding.open();
    await app.onboarding.restoreFrom(MENU_FILE);
    await expect(app.onboarding.error).toContainText('This is not a full backup');
    await expect(app.onboarding.stepCount(1)).toBeVisible();
  });
});
