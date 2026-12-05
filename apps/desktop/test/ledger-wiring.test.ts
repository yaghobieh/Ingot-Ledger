import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, describe, expect, it } from 'vitest';
import { CHAIN_GENESIS, recordHash, verifyReport, type ChainRecord, type SignedReport } from '@ingot-ledger/core/report';
import { SigningKeyStore, runExportReport, runExportSbom, type Dialogs } from '../src/main/exports';
import { LedgerApi } from '../src/main/ledger-api';
import { createLedgerHandlers, orgLabel } from '../src/main/ledger-main';

const NOW = Date.parse('2026-12-05T12:00:00Z');

function chain(repo: string, n: number): ChainRecord[] {
  const out: ChainRecord[] = [];
  let prev = CHAIN_GENESIS;
  for (let i = 1; i <= n; i++) {
    const base = { seq: i, ts: `2026-12-0${Math.min(i, 4)}T10:00:00Z`, ownerId: 'o1', repo, userId: 'u1', source: 'ide_review_tray', changeId: `chg-${i}`, model: 'Blaze', agent: 'IDE agent', promptHash: 'ab'.repeat(32), contextFiles: ['a.ts'], reviewer: 'dana', approver: 'lee', commit: '3f9c2ab', prevHash: prev };
    const hash = recordHash(base);
    out.push({ ...base, hash });
    prev = hash;
  }
  return out;
}

/** A local server with the routes and answers of ingot-server's ledger (IDEA-1418). */
function fakeServer(opts: { flag: boolean; data: Record<string, ChainRecord[]> }): Promise<{ server: Server; url: string; calls: string[] }> {
  const calls: string[] = [];
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://x');
    calls.push(`${req.method} ${url.pathname}${url.search}`);
    const send = (status: number, body: unknown) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
    if (req.headers.authorization !== 'Bearer tok') return send(401, { error: 'unauthorized' });
    if (!opts.flag) return send(404, { error: 'not_found' });
    if (url.pathname === '/v1/ledger/repos') return send(200, { repos: Object.keys(opts.data) });
    if (url.pathname === '/v1/ledger/records') {
      const all = opts.data[url.searchParams.get('repo') ?? ''] ?? [];
      const after = Number(url.searchParams.get('after') ?? 0);
      const limit = Number(url.searchParams.get('limit') ?? 100);
      const rows = all.filter((r) => r.seq > after);
      const records = rows.slice(0, limit);
      return send(200, { records, chain: { ok: true, checked: records.length }, nextAfter: rows.length > limit ? records.at(-1)!.seq : null });
    }
    return send(404, { error: 'not_found' });
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ server, url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, calls })));
}

const api = (url: string, token: string | null = 'tok', pageSize?: number) => new LedgerApi({ baseUrl: url, token: async () => token ?? undefined, fetch, ...(pageSize ? { pageSize } : {}) });

const dirs: string[] = [];
const tmp = (): string => { const d = mkdtempSync(join(tmpdir(), 'ledger-test-')); dirs.push(d); return d; };
afterAll(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));

describe('reading the records', () => {
  let s: Awaited<ReturnType<typeof fakeServer>>;
  afterEach(() => new Promise<void>((r) => s.server.close(() => r())));

  it('flag off: the server answers 404 and the sample stays, with the reason', async () => {
    s = await fakeServer({ flag: false, data: {} });
    const r = await api(s.url).load({ org: 'acme', now: NOW });
    expect(r).toMatchObject({ source: 'sample', reason: 'flag_off' });
    expect(r.data.sample).toBe(true);
  });
  it('signed out: no call is made', async () => {
    s = await fakeServer({ flag: true, data: {} });
    expect(await api(s.url, null).load({ org: 'a', now: NOW })).toMatchObject({ source: 'sample', reason: 'signed_out' });
    expect(s.calls).toEqual([]);
  });
  it('a token the server refuses is signed out', async () => {
    s = await fakeServer({ flag: true, data: {} });
    expect(await api(s.url, 'old').load({ org: 'a', now: NOW })).toMatchObject({ reason: 'signed_out' });
  });
  it('server not reachable: the sample stays', async () => {
    s = await fakeServer({ flag: true, data: {} });
    const dead = s.url;
    await new Promise<void>((r) => s.server.close(() => r()));
    s.server = createServer(); // closed again by afterEach
    s.server.listen(0, '127.0.0.1');
    expect(await api(dead).load({ org: 'a', now: NOW })).toMatchObject({ source: 'sample', reason: 'unreachable' });
  });
  it('flag on: reads every page of every repo and shows real data, not the sample', async () => {
    s = await fakeServer({ flag: true, data: { 'acme/shop': chain('acme/shop', 5), 'acme/billing': chain('acme/billing', 2) } });
    const r = await api(s.url, 'tok', 2).load({ org: 'acme.com', now: NOW });
    expect(r.source).toBe('server');
    expect(r.data.sample).toBeUndefined();
    expect(r.data.repos).toEqual(['acme/shop', 'acme/billing']);
    expect(r.data.changes).toHaveLength(7);
    expect(r.data.chainOk).toBe(true);
    expect(s.calls.filter((c) => c.includes('repo=acme%2Fshop'))).toHaveLength(3); // 5 records at 2 per page
  });
  it('a record changed on the server shows as a broken chain', async () => {
    const records = chain('acme/shop', 3);
    records[1] = { ...records[1]!, approver: 'someone-else' };
    s = await fakeServer({ flag: true, data: { 'acme/shop': records } });
    const r = await api(s.url).load({ org: 'a', now: NOW });
    expect(r.source).toBe('server');
    expect(r.data.chainOk).toBe(false);
  });
  it('flag on but no records yet is an empty, real state', async () => {
    s = await fakeServer({ flag: true, data: {} });
    const r = await api(s.url).load({ org: 'a', now: NOW });
    expect(r.source).toBe('server');
    expect(r.data.changes).toEqual([]);
  });
});

describe('exports', () => {
  const lock = (dir: string): string => {
    const p = join(dir, 'package-lock.json');
    writeFileSync(p, readFileSync(new URL('../../../packages/core/test/fixtures/package-lock.json', import.meta.url)));
    return p;
  };
  const dialogs = (locks: string[] | undefined, folder: string | undefined): Dialogs => ({ pickLockfiles: async () => locks, pickFolder: async () => folder });
  const deps = (records: ChainRecord[], d: Dialogs, keyDir: string, sample = false) => ({ dialogs: d, api: { records: async () => records }, keys: new SigningKeyStore(join(keyDir, 'k', 'signing-key.pem')), now: () => NOW, isSample: () => sample });

  it('signed report with the SBOM: files written, report verifies against the records, digests match', async () => {
    const work = tmp(); const out = tmp(); const records = chain('acme/shop', 3);
    const r = await runExportReport({ repo: 'acme/shop', includeSbom: true }, deps(records, dialogs([lock(work)], out), work));
    expect(r.ok).toBe(true);
    const names = readdirSync(out).sort();
    expect(names).toEqual(['acme-shop-report-2026-12-05.json', 'acme-shop-sbom.cdx.json', 'acme-shop-sbom.spdx.json']);
    const report = JSON.parse(readFileSync(join(out, 'acme-shop-report-2026-12-05.json'), 'utf8')) as SignedReport;
    expect(verifyReport(report, { records })).toEqual({ ok: true, problems: [] });
    expect(report.body.counts).toMatchObject({ changes: 3, reviewed: 3, openLicenseFlags: null, components: 3 });
    expect(report.body.chain).toMatchObject({ records: 3, firstSeq: 1, lastSeq: 3 });
    expect(report.body.files.map((f) => f.name).sort()).toEqual(['acme-shop-sbom.cdx.json', 'acme-shop-sbom.spdx.json']);
    // the report vouches for the SBOM files: change one and its digest no longer matches
    const { createHash } = await import('node:crypto');
    for (const f of report.body.files) expect(createHash('sha256').update(readFileSync(join(out, f.name))).digest('hex')).toBe(f.sha256);
  });
  it('with pdf: a PDF is written next to the signed JSON and shows its body hash; without it, none', async () => {
    const work = tmp(); const records = chain('acme/shop', 3);
    const out = tmp();
    await runExportReport({ repo: 'acme/shop', includeSbom: false, pdf: true }, deps(records, dialogs(undefined, out), work));
    expect(readdirSync(out).sort()).toEqual(['acme-shop-report-2026-12-05.json', 'acme-shop-report-2026-12-05.pdf']);
    const report = JSON.parse(readFileSync(join(out, 'acme-shop-report-2026-12-05.json'), 'utf8')) as SignedReport;
    const pdf = readFileSync(join(out, 'acme-shop-report-2026-12-05.pdf'));
    expect(pdf.subarray(0, 8).toString('latin1')).toBe('%PDF-1.4');
    const text = pdf.toString('latin1');
    expect(text).toContain(report.bodyHash);
    expect(text).toContain(report.keyId);
    expect(text).toContain('chg-3');
    const plain = tmp();
    await runExportReport({ repo: 'acme/shop', includeSbom: false }, deps(records, dialogs(undefined, plain), work));
    expect(readdirSync(plain)).toEqual(['acme-shop-report-2026-12-05.json']);
  });
  it('reviews without an agent marker are not AI changes, and the signed report says how many were left out', async () => {
    const work = tmp(); const out = tmp();
    const raw = chain('acme/shop', 3);
    // change 2 was reviewed with no Ingot agent marker (aiMade false); the chain is re-hashed so it stays intact
    const records: ChainRecord[] = []; let prev = CHAIN_GENESIS;
    for (const r of raw) { const { hash: _h, ...rest } = r; const base = { ...rest, prevHash: prev, ...(r.seq === 2 ? { aiMade: false } : {}) }; const hash = recordHash(base); records.push({ ...base, hash }); prev = hash; }
    await runExportReport({ repo: 'acme/shop', includeSbom: false, pdf: true }, deps(records, dialogs(undefined, out), work));
    const report = JSON.parse(readFileSync(join(out, 'acme-shop-report-2026-12-05.json'), 'utf8')) as SignedReport;
    expect(verifyReport(report, { records })).toEqual({ ok: true, problems: [] });
    expect(report.body.counts).toMatchObject({ changes: 2, unmarkedReviews: 1 });
    expect(readFileSync(join(out, 'acme-shop-report-2026-12-05.pdf')).toString('latin1')).toContain('Reviewed, not counted as AI-made: 1');
    // no such field when every change has a marker: older reports read the same
    const plain = tmp();
    await runExportReport({ repo: 'acme/shop', includeSbom: false }, deps(raw, dialogs(undefined, plain), work));
    expect('unmarkedReviews' in (JSON.parse(readFileSync(join(plain, 'acme-shop-report-2026-12-05.json'), 'utf8')) as SignedReport).body.counts).toBe(false);
  });
  it('a broken chain writes neither the report nor the PDF', async () => {
    const work = tmp(); const out = tmp(); const records = chain('acme/shop', 3);
    records[1] = { ...records[1]!, approver: 'someone-else' };
    const r = await runExportReport({ repo: 'acme/shop', includeSbom: false, pdf: true }, deps(records, dialogs(undefined, out), work));
    expect(r).toMatchObject({ ok: false, reason: 'chain_broken' });
    expect(readdirSync(out)).toEqual([]);
  });
  it('the local key is made once, readable by this user only, and reused', async () => {
    const work = tmp(); const records = chain('acme/shop', 2);
    const d = deps(records, dialogs([lock(work)], tmp()), work);
    await runExportReport({ repo: 'acme/shop', includeSbom: false }, d);
    const keyFile = join(work, 'k', 'signing-key.pem');
    expect(statSync(keyFile).mode & 0o777).toBe(0o600);
    const first = readFileSync(keyFile, 'utf8');
    await runExportReport({ repo: 'acme/shop', includeSbom: false }, { ...d, dialogs: dialogs(undefined, tmp()) });
    expect(readFileSync(keyFile, 'utf8')).toBe(first);
  });
  it('never overwrites a file that is already there', async () => {
    const work = tmp(); const out = tmp(); const records = chain('acme/shop', 1);
    const d = deps(records, dialogs(undefined, out), work);
    await runExportReport({ repo: 'acme/shop', includeSbom: false }, d);
    await runExportReport({ repo: 'acme/shop', includeSbom: false }, d);
    expect(readdirSync(out).sort()).toEqual(['acme-shop-report-2026-12-05-2.json', 'acme-shop-report-2026-12-05.json']);
  });
  it('a broken chain is never signed and nothing is written', async () => {
    const work = tmp(); const out = tmp(); const records = chain('acme/shop', 3);
    records[0] = { ...records[0]!, model: 'tampered' };
    const r = await runExportReport({ repo: 'acme/shop', includeSbom: false }, deps(records, dialogs(undefined, out), work));
    expect(r).toMatchObject({ ok: false, reason: 'chain_broken' });
    expect(readdirSync(out)).toEqual([]);
  });
  it('no records, or cancelling a dialog, writes nothing', async () => {
    const work = tmp(); const out = tmp();
    expect(await runExportReport({ repo: 'a/b', includeSbom: false }, deps([], dialogs(undefined, out), work))).toMatchObject({ ok: false, reason: 'no_records' });
    expect(await runExportReport({ repo: 'a/b', includeSbom: true }, deps(chain('a/b', 1), dialogs(undefined, out), work))).toEqual({ ok: false, reason: 'cancelled' });
    expect(await runExportReport({ repo: 'a/b', includeSbom: false }, deps(chain('a/b', 1), dialogs(undefined, undefined), work))).toEqual({ ok: false, reason: 'cancelled' });
    expect(readdirSync(out)).toEqual([]);
  });
  it('a lock file that is not a lock file is an error with a clear message', async () => {
    const work = tmp(); const out = tmp(); const bad = join(work, 'package-lock.json'); writeFileSync(bad, 'nope');
    const r = await runExportSbom('acme/shop', deps([], dialogs([bad], out), work));
    expect(r).toMatchObject({ ok: false, reason: 'error', message: expect.stringContaining('not valid JSON') });
    expect(readdirSync(out)).toEqual([]);
  });
  it('SBOM only: both formats, no report', async () => {
    const work = tmp(); const out = tmp();
    const r = await runExportSbom('acme/shop', deps([], dialogs([lock(work)], out), work));
    expect(r.ok).toBe(true);
    expect(readdirSync(out).sort()).toEqual(['acme-shop-sbom.cdx.json', 'acme-shop-sbom.spdx.json']);
    expect(JSON.parse(readFileSync(join(out, 'acme-shop-sbom.cdx.json'), 'utf8')).bomFormat).toBe('CycloneDX');
  });
  it('the sample can never be exported as the account\'s data', async () => {
    const work = tmp(); const out = tmp();
    expect(await runExportSbom('acme/shop', deps([], dialogs([lock(work)], out), work, true))).toMatchObject({ ok: false, reason: 'sample' });
    expect(await runExportReport({ repo: 'acme/shop', includeSbom: false }, deps(chain('acme/shop', 1), dialogs(undefined, out), work, true))).toMatchObject({ ok: false, reason: 'sample' });
    expect(readdirSync(out)).toEqual([]);
  });
});

describe('handlers', () => {
  it('exports stay refused until real records were loaded, and load on the flag-off server keeps them refused', async () => {
    const off = await fakeServer({ flag: false, data: {} });
    const out = tmp();
    const h = createLedgerHandlers({ api: api(off.url), account: async () => 'dana@acme.com', dialogs: { pickLockfiles: async () => undefined, pickFolder: async () => out }, keys: new SigningKeyStore(join(out, 'k.pem')), now: () => NOW });
    expect(await h.exportReport({ repo: 'acme/shop', includeSbom: false })).toMatchObject({ ok: false, reason: 'sample' });
    expect((await h.load()).source).toBe('sample');
    expect(await h.exportSbom('acme/shop')).toMatchObject({ ok: false, reason: 'sample' });
    await new Promise<void>((r) => off.server.close(() => r()));
  });
  it('after a real load the export runs', async () => {
    const records = chain('acme/shop', 2);
    const on = await fakeServer({ flag: true, data: { 'acme/shop': records } });
    const out = tmp();
    const h = createLedgerHandlers({ api: api(on.url), account: async () => 'dana@acme.com', dialogs: { pickLockfiles: async () => undefined, pickFolder: async () => out }, keys: new SigningKeyStore(join(out, 'k', 'k.pem')), now: () => NOW });
    const loaded = await h.load();
    expect(loaded).toMatchObject({ source: 'server' });
    expect(loaded.data.org).toBe('acme.com');
    expect(await h.exportReport({ repo: 'acme/shop', includeSbom: false })).toMatchObject({ ok: true });
    await new Promise<void>((r) => on.server.close(() => r()));
  });
  it('labels the organisation from the email', () => {
    expect(orgLabel('dana@acme.com')).toBe('acme.com');
    expect(orgLabel(undefined)).toBe('Your account');
    expect(orgLabel('no-at-sign')).toBe('Your account');
  });
});
