#!/usr/bin/env bash
# Ingot Ledger: a dev build for macOS, unsigned (IDEA-1444). Double-click it in Finder, or run it in a terminal.
#
# What it makes: Ingot-Ledger-<version>-mac-<arch>.dmg and .zip for THIS Mac's chip only, in apps/desktop/release/.
# What it is not: signed or notarized. The app is ad-hoc signed ("-"), so macOS asks you to approve it the first time:
# right-click the app, Open. Nothing is published, uploaded or released; the release is a separate step done by someone else.
#
# It touches only this folder (node_modules, apps/desktop/dist, apps/desktop/release) and, if missing, installs pnpm through corepack.
# Any signing or notarization variables in your shell are ignored on purpose, so this script can never sign with, or leak, a real identity.
#
# LEDGER_BUILD_DRY_RUN=1 prints the steps and runs nothing (used by the tests).
set -euo pipefail

root=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
dry=${LEDGER_BUILD_DRY_RUN:-0}

say() { printf '\n==> %s\n' "$*"; }
run() {
    printf '+ %s\n' "$*"
    [ "$dry" = 1 ] || "$@"
}
stop() {
    printf '\nIngot Ledger build stopped: %s\n' "$1" >&2
    # A double-click closes the window at once; keep it open long enough to read.
    [ "$dry" = 1 ] || { [ -t 0 ] && read -r -p "Press Return to close. " _ || true; }
    exit 1
}

[ "$(uname -s)" = Darwin ] || [ "$dry" = 1 ] || stop "this builds the macOS app and needs a Mac."

case "$(uname -m)" in
    arm64 | aarch64) arch=arm64 ;;
    x86_64) arch=x64 ;;
    *)
        if [ "$dry" = 1 ]; then arch=arm64; else stop "unknown chip $(uname -m)."; fi
        ;;
esac

cd "$root"
[ -f pnpm-workspace.yaml ] && [ -d apps/desktop ] || stop "run it from a checkout of ingot-ledger (pnpm-workspace.yaml not found next to scripts/)."

say "Checking Node"
if ! command -v node > /dev/null 2>&1; then
    [ "$dry" = 1 ] || stop "Node 20 or newer is needed (https://nodejs.org)."
    echo "node not found (dry run continues)"
else
    major=$(node -p 'process.versions.node.split(".")[0]')
    [ "$major" -ge 20 ] || [ "$dry" = 1 ] || stop "Node $major found, 20 or newer is needed."
fi

say "Checking pnpm"
if ! command -v pnpm > /dev/null 2>&1; then
    run corepack enable
    run corepack prepare pnpm@10.28.0 --activate
fi

say "Unsigned on purpose: ignoring signing and notarization variables"
for v in CSC_NAME CSC_LINK CSC_KEY_PASSWORD CSC_IDENTITY_AUTO_DISCOVERY APPLE_API_KEY APPLE_API_KEY_ID APPLE_API_ISSUER APPLE_ID APPLE_APP_SPECIFIC_PASSWORD APPLE_TEAM_ID; do
    unset "$v"
done

say "Installing packages (locked to pnpm-lock.yaml)"
run pnpm install --frozen-lockfile

say "Building the app"
run pnpm --filter @ingot-ledger/desktop build

say "Packing the $arch installers (dmg and zip), nothing is published"
run pnpm --filter @ingot-ledger/desktop exec electron-builder --mac dmg zip "--$arch" --publish never

out="$root/apps/desktop/release"
say "Done"
echo "Files are in $out"
[ "$dry" = 1 ] || { command -v open > /dev/null 2>&1 && open "$out" || true; }
