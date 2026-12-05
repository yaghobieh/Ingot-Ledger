import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
import { platform } from 'node:os';
import { describe, expect, it } from 'vitest';

const script = new URL('../../../scripts/build-ingot-ledger-mac.command', import.meta.url).pathname;
const dry = (env: Record<string, string> = {}): string => execFileSync('bash', [script], { env: { PATH: process.env.PATH ?? '', LEDGER_BUILD_DRY_RUN: '1', ...env }, encoding: 'utf8' });

describe('scripts/build-ingot-ledger-mac.command (IDEA-1444): an unsigned dev build, never run for real here', () => {
  it('is a bash script you can double-click: executable, with a bash shebang', () => {
    expect(readFileSync(script, 'utf8').startsWith('#!/usr/bin/env bash\n')).toBe(true);
    expect(statSync(script).mode & 0o111).not.toBe(0);
  });
  it('dry run: installs from the lock file, builds, packs dmg and zip for this chip, and never publishes', () => {
    const out = dry();
    const steps = out.split('\n').filter((l) => l.startsWith('+ '));
    expect(steps).toContain('+ pnpm install --frozen-lockfile');
    expect(steps).toContain('+ pnpm --filter @ingot-ledger/desktop build');
    const pack = steps.find((l) => l.includes('electron-builder'))!;
    expect(pack).toMatch(/--mac dmg zip --(arm64|x64) --publish never$/);
    expect(pack).not.toMatch(/--arm64.*--x64|--x64.*--arm64/);
    expect(out).toContain('apps/desktop/release');
  });
  it('ignores signing and notarization variables in the shell: nothing is signed or notarized, and no value is printed', () => {
    const env = { CSC_NAME: 'Developer ID Application: Someone (ABCDE12345)', APPLE_ID: 'person@example.test', APPLE_APP_SPECIFIC_PASSWORD: 'secret-value-123', APPLE_TEAM_ID: 'ABCDE12345' };
    const out = dry(env);
    for (const value of Object.values(env)) expect(out).not.toContain(value);
    const text = readFileSync(script, 'utf8');
    for (const name of ['CSC_NAME', 'CSC_LINK', 'APPLE_API_KEY', 'APPLE_ID', 'APPLE_APP_SPECIFIC_PASSWORD', 'APPLE_TEAM_ID']) expect(text).toMatch(new RegExp(`for v in [^\\n]*\\b${name}\\b`));
  });
  it('never uploads or releases: no publish target, no upload tool', () => {
    const text = readFileSync(script, 'utf8').split('\n').filter((l) => !l.trimStart().startsWith('#')).join('\n');
    expect(text).not.toMatch(/\b(curl|scp|rsync|gh |notarytool|altool|codesign)\b/);
    expect(text).toContain('--publish never');
  });
  it.skipIf(platform() === 'darwin')('without a Mac and without the dry-run switch it stops before doing anything', () => {
    const r = spawnSync('bash', [script], { env: { PATH: process.env.PATH ?? '' }, encoding: 'utf8' });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('needs a Mac');
    expect(r.stdout).not.toContain('+ pnpm');
  });
});
