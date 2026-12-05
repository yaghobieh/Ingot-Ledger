/** IPC contract between the renderer (via preload) and the main process. */
export const IPC = {
  appInfo: 'app:info',
} as const;

/** What the preload exposes as `window.ledger`. */
export interface LedgerBridge {
  platform: string;
  version: string;
}
