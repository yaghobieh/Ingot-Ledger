import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
// @ts-expect-error plain .mjs build script
import { bundleMain } from '../scripts/bundle-main.mjs';

const tmp = mkdtempSync(join(tmpdir(), 'ir-bundle-'));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

describe('packaged main process (esbuild bundle)', () => {
  it('inlines the ESM workspace packages: the bundled main and preload require only electron and node builtins', async () => {
    await bundleMain(tmp);
    for (const f of ['main/main.js', 'preload/preload.js']) {
      const code = readFileSync(join(tmp, f), 'utf8');
      const required = new Set([...code.matchAll(/\brequire\("([^"]+)"\)/g)].map((m) => m[1]!));
      const outside = [...required].filter((m) => m !== 'electron' && !m.startsWith('node:') && !/^[a-z_]+(\/[a-z_]+)?$/.test(m));
      expect(outside, f).toEqual([]);
      expect(code).not.toMatch(/require\("@ingot-ledger\//);
      expect(code).not.toMatch(/^import /m);
    }
  }, 60000);
});
