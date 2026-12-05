import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { SAMPLE } from '@ingot-ledger/core';
import { createLedgerHandlers } from '../src/main/ledger-main';
import { registerIpc, type IpcMainLike } from '../src/main/ipc';
import { IPC } from '../src/shared/ipc';

vi.mock('electron', () => ({ contextBridge: { exposeInMainWorld: () => undefined }, ipcRenderer: {} }));

const tmp = mkdtempSync(join(tmpdir(), 'ir-show-'));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

describe('Show in Finder / File Explorer after an export', () => {
  const lock = join(tmp, 'package-lock.json');
  writeFileSync(lock, JSON.stringify({ lockfileVersion: 3, packages: { '': {}, 'node_modules/left-pad': { version: '1.3.0', license: 'MIT' } } }));
  const make = (opts: { sample?: boolean; folder?: string | undefined } = {}) => {
    const reveal = vi.fn();
    const api = { load: async () => ({ source: opts.sample ? 'sample' : 'server', data: SAMPLE }) };
    const h = createLedgerHandlers({ api: api as never, account: async () => 'dana@acme.com', dialogs: { pickLockfiles: async () => [lock], pickFolder: async () => ('folder' in opts ? opts.folder : tmp) }, signer: { kind: 'ingot_server', sign: async () => { throw new Error('unused'); } }, reveal });
    return { h, reveal };
  };

  it('shows the file that was just written, and says so', async () => {
    const { h, reveal } = make();
    await h.load();
    const res = await h.exportSbom('acme/shop');
    expect(res.ok).toBe(true);
    expect(await h.showExported()).toBe(true);
    expect(reveal).toHaveBeenCalledOnce();
    const shown = reveal.mock.calls[0]![0] as string;
    expect(res.ok && res.files).toContain(shown);
    expect(shown.startsWith(tmp)).toBe(true);
  });

  it('shows nothing before any export, after a cancelled one, and after the sample', async () => {
    const fresh = make();
    expect(await fresh.h.showExported()).toBe(false);
    const sample = make({ sample: true });
    await sample.h.load();
    expect((await sample.h.exportSbom('acme/shop')).ok).toBe(false);
    expect(await sample.h.showExported()).toBe(false);
    const cancelled = make({ folder: undefined });
    await cancelled.h.load();
    await cancelled.h.exportSbom('acme/shop');
    expect(await cancelled.h.showExported()).toBe(false);
    for (const x of [fresh, sample, cancelled]) expect(x.reveal).not.toHaveBeenCalled();
  });

  it('a later export that fails clears the earlier files: only what was just exported can be shown', async () => {
    const { h, reveal } = make();
    await h.load();
    await h.exportSbom('acme/shop');
    (h as { load: unknown }).load = h.load;
    const bad = await h.exportReport({ repo: 'acme/shop', includeSbom: false });
    expect(bad.ok).toBe(false);
    expect(await h.showExported()).toBe(false);
    expect(reveal).not.toHaveBeenCalled();
  });

  it('the IPC call takes no path from the window, and only the app window may make it', async () => {
    const handlers = new Map<string, (e: { senderFrame?: { url: string } | null }, ...args: unknown[]) => unknown>();
    const ipc: IpcMainLike = { handle: (c, l) => void handlers.set(c, l as never) };
    const showExported = vi.fn(async () => true);
    registerIpc(ipc, { session: {} as never, ledger: { showExported } as never, isTrusted: (u) => u === 'file:///app/index.html' });
    await handlers.get(IPC.showExported)!({ senderFrame: { url: 'file:///app/index.html' } }, '/etc/passwd');
    expect(showExported).toHaveBeenCalledWith();
    expect(() => handlers.get(IPC.showExported)!({ senderFrame: { url: 'https://evil.example/' } })).toThrow(/untrusted frame/);
  });
});
