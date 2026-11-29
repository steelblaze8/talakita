/** Asia/Manila is UTC+8 all year (no DST). */
export const MANILA_OFFSET = '+08:00';

/** Today's Manila date as YYYY-MM-DD, shifted by `days` (e.g. -1 = yesterday). */
export function manilaDateKey(days = 0, now = new Date()): string {
  return new Date(now.getTime() + 8 * 3_600_000 + days * 86_400_000).toISOString().slice(0, 10);
}

/** A Date for a Manila wall-clock time, e.g. manilaTime('2026-06-15', '20:30'). */
export function manilaTime(date: string, time = '12:00'): Date {
  return new Date(`${date}T${time}:00${MANILA_OFFSET}`);
}
