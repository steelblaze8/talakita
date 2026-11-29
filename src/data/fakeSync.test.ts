/**
 * Two phones syncing through the FakeCloud with real local databases
 * (HANDOFF_E9 §10 success criteria, provider-independent). Dexie Cloud does the
 * same job for real; this proves TalaKita's side: what is sent, merge results,
 * and that Senior/PWD details never leave the phone.
 */
import { describe, expect, it } from 'vitest';
import { summarizeSales, type CartLine } from '../domain/index.ts';
import { FAKE_CODE, FakeCloud, createFakeAdapter } from '../sync/fake.ts';
import type { SyncAdapter } from '../sync/types.ts';
import type { TalaKitaDB } from './db.ts';
import { listOrders, recordSale, voidOrderById } from './orders.ts';
import { addProduct, listProducts, updateProduct } from './products.ts';
import { applySyncedRows, countLocal, getLastSyncedAt, syncedChangesSince } from './syncSupport.ts';
import { recordPhoneSync } from './phoneSyncs.ts';
import { onboardedDb, testDeps } from './testing/setup.ts';

const lola = [{ type: 'senior' as const, name: 'Lola Nena', idNumber: 'SC-12345' }];

function phone(db: TalaKitaDB, cloud: FakeCloud, online: { value: boolean }) {
  return createFakeAdapter(cloud, {
    isOnline: () => online.value,
    countLocal: (whole) => countLocal(db, whole),
    local: {
      changesSince: (since) => syncedChangesSince(db, since),
      apply: (changes) => applySyncedRows(db, changes),
      recordSync: (at) => recordPhoneSync(db, at),
      lastSyncedAt: () => getLastSyncedAt(db),
    },
  });
}

async function signIn(a: SyncAdapter, email: string) {
  await a.signIn(email);
  await a.submitCode(FAKE_CODE);
}

const total = async (db: TalaKitaDB) => summarizeSales(await listOrders(db), { fromKey: '2000-01-01', toKey: '2999-12-31' });

async function twoPhones() {
  const cloud = new FakeCloud();
  const depsA = testDeps('2026-11-29T01:00:00.000Z', 'a');
  const depsB = testDeps('2026-11-29T01:00:00.000Z', 'b');
  const dbA = await onboardedDb(depsA, { staffName: 'A' });
  const dbB = await onboardedDb(depsB, { staffName: 'B', menuOwner: false });
  const onA = { value: true };
  const onB = { value: true };
  const A = phone(dbA, cloud, onA);
  const B = phone(dbB, cloud, onB);
  const pancit = await addProduct(dbA, { name: 'Pancit', priceCentavos: 12_000, category: 'Meals' }, depsA);
  const line = (qty = 1, senior = false): CartLine => ({
    productId: pancit.id,
    productName: 'Pancit',
    unitPriceCentavos: 12_000,
    qty,
    discountType: senior ? 'senior' : 'none',
  });
  return { cloud, dbA, dbB, depsA, depsB, onA, onB, A, B, pancit, line };
}

/** Owner A creates the store, invites B as staff, B joins. */
async function joined(t: Awaited<ReturnType<typeof twoPhones>>) {
  await signIn(t.A, 'owner@example.com');
  await t.A.createStore('Store');
  await t.A.inviteMember(t.A.store.get()!.id, 'staff@example.com', 'staff');
  await signIn(t.B, 'staff@example.com');
  return t.B.acceptInvite(t.A.store.get()!.id);
}

describe('two phones through the fake cloud', () => {
  it('the second phone gets the menu and the sales; Senior/PWD details never leave the phone that took them', async () => {
    const t = await twoPhones();
    const { order } = await recordSale(t.dbA, { lines: [t.line(1, true)], beneficiaries: lola }, t.depsA);
    const summary = await joined(t);
    expect(summary).toMatchObject({ storeName: 'Store', products: 0 });

    expect((await listProducts(t.dbB)).map((p) => p.name)).toEqual(['Pancit']);
    const onB = (await listOrders(t.dbB)).find((o) => o.id === order.id);
    expect(onB).toMatchObject({ netCentavos: order.netCentavos, beneficiaries: [] }); // the sale, not the names
    expect((await listOrders(t.dbA)).find((o) => o.id === order.id)?.beneficiaries).toEqual(lola);

    const everything = JSON.stringify(t.cloud.pushed);
    expect(everything).toContain(order.id);
    expect(everything).not.toContain('Lola Nena');
    expect(everything).not.toContain('SC-12345');
    expect(everything).not.toContain('beneficiaries');
  });

  it('both offline, both sell, reconnect: identical totals and no duplicates', async () => {
    const t = await twoPhones();
    await joined(t);
    t.onA.value = false;
    t.onB.value = false;
    for (let i = 0; i < 5; i++) await recordSale(t.dbA, { lines: [t.line()] }, t.depsA);
    for (let i = 0; i < 3; i++) await recordSale(t.dbB, { lines: [t.line(2)] }, t.depsB);
    await t.A.syncNow();
    expect(t.A.status.get().phase).toBe('offline');

    t.onA.value = true;
    t.onB.value = true;
    await t.A.syncNow();
    await t.B.syncNow();
    await t.A.syncNow();
    expect(await total(t.dbA)).toEqual(await total(t.dbB));
    expect((await total(t.dbA)).orderCount).toBe(8);
    expect(await t.dbA.orders.count()).toBe(8);
    expect(await t.dbB.orders.count()).toBe(8);
    expect(t.A.status.get().phase).toBe('synced');
  });

  it('a void on the staff phone reaches the owner; a price edit on the owner phone reaches staff', async () => {
    const t = await twoPhones();
    await joined(t);
    const { order } = await recordSale(t.dbB, { lines: [t.line()] }, t.depsB);
    await t.B.syncNow();
    await t.A.syncNow();
    t.depsB.advance(60 * 60_000);
    await voidOrderById(t.dbB, order.id, 'Entered twice', t.depsB);
    t.depsA.advance(60 * 60_000);
    await updateProduct(t.dbA, t.pancit.id, { priceCentavos: 13_000 }, t.depsA);
    await t.B.syncNow();
    await t.A.syncNow();
    await t.B.syncNow();
    expect((await listOrders(t.dbA)).find((o) => o.id === order.id)).toMatchObject({ voided: true, voidReason: 'Entered twice' });
    expect((await listProducts(t.dbB))[0]?.priceCentavos).toBe(13_000);
  });

  it('staff can’t change the menu: the push is refused and nothing of it is stored', async () => {
    const t = await twoPhones();
    await joined(t);
    t.depsB.advance(60 * 60_000);
    await updateProduct(t.dbB, t.pancit.id, { priceCentavos: 1 }, t.depsB);
    await t.B.syncNow(); // staff phones only send sales, so this is not even sent…
    await t.A.syncNow();
    expect((await listProducts(t.dbA))[0]?.priceCentavos).toBe(12_000);
    // …and the cloud itself refuses it when a staff phone tries.
    const storeId = t.A.store.get()!.id;
    const staffId = (await t.cloud.signIn('staff@example.com')).id;
    await expect(t.cloud.push(staffId, storeId, { products: [{ id: t.pancit.id, priceCentavos: 1 }] })).rejects.toThrow('Staff can’t change products');
    await expect(t.cloud.push(staffId, storeId, { orders: [{ id: 'new-order', updatedAt: 'z' }] })).resolves.toBeUndefined();
  });

  it('signing in again uploads nothing twice; signing out keeps every sale on the phone', async () => {
    const t = await twoPhones();
    await recordSale(t.dbA, { lines: [t.line()] }, t.depsA);
    await joined(t);
    await t.A.signOut();
    expect(await t.dbA.orders.count()).toBe(1);
    expect(t.A.status.get()).toEqual({ phase: 'signed-out' });
    await recordSale(t.dbA, { lines: [t.line()] }, t.depsA); // sold while signed out
    await signIn(t.A, 'owner@example.com');
    await t.B.syncNow();
    expect(await t.dbB.orders.count()).toBe(2);
    const stored = t.cloud.records.get(t.A.store.get()!.id)!.get('orders')!;
    expect(stored.size).toBe(2);
  });
});
