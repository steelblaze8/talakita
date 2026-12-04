/** The owner's businesses (specs/v4 F1): which one is current. */
import { isOnMenu } from './catalog.ts';
import { DEFAULT_BUSINESS_ID } from './product.ts';
import type { Business, Product } from './types.ts';

/** Switcher order: sortOrder, then label. */
export function sortBusinesses<T extends Pick<Business, 'sortOrder' | 'label'>>(businesses: readonly T[]): T[] {
  return [...businesses].sort((a, b) => a.sortOrder - b.sortOrder || a.label.localeCompare(b.label));
}

/**
 * The business the app shows (F1-04): the last one used if it still exists;
 * otherwise the first (in switcher order) that has a menu, so a phone whose
 * products are all Food Stall opens there; otherwise Grumpy's (F7-01), else the first.
 */
export function resolveBusinessId(
  lastId: string | undefined,
  businesses: readonly Pick<Business, 'id' | 'sortOrder' | 'label'>[],
  products: readonly Pick<Product, 'active' | 'perBusiness'>[],
): string | undefined {
  if (lastId && businesses.some((b) => b.id === lastId)) return lastId;
  const ordered = sortBusinesses(businesses);
  return (
    ordered.find((b) => products.some((p) => isOnMenu(p, b.id)))?.id ??
    ordered.find((b) => b.id === DEFAULT_BUSINESS_ID)?.id ??
    ordered[0]?.id
  );
}
