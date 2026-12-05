import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
// @ts-expect-error plain ES module script
import { DEV_APP_NAME, defaultCacheDir, plistEdits, prepareApp, stampOf } from '../scripts/dev-mac-lib.mjs';

const tmp = mkdtempSync(join(tmpdir(), 'dev-mac-'));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

/** A stand-in for node_modules/electron/dist/Electron.app: the files the patch touches. */
function fakeElectronApp(root: string) {
  const app = join(root, 'Electron.app');
  mkdirSync(join(app, 'Contents', 'MacOS'), { recursive: true });
  mkdirSync(join(app, 'Contents', 'Resources'), { recursive: true });
  writeFileSync(join(app, 'Contents', 'MacOS', 'Electron'), 'binary');
  writeFileSync(join(app, 'Contents', 'Info.plist'), 'plist');
  writeFileSync(join(app, 'Contents', 'Resources', 'electron.icns'), 'electron icon');
  return app;
}

describe('pnpm dev:mac: a patched copy of Electron.app', () => {
  let calls: [string, string[]][];
  let n = 0;
  let dir: string;
  let electronApp: string;
  let icns: string;
  const run = (cmd: string, args: string[]) => {
    calls.push([cmd, args]);
    // `ditto src dst` is a recursive copy; the others change a file in place.
    if (cmd === 'ditto') cpSync(args[0]!, args[1]!, { recursive: true });
  };
  const prepare = (over: Record<string, unknown> = {}) => prepareApp({ electronApp, cacheDir: join(dir, 'cache'), icns, electronVersion: '42.11.18', run, ...over });

  beforeEach(() => {
    calls = [];
    dir = join(tmp, `t${n++}`);
    mkdirSync(dir);
    electronApp = fakeElectronApp(dir);
    icns = join(dir, 'icon.icns');
    writeFileSync(icns, 'ingot icon');
  });

  it('copies the app into the cache, installs our icon, names it Ingot Ledger Dev in Info.plist and re-signs it', () => {
    const r = prepare();
    expect(r).toMatchObject({ rebuilt: true, appPath: join(dir, 'cache', 'Ingot Ledger Dev.app') });
    expect(readFileSync(join(r.appPath, 'Contents', 'Resources', 'ingot-ledger.icns'), 'utf8')).toBe('ingot icon');
    expect(existsSync(r.executable)).toBe(true);
    const plist = join(r.appPath, 'Contents', 'Info.plist');
    expect(calls.map(([c]) => c)).toEqual(['ditto', 'plutil', 'plutil', 'plutil', 'plutil', 'codesign']);
    expect(calls.filter(([c]) => c === 'plutil').map(([, a]) => a)).toEqual([
      ['-replace', 'CFBundleName', '-string', 'Ingot Ledger Dev', plist],
      ['-replace', 'CFBundleDisplayName', '-string', 'Ingot Ledger Dev', plist],
      ['-replace', 'CFBundleIdentifier', '-string', 'com.ingotide.ledger.dev', plist],
      ['-replace', 'CFBundleIconFile', '-string', 'ingot-ledger.icns', plist],
    ]);
    expect(calls.at(-1)).toEqual(['codesign', ['--force', '--deep', '--sign', '-', r.appPath]]);
  });

  it('keeps the dev copy out of Spotlight and removes the old copy named like the product', () => {
    mkdirSync(join(dir, 'cache', 'Ingot Ledger.app'), { recursive: true });
    prepare();
    expect(existsSync(join(dir, 'cache', '.metadata_never_index'))).toBe(true);
    expect(existsSync(join(dir, 'cache', 'Ingot Ledger.app'))).toBe(false);
  });

  it('never touches the original Electron.app', () => {
    prepare();
    expect(readFileSync(join(electronApp, 'Contents', 'Info.plist'), 'utf8')).toBe('plist');
    expect(existsSync(join(electronApp, 'Contents', 'Resources', 'ingot-ledger.icns'))).toBe(false);
    for (const [, args] of calls.filter(([c]) => c === 'plutil' || c === 'codesign')) expect(args.join(' ')).not.toContain(electronApp);
  });

  it('reuses the copy while Electron, the icon and the patch are the same; rebuilds when any changes', () => {
    prepare();
    calls = [];
    expect(prepare()).toMatchObject({ rebuilt: false });
    expect(calls).toEqual([]);
    expect(prepare({ electronVersion: '43.0.0' })).toMatchObject({ rebuilt: true });
    calls = [];
    writeFileSync(icns, 'a new ingot icon');
    expect(prepare({ electronVersion: '43.0.0' })).toMatchObject({ rebuilt: true });
    expect(readFileSync(join(dir, 'cache', 'Ingot Ledger Dev.app', 'Contents', 'Resources', 'ingot-ledger.icns'), 'utf8')).toBe('a new ingot icon');
  });

  it('a patch that fails half way is not remembered: the next run starts again', () => {
    const failing = (cmd: string) => { if (cmd === 'codesign') throw new Error('codesign failed'); };
    expect(() => prepare({ run: (c: string, a: string[]) => { run(c, a); failing(c); } })).toThrow('codesign failed');
    calls = [];
    expect(prepare()).toMatchObject({ rebuilt: true });
  });

  it('says what is wrong when Electron.app is missing', () => {
    rmSync(electronApp, { recursive: true });
    expect(() => prepare()).toThrow(/Electron\.app not found.*pnpm install/);
  });

  it('plist edits name the app, the bundle and the icon; the cache folder can be moved with an environment variable', () => {
    expect(plistEdits().map(([k]: string[]) => k)).toEqual(['CFBundleName', 'CFBundleDisplayName', 'CFBundleIdentifier', 'CFBundleIconFile']);
    expect(DEV_APP_NAME).toBe('Ingot Ledger Dev');
    expect(defaultCacheDir({ INGOT_LEDGER_DEV_CACHE: '/x/cache' })).toBe('/x/cache');
    expect(defaultCacheDir({})).toMatch(/Library\/Caches\/ingot-ledger-dev$/);
    expect(JSON.parse(stampOf({ electronVersion: '1', iconHash: 'h' }))).toMatchObject({ electronVersion: '1', iconHash: 'h' });
  });
});
