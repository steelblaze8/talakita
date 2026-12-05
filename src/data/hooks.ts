/**
 * React live queries over the repositories. Each returns `undefined` while
 * loading, then re-renders whenever the underlying tables change.
 */
import { useLiveQuery } from 'dexie-react-hooks';
import { pendingCount, type DayRange } from '../domain/index.ts';
import { listOtherPhoneSyncs } from './phoneSyncs.ts';
import { getLastBusinessId } from './businesses.ts';
import { listBusinesses } from './seed.ts';
import { getDb } from './db.ts';
import { getLastBackupAt } from './backup.ts';
import { listDayCloses } from './dayCloses.ts';
import { getOrderWithItems, listFlowOrders, listOrders, listOrdersWithItems, recentCustomers } from './orders.ts';
import { listUnpaid, unpaidCount } from './payments.ts';
import { listProducts } from './products.ts';
import { getSettings } from './settings.ts';

/** Settings, or null before onboarding. */
export const useSettings = () => useLiveQuery(() => getSettings(getDb()), []);

export const useProducts = (includeHidden = false) =>
  useLiveQuery(() => listProducts(getDb(), { includeHidden }), [includeHidden]);

export const useOrders = (range?: DayRange) =>
  useLiveQuery(() => listOrders(getDb(), range), [range?.fromKey, range?.toKey]);

export const useOrdersWithItems = (range?: DayRange) =>
  useLiveQuery(() => listOrdersWithItems(getDb(), range), [range?.fromKey, range?.toKey]);

/** undefined while loading, null when there is no such order. */
export const useOrder = (id: string) => useLiveQuery(async () => (await getOrderWithItems(getDb(), id)) ?? null, [id]);

export const useOrderCount = () => useLiveQuery(() => getDb().orders.count(), []);

/** null when never backed up. */
export const useLastBackupAt = () => useLiveQuery(async () => (await getLastBackupAt(getDb())) ?? null, []);

/** Every phone's day closes (merged ones included). */
export const useDayCloses = () => useLiveQuery(() => listDayCloses(getDb()), []);

/** This phone's sales saved or voided since `since` (all of them when undefined): "5 sales waiting to sync". */
export const usePendingSales = (deviceId: string, since: string | undefined) =>
  useLiveQuery(
    async () => pendingCount(await getDb().orders.where('deviceId').equals(deviceId).toArray(), deviceId, since),
    [deviceId, since],
  );

/** Every other phone of the store and when it last synced (for "do the totals include every phone?"). */
export const useOtherPhoneSyncs = (deviceId: string) => useLiveQuery(() => listOtherPhoneSyncs(getDb(), deviceId), [deviceId]);

/** The owner's businesses in switcher order (specs/v4 F1). */
export const useBusinesses = () => useLiveQuery(() => listBusinesses(getDb()), []);

/** The business this phone last used; null when none yet. */
export const useLastBusinessId = () => useLiveQuery(async () => (await getLastBusinessId(getDb())) ?? null, []);

/** Customer names to suggest for what's typed (specs/v4 F3-03). */
export const useCustomerSuggestions = (query: string) => useLiveQuery(() => recentCustomers(getDb(), new Date(), query), [query]);

/** The Unpaid tab's badge (specs/v4 F4-01). */
export const useUnpaidCount = () => useLiveQuery(() => unpaidCount(getDb()), []);

/** Unpaid orders with their items (F4-02). */
export const useUnpaidOrders = () => useLiveQuery(() => listUnpaid(getDb()), []);

/** Orders for Sold / Collected / Unpaid now over a range (specs/v4 F5). */
export const useFlowOrders = (range: DayRange) =>
  useLiveQuery(() => listFlowOrders(getDb(), range), [range.fromKey, range.toKey]);
