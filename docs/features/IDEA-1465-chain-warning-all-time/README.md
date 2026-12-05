# IDEA-1465 Broken chains named, All time range, unreadable timestamps

- The sidebar said "Record broken" but nothing said where. Overview and Reports now show an alert naming the repositories whose hash chain does not check out, and that a report cannot be signed for them (`brokenRepos` in the data; en, es, he).
- Range: a fourth choice, "All time". Before, a change older than a quarter could not be seen on any screen.
- A record with a timestamp that cannot be read made its change vanish from every range (NaN is never inside a range). It now counts as today, so it stays visible.

Tests: `packages/core/test/ledger-data-gaps.test.ts`, `packages/ui/test/screens.test.tsx`.
