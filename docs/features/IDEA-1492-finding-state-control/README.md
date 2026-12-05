# IDEA-1492 Accept, mark rewritten or reopen a license finding

The change page lists its license findings (IDEA-1488); each now has the control for its state, using `POST /v1/ledger/license-checks/state` (ingot-server IDEA-1491).

- Open: "Accept…" and "Mark rewritten…". Accepted: "Reopen" and "Mark rewritten…". Rewritten: "Reopen" and "Accept…".
- Accepting asks for a note and cannot be saved without one (`2-accept-note.png`); a rewrite may have one. Reopening is one click.
- The decision stays on the finding for everyone who can see it: "Accepted by lee@acme.com on Dec 5, 2026, 2:30 PM · LEGAL-42: internal tool only" (`3-accepted.png`, time in the person's own zone and language). The server also keeps an audit row for every change.
- What the server refuses is said in the person's language, never swallowed (`4-refused.png`): plan ("Your plan does not include changing findings."), a team member ("Only a team owner or admin can change this on the team's record."), a missing note, a finding that is gone, signed out, or a failure.
- No control on the sample, or when the plan has no license check (those show the decision, if any, but no buttons).
- After a change the list is read again, so the status of the change ("License match" while a finding is open) and the flag counts follow.

## How it is wired
Renderer `onDecide` -> bridge `setFindingState` -> IPC (arguments checked in the main process: repo, server change id, path, state, note of at most 500 characters) -> `LedgerApi.setFindingState`. The renderer sends the server's change id (`LicenseFinding.checkId`), not the screen's.

## Verified for real
`LedgerApi` against a real local ingot-server (real routes, SQL and migrations): without a note -> `note_required`; Silver -> `plan`; a Platinum member -> `forbidden`; unknown path -> `not_found`; Gold accepts with a note -> reload shows `accepted`, who and why, and the change "Checked, all findings handled"; the same decision again changes nothing; the team owner decides on the team's record. The screenshots are the built renderer in a browser with a stand-in bridge (the buttons, form and messages are the real ones).
