import type { LedgerEntitlementsInfo } from '@ingot-ledger/core';
import type { ExportResult, LoadResult } from '../shared/ipc';
import { runExportReport, runExportSbom, type Dialogs, type ReportSigner } from './exports';
import type { LedgerHandlers } from './ipc';
import type { LedgerApi } from './ledger-api';

/** "dana@acme.com" is shown as "acme.com"; anything else as "Your account". */
export const orgLabel = (account: string | undefined): string => {
  const domain = account?.split('@')[1]?.trim();
  return domain ? domain : 'Your account';
};

export interface LedgerMainDeps {
  api: LedgerApi;
  /** The signed-in account's label (the email), if any. */
  account: () => Promise<string | undefined>;
  dialogs: Dialogs;
  signer: ReportSigner;
  now?: () => number;
  /** Shows a file in Finder / File Explorer (Electron's `shell.showItemInFolder`). */
  reveal?: (path: string) => void;
}

/**
 * What the IPC calls run. It remembers what the last load found: an export is allowed only when the screens show real records,
 * so the sample can never be exported as if it were the account's data.
 */
export function createLedgerHandlers(deps: LedgerMainDeps): LedgerHandlers {
  const now = deps.now ?? Date.now;
  let last: LoadResult['source'] = 'sample';
  let plan: LedgerEntitlementsInfo | undefined;
  // The files of the last successful export, and only those, can be shown: the renderer never names a path.
  let exported: string[] = [];
  const remember = async (run: Promise<ExportResult>): Promise<ExportResult> => {
    exported = [];
    const result = await run;
    if (result.ok) exported = [...result.files];
    return result;
  };
  const common = () => ({ dialogs: deps.dialogs, api: deps.api, signer: deps.signer, now, isSample: () => last === 'sample', entitlements: () => plan });
  return {
    async load() {
      const result = await deps.api.load({ org: orgLabel(await deps.account()), now: now(), signedBy: deps.signer.kind === 'own_key' ? 'your own key' : 'the Ingot account service' });
      last = result.source;
      plan = result.data.entitlements;
      return result;
    },
    exportSbom: (repo): Promise<ExportResult> => remember(runExportSbom(repo, common())),
    exportReport: (request): Promise<ExportResult> => remember(runExportReport(request, common())),
    async setFindingState(decision) {
      // Only on real data: the sample has no findings of the account to decide on.
      if (last === 'sample') return { ok: false, reason: 'sample' };
      return deps.api.setFindingState(decision);
    },
    async showExported() {
      const file = exported[exported.length - 1];
      if (!file || !deps.reveal) return false;
      deps.reveal(file);
      return true;
    },
  };
}
