/**
 * DexieCloudAdapter against a pretend `db.cloud` (the slice in CloudApi) and a
 * plain local database with Dexie Cloud's realms/members tables. What the real
 * service does is checked by the live tests (M5); this checks our mapping.
 */
import Dexie from 'dexie';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  RECORD_SYNC_EVERY_MS,
  ROLE_PERMISSIONS,
  createDexieCloudAdapter,
  type CloudApi,
  type CloudInteraction,
  type CloudInvite,
  type PhoneHooks,
} from './dexie-cloud.ts';
import { UNPAID_MUTABLE } from '../domain/index.ts';
import { SyncError } from './types.ts';

class Subject<T> {
  private listeners = new Set<(v: T) => void>();
  value: T;
  constructor(value: T) {
    this.value = value;
  }
  subscribe(next: (v: T) => void) {
    this.listeners.add(next);
    next(this.value);
    return { unsubscribe: () => void this.listeners.delete(next) };
  }
  next(v: T) {
    this.value = v;
    for (const l of [...this.listeners]) l(v);
  }
}

/** Emits only on next(), like an event stream. */
class Events<T> {
  private listeners = new Set<(v: T) => void>();
  subscribe(next: (v: T) => void) {
    this.listeners.add(next);
    return { unsubscribe: () => void this.listeners.delete(next) };
  }
  next(v: T) {
    for (const l of [...this.listeners]) l(v);
  }
}

const SYNCED = ['products', 'orders', 'orderItems', 'dayCloses', 'storeSettings', 'phoneSyncs'];
const dbs: Dexie[] = [];

/** One local write as Dexie Cloud sees it: a whole row (`put`, which the cloud can create) or field changes (`update`, which it can't). */
type Write = { table: string; kind: 'put' | 'update'; ids: string[] };
const writesOf = new WeakMap<Dexie, Write[]>();
/** While set, writes skip the spy, like records an older (sync-off) version wrote. */
let writingAsOldVersion = false;
async function asOldVersion(write: () => Promise<unknown>) {
  writingAsOldVersion = true;
  try {
    await write();
  } finally {
    writingAsOldVersion = false;
  }
}

/**
 * Stands in for the addon's write layer: logs each write the way Dexie Cloud
 * would send it, and stamps `owner` on whole rows that lack one, as the addon does.
 */
function spyWrites(db: Dexie, ownerId: () => string) {
  const log: Write[] = [];
  writesOf.set(db, log);
  db.use({
    stack: 'dbcore',
    name: 'cloud-write-spy',
    create: (down) => ({
      ...down,
      table: (name) => {
        const table = down.table(name);
        if (!SYNCED.includes(name)) return table;
        return {
          ...table,
          mutate: (req) => {
            if (!writingAsOldVersion && (req.type === 'put' || req.type === 'add')) {
              const partial = 'changeSpec' in req && req.changeSpec !== undefined || 'updates' in req && req.updates !== undefined;
              const values = req.values as Record<string, unknown>[];
              if (!partial) for (const v of values) v.owner ??= ownerId();
              const key = name === 'phoneSyncs' ? 'deviceId' : 'id';
              log.push({ table: name, kind: partial ? 'update' : 'put', ids: values.map((v) => String(v[key])) });
            }
            return table.mutate(req);
          },
        };
      },
    }),
  });
}
afterEach(async () => {
  await Promise.all(dbs.splice(0).map((d) => d.delete()));
});

function localDb() {
  const db = new Dexie(`cloud-test-${crypto.randomUUID()}`);
  db.version(1).stores({
    products: 'id',
    orders: 'id, deviceId',
    orderItems: 'id, orderId',
    dayCloses: 'id, deviceId',
    storeSettings: 'id',
    phoneSyncs: 'deviceId',
    realms: 'realmId',
    members: 'id, realmId',
  });
  let n = 0;
  // Dexie Cloud generates these ids; a plain database needs a stand-in.
  db.table('realms').hook('creating', (_k, obj: { realmId?: string }) => (obj.realmId ??= `rlm-${++n}`));
  db.table('members').hook('creating', (_k, obj: { id?: string }) => (obj.id ??= `mmb-${++n}`));
  dbs.push(db);
  return db;
}

function setup(opts: { online?: boolean } = {}) {
  const db = localDb();
  spyWrites(db, () => cloud.currentUser.value.userId ?? 'unauthorized');
  let online = opts.online ?? true;
  const login = { resolve: () => {}, reject: (_e: Error) => {} };
  const cloud = {
    currentUser: new Subject<{ userId?: string; email?: string; isLoggedIn?: boolean }>({ userId: 'unauthorized' }),
    syncState: new Subject<{ status: string; phase: string; error?: Error }>({ status: 'not-started', phase: 'initial' }),
    userInteraction: new Subject<CloudInteraction | undefined>(undefined),
    invites: new Subject<CloudInvite[]>([]),
    events: { syncComplete: new Events<void>() },
    login: vi.fn(
      () =>
        new Promise<void>((resolve, reject) => {
          login.resolve = resolve;
          login.reject = reject;
        }),
    ),
    logout: vi.fn(async () => {}),
    sync: vi.fn(async () => {}),
  } satisfies CloudApi;
  const kept = vi.fn();
  const phone = {
    deviceId: vi.fn(async () => 'dev-a'),
    lastSyncedAt: vi.fn(async () => undefined as string | undefined),
    recordSync: vi.fn(async () => {}),
    keepLocalData: <T,>(action: () => Promise<T>) => {
      kept();
      return action();
    },
    dropSignedOutCopies: vi.fn(async () => 0),
    setCurrentStore: vi.fn(async () => {}),
    countLocal: vi.fn(async (whole: boolean) => ({ products: whole ? 3 : 0, sales: 2, dayCloses: 1, detailsKeptOnPhone: 1 })),
  } satisfies PhoneHooks;
  const adapter = createDexieCloudAdapter({
    db,
    cloud,
    phone,
    syncedTables: SYNCED,
    now: () => '2026-11-29T10:00:00.000Z',
    isOnline: () => online,
  });
  const prompt = (type: string, alerts: CloudInteraction['alerts'] = []) => {
    const ui: CloudInteraction = { type, alerts, onSubmit: vi.fn(), onCancel: vi.fn() };
    cloud.userInteraction.next(ui);
    return ui;
  };
  const signInAs = (userId: string, email: string) => {
    cloud.currentUser.next({ userId, email, isLoggedIn: true });
  };
  return {
    db,
    cloud,
    phone,
    kept,
    adapter,
    login,
    prompt,
    signInAs,
    setOnline: (v: boolean) => (online = v),
    /** Writes so far, from the spy; clearWrites() starts a fresh log. */
    writes: () => [...(writesOf.get(db) ?? [])],
    clearWrites: () => void writesOf.get(db)?.splice(0),
  };
}

/** Lets liveQuery and promise callbacks run. */
const settle = () => new Promise((r) => setTimeout(r, 30));

describe('DexieCloudAdapter: sign-in with TalaKita’s own screens', () => {
  it('email → code → signed in; the addon’s prompts become our steps', async () => {
    const t = setup();
    const signingIn = t.adapter.signIn(' Owner@Example.com ');
    await settle();
    expect(t.phone.dropSignedOutCopies).toHaveBeenCalled(); // before the sign-in upload
    expect(t.cloud.login).toHaveBeenCalledWith({ email: 'owner@example.com', grant_type: 'otp' });
    const otp = t.prompt('otp');
    await signingIn;
    expect(t.adapter.signInStep.get()).toEqual({ kind: 'code', email: 'owner@example.com' });

    const wrong = t.adapter.submitCode('000000');
    expect(otp.onSubmit).toHaveBeenCalledWith({ otp: '000000' });
    const retry = t.prompt('otp', [{ type: 'error', messageCode: 'INVALID_OTP', message: 'Invalid OTP' }]);
    await wrong;
    expect(t.adapter.signInStep.get()).toEqual({
      kind: 'code',
      email: 'owner@example.com',
      error: 'That code is not right. Check the email and try again.',
    });

    const right = t.adapter.submitCode(' 123456 ');
    expect(retry.onSubmit).toHaveBeenCalledWith({ otp: '123456' });
    t.signInAs('usr-1', 'owner@example.com');
    t.login.resolve();
    await right;
    await settle();
    expect(t.adapter.signInStep.get()).toEqual({ kind: 'done' });
    expect(t.adapter.user.get()).toEqual({ id: 'usr-1', email: 'owner@example.com' });
  });

  it('a repeated code prompt keeps showing the email even when the addon has moved on', async () => {
    const t = setup();
    const signingIn = t.adapter.signIn('a@b.co');
    t.prompt('otp');
    await signingIn;
    t.adapter.cancelSignIn(); // clears the typed email…
    t.prompt('otp'); // …but the addon prompts again: no email to show, and no crash
    expect(t.adapter.signInStep.get()).toEqual({ kind: 'code', email: '' });
    t.prompt('otp', [{ type: 'error', messageCode: 'INVALID_OTP', message: 'x' }]);
    expect(t.adapter.signInStep.get()).toMatchObject({ kind: 'code', email: '' });
  });

  it('an email prompt from the addon gets the email already typed; a bad email never reaches it', async () => {
    const t = setup();
    await t.adapter.signIn('nope');
    expect(t.adapter.signInStep.get()).toEqual({ kind: 'email', error: 'Enter an email address like name@gmail.com.' });
    expect(t.cloud.login).not.toHaveBeenCalled();

    const signingIn = t.adapter.signIn('a@b.co');
    const ask = t.prompt('email');
    expect(ask.onSubmit).toHaveBeenCalledWith({ email: 'a@b.co' });
    t.prompt('otp');
    await signingIn;
    expect(t.adapter.signInStep.get().kind).toBe('code');
  });

  it('server refusals are put in plain words; an email prompt with an error asks again', async () => {
    const t = setup();
    const signingIn = t.adapter.signIn('a@b.co');
    t.prompt('email', [{ type: 'error', messageCode: 'NO_SEATS_AVAILABLE', message: 'x' }]);
    await signingIn;
    expect(t.adapter.signInStep.get()).toEqual({ kind: 'email', error: 'The store has no free sign-in places left. Ask the owner.' });
  });

  it('a message alert is shown and dismissed; a failed login shows why', async () => {
    const t = setup();
    const signingIn = t.adapter.signIn('a@b.co');
    t.prompt('otp');
    await signingIn;
    const alert = t.prompt('message-alert', [{ type: 'error', messageCode: 'GENERIC_ERROR', message: 'Server busy' }]);
    expect(alert.onSubmit).toHaveBeenCalledWith({});
    expect(t.adapter.signInStep.get()).toMatchObject({ kind: 'code', error: 'Server busy' });
    t.login.reject(new Error('Network down'));
    await settle();
    expect(t.adapter.signInStep.get()).toEqual({ kind: 'email', error: 'Network down' });
  });

  it('cancel goes back to idle and tells the addon; offline sign-in is refused up front', async () => {
    const t = setup();
    const signingIn = t.adapter.signIn('a@b.co');
    const otp = t.prompt('otp');
    await signingIn;
    t.adapter.cancelSignIn();
    expect(otp.onCancel).toHaveBeenCalled();
    expect(t.adapter.signInStep.get()).toEqual({ kind: 'idle' });
    t.login.reject(new Error('User cancelled'));
    await settle();
    expect(t.adapter.signInStep.get()).toEqual({ kind: 'idle' });

    t.setOnline(false);
    await expect(t.adapter.signIn('a@b.co')).rejects.toThrow('No internet');
    await expect(t.adapter.submitCode('1')).rejects.toThrow('Start by entering your email.');
  });
});

describe('DexieCloudAdapter: status', () => {
  it('maps the sync state, and keeps its own last-synced time (recorded for the other phones)', async () => {
    const t = setup();
    expect(t.adapter.status.get()).toEqual({ phase: 'signed-out' });
    t.signInAs('usr-1', 'a@b.co');
    expect(t.adapter.status.get()).toEqual({ phase: 'syncing' });
    t.cloud.syncState.next({ status: 'connected', phase: 'in-sync' });
    t.cloud.events.syncComplete.next();
    expect(t.phone.recordSync).toHaveBeenCalledWith('2026-11-29T10:00:00.000Z');
    expect(t.adapter.status.get()).toEqual({ phase: 'synced', lastSyncedAt: '2026-11-29T10:00:00.000Z', live: true });
    t.cloud.syncState.next({ status: 'offline', phase: 'offline' });
    expect(t.adapter.status.get()).toEqual({ phase: 'offline', lastSyncedAt: '2026-11-29T10:00:00.000Z' });
    t.cloud.syncState.next({ status: 'error', phase: 'error', error: new Error('Token expired') });
    expect(t.adapter.status.get()).toMatchObject({ phase: 'error', error: 'Token expired' });
  });

  it('records the phone last-sync row at most every 5 minutes, so that write cannot start a sync loop', async () => {
    const t = setup();
    let clock = Date.parse('2026-11-29T10:00:00.000Z');
    const recordSync = vi.fn(async () => {});
    const a = createDexieCloudAdapter({
      db: t.db,
      cloud: t.cloud,
      phone: { ...t.phone, recordSync },
      syncedTables: SYNCED,
      now: () => new Date(clock).toISOString(),
    });
    await settle();
    t.signInAs('u', 'a@b.co');
    t.cloud.events.syncComplete.next();
    clock += 12_000; // the write above synced: another completion seconds later
    t.cloud.events.syncComplete.next();
    expect(recordSync).toHaveBeenCalledTimes(1);
    expect(a.status.get().lastSyncedAt).toBe('2026-11-29T10:00:12.000Z'); // shown exactly
    clock += RECORD_SYNC_EVERY_MS;
    t.cloud.events.syncComplete.next();
    expect(recordSync).toHaveBeenCalledTimes(2);
  });

  it('starts from the last sync this phone recorded; sync-now is safe offline', async () => {
    const t = setup();
    t.phone.lastSyncedAt.mockResolvedValue('2026-11-28T01:00:00.000Z');
    const again = createDexieCloudAdapter({ db: t.db, cloud: t.cloud, phone: t.phone, syncedTables: SYNCED });
    t.signInAs('usr-1', 'a@b.co');
    t.cloud.syncState.next({ status: 'connected', phase: 'in-sync' });
    await settle();
    expect(again.status.get()).toEqual({ phase: 'synced', lastSyncedAt: '2026-11-28T01:00:00.000Z', live: true });

    t.setOnline(false);
    await t.adapter.syncNow();
    expect(t.adapter.status.get().phase).toBe('offline');
    expect(t.cloud.sync).not.toHaveBeenCalled();
    t.setOnline(true);
    await t.adapter.syncNow();
    expect(t.cloud.sync).toHaveBeenCalledWith({ wait: true, purpose: 'push' });
  });
});

describe('DexieCloudAdapter: store, invites, members', () => {
  async function ownerWithData() {
    const t = setup();
    await t.db.table('products').bulkAdd([{ id: 'p1' }, { id: 'p2' }]);
    await t.db.table('orders').bulkAdd([
      { id: 'o1', deviceId: 'dev-a' },
      { id: 'o2', deviceId: 'dev-b' },
    ]);
    await t.db.table('orderItems').bulkAdd([{ id: 'i1', orderId: 'o1' }]);
    await t.db.table('storeSettings').add({ id: 's1' });
    t.signInAs('usr-owner', 'owner@example.com');
    return t;
  }

  it('creating a store moves everything on this phone into it and returns the summary', async () => {
    const t = await ownerWithData();
    const summary = await t.adapter.createStore(" Aling Nena's ");
    expect(summary).toEqual({ storeName: "Aling Nena's", products: 3, sales: 2, dayCloses: 1, detailsKeptOnPhone: 1 });
    const [realm] = await t.db.table('realms').toArray();
    expect(realm).toMatchObject({ name: "Aling Nena's", represents: 'a TalaKita store' });
    for (const table of ['products', 'orders', 'orderItems', 'storeSettings']) {
      for (const row of await t.db.table(table).toArray()) expect(row.realmId).toBe(realm.realmId);
    }
    expect(t.phone.setCurrentStore).toHaveBeenCalledWith(realm.realmId);

    await t.db.table('realms').update(realm.realmId, { owner: 'usr-owner' }); // set by Dexie Cloud
    await settle();
    expect(t.adapter.store.get()).toEqual({ id: realm.realmId, name: "Aling Nena's", role: 'owner' });
    await expect(t.adapter.createStore('Again')).rejects.toThrow('already part of a store');
  });

  it('store names are required; creating needs a signed-in user online', async () => {
    const t = setup();
    await expect(t.adapter.createStore('X')).rejects.toThrow('Sign in first.');
    t.signInAs('u', 'a@b.co');
    await expect(t.adapter.createStore('  ')).rejects.toThrow('Enter the store name.');
    t.setOnline(false);
    await expect(t.adapter.createStore('X')).rejects.toThrow('No internet');
  });

  it('the owner invites with role permissions, lists and removes members; staff can’t', async () => {
    const t = await ownerWithData();
    await t.db.table('realms').add({ realmId: 'rlm-store', name: 'Store', owner: 'usr-owner' });
    await settle();
    await t.adapter.inviteMember('rlm-store', 'Staff@Example.com', 'staff');
    await t.adapter.inviteMember('rlm-store', 'co@example.com', 'owner');
    await expect(t.adapter.inviteMember('rlm-store', 'staff@example.com', 'staff')).rejects.toThrow('already invited');
    await expect(t.adapter.inviteMember('rlm-store', 'nope', 'staff')).rejects.toThrow('Enter an email address');
    const rows = await t.db.table('members').toArray();
    expect(rows.find((m) => m.email === 'staff@example.com')).toMatchObject({ invite: true, permissions: ROLE_PERMISSIONS.staff });
    expect(rows.find((m) => m.email === 'co@example.com')?.permissions).toEqual({ manage: '*' });

    const members = await t.adapter.listMembers('rlm-store');
    expect(members).toEqual([
      { id: expect.any(String), email: 'staff@example.com', role: 'staff', accepted: false },
      { id: expect.any(String), email: 'co@example.com', role: 'owner', accepted: false },
    ]);
    await t.adapter.removeMember('rlm-store', members[0]!.id);
    expect(await t.adapter.listMembers('rlm-store')).toHaveLength(1);
    await expect(t.adapter.listMembers('rlm-other')).rejects.toThrow('not a member');
    await expect(t.adapter.inviteMember('rlm-other', 'x@example.com', 'staff')).rejects.toThrow('Only the store owner');
  });

  it('[F6-06] staff: sales, payments and unpaid edits; never the menu, the businesses or settings', () => {
    const staff = ROLE_PERMISSIONS.staff;
    expect(staff.add).toEqual(['orders', 'orderItems', 'dayCloses', 'phoneSyncs', 'paymentGroups']);
    expect(staff.add).not.toContain('products');
    expect(staff.add).not.toContain('businesses');
    const update = staff.update as Record<string, string[] | '*'>;
    expect(Object.keys(update)).toEqual(['orders', 'orderItems', 'phoneSyncs']);
    // Paying, renaming and editing an unpaid order (F4); the app keeps paid orders locked (F4-08).
    expect(update.orders).toEqual(expect.arrayContaining(['voided', 'printStatus', 'paymentStatus', 'paidAt', 'paymentGroupId', 'customerLabel', 'netCentavos']));
    expect(update.orders).not.toContain('businessId');
    expect(update.orders).not.toContain('createdAt');
    expect(update.orderItems).toEqual(expect.arrayContaining(['qty', 'discountType', 'removed', 'updatedAt']));
    expect(update.orderItems).not.toContain('orderId');
    expect(staff.manage).toBeUndefined();
  });

  it('[F10-03][F11-05] staff may sync every field an unpaid order can change (Senior/PWD details never leave the phone)', () => {
    const update = ROLE_PERMISSIONS.staff.update as Record<string, string[]>;
    expect([...UNPAID_MUTABLE].filter((f) => f !== 'beneficiaries' && !update.orders!.includes(f))).toEqual([]);
    expect(update.orderItems).toContain('note');
  });

  it('the owner’s phone updates staff invited by an older version, and nobody else', async () => {
    const t = await ownerWithData();
    const old = { ...ROLE_PERMISSIONS.staff, update: { orders: ['voided'], orderItems: ['qty'], phoneSyncs: '*' as const } };
    await t.db.table('members').bulkAdd([
      { id: 'old', realmId: 'rlm-store', email: 'staff@example.com', accepted: new Date(), permissions: old },
      { id: 'co', realmId: 'rlm-store', email: 'co@example.com', accepted: new Date(), permissions: { manage: '*' } },
      { id: 'gone', realmId: 'rlm-store', email: 'gone@example.com', rejected: new Date(), permissions: old },
      { id: 'other', realmId: 'rlm-other', email: 'x@example.com', accepted: new Date(), permissions: old },
    ]);
    await t.db.table('realms').add({ realmId: 'rlm-store', name: 'Store', owner: 'usr-owner' });
    await settle();
    const permissions = async (id: string) => (await t.db.table('members').get(id)).permissions;
    expect(await permissions('old')).toEqual(ROLE_PERMISSIONS.staff);
    expect(await permissions('co')).toEqual({ manage: '*' });
    expect(await permissions('gone')).toEqual(old);
    expect(await permissions('other')).toEqual(old);
  });

  it('a staff phone never changes permissions', async () => {
    const t = setup();
    t.signInAs('usr-me', 'me@example.com');
    const old = { add: ['orders'], update: { orders: ['voided'] } };
    await t.db.table('members').add({ id: 'me', realmId: 'rlm-store', userId: 'usr-me', accepted: new Date(), permissions: old });
    await t.db.table('realms').add({ realmId: 'rlm-store', name: 'Store', owner: 'usr-boss' });
    await settle();
    expect(t.adapter.store.get()?.role).toBe('staff');
    expect((await t.db.table('members').get('me')).permissions).toEqual(old);
  });

  it('accepting an invite pulls the store first, then moves only this phone’s own sales into it', async () => {
    const t = await ownerWithData();
    const accept = vi.fn(async () => {});
    t.cloud.invites.next([
      { realmId: 'rlm-store', realm: { name: 'Store' }, invitedBy: { email: 'boss@example.com' }, accept, reject: vi.fn() },
      { realmId: 'rlm-old', accepted: new Date(), accept, reject: vi.fn() },
    ]);
    expect(t.adapter.invites.get()).toEqual([{ storeId: 'rlm-store', storeName: 'Store', invitedBy: 'boss@example.com' }]);

    const summary = await t.adapter.acceptInvite('rlm-store');
    expect(accept).toHaveBeenCalled();
    expect(t.cloud.sync).toHaveBeenCalledWith({ wait: true, purpose: 'pull' });
    expect(summary).toEqual({ storeName: 'Store', products: 0, sales: 2, dayCloses: 1, detailsKeptOnPhone: 1 });
    expect((await t.db.table('orders').get('o1')).realmId).toBe('rlm-store');
    expect((await t.db.table('orderItems').get('i1')).realmId).toBe('rlm-store');
    expect((await t.db.table('orders').get('o2')).realmId).toBeUndefined(); // another phone's sale
    expect((await t.db.table('products').get('p1')).realmId).toBeUndefined(); // the store's menu wins

    // Membership arrives by sync: the phone is now staff of the store.
    await t.db.table('realms').add({ realmId: 'rlm-store', name: 'Store', owner: 'usr-boss' });
    await t.db.table('members').add({ realmId: 'rlm-store', email: 'owner@example.com', accepted: new Date(), permissions: ROLE_PERMISSIONS.staff });
    await settle();
    expect(t.adapter.store.get()).toEqual({ id: 'rlm-store', name: 'Store', role: 'staff' });
    await expect(t.adapter.acceptInvite('rlm-none')).rejects.toThrow('no longer open');
  });

  it('rejecting an invite tells the service', async () => {
    const t = setup();
    t.signInAs('u', 'a@b.co');
    const reject = vi.fn(async () => {});
    t.cloud.invites.next([{ realmId: 'r', accept: vi.fn(), reject }]);
    await t.adapter.rejectInvite('r');
    expect(reject).toHaveBeenCalled();
    await t.adapter.rejectInvite('gone'); // nothing to do
  });
});

describe('DexieCloudAdapter: sign-out', () => {
  it('pushes first, keeps the phone-only data around logout, and forgets the store', async () => {
    const t = setup();
    t.signInAs('u', 'a@b.co');
    t.cloud.logout.mockImplementation(async () => {
      t.cloud.currentUser.next({ userId: 'unauthorized' });
    });
    await t.adapter.signOut();
    expect(t.cloud.sync).toHaveBeenCalledWith({ wait: true, purpose: 'push' });
    expect(t.kept).toHaveBeenCalled();
    expect(t.phone.setCurrentStore).toHaveBeenCalledWith(null);
    expect(t.adapter.user.get()).toBeNull();
    expect(t.adapter.status.get()).toEqual({ phase: 'signed-out' });
  });

  it('refuses while changes are unsent, instead of letting the addon delete them', async () => {
    const t = setup();
    t.signInAs('u', 'a@b.co');
    t.cloud.sync.mockRejectedValue(new Error('offline'));
    t.cloud.logout.mockImplementation(async () => {
      const ask = t.prompt('logout-confirmation', [{ type: 'warning', messageCode: 'LOGOUT_CONFIRMATION', message: '3 unsynced' }]);
      expect(ask.onCancel).toHaveBeenCalled();
      throw new Error('User cancelled logout due to unsynced changes');
    });
    const err = await t.adapter.signOut().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(SyncError);
    expect((err as Error).message).toMatch(/haven’t reached the cloud yet/);
    expect(t.adapter.user.get()).toEqual({ id: 'u', email: 'a@b.co' });
    expect(t.phone.setCurrentStore).not.toHaveBeenCalledWith(null);
  });

  it('other logout failures pass through; signed out, sign-out does nothing', async () => {
    const t = setup();
    await t.adapter.signOut();
    expect(t.cloud.logout).not.toHaveBeenCalled();
    t.signInAs('u', 'a@b.co');
    t.cloud.logout.mockRejectedValue(new Error('disk'));
    await expect(t.adapter.signOut()).rejects.toThrow('disk');
  });
});

describe('DexieCloudAdapter: edges', () => {
  it('a message alert before any code shows as an email error; one with no text changes nothing', async () => {
    const t = setup();
    expect(t.adapter.isEnabled()).toBe(true);
    t.prompt('message-alert', [{ type: 'info', messageCode: 'GENERIC_INFO', message: 'Check your email' }]);
    expect(t.adapter.signInStep.get()).toEqual({ kind: 'email', error: 'Check your email' });
    t.prompt('message-alert', []);
    expect(t.adapter.signInStep.get()).toEqual({ kind: 'email', error: 'Check your email' });
    // A logout confirmation we didn't ask for is left alone.
    const ask = t.prompt('logout-confirmation');
    expect(ask.onCancel).not.toHaveBeenCalled();
    t.cloud.userInteraction.next(undefined);
  });

  it('after sign-in, cancel does nothing; signing out elsewhere resets the step', async () => {
    const t = setup();
    const signingIn = t.adapter.signIn('a@b.co');
    await settle();
    t.signInAs('u', 'a@b.co');
    t.login.resolve();
    await signingIn;
    await settle();
    expect(t.adapter.signInStep.get()).toEqual({ kind: 'done' });
    t.adapter.cancelSignIn();
    expect(t.adapter.signInStep.get()).toEqual({ kind: 'done' });
    t.cloud.currentUser.next({ userId: 'unauthorized' });
    expect(t.adapter.signInStep.get()).toEqual({ kind: 'idle' });
    expect(t.adapter.user.get()).toBeNull();
  });

  it('a failed sync-now leaves the status to the sync state; members need the internet', async () => {
    const t = setup();
    t.signInAs('u', 'a@b.co');
    t.cloud.sync.mockRejectedValue(new Error('x'));
    t.cloud.syncState.next({ status: 'error', phase: 'error' });
    await t.adapter.syncNow();
    expect(t.adapter.status.get()).toEqual({ phase: 'error', error: 'Sync stopped. Try Sync now.' });
    t.setOnline(false);
    await expect(t.adapter.listMembers('r')).rejects.toThrow('No internet');
    await expect(t.adapter.removeMember('r', 'm')).rejects.toThrow('No internet');
    await expect(t.adapter.acceptInvite('r')).rejects.toThrow('No internet');
    await expect(t.adapter.rejectInvite('r')).rejects.toThrow('No internet');
    await expect(t.adapter.inviteMember('r', 'a@b.co', 'staff')).rejects.toThrow('No internet');
  });

  it('several stores: the first by name; a realm the user is not in, or the private one, is not a store', async () => {
    const t = setup();
    t.signInAs('u', 'a@b.co');
    await t.db.table('realms').bulkAdd([
      { realmId: 'u', name: 'Private', owner: 'u' },
      { realmId: 'r-z', name: 'Zeta', owner: 'u' },
      { realmId: 'r-a', name: 'Alpha', owner: 'u' },
      { realmId: 'r-x', name: 'Aaa not mine', owner: 'someone' },
    ]);
    await t.db.table('members').add({ realmId: 'r-x', email: 'a@b.co', rejected: new Date() });
    await settle();
    expect(t.adapter.store.get()).toEqual({ id: 'r-a', name: 'Alpha', role: 'owner' });
    await t.db.table('realms').update('r-a', { name: 'Alpha 2' });
    await settle();
    expect(t.adapter.store.get()?.name).toBe('Alpha 2');
    t.cloud.currentUser.next({ userId: 'unauthorized' });
    await t.db.table('realms').update('r-z', { name: 'Zeta 2' });
    await settle();
    expect(t.adapter.store.get()).toBeNull();
  });
});

describe('DexieCloudAdapter: new records go into the store (seen live: they went to the private realm)', () => {
  async function inStore(role: 'owner' | 'staff') {
    const t = setup();
    t.signInAs('usr-me', 'me@example.com');
    await t.db.table('realms').add({ realmId: 'rlm-store', name: 'Store', owner: role === 'owner' ? 'usr-me' : 'usr-boss' });
    if (role === 'staff') {
      await t.db.table('members').add({ realmId: 'rlm-store', email: 'me@example.com', accepted: new Date(), permissions: ROLE_PERMISSIONS.staff });
    }
    await settle();
    expect(t.adapter.store.get()?.role).toBe(role);
    return t;
  }

  it('owner: every new record gets the store; one that names a realm keeps it; a put never drops it', async () => {
    const t = await inStore('owner');
    await t.db.table('orders').add({ id: 'o-new', deviceId: 'dev-a' });
    await t.db.table('products').add({ id: 'p-new' });
    await t.db.table('products').add({ id: 'p-other', realmId: 'rlm-elsewhere' });
    expect((await t.db.table('orders').get('o-new')).realmId).toBe('rlm-store');
    expect((await t.db.table('products').get('p-new')).realmId).toBe('rlm-store');
    expect((await t.db.table('products').get('p-other')).realmId).toBe('rlm-elsewhere');
    // A whole-object put (backup import, settings save) without realmId keeps the store.
    await t.db.table('products').put({ id: 'p-new', name: 'Renamed' });
    expect(await t.db.table('products').get('p-new')).toEqual({ id: 'p-new', name: 'Renamed', realmId: 'rlm-store', owner: 'usr-me' });
  });

  it('staff: sales go into the store, but not menu items (staff may not add those to the store)', async () => {
    const t = await inStore('staff');
    await t.db.table('orders').add({ id: 'o-new', deviceId: 'dev-a' });
    await t.db.table('products').add({ id: 'p-custom' });
    expect((await t.db.table('orders').get('o-new')).realmId).toBe('rlm-store');
    expect((await t.db.table('products').get('p-custom')).realmId).toBeUndefined();
  });

  it('signed out, records get no store', async () => {
    const t = setup();
    await t.db.table('orders').add({ id: 'o', deviceId: 'dev-a' });
    expect((await t.db.table('orders').get('o')).realmId).toBeUndefined();
  });
});

describe('DexieCloudAdapter: claiming the records of this phone for the store', () => {
  async function ownerPhone() {
    const t = setup();
    t.signInAs('usr-me', 'me@example.com');
    await settle();
    return t;
  }

  it('owner: records made signed out (now in the private realm) move into the store when it is found, and after syncs', async () => {
    const t = setup();
    t.signInAs('usr-me', 'me@example.com');
    await t.db.table('orders').bulkAdd([
      { id: 'o-private', deviceId: 'dev-a', realmId: 'usr-me' },
      { id: 'o-unauth', deviceId: 'dev-a', realmId: 'unauthorized' },
      { id: 'o-other-store', deviceId: 'dev-a', realmId: 'rlm-other' },
    ]);
    await t.db.table('products').add({ id: 'p-private', realmId: 'usr-me' });
    await t.db.table('realms').add({ realmId: 'rlm-store', name: 'Store', owner: 'usr-me' });
    await settle();
    expect((await t.db.table('orders').get('o-private')).realmId).toBe('rlm-store');
    expect((await t.db.table('orders').get('o-unauth')).realmId).toBe('rlm-store');
    expect((await t.db.table('orders').get('o-other-store')).realmId).toBe('rlm-other');
    expect((await t.db.table('products').get('p-private')).realmId).toBe('rlm-store');

    // Later, after a sign-in upload moved a signed-out sale to the private realm:
    await t.db.table('orders').put({ id: 'o-later', deviceId: 'dev-a', realmId: 'usr-me' });
    t.cloud.events.syncComplete.next();
    await settle();
    expect((await t.db.table('orders').get('o-later')).realmId).toBe('rlm-store');
  });

  it('records move into the store as whole rows, so the cloud creates the ones it never had (D72)', async () => {
    const t = await ownerPhone();
    // Made before this phone had sync: no owner, no realm, never uploaded.
    await asOldVersion(async () => {
      await t.db.table('products').add({ id: 'seed-tapa', priceCentavos: 12_000 });
      await t.db.table('orders').add({ id: 'o-old', deviceId: 'dev-a' });
    });
    t.clearWrites();
    await t.adapter.createStore('Store');
    const [{ realmId }] = await t.db.table('realms').toArray();
    const moved = t.writes().filter((w) => w.table === 'products' || w.table === 'orders');
    expect(moved).toEqual([
      { table: 'products', kind: 'put', ids: ['seed-tapa'] },
      { table: 'orders', kind: 'put', ids: ['o-old'] },
    ]);
    expect(await t.db.table('products').get('seed-tapa')).toEqual({ id: 'seed-tapa', priceCentavos: 12_000, realmId, owner: 'usr-me' });
  });

  it('owner: store records the cloud never received (no owner) are sent again whole, once; synced ones are left alone (D72)', async () => {
    const t = await ownerPhone();
    // Moved into the store by an older version that only changed realmId: the cloud dropped them.
    await asOldVersion(async () => {
      await t.db.table('products').bulkAdd([
        { id: 'seed-tapa', priceCentavos: 12_000, realmId: 'rlm-store' },
        { id: 'p-synced', priceCentavos: 5_000, realmId: 'rlm-store', owner: 'usr-co' },
      ]);
      await t.db.table('orders').add({ id: 'o-old', deviceId: 'dev-a', realmId: 'rlm-store' });
    });
    t.clearWrites();
    await t.db.table('realms').add({ realmId: 'rlm-store', name: 'Store', owner: 'usr-me' }); // the phone finds its store
    await settle();
    expect(t.writes().filter((w) => w.table !== 'phoneSyncs')).toEqual([
      { table: 'products', kind: 'put', ids: ['seed-tapa'] },
      { table: 'orders', kind: 'put', ids: ['o-old'] },
    ]);
    expect(await t.db.table('products').get('seed-tapa')).toMatchObject({ priceCentavos: 12_000, realmId: 'rlm-store', owner: 'usr-me' });
    expect(await t.db.table('products').get('p-synced')).toEqual({ id: 'p-synced', priceCentavos: 5_000, realmId: 'rlm-store', owner: 'usr-co' });

    t.clearWrites();
    t.cloud.events.syncComplete.next();
    await settle();
    expect(t.writes().filter((w) => w.table !== 'phoneSyncs')).toEqual([]); // once only
  });

  it('staff: only its own unsent sales are sent again; the store menu without an owner is not touched (D72)', async () => {
    const t = setup();
    t.signInAs('usr-me', 'me@example.com');
    await asOldVersion(async () => {
      await t.db.table('orders').bulkAdd([
        { id: 'o-mine', deviceId: 'dev-a', realmId: 'rlm-store' },
        { id: 'o-theirs', deviceId: 'dev-b', realmId: 'rlm-store' },
      ]);
      await t.db.table('products').add({ id: 'p', realmId: 'rlm-store' });
    });
    t.clearWrites();
    await t.db.table('realms').add({ realmId: 'rlm-store', name: 'Store', owner: 'usr-boss' });
    await t.db.table('members').add({ realmId: 'rlm-store', userId: 'usr-me', accepted: new Date(), permissions: ROLE_PERMISSIONS.staff });
    await settle();
    expect(t.writes().filter((w) => w.table !== 'phoneSyncs')).toEqual([{ table: 'orders', kind: 'put', ids: ['o-mine'] }]);
  });

  it('staff: only the own sales of this phone and their items; private records of another phone and the menu stay', async () => {
    const t = setup();
    t.signInAs('usr-me', 'me@example.com');
    await t.db.table('orders').bulkAdd([
      { id: 'o-mine', deviceId: 'dev-a', realmId: 'usr-me' },
      { id: 'o-theirs', deviceId: 'dev-b', realmId: 'usr-me' },
    ]);
    await t.db.table('orderItems').bulkAdd([
      { id: 'i-mine', orderId: 'o-mine', realmId: 'usr-me' },
      { id: 'i-theirs', orderId: 'o-theirs', realmId: 'usr-me' },
    ]);
    await t.db.table('dayCloses').add({ id: 'c-mine', deviceId: 'dev-a', realmId: 'usr-me' });
    await t.db.table('phoneSyncs').add({ deviceId: 'dev-a', realmId: 'usr-me' });
    await t.db.table('products').add({ id: 'p-mine', realmId: 'usr-me' });
    await t.db.table('realms').add({ realmId: 'rlm-store', name: 'Store', owner: 'usr-boss' });
    await t.db.table('members').add({ realmId: 'rlm-store', userId: 'usr-me', accepted: new Date(), permissions: ROLE_PERMISSIONS.staff });
    await settle();
    const realm = async (table: string, id: string) => (await t.db.table(table).get(id)).realmId;
    expect(await realm('orders', 'o-mine')).toBe('rlm-store');
    expect(await realm('orderItems', 'i-mine')).toBe('rlm-store');
    expect(await realm('dayCloses', 'c-mine')).toBe('rlm-store');
    expect(await realm('phoneSyncs', 'dev-a')).toBe('rlm-store');
    expect(await realm('orders', 'o-theirs')).toBe('usr-me');
    expect(await realm('orderItems', 'i-theirs')).toBe('usr-me');
    expect(await realm('products', 'p-mine')).toBe('usr-me');
  });

  it('a sign-out that signed out but then failed (offline pull) counts as signed out', async () => {
    const t = setup();
    t.signInAs('u', 'a@b.co');
    t.cloud.logout.mockImplementation(async () => {
      t.cloud.currentUser.next({ userId: 'unauthorized' });
      throw new TypeError('Failed to fetch');
    });
    await expect(t.adapter.signOut()).resolves.toBeUndefined();
    expect(t.adapter.user.get()).toBeNull();
    expect(t.phone.setCurrentStore).toHaveBeenCalledWith(null);
  });
});
