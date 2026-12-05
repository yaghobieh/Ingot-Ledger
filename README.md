# Ingot Ledger

An audit-ready record of every AI-made change: model and revision, agent, prompt hash, context files, edits, reviewer and approver, commit and PR, plus a license and snippet-provenance check, an SBOM (CycloneDX or SPDX) and a signed, tamper-evident report.

Buyers: legal, compliance, security and M&A due diligence. Jira epic: IDEA-1407. Status: coming soon.

## Layout

pnpm workspace, same shape as Ingot Review.

| Path | What |
| --- | --- |
| `apps/desktop` | Electron app (main, preload, renderer), installers config, mac signing hook |
| `packages/core` | Shared types and rules |
| `packages/ui` | The screens (Overview, One AI change, Licenses, Reports) |
| `assets/brand` | Logo (concept C, "Open ledger") |

## Git flow

`main` holds releases. Feature PRs target `release/1.0.0` and are titled `feature: IDEA-<n> summary`.

## Local gate

```
pnpm install
pnpm gate      # lint, typecheck, unit tests
pnpm dev       # build and run the desktop app
```

Nothing here publishes or releases. Signing is env-driven (`CSC_NAME`, `APPLE_*`), see `apps/desktop/scripts/mac-sign.cjs`. The sign-in is the shared Ingot account file; no OS secret store is used.
