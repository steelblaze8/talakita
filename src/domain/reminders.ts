/** Backup reminder rule (HANDOFF §6.9). */
import { BACKUP_REMINDER_DAYS } from './constants.ts';

const DAY_MS = 86_400_000;

/** True when there has never been a (valid) backup, or the last one is more than 7 days old. */
export function needsBackupReminder(lastBackupAt: string | undefined, now: string): boolean {
  const last = lastBackupAt ? Date.parse(lastBackupAt) : NaN;
  if (Number.isNaN(last)) return true;
  return Date.parse(now) - last > BACKUP_REMINDER_DAYS * DAY_MS;
}
