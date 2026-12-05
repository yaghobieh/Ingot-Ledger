# IDEA-1438: real records in the app (part 1: data mapping)

`packages/core/src/ledger-data.ts`: `buildLedgerData` turns the records of ingot-server (IDEA-1418) into the data the screens show. Pure, so it runs in the main process and in tests.

- One change per (repo, change id). Later records of the same change become its timeline, newest first overall.
- Honest by construction: a field the record does not hold is left out, never guessed. No tests line, and the license check reads "Not checked" because records carry no code.
- A record nobody approved is "awaiting review". An imported audit entry never shows a prompt hash and never counts as a full record.
- `LedgerData.sample` marks the built-in sample. The Overview title and the Reports note say "sample data" only then.

Part 2 (desktop wiring and downloads) follows in its own PR.

# Part 2: the app reads real records, downloads work locally

## Reading (behind the `ledger` flag)
`apps/desktop/src/main/ledger-api.ts` reads `GET /v1/ledger/repos` and `GET /v1/ledger/records` with the signed-in Ingot account, page by page, and checks the whole hash chain of each repo. The sample stays, with a reason (`flag_off`, `signed_out`, `unreachable`, `error`), when the server answers 404 (flag off), 401, is not reachable, or fails. With the flag on, real data replaces the sample, even when there are no records yet.

`GET /v1/ledger/repos` does not exist on ingot-server #344 yet; it is added in a follow-up commit on that draft. Until it is deployed with the flag on, the app keeps the sample.

## Honest numbers
- Records hold no code, so no license check ran. The Overview and the report preview show "—" for license flags, not 0, and the Licenses screen says the check has not run. The signed report holds `openLicenseFlags: null`.
- Components show "—" until an SBOM was made. Nothing is guessed.
- The Reports screen has a repository picker when there is more than one repository; the preview and the downloads follow the picked one.

## Downloads
- **Signed report**: reads the records of the repo, refuses a broken chain, is signed by the Ingot account service (IDEA-1447; the old local key is gone), verifies the result against the records before writing, writes `<repo>-report-<date>.json`. With "SBOM" included it asks for the project's lock file(s) and writes both SBOM files next to it; the report holds their SHA-256.
- **SBOM**: CycloneDX and SPDX from the chosen lock files.
- Never overwrites a file (a numbered name is used). The sample can never be exported: the main process remembers whether the last load was real.
- **Interim signing key** (IDEA-1422 stays open for John): one key per install, a file in the app's own folder, owner-read only, not an OS key store. The screen says the signature shows the file was not changed after it was saved, not who saved it.
- PDF stays off: it needs the report engine.

## Checks
Local gate passes (lint, typecheck, 213 tests). The wiring tests run the real client and export code against a local server with the route shapes and a valid hash chain: flag off, signed out, refused token, unreachable, paging, a tampered record, an empty account, the exported report verifying against the records and its SBOM digests matching the files, key mode 0600 and reuse, no overwrite, cancel, bad lock file. The IPC tests check that export arguments from the renderer are validated.

Screenshots (headless Chrome on the built renderer; the data was produced by the real client against the local server): `real-*.png` with real-shaped records, `flag-off-*.png` with the sample kept.

## Not verified
- The Electron app was not run on a Mac. The file pickers are Electron's own and untested here.
- A real server round trip needs the real-Postgres check of ingot-server #344.
