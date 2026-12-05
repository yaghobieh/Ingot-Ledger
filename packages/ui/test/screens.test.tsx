import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { SAMPLE } from '@ingot-ledger/core';
import { ChangeScreen, DEFAULT_INCLUDE, LicensesScreen, OverviewScreen, ReportsScreen, Shell } from '@ingot-ledger/ui';

const noop = () => undefined;

describe('Shell', () => {
  it('has the four places, marks the current one, and shows the state of the record', () => {
    const html = renderToStaticMarkup(<Shell active="licenses" org="acme" chainOk onSignOut={noop}><p>x</p></Shell>);
    for (const label of ['Overview', 'Changes', 'Licenses', 'Reports']) expect(html).toContain(`>${label}</a>`);
    expect(html).toMatch(/aria-current="page"[^>]*>Licenses</);
    expect(html).toContain('Record intact');
    expect(html).toContain('Sign out');
  });
  it('says when the record is broken', () => {
    expect(renderToStaticMarkup(<Shell active="overview" org="acme" chainOk={false}><p>x</p></Shell>)).toContain('Record broken');
  });
});

describe('OverviewScreen', () => {
  it('shows the four numbers and the recent changes as sample data', () => {
    const html = renderToStaticMarkup(<OverviewScreen data={SAMPLE} range="30d" onRange={noop} />);
    for (const t of ['AI changes', 'Reviewed by a person', 'Open license flags', 'Full record', 'Recent changes · sample data', 'Add pagination to loans API', 'License match', 'Awaiting review', 'acme/billing · #80 · Security autofix']) expect(html).toContain(t);
    expect(html).toContain('href="#/changes/c412"');
    expect(html).toContain('aria-pressed="true">30 days<');
  });
  it('follows the range', () => {
    expect(renderToStaticMarkup(<OverviewScreen data={SAMPLE} range="7d" onRange={noop} />)).not.toContain('CSV export for reports');
  });
});

describe('ChangeScreen', () => {
  it('shows who made it, who approved it, and the timeline', () => {
    const html = renderToStaticMarkup(<ChangeScreen change={SAMPLE.changes[0]!} />);
    for (const t of ['acme/shop · pull request #412 · merged', 'Sealed in the record', 'Made by', 'Blaze', 'sha256 18ab…90ef', 'Approved by', 'Review tray', 'omer@acme.com', '7 of 7 passed', '3f9c2ab', 'No matches', 'Timeline', 'Approved and merged · record sealed']) expect(html).toContain(t);
  });
  it('a change nobody approved yet says it waits, and has no model row', () => {
    const html = renderToStaticMarkup(<ChangeScreen change={SAMPLE.changes[3]!} />);
    expect(html).toContain('Waiting');
    expect(html).not.toContain('>Model<');
  });
});

describe('LicensesScreen', () => {
  it('lists the open findings with the license, the match and what the policy says', () => {
    const html = renderToStaticMarkup(<LicensesScreen findings={SAMPLE.findings} filter="open" onFilter={noop} />);
    for (const t of ['GPL-3.0', '92% match', 'Blocks release', 'LGPL-2.1', 'Needs legal', 'MPL-2.0', 'GPL and AGPL block a release.']) expect(html).toContain(t);
    expect(html).not.toContain('Slug helper');
  });
  it('filters by state', () => {
    expect(renderToStaticMarkup(<LicensesScreen findings={SAMPLE.findings} filter="accepted" onFilter={noop} />)).toContain('Slug helper');
    expect(renderToStaticMarkup(<LicensesScreen findings={[]} filter="rewritten" onFilter={noop} />)).toContain('Nothing here.');
  });
});

describe('ReportsScreen', () => {
  const html = (include = DEFAULT_INCLUDE) => renderToStaticMarkup(<ReportsScreen data={SAMPLE} range="30d" include={include} onInclude={noop} />);
  it('shows scope, the four things to include, and the preview of the first page', () => {
    const h = html();
    for (const t of ['acme/shop', 'Change records', 'License findings', 'SBOM', 'Proof of integrity', 'Ingot Ledger report', 'acme/shop · release 2.4', 'signed by acme', 'integrity b7e1…4c2d', '214']) expect(h).toContain(t);
    expect(h.match(/type="checkbox" checked/g)).toHaveLength(4);
  });
  it('the preview follows the switches', () => {
    const h = html({ records: true, licenses: false, sbom: false, integrity: false });
    expect(h).not.toContain('License flags');
    expect(h).not.toContain('Components');
    expect(h).not.toContain('integrity b7e1');
    expect(h).toContain('AI changes');
  });
  it('does not pretend to download: the buttons are off until the report engine exists', () => {
    expect(html().match(/<button[^>]*disabled/g)).toHaveLength(3);
  });
});
