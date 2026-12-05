import { describe, expect, it } from 'vitest';
import { pdfText, reportPdf, wrap, type PdfRecord, type PdfReport } from '../src/pdf.js';

const REPORT: PdfReport = {
  body: {
    repo: 'acme/shop (core)',
    release: '2.4.0',
    period: '2026-11-01 to 2026-12-04',
    createdAt: '2026-12-05T10:00:00.000Z',
    chain: { head: 'ab'.repeat(32), records: 3, firstSeq: 1, lastSeq: 3 },
    counts: { changes: 2, reviewed: 1, openLicenseFlags: null, components: 12, unlicensed: 1 },
    files: [{ name: 'acme-shop-sbom.cdx.json', sha256: 'cd'.repeat(32) }],
  },
  bodyHash: 'ef'.repeat(32),
  alg: 'Ed25519',
  signature: 'QUJD'.repeat(24),
  keyId: '0123456789abcdef',
};
const text = (b: Uint8Array): string => Array.from(b, (c) => String.fromCharCode(c)).join('');
const records = (n: number): PdfRecord[] => Array.from({ length: n }, (_, i) => ({ seq: i + 1, ts: '2026-12-04T10:00:00Z', source: 'ingot_review', changeId: `pr-acme/shop#${i + 1}`, reviewer: i % 2 ? 'dana' : '', approver: '', aiMade: i % 3 === 0 ? false : true }));

describe('pdfText', () => {
  it('keeps Latin-1, maps common punctuation, and never emits what the base fonts cannot draw', () => {
    expect(pdfText('café – “quoted” …')).toBe('café - "quoted" ...');
    expect(pdfText('日本')).toBe('??');
    expect(pdfText('a\u0000b\nc')).toBe('a b c');
  });
});

describe('wrap', () => {
  it('breaks at spaces, and long unbroken text (a hash) at the width', () => {
    expect(wrap('aaa bbb ccc', 7)).toEqual(['aaa bbb', 'ccc']);
    expect(wrap('x'.repeat(10), 4)).toEqual(['xxxx', 'xxxx', 'xx']);
    expect(wrap('a\nb', 10)).toEqual(['a', 'b']);
  });
});

describe('reportPdf', () => {
  const pdf = text(reportPdf(REPORT, records(3)));
  it('is a PDF with a valid cross-reference table', () => {
    expect(pdf.startsWith('%PDF-1.4\n')).toBe(true);
    expect(pdf.trimEnd().endsWith('%%EOF')).toBe(true);
    const start = Number(/startxref\n(\d+)\n/.exec(pdf)![1]);
    expect(pdf.slice(start, start + 4)).toBe('xref');
    const offsets = [...pdf.slice(start).matchAll(/^(\d{10}) 00000 n $/gm)].map((m) => Number(m[1]));
    expect(offsets.length).toBeGreaterThan(5);
    offsets.forEach((o, i) => expect(pdf.slice(o, o + `${i + 1} 0 obj`.length)).toBe(`${i + 1} 0 obj`));
  });
  it('shows what the signed report says: hashes, key id, counts, and that no license check ran', () => {
    for (const s of ['ab'.repeat(32), 'cd'.repeat(32), 'ef'.repeat(32), '0123456789abcdef', 'acme-shop-sbom.cdx.json', 'not checked', 'Reviewed by a person: 1 of 2', 'Signed with a key kept on the computer']) expect(pdf).toContain(s);
    expect(pdf).not.toContain('Open license flags: 0');
  });
  it('escapes parentheses in text', () => {
    expect(pdf).toContain('acme/shop \\(core\\)');
  });
  it('marks a record that is not AI-made, and an unreviewed one with a dash', () => {
    expect(pdf).toContain('not AI-made');
    expect(pdf).toMatch(/pr-acme\/shop#1 +- \/ - {2}not AI-made/);
  });
  it('many records run over to more pages, each numbered', () => {
    const big = text(reportPdf(REPORT, records(400)));
    const pages = Number(/\/Count (\d+)/.exec(big)![1]);
    expect(pages).toBeGreaterThan(3);
    expect(big).toContain(`page ${pages} of ${pages}`);
    expect(big).toContain('page 1 of ');
  });
  it('is the same bytes for the same report', () => {
    expect(text(reportPdf(REPORT, records(3)))).toBe(pdf);
  });
});

describe('license findings in the PDF (IDEA-1501)', () => {
  const withBlock = (lf: NonNullable<PdfReport['body']['licenseFindings']>): string => text(reportPdf({ ...REPORT, body: { ...REPORT.body, licenseFindings: lf } }, records(3)));
  it('lists the counts, each finding with its state, and who decided it', () => {
    const pdf = withBlock({ v: 1, checked: 2, total: 2, open: 1, accepted: 1, rewritten: 0, items: [{ changeId: 'chg-1', path: 'src/a.ts', license: 'GPL-3.0-only', state: 'open' }, { changeId: 'chg-2', path: 'src/b.ts', license: 'MPL-2.0', state: 'accepted', decidedBy: 'dana@acme.com', decidedAt: '2026-12-04T09:00:00Z', note: 'dual licensed' }] });
    for (const s of ['License findings', 'Changes license-checked', '2 of 2', 'OPEN', 'ACCEPTED', 'src/b.ts', 'by dana@acme.com on 2026-12-04: dual licensed']) expect(pdf).toContain(s);
    expect(pdf).not.toContain('Only the first');
  });
  it('says when the list is cut', () => {
    expect(withBlock({ v: 1, checked: 1, total: 1, open: 300, accepted: 0, rewritten: 0, items: [], truncated: true })).toContain('Only the first 0 findings are listed');
  });
  it('no block, no section', () => {
    expect(text(reportPdf(REPORT, records(3)))).not.toContain('License findings');
  });
});
