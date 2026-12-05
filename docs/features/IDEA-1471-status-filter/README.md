# IDEA-1471 Status filter on the Changes page

Next to the search box: All, Sealed, License match, Awaiting review. One click lists the changes nobody has approved yet, which is the first thing an auditor asks. It works together with the search, and the list starts again from the first page whenever either changes. Empty result: "No changes with this status." (or the search message when words were typed). English, Spanish and Hebrew.

Checked in the built renderer: 4 changes, Awaiting review leaves 1 ("Upgrade lodash"), a search with no match says so (`status-filter.png`). Tests: `packages/ui/test/screens.test.tsx`.
