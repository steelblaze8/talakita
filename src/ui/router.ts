/**
 * Tiny hash router (DECISIONS D2, D21). Routes live after '#', so GitHub
 * Pages needs no rewrite rules and offline navigation always hits index.html.
 */
import { useSyncExternalStore } from 'react';

export const ROUTES = {
  order: '/',
  checkout: '/checkout',
  products: '/products',
} as const;
export type Route = (typeof ROUTES)[keyof typeof ROUTES] | `/slip/${string}`;

export const slipRoute = (orderId: string): Route => `/slip/${encodeURIComponent(orderId)}`;

/** Parsed current location. */
export type Location =
  | { name: 'order' }
  | { name: 'checkout' }
  | { name: 'products' }
  | { name: 'slip'; orderId: string };

export function parseLocation(path: string): Location {
  if (path === ROUTES.checkout) return { name: 'checkout' };
  if (path === ROUTES.products) return { name: 'products' };
  const slip = /^\/slip\/([^/]+)$/.exec(path);
  if (slip?.[1]) return { name: 'slip', orderId: decodeURIComponent(slip[1]) };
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

/** `replace` avoids a Back step to screens that make no sense to revisit (e.g. checkout after saving). */
export function navigate(path: Route, opts: { replace?: boolean } = {}): void {
  if (opts.replace) {
    window.history.replaceState(null, '', `#${path}`);
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  } else {
    window.location.hash = path;
  }
}

export const href = (path: Route): string => `#${path}`;
