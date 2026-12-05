/**
 * Provider-independent sync rules (HANDOFF_E9 §7, §9.1). Dexie Cloud doesn't
 * expose a pending-change count or a last-synced time (DECISIONS D47), so
 * TalaKita derives both from its own data.
 */
import { addDays, manilaDateKey, manilaDayStartUtc, manilaParts } from './time.ts';

/** How recent a phone's last sync must be for "today" totals to count as complete. */
export const SYNC_FRESH_MS = 15 * 60_000;

/**
 * Sales this phone saved or voided since its last finished sync: what the
 * status chip shows as "5 sales waiting to sync". Never synced = all of them.
 */
export function pendingCount(
  orders: readonly { deviceId: string; updatedAt: string }[],
  deviceId: string,
  lastSyncedAt: string | undefined,
): number {
  return orders.filter((o) => o.deviceId === deviceId && (lastSyncedAt === undefined || o.updatedAt > lastSyncedAt)).length;
}

/** What each phone last reported, kept in a synced table (one row per phone). */
export interface PhoneSync {
  deviceId: string;
  staffName: string;
  lastSyncedAt: string;
}

export interface Coverage {
  complete: boolean;
  /** Phones whose sales for the period may be missing, oldest sync first. */
  behind: PhoneSync[];
}

/**
 * Do the totals for a Manila day include every phone? A phone counts when it
 * last synced after that day ended, or (for today) within SYNC_FRESH_MS.
 */
export function syncCoverage(phones: readonly PhoneSync[], dateKey: string, now: Date, freshMs = SYNC_FRESH_MS): Coverage {
  const dayEnd = manilaDayStartUtc(addDays(dateKey, 1));
  const freshSince = new Date(now.getTime() - freshMs).toISOString();
  const needed = dayEnd < freshSince ? dayEnd : freshSince;
  const behind = phones.filter((p) => p.lastSyncedAt < needed).sort((a, b) => a.lastSyncedAt.localeCompare(b.lastSyncedAt));
  return { complete: behind.length === 0, behind };
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "today 6:12 PM", "yesterday 9:05 AM", "Nov 26, 6:12 PM" in Manila time. */
export function relativeManilaTime(iso: string, now: Date): string {
  const p = manilaParts(iso);
  const h12 = p.hour % 12 === 0 ? 12 : p.hour % 12;
  const clock = `${h12}:${String(p.minute).padStart(2, '0')} ${p.hour < 12 ? 'AM' : 'PM'}`;
  const day = manilaDateKey(iso);
  const today = manilaDateKey(now);
  if (day === today) return `today ${clock}`;
  if (day === addDays(today, -1)) return `yesterday ${clock}`;
  return `${MONTHS[p.month - 1]} ${p.day}, ${clock}`;
}

/** "All phones synced", or "Phone B last synced yesterday 6:12 PM" (one line per phone behind). */
export function coverageText(c: Coverage, now: Date): string[] {
  if (c.complete) return ['All phones synced'];
  return c.behind.map((p) => `${p.staffName} last synced ${relativeManilaTime(p.lastSyncedAt, now)}`);
}

/** "just now", "2 min ago", "1 hr ago", then the Manila time ("yesterday 6:12 PM"). */
export function syncedAgo(iso: string, now: Date): string {
  const min = Math.floor((now.getTime() - Date.parse(iso)) / 60_000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  if (min < 180) return `${Math.floor(min / 60)} hr ago`;
  return relativeManilaTime(iso, now);
}
