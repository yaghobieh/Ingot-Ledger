import { createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { parseSharedSession, SharedSessionStore, type SharedSessionInput } from '../src/main/shared-session';

// IDEA-1278: the file shared with Ingot IDE and Warddog. The format is specified in yaghobieh/ingot (docs/features/2026-12-02-IDEA-1278-shared-sign-in),
// so the bytes are pinned here, with the spec's test vector.

const ORIGIN = 'https://ingot-server.fly.dev';
const INPUT: SharedSessionInput = { origin: ORIGIN, accessToken: 'at1', refreshToken: 'rt1', accessExpiresAt: 2_000_000, refreshExpiresAt: 9_000_000, writtenBy: 'ingot-ide', user: { name: 'John', email: 'john@example.com', plan: 'pro' } };
const VECTOR = {
  v: 1,
  iv: 'AgICAgICAgICAgIC',
  tag: 'TKaCo2iW1TPv0DLNyRxMHQ==',
  data: '/8zz07AIrK7OerOGI1EDOMTmP88tmcK6c78cV3koCV2F61B+zyguGR/4P4Pl/nT1H97tJRu8Wi6Z7ApCEM9mrpbQfJL3iOMJ7oX34OVXLhTDtgla51na54fGYn6R4bp+LC4zz0EsEwP8hdKp3X9cSeiiOfpnskkhbfHO6UA7jKYJzsdYyhoN9IAL/Krzz8agA/JznPxZJXnCO0y+YZyJI3AhVHk5jvo7waa2EgsIwjbhIZmGcu1v',
};
const POSIX = process.platform !== 'win32';

let root: string;
let dir: string;
let store: SharedSessionStore;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'ir-shared-'));
  dir = join(root, 'account');
  store = new SharedSessionStore({ dir, now: () => 1_000_000 });
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe('SharedSessionStore (same format as Ingot IDE)', () => {
  it('nothing there: signed out', () => {
    expect(store.read()).toBeUndefined();
    expect(store.clear()).toBe(false);
  });

  it('writes and reads back, stamped with version and time', () => {
    store.write(INPUT);
    expect(store.read()).toEqual({ ...INPUT, v: 1, updatedAt: 1_000_000 });
  });

  it('keeps no token in clear text', () => {
    store.write(INPUT);
    const text = readFileSync(store.file, 'utf8');
    expect(text).not.toContain('rt1');
    expect(text).not.toContain('john@example.com');
    expect(Object.keys(JSON.parse(text)).sort()).toEqual(['data', 'iv', 'tag', 'v']);
  });

  it.runIf(POSIX)('folder 0700, files 0600; wider permissions found are closed', () => {
    store.write(INPUT);
    expect(statSync(dir).mode & 0o777).toBe(0o700);
    expect(statSync(store.file).mode & 0o777).toBe(0o600);
    expect(statSync(store.keyFile).mode & 0o777).toBe(0o600);
    chmodSync(store.file, 0o644);
    chmodSync(store.keyFile, 0o644);
    expect(store.read()).toBeDefined();
    expect(statSync(store.file).mode & 0o777).toBe(0o600);
    expect(statSync(store.keyFile).mode & 0o777).toBe(0o600);
  });

  it('decrypts with HKDF-SHA256(session.key, "ingot-account", "session.json"), AES-256-GCM and the AAD from the spec', () => {
    store.write(INPUT);
    const key = Buffer.from(readFileSync(store.keyFile, 'utf8').trim(), 'base64');
    expect(key).toHaveLength(32);
    const env = JSON.parse(readFileSync(store.file, 'utf8'));
    const d = createDecipheriv('aes-256-gcm', Buffer.from(hkdfSync('sha256', key, Buffer.from('ingot-account'), Buffer.from('session.json'), 32)), Buffer.from(env.iv, 'base64'));
    d.setAAD(Buffer.from('ingot-account:v1'));
    d.setAuthTag(Buffer.from(env.tag, 'base64'));
    expect(JSON.parse(Buffer.concat([d.update(Buffer.from(env.data, 'base64')), d.final()]).toString('utf8'))).toEqual({ ...INPUT, v: 1, updatedAt: 1_000_000 });
  });

  it('reads the spec test vector (written by the reference implementation in the IDE repo)', () => {
    mkdirSync(dir, { recursive: true });
    writeFileSync(store.keyFile, 'AQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQE=\n');
    writeFileSync(store.file, JSON.stringify(VECTOR));
    expect(store.read()).toEqual({ v: 1, origin: ORIGIN, accessToken: 'at', refreshToken: 'rt', accessExpiresAt: 2_000_000, refreshExpiresAt: 9_000_000, writtenBy: 'ingot-ide', updatedAt: 1_000_000 });
  });

  it('another app on the same folder reads it and keeps the key', () => {
    store.write(INPUT);
    const key = readFileSync(store.keyFile, 'utf8');
    const other = new SharedSessionStore({ dir });
    expect(other.read()?.refreshToken).toBe('rt1');
    other.write({ ...INPUT, refreshToken: 'rt2', writtenBy: 'warddog' });
    expect(readFileSync(store.keyFile, 'utf8')).toBe(key);
    expect(store.read()).toMatchObject({ refreshToken: 'rt2', writtenBy: 'warddog' });
  });

  it('a damaged, tampered or other-key file reads as signed out and is not deleted', () => {
    store.write(INPUT);
    const good = readFileSync(store.file, 'utf8');
    writeFileSync(store.file, 'not json');
    expect(store.read()).toBeUndefined();
    const t = JSON.parse(good);
    t.data = Buffer.from('x' + Buffer.from(t.data, 'base64').toString('latin1').slice(1), 'latin1').toString('base64');
    writeFileSync(store.file, JSON.stringify(t));
    expect(store.read()).toBeUndefined();
    writeFileSync(store.file, good);
    writeFileSync(store.keyFile, randomBytes(32).toString('base64'));
    expect(store.read()).toBeUndefined();
    expect(existsSync(store.file)).toBe(true);
  });

  it('a wrong-sized key file is never replaced', () => {
    mkdirSync(dir, { recursive: true });
    writeFileSync(store.keyFile, 'short');
    expect(() => store.write(INPUT)).toThrow();
    expect(readFileSync(store.keyFile, 'utf8')).toBe('short');
  });

  it('sign-out deletes the file, keeps the key; with an origin it leaves another server\'s session alone', () => {
    store.write(INPUT);
    expect(store.clear('http://localhost:4000')).toBe(false);
    expect(store.read()).toBeDefined();
    expect(store.clear(ORIGIN)).toBe(true);
    expect(store.read()).toBeUndefined();
    expect(existsSync(store.keyFile)).toBe(true);
    writeFileSync(store.file, 'garbage');
    expect(store.clear(ORIGIN)).toBe(true);
  });

  it('setUser fills in the account once, only on the same server', () => {
    store.write({ ...INPUT, user: undefined });
    store.setUser({ name: 'Jo' }, 'http://localhost:4000', 'ingot-ledger');
    expect(store.read()?.user).toBeUndefined();
    store.setUser({ name: 'Jo', email: 'jo@example.com' }, ORIGIN, 'ingot-ledger');
    expect(store.read()).toMatchObject({ user: { name: 'Jo', email: 'jo@example.com' }, writtenBy: 'ingot-ledger', refreshToken: 'rt1' });
  });

  it('parseSharedSession rejects a wrong version, missing fields and bad types', () => {
    const ok = { ...INPUT, v: 1, updatedAt: 1 };
    expect(parseSharedSession(ok)).toBeDefined();
    expect(parseSharedSession({ ...ok, v: 2 })).toBeUndefined();
    expect(parseSharedSession({ ...ok, refreshToken: '' })).toBeUndefined();
    expect(parseSharedSession({ ...ok, accessExpiresAt: 'soon' })).toBeUndefined();
    expect(parseSharedSession(null)).toBeUndefined();
  });

  it('the folder is $INGOT_ACCOUNT_DIR, else ~/.ingot/account', () => {
    expect(SharedSessionStore.defaultDir({ INGOT_ACCOUNT_DIR: '/x/y' }, '/home/u')).toBe('/x/y');
    expect(SharedSessionStore.defaultDir({}, '/home/u')).toBe(join('/home/u', '.ingot', 'account'));
  });

  it('lock: one task at a time, released after a failure, a crashed holder\'s lock is taken over', async () => {
    const order: string[] = [];
    const task = (n: string, ms: number) => store.exclusive(async () => { order.push(`${n}:start`); await new Promise((r) => setTimeout(r, ms)); order.push(`${n}:end`); });
    await Promise.all([task('a', 60), task('b', 1)]);
    expect(order).toEqual(['a:start', 'a:end', 'b:start', 'b:end']);
    await expect(store.exclusive(async () => { throw new Error('boom'); })).rejects.toThrow('boom');
    expect(existsSync(store.lockFile)).toBe(false);
    writeFileSync(store.lockFile, '{}');
    const old = new Date(Date.now() - 60_000);
    utimesSync(store.lockFile, old, old);
    expect(await new SharedSessionStore({ dir }).exclusive(async () => 'ok')).toBe('ok');
  });

  it('watch reports a write, a change and a sign-out, and stops', async () => {
    const seen: Array<string | undefined> = [];
    const stop = store.watch((s) => seen.push(s?.refreshToken), 10);
    const wait = () => new Promise((r) => setTimeout(r, 60));
    store.write(INPUT);
    await wait();
    store.write({ ...INPUT, refreshToken: 'rt2' });
    await wait();
    store.clear();
    await wait();
    stop();
    store.write(INPUT);
    await wait();
    expect(seen).toEqual(['rt1', 'rt2', undefined]);
  });
});
