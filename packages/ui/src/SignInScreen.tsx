import { Logo } from './Logo';
import { dirOf, tServerMessage, useLocale, useT } from './i18n';

export interface SignInScreenProps {
  /** The browser is open and the app waits for the sign-in to finish. */
  busy?: boolean;
  /** Short message when the last attempt failed or was cancelled. */
  error?: string;
  onSignIn: () => void;
}

/** Shown while nobody is signed in. Ledger has no password of its own: it uses the Ingot account, like every Ingot app. */
export function SignInScreen({ busy = false, error, onSignIn }: SignInScreenProps) {
  const t = useT();
  return (
    <main className="lg-signin" dir={dirOf(useLocale())}>
      <div className="lg-signin__card">
        <Logo size={64} />
        <h1 className="lg-signin__title">Ingot Ledger</h1>
        <p className="lg-signin__lead">{t('Sign in with your Ingot account to see the record of every AI-made change.')}</p>
        <button type="button" className="lg-button" disabled={busy} aria-busy={busy ? 'true' : undefined} onClick={onSignIn}>
          {busy ? t('Waiting for your browser…') : t('Sign in with Ingot')}
        </button>
        {busy ? <p className="lg-signin__hint" role="status">{t('Finish the sign-in in your browser, then come back here.')}</p> : null}
        {error ? <p className="lg-signin__error" role="alert">{tServerMessage(t, error)}</p> : null}
      </div>
    </main>
  );
}
