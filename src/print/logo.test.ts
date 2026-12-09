import { describe, expect, it } from 'vitest';
import { RASTER_BAND_ROWS, encodeRaster, encodeSlip } from './escpos.ts';
import { LOGO_MAX_DOTS, PAPER_DOTS, centreOnPaper, inkBounds, logoFromJson, logoSize, logoToJson, toMonoBitmap } from './logo.ts';

/** RGBA pixels from rows of "#" (black) and "." (white); " " is transparent. */
function pixels(rows: string[]): { rgba: number[]; width: number; height: number } {
  const width = rows[0]!.length;
  const rgba: number[] = [];
  for (const row of rows) {
    for (const ch of row) rgba.push(...(ch === '#' ? [0, 0, 0, 255] : ch === '.' ? [255, 255, 255, 255] : [0, 0, 0, 0]));
  }
  return { rgba, width, height: rows.length };
}

describe('slip logo bitmap (specs/v4 F8-20)', () => {
  it('[F8-20] trims white and transparent margins around the ink', () => {
    const p = pixels(['.....', '..#..', '.##. ', '.....']);
    expect(inkBounds(p.rgba, p.width, p.height)).toEqual({ x: 1, y: 1, width: 2, height: 2 });
    const blank = pixels(['..', '  ']);
    expect(inkBounds(blank.rgba, blank.width, blank.height)).toBeNull();
  });

  it('[F8-20] fits the logo in the full 384-dot paper width, keeping its shape and never enlarging it', () => {
    expect(LOGO_MAX_DOTS).toBe(PAPER_DOTS);
    expect(logoSize(1254, 1210)).toEqual({ width: 384, height: 371 });
    expect(logoSize(600, 1200)).toEqual({ width: 192, height: 384 });
    expect(logoSize(100, 40)).toEqual({ width: 100, height: 40 });
    expect(() => logoSize(0, 10)).toThrow(RangeError);
  });

  it('[F8-20] packs black pixels 8 to a byte, high bit first, padding each row with white', () => {
    const p = pixels(['#.#.#.#.##', '.........#']);
    const bmp = toMonoBitmap(p.rgba, p.width, p.height);
    expect(bmp.width).toBe(16);
    expect([...bmp.data]).toEqual([0b10101010, 0b11000000, 0, 0b01000000]);
  });

  it('[F8-20] centres the logo on the 384-dot paper', () => {
    const bmp = { width: 16, height: 1, data: Uint8Array.from([0xff, 0x0f]) };
    const centred = centreOnPaper(bmp);
    expect(centred.width).toBe(PAPER_DOTS);
    expect([...centred.data].slice(23, 25)).toEqual([0xff, 0x0f]); // (48 - 2) / 2 = 23;
    expect(centred.data.reduce((a, b) => a + b, 0)).toBe(0xff + 0x0f);
    const full = { width: PAPER_DOTS, height: 1, data: new Uint8Array(48) };
    expect(centreOnPaper(full)).toBe(full);
  });

  it('[F8-20] prints as GS v 0 raster bands of 24 rows, before the text', () => {
    const height = RASTER_BAND_ROWS + 2;
    const bmp = { width: 8, height, data: new Uint8Array(height).fill(0x81) };
    const bytes = encodeRaster(bmp);
    expect(bytes.slice(0, 8)).toEqual([0x1d, 0x76, 0x30, 0, 48, 0, 24, 0]);
    const second = 8 + 48 * 24;
    expect(bytes.slice(second, second + 8)).toEqual([0x1d, 0x76, 0x30, 0, 48, 0, 2, 0]);
    expect(bytes).toHaveLength(2 * 8 + 48 * height);
    expect(bytes[8 + 23]).toBe(0x81); // 1 byte centred in 48: 23 bytes of white first

    const slip = encodeSlip([{ text: 'ORDER SLIP' }], { logo: bmp });
    expect([...slip.slice(0, 3)]).toEqual([0x1b, 0x40, 0x1d]);
    expect([...encodeSlip([{ text: 'X' }], { logo: null }).slice(0, 3)]).toEqual([0x1b, 0x40, 0x58]);
  });

  it('[F8-20] is stored as base64 and read back; anything unsound is refused', () => {
    const bmp = { width: 16, height: 2, data: Uint8Array.from([1, 2, 3, 255]) };
    const json = logoToJson(bmp);
    expect(logoFromJson(JSON.parse(JSON.stringify(json)))).toEqual(bmp);
    expect(logoFromJson(null)).toBeNull();
    expect(logoFromJson({ width: 16, height: 2 })).toBeNull();
    expect(logoFromJson({ ...json, width: 12 })).toBeNull();
    expect(logoFromJson({ ...json, height: 3 })).toBeNull();
    expect(logoFromJson({ ...json, height: LOGO_MAX_DOTS + 1 })).toBeNull();
    expect(logoFromJson({ ...json, data: '%%%' })).toBeNull();
  });
});
