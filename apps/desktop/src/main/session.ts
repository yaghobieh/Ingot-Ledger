import type { AuthState } from '../shared/ipc';
import { IdeAuthError, IngotAccountClient, toStoredSession } from './auth';
import { FRESH_SKEW_MS, SHARED_WRITER, SharedSessionStore, type SharedSession } from './shared-session';

const HTTP_REJECTED = new Set([400, 401]);

/**
 * The Ingot account of this app (IDEA-1278). The session is not kept here: it is the one shared by the Ingot desktop apps of this OS user
 * (`~/.ingot/account`, see shared-session.ts). Signed in at the IDE means signed in here; "Sign in with Ingot" here writes it for the others;
 * sign-out here deletes it for all. A session is used only against the server that issued it (`origin`).
 */
export class AccountSession {
  private pending?: Promise<AuthState>;
  private readonly origin: string;
  private stopWatching?: () => void;
  private lastEmitted = '';

  constructor(
    private readonly client: IngotAccountClient,
    private readonly shared: SharedSessionStore,
    private readonly openExternal: (url: string) => Promise<void>,
    private readonly timeoutMs = 5 * 60_000,
    private readonly now: () => number = Date.now,
  ) {
    this.origin = new URL(client.serverUrl).origin;
  }

  /** The shared session if it is ours to use: same server, refresh token not expired. */
  private current(): SharedSession | undefined {
    const s = this.shared.read();
    return s && s.origin === this.origin && s.refreshExpiresAt > this.now() ? s : undefined;
  }

  private stateOf(s: SharedSession | undefined): AuthState {
    if (!s) return { signedIn: false };
    const account = s.user?.email ?? s.user?.name;
    return account ? { signedIn: true, account } : { signedIn: true };
  }

  async status(): Promise<AuthState> {
    const s = this.current();
    if (s && s.accessExpiresAt <= this.now() + FRESH_SKEW_MS) await this.keepFresh().catch(() => undefined);
    const state = this.stateOf(this.current());
    this.lastEmitted = JSON.stringify(state);
    return state;
  }

  /**
   * Token refresh in one place: under the shared lock, so two apps never spend the same single-use refresh token. If another app refreshed
   * first its tokens are used as they are. A rejected refresh token signs out (everywhere, as it is dead for everyone); a network error does not.
   */
  private async keepFresh(): Promise<void> {
    await this.shared.exclusive(async () => {
      const latest = this.current();
      if (!latest || latest.accessExpiresAt - this.now() > FRESH_SKEW_MS) return;
      try {
        const t = toStoredSession(await this.client.refresh(latest.refreshToken), this.now());
        const again = this.shared.read();
        if (!again || again.origin !== this.origin) return; // signed out meanwhile: not brought back
        const { v: _v, updatedAt: _u, ...rest } = again;
        this.shared.write({ ...rest, ...t, writtenBy: SHARED_WRITER });
      } catch (e) {
        if (e instanceof IdeAuthError && HTTP_REJECTED.has(e.status)) this.shared.clear(this.origin);
        else throw e;
      }
    });
  }

  /** The access token, refreshed when it is about to expire; undefined when signed out or offline with a spent one. */
  async accessToken(): Promise<string | undefined> {
    await this.status();
    const s = this.current();
    return s && s.accessExpiresAt > this.now() ? s.accessToken : undefined;
  }

  /** One sign-in at a time; a second click while waiting returns the same promise. */
  signIn(): Promise<AuthState> {
    this.pending ??= this.doSignIn().finally(() => (this.pending = undefined));
    return this.pending;
  }

  private async doSignIn(): Promise<AuthState> {
    const h = await this.client.beginSignIn();
    let timer: NodeJS.Timeout | undefined;
    try {
      await this.openExternal(h.authorizeUrl);
      const code = await Promise.race([
        h.code,
        new Promise<never>((_, rej) => (timer = setTimeout(() => rej(new Error('Sign-in timed out')), this.timeoutMs))),
      ]);
      const tokens = toStoredSession(await this.client.exchange(code, h.verifier, h.redirectUri), this.now());
      const user = await this.client.profile(tokens.accessToken).catch(() => undefined);
      this.shared.write({ origin: this.origin, portalUrl: this.client.portalUrl, ...tokens, ...(user ? { user } : {}), writtenBy: SHARED_WRITER });
      return this.status();
    } finally {
      if (timer) clearTimeout(timer);
      h.close();
    }
  }

  /** Signs out of Ingot in every app: deletes the shared session (only one of this server) and revokes the refresh token. */
  async signOut(): Promise<AuthState> {
    const s = this.shared.read();
    this.shared.clear(this.origin);
    if (s && s.origin === this.origin) await this.client.revoke(s.refreshToken).catch(() => undefined); // offline sign-out still works locally
    const state: AuthState = { signedIn: false };
    this.lastEmitted = JSON.stringify(state);
    return state;
  }

  /** Calls `listener` when the sign-in changes in another Ingot app (signed in, out, or a different account). Returns the stop function. */
  watch(listener: (state: AuthState) => void, intervalMs?: number): () => void {
    this.stopWatching?.();
    this.stopWatching = this.shared.watch(() => {
      const state = this.stateOf(this.current());
      const key = JSON.stringify(state);
      if (key === this.lastEmitted) return;
      this.lastEmitted = key;
      listener(state);
    }, intervalMs);
    return this.stopWatching;
  }

  dispose(): void {
    this.stopWatching?.();
  }
}
