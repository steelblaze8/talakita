/**
 * @sync-live (HANDOFF_E9 §9.2): owner and staff phones sharing a store through
 * the real Dexie Cloud service. Demo users (e2e/live/demo-users.json) sign in
 * without email codes. The store persists between runs (ensureStore), so the
 * checks compare the two phones with each other (identical totals) rather than
 * fixed counts. Run with `npm run e2e:live`; never in CI.
 */
import { DEVICE_B } from '../data/builders.ts';
import { expect, test } from '../fixtures/index.ts';
import { acceptInvites, ensureStore, recordSyncTraffic, setPrice, signInDemo } from '../utils/cloud.ts';

const OWNER = 'owner@demo.local';
const STAFF = 'staff@demo.local';

test('owner and staff phones end with identical totals; voids travel; names and staff menu edits do not', { tag: '@sync-live' }, async ({ phoneA: a, phoneB: b, seedOn }) => {
  const sentByA = recordSyncTraffic(a.page);
  const sentByB = recordSyncTraffic(b.page);

  await seedOn(a, {
    orders: (p) => [
      { lines: [{ product: p('Pancit'), discount: 'senior' }], beneficiaries: [{ type: 'senior', name: 'Lola Live', idNumber: 'SC-LIVE-1' }] },
    ],
  });
  await seedOn(b, { menu: [], settings: { deviceId: DEVICE_B, staffName: "Ben's phone", menuOwner: false } });

  // Owner signs in: its phone joins its store (the seeded sale is claimed into it).
  await signInDemo(a.page, OWNER);
  const store = await ensureStore(a.page, STAFF);
  await a.settings.open();
  await expect(a.settings.cloudSync.store).toHaveText(`Store: ${store} · You are an owner`);

  // Staff signs in on an empty phone and joins (the invite screen itself was run live in M5, D52): the menu and the sales arrive.
  await signInDemo(b.page, STAFF);
  await acceptInvites(b.page);
  await b.settings.open();
  await expect(b.settings.cloudSync.store).toHaveText(`Store: ${store} · You are staff`);
  await b.order.open();
  await expect(b.order.productTile('Pancit')).toBeVisible();

  // A staff sale, a staff void of an owner sale, an owner sale.
  await b.recordSale(['Lomi']);
  await a.recordSale(['Pancit']);
  await b.voidOrderAt(0, 'Live void');

  // Identical totals on both phones.
  await a.reports.open();
  await b.reports.open();
  const summaries = async () => [await a.reports.summary.textContent(), await b.reports.summary.textContent()];
  await expect.poll(async () => new Set(await summaries()).size, { timeout: 60_000 }).toBe(1);
  await expect(b.reports.voided).not.toHaveText(/^0 /);

  // Staff changes a price on the phone: the store's price stays on both phones.
  await setPrice(b.page, 'Pancit', 100);
  await b.recordSale([{ name: 'Iced tea', category: 'Drinks' }]);
  await a.order.open();
  await expect(a.order.productTile('Pancit')).toContainText('₱120.00');
  await b.order.open();
  await expect(b.order.productTile('Pancit')).toContainText('₱120.00');

  // Senior/PWD details never left phone A.
  const sent = [...sentByA, ...sentByB].join('\n');
  expect(sent).toContain('Lomi');
  expect(sent).not.toContain('Lola Live');
  expect(sent).not.toContain('SC-LIVE-1');

  // Sign-out keeps everything on the staff phone.
  await b.history.open();
  const before = await b.history.latestOrders.count();
  await b.settings.open();
  await b.settings.cloudSync.signOut();
  await expect(b.settings.cloudSync.sendCodeButton).toBeVisible();
  await b.history.open();
  await expect(b.history.latestOrders).toHaveCount(before);
});
