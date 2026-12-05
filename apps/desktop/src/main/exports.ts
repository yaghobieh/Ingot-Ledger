import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { open, readFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { buildLedgerData, exportSbom, licenseFindingsBlock, needsPlan, reportPdf, readLockfile, unlicensed, type LedgerEntitlementsInfo, type LedgerFeature, type SbomComponent, type ServerLicenseCheck, type SbomFormat } from '@ingot-ledger/core';
import { assembleSignedReport, fileDigest, reportBody, signReport, verifyChain, verifyReport, type ChainRecord, type ReportBody, type SignedReport } from '@ingot-ledger/core/report';
import type { ExportReportRequest, ExportResult } from '../shared/ipc';

/**
 * Who signs a report (IDEA-1447). By default the Ingot account service does, the way it handles sign-in: the key is on the server and its
 * public key is published, so nothing secret is on this computer. A customer with its own key (enterprise, off by default) signs here instead.
 */
export interface ReportSigner {
  kind: 'ingot_server' | 'own_key';
  /** The signed report for these records; throws a message the person can read. The report is checked again by the caller. */
  sign(repo: string, body: Omit<ReportBody, 'chain' | 'signedWith'>, records: readonly ChainRecord[]): Promise<SignedReport>;
}

export interface ServerSigning {
  sign(repo: string, body: ReportBody): Promise<{ bodyHash: string; alg: string; signature: string; publicKey: string; keyId: string }>;
}

const SIGN_REFUSED: Record<string, string> = {
  signing_not_configured: 'Report signing is not set up on the Ingot server yet. Nothing was signed.',
  chain_changed: 'New records arrived while the report was being made. Try again.',
  chain_broken: 'The server found the record chain broken. A report cannot be signed.',
  no_records: 'The server has no records for this repository.',
  invalid_report: 'The server did not accept the report.',
};

/** Signs through the Ingot account service. */
export function serverSigner(api: ServerSigning): ReportSigner {
  return {
    kind: 'ingot_server',
    async sign(repo, body, records) {
      let full = reportBody({ ...body, signedWith: 'ingot_server' }, records);
      let sig;
      try {
        try {
          sig = await api.sign(repo, full);
        } catch (e) {
          // A server from before IDEA-1499 refuses a body with the license findings block (it signs only what it knows). Sign the report
          // without the block rather than not at all; the caller says it was left out.
          if (!full.licenseFindings || (e as { code?: unknown }).code !== 'invalid_report') throw e;
          const { licenseFindings: _left, ...rest } = full;
          full = rest;
          sig = await api.sign(repo, full);
        }
      } catch (e) {
        const code = (e as { code?: unknown }).code;
        if (typeof code === 'string') throw new Error(SIGN_REFUSED[code] ?? `The Ingot server refused to sign (${code}).`);
        throw e;
      }
      return assembleSignedReport(full, sig);
    },
  };
}

/**
 * The enterprise "own key" option: a PEM file the customer provides (LEDGER_OWN_SIGNING_KEY_FILE). Read only, never created and never copied;
 * the private key is not logged. Not the OS key store.
 */
export function ownKeySigner(file: string): ReportSigner {
  return {
    kind: 'own_key',
    async sign(_repo, body, records) {
      if (!existsSync(file)) throw new Error('The signing key file set in LEDGER_OWN_SIGNING_KEY_FILE was not found.');
      return signReport({ ...body, signedWith: 'own_key' }, records, readFileSync(file, 'utf8'));
    },
  };
}

/** Own key only when the customer asked for it; otherwise the Ingot account service. */
export function chooseSigner(env: Record<string, string | undefined>, api: ServerSigning): ReportSigner {
  const file = env.LEDGER_OWN_SIGNING_KEY_FILE?.trim();
  return file ? ownKeySigner(file) : serverSigner(api);
}

export interface Dialogs {
  /** Lock files for the SBOM; undefined when the person cancels. */
  pickLockfiles(): Promise<string[] | undefined>;
  /** The folder the files go to; undefined when the person cancels. */
  pickFolder(): Promise<string | undefined>;
}

export interface RecordSource {
  records(repo: string): Promise<ChainRecord[]>;
  /** The license checks of a repo's changes; undefined when there are none to give (the report then says null, not 0). */
  licenseChecks?(repo: string): Promise<ServerLicenseCheck[] | undefined>;
}

export interface ExportDeps {
  dialogs: Dialogs;
  api: RecordSource;
  signer: ReportSigner;
  now: () => number;
  /** True when the screens show the sample: nothing real to export. */
  isSample: () => boolean;
  /** What the plan includes, from the last load; undefined when unknown (nothing is limited then). The server enforces it too. */
  entitlements?: () => LedgerEntitlementsInfo | undefined;
}

const LABEL_OF: Partial<Record<LedgerFeature, string>> = { sbom: 'The SBOM', pdf: 'The PDF', signedReport: 'Signed reports' };

/** The refusal for a feature the plan lacks, or undefined. */
function planRefusal(deps: ExportDeps, features: LedgerFeature[]): ExportResult | undefined {
  const e = deps.entitlements?.();
  for (const f of features) {
    const note = needsPlan(e, f);
    if (note) return { ok: false, reason: 'plan', message: `${f === 'ownKey' ? 'Your own signing key is an Enterprise option.' : `${LABEL_OF[f] ?? 'This'} is not in your plan. ${note}`}` };
  }
  return undefined;
}

const slug = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'ledger';
const err = (message: string): ExportResult => ({ ok: false, reason: 'error', message });

/** Writes a new file; never overwrites an existing one (a numbered name is used instead). Returns the path written. */
async function writeNew(dir: string, name: string, text: string | Uint8Array): Promise<string> {
  const dot = name.lastIndexOf('.');
  const stem = dot > 0 ? name.slice(0, dot) : name;
  const ext = dot > 0 ? name.slice(dot) : '';
  for (let n = 0; n < 100; n++) {
    const path = join(dir, n === 0 ? name : `${stem}-${n + 1}${ext}`);
    try {
      const handle = await open(path, 'wx');
      try {
        await handle.writeFile(text);
      } finally {
        await handle.close();
      }
      return path;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e;
    }
  }
  throw new Error(`Too many files named ${name} in ${dir}.`);
}

async function components(paths: readonly string[]): Promise<SbomComponent[]> {
  const out: SbomComponent[] = [];
  for (const p of paths) out.push(...readLockfile(basename(p), await readFile(p, 'utf8')));
  return out;
}

const SBOM_FILES: { format: SbomFormat; suffix: string }[] = [
  { format: 'cyclonedx', suffix: 'sbom.cdx.json' },
  { format: 'spdx', suffix: 'sbom.spdx.json' },
];

async function sbomFiles(repo: string, release: string, comps: SbomComponent[], deps: ExportDeps): Promise<{ name: string; text: string }[]> {
  const input = { repo, release, createdAt: new Date(deps.now()).toISOString(), id: randomUUID(), components: comps };
  return SBOM_FILES.map((f) => ({ name: `${slug(repo)}-${f.suffix}`, text: exportSbom(f.format, input) }));
}

/** Download the SBOM (CycloneDX and SPDX) for the packages of the chosen lock files. */
export async function runExportSbom(repo: string, deps: ExportDeps): Promise<ExportResult> {
  if (deps.isSample()) return { ok: false, reason: 'sample', message: 'Sign in with an account that has Ledger turned on to export real data.' };
  const refused = planRefusal(deps, ['sbom']);
  if (refused) return refused;
  try {
    const locks = await deps.dialogs.pickLockfiles();
    if (!locks?.length) return { ok: false, reason: 'cancelled' };
    const comps = await components(locks);
    const dir = await deps.dialogs.pickFolder();
    if (!dir) return { ok: false, reason: 'cancelled' };
    const files: string[] = [];
    for (const f of await sbomFiles(repo, 'unreleased', comps, deps)) files.push(await writeNew(dir, f.name, f.text));
    return { ok: true, files };
  } catch (e) {
    return err(e instanceof Error ? e.message : 'The SBOM could not be written.');
  }
}

/**
 * Download the signed report of one repo: the records are read, the whole hash chain is checked (a broken chain is never signed), the report
 * is signed (by the Ingot account service, or the customer own key) and checked again before it is written. With `includeSbom` the SBOM files go next to it and the report holds their SHA-256.
 */
export async function runExportReport(req: ExportReportRequest, deps: ExportDeps): Promise<ExportResult> {
  if (deps.isSample()) return { ok: false, reason: 'sample', message: 'Sign in with an account that has Ledger turned on to export real data.' };
  const refused = planRefusal(deps, ['signedReport', ...(req.pdf ? (['pdf'] as const) : []), ...(req.includeSbom ? (['sbom'] as const) : []), ...(deps.signer.kind === 'own_key' ? (['ownKey'] as const) : [])]);
  if (refused) return refused;
  try {
    const records = await deps.api.records(req.repo);
    if (records.length === 0) return { ok: false, reason: 'no_records', message: `${req.repo} has no records yet.` };
    const check = verifyChain(records);
    if (!check.ok) return { ok: false, reason: 'chain_broken', message: `The record chain of ${req.repo} is broken at record ${check.brokenAt}. A report cannot be signed.` };

    let comps: SbomComponent[] = [];
    if (req.includeSbom) {
      const locks = await deps.dialogs.pickLockfiles();
      if (!locks?.length) return { ok: false, reason: 'cancelled' };
      comps = await components(locks);
    }
    const dir = await deps.dialogs.pickFolder();
    if (!dir) return { ok: false, reason: 'cancelled' };

    const sboms = req.includeSbom ? await sbomFiles(req.repo, 'unreleased', comps, deps) : [];
    const licenseChecks = await deps.api.licenseChecks?.(req.repo).catch(() => undefined);
    const view = buildLedgerData({ org: '', now: deps.now(), repos: [{ repo: req.repo, records, chainOk: true, ...(licenseChecks ? { licenseChecks } : {}) }] });
    const block = licenseFindingsBlock(view);
    const day = (t: number) => new Date(t).toISOString().slice(0, 10);
    const signed = await deps.signer.sign(
      req.repo,
      {
        version: 1,
        repo: req.repo,
        release: 'unreleased',
        period: view.report.period,
        createdAt: new Date(deps.now()).toISOString(),
        // A flag count only when the license check ran over every change: null says "not checked", never "0 flags" for changes nobody checked.
        counts: { changes: view.changes.length, reviewed: view.changes.filter((c) => c.reviewed).length, openLicenseFlags: view.licenseChecked ? view.findings.filter((f) => f.state === 'open').length : null, components: new Set(comps.map((c) => `${c.name}@${c.version}`)).size, unlicensed: unlicensed(comps), ...(view.unmarkedReviews ? { unmarkedReviews: view.unmarkedReviews } : {}) },
        files: sboms.map((f) => fileDigest(f.name, f.text)),
        ...(block ? { licenseFindings: block } : {}),
      },
      records,
    );
    const verdict = verifyReport(signed, { records });
    if (!verdict.ok) return err(`The report did not verify after signing (${verdict.problems.join(', ')}). Nothing was written.`);

    const files: string[] = [];
    for (const f of sboms) files.push(await writeNew(dir, f.name, f.text));
    files.push(await writeNew(dir, `${slug(req.repo)}-report-${day(deps.now())}.json`, `${JSON.stringify(signed, null, 2)}\n`));
    // The PDF repeats the signed report for people; the JSON stays the thing that is verified, so the PDF is never written without it.
    if (req.pdf) files.push(await writeNew(dir, `${slug(req.repo)}-report-${day(deps.now())}.pdf`, reportPdf(signed, records)));
    return { ok: true, files, ...(block && !signed.body.licenseFindings ? { omitted: 'license_findings' as const } : {}) };
  } catch (e) {
    return err(e instanceof Error ? e.message : 'The report could not be written.');
  }
}
