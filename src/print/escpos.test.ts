import { describe, expect, it } from 'vitest';
import { CHUNK_SIZE, chunkBytes, encodeSlip, encodeText } from './escpos.ts';

const ESC = 0x1b;
const GS = 0x1d;
const LF = 0x0a;
const INIT = [ESC, 0x40];
const FEED3 = [LF, LF, LF];
const bytes = (s: string) => [...s].map((c) => c.charCodeAt(0));

describe('ESC/POS encoder (specs/v4 F8-14)', () => {
  it('[F8-14][F8-17] a plain line: init, the text, LF, then three feeds (no cutter)', () => {
    expect([...encodeSlip([{ text: 'Hi' }])]).toEqual([...INIT, ...bytes('Hi'), LF, ...FEED3]);
  });

  it('[F8-14][F8-17] each style is switched on before the line and off after it', () => {
    expect([...encodeSlip([{ text: 'A', center: true }])]).toEqual([...INIT, ESC, 0x61, 1, 0x41, LF, ESC, 0x61, 0, ...FEED3]);
    expect([...encodeSlip([{ text: 'B', bold: true }])]).toEqual([...INIT, ESC, 0x45, 1, 0x42, LF, ESC, 0x45, 0, ...FEED3]);
    expect([...encodeSlip([{ text: 'C', tall: true }])]).toEqual([...INIT, GS, 0x21, 0x01, 0x43, LF, GS, 0x21, 0, ...FEED3]);
    expect([...encodeSlip([{ text: 'D', invert: true }])]).toEqual([...INIT, GS, 0x42, 1, 0x44, LF, GS, 0x42, 0, ...FEED3]);
  });

  it('[F8-14][F8-17] UNPAID: centred, bold, double height and inverted, all reset afterwards', () => {
    const out = [...encodeSlip([{ text: ' UNPAID ', bold: true, tall: true, invert: true, center: true }, { text: 'x' }])];
    expect(out).toEqual([
      ...INIT,
      ESC, 0x61, 1, ESC, 0x45, 1, GS, 0x21, 0x01, GS, 0x42, 1,
      ...bytes(' UNPAID '), LF,
      GS, 0x42, 0, GS, 0x21, 0, ESC, 0x45, 0, ESC, 0x61, 0,
      0x78, LF,
      ...FEED3,
    ]);
  });

  it('[F8-15][F8-17] text is ASCII only: anything else is sent as "?", never a byte ≥ 0x80', () => {
    expect([...encodeText('Piña ₱5')]).toEqual(bytes('Pi?a ?5'));
    expect([...encodeText('🍔')]).toEqual(bytes('?'));
    const all = encodeSlip([{ text: 'ñ₱漢 é' }]);
    expect([...all].every((b) => b < 0x80)).toBe(true);
  });
});

describe('chunking (specs/v4 F8-14, D73)', () => {
  it('[F8-17] splits into writes of at most the chunk size, in order, losing nothing', () => {
    const data = Uint8Array.from({ length: 250 }, (_, i) => i % 256);
    const parts = chunkBytes(data, 100);
    expect(parts.map((p) => p.length)).toEqual([100, 100, 50]);
    expect(parts.flatMap((p) => [...p])).toEqual([...data]);
  });

  it('[F8-17] the PT-210 takes 100 bytes per write (D73); nothing to send means no writes', () => {
    expect(CHUNK_SIZE).toBe(100);
    expect(chunkBytes(new Uint8Array(0))).toEqual([]);
    expect(chunkBytes(new Uint8Array(100)).length).toBe(1);
    expect(chunkBytes(new Uint8Array(101)).length).toBe(2);
  });

  it('[F8-17] a chunk size below 1 is refused', () => {
    expect(() => chunkBytes(new Uint8Array(5), 0)).toThrow(RangeError);
  });
});
