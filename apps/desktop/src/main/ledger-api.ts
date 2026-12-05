import { SAMPLE, buildLedgerData, type RepoRecords } from '@ingot-ledger/core';
import { verifyChain, type ChainRecord } from '@ingot-ledger/core/report';
import type { LoadResult } from '../shared/ipc';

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

/** Reads the records of the signed-in account from ingot-server (IDEA-1418). */
export class LedgerApi {
  constructor(private readonly http: LedgerHttp) {}

  private async get<T>(path: string): Promise<T> {
    const token = await this.http.token();
    if (!token) throw new SignedOutError();
    const res = await this.http.fetch(`${this.http.baseUrl}${path}`, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(this.http.timeoutMs ?? 15_000) });
    if (res.status === 401) throw new SignedOutError();
    if (res.status === 404) throw new FlagOffError();
    if (!res.ok) throw new Error(`The server answered ${res.status}.`);
    return (await res.json()) as T;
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

  /** What the screens show: the account's records, or the sample with the reason when they cannot be read. */
  async load(opts: { org: string; now: number; signedBy?: string }): Promise<LoadResult> {
    try {
      const names = await this.repos();
      const repos: RepoRecords[] = [];
      for (const repo of names) {
        const records = await this.records(repo);
        repos.push({ repo, records, chainOk: verifyChain(records).ok });
      }
      return { source: 'server', data: buildLedgerData({ org: opts.org, now: opts.now, repos, ...(opts.signedBy ? { signedBy: opts.signedBy } : {}) }) };
    } catch (e) {
      const reason = e instanceof SignedOutError ? 'signed_out' : e instanceof FlagOffError ? 'flag_off' : e instanceof TypeError || (e instanceof Error && e.name === 'TimeoutError') ? 'unreachable' : 'error';
      return { source: 'sample', data: SAMPLE, reason };
    }
  }
}
