import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { DEFAULT_PORTAL_URL, DEFAULT_SERVER_URL, IngotAccountClient, accountUrls } from '../src/main/auth';

/** John's rule: install, sign in with the Ingot account, done. No setting, no variable, no terminal step for a person. */
describe('works from download: nothing to configure', () => {
  it('an installed app ignores the address variables and uses the baked-in ones', () => {
    const env = { INGOT_PORTAL_URL: 'http://evil.test', INGOT_SERVER_URL: 'http://evil.test' };
    expect(accountUrls(env, true)).toEqual({});
    const client = new IngotAccountClient(accountUrls(env, true));
    expect(client.portalUrl).toBe(DEFAULT_PORTAL_URL);
    expect(client.serverUrl).toBe(DEFAULT_SERVER_URL);
  });
  it('with no variables set at all, a development run uses the same baked-in addresses', () => {
    const client = new IngotAccountClient(accountUrls({}, false));
    expect([client.portalUrl, client.serverUrl]).toEqual([DEFAULT_PORTAL_URL, DEFAULT_SERVER_URL]);
  });
  it('developers can still point a development run at a local server', () => {
    expect(accountUrls({ INGOT_SERVER_URL: ' http://localhost:3000 ' }, false)).toEqual({ portalUrl: undefined, serverUrl: 'http://localhost:3000' });
  });
  it('the only variables the app reads are the developer and enterprise ones', () => {
    const root = fileURLToPath(new URL('../src', import.meta.url));
    const found = new Set<string>();
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) { if (name !== 'smoke') walk(path); continue; }
        if (!/\.(ts|tsx)$/.test(name)) continue;
        for (const m of readFileSync(path, 'utf8').matchAll(/(?:process\.env\.|env\.)([A-Z][A-Z0-9_]+)/g)) found.add(m[1]!);
      }
    };
    walk(root);
    // INGOT_*_URL: developers only (ignored when installed). LEDGER_OWN_SIGNING_KEY_FILE: the Enterprise own-key option. INGOT_ACCOUNT_DIR (shared sign-in folder, defaults to ~/.ingot) is read through a constant and is developer-only too.
    expect([...found].sort()).toEqual(['INGOT_PORTAL_URL', 'INGOT_SERVER_URL', 'LEDGER_OWN_SIGNING_KEY_FILE']);
  });
});
