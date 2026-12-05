// `pnpm dev:mac`: launches the app from a patched copy of Electron.app that says "Ingot Ledger" in the menu bar and wears our icon.
// Elsewhere (or with --plain) it just runs electron. Everything after `--` is passed to the app.
import { execFileSync, spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defaultCacheDir, prepareApp } from './dev-mac-lib.mjs';

const desktop = fileURLToPath(new URL('..', import.meta.url));
const require = createRequire(import.meta.url);
const electronPath = require('electron'); // .../dist/Electron.app/Contents/MacOS/Electron on macOS
const args = ['.', ...process.argv.slice(2).filter((a) => a !== '--plain')];

let executable = electronPath;
if (process.platform === 'darwin' && !process.argv.includes('--plain')) {
  const electronApp = dirname(dirname(dirname(electronPath)));
  const version = JSON.parse(readFileSync(join(dirname(require.resolve('electron/package.json')), 'package.json'), 'utf8')).version;
  const prepared = prepareApp({
    electronApp,
    cacheDir: defaultCacheDir(),
    icns: join(desktop, 'build', 'icon.icns'),
    electronVersion: version,
    run: (cmd, a) => execFileSync(cmd, a, { stdio: 'inherit' }),
  });
  console.log(`${prepared.rebuilt ? 'Built' : 'Using'} ${prepared.appPath}`);
  executable = prepared.executable;
} else if (process.platform !== 'darwin') {
  console.log('dev:mac patches the macOS app bundle; running plain electron on this platform.');
}

const child = spawn(executable, args, { cwd: desktop, stdio: 'inherit' });
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => child.kill(sig));
child.on('exit', (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
