/**
 * Sync status chip (HANDOFF_E9 §7), on every screen while signed in to cloud
 * sync: "Synced · 2 min ago", "Syncing…", "Offline · 5 sales waiting to sync",
 * "Sync error · tap for details". Tapping it opens the detail sheet.
 * Sales never wait for it: they save on the phone first.
 */
import { useState } from 'react';
import { usePendingSales } from '../../data/index.ts';
import type { SyncStatus } from '../../sync/types.ts';
import { useSubscribable, useSync } from '../sync/context.ts';
import { chipText, pendingText, statusDetail } from '../sync/summary.ts';
import { Sheet } from './Sheet.tsx';

export function SyncChip({ deviceId }: { deviceId: string }) {
  const sync = useSync();
  const user = useSubscribable(sync.user);
  const status = useSubscribable(sync.status);
  const store = useSubscribable(sync.store);
  const pending = usePendingSales(deviceId, status.lastSyncedAt) ?? 0;
  const [open, setOpen] = useState(false);
  if (!sync.isEnabled() || !user) return null;

  const now = new Date();
  return (
    <>
      <button
        type="button"
        className={`sync-chip sync-chip-${status.phase}`}
        data-testid="sync-chip"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        {chipText(status, pending, now)}
      </button>
      {open && (
        <Sheet title="Cloud sync" onClose={() => setOpen(false)}>
          <SyncDetail status={status} pending={pending} store={store?.name ?? null} email={user.email} now={now} />
          <div className="row">
            <button type="button" className="grow" onClick={() => void sync.syncNow()}>Sync now</button>
            <button type="button" className="secondary" onClick={() => setOpen(false)}>Close</button>
          </div>
          <a href="#/settings" onClick={() => setOpen(false)}>Cloud sync settings</a>
        </Sheet>
      )}
    </>
  );
}

function SyncDetail(props: { status: SyncStatus; pending: number; store: string | null; email: string; now: Date }) {
  return (
    <dl className="totals" data-testid="sync-detail">
      <dt>Status</dt>
      <dd>{statusDetail(props.status, props.now)}</dd>
      <dt>Waiting to sync</dt>
      <dd>{pendingText(props.pending)}</dd>
      <dt>Store</dt>
      <dd>{props.store ?? 'Not set up yet'}</dd>
      <dt>Signed in as</dt>
      <dd>{props.email}</dd>
    </dl>
  );
}
