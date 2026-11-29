/**
 * Settings → Cloud sync (HANDOFF_E9 §6): sign in with an emailed code, create
 * or join a store, invite staff, sign out. Only shown when the build has sync.
 * Talks to the sync adapter only, never to the provider.
 */
import { useCallback, useEffect, useId, useState, type FormEvent } from 'react';
import { SYNC_COPY } from '../../copy.ts';
import { relativeManilaTime } from '../../domain/index.ts';
import { SyncError, type Member, type MemberRole, type StoreRef, type SyncStatus, type UploadSummary } from '../../sync/types.ts';
import { uploadSummaryText } from '../sync/summary.ts';
import { errorMessage as appErrorMessage } from '../format.ts';
import { useSubscribable, useSync } from '../sync/context.ts';

type Status = { ok: boolean; text: string } | null;

/** Sync messages are written to be shown as they are (an email must keep its case). */
const errorMessage = (e: unknown) => (e instanceof SyncError ? e.message : appErrorMessage(e));

function StatusLine({ status }: { status: Status }) {
  if (!status) return null;
  return <p className={status.ok ? 'notice' : 'error'} role={status.ok ? 'status' : 'alert'}>{status.text}</p>;
}

function syncStatusText(s: SyncStatus, now: Date): string {
  const last = s.lastSyncedAt ? ` · last synced ${relativeManilaTime(s.lastSyncedAt, now)}` : '';
  switch (s.phase) {
    case 'synced':
      return `Synced${last}`;
    case 'syncing':
      return `Syncing…${last}`;
    case 'offline':
      return `Offline: sales are saved on this phone and sync when you're back online${last}`;
    case 'error':
      return `Sync stopped: ${s.error ?? 'try Sync now'}${last}`;
    default:
      return 'Not signed in';
  }
}

function SignIn() {
  const sync = useSync();
  const step = useSubscribable(sync.signInStep);
  const id = useId();
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const run = (action: () => Promise<void>) => (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFailure(null);
    action()
      .catch((err: unknown) => setFailure(errorMessage(err)))
      .finally(() => setBusy(false));
  };

  if (step.kind === 'code') {
    return (
      <form className="stack" onSubmit={run(() => sync.submitCode(code))} noValidate aria-label="Enter the code">
        <p>
          We emailed a sign-in code{step.email ? <> to <strong>{step.email}</strong></> : null}. It may take a minute; check Spam
          too.
        </p>
        <div className="field">
          <label htmlFor={`${id}-code`}>Code</label>
          <input id={`${id}-code`} autoComplete="one-time-code" autoCapitalize="characters" autoCorrect="off" spellCheck={false} value={code} onChange={(e) => setCode(e.target.value)} />
        </div>
        {(step.error ?? failure) && <p className="error" role="alert">{step.error ?? failure}</p>}
        <div className="row">
          <button type="submit" className="grow" disabled={busy || !code.trim()}>Sign in</button>
          <button type="button" className="secondary" onClick={() => sync.cancelSignIn()}>Cancel</button>
        </div>
      </form>
    );
  }

  const error = (step.kind === 'email' ? step.error : undefined) ?? failure;
  return (
    <form className="stack" onSubmit={run(() => sync.signIn(email))} noValidate aria-label="Sign in">
      <p className="small">{SYNC_COPY.intro}</p>
      <div className="field">
        <label htmlFor={`${id}-email`}>Email</label>
        <input id={`${id}-email`} type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      <button type="submit" disabled={busy}>Send code</button>
    </form>
  );
}

function NoStore({ defaultName, onDone }: { defaultName: string; onDone: (s: UploadSummary) => void }) {
  const sync = useSync();
  const invites = useSubscribable(sync.invites);
  const id = useId();
  const [name, setName] = useState(defaultName);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<Status>(null);

  const act = (action: () => Promise<UploadSummary | void>) => {
    setBusy(true);
    setStatus(null);
    action()
      .then((s) => s && onDone(s))
      .catch((err: unknown) => setStatus({ ok: false, text: errorMessage(err) }))
      .finally(() => setBusy(false));
  };

  return (
    <div className="stack">
      {invites.length > 0 && (
        <ul className="stack" aria-label="Invitations">
          {invites.map((inv) => (
            <li key={inv.storeId} className="stack">
              <p>
                <strong>{inv.storeName || 'A store'}</strong> invited you{inv.invitedBy ? ` (${inv.invitedBy})` : ''}.
              </p>
              <p className="muted small">{SYNC_COPY.joinNote}</p>
              <div className="row">
                <button type="button" className="grow" disabled={busy} onClick={() => act(() => sync.acceptInvite(inv.storeId))}>
                  Join {inv.storeName || 'store'}
                </button>
                <button type="button" className="secondary" disabled={busy} onClick={() => act(() => sync.rejectInvite(inv.storeId))}>
                  Decline
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <form className="stack" aria-label="Create a store" noValidate onSubmit={(e) => {
        e.preventDefault();
        act(() => sync.createStore(name));
      }}>
        <p className="small">{SYNC_COPY.createNote}</p>
        <div className="field">
          <label htmlFor={`${id}-store`}>Store name</label>
          <input id={`${id}-store`} value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <button type="submit" className="secondary" disabled={busy}>Create store</button>
      </form>
      <StatusLine status={status} />
    </div>
  );
}

function Members({ store }: { store: StoreRef }) {
  const sync = useSync();
  const id = useId();
  const [members, setMembers] = useState<Member[] | null>(null);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<MemberRole>('staff');
  const [status, setStatus] = useState<Status>(null);

  const reload = useCallback(() => {
    sync.listMembers(store.id).then(setMembers, (err: unknown) => setStatus({ ok: false, text: errorMessage(err) }));
  }, [sync, store.id]);
  useEffect(reload, [reload]);

  return (
    <div className="stack">
      <h3 className="field-legend">People in this store</h3>
      {members === null ? (
        <p className="muted small">Loading…</p>
      ) : members.length === 0 ? (
        <p className="muted small">Only you so far.</p>
      ) : (
        <ul className="stack" aria-label="Members">
          {members.map((m) => (
            <li key={m.id} className="row">
              <span className="grow">
                {m.email} · {m.role === 'owner' ? 'Owner' : 'Staff'} · {m.accepted ? 'Joined' : 'Invited'}
              </span>
              <button
                type="button"
                className="secondary small-button"
                aria-label={`Remove ${m.email}`}
                onClick={() => {
                  sync.removeMember(store.id, m.id).then(reload, (err: unknown) => setStatus({ ok: false, text: errorMessage(err) }));
                }}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
      <form className="stack" aria-label="Invite someone" noValidate onSubmit={(e) => {
        e.preventDefault();
        setStatus(null);
        sync
          .inviteMember(store.id, email, role)
          .then(() => {
            setStatus({ ok: true, text: `Invitation sent to ${email.trim().toLowerCase()}.` });
            setEmail('');
            reload();
          })
          .catch((err: unknown) => setStatus({ ok: false, text: errorMessage(err) }));
      }}>
        <div className="field">
          <label htmlFor={`${id}-invite`}>Invite by email</label>
          <input id={`${id}-invite`} type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor={`${id}-role`}>Role</label>
          <select id={`${id}-role`} value={role} onChange={(e) => setRole(e.target.value as MemberRole)}>
            <option value="staff">Staff: sells, voids, closes the day</option>
            <option value="owner">Owner: also edits the menu and settings</option>
          </select>
        </div>
        <button type="submit" className="secondary">Send invite</button>
      </form>
      <StatusLine status={status} />
    </div>
  );
}

function SignedIn({ email, businessName }: { email: string; businessName: string }) {
  const sync = useSync();
  const status = useSubscribable(sync.status);
  const store = useSubscribable(sync.store);
  const [summary, setSummary] = useState<string | null>(null);
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const [result, setResult] = useState<Status>(null);

  return (
    <div className="stack">
      <p>Signed in as <strong>{email}</strong></p>
      <p data-testid="sync-status" role="status">{syncStatusText(status, new Date())}</p>
      <button type="button" className="secondary" onClick={() => void sync.syncNow()}>Sync now</button>
      {summary && <p className="notice" role="status" data-testid="upload-summary">{summary}</p>}
      {store ? (
        <>
          <p data-testid="sync-store">
            Store: <strong>{store.name}</strong> · {store.role === 'owner' ? 'You are an owner' : 'You are staff'}
          </p>
          {store.role === 'owner' && <Members store={store} />}
        </>
      ) : (
        <NoStore defaultName={businessName} onDone={(s) => setSummary(uploadSummaryText(s))} />
      )}
      {confirmSignOut ? (
        <div className="stack" role="group" aria-label="Sign out?">
          <p className="small">{SYNC_COPY.signOutNote}</p>
          <div className="row">
            <button type="button" className="grow" onClick={() => {
              setResult(null);
              sync
                .signOut()
                .then(() => setConfirmSignOut(false))
                .catch((err: unknown) => setResult({ ok: false, text: errorMessage(err) }));
            }}>
              Sign out
            </button>
            <button type="button" className="secondary" onClick={() => setConfirmSignOut(false)}>Stay signed in</button>
          </div>
        </div>
      ) : (
        <button type="button" className="secondary" onClick={() => setConfirmSignOut(true)}>Sign out…</button>
      )}
      <StatusLine status={result} />
    </div>
  );
}

/** Rendered only when the build has cloud sync. */
export function CloudSyncSection({ businessName }: { businessName: string }) {
  const sync = useSync();
  const user = useSubscribable(sync.user);
  if (!sync.isEnabled()) return null;
  return (
    <section className="card stack" aria-label="Cloud sync">
      <h2 className="section-title">Cloud sync</h2>
      {user ? <SignedIn email={user.email} businessName={businessName} /> : <SignIn />}
    </section>
  );
}
