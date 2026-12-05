import { describe, expect, it } from 'vitest';
import { FINDING_REASON, decideFinding, exportMessage, reportRequest } from '../src/renderer/useLedgerData';

describe('what an export says', () => {
  it('names the files saved', () => {
    expect(exportMessage({ ok: true, files: ['/a/x.json'] })).toEqual({ busy: false, canReveal: true, message: 'Saved /a/x.json' });
    expect(exportMessage({ ok: true, files: ['/a/1', '/a/2'] }).message).toBe('Saved 2 files: /a/1, /a/2');
    expect(exportMessage({ ok: false, reason: 'error' }).canReveal).toBeUndefined();
    expect(exportMessage({ ok: true, files: ['/a/x.json'], omitted: 'license_findings' }).message).toBe('Saved /a/x.json The license findings were left out: the Ingot server does not take them yet.');
  });
  it('says nothing when the person cancels', () => {
    expect(exportMessage({ ok: false, reason: 'cancelled' })).toEqual({ busy: false });
  });
  it('shows the server-side reason as an error, or a plain default', () => {
    expect(exportMessage({ ok: false, reason: 'chain_broken', message: 'broken at record 2' })).toEqual({ busy: false, error: true, message: 'broken at record 2' });
    expect(exportMessage({ ok: false, reason: 'no_records' })).toMatchObject({ error: true, message: 'This repository has no records yet.' });
  });
});

describe('the report request', () => {
  it('the PDF button asks for the PDF next to the signed report; the report button does not', () => {
    expect(reportRequest('pdf', 'acme/shop', false)).toEqual({ repo: 'acme/shop', includeSbom: false, pdf: true });
    expect(reportRequest('report', 'acme/shop', true)).toEqual({ repo: 'acme/shop', includeSbom: true });
  });
});

describe('deciding on a finding (IDEA-1492)', () => {
  const finding = { id: 'f', title: 't', repo: 'acme/shop', path: 'a.ts', changeId: 'acme-shop-1', checkId: 'pr-acme/shop#7', license: 'GPL-3.0-only', match: 100, state: 'open' as const };
  const bridge = (result: unknown) => {
    const calls: unknown[] = [];
    return { calls, bridge: { data: { setFindingState: async (d: unknown) => { calls.push(d); if (result instanceof Error) throw result; return result; } } } as never };
  };
  it('sends the server\'s change id, not the screen\'s, and reloads only when something changed', async () => {
    const a = bridge({ ok: true, changed: true });
    expect(await decideFinding(a.bridge, finding, 'accepted', 'LEGAL-42')).toEqual({ outcome: { ok: true }, reloaded: true });
    expect(a.calls).toEqual([{ repo: 'acme/shop', changeId: 'pr-acme/shop#7', path: 'a.ts', state: 'accepted', note: 'LEGAL-42' }]);
    expect((await decideFinding(bridge({ ok: true, changed: false }).bridge, finding, 'accepted', 'x')).reloaded).toBe(false);
  });
  it('says why a decision was refused, in the words of the message table', async () => {
    for (const reason of Object.keys(FINDING_REASON) as (keyof typeof FINDING_REASON)[]) {
      const r = await decideFinding(bridge({ ok: false, reason }).bridge, finding, 'rewritten', '');
      expect(r).toEqual({ outcome: { ok: false, message: FINDING_REASON[reason] }, reloaded: false });
    }
  });
  it('a failing bridge or a finding without a server id is an error, never a silent success', async () => {
    expect((await decideFinding(bridge(new Error('ipc')).bridge, finding, 'open', '')).outcome).toEqual({ ok: false, message: FINDING_REASON.error });
    const { checkId: _omit, ...noId } = finding;
    expect((await decideFinding(bridge({ ok: true, changed: true }).bridge, noId, 'open', '')).outcome.ok).toBe(false);
  });
});
