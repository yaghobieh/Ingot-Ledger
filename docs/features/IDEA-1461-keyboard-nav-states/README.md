# IDEA-1461 Keyboard, screen reader and first-start gaps

- Skip link ("Skip to content") is the first stop for the keyboard and shows only when focused; it moves the focus to the page.
- Moving to another page moves the focus to the page and updates the window title ("Overview · Ingot Ledger"), so screen readers announce where you are.
- `#/changes` with nothing recorded says "No changes yet", and a change that is not in the record says "Change not found" (before, both silently showed the overview while the nav said Overview).
- First start: a "Opening Ledger…" status instead of a blank window while the app asks who is signed in.
- Long file paths in the note after an export wrap instead of running out of the window.
- Windows high contrast (forced colors): the chosen option, the current page, switches and dots keep a visible border.
- English, Spanish and Hebrew for the new sentences.

Run for real on the built renderer (a stubbed bridge with a slow sign-in check): the splash shows, the first Tab lands on the skip link, Enter focuses the page, a bad change id shows "Change not found" with Changes highlighted. Screenshots: `splash.png`, `skip-link.png`, `change-not-found.png`. Tests: `packages/ui/test/screens.test.tsx`.
