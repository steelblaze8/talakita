/**
 * Dexie Cloud behind the SyncAdapter contract (HANDOFF_E9 §3, DECISIONS D47/D49).
 * Everything Dexie Cloud-specific about accounts and sharing lives here:
 * realms (= stores), members (= invites and staff), permissions (= roles),
 * the OTP login prompts and the sync state.
 *
 * It depends on a structural slice of `db.cloud` (CloudApi), not on the addon,
 * so it can be tested without the service and the addon stays an optional chunk.
 */
import { liveQuery, type Dexie } from 'dexie';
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
import { EMAIL_PATTERN } from './email.ts';
import { ITEM_EDIT_FIELDS, ORDER_UNPAID_FIELDS, STAFF_TABLES } from './permissions.ts';

// ── The slice of db.cloud this adapter uses ────────────────────────────────

interface Subscription {
  unsubscribe(): void;
}
interface Observable<T> {
  subscribe(next: (value: T) => void): Subscription;
}
interface CurrentValue<T> extends Observable<T> {
  readonly value: T;
}

export interface CloudAlert {
  type: string;
  messageCode: string;
  message: string;
}

export interface CloudInteraction {
  type: string;
  alerts: CloudAlert[];
  onSubmit(params: Record<string, string>): void;
  onCancel(): void;
}

export interface CloudInvite {
  realmId: string;
  accepted?: Date;
  rejected?: Date;
  realm?: { name: string };
  invitedBy?: { email: string };
  accept(): Promise<void>;
  reject(): Promise<void>;
}

export interface CloudApi {
  currentUser: CurrentValue<{ userId?: string; email?: string; isLoggedIn?: boolean }>;
  syncState: CurrentValue<{ status: string; phase: string; error?: Error }>;
  userInteraction: CurrentValue<CloudInteraction | undefined>;
  invites: Observable<CloudInvite[]>;
  events: { syncComplete: Observable<void> };
  login(hints?: { email?: string; grant_type?: 'otp' }): Promise<unknown>;
  logout(options?: { force?: boolean }): Promise<void>;
  sync(options?: { wait?: boolean; purpose?: 'push' | 'pull' }): Promise<void>;
}

/** Rows of Dexie Cloud's own tables, as far as TalaKita reads them. */
interface RealmRow {
  realmId: string;
  name: string;
  owner?: string;
}
interface MemberRow {
  id: string;
  realmId: string;
  email?: string;
  userId?: string;
  invite?: boolean;
  accepted?: Date;
  rejected?: Date;
  permissions?: { add?: '*' | string[]; update?: '*' | Record<string, '*' | string[]>; manage?: '*' | string[] };
}

/** What the adapter needs from this phone's data (src/data/syncSupport.ts). */
export interface PhoneHooks {
  deviceId(): Promise<string>;
  lastSyncedAt(): Promise<string | undefined>;
  recordSync(at: string): Promise<unknown>;
  /** Runs sign-out so that everything stays on the phone (Dexie Cloud's logout clears every table). */
  keepLocalData<T>(action: () => Promise<T>): Promise<T>;
  /** Before signing in again: drops the copies sign-out kept, so old versions aren't uploaded. */
  dropSignedOutCopies(): Promise<number>;
  setCurrentStore(storeId: string | null): Promise<void>;
  countLocal(whole: boolean): Promise<Omit<UploadSummary, 'storeName'>>;
}

export interface DexieCloudAdapterDeps {
  db: Dexie;
  cloud: CloudApi;
  /** TalaKita tables that sync (src/data/db.ts SYNCED_TABLES). */
  syncedTables: readonly string[];
  phone: PhoneHooks;
  now?: () => string;
  isOnline?: () => boolean;
}

// ── Roles (HANDOFF_E9 §6.2) ─────────────────────────────────────────────────

/**
 * How often this phone's "last synced" row is rewritten. Well inside the 15
 * minutes after which other phones count it as behind (SYNC_FRESH_MS).
 */
export const RECORD_SYNC_EVERY_MS = 5 * 60_000;

/** Dexie Cloud's id for a signed-out user. */
const UNAUTHORIZED = 'unauthorized';

/**
 * Staff record sales and close their day; they can void and print. They can't
 * change the menu, the store settings or the members. Owners can do everything.
 */
export const ROLE_PERMISSIONS: Record<MemberRole, NonNullable<MemberRow['permissions']>> = {
  owner: { manage: '*' },
  // specs/v4 F6-06: sales, payments and unpaid edits (src/sync/permissions.ts).
  staff: {
    add: [...STAFF_TABLES],
    update: {
      orders: [...ORDER_UNPAID_FIELDS],
      orderItems: [...ITEM_EDIT_FIELDS],
      phoneSyncs: '*',
    },
  },
};

/**
 * Staff invited by an older version, whose saved permissions lack something
 * staff may do today (D83): a new order field would be refused from their phone.
 */
function isOutdatedStaff(m: MemberRow): boolean {
  if (m.rejected || !m.permissions || m.permissions.manage) return false;
  const lacks = (have: '*' | readonly string[] | undefined, want: readonly string[]) => have !== '*' && !want.every((w) => have?.includes(w));
  const { add, update } = m.permissions;
  if (lacks(add, STAFF_TABLES)) return true;
  if (update === '*') return false;
  return lacks(update?.orders, ORDER_UNPAID_FIELDS) || lacks(update?.orderItems, ITEM_EDIT_FIELDS) || update?.phoneSyncs !== '*';
}

const roleOf = (m: MemberRow): MemberRole => (m.permissions?.manage === '*' ? 'owner' : 'staff');

// ── Plain-words messages ────────────────────────────────────────────────────

const MESSAGES = {
  INVALID_OTP: 'That code is not right. Check the email and try again.',
  INVALID_EMAIL: 'Enter an email address like name@gmail.com.',
  LICENSE_LIMIT_REACHED: 'The store has no free sign-in places left. Ask the owner.',
  NO_SEATS_AVAILABLE: 'The store has no free sign-in places left. Ask the owner.',
  USER_NOT_REGISTERED: 'This email can’t sign in yet. Ask the store owner to invite it.',
  USER_NOT_ACCEPTED: 'This email can’t sign in yet. Ask the store owner to invite it.',
  USER_DEACTIVATED: 'This account has been turned off. Ask the store owner.',
} as const;
const messageFor = (code: string): string | undefined => (MESSAGES as Record<string, string | undefined>)[code];
const OFFLINE = 'No internet. Try again when you are online.';

function alertText(alerts: readonly CloudAlert[]): string | undefined {
  const a = alerts.find((x) => x.type === 'error');
  return a ? (messageFor(a.messageCode) ?? a.message) : undefined;
}

/**
 * Plain words for a stopped sync. A fetch that fails while the phone is online is
 * almost always this web address not being allowed on the database (seen live, D50).
 */
export function syncErrorText(error: Error | undefined): string {
  if (!error) return 'Sync stopped. Try Sync now.';
  if (/failed to fetch|load failed|networkerror/i.test(error.message)) {
    return 'Can’t reach the sync server. If this keeps happening, this web address may not be allowed for cloud sync yet.';
  }
  return error.message;
}

// ── The adapter ─────────────────────────────────────────────────────────────

export function createDexieCloudAdapter(deps: DexieCloudAdapterDeps): SyncAdapter {
  const { db, cloud, phone } = deps;
  const now = deps.now ?? (() => new Date().toISOString());
  const isOnline = deps.isOnline ?? (() => typeof navigator === 'undefined' || navigator.onLine !== false);

  const signInStep = new Value<SignInStep>({ kind: 'idle' });
  const user = new Value<SyncUser | null>(null);
  const status = new Value<SyncStatus>({ phase: 'signed-out' });
  const store = new Value<StoreRef | null>(null);
  const invites = new Value<StoreInvite[]>([]);
  let lastSyncedAt: string | undefined;
  let rawInvites: CloudInvite[] = [];
  /** Email typed on our screen, handed to the addon's email prompt if it asks. */
  let pendingEmail: string | undefined;
  /** Set while signOut is waiting on logout(): a logout confirmation means unsynced changes. */
  let signingOut = false;
  let refusedSignOut = false;
  /** The store new records go into (see the hooks below). */
  let current: StoreRef | null = null;

  const requireOnline = () => {
    if (!isOnline()) throw new SyncError(OFFLINE);
  };
  const me = () => {
    const u = user.get();
    if (!u) throw new SyncError('Sign in first.');
    return u;
  };
  const requireOwner = (storeId: string) => {
    const s = store.get();
    if (!s || s.id !== storeId || s.role !== 'owner') throw new SyncError('Only the store owner can do this.');
  };

  // New records go into the current store. Without this Dexie Cloud files them in the
  // user's private realm, where the store's other phones never see them (seen live, D51).
  // Staff only into the tables they may add to; a put that drops realmId keeps it.
  const mayAdd = (table: string) => current?.role === 'owner' || (ROLE_PERMISSIONS.staff.add as string[]).includes(table);
  for (const t of deps.syncedTables) {
    db.table(t).hook('creating', (_key, obj: { realmId?: string }) => {
      if (current && !obj.realmId && mayAdd(t)) obj.realmId = current.id;
    });
    db.table(t).hook('updating', (mods, _key, obj) => {
      const before = (obj as { realmId?: string }).realmId;
      if (before && 'realmId' in mods && mods.realmId === undefined) return { realmId: before };
      return undefined;
    });
  }

  /**
   * Moves this phone's records that aren't in the store yet (made signed out, or
   * before joining) into it. Owners bring everything; staff only their own sales,
   * items, day closes and phone-sync row (the store's menu and settings win).
   */
  async function claimForStore(s: StoreRef, userId: string): Promise<void> {
    // Also store records the cloud never received (D72): an older version moved them by
    // changing realmId only, and the cloud drops a change to a record it doesn't have.
    // The addon stamps `owner` on every record it sends or receives, so no owner = never sent.
    const outside = (r: { realmId?: string; owner?: string }) =>
      !r.realmId || r.realmId === userId || r.realmId === UNAUTHORIZED || (r.realmId === s.id && !r.owner);
    const keys = (t: string, pred: (r: Record<string, unknown>) => boolean) =>
      db.table(t).filter((r: Record<string, unknown>) => outside(r) && pred(r)).primaryKeys() as Promise<string[]>;
    if (s.role === 'owner') {
      await moveIntoStore(s.id, (t) => keys(t, () => true));
      return;
    }
    const deviceId = await phone.deviceId();
    const ownOrders = new Set((await db.table('orders').where('deviceId').equals(deviceId).primaryKeys()) as string[]);
    await moveIntoStore(s.id, (t) => {
      if (t === 'orders') return keys(t, (r) => r.deviceId === deviceId);
      if (t === 'orderItems') return keys(t, (r) => ownOrders.has(r.orderId as string));
      if (t === 'dayCloses') return keys(t, (r) => r.deviceId === deviceId);
      if (t === 'phoneSyncs') return keys(t, (r) => r.deviceId === deviceId);
      return Promise.resolve([]);
    });
  }
  let claiming: Promise<void> | undefined;
  const claim = () => {
    const s = current;
    const u = user.get();
    if (!s || !u || claiming) return claiming;
    claiming = claimForStore(s, u.id)
      .catch(() => {})
      .finally(() => {
        claiming = undefined;
      });
    return claiming;
  };

  // Status: signed in or not, plus Dexie Cloud's sync state, plus our own last-synced time.
  const updateStatus = () => {
    if (!user.get()) return status.set({ phase: 'signed-out' });
    const s = cloud.syncState.value;
    const base = lastSyncedAt ? { lastSyncedAt } : {};
    if (s.phase === 'offline' || s.status === 'offline') return status.set({ ...base, phase: 'offline' });
    if (s.phase === 'error' || s.status === 'error') {
      return status.set({ ...base, phase: 'error', error: syncErrorText(s.error) });
    }
    if (s.phase === 'in-sync') return status.set({ ...base, phase: 'synced', ...(s.status === 'connected' ? { live: true } : {}) });
    status.set({ ...base, phase: 'syncing' });
  };

  cloud.currentUser.subscribe((u) => {
    const signedIn = Boolean(u.isLoggedIn && u.userId && u.userId !== UNAUTHORIZED);
    const next = signedIn ? { id: u.userId!, email: u.email ?? '' } : null;
    const cur = user.get();
    if (next?.id !== cur?.id || next?.email !== cur?.email) user.set(next);
    if (!signedIn && signInStep.get().kind === 'done') signInStep.set({ kind: 'idle' });
    updateStatus();
    refreshInvites();
  });
  cloud.syncState.subscribe(updateStatus);
  // Writing the phone-sync row is itself a change that syncs, so recording every
  // sync completion loops (one write, one sync, every few seconds: seen live, D50).
  // Record at most every RECORD_SYNC_EVERY_MS; the screen still shows the exact time.
  let lastRecordedAt: string | undefined;
  cloud.events.syncComplete.subscribe(() => {
    if (!user.get()) return;
    void claim(); // records made signed out reach the private realm first; move them on
    lastSyncedAt = now();
    if (!lastRecordedAt || Date.parse(lastSyncedAt) - Date.parse(lastRecordedAt) >= RECORD_SYNC_EVERY_MS) {
      lastRecordedAt = lastSyncedAt;
      void phone.recordSync(lastSyncedAt);
    }
    updateStatus();
  });
  void phone.lastSyncedAt().then((at) => {
    lastSyncedAt ??= at;
    lastRecordedAt ??= at;
    updateStatus();
  });

  // The addon's login prompts become our sign-in steps.
  cloud.userInteraction.subscribe((ui) => {
    if (!ui) return;
    const error = alertText(ui.alerts);
    switch (ui.type) {
      case 'email':
        if (pendingEmail && !error) {
          ui.onSubmit({ email: pendingEmail });
        } else {
          signInStep.set(error ? { kind: 'email', error } : { kind: 'email' });
        }
        return;
      case 'otp': {
        // The addon may show the prompt again (e.g. after a wrong code): keep the email we already show.
        const shown = signInStep.get();
        const email = pendingEmail ?? (shown.kind === 'code' ? shown.email : '');
        signInStep.set({ kind: 'code', email, ...(error ? { error } : {}) });
        return;
      }
      case 'logout-confirmation':
        if (signingOut) {
          refusedSignOut = true;
          ui.onCancel();
        }
        return;
      default: {
        // message-alert: show it on the current step and let the addon carry on.
        const step = signInStep.get();
        const text = error ?? ui.alerts[0]?.message;
        if (step.kind === 'code') signInStep.set({ ...step, ...(text ? { error: text } : {}) });
        else if (step.kind !== 'done' && text) signInStep.set({ kind: 'email', error: text });
        ui.onSubmit({});
      }
    }
  });

  // Invitations waiting for this user.
  function refreshInvites() {
    const u = user.get();
    const open = u ? rawInvites.filter((i) => !i.accepted && !i.rejected) : [];
    invites.set(
      open.map((i) => ({
        storeId: i.realmId,
        storeName: i.realm?.name ?? '',
        ...(i.invitedBy?.email ? { invitedBy: i.invitedBy.email } : {}),
      })),
    );
  }
  cloud.invites.subscribe((list) => {
    rawInvites = list;
    refreshInvites();
  });

  // The owner's phone brings staff permissions up to date after an app update (D83). Once per
  // member and app start, so a refused change can't loop.
  const refreshed = new Set<string>();
  async function refreshStaff(outdated: readonly MemberRow[]): Promise<void> {
    for (const m of outdated) {
      refreshed.add(m.id);
      await db.table('members').update(m.id, { permissions: ROLE_PERMISSIONS.staff }).catch(() => {});
    }
  }

  // The store: the first realm, other than the private one, that this user owns or is a member of.
  liveQuery(async () => {
    const [realms, members] = await Promise.all([
      db.table<RealmRow, string>('realms').toArray(),
      db.table<MemberRow, string>('members').toArray(),
    ]);
    return { realms, members };
  }).subscribe({
    next: ({ realms, members }) => {
      const u = user.get();
      let next: StoreRef | null = null;
      if (u) {
        const mine = realms
          .filter((r) => r.realmId !== u.id && r.realmId !== 'rlm-public')
          .sort((a, b) => a.name.localeCompare(b.name))
          .map((r) => {
            if (r.owner === u.id) return { id: r.realmId, name: r.name, role: 'owner' as const };
            const m = members.find(
              (x) => x.realmId === r.realmId && (x.userId === u.id || x.email === u.email) && x.accepted && !x.rejected,
            );
            return m ? { id: r.realmId, name: r.name, role: roleOf(m) } : null;
          })
          .find((s) => s !== null);
        next = mine ?? null;
      }
      if (next?.role === 'owner') {
        const storeId = next.id;
        void refreshStaff(members.filter((m) => m.realmId === storeId && !refreshed.has(m.id) && isOutdatedStaff(m)));
      }
      const cur = store.get();
      if (next?.id !== cur?.id || next?.name !== cur?.name || next?.role !== cur?.role) {
        store.set(next);
        current = next;
        if (next) {
          void phone.setCurrentStore(next.id);
          void claim();
        }
      }
    },
    error: () => {},
  });

  const waitForStep = (pred: (s: SignInStep) => boolean, done: Promise<unknown>) =>
    new Promise<void>((resolve) => {
      const stop = signInStep.subscribe((s) => {
        if (pred(s)) {
          queueMicrotask(() => stop());
          resolve();
        }
      });
      // then(f, f), not finally(): finally re-throws a failed login as an unhandled rejection.
      const end = () => {
        stop();
        resolve();
      };
      done.then(end, end);
    });

  let login: Promise<unknown> | undefined;

  /**
   * Writes the given records into the store as whole rows (D72). A whole-row write
   * reaches Dexie Cloud as an upsert, which creates a record the cloud never had;
   * a field change (`modify`) is an update, which the cloud drops for such records.
   */
  async function moveIntoStore(realmId: string, rows: (t: string) => Promise<string[]>) {
    const tables = deps.syncedTables.map((t) => db.table(t));
    await db.transaction('rw', tables, async () => {
      for (const t of deps.syncedTables) {
        const ids = await rows(t);
        if (ids.length === 0) continue;
        const records = (await db.table(t).bulkGet(ids)).filter((r): r is Record<string, unknown> => r !== undefined);
        await db.table(t).bulkPut(records.map((r) => ({ ...r, realmId })));
      }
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
      const e = email.trim().toLowerCase();
      if (!EMAIL_PATTERN.test(e)) {
        signInStep.set({ kind: 'email', error: MESSAGES.INVALID_EMAIL });
        return;
      }
      requireOnline();
      pendingEmail = e;
      await phone.dropSignedOutCopies();
      const started = cloud.login({ email: e, grant_type: 'otp' });
      login = started;
      started.then(
        () => {
          if (login !== started) return;
          pendingEmail = undefined;
          if (user.get()) signInStep.set({ kind: 'done' });
        },
        (err: unknown) => {
          if (login !== started) return;
          const step = signInStep.get();
          if (step.kind === 'idle') return; // cancelled
          const text = err instanceof Error ? err.message : String(err);
          signInStep.set(/cancel/i.test(text) ? { kind: 'email' } : { kind: 'email', error: text || 'Sign-in failed. Try again.' });
        },
      );
      await waitForStep((s) => s.kind === 'code' || s.kind === 'done' || (s.kind === 'email' && !!s.error), started);
    },

    async submitCode(code) {
      const ui = cloud.userInteraction.value;
      const step = signInStep.get();
      if (step.kind !== 'code' || ui?.type !== 'otp') throw new SyncError('Start by entering your email.');
      const before = step;
      ui.onSubmit({ otp: code.trim() });
      await waitForStep((s) => s !== before && (s.kind === 'done' || s.kind === 'email' || (s.kind === 'code' && !!s.error)), login ?? Promise.resolve());
    },

    cancelSignIn() {
      if (signInStep.get().kind === 'done') return;
      pendingEmail = undefined;
      signInStep.set({ kind: 'idle' });
      cloud.userInteraction.value?.onCancel();
    },

    async signOut() {
      if (!user.get()) return;
      try {
        await cloud.sync({ wait: true, purpose: 'push' });
      } catch {
        // Offline: logout below finds out whether anything is unsent.
      }
      signingOut = true;
      refusedSignOut = false;
      try {
        await phone.keepLocalData(() => cloud.logout());
      } catch (err) {
        if (refusedSignOut) {
          throw new SyncError(
            'Some changes on this phone haven’t reached the cloud yet. Connect to the internet, tap Sync now, then sign out.',
          );
        }
        // Logout signs out first and then pulls; offline, that pull fails after the sign-out happened.
        if (user.get()) throw err;
      } finally {
        signingOut = false;
      }
      await phone.setCurrentStore(null);
      signInStep.set({ kind: 'idle' });
      store.set(null);
      current = null;
    },

    async syncNow() {
      if (!user.get()) return;
      if (!isOnline()) {
        status.set({ ...status.get(), phase: 'offline' });
        return;
      }
      try {
        await cloud.sync({ wait: true, purpose: 'push' });
      } catch {
        updateStatus();
      }
    },

    async createStore(name) {
      me();
      requireOnline();
      if (store.get()) throw new SyncError('This phone is already part of a store.');
      const storeName = name.trim();
      if (!storeName) throw new SyncError('Enter the store name.');
      const realmId = (await db.table('realms').add({ name: storeName, represents: 'a TalaKita store' })) as string;
      // The whole phone goes into the new store: menu, sales, closes, settings.
      await moveIntoStore(realmId, (t) => db.table(t).toCollection().primaryKeys() as Promise<string[]>);
      current = { id: realmId, name: storeName, role: 'owner' };
      await phone.setCurrentStore(realmId);
      void cloud.sync().catch(() => {});
      return { storeName, ...(await phone.countLocal(true)) };
    },

    async inviteMember(storeId, email, role) {
      requireOnline();
      requireOwner(storeId);
      const e = email.trim().toLowerCase();
      if (!EMAIL_PATTERN.test(e)) throw new SyncError(MESSAGES.INVALID_EMAIL);
      const members = db.table<MemberRow, string>('members');
      const existing = await members.where('realmId').equals(storeId).toArray();
      if (existing.some((m) => m.email?.toLowerCase() === e && !m.rejected)) throw new SyncError(`${e} is already invited.`);
      await members.add({ realmId: storeId, email: e, invite: true, permissions: ROLE_PERMISSIONS[role] } as MemberRow);
    },

    async listMembers(storeId) {
      requireOnline();
      const u = me();
      if (store.get()?.id !== storeId) throw new SyncError('You are not a member of this store.');
      const rows = await db.table<MemberRow, string>('members').where('realmId').equals(storeId).toArray();
      return rows
        .filter((m) => !m.rejected && m.userId !== u.id && m.email)
        .map((m): Member => ({ id: m.id, email: m.email!, role: roleOf(m), accepted: Boolean(m.accepted) }));
    },

    async removeMember(storeId, memberId) {
      requireOnline();
      requireOwner(storeId);
      await db.table('members').delete(memberId);
    },

    async acceptInvite(storeId) {
      me();
      requireOnline();
      const invite = rawInvites.find((i) => i.realmId === storeId && !i.accepted && !i.rejected);
      if (!invite) throw new SyncError('This invitation is no longer open.');
      await invite.accept();
      // Pull the store (realm, membership, permissions) before writing into it.
      await cloud.sync({ wait: true, purpose: 'pull' });
      // Only this phone's own sales join the store; the store's menu replaces this phone's.
      const joined: StoreRef = { id: storeId, name: invite.realm?.name ?? '', role: 'staff' };
      current ??= joined;
      await claimForStore(joined, me().id);
      await phone.setCurrentStore(storeId);
      void cloud.sync().catch(() => {});
      return { storeName: invite.realm?.name ?? '', ...(await phone.countLocal(false)) };
    },

    async rejectInvite(storeId) {
      me();
      requireOnline();
      const invite = rawInvites.find((i) => i.realmId === storeId && !i.accepted && !i.rejected);
      if (invite) await invite.reject();
    },
  };
}
