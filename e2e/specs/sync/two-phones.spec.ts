/**
 * Two phones sharing one store through the FakeAdapter (HANDOFF_E9 §9.2): the
 * second phone receives the menu and the sales, voids travel, Senior/PWD details
 * stay on the phone that took them, and the status chip follows the connection.
 * Both phones talk to the same fakeCloud in the test process.
 */
import { FAKE_CODE } from '../../../src/sync/fake.ts';
import { DEVICE_B } from '../../data/builders.ts';
import { manilaDateKey } from '../../utils/manila.ts';
import { aLogoPng } from '../../data/logoPng.ts';
import { expect, test } from '../../fixtures/index.ts';
import type { App } from '../../pages/App.ts';

const OWNER = 'owner@example.com';
const STAFF = 'staff@example.com';
const STORE = "Aling Nena's Carinderia";

/** Owner A creates the store and invites staff; B signs in and joins. */
async function shareStore(a: App, b: App) {
  await a.settings.open();
  await a.settings.cloudSync.signIn(OWNER, FAKE_CODE);
  await a.settings.cloudSync.createStore();
  await a.settings.cloudSync.invite(STAFF);
  await b.settings.open();
  await b.settings.cloudSync.signIn(STAFF, FAKE_CODE);
  await b.settings.cloudSync.joinButton(STORE).click();
  await expect(b.settings.cloudSync.store).toHaveText(`Store: ${STORE} · You are staff`);
}

test.describe('two phones, one store', () => {
  test.beforeEach(async ({ phoneA, phoneB, fakeSync }) => {
    await fakeSync(phoneA);
    await fakeSync(phoneB);
  });

  test('the second phone gets the menu and the sales, but never the Senior/PWD names', { tag: '@regression' }, async ({ phoneA: a, phoneB: b, seedOn, fakeCloud }) => {
    await seedOn(a, {
      orders: (p) => [
        { lines: [{ product: p('Pancit'), discount: 'senior' }], beneficiaries: [{ type: 'senior', name: 'Lola Nena', idNumber: 'SC-12345' }] },
      ],
    });
    await seedOn(b, { menu: [], settings: { deviceId: DEVICE_B, staffName: "Ben's phone", menuOwner: false } });
    await shareStore(a, b);

    await b.order.open();
    await expect(b.order.productTile('Pancit')).toBeVisible();
    await b.history.open();
    await expect(b.history.latestOrders).toHaveCount(1);

    // The Senior/PWD log on B shows the discounted sale, with the details on A's phone.
    await b.reports.open();
    await expect(b.reports.seniorPwdLogRow(1)).toContainText("Recorded on Ana's phone");
    await a.reports.open();
    await expect(a.reports.seniorPwdLogRow(1)).toContainText('Lola Nena');

    const sent = JSON.stringify(fakeCloud.pushed);
    expect(sent).not.toContain('Lola Nena');
    expect(sent).not.toContain('SC-12345');
  });

  test('[F8-20] a slip logo added on the owner phone reaches the staff phone, and so does removing it', { tag: '@regression' }, async ({ phoneA: a, phoneB: b, seedOn }) => {
    await seedOn(a);
    await seedOn(b, { menu: [], settings: { deviceId: DEVICE_B, staffName: "Ben's phone", menuOwner: false } });
    await shareStore(a, b);

    await a.printerSettings.open();
    await a.printerSettings.addLogo("Grumpy's", aLogoPng());
    await expect(a.printerSettings.logoPreview("Grumpy's")).toBeVisible();
    await b.printerSettings.open();
    await expect(b.printerSettings.logoPreview("Grumpy's")).toBeVisible();
    await expect(b.printerSettings.logoPreview('Food Stall')).toHaveCount(0);

    await a.printerSettings.removeLogo("Grumpy's");
    await expect(b.printerSettings.logoPreview("Grumpy's")).toHaveCount(0);
  });

  test('[F9-07][F9-14] a late entry on the staff phone reaches the owner phone on its sale day, with when it was entered', { tag: '@regression' }, async ({ phoneA: a, phoneB: b, seedOn, fakeCloud }) => {
    await seedOn(a);
    await seedOn(b, { menu: [], settings: { deviceId: DEVICE_B, staffName: "Ben's phone", menuOwner: false } });
    await shareStore(a, b);
    const yesterday = manilaDateKey(-1);

    await b.order.open();
    await b.order.tapProduct('Pancit');
    await b.order.cart.review();
    await b.review.recordFor(yesterday, '12:00');
    await b.review.save();
    await expect(b.order.savedNote).toContainText('Saved · Paid');

    await a.history.open();
    await expect(a.history.ordersOn(yesterday)).toHaveCount(1);
    await expect(a.history.ordersOn(yesterday)).toContainText('Late entry');
    await a.history.openOrderOnAnyDay(/late entry/);
    await expect(a.slip.lateEntry).toContainText(/^Late entry Entered /);
    expect(JSON.stringify(fakeCloud.pushed)).toContain('"enteredAt"');
  });

  test('a sale and a void on the staff phone reach the owner phone; reports say all phones synced', { tag: '@regression' }, async ({ phoneA: a, phoneB: b, seedOn }) => {
    await seedOn(a);
    await seedOn(b, { menu: [], settings: { deviceId: DEVICE_B, staffName: "Ben's phone", menuOwner: false } });
    await shareStore(a, b);

    await b.recordSale(['Lomi']);
    await b.recordSale(['Pancit']);
    await b.voidOrderAt(0, 'Entered twice');

    await a.history.open();
    await expect(a.history.latestOrders).toHaveCount(2);
    await expect(a.history.orderLink(/voided/)).toHaveCount(1);
    await a.reports.open();
    await expect(a.reports.netSales).toHaveText('₱10.03'); // Lomi only: the Pancit was voided
    await expect(a.reports.syncCoverage).toHaveText('All phones synced');
  });

  test('[F6-05][F6-06] a pay-later order on the staff phone shows on the owner’s Unpaid tab; paying it there clears both', { tag: '@regression' }, async ({ phoneA: a, phoneB: b, seedOn }) => {
    await seedOn(a);
    await seedOn(b, { menu: [], settings: { deviceId: DEVICE_B, staffName: "Ben's phone", menuOwner: false } });
    await shareStore(a, b);

    await b.order.open();
    await b.order.tapProduct('Pancit');
    await b.order.cart.review();
    await b.review.enterCustomer('Ate Joy');
    await b.review.payLater();
    await expect(b.order.savedNote).toContainText('Saved · Unpaid · Ate Joy · ₱120.00');

    await expect(a.nav.unpaidBadge).toHaveText('1');
    await a.unpaid.open();
    await expect(a.unpaid.customers).toHaveText(['Ate Joy']);
    await a.unpaid.openOrder('Ate Joy');
    await a.slip.markPaid('Exact');
    await expect(a.slip.status).toHaveText('PAID');

    await expect(b.nav.unpaidBadge).toHaveCount(0);
  });

  test('[F10-03][F11-05] a staff phone can change a note and take GCash for an unpaid order; the owner sees both', { tag: '@regression' }, async ({ phoneA: a, phoneB: b, seedOn }) => {
    await seedOn(a);
    await seedOn(b, { menu: [], settings: { deviceId: DEVICE_B, staffName: "Ben's phone", menuOwner: false } });
    await shareStore(a, b);

    await b.order.open();
    await b.order.tapProduct('Pancit');
    await b.order.cart.review();
    await b.review.enterCustomer('Ate Joy');
    await b.review.payLater();
    await b.unpaid.open();
    await b.unpaid.openOrder('Ate Joy');
    await b.slip.edit();
    await b.order.cart.review();
    await b.review.writeNote('Pancit', 'no egg');
    await b.review.saveChanges();
    await b.slip.markPaidButton.click();
    await b.slip.paymentSheet.payBy('GCash');
    await b.slip.paymentSheet.done();
    await expect(b.slip.paidBy).toHaveText('Paid by GCash');

    await a.history.open();
    await a.history.openOrder(/GCash/);
    await expect(a.slip.paidBy).toHaveText('Paid by GCash');
    await expect(a.slip.slip).toContainText('no egg');
  });
});

test('the status chip follows the connection, and an offline sale never waits for it', { tag: '@regression' }, async ({ seededMenu: _menu, app, fakeSync }) => {
  await fakeSync();
  await app.page.reload();
  await app.settings.open();
  await app.settings.cloudSync.signIn(OWNER, FAKE_CODE);
  await app.settings.cloudSync.createStore();
  await expect(app.syncChip.chip).toHaveText(/^Synced/);

  await app.setOnline(false);
  await expect(app.syncChip.chip).toHaveText('Offline');
  await app.recordSale(['Pancit']);
  await expect(app.syncChip.chip).toHaveText('Offline · 1 sale waiting to sync');
  await app.syncChip.openDetails();
  await expect(app.syncChip.detail).toContainText('Waiting to sync1 sale');
  await app.syncChip.closeButton.click();

  await app.setOnline(true);
  await expect(app.syncChip.chip).toHaveText(/^Synced/);
  await app.syncChip.openDetails();
  await expect(app.syncChip.detail).toContainText('Waiting to syncNothing');
});
