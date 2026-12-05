import { IPC } from '../shared/ipc';
import type { AccountSession } from './session';

/** Minimal shape of Electron's ipcMain + event (injected for tests). */
export interface IpcMainLike {
  handle(channel: string, listener: (event: { senderFrame?: { url: string } | null }, ...args: unknown[]) => unknown): void;
}

/**
 * Registers every IPC handler. Each call is checked to come from the app's own renderer (`isTrusted(url)`),
 * because the renderer is treated as untrusted.
 */
export function registerIpc(ipc: IpcMainLike, deps: { session: AccountSession; isTrusted: (url: string) => boolean }): void {
  const guard =
    <R>(fn: () => Promise<R>) =>
    (event: { senderFrame?: { url: string } | null }) => {
      const url = event.senderFrame?.url ?? '';
      if (!deps.isTrusted(url)) throw new Error(`IPC refused from untrusted frame: ${url || 'unknown'}`);
      return fn();
    };
  ipc.handle(IPC.authStatus, guard(() => deps.session.status()));
  ipc.handle(IPC.signIn, guard(() => deps.session.signIn()));
  ipc.handle(IPC.signOut, guard(() => deps.session.signOut()));
}
