# Fireline: larger skirmish maps and deeper production chains

Status: production chains phases C1 to C3 built 2026-12-18, with a first commander plan and screen (see the build log at the end). Hemisphere is still a proposal. Two independent workstreams, each behind its
own setting, each able to ship without the other.

---

## 1. Where we are today

Map sizes (`MAP_SIZE_TILES`, `rules.ts`), width and height in tiles for two, three and four sides:

| Size | 2 sides | 3 sides | 4 sides |
|---|---|---|---|
| Standard | 64 | 80 | 96 |
| Large | 96 | 112 | 128 |
| Huge | 128 | 144 | 160 |
| Vast | 256 | 288 | 320 |
| Continental | 384 | 416 | 448 |

`MAP_TILES_MAX` is 448, so Continental with four sides is the ceiling. The Expanse doubles the width of
the three smaller sizes only, because vast and Continental already sit at that ceiling.

The economy already runs to six goods when every toggle is on: credits (ore through a Refinery), power,
fuel (Fuel Well), alloys (Foundry: credits and fuel), food (Farm) and munitions (Munitions Works: alloys
and fuel). On top sit crews, army upkeep, seasons and spoilage, supply lines and trade convoys. So the
chain is two steps deep at most: ore to credits to alloys to munitions. Nothing combines two
independently sourced raw materials, and nothing turns food into anything.

---

## 2. Larger maps: a sixth size, Hemisphere

### What actually limits the size

The 448 ceiling is not arbitrary. Each of these grows with the map's area, and Hemisphere has to stay
inside every one of them:

1. The 512 KB save limit (`shared/portal/server/saves.ts`). Continental already keeps the ground as the
   seed (`pack.ts`), so tiles cost almost nothing. Units and structures are the cost: the Grand War
   build log measured a four-sided Continental save at about 200 KB after ten minutes, 83 KB of it
   units. A larger map invites larger armies, so the risk is the army, not the ground.
2. Tick time. Per-tile passes (fog every 10 ticks, ore spreading back every 300) scale with area. The
   Grand War target is a p99 tick under 40 ms at 700 units, measured at 30 ms on Continental.
3. Route finding. `pathExpandLimitFor` lets one search expand 60% of the map. At 640 by 640 that is
   about 245,000 tiles per search, which is too many. Long routes already go over regions first
   (`regions.ts`), so the cap should become a fixed ceiling and the regions should carry the long walks.
4. The browser. Ground is painted in chunks within a 96 MB budget (`terrainStore.ts`), so that scales.
   Fog and the minimap are whole-map textures and do not.
5. The computer commanders. Scouting, expansion and attack radii were tuned up to Continental
   (`aiScale.ts`). On a bigger map the failure is a commander that never finds its enemy.

### Proposal

Add `'hemisphere'` to `MAP_SIZES` at 512, 544 and 576 tiles (two, three and four sides): about 1.65
times Continental's ground with four sides, rather than jumping straight to 640. Raise `MAP_TILES_MAX`
to 576 and no further until the measurements below say otherwise.

Build it in four steps, each with its own pass mark:

| Step | Work | Pass mark |
|---|---|---|
| H0 Measure | Run `save-size.ts`, `perf-crowd.ts` and `perf-render.cjs` on a four-sided 576 map generated from Continental's rules | Numbers recorded in this doc before any code changes |
| H1 Engine | New size in `rules.ts`, generators accept it (`maps.ts`), `pathExpandLimitFor` capped, fog stepped by region on packed maps, ore field limits for the size | `drive-continental.ts` gains a Hemisphere section; every pinned hash in `drive-size.ts` unchanged |
| H2 Commanders | `aiScale.ts` radii and scouting for the size; a ceiling on army size per side tied to upkeep, so the save cannot outgrow 512 KB | Four-sided save under 400 KB at 90 minutes in `grand-ladder.ts`; p99 tick under 40 ms at 700 units |
| H3 Screen | Fog and minimap textures downsampled above Continental; lobby blurb; Grand War "epic" can choose it | `terrain-check.cjs`, `check:ui` and a manual 30-minute desktop game |

Hemisphere is offered on desktop only, as Continental effectively is now. Standard to Continental stay
byte-identical: nothing in this workstream may move a hash for an existing size.

A cheaper alternative if H0 says the square is too expensive: a Theatre shape, 2:1 wide (for example
896 by 448). `GameState` already carries `mapW` and `mapH` separately, so the state allows it, but every
generator assumes a square and the symmetric brushes would need rework. It is a bigger job than it
looks, which is why it is the fallback, not the plan.

---

## 3. Deeper production chains: `setup.chains`

### The principle

More steps alone do not make a better economy. A chain earns its place only if it creates a decision:
where to build, what to protect, what to give up when one input runs short. Every good below either
needs land the enemy can contest, combines two inputs from different places, or offers a slower
fallback that is a real trade-off.

### The new goods and structures

| Structure | Takes | Makes | The decision it creates |
|---|---|---|---|
| Rubber Plantation | Grass or forest tiles inside your territory; slower in the lean season | Rubber | Land: it competes with Farms for the same ground and is raided like one |
| Synthetic Rubber Plant | Fuel | Rubber, at about a third of the plantation's rate per crew | The fallback: a side short of land pays in fuel instead, which upkeep also wants |
| Field Kitchen | 4 food and 1 fuel | 6 rations | Efficiency against fragility: rations stretch food by half again, but lose the Kitchen and the army goes back to raw food, one for one |
| Assembly Plant | Alloys and rubber | Parts | The join point: the first structure that needs two raw chains working at once |

(The Factory already exists and trains vehicles, so the new parts building is the Assembly Plant.)

The full chain with the setting on:

```
ore ──Refinery──> credits ─┐
ore ──Fuel Well─> fuel ────┼─Foundry──> alloys ─┬─Munitions Works──> munitions
                           │                    └─Assembly Plant─┐
land ─Plantation─> rubber ─┼────────────────────────────────────>├─> parts
fuel ─Synthetic Plant─> rubber (slow)                            │
land ─Farm──────> food ────Kitchen (with fuel)──> rations        │
```

### What uses the new goods

- Soldiers are trained and fed with rations instead of food. Quarters still eat raw food, so food has
  two calls on it and the Kitchen decides the split.
- Vehicles and aircraft are paid partly in parts (tyres, tracks, seals), taken from the alloy share so
  their total price stays the same. Ships pay a smaller share.
- Repairing a vehicle at a Repair Bay costs parts in proportion to the damage. This is the change that
  makes rubber matter in a long war rather than only at build time.
- Upkeep (when on): armed vehicles burn a part every few minutes as well as fuel.

### How it fits the existing code

- A new `chains.ts` in `src/sim/`, like `industry.ts` and `production.ts`: pure, no clock, no dice,
  cycles on the tick count offset by building id.
- `chainsOn(s)` requires `productionOn(s)`. Off, every reader returns exactly what it does today, so
  every existing replay and every `IDENTITY` hash is unchanged. Every preset states `chains: false`
  explicitly (invariant 3).
- New player fields `rubber`, `rations`, `parts`, absent when off, so old saves load untouched.
- Crews go in `CREW` and `CREW_ORDER`; the Plantation, Kitchen and Assembly Plant go in `PRODUCERS`
  (`supply.ts`), so a cut-off one needs a Supply Truck like a cut-off Refinery.
- Era tree: `rubber`, `rations` and `parts` join the production mods, read through `eraMul`, so
  `setup.eras` can add a path such as mechanised logistics.
- Grand War trade convoys can carry rubber and parts, which gives a side short of land a diplomatic
  answer, not only a military one.

### The computer commander

This is where the work is. The commander's failure mode in every past economy round has been
starving: it builds the army before the chain that feeds it. `aiEconomy.ts` needs a chain planner that
works backwards from the army it wants (parts needed per minute, therefore rubber and alloys, therefore
plantations and foundries), and `aiSites.ts` needs to value plantation ground. Measured with
`ladder:fire` over 150 seeds per difficulty, with and without the setting.

### The screen

Nine goods will not fit in the current resource bar on a phone. Show the four the side is using most,
with the rest behind a tap; add an Economy panel that shows each good's rate in and out per minute and
which structure is short of what. A chain the player cannot read is a chain that feels like bad luck.

### Build order

| Phase | Work | Pass mark |
|---|---|---|
| C1 | Rubber, the Plantation and the Synthetic Plant; rubber stock and store | `drive-chains.ts`: production, store limits, crews, a cut-off plantation, refusals returning the same object |
| C2 | Kitchen and rations; soldiers switch from food to rations | Upkeep and seasons sections rerun with chains on; off-hash unchanged |
| C3 | Assembly Plant, parts, part-paid prices and parts for repairs | Price totals equal with and without chains for every unit kind |
| C4 | Commander's chain planner | `ladder:fire -- --chains`: no difficulty starves in more than 5% of games; win rates monotonic across difficulties |
| C5 | Economy panel, resource bar, tour step, lobby toggle | `check:ui`, `check:loading`, `npm run tours -- fireline` |

---

## 4. Order of work

Chains first. It is self-contained, it adds play to every map size including the ones most people
use, and it does not need the H0 measurements. Hemisphere is the bigger engineering risk and should
start with H0 only, so the decision to go beyond 448 tiles is made on numbers rather than on hope.

---

## Build log

### 2026-12-18: C1 to C3, a first commander plan, the screen

Built behind `setup.chains`, which needs advanced production and is off in every preset (DEFAULT,
LEGACY and the three Grand War presets state `chains: false`).

- `src/sim/chains.ts`: `chainsOn`, the three stores, `startChains`, `chainsStep` and `chainWorking`
  (the screen's working light). Pure: no clock, no dice; structures run on the tick count offset by id.
- Four structures in `rules.ts`, appended last to the build list and the crew order so no older
  battle's menu or crews move. Numbers: Plantation 500 credits, one rubber every 30 ticks (20 a
  minute), following the Farms' season and food techs, no power; Synthetic Rubber Plant 900, one rubber
  from 3 fuel every 30 ticks; Field Kitchen 600, 4 food and 1 fuel into 6 rations every 60 ticks;
  Assembly Plant 1,100, 4 alloys and 3 rubber into 6 parts every 60 ticks. Opening stock: 30 rubber,
  no rations, 60 parts.
- Prices (`industry.ts goodsPart`): 10% of a vehicle's, ship's or aircraft's price in parts at 10
  credits each, out of its 30% alloy share. The whole price is unchanged; the harness checks every kind.
- Upkeep (`upkeep.ts`): soldiers eat rations first, then food, one for one. Changed from the proposal's
  "two rations per food, half value without": raw food still feeds as before, so losing the Kitchen
  costs efficiency, never the army. Training still costs food.
- Saves: rubber, rations and parts on the player and parts on a queue item are kept only with chains
  on, as whole numbers of at least nought (`migrateIndustry`).
- Commander (`aiEconomy.ts chainsPlanFor`, placed in `ai.ts` after the Refineries): a Plantation, an
  Assembly Plant, a Synthetic Plant from minute 10 if two Plantations do not stand, a second Plantation,
  a second Assembly Plant from minute 15, a Kitchen once eight soldiers eat. First placed straight after
  the Foundry: the 1,600 credits of chain then went in ahead of the second Refinery, and on seed
  `chain-c` both sides stalled on infantry for 40 minutes with no vehicle built (32 without chains).
  After the Refineries the same seed builds 31.
- Screen: stock gauges for rubber, rations and parts, parts on the build card and in the "Need more"
  notes, a lobby field under Advanced production, a How to Play entry, art for the four structures.
- Harness: `scripts/drive-chains.ts` inside `npm run drive` (setup and presets, each producer, power
  and crews, store limits, upkeep with and without chains, prices for every kind, refusal returning the
  same state, refunds, saves and junk saves, four whole computer battles, byte-identical replay through
  a save, and `chains: false` playing exactly as a setup without the flag). `ladder:fire` takes `--chains`.

Verified: `npm run drive` in four shards passes everything except "Larger maps: maps at large and
huge", whose 100 Expanse failures ("96 tiles square", "symmetric") fail identically on the commit before
this work, so they predate it. `drive:planet`, `campaign:fire` and `check:ui fireline` pass. Older
checks that pin positions at the end of the build menu, the setup's field order and the pinned replay
hashes were updated as earlier toggles did: the four structures close the menu, `chains` follows
`seasons`, and `chains: false` is left out of the pre-round-6 hashes.

Not built yet, in order:

1. Era-tree mods for rubber, rations and parts.
2. The economy panel and a compact resource bar for phones (C5), and a tour step.

### 2026-12-19: the ladder, with and without chains

`npm run ladder:fire -- --map random --industry --supply --territory --production [--chains]`, the
standard card, 150 seeds a match, 1,650 battles each. The first chains run gave results identical to
the baseline battle for battle: `--chains` was never passed to the ladder's worker processes, the same
mistake the file records for `--high-tiers` and `--air-command`. Fixed, and rerun.

| Measure | Without chains | With chains |
|---|---|---|
| Hard beats Normal, both seats | 85.7% (82-90) | 85.7% (82-90) |
| Normal beats Easy, both seats | 96.7% (95-99) | 97.0% (95-99) |
| Normal mirror, side 0 / side 1 / unfinished | 76 / 72 / 2 | 73 / 75 / 2 |
| Hard v Normal, median minutes | 23.1 | 20.9 |
| Normal v Easy, median minutes | 17.9 | 16.0 |
| Unfinished, the four new-against-new matches | 4 of 600 | 2 of 600 |

Read: the difficulty ladder and the seat balance are unchanged within the noise, and battles between
current commanders run no longer. The chain does not cripple the commander that knows it.

Against the frozen previous commander (`prev`, which predates chains and never builds an Assembly
Plant), unfinished battles rise sharply: New Normal against Prev Normal 92 to 153 of 300, New Hard
against Prev Normal 64 to 84 of 150. A side that never builds the chain spends its opening 60 parts and
then cannot buy a vehicle; it does not lose quickly, it turtles behind infantry and turrets and the
battle runs to the cap. That is the case to watch with human players: someone who ignores the chain
can stall a battle rather than lose it. Candidates if play shows it: a clearer prompt when parts run
out, or credits-only vehicles at a premium so the chain is an advantage rather than a gate.

### 2026-12-19: the out-of-parts warning

The ladder showed that a side which never builds the chain stalls rather than loses. First answer: tell
the player. Below `PARTS_LOW` (10, about one vehicle) `partsAdvice` (`chains.ts`) names the first missing
link of the chain, in this order: no Foundry; no Assembly Plant; the plant without its crew (build
Quarters); no rubber source; rubber too slow; no alloys; the plant simply not keeping up (build a second).
`partsWarnStep` says it once in the message log as bad news, side 0 only, checked every second; it says
"Parts are coming in again" once parts reach twice the warning level, so it never flickers. The flag
(`partsShort`) is kept in saves only with chains on. The Industry gauge shows "out of parts" while short,
and the build card's "Need more parts" note carries the same advice as visible text, since a phone shows
no tooltip. Tested in `drive-chains.ts` ("the out-of-parts warning", 11 checks). The fallback price
(vehicles for credits alone at a premium) waits on play showing the warning is not enough.

### 2026-12-19: repairs paid in parts

With chains on, the three places that mend vehicles charge parts as they mend: the Repair Bay (on top of
its credits), the Repair Truck and the Armour Works (both free before). A full repair costs
`REPAIR_PARTS_SHARE` (half) of the vehicle's parts price: four parts for a Battle Tank. Parts are whole
numbers in a save, so `payRepairParts` (`chains.ts`) builds the fraction up in `PlayerState.repairWear`
(thousandths of a part) and takes a whole part each time it fills; saves and replays stay exact. With no
part in store nothing mends, and the Repair Bay then takes no credits either. Kinds paid in credits
alone (the Ore Hauler and the trucks) mend free. Ships at the Naval Yard and Dry Dock, damage control at
sea, Field workshops and elite self-repair stay free: passive, and slow. Tested in `drive-chains.ts`
("repairs paid in parts", 13 checks); `drive-armour`, `drive-engineering` and `drive-size` (the pinned
replay hashes) pass unchanged, so battles without chains are untouched. Not re-laddered: repairs are a
small share of parts spent, but the next ladder run should include it.

### 2026-12-19: chain structures on supply lines

The four chain structures join `PRODUCERS` (`supply.ts`), so with supply lines they deliver only within
reach of a linked yard or Depot, as Refineries, Fuel Wells and Foundries do. They follow the two
existing patterns. The Rubber Plantation, which draws from the land, is the Fuel Well: cut off, it taps
into its own store up to `PLANTATION_HOLD` (40) and then stops; linked again, the rubber flows home at
the supply rate; lost, it is lost; and the Supply Truck fetches it (`TRUCK_RUBBER`, 40 a load, valued at
10 credits a rubber when the truck chooses where to go). The Synthetic Rubber Plant, Field Kitchen and
Assembly Plant, which work on the side's stores, are the Foundry: cut off, they stop. The map shows the
CUT badge (with the rubber held), the structure's panel says what is wrong, the build preview shows the
supply reach, and the out-of-parts warning now names a cut-off Assembly Plant ("build a Depot") and
rubber stranded at a cut-off Plantation ("build a Depot to link it, or send a Supply Truck"). The
commander already places producers inside its supply (`ai.ts`) and sends a truck for stranded goods, so
it needed no change beyond valuing rubber. The truck's load gains an optional `rubber`, set only when it
carries some, so a production battle without chains saves exactly as before. Tested in `drive-chains.ts`
("supply lines", 20 checks; 97 in the file); `drive-production`, `drive-industry`, `drive-territory`,
`drive-upkeep` and `drive-size` (pinned hashes) pass unchanged.

### 2026-12-19: the ladder again, with repairs in parts and supply lines

The same card as before (`--map random --industry --supply --territory --production --chains`, 150 seeds
a match, 1,650 battles), after repairs began to cost parts and the chain structures joined supply lines.
The battles differ from the first chains run, so the new rules were in play.

| Measure | Without chains | Chains (18 Dec) | Chains with repairs and supply |
|---|---|---|---|
| Hard beats Normal, both seats | 85.7% (82-90) | 85.7% (82-90) | 86.7% (83-91) |
| Normal beats Easy, both seats | 96.7% (95-99) | 97.0% (95-99) | 97.3% (96-99) |
| Normal mirror, side 0 / side 1 / unfinished | 76 / 72 / 2 | 73 / 75 / 2 | 75 / 74 / 1 |
| Hard v Normal, median minutes | 23.1 | 20.9 | 21.3 |
| Normal v Easy, median minutes | 17.9 | 16.0 | 15.5 |
| Unfinished, the four new-against-new matches | 4 of 600 | 2 of 600 | 3 of 600 |
| New Normal v Prev Normal, unfinished | 92 of 300 | 153 of 300 | 150 of 300 |

Read: no measurable change from either addition. The difficulty ladder, the seat balance and the
battle lengths are where the first chains run left them, all within the noise. Repairs are a small
share of the parts a side spends, and the commander already keeps its producers inside its supply, so
neither rule bites it. The stall against a commander that never builds the chain is unchanged too; the
out-of-parts warning is the answer to that for players, and the ladder cannot measure a warning.

### 2026-12-19: Grand War trade carries rubber, rations and parts

In a Grand War with production chains, any trade route may carry a cargo: rubber, rations or parts. A
trip with cargo pays its owner half its credits (`CARGO_CREDIT_SHARE`) and one of the good for every
`CARGO_TILES` of the route (rubber 6, rations 5, parts 12), as a home route already pays food by length;
the partner's share and the food are unchanged; goods stop at the store's cap, and a store already over
it is never cut. So a power short of land for Plantations, or without an Assembly Plant, can sign a
trade pact and import what its chain lacks: the diplomatic answer the proposal asked for. The cargo is
an action (`cargo`, refused with the same state without chains, for no route, a junk good or the cargo
already set), kept in saves only with chains on.

The commander (`aiGrand.ts grandCargoPlan`, once a minute): its route with the biggest load carries
parts while parts are under three times `PARTS_LOW`, else rubber while no supplied Plantation or
Synthetic Plant feeds it and rubber is under four Assembly cycles; every route goes back to credits
once nothing is short. One route carries cargo at a time.

The Trade tab shows each trip's value with its goods and a "Carries" picker under each route, on its
own line so the table keeps its width on a phone (checked at 375 and 1000 pixels, light and dark).
Grand War presets still state `chains: false`, so every Grand War plays as before unless the player
opts in: the Grand War setup has a "Production chains" switch (off by default, marked as not yet
balanced for a Grand War) that adds `chains: true` to the chosen preset. Without it the feature could
not be reached at all.

A first look, two Frontier wars per setting at Normal, played by the computer (not a ladder):

| Seed | Chains | Winner, minute | Fighting vehicles built | Convoy trips | Chain built | Cargo used |
|---|---|---|---|---|---|---|
| g1 | off | side 0, 28 | 149 | 14 | | |
| g1 | on | side 1, 27 | 101 | 21 | 3 Assembly Plants, 5 rubber sources | side 2: parts |
| g2 | off | side 1, 89 | 563 | 197 | | |
| g2 | on | side 1, 90 | 344 | 270 | 2 Assembly Plants, 6 rubber sources | all three: parts |

Every power builds the chain and the commanders do trade for parts. But the wars build about 35% fewer
vehicles with chains on, where the skirmish ladder showed no such drop; most powers ended with parts to
spare, so the cost is more likely credits spent on the chain's structures across several cities than
parts themselves. Two seeds is an anecdote: `scripts/grand-ladder.ts` needs a chains option and a run
before the switch loses its warning. Tested in
`drive-grand.ts` ("G3: cargo with production chains"); the trade tests beside it pass unchanged.

### 2026-12-20: the Grand War ladder with chains

`scripts/grand-ladder.ts` (Frontier, Normal, 150 wars, cap 100 minutes) with and without `--chains`, the
same 150 seeds each way. The ladder gained `--chains`, a count of fighting vehicles built, and wars saved
as they end with `--resume` (the first attempt was lost to a restart at 70 wars of each).

| Measure | Without chains | With chains |
|---|---|---|
| Side 0 (the player's seat) won | 29% | 28% |
| Won by seat, of wars with a real winner (0 / 1 / 2) | 25% / 40% / 35% | 22% / 42% / 35% |
| Ended by dominion / time / conquest / side 0 eliminated | 37 / 36 / 6 / 21% | 39 / 42 / 5 / 13% |
| Length, median (quartiles) | 58 min (37 to 90) | 70 min (38 to 90) |
| Fighting vehicles built a war, median (quartiles) | 319 (204 to 454) | 221 (139 to 365) |
| Treaties, wars declared, cities founded, trade trips | 5.5, 1.3, 4.4, 100 | 6.0, 1.6, 4.5, 109 |

Paired by seed: 111 of the 150 wars built fewer vehicles with chains (74%, ±7); the median war built
24% fewer (quartiles 48% fewer to none), and built them 24% more slowly a minute (5.6 to 4.3). 68 wars
ran longer and 46 shorter. In 42 wars a route was carrying cargo at the end.

Read: production chains make a Grand War a slower, thinner war, not an unfair one. The seats' shares and
side 0's win rate are unchanged within the noise; armies are about a quarter smaller, fewer wars end with
side 0 wiped out, and more run to the time limit. The skirmish ladder showed no such drop, so the cost is
the Grand War's: several cities each wanting a share of the chain's structures and crews. Whether that
is a problem is a design call. If armies should match, the levers are cheaper chain structures in a
Grand War or one Assembly Plant serving every city; if a slower economic war is the point, the switch's
note should say so in place of "not yet balanced".

### 2026-12-20: cheaper chain structures, and what was really holding a Grand War back

Asked to make the chain structures cheaper in a Grand War, `GRAND_CHAIN_COST` halves their price there
(`chainCostMul` in `fullCostFor`; a sold one returns half of what it cost). A ladder with the discount alone
was stopped at 40 wars: paired by seed, the median war still built 79% of the vehicles it built without
chains, exactly as before the discount.

A trace of the worst war (`gl-79`: 437 vehicles without chains, 55 with) showed why. By minute 20 every
side held over 10,000 credits, and over 100,000 by minute 60: money was never short. Two things were:

1. **District slots.** In a Grand War anything with a crew is a city district, and a city holds only so
   many. The chain's four took the slots a second War Factory or Refinery would have had. They are no
   longer districts (`isDistrict`, `cities.ts`); they still need their crews and housing.
2. **The commander found no spot.** It places a supply-bound structure only within a linked hub's reach,
   with a clear ring and lane round it. Round a crowded Command Yard there was none, so it bought and
   cancelled its Assembly Plant every minute for half an hour, while 17 legal, supplied spots stood empty.
   For the chain's four only, it now tries every linked hub (a Grand War's other cities are hubs), then
   any legal supplied spot without the ring (`chainSpot`, `ai.ts`). Every other structure is placed as before.

The ladder again, same 150 seeds (Frontier, Normal, cap 100 minutes):

| Measure | Without chains | Chains, before | Chains, fixed |
|---|---|---|---|
| Fighting vehicles a war, median | 320 | 221 | 285 |
| Paired by seed, median against no chains (quartiles) | | 76% (52 to 100) | 90% (63 to 123) |
| Wars building fewer vehicles than without chains | | 74% (±7) | 57% (±8) |
| Length, median | 58 min | 71 min | 53 min |
| Side 0 won | 29% | 28% | 31% |
| Won by seat, of wars with a real winner (0 / 1 / 2) | 25 / 40 / 35% | 22 / 42 / 35% | 26 / 36 / 38% |
| Ended by dominion / time / conquest / side 0 eliminated | 37 / 36 / 6 / 21% | 39 / 42 / 5 / 13% | 46 / 30 / 6 / 18% |
| Wars with a route carrying cargo at the end | | 42 | 1 |

Read: the vehicle gap fell from about a quarter to about a tenth, wars are back to their usual length,
and the seats stay fair. A small drop remains (57% of wars below their no-chains count, just outside the
noise). The commanders now rarely run short of parts, so they rarely trade for them: cargo is now a tool
for a side that loses its chain, not the routine. The discount stays as asked; on the evidence it is
not what closed the gap, and could be dropped without measurable cost.
