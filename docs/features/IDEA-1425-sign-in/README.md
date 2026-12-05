# IDEA-1425: sign in with the Ingot account

Ledger has no password of its own. It signs in with the real Ingot account, the same way as Ingot IDE, Ingot Review and Warddog.

- Browser to `<portal>/ide/authorize` with PKCE (S256) and a `127.0.0.1` loopback callback, then the code is exchanged at `<server>/api/ide/token` (`apps/desktop/src/main/auth.ts`).
- The session is the one shared by the Ingot desktop apps of this OS user: `~/.ingot/account` (AES-256-GCM file, mode 0600, with its own key file). Signed in at the IDE means signed in here; signing out here signs out everywhere (`shared-session.ts`, `session.ts`).
- **No OS secret store.** Nothing uses the macOS keychain, Electron safeStorage or keytar. `test/no-keychain.test.ts` fails the build if any of them appears in the repo.
- Refresh runs under the shared lock so two apps never spend the same single-use refresh token.
- `INGOT_PORTAL_URL` and `INGOT_SERVER_URL` point the app at another server; a session is only used against the server that issued it.
- Every IPC call is checked to come from the app's own window (`ipc.ts`).

## Screens

| Signed out | Waiting for the browser | Signed in (screens arrive in IDEA-1423) |
| --- | --- | --- |
| ![](sign-in-light.png) | ![](sign-in-waiting-light.png) | ![](signed-in-light.png) |

The screenshots are the built renderer in headless Chrome with a stubbed `window.ledger`. The real browser round trip needs the Ingot portal and a desktop session, so it is a manual check on a Mac or Windows machine.
