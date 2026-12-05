import { useCallback, useEffect, useState } from 'react';
import type { AuthState, LedgerBridge } from '../shared/ipc';

export interface UseAuth {
  /** undefined until the first answer. */
  state: AuthState | undefined;
  busy: boolean;
  error: string | undefined;
  signIn: () => void;
  signOut: () => void;
}

/** The Ingot account of this window: the first status, changes made in other Ingot apps, and the sign-in and sign-out calls. */
export function useAuth(bridge: LedgerBridge): UseAuth {
  const [state, setState] = useState<AuthState | undefined>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();

  useEffect(() => {
    let live = true;
    void bridge.auth.status().then((s) => live && setState(s)).catch(() => live && setState({ signedIn: false }));
    const stop = bridge.auth.onChange((s) => live && setState(s));
    return () => {
      live = false;
      stop();
    };
  }, [bridge]);

  const signIn = useCallback(() => {
    setBusy(true);
    setError(undefined);
    bridge.auth.signIn().then(setState, (e: unknown) => setError(signInMessage(e))).finally(() => setBusy(false));
  }, [bridge]);

  const signOut = useCallback(() => {
    void bridge.auth.signOut().then(setState);
  }, [bridge]);

  return { state, busy, error, signIn, signOut };
}

/** A person-readable line for a failed sign-in (Electron wraps the main-process message in a longer one). */
export function signInMessage(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);
  if (/access_denied/.test(text)) return 'Sign-in was cancelled.';
  if (/timed out/i.test(text)) return 'Sign-in took too long. Try again.';
  return 'Sign-in did not finish. Try again.';
}
