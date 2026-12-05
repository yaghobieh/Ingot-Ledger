# IDEA-1430 Ingot Ledger launch checklist (internal)

Status: PREPARED, NOT LAUNCHED. Nothing here has been run in production, no secret has been set, no flag has been turned on, nothing has been deployed. Every step marked COORDINATOR is done by the coordinator (deploys and secrets are never done by an agent). Any step that touches production needs John's OK first.

No secret values belong in this file, in tickets or in chat: names only.

## What ships

| Part | Where | State |
|---|---|---|
| Server: Ledger records, signing, entitlements, export | ingot-server PR #344 (draft), branch `feature/IDEA-1418-ledger-provenance`, base `release/0.1.0`. The follow-ups #354 (Zaprex sink), #355 (signing), #358 (entitlements) are already merged into that branch | open, draft, 6 commits |
| Ingot Review capture (AI-made rule) | Ingot-Review- #21 | merged |
| Zaprex capture | zaprex #109 (server sources sync to ingot-server through `scripts/sync.paths`) | merged |
| Desktop app | ingot-ledger `release/1.0.0` | merged; installers are built by hand (Mac and Windows dev scripts, unsigned) |
| Site copy and docs | ingot-portal #417 (plans copy) | merged |

## Order (do not reorder)

### 0. Before anything
1. COORDINATOR: Neon safety copy of production (a branch named like `pre-ledger-<date>`), as in `docs/deploy-runbook-2026-11-30.md` of ingot-server. Note the time for point-in-time restore.
2. Decide with John: history limits (see "Open decisions"). They stay unset for launch unless he decides.

### 1. The signing key (secret) - COORDINATOR
The report signing key lives on our server only. Without it signing answers `503 signing_not_configured`; everything else works.
1. Make a new Ed25519 key on a trusted machine, PKCS8 PEM: `openssl genpkey -algorithm ed25519`. Keep it out of the repo, out of chat and out of shell history files.
2. Store it in the server secret store as `LEDGER_SIGNING_PRIVATE_KEY` (one line with literal `\n` is fine). Fly: `fly secrets set LEDGER_SIGNING_PRIVATE_KEY="$(cat key.pem)" -a ingot-server`, typed by the coordinator in their own terminal. Then delete the local key file.
3. Back the key up in the team password store. Losing it means old reports still verify (the public key is inside each report) but new ones carry a new `keyId`.
4. Never print it. `GET /v1/ledger/signing-key` publishes only the public key and its `keyId`.

### 2. Merge ingot-server #344 - COORDINATOR (with an agent preparing)
1. Refresh the branch against `release/0.1.0` (it has moved by 12 commits; a test merge today is clean, no conflicts).
2. Run the local gate on the merged result (lint, typecheck, unit tests including the `*.db.test.ts` files, which run the real migration chain on PGlite). GitHub Actions is out of budget, so the local gate is the gate.
3. Mark ready and squash merge: `gh api -X POST repos/yaghobieh/ingot-server/pulls/344/ccr/ready_for_review`, then `gh api -X PUT repos/yaghobieh/ingot-server/pulls/344/merge -f merge_method=squash`.
4. Migrations: this PR adds `169_ledger_provenance.sql` and `170_ledger_ai_made.sql`; `release/0.1.0` already has `169_review_findings.sql` and `170_bot_merges.sql`. The runner applies files by filename and records the name in `schema_migrations`, and duplicate numbers already exist in the repo, so this is harmless. If you prefer clean numbers, renumber before merging (one commit, names only).
5. Both migrations are additive (new table `ledger_records`, an append-only trigger `ledger_records_no_change`, one new column). Nothing existing is dropped or rewritten.

### 3. Deploy the server - COORDINATOR, needs John's OK
Deploy exactly as for any server release (see `docs/deploy-fly.md`; the `release_command` runs the migrations once, in order). Agents never deploy. After the deploy the Ledger is still invisible: every `/v1/ledger/*` route answers 404 while the `ledger` flag is off (it is off by default because the flag does not exist yet).

Check after the deploy, flag still off:
- `curl -s -o /dev/null -w '%{http_code}' https://<server>/v1/ledger/signing-key` answers 404 or the key, never 500.
- `/health` is OK. Existing features behave as before.
- `SELECT name FROM schema_migrations WHERE name LIKE '%ledger%'` lists both migrations.

### 4. Flags - COORDINATOR (back-office or the admin API)
Flags are created with `PUT /api/admin/flags/:key` (admin only), body `{ "enabled": true, "description": "...", "userIds": [], "plans": [], "teamIds": [], "percentage": null }`. A flag that does not exist is off. Changes show within about 5 seconds (flag cache).
1. `ledger`: create with `enabled: true` and `userIds` set to the staff accounts only (targeting means only the listed users see it). Staff on the Free plan get Gold level for testing.
2. `ledger_enterprise`: create with `enabled: true` and `userIds` of the enterprise test account only. It unlocks the Enterprise options (longer history window is not set, audit export, own key).
3. Never change billing flags or plans in production to make a test work. Use an account that already has the plan, or staff.
4. Widen later, in this order and with John's OK each time: a named group of testers (`userIds`), then `plans` (Gold, Platinum), then `percentage`, then everyone (empty targeting).

### 5. Smoke test on the live server (flag on for staff only)
Use a staff account. Prefer a repository name that is only for the test, because records are append-only and cannot be deleted.
1. Plan: `GET /v1/ledger/entitlements` answers the tier (staff on Free show Gold).
2. Run the repo's end-to-end script against the server with a test repo name. It writes records, so it refuses non-localhost hosts unless `LEDGER_SMOKE_ALLOW_REMOTE=1`; set that only for this step, on purpose:
   `LEDGER_SMOKE_ALLOW_REMOTE=1 LEDGER_SMOKE_TOKEN=<staff access token> pnpm --filter @ingot-ledger/desktop smoke:e2e --server https://<server>`
   It checks capture, reading the records back with the chain verified on the client, the server signature against the published key, tamper rejection and the PDF. It must end with PASS. The token goes in the environment only and is never printed. (Using a staff token against production writes three records to a `smoke/run-...` repo: say so to John first.)
3. By hand in the desktop app: sign in, the screens show real data (not the sample), export a signed report and the PDF, verify the JSON offline.
4. Per plan with test accounts that already exist (do not create or change plans): Bronze sees the preview and "included from Silver" notes; Silver can record and make an SBOM but not a signed report; Gold can sign and make the PDF; Platinum sees the team chain and the admin summary; Enterprise can export `GET /v1/ledger/export?repo=&format=jsonl|csv`.
5. Capture from the real sources, each once: Ingot Review on a test pull request with an Ingot agent marker (record is AI-made) and one without (recorded as not AI-made); a Zaprex run (needs the Zaprex sink registered on the server host; without a host it does nothing, by design).

### 6. Desktop app
Installers are not part of this checklist's deploy: they are built and released by the coordinator. Dev builds for testing are unsigned (`scripts/build-ingot-ledger-mac.command`, `scripts/build-ingot-ledger-win.cmd`).

## Rollback
- Fastest: turn the `ledger` flag off (`PUT /api/admin/flags/ledger` with `enabled: false`, or delete it). Every route is 404 again within seconds; the app falls back to the sample with the reason shown. Records stay (append-only) and come back when the flag is on again.
- Signing only: unset `LEDGER_SIGNING_PRIVATE_KEY`. Signing answers `503 signing_not_configured` and the app says so in plain words; records and everything else keep working.
- Migrations are additive; no database rollback is needed. A Neon point-in-time restore is the last resort and would lose records written after the restore point.
- If the server release itself must go back, use the normal server rollback; the Ledger tables simply stay unused.

## Open decisions (John)
- History limits per plan (Enterprise longer history): left unset on purpose. Today no plan limits how far back the chain is read.
- Brand blue stays `#3D6BFF` until John decides otherwise.
- Zaprex sync: host-side drift already exists in `zaprex`; the Ledger sink is a registered no-op without a host. Check it is registered where Zaprex runs before relying on Zaprex records.
- Windows installer script has been checked by a test only, not run on a real Windows machine.

## Who does what
| Step | Who |
|---|---|
| Prepare, refresh, gate, mark ready PR #344 | agent (Chrizard) when asked |
| Key, secret store, deploy, flags, merge of #344 in production flow, installers | COORDINATOR |
| Approve production steps, history limits | John |
