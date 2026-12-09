/**
 * The slip logo (specs/v4 F8-20, DECISIONS D78): a business's picture turned
 * into the 1-bit bitmap the PT-210 prints in place of the business name.
 * Pure: the canvas work (decoding, scaling) is in src/ui/print/slipLogo.ts.
 */
import type { SlipLogo } from '../domain/types.ts';

/** Black-and-white picture, rows top to bottom, 8 pixels per byte, leftmost pixel in the high bit. */
export interface MonoBitmap {
  /** Pixels; always a multiple of 8. */
  width: number;
  height: number;
  data: Uint8Array;
}

/** The PT-210 prints 384 dots across (48mm). */
export const PAPER_DOTS = 384;
/** Largest logo, in dots (about 28mm square): a little under the 32mm (256 dots) the owner tried (2026-12-09). */
export const LOGO_MAX_DOTS = 224;

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** A pixel is ink when it is mostly opaque and darker than mid-grey. */
function isInk(rgba: ArrayLike<number>, i: number): boolean {
  const r = rgba[i] ?? 255;
  const g = rgba[i + 1] ?? 255;
  const b = rgba[i + 2] ?? 255;
  const a = rgba[i + 3] ?? 0;
  return a >= 128 && 0.299 * r + 0.587 * g + 0.114 * b < 128;
}

/** The smallest box holding all the ink (so white margins don't waste paper); null for a blank picture. */
export function inkBounds(rgba: ArrayLike<number>, width: number, height: number): Box | null {
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!isInk(rgba, (y * width + x) * 4)) continue;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  return maxX < 0 ? null : { x: minX, y: minY, width: maxX - minX + 1, height: maxY - minY + 1 };
}

/** The printed size of a `width` × `height` picture: fits LOGO_MAX_DOTS, keeps its shape, never enlarged. */
export function logoSize(width: number, height: number, max = LOGO_MAX_DOTS): { width: number; height: number } {
  if (!(width > 0 && height > 0)) throw new RangeError('The picture is empty.');
  const scale = Math.min(1, max / width, max / height);
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** RGBA pixels → bitmap, padded on the right to a whole byte with white. */
export function toMonoBitmap(rgba: ArrayLike<number>, width: number, height: number): MonoBitmap {
  const bytesPerRow = Math.ceil(width / 8);
  const data = new Uint8Array(bytesPerRow * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!isInk(rgba, (y * width + x) * 4)) continue;
      const k = y * bytesPerRow + (x >> 3);
      data[k] = (data[k] ?? 0) | (0x80 >> (x & 7));
    }
  }
  return { width: bytesPerRow * 8, height, data };
}

/** The bitmap centred on the full paper width, so it prints centred without relying on ESC a. */
export function centreOnPaper(bitmap: MonoBitmap, paper = PAPER_DOTS): MonoBitmap {
  if (bitmap.width >= paper) return bitmap;
  const inBytes = bitmap.width / 8;
  const outBytes = paper / 8;
  const left = Math.floor((outBytes - inBytes) / 2);
  const data = new Uint8Array(outBytes * bitmap.height);
  for (let y = 0; y < bitmap.height; y++) {
    data.set(bitmap.data.subarray(y * inBytes, (y + 1) * inBytes), y * outBytes + left);
  }
  return { width: paper, height: bitmap.height, data };
}

/** As stored on the business (`Business.slipLogo`, synced): `{ width, height, data: base64 }`. */
export function logoToJson(bitmap: MonoBitmap): SlipLogo {
  let bin = '';
  for (const b of bitmap.data) bin += String.fromCharCode(b);
  return { width: bitmap.width, height: bitmap.height, data: btoa(bin) };
}

/** Reads a stored logo back; null when it isn't a sound bitmap. */
export function logoFromJson(v: unknown): MonoBitmap | null {
  if (typeof v !== 'object' || v === null) return null;
  const { width, height, data } = v as Record<string, unknown>;
  if (typeof width !== 'number' || typeof height !== 'number' || typeof data !== 'string') return null;
  if (!(width > 0 && width % 8 === 0 && width <= PAPER_DOTS && height > 0 && height <= PAPER_DOTS)) return null;
  let bin: string;
  try {
    bin = atob(data);
  } catch {
    return null;
  }
  if (bin.length !== (width / 8) * height) return null;
  return { width, height, data: Uint8Array.from(bin, (c) => c.charCodeAt(0)) };
}
