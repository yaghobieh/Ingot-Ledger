import { describe, expect, it } from 'vitest';
import { AUDIT_IMPORT_MARK, CAPTURE_POINTS, CAPTURE_SOURCES, draftProblems, fromAuditImport, fromIngotReview, fromReviewTray, fromZaprex, hashPrompt, isImported, sendDraft, type CaptureClient, type FetchLike, type LedgerDraft } from '../src/capture.js';

const HASH_OF_ABC = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';

describe('prompt hash', () => {
  it('is a plain SHA-256 and never contains the prompt', async () => {
    expect(await hashPrompt('abc')).toBe(HASH_OF_ABC);
    expect(await hashPrompt('secret plan')).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe('adapters', () => {
  const base = { repo: 'acme/shop', model: 'Blaze Fast', prompt: 'abc', contextFiles: [' a.ts ', 'a.ts', ''], edits: [{ path: ' a.ts', added: 3, removed: 1 }], commit: 'ABCDEF1' };

  it('review tray: the person who accepted is reviewer and approver by default', async () => {
    const d = await fromReviewTray({ ...base, changeId: 'chg-1', acceptedBy: 'dana@acme.com' });
    expect(d).toMatchObject({ source: 'ide_review_tray', agent: 'IDE agent', reviewer: 'dana@acme.com', approver: 'dana@acme.com', promptHash: HASH_OF_ABC, commit: 'abcdef1' });
    expect(d.contextFiles).toEqual(['a.ts']);
    expect(d.edits).toEqual([{ path: 'a.ts', added: 3, removed: 1 }]);
    expect(draftProblems(d)).toEqual([]);
  });
  it('review tray: a second approver is kept', async () => {
    expect((await fromReviewTray({ ...base, changeId: 'c', acceptedBy: 'a', approvedBy: 'b' })).approver).toBe('b');
  });
  it('zaprex: no human review stays empty, it is not filled in', async () => {
    const d = await fromZaprex({ ...base, runId: 'r42' });
    expect(d).toMatchObject({ source: 'zaprex', changeId: 'zaprex-r42', agent: 'Zaprex', reviewer: '', approver: '' });
    expect(draftProblems(d)).toEqual([]);
  });
  it('ingot review: the change id follows the pull request', async () => {
    const d = await fromIngotReview({ ...base, prNumber: 412, prUrl: 'https://github.com/acme/shop/pull/412', agent: 'IDE agent', reviewer: 'dana', approver: 'lee' });
    expect(d).toMatchObject({ source: 'ingot_review', changeId: 'pr-acme/shop#412', reviewer: 'dana', approver: 'lee' });
    expect(draftProblems(d)).toEqual([]);
  });
  it('ingot review: aiMade false is carried, true is left out of the draft', async () => {
    const e = { ...base, prNumber: 7, prUrl: 'https://github.com/acme/shop/pull/7', agent: 'Ingot Review', reviewer: '', approver: '' };
    expect((await fromIngotReview({ ...e, aiMade: false })).aiMade).toBe(false);
    expect('aiMade' in (await fromIngotReview({ ...e, aiMade: true }))).toBe(false);
    expect('aiMade' in (await fromIngotReview(e))).toBe(false);
  });
  it('audit import: marked as imported, with a hash of the entry and not of a prompt', async () => {
    const e = { repo: 'acme/shop', entryId: 'e1', model: 'Blaze', agent: 'Rex', actor: 'dana', at: '2026-12-01T10:00:00Z' };
    const d = await fromAuditImport(e);
    expect(d.agentVersion).toBe(AUDIT_IMPORT_MARK);
    expect(isImported(d)).toBe(true);
    expect(d.promptHash).toMatch(/^[0-9a-f]{64}$/);
    expect(d.promptHash).toBe((await fromAuditImport(e)).promptHash);
    expect(draftProblems(d)).toEqual([]);
    expect(isImported(await fromZaprex({ ...base, runId: 'x' }))).toBe(false);
  });
  it('lists one capture point per source', () => {
    expect(CAPTURE_POINTS.map((p) => p.source)).toEqual([...CAPTURE_SOURCES]);
  });
});

describe('draftProblems follow the server rules', () => {
  const ok: LedgerDraft = { repo: 'acme/shop', source: 'zaprex', changeId: 'c', model: 'm', modelRevision: '', agent: 'a', agentVersion: '', promptHash: HASH_OF_ABC, contextFiles: [], edits: [], reviewer: '', approver: '', commit: '', prUrl: '' };
  it('accepts a minimal draft', () => expect(draftProblems(ok)).toEqual([]));
  it.each([
    ['invalid_repo', { repo: 'shop' }],
    ['invalid_source', { source: 'other' as never }],
    ['invalid_prompt_hash', { promptHash: 'My prompt text' }],
    ['invalid_prompt_hash', { promptHash: HASH_OF_ABC.toUpperCase() }],
    ['invalid_commit', { commit: 'xyz' }],
    ['invalid_pr_url', { prUrl: 'http://insecure' }],
    ['invalid_change_id', { changeId: '' }],
    ['invalid_model', { model: '' }],
    ['invalid_agent', { agent: 'a\nb' }],
    ['invalid_edits', { edits: [{ path: 'a', added: -1, removed: 0 }] }],
    ['invalid_context_files', { contextFiles: [''] }],
  ])('reports %s', (code, patch) => expect(draftProblems({ ...ok, ...patch })).toContain(code));
});

describe('sendDraft', () => {
  const draft: LedgerDraft = { repo: 'acme/shop', source: 'zaprex', changeId: 'c', model: 'm', modelRevision: '', agent: 'a', agentVersion: '', promptHash: HASH_OF_ABC, contextFiles: [], edits: [], reviewer: '', approver: '', commit: '', prUrl: '' };
  const client = (f: FetchLike): CaptureClient => ({ baseUrl: 'https://api.example.com/', token: () => 'tok', fetch: f });

  it('posts the draft with the account token and returns the sequence and hash', async () => {
    let seen: { url: string; init: Parameters<FetchLike>[1] } | undefined;
    const r = await sendDraft(client(async (url, init) => { seen = { url, init }; return { status: 201, json: async () => ({ record: { seq: 7, hash: 'h' } }) }; }), draft);
    expect(r).toEqual({ ok: true, seq: 7, hash: 'h' });
    expect(seen?.url).toBe('https://api.example.com/v1/ledger/records');
    expect(seen?.init.headers.authorization).toBe('Bearer tok');
    expect(JSON.parse(seen?.init.body ?? '{}')).toEqual(draft);
  });
  it('does not call the network for an invalid draft', async () => {
    let called = false;
    const r = await sendDraft(client(async () => { called = true; return { status: 201, json: async () => ({}) }; }), { ...draft, repo: 'x' });
    expect(r).toEqual({ ok: false, reason: 'invalid', problems: ['invalid_repo'] });
    expect(called).toBe(false);
  });
  it('maps 401, 404 (flag off), a server code, and a network failure', async () => {
    const answer = (status: number, body: unknown = {}) => client(async () => ({ status, json: async () => body }));
    expect(await sendDraft(answer(401), draft)).toEqual({ ok: false, reason: 'signed_out' });
    expect(await sendDraft(answer(404, { error: 'not_found' }), draft)).toEqual({ ok: false, reason: 'disabled' });
    expect(await sendDraft(answer(400, { error: 'invalid_repo' }), draft)).toEqual({ ok: false, reason: 'rejected', code: 'invalid_repo' });
    expect(await sendDraft(client(async () => { throw new Error('offline'); }), draft)).toEqual({ ok: false, reason: 'unreachable' });
  });
});
