/**
 * PDF of a signed report (IDEA-1443). No dependencies and no layout engine: A4 pages of plain text with the base fonts every PDF reader has,
 * so it runs in the main process, in tests and anywhere else the core runs.
 *
 * The PDF repeats what the signed JSON holds (body, body hash, key id, signature) so a printed copy can be compared with the file. It is not
 * the signed artifact itself: the JSON next to it is what `verifyReport` checks.
 */

/** The parts of a signed report the PDF shows (structural, so this file does not pull in the node-only report module). */
export interface PdfReport {
  body: {
    repo: string;
    release: string;
    period: string;
    createdAt: string;
    chain: { head: string; records: number; firstSeq: number; lastSeq: number };
    counts: { changes: number; reviewed: number; openLicenseFlags: number | null; components: number; unlicensed: number; unmarkedReviews?: number };
    files: { name: string; sha256: string }[];
    signedWith?: string;
    /** Optional (IDEA-1501). */
    licenseFindings?: { v: number; checked: number; total: number; open: number; accepted: number; rewritten: number; items: { changeId: string; path: string; license: string; state: string; decidedBy?: string; decidedAt?: string; note?: string }[]; truncated?: boolean };
  };
  bodyHash: string;
  alg: string;
  signature: string;
  keyId: string;
}

/** The fields of a chain record the table shows. */
export interface PdfRecord {
  seq: number;
  ts: string;
  source: string;
  changeId: string;
  reviewer?: unknown;
  approver?: unknown;
  aiMade?: unknown;
}

const W = 595;
const H = 842;
const MARGIN = 56;
const FOOTER_Y = 30;
type Font = 'F1' | 'F2' | 'F3';
interface Line {
  font: Font;
  size: number;
  text: string;
  /** Extra space above, in points. */
  gap?: number;
}

const REPLACE: Record<string, string> = { '‘': "'", '’': "'", '“': '"', '”': '"', '–': '-', '—': '-', '…': '...', '·': '-', '→': '->' };

/** WinAnsi-safe text: what the base fonts cannot draw becomes `?`, control characters are dropped. */
export function pdfText(s: string): string {
  let out = '';
  for (const ch of s) {
    const mapped = REPLACE[ch] ?? ch;
    for (const c of mapped) {
      const code = c.charCodeAt(0);
      if (code < 32 || code === 127) out += ' ';
      else out += code > 255 || (code >= 128 && code < 160) ? '?' : c;
    }
  }
  return out;
}

const esc = (s: string): string => s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');

/** Breaks a text into lines of at most `max` characters, at spaces where there are any, hard otherwise (hashes). */
export function wrap(text: string, max: number): string[] {
  const out: string[] = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const word of para.split(' ')) {
      let w = word;
      while (w.length > max) {
        if (line) {
          out.push(line);
          line = '';
        }
        out.push(w.slice(0, max));
        w = w.slice(max);
      }
      if (!line) line = w;
      else if (line.length + 1 + w.length <= max) line += ` ${w}`;
      else {
        out.push(line);
        line = w;
      }
    }
    out.push(line);
  }
  return out;
}

const day = (ts: string): string => (Number.isNaN(Date.parse(ts)) ? ts.slice(0, 10) : new Date(ts).toISOString().slice(0, 10));
const who = (v: unknown): string => (typeof v === 'string' && v !== '' ? v : '-');
const clip = (s: string, n: number): string => (s.length > n ? `${s.slice(0, n - 1)}~` : s);

/** The lines of the report, in order. */
function layout(report: PdfReport, records: readonly PdfRecord[]): Line[] {
  const { body } = report;
  const L: Line[] = [];
  const text = (t: string, o: Partial<Line> = {}) => {
    const parts = wrap(pdfText(t), o.font === 'F3' ? 88 : 92);
    parts.forEach((part, i) => L.push({ font: 'F1', size: 10, ...o, text: part, gap: i === 0 ? (o.gap ?? 0) : 0 }));
  };
  const head = (t: string) => text(t, { font: 'F2', size: 12, gap: 16 });
  const pair = (label: string, value: string) => text(`${label}: ${value}`);
  const mono = (t: string, size = 9) => text(t, { font: 'F3', size });

  text('Ingot Ledger report', { font: 'F2', size: 20 });
  text(`${body.repo} - release ${body.release}`, { size: 12, gap: 6 });
  pair('Period', body.period);
  pair('Report created', body.createdAt);

  head('Integrity of the record');
  pair('Records covered', `${body.chain.records} (sequence ${body.chain.firstSeq} to ${body.chain.lastSeq})`);
  text('Hash of the last record:');
  mono(body.chain.head);

  head('What the record holds');
  pair('AI changes', String(body.counts.changes));
  if (body.counts.unmarkedReviews) pair('Reviewed, not counted as AI-made', `${body.counts.unmarkedReviews} (no Ingot agent marker; they are in the records below)`);
  pair('Reviewed by a person', `${body.counts.reviewed} of ${body.counts.changes}`);
  pair('Open license flags', body.counts.openLicenseFlags === null ? 'not checked (the license check did not run)' : String(body.counts.openLicenseFlags));
  pair('Components in the SBOM', String(body.counts.components));
  pair('Components without a license', String(body.counts.unlicensed));

  const lf = body.licenseFindings;
  if (lf) {
    head('License findings');
    pair('Changes license-checked', `${lf.checked} of ${lf.total}`);
    pair('Open, accepted, rewritten', `${lf.open}, ${lf.accepted}, ${lf.rewritten}`);
    for (const i of lf.items) {
      text(`${i.state.toUpperCase()}  ${i.license}  ${i.path}  (${i.changeId})`, { font: 'F3', size: 8, gap: 4 });
      if (i.decidedBy) text(`  by ${i.decidedBy}${i.decidedAt ? ` on ${i.decidedAt.slice(0, 10)}` : ''}${i.note ? `: ${i.note}` : ''}`, { font: 'F3', size: 8 });
    }
    if (lf.truncated) text(`Only the first ${lf.items.length} findings are listed; the counts cover all of them.`);
  }

  if (body.files.length > 0) {
    head('Files this report vouches for (SHA-256)');
    for (const f of body.files) {
      text(f.name);
      mono(f.sha256);
    }
  }

  head('Signature');
  pair('Algorithm', report.alg);
  pair('Key id', report.keyId);
  text('Hash of the report body:');
  mono(report.bodyHash);
  text('Signature (base64):');
  for (const part of wrap(report.signature, 80)) mono(part, 8);
  const statement = body.signedWith === 'ingot_server'
    ? 'Signed by the Ingot account service, which checked that the record chain is intact and is the one named above. The counts and file hashes are as the app measured them. Its public key is published by Ingot, so this can be checked offline: compare the key id above with the published one.'
    : body.signedWith === 'own_key'
      ? 'Signed with the key of the organization that made this report (its own key). The signature shows the report was not changed after it was signed; the organization decides who holds that key.'
      : 'Signed with a key kept on the computer that made this report (an older interim local key). The signature shows the report was not changed after it was signed, not who signed it.';
  text(`${statement} To check it, verify the signed JSON file that came with this PDF: its body hash and signature match the ones above.`, { gap: 8 });

  if (records.length > 0) {
    head('Records');
    text('seq  date        source          change                            reviewer / approver', { font: 'F3', size: 8 });
    for (const r of records) {
      const ai = r.aiMade === false ? '  not AI-made' : '';
      const row = `${String(r.seq).padEnd(4)} ${day(r.ts).padEnd(11)} ${clip(r.source, 15).padEnd(15)} ${clip(r.changeId, 33).padEnd(33)} ${clip(who(r.reviewer), 12)} / ${clip(who(r.approver), 12)}${ai}`;
      L.push({ font: 'F3', size: 8, text: pdfText(row).trimEnd() });
    }
  }
  return L;
}

const LEADING = 1.35;

/** The report as a PDF file (bytes). */
export function reportPdf(report: PdfReport, records: readonly PdfRecord[] = []): Uint8Array {
  const pages: Line[][] = [[]];
  let y = H - MARGIN;
  for (const line of layout(report, records)) {
    const need = (line.gap ?? 0) + line.size * LEADING;
    if (y - need < MARGIN) {
      pages.push([]);
      y = H - MARGIN;
    }
    y -= need;
    pages[pages.length - 1]!.push(line);
  }

  const total = pages.length;
  const contents = pages.map((lines, i) => {
    let yy = H - MARGIN;
    let s = '';
    for (const l of lines) {
      yy -= (l.gap ?? 0) + l.size * LEADING;
      s += `BT /${l.font} ${l.size} Tf 1 0 0 1 ${MARGIN} ${yy.toFixed(2)} Tm (${esc(l.text)}) Tj ET\n`;
    }
    s += `BT /F1 8 Tf 1 0 0 1 ${MARGIN} ${FOOTER_Y} Tm (${esc(`Ingot Ledger - ${pdfText(report.body.repo)} - page ${i + 1} of ${total}`)}) Tj ET\n`;
    return s;
  });

  // Objects: 1 catalog, 2 pages, 3-5 fonts, then a page and its content stream per page.
  const objs: string[] = [];
  const kids = pages.map((_, i) => `${6 + i * 2} 0 R`).join(' ');
  objs.push('<< /Type /Catalog /Pages 2 0 R >>');
  objs.push(`<< /Type /Pages /Kids [${kids}] /Count ${total} >>`);
  objs.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  objs.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  objs.push('<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>');
  contents.forEach((c, i) => {
    objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R >> >> /Contents ${7 + i * 2} 0 R >>`);
    objs.push(`<< /Length ${c.length} >>\nstream\n${c}endstream`);
  });

  let out = '%PDF-1.4\n';
  const offsets: number[] = [];
  objs.forEach((o, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;

  // Every character is below 256 (pdfText), so one char is one byte.
  const bytes = new Uint8Array(out.length);
  for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 0xff;
  return bytes;
}
