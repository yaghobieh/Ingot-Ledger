import { useCallback, useEffect, useState } from 'react';
import { SAMPLE, type LedgerData } from '@ingot-ledger/core';
import type { ExportKind, ExportStatus } from '@ingot-ledger/ui';
import type { ExportReportRequest, ExportResult, LedgerBridge, LoadResult } from '../shared/ipc';

export interface UseLedgerData {
  data: LedgerData;
  /** Where it comes from. `sample` until the account's records were read. */
  source: LoadResult['source'];
  repo: string | undefined;
  setRepo: (repo: string) => void;
  /** The first read is still running (or a retry is). */
  loading: boolean;
  /** Why the screens show the sample, when they do: set only for a signed-in account that could not be read. */
  reason: Extract<LoadResult, { source: 'sample' }>['reason'] | undefined;
  reload: () => void;
  exporting: ExportStatus;
  runExport: (kind: ExportKind, includeSbom: boolean) => void;
  /** Show the file just exported in Finder / File Explorer. */
  reveal: () => void;
}

const REASON: Record<Extract<ExportResult, { ok: false }>['reason'], string> = {
  cancelled: '',
  sample: 'Downloads need real records. Sign in with an account that has Ledger turned on.',
  plan: 'This is not in your plan.',
  no_records: 'This repository has no records yet.',
  chain_broken: 'The record chain is broken, so no report was signed.',
  error: 'The files could not be written.',
};

/** The request for the signed report; the PDF button asks for the PDF next to it. */
export const reportRequest = (kind: ExportKind, repo: string, includeSbom: boolean): ExportReportRequest => ({ repo, includeSbom, ...(kind === 'pdf' ? { pdf: true } : {}) });

/** What a finished export says. Cancelling says nothing. */
export const exportMessage = (r: ExportResult): ExportStatus => {
  if (r.ok) return { busy: false, canReveal: r.files.length > 0, message: r.files.length === 1 ? `Saved ${r.files[0]}` : `Saved ${r.files.length} files: ${r.files.join(', ')}` };
  if (r.reason === 'cancelled') return { busy: false };
  return { busy: false, error: true, message: r.message ?? REASON[r.reason] };
};

/**
 * The data on screen. The sample first, then the records of the account when the server has Ledger turned on for it
 * (the main process falls back to the sample on a 404 and says why). Reloads when the sign-in changes.
 */
export function useLedgerData(bridge: LedgerBridge, signedInAs: string | undefined): UseLedgerData {
  const [result, setResult] = useState<LoadResult>({ source: 'sample', data: SAMPLE, reason: 'signed_out' });
  const [repo, setRepo] = useState<string | undefined>();
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const [exporting, setExporting] = useState<ExportStatus>({ busy: false });

  useEffect(() => {
    let live = true;
    setLoading(true);
    bridge.data.load().then(
      (r) => live && setResult(r),
      () => live && setResult({ source: 'sample', data: SAMPLE, reason: 'error' }),
    ).finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
  }, [bridge, signedInAs, attempt]);
  const reload = useCallback(() => setAttempt((n) => n + 1), []);

  const repos = result.data.repos ?? [];
  const current = repo && repos.includes(repo) ? repo : repos[0];

  const runExport = useCallback(
    (kind: ExportKind, includeSbom: boolean) => {
      if (!current) return;
      setExporting({ busy: true });
      const done = (r: ExportResult) => setExporting(exportMessage(r));
      const failed = () => setExporting({ busy: false, error: true, message: REASON.error });
      (kind === 'sbom' ? bridge.data.exportSbom(current) : bridge.data.exportReport(reportRequest(kind, current, includeSbom))).then(done, failed);
    },
    [bridge, current],
  );

  const reveal = useCallback(() => void bridge.data.showExported().catch(() => undefined), [bridge]);

  return { data: result.data, source: result.source, repo: current, setRepo, loading, reason: result.source === 'sample' ? result.reason : undefined, reload, exporting, runExport, reveal };
}
