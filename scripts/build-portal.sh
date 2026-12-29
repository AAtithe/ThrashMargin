#!/usr/bin/env bash
# Builds the combined portal deployment: a static landing page at "/" plus
# every game's client build (Niccolo, The House of Niccolò, The Tea Race, Steady Eddie, Mahjong, Fireline, Rise of The
# Bird and The Bastard, Thrash Margin and the opt-in ones) under its own subpath.
# The API (packages/thrash-margin/api) is not built here — it's picked up
# directly by Vercel's function detection via the /api shim files at repo root.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

# The Thrash Margin client has its own lockfile outside the workspaces. `npm ci` installs exactly
# what the lockfile records and fails if it is out of date, so a deploy cannot pick up different
# library versions from the last one.
# Before anything else: with RELAY_URL set, the relay must be a host the Content-Security-Policy allows, or
# every browser would refuse to connect to it and the real-time online games could not start.
echo "==> Checking the relay's address against the Content-Security-Policy"
node scripts/check-relay-csp.mjs

echo "==> Installing Thrash Margin client dependencies"
(cd packages/thrash-margin/client && npm ci --no-audit --no-fund)

# Every typecheck, always. A failure stops the build, and a failed build is never deployed: Vercel
# keeps serving the last good version.
#
# The game test suites take about 40 of Vercel's 45 build minutes on its two-core machine, and a
# preview deploy timed out (2026-12-13). GitHub Actions already runs them on every push
# (.github/workflows/ci.yml), so the deploy build only repeats them where nothing else guards:
#   - Preview builds (VERCEL_ENV=preview) skip them. Read the branch's CI result before trusting a
#     preview.
#   - Production builds run them, unless DEPLOY_TESTS_GATED_BY_CI=1 is set in the Vercel project.
#     Set it only once main refuses any change whose GitHub tests have not passed (a ruleset on
#     main requiring "Typecheck and game test suites"); from then on production builds take
#     minutes too, and are still never untested.
#   - Anywhere else (a local run) runs them.
if [ "${VERCEL_ENV:-}" = "preview" ] || \
   { [ "${VERCEL_ENV:-}" = "production" ] && [ "${DEPLOY_TESTS_GATED_BY_CI:-}" = "1" ]; }; then
  echo "==> Running typechecks (test suites run in GitHub Actions; VERCEL_ENV=${VERCEL_ENV})"
  bash scripts/check.sh --no-suites
else
  echo "==> Running checks"
  bash scripts/check.sh
fi

echo "==> Building Niccolo (base /niccolo/)"
npm run build --workspace=packages/niccolo -- --base=/niccolo/

echo "==> Building The House of Niccolò (base /house/)"
npm run build --workspace=packages/house-of-niccolo -- --base=/house/

echo "==> Building The Tea Race (base /tea-race/)"
npm run build --workspace=packages/tea-race -- --base=/tea-race/

echo "==> Building Steady Eddie (base /steady-eddie/)"
npm run build --workspace=packages/steady-eddie -- --base=/steady-eddie/

echo "==> Building The Founder's Ledger (base /founders-ledger/)"
npm run build --workspace=packages/founders-ledger -- --base=/founders-ledger/

echo "==> Building the wedding planner (base /wedding/)"
npm run build --workspace=packages/wedding -- --base=/wedding/

echo "==> Building Mahjong (base /mahjong/)"
npm run build --workspace=packages/mahjong -- --base=/mahjong/

echo "==> Building Rise of The Bird and The Bastard (base /bird-and-bastard/)"
npm run build --workspace=packages/bird-and-bastard -- --base=/bird-and-bastard/

echo "==> Building Fireline (base /fireline/)"
npm run build --workspace=packages/fireline -- --base=/fireline/

echo "==> Building Thrash Margin client (base /thrash-margin/)"
(cd packages/thrash-margin/client && npm run build -- --base=/thrash-margin/)

echo "==> Assembling dist/"
rm -rf dist
mkdir -p dist/niccolo dist/house dist/tea-race dist/steady-eddie dist/founders-ledger dist/wedding dist/mahjong dist/bird-and-bastard dist/fireline dist/thrash-margin
cp -r landing/. dist/
# Link previews need absolute addresses: the Three Stag Race page's og:image and og:url are
# written relative in the source and made absolute here when PORTAL_URL is set (DEPLOY.md).
if [ -n "${PORTAL_URL:-}" ]; then
  base="${PORTAL_URL%/}"
  sed -i -e "s|property=\"og:image\" content=\"/|property=\"og:image\" content=\"$base/|" \
         -e "s|property=\"og:url\" content=\"/|property=\"og:url\" content=\"$base/|" dist/three-stag-race/index.html
fi
cp -r packages/niccolo/dist/. dist/niccolo/
cp -r packages/house-of-niccolo/dist/. dist/house/
cp -r packages/tea-race/dist/. dist/tea-race/
cp -r packages/steady-eddie/dist/. dist/steady-eddie/
cp -r packages/founders-ledger/dist/. dist/founders-ledger/
cp -r packages/wedding/dist/. dist/wedding/
cp -r packages/mahjong/dist/. dist/mahjong/
cp -r packages/bird-and-bastard/dist/. dist/bird-and-bastard/
cp -r packages/fireline/dist/. dist/fireline/
cp -r packages/thrash-margin/client/dist/. dist/thrash-margin/

echo "==> Portal build complete"
