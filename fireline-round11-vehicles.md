# Fireline round 11: Armour Command and a commander that uses its vehicles

Started 2026-12-05. The owner asked for the air round's case for vehicles: more interesting armoured
warfare, a computer that uses its vehicles well, new vehicles, and research that puts the advanced ones
further away. Anti-tank infantry is round 10's (`fireline-round10-infantry.md`); this covers vehicles.

## 1. What the audit measured (before)

### 1.1 The vehicles as they stand

Meridian numbers (`UNITS`, rules.ts). Ashen (`ASHEN_UNITS`, rules.ts:3469): about 13% less health, 6%
more speed, heavy guns half a tile shorter, plus the Raider Bike. Weapon is damage / range / reload ticks.

| Kind | Cost | HP | Armour | Speed | Weapon | Needs | Modules |
|---|---|---|---|---|---|---|---|
| Ore Hauler | 1200 | 700 | heavy | 0.075 | none | Factory, Refinery | 1 (Ore cage) |
| Raider Buggy | 500 | 180 | light | 0.17 | bullet 14/4/8 | Factory | 1 |
| Raider Bike (Ashen) | 450 | 140 | light | 0.20 | rocket 28/4/22 | Factory | none |
| Battle Tank | 800 | 420 | heavy | 0.10 | shell 50/4.75/25 | Factory | 2 |
| Flak Track | 700 | 260 | light | 0.10 | flak 26/6.5/10, air only | Factory | 1 |
| Artillery | 1000 | 150 | light | 0.07 | artillery 90/9/55, splash 1.2, min 2 | Factory, Uplink | 1 |
| Missile Carrier | 1300 | 240 | light | 0.08 | rocket 75/8/60, min 2.5 | Factory, Uplink | 1 |
| Flame Tank | 1100 | 480 | heavy | 0.09 | flame 26/2.75/7, splash 0.9 | Factory, Tech Centre | 2 |
| Bastion | 1800 | 900 | heavy | 0.06 | shell 85/5.5/32, mends 3 | Factory, Tech Centre | 2 |
| Repair Truck | 900 | 300 | light | 0.085 | none, mends 8 hp / 5 ticks within 2 | Factory, Repair Bay | none |
| Forward Base Truck | 2500 | 900 | heavy | 0.055 | none, deploys a Field Yard | Factory, Uplink | none |
| Supply Truck (production) | 700 | 450 | heavy | 0.085 | none | Factory, Depot | none |
| Railgun Tank (tier 3) | 1800 | 650 | heavy | 0.085 | rail 150/6.5/45 | Factory, Prototype Works | none |
| Stealth Tank (tier 3) | 1400 | 380 | light | 0.11 | rocket 45/5/30, stealth | Factory, Prototype Works | none |
| Outrider (tier 3) | 450 | 170 | light | 0.22 | bullet 10/4/6, detector | Factory, Prototype Works | none |
| Mechanised Infantry (tier 3) | 900 | 420 | light | 0.10 | bullet 13/4/8, dismounts x1.5 | Factory, Prototype Works | none |
| Rotary Cannon (tier 4) | 1500 | 560 | light | 0.085 | bullet 16/5.5/7, spins up | Factory, Battlefield Command (3 upgrades) | none |
| Atomic Tank (tier 5) | 4200 | 1700 | heavy | 0.07 | shell 130/6.5/32, splash 0.7, mends 8 | Factory, Reactor Complex (5 upgrades) | none |
| Mobile SAM (Air Command) | 1100 | 300 | light | 0.09 | aamissile 75/9/40, air only | Factory, Radar networks | none |

Vehicle research is generic percentages spread over the Armour, Engines and Weapons lines (rules.ts:2929);
five modules (rules.ts:3147). No vehicle needs an upgrade: the gates are structures and high-tier counts.

### 1.2 Armour mechanics as they are, and what is missing

Damage is weapon kind against one armour class (`DAMAGE_VS`, rules.ts:44), times the target side's
upgrades (`damageTakenMul`, research.ts:275), applied in `hurt` (tick.ts:987). That is the whole model.

- No facing. Units carry a hull facing (`fx`, `fy`, types.ts:51), the turret is drawn only (tick.ts:1202),
  and `hurt` never reads where a shot came from, though projectiles carry `fromX`/`fromY` (types.ts:375).
- No hull-down, ambush or cover (woods and rock are unwalkable); no crew bail-out, no wrecks.
- No ground transport for infantry (Troop Carrier and Landing Craft only); no tank destroyer besides the
  tier-three Railgun Tank; no mines, no bridging; no combined-arms rule; no vehicle research line.
- Fuel is an army upkeep total (upkeep.ts), not per vehicle; that stays.
- Modules fit only round 5b's eight vehicles (`MODULE_VEHICLES`, rules.ts:3145).

### 1.3 What the computer does with them

Probe: `scripts/ai-probe.ts` extended for vehicles (units by kind, deaths, kills, samples every 30 game
seconds). `DEFAULT_SETUP` (high tiers, Air Command on), Hard against Hard. Quick 8 seeds (23.9 min avg),
Standard 5 (19.2), Long 3 (33.3, one unfinished at 70). Spend is of vehicle spending without haulers.

| Kind | Quick built | spend | kills/built | Standard built | spend | kills/built | Long built | spend | kills/built |
|---|---|---|---|---|---|---|---|---|---|
| Battle Tank | 59 | 20% | 4.1 | 43 | 30% | 3.4 | 162 | 30% | 1.9 |
| Raider Buggy | 126 | 27% | 2.1 | 82 | 36% | 1.0 | 71 | 8% | 0.4 |
| Flak Track | 48 | 15% | 0.17 | 18 | 11% | 0.17 | 104 | 17% | 0.11 |
| Artillery | 26 | 11% | 7.2 | 6 | 5% | 2.7 | 31 | 7% | 3.6 |
| Repair Truck | 20 | 8% | | 5 | 4% | | 20 | 4% | |
| Flame Tank | 6 | 3% | 9.2 | 4 | 4% | 10.5 | 7 | 2% | 0.1 |
| Bastion | 0 | | | 2 | 3% | 17.5 | 9 | 4% | 1.9 |
| Missile Carrier | 4 | 2% | 1.8 | 1 | 1% | 0 | 9 | 3% | 0.3 |
| Mechanised Inf. | 18 | 7% | 1.2 | 6 | 5% | 0.5 | 25 | 5% | 0.8 |
| Stealth Tank | 7 | 4% | 0 | 0 | | | 7 | 2% | 1.1 |
| Rotary Cannon | 0 | | | 0 | | | 20 | 7% | 4.4 |
| Railgun Tank | 1 | 1% | 7 | 0 | | | 2 | 1% | 0 |

Never built: Atomic Tank, Mobile SAM. Forward Base Truck only at Long (13, all lost). Vehicles are 53%,
53% and 59% of army value and make 58%, 50% and 45% of all kills.

| Use | Quick | Standard | Long |
|---|---|---|---|
| Artillery firing / idle | 25% / 32% | 19% / 47% | 14% / 45% |
| Missile Carrier firing / idle | 10% / 48% | 17% / 33% | 11% / 56% |
| Artillery with an armed enemy within 3 tiles | 0% | 0% | 1% |
| Repair Trucks alive (avg) / mending | 0.8 / 11% | 0.4 / 12% | 2.3 / 16% |
| Truck idle while a vehicle is under 70% | 40% | 18% | 37% |
| Vehicles idle / Veteran or better | 50% / 22% | 59% / 12% | 61% / 34% |
| Tanks with any module | 0 of 59 | 6 of 43 | 13 of 162 |

Arcs (3 Quick seeds, 1,879 direct-fire shots at combat vehicles): front 48%, side 24%, rear 28%; 65% of
rear hits struck a vehicle on a move order (falling back or repositioning).

Root causes, in order of weight:

1. Anti-air for every enemy aircraft, armed or not (aiAir.ts:257-266: `foeAir` counts Recon Planes and
   drones; Hard keeps one Flak Track per aircraft, up to four). 11% to 17% of vehicle spend for almost no
   kills; 96 of 104 died at Long, marching with waves that met no aircraft.
2. A fixed weight table (ai.ts:1502-1509: tank 5, flame tank 3, buggy 1, artillery 0.8, missile carrier
   and Bastion 0.5): Flame Tank and Bastion (9 to 17 kills each) are 5% of production, the Buggy (0.4 to
   2) up to 36%. One vehicle line at a time unless credits spare (`extraLine`, ai.ts:1501).
3. Artillery and Missile Carriers have no plan: they march in the wave's wedge (ai.ts:833) or idle in
   reserve; the commander reads them only as targets (ai.ts:1061, 1080).
4. Repair Trucks follow the wave's vehicles (aiEngineering.ts:100-107); hurt vehicles retreat to another
   point (ai.ts:604-634). The two never meet.
5. Hard's tank loadout is Long barrel and tracks only (aiAir.ts:161), waiting on calibration and Heavy
   plating; Smoke and fuel tanks, open from Mk I, are not on it. Quick ends with 0 to 4 upgrades.
6. `LATE_HEAVY` (aiTiers.ts:81) joins after minute 21 and tier structures wait for a full army at home
   (aiTiers.ts:160): no Atomic Tank even in the 70-minute battle with 35 upgrades a side.
7. The Mobile SAM waits on round 9's section 3.3 (the commander never researches Radar networks).

## 2. Armour Command (new content, a setup toggle)

`setup.armourCommand`: on in `DEFAULT_SETUP` and `grandSetup`, off in `LEGACY_SETUP`, absent reads off.
Advanced tech and development lines only, explicit `true` only (state.ts:236 pattern). Never in missions.

### 2.1 A research line: Armour Command

A battle line on the Air Command pattern: `BattleLineId` gains `'armourcommand'`, `linesFor`
(fortify.ts:52) adds it last, never `LINES`; eras place its marks through `upgradeLineOf`.

| Mark | Id | Name | Cost / ticks | Unlocks / does |
|---|---|---|---|---|
| Mk I | `heavyassembly` | Heavy assembly | 2500 / 900 | The Armour Works and the Tank Destroyer |
| Mk II | `combateng` | Combat engineering | 3500 / 1100 | The Pioneer (mines, wreck recovery) and the Smoke screen power |
| Mk III | `breakthrough` | Breakthrough | 4500 / 1300 | Your vehicles' hits on side and rear arcs do a further x1.2; vehicles on an attack-move +10% speed |
| Mk III | `hulldown` | Hull-down | 4500 / 1300 | A vehicle that has stood still 3 s takes x0.75 from direct fire into its front arc, +1 sight |

Mk I needs a Research Lab; Mk II and the doctrines a Tech Centre too.

### 2.2 Deeper gating of the existing vehicles (with the toggle)

`ARMOUR_COMMAND_GATES`, read by `researchGateOf` (state.ts:723). Works units are built only at an Armour
Works (checked in `canQueue` as `jet` is, commands.ts:104).

| Kind | Needs, with Armour Command |
|---|---|
| Flame Tank | Armour plating (Armour Mk I) |
| Missile Carrier | Weapon calibration (Weapons Mk I) |
| Bastion | Heavy assembly; Works |
| Stealth Tank | Turbochargers (Engines Mk II) |
| Railgun Tank | Heavy plating (Armour Mk II); Works |
| Rotary Cannon | Autoloaders (Weapons Mk II) |
| Atomic Tank | Combat engineering (Armour Command Mk II); Works |

Open as now: Buggy, Raider Bike, Battle Tank, Artillery, Flak Track, Repair Truck, Outrider, Mechanised
Infantry, and the new APC and Mortar Carrier. Early armour stays in reach; the heavy line is earned.

### 2.3 New mechanics

Facing armour. In `hurt`, a vehicle hit by a weapon in `ARC_KINDS` (bullet, shell, rocket, rail; no
splash) takes front (cos 0.5 or more between hull and shooter) x0.85, side x1, rear (cos -0.5 or less)
x1.3. On the measured spread that averages x1.01: no army gets weaker, turning your back costs, flanking
pays. A vehicle with a target and no move order turns its hull toward it at 0.1 a tick.

Wrecks. A vehicle costing 700 or more leaves a wreck (`s.wrecks`) for 1200 ticks, blocking nothing. A
Pioneer within 1 tile for 60 ticks recovers it: 35% of cost for an own wreck, 20% for an enemy's.

Mines. A Pioneer carries 3 anti-tank mines (`Unit.mines`), lays one on its tile (`layMine`), restocks at
an Armour Works or Repair Bay; 12 a side at most. Hidden except to detectors within `DETECTOR_RANGE` and
enemy Pioneers within 2 tiles. An enemy vehicle within 0.6 tiles sets one off: 220 of a new weapon kind
`mine` (light 1, heavy 0.8, else 0, so infantry walk over). A Pioneer clears a seen mine in 40 ticks.
Bridging is left out: changing tiles touches path regions, terrain chunks and `walkCode`.

### 2.4 New structure

| Structure | Size | Cost | HP | Power | Needs | Does |
|---|---|---|---|---|---|---|
| Armour Works | 3x3 | 2600 | 1500 | -80 | Factory, Tech Centre, Heavy assembly | A vehicle production line (`ALSO_PRODUCES`); the only line for Works units, which it builds x0.85 time. Vehicles within 2 tiles of it mend 12 hp every 10 ticks. Restocks Pioneers' mines. Grants Smoke screen with Combat engineering. |

### 2.5 New vehicles

| Kind | Id | Cost | HP | Armour | Speed | Weapon | Needs | Notes |
|---|---|---|---|---|---|---|---|---|
| Tank Destroyer | `tankdestroyer` | 1300 | 420 | heavy | 0.085 | shell 110/6/40 | Factory, Heavy assembly | No turret: fires only within 30 degrees of its hull (`fixedGun`), turns in place. Ambush: still for 30 ticks, unseen beyond 4 tiles until it fires (`ambush`, the stealth rule with a wider ring). 2 module slots. |
| APC | `apc` | 750 | 450 | light | 0.13 | bullet 10/4/8 | Factory | Carries 4 infantry (`carries`, ground boarding through transport.ts). Destroyed, its passengers bail out at half health rather than dying with it. 1 slot. |
| Mortar Carrier | `mortar` | 800 | 260 | light | 0.09 | artillery 45/7/30, splash 1.0, min 1.5 | Factory | The early anti-infantry vehicle: indirect, cheap, short. 1 slot. |
| Pioneer | `pioneer` | 1100 | 600 | heavy | 0.08 | none | Factory, Armour Works, Combat engineering | Lays and clears mines, recovers wrecks. Works. |

Ashen overlay: Tank Destroyer 365 hp, 0.09, range 5.5; APC 710, 390 hp, 0.138; Mortar 760, 226 hp;
Pioneer 520 hp. New module, toggle only: Side skirts (125, Heavy assembly), side and rear arcs x0.85;
fits Battle Tank, Flame Tank, Bastion, Tank Destroyer, APC.

### 2.6 Smoke screen (support power)

Armour Works plus Combat engineering. Radius 3 for 200 ticks on any seen point; units inside are seen by
enemies only within 2 tiles (`stealthSeen`, sites.ts:523). Cooldown 1800. How a column closes, or gets out.

## 3. A commander that uses its vehicles

### 3.1 For every difficulty (bugs, not tuning)

- Anti-air against armed aircraft only: unarmed scouts (`airRole` scout, Stratos already out) buy none,
  and Flak Tracks stay home unless enemy armed aircraft were seen in the last two minutes.
- Repair Trucks go to the hurt: an idle truck takes the most hurt own vehicle within 12 tiles; a vehicle
  falling back goes to the nearest truck within 15 tiles before the retreat point.
- Loadouts from Mk I: Normal and Hard fit Smoke (plating) and fuel tanks (engines) to every combat
  vehicle that takes them as soon as the upgrade lands; Long barrel and tracks as now when they open.

### 3.2 Hard and above (tuning)

- Artillery, Mortar and Missile Carriers form a gun line: Guard stance, 2 tiles behind the wave's body
  and 1.5 tiles inside their range of its target; they move up when the body does.
- A flank group: a wave of 8 or more that engages sends 3 or more of its fastest vehicles 6 tiles to
  one side of the enemy body, to strike side and rear arcs.
- Vehicles in contact keep their front to the enemy: a fall-back is a reverse (move with the hull held),
  not a turn and run, since 65% of rear hits land on vehicles on a move order.
- Mix by measured worth: Flame Tank 4, Bastion 2 once unlocked, Buggy 0.5 outside raids; the extra line
  of a second War Factory or the Armour Works is kept busy from 1500 credits.

### 3.3 Armour Command for the commander

Normal and Hard put Heavy assembly after plating and Combat engineering after Heavy plating in their
lists; Hard takes Breakthrough, the Bulwark character Hull-down. One Armour Works once Heavy assembly is
done. Tank Destroyers when the adaptive read is armour-heavy, set in ambush on the approach to the
base. Two APCs a wave on Hard, each with four Rocketeers or Riflemen, set down 5 tiles short of the
target. Mortar Carriers when the read is infantry-heavy. One Pioneer: mines on the main approach 10 tiles
out from the yard, then recovery behind each wave. Smoke screen on the wave as it comes within 8 tiles of
a turret line, or over a broken wave falling back.

## 4. Targets and checks

- Probe, Hard, Quick, Standard and Long: Flak Track spend under 6% where the opponent flies under three
  armed aircraft; trucks mending 35% or more; artillery firing 30% or more and idle under 25%; a module
  on 60% or more of tanks at Standard and Long; every Armour Command kind built at Long.
- Facing armour: arc spread re-measured with the toggle on; mean multiplier between 0.97 and 1.05.
- Ladder (`ladder:fire`, 150 seeds): Normal mirror with the toggle on within 50 +/- 5; Hard against
  Normal not lower than before; `--factions` Ashen within 50 +/- 5; Tank Destroyer against Battle
  Tank per credit measured in `adapt-matchups.ts` and reported.
- Toggle off is the old game: four 20-minute computer battles hash identically, setup aside, before
  and after; illegal actions return the same state object; `drive` purity scan covers `armour.ts`.
- `campaign:fire` and `sweep:fire` unchanged; `npm run check`, `check:deep`, `drive:fire`, `check:ui fireline`.

## 5. Builder's checklist

Rules (`src/sim/rules.ts`), every list item appended last so nothing older moves:
- `UnitKind` `tankdestroyer`, `apc`, `mortar`, `pioneer` (after `mobilesam`); `BuildingKind` `armourworks`;
  `WeaponKind` `mine`, with entries in the exhaustive `DAMAGE_VS` and `FLIGHT_TICKS` (0).
- `UnitSpec` flags `fixedGun`, `ambush`, `minelayer`. Works-only is a toggle-read list
  (`HEAVY_WORKS_KINDS`), never a flag on the Bastion's, Railgun's or Atomic Tank's spec.
- `UNITS`, `BUILDINGS`, `VEHICLE_MENU`, structures menu; `ARMOUR_COMMAND_KINDS`, `ARMOUR_COMMAND_GATES`,
  `HEAVY_WORKS_KINDS` beside the Air Command block (rules.ts:2724); `ASHEN_UNITS`.
- `UpgradeId` (four), `UPGRADES`, `ARMOUR_COMMAND_LINE`, `BattleLineId`, `BATTLE_LINES`, `FORT_UPGRADE_LINE`.
- `SkirmishSetup.armourCommand`: `DEFAULT_SETUP` true, `LEGACY_SETUP` false, `grandSetup` true.
- `ALSO_PRODUCES.armourworks = 'vehicle'`; `SupportPower` `'smoke'` and its price and cooldown tables;
  `MODULES.skirts`, `MODULE_ORDER`, `MODULE_SLOTS` (tankdestroyer 2, apc 1, mortar 1).
- Constants: `ARC_KINDS`, `ARC_FRONT` 0.85, `ARC_REAR` 1.3, `HULL_TURN` 0.1, `HULLDOWN_TICKS` 30,
  `HULLDOWN_TAKEN` 0.75, `BREAKTHROUGH_DAMAGE` 1.2, `FIXED_GUN_COS` 0.866, `AMBUSH_RANGE` 4, `MINE_*`,
  `WRECK_*`, `WORKS_BUILD` 0.85, `SMOKE_*`, `APC_BAIL_HP` 0.5 (values as in section 2).

Simulation:
- `fortify.ts`: `armourCommandInSetup`/`On`; `linesFor` from the three flags over constant arrays.
- `state.ts`: `normaliseSetup` (line 236), `techAllowed` (line 306), `researchGateOf`, Works units routed
  to an Armour Works line in `productionLines`; `migrateState` reads absent `mines`, `wrecks`, `smokes`
  as empty and drops junk. `types.ts`: those three on `GameState`, `Unit.mines`; stillness reuses
  `Unit.settled`, counted for dismount, ambush and hull-down kinds.
- New `armour.ts` (pure): `arcMul`, `hullDownMul`, `ambushSeen`, `minesStep`, `wrecksStep`, `smokeAt`,
  each 1 or a no-op without the toggle. `tick.ts`: `hurt` multiplies only when not 1; wrecks beside the
  breach pass (tick.ts:403); hull turn and fixed-gun arc in `updateUnit` and fire. `sites.ts`:
  `stealthSeen` asks `ambushSeen` and `smokeAt`. `transport.ts`: ground boarding, bail-out.
  `commands.ts`/`actions.ts`: `layMine`, Works check in `canQueue`. `support.ts`: Smoke screen.
- Computer: `aiAir.ts` (anti-air, loadouts, research lists), `aiEngineering.ts`, `ai.ts` (mix, gun line,
  flank, reverse), new `aiArmour.ts` after `tiersPlan`.

Client: `art.ts` (four kinds in `VehicleKind`, `VSIZE`, `VHALF`, draw cases near art.ts:409; the Armour
Works; mines for their owner and when detected; timed wrecks), smoke in `src/game/fx/`, `icons.ts`,
`techTree.ts`, `Sidebar.tsx` stat rows, `selectionActions.ts` (Lay mine, Unload), `StructuresSetup.tsx`
toggle beside Air Command, `SkirmishSetup.tsx`, `Lobby.tsx` Orders line, `HowToPlay.tsx`, `sound.ts`.

Harness and saves: `scripts/drive-armour.ts`, imported as `drive-aircommand.ts` is (drive.ts:103, 2988):
defaults and migration, gates refused with the same state, Works-only production, arcs measured, hull-down,
Breakthrough, fixed gun, ambush, APC boarding and bail-out, mines (lay, cap, hidden, detected, set off,
cleared, infantry immune), wrecks, Works mending, Smoke screen, junk saves, a whole computer battle
replayed byte-identically (deep), toggle off hashing equal to the tree before. The setup-shape assertions
(drive, lines, size, factions, variety, planet battle) gain the key; `ai-ladder.ts` takes
`--armour-command`; the probe lands as `scripts/vehicle-probe.ts`. `pack.ts` packs new unit fields
generically; check `save-size.ts` on a vast four-side save with mines.

## Build log

### 2026-12-05: Section 2 built (Armour Command)

Section 2 is built as specified, behind `setup.armourCommand`, on rounds 9 and 10's pattern. The toggle
is on only for an explicit `true` with advanced tech and the development lines, so a setup or save
without the key reads as off whatever the base, and junk reads as off. It is on in `DEFAULT_SETUP` and
every Grand War preset (`grandSetup`, as section 2 says), off in `LEGACY_SETUP`, and `armourCommandOn`
is false in every mission. The lobby has an Armour Command field beside Infantry Command, the Orders
summary names it, How to play has a short section, the support bar shows the Smoke screen only in a
battle that has it, and the loadout panel offers Side skirts only there (the War for the Planet's
loadouts never offer them). No `src/sim/ai*.ts` file changed in this section.

The line. `armourcommand` closes the tree after Infantry Command in `linesFor`, whose table is now the
sixteen combinations of the four toggled lines (bit 8), never in `LINES`. Heavy assembly 2500 / 900
needs a Research Lab and a War Factory; Combat engineering and each doctrine (3500 / 1100, 4500 / 1300)
a Tech Centre too. The Mk III fork is a doctrine choice, as for the other battle lines.

The gates. With the toggle the seven existing kinds wait for `ARMOUR_COMMAND_GATES` through the generic
research gate (`researchGateOf`), so the build window, plan and stat card agree. The new kinds carry
their research on their specs. The Bastion, Railgun Tank, Atomic Tank and Pioneer (`HEAVY_WORKS_KINDS`,
a toggle-read list, never a spec flag) are unlocked only with an Armour Works standing (`unlocked`), take
x0.85 of their time (`buildTicksFor`), and the production step routes them: an Armour Works line takes
the first Works item on the vehicle queue and failing that any other, every other line the first item
that is not a Works item (`worksPairs`, tick.ts). With the Works lost, a Works item waits on the queue.

Rules and numbers, each one mine where the plan left a gap:

- Facing armour (`armourTakenMul`, armour.ts): the arc is read from the projectile's origin against the
  hull's facing (`fx`, `fy`), so a shell fired from behind lands in the rear even if the target has
  turned since. Splash never reads an arc, nor flame, artillery, bombs or mines. Hull-down multiplies
  the front; Side skirts the side and rear; Breakthrough (the shooter's side, a vehicle shooter) the side
  and rear. Measured on real hits in the harness.
- The hull turn: a ground vehicle that is firing turns its hull toward the target at 0.1 radians a tick
  (`turnHull`). Before, the hull simply kept its last heading while the turret aimed. A vehicle with no
  target keeps its heading as before.
- Stillness: every ground vehicle counts `Unit.settled` with the toggle, capped at 30
  (`VEHICLE_STILL_MAX`), and any step clears it. Mechanised Infantry keeps its own dismount count.
- Hull-down: 30 ticks still, the doctrine, x0.75 in the front arc and one more tile of sight (in
  `visibility`, which is what fog and scouting read; targeting ranges are the weapon's).
- The Tank Destroyer: its turret is held to its hull, and it fires only when the target lies within 30
  degrees of the hull (`gunOnTarget`); a hull turned away takes about 26 ticks to come round, measured.
  Ambush: 30 ticks still and quiet for `STEALTH_REVEAL_TICKS`, it is seen by an enemy only within 4
  tiles; its shot is stamped on it (`lastShot`) when it fires, as the Marksman's is. Hiding goes through
  `canHide` and `stealthSeen`, which now takes the smallest hiding range that applies (stealth 2.5, the
  ambush 4, smoke 2) and answers exactly as before when none does.
- The APC: ground boarding and Unload reuse the Troop Carrier's code (`carries` 4, infantry only).
  Destroyed, its passengers are set down round it at half their health (`bailOut`, transport.ts); any
  there is no ground for are lost with it, as from an aircraft.
- Mines: laid by the `layMine` action on the Pioneer's own tile (one per tile), 3 a Pioneer (absent
  `Unit.mines` means a full load), 12 a side on the ground. The 220 damage goes through `hurt` as a
  synthetic hit of weapon kind `mine` (light 1, heavy 0.8, everything else 0), so it is never intercepted
  by Point Defence or Iron Dome and veterancy, logs and kills work as for any hit. Decision: a Pioneer
  never sets a mine off (it finds them by probing); otherwise it could not clear one, since clearing
  means standing within a tile of it. An enemy Pioneer within a tile clears it in 40 ticks; walking
  away resets the work. A side's own and allied vehicles never set its mines off.
- Wrecks: any ground vehicle of 700 or more, destroyed (not deserted), leaves a wreck for 1200 ticks,
  blocking nothing. The first Pioneer within a tile works it; 60 ticks recovers 35% of the cost for an
  own or allied wreck and 20% for an enemy's.
- The Armour Works: 3x3, 2600, 220 ticks, 1500 hp, -80 power, a crew of 3, a rally point. Every 10 ticks
  own vehicles within 2 tiles of it mend 12 hp, and a Pioneer within 2 tiles of it or of a Repair Bay
  restocks to a full load.
- The Smoke screen: the Works plus Combat engineering (`SKIRMISH_POWER_RESEARCH`, a new table read by
  `syncSkirmishPowers`, so a power can need research as well as a structure). Radius 3 for 200 ticks on
  scouted ground, cooldown 1800. Ground units inside are seen by enemies only within 2 tiles; the
  targeting checks read `veiled`, which is `canHide` unless some smoke is down, so a battle with no smoke
  takes exactly the old path.
- Saves: `migrateArmour` drops, without the toggle, the four kinds, the Works, their queue items, the
  Smoke screen, Side skirts on units, queues and loadouts, mines, wrecks, smoke and vehicle stillness;
  with it, it keeps each only when well formed (sides in range, positions on the map, times in the
  future, wrecks no longer than 1200 ticks, at most 4 APC passengers, all infantry).

Off is the old game. `scripts/armour-offhash.ts` runs four 20-minute computer battles with the toggle
off (default Normal, default Hard on a random map, legacy Normal, Grand War Normal) and hashes them
without the setup. The four hashes before the round and after it are identical. `drive-size` counts
`armourCommand: false` among the keys that change nothing when off, and `drive-planet-battle` strips it.

The tests: `scripts/drive-armour.ts`, in `npm run drive` (the whole computer battle is a deep section):
setup and migration, the sixteen line combinations, every gate refused with the same state, Works-only
production and its time, arcs measured on real hits (front 0.85, side 1, rear 1.3, hull-down, Breakthrough,
skirts), the hull turn, hull-down sight, the fixed gun measured in ticks, the ambush ring, APC boarding,
the fifth man refused, Unload and bail-out, mines (lay, the same tile, empty, the cap, hidden, seen by a
Pioneer, set off on heavy and light, infantry and own vehicles over it, cleared, restocked), wrecks (left,
none for a buggy or without the toggle, rusting, recovered at both shares), Works mending, the Smoke
screen (granted, refused, hiding, clearing, not fired into), saves and junk saves, off against absent, a
whole battle replayed byte-identically, a purity scan and illegal actions. 203 assertions.

Older suites taught the new key and lists: drive (setup shape; the skirmish-power loop skips powers
that also need research), lines (37 upgrades, six modules, the three new kinds take module slots),
size, factions, variety, adaptive, industry, fortification, high tiers, aircommand and infantry (list
positions), planet battle (strips it). `drive-commander9` measures round 9's battles with Armour Command
off, as it does Infantry Command: with it on, c9's three Quick battles end before any research lands
(the gates slow the early vehicle game), which is section 3's to answer. `drive-grand`'s construction
check allowed two sites of a kind; with the toggle on, cw-1 lays three Watchtower sites at minute 19,
inside the commander's own cap of four (`ROOM_TOWERS`, sites counted), so the check now allows
Watchtowers to that cap.

Left open from section 2: bridging (as the plan says), the reverse on a fall-back (section 3.2), and a
vast four-side save with mines through `save-size.ts` (mines, wrecks and smoke are plain lists beside
the packed tables, so they add bytes in proportion to their count, at most 12 mines a side).

### 2026-12-05: Section 3 built (the commander), stage 2

`src/sim/aiArmour.ts`, behind the toggle and never on Easy (`armourAiOn` and `plays`): without the
toggle, on Easy, in a mission and in an older save every function returns its input (the same array or
object) or does nothing, so those battles replay as before. The four off-hash battles are unchanged.
The hooks are one line each: `ai.ts` (the structure plan, the vehicle mix, the Pioneer, and a field
call beside Infantry Command's) and `aiAir.ts` (the research list at its three call sites, loadouts,
anti-air).

- 3.1, Normal and harder with the toggle: anti-air answers armed aircraft only (`armedAir`; a Recon
  Plane buys no Flak Track). An idle Repair Truck drives to the most hurt own vehicle under 80% within
  12 tiles, each truck its own (`mendHurt`). Loadouts: the difficulty's own modules first, then Side
  skirts and Smoke launchers on tanks, skirts on Bastions, Flame Tanks and APCs, Long barrel and skirts
  on Tank Destroyers, fuel tanks on Buggies and Mortar Carriers; `fitLoadouts` fits the first that are
  open, up to the kind's slots (`armourLoadouts`).
- Research: Heavy assembly after Armour plating, Combat engineering after Heavy plating (each appended
  if the list lacks its anchor). Hard takes Breakthrough after them, and the Bulwark character takes
  Hull-down. Normal takes no doctrine.
- One Armour Works once Heavy assembly is done, after the Infantry School in the plan.
- The mix: Flame Tank at least 4, Bastion at least 2, the Buggy at half (raids still pick their own),
  Tank Destroyers 3 against armour and 1 otherwise, Mortar Carriers 2 against infantry and 0.5
  otherwise, and on Hard an APC while it has fewer than two. Kinds still waiting on research are passed
  over by the commander's own draw (`weighted` reads `unlocked`).
- One Pioneer, once Combat engineering is done and a Works stands, when the vehicle queue is empty
  and the credits clear the line reserve. It lays mines across the main approach, 10 tiles out from
  the yard, one tile apart, nine spots in all. With none left it restocks at the Works or a Repair Bay.
  After that it recovers the nearest wreck within 20 tiles of home with no armed enemy beside it. An
  armed enemy within 6 tiles sends it home.
- Idle Tank Destroyers in the reserve go 8 tiles out on the approach, spread across it, and wait there
  on guard. Being still, they go into ambush.
- APCs: an empty one in the reserve takes the nearest idle Rocketeers or Riflemen within 8 tiles, up
  to four. One with the wave sets them down once it is within 5 tiles of an enemy structure or unit.
- The Smoke screen: on the wave (three or more), 1.5 tiles toward the defence, once the wave's middle
  is within 8 tiles of an enemy defence.
- Hard: the wave's Artillery, Mortar and Missile Carriers attack-move to a point 2 tiles behind its
  body when more than 3 tiles from it (the gun line). A wave of eight or more, with three armed enemies
  within 10 tiles, sends its three fastest vehicles (not guns, APCs or trucks) to attack-move 6 tiles
  round the nearer side of the enemy's body (the flank). Neither reissues an order already in hand.

Left out of section 3: the reverse on a fall-back (a move with the hull held). It needs a movement
rule in `stepAlong`, beyond the commander. Section 3.2's mix change for the extra line kept busy from
1500 credits is also left out, and so is section 4's probe (`scripts/vehicle-probe.ts`).

Tests: a "commander's choices" section in `drive-armour.ts` (30 assertions, 233 in the file). It
checks off and Easy returning their inputs, the research order for Normal, Hard and short lists, the
Works in the plan, the mix weights and the APC cap, the loadouts, trucks to the hurt and not beyond 12
tiles, the mine spots, the Pioneer walking, laying, moving on and running home, smoke near a defence
and not far off, the Tank Destroyer's ambush spot, and APC boarding. The purity scan covers
`aiArmour.ts`.

Ladder (`npm run ladder:fire -- --map random --armour-command`, 150 seeds a match, Quick, standard
size; `ai-ladder.ts` takes `--armour-command` and passes it to its workers): new Hard beats new Normal
in 273 of 300 (91.0%, 95% interval 88-94%), both ways round, and new Normal beats new Easy in 298 of
300 (99.3%, 98-100%). Against the commander without section 3 (`prev`, the same toggle): Normal 55.3%
(50-61%), Hard 66.7% (61-72%). At Quick no side reached Mk II of the development lines in this card, so
the line's marks, the Works and the Pioneer seldom come into play there. What shows at Quick is the
mix, the loadouts, the trucks, anti-air and Hard's gun line and flank.

### 2026-12-05: Section 3 finished, and section 4's probe

The three items left open above: the reverse on a fall-back, the extra line kept busy, and the
vehicle probe. All behind `setup.armourCommand`; the four off-hash battles (`armour-offhash.ts`) hash
exactly as before (22562ff7ba4f6442, 585350e1ad2f5865, f0d38f29036310ac, 588a3d83835b0a74).

The reverse (a rule of the game, not of the commander). Section 3.2 asks for "a move with the hull
held"; the commander has no such order to give, so it is a movement rule in `stepAlong`, and it is the
same for every side, the player's included. An armed ground vehicle hit by direct fire (`ARC_KINDS`, no
splash; the hits that read an arc) remembers where the shot came from for `REVERSE_TICKS` 50
(`Unit.threat`, `[x, y, until]`, set by `noteThreat` in `hurt`). On a plain move order, while it
remembers, within `REVERSE_RANGE` 8 tiles of that point and stepping away from it within the rear arc's
angle (cosine -0.5 or less, `backingOff`), it backs off: its hull faces against its motion, so the front
is held toward the threat, at `REVERSE_SPEED` 0.6 of its speed (the spec gives no figure). A move across
the line of fire, an attack-move, a vehicle beyond 8 tiles or one whose memory has lapsed drives as
before; a lapsed memory is dropped as it is read. The commander's fall-backs (hurt units home, hurt
vehicles to the Repair Bay, a broken wave to the staging point) are plain moves, so they reverse while
in contact and turn and run once out of it. Saves: `migrateArmour` keeps a well-formed memory with the
toggle and drops it otherwise. Decision: 0.6 of the speed with x0.85 in front against x1.3 behind is
close to even on damage taken while backing out of range (0.65 x 1/0.6 = 1.09), and the gun keeps
firing to the front; what it buys is that a vehicle under fire never shows its rear.

The extra line kept busy (aiArmour.ts `busyLine`, Normal and harder). Measured first: every line is
already filled from the difficulty's line reserve (Normal 1000, Hard 400, Brutal 200), so the extra line
stood idle only while the commander saved, for a structure it could not yet queue, for research, or for
a dear vehicle it had rolled. Then, from `BUSY_LINE_CREDITS` 1500, a side with two vehicle lines or more
keeps one vehicle on the queue for each line beyond the first, one a turn: with an Armour Works standing
the dearest Works kind it can pay for (Atomic Tank, Railgun Tank, Bastion), else a Battle Tank. The
first line rests, so the saving still gets there. It runs at the end of the commander's turn, after
every plan that takes back units not yet started (`fund` in aiSites, aiTiers and aiAir): called in the
units step, a structure's saving took the tank back in the same turn, every turn.

The probe: `scripts/vehicle-probe.ts` (`--pace`, `--size`, `--seeds`, `--diff`, `--jobs`, `--minutes`).
DEFAULT_SETUP at the pace, Hard against Hard, one battle per process, stepping one tick at a time so
that every direct-fire hit on a vehicle is measured as it lands (its arc and `armourTakenMul`), sampling
every 5 game seconds otherwise, and the extra lines every tick (the queue empty over 12 ticks, longer
than a Normal or Hard turn, with two lines and 1500 credits). Before (this round's section 3 as merged)
and after, 4 seeds each:

| Target (section 4) | Standard before | after | Long, large before | after |
|---|---|---|---|---|
| Flak Track spend, opponent under 3 armed aircraft (< 6%) | 14.6% missed | 13.6% missed | 14.7% missed | 12.4% missed |
| Repair Trucks mending (35%+) | 11.1% missed | 22.8% missed | 6.0% missed | 8.2% missed |
| Artillery firing (30%+) | 45.0% met | 48.8% met | 6.1% missed | 7.6% missed |
| Artillery idle (under 25%) | 10.1% met | 1.8% met | 39.5% missed | 45.5% missed |
| Battle Tanks with a module (60%+) | 27.8% missed | 37.5% missed | 0.0% missed | 5.9% missed |
| Every Armour Command kind built (Long) | | | APC 23, Mortar 19; no Tank Destroyer, Pioneer or Works: missed | APC 30, Mortar 24; no Tank Destroyer, Pioneer or Works: missed |
| Mean facing multiplier (0.97 to 1.05) | 1.012 met | 1.000 met | 0.940 missed | 0.917 missed |
| Rear share of hits on vehicles on a move order | 56.1% (of 41) | 8.8% (of 57) | 45.9% (of 233) | 12.2% (of 377) |
| Extra lines: queue empty over a turn, 2+ lines and 1500+ | 73.0% | 0.0% | 29.3% | 17.8% |

Battles are short: 15.5 and 15.0 minutes at Standard, 16.4 and 18.2 at Long on a large map, side 1
(the computer seat, with its income bonus) winning 7 of 8 after and all 8 before, so little of the
line's Mk II and none of the tier five comes into play, and four seeds a card are noise for everything
but the clear shifts (the reverse and the lines). What the figures say beyond this round's items:

- The reverse works as meant: hits on vehicles falling back moved from the rear to the front (rear
  56% to 9%, 46% to 12%). It is also why the mean multiplier fell at Long: the facing rule now protects
  more, and the probe counts haulers (heavy vehicles on a harvest order, 29% to 44% of all rear hits),
  so the mean sits under the 0.97 floor there. The spec's band assumed no reverse.
- Flak Tracks are still 12% to 15% of vehicle spend against a sky with no armed aircraft: `armedAir`
  does not reach every path that buys them (the probe counts each Flak Track built; Long still built
  99 to 218). Left open; the place to look is the anti-air plan's callers in aiAir.ts and the
  adaptive and character mixes.
- Trucks mend 8% to 23% of the time, modules reach under 40% of tanks (Long: the paced research lands
  plating late), artillery idles at Long, and at Long no side finished Combat engineering in time for
  a Tank Destroyer, a Pioneer and a Works together. Each is a measured miss for a later pass.

Tests: a "reverse and the extra lines" section in `drive-armour.ts` (25 assertions, 258 in the file):
the memory set by a real hit and never without the toggle; backing off at 0.6 of the speed with the
front held, measured against the same move off; the arc a shot from the threat then strikes (front, not
rear); sideways, attack-move, lapsed and out-of-reach cases; splash, flame, unarmed vehicles and
soldiers leaving no memory; saves keeping it, junk and toggle-off dropping it; `busyLine` off, on Easy,
below 1500, with one line, with fuel short, a tank for the extra line and no second, a Works kind with
the Works.

Ladder (`npm run ladder:fire -- --map random --armour-command`, 150 seeds a match, Quick, standard size,
the four matches the targets need, each both ways round): Hard beats Normal in 274 of 300 (91.3%, 95%
interval 88-95%; before these changes 91.0%) and Normal beats Easy in 298 of 300 (99.3%, 98-100%;
before 99.3%). Three Hard against Normal battles ran to the cap. As at section 3's ladder, no side
reached Mk II at Quick. `campaign:fire` passes (7,713 assertions) and `npm run check` passes.

How to play's Armour Command section says that a vehicle ordered straight back from a shooter that has
just hit it reverses, at 60% of its speed, in place of "one fleeing shows its back".

### 2026-12-06: the late game's heavy vehicles behind Armour Command's gates

`check:deep` failed in `drive-hightiers.ts`, "the late game in a held battle" (a held Normal mirror on
DEFAULT_SETUP, random map, Long pace, seed hold-a, run to minute 35): side 0 fielded no heavy vehicle.
It passed before this round. The cause is section 2.2's gates meeting the late-game commander
(aiTiers.ts `lateGame`, `LATE_HEAVY`). With the toggle the Rail Tank needs Heavy plating, the Rotary
Cannon Autoloaders and the Atomic Tank Combat engineering, and the Rail and Atomic Tanks come only out
of an Armour Works (Heavy assembly). The late game lifted the "match the opponent first" gates and put
the three kinds in the mix, but never told research about them, and the difficulty's order reaches
those marks last. Instrumented minute by minute: side 0 (the Bulwark list) was outmatched from minute
13 to 21, so paced research stood still (the older rule, lifted at tier four's time); from minute 21 it
researched Engines, Entrenching, Assault, Field repair and the Logistics line, and at minute 35 still
had none of Calibration, Autoloaders, Armour plating or Heavy assembly. Its Prototype Works (minute 24)
and Battlefield Command (minute 28) stood; the picker skipped every heavy kind as locked. Off, the same
side had Rotary Cannons at minute 22, since nothing but the structures gated them.

Fix (aiArmour.ts `lateGates`, the last step of `armourResearch`): in the late game, until one LATE_HEAVY
kind is open by research, the missing research of the kind that costs least to open goes to the front
of the list, its line's Mk I first (in this battle Calibration and Autoloaders, for the Rotary Cannon).
Once one is open the list is the difficulty's own again. Nothing changes without the toggle, before
tier four's time, without high tiers, or on Easy (`armourResearch` returns the list as given): the four
off-hash battles hash exactly as before (22562ff7ba4f6442, 585350e1ad2f5865, f0d38f29036310ac,
588a3d83835b0a74). The held battle now has side 0's Rotary Cannon on the line by minute 30.

The test is unchanged. `drive-hightiers.ts` passes on its own, every deep section included (139
assertions). The ladder named in the brief (`--map random --armour-command`) runs without high tiers,
so `lateGame` is never true there and the change cannot show in it.
With high tiers on as well (`-- --map random --armour-command --high-tiers`, 150 seeds, Quick, one way
round) the results are identical before and after the fix: Hard beats Normal 128 to 20 (2 unfinished)
and Normal beats Easy 150 to 0, battle for battle, since Quick battles end at 17 to 19 minutes, before
tier four's time. `npm run check` and `campaign:fire` (7,713 assertions) pass.

### 2026-12-06: a hold holds Brutal's measured wave and the counter-punch

`check:deep` failed in `drive-brutal.ts`, "the air plan with Air Command" (a Brutal mirror on
DEFAULT_SETUP, random map, large, standard pace, seed b-air-2, both sides' `nextAttack` and `nextRaid`
held to tick 12000): the battle ended at minute 12.0 with no Air strike called. Before a6db607 (the
reverse and `busyLine`) it lasted 17.1 minutes and called one.

The attacks were never held, before a6db607 or after. Instrumented wave by wave, every wave in the
battle was Brutal's measured wave (`brutalGo`, round 9 section 3.4: a reserve worth 1.4 times the
defence goes "clock or no clock"), which reads `nextAttack` not at all. At 7506de4 side 1 sent its first
at tick 2036 (minute 3.4) and kept it fed, and side 0 sent its at tick 7643 (minute 12.7) and won at 17.1,
after the Air strike had charged. At a450051 side 1's went at the same tick, side 0's at tick 5329
(minute 8.9), and side 0 won at 12.0. a6db607 only moved the moment side 0's reserve reached 1.4 times
the defence: with either half of it alone the battle ended at 12.5 (the reverse only) or 14.1 (the busy
lines only). With `brutalGo` held, the adaptive commander's counter-punch (aiStrength.ts `counterPunch`,
also clock-free) went instead at tick 7987. The same two paths step past the skirmish's other hold, the
fortified road opening (aiOpening.ts, ladder only), whose `holdUntil` holds the waves through
`nextAttack` ("keeps its army at home until holdUntil"); Defend does the same in missions and planet
battles, which this change leaves alone.

Fix (ai.ts `holding`, state.ts `openingClock`): the commander's own clock never puts the next wave
further off than its first attack, or than an interval with the adaptive jitter from now
(`adaptInterval` varies it by at most TIMING_JITTER). A `nextAttack` beyond both was pushed there to hold
the waves, and while it stands neither the counter-punch nor Brutal's measured wave goes; once the hold
is within that reach they go as before (here from tick 10200). Never in a mission or a planet battle,
which set their own clocks. The fortified road's hold now holds its counter-punch too (it is used only by
`ladder:fire -- --opening-card`, not rerun). `openingClock` is the first attack as `createInitialState` sets it (the
difficulty at the pace and rank, scaled on a larger map, on the character's clock), and
`createInitialState` now reads it, so the two cannot drift. Nothing changes without a hold: the four
off-hash battles hash as before (22562ff7ba4f6442, 585350e1ad2f5865, f0d38f29036310ac, 588a3d83835b0a74),
and sixteen battles with Armour Command on, run to their end or minute 25 (Brutal against Hard both ways, a large Brutal
mirror, Normal against Easy, Easy against Hard at Long pace, the legacy setup, a Grand War at Brutal, no
setup) hash identically before and after. Since no ladder battle holds its attacks, the ladder cannot
show the change and was not rerun.

The test is unchanged. It now lasts 23.1 minutes, both sides build Radar Stations and SAM Sites, and
the Air strike is called 4 times. New section "Brutal: a hold holds" in `drive-brutal.ts` (3 assertions,
about 15 seconds): `openingClock` equals every commander's first attack across 68 setups and
difficulties, and a Brutal mirror whose waves go by minute 6.7 sends none with `nextAttack` held to 15.
`drive-brutal.ts` passes whole, deep sections included (90 assertions; Brutal beats Hard in all eight
battles, at the same minutes as before), as do `drive-armour.ts` (258) and `drive-hightiers.ts` with its
deep sections (139). `npm run check` passes (the Thrash Margin client's typecheck skipped in this
environment, which lacks its `d3-delaunay` package; nothing here touches it), `campaign:fire` included
(7,713 assertions).

### 2026-12-06: section 4's missed targets

A pass at the five targets the probe last missed. Every commander change is in `aiArmour.ts`, behind
`setup.armourCommand` and never on Easy (`armourAiOn`, `plays`), with one-line hooks in `ai.ts`,
`aiAir.ts` and `aiEngineering.ts`. The four off-hash battles hash as before (22562ff7ba4f6442,
585350e1ad2f5865, f0d38f29036310ac, 588a3d83835b0a74).

- Flak Tracks (`quietSky`, `flakGate`, `FLAK_SKY` 3). Every path that queues one was traced by a stack
  on `doQueue`: the anti-air plan (aiAir.ts) and the main vehicle mix, where the adaptive mix adds Flak
  Tracks on its air lean (aiAdapt.ts `mixFor`), a lean with a floor of 0.15 from a Helipad merely
  seen. `armedAir` reached only the first, and with one or two Gunships up the plan still bought one
  Flak Track per aircraft. Now neither path buys one while fewer than three enemy armed aircraft are
  up (the target's own line; Skyhunters, Interceptors and Flak Cannons still answer one or two). The
  character mixes, raids, the basic-tech mix and the late game add none.
- Repair Trucks. Measured per sample: a truck that had driven to a hurt vehicle was called back to the
  wave's middle by the engineering plan on the commander's next turn, and trucks chased the worst hurt
  vehicle across the field. Now a truck with a hurt own vehicle within `REPAIR_TRUCK_SEEK` stays
  (`truckStays`, read by aiEngineering.ts); `mendHurt` takes trucks that are driving as well as idle
  ones, picks the nearest badly hurt vehicle (under 90%, the more hurt counting as nearer,
  `TRUCK_REACH` now 20) and keeps after it; and a hurt vehicle idle in the reserve drives to a truck
  within `TO_TRUCK` 15 (section 3.1's "goes to the nearest truck").
- Modules. The tank's armour-command loadout gains the extra fuel tank (Engine tuning). At a paced size
  Engine tuning leads the research list (`paceLead`), and paced research, which stands still while a side
  is outmatched, lets Engine tuning through until a tank module is open (`behindResearch`): at Standard
  the weaker seat researched nothing all battle and built every tank bare.
- Every kind at Long. On Hard and Brutal at Long and Epic, Heavy assembly, Armour plating and Combat
  engineering follow Engine tuning at the head of the list, each taken once its structures and its era
  allow. Plating is in the lead because without it the Flame Tank (gated on plating) fell from 50 built
  in eight battles to one, and as a Mk I mark it counts toward the era door Combat engineering waits
  behind. Normal keeps its own order after Engine tuning: with the marks leading for Normal too, the held
  Normal mirror at Long in `drive-hightiers.ts` stood no Prototype Works or Battlefield Command by minute
  35. Quick is unpaced and keeps its list, so the ladder below cannot show this change.
- Artillery at Long (`sorties`, Hard, Long and Epic only). Measured: two guns in three in the reserve
  sat idle at home with no wave out (waves come half as often at Long; the gun line steers only guns in
  a wave). Between waves two or more idle guns now attack-move to a tile inside their range of the
  enemy structure or armed ground unit nearest home within 70% of the way to the enemy's home, if no
  enemy defence reaches the spot and fewer than four armed enemies stand round it; a gun with an armed
  enemy within 4.5 tiles falls back home. On a large map there is seldom anything that close.

Also fixed, found by the whole-battle save test in `drive-armour.ts`: `migrateEvents` (events.ts)
dropped a save's battlefield events whenever the events' stream seed was negative, which `rng.ts`
`next` makes about half the time (only the first seed is stored unsigned), so the reloaded battle
differed from the live one. Any 32-bit integer seed is now kept exactly. It showed only because these
changes moved the battle to an ending with a negative seed; `drive-variety.ts` checks it.

The probe gained one figure, reported beside the old one, not in its place: the facing mean on armed
vehicles alone (haulers and trucks left out), since the last entry put the low mean at Long down to
haulers. That guess was wrong: armed vehicles alone read lower still (0.875 at Long, 0.939 at
Standard), since haulers on a harvest order take rear hits that pull the mean up. The facing band is
not among this pass's targets; the reverse, which keeps fronts to the shooter, is why it sits low.

Probe, Hard against Hard, 8 seeds each (`vehicle-probe.ts --seeds 8`), before (as merged at PR 84) and
after:

| Target (section 4) | Standard before | after | Long, large before | after |
|---|---|---|---|---|
| Flak Track spend, quiet sky (< 6%) | 12.2% (14 of 16 sides) missed | 0.5% (15 of 16) met | 12.1% (13 of 16) missed | 0.0% (16 of 16) met |
| Repair Trucks mending (35%+) | 22.9% of 205 missed | 15.2% of 257 missed | 8.5% of 2876 missed | 23.9% of 1719 missed |
| Artillery firing (30%+) / idle (< 25%) | 46.9% / 1.6% met | 40.1% / 5.0% met | 7.7% / 40.6% missed | 12.5% / 34.6% missed |
| Battle Tanks with a module (60%+) | 37.8% (31 of 82) missed | 58.4% (45 of 77) missed | 25.7% (151 of 587) missed | 86.8% (421 of 485) met |
| Every Armour Command kind built (Long) | | | TD 7, APC 47, Mortar 39, Pioneer 0, Works 2 sides: missed | TD 27, APC 40, Mortar 37, Pioneer 8, Works 9 sides: met |
| Mean facing multiplier, all hits / armed only | 1.011 / - | 1.019 / 0.939 | 0.912 / - | 0.912 / 0.875 |
| Battle length (avg) | 14.8 min | 15.5 min | 20.1 min (one 44.2) | 16.5 min |

Left open, measured misses:

- Trucks at Standard: about 200 truck samples a card (6 to 11 trucks in 8 battles), and intermediate
  cards of this pass read 14% to 23% with the same rules, so the drop from 22.9% is within the noise; it is
  a miss either way. At Long about a third of truck samples have no hurt vehicle anywhere, and most of
  the rest are trucks (speed 0.085) driving after a wave's vehicles; 35% would need the wave to wait for
  its trucks, or hurt vehicles to leave the wave for them.
- Modules at Standard: 58.4% of 77 tanks, inside the noise of 60% but under it. The tanks built bare are
  the ones finished before the Research Lab stands (minute 6 to 13).
- Artillery at Long: sorties moved firing from 7.7% to 12.5% and idle from 40.6% to 34.6%. Between waves
  on a large map nothing of the enemy's is usually within reach; most of the rest is guns marching with a
  wave across the map. 30% firing at Long would need a different plan for the guns, not a tune.

Ladder (`npm run ladder:fire -- --map random --armour-command`, 150 seeds a match, Quick, standard
size, both ways round): Hard beats Normal in 276 of 300 (92.0%, 95% interval 89-95%; before 91.3%) and
Normal beats Easy in 298 of 300 (99.3%, 98-100%; before 99.3%). With `--high-tiers` as well, Hard against
Normal: 128 to 21, one unfinished (85.3%, as before). At Quick only the Flak gate, the trucks and the
fuel tank apply; the research and sortie changes are paced or Long only.

Tests: a "section 4's targets" section in `drive-armour.ts` (18 assertions, 276 in the file): the Flak
gate off, on Easy, under and at three armed aircraft (a Recon Plane not counted); a truck staying
beside a hurt vehicle and following the wave beside none; a driving truck turning for the hurt; a hurt
reserve vehicle driving to a truck within 15 tiles and not beyond; the research lead at Quick, Standard,
Long on Hard and on Normal, off and on Easy; the mark let through behind; sorties at Long on Hard, not at
Standard or on Normal, and the fall-back. `drive-armour.ts` (276), `drive-brutal.ts` with its deep
sections (90), `drive-hightiers.ts` with its deep sections (139), `campaign:fire` (7,713 assertions) and
`npm run check` pass (run in two parts: the steps up to Fireline's suite, then Fireline's `drive --fast`,
352,038 assertions, its campaign check and `drive:planet`, 33,564, as `scripts/check.sh` runs them).
