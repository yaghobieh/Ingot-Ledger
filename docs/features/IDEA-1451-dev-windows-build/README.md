# IDEA-1451 Dev build for Windows (unsigned)

`scripts/build-ingot-ledger-win.cmd` makes an installable build of Ingot Ledger on Windows, for testing. Double-click it in Explorer or run it in Command Prompt.

- It builds an NSIS installer (x64) in `apps\desktop\release\` and opens that folder.
- It is unsigned. Windows SmartScreen will warn the first time: choose More info, then Run anyway.
- It clears signing variables (`CSC_*`, `WIN_CSC_*`, `APPLE_*`) in its own process, so it can never sign with a real identity or print one.
- It never publishes, uploads or releases (`--publish never`). Releases are a separate step.
- It touches only the checkout (node_modules, `apps\desktop\dist`, `apps\desktop\release`) and, if pnpm is missing, enables it with corepack. Needs Node 20 or newer.
- `LEDGER_BUILD_DRY_RUN=1` prints the steps and runs nothing.

Status: checked by a test that reads the script (CRLF line endings, steps, `call` usage, label targets, no upload tools). It has not been run on a real Windows machine yet; run it once there before relying on it.
