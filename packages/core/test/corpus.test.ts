import { describe, expect, it } from 'vitest';
import { SEED_CORPUS, seedIndex } from '../src/corpus.js';
import { checkFiles, fingerprints, matchSnippet, normalizeLicense, policyFor, worstAction } from '../src/license.js';

/** The same code the way an AI assistant might paste it: re-indented onto fewer lines, comments added. */
const pasted = (code: string): string => `// from the assistant\n${code.replace(/\n\s*/g, ' ')}\n/* end */`;

describe('seed corpus', () => {
  it('is only fixtures written for Ledger, each with a source, a license and enough code to fingerprint', () => {
    expect(SEED_CORPUS.length).toBeGreaterThanOrEqual(8);
    for (const e of SEED_CORPUS) {
      expect(e.source).toMatch(/^fixture\//);
      expect(normalizeLicense(e.license)).toBe(e.license);
      expect(fingerprints(e.code).size).toBeGreaterThan(3);
    }
    expect(new Set(SEED_CORPUS.map((e) => e.source)).size).toBe(SEED_CORPUS.length);
  });

  it('covers every action of the policy', () => {
    const actions = new Set(SEED_CORPUS.map((e) => policyFor(e.license)));
    expect([...actions].sort()).toEqual(['blocks_release', 'needs_legal', 'ok']);
  });

  it.each(SEED_CORPUS.map((e) => [e.source, e] as const))('%s: a pasted copy is flagged with its own source, license and action', (_name, e) => {
    const m = matchSnippet(pasted(e.code), seedIndex());
    expect(m?.source).toBe(e.source);
    expect(m?.license).toBe(e.license);
    expect(m?.action).toBe(policyFor(e.license));
    expect(m?.match).toBeGreaterThanOrEqual(90);
  });

  it('no entry is mistaken for another: shared boilerplate stays far under the match threshold', () => {
    for (const a of SEED_CORPUS) {
      for (const b of SEED_CORPUS) {
        if (a === b) continue;
        const pa = fingerprints(a.code);
        const pb = fingerprints(b.code);
        const share = [...pa].filter((p) => pb.has(p)).length / pa.size;
        expect(share, `${a.source} vs ${b.source}`).toBeLessThan(0.15);
      }
    }
  });

  it('does not flag different code that does the same job (it finds copies, not ideas)', () => {
    const own = `export function distance(x: string, y: string): number {
      let previous = Array.from({ length: y.length + 1 }, (_, k) => k);
      for (const [i, cx] of [...x].entries()) {
        const current = [i + 1];
        for (const [j, cy] of [...y].entries()) current.push(Math.min(previous[j + 1]! + 1, current[j]! + 1, previous[j]! + (cx === cy ? 0 : 1)));
        previous = current;
      }
      return previous[y.length]!;
    }`;
    expect(matchSnippet(own, seedIndex())).toBeUndefined();
  });

  it('a change that mixes clean code and a copied GPL file: the file is flagged, the change blocks the release', () => {
    const gpl = SEED_CORPUS.find((e) => e.license === 'GPL-3.0-only')!;
    const results = checkFiles(
      [
        { path: 'src/util/text.ts', code: pasted(gpl.code) },
        { path: 'src/util/sum.ts', code: 'export const sum = (xs: number[]): number => xs.reduce((total, x) => total + x, 0);' },
      ],
      seedIndex(),
    );
    expect(results.map((r) => r.path)).toEqual(['src/util/text.ts']);
    expect(results[0]?.match).toMatchObject({ license: 'GPL-3.0-only', action: 'blocks_release', source: 'fixture/levenshtein.ts' });
    expect(worstAction(results)).toBe('blocks_release');
  });

  it('a copied permissive file is reported but does not block', () => {
    const mit = SEED_CORPUS.find((e) => e.source === 'fixture/debounce.ts')!;
    const results = checkFiles([{ path: 'src/debounce.ts', code: pasted(mit.code) }], seedIndex());
    expect(results[0]?.match?.action).toBe('ok');
    expect(worstAction(results)).toBe('ok');
  });
});
