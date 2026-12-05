# IDEA-1455 Works straight from download

Install, sign in with the Ingot account, done. A person sets nothing.

- The server and portal addresses are baked in (`DEFAULT_PORTAL_URL`, `DEFAULT_SERVER_URL`). An installed app ignores `INGOT_PORTAL_URL` and `INGOT_SERVER_URL`, so a stray variable cannot send a sign-in elsewhere. Developers (unpackaged runs) can still use them to reach a local server.
- Whether Ledger is on, and what the plan includes, comes from the server after sign-in (the `ledger` flag and `/v1/ledger/entitlements`). Nothing is chosen in the app.
- Report signing is done by the Ingot account service. `LEDGER_OWN_SIGNING_KEY_FILE` exists only for the Enterprise own-key option and does nothing unless the plan is Enterprise.
- `LEDGER_SMOKE_*` variables are for the smoke test script, which is a developer tool and not part of the installed app.
- `apps/desktop/test/no-config.test.ts` fails if the app starts reading any other variable.
