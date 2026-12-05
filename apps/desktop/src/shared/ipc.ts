import type { LedgerData } from '@ingot-ledger/core';

/** IPC contract between the renderer (via preload) and the main process. */
export const IPC = {
  authStatus: 'auth:status',
  signIn: 'auth:sign-in',
  signOut: 'auth:sign-out',
  dataLoad: 'ledger:load',
  exportSbom: 'ledger:export-sbom',
  exportReport: 'ledger:export-report',
  showExported: 'ledger:show-exported',
} as const;

/** Pushed from the main process to the renderer (not request/response). */
export const EVENTS = { authChanged: 'auth:changed' } as const;

export interface AuthState {
  signedIn: boolean;
  account?: string;
}

/** Where the data on screen comes from. `sample` always carries the reason, so the app can say why. */
export type LoadResult =
  | { source: 'server'; data: LedgerData }
  | { source: 'sample'; data: LedgerData; reason: 'signed_out' | 'flag_off' | 'plan' | 'unreachable' | 'error' };

export type ExportResult =
  | { ok: true; files: string[] }
  | { ok: false; reason: 'cancelled' | 'sample' | 'plan' | 'no_records' | 'chain_broken' | 'error'; message?: string };

export interface ExportReportRequest {
  repo: string;
  /** Ask for lock files and put the SBOM in the report. */
  includeSbom: boolean;
  /** Also write a PDF of the signed report next to the signed JSON. */
  pdf?: boolean;
}

/** What the preload exposes as `window.ledger`. */
export interface LedgerBridge {
  auth: {
    status(): Promise<AuthState>;
    signIn(): Promise<AuthState>;
    signOut(): Promise<AuthState>;
    /** The sign-in changed in another Ingot app (shared Ingot account). Returns the unsubscribe function. */
    onChange(listener: (state: AuthState) => void): () => void;
  };
  data: {
    load(): Promise<LoadResult>;
    exportSbom(repo: string): Promise<ExportResult>;
    exportReport(request: ExportReportRequest): Promise<ExportResult>;
    /** Shows the file just exported in Finder / File Explorer. Takes no path: the main process remembers what it wrote, so the renderer cannot ask for any other file. False when nothing was exported. */
    showExported(): Promise<boolean>;
  };
  platform: string;
  version: string;
}
