import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const doc = readFileSync(new URL('../docs/F8_manual_test.md', import.meta.url), 'utf8');

describe('the owner\'s real-printer checklist (specs/v4 F8-19)', () => {
  it('[F8-19] docs/F8_manual_test.md covers every case the spec lists, plus the slip logo', () => {
    const covers: [string, RegExp][] = [
      ['pairing', /Connect printer.*PT-210/],
      ['test print', /Test print/],
      ['paid slip', /Cash and Change/],
      ['unpaid slip', /UNPAID/],
      ['reprint', /second time.*no REPRINT line/],
      ['queue while the printer is off', /switch the printer off.*slips waiting/],
      ['battery-low behaviour', /battery run low/],
      ['₱', /₱ prints as \*\*P\*\*/],
      ['ñ', /ñ/],
      ['logo (F8-20)', /logo.*full width, centred, whole/],
    ];
    for (const [name, pattern] of covers) expect(doc, name).toMatch(pattern);
  });

  it('[F8-19] every step has an empty Result column for the owner', () => {
    const rows = doc.split(/\r?\n/).filter((l) => /^\| [A-Z]\d+ \|/.test(l));
    expect(rows.length).toBeGreaterThanOrEqual(25);
    for (const row of rows) expect(row, row).toMatch(/\| \|$/);
  });
});
