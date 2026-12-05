import { describe, expect, it } from 'vitest';
import { buildLedgerData, inRange, searchChanges, type ServerRecord } from '../src/index.js';

const NOW = Date.parse('2026-12-05T12:00:00Z');
const rec = (over: Partial<ServerRecord> = {}): ServerRecord => ({ seq: 1, ts: '2026-12-04T10:00:00Z', repo: 'acme/shop', source: 'ingot_review', changeId: 'pr-acme/shop#1', model: 'Blaze', agent: 'Ingot Review', promptHash: 'ab'.repeat(32), reviewer: 'dana', approver: 'omer', commit: 'abc1234', hash: 'h1', ...over });

describe('gaps in the data the screens build', () => {
  it('names the repositories whose chain is broken, and says nothing when all are intact', () => {
    const ok = buildLedgerData({ org: 'a', now: NOW, repos: [{ repo: 'acme/shop', records: [rec()], chainOk: true }] });
    expect(ok.brokenRepos).toBeUndefined();
    const bad = buildLedgerData({ org: 'a', now: NOW, repos: [{ repo: 'acme/shop', records: [rec()], chainOk: true }, { repo: 'acme/api', records: [rec({ repo: 'acme/api', changeId: 'pr-acme/api#2' })], chainOk: false }] });
    expect(bad.chainOk).toBe(false);
    expect(bad.brokenRepos).toEqual(['acme/api']);
  });
  it('a timestamp that cannot be read does not hide the change from every range', () => {
    const data = buildLedgerData({ org: 'a', now: NOW, repos: [{ repo: 'acme/shop', records: [rec({ ts: 'not a date' })], chainOk: true }] });
    expect(data.changes[0]?.ageDays).toBe(0);
    expect(inRange(data.changes, '7d')).toHaveLength(1);
  });
  it('"All time" shows a change older than a quarter that the other ranges leave out', () => {
    const data = buildLedgerData({ org: 'a', now: NOW, repos: [{ repo: 'acme/shop', records: [rec({ ts: '2025-01-01T00:00:00Z' })], chainOk: true }] });
    expect(inRange(data.changes, 'quarter')).toHaveLength(0);
    expect(inRange(data.changes, 'all')).toHaveLength(1);
  });
});

describe('timeline times', () => {
  it('keep the full time of each record so the screens can show it in the person\'s zone, and none for one that cannot be read', () => {
    const data = buildLedgerData({ org: 'a', now: NOW, repos: [{ repo: 'acme/shop', records: [rec(), rec({ seq: 2, ts: 'junk', hash: 'h2' })], chainOk: true }] });
    const tl = data.changes[0]!.timeline;
    expect(tl[0]?.iso).toBe('2026-12-04T10:00:00Z');
    expect(tl[1]?.iso).toBeUndefined();
    expect(tl[1]?.at).toBe('junk');
  });
});

describe('searching changes', () => {
  const data = buildLedgerData({ org: 'a', now: NOW, repos: [{ repo: 'acme/shop', records: [rec(), rec({ seq: 2, changeId: 'pr-acme/shop#2', model: 'Sonnet', reviewer: 'noa', approver: 'noa', prUrl: 'https://github.com/acme/shop/pull/2', hash: 'h2' })], chainOk: true }] });
  it('finds by any word in the title, number, model or person, in any case, and needs every word', () => {
    expect(searchChanges(data.changes, '')).toHaveLength(2);
    expect(searchChanges(data.changes, 'SONNET').map((c) => c.pr)).toEqual([2]);
    expect(searchChanges(data.changes, '#1')).toHaveLength(1);
    expect(searchChanges(data.changes, 'noa pull').map((c) => c.pr)).toEqual([2]);
    expect(searchChanges(data.changes, 'noa blaze')).toHaveLength(0);
    expect(searchChanges(data.changes, 'zzz')).toHaveLength(0);
  });
});
