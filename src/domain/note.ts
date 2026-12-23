/** Notes on items and orders (specs/v4 F11): "no egg", "deliver at 3". */
export const MAX_NOTE = 80;

/** Tidied and cut to MAX_NOTE; undefined when empty (F11-01). */
export function cleanNote(note: string | undefined): string | undefined {
  const t = (note ?? '').trim().replace(/\s+/g, ' ').slice(0, MAX_NOTE).trim();
  return t || undefined;
}

/** The field to store: nothing for an empty note. */
export const noteField = (note: string | undefined): { note?: string } => {
  const n = cleanNote(note);
  return n ? { note: n } : {};
};
