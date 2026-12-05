# IDEA-1438: real records in the app (part 1: data mapping)

`packages/core/src/ledger-data.ts`: `buildLedgerData` turns the records of ingot-server (IDEA-1418) into the data the screens show. Pure, so it runs in the main process and in tests.

- One change per (repo, change id). Later records of the same change become its timeline, newest first overall.
- Honest by construction: a field the record does not hold is left out, never guessed. No tests line, and the license check reads "Not checked" because records carry no code.
- A record nobody approved is "awaiting review". An imported audit entry never shows a prompt hash and never counts as a full record.
- `LedgerData.sample` marks the built-in sample. The Overview title and the Reports note say "sample data" only then.

Part 2 (desktop wiring and downloads) follows in its own PR.
