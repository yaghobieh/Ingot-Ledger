import { describe, expect, it } from 'vitest';
import { REPORT_FINDINGS_MAX, buildLedgerData, changeTitle, licenseFindingsBlock, type ServerRecord } from '../src/ledger-data.js';

const NOW = Date.parse('2026-12-05T12:00:00Z');
const rec = (o: Partial<ServerRecord> & { seq: number }): ServerRecord => ({ ts: '2026-12-04T10:00:00Z', repo: 'acme/shop', source: 'ide_review_tray', changeId: `chg-${o.seq}`, model: 'Blaze', agent: 'IDE agent', agentVersion: '0.1', promptHash: 'ab12'.repeat(16), contextFiles: ['a.ts', 'b.ts'], reviewer: 'dana', approver: 'lee', commit: '3f9c2ab1234', prUrl: 'https://github.com/acme/shop/pull/412', hash: `h${o.seq}`.padEnd(64, '0'), ...o });

describe('changeTitle', () => {
  it('reads the change id', () => {
    expect(changeTitle('pr-acme/shop#412')).toBe('Pull request #412');
    expect(changeTitle('zaprex-r42')).toBe('Zaprex run r42');
    expect(changeTitle('chg-1')).toBe('chg-1');
  });
});

describe('buildLedgerData', () => {
  it('maps a full record and leaves out what the record does not hold', () => {
    const d = buildLedgerData({ org: 'acme', now: NOW, repos: [{ repo: 'acme/shop', chainOk: true, records: [rec({ seq: 1 })] }] });
    const c = d.changes[0]!;
    expect(d.sample).toBeUndefined();
    expect(c).toMatchObject({ title: 'chg-1', pr: 412, model: 'Blaze', agent: 'IDE agent 0.1', source: 'Review tray', status: 'sealed', reviewed: true, fullRecord: true, filesUsed: 2, commit: '3f9c2ab', licenseCheck: 'Not checked', ageDays: 1 });
    expect(c.promptHash).toMatch(/^sha256 ab12…ab12$/);
    expect(c.approvals).toEqual([{ label: 'Reviewed', who: 'dana' }, { label: 'Approved', who: 'lee' }]);
    expect(c.tests).toBeUndefined();
    expect(d.findings).toEqual([]);
  });
  it('a record nobody approved is awaiting review and not a full record', () => {
    const c = buildLedgerData({ org: 'a', now: NOW, repos: [{ repo: 'acme/shop', chainOk: true, records: [rec({ seq: 1, source: 'zaprex', reviewer: '', approver: '' })] }] }).changes[0]!;
    expect(c).toMatchObject({ status: 'awaiting_review', reviewed: false, fullRecord: false, approvals: [], source: 'Zaprex' });
    expect(c.askedBy).toBeUndefined();
  });
  it('one person who reviewed and approved is shown once', () => {
    expect(buildLedgerData({ org: 'a', now: NOW, repos: [{ repo: 'acme/shop', chainOk: true, records: [rec({ seq: 1, reviewer: 'dana', approver: 'dana' })] }] }).changes[0]!.approvals).toEqual([{ label: 'Reviewed and approved', who: 'dana' }]);
  });
  it('an imported audit entry never shows a prompt hash or counts as a full record', () => {
    const c = buildLedgerData({ org: 'a', now: NOW, repos: [{ repo: 'acme/shop', chainOk: true, records: [rec({ seq: 1, source: 'audit_import', agentVersion: 'audit-import' })] }] }).changes[0]!;
    expect(c.promptHash).toBeUndefined();
    expect(c.fullRecord).toBe(false);
    expect(c.agent).toBe('IDE agent');
  });
  it('records of one change are one change with a timeline, the latest wins', () => {
    const d = buildLedgerData({ org: 'a', now: NOW, repos: [{ repo: 'acme/shop', chainOk: true, records: [rec({ seq: 1, changeId: 'x', approver: '' }), rec({ seq: 2, changeId: 'x', ts: '2026-12-04T11:00:00Z' }), rec({ seq: 3, changeId: 'y' })] }] });
    expect(d.changes).toHaveLength(2);
    const x = d.changes.find((c) => c.title === 'x')!;
    expect(x.status).toBe('sealed');
    expect(x.timeline).toHaveLength(2);
    expect(x.timeline[1]!.text).toContain('approved');
  });
  it('ids are safe in a URL hash and unique across repos', () => {
    const d = buildLedgerData({ org: 'a', now: NOW, repos: [{ repo: 'acme/shop', chainOk: true, records: [rec({ seq: 1 })] }, { repo: 'acme/billing', chainOk: true, records: [rec({ seq: 1, repo: 'acme/billing' })] }] });
    const ids = d.changes.map((c) => c.id);
    expect(new Set(ids).size).toBe(2);
    expect(ids.every((id) => /^[a-z0-9-]+$/.test(id))).toBe(true);
  });
  it('report scope: one repo shows its name, the head of its chain and the period; a broken chain shows', () => {
    const d = buildLedgerData({ org: 'a', now: NOW, signedBy: 'Local key', components: 12, repos: [{ repo: 'acme/shop', chainOk: false, records: [rec({ seq: 1, ts: '2026-11-20T00:00:00Z' }), rec({ seq: 2 })] }] });
    expect(d.chainOk).toBe(false);
    expect(d.report).toMatchObject({ repo: 'acme/shop', period: '2026-11-20 to 2026-12-04', signedBy: 'Local key', components: 12 });
    expect(d.report.integrity).toBe(`${rec({ seq: 2 }).hash.slice(0, 4)}…${rec({ seq: 2 }).hash.slice(-4)}`);
  });
  it('no records at all is an empty, honest state', () => {
    const d = buildLedgerData({ org: 'a', now: NOW, repos: [{ repo: 'acme/shop', chainOk: true, records: [] }] });
    expect(d.changes).toEqual([]);
    expect(d.report.period).toBe('No records yet');
  });
});

import { viewFor } from '../src/ledger-data.js';
import { SAMPLE } from '../src/sample.js';
describe('per repository', () => {
  const d = buildLedgerData({ org: 'a', now: NOW, repos: [{ repo: 'acme/shop', chainOk: true, records: [rec({ seq: 1 }), rec({ seq: 2 })] }, { repo: 'acme/billing', chainOk: true, records: [rec({ seq: 1, repo: 'acme/billing', ts: '2026-11-01T00:00:00Z' })] }] });
  it('every repository has its own report scope, and the license check is marked as not run', () => {
    expect(Object.keys(d.reports ?? {})).toEqual(['acme/shop', 'acme/billing']);
    expect(d.reports?.['acme/billing']).toMatchObject({ repo: 'acme/billing', period: '2026-11-01 to 2026-11-01' });
    expect(d.reports?.['acme/shop']?.integrity).toBe(`${rec({ seq: 2 }).hash.slice(0, 4)}…${rec({ seq: 2 }).hash.slice(-4)}`);
    expect(d.report.repo).toBe('2 repositories');
    expect(d.licenseChecked).toBe(false);
  });
  it('viewFor keeps only that repository and its report', () => {
    const v = viewFor(d, 'acme/billing');
    expect(v.changes.map((c) => c.repo)).toEqual(['acme/billing']);
    expect(v.report.repo).toBe('acme/billing');
  });
  it('viewFor leaves the sample and unknown repositories alone', () => {
    expect(viewFor(SAMPLE, 'acme/shop')).toBe(SAMPLE);
    expect(viewFor(d, undefined)).toBe(d);
    expect(viewFor(d, 'nope/none')).toBe(d);
  });
});

describe('changes without an agent marker', () => {
  it('are not AI changes, are counted aside, and a mixed change still counts', () => {
    const d = buildLedgerData({ org: 'a', now: NOW, repos: [{ repo: 'acme/shop', chainOk: true, records: [
      rec({ seq: 1, aiMade: false }),
      rec({ seq: 2, changeId: 'chg-2', aiMade: true }),
      rec({ seq: 3, changeId: 'chg-3', aiMade: false }),
      rec({ seq: 4, changeId: 'chg-3', aiMade: true }),
    ] }] });
    expect(d.changes.map((c) => c.title).sort()).toEqual(['chg-2', 'chg-3']);
    expect(d.unmarkedReviews).toBe(1);
  });
  it('no note when every change has a marker or the field is absent', () => {
    const d = buildLedgerData({ org: 'a', now: NOW, repos: [{ repo: 'acme/shop', chainOk: true, records: [rec({ seq: 1 })] }] });
    expect(d.unmarkedReviews).toBeUndefined();
  });
});

describe('license checks in buildLedgerData (IDEA-1474)', () => {
  const f = (path: string, state = 'open') => ({ path, license: 'GPL-3.0-only', match: 100, source: 'declared in the file header', state });
  const build = (checks: { changeId: string; findings: ReturnType<typeof f>[] }[] | undefined, repo = 'acme/shop') => buildLedgerData({ org: 'a', now: NOW, repos: [{ repo, chainOk: true, records: [rec({ seq: 1 }), rec({ seq: 2 })], ...(checks ? { licenseChecks: checks } : {}) }] });

  it('no checks: not checked, no findings, coverage 0 of 2', () => {
    const d = build(undefined);
    expect(d.licenseChecked).toBe(false);
    expect(d.licenseCoverage).toEqual({ checked: 0, total: 2 });
    expect(d.findings).toEqual([]);
  });
  it('checked with nothing found is a check, not a finding', () => {
    const d = build([{ changeId: 'chg-1', findings: [] }, { changeId: 'chg-2', findings: [] }]);
    expect(d.licenseChecked).toBe(true);
    expect(d.findings).toEqual([]);
    expect(d.changes.every((c) => c.licenseCheck === 'Checked, no restrictive license declared')).toBe(true);
  });
  it('findings carry the change they belong to; an unknown state is treated as open', () => {
    const d = build([{ changeId: 'chg-2', findings: [f('a.ts'), f('b.ts', 'weird')] }]);
    const change = d.changes.find((c) => c.title === 'chg-2')!;
    expect(d.findings.map((x) => [x.path, x.state, x.changeId])).toEqual([['a.ts', 'open', change.id], ['b.ts', 'open', change.id]]);
    expect(new Set(d.findings.map((x) => x.id)).size).toBe(2);
    // an open finding makes the change a "License match"; a handled one does not
    expect(change.status).toBe('license_match');
    expect(build([{ changeId: 'chg-2', findings: [f('a.ts', 'accepted')] }]).changes.find((c) => c.title === 'chg-2')!.status).toBe('sealed');
  });
  it('a check for a change with no record is ignored', () => {
    expect(build([{ changeId: 'chg-99', findings: [f('x.ts')] }]).findings).toEqual([]);
  });
});

describe('licenseFindingsBlock (IDEA-1501)', () => {
  const f = (path: string, state = 'open', extra: Record<string, string> = {}) => ({ path, license: 'GPL-3.0-only', match: 100, source: 'declared in the file header', state, ...extra });
  const build = (checks: { changeId: string; findings: ReturnType<typeof f>[] }[] | undefined) => buildLedgerData({ org: 'a', now: NOW, repos: [{ repo: 'acme/shop', chainOk: true, records: [rec({ seq: 1 }), rec({ seq: 2 })], ...(checks ? { licenseChecks: checks } : {}) }] });

  it('nothing checked: no block (the report then simply has none)', () => {
    expect(licenseFindingsBlock(build(undefined))).toBeUndefined();
  });
  it('counts by state, with who decided and when, for the changes that were checked', () => {
    const b = licenseFindingsBlock(build([{ changeId: 'chg-1', findings: [f('a.ts'), f('b.ts', 'accepted', { decidedBy: 'dana@acme.com', decidedAt: '2026-12-04T09:00:00Z', note: 'dual licensed' })] }, { changeId: 'chg-2', findings: [f('c.ts', 'rewritten')] }]))!;
    expect(b).toMatchObject({ v: 1, checked: 2, total: 2, open: 1, accepted: 1, rewritten: 1 });
    expect(b.items).toHaveLength(3);
    expect(b.items.find((i) => i.path === 'b.ts')).toEqual({ changeId: 'chg-1', path: 'b.ts', license: 'GPL-3.0-only', state: 'accepted', decidedBy: 'dana@acme.com', decidedAt: '2026-12-04T09:00:00Z', note: 'dual licensed' });
    expect(b.truncated).toBeUndefined();
  });
  it('a check with no findings gives a block with zero counts (it was checked)', () => {
    expect(licenseFindingsBlock(build([{ changeId: 'chg-1', findings: [] }]))).toMatchObject({ checked: 1, total: 2, open: 0, items: [] });
  });
  it('more than the cap: the list is cut and says so, the counts still cover everything', () => {
    const many = Array.from({ length: REPORT_FINDINGS_MAX + 5 }, (_, i) => f(`f${i}.ts`));
    const b = licenseFindingsBlock(build([{ changeId: 'chg-1', findings: many }]))!;
    expect(b.items).toHaveLength(REPORT_FINDINGS_MAX);
    expect(b.truncated).toBe(true);
    expect(b.open).toBe(REPORT_FINDINGS_MAX + 5);
  });
});

describe('the report scope with nothing to report (IDEA-1483)', () => {
  it('no repository: no repository name and no "several chains"', () => {
    const d = buildLedgerData({ org: 'a', now: NOW, repos: [] });
    expect(d.report).toMatchObject({ repo: '', period: 'No records yet', integrity: '—' });
  });
  it('two repositories with records still say several chains', () => {
    const d = buildLedgerData({ org: 'a', now: NOW, repos: [{ repo: 'a/b', chainOk: true, records: [rec({ seq: 1 })] }, { repo: 'a/c', chainOk: true, records: [rec({ seq: 1 })] }] });
    expect(d.report.integrity).toBe('several chains');
  });
});
