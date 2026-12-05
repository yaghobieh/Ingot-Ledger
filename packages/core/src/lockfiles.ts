import type { SbomComponent } from './sbom.js';

/**
 * Lock-file readers (IDEA-1421): the packages a repo ships, from package-lock.json, pnpm-lock.yaml or yarn.lock, as SBOM components.
 * Pure: text in, components out. No YAML library: each format is read for exactly the lines it needs, and an unexpected file gives
 * `LockfileError` instead of a half-empty SBOM. Workspace packages and local links are not third-party components and are skipped.
 */

export class LockfileError extends Error {}

export type LockfileKind = 'npm' | 'pnpm' | 'yarn';

/** Which reader a file name belongs to, or undefined. */
export function lockfileKind(fileName: string): LockfileKind | undefined {
  const name = fileName.split('/').pop() ?? fileName;
  if (name === 'package-lock.json' || name === 'npm-shrinkwrap.json') return 'npm';
  if (name === 'pnpm-lock.yaml') return 'pnpm';
  if (name === 'yarn.lock') return 'yarn';
  return undefined;
}

const comp = (name: string, version: string, license?: string): SbomComponent => ({ name, version, ecosystem: 'npm', ...(license ? { license } : {}) });

/** Drop pnpm's peer suffix "(react@18.2.0)" and "_react@18" from a version. */
const cleanVersion = (v: string): string => v.replace(/\(.*$/, '').replace(/_.*$/, '');

export interface ReadOptions {
  /** npm only: skip packages the lock marks as dev (`dev: true`). pnpm and yarn locks do not say, so they list everything. */
  omitDev?: boolean;
}

interface NpmEntry { name?: unknown; version?: unknown; license?: unknown; dev?: unknown; link?: unknown; dependencies?: Record<string, NpmEntry> }
interface NpmLock { packages?: Record<string, NpmEntry>; dependencies?: Record<string, NpmEntry> }

export function readPackageLock(text: string, opts: ReadOptions = {}): SbomComponent[] {
  let json: NpmLock | null;
  try {
    json = JSON.parse(text) as NpmLock | null;
  } catch {
    throw new LockfileError('package-lock.json is not valid JSON.');
  }
  const out: SbomComponent[] = [];
  if (json && typeof json.packages === 'object' && json.packages) {
    for (const [key, p] of Object.entries(json.packages)) {
      if (key === '' || !key.includes('node_modules/') || p.link || typeof p.version !== 'string') continue;
      if (opts.omitDev && p.dev) continue;
      const name = typeof p.name === 'string' ? p.name : key.slice(key.lastIndexOf('node_modules/') + 'node_modules/'.length);
      out.push(comp(name, p.version, typeof p.license === 'string' ? p.license : undefined));
    }
    return out;
  }
  if (json && typeof json.dependencies === 'object' && json.dependencies) {
    // lockfileVersion 1: a nested tree.
    const walk = (deps: Record<string, NpmEntry>): void => {
      for (const [name, d] of Object.entries(deps)) {
        if (typeof d.version === 'string' && !d.version.startsWith('file:') && !(opts.omitDev && d.dev)) out.push(comp(name, d.version));
        if (d.dependencies) walk(d.dependencies);
      }
    };
    walk(json.dependencies);
    return out;
  }
  throw new LockfileError('package-lock.json has no "packages" or "dependencies".');
}

/** `name@version` or `/name@version` or `/name/version` (pnpm 5), possibly with a peer suffix. */
function pnpmKey(raw: string): { name: string; version: string } | undefined {
  let k = raw.trim().replace(/^['"]|['"]$/g, '').replace(/^\//, '');
  const peer = k.indexOf('(');
  if (peer > 0) k = k.slice(0, peer);
  // pnpm 5: "name/1.2.3", "@scope/name/1.2.3", "name/1.2.3_peer@1" (checked first: its peer suffix holds an "@")
  const v5 = /^((?:@[^/]+\/)?[^/@]+)\/(\d[^/_]*)(?:_.*)?$/.exec(k);
  if (v5?.[1] && v5[2]) return { name: v5[1], version: v5[2] };
  const at = k.lastIndexOf('@');
  if (at > 0) return { name: k.slice(0, at), version: cleanVersion(k.slice(at + 1)) };
  return undefined;
}

export function readPnpmLock(text: string): SbomComponent[] {
  const lines = text.split(/\r?\n/);
  const start = lines.findIndex((l) => l === 'packages:');
  if (start < 0) {
    if (/^lockfileVersion:/m.test(text)) return []; // a lock with no packages (an empty project or workspace-only)
    throw new LockfileError('pnpm-lock.yaml has no "lockfileVersion".');
  }
  const seen = new Map<string, SbomComponent>();
  for (let i = start + 1; i < lines.length; i++) {
    const line = lines[i] ?? '';
    if (line !== '' && !line.startsWith(' ')) break; // next top-level section
    const m = /^ {2}(\S.*?):\s*$/.exec(line) ?? /^ {2}(\S.*?):\s+\{/.exec(line);
    if (!m?.[1]) continue;
    const parsed = pnpmKey(m[1]);
    if (!parsed || !parsed.version || /^(link|file|workspace):/.test(parsed.version) || parsed.version.includes('://')) continue;
    seen.set(`${parsed.name}@${parsed.version}`, comp(parsed.name, parsed.version));
  }
  return [...seen.values()];
}

/** The package name of a yarn spec or resolution: `ms@npm:^2` is `ms`, `@types/ms@npm:0.7` is `@types/ms`. */
const specName = (s: string): string => {
  const at = s.indexOf('@', 1);
  return at > 0 ? s.slice(0, at) : s;
};

/** An npm alias spec (`old-ms@npm:ms@2.0.0`) names the package it installs: `ms`. Undefined for any other spec. */
const aliasTarget = (spec: string): string | undefined => /^@?[^@]+@npm:(@[^/@]+\/[^@]+|[^@:]+)@/.exec(spec)?.[1];

export function readYarnLock(text: string): SbomComponent[] {
  const out = new Map<string, SbomComponent>();
  let sawEntry = false;
  let cur: { specs: string[]; version?: string; resolution?: string } | undefined;
  const flush = () => {
    if (cur?.version && !/@(workspace|link|portal|file):/.test(cur.specs.join(',')) && !/@(workspace|link|portal|file):/.test(cur.resolution ?? '')) {
      sawEntry = true;
      // Berry names the installed package in `resolution`; classic has only the specs, where an alias names it after `npm:`.
      const first = cur.specs[0] ?? '';
      const name = cur.resolution ? specName(cur.resolution) : (aliasTarget(first) ?? specName(first));
      if (name) out.set(`${name}@${cur.version}`, comp(name, cur.version));
    }
    cur = undefined;
  };
  for (const line of text.split(/\r?\n/)) {
    if (line === '' || line.startsWith('#') || line.startsWith('__metadata')) continue;
    if (!line.startsWith(' ')) {
      flush();
      // "name@^1", "@scope/name@^1", name@npm:^1:   (berry quotes and prefixes with npm:)
      cur = { specs: line.replace(/:\s*$/, '').split(',').map((x) => x.trim().replace(/^"|"$/g, '')).filter(Boolean) };
      continue;
    }
    if (!cur) continue;
    const v = /^ {2}version:?\s+"?([^"\s]+)"?\s*$/.exec(line);
    if (v?.[1]) cur.version = v[1];
    const r = /^ {2}resolution:\s+"?([^"]+?)"?\s*$/.exec(line);
    if (r?.[1]) cur.resolution = r[1];
  }
  flush();
  if (!sawEntry && text.trim() !== '' && !/^\s*(#.*)?$/.test(text) && !text.includes('__metadata')) throw new LockfileError('yarn.lock has no package entries.');
  return [...out.values()];
}

/** Read a lock file by its name. */
export function readLockfile(fileName: string, text: string, opts: ReadOptions = {}): SbomComponent[] {
  const kind = lockfileKind(fileName);
  if (kind === 'npm') return readPackageLock(text, opts);
  if (kind === 'pnpm') return readPnpmLock(text);
  if (kind === 'yarn') return readYarnLock(text);
  throw new LockfileError(`Not a supported lock file: ${fileName}. Supported: package-lock.json, pnpm-lock.yaml, yarn.lock.`);
}
