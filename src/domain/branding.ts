/** Copyright line (HANDOFF_v3 §3.2). Years are Manila years. */

const MANILA_OFFSET_MS = 8 * 3_600_000;

/** The calendar year in Asia/Manila (UTC+8, no DST) at `now`. */
export function manilaYear(now: Date): number {
  return new Date(now.getTime() + MANILA_OFFSET_MS).getUTCFullYear();
}

/** "2026" in the start year (or earlier, e.g. a wrong phone clock); "2026–2027" afterwards. */
export function copyrightYears(startYear: number, now: Date): string {
  const year = manilaYear(now);
  return year > startYear ? `${startYear}–${year}` : String(startYear);
}

/** "© 2026 <holder>. All rights reserved." */
export function copyrightLine(holder: string, startYear: number, now: Date): string {
  return `© ${copyrightYears(startYear, now)} ${holder}. All rights reserved.`;
}
