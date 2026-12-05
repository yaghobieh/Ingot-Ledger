import { licenseAction, type LicenseAction } from './rules.js';

/** License check of Ledger (IDEA-1419): name a license, classify it, and compare AI-written code with known open-source code. Pure functions, no I/O. */

export type LicenseFamily = 'permissive' | 'weak_copyleft' | 'strong_copyleft' | 'network_copyleft' | 'unknown';

const ALIASES: Record<string, string> = {
  'gpl-2.0': 'GPL-2.0-only', 'gplv2': 'GPL-2.0-only', 'gpl-2.0+': 'GPL-2.0-or-later', 'gpl-2.0-only': 'GPL-2.0-only', 'gpl-2.0-or-later': 'GPL-2.0-or-later',
  'gpl-3.0': 'GPL-3.0-only', 'gplv3': 'GPL-3.0-only', 'gpl-3.0+': 'GPL-3.0-or-later', 'gpl-3.0-only': 'GPL-3.0-only', 'gpl-3.0-or-later': 'GPL-3.0-or-later',
  'lgpl-2.1': 'LGPL-2.1-only', 'lgpl-2.1-only': 'LGPL-2.1-only', 'lgpl-2.1+': 'LGPL-2.1-or-later', 'lgpl-3.0': 'LGPL-3.0-only', 'lgplv3': 'LGPL-3.0-only', 'lgpl-3.0-only': 'LGPL-3.0-only',
  'agpl-3.0': 'AGPL-3.0-only', 'agplv3': 'AGPL-3.0-only', 'agpl-3.0-only': 'AGPL-3.0-only', 'agpl-3.0-or-later': 'AGPL-3.0-or-later',
  'mpl-2.0': 'MPL-2.0', 'mpl 2.0': 'MPL-2.0', 'mit': 'MIT', 'mit license': 'MIT', 'isc': 'ISC',
  'apache-2.0': 'Apache-2.0', 'apache 2.0': 'Apache-2.0', 'apache2': 'Apache-2.0', 'apache license 2.0': 'Apache-2.0',
  'bsd-2-clause': 'BSD-2-Clause', 'bsd-3-clause': 'BSD-3-Clause', 'bsd': 'BSD-3-Clause', 'unlicense': 'Unlicense', '0bsd': '0BSD', 'cc0-1.0': 'CC0-1.0',
};

const KNOWN_IDS = new Set([
  ...Object.values(ALIASES),
  'EPL-1.0', 'EPL-2.0', 'CDDL-1.0', 'CDDL-1.1', 'SSPL-1.0', 'MPL-1.1', 'BlueOak-1.0.0', 'Python-2.0', 'Zlib', 'CC-BY-4.0', 'CC-BY-3.0', 'CC-BY-SA-4.0',
  'Artistic-2.0', 'BSL-1.0', 'WTFPL', 'OFL-1.1', 'Unicode-DFS-2016', 'Apache-1.1', 'AFL-3.0', 'GPL-2.0-with-classpath-exception',
]);
const KNOWN_LOWER = new Map([...KNOWN_IDS].map((id) => [id.toLowerCase(), id]));

/** How a license text can be written in an SBOM: a known SPDX id, an SPDX expression of known ids, or free text that needs its own name. */
export type LicenseText = { kind: 'id' | 'expression' | 'other'; value: string };
export function licenseText(raw: string): LicenseText {
  const text = normalizeLicense(raw);
  const known = KNOWN_LOWER.get(text.toLowerCase());
  if (known) return { kind: 'id', value: known };
  if (/\s(?:AND|OR|WITH)\s/.test(text)) {
    const tokens = text.split(/\s+(?:AND|OR|WITH)\s+|[()\s]+/).filter(Boolean);
    const ok = tokens.every((t) => KNOWN_LOWER.has(t.replace(/\+$/, '').toLowerCase()) || /^[A-Za-z0-9.-]+-exception(?:-[A-Za-z0-9.]+)?$/.test(t));
    if (ok) return { kind: 'expression', value: text };
  }
  return { kind: 'other', value: text };
}

/** Map what a package or header says ("GPLv3", "Apache 2.0") to an SPDX id. Unknown text comes back trimmed and unchanged. */
export function normalizeLicense(raw: string): string {
  const text = raw.trim();
  return ALIASES[text.toLowerCase()] ?? text;
}

/** The license family of an SPDX id. Anything we do not recognise is "unknown", never "permissive". */
export function licenseFamily(raw: string): LicenseFamily {
  const id = normalizeLicense(raw).toUpperCase();
  if (id.startsWith('AGPL') || id.startsWith('SSPL')) return 'network_copyleft';
  if (id.startsWith('LGPL') || id.startsWith('MPL') || id.startsWith('EPL') || id.startsWith('CDDL')) return 'weak_copyleft';
  if (id.startsWith('GPL')) return 'strong_copyleft';
  if (['MIT', 'ISC', 'APACHE-2.0', 'BSD-2-CLAUSE', 'BSD-3-CLAUSE', 'UNLICENSE', '0BSD', 'CC0-1.0'].includes(id)) return 'permissive';
  return 'unknown';
}

/** The policy action for a license. An unknown license needs a legal look rather than passing silently. */
export function policyFor(raw: string): LicenseAction {
  const id = normalizeLicense(raw);
  if (licenseFamily(id) === 'unknown') return 'needs_legal';
  return licenseAction(id);
}

/** Read an `SPDX-License-Identifier:` line from the top of a file. */
export function detectHeaderLicense(source: string): string | undefined {
  const head = source.split('\n').slice(0, 20).join('\n');
  const m = /SPDX-License-Identifier:\s*([A-Za-z0-9.+-]+)/.exec(head);
  return m?.[1] ? normalizeLicense(m[1]) : undefined;
}

// ---- snippet fingerprints -------------------------------------------------

const K = 8; // tokens per shingle
const WINDOW = 4; // winnowing window

function strip(code: string): string {
  return code.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:])\/\/.*$/gm, '$1 ').replace(/^\s*#.*$/gm, ' ');
}

/** Tokens of the code without comments and spacing. Identifier names are kept, so a renamed copy stays a different fingerprint. */
export function tokenize(code: string): string[] {
  return strip(code).match(/[A-Za-z_$][\w$]*|\d+(?:\.\d+)?|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|[^\sA-Za-z0-9_$]/g) ?? [];
}

function fnv1a(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}

/** Winnowed fingerprints: the smallest hash of every window of shingles. Two codes that share a run of tokens share fingerprints. */
export function fingerprints(code: string): Set<number> {
  const tokens = tokenize(code);
  const out = new Set<number>();
  if (tokens.length < K) return out;
  const hashes: number[] = [];
  for (let i = 0; i + K <= tokens.length; i++) hashes.push(fnv1a(tokens.slice(i, i + K).join('\u0001')));
  if (hashes.length <= WINDOW) {
    out.add(Math.min(...hashes));
    return out;
  }
  for (let i = 0; i + WINDOW <= hashes.length; i++) out.add(Math.min(...hashes.slice(i, i + WINDOW)));
  return out;
}

export interface ReferenceSnippet {
  /** Where it comes from, for the audit trail: "lodash/debounce.js". */
  source: string;
  license: string;
  code: string;
}

export interface SnippetIndex {
  entries: { source: string; license: string; prints: Set<number> }[];
}

export function buildIndex(refs: readonly ReferenceSnippet[]): SnippetIndex {
  return { entries: refs.map((r) => ({ source: r.source, license: normalizeLicense(r.license), prints: fingerprints(r.code) })) };
}

export interface SnippetMatch {
  source: string;
  license: string;
  /** Share of the snippet that matches the reference, 0 to 100. */
  match: number;
  action: LicenseAction;
  family: LicenseFamily;
}

/** Best reference for a snippet, or undefined when nothing reaches `minMatch` percent. Short snippets (under one shingle) never match. */
export function matchSnippet(code: string, index: SnippetIndex, minMatch = 30): SnippetMatch | undefined {
  const prints = fingerprints(code);
  if (prints.size === 0) return undefined;
  let best: SnippetMatch | undefined;
  for (const e of index.entries) {
    let shared = 0;
    for (const p of prints) if (e.prints.has(p)) shared++;
    const match = Math.round((shared / prints.size) * 100);
    if (match >= minMatch && (!best || match > best.match)) {
      best = { source: e.source, license: e.license, match, action: policyFor(e.license), family: licenseFamily(e.license) };
    }
  }
  return best;
}

export interface FileInput {
  path: string;
  code: string;
}
export interface FileResult {
  path: string;
  /** A license the file declares in its own header. */
  declared?: string;
  match?: SnippetMatch;
}

/** Check the files of one change. A file with no match and no header is simply absent from the result. */
export function checkFiles(files: readonly FileInput[], index: SnippetIndex, minMatch = 30): FileResult[] {
  const results: FileResult[] = [];
  for (const f of files) {
    const declared = detectHeaderLicense(f.code);
    const match = matchSnippet(f.code, index, minMatch);
    if (declared !== undefined || match) results.push({ path: f.path, ...(declared !== undefined ? { declared } : {}), ...(match ? { match } : {}) });
  }
  return results;
}

/** The worst action of a set of results: blocks_release over needs_legal over ok. */
export function worstAction(results: readonly FileResult[]): LicenseAction {
  const order: LicenseAction[] = ['ok', 'needs_legal', 'blocks_release'];
  let worst = 0;
  for (const r of results) {
    for (const lic of [r.declared, r.match?.license]) {
      if (lic !== undefined) worst = Math.max(worst, order.indexOf(policyFor(lic)));
    }
  }
  return order[worst] ?? 'ok';
}
