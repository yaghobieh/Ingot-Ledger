# IDEA-1468 Very large records

Measured first: building the screens' data for 100,000 records takes about 0.7 s, so the data layer is fine. The cost was drawing every row. The Overview and Changes lists now draw 50 changes at a time, say "Showing 50 of 20000" (a status for screen readers) and have "Show more" (50 more each press). The Overview starts again from the first page when the range changes. A list of 50 or fewer has no paging. English, Spanish and Hebrew.

Run in the built renderer with 20,000 changes (about 10 MB of data): first paint 0.6 s, 50 rows, one press gives 100 rows (`changes-20000.png`).

Still true: the app reads every record of a repository (needed to check the hash chain), up to 200,000 per repository; a repository beyond that is reported as an error instead of shown half. A server-side summary would be the next step if records ever get that large.

Tests: `packages/ui/test/screens.test.tsx`.
