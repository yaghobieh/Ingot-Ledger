import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, describe, expect, it } from 'vitest';
import { createHash, createPrivateKey, createPublicKey, sign as edSign } from 'node:crypto';
import { CHAIN_GENESIS, canonicalJson, generateSigningKey, recordHash, verifyReport, type ChainRecord, type ReportBody, type SignedReport } from '@ingot-ledger/core/report';
import { chooseSigner, ownKeySigner, runExportReport, runExportSbom, serverSigner, type Dialogs } from '../src/main/exports';
import { LedgerApi, SignRefusedError } from '../src/main/ledger-api';
import { createLedgerHandlers, orgLabel } from '../src/main/ledger-main';

const NOW = Date.parse('2026-12-05T12:00:00Z');

/** The server's signing, as ingot-server does it (IDEA-1447): a key only the "server" has, a body hash over the canonical body, Ed25519. */
const SERVER_KEY = generateSigningKey();
const serverSignature = (body: ReportBody) => {
  const bodyHash = createHash('sha256').update(canonicalJson(body)).digest('hex');
  const publicKey = createPublicKey(createPrivateKey(SERVER_KEY.privateKey)).export({ type: 'spki', format: 'pem' }).toString();
  return { bodyHash, alg: 'Ed25519', signature: edSign(null, Buffer.from(bodyHash, 'hex'), createPrivateKey(SERVER_KEY.privateKey)).toString('base64'), publicKey, keyId: createHash('sha256').update(publicKey.trim()).digest('hex').slice(0, 16) };
};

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
function fakeServer(opts: { flag: boolean; data: Record<string, ChainRecord[]>; signing?: boolean; plan?: Record<string, unknown>; checks?: Record<string, unknown[]>; decide?: (body: Record<string, unknown>) => { status: number; body: unknown } }): Promise<{ server: Server; url: string; calls: string[] }> {
  const calls: string[] = [];
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://x');
    calls.push(`${req.method} ${url.pathname}${url.search}`);
    const send = (status: number, body: unknown) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
    if (req.headers.authorization !== 'Bearer tok') return send(401, { error: 'unauthorized' });
    if (!opts.flag) return send(404, { error: 'not_found' });
    if (opts.plan && url.pathname === '/v1/ledger/entitlements') return send(200, { entitlements: opts.plan });
    if (opts.plan && opts.plan.record === false) return send(403, { error: 'plan_required', needs: 'lite' });
    if (url.pathname === '/v1/ledger/sign' && req.method === 'POST') {
      let raw = '';
      req.on('data', (c) => (raw += c));
      req.on('end', () => {
        if (opts.signing === false) return send(503, { error: 'signing_not_configured' });
        const { repo, body } = JSON.parse(raw) as { repo: string; body: ReportBody };
        const last = opts.data[repo]?.at(-1);
        if (!last || body.chain.head !== last.hash) return send(409, { error: 'chain_changed' });
        if (body.signedWith !== 'ingot_server') return send(400, { error: 'invalid_report' });
        send(200, serverSignature(body));
      });
      return;
    }
    if (url.pathname === '/v1/ledger/repos') return send(200, { repos: Object.keys(opts.data) });
    if (url.pathname === '/v1/ledger/records') {
      const all = opts.data[url.searchParams.get('repo') ?? ''] ?? [];
      const after = Number(url.searchParams.get('after') ?? 0);
      const limit = Number(url.searchParams.get('limit') ?? 100);
      const rows = all.filter((r) => r.seq > after);
      const records = rows.slice(0, limit);
      return send(200, { records, chain: { ok: true, checked: records.length }, nextAfter: rows.length > limit ? records.at(-1)!.seq : null });
    }
    if (url.pathname === '/v1/ledger/license-checks/state' && req.method === 'POST' && opts.decide) {
      let raw = '';
      req.on('data', (c) => (raw += c));
      req.on('end', () => { const r = opts.decide!(JSON.parse(raw) as Record<string, unknown>); send(r.status, r.body); });
      return;
    }
    if (url.pathname === '/v1/ledger/license-checks' && opts.checks) return send(200, { checks: opts.checks[url.searchParams.get('repo') ?? ''] ?? [] });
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
    expect(s.calls.filter((c) => c.includes('/records') && c.includes('repo=acme%2Fshop'))).toHaveLength(3); // 5 records at 2 per page
    // a server without license checks answers 404 on them: the records still show, and nothing claims to be checked
    expect(r.data.licenseChecked).toBe(false);
    expect(r.data.licenseCoverage).toEqual({ checked: 0, total: 7 });
    expect(r.data.changes.every((c) => c.licenseCheck === 'Not checked')).toBe(true);
  });
  it('a record changed on the server shows as a broken chain', async () => {
    const records = chain('acme/shop', 3);
    records[1] = { ...records[1]!, approver: 'someone-else' };
    s = await fakeServer({ flag: true, data: { 'acme/shop': records } });
    const r = await api(s.url).load({ org: 'a', now: NOW });
    expect(r.source).toBe('server');
    expect(r.data.chainOk).toBe(false);
  });
  const check = (changeId: string, findings: { path: string; license: string; state?: string }[]) => ({ changeId, checkedAt: '2026-12-05T10:00:00Z', findings: findings.map((f) => ({ match: 100, source: 'declared in the file header', state: 'open', ...f })) });
  it('license checks of the server become findings and per-change results; partial coverage is not "all checked"', async () => {
    s = await fakeServer({ flag: true, data: { 'acme/shop': chain('acme/shop', 3) }, checks: { 'acme/shop': [check('chg-1', [{ path: 'src/a.ts', license: 'GPL-3.0-only' }]), check('chg-2', [])] } });
    const r = await api(s.url).load({ org: 'a', now: NOW });
    expect(r.data.licenseCoverage).toEqual({ checked: 2, total: 3 });
    expect(r.data.licenseChecked).toBe(false);
    expect(r.data.findings).toMatchObject([{ path: 'src/a.ts', license: 'GPL-3.0-only', state: 'open', source: 'declared in the file header', repo: 'acme/shop' }]);
    const byTitle = Object.fromEntries(r.data.changes.map((c) => [c.title, c.licenseCheck]));
    expect(Object.values(byTitle).sort()).toEqual(['Checked, findings open', 'Checked, no restrictive license declared', 'Not checked']);
    // the finding links to the change it belongs to
    expect(r.data.changes.some((c) => c.id === r.data.findings[0]!.changeId)).toBe(true);
  });
  it('every change checked: a real count, and a finding a person handled is not open', async () => {
    s = await fakeServer({ flag: true, data: { 'acme/shop': chain('acme/shop', 2) }, checks: { 'acme/shop': [check('chg-1', [{ path: 'a.ts', license: 'MPL-2.0', state: 'accepted' }]), check('chg-2', [])] } });
    const r = await api(s.url).load({ org: 'a', now: NOW });
    expect(r.data.licenseChecked).toBe(true);
    expect(r.data.findings.filter((f) => f.state === 'open')).toEqual([]);
    expect(r.data.changes.map((c) => c.licenseCheck).sort()).toEqual(['Checked, all findings handled', 'Checked, no restrictive license declared']);
  });
  it('a license check answer that cannot be read leaves the changes "Not checked", the records are unaffected', async () => {
    s = await fakeServer({ flag: true, data: { 'acme/shop': chain('acme/shop', 2) }, checks: { 'acme/shop': [{ nope: 1 }, null as never] } });
    const r = await api(s.url).load({ org: 'a', now: NOW });
    expect(r.source).toBe('server');
    expect(r.data.licenseCoverage).toEqual({ checked: 0, total: 2 });
  });
  it('decisions on findings: sent as the server wants them, and every refusal is told apart (IDEA-1492)', async () => {
    const seen: Record<string, unknown>[] = [];
    let answer: { status: number; body: unknown } = { status: 200, body: { ok: true, changed: true } };
    s = await fakeServer({ flag: true, data: { 'acme/shop': chain('acme/shop', 1) }, decide: (b) => { seen.push(b); return answer; } });
    const d = { repo: 'acme/shop', changeId: 'pr-acme/shop#7', path: 'a.ts', state: 'accepted' as const, note: 'LEGAL-42' };
    expect(await api(s.url).setFindingState(d)).toEqual({ ok: true, changed: true });
    expect(seen[0]).toEqual(d);
    // no note: the field is left out, not sent empty
    await api(s.url).setFindingState({ ...d, state: 'open', note: '' });
    expect(seen[1]).toEqual({ repo: 'acme/shop', changeId: 'pr-acme/shop#7', path: 'a.ts', state: 'open' });
    answer = { status: 200, body: { ok: true, changed: false } };
    expect(await api(s.url).setFindingState(d)).toEqual({ ok: true, changed: false });
    for (const [status, error, reason] of [[403, 'plan_required', 'plan'], [403, 'forbidden', 'forbidden'], [400, 'note_required', 'note_required'], [404, 'no_finding', 'not_found'], [404, 'not_found', 'error'], [500, 'x', 'error']] as const) {
      answer = { status, body: { error } };
      expect(await api(s.url).setFindingState(d), `${status} ${error}`).toEqual({ ok: false, reason });
    }
    expect(await api(s.url, null).setFindingState(d)).toEqual({ ok: false, reason: 'signed_out' });
    expect(await api('http://127.0.0.1:1').setFindingState(d)).toEqual({ ok: false, reason: 'error' });
  });
  it('the handler refuses to decide on the sample, and passes real decisions on', async () => {
    s = await fakeServer({ flag: true, data: { 'acme/shop': chain('acme/shop', 1) }, decide: () => ({ status: 200, body: { ok: true, changed: true } }) });
    const handlers = createLedgerHandlers({ api: api(s.url), account: async () => 'dana@acme.com', dialogs: { pickLockfiles: async () => undefined, pickFolder: async () => undefined }, signer: serverSigner({ sign: async () => { throw new Error('no'); } } as never), now: () => NOW });
    const d = { repo: 'acme/shop', changeId: 'pr-acme/shop#7', path: 'a.ts', state: 'rewritten' as const, note: '' };
    expect(await handlers.setFindingState(d)).toEqual({ ok: false, reason: 'sample' });
    await handlers.load();
    expect(await handlers.setFindingState(d)).toEqual({ ok: true, changed: true });
  });
  it('license checks with decisions: who, when and why reach the finding, with the server change id', async () => {
    s = await fakeServer({ flag: true, data: { 'acme/shop': chain('acme/shop', 1) }, checks: { 'acme/shop': [{ changeId: 'chg-1', checkedAt: '2026-12-05T10:00:00Z', findings: [{ path: 'a.ts', license: 'GPL-3.0-only', match: 100, source: 'declared in the file header', state: 'accepted', decidedBy: 'lee@acme.com', decidedAt: '2026-12-05T11:00:00Z', note: 'LEGAL-42' }] }] } });
    const r = await api(s.url).load({ org: 'a', now: NOW });
    expect(r.data.findings[0]).toMatchObject({ checkId: 'chg-1', state: 'accepted', decidedBy: 'lee@acme.com', decidedAt: '2026-12-05T11:00:00Z', note: 'LEGAL-42' });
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
  const deps = (records: ChainRecord[], d: Dialogs, keyDir: string, sample = false) => ({ dialogs: d, api: { records: async () => records }, signer: serverSigner({ sign: async (_repo: string, body: ReportBody) => serverSignature(body) }), now: () => NOW, isSample: () => sample });

  it('the report counts open flags only when every change was checked, otherwise null', async () => {
    const records = chain('acme/shop', 2);
    const run = async (checks: { changeId: string; findings: { path: string; license: string; match: number; source: string; state: string }[] }[] | undefined) => {
      const out = tmp();
      const d = { ...deps(records, dialogs(undefined, out), tmp()), api: { records: async () => records, licenseChecks: async () => checks } };
      expect((await runExportReport({ repo: 'acme/shop', includeSbom: false }, d)).ok).toBe(true);
      return (JSON.parse(readFileSync(join(out, 'acme-shop-report-2026-12-05.json'), 'utf8')) as SignedReport).body.counts.openLicenseFlags;
    };
    const f = { path: 'a.ts', license: 'GPL-3.0-only', match: 100, source: 'declared in the file header', state: 'open' };
    expect(await run(undefined)).toBeNull();
    expect(await run([{ changeId: 'chg-1', findings: [f] }])).toBeNull(); // one of two checked
    expect(await run([{ changeId: 'chg-1', findings: [f] }, { changeId: 'chg-2', findings: [] }])).toBe(1);
    expect(await run([{ changeId: 'chg-1', findings: [] }, { changeId: 'chg-2', findings: [] }])).toBe(0);
  });
  it('license decisions go into the signed report, which verifies; an older server that refuses the block gets a report without it, and the person is told (IDEA-1501)', async () => {
    const records = chain('acme/shop', 2);
    const f = (state: string, extra: object = {}) => ({ path: 'a.ts', license: 'MPL-2.0', match: 100, source: 'declared in the file header', state, ...extra });
    const checks = [{ changeId: 'chg-1', findings: [f('accepted', { decidedBy: 'dana@acme.com', decidedAt: '2026-12-04T09:00:00Z', note: 'dual licensed' })] }, { changeId: 'chg-2', findings: [] }];
    const read = (out: string) => JSON.parse(readFileSync(join(out, 'acme-shop-report-2026-12-05.json'), 'utf8')) as SignedReport;
    const withChecks = (out: string, sign: (repo: string, body: ReportBody) => Promise<unknown>) => ({ ...deps(records, dialogs(undefined, out), tmp()), api: { records: async () => records, licenseChecks: async () => checks }, signer: serverSigner({ sign } as never) });

    const out = tmp();
    const ok = await runExportReport({ repo: 'acme/shop', includeSbom: false }, withChecks(out, async (_r, body) => serverSignature(body)));
    expect(ok).toEqual({ ok: true, files: expect.any(Array) });
    expect(read(out).body.licenseFindings).toMatchObject({ v: 1, checked: 2, total: 2, open: 0, accepted: 1, items: [{ state: 'accepted', decidedBy: 'dana@acme.com', note: 'dual licensed' }] });
    expect(verifyReport(read(out), { records })).toEqual({ ok: true, problems: [] });

    const seen: boolean[] = [];
    const old = tmp();
    const r = await runExportReport({ repo: 'acme/shop', includeSbom: false }, withChecks(old, async (_r, body) => {
      seen.push('licenseFindings' in body);
      if ('licenseFindings' in body) throw new SignRefusedError('invalid_report', 400);
      return serverSignature(body);
    }));
    expect(seen).toEqual([true, false]);
    expect(r).toMatchObject({ ok: true, omitted: 'license_findings' });
    expect(read(old).body.licenseFindings).toBeUndefined();
    expect(verifyReport(read(old), { records }).ok).toBe(true);

    // another refusal is not the block's fault: it is not retried and nothing is written
    const no = tmp(); const calls: number[] = [];
    expect(await runExportReport({ repo: 'acme/shop', includeSbom: false }, withChecks(no, async () => { calls.push(1); throw new SignRefusedError('signing_not_configured', 503); }))).toMatchObject({ ok: false });
    expect(calls).toHaveLength(1);
    expect(readdirSync(no)).toEqual([]);
  });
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
  it('signed by the Ingot account service: the report says so, checks with the published key, and no key file is made on this computer', async () => {
    const work = tmp(); const out = tmp(); const records = chain('acme/shop', 2);
    await runExportReport({ repo: 'acme/shop', includeSbom: false, pdf: true }, deps(records, dialogs(undefined, out), work));
    const report = JSON.parse(readFileSync(join(out, 'acme-shop-report-2026-12-05.json'), 'utf8')) as SignedReport;
    expect(report.body.signedWith).toBe('ingot_server');
    expect(report.publicKey).toBe(serverSignature(report.body).publicKey);
    expect(verifyReport(report, { records, trustedKeyId: serverSignature(report.body).keyId })).toEqual({ ok: true, problems: [] });
    expect(readdirSync(work)).toEqual([]);
    expect(readFileSync(join(out, 'acme-shop-report-2026-12-05.pdf')).toString('latin1')).toContain('Signed by the Ingot account service');
    expect(JSON.stringify(report)).not.toContain('PRIVATE');
  });
  it('a server that refuses to sign gives a readable message and nothing is written', async () => {
    const work = tmp(); const out = tmp(); const records = chain('acme/shop', 2);
    const refuse = (code: string) => ({ ...deps(records, dialogs(undefined, out), work), signer: serverSigner({ sign: async () => { throw new SignRefusedError(code, 503); } }) });
    expect(await runExportReport({ repo: 'acme/shop', includeSbom: false }, refuse('signing_not_configured'))).toMatchObject({ ok: false, reason: 'error', message: expect.stringContaining('not set up on the Ingot server') });
    expect(await runExportReport({ repo: 'acme/shop', includeSbom: false }, refuse('chain_changed'))).toMatchObject({ ok: false, message: expect.stringContaining('Try again') });
    expect(readdirSync(out)).toEqual([]);
  });
  it('a signature that does not belong to the report is not written', async () => {
    const work = tmp(); const out = tmp(); const records = chain('acme/shop', 2);
    const wrong = { ...deps(records, dialogs(undefined, out), work), signer: serverSigner({ sign: async (_r: string, body: ReportBody) => ({ ...serverSignature(body), signature: Buffer.alloc(64).toString('base64') }) }) };
    expect(await runExportReport({ repo: 'acme/shop', includeSbom: false }, wrong)).toMatchObject({ ok: false, message: expect.stringContaining('bad_signature') });
    expect(readdirSync(out)).toEqual([]);
  });
  it('own key (enterprise, off unless chosen): signs with the customer file, never creates or changes it', async () => {
    const work = tmp(); const out = tmp(); const records = chain('acme/shop', 2);
    const keyFile = join(work, 'own.pem');
    const missing = { ...deps(records, dialogs(undefined, out), work), signer: ownKeySigner(keyFile) };
    expect(await runExportReport({ repo: 'acme/shop', includeSbom: false }, missing)).toMatchObject({ ok: false, message: expect.stringContaining('was not found') });
    expect(readdirSync(work)).toEqual([]);
    const own = generateSigningKey();
    writeFileSync(keyFile, own.privateKey, { mode: 0o600 });
    expect(await runExportReport({ repo: 'acme/shop', includeSbom: false, pdf: true }, missing)).toMatchObject({ ok: true });
    const report = JSON.parse(readFileSync(join(out, 'acme-shop-report-2026-12-05.json'), 'utf8')) as SignedReport;
    expect(report.body.signedWith).toBe('own_key');
    expect(report.publicKey.trim()).toBe(own.publicKey.trim());
    expect(verifyReport(report, { records }).ok).toBe(true);
    expect(readFileSync(join(out, 'acme-shop-report-2026-12-05.pdf')).toString('latin1')).toContain('own key');
    expect(readFileSync(keyFile, 'utf8')).toBe(own.privateKey);
  });
  it('the signer is the server unless the customer sets their own key file', () => {
    const api = { sign: async () => serverSignature({} as ReportBody) };
    expect(chooseSigner({}, api).kind).toBe('ingot_server');
    expect(chooseSigner({ LEDGER_OWN_SIGNING_KEY_FILE: '  ' }, api).kind).toBe('ingot_server');
    expect(chooseSigner({ LEDGER_OWN_SIGNING_KEY_FILE: '/keys/own.pem' }, api).kind).toBe('own_key');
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

const PLANS = {
  bronze: { tier: 'preview', label: 'Bronze', record: false, sbom: false, licenseCheck: false, signedReport: false, pdf: false, teamChain: false, adminView: false, ownKey: false, auditExport: false },
  silver: { tier: 'lite', label: 'Silver', record: true, sbom: true, licenseCheck: false, signedReport: false, pdf: false, teamChain: false, adminView: false, ownKey: false, auditExport: false },
  gold: { tier: 'full', label: 'Gold', record: true, sbom: true, licenseCheck: true, signedReport: true, pdf: true, teamChain: false, adminView: false, ownKey: false, auditExport: false },
  enterprise: { tier: 'enterprise', label: 'Enterprise', record: true, sbom: true, licenseCheck: true, signedReport: true, pdf: true, teamChain: true, adminView: true, ownKey: true, auditExport: true },
};

describe('plans (IDEA-1450)', () => {
  const setup = async (plan: keyof typeof PLANS, signer?: (url: string) => ReturnType<typeof serverSigner>) => {
    const records = chain('acme/shop', 2);
    const s = await fakeServer({ flag: true, data: { 'acme/shop': records }, plan: PLANS[plan] });
    const out = tmp(); const work = tmp();
    const lock = join(work, 'package-lock.json');
    writeFileSync(lock, readFileSync(new URL('../../../packages/core/test/fixtures/package-lock.json', import.meta.url)));
    const h = createLedgerHandlers({ api: api(s.url), account: async () => 'dana@acme.com', dialogs: { pickLockfiles: async () => [lock], pickFolder: async () => out }, signer: signer ? signer(s.url) : serverSigner(api(s.url)), now: () => NOW });
    return { s, h, out, records, close: () => new Promise<void>((r) => s.server.close(() => r())) };
  };

  it('Bronze: a preview with sample data, told why; nothing can be exported', async () => {
    const t = await setup('bronze');
    const loaded = await t.h.load();
    expect(loaded).toMatchObject({ source: 'sample', reason: 'plan' });
    expect(loaded.data.entitlements?.label).toBe('Bronze');
    expect(loaded.data.sample).toBe(true);
    expect(await t.h.exportSbom('acme/shop')).toMatchObject({ ok: false, reason: 'sample' });
    expect(t.s.calls.some((c) => c.includes('/v1/ledger/records'))).toBe(false);
    await t.close();
  });
  it('Silver (Lite): real records and the SBOM, no signed report and no PDF, said plainly; the server is not even asked', async () => {
    const t = await setup('silver');
    expect(await t.h.load()).toMatchObject({ source: 'server' });
    expect(await t.h.exportSbom('acme/shop')).toMatchObject({ ok: true });
    const report = await t.h.exportReport({ repo: 'acme/shop', includeSbom: false });
    expect(report).toMatchObject({ ok: false, reason: 'plan', message: expect.stringContaining('Included from Gold.') });
    expect(await t.h.exportReport({ repo: 'acme/shop', includeSbom: false, pdf: true })).toMatchObject({ ok: false, reason: 'plan' });
    expect(t.s.calls).not.toContain('POST /v1/ledger/sign');
    expect(readdirSync(t.out).every((f) => f.includes('sbom'))).toBe(true);
    await t.close();
  });
  it('Gold: signed report and PDF; an own key is an Enterprise option and is refused', async () => {
    const t = await setup('gold');
    await t.h.load();
    expect(await t.h.exportReport({ repo: 'acme/shop', includeSbom: false, pdf: true })).toMatchObject({ ok: true });
    await t.close();
    const own = generateSigningKey();
    const keyFile = join(tmp(), 'own.pem');
    writeFileSync(keyFile, own.privateKey);
    const t2 = await setup('gold', () => ownKeySigner(keyFile));
    await t2.h.load();
    expect(await t2.h.exportReport({ repo: 'acme/shop', includeSbom: false })).toMatchObject({ ok: false, reason: 'plan', message: expect.stringContaining('Enterprise option') });
    expect(readdirSync(t2.out)).toEqual([]);
    await t2.close();
  });
  it('Enterprise: the own key signs', async () => {
    const own = generateSigningKey();
    const keyFile = join(tmp(), 'own.pem');
    writeFileSync(keyFile, own.privateKey);
    const t = await setup('enterprise', () => ownKeySigner(keyFile));
    await t.h.load();
    expect(await t.h.exportReport({ repo: 'acme/shop', includeSbom: false })).toMatchObject({ ok: true });
    const written = readdirSync(t.out).find((f) => f.endsWith('.json'))!;
    expect((JSON.parse(readFileSync(join(t.out, written), 'utf8')) as SignedReport).body.signedWith).toBe('own_key');
    await t.close();
  });
  it('a server that does not know plans limits nothing', async () => {
    const t = await setup('gold');
    await t.close();
    const records = chain('acme/shop', 1);
    const old = await fakeServer({ flag: true, data: { 'acme/shop': records } });
    const loaded = await api(old.url).load({ org: 'a', now: NOW });
    expect(loaded).toMatchObject({ source: 'server' });
    expect(loaded.data.entitlements).toBeUndefined();
    await new Promise<void>((r) => old.server.close(() => r()));
  });
});

describe('handlers', () => {
  it('exports stay refused until real records were loaded, and load on the flag-off server keeps them refused', async () => {
    const off = await fakeServer({ flag: false, data: {} });
    const out = tmp();
    const h = createLedgerHandlers({ api: api(off.url), account: async () => 'dana@acme.com', dialogs: { pickLockfiles: async () => undefined, pickFolder: async () => out }, signer: serverSigner(api(off.url)), now: () => NOW });
    expect(await h.exportReport({ repo: 'acme/shop', includeSbom: false })).toMatchObject({ ok: false, reason: 'sample' });
    expect((await h.load()).source).toBe('sample');
    expect(await h.exportSbom('acme/shop')).toMatchObject({ ok: false, reason: 'sample' });
    await new Promise<void>((r) => off.server.close(() => r()));
  });
  it('after a real load the export runs', async () => {
    const records = chain('acme/shop', 2);
    const on = await fakeServer({ flag: true, data: { 'acme/shop': records } });
    const out = tmp();
    const h = createLedgerHandlers({ api: api(on.url), account: async () => 'dana@acme.com', dialogs: { pickLockfiles: async () => undefined, pickFolder: async () => out }, signer: serverSigner(api(on.url)), now: () => NOW });
    const loaded = await h.load();
    expect(loaded).toMatchObject({ source: 'server' });
    expect(loaded.data.org).toBe('acme.com');
    expect(await h.exportReport({ repo: 'acme/shop', includeSbom: false })).toMatchObject({ ok: true });
    // signed through the real HTTP call to the (fake) server
    const written = readdirSync(out).find((f) => f.endsWith('.json'))!;
    const report = JSON.parse(readFileSync(join(out, written), 'utf8')) as SignedReport;
    expect(verifyReport(report, { records })).toEqual({ ok: true, problems: [] });
    expect(on.calls).toContain('POST /v1/ledger/sign');
    await new Promise<void>((r) => on.server.close(() => r()));
  });
  it('the server has no signing key: the export says so and writes nothing', async () => {
    const records = chain('acme/shop', 2);
    const on = await fakeServer({ flag: true, data: { 'acme/shop': records }, signing: false });
    const out = tmp();
    const h = createLedgerHandlers({ api: api(on.url), account: async () => 'dana@acme.com', dialogs: { pickLockfiles: async () => undefined, pickFolder: async () => out }, signer: serverSigner(api(on.url)), now: () => NOW });
    await h.load();
    expect(await h.exportReport({ repo: 'acme/shop', includeSbom: false })).toMatchObject({ ok: false, message: expect.stringContaining('not set up on the Ingot server') });
    expect(readdirSync(out)).toEqual([]);
    await new Promise<void>((r) => on.server.close(() => r()));
  });
  it('labels the organisation from the email', () => {
    expect(orgLabel('dana@acme.com')).toBe('acme.com');
    expect(orgLabel(undefined)).toBe('Your account');
    expect(orgLabel('no-at-sign')).toBe('Your account');
  });
});
