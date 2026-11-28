import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BANNED_UI_WORDS, SLIP_FOOTER } from '../src/copy.ts';

// Static guard for HANDOFF §1: banned words must not appear in UI source.
// Comments are stripped; the slip footer constant is the single allowed mention.
const SRC = join(import.meta.dirname, '..', 'src');

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}

function stripComments(code: string): string {
  return code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
}

const uiFiles = walk(SRC).filter(
  (f) => /\.(tsx?|css)$/.test(f) && !f.endsWith('.test.ts') && !f.endsWith(join('src', 'copy.ts')),
);

describe('copy rules', () => {
  it('slip footer says it is not an official receipt/invoice', () => {
    expect(SLIP_FOOTER).toBe('This is not an official receipt/invoice.');
  });

  it.each(uiFiles.map((f) => [relative(SRC, f), f]))('%s contains no banned words', (_name, file) => {
    const code = stripComments(readFileSync(file, 'utf8'));
    for (const word of BANNED_UI_WORDS) {
      const pattern = word === 'POS' ? /\bPOS\b/ : new RegExp(`\\b${word}`, 'i');
      expect(code, `found "${word}"`).not.toMatch(pattern);
    }
  });
});
