# Fireline: Island and Expanse, round two

The owner's brief (2026-12-13):

> Add more obstacles to Expanse, so you literally can't get there on foot, then add a plane which can carry
> vehicles and tanks, a transport plane, and a Black Hawk. Make Expanse twice the size too.
>
> On Island, expand it so you can't get there on foot, add aircraft carriers, and make it so planes other
> than Stratos can't fly all the way to the other side without refuelling.
>
> The air strike is slow and pointless: they should be sonic jets.

It builds on `fireline-maps-island-expanse.md` (round one: both maps, the Arsenal, faster aircraft on the
Expanse).

## 1. No way across on foot

Both maps become split maps: every base stands on ground of its own, and no army walks from one base to
another. `GeneratedMap.split` marks a map drawn that way; `mapProblem` and `sidesProblem` then require
the opposite of their usual rule: the bases may not share ground. Each base's own ground must still hold
its clearing, its home field and an expansion. Ground that belongs to no base (the Island's island, the
Expanse's middle plateaus) is allowed when it is a real body of ground, never a pocket: pockets smaller
than `NEUTRAL_MIN_GROUND` become rock. The contested-ore and second-route rules do not apply to a split
map, since there is no shared ground to put them on.

- **Island.** The sea now runs from edge to edge. The land corridors round its ends are gone, and each
  side's shore is its own coast. Three and four sides: the inland sea reaches the map's edge between
  every pair of neighbours, so every side holds a peninsula of its own. Contested ore moves to each
  side's own coast, as an extra field. The Arsenal and its rules are unchanged.
- **Expanse.** The rock walls close completely: each base sits on its own plateau. Between the plateaus
  lies a neutral upland, reached only by air, holding the map's neutral sites (when sites are on) and
  ore for no hauler. Three and four sides: a closed ring wall round the middle and closed walls between
  neighbours.

## 2. Expanse twice the size

An Expanse map is twice as wide and tall as other maps of its size at standard, large and huge
(`mapTilesOf`; for two sides 128, 192 and 256 tiles instead of 64, 96 and 128). Vast and continental
already sit at the limit the pathfinding, fog and terrain are built for (`MAP_TILES_MAX`, 448) and stay
as they are. Wider than 160 tiles, a battle packs its save and routes over regions automatically, as
vast does.

## 3. The new aircraft and the carrier

Advanced tech, every map. The computer builds them only where they matter (section 6), so every battle
on the other maps plays exactly as before.

| Kind | Id | Role | Cost | HP | Speed | Carries | Needs | Notes |
|---|---|---|---|---|---|---|---|---|
| Heavy Lifter | `lifter` | transport plane | 2400 | 760 | 0.14 | 8 places: a vehicle or tank takes 2, an infantryman 1 | Helipad, War Factory | Unarmed. Takes a whole Helipad. Board it from the ground; Unload sets them down wherever it lands. |
| Black Hawk | `blackhawk` | assault helicopter | 1500 | 480 | 0.21 | 8 infantry | Helipad, Barracks | Door guns (bullet, ground and air) that fire at whatever is in reach while it flies or hovers; never chases. |
| Aircraft Carrier | `aircraftcarrier` | ship | 3600 | 1900 | 0.07 | 4 aircraft on deck | Naval Yard, Tech Centre | Close-in flak. Aircraft based on it refuel, rearm and are mended as on a Helipad. Not the Heavy Bomber, Heavy Lifter or Stratos. |

Aircraft are sent to a carrier by right-clicking it (the order `rebase`): they fly to it, land and belong
to it until sent elsewhere. A carrier sunk with aircraft on deck loses them.

## 4. Fuel on the Island

On the Island (and only there; never in a mission), every aircraft except the Stratos carries fuel: a
range in tiles, `fuelRangeOf`, burnt by the distance it flies and a little while it hovers. Before it
cannot get home it turns for the nearest place to refuel (its own Helipad or Airfield, or a carrier of its
side with room) and refuels there. An aircraft that runs dry falls. The range is set so that from a home
pad an aircraft reaches the island and a little beyond but never the far shore and back: striking the
enemy base takes a carrier forward, or a pad on the island.

## 5. The air strike: sonic jets

The Air strike now sends three Sonic Jets (`sonicjet`, used only by the power) at four times a Strike
Fighter's speed: they cross a standard map in about three seconds. Each drops two guided bombs on the
best target round the strike point (heavy, with splash), so the pass lands within a second of arriving,
and the jets are out of reach before most anti-air turns. Cooldown and the Airfield that grants it are
unchanged.

## 6. The commander

All of it in `src/sim/aiFerry.ts`, which returns at once off the Island and the Expanse.

- **The ferry, both maps:** every transport the commander has (Heavy Lifters, Black Hawks, Troop Carriers,
  Landing Craft) is a ferry. Troops idle at home, or standing at their own shore or wall under an order
  they cannot walk to (a wave sent at the enemy), are loaded where they stand; the whole lift sets out
  together once most transports are home and the troops fill most of them (or after three minutes with a
  load for one); each sets its load down on the far ground near the structure the fewest guns cover,
  out of reach of its defences, and comes home. Troops set down fight on there, sent at the nearest enemy
  structure on their ground whenever idle. It buys Heavy Lifters and Black Hawks by difficulty (Expanse:
  Easy one Lifter, Hard three Lifters and two Black Hawks; Island: Black Hawks from Normal, its Landing
  Craft from the naval plan) and a Helipad when one lacks room.
- **Island, carriers:** on Normal and harder, one Aircraft Carrier once a Naval Yard and a Tech Centre
  stand; Gunships and Bombers parked full at home are based on it, and it keeps station in open sea 55%
  of the way to the enemy. Strikes, support sorties and bomb runs go only where a place to land lies
  within 42% of a full tank (`inFuelReach`): never a flight that turns back half way.

## 7. Checks

- `scripts/drive-islandmaps2.ts` (inside `npm run drive`): every Island and Expanse map at every size and side count is split (no
  base reaches another on foot), legal, and has each base's fields; Expanse sizes; boarding vehicles into a
  Heavy Lifter, flying and unloading; the Black Hawk's guns; rebasing to a carrier, refuelling, rearming,
  and losing the deck with the ship; fuel burnt, the turn for home, a fall when dry, no fuel off the
  Island and none for the Stratos; the sonic jets' pass; whole computer battles on both maps that finish.
- The off-hash battles of round 12 replay unchanged (every other map).

## Build log

### 2026-12-13: rules, units, fuel, Sonic Jets, the stronger Warhawk, and the ferrying commander

- Maps: every Island and Expanse draft at standard to continental, two to four sides, passes the split
  rules; the Expanse needed its wall's wobble read inside its table (it read past the end, giving NaN and
  gaps exactly where the diagonal is longest). Neutral sites and the Arsenal flood from every base on a
  split map (`splitMap`, `sites.ts`), so they place as before; ground no base reaches keeps no ore.
- Every other map plays exactly as before: the round 12 off-hash battles give the same five hashes on
  main and on this branch (7e0e8fdcaecafa81, d2c1818f35654241, 23bc78fd9b7bcfae, 4043fd711b6e1802,
  a4399a66000cf71b).
- The Warhawk: 680 hp, speed 0.115, 100 damage every 20 ticks at 5.5, ten loads at 14 ticks: about 1000 a
  sortie against 450 before (the owner: not strong enough).
- The Heavy Lifter and Black Hawk need only a Helipad and a War Factory or Barracks: on the Expanse they are
  the army's only way across, and behind a Research Lab the first attack came twelve minutes late (the
  commander had sold its Lab by then in one probe and never bought a Lifter).
- The commander, Hard against Hard at the standard pace, 4 seeds each (`scripts/map-probe.ts`, which now
  reports troops ferried, trips and losses): on the Island every battle is decided in 16 to 21 minutes
  (Arsenal or conquest), the side that wins ferrying 10 to 32 troops in 3 to 10 trips. On the Expanse
  both sides ferry (7 to 14 trips, 20 to 64 troops an hour) and fight on each other's plateau, but no battle
  ended inside an hour: twice as wide and every attack landed by air into a defended base. That is the
  map's character now, and the harness asks for ferrying, not a result, on it.
- Seat 0 (the harness's autopilot) loses the Island far more often than seat 1, as it did on every map
  before this round (round one's log); not investigated here.

### 2026-12-14: the Sonic Jet, buildable at level 8 research

The owner asked for the Sonic Jet to be buildable "at level 8 research". Fireline counts research the way
the high tiers' structures already do (`researchNeeded`, Battlefield Command at 3, the Reactor Complex at
5): upgrades finished. The Sonic Jet now needs eight, a Helipad and a Research Lab (no Air Command, so any
advanced battle can reach it); 3200 credits, four 220 bombs with splash, rearmed at 22 ticks a load. A
classic battle offers six upgrades, so it is a development-lines unit in practice. The Air strike flies the
same jets. The build panel says how many upgrades are still to go.
