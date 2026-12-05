import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/** The Windows script cannot run on the machines that test it, so this reads it: what it must do, and what it must never do (IDEA-1451). */
const raw = readFileSync(new URL('../../../scripts/build-ingot-ledger-win.cmd', import.meta.url), 'utf8');
const lines = raw.split('\r\n');
const code = lines.filter((l) => !/^\s*rem\b/i.test(l)).join('\n');

describe('scripts/build-ingot-ledger-win.cmd (IDEA-1451): an unsigned dev build, not run on a Windows machine here', () => {
  it('has Windows line endings throughout (labels and goto break with bare LF on some Windows versions)', () => {
    expect(raw.includes('\r\n')).toBe(true);
    expect(raw.replace(/\r\n/g, '').includes('\n')).toBe(false);
    expect(raw.startsWith('@echo off\r\n')).toBe(true);
  });
  it('installs from the lock file, builds, packs the x64 NSIS installer and never publishes', () => {
    expect(code).toContain('call :run pnpm install --frozen-lockfile');
    expect(code).toContain('call :run pnpm --filter @ingot-ledger/desktop build');
    expect(code).toMatch(/electron-builder --win nsis --x64 --publish never/);
    expect(code).not.toMatch(/--arm64|--mac|--linux/);
  });
  it('runs the steps with `call` so a .cmd tool (pnpm) returns to the script, and stops on a failed step', () => {
    expect(code).toMatch(/:run\r?\n[\s\S]*call %\*/);
    expect(code.match(/\|\| goto :failed/g)!.length).toBeGreaterThanOrEqual(5);
  });
  it('clears every signing variable, so it cannot sign with or print a real certificate', () => {
    for (const name of ['CSC_LINK', 'CSC_KEY_PASSWORD', 'CSC_NAME', 'WIN_CSC_LINK', 'WIN_CSC_KEY_PASSWORD', 'APPLE_ID', 'APPLE_APP_SPECIFIC_PASSWORD', 'APPLE_TEAM_ID']) expect(code).toContain(`set "${name}="`);
    expect(code).not.toMatch(/signtool|certutil|%CSC_|%WIN_CSC|%APPLE_/i);
  });
  it('never uploads, publishes or releases', () => {
    expect(code).not.toMatch(/\b(curl|scp|ftp|gh |az |aws |notarytool|Invoke-WebRequest|git push)\b/i);
  });
  it('has a dry-run switch and checks it before opening Explorer or pausing', () => {
    expect(code).toContain('LEDGER_BUILD_DRY_RUN');
    expect(code).toMatch(/if not "%DRY%"=="1" start/);
    expect(code).toMatch(/if not "%DRY%"=="1" pause/);
  });
  it('every goto and call target is a label in the file', () => {
    const labels = new Set([...code.matchAll(/^:(\w+)/gm)].map((m) => m[1]));
    const used = [...code.matchAll(/(?:goto|call) :(\w+)/g)].map((m) => m[1]!);
    expect(used.length).toBeGreaterThan(3);
    for (const target of used) expect(labels.has(target), target).toBe(true);
  });
});
