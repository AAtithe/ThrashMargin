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

## 4. Targets and checks

- Ladder (`ladder:fire`, 150 seeds per match): Hard beats Normal at least 80% both ways round (from
  65%); Normal beats Easy stays about 99%.
- Probe, Hard, Quick and Long: upgrades above zero at Quick; aircraft parked under 50%; strikes per
  battle at least doubled; share of army near home and out of any wave clearly down.
- Campaign: `campaign:fire` and `sweep:fire` stay winnable at every difficulty (missions keep their
  commander unless a change is clearly a bug fix).
- `npm run check`, `check:deep`, `drive:fire`, `tours -- fireline`, `check:ui fireline`.

## Build log
