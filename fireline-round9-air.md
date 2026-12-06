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

### 2026-12-05: Section 3.1 and 3.2 built (a harder commander)

Sections 3.1 and 3.2 are built in the computer's own files (`ai.ts`, `aiAir.ts`, `aiScale.ts`,
`aiStrength.ts`, `aiTiers.ts`). Section 3.3 is not built. Everything here, the bug fixes included, is
behind a setup toggle, `setup.sharpCommander`, read through `sharpOn(s)` (`aiScale.ts`), on the pattern
of round 7's adaptive commander: on in `DEFAULT_SETUP` and the lobby (no lobby field), off in
`LEGACY_SETUP` and in the Grand War presets (which were balanced before it, like characters and events),
and absent or junk reads as off, so every older setup and save plays exactly as before. It is never on in
a campaign mission or a War for the Planet battle. Off is the earlier battle byte for byte: the 15 battles
`drive-size` pins against the build before round 6 match, and five `DEFAULT_SETUP` battles with the toggle
off (Hard, Normal and Easy, a large map, Standard pace, three sides) hash identically to the tree before
this work. Without the toggle `airPlan` runs its old steps 3 and 4 verbatim (`aircraftAndResearchBefore9`).
Small edits outside the commander's files: the setup field (`rules.ts`, `normaliseSetup` in `state.ts`,
the lobby's default in `SkirmishSetup.tsx`), four optional counters on `AiMemory` (`types.ts`), and
`migrateState` keeping `researchFor` with the toggle on. `ladder:fire` takes `--sharp on|off` (on by
default; off is the commander before round 9).

Bug fixes (3.1), every difficulty, with the toggle:

- Armed aircraft count in `armyValue` (`aiStrength.ts`). They were left out, so a side's Gunships and
  Bombers were worth nothing to its own sense of strength and the enemy's were invisible to it.
- Research no longer waits for the last planned Helipad. `saving` now means only that the Research Lab
  or the first Helipad is still missing. Research and aircraft take turns (the next upgrade comes first
  while there are fewer upgrades than aircraft), and Normal and Hard save for it through
  `mem.researchFor`, the paced commander's saving target, which now also holds back the commander's
  other spending. `migrateState` keeps `researchFor` with the toggle on for the same reason (it dropped
  it outside paced battles, and a save then failed to migrate to itself). In a paced battle
  `researchFor` stays paced research's own target: the commander never saves for an aircraft there.
- The Research Lab and Helipads join the commander's own structure plan (`airStructures`, read by
  `nextStructure` just ahead of the turrets) under the same gates as `airPlan`, instead of waiting for
  an empty building queue that the structure step kept full.
- The airlift picked any idle unit that can ride something (`canRide` without the carrier), so a
  commander with tanks idle nearest the pad chose them, none could board a Troop Carrier, and no airlift
  flew. It now asks `canRide` with the carrier.
- A high-tier aircraft wanted with every Helipad place taken gets a Helipad more, up to six
  (`aiTiers.ts`), as an Interceptor does. Once research stopped holding the ordinary aircraft back,
  they filled the pads and no Stratos or Strike Drone found room (`drive-hightiers` caught it).

Tuning (3.2), Normal and Hard; Easy is unchanged:

- Waves. With a full reserve, a wave goes once half the attack interval has passed (`earlyWave`), not
  only when the clock is due. During an attack, recruits stream to the wave's centre in groups of five
  (Normal) or four (Hard) instead of waiting for the next timer. A threat near the yard holds a wave
  only when the enemy ground force there is worth at least 700 (Normal) or 1200 (Hard) credits, inside
  18 tiles rather than 15, so a lone scout no longer cancels a wave. Hard's holds (`holdWave`, brace,
  the siege hold) last half as long.
- Air. Each kind has its own strike timer (Gunships 900 ticks on Normal and 150 on Hard, Bombers 1500
  and 700) instead of the shared one. Gunships fly with the attacking wave (an attack-move kept on its
  centre while it has rockets) and answer an attack on the base (an armed enemy within 15 tiles of the
  yard, or a structure hit in the last six seconds); a single ready Gunship joins an attack already in
  progress rather than waiting for a full group, which before left a full Gunship on its pad in about a
  third of samples. Hard's Bombers add the worth of what they hit (War Factory and Refinery 2.5,
  Barracks, Power Plant and Tech Centre 1.5, Helipad 1), and a parked Interceptor escorts them.
- Hard's base. About a third of the planned turrets (at least one), two more refineries, up to six
  haulers, one rocket turret instead of two, three walls instead of five, and the second War Factory
  kept busier (its credit reserve 400 instead of 1000). Variants measured against Normal at 150 seeds,
  Hard on seat 0: gunship groups of three, 77%; earlier waves with streams of three, 77%; turrets at
  0.35, 84%; that plus no walls or rocket turrets, 85%; turrets at 0.35 with two more refineries and six
  haulers, 87% (adopted). The fortified-road side (`aiOpening.ts`, a scripted turtle used only by the
  harness) keeps Hard's earlier defences, since its own turrets stand on its road.

Measurements were taken before the merge with Air Command (so with Air Command absent). Probe
(`scripts/ai-probe.ts`, `DEFAULT_SETUP`), Hard against Hard, side 1 (Hard's income bonus), before and
after, on the same seeds. "Strikes" adds the new support sorties to hauler and bomber strikes; the probe now reads both
from the commander's own counters.

| | Quick, standard map (8) | Quick, large map (4) | Long, large map (3) |
|---|---|---|---|
| Upgrades researched | 0.0 / 0.2 | 0.4 / 1.4 | 7.2 / 5.5 |
| Aircraft alive (avg) | 1.07 / 0.63 | 2.89 / 2.27 | 2.47 / 2.33 |
| Aircraft parked | 75% / 45% | 72% / 56% | 77% / 49% |
| Strikes per battle | 3.8 / 7.1 (2.3 + 4.8) | 12.0 / 12.8 (6.0 + 6.8) | 5.0 / 11.0 (9.3 + 1.7) |
| Strikes per minute | 0.15 / 0.41 | 0.31 / 0.58 | 0.26 / 0.59 |
| Not in a wave, near home | 50% / 34% | 46% / 29% | 69% / 64% |
| Defensive structures | 5.6 / 1.2 | 13.1 / 4.1 | 11.7 / 5.0 |
| Refineries | 2.1 / 3.0 | 4.5 / 5.0 | 3.8 / 4.6 |
| Battle length (min) | 25.8 / 17.4 | 39.2 / 22.1 | 19.5 / 18.7 |

Hard (seat 1) against Normal, Quick, 8 seeds: upgrades 0.1 / 0.2, parked 79% / 54%, strikes 4.3 / 6.2,
not in a wave near home 50% / 42%, battles 28.4 / 19.8 minutes. Normal mirror, Quick: upgrades 0.2 and
0.0 / 0.5 and 0.1, parked 82% and 87% / 80% and 77%, strikes 2.3 and 1.0 / 6.2 and 4.2. Hard on seat 0
against Normal at equal income, Quick, 12 seeds: 5 wins, 4 losses, 3 unfinished before; 8, 3 and 1
after.

Ladder (`ladder:fire --map random`, 150 seeds per match, before / after):

| Seat 0 against seat 1 | Before | After |
|---|---|---|
| Hard against Normal | 67-83 | 130-19 (1 unfinished) |
| Normal against Hard | 19-130 (1 unfinished) | 0-150 |
| Normal against Easy | 150-0 | 150-0 |
| Easy against Normal | 3-147 | 0-149 (1 unfinished) |
| Normal mirror | 59-90 (1 unfinished) | 68-82 |
| Hard beats Normal, both ways round | 65.7% (60-71) | 93.3% (91-96) |
| Normal beats Easy, both ways round | 99.0% | 99.7% |
| Unfinished | 2 | 2 |

At Standard pace (`--pace standard`, 150 seeds per match, before / after): Hard on seat 0 against
Normal 90-60 / 136-13 (1 unfinished), Normal on seat 0 against Hard 1-148 (1 unfinished) / 0-150.
Hard beats Normal 79.3% / 95.3% both ways round; Normal beats Easy 100% / 100%. Hard's depth (Mk II
reached) 79% / 83%.

Against the targets: Hard beats Normal well past 80% at both paces, Normal still beats Easy every
time, and unfinished battles did not rise. Upgrades at Quick are above zero for Normal and Hard but
small, because the battles are now short (17 to 20 minutes between Hard sides at Quick): research
still lands only once the Lab and a pad stand and the army is ready. Aircraft parked fell below 50%
in the Hard mirror at Quick and on the long large map, but stayed at 54% against Normal and 56% on the
quick large map, partly because Interceptors wait on their pads by design until enemy aircraft come.
Strikes per battle more than doubled on the long large map and nearly doubled on the quick standard
map; on the quick large map the count per battle rose only from 12.0 to 12.8 because the battle is
little more than half as long, and per minute it nearly doubled. The share of the army out of any wave
near home fell by 15 to 17 points at Quick but only 5 on the long large map, where upgrades also fell
(7.2 to 5.5); that column is three seeds and the weakest result here.

Campaign. `campaign-sweep` (every scripted plan at Easy, Normal and Hard; 279 battles) gives the same
wins as the untouched tree in every cell, as it must with the tuning gated off in missions;
`campaign-check` 7,713 assertions, 0 failed.

Tests. `scripts/drive-commander9.ts` (inside `npm run drive`, 22 assertions, about half a minute): the
toggle's defaults, migration and junk, never in a mission; off writing none of the new memory in twenty
minutes of Hard against Hard; the airlift choosing infantry only and loading a Troop Carrier with tanks
idle nearer the pad; and with it on, Hard and Normal battles at Quick finishing with research and with
strikes and sorties flown, exact replay, and a save at minute ten loading as the same battle and playing
on exactly. `drive-size` and `drive-planet-battle` strip the toggle's off value from their pinned hashes,
and the setup key-order and empty-setup checks list it after `airCommand`. `drive-fortification`'s Long battle states the toggle off (Hard
won before Normal ever shelled its line); every other check builds its setup without the toggle, so it
plays the commander it was written for. Not covered by a check: the tier plan's extra Helipad (`drive-hightiers`
runs without the toggle).

Checks after merging with Air Command: `npm run check` passes (Fireline's drive 351,236 assertions, the
campaign 7,713, War for the Planet 33,564, every other suite clean). `npm run check:deep`: the 12 pinned
battles before round 6 that carry a setup fail in `drive-size`, with the same hashes on the Air Command
tree before this work was merged (7e240c1), so they are Air Command's to re-pin, not this toggle's; with
the toggle off this tree plays those battles byte for byte as that tree does, and the three battles
without a setup match.

### 2026-12-05: Section 3.4 built (Brutal)

Brutal is a fifth difficulty, `brutal`, above Hard. In a skirmish it is level 9 of the lobby's enemy
commander picker (rank 9, `play: 'brutal'`, carrying exactly Brutal's advantages); in Grand War it is the
fourth card of the rival commanders' picker, whose blurb lists the same advantages. Choosing it in the
skirmish lobby shows, under the picker, "Brutal's advantages, all of them: income ×2; production and
research in three quarters of the time; double the starting credits; knows where your base is from the
start." There are no others. The numbers live once, in `BRUTAL` and `BRUTAL_ADVANTAGES` (rules.ts).

The advantages are larger than the plan's (income ×1.6, 0.8 of the time, +50% credits). With the plan's
numbers Brutal already beat Hard 300 of 300, but it was not the hardest setting: against a Hard
opponent on the base-income seat, Marshal (level 8: Hard's play, income ×1.8, double credits, builds 30%
faster, attacks sooner) won in a median 6.0 minutes and Brutal in 6.9, and Brutal from side 0 against
Marshal on side 1 won only 50 of 150. A ninth level easier to face than the eighth would defeat the
purpose, so the advantages were raised until Brutal outdoes Marshal on every count: now it wins that
same match 140 of 150 (93%), and crushes Hard in a median 5.1 to 5.2 minutes. `drive-ranks.ts` holds
all nine levels to the rising order again.

Where it is not. The campaign has its own type now, `CampaignLevel` (Easy, Normal, Hard), so Brutal
cannot be a campaign level: a campaign save naming it reads as Normal, `scaleMission` returns the mission
as written, and a mission spec naming it plays Normal. War for the Planet is not offered it either (its
setup page filters it out, the server reads only Easy, Normal and Hard for a war, and a planet save
already refused anything else); its three Difficulty tables carry Hard's numbers in the Brutal row only
so the types close. A skirmish save from before Brutal reads exactly as before, and an unknown difficulty
still reads as Normal.

The advantages. `brutalSide(s, owner)` (state.ts) is true for a computer side of a battle at Brutal, and
for side 0 only when the harness's autopilot plays it at Brutal (the ladder); never a mission or a planet
battle, and never a side 0 the player commands. Such a side's refineries pay 2 (`sideIncome`), it builds
at 4/3 (`rankBuildRate`, three quarters of the time), its research runs at 4/3 (`researchStep`), and it
starts with double the credits (`brutalCredits`, rounded to the hundred as a level's are). The base knowledge needs no
new rule: every commander already reads the whole map (a stated rule of the game, said on every lobby
card), and Brutal's commander aims at the player's Command Yard from its first decision; the harness checks
that at tick 0.

The commander. Brutal plays the sharper commander whatever the setup says (Grand War's presets leave it
off), decides every tick (`period: 1`), and takes everything Hard's play has: every check that gave Hard
something more now reads `hardPlay` (Hard or Brutal). Its own rows in every table cut holds and patience
further (patience 0.25, threat worth 1800, line reserve 200, stream 3), retreat and repair sooner (units
under 40%, vehicles to the Repair Bay under 60%, structures repaired under 80%), raid sooner and fly
harder (three Helipads, gun strikes every 120 ticks, bomb strikes every 500). Beyond the tables, all of it
Brutal's alone:

- Waves sized against the defender: the price of the target team's army and its armed structures. A
  reserve worth 1.4 times that goes at once, clock or no clock (from half way to the first attack; but
  never through a hold, a next attack pushed past the commander's own clock: 2026-12-06, ai.ts `holding`); one
  worth under 0.9 of it waits, within its patience, for more.
- Focus fire: each wave member fires on the weakest enemy unit already in its reach (least health for
  the damage its weapon does to it), so damage kills rather than spreads; never a chase.
- On a map larger than standard, a wave of ten or more comes in two prongs, the second half by a point
  ten tiles to one side of the target.
- Research is never paused while behind.
- With Air Command on: the Air Command line first in its research (Jet engines, Radar networks, Air
  superiority; in practice Jet engines comes as soon as a Helipad stands, so Refinery efficiency often
  comes first), an Airfield, two to four Strike Fighters for air cover, Warhawks once the opponent fields
  armour, a Radar Station, SAM Sites and Mobile SAMs once the opponent flies, and the Air strike on the
  heaviest concentration of enemy units.

Section 3.3 (Air Command for Normal and Hard) is not done here: the owner also asked that Easy, Normal and
Hard be left exactly as they were, and teaching them the new content would change their battles. It is
written so that it could be: `brutalAirCommand` (aiAir.ts) reads nothing of Brutal's but its gate.

Easy, Normal and Hard are unchanged. Six computer battles (Hard against Hard with Air Command on, Hard
against Normal with it off, Normal against Hard on a large map, Easy against Hard with no setup, the
legacy setup with advanced tech, and level 8) hash identically, to the byte, in the tree before this work
and after all of it.

Ladder (`ladder:fire --map random`, Quick, standard maps, 150 seeds each way round, Brutal taking its
advantages in either seat and Hard keeping the usual seat rule):

| | Brutal on side 0 | Brutal on side 1 | Median minutes to win |
|---|---|---|---|
| Air Command off | 150 of 150 | 150 of 150 | 5.2 and 5.1 |
| Air Command on | 150 of 150 | 150 of 150 | 5.2 and 5.1 |

Brutal beats Hard 300 of 300 both ways, with Air Command on and off (the two cards come out the same
because Quick battles at Brutal end before any of Air Command's content is built; it shows in longer
battles, which the deep test plays). For the time to win: the Hard mirror on the same card lasts a median
15.2 minutes. With the plan's smaller advantages the same cards read 300 of 300 as well, at 7.6 and 6.9
minutes. The ladder takes `brutal` on either side, and `--air-command` (new) turns Air Command on; before
this the ladder could not turn it on at all.

Tests. `scripts/drive-brutal.ts` (inside `npm run drive`): a source scan finding every
`Record<Difficulty, ...>` table in `src/` and `scripts/` and checking each has a Brutal row; the
advantages applied exactly as listed, with and without level 9, in Grand War and in the ladder's seat,
and to no one else (build and research speed measured over 40 ticks against Hard's, 1.25 times); the base
known at tick 0; setups, saves (a Brutal save mid-battle migrates to itself and plays on exactly) and
replay; and not in the campaign, a mission or War for the Planet. Two deep sections: eight whole battles
against Hard from both seats with Air Command on and off, a Grand War at Brutal replayed, and a Brutal
mirror on a large map that researches Jet engines, builds an Airfield and its aircraft and calls the Air
strike. `drive-ranks.ts` now expects nine levels, rising on every count.

Three things found on the way. A Brutal ladder battle crashed in the commander's rally step: a
Barracks or War Factory sold earlier in the same decision was still in its list of standing structures,
and `doRally` found nothing. The rally now skips a producer no longer standing; every other battle is
unchanged, since it only ever rallied producers that stood. `drive:planet` failed 74 hash checks after the sharper commander's merge,
because its pre-round 6 view of a setup kept the new key; both builders fixed it the same way and the
merge took the other one's. And a battle with battlefield events on can carry a negative events seed, which
`migrateEvents` refuses, so such a save loads with its events gone; it is outside Brutal and every
difficulty shares it, so it is left for its own change (the Brutal save test turns events off).

### 2026-12-05: the deep tier after round 9

The nightly deep run's 12 failing battles in `drive-size` (the pinned battles before round 6 that carry a
setup) were traced to the setup's `airCommand: false` key and nothing else: it is the only place the key
appears in a battle's state, and with it left out of the hash all 30 battles (both seeds) equal the pinned
values, on the tree right after Air Command merged (7e240c1) and on the current tip alike. Air Command off
plays those battles byte for byte as before round 9; the hash strip in 86f3a20 covers it, with
`infantryCommand`. On the merged tree (2e1f37c), `npm run check:deep` passes: every other game's suite
clean, Fireline's full drive with no failure (run in two pieces, because another job stopped the first
run during Grand War G1; the second piece, from Grand War G1 to the end, 332,792 assertions, 0 failed),
the campaign 7,713 assertions and War for the Planet 33,564, both 0 failed. No further round 9 failure
was found, so no sim change was needed.
