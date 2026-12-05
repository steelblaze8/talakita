/** Backup reminder rule (HANDOFF §6.9). */
import { BACKUP_REMINDER_DAYS } from './constants.ts';

const DAY_MS = 86_400_000;

/**
 * True when there has never been a (valid) backup, or the last one is older than
 * `days` (7; 30 while cloud sync is on).
 */
export function needsBackupReminder(lastBackupAt: string | undefined, now: string, days: number = BACKUP_REMINDER_DAYS): boolean {
  const last = lastBackupAt ? Date.parse(lastBackupAt) : NaN;
  if (Number.isNaN(last)) return true;
  return Date.parse(now) - last > days * DAY_MS;
}
