// Bundles the main process and the preload into single CommonJS files (dist/main/main.js, dist/preload/preload.js).
// The Ingot Ledger core and ui packages are ES module workspace packages; bundling inlines them, so the packaged app
// (electron-builder ships only dist/**) needs no node_modules for them. Only `electron` stays external.
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));

export async function bundleMain(outdir = `${root}dist`) {
  await build({
    entryPoints: [`${root}src/main/main.ts`, `${root}src/preload/preload.ts`],
    outbase: `${root}src`,
    outdir,
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node22',
    external: ['electron'],
    sourcemap: true,
    logLevel: 'warning',
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await bundleMain();
