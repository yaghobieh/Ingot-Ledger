import { Logo } from './Logo';
import { dirOf, useLocale, useT } from './i18n';

/** Shown while the app asks who is signed in (it can take a moment when the Ingot server is slow), so the window is never blank. */
export function SplashScreen() {
  const t = useT();
  return (
    <main className="lg-signin" dir={dirOf(useLocale())} aria-busy="true">
      <div className="lg-signin__card">
        <Logo size={64} />
        <p className="lg-signin__lead" role="status">{t('Opening Ledger…')}</p>
      </div>
    </main>
  );
}
