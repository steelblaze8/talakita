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

export class BusinessError extends Error {
  override name = 'BusinessError';
}

export const MAX_BUSINESS_LABEL = 20;
export const MAX_BUSINESS_FULL_NAME = 60;

export type BusinessPatch = Partial<Pick<Business, 'label' | 'fullName' | 'color'>>;

/**
 * Settings → Businesses (F1-07): label, full name and colour. The label and
 * full name are required; the colour is a #rrggbb hex. Returns the same object
 * when nothing changes. Adding or removing businesses is out of scope.
 */
export function editBusiness(b: Business, patch: BusinessPatch, now: string): Business {
  const text = (v: string, what: string, max: number) => {
    const t = v.trim().replace(/\s+/g, ' ');
    if (!t) throw new BusinessError(`${what} is required`);
    if (t.length > max) throw new BusinessError(`${what} is longer than ${max} characters`);
    return t;
  };
  const color = patch.color?.trim().toUpperCase();
  if (color !== undefined && !/^#[0-9A-F]{6}$/.test(color)) throw new BusinessError('choose a colour');
  const next: Business = {
    ...b,
    ...(patch.label !== undefined ? { label: text(patch.label, 'label', MAX_BUSINESS_LABEL) } : {}),
    ...(patch.fullName !== undefined ? { fullName: text(patch.fullName, 'full name', MAX_BUSINESS_FULL_NAME) } : {}),
    ...(color !== undefined ? { color } : {}),
  };
  return next.label === b.label && next.fullName === b.fullName && next.color === b.color ? b : { ...next, updatedAt: now };
}
