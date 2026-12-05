# IDEA-1441 Only AI-made changes count as AI changes

A review counts as AI-made only when the pull request or commit carries an Ingot agent marker: a co-author trailer or an agent label. Without a marker, Ingot Review reports the review with `aiMade: false`.

- The server stores `ai_made` (default true). The hash chain covers it, but the field is added to the hash only when false, so every older record keeps its hash.
- `recordHash` in `packages/core/src/report.ts` follows the same rule, so a signed report verifies offline.
- `buildLedgerData` leaves a change out of the AI changes when every record of it says `aiMade: false`, and reports the count as `unmarkedReviews`. The Overview shows one line about them. They stay in the signed record.
