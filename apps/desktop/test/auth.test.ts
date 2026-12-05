import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import { IdeAuthError, IngotAccountClient, pkcePair, toStoredSession } from '../src/main/auth';
import { AccountSession } from '../src/main/session';
import { SharedSessionStore } from '../src/main/shared-session';

const tmp = mkdtempSync(join(tmpdir(), 'ir-desktop-'));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));


const TOKENS = { access_token: 'ingot_at_abc', refresh_token: 'ingot_rt_def', expires_in: 3600, refresh_expires_in: 2592000, token_type: 'Bearer' };

function serverMock() {
  const calls: { url: string; body?: any; headers?: any }[] = [];
  const fetchImpl = (async (url: string, init: RequestInit = {}) => {
    calls.push({ url, body: init.body ? JSON.parse(init.body as string) : undefined, headers: init.headers });
    if (url.endsWith('/api/ide/token')) return new Response(JSON.stringify(TOKENS), { status: 200 });
    if (url.endsWith('/api/ide/status')) return new Response(JSON.stringify({ user: { email: 'john@ingotide.com' } }));
    if (url.endsWith('/api/ide/revoke')) return new Response('{}');
    return new Response('{}', { status: 404 });
  }) as typeof fetch;
  return { fetchImpl, calls };
}

describe('Ingot account sign-in (PKCE + loopback)', () => {
  it('pkcePair: S256 challenge of a 64-char verifier', () => {
    const { verifier, challenge } = pkcePair();
    expect(verifier).toMatch(/^[\w-]{64}$/);
    expect(challenge).toBe(createHash('sha256').update(verifier).digest('base64url'));
  });

  it('builds the portal authorize URL with a 127.0.0.1 loopback redirect and resolves the code', async () => {
    const c = new IngotAccountClient();
    const h = await c.beginSignIn();
    try {
      const u = new URL(h.authorizeUrl);
      expect(u.origin + u.pathname).toBe('https://www.ingotide.com/ide/authorize');
      expect(u.searchParams.get('client_name')).toBe('Ingot Ledger');
      expect(u.searchParams.get('code_challenge_method')).toBe('S256');
      expect(u.searchParams.get('code_challenge')).toBe(createHash('sha256').update(h.verifier).digest('base64url'));
      expect(h.redirectUri).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/callback$/);
      expect(u.searchParams.get('redirect_uri')).toBe(h.redirectUri);
      const state = u.searchParams.get('state')!;
      const res = await fetch(`${h.redirectUri}?code=the-code&state=${state}`);
      expect(res.status).toBe(200);
      expect(await res.text()).toContain('Signed in');
      expect(await h.code).toBe('the-code');
    } finally {
      h.close();
    }
  });

  it('rejects a callback with the wrong state or an error, without echoing URL text', async () => {
    const h = await new IngotAccountClient().beginSignIn();
    try {
      const res = await fetch(`${h.redirectUri}?code=x&state=wrong`);
      expect(res.status).toBe(400);
      expect(await h.code.catch((e: IdeAuthError) => e.code)).toBe('state_mismatch');
      const h2 = await new IngotAccountClient().beginSignIn();
      const st = new URL(h2.authorizeUrl).searchParams.get('state');
      const r2 = await fetch(`${h2.redirectUri}?error=<script>x</script>&state=${st}`);
      expect(await r2.text()).not.toContain('<script>x');
      h2.close();
    } finally {
      h.close();
    }
  });

  it('exchanges the code at <server>/api/ide/token with the verifier', async () => {
    const m = serverMock();
    const c = new IngotAccountClient({ fetch: m.fetchImpl });
    expect(await c.exchange('code1', 'ver1', 'http://127.0.0.1:5/callback')).toEqual(TOKENS);
    expect(m.calls[0]).toMatchObject({
      url: 'https://ingot-server.fly.dev/api/ide/token',
      body: { grant_type: 'authorization_code', code: 'code1', code_verifier: 'ver1', redirect_uri: 'http://127.0.0.1:5/callback' },
    });
    const bad = new IngotAccountClient({ fetch: (async () => new Response('{"error":"invalid_grant"}', { status: 400 })) as typeof fetch });
    await expect(bad.exchange('x', 'y', 'z')).rejects.toMatchObject({ code: 'invalid_grant', status: 400 });
    expect(toStoredSession(TOKENS, 1000)).toEqual({ accessToken: 'ingot_at_abc', refreshToken: 'ingot_rt_def', accessExpiresAt: 3601000, refreshExpiresAt: 2592001000 });
  });

  it('full sign-in: opens the browser, waits for the callback, writes the shared session encrypted; sign-out revokes and deletes it', async () => {
    const m = serverMock();
    const dir = mkdtempSync(join(tmp, 'sess-'));
    const shared = new SharedSessionStore({ dir });
    const browser = async (url: string) => {
      const u = new URL(url);
      // The "browser": the portal redirects back to the loopback with a code.
      void fetch(`${u.searchParams.get('redirect_uri')}?code=c-123&state=${u.searchParams.get('state')}`);
    };
    const s = new AccountSession(new IngotAccountClient({ fetch: m.fetchImpl }), shared, browser);
    expect(await s.status()).toEqual({ signedIn: false });
    const p1 = s.signIn();
    expect(s.signIn()).toBe(p1); // double click → same flow
    expect(await p1).toEqual({ signedIn: true, account: 'john@ingotide.com' });
    const raw = readFileSync(shared.file, 'utf8');
    expect(raw).not.toContain('john@ingotide.com');
    expect(raw).not.toContain('ingot_rt_def');
    expect(shared.read()).toMatchObject({ origin: 'https://ingot-server.fly.dev', refreshToken: 'ingot_rt_def', writtenBy: 'ingot-ledger', user: { email: 'john@ingotide.com' } });
    expect(m.calls.find((c) => c.url.endsWith('/token'))!.body.code).toBe('c-123');

    expect(await s.signOut()).toEqual({ signedIn: false });
    expect(m.calls.at(-1)).toMatchObject({ url: 'https://ingot-server.fly.dev/api/ide/revoke', body: { token: 'ingot_rt_def' } });
    expect(shared.read()).toBeUndefined();
    expect(await s.status()).toEqual({ signedIn: false });
  });

  it('times out when the browser never comes back', async () => {
    const s = new AccountSession(new IngotAccountClient({ fetch: serverMock().fetchImpl }), new SharedSessionStore({ dir: mkdtempSync(join(tmp, 'x-')) }), async () => undefined, 50);
    await expect(s.signIn()).rejects.toThrow('timed out');
  });
});
