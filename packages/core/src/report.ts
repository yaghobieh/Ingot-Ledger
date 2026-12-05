import { createHash, createPrivateKey, createPublicKey, sign, verify, generateKeyPairSync } from 'node:crypto';
import type { LicenseFindingsBlock } from './model.js';

/**
 * Signed, tamper-evident report of Ledger (IDEA-1422). Node only (it uses node:crypto), so it is a separate entry point
 * `@ingot-ledger/core/report` and is not part of the renderer bundle.
 *
 * Two things protect a report: the hash chain of the repo (each record holds the hash of the one before it, the same chain
 * ingot-server writes) and an Ed25519 signature over the canonical JSON of the report body. Anyone with the report can check both offline.
 */

export const CHAIN_GENESIS = '0'.repeat(64);

/** Same canonical JSON as ingot-server (keys sorted, undefined dropped), so hashes agree on both sides. */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, item]) => item !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${canonicalJson(item)}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

const sha256 = (text: string): string => createHash('sha256').update(text).digest('hex');

/** One record of the chain as the server returns it (IDEA-1418). The hash covers every field below except `id` and `hash`. */
export interface ChainRecord {
  seq: number;
  ts: string;
  ownerId: string;
  repo: string;
  userId: string;
  source: string;
  changeId: string;
  model?: unknown;
  modelRevision?: unknown;
  agent?: unknown;
  agentVersion?: unknown;
  promptHash?: unknown;
  contextFiles?: unknown;
  edits?: unknown;
  reviewer?: unknown;
  approver?: unknown;
  commit?: unknown;
  prUrl?: unknown;
  /** Absent on records older than IDEA-1441: those are AI-made. */
  aiMade?: unknown;
  prevHash: string;
  hash: string;
}

export function recordHash(r: Omit<ChainRecord, 'hash'>): string {
  const fields: unknown[] = [r.prevHash, r.ts, r.ownerId, r.repo, r.seq, r.userId, r.source, r.changeId, r.model, r.modelRevision, r.agent, r.agentVersion, r.promptHash, r.contextFiles, r.edits, r.reviewer, r.approver, r.commit, r.prUrl];
  // Same rule as the server: the flag is appended only when false, so every older record keeps its hash.
  if (r.aiMade === false) fields.push(false);
  return sha256(canonicalJson(fields));
}

export interface ChainCheck {
  ok: boolean;
  checked: number;
  brokenAt?: number;
  /** The first record is not the first of the repo; the chain is checked from there on. */
  partial?: boolean;
}

/** Walks the records in order: each link must point at the hash before it, each seq follows the one before, each hash must match its content. */
export function verifyChain(records: readonly ChainRecord[]): ChainCheck {
  let prev = records[0]?.prevHash ?? CHAIN_GENESIS;
  let seq = records[0]?.seq ?? 1;
  const partial = prev !== CHAIN_GENESIS;
  let checked = 0;
  for (const r of records) {
    if (r.prevHash !== prev || r.seq !== seq || recordHash(r) !== r.hash) return { ok: false, brokenAt: r.seq, checked, ...(partial ? { partial } : {}) };
    prev = r.hash;
    seq += 1;
    checked += 1;
  }
  return { ok: true, checked, ...(partial ? { partial } : {}) };
}

export interface ReportBody {
  version: 1;
  repo: string;
  release: string;
  period: string;
  createdAt: string;
  /** Last record of the chain at the time of the report, and how many records it covers. */
  chain: { head: string; records: number; firstSeq: number; lastSeq: number };
  /** `openLicenseFlags` is null when the license check was not run: a report must not say "0 flags" about something nobody checked. */
  counts: { changes: number; reviewed: number; openLicenseFlags: number | null; components: number; unlicensed: number; /** Reviewed changes with no Ingot agent marker, left out of `changes` (IDEA-1441). Present only when there are some, so older reports read the same. */ unmarkedReviews?: number };
  /** SHA-256 of each exported file (the SBOMs), so the report vouches for them. */
  files: { name: string; sha256: string }[];
  /** Who signed: the Ingot account service (its public key is published) or the customer's own key (enterprise). Absent on older reports (a local interim key). */
  signedWith?: 'ingot_server' | 'own_key';
  /** Optional (IDEA-1501): the license findings and the decisions on them. Absent on older reports and when no change was license-checked. */
  licenseFindings?: LicenseFindingsBlock;
}

export interface SignedReport {
  body: ReportBody;
  /** SHA-256 of the canonical body. */
  bodyHash: string;
  alg: 'Ed25519';
  /** Base64 signature over the body hash. */
  signature: string;
  /** Public key, PEM (SPDX). */
  publicKey: string;
  /** First 16 hex digits of the SHA-256 of the public key, for humans to compare. */
  keyId: string;
}

const keyIdOf = (publicKeyPem: string): string => sha256(publicKeyPem.trim()).slice(0, 16);

/** The chain part of a body, computed from the records (they must be a checked, non-empty run). */
export function chainSummary(records: readonly ChainRecord[]): ReportBody['chain'] {
  const last = records[records.length - 1];
  const first = records[0];
  if (!first || !last) throw new Error('A report needs at least one record.');
  return { head: last.hash, records: records.length, firstSeq: first.seq, lastSeq: last.seq };
}

/** Build the report for a repo. Refuses to sign when the chain is broken: a report must not vouch for a record that was changed. */
/** The body as signed, with the chain part computed from the records. */
export function reportBody(body: Omit<ReportBody, 'chain'>, records: readonly ChainRecord[]): ReportBody {
  const check = verifyChain(records);
  if (!check.ok) throw new Error(`The record chain is broken at record ${check.brokenAt}. A report cannot be signed.`);
  return { ...body, chain: chainSummary(records) };
}

/** A signature made elsewhere (the Ingot account service) put together with its body. Not trusted until `verifyReport` passes. */
export function assembleSignedReport(body: ReportBody, sig: { bodyHash: string; alg: string; signature: string; publicKey: string; keyId: string }): SignedReport {
  if (sig.alg !== 'Ed25519') throw new Error(`Unsupported signature algorithm ${sig.alg}.`);
  return { body, bodyHash: sig.bodyHash, alg: 'Ed25519', signature: sig.signature, publicKey: sig.publicKey, keyId: sig.keyId };
}

export function signReport(body: Omit<ReportBody, 'chain'>, records: readonly ChainRecord[], privateKeyPem: string): SignedReport {
  const check = verifyChain(records);
  if (!check.ok) throw new Error(`The record chain is broken at record ${check.brokenAt}. A report cannot be signed.`);
  const full: ReportBody = { ...body, chain: chainSummary(records) };
  const bodyHash = sha256(canonicalJson(full));
  const priv = createPrivateKey(privateKeyPem);
  const publicKey = createPublicKey(priv).export({ type: 'spki', format: 'pem' }).toString();
  const signature = sign(null, Buffer.from(bodyHash, 'hex'), priv).toString('base64');
  return { body: full, bodyHash, alg: 'Ed25519', signature, publicKey, keyId: keyIdOf(publicKey) };
}

export type ReportProblem = 'body_changed' | 'bad_signature' | 'key_mismatch' | 'chain_broken' | 'chain_head_differs' | 'chain_range_differs';
export interface ReportCheck {
  ok: boolean;
  problems: ReportProblem[];
}

/**
 * Check a signed report offline. Without `records` it proves the body is the one that was signed and by which key.
 * With `records` it also proves the chain is intact and is the chain the report names. Pass `trustedKeyId` to make sure it is your key.
 */
export function verifyReport(report: SignedReport, opts: { records?: readonly ChainRecord[]; trustedKeyId?: string } = {}): ReportCheck {
  const problems: ReportProblem[] = [];
  if (sha256(canonicalJson(report.body)) !== report.bodyHash) problems.push('body_changed');
  let signatureOk = false;
  try {
    signatureOk = verify(null, Buffer.from(report.bodyHash, 'hex'), createPublicKey(report.publicKey), Buffer.from(report.signature, 'base64'));
  } catch {
    signatureOk = false;
  }
  if (!signatureOk) problems.push('bad_signature');
  if (keyIdOf(report.publicKey) !== report.keyId || (opts.trustedKeyId !== undefined && opts.trustedKeyId !== report.keyId)) problems.push('key_mismatch');
  if (opts.records) {
    if (!verifyChain(opts.records).ok) problems.push('chain_broken');
    else {
      const s = opts.records.length ? chainSummary(opts.records) : undefined;
      if (!s || s.head !== report.body.chain.head) problems.push('chain_head_differs');
      else if (s.records !== report.body.chain.records || s.firstSeq !== report.body.chain.firstSeq || s.lastSeq !== report.body.chain.lastSeq) problems.push('chain_range_differs');
    }
  }
  return { ok: problems.length === 0, problems };
}

/** A new signing key pair as PEM. For tests and for the first run; where the private key is kept is decided by the app, and it does not use an OS key store. */
export function generateSigningKey(): { privateKey: string; publicKey: string } {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  return { privateKey: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(), publicKey: publicKey.export({ type: 'spki', format: 'pem' }).toString() };
}

/** SHA-256 of a file's text, for `files` in the body. */
export const fileDigest = (name: string, text: string): { name: string; sha256: string } => ({ name, sha256: sha256(text) });
