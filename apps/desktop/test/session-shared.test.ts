import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IngotAccountClient } from '../src/main/auth';
import { AccountSession } from '../src/main/session';
import { SharedSessionStore, type SharedSessionInput } from '../src/main/shared-session';

// IDEA-1278: Ingot Ledger uses the sign-in shared with the Ingot IDE and Warddog.

const ORIGIN = 'https://ingot-server.fly.dev';
const NOW = 1_700_000_000_000;
const HOUR = 3_600_000;
const fromIde = (over: Partial<SharedSessionInput> = {}): SharedSessionInput => ({ origin: ORIGIN, accessToken: 'at-ide', refreshToken: 'rt-ide', accessExpiresAt: NOW + HOUR, refreshExpiresAt: NOW + 30 * 24 * HOUR, user: { name: 'John', email: 'john@ingotide.com', plan: 'pro' }, writtenBy: 'ingot-ide', ...over });

let root: string;
let shared: SharedSessionStore;
let calls: string[];
let refreshAnswer: () => Response;

const server = () => ((async (url: string, init: RequestInit = {}) => {
  calls.push(`${init.method ?? 'GET'} ${url.replace(ORIGIN, '')}`);
  if (url.endsWith('/api/ide/token')) return refreshAnswer();
  if (url.endsWith('/api/ide/status')) return new Response(JSON.stringify({ user: { email: 'john@ingotide.com', name: 'John' } }));
  return new Response('{}');
}) as unknown as typeof fetch);
const make = (extra: { timeoutMs?: number } = {}) =>
  new AccountSession(new IngotAccountClient({ fetch: server() }), shared, async () => undefined, extra.timeoutMs, () => NOW);

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'ir-session-'));
  shared = new SharedSessionStore({ dir: join(root, 'account'), now: () => NOW });
  calls = [];
  refreshAnswer = () => new Response(JSON.stringify({ access_token: 'at-new', refresh_token: 'rt-new', expires_in: 3600, refresh_expires_in: 86_400 }));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe('Ingot Ledger and the shared sign-in', () => {
  it('signed in by the IDE before Ledger starts: shows the same user, asks nothing, calls nothing', async () => {
    shared.write(fromIde());
    expect(await make().status()).toEqual({ signedIn: true, account: 'john@ingotide.com' });
    expect(calls).toEqual([]);
  });

  it('nothing shared: signed out', async () => {
    expect(await make().status()).toEqual({ signedIn: false });
  });

  it('an expired refresh token is signed out', async () => {
    shared.write(fromIde({ refreshExpiresAt: NOW - 1 }));
    expect(await make().status()).toEqual({ signedIn: false });
  });

  it('a session of another server is not used and not touched', async () => {
    shared.write(fromIde({ origin: 'http://localhost:4000' }));
    const s = make();
    expect(await s.status()).toEqual({ signedIn: false });
    await s.signOut();
    expect(shared.read()?.origin).toBe('http://localhost:4000');
    expect(calls).toEqual([]);
  });

  it('sign-out in Ledger deletes the shared session (so the IDE and Warddog are signed out) and revokes the token', async () => {
    shared.write(fromIde());
    const s = make();
    expect(await s.signOut()).toEqual({ signedIn: false });
    expect(shared.read()).toBeUndefined();
    expect(calls).toEqual(['POST /api/ide/revoke']);
  });

  it('Sign in with Ingot writes the shared session with the user and the portal', async () => {
    const browser = async (url: string) => {
      const u = new URL(url);
      void fetch(`${u.searchParams.get('redirect_uri')}?code=c1&state=${u.searchParams.get('state')}`);
    };
    const s = new AccountSession(new IngotAccountClient({ fetch: server() }), shared, browser, undefined, undefined, () => NOW);
    expect(await s.signIn()).toEqual({ signedIn: true, account: 'john@ingotide.com' });
    expect(shared.read()).toMatchObject({ origin: ORIGIN, portalUrl: 'https://www.ingotide.com', accessToken: 'at-new', refreshToken: 'rt-new', writtenBy: 'ingot-ledger', user: { name: 'John', email: 'john@ingotide.com' } });
  });

  describe('refresh (one place, under the lock)', () => {
    it('an expired access token is refreshed and written back for the other apps', async () => {
      shared.write(fromIde({ accessExpiresAt: NOW - 1000 }));
      expect(await make().accessToken()).toBe('at-new');
      expect(shared.read()).toMatchObject({ accessToken: 'at-new', refreshToken: 'rt-new', writtenBy: 'ingot-ledger', user: { email: 'john@ingotide.com' } });
      expect(calls).toEqual(['POST /api/ide/token']);
    });

    it('a valid access token is used as it is', async () => {
      shared.write(fromIde());
      expect(await make().accessToken()).toBe('at-ide');
      expect(calls).toEqual([]);
    });

    it('another app refreshed while this one waited for the lock: its tokens are used, the server is not asked', async () => {
      shared.write(fromIde({ accessExpiresAt: NOW - 1000 }));
      const s = make();
      const pending = shared.exclusive(async () => {
        await new Promise((r) => setTimeout(r, 120));
        shared.write(fromIde({ accessToken: 'at-other', refreshToken: 'rt-other', writtenBy: 'warddog' }));
      });
      await new Promise((r) => setTimeout(r, 20));
      expect(await s.accessToken()).toBe('at-other');
      await pending;
      expect(calls).toEqual([]);
    });

    it('the server rejects the refresh token: signed out everywhere', async () => {
      shared.write(fromIde({ accessExpiresAt: NOW - 1000 }));
      refreshAnswer = () => new Response(JSON.stringify({ error: 'invalid_grant' }), { status: 400 });
      expect(await make().status()).toEqual({ signedIn: false });
      expect(shared.read()).toBeUndefined();
    });

    it('offline: stays signed in, nothing deleted, the lock is released', async () => {
      shared.write(fromIde({ accessExpiresAt: NOW - 1000 }));
      refreshAnswer = () => { throw new TypeError('fetch failed'); };
      const s = make();
      expect(await s.status()).toEqual({ signedIn: true, account: 'john@ingotide.com' });
      expect(await s.accessToken()).toBeUndefined();
      expect(shared.read()?.refreshToken).toBe('rt-ide');
      expect(await shared.exclusive(async () => 'free')).toBe('free');
    });
  });

  describe('watching the shared file', () => {
    it('tells the window when the IDE signs in, switches account and signs out; not about its own sign-out', async () => {
      const s = make();
      await s.status();
      const seen: unknown[] = [];
      s.watch((state) => seen.push(state), 10);
      const wait = () => new Promise((r) => setTimeout(r, 60));
      shared.write(fromIde());
      await wait();
      shared.write(fromIde({ refreshToken: 'rt-2', user: { name: 'Jo', email: 'jo@ingotide.com' } }));
      await wait();
      shared.clear();
      await wait();
      s.dispose();
      expect(seen).toEqual([
        { signedIn: true, account: 'john@ingotide.com' },
        { signedIn: true, account: 'jo@ingotide.com' },
        { signedIn: false },
      ]);
    });

    it('a refresh by another app (same user) changes nothing the window shows', async () => {
      shared.write(fromIde());
      const s = make();
      await s.status();
      const listener = vi.fn();
      s.watch(listener, 10);
      shared.write(fromIde({ accessToken: 'at-2', refreshToken: 'rt-2' }));
      await new Promise((r) => setTimeout(r, 60));
      s.dispose();
      expect(listener).not.toHaveBeenCalled();
    });
  });
});
