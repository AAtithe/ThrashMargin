# Steady Eddie — design

A UK-haulage fork of **The Tea Race**, itself after *Ocean Trader* (Clipper Games Ltd, 1988). Fourth
game on the portal, alongside Thrash Margin, Banco di Niccolò and The Tea Race, sharing one
deployment, one `users` table and one JWT session.

- **Package:** `packages/steady-eddie/`
- **Path:** `/steady-eddie/`
- **DB discriminator:** `games.game = 'steady_eddie'`
- **Ruleset:** `standard` (the only one). A continuous "free-haulage" mode — the equivalent of The
  Tea Race's own deferred "Voyage mode" — is designed in spirit here (§6) and deliberately not built.
- **Name:** an Eddie Stobart pun, chosen by the owner from a shortlist over the alternatives
  Stobarter, Eddie's Round and Trunking Eddie — and one that happens to name exactly the trait a
  haulage business needs.

---

## 1. What this is a fork of, and why a fork rather than a fresh build

The owner asked for a fourth game: UK haulage, a lorry instead of a boat, "following and copying
what we have built for the tea race." Two Explore passes over `packages/tea-race/` before any code
was written confirmed that reading was achievable almost to the letter — nearly the whole engine is
generic simulation logic (movement along a graph, a contract deck, a share-majority endgame, an
AI scoring loop) wearing cosmetic ocean vocabulary, not logic that is actually about the sea.

So this is **a fork-and-reskin of the complete, currently-shipped Tea Race package** — all nine of
its build sessions' worth of depth systems, not a re-derived vertical slice. Re-deriving them from
scratch would have meant re-discovering bugs The Tea Race already paid to find and fix: the
source-lock bug (a card that only *read* as naming a seller), the payout inversion (cheapest quay
earning the least), the softlock/deadlock pair in the share market, and the shipping exchange that
could only ever rise. Steady Eddie starts from those fixes rather than re-earning them.

One system could not be forked this way: `weather.ts`'s directional wind, derived from real
lon/lat geography (doldrums at the equator, a reversing monsoon, the Roaring Forties). That is real
nautical climatology with no UK-road equivalent, and forcing it onto a country-sized network would
have been decoration, not a mechanic. It was redesigned, not reskinned — see §3.

## 2. The mechanical inheritance (unchanged from The Tea Race)

Carried over structurally intact, because it is this engine's own economic core rather than
anything specific to a clipper trade:

- **Five face-up contracts, paid 4x/2x to the first two haulage runs home.** A card names a buyer
  depot and a good, never a source — load the good at any depot that stocks it. (This "no source
  lock" rule was a real bug in The Tea Race's first pass; Steady Eddie inherits the fix, not the bug.)
- **Ten shares, a declared majority plus a cash bar, a twelve-turn sabotage countdown.** The
  share-market termination proof (forced sales only ever move to a holder with at least as many
  shares, which is what bounds the game) carries over unchanged, including the hostile-bid escape
  hatch for a haulier who has fallen behind and the sell-back-at-half escape hatch for one who has
  spent below the cheapest lot on the board.
- **Standing costs**: driver wages and diesel, a bank loan against the fleet, contract deadlines and
  cargo that loses freshness the longer it's carried.
- **AI rivals** (three temperaments: racer, speculator, financier) and **hotseat** play, both
  ported as-is; a difficulty dial (gentle/steady/hard) that handicaps knowledge and discipline, never
  the dice.
- **Four named presets** replacing eleven independent toggles as the front door — The Tea Race's own
  fix for "nobody wants to reason about ten booleans before a game."

## 3. What was redesigned, not ported: road & weather

The Tea Race's wind is directional and geography-derived: the same leg gives opposite modifiers
depending which way you sail it, because a clipper's whole routing puzzle is the outbound and
homeward passages being different problems. A UK road has no prevailing wind and a lorry doesn't
sail closer to or further from one — there is no honest way to keep the directionality.

What replaces it, in `sim/weather.ts` and `RoadLeg.weatherRisk` (`legs.json`): each leg carries an
**authored** fog/snow/flood-proneness rating, 1-3, the same way The Tea Race already authored
piracy per leg rather than deriving it from latitude. A season (spring/summer/autumn/winter, same
six-round cadence) multiplies that rating into worse odds — winter is worst, summer mildest — but a
leg with no authored risk is always clear, in every season. Route planning still differs by season
(a fog-prone Pennine crossing costs more in winter, so `planFastestRoute` will route around it), but
the directional "the way home differs from the way out" richness is gone along with the wind that
produced it. That loss was accepted deliberately rather than faked.

Piracy became **theft**, mechanically almost untouched: an authored per-leg rating, a tracker fitting
(was: guns) that halves the encounter chance and turns most seizures into a paid recovery (was:
ransom) rather than a total loss, and insurance priced off the cargo aboard and the route's own
theft rating. "Ransom" became "recovery" throughout — a tracked lorry gets found and returned for a
fee, which is the real-world equivalent of a boarded ship being bought off.

## 4. The world

14 depots (a deliberate fraction of The Tea Race's 26 ports — a UK-only map should read as small,
not as the same map redrawn smaller), real WGS84 lon/lat, spanning London/Ashford in the south-east
to Glasgow in the north: London (home depot), Ashford (Tesco RDC — the owner's own example),
Southampton, Bristol, Birmingham, Nottingham, Sheffield, Stoke-on-Trent, Manchester, Warrington
(IKEA — the owner's other example), Liverpool, Leeds, Newcastle, Glasgow.

12 goods (was 19): tomatoes, flat-pack furniture, steel coil, Scotch whisky, ceramics, chocolate,
cars & parts, textiles, fresh fish, ale, cheese, frozen food. 21 road legs (was 49) along the real
motorway skeleton — M1/M6/M62/M25/M4/A1 — scaled roughly one drive point per twelve real road miles
so a 2d6 roll still covers a short hop in one turn and a long haul in two or three, the pacing The
Tea Race tunes its own sail points to.

Two buyer contracts headline the set at the owner's explicit request: **tomatoes to Tesco's RDC at
Ashford**, and **flat-pack to IKEA at Warrington**. A handful of other real, well-known UK plants
(Nissan Sunderland, JLR Solihull, Amazon Darlington, Cadbury Bournville) appear as buyer flavour the
same way The Tea Race names real historical ports — scenery, not branding, and easy to swap for
invented names if that turns out to read wrong in play.

Vehicle classes replace ship classes, 2/2/3 load-bed slots (was 3/4/3) — a smaller spread for a
smaller map: the **7.5-tonner** (default, baseline), the **18-tonne rigid** (no roomier, a point
faster for a real premium), the **44-tonne artic** (a third slot over either, and markedly the
slowest and dearest for it). No class is cheaper AND roomier AND faster than another — the same
dominance property The Tea Race's harness checks, verified fresh against the new numbers.

The haulage exchange replaces the shipping exchange: three invented rival firms (Home Counties
Freight, Crossways Carriers, Northbound Haulage — avoiding any real competitor's name) mapped to
three UK region groups, same mean-reverting price mechanic.

## 5. The map

A GB-only chart (`scripts/build_chart.py`, adapted from The Tea Race's own), Natural Earth 110m
land cropped to a bounding box (lon -6.5..2.2, lat 49.8..59.0) rather than clipped only on latitude
the way a world chart is — a country box needs both axes cropped, and needs proper polygon clipping
(Sutherland-Hodgman) rather than the world chart's vertex-clamping: clamping a foreign landmass's
far-flung vertices to the box, as a first pass here did before it was caught by inspecting the
output, drags most of continental Europe onto the box edges and fills it in as false land. A world
chart never hits this because the one landmass that straddles its single clipped edge (Greenland)
has nothing on the far side of that edge to distort.

The antimeridian-wrap machinery The Tea Race's `geography.ts` needs for four Pacific-crossing legs
(`wrapDx`/`unwrapRun`/`wrapPanX`, and drawing the whole chart three times side by side) is dropped
outright, not ported — no leg on a country-sized map comes anywhere near half the sheet wide, so
plain straight lines and simple pan-clamping are correct. The map's own portrait aspect (900×1100
viewBox, was 1600×900) matches Britain's shape rather than reusing a wide world-chart box.

## 6. Things deliberately not built

- **Free-haulage mode** — a continuous simulation (real days instead of dice, prices moving on their
  own clock, standing costs running independent of turn structure) is the Steady Eddie equivalent of
  The Tea Race's own deferred "Voyage mode." Designed in spirit by inheritance, not built here.
- **Port agents** — The Tea Race's own still-open roadmap item; inherited as open, not started.
- Any further named preset beyond the four ported ones.

## 7. Verification

`scripts/drive.ts`, adapted from The Tea Race's own two-part harness (targeted `processAction`
assertions, then seeded AI-vs-AI simulations with invariant checks and a determinism replay), rather
than written from scratch — same reasoning as the fork itself: a fresh harness would re-discover
regression classes the original only found by accident. Bakes in from day one, rather than waiting
to rediscover them: the no-source-lock check, the payout-direction check (cheapest depot must net
strictly more), the no-two-in-a-row deck-fairness check, and the vehicle-class dominance check.

`npx tsc --noEmit -p tsconfig.json` is clean throughout this fork's build. `tsx` transpiles without
type-checking, so — per The Tea Race's own hard-won lesson — no drive-harness measurement should be
trusted mid-refactor without a clean `tsc` pass alongside it.

## 7a. Onboarding — the guided run, and two things the fork carried over broken

Added together, late: a how-to-play page (`pages/Tutorial.tsx`, at `/how-to-play`, every number
read from `sim/rules.ts` so it cannot drift) and a guided run
(`components/GuidedTour.tsx`), forked from The Tea Race's alongside everything else. The run
spotlights one real control at a time, waits for the game state to say the player used it, and
drives the whole loop on the player's own live game — roll, take the commission, route to a depot
that stocks the good, set off, drive, load, fill the bay, run it home, land it, buy a share.

Three differences from the parent game's version, none cosmetic:

- **The sourcing leg is unconditional here.** London, the home depot, supplies nothing at all, so
  unlike The Tea Race there is no version of this game where the first load is bought where she is
  parked. The plan is still computed rather than scripted, but the step list does not branch.
- **Strikes and embargoes silently disable buttons**, so the plan filters both out before it
  recommends a depot or a good.
- **One price, not two.** No second ruleset, so `priceAt` is read directly.

Driving it in a browser found two defects this fork inherited and nobody had noticed, both of them
the fork's own fingerprints:

- **The depot ledger rendered empty in every game since the fork.** `DepotLedger.tsx` still carried
  The Tea Race's *ocean* region list — `north_america`, `indian_ocean`, `far_east` and the rest —
  and grouped depots by matching against it. No UK depot carries any of those names, so every depot
  was filtered out and "What the depots trade", the board's standing reference on what is bought
  and sold where, was blank. Reskinned to the eight regions the content actually uses, south to
  north, and the grouping now appends any region the content has that the file has not been told
  about, so the same gap cannot silently swallow a depot again.
- **The lobby taught a rule this game does not have.** Its blurb said each commission names "the
  depot that sells it and the depot that wants it". It names only the buyer — the no-source-lock
  rule is the fork's inherited *fix*, and the front door was describing the bug. Rewritten, and
  driven off `FACE_UP_CONTRACTS` and `PAYOUT_MULTIPLIERS` rather than prose numbers.

It also inherits the parent game's own hardest-won finding, which applies identically here: a
vehicle arrives at the *end* of a turn, and every depot control is dead until the next day's roll,
so the step after an arrival must point at the roll first or it points at a disabled button. See
§8 of `tea-race-design.md`, Session 12.

Verified by driving all fourteen steps in a real browser across several seeds with no console or
page errors, plus `npm run drive:se` at 361,127 checks and a clean typecheck.

## 8. Portal integration

Same recipe as The Tea Race's own §"portal integration" note: `packages/steady-eddie/` mirroring the
sibling packages, a self-contained `api/_lib/{db,auth,cors}.ts` (duplicated on purpose — Vercel's
file tracing drops cross-package imports at runtime), a root `api/steady-eddie/game/[[...id]].ts`
shim, a `vercel.json` rewrite, a landing-page card, and a link in every other game's `PortalNav`.

One prerequisite this fork needed that earlier ones didn't: root `api/` was at 11 functions against
the Vercel Hobby plan's 12-function ceiling, and a fourth game's own list/item pair would have hit
13. Fixed by collapsing each existing game's separate `index.ts` + `[id].ts` pair into one optional
catch-all `[[...id]].ts` function apiece (thrash-margin, niccolo, tea-race first, verified, then
steady-eddie built the same way from day one) — 11 → 8 → 9 functions, with headroom for a fifth game
before this needs revisiting.

## 9. Attribution

After *Ocean Trader* (Clipper Games Ltd, 1988), by way of **The Tea Race** — see
`tea-race-design.md` for that game's own design history, which this one inherits rather than
repeats.

## Accounts — no guest path

**A signed-in account is required to play. There is no guest route and none is to be added back** —
one existed and was deliberately removed. The lobby's `if (!user)` check is *presentational* (it
reads `tm_user` from localStorage and can be satisfied from the browser console); the real boundary is
`getUser(req)` in the API's `_lib/auth.ts`, which verifies a Bearer JWT against `JWT_SECRET` and 401s
without one. Do not weaken either half for local development — set `tm_user` in the console instead.

See `CLAUDE.md` at the repo root, and §4a of `tea-race-design.md` for the full reasoning.

## Build log: online play (2026-12-12)

Steady Eddie can be played online between accounts (see `multiplayer-scope.md`, §9 step 3), forked
from The Tea Race's online play like the rest of the engine; keep the two in step. The rules a match
runs are `src/sim/online.ts`: hot seat with the server deciding whose turn it is, the handover card
taken inside the move, and a strict shape check on every action. Server: `api/game/match.ts`.
Browser: `hooks/useGameMatch.ts`, `pages/Match.tsx`, `components/OnlineMatches.tsx`, and `GameScreen`
told which haulier is this browser's. No rule changed. `scripts/drive.ts` gains `testOnline`. The
lobby's counters now name their buttons for screen readers ("Fewer computer rivals").

Turn limits, the computer taking a seat and turn reminders (`multiplayer-scope.md`, §9 step 4):
`retireOnline(state, seat)` makes a seat's haulier a computer one, logs it, and if it was that seat's
turn plays the turn out with the game's own AI and ends it; `turnOfOnline` names the seat waited on.
Both pure, tested by `testRetire` in `scripts/drive.ts`. The game screen shows the shared `MatchBar`.

## Build log: time on the board (2026-11-08)

Owner's brief: make the game feel less like clicking away, with small animations. Everything is in
the presentation layer (`motion-and-time-plan.md`); `sim/` is untouched and the reducer still
resolves and saves every action at once. Pace follows the portal-wide `Motion: full / quick / off`
toggle; at `off` the screen is exactly as before.

- **Dice.** After your roll the dice tumble in the turn bar for about half a second
  (`DiceTray`), and the fleet panel and the chart hold the pre-roll board until they land. Then the
  lorries already on the road drive on.
- **Lorries drive.** `MapView`'s markers glide from their old position to the new one through every
  depot passed (read off the old course, or from a standing start the course the orders panel would
  have given), instead of jumping.
- **Computer turns replayed.** END_TURN still plays every computer haulier inside the reducer.
  `hooks/aiReplay.ts` re-runs that same pure reducer after the fact with `runAiTurn`'s `observe` hook
  to recover the board between steps, and checks the result is byte-identical to the saved state;
  if it ever is not, there is simply no replay. The chart, the table, the log and the event cards
  then step through each haulier's turn (whose turn with tumbling dice, roll, each drive, delivery
  and a folded run of desk work), with a strip over the chart and a Skip button. Any click or key
  skips; the Roll button is never held back. About 5 to 6 s at full, 2 s at quick (since shortened,
  below).
- **Money.** Cash and share counts count up (header, table, counting house); your own purchases and
  deliveries float `+£`/`−£` over your cash, and anyone's delivery floats its payout over the depot.
- **Entrances.** Event cards and log lines rise in; the orders panel re-enters when you pick another
  vehicle or she parks up (without remounting, so its own settings survive).

### Replay timing, shortened (2026-11-08, later)

At 5 to 8 s a round (a 3-rival first round was 16 steps, ~7.7 s) the replay risked making the game
feel slower rather than more alive. Two changes, both in `hooks/aiReplay.ts`, nothing in `sim/`:

- **Fewer steps.** Desk work (loading, fittings, loans, shares) no longer gets a beat of its own: it
  rides with the same haulier's next drive or delivery ("Loaded tea. Set off for Leeds."), or with
  the beat before it at the end of their turn. The opening beat, the roll, each drive and each
  delivery stay separate. A 3-rival round averages 9.3 steps, down from 10.8 (round one 10, from 16).
- **A budget per round.** `frameMs` gives each beat its most (opening 360, roll 440, drive 500,
  delivery 640 ms); `replayHolds` squeezes a busy round evenly toward `REPLAY_TARGET_MS` (2.8 s), no
  beat below its floor (240 to 380 ms, a delivery always outlasting a drive), and caps any round at
  `REPLAY_CAP_MS` (3.8 s) by cutting every beat proportionally.

Measured over 60 seeds x 40 rounds with the AI playing the human seat, full pace: 3 rivals, mean 5.5 s
→ 2.9 s, p90 7.7 → 3.4 s, worst 12.6 → 3.8 s; 2 rivals 4.0 → 2.5 s. In the browser, 8 rounds of a
fresh 3-rival game took 3.9 to 8.2 s each before and 2.7 to 3.0 s after; quick pace about 1.0 to 1.5 s.
With 4 or 5 rivals most rounds hit the cap and the shortest beat falls to ~140 to 200 ms; readable,
but it is the place to look if a big table feels rushed.

**Hot seat.** With rivals seated between two humans, the handover card used to appear at once over
the replay: the replay ran invisibly behind it and the press that dismissed the card also skipped
it. The card now waits for the replay to finish (or be skipped), and the turn bar names the rival
being replayed rather than the next human. The guided run likewise steps aside (hidden, not
unmounted, so it keeps its place) while a replay plays, instead of dimming it under its scrim.
