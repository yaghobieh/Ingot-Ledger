# IDEA-1450 Plans and what Ledger includes

John's tiers for IDEA-1428, as entitlements. Nothing here changes a price, a plan or a billing flag, and everything stays behind the `ledger` flag.

| Plan | Ledger |
| --- | --- |
| Bronze | Preview only: the sample, nothing recorded |
| Silver | Lite: your own record of AI changes and the SBOM. No license check, no signed reports, no PDF |
| Gold | Full for one person: license check, signed reports, PDF |
| Platinum | Full for a team: one shared team chain, admin view, signed audit reports |
| Enterprise | Everything, plus your own signing key and an export for audit tools |

Free is treated like Bronze. Enterprise is a custom plan: Ingot marks a Gold or Platinum account with the `ledger_enterprise` flag.

**Server** (ingot-server): `GET /v1/ledger/entitlements`; a plan without a feature gets `403 plan_required` with the first plan that has it. Below Platinum the chain is the person's own, even inside a team. `GET /v1/ledger/admin/summary` (team owner or admin) shows repositories and members, never record contents. `GET /v1/ledger/export` (`jsonl` or `csv`, spreadsheet-safe) is for audit tools.

**App:** the plan is read on load. Bronze shows the sample with a note; Silver turns off the signed report and the PDF; the license list and Overview say which plan includes what. The main process refuses a download the plan lacks, and an own key unless the plan is Enterprise. A server that does not know plans limits nothing.

**Not done:** longer history for Enterprise. It needs John's numbers (how many days each plan keeps), so no limit is set or invented.
