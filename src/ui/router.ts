/**
 * Tiny hash router (DECISIONS D2, D21). Routes live after '#', so GitHub
 * Pages needs no rewrite rules and offline navigation always hits index.html.
 */
import { useSyncExternalStore } from 'react';

export const ROUTES = {
  order: '/',
  /** Review (specs/v4 F3-02), was Checkout. */
  review: '/review',
  /** Unpaid orders (specs/v4 F4). */
  unpaid: '/unpaid',
  history: '/history',
  reports: '/reports',
  products: '/products',
  settings: '/settings',
  /** End-of-day close (HANDOFF_v2 §4), reached from Reports. */
  close: '/close',
} as const;
export type Route = (typeof ROUTES)[keyof typeof ROUTES] | `/slip/${string}` | `/order/${string}` | `/unpaid/${string}` | `/close/${string}`;

/** Close day for a business and date (specs/v4 F9-09 "Close Dec 9 again"). */
export const closeDayRoute = (businessId: string, date: string): Route =>
  `/close/${encodeURIComponent(date)}/${encodeURIComponent(businessId)}`;

/** Slip right after saving a sale. */
export const slipRoute = (orderId: string): Route => `/slip/${encodeURIComponent(orderId)}`;
/** A past order opened from History. */
export const orderRoute = (orderId: string): Route => `/order/${encodeURIComponent(orderId)}`;
/** An order opened from the Unpaid tab (specs/v4 F4): Back returns there. */
export const unpaidOrderRoute = (orderId: string): Route => `/unpaid/${encodeURIComponent(orderId)}`;

/** Parsed current location. */
export type Location =
  | { name: 'order' }
  | { name: 'review' }
  | { name: 'unpaid' }
  | { name: 'history' }
  | { name: 'reports' }
  | { name: 'products' }
  | { name: 'settings' }
  | { name: 'close'; date?: string; businessId?: string }
  | { name: 'slip'; orderId: string }
  | { name: 'orderDetail'; orderId: string; from: 'history' | 'unpaid' };

const SIMPLE: Record<string, Location> = {
  [ROUTES.review]: { name: 'review' },
  [ROUTES.unpaid]: { name: 'unpaid' },
  [ROUTES.history]: { name: 'history' },
  [ROUTES.reports]: { name: 'reports' },
  [ROUTES.products]: { name: 'products' },
  [ROUTES.settings]: { name: 'settings' },
  [ROUTES.close]: { name: 'close' },
};

export function parseLocation(path: string): Location {
  const simple = SIMPLE[path];
  if (simple) return simple;
  const close = /^\/close\/(\d{4}-\d{2}-\d{2})\/([^/]+)$/.exec(path);
  if (close?.[1] && close[2]) return { name: 'close', date: close[1], businessId: decodeURIComponent(close[2]) };
  const m = /^\/(slip|order|unpaid)\/([^/]+)$/.exec(path);
  if (m?.[2]) {
    const orderId = decodeURIComponent(m[2]);
    if (m[1] === 'slip') return { name: 'slip', orderId };
    return { name: 'orderDetail', orderId, from: m[1] === 'unpaid' ? 'unpaid' : 'history' };
  }
  return { name: 'order' };
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener('hashchange', onChange);
  return () => window.removeEventListener('hashchange', onChange);
}

function currentPath(): string {
  const path = window.location.hash.replace(/^#/, '');
  return path.startsWith('/') ? path : '/';
}

/** Current route path, e.g. '/products'. Re-renders on hash change. */
export function useRoute(): string {
  return useSyncExternalStore(subscribe, currentPath, () => '/');
}

/** `replace` avoids a Back step to screens that make no sense to revisit (e.g. Review after saving). */
export function navigate(path: Route, opts: { replace?: boolean } = {}): void {
  if (opts.replace) {
    window.history.replaceState(null, '', `#${path}`);
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  } else {
    window.location.hash = path;
  }
}

export const href = (path: Route): string => `#${path}`;
