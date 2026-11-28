/** UI-side backup flows shared by Settings and the reminder banner. */
import { exportBackup, getDb, markBackupDone } from '../data/index.ts';
import { backupFilename } from '../domain/index.ts';
import { shareOrDownload, type ShareOutcome } from './files.ts';

/** Shares (or downloads) a full backup. Records the backup time unless cancelled. */
export async function backUpNow(): Promise<ShareOutcome> {
  const db = getDb();
  const backup = await exportBackup(db);
  const outcome = await shareOrDownload(
    backupFilename(backup.staffName || 'phone', backup.exportedAt),
    JSON.stringify(backup, null, 2),
  );
  if (outcome !== 'cancelled') await markBackupDone(db);
  return outcome;
}

export const backupOutcomeText: Record<ShareOutcome, string> = {
  shared: 'Backup shared. Keep it somewhere safe (Drive, Messenger to yourself, email).',
  downloaded: 'Backup saved to your Downloads.',
  cancelled: 'Backup cancelled.',
};
