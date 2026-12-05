import { useState } from 'react';
import { SAMPLE, type FindingState, type LedgerData, type RangeKey } from '@ingot-ledger/core';
import { ChangeScreen, DEFAULT_INCLUDE, LicensesScreen, OverviewScreen, ReportsScreen, Shell, type Include, type NavKey, type ThemePref } from '@ingot-ledger/ui';
import type { Route } from './route';

export interface ScreensProps {
  route: Route;
  account?: string;
  onSignOut: () => void;
  theme?: ThemePref;
  onTheme?: (theme: ThemePref) => void;
  /** Sample data until the app reads the records from ingot-server. */
  data?: LedgerData;
}

/** The four screens inside the shell. The choices (range, filter, include) live here so they survive moving between screens. */
export function Screens({ route, account, onSignOut, theme, onTheme, data = SAMPLE }: ScreensProps) {
  const [range, setRange] = useState<RangeKey>('30d');
  const [filter, setFilter] = useState<FindingState>('open');
  const [include, setInclude] = useState<Include>(DEFAULT_INCLUDE);
  const change = route.page === 'change' ? (data.changes.find((c) => c.id === route.id) ?? (route.id ? undefined : data.changes[0])) : undefined;
  const active: NavKey = route.page === 'change' && change ? 'changes' : route.page === 'licenses' ? 'licenses' : route.page === 'reports' ? 'reports' : 'overview';
  return (
    <Shell active={active} org={data.org} chainOk={data.chainOk} account={account} onSignOut={onSignOut} theme={theme} onTheme={onTheme}>
      {route.page === 'change' && change ? <ChangeScreen change={change} /> : null}
      {route.page === 'licenses' ? <LicensesScreen findings={data.findings} filter={filter} onFilter={setFilter} /> : null}
      {route.page === 'reports' ? <ReportsScreen data={data} range={range} include={include} onInclude={(k, on) => setInclude({ ...include, [k]: on })} /> : null}
      {active === 'overview' ? <OverviewScreen data={data} range={range} onRange={setRange} /> : null}
    </Shell>
  );
}
