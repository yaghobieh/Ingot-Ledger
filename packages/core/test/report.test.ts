import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CHAIN_GENESIS, canonicalJson, chainSummary, fileDigest, generateSigningKey, recordHash, signReport, verifyChain, verifyReport, type ChainRecord, type ReportBody } from '../src/report.js';

function makeChain(n: number): ChainRecord[] {
  const out: ChainRecord[] = [];
  let prev = CHAIN_GENESIS;
  for (let i = 1; i <= n; i++) {
    const base = { seq: i, ts: `2026-12-0${i}T10:00:00Z`, ownerId: 'o1', repo: 'acme/shop', userId: 'u1', source: 'ide', changeId: `chg-${i}`, model: 'blaze', promptHash: 'ab'.repeat(32), edits: [{ path: 'a.ts', added: 3, removed: 1 }], prevHash: prev };
    const hash = recordHash(base);
    out.push({ ...base, hash });
    prev = hash;
  }
  return out;
}

const body: Omit<ReportBody, 'chain'> = {
  version: 1,
  repo: 'acme/shop',
  release: '2.4.0',
  period: 'Q4 2026',
  createdAt: '2026-12-05T10:00:00Z',
  counts: { changes: 3, reviewed: 3, openLicenseFlags: 0, components: 12, unlicensed: 1 },
  files: [fileDigest('sbom.cdx.json', '{}\n')],
};

describe('canonical json and chain', () => {
  it('sorts keys and drops undefined', () => {
    expect(canonicalJson({ b: 1, a: [2, { d: undefined, c: 3 }] })).toBe('{"a":[2,{"c":3}],"b":1}');
  });
  it('accepts an intact chain, also a page from the middle', () => {
    const chain = makeChain(4);
    expect(verifyChain(chain)).toEqual({ ok: true, checked: 4 });
    expect(verifyChain(chain.slice(2))).toEqual({ ok: true, checked: 2, partial: true });
  });
  it('finds an edited record, a removed record and a reordered pair', () => {
    const chain = makeChain(4);
    expect(verifyChain(chain.map((r, i) => (i === 1 ? { ...r, model: 'other' } : r))).brokenAt).toBe(2);
    expect(verifyChain([chain[0]!, chain[2]!, chain[3]!]).brokenAt).toBe(3);
    expect(verifyChain([chain[1]!, chain[0]!, chain[2]!]).ok).toBe(false);
  });
});

describe('signed report', () => {
  const key = generateSigningKey();
  const chain = makeChain(3);
  const report = signReport(body, chain, key.privateKey);

  it('signs and verifies, with and without the records', () => {
    expect(report.body.chain).toEqual({ head: chain[2]!.hash, records: 3, firstSeq: 1, lastSeq: 3 });
    expect(verifyReport(report)).toEqual({ ok: true, problems: [] });
    expect(verifyReport(report, { records: chain, trustedKeyId: report.keyId }).ok).toBe(true);
  });
  it('survives a JSON round trip, which is how it is shared', () => {
    expect(verifyReport(JSON.parse(JSON.stringify(report))).ok).toBe(true);
  });
  it('detects a changed body, even when the hash is recomputed by the attacker', () => {
    const forged = JSON.parse(JSON.stringify(report));
    forged.body.counts.openLicenseFlags = 7;
    expect(verifyReport(forged).problems).toContain('body_changed');
    forged.bodyHash = signReport({ ...body, counts: forged.body.counts }, chain, generateSigningKey().privateKey).bodyHash;
    expect(verifyReport(forged).problems).toContain('bad_signature');
  });
  it('detects a swapped key and an untrusted key', () => {
    const other = generateSigningKey();
    expect(verifyReport({ ...report, publicKey: other.publicKey }).ok).toBe(false);
    expect(verifyReport(report, { trustedKeyId: 'ffffffffffffffff' }).problems).toEqual(['key_mismatch']);
  });
  it('detects records that were changed after signing, or a different chain', () => {
    const edited = chain.map((r, i) => (i === 0 ? { ...r, approver: 'nobody' } : r));
    expect(verifyReport(report, { records: edited }).problems).toEqual(['chain_broken']);
    expect(verifyReport(report, { records: makeChain(4) }).problems).toEqual(['chain_head_differs']);
    expect(verifyReport(report, { records: chain.slice(1) }).problems).toEqual(['chain_range_differs']);
  });
  it('refuses to sign over a broken chain or no records', () => {
    expect(() => signReport(body, chain.map((r, i) => (i === 1 ? { ...r, model: 'x' } : r)), key.privateKey)).toThrow(/broken at record 2/);
    expect(() => signReport(body, [], key.privateKey)).toThrow(/at least one record/);
    expect(() => chainSummary([])).toThrow();
  });
});

describe('license findings in the signed body (IDEA-1501)', () => {
  const key = generateSigningKey();
  const chain = makeChain(2);
  const block = { v: 1 as const, checked: 2, total: 2, open: 0, accepted: 1, rewritten: 0, items: [{ changeId: 'chg-1', path: 'a.ts', license: 'MPL-2.0', state: 'accepted' as const, decidedBy: 'dana@acme.com', decidedAt: '2026-12-04T09:00:00Z', note: 'dual licensed' }] };
  it('a report that carries the block signs, verifies and survives a JSON round trip', () => {
    const r = signReport({ ...body, licenseFindings: block }, chain, key.privateKey);
    expect(r.body.licenseFindings).toEqual(block);
    expect(verifyReport(JSON.parse(JSON.stringify(r)))).toEqual({ ok: true, problems: [] });
  });
  it('the block is covered by the signature: changing a decision is caught', () => {
    const r = JSON.parse(JSON.stringify(signReport({ ...body, licenseFindings: block }, chain, key.privateKey)));
    r.body.licenseFindings.items[0].state = 'rewritten';
    expect(verifyReport(r).problems).toContain('body_changed');
    const dropped = JSON.parse(JSON.stringify(signReport({ ...body, licenseFindings: block }, chain, key.privateKey)));
    delete dropped.body.licenseFindings;
    expect(verifyReport(dropped).problems).toContain('body_changed');
  });
  it('a report without the block (older apps) still verifies, as does a report from the server before this field existed', () => {
    expect(verifyReport(signReport(body, chain, key.privateKey)).ok).toBe(true);
  });
});

describe('aiMade in the hash', () => {
  it('true or absent keeps the older hash; false changes it and is covered by it', () => {
    const [r] = makeChain(1);
    const { hash: _h, ...base } = r!;
    expect(recordHash({ ...base, aiMade: true })).toBe(r!.hash);
    const human = { ...base, aiMade: false };
    const hash = recordHash(human);
    expect(hash).not.toBe(r!.hash);
    expect(verifyChain([{ ...human, hash }]).ok).toBe(true);
    expect(verifyChain([{ ...human, aiMade: true, hash }]).ok).toBe(false);
  });
});

describe('a report signed by the real ingot-server code (IDEA-1447)', () => {
  // Made once by ingot-server's signReportBody over three real records (one with aiMade false), with a throwaway test key. Two code bases,
  // one format: if either side changes canonical JSON, the record hash or the signing, this stops verifying.
  const golden = JSON.parse(readFileSync(new URL('./fixtures/server-signed-report.json', import.meta.url), 'utf8')) as { report: SignedReport; records: ChainRecord[] };
  it('verifies offline with its own public key and with the records', () => {
    expect(golden.records.some((r) => r.aiMade === false)).toBe(true);
    expect(verifyChain(golden.records)).toEqual({ ok: true, checked: 3 });
    expect(verifyReport(golden.report, { records: golden.records })).toEqual({ ok: true, problems: [] });
    expect(golden.report.body.signedWith).toBe('ingot_server');
  });
  it('a changed body, a wrong key id or a changed record is caught', () => {
    expect(verifyReport({ ...golden.report, body: { ...golden.report.body, counts: { ...golden.report.body.counts, changes: 99 } } }).problems).toContain('body_changed');
    expect(verifyReport(golden.report, { trustedKeyId: 'ffffffffffffffff' }).problems).toContain('key_mismatch');
    expect(verifyReport(golden.report, { records: golden.records.map((r, i) => (i === 1 ? { ...r, aiMade: true } : r)) }).problems).toContain('chain_broken');
  });
});
