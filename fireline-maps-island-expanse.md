# Fireline: two new maps, Island and Expanse

Two skirmish map types, built on the pattern of the existing seven (`src/sim/maps.ts`), with one rule
each that only their own map turns on.

## 1. Island: naval warfare decides it

The sea fills the middle of the map. The bases sit on opposite shores, joined on land only by two long,
narrow corridors round the far ends of the sea, so a ground army takes the long way and a fleet takes
the short one. In the middle of the sea stands an island with no land route to it at all: it is reached
by Landing Craft, or by air.

On the island stands the Arsenal, a 4 by 4 neutral production facility, the largest structure on the
map. Infantry standing beside it alone for 30 seconds capture it. Its holder:

- is paid 50 credits every five seconds (600 a minute, two Oil Derricks);
- receives a Destroyer, launched into the sea beside the island, every 90 seconds (the facility builds
  ships; a side that holds it is fed the fleet that keeps it);
- wins the battle by holding it for eight minutes without a break (the capture mission). Losing it
  resets the count. Destroying every enemy structure still wins outright.

The Arsenal is placed by its own rule, like Grand War's town: one only, at the centre, whatever the
`sites` toggle says. It is never a structure (never a target, never in conquest victory).

Three and four sides: an inland sea round the central island, every side's shore facing its neighbours
across the water, tracks between neighbours on land, no causeway to the island.

## 2. Expanse: air warfare decides it

The bases sit in opposite corners, as far apart as the map allows. Long rock walls across the
diagonal make the ground routes between them wind, so an army walks well over the straight-line
distance; aircraft fly straight. On this map only, every aircraft flies faster (EXPANSE_AIR_SPEED,
x1.6), so the air war reaches across the map while the ground war is still marching.

## 3. Decisions

- `randomMapType` keeps drawing from the original seven (`RANDOM_MAP_TYPES`): a 'random' battle
  resolves exactly as before, so no balanced battle, saved setup or ladder baseline moves. The two new
  maps are chosen by name.
- The aircraft speed rule reads the battle's map type and is exactly 1 on every other map: every
  existing battle replays unchanged (the off-hash battles prove it).
- The island breaks one of `mapProblem`'s rules (every walkable tile reachable on foot from both
  bases). For the Island type the rule becomes: every walkable tile reachable on foot, or on the
  island; the island must be ringed by sea (`centralIsland` in `maps.ts`, read by `mapProblem`,
  `sidesProblem` and the sites' own connection check).

## Build log

### 2026-12-12: both maps, the Arsenal, the faster aircraft and the commander

The maps (`src/sim/maps.ts`). Island, two sides: a sea `sc(10)` deep either side of the middle with
corridors `si(8)` wide round its ends, a harbour bay toward each base, the island `ISLAND_RADIUS` (5.5,
scaled) across in a moat of open water, contested ore in each corridor. Island, three and four sides:
the Coast's inland sea with no causeway and no ore at the centre. Expanse, two sides: the bases in
opposite corners, an outer wall across the diagonal with two gaps and an inner wall open only at its
ends. Expanse, three and four sides: a ring round the middle and a wall across each wedge, open only near
the edges between wedges, and no straight road to the centre. Steps 6 and 8, which turn ground cut off
from the bases into rock, leave the central island alone. `centralIsland` returns the island's tiles
only when it is ringed by water and touches no map edge; any other ground off the roads is still a
problem. Every map passes at standard, large, huge and vast, two to four sides; the first draft of the
two-sided Island failed its contested-ore check on 33 of 40 seeds (corridors 6 wide left no room for a
field) and fell back to Plains, which the legality check alone did not show: the harness now asserts an
island and the Arsenal's room on every map.

The Arsenal (`src/sim/sites.ts`, `rules.ts`). A site kind outside `SITE_KINDS` and `PlacedSiteKind`,
placed by `placeArsenal` after `placeSites` whatever `setup.sites` says, never in a mission, a planet
battle or a Grand War. Its footprint is centred on the map's middle, which every turn of the map's
symmetry fixes. Capture reads a per-kind tick count (`ARSENAL_CAPTURE_TICKS`, 300); a change of holder
stamps `heldSince`, which the hold clock reads. `arsenalStep` pays `ARSENAL_INCOME` every
`DERRICK_TICKS`, launches a Destroyer (`fromArsenal`) on the water nearest the island every
`ARSENAL_SHIP_TICKS` of holding while fewer than `ARSENAL_SHIP_CAP` of its own sail, warns a minute out,
and at `ARSENAL_HOLD_TICKS` sets the winner as `checkVictory` would. Saves keep it only on an Island map;
a hold stamp from the future starts now; the connection check closes every site's real footprint (it
closed 2 by 2 for all of them before, harmless until a site was larger).

The aircraft (`src/sim/research.ts`). `airSpeedOf` multiplies by `EXPANSE_AIR_SPEED` (1.6) when the
battle's map is the Expanse and it is not a mission; every flight and the bomb lead read it, so nothing
else changed. Exactly 1 on every other map: the five off-hash battles of round 12 replay to the same
hashes.

The commander. Without help it ignored the Arsenal entirely: 0 of 12 probe battles on the Island took it.
It now banks for a Naval Yard once a factory and a refinery stand on an Island map (`ai.ts`, as it banks
for late-game structures), lays the yard after one refinery, builds a Landing Craft first, and sails every
landing at the Arsenal with infantry only while it is not its team's (`aiNaval.ts`; the landing's target
is the site's id negated, so the troops march onto it rather than attack a structure). With that, the
yard stands by minute 5 and the Arsenal is taken in 10 of 12 Hard mirror battles at the Standard pace,
7 of them won on it. On the Expanse the commander keeps a larger air arm (`expanseWing`, `aiAir.ts`):
a Helipad, half as many Gunships again, a Bomber and an Interceptor more.

Ladder (`npm run ladder:fire -- --map island`, 150 seeds, the Quick pace): Hard beats Normal 83% (the
Coast's figure), the Normal mirror splits 45% to 53% with 3 unfinished, Normal beats Easy 77%. Easy now
sails for the Arsenal too (the landing is on for every difficulty on this map), so the Arsenal gives the
weaker commander a second way to win, which is the map's point: the gap closes from the Coast's 100% but
the order holds.

Harness: `scripts/drive-islandmaps.ts` (inside `npm run drive`), the maps at every size and side count,
placement, capture to the tick, pay, Destroyers and their cap, the hold win and its warning, saves
(packed vast saves included), the Gunship's measured speed on the Expanse against Plains, every other map
at speed 1, a mission at 1, and whole Hard battles on the Island (deep). `scripts/map-probe.ts` is the
probe. The random-draw test in `drive.ts` now reads `RANDOM_MAP_TYPES`.

