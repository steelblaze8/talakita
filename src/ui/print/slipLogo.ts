/**
 * Each business's slip logo on this phone (specs/v4 F8-20, DECISIONS D78),
 * kept in localStorage as a ready-to-print bitmap. Also turns a picked
 * picture into that bitmap, and the bitmap back into a preview.
 */
import { useSyncExternalStore } from 'react';
import { inkBounds, logoFromJson, logoSize, logoToJson, toMonoBitmap, type MonoBitmap } from '../../print/logo.ts';

export const SLIP_LOGO_KEY = 'talakita.slipLogos';

const listeners = new Set<() => void>();
let cache: { raw: string | null; logos: Record<string, MonoBitmap> } | null = null;

function readAll(): Record<string, MonoBitmap> {
  let raw: string | null;
  try {
    raw = localStorage.getItem(SLIP_LOGO_KEY);
  } catch {
    raw = null;
  }
  if (cache && cache.raw === raw) return cache.logos;
  const logos: Record<string, MonoBitmap> = {};
  try {
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    if (parsed && typeof parsed === 'object') {
      for (const [id, v] of Object.entries(parsed)) {
        const logo = logoFromJson(v);
        if (logo) logos[id] = logo;
      }
    }
  } catch {
    // Unreadable: no logos, the name prints.
  }
  cache = { raw, logos };
  return logos;
}

export function getSlipLogo(businessId: string): MonoBitmap | null {
  return readAll()[businessId] ?? null;
}

/** Sets (or with null removes) a business's logo. Throws when the phone's storage is full. */
export function setSlipLogo(businessId: string, logo: MonoBitmap | null): void {
  const next: Record<string, ReturnType<typeof logoToJson>> = {};
  for (const [id, l] of Object.entries(readAll())) if (id !== businessId) next[id] = logoToJson(l);
  if (logo) next[businessId] = logoToJson(logo);
  localStorage.setItem(SLIP_LOGO_KEY, JSON.stringify(next));
  for (const l of listeners) l();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useSlipLogo(businessId: string): MonoBitmap | null {
  return useSyncExternalStore(subscribe, () => getSlipLogo(businessId), () => null);
}

function canvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('This phone can’t read pictures here.');
  return [c, ctx];
}

/**
 * A picked picture → the printed bitmap: white margins trimmed, scaled to fit
 * LOGO_MAX_DOTS, then black and white (no grey: the printer has none).
 */
export async function logoFromFile(file: Blob): Promise<MonoBitmap> {
  let image: ImageBitmap;
  try {
    image = await createImageBitmap(file);
  } catch {
    throw new Error('That file isn’t a picture this phone can read. Try a PNG or JPG.');
  }
  const [, full] = canvas(image.width, image.height);
  full.drawImage(image, 0, 0);
  const pixels = full.getImageData(0, 0, image.width, image.height).data;
  const box = inkBounds(pixels, image.width, image.height);
  if (!box) throw new Error('The picture is blank. Pick a dark logo on a light background.');
  const size = logoSize(box.width, box.height);
  const [, small] = canvas(size.width, size.height);
  small.fillStyle = '#fff';
  small.fillRect(0, 0, size.width, size.height);
  small.drawImage(image, box.x, box.y, box.width, box.height, 0, 0, size.width, size.height);
  image.close();
  return toMonoBitmap(small.getImageData(0, 0, size.width, size.height).data, size.width, size.height);
}

/** The bitmap as a PNG data URL, to show exactly what will print. */
export function logoPreviewUrl(logo: MonoBitmap): string {
  const [c, ctx] = canvas(logo.width, logo.height);
  const img = ctx.createImageData(logo.width, logo.height);
  const bytesPerRow = logo.width / 8;
  for (let y = 0; y < logo.height; y++) {
    for (let x = 0; x < logo.width; x++) {
      const ink = ((logo.data[y * bytesPerRow + (x >> 3)] ?? 0) & (0x80 >> (x & 7))) !== 0;
      const i = (y * logo.width + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = ink ? 0 : 255;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c.toDataURL('image/png');
}
