/** React access to the sync adapter. Screens never import a provider directly. */
import { createContext, use, useCallback, useSyncExternalStore } from 'react';
import { createNoopAdapter } from '../../sync/noop.ts';
import type { Subscribable, SyncAdapter } from '../../sync/types.ts';

export const SyncContext = createContext<SyncAdapter>(createNoopAdapter());

export const useSync = (): SyncAdapter => use(SyncContext);

/** Current value of an adapter observable; re-renders on change. */
export function useSubscribable<T>(s: Subscribable<T>): T {
  const subscribe = useCallback((onChange: () => void) => s.subscribe(onChange), [s]);
  const get = useCallback(() => s.get(), [s]);
  return useSyncExternalStore(subscribe, get);
}
