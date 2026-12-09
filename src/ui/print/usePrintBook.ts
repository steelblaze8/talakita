/** This phone's print book, for the UI (specs/v4 F8-10, F8-11). */
import { useSyncExternalStore } from 'react';
import type { PrintBook } from '../../print/printQueue.ts';
import { printBook } from './printOrders.ts';

export function usePrintBook(): PrintBook {
  const store = printBook();
  return useSyncExternalStore(store.subscribe, store.load, store.load);
}
