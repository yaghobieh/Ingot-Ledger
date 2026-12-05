# IDEA-1452 End-to-end smoke test (capture, records, sign, PDF)

One command checks the whole Ledger path with the app's own code:

    pnpm --filter @ingot-ledger/desktop smoke:e2e

By default it starts a small stand-in server (`apps/desktop/src/smoke/fake-server.ts`: same routes, status codes, hash chain and Ed25519 signature as the Ledger routes of ingot-server; no database, a fresh throwaway key per start). Nothing to set up, nothing secret.

Against a real local ingot-server (database up, `ledger` flag on for the account, a Gold plan or higher, `LEDGER_SIGNING_PRIVATE_KEY` set on that server):

    LEDGER_SMOKE_TOKEN=<access token> pnpm --filter @ingot-ledger/desktop smoke:e2e --server http://localhost:3000

The token is read from the environment only and is never printed. The run writes records (append-only, so each run uses its own `smoke/run-...` repo), therefore it refuses any host other than localhost unless `LEDGER_SMOKE_ALLOW_REMOTE=1`. Do not point it at production.

Steps: plan (Gold or higher) -> capture (two AI-made changes and one person-made) -> records (read back, the chain is verified here, not trusted from the server) -> screens (what the app would show) -> sign and PDF (the real export, signed by the server) -> verify signature (checked offline, key matches the published `/v1/ledger/signing-key`, a changed report is rejected) -> PDF file (header, qpdf and pdftotext when installed).

Checked: the stand-in run is part of the unit tests (`apps/desktop/test/smoke-e2e.test.ts`); the same script was also run against the real ingot-server routes, controller and SQL (PGlite with the real migrations) and passed all steps.
