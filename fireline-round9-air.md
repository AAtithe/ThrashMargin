# Fireline round 9: Air Command and a harder commander

Started 2026-12-05. Two complaints from the owner: the air war is thin and the computer barely uses it,
and the computer is too easy even on Hard and leaves much of its army at home. Asked for: more air
units and ideas, research that makes them harder to reach, and a commander that flies and commits
its whole army.

## 1. What the audit measured (before)

Probe: `packages/fireline/scripts/ai-probe.ts` (computer against computer, sampled every 30 game
seconds). Hard against Hard, side 1 with Hard's income bonus:

| | Quick, standard map | Standard pace | Quick, large map | Long, large map |
|---|---|---|---|---|
| Upgrades researched | 0.0 | 3.5 | 0.6 | 7.2 |
| Aircraft alive (avg) | 1.07 | 0.78 | 2.96 | 2.5 |
| Aircraft parked | 75% | 80% | 73% | 77% |
| Strikes per battle | 3.8 | 3.6 | 11.2 | 5.0 |
| Ground army not in a wave, near home | 50% | | 44% | 69% |

Hard's play against Normal's at equal income, Quick, 12 seeds: 5 wins, 4 losses, 3 unfinished. Hard's
edge is almost entirely its +25% income. Ladder: Hard beats Normal 65.3%.

Root causes, in order of weight:

1. **No research at Quick.** Unpaced research in `airPlan` waits for `!saving`, which stays true until
   every planned Helipad stands (3 to 4 on Hard); the commander averages 1.7. Normal is caught too.
2. **Waves run on the clock only** (`ai.ts`, `s.tick >= mem.nextAttack`). A full reserve never
   launches early; reinforcements also wait for the clock. Holds (`holdWave`, `brace`,
   `adaptSiegeHold`, any armed enemy within 15 tiles of the yard) delay further.
3. **One shared strike timer** (`strikeInterval`, 1200 ticks on Hard) for gunships and bombers. A
   gunship rearms in about 10 seconds and then sits on its pad; aircraft never support a wave or
   defend the base (only Interceptors do).
4. **Air gates.** `armyReady` (head count, aircraft not counted in `armyValue`), `based` (four
   turrets on Hard from the unscaled difficulty), and `queueStructure` only acting on an empty
   building queue, so Helipads lose to the commander's own structure plan.
5. **Defences over army.** Twelve defensive structures on large maps; the second War Factory idle
   about 80% of the time (`EXTRA_LINE_RESERVE`).
6. **Hard's play equals Normal's.** The wave logic, holds and gates are the same at every difficulty.

## 2. Air Command (new content, a setup toggle)

`setup.airCommand`: on in `DEFAULT_SETUP` and `grandSetup`, off in `LEGACY_SETUP` and for any save
without the key, so faithful games and old saves play exactly as before. Needs advanced tech and the
development lines research mode (the line below is a battle line); `normaliseSetup` turns it off
otherwise. Missions never have it.

### 2.1 A research line: Air Command

A toggled battle line on the Fortification pattern (`BattleLineId`, `linesFor`), never added to
`LINES` (War for the Planet reads those). Eras place its marks automatically.

| Mark | Name | Unlocks / does |
|---|---|---|
| Mk I | Jet engines | The Airfield and the Strike Fighter |
| Mk II | Radar networks | The Radar Station, the SAM Site, the Mobile SAM and the Warhawk |
| Mk III (doctrine) | Air superiority | Strike Fighters and Interceptors +20% damage; Interceptors scramble at any enemy aircraft inside friendly radar cover |
| Mk III (doctrine) | Electronic warfare | The Jammer; enemy radar inside a Jammer's field is blinded |

Costs sit above the Air line's (Mk I 2500, Mk II 3500, Mk III 4500; paced and era scaling apply as
for every line).

### 2.2 Deeper gating of the existing aircraft (with the toggle)

A generic optional `research?: UpgradeId` on a unit or structure spec, checked in `unlocked`/`canQueue`
(and replacing the hard-coded Point Defence check). With Air Command on:

- Bomber and Firebrand need Air frames (Air line Mk I).
- Heavy Bomber needs Avionics (Air line Mk II).
- Interceptor needs Jet engines.
- Gunship, Kestrel, Recon Plane and Troop Carrier stay open at the Helipad: early air stays in reach,
  heavy air is earned.

### 2.3 New structures

| Structure | Size | Cost | Does |
|---|---|---|---|
| Airfield | 3x3 | 2500 | Four aircraft places; rearms ×0.7 time and mends twice as fast as a Helipad. Jets (Strike Fighter, Jammer) base only here; anything else may use either. Grants the Air strike power. |
| Radar Station | 2x2 | 1200 | Reveals enemy aircraft (not ground) within 18 tiles through the fog; extends friendly scramble cover (with Air superiority); warns side 0 of incoming aircraft. Needs power. |
| SAM Site | 2x2 | 1400 | Long-range anti-air: missiles, range 11, high damage, slow reload; air only. |

### 2.4 New aircraft and vehicle

| Kind | Role | Notes |
|---|---|---|
| Strike Fighter | Jet multirole | Fast; anti-air missiles against aircraft and rockets against the ground (an optional second weapon used when the target flies); Airfield only. |
| Warhawk | Attack helicopter | Heavy anti-armour missiles, strong against vehicles, weak against infantry; tougher than a Gunship, slower. |
| Jammer | Electronic warfare jet | Unarmed. Enemy anti-air (flak, missiles, bullets at aircraft) inside its 5-tile field does ×0.6 damage; enemy radar there sees nothing. Airfield only. |
| Mobile SAM | Ground anti-air vehicle | Range 9 missiles, air only; follows the army. |

### 2.5 Air strike (support power)

Granted by the Airfield in an advanced skirmish with Air Command: a pair of fighters enters from the
side's map edge, makes one strafing pass over a scouted point and leaves. Shot at by anti-air on the
way. Cooldown 4:00.

## 3. A harder commander

### 3.1 For every difficulty (bugs, not tuning)

- Research no longer waits for the last planned Helipad.
- Helipads and the Research Lab join the commander's own structure plan instead of waiting for an
  empty building queue.
- Aircraft count in `armyValue` (they win fights).

### 3.2 Hard and above (tuning)

- A wave launches when the reserve reaches the wave's size, not only when the clock is due;
  reinforcements stream to the front once a few have gathered.
- Shorter holds; a lone scout near the yard does not cancel a wave.
- Strikes by kind, each on its own short timer or when full; gunships fly with the wave and answer an
  attack on the base; bombers go for production and refineries; Interceptors escort bombers.
- More aircraft (by the scaled plan), fewer static defences, earlier third refinery, the second
  factory kept busy.

### 3.3 Air Command for the commander

Normal and Hard research Air Command; build the Airfield, Radar Station and SAM Sites when the
opponent flies; field Strike Fighters for air superiority, Warhawks against armour, Mobile SAMs with
the army, a Jammer with each bomber strike on Hard; call the Air strike on the heaviest scouted
concentration.

### 3.4 Brutal: a difficulty the owner should not beat

The owner asked for a setting they would not expect to win. A fifth difficulty above Hard, `brutal`,
for skirmishes (and Grand War), not the campaign. Two layers, both stated plainly in the lobby so the
player knows what they are facing:

- Best play: Hard's round 9 commander with every hold and patience cut further, decisions every tick,
  the full air plan (Air Command researched first, fighter cover, escorted bombers, Air strike),
  research never paused while behind, waves sized to beat the defender's measured strength, focus fire
  on the weakest exposed target, retreat and repair of damaged units, multi-prong attacks on large maps.
- Open advantages: income ×1.6 (Hard ×1.25), production and research ×0.8 time, starting credits
  +50%, and the opponent's base known from the start (no scouting needed). No hidden cheats beyond
  what the lobby lists.

Target: Brutal beats Hard at least 95% both ways round over 150 seeds, and beats Hard by a wide
margin in time to win. Every `Record<Difficulty, …>` table gains a `brutal` row; saves and setups
with an unknown difficulty still read as before.

## 4. Targets and checks

- Ladder (`ladder:fire`, 150 seeds per match): Hard beats Normal at least 80% both ways round (from
  65%); Normal beats Easy stays about 99%.
- Probe, Hard, Quick and Long: upgrades above zero at Quick; aircraft parked under 50%; strikes per
  battle at least doubled; share of army near home and out of any wave clearly down.
- Campaign: `campaign:fire` and `sweep:fire` stay winnable at every difficulty (missions keep their
  commander unless a change is clearly a bug fix).
- `npm run check`, `check:deep`, `drive:fire`, `tours -- fireline`, `check:ui fireline`.

## Build log

### 2026-12-05: Section 2 built (Air Command)

Section 2 is built as specified, behind `setup.airCommand`. The toggle follows the High tiers pattern:
`normaliseSetup` turns it on only for an explicit `true` with advanced tech and the development lines,
so a setup or save without the key reads as off whatever the base, and junk reads as off. It is on in
`DEFAULT_SETUP` and every Grand War preset, off in `LEGACY_SETUP`, and `airCommandOn` is false in every
mission. The lobby has an Air Command field beside High tiers (greyed without development lines), the
Orders summary names it, and How to play has a short section.

The line. `aircommand` is a sixth (or, with Fortification, seventh) battle line in `linesFor`, never in
`LINES`, so War for the Planet and the computer's research plan never see it. Jet engines costs 2500,
Radar networks 3500, each doctrine 4500, with research times 900, 1100 and 1300 ticks; pace and era
scaling apply as for every line. Jet engines asks for a Research Lab and a Helipad, the later marks
also a Tech Centre, as the Air line does.

The gate. Unit and structure specs carry an optional `research`, read by `unlocked` through
`researchMissing` (state.ts), so `canQueue`, the build window, the build plan and the stat card all
share one answer. Point Defence now carries `research: 'pointdef'`, and the three hard-coded checks
(commands.ts, Sidebar.tsx, buildPlan.ts) are gone. The older aircraft are gated by
`AIR_COMMAND_GATES`, read only while Air Command is on: Bomber and Firebrand need Air frames, the Heavy
Bomber Avionics, the Interceptor Jet engines. The Gunship, Kestrel, Recon Plane and Troop Carrier stay
open.

Numbers and decisions, each one mine where the plan left a gap:

- Airfield: 3x3, 2500 credits, 220 ticks to build, 1400 hp, 60 power, needs a War Factory and an
  Uplink as well as Jet engines. Four places, laid out two by two. It also builds aircraft
  (`ALSO_PRODUCES`), so each Airfield is another air production line. Rearm time is the Helipad's
  times 0.7 (after Air frames, which multiplies as before) and it mends twice the Helipad's hp per
  mend. A jet coming off a Helipad's line flies to an Airfield with room; a jet may be queued only
  while the Airfields have a free place for it (`jetRoom`) as well as there being any place at all.
- Radar Station: 2x2, 1200, 600 hp, 50 power, needs an Uplink. Range 18 tiles from its centre. It
  shows enemy aircraft only, never ground units and never stealth aircraft (the Shadow Bomber). It
  needs power and is blind while an enemy Jammer's field covers it. The reveal is drawn for side 0 in
  the renderer and the minimap; the simulation reads radar only for Air superiority's scrambles and
  for the warning ("Radar: enemy aircraft inbound.", at most every 30 seconds).
- SAM Site: 2x2, 1400, 700 hp, 40 power, needs a War Factory. Missiles of 120 damage, range 11,
  reload 4.5 seconds, aircraft only.
- Strike Fighter: 1600 credits, 260 hp, speed 0.3 (the fastest aircraft), rockets (36, range 4.5) at
  the ground and air-to-air missiles (50, range 5.5) at aircraft through a new optional `weapon2`.
  It looks for aircraft first, fires whichever weapon reaches the target, shares one magazine of 8
  loads and one reload. Strafe role, so it guards the ground near its Airfield like a Gunship.
- Warhawk: 1800 credits, 480 hp (a Gunship has 320), speed 0.1, rockets of 75 every 2.8 seconds. It
  fires the rocket kind rather than the missile kind, so it hits armour at 115% and infantry at 30%
  without Point Defence, shelters or counter-battery treating it as a missile. Built at the Helipad.
- Jammer: 1500 credits, 300 hp, speed 0.26, unarmed, a scout-role jet with 16 loads of fuel. Only
  while aloft (not parked) it weakens enemy anti-air fired from inside its 5-tile field to 60%:
  every weapon that reaches the air, bullets included, judged by where the shooter stands when it
  fires, and only against aircraft. A Radar Station inside the field sees nothing, and an aircraft
  inside it does not show on enemy radar.
- Mobile SAM: a light vehicle from the War Factory, 1100 credits, 300 hp, speed 0.09, missiles of 75,
  range 9, every 4 seconds, aircraft only.
- Air superiority multiplies the damage of Strike Fighters and Interceptors by 1.2, Air strike planes
  included. A parked Interceptor that finds nothing inside its usual scramble range takes the nearest
  enemy aircraft its team's radar shows, and its leash reaches as far as that radar cover.
- Air strike: granted by an Airfield (with Air Command; the Airfield cannot exist without it), cooldown
  2400 ticks. Two Strike Fighters, 1.2 tiles apart, enter at the map edge nearest the side's base,
  fly straight over the point and out at the far edge, then leave the game without a wreck or a loss.
  Each carries 5 rockets at 1.5 times damage, fired every 6 ticks at the enemy nearest the point
  within 3 tiles while it is ahead of the plane and in reach. They take no orders, belong to no pad
  and take no aircraft place; anti-air shoots at them like any aircraft. Side 0 must call it on
  scouted ground. The computer never calls it (its power code names its powers), and the support bar
  hides it without Air Command.
- No Ashen variants: both armies field the same Air Command kinds.
- The new items close their lists (Structures, Vehicles, Air) so no older item moves.

The computer was not touched (no `src/sim/ai*.ts` file changed). It can still build a Bomber,
Interceptor or Heavy Bomber only after the research, which in a battle with Air Command it never
starts, so with the toggle on it simply does without them until the commander work in section 3.3.

Tests. `scripts/drive-aircommand.ts` (14 sections, inside `npm run drive`; its whole computer battle is
a deep section): the toggle's defaults and migration, every gate refused with the same state object,
the doctrine fork, the Airfield's places, jet basing and faster rearm and mending, radar against
aircraft, ground units, range, power, stealth and a Jammer, the SAM Site's and the Mobile SAM's reach
and air-only fire, the Strike Fighter's two weapons and Air superiority, the Warhawk against armour and
infantry, the Jammer's 60% measured on a real SAM hit, the Air strike (refusals, the pass, leaving,
anti-air, exact replay), the radar scramble, saves mid-strike and junk sorties, off against absent for
four minutes of a computer battle, and a whole computer battle with Air Command on replayed
byte-identically. Toggle off is the old game: four 20-minute computer battles (the legacy setup, the
default with Air Command off on plains and on a random map, and classic research) hash identically,
setup aside, in the tree before this work and after it.

Results on this branch: `scripts/drive-aircommand.ts` alone 150 assertions, 0 failed; `npm run drive --
--fast` 351,210 assertions, 0 failed; `campaign-check` 7,713, 0 failed; `drive:planet` 33,564, 0 failed;
`check:ui fireline` 32 of 32. The Thrash Margin client typecheck in `npm run check` could not run here
(its `node_modules` is not installed on this machine), so the full command was run step by step for
Fireline, the shared copies and the API entry points. Not run: `check:deep`, `drive:fire`'s full sweep,
`ladder:fire`, `sweep:fire` and the tours; this work changes no AI, balance or tour.
