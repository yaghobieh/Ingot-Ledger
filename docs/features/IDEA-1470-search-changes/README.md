# IDEA-1470 Search on the Changes page

A search box above the list of changes. Every word typed must appear (any case) in the title, pull request number, repository, model, agent, source, a person (asked by, reviewer, approver) or the commit. Nothing typed shows everything; no match says `No changes match "..."` (a status for screen readers). It searches the whole record, not only the page drawn, and the list starts again from the first page for each search. It is hidden when nothing is recorded. English, Spanish and Hebrew.

Checked in the built renderer: typing "zaprex" cuts 4 rows to 1; a search with no match in Hebrew shows the Hebrew message (`search-en.png`, `search-he.png`). Tests: `packages/core/test/ledger-data-gaps.test.ts`, `packages/ui/test/screens.test.tsx`.
