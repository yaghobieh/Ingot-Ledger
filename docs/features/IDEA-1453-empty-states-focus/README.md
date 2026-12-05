# IDEA-1453 Empty states and keyboard focus

- Overview: a signed-in account with no records yet says "Nothing is recorded yet" and where records come from (Ingot Review, Zaprex, the IDE review tray), instead of "No AI changes in this range" (which stays for a range with no changes in an account that has records).
- Reports: with no records the downloads are off and a note says why.
- Links and buttons show a 2px accent focus ring for keyboard users (they had the browser default only, and the selects and switches their own).
- The empty message is announced to screen readers (`role="status"`).

Tests: `packages/ui/test/screens.test.tsx` (empty and keyboard states).
