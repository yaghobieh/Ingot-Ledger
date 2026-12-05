import type { ReactNode } from 'react';
import { Logo } from './Logo';
import { StatusDot } from './parts';

export type NavKey = 'overview' | 'changes' | 'licenses' | 'reports';

export const NAV: { key: NavKey; label: string; href: string }[] = [
  { key: 'overview', label: 'Overview', href: '#/overview' },
  { key: 'changes', label: 'Changes', href: '#/changes' },
  { key: 'licenses', label: 'Licenses', href: '#/licenses' },
  { key: 'reports', label: 'Reports', href: '#/reports' },
];

export interface ShellProps {
  active: NavKey;
  org: string;
  /** The hash chain of the repo checks out. */
  chainOk: boolean;
  account?: string;
  onSignOut?: () => void;
  children: ReactNode;
}

/** The window of the app: the grey sidebar with the logo, the four places and the state of the record, and the page next to it. */
export function Shell({ active, org, chainOk, account, onSignOut, children }: ShellProps) {
  return (
    <div className="lg-app">
      <nav className="lg-side" aria-label="Ledger">
        <div className="lg-side__brand">
          <Logo />
          <span className="lg-side__name">Ledger</span>
        </div>
        <div className="lg-side__org">{org}</div>
        {NAV.map((n) => (
          <a key={n.key} className="lg-nav" href={n.href} aria-current={n.key === active ? 'page' : undefined}>
            {n.label}
          </a>
        ))}
        {account ? <div className="lg-side__account">{account}</div> : null}
        {onSignOut ? (
          <button type="button" className="lg-side__out" onClick={onSignOut}>
            Sign out
          </button>
        ) : null}
        <div className="lg-side__foot">
          <StatusDot tone={chainOk ? 'ok' : 'bad'} />
          {chainOk ? 'Record intact' : 'Record broken'}
        </div>
      </nav>
      <main className="lg-page">{children}</main>
    </div>
  );
}
