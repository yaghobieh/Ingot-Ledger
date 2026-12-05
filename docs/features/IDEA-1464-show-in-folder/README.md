# IDEA-1464 Show in Finder / File Explorer after an export

After a download, the note under the buttons has a "Show in Finder" button (macOS), "Show in File Explorer" (Windows) or "Show in folder" (others), in English, Spanish and Hebrew.

Safety: the window is untrusted, so the new bridge call `window.ledger.data.showExported()` takes no path at all. The main process remembers the files of the last successful export and reveals only the last of those (`shell.showItemInFolder`). A new export clears the list first, so a failed or cancelled one leaves nothing to show; before any export, or after the sample, the call does nothing and returns false. Only the app's own window may call it (the same frame check as every other call).

Checked: unit tests for the handler and the IPC (`apps/desktop/test/show-exported.test.ts`, `packages/ui/test/screens.test.tsx`), and the built renderer run with a stubbed bridge (`darwin-after-export.png`, `win32-after-export.png`): the button shows, wording follows the system, one click makes one call. The real Electron `shell.showItemInFolder` has not been run (no Mac or Windows here, and nothing is run on John's Mac); it is Electron's own call with a path the app wrote.
