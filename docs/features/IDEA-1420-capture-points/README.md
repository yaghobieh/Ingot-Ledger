# IDEA-1420: Capture points

`packages/core/src/capture.ts`: the contract that turns an AI-made change into a ledger record. Pure and browser-safe (hashing is Web Crypto, the network is injected).

| Source | Adapter | Notes |
| --- | --- | --- |
| `ide_review_tray` | `fromReviewTray` | The person who accepted is reviewer and approver unless a second person approved. |
| `zaprex` | `fromZaprex` | A run with no human review keeps an empty reviewer and approver. The record shows that nobody reviewed it. |
| `ingot_review` | `fromIngotReview` | Change id `pr-<repo>#<n>`, so a re-review is the same change. |
| `audit_import` | `fromAuditImport` | See the caveat below. |

- `hashPrompt` is a plain SHA-256. The prompt is hashed on the caller's side and never sent.
- `draftProblems` applies the same rules as `parseDraft` in ingot-server (IDEA-1418), with the same codes, so a bad draft fails before the network call.
- `sendDraft(client, draft)` posts to `POST /v1/ledger/records` with the Ingot account token (fetch and token are injected). It returns `ok`, or one of `invalid`, `disabled` (404: the `ledger` flag is off, a normal state), `signed_out` (401), `rejected` (with the server code) or `unreachable`.

## Caveats
- The adapters are the contract. The call sites live in Ingot IDE, Zaprex, Ingot Review and ingot-server, which are not in this repo. Wiring them is a change in each product and needs its owner's review.
- `audit_import` has no prompt. The server needs a SHA-256, so the hash is of the audit entry itself, and the record is marked `agentVersion = "audit-import"`. `isImported` finds these so a report can count them as imported, not as captured prompts.
- No offline queue and no retry yet: `unreachable` is returned and the caller decides.
- Verified against the server's code and error shapes by reading them. A live round trip needs the real-Postgres check of ingot-server #344 and the `ledger` flag on.
