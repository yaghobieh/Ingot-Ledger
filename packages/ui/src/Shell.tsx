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

/** What the banner above the page says about the data: it is being read, or why the sample is shown. */
export type LoadNotice = 'loading' | 'signed_out' | 'flag_off' | 'plan' | 'unreachable' | 'error';

const NOTICE: Partial<Record<LoadNotice, string>> = {
  loading: 'Reading your records…',
  flag_off: 'Ledger is not turned on for your account yet. You are seeing sample data.',
  unreachable: 'The Ingot server could not be reached. You are seeing sample data.',
  error: 'Your records could not be read. You are seeing sample data.',
};
const RETRY: LoadNotice[] = ['unreachable', 'error'];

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
  notice?: LoadNotice;
  onRetry?: () => void;
  children: ReactNode;
}

/** The window of the app: the grey sidebar with the logo, the four places and the state of the record, and the page next to it. */
export function Shell({ active, org, chainOk, account, onSignOut, theme, onTheme, localePref, onLocale, notice, onRetry, children }: ShellProps) {
  const t = useT();
  const locale: Locale = useLocale();
  return (
    <div className="lg-app" dir={dirOf(locale)}>
      <button type="button" className="lg-skip" onClick={() => document.getElementById('lg-main')?.focus()}>
        {t('Skip to content')}
      </button>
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
      <main id="lg-main" tabIndex={-1} className="lg-page" aria-busy={notice === 'loading' ? 'true' : undefined}>
        {notice && NOTICE[notice] ? (
          <p className="lg-banner" role="status">
            {t(NOTICE[notice]!)}
            {onRetry && RETRY.includes(notice) ? (
              <button type="button" className="lg-banner__retry" onClick={onRetry}>
                {t('Try again')}
              </button>
            ) : null}
          </p>
        ) : null}
        {children}
      </main>
    </div>
  );
}
