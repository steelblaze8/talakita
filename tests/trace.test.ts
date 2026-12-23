import { describe, expect, it } from 'vitest';
import { buildReport, parseRequirements, parseTestRefs, renderMarkdown, traceRepo } from '../scripts/trace.ts';

const SPEC = [
  '# F4 — Unpaid orders',
  '- **F4-01 MUST** A bottom-nav **Unpaid** tab.',
  '- **F4-11 SHOULD** Copy summary.',
  '- **F4-13 MAY** Something optional.',
  'Scenario: [F4-01] not a requirement line',
  '  - **F4-02 MUST** indented still counts',
].join('\n');

describe('npm run trace', () => {
  it('reads MUST / SHOULD / MAY lines from a spec, and nothing else', () => {
    expect(parseRequirements(SPEC, 'f4.md')).toEqual([
      { id: 'F4-01', level: 'MUST', text: 'A bottom-nav **Unpaid** tab.', file: 'f4.md' },
      { id: 'F4-11', level: 'SHOULD', text: 'Copy summary.', file: 'f4.md' },
      { id: 'F4-13', level: 'MAY', text: 'Something optional.', file: 'f4.md' },
      { id: 'F4-02', level: 'MUST', text: 'indented still counts', file: 'f4.md' },
    ]);
  });

  it('finds IDs at the start of test titles, one or several, in every test style', () => {
    const src = [
      "test('[F4-01] the badge counts unpaid orders', { tag: '@smoke' }, async () => {});",
      'it("[F4-02][F5-01] grouped and totalled", () => {});',
      'it(`[F4-03, F4-04] filter and pay`, () => {});',
      "test.describe('[F1-02] switcher', () => {});",
      "it.each([1, 2])('[F2-02] price %s', () => {});",
      "it('no id here [F9-99] in the middle', () => {});",
      '// [F7-01] a comment is not a test',
      `it('[F2-06] shows "from" the price', () => {});`,
      `test("[F2-05] it's the All tab", () => {});`,
    ].join('\n');
    expect(parseTestRefs(src, 'x.test.ts').map((r) => r.id)).toEqual(['F4-01', 'F4-02', 'F5-01', 'F4-03', 'F4-04', 'F1-02', 'F2-02', 'F2-06', 'F2-05']);
    expect(parseTestRefs(src, 'x.test.ts')[0]).toEqual({ id: 'F4-01', title: '[F4-01] the badge counts unpaid orders', file: 'x.test.ts' });
  });

  it('fails on a MUST without a test, not on a SHOULD; flags typos and duplicate IDs', () => {
    const reqs = parseRequirements(SPEC, 'f4.md');
    const report = buildReport(reqs, [
      { id: 'F4-01', title: '[F4-01] t', file: 'a' },
      { id: 'F4-99', title: '[F4-99] typo', file: 'b' },
    ]);
    expect(report.missing.map((r) => r.id)).toEqual(['F4-02']);
    expect(report.unknown.map((r) => r.id)).toEqual(['F4-99']);
    expect(report.covered.get('F4-01')).toHaveLength(1);
    expect(buildReport([...reqs, reqs[0]!], []).duplicates).toEqual(['F4-01']);
  });

  it('renders the traceability table in ID order with the coverage count', () => {
    const reqs = parseRequirements(SPEC, 'f4.md');
    const md = renderMarkdown(buildReport(reqs, [{ id: 'F4-01', title: '[F4-01] a | b', file: 'a.test.ts' }]));
    expect(md).toContain('**MUST coverage: 1 / 2.**');
    const rows = md.split('\n').filter((l) => l.startsWith('| F4'));
    expect(rows.map((r) => r.split('|')[1]!.trim())).toEqual(['F4-01', 'F4-02', 'F4-11', 'F4-13']);
    expect(rows[0]).toContain('`a.test.ts` [F4-01] a \\| b');
    expect(rows[1]).toContain('❌ none yet');
    expect(rows[2]).toContain('—');
  });

  it('on this repo: every v4 requirement is found once, with no unknown IDs in tests', () => {
    const report = traceRepo(process.cwd());
    // This file's example titles must not count as coverage.
    expect([...report.covered.values()].flat().some((t) => t.file.endsWith('trace.test.ts'))).toBe(false);
    const ids = report.requirements.map((r) => r.id);
    expect(ids).toContain('F1-01');
    expect(ids).toContain('F7-06');
    expect(ids).toContain('F8-20');
    expect(ids).toContain('F9-14');
    expect(report.requirements.filter((r) => r.level === 'MUST')).toHaveLength(125); // F1–F7: 56, F8 printing: 18 (F8-07 withdrawn, F8-20 slip logo), F9 late entries: 14, F10–F15: 37
    expect(report.duplicates).toEqual([]);
    expect(report.unknown).toEqual([]);
  });
});
