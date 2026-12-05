# IDEA-1439: capture call sites, status and hand-over

The contract is `packages/core/src/capture.ts` (IDEA-1420). Each product reports to `POST /v1/ledger/records` with the person's Ingot account, behind an off-by-default switch, and never lets a failure break its own flow.

| Source | Status | Where |
| --- | --- | --- |
| Ingot Review | **Done, merged** (Ingot-Review- PR #20, `INGOT_REVIEW_LEDGER=1`, CLI with `--post`) | `packages/adapters/src/ledger.ts`, `pipeline.ts` |
| Ingot IDE review tray | **Not wired. Needs the IDE owner** | see below |
| Zaprex | **Not wired. Needs the Zaprex owner** | see below |

## Why the IDE and Zaprex are not wired here
Both are changes inside large products whose own rules I could not meet from a temporary clone:

- **Ingot IDE** (`yaghobieh/ingot`, a Theia application). A real run means running the IDE and accepting an agent change in the tray. That cannot be done here, and the IDE's own rule is to check a change works for real before merging. Merging an untested tray change into the IDE would break that rule.
- **Zaprex** (`yaghobieh/zaprex`). Its server code is synced between the `zaprex` and `ingot-server` repositories (`scripts/sync.paths`, `scripts/sync.sh check`), so one change is two coordinated PRs. The mission area also has failing tests on the base branch (the 5 known bot test files on ingot-server).

## Hook points found
**IDE.** A decision in the tray ends in `ChangeTracker.decide` and `decideAll` (`packages/ingot-core/src/browser/changes/change-tracker.ts`), called from `agents-widget.tsx` and `session-panes-store.ts`. `DecisionFeedback` (`common/chat-changes/chat-changes.types.ts`) already carries path, state and hunks. A record should be sent when a session's last pending hunk is accepted (a change the person accepted), with: the model and agent of the session (from `AgentStore`), `hashPrompt` of the user's prompt text computed in the IDE (the prompt never leaves it), the files the agent read and edited, and the signed-in person as `reviewer` and `approver`. The account token lives on the node side (`ingot-model-service.ts`), so the call belongs in a node service, with a preference registered as a feature (default off, with its docs slug).

**Zaprex.** The pull request is opened in the mission flow (`server/src/services/bot/mission/`, with `handoverInfo` holding `prUrl` and `prNumber`). On the server it can call `captureRecord(userId, draft)` of `src/services/ledger` directly (no HTTP) behind the `ledger` flag, with `fromZaprex` semantics: `changeId = zaprex-<runId>`, empty reviewer and approver until a person reviews, since a run nobody reviewed must show as unreviewed.

## Decision needed from John
What counts as an "AI-made change" when a product only sees a review (Ingot Review) is not decided. Today, with the Ingot Review switch on, every `--post` review is reported. Options: a label or a commit trailer set by the IDE and Zaprex on their own pull requests, or only reporting a review when the change already has an IDE or Zaprex record.
