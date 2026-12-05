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
  registerIpc(ipc, { session: session as never, isTrusted: (url) => url === 'file:///app/index.html' });

  it('answers calls from the app window', async () => {
    for (const channel of Object.values(IPC)) await handlers.get(channel)!({ senderFrame: { url: 'file:///app/index.html' } });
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
});
