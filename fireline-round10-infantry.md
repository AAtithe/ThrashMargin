# Fireline round 10: Infantry Command

Started 2026-12-05. The owner asked for the same case and plan as round 9, for infantry: make infantry
warfare more interesting, get the computer to use it well, add new infantry and ideas, and deepen
research so the advanced infantry is harder to reach. Round 9's Air Command is merged (`aircommand`
in `linesFor`, `src/sim/fortify.ts:52`); this round copies its pattern exactly.

## 1. What the audit found (before)

### 1.1 The infantry as it stands

Barracks (`rules.ts:1149`, 400, needs a Generator) trains everything below. Ashen's overlay
(`rules.ts:3469`) makes the five basic kinds about 5% cheaper, 13% frailer and 6% faster.

| Kind | Cost | HP | Speed | Weapon (dmg / range / reload ticks) | Needs | Gate |
|---|---|---|---|---|---|---|
| Rifleman | 100 | 60 | 0.065 | bullet 9 / 3.5 / 10 | Barracks | none |
| Rocketeer | 300 | 50 | 0.055 | rocket 42 / 5 / 30 | Barracks | none |
| Grenadier | 250 | 65 | 0.06 | artillery 34 / 4.5 / 32, splash 1 | Barracks | advanced tech |
| Medic | 300 | 70 | 0.065 | none; heals 4 hp every 5 ticks within 2 | Barracks | advanced tech |
| Skyhunter | 350 | 55 | 0.06 | aamissile 60 / 6 / 32, air only | Barracks | advanced tech |
| Sapper (Meridian) | 400 | 90 | 0.055 | shell 80 / 1.75 / 40, splash 0.5 | Barracks, Tech Centre | Meridian only |
| General | 1200 | 320 | 0.06 | bullet 12 / 4 / 12; +10% damage and rate within 6 | Barracks, Uplink | Generals on |
| Vanguard (tier 3) | 600 | 200 | 0.065 | bullet 18 / 4.5 / 8, trained Elite | Barracks, Prototype Works | High tiers |
| Sea Commando (tier 4) | 800 | 120 | 0.075 | shell 110 / 1.75 / 40, stealth | Barracks, Battlefield Command | High tiers |
| Spy, Commando, Engineer | recruit | 80 / 240 / 90 | | heroes | Command Academy | Heroes on |

Related: Mechanised Infantry is a vehicle (`rules.ts:893`); the Troop Carrier and Landing Craft
carry six (`transport.ts`); Paratroopers drop five Riflemen and two Rocketeers from a Helipad
(`rules.ts:2119`); the Fortified Bunker holds six at two thirds damage, immune to splash
(`rules.ts:3826`); the Supply Cache and the Field Hospital site heal infantry; infantry alone capture
sites and Supply Caches. Research touching infantry: Motorised infantry (+15% speed, Engines line Mk III
branch) and the War Economy era path's Conscription (a quarter cheaper). Nothing else.

What is shallow or missing:

- **No terrain.** Woods, rock and ruins are only obstacles (`isWalkable`, `map.ts:182`); nobody gets
  cover. Standing still gives nothing (only Mechanised Infantry's `settled` counter exists,
  `tick.ts:1060`).
- **No suppression, no entrenchment, no weapon teams.** Every soldier is a rifle, a tube or a lobber.
  Artillery and flame hit infantry at full or more (`DAMAGE_VS`, `rules.ts:48-49`) with no defence.
- **No infantry research line.** One Mk III branch in another line; the advanced kinds are gated by
  structures (Prototype Works, Battlefield Command) and toggles, never by infantry research.
- **The Bunker is a passive box.** Nothing clears it but direct fire on 1600 hp.
- **Ranks are out of reach.** Veteran needs 3 kills (`VET_KILLS`, `rules.ts:1815`); a Rifleman averages 0.2.

### 1.2 What the computer does with it (measured)

Probe: an infantry variant of `ai-probe.ts` (counts every unit seen, its kills at death, where it stands
each 30 game seconds; both sides pooled). Hard against Hard, `DEFAULT_SETUP` with the pace preset.

| | Quick, mirror, 4 seeds | Quick, Meridian v Ashen, 3 seeds | Long, large, 2 seeds |
|---|---|---|---|
| Infantry share of units built, by value | 44% | 41% | 24% |
| Infantry share of the army in the field, by value | 38% | 40% | 30% |
| Infantry share of kills | 30% | 28% | 15% |
| Kills per 1000 credits: infantry / combat vehicles | 1.8 / 4.4 | | 0.7 / 1.5 |
| Infantry in a wave / near home, not in a wave | 32% / 45% | 21% / 49% | 26% / 65% |
| Infantry inside a Bunker (avg) | 0.01 | 0.00 | 0.05 |

By kind (Quick mirror; Long large in brackets): built, share lost, kills per unit built.

| Kind | Built | Lost | Kills each |
|---|---|---|---|
| Rifleman | 252 (165) | 84% (69%) | 0.24 (0.16) |
| Grenadier | 132 (97) | 93% (56%) | 0.69 (0.27) |
| Skyhunter | 62 (75) | 97% (87%) | 0.05 (0.05) |
| Rocketeer | 40 (59) | 53% (56%) | 0.93 (0.24) |
| Medic | 28 (16) | 93% (63%) | heals only |
| Vanguard | 9 (11) | 0% (27%) | 0.44 (0.00) |
| Battle Tank, for comparison | 22 (119) | 68% (45%) | 6.4 (1.9) |

Never built in any of the nine battles: Sapper (even with two armies), Sea Commando; the General and
heroes are off by default. Motorised infantry was never researched.

Root causes, in order of weight:

1. **Infantry is fodder by design.** No cover, no digging in, full damage from splash and flame:
   Artillery averages 7.4 kills each at Quick, a Grenadier loses 93%. A side that buys infantry buys
   kills for the enemy's guns. Fixing the commander alone cannot fix this.
2. **One weighted draw picks every soldier** (`ai.ts:1545-1561`, and `ai.ts:503-517` without
   advanced tech): fixed weights by the enemy's broad mix, no role, no target. Sappers get weight 0.6
   against 8.5 for the rest and need a Tech Centre the commander builds late.
3. **Skyhunters bought against a head count** (`aiAir.ts:262-264`): two per live enemy aircraft,
   replaced as they die, kept at home (`aiAir.ts:211`). 62 built for 3 kills: 21,700 credits over four
   battles with nothing to show.
4. **Infantry waits at home.** 45% (Quick) to 65% (Long, large) of it is near the yard and in no wave;
   the same holds for vehicles (59 to 62%), round 9's section 3 target. Infantry is never posted
   forward, never dug in, never used to hold ground between waves.
5. **The Bunker is manned only under pressure** (`aiStructures.ts:69` builds it only then;
   `manBunkers`, `aiStructures.ts:166-183`, empties it when calm).
6. **No research path wants infantry.** No difficulty's list (`aiAir.ts:116-160`) holds Motorised
   infantry, and there is nothing else to research for it.

## 2. Infantry Command (new content, a setup toggle)

`setup.infantryCommand`: on in `DEFAULT_SETUP` and `grandSetup`, off in `LEGACY_SETUP` and for any
save without the key; `normaliseSetup` keeps it only for an exact `true` with advanced tech and
development lines. Missions never have it (`infantryCommandOn` false when `s.mission`). Off is the old
game byte for byte: every rule below reads the toggle first.

### 2.1 A research line: Infantry Command

A battle line on the Fortification and Air Command pattern (`BattleLineId` `'infantrycommand'`,
`linesFor`), never in `LINES`. It closes the tree after Air Command. Eras place its marks by mark.

| Mark | Id | Name | Cost / ticks | Needs | Does |
|---|---|---|---|---|---|
| Mk I | `fieldtraining` | Field training | 2000 / 800 | Lab, Barracks | Infantry +15% health. Unlocks the Infantry School, Marksman, Machine Gun Team |
| Mk II | `entrenching` | Entrenching tools | 3000 / 1000 | + Tech Centre | Infantry dig in (2.4). Unlocks AT Team, Mortar Team |
| Mk III | `assault` | Assault doctrine | 4000 / 1200 | + Tech Centre | Unlocks the Shock Trooper; suppression wears off twice as fast |
| Mk III | `holdline` | Hold the line | 4000 / 1200 | + Tech Centre | Dig in after 30 ticks, not 50, and take 0.55, not 0.7; Bunker garrisons fire at full strength |

### 2.2 Deeper gating of existing infantry (with the toggle)

`INFANTRY_COMMAND_GATES`, read by `researchGateOf` (`state.ts:723`) beside `AIR_COMMAND_GATES`:

- Sapper needs Field training. Vanguard and Sea Commando need Entrenching tools (on top of their tier
  structures).
- Rifleman, Rocketeer, Grenadier, Medic and Skyhunter stay open: the early army and anti-air stay in
  reach; specialist infantry is earned.

### 2.3 New mechanics

| Mechanic | Rule | Numbers |
|---|---|---|
| Cover | Infantry on a walkable tile 8-adjacent to woods `t`, rock `r` or ruins `x` takes less from direct fire (bullet, shell, rocket, rail). Not splash, flame or bombs. | `COVER_TAKEN` 0.8 |
| Dig in | With Entrenching tools, infantry still for `DIG_TICKS` digs in: takes less from everything but flame. Any step undoes it. Uses `settled`, as Mechanised Infantry does. Cover and dig in multiply, floored at 0.5. | 50 ticks, `DIG_TAKEN` 0.7 (Hold the line 30, 0.55) |
| Suppression | Bullet and artillery hits on infantry add `suppress` points (per hit: 3, Machine Gun Team 12, Mortar 20); dug in halves it. At 40 or more the soldier reloads ×1.5 and moves ×0.6. Decays 1 a tick (2 with Assault doctrine). Shock Troopers and heroes are immune. | cap 100 |

### 2.4 New structure: Infantry School

| Kind | Size | Cost | Ticks | HP | Power | Needs | Does |
|---|---|---|---|---|---|---|---|
| `infantryschool` | 2x2 | 1500 | 160 | 800 | -30 | Barracks, Research Lab, `research: 'fieldtraining'` | Trains infantry (`ALSO_PRODUCES`, a second infantry line); the five new kinds need one; grants Rangers (2.6) |

### 2.5 New infantry (both armies; Ashen's overlay as for the basic kinds)

Teams are braced weapons: new flag `braced: n`, the weapon fires only once `settled >= n`.

| Kind | Cost | HP | Speed | Weapon (dmg / range / reload) | Needs | Notes |
|---|---|---|---|---|---|---|
| Marksman | 450 | 50 | 0.06 | bullet 70 / 7 / 45, sight 8 | School, Field training | Unseen beyond 2.5 tiles while dug in and 30 ticks after no shot (`camo`, read by `stealthSeen`) |
| Machine Gun Team | 400 | 100 | 0.05 | bullet 8 / 5 / 4, suppress 12 | School, Field training | `braced: 15` |
| Mortar Team | 500 | 80 | 0.05 | artillery 40 / 8 / 50, splash 1.1, minRange 2.5, suppress 20 | School, Entrenching | `braced: 20`; outranges Gun Turrets |
| AT Team | 550 | 110 | 0.045 | rocket 95 / 5.5 / 45 | School, Entrenching | `braced: 20`; the Rocketeer's heavy answer to armour |
| Shock Trooper | 700 | 160 | 0.065 | flame 22 / 2.5 / 6, splash 0.6 | School, Assault doctrine | Immune to suppression; a hit on a Bunker also burns one soldier inside for half |

No new weapon kind: the Marksman's bullet does 15 to heavy armour (0.22), so it stays an infantry killer.

### 2.6 Rangers (support power)

Granted by the Infantry School with the toggle. Two Machine Gun Teams, two AT Teams and two Marksmen
drop on scouted ground clear of enemy structures (`PARADROP_CLEARANCE`) and land dug in (`settled`
full). Cooldown 3600. Kinds the side has not unlocked drop as Riflemen.

## 3. The commander

### 3.1 For every difficulty (bugs, not tuning; with or without the toggle)

- Skyhunters against air value, not a head count: queue while enemy aircraft value is above the side's
  own anti-air value (flak, SAMs, Skyhunters at cost), never more than one per enemy aircraft, none
  while no enemy aircraft has been seen for two minutes. Skyhunters ride with the wave once more than
  two stand at home.
- Motorised infantry in the Normal and Hard `lines` and `paced` lists when infantry is over a third of
  the army by value.
- A manned Bunker stays manned while an enemy army is within 25 tiles, not only under fire.

### 3.2 Using Infantry Command (Normal and Hard; new `aiInfantry.ts`, called from `advancedUnits`)

- **Research.** Field training once the Barracks and Lab stand; Entrenching tools before the Tech
  Centre's second line upgrade; the doctrine by plan: Assault when the target has three or more
  defensive structures or garrisoned Bunkers, Hold the line when outmatched (`aiStrength.ts`).
- **Composition by role**, replacing the flat draw when the toggle is on: per 10 infantry against an
  armour-heavy enemy 3 AT Teams, 2 Rocketeers, 2 Riflemen, 1 Machine Gun Team, 1 Medic, 1 Marksman;
  against infantry 3 Machine Gun Teams, 2 Grenadiers, 2 Marksmen, 2 Riflemen, 1 Medic; against
  defences 3 Mortar Teams, 2 Shock Troopers (Assault) or Sappers, 2 AT Teams, 3 Riflemen. Easy keeps
  the old draw.
- **Hold ground.** Between waves, idle infantry beyond the home guard goes to a picket point
  (`stageDistance` toward the enemy) and digs in; teams and Marksmen first. A wave halting at the
  stage point digs in until launch. Launch picks the teams up with the rest.
- **Clear garrisons.** A garrisoned enemy Bunker in the wave's path draws the Shock Troopers and
  Mortars to it first.
- **Rangers** on the wave's target when the wave is within 12 tiles, else on a picket under attack.

## 4. Targets and checks

- Probe, Hard v Hard, Quick and Long large, Infantry Command on: infantry kills per 1000 credits from
  1.8 to at least 3.0 (Quick) and 0.7 to at least 1.2 (Long), vehicles' figure within 15% of before;
  infantry near home and in no wave under 30%; Skyhunters built at most twice the enemy aircraft built;
  every new kind built in at least half the Long battles; Entrenching tools by minute 20 on Long.
- Ladder (`ladder:fire`, 150 seeds): Hard beats Normal no worse than before round 10; with two armies
  each side 50% ± 4; `-- --map random --eras` unchanged within noise.
- Off is the old game: four 20-minute computer battles (legacy, default with the toggle off on plains
  and random, classic research) hash identically before and after, setup aside.
- `perf-crowd.ts`: a tick at 700 units no more than 5% slower with the toggle on (cover is a cached
  per-map mask, suppression a field).
- `npm run check`, `check:deep`, `drive:fire`, `campaign:fire` and `sweep:fire` (missions never have
  it), `tours -- fireline`, `check:ui fireline`.

## 5. Builder's checklist

Each step names the table or file; follow the round 9 entries beside it for the shape.

1. **Toggle.** `rules.ts`: `infantryCommand?: boolean` on `SkirmishSetup` (after `airCommand`,
   `rules.ts:2336`); `true` in `DEFAULT_SETUP` (2426) and `grandSetup` (2510), `false` in
   `LEGACY_SETUP` (2469). `state.ts:236`: the same line as `airCommand`, and add it to the returned
   object. `fortify.ts`: `infantryCommandInSetup` and `infantryCommandOn` beside `airCommandOn`.
2. **Line.** `rules.ts`: `'infantrycommand'` in `BattleLineId` (3087); `INFANTRY_COMMAND_LINE`
   `{ marks: ['fieldtraining', 'entrenching'], fork: ['assault', 'holdline'] }` into `BATTLE_LINES`
   (3092); four entries in `FORT_UPGRADE_LINE` (3094); four ids in `UpgradeId` (after the Air Command
   ids, 2785) and four `UPGRADES` entries with the costs in 2.1. `fortify.ts:41-53`: build `linesFor`
   from the three toggles (eight combinations; precompute them in a table keyed by three bits rather
   than adding more named constants). Check `migrateResearch` (called from `air.ts:760`) drops the
   line's progress in a battle without it.
3. **Kinds.** `UnitKind` (after `mobilesam`, `rules.ts:169`): `marksman`, `mgteam`, `mortarteam`,
   `atteam`, `shocktrooper`. `BuildingKind` (after `samsite`): `infantryschool`. `UNITS` and
   `BUILDINGS` entries with the numbers in 2.4 and 2.5, each with `research`. Append to the end of
   `INFANTRY_MENU` (1683) and `BUILD_MENU` (after `samsite`) so no item moves. `ASHEN_UNITS` (3469):
   cost ×0.95, hp ×0.87, speed ×1.06 for the five. `INFANTRY_COMMAND_KINDS` beside
   `AIR_COMMAND_KINDS` (2727) and a line in `techAllowed` (`state.ts:306`). `ALSO_PRODUCES`:
   `infantryschool: 'infantry'`. `CREW` (3749) if production is on: 2. `INFANTRY_FOOD` applies as to
   every infantry kind; check `upkeep.ts` counts the new kinds.
4. **Gates.** `INFANTRY_COMMAND_GATES` `{ sapper: 'fieldtraining', vanguard: 'entrenching',
   seacommando: 'entrenching' }`; a second clause in `researchGateOf` (`state.ts:726`).
5. **Spec flags.** `UnitSpec` (`rules.ts:237-311`): `braced?: number`, `suppress?: number`,
   `camo?: true`, `steady?: true` (immune to suppression), `burnsGarrison?: true`. Constants in a new
   block: `COVER_TAKEN`, `COVER_KINDS`, `DIG_TICKS`, `DIG_TAKEN`, `HOLD_DIG_TICKS`, `HOLD_DIG_TAKEN`,
   `SUPPRESS_HIT`, `SUPPRESS_AT`, `SUPPRESS_RELOAD`, `SUPPRESS_SPEED`, `SUPPRESS_DECAY`,
   `FIELD_TRAINING_HP`, `RANGERS`, and `POWERS.rangers` with `SKIRMISH_POWERS.rangers =
   'infantryschool'` (2130; add `'rangers'` to `SupportPower`, 2062).
6. **Rules module.** New `src/sim/infantry.ts`, pure, imports rules, specs, grid and fortify only:
   `coverAt(s, x, y)` (a per-map mask built once from `s.map` tiles and cached in a `WeakMap` on the
   tiles array), `dugIn(s, u)`, `infantryTakenMul(s, u, kind)`, `suppressed(u)`, `suppressHit(s, u, w)`,
   `infantryStep(s)` (decay). Every function returns 1, false or does nothing without the toggle.
7. **Hooks.** `research.ts:275` `damageTakenMul`: multiply by `infantryTakenMul` for infantry when not
   1. `tick.ts:983` `hurt`: call `suppressHit` after damage for infantry victims. `tick.ts:1060`:
   count `settled` for infantry too when the toggle is on (the reset in `stepAlong`, `tick.ts:737`,
   already covers it). Weapon fire: refuse while `braced` and `settled < braced`; reload ×
   `SUPPRESS_RELOAD` and pace × `SUPPRESS_SPEED` when suppressed (where the Rotary Cannon's reload and
   `squadPace`, `formations.ts:335`, are read). `maxHpOf`: Field training ×1.15 for infantry, raised on
   completion as `raiseHealth` does for plating. `bunkerFire` (`tick.ts:1560`): `BUNKER_DAMAGE` 1 with
   Hold the line. A Shock Trooper hit on a Bunker: half to the first living soldier in `b.garrison`.
   `sites.ts:523` `stealthSeen`: the Marksman's camo. `support.ts`: Rangers on the paradrop code with
   the `RANGERS` list and `settled` set full on landing.
8. **Save.** New unit fields `suppress?: number` (and `settled` for infantry) are optional and packed
   by `packRows` with the rest; `migrateState` (`state.ts:937`) drops `suppress` off non-infantry and
   clamps it to 0..100, and drops the new kinds, School and power from a save whose setup lacks the
   toggle. Junk saves stay refused.
9. **Commander.** `aiAir.ts:262` (Skyhunters) and the research lists (116-160) for 3.1;
   `aiStructures.ts:166` for the Bunker. New `src/sim/aiInfantry.ts` for 3.2, called from
   `advancedUnits` (`ai.ts`, at the infantry draw, 1545) and the wave code; the research picks go
   where `aiAir.ts` starts line research, after its existing list, only with the toggle. Rangers in
   the power code beside paradrop (`ai.ts:1703`). No change without the toggle except 3.1.
10. **Client.** `game/art.ts`: the five soldiers in the trooper drawer (`TrooperKind`, 426; arms as
    `skyhunterArms`, 3726), a kneeling pose when dug in and a dust ring when suppressed; the School's
    structure art. `game/Sidebar.tsx`, `game/BuildWindow.tsx` and `game/buildPlan.ts` read
    `researchGateOf` already; check the Research tree draws a seventh or eighth row.
    `components/StructuresSetup.tsx`: an Infantry Command toggle beside Air Command (greyed without
    development lines); `components/SkirmishSetup.tsx:232` its default; the Orders summary;
    `pages/HowToPlay.tsx` a short section; `pages/Lobby.tsx` where Air Command is named.
11. **Harness.** `scripts/drive-infantry.ts` on `drive-aircommand.ts`'s shape, its `sections` imported
    by `drive.ts` (as at 104 and 2988): toggle defaults and migration; every gate refused with the same
    state object; doctrine fork; cover on and off a woods edge; dig in timing, undo on a step, flame
    ignored, the 0.5 floor; suppression gain, threshold, decay, immunity; each braced team silent until
    settled; Marksman unseen dug in, seen after a shot; Shock Trooper burning a garrison; Hold the
    line's full-strength Bunker; Rangers refusals, landing dug in, fallback to Riflemen, exact replay;
    a save mid-suppression; off against absent for four minutes of a computer battle; a whole computer
    battle with the toggle on replayed byte-identically (deep section). Add the probe as
    `scripts/ai-probe.ts --infantry` (counts by kind, kills at death, where infantry stands).
12. **Docs.** `fireline-design.md` a short section; this file's build log.

## Build log

### 2026-12-05: Section 2 built (Infantry Command)

Section 2 is built as specified, behind `setup.infantryCommand`, on round 9's pattern. The toggle is on
only for an explicit `true` with advanced tech and the development lines, so a setup or save without the
key reads as off whatever the base, and junk reads as off. It is on in `DEFAULT_SETUP` and every Grand
War preset, off in `LEGACY_SETUP`, and `infantryCommandOn` is false in every mission. The lobby has an
Infantry Command field beside Air Command (greyed without development lines), the Orders summary names
it, How to play has a short section, and the support bar shows the Rangers only in a battle that has it.
No `src/sim/ai*.ts` file changed.

The line. `infantrycommand` closes the tree after Air Command in `linesFor`, which is now one table of
the eight combinations of the three toggled lines (Fortification, Air Command, Infantry Command, keyed
by three bits), never in `LINES`. Field training costs 2000 and 800 ticks and asks for a Research Lab
and a Barracks; Entrenching tools 3000 and 1000 ticks, each doctrine 4000 and 1200, and those three also
ask for a Tech Centre. A save's research on the line is dropped by `migrateResearch` in a battle without
it, as for the other toggled lines.

The gates. The new kinds carry `research` on their specs (read through `researchMissing`, so the build
window, build plan and stat card all agree). With the toggle the Sapper needs Field training and the
Vanguard and Sea Commando Entrenching tools, through `INFANTRY_COMMAND_GATES` beside Air Command's in
`researchGateOf`. The five basic kinds stay open.

Rules and numbers, each one mine where the plan left a gap:

- Cover: a walkable tile with woods, rock or ruins among its eight neighbours. The mask is built once
  per map from the tiles string and cached (a small map of at most eight, since a harness may hold a few
  maps at once). It cuts bullets, shells, rockets and rail by a fifth, and only a direct hit: a shell
  with splash (the Sapper's) reaching a soldier through its splash is not cut.
- Digging in: `Unit.settled` now counts for every infantryman with the toggle, to `SETTLED_MAX` 50, and
  any clean step clears it, as for Mechanised Infantry. Dug in needs Entrenching tools and 50 ticks of
  stillness (Hold the line: 30), and takes 0.7 (Hold the line: 0.55) of everything but flame. Firing
  does not undo it, so a soldier in a firefight digs in where he stands. Cover and digging in multiply,
  floored at 0.5.
- Suppression: `Unit.suppress`, infantry only. A bullet or artillery hit adds 3, or the shooter's own
  number (the Machine Gun Team 12, the Mortar Team 20), carried on the projectile (`Projectile.suppress`)
  so no lookup of the shooter is needed. Dug in, the points are halved, rounded up. From 40 the soldier
  reloads 1.5 times slower and moves at 0.6 (applied after the squad's pace, so a pinned squad member
  is slower still). It wears off 1 a tick, 2 with Assault doctrine, to a cap of 100, and the field is
  removed at nought. Shock Troopers, heroes and the General are never suppressed; vehicles never.
- Braced teams: the Machine Gun Team holds fire until it has stood still 15 ticks, the Mortar and AT
  Teams 20. They still walk into range and halt as any soldier does; the wait starts when they stop.
  Inside a Bunker they fire as soon as the garrison does.
- The Marksman's camouflage: hidden from an enemy beyond 2.5 tiles while it has stood still its side's
  dig time and has not fired for 30 ticks. Decision: this needs no Entrenching tools (its own fieldcraft;
  the Marksman arrives with Field training and would otherwise have no camouflage until the second mark).
  A new `canHide` (stealth or camo) replaces the Stealth Tank's pre-checks in the targeting code, so the
  same detection rule (`stealthSeen`) covers both. Its bullet lands at once, so its shot is stamped on
  it when it fires, rather than read off projectiles in the air as the Stealth Tank's is.
- Shock Trooper: a hit on a garrisoned Bunker also burns the first living soldier inside for half the
  burst (as flame on infantry, 1.25). One burned to death leaves the garrison and counts as a kill.
- Hold the line: a Bunker garrison of that side fires at full strength instead of two thirds.
- Field training: infantry full health ×1.15, raised on completion with the damage kept, as Armour
  plating does for vehicles, and on every new soldier. Heroes are left out (their health is their level's).
- The Infantry School: 2x2, 1500, 160 ticks, 800 hp, 30 power, needs a Barracks and a Research Lab and
  Field training. It works a second infantry line (`ALSO_PRODUCES`), takes a crew of 2 with advanced
  production, takes a rally point, and grants the Rangers. The five new kinds need a School standing;
  once one stands they may come out of any infantry line, Barracks included (production lines are not
  per kind).
- The five, as section 2.5: build times Marksman 90, Machine Gun Team 80, Mortar Team 100, AT Team 100,
  Shock Trooper 110 ticks; sight 8, 6, 7, 6, 5. Ashen's overlay by the same measure as its basic kinds
  (cost ×0.95 rounded to the five below, health ×0.87, speed ×1.06). The weapon teams are drawn with a
  crewman beside them.
- The Rangers: cooldown 3600, the paradrop's rules for where they may land (scouted, open ground, clear
  of enemy structures by 5 tiles), the paradrop's landing effect. They land settled to the full, so they
  are dug in at once with Entrenching tools, with Field training's health. A kind not researched (the AT
  Team before Entrenching tools) drops as a Rifleman.
- Saves: `suppress` is kept on infantry only, rounded and clamped to 1..100; an infantryman's `settled`
  to 0..50; both dropped without the toggle. A save whose setup lacks the toggle loses the School, its
  five kinds, their queue items and the Rangers.
- No new weapon kind; the Marksman's bullet does 15 to heavy armour.

The client: the five soldiers in the trooper drawer, a scrape of earth and sandbags under a dug-in
soldier, dust kicked up round a pinned one, a hidden Marksman drawn faint for its owner, the School in
the Baserri kit (a gabled schoolhouse, hurdles and a firing range), stat rows for braced, suppression,
camouflage, steady and the Bunker burn, and the research row naming the right line.

Tests: `scripts/drive-infantry.ts` (13 sections, 162 assertions alone; its whole computer battles are a
deep section). Older suites that pinned the setup's keys, the build and infantry menus' tails and the
count of upgrades were told about the new key, structure, five kinds and four marks. Round 9's commander
battles (`drive-commander9.ts`) now run with the toggle off: they measure round 9's commander, and with
Infantry Command on one of the three (Normal against Normal) ran to the hour mutually exhausted, which
belongs to section 3. Four 20-minute computer battles with the toggle off hash identically before and
after. `npm run check` passes: Fireline's fast drive 351,617 assertions, the campaign 7,713, War for the
Planet 33,564. `npm run check:ui fireline`: 32 of 32.

### 2026-12-05: Section 3 built (the commander)

The commander's side of Infantry Command is in `src/sim/aiInfantry.ts`, called from `ai.ts` (the
structure plan, the infantry draw, and after the waves), `aiAir.ts` (Skyhunters and the research lists)
and `aiStructures.ts` (the Bunker). Everything there reads `infantryAiOn` first (the toggle and never a
mission), so a battle without the toggle plays exactly as before.

Decisions:

- Section 3.1's fixes are behind the Infantry Command toggle, not on for every setup. The task asked
  that older setups replay byte-identically, and the round 9 defaults (the sharper commander on, the
  toggle off) are one of the four battles that must hash as before; putting the fixes behind
  `sharpCommander` would have changed it. With the toggle they apply at every difficulty.
- Skyhunters: queued while the enemy's aircraft are worth more than this side's anti-air at cost
  (Skyhunters standing and queued, Flak Tracks, Mobile SAMs, Flak Cannons, SAM Sites), never more than
  one per enemy aircraft, and only while enemy aircraft are about (as before). Skyhunters already ride
  with waves (nothing kept them back), so that item needed nothing.
- Motorised infantry (Normal and harder): once infantry is over a third of the armed ground army by
  value, it takes Field workshops' place in a list that has it, or goes on the end after the Engines
  marks it needs. Never once Field workshops is researched or its doctrine adopted.
- Research (Normal and harder): Field training first; Entrenching tools just before the list's second
  upgrade that needs a Tech Centre; the doctrine straight after it. The doctrine is Assault against
  three or more enemy defences (turrets, flak, SAM Sites, Point Defence, manned Bunkers), Hold the
  line when outmatched (`aiStrength.ts`), and Assault otherwise. It is adopted the moment Entrenching
  tools is done. The list is changed in all three places research is picked (paced, unpaced, and
  before round 9's commander), so Grand War's commanders, which have the toggle but not the sharper
  commander, play it too.
- The Infantry School joins the advanced structure plan after the Tech Centre once Field training is done.
- Composition by role (Normal and harder), in place of the weighted draw: the kind furthest below its
  share of the role's mix, counting soldiers standing and queued; Medics keep the commander's own rule.
  The tables are section 3.2's, with a fourth for an enemy that is none of the three: three Grenadiers,
  two Machine Gun Teams, two Rocketeers, one each of the AT Team, Marksman, Mortar Team and Shock
  Trooper. A kind not open yet stands in as the Rocketeer (AT Team), Grenadier (Machine Gun Team, Mortar
  Team), Rifleman (Marksman), or Sapper then Grenadier (Shock Trooper). Easy keeps the old draw.
- Holding ground: the picket is toward the enemy at the staging distance plus 12 tiles (at most the
  reserve radius less 4, and 40% of the way across), moved to the nearest tile with cover within 4 tiles
  if there is one. Between waves and with no threat at home, idle infantry at the staging point beyond
  a home guard of 4 walks there, teams and Marksmen first. The picket is inside the reserve's reach, so
  a wave launches with it as section 3.2 asks, with no new memory.
- Clearing garrisons: a wave on the attack sends its Shock Troopers and Mortar Teams at a manned enemy
  Bunker within 14 tiles of its middle.
- The Rangers: once ready, beside the nearest enemy structure within 12 tiles of an attacking wave's
  middle (tried at 6, 8, 10 and 12 tiles back toward the wave, the drop's own clearance deciding), else
  on the picket while a soldier there is fighting.
- The Bunker: with the toggle, a manned Bunker stays manned while three or more armed enemy ground units
  are within 25 tiles of it.
- One rule change found by the probe: a braced weapon team on attack-move kept walking after a target
  out of range while enemies stood inside it, and every step undid its set-up (in one long battle the AT
  Teams spent three quarters of the time an enemy was in range still bracing). Such a team now turns to
  an enemy already in range. Only the braced kinds, so nothing changes without the toggle.
- `ai-ladder.ts` takes `--infantry-command`. It also never passed `--air-command` on to its workers, so an
  Air Command ladder with more than one job played without it; both are passed on now.
- The probe is `scripts/ai-probe.ts --infantry` (`scripts/ai-probe-infantry.ts`).

Measured, Hard against Hard, Infantry Command on, with the probe. Before is the commander at the end of
section 2 (the toggle on, no commander work); the section 1.2 audit's figures came from a different probe
and seed set, so this table is the comparison to read.

| | Quick, 4 seeds, before / after | Long, large, 4 seeds, before / after |
|---|---|---|
| Kills per 1000 credits, infantry / vehicles | 2.46 / 3.52, then 2.20 / 2.82 | 1.27 / 1.35, then 1.17 / 1.42 |
| Infantry share of kills | 36%, then 33% | 20%, then 24% |
| Infantry near home and in no wave | 47%, then 41% | 63%, then 32% |
| Skyhunters built / enemy aircraft built | 41 / 11, then 16 / 13 | 115 / 48, then 35 / 47 |
| New kinds built, battles of 4 | none, then Marksman and MG Team in 1 | none, then Marksman, MG Team and AT Team 4, Mortar Team and Shock Trooper 3 |
| Entrenching tools | never, then never | never, then 5 of 8 sides, median minute 12.5 |

Against section 4's targets: Skyhunters within twice the enemy's aircraft, every new kind in at least
half the long battles, and Entrenching tools by minute 20 are met. Infantry near home is down from 63%
to 32% on Long (target under 30%) and 47% to 41% at Quick. Infantry kills per 1000 credits are not
raised: Quick battles between two Hard commanders end at about minute 16, before the line's research
arrives, and on Long the weapon teams survive (17 of 100 AT Teams lost) but take few kills, because the
winning side's waves are large and its tanks reach the fight first. That target is left open. Vehicles'
figure stays within 15% on Long and falls 20% at Quick.

Ladder (`ladder:fire --map random --infantry-command`, 150 seeds per match). Before is the section 2
commander with the toggle on, in a copy of the tree at the merge commit.

| Seat 0 against seat 1 | Before | After |
|---|---|---|
| Hard against Normal | 120-29 (1 unfinished) | 126-24 |
| Normal against Hard | 0-150 | 1-149 |
| Normal against Easy | | 150-0 |
| Easy against Normal | | 1-149 |
| Normal mirror | | 76-74 |
| Hard beats Normal, both ways round | 90.0% (87-93) | 91.7% (89-95) |
| Normal beats Easy, both ways round | | 99.7% |

Round 9's figure without the toggle was 93.3% (91-96); with the toggle and no commander work it was
90.0%, and the commander brings it back to 91.7%, within noise of both. Normal beats Easy 99.7%, as before.
`npm run campaign:fire` passes (7,713 assertions): missions never have the toggle.

Tests: two new quick sections in `scripts/drive-infantry.ts` (the commander's choices, and its moves in
the field: the research list and doctrine, Motorised infantry, the School in the plan, every role and
stand-in, the Skyhunter rule, holding ground and the home guard, the picket in cover, clearing a
garrison, the Rangers near and far, the Bunker kept manned with the toggle and emptied without it, and
the braced team's target), and the deep battle section now plays a long Hard battle on a large map and
checks Field training, the School, the new kinds and infantry dug in. 199 assertions alone. The four
toggle-off battles still hash identically.

`npm run check:deep` showed every battle of `scripts/drive-size.ts`'s "Quick is today" failing against
its pinned hashes, and the same twelve were already failing at the tip of the sharper commander's branch.
A battle without the toggle, stepped tick by tick beside the same battle at that tip, matches at every
tick; the only difference is the setup's new `infantryCommand: false` (and, at the tip, round 9's
`airCommand: false`), which the hash's list of toggles that change nothing when off had not been told
about. Both are now on that list, and all 15 battles of that section match their pinned hashes again.
Everything else in `check:deep` passed: Fireline's full suite 479,439 assertions with those 12 the only
failures, in 101 minutes on shared cores.


### 2026-12-06: Section 4's missed targets (the commander, second pass)

Two targets were open after section 3: infantry kills per 1000 credits, and infantry near home and in no
wave on Long under 30%. Everything below is in `aiInfantry.ts` with small hooks in `ai.ts` (the wave's
recruits, the holding-ground call, the Medics' waiting place, the infantry queue), reads `infantryAiOn`
first and, apart from the two Skyhunters at home (every difficulty, section 3.1), skips Easy. No unit,
weapon or rule changed, and the probe's measures are unchanged (it gained a Field training line and
`--dump`/`--merge`, so a long run can be split over cores and added together).

What the probe showed first (at the merge of PR 84):

- Long: weapon teams rode with the waves and were almost never in reach of anything. Sampled every 30
  game seconds, AT Teams in a wave were out of range of every enemy 98% of the time; 140 were built in
  eight battles for 25 kills (0.33 kills per 1000 credits, against the Rocketeer's 2.4).
- Near home is nearly all the pause between waves (34 of 39 points), at the staging point (14 tiles out
  on a large map) and round the yard, with the Medics (6 points) waiting at the staging point.
- Quick: most Riflemen counted are structure crews (`spawnSurvivors`: free, but counted at 100 each by
  the probe); the commander itself trains few. Skyhunters were 8% of infantry spending (192 built for 9
  kills in 48 battles).
- Kills are close to zero-sum: a build that bought 100,000 credits more infantry over 48 Quick battles
  took the same number of kills (2,212 against 2,180), so its figure fell.
- Noise: four seeds (section 3's figures) cannot see these effects. Two runs of one build at 16 and 24
  Quick seeds read 2.35 and 2.71, and 8 Long seeds moved between 1.23 and 1.36 for builds that differ
  only at Quick. The table below uses 48 Quick seeds and 8 Long large seeds.

Changes kept (decisions mine where the plan said nothing):

- **The picket's keepers.** The six longest-serving Machine Gun Teams, AT Teams and Marksmen within the
  reserve's reach (`PICKET_HOLD`) hold the picket, dug in on the approach, and no wave recruits them; they
  walk there whatever the wave is doing. Any beyond six ride with the waves as before. Not the Mortar
  Team: it outranges turrets and goes with the wave against defences (capped too, it was built in one Long
  battle of eight).
- **Composition.** Once six of those stand or are queued, a role's share of them goes to the stand-in
  (Rocketeer for the AT Team, Grenadier for the others). The Marksman's stand-in before the School is the
  Grenadier, not the Rifleman. The role tables themselves are section 3.2's.
- **Holding ground, at a paced size.** Idle soldiers near the yard (within 22 tiles and away from the
  picket), not only those at the staging point, go forward, and the home guard is 2 instead of 4 once two
  of the side's own defences stand. At Quick neither applies: the picket on a standard map is barely past
  the yard, so it moved nobody out of "near home" and only thinned the base's defence.
- **Medics** wait at the picket, not the staging point, once infantry holds it.
- **Skyhunters.** The two longest-serving stay at home and the rest ride with the waves, as section 3.1
  asked; nothing kept any at home before.
- **No soldier who cannot reach the fight, at Quick and standard.** No new infantry while 8 armed soldiers
  or more stand outside every wave and raid (`INFANTRY_BRAKE`). At Long it cost the infantry its kills
  (1.36 to 1.01 per 1000 credits, near home up to 33%), so it is off at paced sizes, where the soldiers at
  home join a later wave.

Tried and dropped: fewer Medics (one per 10 soldiers, at most 2). It halved Medic spending and lowered the
figure it was meant to raise, 2.48 to 2.30 over 48 Quick battles: soldiers healed live to take more kills.

Measured on the combined code (this branch merged with PR 86's vehicle work), Hard against Hard, Infantry
Command on (`ai-probe.ts --infantry`; Quick 48 seeds, Long large 8 seeds). Before is origin/main at PR 86.

| | Quick, before / after | Long, large, before / after |
|---|---|---|
| Kills per 1000 credits, infantry / vehicles | 2.61 / 3.38, then 2.48 / 3.22 | 1.23 / 1.48, then 1.15 / 1.75 |
| Infantry share of kills | 37%, then 36% | 17%, then 14% |
| Infantry near home and in no wave | 47%, then 50% | 43%, then 28% |
| Skyhunters built / enemy aircraft built | 222 / 101, then 209 / 107 | 100 / 80, then 87 / 66 |
| New kinds built, battles of 8 (Long): Marksman, MG, Mortar, AT, Shock | | 6, 7, 1, 4, 0, then 7, 7, 2, 0, 1 |
| Entrenching tools (Long) | | 5 of 16 sides, median minute 18.4, then 4 of 16, 18.9 |

(The Quick "after" column is the build measured just before the Medic cap came out, with every other
change in place; removing the cap does not touch anything else at Quick.)

Against section 4:

- **Infantry near home and in no wave on Long: met**, 43% to 28%.
- **Infantry kills per 1000 credits: missed.** Quick 2.61 to 2.48 and Long 1.23 to 1.15, both a little
  lower and both inside the noise of their seed sets; not raised. Against the figures this pass was set
  (2.20 and 1.17 at four seeds, the pre-round 2.46 and 1.27) Quick reads higher and Long lower, but those
  were narrow runs on older code. Section 4's own bars (3.0 and 1.2) stay out of reach at Quick, where
  Hard-against-Hard battles end between minute 10 and 21, before the line's research (Field training in
  about a quarter of sides, Entrenching tools none). What would move it is not in the commander's
  infantry: the kills go to whoever's tanks reach the fight first, and the side buying fewer soldiers
  gives up the healing and the numbers that win those fights.
- Vehicles' figure: within 15% at Quick (-5%), and up 18% on Long.
- Every new kind in half the Long battles: missed for the Mortar Team (2), AT Team (0) and Shock Trooper
  (1); before this pass, on the same code, the Mortar Team (1) and Shock Trooper (0) already missed. The
  AT Team now loses its place to the Machine Gun Teams and Marksmen that fill the six keepers first.
- Entrenching tools by minute 20 on Long: met where researched (median 18.9), but in 4 of 16 sides, as
  before (5 of 16).

Ladder (`ladder:fire --map random --infantry-command`, 150 seeds per match, the final build on the
combined code):

| Seat 0 against seat 1 | Section 3 | Now |
|---|---|---|
| Hard against Normal | 126-24 | 118-32 |
| Normal against Hard | 1-149 | 2-148 |
| Normal against Easy | 150-0 | 150-0 |
| Easy against Normal | 1-149 | 1-149 |
| Hard beats Normal, both ways round | 91.7% (89-95) | 88.7% (85-92) |
| Normal beats Easy, both ways round | 99.7% | 99.7% (99-100) |

Both bars hold (85% and 95%). Hard against Normal is three points under section 3's figure, inside both
intervals; section 3's was taken before round 11's commander joined the tree.

Off is the old game. With Infantry Command off every change here is skipped, and drive-infantry's
toggle-off battles match. `scripts/armour-offhash.ts` turns only Armour Command off, so its default and
Grand War battles still have Infantry Command on and play this commander: those two hashes change
(default 22562ff7ba4f6442 to 906214ce7dc1fbf0, default on a random map 585350e1ad2f5865 to 366c0c6e895a926f,
Grand War 588a3d83835b0a74 to 3fd48de7d26df527) and the legacy battle matches (f0d38f29036310ac). The same
four battles with both toggles off hash identically before and after (022165799f1fc5ba, 9b9405da57298248,
f0d38f29036310ac, b2750c0862b17536, at PR 86 and on this branch).

One fix outside the infantry, in `armour.ts`'s save migration (round 11): a vehicle's lapsed memory of a
hit (`Unit.threat`, past its tick) was dropped on load, but the battle keeps it until the vehicle next
steps, so a save of a vehicle standing still loaded as a different battle. Brutal's "a save at minute
five loads as the same battle" failed on that once this commander changed the battle it plays. The
migration now keeps a lapsed memory (junk and future ticks are still dropped); a drive-armour assertion
covers it. No rule changed: the battle reads the memory exactly as before.

Tests: `scripts/drive-infantry.ts` 215 assertions including the deep battles (new: the home guard at a
paced size and at Quick, the picket's keepers and their walk, the Medics' place, the two Skyhunters at
home, the team cap's stand-ins, and the brake, never on Easy, off, or at a paced size);
`drive-brutal.ts` 90 with its deep sections; `drive-commander9.ts` 22 with its whole battles;
`drive-armour.ts` 277; `npm run check` passes (Fireline's fast drive 352,055, the campaign 7,713, War for
the Planet 33,564). `check:deep` was not run.
