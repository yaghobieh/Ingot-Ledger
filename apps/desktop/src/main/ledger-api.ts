import { SAMPLE, buildLedgerData, type LedgerEntitlementsInfo, type RepoRecords, type ServerLicenseCheck } from '@ingot-ledger/core';
import { verifyChain, type ChainRecord, type ReportBody } from '@ingot-ledger/core/report';
import type { FindingDecision, FindingResult, LoadResult } from '../shared/ipc';

/** Page size asked of the server (its maximum). */
const PAGE = 1000;
/** A repo with more pages than this is cut off and reported as an error, not shown half. */
const MAX_PAGES = 200;

export interface LedgerHttp {
  /** `https://api...`, no trailing slash. */
  baseUrl: string;
  /** The Ingot account access token, or undefined when signed out. Never logged. */
  token: () => Promise<string | undefined>;
  fetch: typeof fetch;
  timeoutMs?: number;
  /** Records per request; the server's maximum by default. */
  pageSize?: number;
}

/** The `ledger` flag is off for this account (the server answers 404 on every ledger route). */
export class FlagOffError extends Error {}
export class SignedOutError extends Error {}
/** The plan has no recording (Bronze): the server answers 403 plan_required. */
export class PlanRequiredError extends Error {}
/** The server refused to sign; `code` is its error code (signing_not_configured, chain_changed, chain_broken, ...). */
export class SignRefusedError extends Error {
  constructor(readonly code: string, readonly status: number) {
    super(code);
  }
}

/** What the server answers to a signing request. */
export interface ServerSignature {
  bodyHash: string;
  alg: string;
  signature: string;
  publicKey: string;
  keyId: string;
}

/** Reads the records of the signed-in account from ingot-server (IDEA-1418). */
export class LedgerApi {
  constructor(private readonly http: LedgerHttp) {}

  private async get<T>(path: string): Promise<T> {
    const token = await this.http.token();
    if (!token) throw new SignedOutError();
    const res = await this.http.fetch(`${this.http.baseUrl}${path}`, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(this.http.timeoutMs ?? 15_000) });
    if (res.status === 401) throw new SignedOutError();
    if (res.status === 404) throw new FlagOffError();
    if (res.status === 403 && ((await res.json().catch(() => ({}))) as { error?: unknown }).error === 'plan_required') throw new PlanRequiredError();
    if (!res.ok) throw new Error(`The server answered ${res.status}.`);
    return (await res.json()) as T;
  }

  /** Asks the Ingot account service to sign a report body (IDEA-1447). The key never leaves the server. */
  async sign(repo: string, body: ReportBody): Promise<ServerSignature> {
    const token = await this.http.token();
    if (!token) throw new SignedOutError();
    const res = await this.http.fetch(`${this.http.baseUrl}/v1/ledger/sign`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ repo, body }),
      signal: AbortSignal.timeout(this.http.timeoutMs ?? 15_000),
    });
    if (res.status === 401) throw new SignedOutError();
    if (res.status === 404) throw new FlagOffError();
    if (!res.ok) {
      const err = (await res.json().catch(() => ({}))) as { error?: unknown };
      throw new SignRefusedError(typeof err.error === 'string' ? err.error : 'error', res.status);
    }
    const sig = (await res.json()) as Partial<ServerSignature>;
    if (typeof sig.bodyHash !== 'string' || typeof sig.signature !== 'string' || typeof sig.publicKey !== 'string' || typeof sig.keyId !== 'string' || typeof sig.alg !== 'string') throw new Error('The server answered with an unusable signature.');
    return sig as ServerSignature;
  }

  /** What the plan includes. Undefined from a server that does not know (older), so nothing is limited by guesswork. */
  async entitlements(): Promise<LedgerEntitlementsInfo | undefined> {
    const body = await this.get<{ entitlements?: Partial<LedgerEntitlementsInfo> }>('/v1/ledger/entitlements');
    const e = body.entitlements;
    return e && typeof e.tier === 'string' && typeof e.label === 'string' ? (e as LedgerEntitlementsInfo) : undefined;
  }

  /** The repositories that have records. */
  async repos(): Promise<string[]> {
    const body = await this.get<{ repos?: unknown }>('/v1/ledger/repos');
    return Array.isArray(body.repos) ? body.repos.filter((r): r is string => typeof r === 'string') : [];
  }

  /** Every record of a repo, oldest first, read page by page. */
  async records(repo: string): Promise<ChainRecord[]> {
    const out: ChainRecord[] = [];
    let after = 0;
    for (let page = 0; page < MAX_PAGES; page++) {
      const body = await this.get<{ records?: ChainRecord[]; nextAfter?: number | null }>(`/v1/ledger/records?repo=${encodeURIComponent(repo)}&after=${after}&limit=${this.http.pageSize ?? PAGE}`);
      out.push(...(body.records ?? []));
      if (typeof body.nextAfter !== 'number') return out;
      after = body.nextAfter;
    }
    throw new Error(`${repo} has too many records to read in one go.`);
  }

  /**
   * The license checks Ingot Review reported for the changes of a repo (IDEA-1472). Undefined when the server has none to give: an older
   * server (404), a plan without the check (403), or an answer that cannot be read. The records still show; the changes say "Not checked".
   */
  async licenseChecks(repo: string): Promise<ServerLicenseCheck[] | undefined> {
    try {
      const body = await this.get<{ checks?: unknown }>(`/v1/ledger/license-checks?repo=${encodeURIComponent(repo)}`);
      if (!Array.isArray(body.checks)) return undefined;
      return body.checks.filter((c): c is ServerLicenseCheck => !!c && typeof (c as ServerLicenseCheck).changeId === 'string' && Array.isArray((c as ServerLicenseCheck).findings));
    } catch (e) {
      if (e instanceof SignedOutError) throw e;
      return undefined;
    }
  }

  /** Sets the state of one license finding (IDEA-1491). The server decides: plan, the team role, and that accepting has a note. */
  async setFindingState(d: FindingDecision): Promise<FindingResult> {
    const token = await this.http.token();
    if (!token) return { ok: false, reason: 'signed_out' };
    try {
      const res = await this.http.fetch(`${this.http.baseUrl}/v1/ledger/license-checks/state`, {
        method: 'POST',
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: JSON.stringify({ repo: d.repo, changeId: d.changeId, path: d.path, state: d.state, ...(d.note ? { note: d.note } : {}) }),
        signal: AbortSignal.timeout(this.http.timeoutMs ?? 15_000),
      });
      if (res.ok) return { ok: true, changed: ((await res.json().catch(() => ({}))) as { changed?: unknown }).changed !== false };
      if (res.status === 401) return { ok: false, reason: 'signed_out' };
      const code = ((await res.json().catch(() => ({}))) as { error?: unknown }).error;
      if (res.status === 403) return { ok: false, reason: code === 'plan_required' ? 'plan' : 'forbidden' };
      if (res.status === 404 && code === 'no_finding') return { ok: false, reason: 'not_found' };
      if (res.status === 400 && code === 'note_required') return { ok: false, reason: 'note_required' };
      return { ok: false, reason: 'error' };
    } catch {
      return { ok: false, reason: 'error' };
    }
  }

  /** What the screens show: the account's records, or the sample with the reason when they cannot be read. */
  async load(opts: { org: string; now: number; signedBy?: string }): Promise<LoadResult> {
    let entitlements: LedgerEntitlementsInfo | undefined;
    try {
      // The plan first: Bronze has no records to read, and says so instead of failing.
      entitlements = await this.entitlements().catch((e) => {
        // A server from before the plans (route unknown) answers 404 like a flag that is off; the records call below tells them apart.
        if (e instanceof FlagOffError || e instanceof PlanRequiredError) return undefined;
        throw e;
      });
      if (entitlements && !entitlements.record) return { source: 'sample', data: { ...SAMPLE, entitlements }, reason: 'plan' };
      const names = await this.repos();
      const repos: RepoRecords[] = [];
      for (const repo of names) {
        const records = await this.records(repo);
        const licenseChecks = await this.licenseChecks(repo);
        repos.push({ repo, records, chainOk: verifyChain(records).ok, ...(licenseChecks ? { licenseChecks } : {}) });
      }
      const data = buildLedgerData({ org: opts.org, now: opts.now, repos, ...(opts.signedBy ? { signedBy: opts.signedBy } : {}) });
      return { source: 'server', data: entitlements ? { ...data, entitlements } : data };
    } catch (e) {
      const reason = e instanceof SignedOutError ? 'signed_out' : e instanceof FlagOffError ? 'flag_off' : e instanceof PlanRequiredError ? 'plan' : e instanceof TypeError || (e instanceof Error && e.name === 'TimeoutError') ? 'unreachable' : 'error';
      return { source: 'sample', data: entitlements ? { ...SAMPLE, entitlements } : SAMPLE, reason };
    }
  }
}
