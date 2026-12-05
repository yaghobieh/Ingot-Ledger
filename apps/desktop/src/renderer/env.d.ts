import type { LedgerBridge } from '../shared/ipc';

declare global {
  interface Window {
    ledger: LedgerBridge;
  }
}
