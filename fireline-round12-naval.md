# Fireline round 12: Naval Command and a commander that uses its fleet

Started 2026-12-12. The owner asked for naval to get what air, infantry and armour got in rounds 9 to
11: more interesting naval warfare, a computer that uses its ships well, new ships, and research that
puts the advanced ones further away. The naval war itself is 2026-11-11's (`fireline-design.md`, "The
naval war, and the Coast map"); this round builds on it and changes nothing without its toggle.

## 1. What the audit measured (before)

### 1.1 The ships as they stand

Catalogue numbers (`UNITS`, rules.ts:697). Both armies sail the same five; Ashen has no naval overlay.

| Kind | Cost | HP | Speed | Weapon (damage / range / reload) | Needs | Notes |
|---|---|---|---|---|---|---|
| Patrol Boat | 600 | 300 | 0.16 | bullet 16 / 5 / 7, reaches aircraft | Naval Yard | |
| Destroyer | 1400 | 720 | 0.11 | shell 55 / 6.5 / 24 | Naval Yard | detector (sonar, 7 tiles) |
| Submarine | 1200 | 360 | 0.09 | torpedo 130 / 5.5 / 45, ships only | Naval Yard, Research Lab | stealth |
| Battleship | 3200 | 1500 | 0.065 | artillery 120 / 11 / 70, splash 1.3, min 3 | Naval Yard, Tech Centre | |
| Landing Craft | 900 | 480 | 0.12 | none | Naval Yard | 6 places |

One structure, the Naval Yard (3x3, 1500, -40 power, Factory, on the shore of a sea of 60 tiles or more;
mends own ships within 2 tiles 8 hp a second, free). One water tile kind (`'w'`), no shallows.

### 1.2 What is missing

- No research line. Ships take Calibration, HEAT, High-explosive fill and Assembly because those touch
  every weapon or queue; plating, engines, autoloaders and field repair are vehicles only. No ship takes a
  module. No research gate puts any ship further away than a Tech Centre.
- No fleet air defence. Only the Patrol Boat reaches aircraft, with bullets (16, x0.3 against nothing it
  meets in the air that matters). A fleet under bombers has no answer but to go home.
- No coastal defence. A Battleship at 11 tiles out-ranges every land defence; turrets reach 5.5 to 6.5.
- No mines, no sweepers, nothing to hold a harbour mouth.
- A Landing Craft sunk anywhere loses everyone aboard, even a tile off the beach.
- One way to mend: sit beside the Naval Yard.

### 1.3 What the computer does with them

Probe: `scripts/naval-probe.ts` (new this round). Coast map, `DEFAULT_SETUP` at the pace, Hard against
Hard, one tick at a time. Standard 6 seeds (14.3 min average), Long on a large map 4 seeds (19.5 min).
Side 1, the computer's seat with its income edge, won all ten.

| Kind | Standard built | lost | kills / built | Long, large built | lost | kills / built |
|---|---|---|---|---|---|---|
| Patrol Boat | 23 | 13 | 0.57 | 55 | 47 | 0.58 |
| Destroyer | 21 | 6 | 2.10 | 58 | 46 | 2.60 |
| Submarine | 8 | 0 | 0.00 | 89 | 81 | 0.15 |
| Battleship | 0 | | | 7 | 3 | 0.29 |
| Landing Craft | 5 | 0 | | 12 | 8 | |

| Use | Standard | Long, large |
|---|---|---|
| Sides that built a Naval Yard | 7 of 12 | 8 of 8 |
| First Naval Yard standing (minutes) | 8.7 | 7.5 |
| Naval share of unit spending | 21.5% | 25.9% |
| Ships' share of all kills | 8.4% | 19.2% |
| Warships engaged / sailing / idle by the yard / idle elsewhere | 20 / 17 / 48 / 14% | 36 / 27 / 25 / 13% |
| Submarines engaged | 0% | 73% |
| Battleship firing | none built | 31% |
| Landing Craft sailed loaded / troops set down | 4 / 8 | 7 / 11 |

Root causes, in order of weight:

1. Submarines are spent against Destroyers. `navalPlan` sends an idle Submarine at the nearest enemy
   ship, whatever it is (aiNaval.ts:209), and the plan replaces each one lost (the cap counts the
   living). At Long 89 were built and 81 lost for 13 kills: 107,000 credits, the largest single waste
   measured in any round. A Destroyer is a detector and sees it 7 tiles off, outside its 5.5 range.
2. Five of twelve sides at Standard never get a Naval Yard. With the shore beyond building range the
   commander builds Generators toward it, three at most (`MAX_CREEP`); in the seeds read (nprobe-2, 3,
   5) the three were spent and no shore spot came into range, so the side has no navy all battle.
3. Half the fleet waits by the yard at Standard. A strike needs `fleet` idle warships and comes every
   1500 ticks on Hard; between strikes and once a strike has spent itself, ships return to idle where
   they are. Nobody holds the sea between the bases, so the first enemy ship to arrive meets nothing.
4. Landings almost never happen: an idle craft needs four places of idle troops within 16 tiles of home
   not in a wave; the waves take them first. Eleven troops ashore in four Long battles.
5. The Battleship is last in a plan that rebuilds the earlier kinds first, so it waits on every lost
   Submarine; none was built at Standard.
6. The commander has no answer to an enemy fleet but its own: no coastal defence, no anti-air afloat.

## 2. Naval Command (new content, a setup toggle)

`setup.navalCommand`: on in `DEFAULT_SETUP` and `grandSetup`, off in `LEGACY_SETUP`, absent reads off.
Advanced tech and development lines only, explicit `true` only, never in missions or planet battles (the
pattern of rounds 9 to 11).

### 2.1 A research line: Naval Command

A battle line on Armour Command's pattern: `BattleLineId` gains `'navalcommand'`, `linesFor` adds it last
(bit 16, a table of 32), never `LINES`; eras place its marks through `upgradeLineOf`.

| Mark | Id | Name | Cost / ticks | Unlocks / does |
|---|---|---|---|---|
| Mk I | `drydocks` | Dry docks | 2500 / 900 | The Dry Dock, the Frigate and the Coastal Gun |
| Mk II | `navalstrike` | Naval strike | 3500 / 1100 | The Cruiser, the Minesweeper (sea mines) and Shore bombardment |
| Mk III | `wolfpacks` | Wolf packs | 4500 / 1300 | Submarines reload in 75% of the time, and stay revealed after firing for half as long |
| Mk III | `gunnery` | Fleet gunnery | 4500 / 1300 | Ships' hits on structures and on units ashore do x1.2; ships see a tile further |

Mk I needs a Research Lab and a Naval Yard; Mk II and the doctrines a Tech Centre too.

### 2.2 Deeper gating of the existing ships (with the toggle)

`NAVAL_COMMAND_GATES`, read by `researchGateOf`. Dock kinds are built only at a Dry Dock.

| Kind | Needs, with Naval Command |
|---|---|
| Submarine | Weapon calibration (Weapons Mk I) |
| Battleship | Dry docks; Dock |

Open as now: Patrol Boat, Destroyer, Landing Craft. The early navy stays in reach; the capital ships are
earned.

### 2.3 New mechanics

Sea mines. A Minesweeper carries 4 (`Unit.mines`, as the Pioneer's), lays one on its own water tile,
restocks at a Dry Dock or Naval Yard; 10 a side in the water. Hidden except to detectors within
`DETECTOR_RANGE` and enemy Minesweepers within 3 tiles. An enemy ship within 0.6 tiles sets one off: 300
of a new weapon kind `seamine` (ship 1, everything else 0). A Minesweeper never sets one off and clears a
seen enemy mine within a tile in 40 ticks. Kept in `s.seaMines`, apart from round 11's land mines, so
either toggle works without the other.

Survivors. A Landing Craft sunk within 3 tiles of land sets its riders ashore at half health (round 11's
`bailOut`); beyond that they are lost as before.

Damage control. A ship that has taken no hit for 150 ticks mends 3 hp every 10 ticks, up to 60% of its
health, wherever it is. A damaged fleet can hold its station; only a yard or dock brings it back to full.

### 2.4 New structures

| Structure | Size | Cost | HP | Power | Needs | Does |
|---|---|---|---|---|---|---|
| Dry Dock | 3x3, on the shore | 2400 | 1400 | -60 | Naval Yard, Dry docks | A naval production line (`ALSO_PRODUCES`); the only line for Dock kinds, which it builds x0.85 time. Mends own ships within 3 tiles 20 hp every 10 ticks. Restocks Minesweepers. Grants Shore bombardment with Naval strike. |
| Coastal Gun | 2x2, on the shore | 1300 | 1100 | -30 | Naval Yard, Dry docks | Shell 75 / 9 / 40, ground and ships. Out-ranges the Destroyer and the Cruiser's gun line, not the Battleship. Fires half as fast when power is short, like every defence. |

On the shore means the Naval Yard's rule for its footprint (at least 3 water tiles round it, of a sea of
60 tiles or more; 2 for the Coastal Gun's smaller ring).

### 2.5 New ships

| Kind | Id | Cost | HP | Speed | Weapon | Needs | Notes |
|---|---|---|---|---|---|---|---|
| Frigate | `frigate` | 1100 | 560 | 0.12 | aamissile 60 / 8 / 30, air only | Naval Yard, Dry docks | The fleet's anti-air. Sight 9. |
| Cruiser | `cruiser` | 2400 | 1100 | 0.085 | cruise 95 / 13 / 90, min 4, ground and ships | Dry Dock, Naval strike | Dock. Long-range strike on structures beyond the Battleship's reach; slow to reload, nothing close. |
| Minesweeper | `minesweeper` | 900 | 420 | 0.11 | bullet 12 / 4.5 / 8 | Naval Yard, Naval strike | Lays and clears sea mines; sees mines within 3 tiles. |

Ashen sails the catalogue's numbers, as for the five older ships.

### 2.6 Shore bombardment (support power)

The Dry Dock plus Naval strike. Eight shells of 90 (artillery, splash 1.2) over radius 3 for four seconds,
as the barrage lands, on scouted ground within 10 tiles of one of your warships. Cooldown 2400. A fleet
off the enemy's coast is what makes it reachable.

## 3. A commander that uses its fleet

### 3.1 For every difficulty (bugs, not tuning)

These change battles with the toggle off, so they are made behind it: the old game's commander keeps its
navy as it was, and the off-hash battles prove it.

- Submarines hunt prey they can survive: the nearest enemy ship that is not a detector, never one
  within 7 tiles of an enemy Destroyer (or a Cruiser, with sonar of its own: no, the Cruiser is not a
  detector); none in sight, they hold station at the sea's middle.
- A Naval Yard spot is looked for over the whole of the shore near home (not only 14 tiles round one
  point), and the creep keeps going while each Generator brings the shore nearer, up to six.
- The fleet holds the sea: idle fit warships between strikes take station at the water tile between the
  two shores, Destroyers forward.
- The plan buys a Battleship before replacing a lost Submarine once the Tech Centre stands.

### 3.2 Hard and above (tuning)

- Landings take troops from the reserve as well as idle ones, and go every strike interval when the sea
  is held.
- The Battleship and Cruiser shell from the edge of their range under the fleet's cover, not alone.

### 3.3 Naval Command for the commander

Normal and Hard put Dry docks after Weapon calibration and Naval strike after Mk II of Weapons, once a
Naval Yard stands. Hard takes Fleet gunnery, the character with the most submarines Wolf packs. One Dry
Dock once Dry docks lands. A Frigate for every two armed enemy aircraft seen in the last two minutes, two
at most otherwise one. Two Coastal Guns on its shore once enemy warships have been seen near it. One
Minesweeper: mines across its harbour mouth 6 tiles out from the yard, then clears enemy mines near its
shore. Cruisers on Hard after the Battleship, firing at the structure nearest the sea. Shore bombardment
on the enemy's defences within reach of the fleet.

## 4. Targets and checks

- Probe, Hard, Coast, Standard and Long (large): Submarine kills per built 1.0 or more and losses per
  built under 0.6; every side builds a Naval Yard; warships idle by the yard under 25% at Standard; at
  least one Battleship a side at Standard; every Naval Command kind built at Long.
- Ladder (`ladder:fire --map coast --naval-command`, 150 seeds): Hard against Normal not lower than
  before; Normal against Easy not lower; the Coast Normal mirror's unfinished share not higher.
- Toggle off is the old game: `scripts/naval-offhash.ts`, five 20-minute computer battles (three on the
  Coast map) hash identically, setup aside, before and after.
- `drive-navalcommand.ts` in `npm run drive`; illegal actions return the same state object; the purity
  scan covers the new files; `campaign:fire` unchanged; `npm run check`, `check:ui fireline`.

## 5. Builder's checklist

Rules (`src/sim/rules.ts`), every list item appended last so nothing older moves:
- `UnitKind` `frigate`, `cruiser`, `minesweeper`; `BuildingKind` `drydock`, `coastalgun`; `WeaponKind`
  `seamine` in `DAMAGE_VS` and `FLIGHT_TICKS` (0).
- `UNITS`, `BUILDINGS`, `NAVAL_MENU`, structures menu; `NAVAL_COMMAND_KINDS`, `NAVAL_COMMAND_GATES`,
  `DOCK_KINDS` beside Armour Command's block.
- `UpgradeId` (four), `UPGRADES`, `NAVAL_COMMAND_LINE`, `BattleLineId`, `BATTLE_LINES`, `FORT_UPGRADE_LINE`.
- `SkirmishSetup.navalCommand`: `DEFAULT_SETUP` true, `LEGACY_SETUP` false, `grandSetup` true.
- `ALSO_PRODUCES.drydock = 'naval'`; `SupportPower` `'bombard'`, `SKIRMISH_POWERS.bombard = 'drydock'`,
  `SKIRMISH_POWER_RESEARCH.bombard = 'navalstrike'`.

Simulation: `fortify.ts` (`navalCommandInSetup`/`On`, bit 16); `state.ts` (`normaliseSetup`, `techAllowed`,
`researchGateOf`, `migrateState` calls `migrateNavalCommand`); new `navalcommand.ts` (pure): sea mines,
damage control, dock mending and restocking, survivors, the Dock routing, Wolf packs and Fleet gunnery
multipliers, each 1 or a no-op without the toggle; `tick.ts` hooks; `commands.ts` shore rule for the two
structures and `layMine` for the Minesweeper; `support.ts` Shore bombardment. Computer: new
`aiNavalCommand.ts`, and `aiNaval.ts` reading it only with the toggle.

Client: `art.ts` (three ships, two structures, sea mines), `icons.ts`, `techTree.ts`, `Sidebar.tsx`,
`selectionActions.ts` (Lay mine), `StructuresSetup.tsx` toggle, `SkirmishSetup.tsx`, `Lobby.tsx` Orders
line, `HowToPlay.tsx`.

Harness and saves: `scripts/drive-navalcommand.ts`, imported by `drive.ts`; older suites taught the key;
`ai-ladder.ts` takes `--naval-command`; `scripts/naval-probe.ts`; `scripts/naval-offhash.ts`.

Off-hash before the round (`npx tsx scripts/naval-offhash.ts`):

| Battle | Ticks | Hash |
|---|---|---|
| default, coast, normal | 12000 | 51216862b024ea14 |
| default, coast, hard | 7195 | cc49f1cb4299f671 |
| default, hard, random | 8036 | f85a01595305ebd4 |
| legacy, coast, normal | 12000 | 4043fd711b6e1802 |
| grand, normal | 12000 | 49e8623b017f5aef |

## Build log

### 2026-12-12: Naval Command, the rules (section 2)

Built as planned in section 2, with these decisions taken while building:

- The setup key sits after `armourCommand` and before `sharpCommander`; the line is bit 16 of
  `linesFor`'s table (now 32 entries), so it closes the tree after Armour Command's.
- The Dry Dock is a production line through `ALSO_PRODUCES.drydock = 'naval'` and the same pairing rule
  the Armour Works uses (`worksPairs` in `tick.ts`, generalised to take the kinds and the structure): a
  Dry Dock line takes the first capital ship on the queue, failing that anything; a Naval Yard line the
  first ship that is not a capital ship. A capital ship with its Dock lost waits on the queue while the
  Yard builds what is behind it.
- Sea mines are their own state (`s.seaMines`, `Unit.seaMines`), apart from Armour Command's land
  mines, so either toggle plays without the other. A mine goes off under the first enemy ship within
  0.6 tiles in unit order; a Minesweeper never sets one off and clears an enemy mine by staying within a
  tile of it for 40 ticks. Restocking happens beside a Naval Yard as well as a Dry Dock: the Minesweeper
  is a Naval Yard ship, and making it sail to a structure the side may not have built would strand it.
- Damage control reads `Unit.struck`, stamped in `hurt` for ships only with the toggle. A ship never hit
  carries no stamp and counts as quiet.
- Survivors use the Landing Craft's own unload search (`setDown`), so `SURVIVOR_RANGE` equals
  `UNLOAD_RADIUS` (3) and the harness asserts it. Riders with no beach in reach go down as before and
  count in the side's losses.
- Shore bombardment fires from the side's nearest armed ship within 10 tiles of the point (an unarmed
  Landing Craft does not count) as eight artillery shells over 40 ticks inside a radius of 3, drawn from
  the battle's own dice.
- Fleet gunnery multiplies in `hurt` only when the shooter is a ship and the target is a structure or a
  unit that is neither a ship nor an aircraft; its sight bonus is read in `visibility`.

Checks: `scripts/drive-navalcommand.ts` (162 assertions: the setup and all 32 line combinations, gates,
the Dry Dock's production, routing, timing and mending, the shore rule, the Coastal Gun at eight tiles,
sea mines laid, set off, ignored by own ships, cleared, capped and restocked, damage control, survivors
on and off, both doctrines, Shore bombardment, saves and junk saves, off-is-absent, a whole Coast battle
replayed and its save played on, purity) is in `npm run drive` with the whole battle as a deep section.
Older suites taught the key and the new list positions. The five off-hash battles match the table above
exactly with the toggle off.

### 2026-12-12: Naval Command's commander (section 3)

Built in `src/sim/aiNavalCommand.ts`, read by `aiNaval.ts` (and the research lists in `aiAir.ts`, the
spot search in `ai.ts`); every function returns the old answer without the toggle, and the five
off-hash battles still match the table above exactly.

For every difficulty with the toggle: Submarines hunt only a non-detector ship more than 7 tiles
(DETECTOR_RANGE) from every enemy detector ship, and with none hold the sea station; the yard spot is
looked for 22 tiles round the shore point (was 14) with up to six Generators of creep (was three); idle
warships take station on the water halfway between their shore and the strike target between strikes;
once a Tech Centre stands the Battleship comes before a replacement Submarine. Hard and Brutal land
troops every strike interval rather than every other. Normal and harder research the line, build one
Dry Dock, up to two Coastal Guns while enemy ships are near the shore, a Frigate per two armed enemy
aircraft in sight (one at most on Normal, two on Hard), one Minesweeper (a field of up to six mines six
tiles off the yard, enemy mines near the shore swept first, home to restock when empty), a Cruiser on
Hard that shells with the Battleship, and call Shore bombardment on the enemy defence nearest the fleet.

Decisions from measurement:

- Research order. Placed as planned (Dry docks after Weapon calibration) the line never came at Long:
  with the era tree the commander takes the first ready item on its list, and Weapon calibration did not
  come before the battles ended at 14 to 21 minutes, so no side built a Submarine (now gated on it), a
  Dry Dock or a Battleship (probe, Long, large, Hard, 4 battles). Once a Naval Yard stands, Weapon
  calibration and Dry docks now lead the list; Naval strike stays after Autoloaders.
- Ship orders on the coast. The Minesweeper's field was never laid: `doMove` snapped every ground
  target to the nearest land tile, ships included, so a ship ordered to water within four tiles of the
  beach sailed to the shore and stopped. With the toggle a ship's slot is now the nearest open water
  (`commands.ts`, `nearestPassable(..., sea)`). It is a rule, so the player's ships get it too; without
  the toggle the old behaviour stands. `drive-navalcommand.ts` tests both.
- Not built: 3.2's "Battleship and Cruiser shell from the edge of range under cover". The capital ships
  already attack together with the strike fleet; the probe showed nothing to fix there yet.

Probe, Long, large, Hard, 4 battles, toggle on (audit figures with it off in brackets): Naval Yards 8 of
8 sides at 7.4 minutes (8 at 7.5); Submarines 19 built, 0.42 kills each (89, 0.15); Battleships 5 built,
0.40 kills each (7, 0.29); warships idle by the yard 3.9% (24.8%), engaged 37.8% (36.0%); 4 sides with a
Dry Dock, 3 Coastal Guns. Standard, Hard, 6 battles, measured before the two fixes above: idle by the yard 8.1% (47.9%), Destroyer kills per
built 6.25 (2.10). Battles at these settings end at 14 to 21 minutes, before Naval strike, so the
Minesweeper, Cruiser and Shore bombardment are proved by the harness, not yet by the probe.

Ladder (`ladder:fire -- --map coast --naval-command`, 150 seeds, the three matches section 4 names;
section 2's commander against this one):

| Match | Before | After |
|---|---|---|
| Hard v Normal | 81% (3 unfinished) | 83% (0) |
| Normal v Easy | 100% | 100% |
| Normal v Normal | 59% / 38% (4 unfinished) | 58% / 42% (0 unfinished) |

Every target in section 4 that these settings can reach is met. Not met: a Battleship a side at
Standard (with the toggle it needs Dry docks and a Dry Dock, which a 14-minute Standard battle does
not reach), and every Naval Command kind built at Long (Naval strike's three did not come before the
battles ended). `drive-navalcommand.ts` now has 194 assertions, the commander's choices among them.
