import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

describe('no OS keychain', () => {
  it('no source, config or dependency mentions safeStorage, keytar or the macOS keychain', () => {
    const root = new URL('../../../', import.meta.url).pathname;
    const r = spawnSync('git', ['grep', '--untracked', '-n', '-i', '-E', 'safeStorage|keytar|keychain|security add-generic', '--', '.', ':!pnpm-lock.yaml', ':!apps/desktop/test/no-keychain.test.ts', ':!apps/desktop/test/secure-store.test.ts', ':!apps/desktop/src/main/secure-store.ts', ':!docs'], { cwd: root, encoding: 'utf8' });
    expect(r.status).toBe(1); // 1 = no match
    expect(r.stdout).toBe('');
  });
});
