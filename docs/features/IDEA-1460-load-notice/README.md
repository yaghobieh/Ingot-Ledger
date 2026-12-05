# IDEA-1460 Why the sample is shown, loading and retry (screen readers too)

Before, a signed-in person whose records could not be shown (Ledger not turned on for the account yet, server not reachable, a read error) saw sample data with only a small "sample data" heading, and nothing said while the first read was running. Now a banner above the page says it, as a status that screen readers announce (`role="status"`, the page is `aria-busy` while reading):

- Reading your records…
- Ledger is not turned on for your account yet. You are seeing sample data.
- The Ingot server could not be reached. You are seeing sample data. (with Try again)
- Your records could not be read. You are seeing sample data. (with Try again)

No banner when the records were read, or when the plan note already explains (Bronze). The sign-in wait text is announced and the button is `aria-busy`. English, Spanish and Hebrew.

Screenshots: `banner-en.png`, `banner-he.png` (read error, from the built renderer with a stubbed bridge). Tests: `packages/ui/test/screens.test.tsx`.
