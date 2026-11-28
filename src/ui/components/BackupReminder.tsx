import { useState } from 'react';
import { useLastBackupAt, useOrderCount } from '../../data/index.ts';
import { daysBetween, needsBackupReminder } from '../../domain/index.ts';
import { backUpNow, backupOutcomeText } from '../backupActions.ts';
import { errorMessage } from '../format.ts';

/**
 * Backup reminder (HANDOFF §6.9): shown when the last backup is more than
 * 7 days old (or never), once there is at least one order worth protecting.
 */
export function BackupReminder() {
  const last = useLastBackupAt();
  const orders = useOrderCount();
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (message) return <p className="notice" role="status">{message}</p>;
  if (last === undefined || orders === undefined || orders === 0) return null;
  const now = new Date().toISOString();
  if (!needsBackupReminder(last ?? undefined, now)) return null;

  const days = last ? daysBetween(last, now) : null;
  return (
    <div className="reminder" role="region" aria-label="Backup reminder">
      <p>
        <strong>{days === null ? 'No backup yet.' : `Last backup ${days} days ago.`}</strong> Your sales are only on this
        phone.
      </p>
      <button type="button" disabled={busy} onClick={() => {
        setBusy(true);
        backUpNow().then((o) => setMessage(backupOutcomeText[o])).catch((e) => setMessage(errorMessage(e))).finally(() => setBusy(false));
      }}>
        Back up now
      </button>
    </div>
  );
}
