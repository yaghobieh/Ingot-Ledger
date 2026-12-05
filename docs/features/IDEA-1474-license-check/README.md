# IDEA-1474 License check results in Ledger

Ingot Review checks the diff of a pull request it reviews (IDEA-1473) and reports license findings to ingot-server (IDEA-1472). Ledger reads them per change: the Licenses screen, the Overview figure, the change's "License check" line and the signed report's `openLicenseFlags`.

## What each screen says
- Licenses: real findings with the license, the file and why it was flagged ("declared in the file header"). No match percentage for declared licenses. When only some changes were checked it says "2 of 3 changes have a license check." With none: "No change has a license check yet. Ingot Review runs it on the pull requests it reviews."
- Overview and Reports: the open flags figure with "2 of 3 checked" under it when only some changes were checked, and "—" when none were.
- Change: "Not checked", "Checked, no restrictive license declared", "Checked, findings open" or "Checked, all findings handled". A change with an open finding has the status "License match".
- Signed report: `openLicenseFlags` is a number only when every AI change in the repository was checked, otherwise `null`. A report never says "0 flags" about changes nobody checked.

## Honesty notes
The check reads declared `SPDX-License-Identifier` headers that the change adds. It does not compare code with open-source code, so "checked, nothing declared" is not "no copied code".
A server without the route (404), a plan without the check (403) or an answer that cannot be read leaves the changes "Not checked"; the records still show.

## Verified for real
A local ingot-server (real routes, SQL and migrations on an in-process database, throwaway accounts), Ingot Review's pipeline reporting three pull requests to it over HTTP (GPL-3.0 header, MIT header, no header; the third without its license check), and this app's `LedgerApi.load` reading it back: 1 finding, 2 of 3 checked, flags figure "1" with "2 of 3 checked". Screenshots in this folder are from that data: `licenses.png`, `overview.png`, `changes.png`.
