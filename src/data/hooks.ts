/**
 * React live queries over the repositories. Each returns `undefined` while
 * loading, then re-renders whenever the underlying tables change.
 */
import { useLiveQuery } from 'dexie-react-hooks';
import type { DayRange } from '../domain/index.ts';
import { getDb } from './db.ts';
import { getLastBackupAt } from './backup.ts';
import { listDayCloses } from './dayCloses.ts';
import { getOrderWithItems, listOrders, listOrdersWithItems } from './orders.ts';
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
