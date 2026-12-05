# IDEA-1444 Dev build for macOS (unsigned)

`scripts/build-ingot-ledger-mac.command` makes installable builds of Ingot Ledger on a Mac, for testing. Double-click it in Finder or run it in a terminal.

- It builds a dmg and a zip for this Mac's chip only (arm64 or x64), in `apps/desktop/release/`, and opens that folder.
- It is unsigned: ad-hoc signed, not notarized. The first time, right-click the app and choose Open.
- It ignores signing and notarization variables in your shell (`CSC_*`, `APPLE_*`), so it can never sign with a real identity or print one.
- It never publishes, uploads or releases (`--publish never`). Releases are a separate step.
- It touches only the checkout (node_modules, `apps/desktop/dist`, `apps/desktop/release`) and, if pnpm is missing, enables it with corepack.
- `LEDGER_BUILD_DRY_RUN=1` prints the steps and runs nothing. The tests use it. On a machine that is not a Mac, without that switch, it stops at once.

For running the app from source with the right name and icon in the menu bar, use `pnpm dev:mac` instead (no installer).
