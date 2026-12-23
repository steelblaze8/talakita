/** Business colours as the app's main colour (specs/v4 F14-01..03). */
import type { Business } from './types.ts';

/** Grumpy's colour before F14, as stored on phones already in use. */
const OLD_GRUMPYS_COLOR = '#B45309';
export const GRUMPYS_COLOR = '#111111';

/**
 * The business with its colour as shown (F14-01). The old default is read as
 * black instead of being rewritten: businesses sync, and only the owner's
 * phone may change them, so this reaches every phone and restored backups too.
 */
export function withCurrentColor<T extends Pick<Business, 'id' | 'color'>>(b: T): T {
  return b.id === 'grumpys' && b.color.toUpperCase() === OLD_GRUMPYS_COLOR ? { ...b, color: GRUMPYS_COLOR } : b;
}

const MIN_CONTRAST = 4.5;
const channels = (hex: string): number[] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/** WCAG contrast of a #rrggbb colour with white. */
export function contrastWithWhite(hex: string): number {
  const [r, g, b] = channels(hex).map((c) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05);
}

/** The colour, darkened only as far as white text needs to stay readable (F14-03). */
export function readableColor(hex: string): string {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return GRUMPYS_COLOR;
  let color = hex;
  while (contrastWithWhite(color) < MIN_CONTRAST) {
    color = `#${channels(color).map((c) => Math.floor(c * 0.95).toString(16).padStart(2, '0')).join('')}`;
  }
  return color;
}

/** One colour per category, in the business's category order (F14-06). The label always sits beside it. */
const CATEGORY_COLORS = ['#257DE0', '#F47230', '#00B894', '#F2A600', '#EE7FAC', '#008A17', '#6A4CE2', '#EC4647'];
const OTHER_CATEGORY_COLOR = '#8A8F98';

/** The colour of a category; past the eighth they share a neutral grey rather than repeat. */
export function categoryColor(categories: readonly string[], category: string): string {
  return CATEGORY_COLORS[categories.indexOf(category)] ?? OTHER_CATEGORY_COLOR;
}
