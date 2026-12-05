# IDEA-1458 Spanish and Hebrew (right to left) in the desktop app

The app speaks English, Spanish and Hebrew. Nothing to set up: it follows the language of the system (the first language of the system's list that the app has, English otherwise). A person can pick another in the sidebar (System, English, Español, עברית); the choice is kept in the window's storage, not anywhere secret.

- Hebrew runs right to left: the window, the sidebar (to the right), arrows turned around; hashes, paths, repository names and numbers stay left to right (`dir` and `lang` are also set on `<html>`).
- All sentences live in one table, `packages/ui/src/i18n.messages.ts` (one row = English, Spanish, Hebrew). The English text is the key, so a sentence nobody translated shows English, never a blank. A test fails if a sentence used by the screens is missing a language, or a row's `{values}` differ between languages.
- Words made by the core (change titles, timeline lines, sources, statuses, "Included from Gold.") and sentences written by the main process (export and signing messages) are translated in the screens. An unknown message from the main process is shown in English as it is, never guessed.
- Not translated on purpose: product and plan names (Ingot, Ledger, Bronze to Enterprise), SBOM, the report preview and the report files themselves (the signed JSON and the PDF stay English, because an audit document must read the same for everyone), and the built-in sample data.
- Sign-in uses the Ingot account in a browser and is unchanged.

Screenshots: `he-overview.png`, `he-reports.png` (right to left), `es-overview.png`, `es-reports.png`, taken from the built renderer with a stubbed bridge.

Tests: `packages/ui/test/i18n.test.tsx`.
