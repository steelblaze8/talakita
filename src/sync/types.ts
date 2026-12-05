/**
 * The sync adapter contract (HANDOFF_E9 §3). Screens and the data layer reach
 * cloud sync only through this interface, so the provider (Dexie Cloud today,
 * possibly Supabase later) can be swapped without touching the app.
 *
 * Nothing here mentions Dexie Cloud. Provider concepts (realms, members,
 * roles) are mapped to TalaKita's own: a *store* shared by *members*.
 */

/** Minimal observable: call `subscribe` to get the current value now and every change; call the returned function to stop. */
export interface Subscribable<T> {
  get(): T;
  subscribe(listener: (value: T) => void): () => void;
}

export type SyncPhase = 'off' | 'signed-out' | 'offline' | 'syncing' | 'synced' | 'error';

export interface SyncStatus {
  phase: SyncPhase;
  /** When this phone last finished a sync (ISO UTC), if ever. */
  lastSyncedAt?: string;
  /** Present when phase is 'error'. Plain words for the detail sheet. */
  error?: string;
  /** In sync and connected: changes arrive as they happen, so "last synced" is now. */
  live?: boolean;
}

export interface SyncUser {
  /** Provider's stable user id. */
  id: string;
  email: string;
}

export type MemberRole = 'owner' | 'staff';

export interface StoreRef {
  id: string;
  name: string;
  /** This user's role in the store. */
  role: MemberRole;
}

/** What the first sign-in sent to the store (HANDOFF_E9 §6.3), for the summary shown after it. */
export interface UploadSummary {
  storeName: string;
  products: number;
  sales: number;
  dayCloses: number;
  /** Orders whose Senior/PWD names and IDs stayed on this phone. */
  detailsKeptOnPhone: number;
}

export interface Member {
  id: string;
  email: string;
  role: MemberRole;
  /** False until the invited person accepts. */
  accepted: boolean;
}

/** One step of the sign-in conversation, for TalaKita's own screens (HANDOFF_E9 §6.1). */
export type SignInStep =
  | { kind: 'idle' }
  | { kind: 'email'; error?: string }
  | { kind: 'code'; email: string; error?: string }
  | { kind: 'done' };

/** An invitation waiting for this user to accept. */
export interface StoreInvite {
  storeId: string;
  storeName: string;
  invitedBy?: string;
}

export interface SyncAdapter {
  /** False when the build has sync turned off (VITE_SYNC_ENABLED) or no database is configured. */
  isEnabled(): boolean;
  /** Starts the one-time-code flow for `email`; the next step is 'code'. */
  signIn(email: string): Promise<void>;
  /** Finishes sign-in with the code from the email. */
  submitCode(code: string): Promise<void>;
  /** Abandons a sign-in in progress. */
  cancelSignIn(): void;
  /**
   * Stops syncing. Refuses (SyncError) while this phone has changes the cloud
   * hasn't received. Phone-only data (settings, Senior/PWD details) stays.
   */
  signOut(): Promise<void>;
  readonly signInStep: Subscribable<SignInStep>;
  readonly user: Subscribable<SyncUser | null>;
  readonly status: Subscribable<SyncStatus>;
  /** Push and pull now. Never needed for correctness: sales save locally first. */
  syncNow(): Promise<void>;

  /** Creates a store owned by this user and moves this phone's data into it. */
  createStore(name: string): Promise<UploadSummary>;
  /** The store this phone's data belongs to, once signed in and set up. */
  readonly store: Subscribable<StoreRef | null>;
  inviteMember(storeId: string, email: string, role: MemberRole): Promise<void>;
  listMembers(storeId: string): Promise<Member[]>;
  removeMember(storeId: string, memberId: string): Promise<void>;
  readonly invites: Subscribable<StoreInvite[]>;
  /** Joins the store and moves this phone's own sales into it (not its menu). */
  acceptInvite(storeId: string): Promise<UploadSummary>;
  rejectInvite(storeId: string): Promise<void>;
}

/** Thrown for things the person can fix (bad email, wrong code, not allowed). The message is shown as is. */
export class SyncError extends Error {
  override name = 'SyncError';
}
