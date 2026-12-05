# IDEA-1501: license decisions in the signed report

The signed Ledger report now carries the state of every license finding: open, accepted (with who, when and why) or rewritten. The same block is a section in the PDF.

## What changed

- `ReportBody` gets one optional field, `licenseFindings`, with its own version, `v: 1`. The report `version` stays 1.
- Shape: `{ v, checked, total, open, accepted, rewritten, items: [{ changeId, path, license, state, decidedBy?, decidedAt?, note? }], truncated? }`.
- `items` holds at most 200 findings; when there are more, `truncated: true` is set and the counts still cover all of them.
- The block is part of the body, so the signature covers it. Changing or removing a decision after signing makes `verifyReport` say `body_changed`.
- It is left out when no change was license-checked (a report never claims a check that did not happen).

## Old verifiers and old servers

- A verifier that does not know the field still passes a report that has it: it hashes the canonical JSON of the body it was given.
- Reports without the block (older apps, the golden fixture signed by the server code) verify as before.
- The server refuses unknown body keys, so the server change that accepts the block (ingot-server #386) must be live first. Against an older server the app signs once more without the block and says so: "The license findings were left out: the Ingot server does not take them yet." Any other refusal is not retried.

## Honesty

Findings come from licenses declared in file headers only; the report says what was checked ("2 of 2") and does not imply a scan of everything.

## Checked for real

Local ingot-server code (real routes, real sign route, PGlite with the real migrations): two records, a license check with a GPL and an MPL finding, the MPL finding accepted with a note, then the app's export. The signed JSON carries the block, `verifyReport` passes, the PDF shows the section (see `report-pdf-license-findings.png`), and a copy with the block removed fails with `body_changed`.
