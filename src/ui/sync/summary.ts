/** Plain-words text for the sync screens. */
import type { UploadSummary } from '../../sync/types.ts';

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** "Sent to Aling Nena's: 12 menu items, 85 sales, 3 day closes. …" */
export function uploadSummaryText(s: UploadSummary): string {
  const parts = [
    ...(s.products > 0 ? [plural(s.products, 'menu item')] : []),
    plural(s.sales, 'sale'),
    plural(s.dayCloses, 'day close'),
  ];
  const kept = s.detailsKeptOnPhone > 0 ? ` Senior/PWD names and IDs of ${plural(s.detailsKeptOnPhone, 'sale')} stayed on this phone.` : '';
  return `Sent to ${s.storeName}: ${parts.join(', ')}.${kept}`;
}
