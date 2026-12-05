/**
 * Cloud sync screens (HANDOFF_E9 §6, §9.2) against the in-memory FakeAdapter:
 * sign-in with an emailed code, creating a store, inviting, signing out.
 * The real service is covered by @sync-live (M5) and the manual test.
 */
import { BRAND } from '../../../src/config/brand.ts';
import { FAKE_CODE } from '../../../src/sync/fake.ts';
import { expect, test } from '../../fixtures/index.ts';

const OWNER = 'owner@example.com';

test.describe('cloud sync', () => {
  test.beforeEach(async ({ fakeSync }) => {
    await fakeSync();
  });

  test('sign in with an emailed code, create the store, and see what was sent', { tag: '@regression' }, async ({ seedApp, app }) => {
    await seedApp({
      orders: (p) => [
        { lines: [{ product: p('Pancit'), discount: 'senior' }], beneficiaries: [{ type: 'senior', name: 'Lola Nena', idNumber: 'SC-1' }] },
        { lines: [{ product: p('Lomi') }] },
      ],
    });
    const sync = app.settings.cloudSync;
    await app.settings.open();
    await sync.signIn(OWNER, FAKE_CODE);
    await expect(sync.signedInAs).toContainText(OWNER);
    await expect(sync.status).toContainText('Synced');

    await expect(sync.storeName).toHaveValue("Aling Nena's Carinderia"); // the business name
    await sync.createStore();
    await expect(sync.uploadSummary).toHaveText(
      "Sent to Aling Nena's Carinderia: 3 menu items, 2 sales, 0 day closes. Senior/PWD names and IDs of 1 sale stayed on this phone.",
    );
    await expect(sync.store).toHaveText("Store: Aling Nena's Carinderia · You are an owner");
  });

  test('a wrong code explains itself; cancel goes back to the email step', { tag: '@regression' }, async ({ seededMenu: _menu, app }) => {
    const sync = app.settings.cloudSync;
    await app.settings.open();
    await sync.requestCode('not-an-email');
    await expect(sync.error).toHaveText('Enter an email address like name@gmail.com.');

    await sync.requestCode(OWNER);
    await sync.enterCode('000000');
    await expect(sync.error).toHaveText('That code is not right. Check the email and try again.');
    await sync.cancelButton.click();
    await expect(sync.sendCodeButton).toBeVisible();
  });

  test('the owner invites staff, sees them as invited, and can remove them', { tag: '@regression' }, async ({ seededMenu: _menu, app }) => {
    const sync = app.settings.cloudSync;
    await app.settings.open();
    await sync.signIn(OWNER, FAKE_CODE);
    await sync.createStore('Store');
    await sync.invite('Staff@Example.com');
    await expect(sync.notice).toHaveText('Invitation sent to staff@example.com.');
    await expect(sync.member('staff@example.com')).toHaveText(/staff@example.com · Staff · Invited/);
    await sync.invite('staff@example.com');
    await expect(sync.error).toHaveText('staff@example.com is already invited.');
    await sync.removeButton('staff@example.com').click();
    await expect(sync.member('staff@example.com')).toHaveCount(0);
  });

  test('signing out asks first, then shows sign-in again; sales stay on the phone', { tag: '@regression' }, async ({ withOrders, app }) => {
    await withOrders(2);
    const sync = app.settings.cloudSync;
    await app.settings.open();
    await sync.signIn(OWNER, FAKE_CODE);
    await sync.signOutButton.click();
    await expect(sync.signOutNote).toContainText('Senior/PWD details and this phone');
    await sync.confirmSignOutButton.click();
    await expect(sync.sendCodeButton).toBeVisible();

    await app.history.open();
    await expect(app.history.latestOrders).toHaveCount(2);
  });
});

test('without cloud sync in the build, Settings has no Cloud sync section', { tag: '@regression' }, async ({ seededMenu: _menu, app }) => {
  await app.settings.open();
  await expect(app.settings.about.root).toContainText(BRAND.appName);
  await expect(app.settings.cloudSync.root).toHaveCount(0);
});
