/**
 * In-memory sync provider for tests (HANDOFF_E9 §3, §9.2). FakeCloud is the
 * pretend server: users, stores, members, invites, and each store's synced
 * records. Several adapters can share one FakeCloud to act as phones of the same
 * store; in E2E tests it lives in the test process and each phone reaches it
 * through a page binding (FakeServer is all-async for that reason).
 *
 * The one-time code is always FAKE_CODE. Merge rule = TalaKita's own: newer
 * updatedAt wins. Staff may only push sales, day closes and their sync row.
 */
import { EMAIL_PATTERN } from './email.ts';
import { ITEM_EDIT_FIELDS, ORDER_UNPAID_FIELDS, ORDER_VOID_FIELDS, STAFF_TABLES } from './permissions.ts';
import {
  SyncError,
  type Member,
  type MemberRole,
  type SignInStep,
  type StoreInvite,
  type StoreRef,
  type SyncAdapter,
  type SyncStatus,
  type SyncUser,
  type UploadSummary,
} from './types.ts';
import { Value } from './value.ts';

export const FAKE_CODE = '123456';

/** Rows per table, as stored on the phone (synced tables only). */
export type SyncChanges = Record<string, Record<string, unknown>[]>;

/** What staff may write: the same lists as Dexie Cloud's ROLE_PERMISSIONS.staff (permissions.ts). */
const STAFF_WRITES: readonly string[] = STAFF_TABLES;
const VOID_FIELDS = new Set<string>(ORDER_VOID_FIELDS);
const UNPAID_FIELDS = new Set<string>(ORDER_UNPAID_FIELDS);
const ITEM_FIELDS = new Set<string>(ITEM_EDIT_FIELDS);
const changedOutside = (before: Record<string, unknown>, row: Record<string, unknown>, allowed: ReadonlySet<string>) =>
  Object.keys({ ...before, ...row }).some((k) => !allowed.has(k) && JSON.stringify(before[k]) !== JSON.stringify(row[k]));

const keyOf = (table: string, row: Record<string, unknown>) => String(table === 'phoneSyncs' ? row.deviceId : row.id);
const changedAt = (row: Record<string, unknown>) => String(row.updatedAt ?? row.lastSyncedAt ?? '');

/** The pretend server, as each phone sees it. */
export interface FakeServer {
  signIn(email: string): Promise<SyncUser>;
  createStore(userId: string, name: string): Promise<StoreRef>;
  storeOf(userId: string): Promise<StoreRef | null>;
  invitesOf(userId: string): Promise<StoreInvite[]>;
  invite(userId: string, storeId: string, email: string, role: MemberRole): Promise<void>;
  listMembers(userId: string, storeId: string): Promise<Member[]>;
  removeMember(userId: string, storeId: string, memberId: string): Promise<void>;
  accept(userId: string, storeId: string): Promise<void>;
  reject(userId: string, storeId: string): Promise<void>;
  push(userId: string, storeId: string, changes: SyncChanges): Promise<void>;
  pull(userId: string, storeId: string, afterRev: number): Promise<{ rev: number; changes: SyncChanges }>;
  /** In-process only: called when membership changes, so phones refresh at once. */
  watch?(listener: () => void): () => void;
  /** In-process only: false = the whole cloud is unreachable. */
  readonly online?: boolean;
}

interface FakeMember extends Member {
  storeId: string;
}

export class FakeCloud implements FakeServer {
  online = true;
  readonly users = new Map<string, SyncUser>();
  readonly stores = new Map<string, { id: string; name: string; ownerId: string }>();
  readonly members: FakeMember[] = [];
  /** storeId → table → key → row with its revision. */
  readonly records = new Map<string, Map<string, Map<string, { rev: number; row: Record<string, unknown> }>>>();
  /** Every push as received, for "what left the phone" checks. */
  readonly pushed: { userId: string; storeId: string; changes: SyncChanges }[] = [];
  private seq = 0;
  private rev = 0;
  private readonly watchers = new Set<() => void>();

  private nextId(prefix: string): string {
    return `${prefix}-${++this.seq}`;
  }
  private changed(): void {
    for (const w of [...this.watchers]) w();
  }
  private userById(id: string) {
    return [...this.users.values()].find((u) => u.id === id);
  }
  roleIn(storeId: string, userId: string): MemberRole | undefined {
    if (this.stores.get(storeId)?.ownerId === userId) return 'owner';
    const email = this.userById(userId)?.email;
    return this.members.find((m) => m.storeId === storeId && m.email === email && m.accepted)?.role;
  }
  private requireOwner(userId: string, storeId: string) {
    if (this.roleIn(storeId, userId) !== 'owner') throw new SyncError('Only the store owner can do this.');
  }
  private requireMember(userId: string, storeId: string): MemberRole {
    const role = this.roleIn(storeId, userId);
    if (!role) throw new SyncError('You are not a member of this store.');
    return role;
  }

  watch(listener: () => void): () => void {
    this.watchers.add(listener);
    return () => void this.watchers.delete(listener);
  }

  async signIn(email: string): Promise<SyncUser> {
    const key = email.trim().toLowerCase();
    let u = this.users.get(key);
    if (!u) {
      u = { id: this.nextId('usr'), email: key };
      this.users.set(key, u);
    }
    return u;
  }

  async createStore(userId: string, name: string): Promise<StoreRef> {
    const s = { id: this.nextId('store'), name, ownerId: userId };
    this.stores.set(s.id, s);
    this.changed();
    return { id: s.id, name: s.name, role: 'owner' };
  }

  async storeOf(userId: string): Promise<StoreRef | null> {
    const s = [...this.stores.values()].find((x) => this.roleIn(x.id, userId) !== undefined);
    return s ? { id: s.id, name: s.name, role: this.roleIn(s.id, userId)! } : null;
  }

  async invitesOf(userId: string): Promise<StoreInvite[]> {
    const email = this.userById(userId)?.email;
    return this.members
      .filter((m) => m.email === email && !m.accepted)
      .map((m) => ({ storeId: m.storeId, storeName: this.stores.get(m.storeId)?.name ?? '' }));
  }

  async invite(userId: string, storeId: string, email: string, role: MemberRole): Promise<void> {
    this.requireOwner(userId, storeId);
    if (this.members.some((m) => m.storeId === storeId && m.email === email)) throw new SyncError(`${email} is already invited.`);
    this.members.push({ id: this.nextId('mbr'), storeId, email, role, accepted: false });
    this.changed();
  }

  async listMembers(userId: string, storeId: string): Promise<Member[]> {
    this.requireMember(userId, storeId);
    return this.members.filter((m) => m.storeId === storeId).map(({ storeId: _s, ...m }) => m);
  }

  async removeMember(userId: string, storeId: string, memberId: string): Promise<void> {
    this.requireOwner(userId, storeId);
    const i = this.members.findIndex((m) => m.storeId === storeId && m.id === memberId);
    if (i >= 0) this.members.splice(i, 1);
    this.changed();
  }

  async accept(userId: string, storeId: string): Promise<void> {
    const email = this.userById(userId)?.email;
    const m = this.members.find((x) => x.storeId === storeId && x.email === email);
    if (!m) throw new SyncError('This invitation is no longer open.');
    m.accepted = true;
    this.changed();
  }

  async reject(userId: string, storeId: string): Promise<void> {
    const email = this.userById(userId)?.email;
    const i = this.members.findIndex((x) => x.storeId === storeId && x.email === email && !x.accepted);
    if (i >= 0) this.members.splice(i, 1);
    this.changed();
  }

  async push(userId: string, storeId: string, changes: SyncChanges): Promise<void> {
    const role = this.requireMember(userId, storeId);
    const store = this.records.get(storeId) ?? new Map();
    this.records.set(storeId, store);
    // Check everything first: a refused push changes nothing.
    if (role === 'staff') {
      for (const [table, rows] of Object.entries(changes)) {
        if (rows.length === 0) continue;
        if (!STAFF_WRITES.includes(table)) throw new SyncError(`Staff can’t change ${table}.`);
        for (const row of rows) {
          const before = store.get(table)?.get(keyOf(table, row))?.row;
          if (!before) continue;
          if (table === 'orders') {
            // An unpaid order may be edited, renamed and paid; a paid or voided one only voided or printed (F4-08).
            const open = before.paymentStatus === 'unpaid' && !before.voided;
            if (!open && changedOutside(before, row, VOID_FIELDS)) throw new SyncError('Staff can only void or print a paid order.');
            if (open && changedOutside(before, row, UNPAID_FIELDS)) throw new SyncError('Staff can’t change that on an order.');
          }
          if (table === 'orderItems' && changedOutside(before, row, ITEM_FIELDS)) throw new SyncError('Staff can’t change that on an item.');
        }
      }
    }
    this.pushed.push({ userId, storeId, changes: structuredClone(changes) });
    for (const [table, rows] of Object.entries(changes)) {
      const t = store.get(table) ?? new Map();
      store.set(table, t);
      for (const row of rows) {
        const key = keyOf(table, row);
        const have = t.get(key);
        if (!have || changedAt(row) > changedAt(have.row)) t.set(key, { rev: ++this.rev, row: structuredClone(row) });
      }
    }
  }

  async pull(userId: string, storeId: string, afterRev: number): Promise<{ rev: number; changes: SyncChanges }> {
    this.requireMember(userId, storeId);
    const changes: SyncChanges = {};
    for (const [table, rows] of this.records.get(storeId) ?? []) {
      const newer = [...rows.values()].filter((r) => r.rev > afterRev).map((r) => structuredClone(r.row));
      if (newer.length > 0) changes[table] = newer;
    }
    return { rev: this.rev, changes };
  }
}

/** What the FakeAdapter needs from the phone's data for real syncing (src/data/syncSupport.ts). */
export interface FakeLocalData {
  /** Synced-table rows changed after `since` (all rows when undefined). */
  changesSince(since: string | undefined): Promise<SyncChanges>;
  /** Applies rows from the cloud: newer updatedAt wins. */
  apply(changes: SyncChanges): Promise<void>;
  recordSync(at: string): Promise<unknown>;
  lastSyncedAt(): Promise<string | undefined>;
}

export interface FakeAdapterOptions {
  now?: () => string;
  /** What this phone has, for the upload summary (default: nothing). */
  countLocal?: (whole: boolean) => Promise<Omit<UploadSummary, 'storeName'>>;
  /** With it, the adapter really syncs records; without, only accounts and status. */
  local?: FakeLocalData;
  /** Sync this often while signed in (E2E); 0 = only on demand. */
  pollMs?: number;
  /** This phone's connection (default: navigator.onLine, else online). */
  isOnline?: () => boolean;
}

const NOTHING = { products: 0, sales: 0, dayCloses: 0, detailsKeptOnPhone: 0 };
const OFFLINE = 'No internet. Try again when you are online.';

export function createFakeAdapter(server: FakeServer, opts: FakeAdapterOptions = {}): SyncAdapter {
  const now = opts.now ?? (() => new Date().toISOString());
  const phoneOnline = opts.isOnline ?? (() => typeof navigator === 'undefined' || navigator.onLine !== false);
  const online = () => server.online !== false && phoneOnline();
  const signInStep = new Value<SignInStep>({ kind: 'idle' });
  const user = new Value<SyncUser | null>(null);
  const status = new Value<SyncStatus>({ phase: 'signed-out' });
  const store = new Value<StoreRef | null>(null);
  const invites = new Value<StoreInvite[]>([]);
  /**
   * Version (updatedAt) of each record last sent or received, per table. What
   * differs is sent next time: no clock comparison, so a phone with a wrong
   * clock (or a test clock) still sends its changes.
   */
  let seen = new Map<string, Map<string, string>>();
  let pullRev = 0;
  const unsent = (changes: SyncChanges): SyncChanges =>
    Object.fromEntries(
      Object.entries(changes).map(([t, rows]) => [t, rows.filter((r) => seen.get(t)?.get(keyOf(t, r)) !== changedAt(r))]),
    );
  const remember = (changes: SyncChanges) => {
    for (const [t, rows] of Object.entries(changes)) {
      const m = seen.get(t) ?? new Map<string, string>();
      seen.set(t, m);
      for (const r of rows) m.set(keyOf(t, r), changedAt(r));
    }
  };
  let syncing: Promise<void> | undefined;
  let timer: ReturnType<typeof setInterval> | undefined;

  void opts.local?.lastSyncedAt().then((at) => {
    if (at && !status.get().lastSyncedAt && user.get()) status.set({ ...status.get(), lastSyncedAt: at });
  });

  const me = () => {
    const u = user.get();
    if (!u) throw new SyncError('Sign in first.');
    return u;
  };
  const requireOnline = () => {
    if (!online()) throw new SyncError(OFFLINE);
  };
  const requireOwner = (storeId: string) => {
    const s = store.get();
    if (!s || s.id !== storeId || s.role !== 'owner') throw new SyncError('Only the store owner can do this.');
  };

  async function refresh(): Promise<void> {
    const u = user.get();
    if (!u) {
      invites.set([]);
      store.set(null);
      return;
    }
    const [mine, open] = await Promise.all([server.storeOf(u.id), server.invitesOf(u.id)]);
    if (user.get()?.id !== u.id) return;
    invites.set(open);
    const cur = store.get();
    if (mine?.id !== cur?.id || mine?.role !== cur?.role || mine?.name !== cur?.name) store.set(mine);
  }
  server.watch?.(() => void refresh());

  /** Push what changed here, pull what changed elsewhere. */
  async function syncOnce(): Promise<void> {
    const u = user.get();
    if (!u) return;
    if (!online()) {
      status.set({ ...status.get(), phase: 'offline' });
      return;
    }
    status.set({ ...status.get(), phase: 'syncing' });
    try {
      await refresh();
      const s = store.get();
      const at = now();
      if (s && opts.local) {
        await opts.local.recordSync(at);
        const changes = unsent(await opts.local.changesSince(undefined));
        const allowed = s.role === 'owner' ? changes : Object.fromEntries(Object.entries(changes).filter(([t]) => STAFF_WRITES.includes(t)));
        if (Object.values(allowed).some((rows) => rows.length > 0)) await server.push(u.id, s.id, allowed);
        remember(allowed);
        const pulled = await server.pull(u.id, s.id, pullRev);
        await opts.local.apply(pulled.changes);
        remember(pulled.changes);
        pullRev = pulled.rev;
      }
      status.set({ phase: 'synced', lastSyncedAt: at });
    } catch (err) {
      status.set({ ...status.get(), phase: 'error', error: err instanceof Error ? err.message : String(err) });
    }
  }
  const sync = () => {
    syncing ??= syncOnce().finally(() => {
      syncing = undefined;
    });
    return syncing;
  };

  const startPolling = () => {
    if (!opts.pollMs || timer) return;
    timer = setInterval(() => void sync(), opts.pollMs);
  };
  const stopPolling = () => {
    if (timer) clearInterval(timer);
    timer = undefined;
  };
  if (typeof window !== 'undefined') {
    window.addEventListener('online', () => void sync());
    window.addEventListener('offline', () => {
      if (user.get()) status.set({ ...status.get(), phase: 'offline' });
    });
  }

  return {
    isEnabled: () => true,
    signInStep,
    user,
    status,
    store,
    invites,

    async signIn(email) {
      if (!EMAIL_PATTERN.test(email.trim())) {
        signInStep.set({ kind: 'email', error: 'Enter an email address like name@gmail.com.' });
        return;
      }
      requireOnline();
      signInStep.set({ kind: 'code', email: email.trim().toLowerCase() });
    },

    async submitCode(code) {
      const step = signInStep.get();
      if (step.kind !== 'code') throw new SyncError('Start by entering your email.');
      if (code.trim() !== FAKE_CODE) {
        signInStep.set({ ...step, error: 'That code is not right. Check the email and try again.' });
        return;
      }
      user.set(await server.signIn(step.email));
      signInStep.set({ kind: 'done' });
      seen = new Map(); // a sign-in uploads everything this phone has (no duplicates: same ids)
      pullRev = 0;
      await sync();
      startPolling();
    },

    cancelSignIn() {
      if (signInStep.get().kind !== 'done') signInStep.set({ kind: 'idle' });
    },

    async signOut() {
      // Everything stays on the phone; syncing just stops (HANDOFF_E9 §6.1).
      stopPolling();
      user.set(null);
      signInStep.set({ kind: 'idle' });
      status.set({ phase: 'signed-out' });
      await refresh();
    },

    async syncNow() {
      await sync();
    },

    async createStore(name) {
      const u = me();
      requireOnline();
      if (store.get()) throw new SyncError('This phone is already part of a store.');
      const storeName = name.trim();
      if (!storeName) throw new SyncError('Enter the store name.');
      store.set(await server.createStore(u.id, storeName));
      await sync();
      return { storeName, ...(opts.countLocal ? await opts.countLocal(true) : NOTHING) };
    },

    async inviteMember(storeId, email, role) {
      requireOnline();
      requireOwner(storeId);
      const e = email.trim().toLowerCase();
      if (!EMAIL_PATTERN.test(e)) throw new SyncError('Enter an email address like name@gmail.com.');
      await server.invite(me().id, storeId, e, role);
    },

    async listMembers(storeId) {
      requireOnline();
      return server.listMembers(me().id, storeId);
    },

    async removeMember(storeId, memberId) {
      requireOnline();
      requireOwner(storeId);
      await server.removeMember(me().id, storeId, memberId);
    },

    async acceptInvite(storeId) {
      const u = me();
      requireOnline();
      await server.accept(u.id, storeId);
      await refresh();
      await sync();
      return { storeName: store.get()?.name ?? '', ...(opts.countLocal ? await opts.countLocal(false) : NOTHING) };
    },

    async rejectInvite(storeId) {
      const u = me();
      requireOnline();
      await server.reject(u.id, storeId);
      await refresh();
    },
  };
}
