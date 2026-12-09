/** Display helpers for the UI (Manila time, friendly errors). */
import { MANILA_TIME_ZONE } from '../domain/index.ts';

const longDate = new Intl.DateTimeFormat('en-PH', {
  timeZone: MANILA_TIME_ZONE,
  weekday: 'short',
  month: 'short',
  day: 'numeric',
  year: 'numeric',
});

/** e.g. "Sat, Nov 28, 2026" in Manila time. */
export function formatManilaDate(date: Date | string): string {
  return longDate.format(typeof date === 'string' ? new Date(date) : date);
}

const shortTime = new Intl.DateTimeFormat('en-PH', { timeZone: MANILA_TIME_ZONE, hour: 'numeric', minute: '2-digit' });

/** e.g. "9:41 AM" in Manila time. */
export function formatManilaTime(date: Date | string): string {
  return shortTime.format(typeof date === 'string' ? new Date(date) : date);
}

/** Domain errors are lower-case sentences; show them capitalised. */
export function errorMessage(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e);
  return msg.charAt(0).toUpperCase() + msg.slice(1);
}
