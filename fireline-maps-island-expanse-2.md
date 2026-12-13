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
| Heavy Lifter | `lifter` | transport plane | 2400 | 760 | 0.14 | 8 places: a vehicle or tank takes 2, an infantryman 1 | Helipad, War Factory, Research Lab | Unarmed. Takes a whole Helipad. Board it from the ground; Unload sets them down wherever it lands. |
| Black Hawk | `blackhawk` | assault helicopter | 1500 | 480 | 0.21 | 8 infantry | Helipad, Barracks, Research Lab | Door guns (bullet, ground and air) that fire at whatever is in reach while it flies or hovers; never chases. |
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

- **Expanse:** with no ground route, the commander airlifts. It builds Heavy Lifters and Black Hawks,
  gathers a wave at home, loads it, flies it to a landing ground on the enemy plateau outside the
  defences' reach, sets it down and attacks; Black Hawks also take the neutral sites in the middle.
- **Island:** its Landing Craft land waves on the enemy coast, not only on the Arsenal. On Normal and
  above it builds a carrier, bases aircraft on it and sails it with the fleet, and sends strikes only at
  targets inside fuel reach of a place to refuel.

## 7. Checks

- `scripts/drive-islandmaps.ts`: every Island and Expanse map at every size and side count is split (no
  base reaches another on foot), legal, and has each base's fields; Expanse sizes; boarding vehicles into a
  Heavy Lifter, flying and unloading; the Black Hawk's guns; rebasing to a carrier, refuelling, rearming,
  and losing the deck with the ship; fuel burnt, the turn for home, a fall when dry, no fuel off the
  Island and none for the Stratos; the sonic jets' pass; whole computer battles on both maps that finish.
- The off-hash battles of round 12 replay unchanged (every other map).
