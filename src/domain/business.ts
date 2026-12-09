/** The owner's businesses (specs/v4 F1): which one is current. */
import { isOnMenu } from './catalog.ts';
import { DEFAULT_BUSINESS_ID } from './product.ts';
import type { Business, Product, SlipLogo } from './types.ts';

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

/** Largest slip logo side, in dots: the PT-210's paper width (F8-20). */
export const SLIP_LOGO_MAX_DOTS = 384;

/** A sound slip logo: sizes in range and exactly width/8 × height bytes of base64. */
export function isSlipLogo(v: unknown): v is SlipLogo {
  if (typeof v !== 'object' || v === null) return false;
  const { width, height, data } = v as Record<string, unknown>;
  if (typeof width !== 'number' || typeof height !== 'number' || typeof data !== 'string') return false;
  if (!(Number.isInteger(width) && Number.isInteger(height))) return false;
  if (!(width > 0 && width % 8 === 0 && width <= SLIP_LOGO_MAX_DOTS && height > 0 && height <= SLIP_LOGO_MAX_DOTS)) return false;
  const bytes = (width / 8) * height;
  // Standard base64 with padding: 4 characters per 3 bytes.
  return data.length === Math.ceil(bytes / 3) * 4 && /^[A-Za-z0-9+/]*={0,2}$/.test(data);
}

/** Settings → Printer → Slip logo (F8-20): sets or (with null) removes it. Same object when unchanged. */
export function setBusinessSlipLogo(b: Business, logo: SlipLogo | null, now: string): Business {
  if (logo !== null && !isSlipLogo(logo)) throw new BusinessError('that logo can’t be printed');
  const same = logo === null ? b.slipLogo === undefined
    : b.slipLogo !== undefined && b.slipLogo.width === logo.width && b.slipLogo.height === logo.height && b.slipLogo.data === logo.data;
  if (same) return b;
  const { slipLogo: _old, ...rest } = b;
  return logo === null ? { ...rest, updatedAt: now } : { ...rest, slipLogo: { width: logo.width, height: logo.height, data: logo.data }, updatedAt: now };
}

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
