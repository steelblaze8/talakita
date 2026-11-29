import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BRAND } from '../src/config/brand.ts';

/**
 * HANDOFF_v3 §3.4: the developer's name and contact email live only in
 * src/config/brand.ts, so renaming the developer is a one-file change.
 * Scans everything that ships: src/, index.html, public/, and vite.config.ts
 * (where the web app manifest and meta tags are generated).
 */
const ROOT = join(import.meta.dirname, '..');
const BRAND_FILE = join(ROOT, 'src', 'config', 'brand.ts');

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}

const files = [...walk(join(ROOT, 'src')), ...walk(join(ROOT, 'public')), join(ROOT, 'index.html'), join(ROOT, 'vite.config.ts')].filter(
  (f) => f !== BRAND_FILE,
);

const FORBIDDEN = [...new Set(['Steelblaze', BRAND.developerName, BRAND.copyrightHolder, BRAND.contactEmail])].map((s) => s.toLowerCase());

describe('brand guard', () => {
  it('scans the shipped files', () => {
    expect(files.length).toBeGreaterThan(50);
    expect(files.some((f) => f.endsWith('index.html'))).toBe(true);
  });

  it.each(files.map((f) => [relative(ROOT, f), f]))('%s does not name the developer or the contact email', (_name, file) => {
    const text = readFileSync(file, 'latin1').toLowerCase();
    for (const s of FORBIDDEN) expect(text, `found "${s}" — read it from BRAND instead`).not.toContain(s);
  });

  it('brand.ts is where they are', () => {
    const text = readFileSync(BRAND_FILE, 'utf8');
    expect(text).toContain(BRAND.developerName);
    expect(text).toContain(BRAND.contactEmail);
  });
});
