import { createHash } from 'node:crypto';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { CHAIN_GENESIS, canonicalJson, generateSigningKey, recordHash, signReport, verifyChain, type ChainRecord, type ReportBody } from '@ingot-ledger/core/report';

/**
 * A small stand-in for the Ledger routes of ingot-server, for the smoke test and for trying the app without the real server. It keeps the same
 * contract (paths, status codes, the hash chain, the Ed25519 signature) and nothing else: no database, no accounts. The signing key is made
 * fresh for each start and never written anywhere. Only for local use.
 */
export interface FakeLedgerServer {
  url: string;
  token: string;
  close(): Promise<void>;
}

const OWNER = '00000000-0000-4000-8000-000000000001';

const readBody = (req: IncomingMessage): Promise<unknown> =>
  new Promise((resolve) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => { try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch { resolve(undefined); } });
  });

export async function startFakeLedgerServer(opts: { token?: string; tier?: 'preview' | 'lite' | 'full' } = {}): Promise<FakeLedgerServer> {
  const token = opts.token ?? 'smoke-token';
  const tier = opts.tier ?? 'full';
  const key = generateSigningKey();
  const chains = new Map<string, ChainRecord[]>();
  const send = (res: ServerResponse, status: number, body: unknown) => { res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify(body)); };

  const server: Server = createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://local');
    if (url.pathname === '/v1/ledger/signing-key' && req.method === 'GET') {
      const keyId = createHash('sha256').update(key.publicKey.trim()).digest('hex').slice(0, 16);
      return send(res, 200, { alg: 'Ed25519', publicKey: key.publicKey, keyId });
    }
    if (req.headers.authorization !== `Bearer ${token}`) return send(res, 401, { error: 'unauthorized' });
    const full = tier === 'full';
    if (url.pathname === '/v1/ledger/entitlements') {
      const e = { tier, label: tier === 'full' ? 'Gold' : tier === 'lite' ? 'Silver' : 'Bronze', record: tier !== 'preview', sbom: tier !== 'preview', licenseCheck: full, signedReport: full, pdf: full, teamChain: false, adminView: false, ownKey: false, auditExport: false };
      return send(res, 200, { entitlements: e });
    }
    if (url.pathname === '/v1/ledger/repos') return send(res, 200, { repos: [...chains.keys()].sort() });
    if (url.pathname === '/v1/ledger/records' && req.method === 'GET') {
      const rows = chains.get(url.searchParams.get('repo') ?? '') ?? [];
      const after = Number(url.searchParams.get('after') ?? 0);
      const limit = Math.min(1000, Number(url.searchParams.get('limit') ?? 1000));
      const page = rows.filter((r) => r.seq > after).slice(0, limit);
      const last = page[page.length - 1];
      return send(res, 200, { records: page, nextAfter: last && rows.some((r) => r.seq > last.seq) ? last.seq : null });
    }
    if (url.pathname === '/v1/ledger/records' && req.method === 'POST') {
      const d = (await readBody(req)) as Record<string, unknown> | undefined;
      if (!d || typeof d.repo !== 'string' || typeof d.changeId !== 'string') return send(res, 400, { error: 'invalid_request' });
      if (tier === 'preview') return send(res, 403, { error: 'plan_required' });
      const rows = chains.get(d.repo) ?? [];
      const prev = rows[rows.length - 1];
      const base = {
        seq: (prev?.seq ?? 0) + 1, ts: new Date().toISOString(), ownerId: OWNER, repo: d.repo, userId: OWNER, source: String(d.source ?? ''), changeId: d.changeId,
        model: d.model, modelRevision: d.modelRevision, agent: d.agent, agentVersion: d.agentVersion, promptHash: d.promptHash, contextFiles: d.contextFiles ?? [], edits: d.edits ?? [],
        reviewer: d.reviewer, approver: d.approver, commit: d.commit, prUrl: d.prUrl, ...(d.aiMade === false ? { aiMade: false } : {}), prevHash: prev?.hash ?? CHAIN_GENESIS,
      };
      const record: ChainRecord = { ...base, hash: recordHash(base as Omit<ChainRecord, 'hash'>) };
      chains.set(d.repo, [...rows, record]);
      return send(res, 201, { record });
    }
    if (url.pathname === '/v1/ledger/sign' && req.method === 'POST') {
      if (!full) return send(res, 403, { error: 'plan_required' });
      const b = (await readBody(req)) as { repo?: string; body?: ReportBody } | undefined;
      const rows = chains.get(b?.repo ?? '') ?? [];
      if (!b?.body || rows.length === 0) return send(res, rows.length === 0 ? 404 : 400, { error: rows.length === 0 ? 'no_records' : 'invalid_report' });
      if (!verifyChain(rows).ok) return send(res, 409, { error: 'chain_broken' });
      const head = rows[rows.length - 1]!.hash;
      if (b.body.chain.head !== head || b.body.chain.records !== rows.length) return send(res, 409, { error: 'chain_changed' });
      const { chain: _chain, ...rest } = b.body;
      const signed = signReport(rest, rows, key.privateKey);
      if (canonicalJson(signed.body) !== canonicalJson(b.body)) return send(res, 400, { error: 'invalid_report' });
      return send(res, 200, { bodyHash: signed.bodyHash, alg: signed.alg, signature: signed.signature, publicKey: signed.publicKey, keyId: signed.keyId });
    }
    return send(res, 404, { error: 'not_found' });
  });

  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
  const { port } = server.address() as AddressInfo;
  return { url: `http://127.0.0.1:${port}`, token, close: () => new Promise((ok) => { server.close(() => ok()); server.closeAllConnections(); }) };
}
