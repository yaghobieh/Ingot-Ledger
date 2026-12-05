import { buildIndex, type ReferenceSnippet, type SnippetIndex } from './license.js';

/**
 * Seed reference corpus of the license check (IDEA-1440). It exists so the check demonstrably flags something, in tests and in the docs.
 *
 * EVERY SNIPPET HERE WAS WRITTEN FOR LEDGER (MIT, like this repository). None is copied from a third-party project. The `license` of an
 * entry is the label the check treats the snippet as: it stands for "code that someone published under this license", so the permissive
 * labels show the check staying quiet and the copyleft labels show the policy (GPL and AGPL block a release, LGPL and MPL need legal).
 * A real corpus is built from real open-source code and is separate work.
 */
export const SEED_CORPUS: readonly ReferenceSnippet[] = [
  {
    source: 'fixture/levenshtein.ts',
    license: 'GPL-3.0-only',
    code: `export function editDistance(a: string, b: string): number {
  const rows = a.length + 1;
  const cols = b.length + 1;
  const grid: number[][] = [];
  for (let i = 0; i < rows; i++) { grid[i] = [i]; }
  for (let j = 1; j < cols; j++) { grid[0]![j] = j; }
  for (let i = 1; i < rows; i++) {
    for (let j = 1; j < cols; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      grid[i]![j] = Math.min(grid[i - 1]![j]! + 1, grid[i]![j - 1]! + 1, grid[i - 1]![j - 1]! + cost);
    }
  }
  return grid[rows - 1]![cols - 1]!;
}`,
  },
  {
    source: 'fixture/csv-line.ts',
    license: 'AGPL-3.0-only',
    code: `export function splitCsvLine(line: string, sep = ','): string[] {
  const cells: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') { quoted = false; }
      else { cell += ch; }
    } else if (ch === '"') { quoted = true; }
    else if (ch === sep) { cells.push(cell); cell = ''; }
    else { cell += ch; }
  }
  cells.push(cell);
  return cells;
}`,
  },
  {
    source: 'fixture/date-range.ts',
    license: 'LGPL-2.1-only',
    code: `export function parseDateRange(text: string): { from: Date; to: Date } | undefined {
  const m = /^(\\d{4}-\\d{2}-\\d{2})\\s*(?:to|\\.\\.|-)\\s*(\\d{4}-\\d{2}-\\d{2})$/.exec(text.trim());
  if (!m) return undefined;
  const from = new Date(\`\${m[1]}T00:00:00Z\`);
  const to = new Date(\`\${m[2]}T23:59:59Z\`);
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || from > to) return undefined;
  return { from, to };
}`,
  },
  {
    source: 'fixture/retry-backoff.ts',
    license: 'MPL-2.0',
    code: `export async function withBackoff<T>(task: () => Promise<T>, tries = 5, baseMs = 200): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt < tries; attempt++) {
    try {
      return await task();
    } catch (error) {
      lastError = error;
      const wait = baseMs * 2 ** attempt + Math.floor(Math.random() * baseMs);
      await new Promise((resolve) => setTimeout(resolve, wait));
    }
  }
  throw lastError;
}`,
  },
  {
    source: 'fixture/debounce.ts',
    license: 'MIT',
    code: `export function debounce<A extends unknown[]>(fn: (...args: A) => void, waitMs: number): (...args: A) => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return (...args: A) => {
    if (timer !== undefined) clearTimeout(timer);
    timer = setTimeout(() => { timer = undefined; fn(...args); }, waitMs);
  };
}`,
  },
  {
    source: 'fixture/slugify.ts',
    license: 'Apache-2.0',
    code: `export function toSlug(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/[\\u0300-\\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}`,
  },
  {
    source: 'fixture/semver-compare.ts',
    license: 'BSD-3-Clause',
    code: `export function compareVersions(a: string, b: string): -1 | 0 | 1 {
  const left = a.split('.').map((part) => Number.parseInt(part, 10) || 0);
  const right = b.split('.').map((part) => Number.parseInt(part, 10) || 0);
  const length = Math.max(left.length, right.length);
  for (let i = 0; i < length; i++) {
    const x = left[i] ?? 0;
    const y = right[i] ?? 0;
    if (x !== y) return x < y ? -1 : 1;
  }
  return 0;
}`,
  },
  {
    source: 'fixture/lru-cache.ts',
    license: 'MIT',
    code: `export class LruCache<K, V> {
  private readonly items = new Map<K, V>();
  constructor(private readonly limit: number) {}
  get(key: K): V | undefined {
    const value = this.items.get(key);
    if (value === undefined) return undefined;
    this.items.delete(key);
    this.items.set(key, value);
    return value;
  }
  set(key: K, value: V): void {
    this.items.delete(key);
    this.items.set(key, value);
    if (this.items.size > this.limit) this.items.delete(this.items.keys().next().value as K);
  }
}`,
  },
];

let cached: SnippetIndex | undefined;
/** The index of the seed corpus, built once. */
export const seedIndex = (): SnippetIndex => (cached ??= buildIndex(SEED_CORPUS));
