#!/usr/bin/env bash
# Builds the combined portal deployment: a static landing page at "/" plus
# Niccolo, Niccolò Rising, The House of Niccolò, The Tea Race, Steady Eddie, Fireline and Race of Scorpions' client builds under their
# own subpaths.
# The API (packages/race-of-scorpions/api) is not built here — it's picked up
# directly by Vercel's function detection via the /api shim files at repo root.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

# The Race of Scorpions client has its own lockfile outside the workspaces. `npm ci` installs exactly
# what the lockfile records and fails if it is out of date, so a deploy cannot pick up different
# library versions from the last one.
echo "==> Installing Race of Scorpions client dependencies"
(cd packages/race-of-scorpions/client && npm ci --no-audit --no-fund)

# Every typecheck and every game's test suite. A failure here stops the build, and a failed build
# is never deployed: Vercel keeps serving the last good version.
echo "==> Running checks"
bash scripts/check.sh

echo "==> Building Niccolo (base /niccolo/)"
npm run build --workspace=packages/niccolo -- --base=/niccolo/

echo "==> Building Niccolò Rising (base /rising/)"
npm run build --workspace=packages/niccolo-rising -- --base=/rising/

echo "==> Building The House of Niccolò (base /house/)"
npm run build --workspace=packages/house-of-niccolo -- --base=/house/

echo "==> Building The Tea Race (base /tea-race/)"
npm run build --workspace=packages/tea-race -- --base=/tea-race/

echo "==> Building Steady Eddie (base /steady-eddie/)"
npm run build --workspace=packages/steady-eddie -- --base=/steady-eddie/

echo "==> Building The Founder's Ledger (base /founders-ledger/)"
npm run build --workspace=packages/founders-ledger -- --base=/founders-ledger/

echo "==> Building Fireline (base /fireline/)"
npm run build --workspace=packages/fireline -- --base=/fireline/

echo "==> Building Race of Scorpions client (base /race-of-scorpions/)"
(cd packages/race-of-scorpions/client && npm run build -- --base=/race-of-scorpions/)

echo "==> Assembling dist/"
rm -rf dist
mkdir -p dist/niccolo dist/rising dist/house dist/tea-race dist/steady-eddie dist/founders-ledger dist/fireline dist/race-of-scorpions
cp -r landing/. dist/
cp -r packages/niccolo/dist/. dist/niccolo/
cp -r packages/niccolo-rising/dist/. dist/rising/
cp -r packages/house-of-niccolo/dist/. dist/house/
cp -r packages/tea-race/dist/. dist/tea-race/
cp -r packages/steady-eddie/dist/. dist/steady-eddie/
cp -r packages/founders-ledger/dist/. dist/founders-ledger/
cp -r packages/fireline/dist/. dist/fireline/
cp -r packages/race-of-scorpions/client/dist/. dist/race-of-scorpions/

echo "==> Portal build complete"
