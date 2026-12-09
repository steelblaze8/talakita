/**
 * "Print after saving an order" (specs/v4 F8-05): Off (default) / Ask / Always.
 * Kept on this phone only, with the remembered printer (D75, D76).
 */
export type AutoPrint = 'off' | 'ask' | 'always';

export const AUTO_PRINT_KEY = 'talakita.autoPrint';

export function parseAutoPrint(value: string | null): AutoPrint {
  return value === 'ask' || value === 'always' ? value : 'off';
}
