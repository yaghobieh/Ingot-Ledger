import { describe, expect, it } from 'vitest';
import { buildIndex, checkFiles, detectHeaderLicense, fingerprints, licenseFamily, matchSnippet, normalizeLicense, policyFor, tokenize, worstAction } from '../src/license.js';

const GPL_CODE = `
// Copyright (c) Someone
export function levenshtein(a: string, b: string): number {
  const rows = a.length + 1;
  const cols = b.length + 1;
  const d: number[][] = [];
  for (let i = 0; i < rows; i++) { d[i] = [i]; }
  for (let j = 1; j < cols; j++) { d[0][j] = j; }
  for (let i = 1; i < rows; i++) {
    for (let j = 1; j < cols; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
    }
  }
  return d[rows - 1][cols - 1];
}`;
const MIT_CODE = `export const clamp = (n: number, lo: number, hi: number): number => Math.min(Math.max(n, lo), hi); export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;`;
const index = buildIndex([
  { source: 'strutil/levenshtein.ts', license: 'GPLv3', code: GPL_CODE },
  { source: 'mathy/clamp.ts', license: 'MIT', code: MIT_CODE },
]);

describe('license names', () => {
  it('maps common spellings to SPDX', () => {
    expect(normalizeLicense(' GPLv3 ')).toBe('GPL-3.0-only');
    expect(normalizeLicense('Apache 2.0')).toBe('Apache-2.0');
    expect(normalizeLicense('Weird-License')).toBe('Weird-License');
  });
  it('classifies families, weakest checks first', () => {
    expect(licenseFamily('AGPL-3.0')).toBe('network_copyleft');
    expect(licenseFamily('LGPL-2.1')).toBe('weak_copyleft');
    expect(licenseFamily('GPL-2.0-or-later')).toBe('strong_copyleft');
    expect(licenseFamily('MIT')).toBe('permissive');
    expect(licenseFamily('Proprietary-X')).toBe('unknown');
  });
  it('follows the app policy and never passes an unknown license silently', () => {
    expect(policyFor('GPLv3')).toBe('blocks_release');
    expect(policyFor('MPL-2.0')).toBe('needs_legal');
    expect(policyFor('MIT')).toBe('ok');
    expect(policyFor('Proprietary-X')).toBe('needs_legal');
  });
  it('reads an SPDX header near the top only', () => {
    expect(detectHeaderLicense('// SPDX-License-Identifier: GPL-3.0-or-later\ncode')).toBe('GPL-3.0-or-later');
    expect(detectHeaderLicense(`${'x\n'.repeat(30)}// SPDX-License-Identifier: MIT`)).toBeUndefined();
  });
});

describe('snippet matching', () => {
  it('ignores comments and spacing', () => {
    expect(tokenize('a /* c */ = 1; // hi\n').join(' ')).toBe('a = 1 ;');
    expect(fingerprints('const a = 1;').size).toBe(0);
  });
  it('flags a copy of GPL code, even reformatted and with new comments', () => {
    const copy = GPL_CODE.replace(/\n\s*/g, ' ').replace('// Copyright (c) Someone', '/* mine */');
    const m = matchSnippet(copy, index);
    expect(m?.source).toBe('strutil/levenshtein.ts');
    expect(m?.license).toBe('GPL-3.0-only');
    expect(m?.action).toBe('blocks_release');
    expect(m?.match).toBeGreaterThanOrEqual(90);
  });
  it('does not flag unrelated code', () => {
    const own = 'export function sum(xs: number[]): number { let t = 0; for (const x of xs) t += x; return t; }';
    expect(matchSnippet(own, index)).toBeUndefined();
  });
  it('reports a partial match with a lower share', () => {
    const half = `${GPL_CODE.split('\n').slice(0, 9).join('\n')}\nexport const other = (x: number) => x * 2 + Math.floor(x / 3) - Math.abs(x) + Math.ceil(x) + 7;`;
    const m = matchSnippet(half, index, 20);
    expect(m && m.match > 20 && m.match < 100).toBe(true);
  });
  it('marks a permissive match as allowed', () => {
    expect(matchSnippet(MIT_CODE, index)?.action).toBe('ok');
  });
});

describe('checkFiles and worstAction', () => {
  it('collects matches and headers, and the worst action wins', () => {
    const r = checkFiles(
      [
        { path: 'a.ts', code: GPL_CODE },
        { path: 'b.ts', code: '// SPDX-License-Identifier: MIT\nexport const x = 1;' },
        { path: 'c.ts', code: 'export const clean = [1, 2, 3].map((n) => n * 2).filter((n) => n > 2).reduce((a, b) => a + b, 0);' },
      ],
      index,
    );
    expect(r.map((x) => x.path)).toEqual(['a.ts', 'b.ts']);
    expect(worstAction(r)).toBe('blocks_release');
    expect(worstAction([r[1]!])).toBe('ok');
    expect(worstAction([])).toBe('ok');
  });
});

import { licenseText } from '../src/license.js';
describe('licenseText', () => {
  it('tells an id, an expression and free text apart', () => {
    expect(licenseText('apache 2.0')).toEqual({ kind: 'id', value: 'Apache-2.0' });
    expect(licenseText('mit')).toEqual({ kind: 'id', value: 'MIT' });
    expect(licenseText('(MIT OR Apache-2.0)').kind).toBe('expression');
    expect(licenseText('GPL-2.0-only WITH Classpath-exception-2.0').kind).toBe('expression');
    expect(licenseText('MIT OR Not-A-License').kind).toBe('other');
    expect(licenseText('Some Custom License v2').kind).toBe('other');
  });
});
