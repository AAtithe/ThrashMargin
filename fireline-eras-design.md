# Fireline: the era tree

Status (2026-11-30): built. `setup.eras`, turned on by the Long and Epic game-size cards (their
preset, `GAME_PACES[pace].preset.eras`) and left off by Quick and Standard, where battles of about 25
minutes are too short to climb it (see the ladder in section 4). Customise turns it on or off for any
size. Off for every older setup, every mission, every planet battle and every Grand War preset.

Read first: `CLAUDE.md` (invariants), `fireline-round5b-design.md` (development lines and doctrines),
`packages/fireline/src/sim/research.ts`.

## 1. What it is

The development lines were five (six with Fortification) flat rows of Mk I, Mk II and a doctrine
fork. The player asked for a tree in the manner of Civilization III: more levels, choices that close
other routes for good, and techs that reach the economy, not only the army.

- **Four eras.** Foundations, Industrial, Mechanised, Information. Every side starts in the first.
  A line's Mk I belongs to Era I, Mk II to Era II and its doctrine to Era III, so the lines now climb
  with the eras instead of beside them.
- **An economy tree** beside the lines: 17 techs across the four eras, with prerequisites (the arrows
  of a Civilization tree), changing ore, Oil Derricks, power, fuel, alloys, food, build and training
  speed, research speed and price, unit, infantry and structure prices, upkeep and, late on, vehicle
  and structure health and damage.
- **Paths.** Once a side has researched four techs of its era (line marks count), the next era's
  door opens and it chooses one of three paths. Choosing is free, permanent and enters the era. The
  path gives its own bonus and opens one tech no other path offers; the other two paths, and their
  techs, close for the rest of the battle.

| Era | Door choice | Paths (bonus; own tech) |
|---|---|---|
| II Industrial | Economic policy | Free Market (ore +10%, research -15%; Commodity exchange), Planned Economy (build +25%, power +10%; Five-Year Plan), War Economy (training +15%, units -5%; Conscription) |
| III Mechanised | Way of war | Manoeuvre Warfare (vehicle speed +10%; Combined arms), Overwhelming Firepower (damage +5%; Massed batteries), Defence in Depth (structure health +20%; Fortress belts) |
| IV Information | Grand strategy | Technocracy (research +25% faster, -15% price; Supercomputing), Total War (damage +5%, training +10%; Arsenal), Autarky (upkeep -30%, food and fuel +20%; Self-sufficiency) |

| Era | Economy techs (after) |
|---|---|
| I | Geological survey (ore), Power grid, Rotary drilling (fuel, derricks), Crop rotation (food) |
| II | Deep-seam mining (survey), Metallurgy (drilling), Mass production (grid), Prefabrication (grid), Railways (rotation) |
| III | Automation (mass production, prefabrication), Synthetic fuel (metallurgy), Combined-cycle power (prefabrication), Alloy armour (metallurgy) |
| IV | Robotics (automation), Smart grid (combined cycle), Precision guidance (alloy armour), Nanomaterials (alloy armour, synthetic fuel) |

The numbers are in `ERA_TECHS` and `PATHS` (`src/sim/rules.ts`).

## 2. How it is built

- **Era techs are upgrades.** Their ids join `UpgradeId` and `UPGRADES`, so they share the one
  Research Lab queue, the `research` and `cancelResearch` actions, the pace's price and time scale
  (by era; Era IV as Era III) and the save's `upgrades` list. One tech at a time, from the eras or the
  lines: every choice is a trade.
- **Effects are a sum per stat.** `eraMul(s, owner, stat)` (`src/sim/eras.ts`) adds the fractions of
  every era tech and path a side holds, clamped at `ERA_FLOOR` (0.5), cached per (upgrades list,
  paths list). It is exactly 1 without the era tree, and every reader multiplies only when it is not
  1, so a battle without eras plays byte for byte as before. Readers: `incomeMulOf`, `damageMulOf`,
  `vehicleSpeedOf`, `buildRateOf`, `researchStep` and `researchCostOf` (research.ts), `fullCostFor`
  and `powerOf` (state.ts), the Fuel Well and Foundry beats (industry.ts), the Farm beat
  (production.ts), the Oil Derrick payment (sites.ts), `upkeepDue` (upkeep.ts) and `structureMaxHp`
  (fortify.ts). Vehicle health steps like plating, through `hpMulFor`.
- **New player fields.** `paths?: PathId[]` (one per era passed, in order) and `research.paid`
  (the era tree records the price paid, so a path chosen meanwhile cannot change the refund).
  `migratePaths` and `migrateResearch` repair both from a save; a closed path's tech is dropped.
- **One new action**, `{ type: 'path', path }`, refused (same state object) unless `pathProblem`
  is null.
- **The computer** (`src/sim/aiEras.ts`) takes the next era's path the moment the door opens, by its
  character (the seat's drawn one even with characters off): attackers War Economy, Manoeuvre and
  Total War, defenders Planned Economy, Defence in Depth and Autarky, the builder Free Market and
  Technocracy. It alternates the difficulty's line list with the economy tree, its path's own tech
  first, and never waits on a mark its era does not yet allow.
- **Interface.** An Eras page first in the build window's Research tab (desktop) and at the top of the
  Research block (phone sheet): where the side stands, the three path cards when the door is open,
  and each era's techs with price, time, prerequisites and progress. An Eras field in the skirmish
  setup and a line in the lobby's summary. How to play explains it.

## 3. Tests

`scripts/drive-eras.ts`, inside `npm run drive`: the setup and its defaults, the data's consistency,
gating (eras, prerequisites, paths, closed paths, the reducer returning the same state), every effect
reader, the refund of the price paid, saves (paths, closed techs, migration to itself), the commander's
choices, a short computer battle that replays exactly (fast tier), whole computer battles on a large
map checked every minute (deep tier) and a purity scan.

## 4. Ladder (2026-11-29)

150 seeds per match, random maps, advanced tech, development lines, Standard pace, 3000 credits.
Without eras, then with (`--eras`; the ladder passed neither `--eras` nor `--high-tiers` to its workers
before this date, so earlier runs with either flag played without it):

| | Without eras | With eras |
|---|---|---|
| Normal mirror (side 0 / side 1) | 53% / 47% | 49% / 50% |
| Hard beats Normal, both ways round | 79% | 76% |
| Normal beats Easy | 100% | 100% |
| Normal: Mk II reached, median minute | 51%, 12.8 | 42%, 14.8 |
| Normal: a doctrine reached | 39%, 15.3 | 10%, 21.3 |
| Hard: Mk II reached | 81%, 12.9 | 74%, 14.7 |
| Hard: a doctrine reached | 71%, 15.1 | 26%, 19.6 |

Seat fairness and the difficulty ladder hold. The eras slow the lines, as intended: a doctrine now waits
for Era III, which takes two paths and eight era techs, so at Standard pace (battles of about 25 minutes)
the doctrines are rarer. Long and Epic are where the whole tree is meant to be played.

## 5. Open

- Balance. The economy techs are deliberately modest (10 to 25% each). The AI ladder should be run
  with eras on at Standard and Long before the numbers are tuned (`npm run ladder:fire`, 150 seeds).
- Grand War states eras off until a ladder run measures it there.
