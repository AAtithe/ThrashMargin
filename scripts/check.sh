#!/usr/bin/env bash
# Every fast check the portal has: typechecks for every game, their APIs and the /api entry
# points, then every game's test suite. Run before every deploy (scripts/build-portal.sh calls it,
# so a failure stops the deploy) and on every push to GitHub (.github/workflows/ci.yml).
#
#   npm run check
#
# Expects `npm ci` at the repo root and in packages/race-of-scorpions/client.
set -euo pipefail
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"
TSC="$ROOT_DIR/node_modules/.bin/tsc"

step() { echo; echo "==> $*"; }

step "Shared code: every game's copy matches shared/portal/"
node scripts/sync-shared.mjs --check

step "Typecheck: /api entry points"
"$TSC" -p tsconfig.api.json

step "Typecheck: Race of Scorpions (API, then client)"
"$TSC" --noEmit -p packages/race-of-scorpions/tsconfig.json
(cd packages/race-of-scorpions/client && ./node_modules/.bin/tsc --noEmit)

step "Typecheck: Banco di Niccolò"
npm run typecheck --workspace=packages/niccolo --silent

step "Typecheck: Niccolò Rising"
npm run typecheck --workspace=packages/niccolo-rising --silent

step "Typecheck: The House of Niccolò"
npm run typecheck --workspace=packages/house-of-niccolo --silent

for game in tea-race steady-eddie founders-ledger fireline; do
  step "Typecheck: $game (client, then API)"
  "$TSC" --noEmit -p "packages/$game/tsconfig.json"
  "$TSC" --noEmit -p "packages/$game/api/tsconfig.json"
done

step "Test: browser save queue"
"$ROOT_DIR/node_modules/.bin/tsx" scripts/savequeue-test.ts | tail -1

for game in race-of-scorpions tea-race steady-eddie niccolo niccolo-rising house-of-niccolo founders-ledger fireline; do
  step "Test suite: $game"
  # Fireline's suite leaves its heaviest whole-battle sections out unless CHECK_DEEP is set
  # (npm run check:deep, and the nightly CI run): 25 minutes was too long for every push and deploy.
  # The House of Niccolò's likewise plays two whole games rather than four, and one difficulty.
  if [ "$game" = fireline ] && [ -z "${CHECK_DEEP:-}" ]; then
    npm run drive --workspace="packages/$game" --silent -- --fast | tail -3
  elif [ "$game" = house-of-niccolo ] && [ -z "${CHECK_DEEP:-}" ]; then
    npm run drive --workspace="packages/$game" --silent -- --quick | tail -3
  else
    npm run drive --workspace="packages/$game" --silent | tail -3
  fi
done

step "Test suite: fireline campaign (progression, the eight missions built and run)"
npm run campaign-check --workspace=packages/fireline --silent | tail -2

step "Test suite: fireline War for the Planet"
npm run drive:planet --workspace=packages/fireline --silent | tail -3

echo
echo "==> All checks passed"
