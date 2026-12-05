/** IPC contract between the renderer (via preload) and the main process. */
export const IPC = {
  authStatus: 'auth:status',
  signIn: 'auth:sign-in',
  signOut: 'auth:sign-out',
} as const;

/** Pushed from the main process to the renderer (not request/response). */
export const EVENTS = { authChanged: 'auth:changed' } as const;

export interface AuthState {
  signedIn: boolean;
  account?: string;
}

/** What the preload exposes as `window.ledger`. */
export interface LedgerBridge {
  auth: {
    status(): Promise<AuthState>;
    signIn(): Promise<AuthState>;
    signOut(): Promise<AuthState>;
    /** The sign-in changed in another Ingot app (shared Ingot account). Returns the unsubscribe function. */
    onChange(listener: (state: AuthState) => void): () => void;
  };
  platform: string;
  version: string;
}
