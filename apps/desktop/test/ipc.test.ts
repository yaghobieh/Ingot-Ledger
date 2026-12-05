import { describe, expect, it, vi } from 'vitest';
import { registerIpc, type IpcMainLike } from '../src/main/ipc';
import { EVENTS, IPC } from '../src/shared/ipc';
import { PRELOAD_CHANNELS, PRELOAD_EVENTS } from '../src/preload/preload';

// preload.ts imports electron at the top, so it is mocked here.
vi.mock('electron', () => ({ contextBridge: { exposeInMainWorld: () => undefined }, ipcRenderer: {} }));

describe('IPC', () => {
  it('the preload channel names are the same as the shared ones', () => {
    expect(PRELOAD_CHANNELS).toEqual(IPC);
    expect(PRELOAD_EVENTS).toEqual(EVENTS);
  });

  const session = { status: vi.fn(async () => ({ signedIn: true })), signIn: vi.fn(async () => ({ signedIn: true })), signOut: vi.fn(async () => ({ signedIn: false })) };
  const handlers = new Map<string, (event: { senderFrame?: { url: string } | null }) => unknown>();
  const ipc: IpcMainLike = { handle: (channel, listener) => void handlers.set(channel, listener as never) };
  const ledger = { load: vi.fn(async () => ({ source: 'sample' })), exportSbom: vi.fn(async () => ({ ok: true, files: [] })), exportReport: vi.fn(async () => ({ ok: true, files: [] })) };
  registerIpc(ipc, { session: session as never, ledger: ledger as never, isTrusted: (url) => url === 'file:///app/index.html' });

  const app = { senderFrame: { url: 'file:///app/index.html' } };

  it('answers calls from the app window', async () => {
    for (const channel of [IPC.authStatus, IPC.signIn, IPC.signOut, IPC.dataLoad]) await handlers.get(channel)!(app);
    expect(ledger.load).toHaveBeenCalledOnce();
    expect(session.status).toHaveBeenCalledOnce();
    expect(session.signIn).toHaveBeenCalledOnce();
    expect(session.signOut).toHaveBeenCalledOnce();
  });

  it('refuses a call from any other frame and runs nothing', () => {
    session.signIn.mockClear();
    expect(() => handlers.get(IPC.signIn)!({ senderFrame: { url: 'https://evil.example/' } })).toThrow(/untrusted frame/);
    expect(() => handlers.get(IPC.signOut)!({ senderFrame: null })).toThrow(/untrusted frame/);
    expect(session.signIn).not.toHaveBeenCalled();
  });

  it('passes the pdf switch through and refuses one that is not a boolean', async () => {
    await handlers.get(IPC.exportReport)!(app, { repo: 'acme/shop', includeSbom: false, pdf: true });
    expect(ledger.exportReport).toHaveBeenLastCalledWith({ repo: 'acme/shop', includeSbom: false, pdf: true });
    await expect((handlers.get(IPC.exportReport) as never as (e: unknown, a: unknown) => Promise<unknown>)(app, { repo: 'acme/shop', includeSbom: false, pdf: 'yes' })).rejects.toThrow(/Invalid/);
    ledger.exportReport.mockClear();
  });
  it('checks what the renderer sends to the exports before running them', async () => {
    await handlers.get(IPC.exportSbom)!(app, 'acme/shop');
    expect(ledger.exportSbom).toHaveBeenCalledWith('acme/shop');
    for (const bad of [undefined, '', 42, { repo: 'x' }, 'x'.repeat(300)]) await expect((handlers.get(IPC.exportSbom) as never as (e: unknown, a: unknown) => Promise<unknown>)(app, bad)).rejects.toThrow(/Invalid/);
    await handlers.get(IPC.exportReport)!(app, { repo: 'acme/shop', includeSbom: true, extra: 'ignored' });
    expect(ledger.exportReport).toHaveBeenCalledWith({ repo: 'acme/shop', includeSbom: true });
    for (const bad of [null, {}, { repo: 'a' }, { repo: 'a', includeSbom: 'yes' }, { repo: 5, includeSbom: true }]) await expect((handlers.get(IPC.exportReport) as never as (e: unknown, a: unknown) => Promise<unknown>)(app, bad)).rejects.toThrow(/Invalid/);
    expect(ledger.exportReport).toHaveBeenCalledOnce();
  });

  it('checks a finding decision before it runs (IDEA-1492)', async () => {
    const setFindingState = vi.fn(async () => ({ ok: true, changed: true }));
    const h2 = new Map<string, (event: unknown, ...a: unknown[]) => unknown>();
    registerIpc({ handle: (c, l) => void h2.set(c, l as never) }, { session: session as never, ledger: { ...ledger, setFindingState } as never, isTrusted: (url) => url === 'file:///app/index.html' });
    const call = (arg: unknown) => h2.get(IPC.setFindingState)!(app, arg) as Promise<unknown>;
    const ok = { repo: 'acme/shop', changeId: 'pr-acme/shop#7', path: 'a.ts', state: 'accepted', note: 'LEGAL-42' };
    await call({ ...ok, extra: 'ignored' });
    expect(setFindingState).toHaveBeenCalledWith(ok);
    await call({ ...ok, state: 'open', note: '' });
    for (const bad of [null, {}, { ...ok, state: 'done' }, { ...ok, repo: '' }, { ...ok, path: 5 }, { ...ok, note: 'x'.repeat(501) }, { ...ok, note: undefined }, { ...ok, changeId: 'x'.repeat(301) }]) await expect(call(bad)).rejects.toThrow(/Invalid/);
    expect(setFindingState).toHaveBeenCalledTimes(2);
    expect(() => h2.get(IPC.setFindingState)!({ senderFrame: { url: 'https://evil.example/' } }, ok)).toThrow(/untrusted frame/);
  });

  it('refuses the export calls from any other frame', () => {
    expect(() => handlers.get(IPC.exportReport)!({ senderFrame: { url: 'https://evil.example/' } })).toThrow(/untrusted frame/);
    expect(() => handlers.get(IPC.dataLoad)!({ senderFrame: null })).toThrow(/untrusted frame/);
  });
});
