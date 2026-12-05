/**
 * Capture points of Ledger (IDEA-1420): how an AI-made change becomes a ledger record.
 *
 * Each source (the IDE review tray, Zaprex, Ingot Review, an import of the existing audit log) builds a `LedgerDraft` with one adapter
 * below. The draft has the shape ingot-server accepts at `POST /v1/ledger/records` (IDEA-1418) and is checked here with the same rules,
 * so a bad draft fails on the caller's side with a clear code. Pure and browser-safe: hashing uses Web Crypto, the network is injected.
 * The prompt text is hashed on the caller's side and never leaves it.
 */

export const CAPTURE_SOURCES = ['ide_review_tray', 'zaprex', 'ingot_review', 'audit_import'] as const;
export type CaptureSource = (typeof CAPTURE_SOURCES)[number];

export interface CapturePoint {
  source: CaptureSource;
  label: string;
  /** What produces the record. */
  from: string;
  /** Who holds the code that calls it. The contract is here; the call site lives in that product. */
  owner: string;
}

export const CAPTURE_POINTS: readonly CapturePoint[] = [
  { source: 'ide_review_tray', label: 'The review tray', from: 'A change the person accepts in Ingot IDE.', owner: 'Ingot IDE' },
  { source: 'zaprex', label: 'Zaprex runs', from: 'A mission or fix made by Zaprex.', owner: 'Zaprex' },
  { source: 'ingot_review', label: 'Ingot Review', from: 'A pull request review and approval.', owner: 'Ingot Review' },
  { source: 'audit_import', label: 'Existing audit logs', from: 'Entries the team already records in Ingot.', owner: 'ingot-server' },
];

export interface DraftEdit {
  path: string;
  added: number;
  removed: number;
}

/** What a capture call sends. The same fields as `LedgerDraft` of ingot-server. */
export interface LedgerDraft {
  repo: string;
  source: CaptureSource;
  changeId: string;
  model: string;
  modelRevision: string;
  agent: string;
  agentVersion: string;
  promptHash: string;
  contextFiles: string[];
  edits: DraftEdit[];
  reviewer: string;
  approver: string;
  commit: string;
  prUrl: string;
  /** False when the change carries no Ingot agent marker: the record then says a person made it. Absent means true. */
  aiMade?: boolean;
}

const FIELD_MAX = 300;
const LIST_MAX = 500;
const REPO = /^[A-Za-z0-9._-]{1,100}\/[A-Za-z0-9._-]{1,100}$/;
const SHA256 = /^[0-9a-f]{64}$/;
const COMMIT = /^[0-9a-f]{7,64}$/;

export type DraftProblem =
  | 'invalid_repo' | 'invalid_source' | 'invalid_prompt_hash' | 'invalid_commit' | 'invalid_pr_url' | 'invalid_change_id' | 'invalid_model'
  | 'invalid_model_revision' | 'invalid_agent' | 'invalid_agent_version' | 'invalid_context_files' | 'invalid_edits' | 'invalid_reviewer' | 'invalid_approver';

const hasControl = (v: string): boolean => Array.from(v).some((ch) => ch.charCodeAt(0) < 32);
const okText = (v: string, required: boolean, max = FIELD_MAX): boolean => (v === '' ? !required : v.length <= max && !hasControl(v));

/** The problems of a draft, in the codes of the server. An empty list means the server will take it. */
export function draftProblems(d: LedgerDraft): DraftProblem[] {
  const out: DraftProblem[] = [];
  const bad = (code: DraftProblem, fail: boolean) => { if (fail) out.push(code); };
  bad('invalid_repo', !okText(d.repo, true) || !REPO.test(d.repo));
  bad('invalid_source', !(CAPTURE_SOURCES as readonly string[]).includes(d.source));
  bad('invalid_prompt_hash', !SHA256.test(d.promptHash));
  bad('invalid_commit', !okText(d.commit, false, 64) || (d.commit !== '' && !COMMIT.test(d.commit)));
  bad('invalid_pr_url', !okText(d.prUrl, false, 500) || (d.prUrl !== '' && !/^https:\/\/\S+$/.test(d.prUrl)));
  bad('invalid_change_id', !okText(d.changeId, true));
  bad('invalid_model', !okText(d.model, true));
  bad('invalid_model_revision', !okText(d.modelRevision, false));
  bad('invalid_agent', !okText(d.agent, true));
  bad('invalid_agent_version', !okText(d.agentVersion, false));
  bad('invalid_context_files', d.contextFiles.length > LIST_MAX || d.contextFiles.some((f) => !okText(f, true)));
  bad('invalid_edits', d.edits.length > LIST_MAX || d.edits.some((e) => !okText(e.path, true) || ![e.added, e.removed].every((n) => Number.isInteger(n) && n >= 0 && n <= 10_000_000)));
  bad('invalid_reviewer', !okText(d.reviewer, false));
  bad('invalid_approver', !okText(d.approver, false));
  return out;
}

/** SHA-256 of a text as lowercase hex, with Web Crypto (browser, Electron and Node 20+). */
export async function sha256Hex(text: string): Promise<string> {
  const bytes = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** The hash of a prompt. Only this reaches the Ledger, never the prompt. */
export const hashPrompt = (prompt: string): Promise<string> => sha256Hex(prompt);

const files = (paths: readonly string[] | undefined): string[] => [...new Set((paths ?? []).map((p) => p.trim()).filter(Boolean))];
const edits = (list: readonly DraftEdit[] | undefined): DraftEdit[] => (list ?? []).map((e) => ({ path: e.path.trim(), added: e.added, removed: e.removed }));
const lower = (s: string | undefined): string => (s ?? '').trim().toLowerCase();

interface Common {
  repo: string;
  model: string;
  modelRevision?: string;
  agentVersion?: string;
  prompt: string;
  contextFiles?: readonly string[];
  edits?: readonly DraftEdit[];
  commit?: string;
  prUrl?: string;
}

/** The IDE review tray: the person accepted the change, so they are both reviewer and approver unless a second person approved it. */
export interface ReviewTrayEvent extends Common {
  changeId: string;
  agent?: string;
  acceptedBy: string;
  approvedBy?: string;
}
export async function fromReviewTray(e: ReviewTrayEvent): Promise<LedgerDraft> {
  return {
    repo: e.repo, source: 'ide_review_tray', changeId: e.changeId, model: e.model, modelRevision: e.modelRevision ?? '', agent: e.agent ?? 'IDE agent', agentVersion: e.agentVersion ?? '',
    promptHash: await hashPrompt(e.prompt), contextFiles: files(e.contextFiles), edits: edits(e.edits), reviewer: e.acceptedBy, approver: e.approvedBy ?? e.acceptedBy, commit: lower(e.commit), prUrl: e.prUrl ?? '',
  };
}

/** A Zaprex run. A run with no human review keeps an empty reviewer and approver: the record must show that nobody reviewed it. */
export interface ZaprexEvent extends Common {
  runId: string;
  reviewedBy?: string;
  approvedBy?: string;
}
export async function fromZaprex(e: ZaprexEvent): Promise<LedgerDraft> {
  return {
    repo: e.repo, source: 'zaprex', changeId: `zaprex-${e.runId}`, model: e.model, modelRevision: e.modelRevision ?? '', agent: 'Zaprex', agentVersion: e.agentVersion ?? '',
    promptHash: await hashPrompt(e.prompt), contextFiles: files(e.contextFiles), edits: edits(e.edits), reviewer: e.reviewedBy ?? '', approver: e.approvedBy ?? '', commit: lower(e.commit), prUrl: e.prUrl ?? '',
  };
}

/** A pull request reviewed in Ingot Review. The change id follows the pull request so a re-review updates the same change. */
export interface IngotReviewEvent extends Common {
  prNumber: number;
  prUrl: string;
  agent: string;
  reviewer: string;
  approver: string;
  /** False when the pull request has no Ingot agent marker (co-author trailer or agent label). Defaults to true. */
  aiMade?: boolean;
}
export async function fromIngotReview(e: IngotReviewEvent): Promise<LedgerDraft> {
  return {
    repo: e.repo, source: 'ingot_review', changeId: `pr-${e.repo}#${e.prNumber}`, model: e.model, modelRevision: e.modelRevision ?? '', agent: e.agent, agentVersion: e.agentVersion ?? '',
    promptHash: await hashPrompt(e.prompt), contextFiles: files(e.contextFiles), edits: edits(e.edits), reviewer: e.reviewer, approver: e.approver, commit: lower(e.commit), prUrl: e.prUrl,
    ...(e.aiMade === false ? { aiMade: false } : {}),
  };
}

/**
 * An entry of the audit log a team already keeps. It has no prompt, and the server needs a SHA-256, so the hash is of the audit entry itself.
 * That is not a prompt hash: the record says so in its agent version, and a report counts it as imported.
 */
export interface AuditImportEvent {
  repo: string;
  entryId: string;
  model: string;
  agent: string;
  actor: string;
  approver?: string;
  at: string;
  detail?: string;
}
export const AUDIT_IMPORT_MARK = 'audit-import';
export async function fromAuditImport(e: AuditImportEvent): Promise<LedgerDraft> {
  return {
    repo: e.repo, source: 'audit_import', changeId: `audit-${e.entryId}`, model: e.model, modelRevision: '', agent: e.agent, agentVersion: AUDIT_IMPORT_MARK,
    promptHash: await sha256Hex(`audit:${e.entryId}:${e.at}:${e.detail ?? ''}`), contextFiles: [], edits: [], reviewer: e.actor, approver: e.approver ?? '', commit: '', prUrl: '',
  };
}

export const isImported = (d: Pick<LedgerDraft, 'source' | 'agentVersion'>): boolean => d.source === 'audit_import' && d.agentVersion === AUDIT_IMPORT_MARK;

// ---- sending --------------------------------------------------------------

export type FetchLike = (url: string, init: { method: string; headers: Record<string, string>; body?: string }) => Promise<{ status: number; json(): Promise<unknown> }>;

export interface CaptureClient {
  baseUrl: string;
  /** The Ingot account token of the signed-in person. Never logged by this module. */
  token: () => Promise<string> | string;
  fetch: FetchLike;
}

export type CaptureResult =
  | { ok: true; seq?: number; hash?: string }
  | { ok: false; reason: 'invalid' | 'disabled' | 'signed_out' | 'rejected' | 'unreachable'; problems?: DraftProblem[]; code?: string };

/** Send one draft. Checks it first. 404 means the `ledger` flag is off for this account; that is a normal state, not an error to retry. */
export async function sendDraft(client: CaptureClient, draft: LedgerDraft): Promise<CaptureResult> {
  const problems = draftProblems(draft);
  if (problems.length) return { ok: false, reason: 'invalid', problems };
  let res;
  try {
    res = await client.fetch(`${client.baseUrl.replace(/\/+$/, '')}/v1/ledger/records`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${await client.token()}` },
      body: JSON.stringify(draft),
    });
  } catch {
    return { ok: false, reason: 'unreachable' };
  }
  if (res.status === 401) return { ok: false, reason: 'signed_out' };
  if (res.status === 404) return { ok: false, reason: 'disabled' };
  const body = (await res.json().catch(() => ({}))) as { record?: { seq?: unknown; hash?: unknown }; error?: unknown };
  if (res.status >= 200 && res.status < 300) {
    const { seq, hash } = body.record ?? {};
    return { ok: true, ...(typeof seq === 'number' ? { seq } : {}), ...(typeof hash === 'string' ? { hash } : {}) };
  }
  return { ok: false, reason: 'rejected', ...(typeof body.error === 'string' ? { code: body.error } : {}) };
}
