import { contextBridge } from 'electron';
import type { LedgerBridge } from '../shared/ipc';

// The only API the renderer gets: named calls, no raw ipcRenderer, no Node.
const bridge: LedgerBridge = {
  platform: process.platform,
  version: process.env.npm_package_version ?? '1.0.0',
};

contextBridge.exposeInMainWorld('ledger', bridge);
