# IDEA-1466 The Changes page lists every change

The "Changes" item in the sidebar used to open the record of the first change (and, with nothing recorded, silently the overview). It now opens a list of every AI-made change in the record, whatever its age (the overview shows a range), newest first, each linking to its record. Empty record: "No changes yet" with where changes come from; a broken chain is named at the top. English, Spanish and Hebrew.

Checked in the built renderer: Changes shows 4 rows with Changes highlighted, a click opens that change's record, Changes stays highlighted. Screenshot: `changes.png`. Tests: `packages/ui/test/screens.test.tsx`, `apps/desktop/test/route.test.ts`.
