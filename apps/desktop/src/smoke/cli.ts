import { runSmoke, smokeOk } from './smoke';
import { startFakeLedgerServer } from './fake-server';

/**
 * pnpm smoke:e2e                                   against the built-in stand-in server (nothing to set up)
 * pnpm smoke:e2e --server http://localhost:3000    against a real local ingot-server; the token comes from LEDGER_SMOKE_TOKEN
 *
 * The token is read from the environment only, so it never shows in a process list or in this script's output.
 */
const args = process.argv.slice(2);
const at = args.indexOf('--server');
const real = at >= 0 ? args[at + 1] : undefined;
if (at >= 0 && !real) { console.error('smoke: --server needs a URL'); process.exit(2); }

const fake = real ? undefined : await startFakeLedgerServer();
const baseUrl = real ?? fake!.url;
const token = real ? process.env.LEDGER_SMOKE_TOKEN?.trim() : fake!.token;
if (!token) { console.error('smoke: set LEDGER_SMOKE_TOKEN to an Ingot access token of an account with the ledger flag on and a Gold plan or higher'); process.exit(2); }
if (real && !/^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?\/?$/.test(real) && process.env.LEDGER_SMOKE_ALLOW_REMOTE !== '1') {
  console.error('smoke: it writes records. It only runs against localhost unless LEDGER_SMOKE_ALLOW_REMOTE=1 says otherwise.');
  process.exit(2);
}

console.log(`Ledger smoke test against ${real ? baseUrl : 'the built-in stand-in server'}`);
const steps = await runSmoke({ baseUrl, token, log: (l) => console.log(l) });
await fake?.close();
const ok = smokeOk(steps);
console.log(ok ? 'PASS' : 'FAIL');
process.exit(ok ? 0 : 1);
