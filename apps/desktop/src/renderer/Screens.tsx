import { useEffect, useRef, useState } from 'react';
import { SAMPLE, needsPlan, viewFor, type FindingState, type LedgerData, type RangeKey } from '@ingot-ledger/core';
import { ChangeMissing, ChangeScreen, ChangesScreen, DEFAULT_INCLUDE, LicensesScreen, OverviewScreen, ReportsScreen, Shell, type ExportKind, type ExportStatus, type FindingDecider, type Include, type LoadNotice, type LocalePref, type NavKey, type ThemePref, useT } from '@ingot-ledger/ui';
import type { Route } from './route';

const NAV_LABEL: Record<NavKey, string> = { overview: 'Overview', changes: 'Changes', licenses: 'Licenses', reports: 'Reports' };

export interface ScreensProps {
  route: Route;
  account?: string;
  onSignOut: () => void;
  theme?: ThemePref;
  onTheme?: (theme: ThemePref) => void;
  localePref?: LocalePref;
  onLocale?: (pref: LocalePref) => void;
  /** The sample until the account's records were read from ingot-server. */
  data?: LedgerData;
  /** Reports: the repository downloads are for, and the download calls. */
  repo?: string;
  onRepo?: (repo: string) => void;
  onExport?: (kind: ExportKind, includeSbom: boolean) => void;
  exporting?: ExportStatus;
  /** Why the sample is shown, or that the first read is running; with a retry. */
  notice?: LoadNotice;
  onRetry?: () => void;
  /** Show the file just exported; `platform` words the button (Finder, File Explorer). */
  onReveal?: () => void;
  platform?: string;
  /** Accept, mark rewritten or reopen a license finding (real data only). */
  onDecide?: FindingDecider;
}

/** The four screens inside the shell. The choices (range, filter, include) live here so they survive moving between screens. */
export function Screens({ route, account, onSignOut, theme, onTheme, localePref, onLocale, data: all = SAMPLE, repo, onRepo, onExport, exporting, notice, onRetry, onReveal, platform, onDecide }: ScreensProps) {
  // Reports are for one repository; the overview and the licenses show them all.
  const data = route.page === 'reports' ? viewFor(all, repo) : all;
  const [range, setRange] = useState<RangeKey>('30d');
  const [filter, setFilter] = useState<FindingState>('open');
  const [include, setInclude] = useState<Include>(DEFAULT_INCLUDE);
  const change = route.page === 'change' ? data.changes.find((c) => c.id === route.id) : undefined;
  const active: NavKey = route.page === 'change' || route.page === 'changes' ? 'changes' : route.page === 'licenses' ? 'licenses' : route.page === 'reports' ? 'reports' : 'overview';
  const t = useT();
  const first = useRef(true);
  // Screen readers: the window title names the page, and moving to another page moves the focus to it (not on the first draw).
  useEffect(() => {
    document.title = `${t(NAV_LABEL[active])} · Ingot Ledger`;
    if (first.current) first.current = false;
    else document.getElementById('lg-main')?.focus();
  }, [active, route.page === 'change' ? route.id : undefined, t]);
  return (
    <Shell active={active} org={data.org} chainOk={data.chainOk} account={account} onSignOut={onSignOut} theme={theme} onTheme={onTheme} localePref={localePref} onLocale={onLocale} notice={notice} onRetry={onRetry}>
      {route.page === 'changes' ? <ChangesScreen data={data} /> : null}
      {route.page === 'change' ? change ? <ChangeScreen change={change} findings={data.findings.filter((f) => f.changeId === change.id)} {...(onDecide && !data.sample && !needsPlan(data.entitlements, 'licenseCheck') ? { onDecide } : {})} /> : <ChangeMissing empty={data.changes.length === 0} /> : null}
      {route.page === 'licenses' ? <LicensesScreen findings={data.findings} filter={filter} onFilter={setFilter} real={!data.sample} checked={data.licenseChecked !== false || (data.licenseCoverage?.checked ?? 0) > 0} coverage={data.licenseCoverage} notIncluded={needsPlan(data.entitlements, 'licenseCheck')} /> : null}
      {route.page === 'reports' ? <ReportsScreen data={data} range={range} include={include} onInclude={(k, on) => setInclude({ ...include, [k]: on })} repo={repo} onRepo={onRepo} onExport={onExport ? (kind) => onExport(kind, include.sbom) : undefined} exporting={exporting} onReveal={onReveal} platform={platform} /> : null}
      {active === 'overview' ? <OverviewScreen data={data} range={range} onRange={setRange} /> : null}
    </Shell>
  );
}
