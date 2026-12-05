// Ingot account sign-in for the desktop app. Same contract as the Ingot IDE client
// (yaghobieh/ingot packages/ingot-core/src/node/account/ide-client.ts, canonical copy in ingot-server
// packages/shared/src/ide-client.ts): browser to <portal>/ide/authorize with PKCE (S256) and a
// 127.0.0.1 loopback callback, then the code is exchanged at <server>/api/ide/token.
import { createHash, randomBytes } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

export const IDE_AUTH_PATHS = {
  authorizePage: '/ide/authorize',
  token: '/api/ide/token',
  revoke: '/api/ide/revoke',
  status: '/api/ide/status',
} as const;
export const IDE_GRANT_TYPES = { authorizationCode: 'authorization_code', refreshToken: 'refresh_token' } as const;
export const PKCE_METHOD = 'S256';
export const DEFAULT_PORTAL_URL = 'https://www.ingotide.com';
export const DEFAULT_SERVER_URL = 'https://ingot-server.fly.dev';

/**
 * Where to sign in and read records. An installed app always uses the baked-in addresses: a person needs no setting, and a stray variable in
 * their shell cannot send their sign-in elsewhere. Developers (unpackaged runs) can point it at a local server with INGOT_PORTAL_URL / INGOT_SERVER_URL.
 */
export function accountUrls(env: Readonly<Record<string, string | undefined>>, packaged: boolean): { portalUrl?: string; serverUrl?: string } {
  if (packaged) return {};
  const pick = (v: string | undefined) => v?.trim() || undefined;
  return { portalUrl: pick(env.INGOT_PORTAL_URL), serverUrl: pick(env.INGOT_SERVER_URL) };
}
export const CLIENT_NAME = 'Ingot Ledger';
const CALLBACK_PATH = '/callback';
const REQUEST_TIMEOUT_MS = 30_000;

export interface IdeTokenResponse {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  refresh_expires_in: number;
  token_type?: string;
}

export interface StoredSession {
  accessToken: string;
  refreshToken: string;
  accessExpiresAt: number;
  refreshExpiresAt: number;
  account?: string;
}

export interface AccountProfile {
  name: string;
  email?: string;
  plan?: string;
  avatarUrl?: string;
}

export class IdeAuthError extends Error {
  constructor(
    readonly code: string,
    readonly status = 0,
  ) {
    super(code);
  }
}

const b64url = (b: Buffer) => b.toString('base64url');

export function pkcePair(): { verifier: string; challenge: string } {
  const verifier = b64url(randomBytes(48));
  return { verifier, challenge: b64url(createHash('sha256').update(verifier).digest()) };
}

export function toStoredSession(t: IdeTokenResponse, now = Date.now()): StoredSession {
  return {
    accessToken: t.access_token,
    refreshToken: t.refresh_token,
    accessExpiresAt: now + t.expires_in * 1000,
    refreshExpiresAt: now + t.refresh_expires_in * 1000,
  };
}

export interface SignInHandle {
  authorizeUrl: string;
  redirectUri: string;
  code: Promise<string>;
  verifier: string;
  close(): void;
}

function page(title: string, text: string): string {
  return `<!doctype html><meta charset="utf-8"><title>${title}</title>
<body style="margin:0;height:100vh;display:grid;place-items:center;background:#0B0F0D;color:#E8F2EC;font:16px system-ui,sans-serif">
<div style="text-align:center"><div style="font-size:28px;color:#2BE37A;margin-bottom:8px">${title}</div><div>${text}</div></div></body>`;
}

const ERROR_TEXT: Record<string, string> = {
  access_denied: 'Sign-in was cancelled.',
  state_mismatch: 'This sign-in link is not for this app. Start again from Ingot Ledger.',
};

export class IngotAccountClient {
  readonly portalUrl: string;
  readonly serverUrl: string;
  private readonly fetchImpl: typeof fetch;

  constructor(opts: { portalUrl?: string; serverUrl?: string; fetch?: typeof fetch } = {}) {
    this.portalUrl = (opts.portalUrl ?? DEFAULT_PORTAL_URL).replace(/\/$/, '');
    this.serverUrl = (opts.serverUrl ?? DEFAULT_SERVER_URL).replace(/\/$/, '');
    this.fetchImpl = opts.fetch ?? fetch;
  }

  /** Start a loopback server on 127.0.0.1 (random port) and build the portal authorize URL. */
  async beginSignIn(): Promise<SignInHandle> {
    const { verifier, challenge } = pkcePair();
    const state = b64url(randomBytes(16));
    let resolveCode!: (c: string) => void;
    let rejectCode!: (e: Error) => void;
    const code = new Promise<string>((res, rej) => {
      resolveCode = res;
      rejectCode = rej;
    });
    code.catch(() => undefined);
    const server: Server = createServer((req, res) => {
      const url = new URL(req.url ?? '/', 'http://127.0.0.1');
      if (url.pathname !== CALLBACK_PATH) {
        res.writeHead(404).end();
        return;
      }
      const error = url.searchParams.get('state') !== state ? 'state_mismatch' : url.searchParams.get('error');
      res.writeHead(error ? 400 : 200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
      if (error) {
        rejectCode(new IdeAuthError(error));
        res.end(page('Sign-in did not finish', ERROR_TEXT[error] ?? 'Something went wrong. Try again from Ingot Ledger.'));
        return;
      }
      resolveCode(url.searchParams.get('code') ?? '');
      res.end(page('Signed in', 'You can close this tab and return to Ingot Ledger.'));
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    const redirectUri = `http://127.0.0.1:${(server.address() as AddressInfo).port}${CALLBACK_PATH}`;
    const params = new URLSearchParams({ client_name: CLIENT_NAME, redirect_uri: redirectUri, state, code_challenge: challenge, code_challenge_method: PKCE_METHOD });
    return { authorizeUrl: `${this.portalUrl}${IDE_AUTH_PATHS.authorizePage}?${params}`, redirectUri, code, verifier, close: () => server.close() };
  }

  exchange(code: string, verifier: string, redirectUri: string): Promise<IdeTokenResponse> {
    return this.token({ grant_type: IDE_GRANT_TYPES.authorizationCode, code, code_verifier: verifier, redirect_uri: redirectUri });
  }

  refresh(refreshToken: string): Promise<IdeTokenResponse> {
    return this.token({ grant_type: IDE_GRANT_TYPES.refreshToken, refresh_token: refreshToken });
  }

  async revoke(token: string): Promise<void> {
    await this.fetchImpl(`${this.serverUrl}${IDE_AUTH_PATHS.revoke}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token }) });
  }

  /** The signed-in user as the server says (best effort: undefined when it cannot be read). */
  async profile(accessToken: string): Promise<AccountProfile | undefined> {
    const r = await this.fetchImpl(`${this.serverUrl}${IDE_AUTH_PATHS.status}`, { headers: { authorization: `Bearer ${accessToken}` }, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
    if (!r.ok) return undefined;
    const d = (await r.json().catch(() => ({}))) as { user?: { email?: string; name?: string; plan?: unknown; avatarUrl?: string }; email?: string };
    const email = d.user?.email ?? d.email;
    const name = d.user?.name ?? email;
    if (!name) return undefined;
    return { name, ...(email ? { email } : {}), ...(d.user?.plan ? { plan: String(d.user.plan) } : {}), ...(d.user?.avatarUrl ? { avatarUrl: d.user.avatarUrl } : {}) };
  }

  /** Account name / email for the signed-in user (best effort). */
  async account(accessToken: string): Promise<string | undefined> {
    const p = await this.profile(accessToken);
    return p?.email ?? p?.name;
  }

  private async token(body: Record<string, string>): Promise<IdeTokenResponse> {
    const r = await this.fetchImpl(`${this.serverUrl}${IDE_AUTH_PATHS.token}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    const data = (await r.json().catch(() => ({}))) as IdeTokenResponse & { error?: string };
    if (!r.ok) throw new IdeAuthError(data.error ?? `token_${r.status}`, r.status);
    return data;
  }
}
