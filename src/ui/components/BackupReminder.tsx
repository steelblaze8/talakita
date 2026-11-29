import { useState } from 'react';
import { useLastBackupAt, useOrderCount } from '../../data/index.ts';
import { BACKUP_REMINDER_DAYS_SYNCED, daysBetween, needsBackupReminder } from '../../domain/index.ts';
import { useSubscribable, useSync } from '../sync/context.ts';
import { backUpNow, backupOutcomeText } from '../backupActions.ts';
import { errorMessage } from '../format.ts';

/**
 * Backup reminder (HANDOFF §6.9): shown when the last backup is more than
 * 7 days old (or never), once there is at least one order worth protecting.
 * Signed in to cloud sync, the sales are also in the cloud: monthly, worded
 * as a second copy (HANDOFF_E9 §7).
 */
export function BackupReminder() {
  const sync = useSync();
  const syncing = useSubscribable(sync.user) !== null;
  const last = useLastBackupAt();
  const orders = useOrderCount();
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (message) return <p className="notice" role="status">{message}</p>;
  if (last === undefined || orders === undefined || orders === 0) return null;
  const now = new Date().toISOString();
  if (!needsBackupReminder(last ?? undefined, now, syncing ? BACKUP_REMINDER_DAYS_SYNCED : undefined)) return null;

  const days = last ? daysBetween(last, now) : null;
  return (
    <div className="reminder" role="region" aria-label="Backup reminder">
      {syncing ? (
        <p>
          <strong>Cloud sync is on.</strong> A file backup is still recommended monthly
          {days === null ? ' (none yet).' : ` (last one ${days} days ago).`}
        </p>
      ) : (
        <p>
          <strong>{days === null ? 'No backup yet.' : `Last backup ${days} days ago.`}</strong> Your sales are only on this
          phone.
        </p>
      )}
      <button type="button" disabled={busy} onClick={() => {
        setBusy(true);
        backUpNow().then((o) => setMessage(backupOutcomeText[o])).catch((e) => setMessage(errorMessage(e))).finally(() => setBusy(false));
      }}>
        Back up now
      </button>
    </div>
  );
}
