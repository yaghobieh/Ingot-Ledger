import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { SAMPLE } from '@ingot-ledger/core';
import { ChangeMissing, ChangeScreen, ChangesScreen, PAGE_SIZE, DEFAULT_INCLUDE, LicensesScreen, OverviewScreen, ReportsScreen, Shell, SignInScreen, SplashScreen } from '@ingot-ledger/ui';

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
  it('does not pretend to download: with no export handler every button is off', () => {
    expect(html().match(/<button[^>]*disabled/g)).toHaveLength(3);
  });
});

describe('Reports downloads', () => {
  const real = { ...SAMPLE, sample: undefined, repos: ['acme/shop', 'acme/billing'] };
  const buttons = (html: string) => [...html.matchAll(/<button[^>]*?(disabled)?[^>]*>([^<]*)<\/button>/g)].map((m) => [m[2], /disabled/.test(m[0])] as const);
  const html = (props: Partial<Parameters<typeof ReportsScreen>[0]>) => renderToStaticMarkup(<ReportsScreen data={SAMPLE} range="30d" include={DEFAULT_INCLUDE} onInclude={noop} {...props} />);

  it('sample data: every download is off and the note says why', () => {
    const h = html({ onExport: noop });
    expect(buttons(h)).toEqual([['Download PDF', true], ['Signed report', true], ['SBOM', true]]);
    expect(h).toContain('Downloads need real records');
  });
  it('real records: the PDF, the signed report and the SBOM are on, and the note says what the signature means', () => {
    const h = html({ data: real, onExport: noop });
    expect(buttons(h)).toEqual([['Download PDF', false], ['Signed report', false], ['SBOM', false]]);
    expect(h).toContain('Ingot account service signs the report');
    expect(h).not.toContain('sample data');
  });
  it('no handler, or an export running, turns them off; the result is announced', () => {
    expect(buttons(html({ data: real }))[1]).toEqual(['Signed report', true]);
    expect(buttons(html({ data: real, onExport: noop, exporting: { busy: true } }))[1]).toEqual(['Working…', true]);
    expect(html({ data: real, onExport: noop, exporting: { busy: false, error: true, message: 'The record chain is broken' } })).toContain('role="alert"');
    expect(html({ data: real, onExport: noop, exporting: { busy: false, message: 'Saved 2 files' } })).toContain('role="status"');
  });
  it('several repositories give a picker; one does not', () => {
    expect(html({ data: real, onExport: noop, onRepo: noop, repo: 'acme/billing' })).toMatch(/<select[^>]*aria-label="Repository"/);
    expect(html({ data: { ...real, repos: ['acme/shop'] }, onExport: noop, onRepo: noop })).not.toContain('<select');
  });
  it('real data does not call itself sample data on the overview', () => {
    expect(renderToStaticMarkup(<OverviewScreen data={SAMPLE} range="30d" onRange={noop} />)).toContain('sample data');
    expect(renderToStaticMarkup(<OverviewScreen data={{ ...SAMPLE, sample: undefined }} range="30d" onRange={noop} />)).not.toContain('sample data');
  });
});

describe('real data that was not license-checked', () => {
  const real = { ...SAMPLE, sample: undefined, licenseChecked: false, findings: [], report: { ...SAMPLE.report, components: 0 } };
  it('shows a dash, not zero flags, and says nothing was checked', () => {
    expect(renderToStaticMarkup(<OverviewScreen data={real} range="30d" onRange={noop} />)).toMatch(/Open license flags<\/div><div class="lg-stat__value">—</);
    const reports = renderToStaticMarkup(<ReportsScreen data={real} range="30d" include={DEFAULT_INCLUDE} onInclude={noop} />);
    expect(reports).toMatch(/License flags\s*<div class="lg-paper__num">—</);
    expect(reports).toMatch(/Components\s*<div class="lg-paper__num">—</);
    const licenses = renderToStaticMarkup(<LicensesScreen findings={[]} filter="open" onFilter={noop} real checked={false} />);
    expect(licenses).toContain('No change has a license check yet');
    expect(licenses).not.toContain('sample data');
  });
  it('partly checked: the count says how many were checked, the Licenses screen shows real findings with their reason, not a percentage', () => {
    const finding = { id: 'f1', title: 'Pull request #7', repo: 'acme/shop', path: 'src/a.ts', changeId: 'acme-shop-1', pr: 7, license: 'GPL-3.0-only', match: 100, source: 'declared in the file header', state: 'open' as const };
    const partial = { ...real, licenseChecked: false, licenseCoverage: { checked: 2, total: 5 }, findings: [finding] };
    // the overview filters findings by change: use a change that is in range
    const withChange = { ...partial, changes: [{ ...SAMPLE.changes[0]!, id: 'acme-shop-1', ageDays: 1 }] };
    expect(renderToStaticMarkup(<OverviewScreen data={withChange} range="30d" onRange={noop} />)).toMatch(/Open license flags<\/div><div class="lg-stat__value">1<\/div><div class="lg-stat__note">2 of 5 checked</);
    const html = renderToStaticMarkup(<LicensesScreen findings={[finding]} filter="open" onFilter={noop} real checked coverage={{ checked: 2, total: 5 }} />);
    expect(html).toContain('declared in the file header');
    expect(html).not.toContain('100% match');
    expect(html).toContain('2 of 5 changes have a license check.');
  });
  it('the sample keeps its numbers and its label', () => {
    expect(renderToStaticMarkup(<LicensesScreen findings={SAMPLE.findings} filter="open" onFilter={noop} />)).toContain('sample data');
    expect(renderToStaticMarkup(<ReportsScreen data={SAMPLE} range="30d" include={DEFAULT_INCLUDE} onInclude={noop} />)).toContain('214');
  });
});

describe('plans on the screens (IDEA-1450)', () => {
  const base = { record: false, sbom: false, licenseCheck: false, signedReport: false, pdf: false, teamChain: false, adminView: false, ownKey: false, auditExport: false };
  const silver = { ...base, tier: 'lite' as const, label: 'Silver', record: true, sbom: true };
  const gold = { ...silver, tier: 'full' as const, label: 'Gold', licenseCheck: true, signedReport: true, pdf: true };
  const real = (entitlements: typeof silver) => ({ ...SAMPLE, sample: undefined, repos: ['acme/shop'], entitlements });
  const buttons = (html: string) => [...html.matchAll(/<button[^>]*?(disabled)?[^>]*>([^<]*)<\/button>/g)].map((m) => [m[2], /disabled/.test(m[0])] as const);
  const reports = (data: Parameters<typeof ReportsScreen>[0]['data']) => renderToStaticMarkup(<ReportsScreen data={data} range="30d" include={DEFAULT_INCLUDE} onInclude={noop} onExport={noop} />);

  it('Silver: the SBOM is on, the PDF and the signed report are off and say from which plan', () => {
    const h = reports(real(silver));
    expect(buttons(h)).toEqual([['Download PDF', true], ['Signed report', true], ['SBOM', false]]);
    expect(h).toContain('Silver includes the SBOM, not signed reports or the PDF. Included from Gold.');
    expect(h).toContain('title="Included from Gold."');
  });
  it('Gold: everything is on and there is no plan note', () => {
    const h = reports(real(gold));
    expect(buttons(h)).toEqual([['Download PDF', false], ['Signed report', false], ['SBOM', false]]);
    expect(h).not.toContain('includes the SBOM');
  });
  it('the license list says it is not in the plan instead of "Nothing here"', () => {
    const h = renderToStaticMarkup(<LicensesScreen findings={[]} filter="open" onFilter={noop} real checked={false} notIncluded="Included from Gold." />);
    expect(h).toContain('The license check is not in your plan. Included from Gold.');
  });
  it('Bronze: the overview says the sample is a preview and from which plan recording starts', () => {
    const h = renderToStaticMarkup(<OverviewScreen data={{ ...SAMPLE, entitlements: { ...base, tier: 'preview', label: 'Bronze' } }} range="30d" onRange={noop} />);
    expect(h).toContain('Your plan (Bronze) shows a preview with sample data. Recording your AI changes is included from Silver.');
  });
});

describe('empty and keyboard states', () => {
  const real = { ...SAMPLE, sample: false, changes: [], repos: [], findings: [] };
  it('a real account with no records yet is told where records come from, not "no AI changes in this range"', () => {
    const html = renderToStaticMarkup(<OverviewScreen data={real} range="30d" onRange={noop} />);
    expect(html).toContain('Nothing is recorded yet.');
    expect(html).toContain('role="status"');
    expect(renderToStaticMarkup(<OverviewScreen data={{ ...real, repos: ['acme/shop'] }} range="30d" onRange={noop} />)).toContain('No AI changes in this range.');
  });
  it('the reports screen says why downloads are off when there are no records', () => {
    expect(renderToStaticMarkup(<ReportsScreen data={real} range="30d" include={DEFAULT_INCLUDE} onInclude={noop} onExport={noop} />)).toContain('There are no records to export yet.');
  });
  it('links and buttons show a focus ring for keyboard users', () => {
    const css = readFileSync(fileURLToPath(new URL('../src/styles.css', import.meta.url)), 'utf8');
    expect(css).toMatch(/a:focus-visible, button:focus-visible \{ outline: 2px solid var\(--accent\)/);
  });
});

describe('what the person is told about the data (screen readers too)', () => {
  const shell = (notice: Parameters<typeof Shell>[0]['notice'], onRetry?: () => void) => renderToStaticMarkup(<Shell active="overview" org="acme" chainOk notice={notice} onRetry={onRetry}><p>x</p></Shell>);
  it('says that the records are being read, as a status, and marks the page busy', () => {
    const html = shell('loading');
    expect(html).toContain('role="status"');
    expect(html).toContain('Reading your records…');
    expect(html).toContain('aria-busy="true"');
  });
  it('says why the sample is shown, and offers a retry only when trying again can help', () => {
    expect(shell('flag_off')).toContain('Ledger is not turned on for your account yet.');
    expect(shell('flag_off', noop)).not.toContain('Try again');
    expect(shell('unreachable', noop)).toContain('The Ingot server could not be reached.');
    expect(shell('unreachable', noop)).toContain('Try again');
    expect(shell('error', noop)).toContain('Your records could not be read.');
  });
  it('says nothing when the records were read, when the plan note speaks for itself, or when signed out', () => {
    for (const n of [undefined, 'plan', 'signed_out'] as const) expect(shell(n)).not.toContain('lg-banner');
  });
  it('the sign-in wait is announced and the button says it is busy', () => {
    const html = renderToStaticMarkup(<SignInScreen busy onSignIn={noop} />);
    expect(html).toMatch(/role="status"[^>]*>Finish the sign-in/);
    expect(html).toContain('aria-busy="true"');
  });
});

describe('keyboard and missing pages', () => {
  it('has a skip link before the sidebar and a page the focus can move to', () => {
    const html = renderToStaticMarkup(<Shell active="overview" org="acme" chainOk><p>x</p></Shell>);
    expect(html.indexOf('lg-skip')).toBeLessThan(html.indexOf('lg-side'));
    expect(html).toContain('Skip to content');
    expect(html).toMatch(/<main id="lg-main" tabindex="-1"/);
  });
  it('a change that is not there, and an empty record, say so instead of showing another page', () => {
    expect(renderToStaticMarkup(<ChangeMissing empty={false} />)).toContain('Change not found');
    expect(renderToStaticMarkup(<ChangeMissing empty />)).toContain('No changes yet');
    expect(renderToStaticMarkup(<ChangeMissing empty />)).toContain('href="#/overview"');
  });
});

describe('first start', () => {
  it('shows a status while the app asks who is signed in, never a blank window', () => {
    const html = renderToStaticMarkup(<SplashScreen />);
    expect(html).toMatch(/role="status"[^>]*>Opening Ledger…/);
    expect(html).toContain('aria-busy="true"');
  });
});

describe('high contrast', () => {
  it('has rules for forced colors so the chosen option and the on switch stay visible', () => {
    const css = readFileSync(fileURLToPath(new URL('../src/styles.css', import.meta.url)), 'utf8');
    expect(css).toMatch(/@media \(forced-colors: active\)[\s\S]*aria-pressed='true'\][\s\S]*Highlight/);
  });
});

describe('Show in Finder after an export', () => {
  const html = (platform: string, canReveal = true) => renderToStaticMarkup(<ReportsScreen data={{ ...SAMPLE, sample: false, repos: ['acme/shop'] }} range="30d" include={DEFAULT_INCLUDE} onInclude={noop} onExport={noop} onReveal={noop} platform={platform} exporting={{ busy: false, message: 'Saved /tmp/a.json', canReveal }} />);
  it('words the button for the system', () => {
    expect(html('darwin')).toContain('Show in Finder');
    expect(html('win32')).toContain('Show in File Explorer');
    expect(html('linux')).toContain('Show in folder');
  });
  it('is not there when nothing was written', () => {
    expect(html('darwin', false)).not.toContain('Show in Finder');
  });
});

describe('a broken chain is said loudly', () => {
  const broken = { ...SAMPLE, sample: false, brokenRepos: ['acme/api'] };
  it('on the overview and on the reports, as an alert', () => {
    for (const html of [renderToStaticMarkup(<OverviewScreen data={broken} range="all" onRange={noop} />), renderToStaticMarkup(<ReportsScreen data={broken} range="30d" include={DEFAULT_INCLUDE} onInclude={noop} />)]) {
      expect(html).toMatch(/role="alert"[^>]*>The record chain is broken in acme\/api\./);
    }
    expect(renderToStaticMarkup(<OverviewScreen data={SAMPLE} range="all" onRange={noop} />)).not.toContain('record chain is broken');
  });
});

describe('the Changes page lists every change', () => {
  it('shows all of them whatever their age, newest first as given, with links to their records', () => {
    const old = { ...SAMPLE, changes: SAMPLE.changes.map((c, i) => ({ ...c, ageDays: i * 400 })) };
    const html = renderToStaticMarkup(<ChangesScreen data={old} />);
    for (const c of SAMPLE.changes) expect(html).toContain(`href="#/changes/${c.id}"`);
    expect(html).toContain('All changes · sample data');
  });
  it('says when nothing is recorded, and names a broken chain', () => {
    const none = { ...SAMPLE, sample: false, changes: [], brokenRepos: ['acme/api'] };
    const html = renderToStaticMarkup(<ChangesScreen data={none} />);
    expect(html).toContain('No changes yet');
    expect(html).toContain('record chain is broken in acme/api');
  });
});

describe('a very large record', () => {
  const many = (n: number) => ({ ...SAMPLE, sample: false, repos: ['a/b'], changes: Array.from({ length: n }, (_, i) => ({ ...SAMPLE.changes[0]!, id: `c${i}`, title: `Pull request #${i}`, ageDays: 1 })) });
  it('draws one page of rows, says how many there are, and offers more', () => {
    for (const html of [renderToStaticMarkup(<OverviewScreen data={many(5000)} range="30d" onRange={noop} />), renderToStaticMarkup(<ChangesScreen data={many(5000)} />)]) {
      expect(html.match(/class="lg-row"/g)).toHaveLength(PAGE_SIZE);
      expect(html).toContain(`Showing ${PAGE_SIZE} of 5000`);
      expect(html).toContain('Show more');
    }
  });
  it('a short list has no paging', () => {
    const html = renderToStaticMarkup(<ChangesScreen data={many(PAGE_SIZE)} />);
    expect(html.match(/class="lg-row"/g)).toHaveLength(PAGE_SIZE);
    expect(html).not.toContain('Show more');
  });
});

describe('the Changes search box', () => {
  it('is there when there are changes, and not when the record is empty', () => {
    expect(renderToStaticMarkup(<ChangesScreen data={SAMPLE} />)).toContain('type="search"');
    expect(renderToStaticMarkup(<ChangesScreen data={{ ...SAMPLE, sample: false, changes: [] }} />)).not.toContain('type="search"');
  });
});

describe('the Changes status filter', () => {
  it('offers All and each state, All first and chosen', () => {
    const html = renderToStaticMarkup(<ChangesScreen data={SAMPLE} />);
    expect(html).toMatch(/aria-pressed="true">All</);
    for (const label of ['Sealed', 'License match', 'Awaiting review']) expect(html).toContain(`>${label}<`);
  });
});

describe('the Reports preview matches the report (IDEA-1483)', () => {
  const real = { ...SAMPLE, sample: undefined, repos: ['acme/shop'], licenseChecked: false, report: { ...SAMPLE.report, repo: 'acme/shop' } };
  const html = (data: typeof real, include = { ...DEFAULT_INCLUDE, records: false, licenses: false, integrity: false }) => renderToStaticMarkup(<ReportsScreen data={data} range="30d" include={include} onInclude={noop} />);
  it('real data: records, license counts and proof of integrity are locked on, only the SBOM is a choice', () => {
    const h = html(real);
    const boxes = h.match(/<input type="checkbox"[^>]*>/g) ?? [];
    expect(boxes.filter((b) => /disabled/.test(b) && /checked/.test(b))).toHaveLength(3);
    expect(boxes.filter((b) => !/disabled/.test(b))).toHaveLength(1);
    expect(h.match(/Always in a signed report/g)).toHaveLength(3);
    expect(h).toContain('lg-paper__hash');
    expect(h).not.toContain('signed by not signed yet');
  });
  it('the sample keeps working switches', () => {
    const h = renderToStaticMarkup(<ReportsScreen data={SAMPLE} range="30d" include={{ ...DEFAULT_INCLUDE, integrity: false }} onInclude={noop} />);
    expect((h.match(/<input type="checkbox"[^>]*>/g) ?? []).some((b) => /disabled/.test(b))).toBe(false);
    expect(h).not.toContain('lg-paper__hash');
  });
  it('no repository yet: the preview says so, not "0 repositories"', () => {
    const empty = { ...real, repos: [], report: { ...real.report, repo: '', period: 'No records yet', integrity: '—' } };
    const h = html(empty);
    expect(h).toContain('No repository yet');
    expect(h).not.toContain('0 repositories');
  });
});

describe('a change shows its own license findings (IDEA-1488)', () => {
  const change = SAMPLE.changes[0]!;
  const f = (id: string, over: Record<string, unknown> = {}) => ({ id, title: change.title, repo: change.repo, path: `src/${id}.ts`, changeId: change.id, license: 'GPL-3.0-only', match: 100, source: 'declared in the file header', state: 'open' as const, ...over });
  it('lists them with the reason and the state', () => {
    const html = renderToStaticMarkup(<ChangeScreen change={change} findings={[f('a'), f('b', { license: 'MPL-2.0', state: 'accepted' })]} />);
    expect(html).toContain('License findings');
    expect(html).toContain('src/a.ts');
    expect(html).toContain('declared in the file header');
    expect(html).toContain('Blocks release');
    expect(html).toContain('Accepted');
  });
  it('shows no empty list when there are none', () => {
    expect(renderToStaticMarkup(<ChangeScreen change={change} findings={[]} />)).not.toContain('License findings');
    expect(renderToStaticMarkup(<ChangeScreen change={change} />)).not.toContain('License findings');
  });
});

describe('deciding on a finding (IDEA-1492)', () => {
  const change = SAMPLE.changes[0]!;
  const f = (state: 'open' | 'accepted' | 'rewritten', over: Record<string, unknown> = {}) => ({ id: state, title: change.title, repo: change.repo, path: `src/${state}.ts`, changeId: change.id, license: 'GPL-3.0-only', match: 100, source: 'declared in the file header', state, ...over });
  const decide = async () => ({ ok: true as const });
  const html = (findings: ReturnType<typeof f>[], withDecide = true) => renderToStaticMarkup(<ChangeScreen change={change} findings={findings} {...(withDecide ? { onDecide: decide } : {})} />);
  it('offers only what makes sense for the state: open can be accepted or rewritten, the others can be reopened', () => {
    const buttons = (state: 'open' | 'accepted' | 'rewritten') => [...html([f(state)]).matchAll(/<button[^>]*>([^<]*)<\/button>/g)].map((m) => m[1]);
    expect(buttons('open')).toEqual(['Accept…', 'Mark rewritten…']);
    expect(buttons('accepted')).toEqual(['Reopen', 'Mark rewritten…']);
    expect(buttons('rewritten')).toEqual(['Reopen', 'Accept…']);
  });
  it('without a decider there are no buttons (the sample, a plan without the check), but the decision is still shown', () => {
    const h = html([f('accepted', { decidedBy: 'lee@acme.com', decidedAt: '2026-12-05T11:00:00Z', note: 'LEGAL-42' })], false);
    expect(h).not.toContain('<button');
    expect(h).toContain('Accepted by lee@acme.com on');
    expect(h).toContain('LEGAL-42');
  });
  it('an open finding shows no decision line', () => {
    expect(html([f('open', { decidedBy: 'lee@acme.com' })], false)).not.toContain('by lee@acme.com');
  });
});

describe('the Licenses tabs show who decided and why (IDEA-1497)', () => {
  const base = { id: 'f', title: 'Pull request #7', repo: 'acme/shop', path: 'src/a.ts', changeId: 'acme-shop-1', license: 'GPL-3.0-only', match: 100, source: 'declared in the file header' };
  const decided = { decidedBy: 'lee@acme.com', decidedAt: '2026-12-05T11:00:00Z', note: 'LEGAL-42: internal tool only' };
  it('Accepted lists the person, the time and the note', () => {
    const h = renderToStaticMarkup(<LicensesScreen findings={[{ ...base, state: 'accepted', ...decided }]} filter="accepted" onFilter={noop} real />);
    expect(h).toContain('Accepted by lee@acme.com on');
    expect(h).toContain('LEGAL-42: internal tool only');
  });
  it('Rewritten says so, and an open finding or the sample shows no decision line', () => {
    expect(renderToStaticMarkup(<LicensesScreen findings={[{ ...base, state: 'rewritten', ...decided }]} filter="rewritten" onFilter={noop} real />)).toContain('Marked rewritten by lee@acme.com');
    expect(renderToStaticMarkup(<LicensesScreen findings={[{ ...base, state: 'open', ...decided }]} filter="open" onFilter={noop} real />)).not.toContain('by lee@acme.com');
    expect(renderToStaticMarkup(<LicensesScreen findings={SAMPLE.findings} filter="accepted" onFilter={noop} />)).not.toContain(' by ');
  });
});
