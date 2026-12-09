/**
 * ESC/POS encoder for the PT-210 (specs/v4 F8-14, DECISIONS D73). Turns the
 * laid-out lines from `renderSlipText` into bytes, and splits them into
 * Bluetooth writes. Only the commands the spike proved are used.
 */
import type { PrintLine } from '../domain/slip.ts';
import { centreOnPaper, type MonoBitmap } from './logo.ts';

const ESC = 0x1b;
const GS = 0x1d;
const LF = 0x0a;
const QUESTION = 0x3f;

/** Bytes per Bluetooth write: every size from 20 to 512 printed in full; 100 is the margin (D73). */
export const CHUNK_SIZE = 100;
/** The PT-210 has no cutter: feed the slip past the tear bar. */
const FEED_LINES = 3;

/** Printable ASCII; anything else is "?" so no byte ≥ 0x80 reaches a printer in Chinese mode. */
export function encodeText(text: string): Uint8Array {
  return Uint8Array.from([...text], (ch) => {
    const c = ch.codePointAt(0) ?? QUESTION;
    return c >= 0x20 && c < 0x7f ? c : QUESTION;
  });
}

/** Rows per GS v 0 command: small bands keep each command well inside the printer's buffer (D78). */
export const RASTER_BAND_ROWS = 24;

/**
 * A bitmap as GS v 0 raster commands (F8-20), centred on the paper by padding
 * it to the full 384 dots, in bands of RASTER_BAND_ROWS rows.
 */
export function encodeRaster(bitmap: MonoBitmap): number[] {
  const { width, height, data } = centreOnPaper(bitmap);
  const bytesPerRow = width / 8;
  const out: number[] = [];
  for (let y = 0; y < height; y += RASTER_BAND_ROWS) {
    const rows = Math.min(RASTER_BAND_ROWS, height - y);
    out.push(GS, 0x76, 0x30, 0, bytesPerRow & 0xff, bytesPerRow >> 8, rows & 0xff, rows >> 8);
    for (const b of data.subarray(y * bytesPerRow, (y + rows) * bytesPerRow)) out.push(b);
  }
  return out;
}

/**
 * Init, the logo when there is one (F8-20), each line with its style switched
 * on before and off after, then the feed.
 */
export function encodeSlip(lines: readonly PrintLine[], opts: { logo?: MonoBitmap | null | undefined } = {}): Uint8Array<ArrayBuffer> {
  const out: number[] = [ESC, 0x40]; // ESC @: reset
  if (opts.logo) out.push(...encodeRaster(opts.logo));
  for (const line of lines) {
    if (line.center) out.push(ESC, 0x61, 1);
    if (line.bold) out.push(ESC, 0x45, 1);
    if (line.tall) out.push(GS, 0x21, 0x01);
    if (line.invert) out.push(GS, 0x42, 1);
    out.push(...encodeText(line.text), LF);
    if (line.invert) out.push(GS, 0x42, 0);
    if (line.tall) out.push(GS, 0x21, 0);
    if (line.bold) out.push(ESC, 0x45, 0);
    if (line.center) out.push(ESC, 0x61, 0);
  }
  for (let i = 0; i < FEED_LINES; i++) out.push(LF);
  return Uint8Array.from(out);
}

/** Consecutive writes of at most `size` bytes. */
export function chunkBytes(bytes: Uint8Array<ArrayBuffer>, size = CHUNK_SIZE): Uint8Array<ArrayBuffer>[] {
  if (!(size >= 1)) throw new RangeError(`Chunk size must be at least 1, got ${size}`);
  const parts: Uint8Array<ArrayBuffer>[] = [];
  for (let i = 0; i < bytes.length; i += size) parts.push(bytes.subarray(i, i + size));
  return parts;
}
