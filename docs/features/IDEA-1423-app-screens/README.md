# IDEA-1423: app screens, light

The four screens of the approved canvas (IDEA-1417), light theme, built in `packages/ui` and wired in `apps/desktop/src/renderer`.

| Screen | Route | What |
| --- | --- | --- |
| Overview | `#/overview` | Four numbers (AI changes, reviewed by a person, open license flags, full record), a 7 days / 30 days / Quarter control, recent changes |
| One AI change | `#/changes/<id>` (`#/changes` opens the latest) | Made by, approved by, timeline |
| Licenses | `#/licenses` | Findings with license, match and what the policy says; Open / Accepted / Rewritten |
| Reports | `#/reports` | Scope, what to include, preview of the first page of the signed report |

Style: white page, `#F5F5F7` sidebar, text `#1D1D1F` / `#6E6E73`, hairlines `#E5E5EA`, blue only as an accent, grouped lists, segmented control, status dots. Colors are CSS variables in `packages/ui/src/styles.css`, so the dark theme (IDEA-1424) only swaps values.

Rules that live in `packages/core/src/rules.ts` and are tested: the license policy (GPL and AGPL block a release, LGPL and MPL need legal, everything else is allowed) and the overview numbers (counted for the chosen range; flags count only the open findings of those changes).

## What is sample data

The screens read `SAMPLE` from `packages/core/src/sample.ts` and say "sample data" in the list headings, as the canvas does. They switch to the records of ingot-server (IDEA-1418) when capture has real data, in a later ticket. The Download buttons on Reports are off until the report engine exists (IDEA-1421, IDEA-1422); the preview responds to the four switches.

## Screenshots

Built renderer in headless Chrome with a stubbed `window.ledger` (signed in as a sample account).

| Overview | One AI change |
| --- | --- |
| ![](overview-light.png) | ![](change-light.png) |

| Licenses | Reports |
| --- | --- |
| ![](licenses-light.png) | ![](reports-light.png) |
