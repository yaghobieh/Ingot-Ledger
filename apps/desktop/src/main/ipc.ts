import { IPC, type ExportReportRequest, type ExportResult, type LoadResult } from '../shared/ipc';
import type { AccountSession } from './session';

/** Minimal shape of Electron's ipcMain + event (injected for tests). */
export interface IpcMainLike {
  handle(channel: string, listener: (event: { senderFrame?: { url: string } | null }, ...args: unknown[]) => unknown): void;
}

/**
 * Registers every IPC handler. Each call is checked to come from the app's own renderer (`isTrusted(url)`),
 * because the renderer is treated as untrusted.
 */
export interface LedgerHandlers {
  load(): Promise<LoadResult>;
  exportSbom(repo: string): Promise<ExportResult>;
  exportReport(request: ExportReportRequest): Promise<ExportResult>;
  showExported(): Promise<boolean>;
}

export function registerIpc(ipc: IpcMainLike, deps: { session: AccountSession; ledger: LedgerHandlers; isTrusted: (url: string) => boolean }): void {
  const guard =
    <R>(fn: (...args: unknown[]) => Promise<R>) =>
    (event: { senderFrame?: { url: string } | null }, ...args: unknown[]) => {
      const url = event.senderFrame?.url ?? '';
      if (!deps.isTrusted(url)) throw new Error(`IPC refused from untrusted frame: ${url || 'unknown'}`);
      return fn(...args);
    };
  ipc.handle(IPC.authStatus, guard(() => deps.session.status()));
  ipc.handle(IPC.signIn, guard(() => deps.session.signIn()));
  ipc.handle(IPC.signOut, guard(() => deps.session.signOut()));
  ipc.handle(IPC.dataLoad, guard(() => deps.ledger.load()));
  // The renderer is untrusted: its arguments are checked here, not assumed.
  ipc.handle(IPC.exportSbom, guard((repo) => (typeof repo === 'string' && repo.length > 0 && repo.length < 300 ? deps.ledger.exportSbom(repo) : Promise.reject(new Error('Invalid repository.')))));
  ipc.handle(IPC.showExported, guard(() => deps.ledger.showExported()));
  ipc.handle(IPC.exportReport, guard((req) => {
    const r = req as Partial<ExportReportRequest> | null;
    if (!r || typeof r.repo !== 'string' || r.repo.length === 0 || r.repo.length >= 300 || typeof r.includeSbom !== 'boolean' || (r.pdf !== undefined && typeof r.pdf !== 'boolean')) return Promise.reject(new Error('Invalid export request.'));
    return deps.ledger.exportReport({ repo: r.repo, includeSbom: r.includeSbom, ...(r.pdf ? { pdf: true } : {}) });
  }));
}
