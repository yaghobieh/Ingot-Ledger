// Runs the Ledger end-to-end smoke test (src/smoke/cli.ts): bundles it with esbuild into a temp folder and runs it with node.
import { build } from 'esbuild';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const out = mkdtempSync(join(tmpdir(), 'ledger-smoke-build-'));
try {
  await build({ entryPoints: [`${root}src/smoke/cli.ts`], outfile: join(out, 'cli.mjs'), bundle: true, platform: 'node', format: 'esm', target: 'node22', logLevel: 'warning', banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" } });
  const r = spawnSync(process.execPath, [join(out, 'cli.mjs'), ...process.argv.slice(2)], { stdio: 'inherit' });
  process.exitCode = r.status ?? 1;
} finally {
  rmSync(out, { recursive: true, force: true });
}
