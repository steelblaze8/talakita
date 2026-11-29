/**
 * In-memory sync provider for tests (HANDOFF_E9 §3). Several adapters can
 * share one FakeCloud to act as phones of the same store. The one-time code
 * is always FAKE_CODE. Data transfer between phones arrives in a later
 * milestone; this covers sign-in, stores, members, invites and status.
 */
import {
  SyncError,
  type Member,
  type MemberRole,
  type SignInStep,
  type StoreInvite,
  type StoreRef,
  type UploadSummary,
  type SyncAdapter,
  type SyncStatus,
  type SyncUser,
} from './types.ts';
import { Value } from './value.ts';
import { EMAIL_PATTERN } from './email.ts';

export const FAKE_CODE = '123456';

interface FakeMember extends Member {
  storeId: string;
}

/** The pretend server: users, stores and members, shared by every adapter connected to it. */
export class FakeCloud {
  online = true;
  readonly users = new Map<string, SyncUser>();
  readonly stores = new Map<string, { id: string; name: string; ownerId: string }>();
  readonly members: FakeMember[] = [];
  private seq = 0;
  /** Adapters to notify when membership changes (invites appear, removals). */
  readonly watchers = new Set<() => void>();

  nextId(prefix: string): string {
    return `${prefix}-${++this.seq}`;
  }

  userFor(email: string): SyncUser {
    const key = email.trim().toLowerCase();
    let u = this.users.get(key);
    if (!u) {
      u = { id: this.nextId('usr'), email: key };
      this.users.set(key, u);
    }
    return u;
  }

  changed(): void {
    for (const w of [...this.watchers]) w();
  }
}

export interface FakeAdapterOptions {
  now?: () => string;
  /** What this phone has, for the upload summary (default: nothing). */
  countLocal?: (whole: boolean) => Promise<Omit<UploadSummary, 'storeName'>>;
}

const NOTHING = { products: 0, sales: 0, dayCloses: 0, detailsKeptOnPhone: 0 };
const EMAIL = EMAIL_PATTERN;

export function createFakeAdapter(cloud: FakeCloud, opts: FakeAdapterOptions = {}): SyncAdapter {
  const now = opts.now ?? (() => new Date().toISOString());
  const signInStep = new Value<SignInStep>({ kind: 'idle' });
  const user = new Value<SyncUser | null>(null);
  const status = new Value<SyncStatus>({ phase: 'signed-out' });
  const store = new Value<StoreRef | null>(null);
  const invites = new Value<StoreInvite[]>([]);

  const me = () => {
    const u = user.get();
    if (!u) throw new SyncError('Sign in first.');
    return u;
  };
  const requireOnline = () => {
    if (!cloud.online) throw new SyncError('No internet. Try again when you are online.');
  };
  const roleIn = (storeId: string, userId: string): MemberRole | undefined => {
    const s = cloud.stores.get(storeId);
    if (s?.ownerId === userId) return 'owner';
    const u = [...cloud.users.values()].find((x) => x.id === userId);
    const m = cloud.members.find((x) => x.storeId === storeId && x.email === u?.email && x.accepted);
    return m?.role;
  };
  const requireOwner = (storeId: string) => {
    if (roleIn(storeId, me().id) !== 'owner') throw new SyncError('Only the store owner can do this.');
  };

  const refresh = () => {
    const u = user.get();
    if (!u) {
      invites.set([]);
      store.set(null);
      return;
    }
    const pending = cloud.members.filter((m) => m.email === u.email && !m.accepted);
    invites.set(pending.map((m) => ({ storeId: m.storeId, storeName: cloud.stores.get(m.storeId)?.name ?? '' })));
    const mine = [...cloud.stores.values()].find((s) => roleIn(s.id, u.id) !== undefined);
    const role = mine && roleIn(mine.id, u.id);
    const current = store.get();
    if (mine?.id !== current?.id || role !== current?.role) store.set(mine && role ? { id: mine.id, name: mine.name, role } : null);
  };
  cloud.watchers.add(refresh);

  const markSynced = () => status.set({ phase: 'synced', lastSyncedAt: now() });

  return {
    isEnabled: () => true,
    signInStep,
    user,
    status,
    store,
    invites,

    async signIn(email) {
      if (!EMAIL.test(email.trim())) {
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
      user.set(cloud.userFor(step.email));
      signInStep.set({ kind: 'done' });
      refresh();
      markSynced();
    },

    cancelSignIn() {
      if (signInStep.get().kind !== 'done') signInStep.set({ kind: 'idle' });
    },

    async signOut() {
      user.set(null);
      signInStep.set({ kind: 'idle' });
      status.set({ phase: 'signed-out' });
      refresh();
    },

    async syncNow() {
      if (!user.get()) return;
      if (!cloud.online) {
        status.set({ ...status.get(), phase: 'offline' });
        return;
      }
      status.set({ ...status.get(), phase: 'syncing' });
      markSynced();
    },

    async createStore(name) {
      const u = me();
      requireOnline();
      if (store.get()) throw new SyncError('This phone is already part of a store.');
      const s = { id: cloud.nextId('store'), name: name.trim(), ownerId: u.id };
      cloud.stores.set(s.id, s);
      cloud.changed();
      return { storeName: s.name, ...(opts.countLocal ? await opts.countLocal(true) : NOTHING) };
    },

    async inviteMember(storeId, email, role) {
      requireOnline();
      requireOwner(storeId);
      const e = email.trim().toLowerCase();
      if (!EMAIL.test(e)) throw new SyncError('Enter an email address like name@gmail.com.');
      if (cloud.members.some((m) => m.storeId === storeId && m.email === e)) throw new SyncError(`${e} is already invited.`);
      cloud.members.push({ id: cloud.nextId('mbr'), storeId, email: e, role, accepted: false });
      cloud.changed();
    },

    async listMembers(storeId) {
      requireOnline();
      if (roleIn(storeId, me().id) === undefined) throw new SyncError('You are not a member of this store.');
      return cloud.members.filter((m) => m.storeId === storeId).map(({ storeId: _s, ...m }) => m);
    },

    async removeMember(storeId, memberId) {
      requireOnline();
      requireOwner(storeId);
      const i = cloud.members.findIndex((m) => m.storeId === storeId && m.id === memberId);
      if (i >= 0) cloud.members.splice(i, 1);
      cloud.changed();
    },

    async acceptInvite(storeId) {
      const { email } = me();
      requireOnline();
      const m = cloud.members.find((x) => x.storeId === storeId && x.email === email);
      if (!m) throw new SyncError('This invitation is no longer open.');
      m.accepted = true;
      cloud.changed();
      return { storeName: cloud.stores.get(storeId)?.name ?? '', ...(opts.countLocal ? await opts.countLocal(false) : NOTHING) };
    },

    async rejectInvite(storeId) {
      const { email } = me();
      requireOnline();
      const i = cloud.members.findIndex((x) => x.storeId === storeId && x.email === email && !x.accepted);
      if (i >= 0) cloud.members.splice(i, 1);
      cloud.changed();
    },
  };
}
