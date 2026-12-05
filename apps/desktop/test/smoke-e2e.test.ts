import { afterEach, describe, expect, it } from 'vitest';
import { startFakeLedgerServer, type FakeLedgerServer } from '../src/smoke/fake-server';
import { runSmoke, smokeOk } from '../src/smoke/smoke';

describe('Ledger end-to-end smoke (capture, records, sign, PDF)', () => {
  let server: FakeLedgerServer | undefined;
  afterEach(async () => { await server?.close(); server = undefined; });

  it('passes every step against the stand-in server', async () => {
    server = await startFakeLedgerServer();
    const steps = await runSmoke({ baseUrl: server.url, token: server.token });
    expect(steps.filter((s) => !s.ok), JSON.stringify(steps)).toEqual([]);
    expect(steps.map((s) => s.name)).toEqual(['plan', 'capture', 'records', 'screens', 'sign and pdf', 'verify signature', 'pdf file']);
    expect(smokeOk(steps)).toBe(true);
  });

  it('stops at the plan step on a Silver account and says why', async () => {
    server = await startFakeLedgerServer({ tier: 'lite' });
    const steps = await runSmoke({ baseUrl: server.url, token: server.token });
    expect(smokeOk(steps)).toBe(false);
    expect(steps).toHaveLength(1);
    expect(steps[0]?.detail).toMatch(/Silver/);
  });

  it('fails with a wrong token and never prints the token', async () => {
    server = await startFakeLedgerServer();
    const lines: string[] = [];
    const steps = await runSmoke({ baseUrl: server.url, token: 'not-the-token-xyz', log: (l) => lines.push(l) });
    expect(smokeOk(steps)).toBe(false);
    expect(lines.join('\n')).not.toContain('not-the-token-xyz');
  });
});
