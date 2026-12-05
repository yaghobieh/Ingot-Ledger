import { contextBridge, ipcRenderer } from 'electron';
import type { LedgerBridge } from '../shared/ipc';

// Sandboxed preloads may only require 'electron', so the channel names are inlined here.
// Keep in sync with IPC in src/shared/ipc.ts (checked by test/ipc.test.ts).
export const PRELOAD_CHANNELS = {
  authStatus: 'auth:status',
  signIn: 'auth:sign-in',
  signOut: 'auth:sign-out',
  dataLoad: 'ledger:load',
  exportSbom: 'ledger:export-sbom',
  exportReport: 'ledger:export-report',
  showExported: 'ledger:show-exported',
  setFindingState: 'ledger:set-finding-state',
} as const;
export const PRELOAD_EVENTS = { authChanged: 'auth:changed' } as const;
const IPC = PRELOAD_CHANNELS;

// The only API the renderer gets: named calls, no raw ipcRenderer, no Node.
const bridge: LedgerBridge = {
  auth: {
    status: () => ipcRenderer.invoke(IPC.authStatus),
    signIn: () => ipcRenderer.invoke(IPC.signIn),
    signOut: () => ipcRenderer.invoke(IPC.signOut),
    onChange: (listener) => {
      const handler = (_event: unknown, state: Parameters<typeof listener>[0]) => listener(state);
      ipcRenderer.on(PRELOAD_EVENTS.authChanged, handler);
      return () => ipcRenderer.removeListener(PRELOAD_EVENTS.authChanged, handler);
    },
  },
  data: {
    load: () => ipcRenderer.invoke(IPC.dataLoad),
    exportSbom: (repo) => ipcRenderer.invoke(IPC.exportSbom, repo),
    exportReport: (request) => ipcRenderer.invoke(IPC.exportReport, request),
    showExported: () => ipcRenderer.invoke(IPC.showExported),
    setFindingState: (decision) => ipcRenderer.invoke(IPC.setFindingState, decision),
  },
  platform: process.platform,
  version: process.env.npm_package_version ?? '1.0.0',
};

contextBridge.exposeInMainWorld('ledger', bridge);
