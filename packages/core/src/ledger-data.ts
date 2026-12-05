import type { ChangeStatus, FindingState, LedgerChange, LedgerData, LicenseFinding, LicenseFindingsBlock, ReportScope } from './model.js';

/**
 * Records of ingot-server (IDEA-1418) as the screens show them. Pure, so it also runs in the main process and in tests.
 * Honest by construction: a field the record does not hold is left empty, never filled with a guess. Records carry no code,
 * so they hold no license findings; those come from the license checks Ingot Review reports per change (IDEA-1472, IDEA-1473).
 */

/** The fields the screens use from a server record. */
export interface ServerRecord {
  seq: number;
  ts: string;
  repo: string;
  source: string;
  changeId: string;
  model?: unknown;
  modelRevision?: unknown;
  agent?: unknown;
  agentVersion?: unknown;
  promptHash?: unknown;
  contextFiles?: unknown;
  reviewer?: unknown;
  approver?: unknown;
  commit?: unknown;
  prUrl?: unknown;
  /** False: the change had no Ingot agent marker, so it is not counted as AI-made. Absent means true. */
  aiMade?: unknown;
  hash: string;
}

/** A license check of one change, as ingot-server answers `GET /v1/ledger/license-checks`. `findings: []` means checked and nothing found. */
export interface ServerLicenseCheck {
  changeId: string;
  checkedAt?: string;
  findings: readonly { path: string; license: string; match: number; source: string; state: string; decidedBy?: string; decidedAt?: string; note?: string }[];
}

const STATES: readonly string[] = ['open', 'accepted', 'rewritten'];

export interface RepoRecords {
  repo: string;
  records: readonly ServerRecord[];
  /** The license checks of the repo's changes, when the server gave them. Absent: nothing was checked. */
  licenseChecks?: readonly ServerLicenseCheck[];
  /** The hash chain of the repo checked out. */
  chainOk: boolean;
}

export const SOURCE_LABEL: Record<string, string> = {
  ide_review_tray: 'Review tray',
  zaprex: 'Zaprex',
  ingot_review: 'Ingot Review',
  audit_import: 'Audit import',
};

const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const DAY = 86_400_000;
const slug = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

/** "pr-acme/shop#412" becomes "Pull request #412", "zaprex-r42" becomes "Zaprex run r42"; any other id is shown as it is. */
export function changeTitle(changeId: string): string {
  const pr = /^pr-.*#(\d+)$/.exec(changeId);
  if (pr?.[1]) return `Pull request #${pr[1]}`;
  if (changeId.startsWith('zaprex-')) return `Zaprex run ${changeId.slice('zaprex-'.length)}`;
  if (changeId.startsWith('audit-')) return `Imported audit entry ${changeId.slice('audit-'.length)}`;
  return changeId;
}

const clock = (ts: string): string => {
  const d = new Date(ts);
  return Number.isNaN(d.getTime()) ? ts : `${d.toISOString().slice(5, 10)} ${d.toISOString().slice(11, 16)}`;
};

function toChange(repo: string, all: readonly ServerRecord[], now: number, check: ServerLicenseCheck | undefined): LedgerChange {
  const last = all[all.length - 1]!;
  const reviewer = str(last.reviewer);
  const approver = str(last.approver);
  const model = str(last.model);
  const agent = [str(last.agent), str(last.agentVersion) && str(last.agentVersion) !== 'audit-import' ? str(last.agentVersion) : ''].filter(Boolean).join(' ');
  const prUrl = str(last.prUrl);
  const pr = /\/pull\/(\d+)/.exec(prUrl)?.[1];
  const commit = str(last.commit);
  // An open license finding comes first: it blocks the release whatever the review says.
  const status: ChangeStatus = check?.findings.some((f) => f.state === 'open') ? 'license_match' : approver === '' ? 'awaiting_review' : 'sealed';
  const imported = last.source === 'audit_import';
  const approvals: LedgerChange['approvals'] = [];
  if (reviewer) approvals.push({ label: 'Reviewed', who: reviewer });
  if (approver && approver !== reviewer) approvals.push({ label: 'Approved', who: approver });
  else if (approver) approvals[0] = { label: 'Reviewed and approved', who: approver };
  // A timestamp that cannot be read must not hide the change from every range (NaN is never within a range): it counts as today.
  const age = Math.floor((now - new Date(last.ts).getTime()) / DAY);
  const ageDays = Number.isFinite(age) ? Math.max(0, age) : 0;
  return {
    id: `${slug(repo)}-${last.seq}`,
    title: changeTitle(last.changeId),
    repo,
    ...(pr ? { pr: Number(pr) } : {}),
    ...(model ? { model } : {}),
    agent: agent || 'Unknown agent',
    source: SOURCE_LABEL[last.source] ?? last.source,
    status,
    ...(reviewer ? { askedBy: reviewer } : {}),
    // An imported entry has no prompt: its hash is of the audit entry, so it is not shown as a prompt hash.
    ...(!imported && str(last.promptHash) ? { promptHash: `sha256 ${str(last.promptHash).slice(0, 4)}…${str(last.promptHash).slice(-4)}` } : {}),
    filesUsed: Array.isArray(last.contextFiles) ? last.contextFiles.length : 0,
    reviewed: reviewer !== '',
    fullRecord: !imported && model !== '' && str(last.agent) !== '' && str(last.promptHash) !== '' && reviewer !== '' && approver !== '' && (commit !== '' || prUrl !== ''),
    approvals,
    ...(commit ? { commit: commit.slice(0, 7) } : {}),
    licenseCheck: !check ? 'Not checked' : check.findings.length === 0 ? 'Checked, no restrictive license declared' : check.findings.some((f) => f.state === 'open') ? 'Checked, findings open' : 'Checked, all findings handled',
    timeline: all.map((r) => ({ text: `Recorded from ${SOURCE_LABEL[r.source] ?? r.source}${str(r.approver) ? ', approved' : ''}`, at: clock(r.ts), ...(Number.isNaN(new Date(r.ts).getTime()) ? {} : { iso: r.ts }) })),
    ageDays,
  };
}

export interface BuildInput {
  org: string;
  repos: readonly RepoRecords[];
  /** Milliseconds since the epoch; passed in so the result is reproducible. */
  now: number;
  /** Who signs the report, shown on the Reports preview. */
  signedBy?: string;
  /** Components of the SBOM, when a lock file was read. */
  components?: number;
  release?: string;
}

/** The screens' data for the records of an account. One change per (repo, change id): later records of the same change are its timeline. Newest first. */
export function buildLedgerData(input: BuildInput): LedgerData {
  const changes: LedgerChange[] = [];
  const findings: LicenseFinding[] = [];
  let checked = 0;
  let unmarked = 0;
  for (const { repo, records, licenseChecks } of input.repos) {
    const byChange = new Map<string, ServerRecord[]>();
    for (const r of [...records].sort((a, b) => a.seq - b.seq)) byChange.set(r.changeId, [...(byChange.get(r.changeId) ?? []), r]);
    const checks = new Map((licenseChecks ?? []).map((c) => [c.changeId, c]));
    for (const group of byChange.values()) {
      // A change counts as AI-made unless every record of it says otherwise.
      if (group.every((r) => r.aiMade === false)) unmarked += 1;
      else {
        const check = checks.get(group[group.length - 1]!.changeId);
        const change = toChange(repo, group, input.now, check);
        changes.push(change);
        if (check) checked += 1;
        (check?.findings ?? []).forEach((f, i) => {
          findings.push({ id: `${change.id}-lic-${i}`, title: change.title, repo, path: f.path, changeId: change.id, ...(change.pr !== undefined ? { pr: change.pr } : {}), license: f.license, match: f.match, source: f.source, checkId: check!.changeId, state: STATES.includes(f.state) ? (f.state as FindingState) : 'open', ...(f.decidedBy ? { decidedBy: f.decidedBy } : {}), ...(f.decidedAt ? { decidedAt: f.decidedAt } : {}), ...(f.note ? { note: f.note } : {}) });
        });
      }
    }
  }
  changes.sort((a, b) => a.ageDays - b.ageDays || b.id.localeCompare(a.id));
  const day = (t: number): string => new Date(t).toISOString().slice(0, 10);
  const scope = (repo: string, list: readonly RepoRecords[]): ReportScope => {
    const withRecords = list.filter((r) => r.records.length > 0);
    const head = withRecords.length === 1 ? withRecords[0]!.records[withRecords[0]!.records.length - 1]!.hash : undefined;
    const times = withRecords.flatMap((r) => r.records.map((x) => new Date(x.ts).getTime())).filter((t) => !Number.isNaN(t));
    return {
      repo,
      release: input.release ?? 'unreleased',
      period: times.length ? `${day(Math.min(...times))} to ${day(Math.max(...times))}` : 'No records yet',
      signedBy: input.signedBy ?? 'not signed yet',
      // Nothing to point at with no record; several chains have no single head.
      integrity: head ? `${head.slice(0, 4)}…${head.slice(-4)}` : withRecords.length === 0 ? '—' : 'several chains',
      components: input.components ?? 0,
    };
  };
  return {
    org: input.org,
    repos: input.repos.map((r) => r.repo),
    reports: Object.fromEntries(input.repos.map((r) => [r.repo, scope(r.repo, [r])])),
    licenseChecked: changes.length > 0 && checked === changes.length,
    licenseCoverage: { checked, total: changes.length },
    chainOk: input.repos.every((r) => r.chainOk),
    ...(input.repos.some((r) => !r.chainOk) ? { brokenRepos: input.repos.filter((r) => !r.chainOk).map((r) => r.repo) } : {}),
    ...(unmarked > 0 ? { unmarkedReviews: unmarked } : {}),
    changes,
    findings,
    report: scope(input.repos.length === 0 ? '' : input.repos.length === 1 ? input.repos[0]!.repo : `${input.repos.length} repositories`, input.repos),
  };
}

/** The data for one repository: its changes and its own report scope. Data without per-repo reports (the sample) is returned as it is. */
export function viewFor(data: LedgerData, repo: string | undefined): LedgerData {
  const report = repo ? data.reports?.[repo] : undefined;
  if (!repo || !report) return data;
  const changes = data.changes.filter((c) => c.repo === repo);
  // The coverage of a repository is counted from its own changes, so one unchecked repo does not hide another's count.
  const coverage = data.licenseCoverage ? { checked: changes.filter((c) => c.licenseCheck !== 'Not checked').length, total: changes.length } : undefined;
  return { ...data, changes, findings: data.findings.filter((f) => f.repo === repo), ...(coverage ? { licenseCoverage: coverage, licenseChecked: coverage.total > 0 && coverage.checked === coverage.total } : {}), report };
}

/** Most findings listed in a signed report; the counts always cover all of them. The server accepts up to the same number. */
export const REPORT_FINDINGS_MAX = 200;

/**
 * The `licenseFindings` block of a report for the data of one repository, or undefined when no change was license-checked (a report must not
 * say anything about checks that did not run). Findings without the server's change id are left out: the block is checked against records.
 */
export function licenseFindingsBlock(data: LedgerData): LicenseFindingsBlock | undefined {
  const coverage = data.licenseCoverage;
  if (!coverage || coverage.checked === 0) return undefined;
  const all = data.findings.filter((f) => f.checkId !== undefined);
  const count = (state: FindingState): number => all.filter((f) => f.state === state).length;
  const items = all.slice(0, REPORT_FINDINGS_MAX).map((f) => ({ changeId: f.checkId!, path: f.path, license: f.license, state: f.state, ...(f.decidedBy ? { decidedBy: f.decidedBy } : {}), ...(f.decidedAt ? { decidedAt: f.decidedAt } : {}), ...(f.note ? { note: f.note } : {}) }));
  return { v: 1, checked: coverage.checked, total: coverage.total, open: count('open'), accepted: count('accepted'), rewritten: count('rewritten'), items, ...(all.length > items.length ? { truncated: true as const } : {}) };
}
