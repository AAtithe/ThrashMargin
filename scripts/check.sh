#!/usr/bin/env bash
# Every fast check the portal has: typechecks for every game, their APIs and the /api entry
# points, then every game's test suite. Run before every deploy (scripts/build-portal.sh calls it,
# so a failure stops the deploy) and on every push to GitHub (.github/workflows/ci.yml).
#
#   npm run check
#   bash scripts/check.sh --no-suites   # typechecks and the save-queue test only (the deploy build)
#   bash scripts/check.sh --no-fireline # all but Fireline's battle suite (the nightly run plays that apart)
#
# Preview deploys run it with --no-suites: the test suites take about 45 minutes of machine time
# and ran past Vercel's 45-minute build limit (2026-12-13). GitHub Actions runs them on every push
# (.github/workflows/ci.yml). scripts/build-portal.sh says when a production build skips them.
#
# Expects `npm ci` at the repo root and in packages/thrash-margin/client.
set -euo pipefail
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"
TSC="$ROOT_DIR/node_modules/.bin/tsc"
SUITES=1
FIRELINE=1
for arg in "$@"; do
  case "$arg" in
    --no-suites) SUITES=0 ;;
    --no-fireline) FIRELINE=0 ;;
    *) echo "check.sh: unknown option $arg" >&2; exit 2 ;;
  esac
done

step() { echo; echo "==> $*"; }

step "Shared code: every game's copy matches shared/portal/"
node scripts/sync-shared.mjs --check

step "Typecheck: /api entry points"
"$TSC" -p tsconfig.api.json

step "Typecheck: Thrash Margin (API, then client)"
"$TSC" --noEmit -p packages/thrash-margin/tsconfig.json
(cd packages/thrash-margin/client && ./node_modules/.bin/tsc --noEmit)

step "Typecheck: Banco di Niccolò"
npm run typecheck --workspace=packages/niccolo --silent

step "Typecheck: The House of Niccolò"
npm run typecheck --workspace=packages/house-of-niccolo --silent

for game in tea-race steady-eddie founders-ledger wedding mahjong bird-and-bastard fireline; do
  step "Typecheck: $game (client, then API)"
  "$TSC" --noEmit -p "packages/$game/tsconfig.json"
  "$TSC" --noEmit -p "packages/$game/api/tsconfig.json"
done

step "Typecheck: the relay (online battles' orders)"
npm run typecheck --workspace=packages/relay --silent

# The relay's address (render.yaml) allowed by the portal's Content-Security-Policy (vercel.json), and RELAY_URL
# too when it is set: a relay the policy does not name fails in every browser, silently.
step "Check: the relay's address and the Content-Security-Policy"
node scripts/check-relay-csp.mjs

step "Test: browser save queue"
"$ROOT_DIR/node_modules/.bin/tsx" scripts/savequeue-test.ts | tail -1

# What a new player of The Bird and The Bastard fetches before the first screen of play has a budget (its design, section 13).
step "Check: The Bird and The Bastard's first load (built in memory, about ten seconds)"
node packages/bird-and-bastard/scripts/size.mjs

if [ "$SUITES" -eq 0 ]; then
  echo
  echo "==> Typechecks passed (test suites skipped: --no-suites; GitHub Actions runs them)"
  exit 0
fi

# Every game's test suite, side by side: one at a time, they took 40 minutes of Vercel's 45-minute
# build on a slow two-core machine (2026-12-12), and the second core sat idle. CHECK_JOBS sets how
# many run at once (default: the machine's cores, at most 4). Each suite's output is held until it
# ends and printed whole if it fails; every suite runs even after one fails, and any failure fails
# the check. Fireline's suite, the longest by far, runs in parts (drive.ts --shard), so the parts
# share the cores with everything else.
CORES="$(nproc 2>/dev/null || echo 2)"
JOBS="${CHECK_JOBS:-$(( CORES < 4 ? CORES : 4 ))}"
[ "$JOBS" -ge 1 ] 2>/dev/null || JOBS=1
FIRE_PARTS=$(( JOBS < 2 ? 2 : JOBS ))
# Fireline's suite leaves its heaviest whole-battle sections out unless CHECK_DEEP is set
# (npm run check:deep, and the nightly CI run): 25 minutes was too long for every push and deploy.
# The House of Niccolò's likewise plays two whole games rather than four, and one difficulty.
FIRE_TIER="--fast"; HOUSE_TIER="--quick"
if [ -n "${CHECK_DEEP:-}" ]; then FIRE_TIER=""; HOUSE_TIER=""; fi

LOGS="$(mktemp -d)"
trap 'rm -rf "$LOGS"' EXIT
NAMES=(); CMDS=(); TAILS=()
job() { NAMES+=("$1"); TAILS+=("$2"); CMDS+=("$3"); }
# Longest first, so the short suites fill in round the long ones.
if [ "$FIRELINE" -eq 1 ]; then
  for k in $(seq 1 "$FIRE_PARTS"); do
    job "Test suite: fireline, part $k of $FIRE_PARTS" 3 \
      "npm run drive --workspace=packages/fireline --silent -- $FIRE_TIER --shard $k/$FIRE_PARTS"
  done
fi
# Eight minutes on GitHub's machine: started last, it ran on alone and took the whole past the job's half hour (2026-12-30).
job "Test suite: bird-and-bastard" 3 "npm run drive --workspace=packages/bird-and-bastard --silent"
job "Test suite: house-of-niccolo" 3 "npm run drive --workspace=packages/house-of-niccolo --silent -- $HOUSE_TIER"
job "Test suite: fireline War for the Planet" 3 "npm run drive:planet --workspace=packages/fireline --silent"
job "Test suite: fireline campaign (progression, the eight missions built and run)" 2 \
  "npm run campaign-check --workspace=packages/fireline --silent"
for game in thrash-margin tea-race niccolo steady-eddie wedding founders-ledger mahjong; do
  job "Test suite: $game" 3 "npm run drive --workspace=packages/$game --silent"
done
# The relay over real sockets on this machine, two Fireline battles played through it included.
job "Test suite: relay" 1 "npm run test --workspace=packages/relay --silent"

FAILED=(); declare -A PIDJOB=(); declare -A STARTED=()
finish() {
  local pid="$1" code="$2" i="${PIDJOB[$1]}"
  step "${NAMES[$i]} ($(( SECONDS - STARTED[$1] ))s)"
  if [ "$code" -eq 0 ]; then
    tail -n "${TAILS[$i]}" "$LOGS/$i.log"
  else
    # Whole, not its tail: a check fails where it runs, and the last 80 lines once hid what
    # 100 failures were (the nightly run of 2026-12-16).
    cat "$LOGS/$i.log"
    echo "FAILED (exit $code): ${NAMES[$i]}"
    FAILED+=("${NAMES[$i]}")
  fi
  unset "PIDJOB[$pid]"
}
reap() {
  local pid code=0
  wait -n -p pid || code=$?
  finish "$pid" "$code"
}
echo
echo "==> Running ${#NAMES[@]} test suites, $JOBS at a time"
for i in "${!NAMES[@]}"; do
  while [ "${#PIDJOB[@]}" -ge "$JOBS" ]; do reap; done
  bash -c "${CMDS[$i]}" > "$LOGS/$i.log" 2>&1 &
  PIDJOB[$!]="$i"; STARTED[$!]="$SECONDS"
done
while [ "${#PIDJOB[@]}" -gt 0 ]; do reap; done

if [ "${#FAILED[@]}" -gt 0 ]; then
  echo
  echo "==> ${#FAILED[@]} test suite(s) failed:"
  printf '  %s\n' "${FAILED[@]}"
  exit 1
fi

echo
if [ "$FIRELINE" -eq 1 ]; then echo "==> All checks passed"
else echo "==> All checks passed (Fireline's battle suite not run: --no-fireline)"; fi
