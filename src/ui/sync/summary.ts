/** Plain-words text for the sync screens. */
import { relativeManilaTime, syncedAgo } from '../../domain/index.ts';
import type { SyncStatus, UploadSummary } from '../../sync/types.ts';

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

/** "5 sales" / "1 sale" / "Nothing". */
export function pendingText(n: number): string {
  return n === 0 ? 'Nothing' : plural(n, 'sale');
}

/** What the chip says (HANDOFF_E9 §7). */
export function chipText(s: SyncStatus, pending: number, now: Date): string {
  switch (s.phase) {
    case 'synced':
      return s.live || !s.lastSyncedAt ? 'Synced' : `Synced · ${syncedAgo(s.lastSyncedAt, now)}`;
    case 'syncing':
      return 'Syncing…';
    case 'offline':
      return pending > 0 ? `Offline · ${plural(pending, 'sale')} waiting to sync` : 'Offline';
    case 'error':
      return 'Sync error · tap for details';
    default:
      return 'Not syncing';
  }
}

/** One line for the detail sheet. */
export function statusDetail(s: SyncStatus, now: Date): string {
  const last = s.lastSyncedAt ? `Last synced ${relativeManilaTime(s.lastSyncedAt, now)}.` : 'Not synced yet.';
  switch (s.phase) {
    case 'synced':
      return s.live ? 'Up to date: changes from the other phones arrive as they happen.' : `Up to date. ${last}`;
    case 'syncing':
      return `Syncing now. ${last}`;
    case 'offline':
      return `Offline. Sales are saved on this phone and sync when you're back online. ${last}`;
    case 'error':
      return `${s.error ?? 'Sync stopped.'} ${last}`;
    default:
      return 'Not signed in.';
  }
}
