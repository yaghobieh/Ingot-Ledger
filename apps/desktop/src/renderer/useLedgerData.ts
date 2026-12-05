import { useCallback, useEffect, useState } from 'react';
import { SAMPLE, type FindingState, type LedgerData, type LicenseFinding } from '@ingot-ledger/core';
import type { ExportKind, ExportStatus, FindingDecider, FindingOutcome } from '@ingot-ledger/ui';
import type { ExportReportRequest, ExportResult, FindingResult, LedgerBridge, LoadResult } from '../shared/ipc';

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
  /** Accept, mark rewritten or reopen a license finding; the list reloads when something changed. */
  decide: FindingDecider;
}

const REASON: Record<Extract<ExportResult, { ok: false }>['reason'], string> = {
  cancelled: '',
  sample: 'Downloads need real records. Sign in with an account that has Ledger turned on.',
  plan: 'This is not in your plan.',
  no_records: 'This repository has no records yet.',
  chain_broken: 'The record chain is broken, so no report was signed.',
  error: 'The files could not be written.',
};

/** What a refused decision says, in plain words (they are rows of the message table). */
export const FINDING_REASON: Record<Extract<FindingResult, { ok: false }>['reason'], string> = {
  plan: 'Your plan does not include changing findings.',
  forbidden: "Only a team owner or admin can change this on the team's record.",
  note_required: 'Say why it is accepted: a note is needed.',
  not_found: 'This finding is no longer there. Reload to see the current list.',
  signed_out: 'Sign in again to change this.',
  sample: 'Sign in with an account that has Ledger turned on to change findings.',
  error: 'The change was not saved. Try again.',
};

/** Sends one decision and says what came of it: the outcome for the screen, and whether the list must be read again. */
export async function decideFinding(bridge: LedgerBridge, f: LicenseFinding, state: FindingState, note: string): Promise<{ outcome: FindingOutcome; reloaded: boolean }> {
  if (!f.checkId) return { outcome: { ok: false, message: FINDING_REASON.error }, reloaded: false };
  try {
    const r = await bridge.data.setFindingState({ repo: f.repo, changeId: f.checkId, path: f.path, state, note });
    if (!r.ok) return { outcome: { ok: false, message: FINDING_REASON[r.reason] }, reloaded: false };
    return { outcome: { ok: true }, reloaded: r.changed };
  } catch {
    return { outcome: { ok: false, message: FINDING_REASON.error }, reloaded: false };
  }
}

/** The request for the signed report; the PDF button asks for the PDF next to it. */
export const reportRequest = (kind: ExportKind, repo: string, includeSbom: boolean): ExportReportRequest => ({ repo, includeSbom, ...(kind === 'pdf' ? { pdf: true } : {}) });

/** What a finished export says. Cancelling says nothing. */
export const exportMessage = (r: ExportResult): ExportStatus => {
  if (r.ok) return { busy: false, canReveal: r.files.length > 0, message: `${r.files.length === 1 ? `Saved ${r.files[0]}` : `Saved ${r.files.length} files: ${r.files.join(', ')}`}${r.omitted ? ' The license findings were left out: the Ingot server does not take them yet.' : ''}` };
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

  const decide = useCallback<FindingDecider>(
    async (f, state, note) => {
      const r = await decideFinding(bridge, f, state, note);
      if (r.reloaded) setAttempt((n) => n + 1);
      return r.outcome;
    },
    [bridge],
  );

  return { data: result.data, source: result.source, repo: current, setRepo, loading, reason: result.source === 'sample' ? result.reason : undefined, reload, exporting, runExport, reveal, decide };
}
