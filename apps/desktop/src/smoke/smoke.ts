import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fromIngotReview, type LedgerDraft } from '@ingot-ledger/core';
import { verifyChain, verifyReport, type ChainRecord, type SignedReport } from '@ingot-ledger/core/report';
import { runExportReport, serverSigner } from '../main/exports';
import { LedgerApi } from '../main/ledger-api';

/**
 * End-to-end smoke test of the Ledger: capture, records, sign, PDF, against a server (a real local ingot-server, or the stand-in in fake-server.ts)
 * and the app code that reads it (LedgerApi, the export). The token is only sent as a Bearer header and is never printed.
 */
export interface SmokeOptions {
  baseUrl: string;
  token: string;
  /** A repo name that is only for this run; records are append-only, so each run uses its own. */
  repo?: string;
  fetch?: typeof fetch;
  log?: (line: string) => void;
}

export interface SmokeStep {
  name: string;
  ok: boolean;
  detail: string;
  /** Skipped steps (a tool that is not installed) do not fail the run. */
  skipped?: boolean;
}

const has = (tool: string): boolean => spawnSync(tool, ['--version'], { stdio: 'ignore' }).error === undefined;

export async function runSmoke(opts: SmokeOptions): Promise<SmokeStep[]> {
  const steps: SmokeStep[] = [];
  const say = opts.log ?? (() => undefined);
  const step = async (name: string, work: () => Promise<string | { skipped: string }>): Promise<boolean> => {
    try {
      const out = await work();
      const s: SmokeStep = typeof out === 'string' ? { name, ok: true, detail: out } : { name, ok: true, detail: out.skipped, skipped: true };
      steps.push(s);
      say(`${s.skipped ? 'SKIP' : 'ok  '} ${name}: ${s.detail}`);
      return true;
    } catch (e) {
      const message = (e instanceof Error ? e.message : String(e)).replaceAll(opts.token, '***');
      steps.push({ name, ok: false, detail: message });
      say(`FAIL ${name}: ${message}`);
      return false;
    }
  };

  const base = opts.baseUrl.replace(/\/+$/, '');
  const f = opts.fetch ?? fetch;
  const repo = opts.repo ?? `smoke/run-${Date.now().toString(36)}`;
  const api = new LedgerApi({ baseUrl: base, token: async () => opts.token, fetch: f });
  const dir = await mkdtemp(join(tmpdir(), 'ledger-smoke-'));
  let records: ChainRecord[] = [];
  let signed: SignedReport | undefined;
  let pdfPath = '';

  try {
    if (!(await step('plan', async () => {
      const e = await api.entitlements();
      if (!e) throw new Error('The server did not say what the plan includes.');
      for (const need of ['record', 'signedReport', 'pdf'] as const) if (!e[need]) throw new Error(`The ${e.label} plan does not include ${need}; use an account on Gold or higher.`);
      return `${e.label} (${e.tier})`;
    }))) return steps;

    await step('capture', async () => {
      const drafts: LedgerDraft[] = [
        await fromIngotReview({ repo, prNumber: 1, prUrl: `https://github.com/${repo}/pull/1`, agent: 'Ingot Review', model: 'smoke-model', prompt: 'smoke prompt one', reviewer: 'smoke-reviewer', approver: 'smoke-approver', commit: 'a'.repeat(40) }),
        await fromIngotReview({ repo, prNumber: 2, prUrl: `https://github.com/${repo}/pull/2`, agent: 'Ingot Review', model: 'smoke-model', prompt: 'smoke prompt two', reviewer: 'smoke-reviewer', approver: 'smoke-approver', commit: 'b'.repeat(40) }),
        // A person-made change: recorded as not AI-made, so it does not count as an AI change.
        await fromIngotReview({ repo, prNumber: 3, prUrl: `https://github.com/${repo}/pull/3`, agent: 'none', model: 'none', prompt: 'smoke prompt three', reviewer: 'smoke-reviewer', approver: 'smoke-approver', commit: 'c'.repeat(40), aiMade: false }),
      ];
      for (const d of drafts) {
        const res = await f(`${base}/v1/ledger/records`, { method: 'POST', headers: { authorization: `Bearer ${opts.token}`, 'content-type': 'application/json' }, body: JSON.stringify(d), signal: AbortSignal.timeout(15_000) });
        if (res.status !== 201) throw new Error(`POST /v1/ledger/records answered ${res.status} for ${d.changeId}.`);
      }
      return `${drafts.length} records posted to ${repo}`;
    });

    await step('records', async () => {
      const names = await api.repos();
      if (!names.includes(repo)) throw new Error(`${repo} is not in the repo list.`);
      records = await api.records(repo);
      if (records.length < 3) throw new Error(`Expected 3 records, read ${records.length}.`);
      const check = verifyChain(records);
      if (!check.ok) throw new Error(`The chain is broken at record ${check.brokenAt}.`);
      return `${records.length} records, chain verified here (not trusting the server)`;
    });

    await step('screens', async () => {
      const loaded = await api.load({ org: 'smoke', now: Date.now() });
      if (loaded.source !== 'server') throw new Error(`The app would show the sample (${loaded.reason}).`);
      const mine = loaded.data.changes.filter((c) => c.repo === repo);
      return `the app shows ${mine.length} AI changes from the server for ${repo} (person-made ones are left out)`;
    });

    await step('sign and pdf', async () => {
      const entitlements = await api.entitlements();
      const res = await runExportReport(
        { repo, includeSbom: false, pdf: true },
        { dialogs: { pickLockfiles: async () => undefined, pickFolder: async () => dir }, api, signer: serverSigner(api), now: Date.now, isSample: () => false, entitlements: () => entitlements },
      );
      if (!res.ok) throw new Error(res.message ?? res.reason);
      const json = res.files.find((p) => p.endsWith('.json'));
      pdfPath = res.files.find((p) => p.endsWith('.pdf')) ?? '';
      if (!json || !pdfPath) throw new Error('The report or the PDF was not written.');
      signed = JSON.parse(await readFile(json, 'utf8')) as SignedReport;
      return `${(await readdir(dir)).length} files written`;
    });

    await step('verify signature', async () => {
      if (!signed) throw new Error('No signed report to check.');
      const v = verifyReport(signed, { records });
      if (!v.ok) throw new Error(`The signed report does not verify: ${v.problems.join(', ')}.`);
      if (signed.body.signedWith !== 'ingot_server') throw new Error('The report was not signed by the Ingot server.');
      const key = await f(`${base}/v1/ledger/signing-key`, { signal: AbortSignal.timeout(15_000) });
      if (!key.ok) throw new Error(`GET /v1/ledger/signing-key answered ${key.status}.`);
      const published = (await key.json()) as { keyId?: string };
      if (published.keyId !== signed.keyId) throw new Error('The published signing key is not the key that signed the report.');
      const tampered = structuredClone(signed);
      tampered.body.counts.changes += 1;
      if (verifyReport(tampered, { records }).ok) throw new Error('A changed report still verified.');
      return `key ${signed.keyId} matches the published key; a changed report is rejected`;
    });

    await step('pdf file', async () => {
      const bytes = await readFile(pdfPath);
      if (bytes.subarray(0, 5).toString('latin1') !== '%PDF-') throw new Error('The PDF does not start with %PDF-.');
      const notes: string[] = [`${bytes.length} bytes`];
      if (!has('qpdf') && !has('pdftotext')) return { skipped: `${notes[0]}; qpdf and pdftotext not installed, header checked only` };
      if (has('qpdf')) {
        const q = spawnSync('qpdf', ['--check', pdfPath], { encoding: 'utf8' });
        if (q.status !== 0 && q.status !== 3) throw new Error('qpdf found the PDF damaged.');
        notes.push('qpdf ok');
      }
      if (has('pdftotext')) {
        const t = spawnSync('pdftotext', [pdfPath, '-'], { encoding: 'utf8' });
        if (t.status !== 0 || !t.stdout.includes(repo)) throw new Error('The PDF text does not name the repository.');
        notes.push('text names the repo');
      }
      return notes.join(', ');
    });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
  return steps;
}

export const smokeOk = (steps: readonly SmokeStep[]): boolean => steps.length > 0 && steps.every((s) => s.ok);
