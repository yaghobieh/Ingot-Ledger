# IDEA-1422: Signed, tamper-evident report

`packages/core/src/report.ts`, imported as `@ingot-ledger/core/report`. It uses `node:crypto`, so it is a separate entry point and stays out of the renderer bundle.

## How a report is protected
1. The hash chain of the repo. `recordHash` and `verifyChain` use the same canonical JSON and the same field order as ingot-server (IDEA-1418): each record holds the hash of the one before it. A changed, removed or reordered record breaks the chain at a known record.
2. An Ed25519 signature over the SHA-256 of the canonical report body. The body names the head of the chain, the first and last record, the counts, and the SHA-256 of each exported file (the SBOMs).

`signReport` refuses to sign over a broken chain. `verifyReport` works offline and returns named problems: `body_changed`, `bad_signature`, `key_mismatch`, `chain_broken`, `chain_head_differs`, `chain_range_differs`. With `records` it proves the chain is the one the report names; with `trustedKeyId` it proves the report is signed by the key you expect.

## Decision for John: where the signing key lives
The code takes a PEM key and does not store one. The app must not use an OS key store. Options: (a) a key kept by the Ingot account service and signed server-side, so the key never leaves the server and the report names the Ingot key id; (b) a key per organisation kept in the `~/.ingot/account` session store. (a) is simpler to trust for a buyer; (b) works offline. Not decided here.

## Limits
- The field order of `recordHash` is copied from the server source. It still needs a cross-check against records produced by a running server (the real-Postgres check of ingot-server #344).
- A signature proves who signed and that nothing changed since. It does not prove the records were true when captured.
- No UI yet: the Reports screen Download buttons stay disabled until capture (IDEA-1420) feeds real records.
