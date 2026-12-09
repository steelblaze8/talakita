/** The "Print after saving an order" choice (specs/v4 F8-05), kept on this phone. */
import { useSyncExternalStore } from 'react';
import { AUTO_PRINT_KEY, parseAutoPrint, type AutoPrint } from '../../print/autoPrint.ts';

const listeners = new Set<() => void>();

export function getAutoPrint(): AutoPrint {
  try {
    return parseAutoPrint(localStorage.getItem(AUTO_PRINT_KEY));
  } catch {
    return 'off';
  }
}

export function setAutoPrint(value: AutoPrint): void {
  localStorage.setItem(AUTO_PRINT_KEY, value);
  for (const l of listeners) l();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useAutoPrint(): AutoPrint {
  return useSyncExternalStore(subscribe, getAutoPrint, () => 'off');
}
