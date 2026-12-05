// The Ingot sign-in shared by the Ingot desktop apps of one OS user (Ingot IDE, Ingot Review, Ingot Ledger, Warddog), IDEA-1278.
// The format is specified in yaghobieh/ingot: docs/features/2026-12-02-IDEA-1278-shared-sign-in/README.md (reference implementation
// packages/ingot-core/src/node/account/shared-session-store.ts). This is the same format, implemented identically:
//   ~/.ingot/account/ session.json (AES-256-GCM envelope, 0600), session.key (32 random bytes as base64, 0600), session.lock; folder 0700.
// Key = HKDF-SHA256(session.key, salt "ingot-account", info "session.json"); additional data "ingot-account:v1". No OS secret store.
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';
import { chmodSync, closeSync, existsSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, statSync, writeFileSync, writeSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

export const SHARED_DIR_ENV = 'INGOT_ACCOUNT_DIR';
export const SHARED_FORMAT = 1;
export const SHARED_WRITER = 'ingot-ledger';
const FILE = 'session.json';
const KEY_FILE = 'session.key';
const LOCK_FILE = 'session.lock';
const AAD = 'ingot-account:v1';
const HKDF_SALT = 'ingot-account';
const HKDF_INFO = 'session.json';
const KEY_BYTES = 32;
const IV_BYTES = 12;
const LOCK_STALE_MS = 30_000;
const LOCK_WAIT_MS = 10_000;
const LOCK_POLL_MS = 50;
export const WATCH_MS = 1_500;
/** Another app's refresh is used as it is while its access token has more than this left. */
export const FRESH_SKEW_MS = 120_000;

export interface SharedUser {
  name: string;
  email?: string;
  plan?: string;
  avatarUrl?: string;
}
export interface SharedSession {
  v: 1;
  /** Origin of the server that issued the tokens. A session is used only against that server. */
  origin: string;
  portalUrl?: string;
  accessToken: string;
  refreshToken: string;
  accessExpiresAt: number;
  refreshExpiresAt: number;
  user?: SharedUser;
  writtenBy: string;
  updatedAt: number;
}
export type SharedSessionInput = Omit<SharedSession, 'v' | 'updatedAt'>;

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isStr = (v: unknown): v is string => typeof v === 'string' && v.length > 0;

function userOf(value: unknown): SharedUser | undefined {
  const u = value as Partial<Record<keyof SharedUser, unknown>> | undefined;
  if (!u || typeof u !== 'object' || !isStr(u.name)) return undefined;
  return { name: u.name, ...(isStr(u.email) ? { email: u.email } : {}), ...(isStr(u.plan) ? { plan: u.plan } : {}), ...(isStr(u.avatarUrl) ? { avatarUrl: u.avatarUrl } : {}) };
}

export function parseSharedSession(value: unknown): SharedSession | undefined {
  const s = value as Record<string, unknown> | undefined;
  if (!s || typeof s !== 'object' || s.v !== SHARED_FORMAT) return undefined;
  if (!isStr(s.origin) || !isStr(s.accessToken) || !isStr(s.refreshToken) || !isNum(s.accessExpiresAt) || !isNum(s.refreshExpiresAt) || !isStr(s.writtenBy) || !isNum(s.updatedAt)) return undefined;
  const user = userOf(s.user);
  return {
    v: SHARED_FORMAT,
    origin: s.origin,
    ...(isStr(s.portalUrl) ? { portalUrl: s.portalUrl } : {}),
    accessToken: s.accessToken,
    refreshToken: s.refreshToken,
    accessExpiresAt: s.accessExpiresAt,
    refreshExpiresAt: s.refreshExpiresAt,
    ...(user ? { user } : {}),
    writtenBy: s.writtenBy,
    updatedAt: s.updatedAt,
  };
}

const deriveKey = (installKey: Buffer): Buffer => Buffer.from(hkdfSync('sha256', installKey, Buffer.from(HKDF_SALT), Buffer.from(HKDF_INFO), KEY_BYTES));
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export class SharedSessionStore {
  readonly dir: string;

  constructor(opts: { dir?: string; now?: () => number } = {}) {
    this.dir = opts.dir ?? SharedSessionStore.defaultDir();
    this.now = opts.now ?? Date.now;
  }
  private readonly now: () => number;

  static defaultDir(env: Readonly<Record<string, string | undefined>> = process.env, home: string = homedir()): string {
    return env[SHARED_DIR_ENV] || join(home, '.ingot', 'account');
  }

  get file(): string {
    return join(this.dir, FILE);
  }
  get keyFile(): string {
    return join(this.dir, KEY_FILE);
  }
  get lockFile(): string {
    return join(this.dir, LOCK_FILE);
  }

  private ensureDir(): void {
    mkdirSync(this.dir, { recursive: true, mode: 0o700 });
    chmodSync(this.dir, 0o700);
  }

  private readKey(): Buffer | undefined {
    try {
      const key = Buffer.from(readFileSync(this.keyFile, 'utf8').trim(), 'base64');
      return key.length === KEY_BYTES ? key : undefined;
    } catch {
      return undefined;
    }
  }

  private ensureKey(): Buffer {
    const existing = this.readKey();
    if (existing) return existing;
    this.ensureDir();
    const key = randomBytes(KEY_BYTES);
    try {
      writeFileSync(this.keyFile, key.toString('base64') + '\n', { mode: 0o600, flag: 'wx' });
      chmodSync(this.keyFile, 0o600);
      return key;
    } catch (e) {
      const other = this.readKey(); // another app created it a moment ago
      if (other) return other;
      throw e;
    }
  }

  /** The session, or undefined when there is none or the file does not decrypt or parse (it is left alone). */
  read(): SharedSession | undefined {
    let raw: string;
    try {
      raw = readFileSync(this.file, 'utf8');
    } catch {
      return undefined;
    }
    try {
      for (const f of [this.file, this.keyFile]) if (existsSync(f) && (statSync(f).mode & 0o077) !== 0) chmodSync(f, 0o600);
      const key = this.readKey();
      const env = JSON.parse(raw) as { v?: unknown; iv?: unknown; tag?: unknown; data?: unknown };
      if (!key || env.v !== SHARED_FORMAT || typeof env.iv !== 'string' || typeof env.tag !== 'string' || typeof env.data !== 'string') return undefined;
      const d = createDecipheriv('aes-256-gcm', deriveKey(key), Buffer.from(env.iv, 'base64'));
      d.setAAD(Buffer.from(AAD));
      d.setAuthTag(Buffer.from(env.tag, 'base64'));
      return parseSharedSession(JSON.parse(Buffer.concat([d.update(Buffer.from(env.data, 'base64')), d.final()]).toString('utf8')));
    } catch {
      return undefined;
    }
  }

  /** Temporary file, then rename: a reader sees the old or the new file, never half of one. */
  write(input: SharedSessionInput): SharedSession {
    const session: SharedSession = { ...input, v: SHARED_FORMAT, updatedAt: this.now() };
    const key = this.ensureKey();
    this.ensureDir();
    const iv = randomBytes(IV_BYTES);
    const c = createCipheriv('aes-256-gcm', deriveKey(key), iv);
    c.setAAD(Buffer.from(AAD));
    const data = Buffer.concat([c.update(JSON.stringify(session), 'utf8'), c.final()]);
    const body = JSON.stringify({ v: SHARED_FORMAT, iv: iv.toString('base64'), tag: c.getAuthTag().toString('base64'), data: data.toString('base64') });
    const tmp = `${this.file}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`;
    writeFileSync(tmp, body, { mode: 0o600 });
    renameSync(tmp, this.file);
    chmodSync(this.file, 0o600);
    return session;
  }

  /** Signs out everywhere. With `origin`, a session of another server is left alone (a dev build must not sign production out). */
  clear(origin?: string): boolean {
    if (!existsSync(this.file)) return false;
    const current = this.read();
    if (origin && current && current.origin !== origin) return false;
    try {
      rmSync(this.file, { force: true });
      return true;
    } catch {
      return false;
    }
  }

  /** Fills in the account line for the other apps, only when the file is still the session of `origin`. */
  setUser(user: SharedUser, origin: string, writtenBy: string): void {
    const cur = this.read();
    if (!cur || cur.origin !== origin || JSON.stringify(cur.user) === JSON.stringify(user)) return;
    const { v: _v, updatedAt: _u, ...rest } = cur;
    this.write({ ...rest, user, writtenBy });
  }

  private tryLock(): boolean {
    try {
      const fd = openSync(this.lockFile, 'wx', 0o600);
      writeSync(fd, JSON.stringify({ pid: process.pid, at: this.now() }));
      closeSync(fd);
      return true;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e;
      return false;
    }
  }

  /** Runs `task` holding session.lock (a refresh token is single use, and the other apps hold the same one). A lock older than 30 s is taken over. */
  async exclusive<T>(task: () => Promise<T>): Promise<T> {
    this.ensureDir();
    const deadline = Date.now() + LOCK_WAIT_MS;
    while (!this.tryLock()) {
      try {
        if (this.now() - statSync(this.lockFile).mtimeMs > LOCK_STALE_MS) {
          rmSync(this.lockFile, { force: true });
          continue;
        }
      } catch {
        continue;
      }
      if (Date.now() > deadline) throw new Error('The shared sign-in is locked by another Ingot app.');
      await sleep(LOCK_POLL_MS);
    }
    try {
      return await task();
    } finally {
      rmSync(this.lockFile, { force: true });
    }
  }

  /** Calls `onChange` when the file appears, changes or goes away (size, mtime and inode every 1.5 s). Does not keep the process alive. Returns the stop function. */
  watch(onChange: (s: SharedSession | undefined) => void, intervalMs = WATCH_MS): () => void {
    const stamp = () => {
      try {
        const s = statSync(this.file);
        return `${s.size}:${s.mtimeMs}:${s.ino}`;
      } catch {
        return '';
      }
    };
    let last = stamp();
    const timer = setInterval(() => {
      const now = stamp();
      if (now !== last) {
        last = now;
        onChange(this.read());
      }
    }, intervalMs);
    timer.unref();
    return () => clearInterval(timer);
  }
}
