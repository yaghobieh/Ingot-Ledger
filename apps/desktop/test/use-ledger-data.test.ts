import { describe, expect, it } from 'vitest';
import { exportMessage, reportRequest } from '../src/renderer/useLedgerData';

describe('what an export says', () => {
  it('names the files saved', () => {
    expect(exportMessage({ ok: true, files: ['/a/x.json'] })).toEqual({ busy: false, canReveal: true, message: 'Saved /a/x.json' });
    expect(exportMessage({ ok: true, files: ['/a/1', '/a/2'] }).message).toBe('Saved 2 files: /a/1, /a/2');
    expect(exportMessage({ ok: false, reason: 'error' }).canReveal).toBeUndefined();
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
