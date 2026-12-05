// `pnpm dev:mac`: the macOS menu bar takes the app name (and the Dock the icon) from the Info.plist of the running .app. In dev that is
// node_modules/electron/dist/Electron.app, so it says "Electron". This builds a patched COPY of it in a cache folder (the original is never
// touched) and the launcher runs that copy. Kept free of side effects at import so the tests can drive it with a fake runner.
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

/** Not "Ingot Ledger": Spotlight and Launchpad list this copy, and opened from there (without our app folder) it is a bare Electron window. */
export const DEV_APP_NAME = 'Ingot Ledger Dev';
/** The copy the first version of this script made under the product's name; removed so it stops showing up as the app. */
export const LEGACY_DEV_APP = 'Ingot Ledger.app';
/** Spotlight skips a folder that holds this file, so the dev copy is never offered as an app to open. */
export const NO_INDEX_FILE = '.metadata_never_index';
/** Differs from the packaged app's id (com.ingotide.ledger) so macOS keeps their preferences and permissions apart. */
export const DEV_BUNDLE_ID = 'com.ingotide.ledger.dev';
export const DEV_ICON_NAME = 'ingot-ledger';
/** Bump when the patch below changes, so existing caches are rebuilt. */
export const PATCH_VERSION = 2;

export const defaultCacheDir = (env = process.env) => env.INGOT_LEDGER_DEV_CACHE || join(homedir(), 'Library', 'Caches', 'ingot-ledger-dev');

/** The Info.plist keys that name the app and point at its icon (`plutil -replace` adds a key that is missing). */
export const plistEdits = () => [
  ['CFBundleName', DEV_APP_NAME],
  ['CFBundleDisplayName', DEV_APP_NAME],
  ['CFBundleIdentifier', DEV_BUNDLE_ID],
  ['CFBundleIconFile', `${DEV_ICON_NAME}.icns`],
];

export const sha256 = (file) => createHash('sha256').update(readFileSync(file)).digest('hex');

/** What a cached copy was built from: the Electron version, our icon and this patch. A different stamp rebuilds. */
export const stampOf = ({ electronVersion, iconHash }) => JSON.stringify({ electronVersion, iconHash, patch: PATCH_VERSION, name: DEV_APP_NAME });

/**
 * Makes sure `<cacheDir>/Ingot Ledger.app` is a patched copy of `electronApp` and returns its executable.
 * `run(cmd, args)` runs a program and throws on failure (execFileSync in the launcher, a recorder in the tests).
 * Steps: `ditto` the app (keeps the symlinks of its frameworks), put our .icns in Resources, edit Info.plist with `plutil`, then re-sign ad hoc
 * (an edited Info.plist breaks the seal, and arm64 refuses to run a broken one).
 */
export function prepareApp({ electronApp, cacheDir, icns, electronVersion, run }) {
  const appPath = join(cacheDir, `${DEV_APP_NAME}.app`);
  const executable = join(appPath, 'Contents', 'MacOS', 'Electron');
  const stampFile = join(cacheDir, 'stamp.json');
  const stamp = stampOf({ electronVersion, iconHash: sha256(icns) });
  if (existsSync(executable) && existsSync(stampFile) && readFileSync(stampFile, 'utf8') === stamp) {
    return { appPath, executable, rebuilt: false };
  }
  if (!existsSync(electronApp)) throw new Error(`Electron.app not found at ${electronApp}: run pnpm install first`);
  mkdirSync(cacheDir, { recursive: true });
  writeFileSync(join(cacheDir, NO_INDEX_FILE), '');
  rmSync(join(cacheDir, LEGACY_DEV_APP), { recursive: true, force: true });
  rmSync(appPath, { recursive: true, force: true });
  rmSync(stampFile, { force: true });
  run('ditto', [electronApp, appPath]);
  cpSync(icns, join(appPath, 'Contents', 'Resources', `${DEV_ICON_NAME}.icns`));
  const plist = join(appPath, 'Contents', 'Info.plist');
  for (const [key, value] of plistEdits()) run('plutil', ['-replace', key, '-string', value, plist]);
  run('codesign', ['--force', '--deep', '--sign', '-', appPath]);
  writeFileSync(stampFile, stamp);
  return { appPath, executable, rebuilt: true };
}
