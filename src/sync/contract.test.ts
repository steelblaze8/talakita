/**
 * Adapter contract (HANDOFF_E9 §9.1): every SyncAdapter behaves the same way
 * from the app's point of view. DexieCloudAdapter joins this suite where it
 * can run without the real service.
 */
import { describe, expect, it } from 'vitest';
import { FAKE_CODE, FakeCloud, createFakeAdapter } from './fake.ts';
import { createNoopAdapter } from './noop.ts';
import { SyncError, type Subscribable, type SyncAdapter } from './types.ts';

const values = <T>(s: Subscribable<T>) => {
  const seen: T[] = [];
  const stop = s.subscribe((v) => seen.push(v));
  return { seen, stop };
};

describe('every adapter', () => {
  const adapters: [string, () => SyncAdapter][] = [
    ['NoopAdapter', createNoopAdapter],
    ['FakeAdapter', () => createFakeAdapter(new FakeCloud())],
  ];

  it.each(adapters)('%s starts signed out, with no store and no invites', (_name, make) => {
    const a = make();
    expect(a.user.get()).toBeNull();
    expect(a.store.get()).toBeNull();
    expect(a.invites.get()).toEqual([]);
    expect(a.signInStep.get()).toEqual({ kind: 'idle' });
    expect(['off', 'signed-out']).toContain(a.status.get().phase);
  });

  it.each(adapters)('%s: sign-out and sync-now are always safe, even signed out', async (_name, make) => {
    const a = make();
    await expect(a.syncNow()).resolves.toBeUndefined();
    await expect(a.signOut()).resolves.toBeUndefined();
    expect(a.user.get()).toBeNull();
  });

  it.each(adapters)('%s: subscribe gets the current value at once and stops cleanly', (_name, make) => {
    const a = make();
    const { seen, stop } = values(a.status);
    expect(seen).toHaveLength(1);
    stop();
  });
});

describe('NoopAdapter', () => {
  it('is disabled and refuses account actions with a plain message', async () => {
    const a = createNoopAdapter();
    expect(a.isEnabled()).toBe(false);
    await expect(a.signIn('a@b.co')).rejects.toThrow(SyncError);
    await expect(a.createStore('X')).rejects.toThrow('Cloud sync is not available in this version.');
    await expect(a.listMembers('s')).resolves.toEqual([]);
    expect(a.status.get()).toEqual({ phase: 'off' });
    a.cancelSignIn(); // harmless
    expect(a.signInStep.get()).toEqual({ kind: 'idle' });
  });
});

describe('FakeAdapter', () => {
  const clock = () => {
    let t = Date.parse('2026-11-29T10:00:00.000Z');
    return () => new Date((t += 1000)).toISOString();
  };

  async function signedIn(cloud: FakeCloud, email: string) {
    const a = createFakeAdapter(cloud, { now: clock() });
    await a.signIn(email);
    await a.submitCode(FAKE_CODE);
    return a;
  }

  it('sign-in: email → code → signed in and synced; a wrong code or bad email explains itself', async () => {
    const a = createFakeAdapter(new FakeCloud(), { now: clock() });
    const steps = values(a.signInStep);
    await a.signIn('not-an-email');
    expect(a.signInStep.get()).toEqual({ kind: 'email', error: 'Enter an email address like name@gmail.com.' });
    await a.signIn(' Owner@Example.com ');
    expect(a.signInStep.get()).toEqual({ kind: 'code', email: 'owner@example.com' });
    await a.submitCode('000000');
    expect(a.signInStep.get()).toMatchObject({ kind: 'code', error: expect.stringContaining('not right') });
    await a.submitCode(FAKE_CODE);
    expect(a.user.get()).toMatchObject({ email: 'owner@example.com' });
    expect(a.status.get()).toMatchObject({ phase: 'synced', lastSyncedAt: expect.any(String) });
    expect(steps.seen.map((s) => s.kind)).toEqual(['idle', 'email', 'code', 'code', 'done']);
  });

  it('cancel goes back to idle; submitting without an email first is refused', async () => {
    const a = createFakeAdapter(new FakeCloud());
    await expect(a.submitCode(FAKE_CODE)).rejects.toThrow('Start by entering your email.');
    await a.signIn('a@b.co');
    a.cancelSignIn();
    expect(a.signInStep.get()).toEqual({ kind: 'idle' });
  });

  it('offline: sign-in can’t start, and sync-now reports offline instead of failing', async () => {
    const cloud = new FakeCloud();
    const a = await signedIn(cloud, 'owner@example.com');
    cloud.online = false;
    await a.syncNow();
    expect(a.status.get().phase).toBe('offline');
    expect(a.status.get().lastSyncedAt).toBeDefined(); // the last good sync is remembered
    const b = createFakeAdapter(cloud);
    await expect(b.signIn('b@example.com')).rejects.toThrow('No internet');
    cloud.online = true;
    await a.syncNow();
    expect(a.status.get().phase).toBe('synced');
  });

  it('owner creates a store, invites staff; staff accepts and both see the store', async () => {
    const cloud = new FakeCloud();
    const owner = await signedIn(cloud, 'owner@example.com');
    const summary = await owner.createStore("  Aling Nena's ");
    expect(summary).toEqual({ storeName: "Aling Nena's", products: 0, sales: 0, dayCloses: 0, detailsKeptOnPhone: 0 });
    const store = owner.store.get()!;
    expect(store).toEqual({ id: expect.any(String), name: "Aling Nena's", role: 'owner' });
    await expect(owner.createStore('Second')).rejects.toThrow('already part of a store');

    await owner.inviteMember(store.id, 'Staff@Example.com', 'staff');
    await expect(owner.inviteMember(store.id, 'staff@example.com', 'staff')).rejects.toThrow('already invited');
    const staff = await signedIn(cloud, 'staff@example.com');
    expect(staff.invites.get()).toEqual([{ storeId: store.id, storeName: "Aling Nena's" }]);
    expect(staff.store.get()).toBeNull();

    expect(await staff.acceptInvite(store.id)).toMatchObject({ storeName: "Aling Nena's" });
    expect(staff.invites.get()).toEqual([]);
    expect(staff.store.get()).toEqual({ ...store, role: 'staff' });
    expect(await owner.listMembers(store.id)).toEqual([
      { id: expect.any(String), email: 'staff@example.com', role: 'staff', accepted: true },
    ]);
  });

  it('only the owner manages members; removing a member takes the store away from them', async () => {
    const cloud = new FakeCloud();
    const owner = await signedIn(cloud, 'owner@example.com');
    await owner.createStore('Store');
    const store = owner.store.get()!;
    await owner.inviteMember(store.id, 'staff@example.com', 'staff');
    const staff = await signedIn(cloud, 'staff@example.com');
    await staff.acceptInvite(store.id);

    await expect(staff.inviteMember(store.id, 'x@example.com', 'staff')).rejects.toThrow('Only the store owner');
    const [member] = await owner.listMembers(store.id);
    await expect(staff.removeMember(store.id, member!.id)).rejects.toThrow('Only the store owner');
    await owner.removeMember(store.id, member!.id);
    expect(staff.store.get()).toBeNull();
    await expect(staff.listMembers(store.id)).rejects.toThrow('not a member');
  });

  it('rejecting an invitation removes it', async () => {
    const cloud = new FakeCloud();
    const owner = await signedIn(cloud, 'owner@example.com');
    await owner.createStore('Store');
    const store = owner.store.get()!;
    await owner.inviteMember(store.id, 'staff@example.com', 'staff');
    const staff = await signedIn(cloud, 'staff@example.com');
    await staff.rejectInvite(store.id);
    expect(staff.invites.get()).toEqual([]);
    expect(await owner.listMembers(store.id)).toEqual([]);
    await expect(staff.acceptInvite(store.id)).rejects.toThrow('no longer open');
  });

  it('is enabled; cancel after signing in changes nothing; account actions need a signed-in user', async () => {
    const cloud = new FakeCloud();
    const a = await signedIn(cloud, 'owner@example.com');
    expect(a.isEnabled()).toBe(true);
    a.cancelSignIn();
    expect(a.signInStep.get()).toEqual({ kind: 'done' });

    const stranger = createFakeAdapter(cloud);
    await expect(stranger.createStore('X')).rejects.toThrow('Sign in first.');
    await expect(stranger.acceptInvite('store-1')).rejects.toThrow('Sign in first.');
  });

  it('account actions need the internet; bad invite emails and unknown members are handled', async () => {
    const cloud = new FakeCloud();
    const owner = await signedIn(cloud, 'owner@example.com');
    await owner.createStore('Store');
    const store = owner.store.get()!;
    await expect(owner.inviteMember(store.id, 'nope', 'staff')).rejects.toThrow('Enter an email address');
    await owner.removeMember(store.id, 'mbr-unknown'); // nothing to remove: no error
    cloud.online = false;
    await expect(owner.createStore('Second')).rejects.toThrow('No internet');
    await expect(owner.listMembers(store.id)).rejects.toThrow('No internet');
    await expect(owner.inviteMember(store.id, 's@example.com', 'staff')).rejects.toThrow('No internet');
  });

  it('an invite to a store that no longer exists still shows, without a name', async () => {
    const cloud = new FakeCloud();
    const owner = await signedIn(cloud, 'owner@example.com');
    await owner.createStore('Store');
    const store = owner.store.get()!;
    await owner.inviteMember(store.id, 'staff@example.com', 'staff');
    cloud.stores.delete(store.id);
    const staff = await signedIn(cloud, 'staff@example.com');
    expect(staff.invites.get()).toEqual([{ storeId: store.id, storeName: '' }]);
  });

  it('the upload summary counts what this phone has: everything for a new store, own sales when joining', async () => {
    const cloud = new FakeCloud();
    const countLocal = async (whole: boolean) => ({ products: whole ? 12 : 0, sales: 5, dayCloses: 1, detailsKeptOnPhone: 2 });
    const owner = createFakeAdapter(cloud, { countLocal });
    await owner.signIn('owner@example.com');
    await owner.submitCode(FAKE_CODE);
    expect(await owner.createStore('Store')).toEqual({ storeName: 'Store', products: 12, sales: 5, dayCloses: 1, detailsKeptOnPhone: 2 });
    await owner.inviteMember(owner.store.get()!.id, 'staff@example.com', 'owner');
    const staff = createFakeAdapter(cloud, { countLocal });
    await staff.signIn('staff@example.com');
    await staff.submitCode(FAKE_CODE);
    expect(await staff.acceptInvite(owner.store.get()!.id)).toMatchObject({ products: 0, sales: 5 });
    expect(staff.store.get()?.role).toBe('owner'); // invited as a second owner
  });

  it('sign-out keeps nothing of the account on screen, and syncing stops', async () => {
    const cloud = new FakeCloud();
    const a = await signedIn(cloud, 'owner@example.com');
    await a.createStore('Store');
    await a.signOut();
    expect(a.user.get()).toBeNull();
    expect(a.store.get()).toBeNull();
    expect(a.status.get()).toEqual({ phase: 'signed-out' });
    await a.syncNow();
    expect(a.status.get().phase).toBe('signed-out');
  });
});
