import type { ReactNode } from 'react';
import { Logo } from './Logo';
import { LOCALES, LOCALE_NAMES, dirOf, useLocale, useT, type Locale, type LocalePref } from './i18n';
import { Segmented, StatusDot } from './parts';
import { THEME_OPTIONS, type ThemePref } from './theme';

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
  /** The look choice (System, Light, Dark) and its change; the switch shows when both are given. */
  theme?: ThemePref;
  onTheme?: (theme: ThemePref) => void;
  /** The language choice (System, English, Español, עברית) and its change; the switch shows when both are given. */
  localePref?: LocalePref;
  onLocale?: (pref: LocalePref) => void;
  children: ReactNode;
}

/** The window of the app: the grey sidebar with the logo, the four places and the state of the record, and the page next to it. */
export function Shell({ active, org, chainOk, account, onSignOut, theme, onTheme, localePref, onLocale, children }: ShellProps) {
  const t = useT();
  const locale: Locale = useLocale();
  return (
    <div className="lg-app" dir={dirOf(locale)}>
      <nav className="lg-side" aria-label="Ledger">
        <div className="lg-side__brand">
          <Logo />
          <span className="lg-side__name">Ledger</span>
        </div>
        <div className="lg-side__org">{org}</div>
        {NAV.map((n) => (
          <a key={n.key} className="lg-nav" href={n.href} aria-current={n.key === active ? 'page' : undefined}>
            {t(n.label)}
          </a>
        ))}
        {account ? <div className="lg-side__account">{account}</div> : null}
        {onSignOut ? (
          <button type="button" className="lg-side__out" onClick={onSignOut}>
            {t('Sign out')}
          </button>
        ) : null}
        {theme && onTheme ? (
          <div className="lg-theme">
            <Segmented label={t('Appearance')} options={THEME_OPTIONS.map((o) => ({ key: o.key, label: t(o.label) }))} value={theme} onChange={onTheme} />
          </div>
        ) : null}
        {localePref && onLocale ? (
          <div className="lg-theme lg-lang">
            <select aria-label={t('Language')} value={localePref} onChange={(e) => onLocale(e.target.value as LocalePref)}>
              <option value="system">{t('System')}</option>
              {LOCALES.map((l) => (
                <option key={l} value={l}>
                  {LOCALE_NAMES[l]}
                </option>
              ))}
            </select>
          </div>
        ) : null}
        <div className="lg-side__foot">
          <StatusDot tone={chainOk ? 'ok' : 'bad'} />
          {chainOk ? t('Record intact') : t('Record broken')}
        </div>
      </nav>
      <main className="lg-page">{children}</main>
    </div>
  );
}
