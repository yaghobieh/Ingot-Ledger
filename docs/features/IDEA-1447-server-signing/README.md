# IDEA-1447 Reports signed by the Ingot account service

John's decision: the report signing key lives on our server, handled like sign-in. The interim local key file is gone.

**How a report is signed**
1. The app reads the repo's records and checks the hash chain (a broken chain is never sent).
2. It builds the report body and sends it to `POST /v1/ledger/sign` with the same Ingot account session (behind the `ledger` flag).
3. ingot-server checks the chain itself and that the body names exactly its head and range, then signs the body hash with its Ed25519 key. It refuses unknown fields, another signer, a broken or moved chain, and (503 `signing_not_configured`) a missing key.
4. The app puts the signature on the body, verifies the whole report against the records, and only then writes the signed JSON (and the PDF).

**What the server vouches for:** the record chain. The counts and file hashes are what the app measured (the server has no code or lock files); the signature covers them as given. The PDF and the Reports screen say so.

**Key and public key:** the private key is `LEDGER_SIGNING_PRIVATE_KEY` in the server's environment or secret store, never in a repo. `GET /v1/ledger/signing-key` publishes the public key and its id, so anyone can check a report offline (`verifyReport(report, { trustedKeyId })`).

**Own key (enterprise, off by default):** set `LEDGER_OWN_SIGNING_KEY_FILE` to a PEM file. The report is then signed here with that key, says `signedWith: own_key`, and the app never creates or changes the file.

**Cross-checked:** `packages/core/test/fixtures/server-signed-report.json` was made by ingot-server's signing code over real records (one not AI-made) with a throwaway key, and verifies with `verifyReport` here.
