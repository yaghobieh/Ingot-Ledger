import { Logo } from './Logo';

export interface SignInScreenProps {
  /** The browser is open and the app waits for the sign-in to finish. */
  busy?: boolean;
  /** Short message when the last attempt failed or was cancelled. */
  error?: string;
  onSignIn: () => void;
}

/** Shown while nobody is signed in. Ledger has no password of its own: it uses the Ingot account, like every Ingot app. */
export function SignInScreen({ busy = false, error, onSignIn }: SignInScreenProps) {
  return (
    <main className="lg-signin">
      <div className="lg-signin__card">
        <Logo size={64} />
        <h1 className="lg-signin__title">Ingot Ledger</h1>
        <p className="lg-signin__lead">Sign in with your Ingot account to see the record of every AI-made change.</p>
        <button type="button" className="lg-button" disabled={busy} onClick={onSignIn}>
          {busy ? 'Waiting for your browser…' : 'Sign in with Ingot'}
        </button>
        {busy ? <p className="lg-signin__hint">Finish the sign-in in your browser, then come back here.</p> : null}
        {error ? <p className="lg-signin__error" role="alert">{error}</p> : null}
      </div>
    </main>
  );
}
