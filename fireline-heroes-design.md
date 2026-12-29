# Fireline: heroes, Generals and the battle screen (design and to-do list)

Started 2026-12-25, after the Spy rework (`fireline-spies-design.md`). The owner asked for the other
heroes, the field General and the doctrine Generals to be made "much more interesting in the same vein",
for a Tech tree button in the top right corner that prompts the player, and for a right bar that never
scrolls. Six design agents audited the code, one strand each; this document merges their work, settles
where they overlapped, and is the to-do list. Tick it off here as each item lands, with the commit.

The rule for every strand, as for the Spy: hidden information, real counterplay, a moment people talk
about, a right-click order where there is a target, the computer able to use it and to counter it, the
campaign and Grand War both covered, and nothing changed in a battle where the strand is not in play.

**Scope switches.** Heroes rules apply only where a hero exists (campaign missions, the Heroes switch in
free play and Grand War, planet side 0), so they need no new toggle. The field General's rules sit behind
the existing `setup.generals`. The doctrine Generals' new rules sit behind a new `setup.generalCommand`
(false in every preset, stated explicitly). Grand War presets keep all of them off; the lobby switches
turn them on (CLAUDE.md invariant 3).

## 0. Groundwork and bugs found by the audit

- [x] **G0.1** Fix: a capture is not interrupted when the Engineer is hurt, although his blurb says it is
  (`tick.ts` capture progress checks movement and distance only). Store `active.hp` at the start.
- [x] **G0.2** Fix: `migrateState` never checks `Building.chargeAt` / `chargedBy`, so a junk save keeps
  them (`state.ts` building migration beside `wary`, `bug`, `forged`).
- [x] **G0.3** Fix: `fireline-round6-design.md` §5 still gives the first-draft doctrine numbers (Hale +10%
  structure health, Kade +10% vehicle speed); the code differs. Correct the document.
- [x] **G0.4** Generalise the Spy's errand (`spyErrandStep`, `spies.ts`) into a hero errand that walks any
  hero to a right-click target in the simulation and uses his ability there. Commando and Engineer then
  lose the browser's `pendingAbility` walk (`GameScreen.tsx`), which a reload forgets.
- [x] **G0.5** One prisoners module (`src/sim/prisoners.ts`) for every capture in this document: a
  General taken by infantry (§4 round 6), an Ace taken on foot (§3 round 2), a hero snatched by the
  Commando (§1 round 6). `Player.captives`, held at the captor's nearest Barracks or Command Yard,
  freed by capturing or destroying that building or by a Commando getting in; the captor gets the
  debrief path from `takenAlive`. Built once, used three times. Built 2026-12-25 (§0.1 below).

### 0.1 G0.5 and F6 as built (2026-12-25)

`src/sim/prisoners.ts`, the computer's side in `src/sim/aiPrisoners.ts`, constants `PRISON_*` in `rules.ts`,
tests in `scripts/drive-prisoners.ts` (seven sections in `npm run drive`).

- **The record.** Not `Player.captives` but one list, `GameState.prisoners` (absent until someone is taken;
  each entry replaced whole, so `cloneState` copies the list): `{ id, kind, of, by, prison, x, y, at, hero? }`.
  `x, y` is the prison's middle, where he walks out if it is destroyed; `hero` is a hero's level, xp, talents
  and the Ace's marks. `migratePrisoners` keeps an entry only when sound (sides that exist and differ, whole
  ids and ticks, a point on the map, a hero with a sound record, a General only where field Generals are);
  `seatView` swaps `of` and `by`.
- **The API, for A2 and C6: one call each.** `takePrisoner(s, unit, by, prison?)` takes a field General or a
  hero (never a plain soldier, never by his own team) into side `by`'s nearest Barracks or Command Yard
  (`prisonFor`), or the `prison` given (the snatch's Command Yard); false, nothing changed, if there is none.
  It sets the unit's hp to 0 and `Unit.taken`, which `removeDead` reads in the same tick: no boom, no fallen
  hero's record (a captive is not dead, so no revive timer runs), a loss in the history. A2 calls it when her
  `ACE_CAPTURE_TICKS` run out; C6 when the Commando reaches his Command Yard, passing it. The rest is shared:
  he talks, both sides are told, and a General's command goes the one way a side loses its General
  (`generalFalls(s, owner, {x, y}, 'taken')`, generals.ts: the doctrine at half, the replacement wait begun,
  merit and rank talents lost, his units near him waver, every side told he "has been taken prisoner"). Readers: `prisonersIn(s, building)`, `prisonersOf(s, side)`,
  `generalHeld(s, side)`, `holdsOurs(s, building, side)`, `prisonNote` (the screen's line).
- **He talks.** `takenAlive`'s debrief is now `talks(s, of, by, ours, theirs)` in `spies.ts`, the Spy's
  messages unchanged: his team's listening posts in the captor's team's structures found, and a computer
  side's next attack wave shown to the captor (`s.debriefs`).
- **Freed.** `prisonersStep`, right after `removeDead`: a prison destroyed, or out of the captor's team's
  hands, and he walks out on the clear ground nearest it at `PRISON_FREED_HP` of his health, a General taking
  command again (`generalUp`) with the doctrine whole but his rank and merit starting again from nothing
  (F2: `generalFalls` dropped them when he was taken, and nothing keeps them for him); a hero with his record and Overdrive or his ability
  ready. If his side has no structure left he is gone.
- **The Commando getting in.** `rescue(s, building, by)` is the hook (frees every prisoner of `by`'s team held
  there). The Commando's existing attack order is the way in: `rescueErrandStep`, called in `tick.ts` just
  before `commandoErrandStep`, walks a Commando told to attack an enemy structure holding his team's men to it
  (`approach`, his ability's range), frees them whatever his charge, and ends the order. It returns false for
  anything else, so the Commando strand's rewrite of his charges is untouched by it.
- **Forfeit.** A General queued or standing for his side, or the same hero on the field or in training, and
  the prisoner is given up at once (both told). The General's button says so before you queue.
- **F6.** In `removeDead`, before anything else: a field General at hp 0 (`takenOnFall`), with enemy infantry
  within `PRISON_TAKE_RANGE` (3) and no ground unit of his own team within `PRISON_ALONE_RANGE` (4), is taken
  by the side of the nearest such soldier that has a Barracks or Command Yard. Only with field Generals.
- **The computer.** Its General held: its Commando, with heroes in play and above half health, is sent at the
  prison first (`commandoRescue`, one line at the top of the hero plan's Commando branch); otherwise a raid of
  up to `PRISON_RAID_SIZE` (6, at least `PRISON_RAID_MIN`, 3) armed ground units not in its wave, every
  `PRISON_RAID_EVERY` (three minutes, `AiMemory.rescueAt`). It trains a replacement only `PRISON_AI_WAIT` (six
  minutes) after he was taken (the design's "after the cooldown" would have given him up at two minutes,
  before a second raid could start). Its counter as captor is the rule itself: its infantry take a lone
  General where they find him.
- **Screen.** A PRISONER badge on the prison (either side's); a line in the selection panel of the prison,
  yours or theirs (`PrisonNote`, now also shown for an enemy structure); the General's button reads "Prisoner in
  their Barracks: take or destroy it, or train a replacement and give him up" and, pressed, centres on the
  prison. How to play (the Generals panel) gives the rule with the numbers from `rules.ts`.
- **Seen in whole battles.** Rare but real: in one of six computer battles a General was taken (seed `pc-5`,
  about minute nine), which the harness replays through a save.

## 1. The Commando (`src/sim/commandos.ts`, `scripts/drive-commando.ts`)

Today: a strong rifle and one Demolition charge with a three-second fuse. Dropped from the ideas: going to
ground (the Marksman already hides when still).

- [x] **C1 Remote charges and the right-click order.** Right-click an enemy structure: he walks there and
  plants (`CHARGE_PLANT_TICKS = 20`, cancelled if hit). No fuse: he carries `COMMANDO_SATCHELS = 3`, one
  back every `SATCHEL_REFILL_TICKS = 300`. The F button becomes Detonate: every charge of his within
  `DETONATE_RANGE = 20` goes off on the next tick. Three on a Command Yard destroy it; one takes 60% as
  today. Counter: a charge is hidden from the owner unless one of his units is within
  `CHARGE_SPOT_RANGE = 3` or a working Intelligence Centre is in reach; seen, infantry defuse it in
  `DEFUSE_TICKS = 30`, an Engineer at once. Kill him or drive him past 20 tiles and the charges are dead.
  Computer: plants two or three, detonates as its wave arrives; sweeps and defuses. Old `chargeAt` saves
  migrate to a charge that fires at that tick. Demolition's briefing becomes "plant all three, then blow".
- [x] **C2 Blowing bridges (vast maps).** Right-click a bridge span; detonating it adds the span to
  `s.brokenBridges`, read as ravine by `occupancy`/`passable` (the `tiles` string never changes, so caches
  hold); units on it die. Rebuilt by an Engineer or Pioneers (`BRIDGE_REPAIR_TICKS = 400`). Computer
  blows a bridge in front of a wave of six or more and reroutes round broken spans (`regions`, `aiFerry`).
  Packed in `pack.ts`.
- [x] **C3 Painting a target.** Paint (key G): a beam on a point within `PAINT_RANGE = 8` for
  `PAINT_TICKS = 40`, then `PAINT_SHELLS = 5` shells of 110 over two seconds, and his side's artillery in
  range fires on it without scatter. `PAINT_COOLDOWN = 1200`. Counter: the beam is drawn for every enemy
  who sees either end; moving, a hit or smoke cancels it.
- [x] **C4 Hijacking a vehicle.** Right-click an enemy ground vehicle (cost up to `HIJACK_MAX_COST = 1600`,
  no hero, aircraft or ship) that has stood still `HIJACK_STILL_TICKS = 20`; after `HIJACK_TICKS = 30`
  beside it, it changes side with him inside (`Unit.crewOf`), and he ejects at half health if it dies.
  Counter: any enemy infantry within `HIJACK_GUARD_RANGE = 3`; moving vehicles are safe. This is the one
  vehicle theft in the design (the Engineer's hot-wire and the Ace's steal were dropped for it).
- [x] **C5 Tripwires.** Ctrl + right-click open ground, a site or a wreck: a hidden satchel that fires on the
  first enemy ground unit within `TRAP_RADIUS = 1.5` (180 damage), lasting `TRAP_TICKS = 3000`, at most
  `TRAP_MAX = 2`, each using a satchel. Spotted and defused like a charge.
- [x] **C6 Snatching a General or hero.** Right-click one below `SNATCH_HP_SHARE = 0.25`; after
  `SNATCH_TICKS = 20` he carries him at `SNATCH_SPEED = 0.6` to his Command Yard, where the captive goes
  into the prisoners module (G0.5). Hurt the Commando and he drops him. In a Grand War with diplomacy, a
  ransom (`RANSOM = 2000`) or a five-minute ceasefire on the Diplomacy panel. He also frees prisoners by
  getting into the building that holds them.
- [x] **C7 Talents.** Short fuse becomes refill x0.8; Extra satchel (four carried) replaces Close quarters.

### 1.1 C1 and C7 as built (2026-12-25)

The rules live in `src/sim/commandos.ts`; the constants (`CHARGE_PLANT_TICKS`, `COMMANDO_SATCHELS`,
`SATCHEL_REFILL_TICKS`, `DETONATE_RANGE`, `CHARGE_HQ_CHARGES`, `DEFUSE_TICKS`, `DEFUSE_REACH`) sit with
`CHARGE_SPOT_RANGE` in `rules.ts`. A charge is an entry in `GameState.charges` (structure, planting side,
Commando, a point on the footprint on his side of it, the tick planted, and `fire` once set off), not a
field on the structure, so a structure can carry several and each has a place a sentry must walk near.
The list appears with the first charge and then stays, empty or not. The right-click is the hero errand's
`attack`: with a satchel he walks there and plants (`hero.active` kind `plant`, its health kept as G0.1 keeps
a capture's, so any wound or step stops him); queued orders plant one after another, which is how
"plant all three" is one shift-click each. His satchels are `hero.satchels` (absent: full) and his
`abilityCd` is the refill, so his level and Short fuse (the old `cooldown` effect, now x0.8 on the refill)
shorten it; Extra satchel is a new talent effect, `satchel`. His ability is now Detonate (target `none`):
every live charge of his within reach gets `fire` for the next tick. One destroys a structure; on a Command
Yard each takes 60% of its full health, but fewer than three never take its last hit point and three
together destroy it (the doc's "three destroy it; one takes 60%" made literal). Read as written, "drive him
past 20 tiles and the charges are dead": a charge whose Commando is dead or more than `DETONATE_RANGE` from
it is dropped, and his side hears. `chargeSeen` is the owner's rule: its team's unit (not an aircraft)
within `CHARGE_SPOT_RANGE` of the charge, or a working Intelligence Centre of the team within
`INTEL_SWEEP_RADIUS`. Seen, any infantry told to attack their own structure take it as a defusing errand
(`defuseFits` in `commands.ts`, `defuseErrandStep` in `tick.ts`); an unseen charge refuses the order, the
same state. `defuseCharge` is the one way a charge goes, by order or by the Engineer's sweep (which finds
charges unseen, within reach of him). Old saves: `migrateState` turns a structure's `chargeAt`/`chargedBy`
into a charge that goes off at that tick, and checks every charge, the satchels and a plant in progress,
junk dropped. The computer: its Commando (free-play heroes) walks his errand by the same order, plants on up
to two more structures within 10 tiles of the first, waits ten tiles back toward home, and detonates when its
wave reaches a charge, 30 seconds after the newest, when he is hurt, or when an enemy stands defusing one
(`aiCommandoDetonate`); every computer side sends its nearest Engineer or soldier off a wave to a charge it
has seen (`aiDefuse`, `ai.ts`). Screen: the renderer draws charges its side can see (its own always, an
enemy's once spotted); the hero bar counts satchels and charges set and shows Planting; the selection
panel has the satchel line and a Detonate button, and a structure of ours carrying a spotted charge says how
to defuse it. Right-click (or a tap) on such a structure with infantry selected defuses. Demolition's briefing is
now "plant all three, then blow"; campaign-check plants all three and detonates, the Firestorm check plants
then detonates, and `campaign-player.ts` plants then blows at once. Tests: `scripts/drive-commando.ts` (six
sections, 116 assertions), the Commando section of `drive.ts` rewritten, `drive-engineer.ts`'s errand, sweep
and save sections moved to remote charges, and `drive-talents.ts` holding Extra satchel.

### 1.2 C2 and E4's bridges as built (2026-12-25)

`src/sim/bridges.ts`; constants `BRIDGE_REPAIR_TICKS`, `BRIDGE_REACH`, `AI_BRIDGE_WAVE`, `AI_BRIDGE_WATCH` in
`rules.ts`; three sections in `scripts/drive-commando.ts` (bridges, saves, the computer).

- **The order.** A right-click on a bridge is a new action, `task` (act `'bridge'`), for jobs at a map point,
  carried on the unit as `Unit.task` (`blow`, `rebuild`, `trap`, `defuse`) beside an ordinary move order to the
  point: any other order drops the task, so nothing else had to learn a new order type. The Commando on his own
  (a mixed selection just walks over the bridge) blows it; an Engineer hero or Pioneers rebuild a blown span;
  infantry defuse an enemy charge their side has seen on it. A unit with no job there, or a point that is no
  bridge, refuses the order (the same state).
- **The charge.** He walks onto the deck and plants in `CHARGE_PLANT_TICKS` (any wound stops him), a satchel
  spent. It is one of his remote charges, `Charge.span` (a tile of the span) with `b` 0: hidden and seen by
  `chargeSeen`, dead when he dies or walks more than `DETONATE_RANGE` off, defused through `defuseCharge`, set off
  by Detonate with his others. One a side per span.
- **Down.** The whole span (bridge tiles joined four ways, `spanOf`) goes into `s.brokenBridges` (ascending
  tile numbers; absent until a bridge is blown), every ground unit on it dies, a kill for his side when it is an
  enemy's, and every walker asks for a new route. `occupancy` marks the tiles -1, so `passable`, the tile
  search, placement and every check of `occ` refuse them; the route map (`coarseFor`, regions.ts) takes a key of
  the blown tiles (`brokenSig`) beside the ground, and so does the commander's land map (`landLabels`,
  aiFerry.ts). The `tiles` string never changes. The renderer draws the open gorge and splintered timber over
  the painted deck.
- **E4, rebuilt.** Beside the span (`BRIDGE_REACH`) for `BRIDGE_REPAIR_TICKS`; the work is the unit's own and
  starts again if it is stopped. Sandbag lines, E4's other half, are not built here (the Engineer strand).
- **Saves.** `migrateState` keeps blown tiles only when they are bridge tiles of the map (repeats once,
  ascending), a task only when sound and riding its move order (blowing and trapping on the Commando only), a
  bridge charge only on a bridge tile. `pack.ts` packs the list as gaps in runs (`packBroken`).
- **The computer.** Its Commando, idle with a satchel and above 45% health, blows the bridge nearest him with
  `AI_BRIDGE_WAVE` enemy ground units within `AI_BRIDGE_WATCH` of it on the far side from home
  (`aiBridgeTarget`), waits back from it, and detonates the moment an enemy ground unit stands on the span
  (`aiSpanReady`; a bridge charge never goes on the 30-second timer). Its Engineer hero or Pioneers rebuild the
  blown span nearest home within 40 tiles (`aiRebuild`, ai.ts). Its armies reroute by the route map.
- **Screen.** The selection panel and the hero bar show the job (`taskLine`); How to play has a Bridges entry.

### 1.3 C3 as built (2026-12-25)

In `commandos.ts`; constants `PAINT_RANGE`, `PAINT_TICKS`, `PAINT_SHELLS`, `PAINT_SHELL_DAMAGE`, `PAINT_SPLASH`
(1.5), `PAINT_SALVO_TICKS` (20, the design's two seconds) and `PAINT_COOLDOWN`; two sections in
`drive-commando.ts`.

- **The order** is a new action, `mark` (the Ace already owns `paint`), from the key G with the Commando alone
  selected (G still repairs a selected structure) and a click on the point. Refused (the same state) beyond
  `PAINT_RANGE`, while painting, or while Paint cools down. He stops where he is; `HeroState.paint` is
  `[x, y, tick begun, his health]` and `paintCd` the cooldown, which starts when he begins (a lost beam still
  costs it, or the beam could be tried for free).
- **The strike.** Held `PAINT_TICKS`, `PAINT_SHELLS` shells (splash projectiles, target 0, his id as shooter, so
  the kills are his) land on the point over `PAINT_SALVO_TICKS`, from his base; and every artillery-weapon unit
  of his side with the point between its minimum and full range fires one shell of its own on it, exactly
  there, its cooldown spent. A step, any wound or smoke at either end loses the beam.
- **Seen.** `paintSeenBy`: his own team, or an enemy with a unit whose sight takes in him or the point. The
  renderer draws the beam and a closing ring for side 0 by that rule; the side under it hears the shells.
- **The computer.** Its Commando paints an enemy structure in reach (a Command Yard first), or three enemy ground
  units within `PAINT_SPLASH` of one another (`aiPaint`); its counter (`aiDodgePaint`, ai.ts) walks its units
  out from under a beam it sees and sets its idle armed units in range on the Commando.
- **Screen.** The selection panel says when Paint is ready and how long the beam has to run; the hint bar
  names the click; the keys list and How to play give it with the numbers.

### 1.4 C4 as built (2026-12-25)

In `commandos.ts`; constants `HIJACK_*` in `rules.ts` (`HIJACK_REACH`, 1.2 tiles, added); two sections in
`drive-commando.ts`.

- **The order** is his ordinary attack on an enemy ground vehicle he may take (`hijackable`: cost up to
  `HIJACK_MAX_COST`, no hero, General, aircraft or ship, nobody aboard, not already crewed). `hijackErrandStep`,
  called in `tick.ts` beside his plant errand, walks him within `HIJACK_REACH`, waits while it moves, and starts
  `hero.active` kind `hijack`. With enemy infantry within `HIJACK_GUARD_RANGE` of it the errand gives way and he
  shoots, as before.
- **Still for `HIJACK_STILL_TICKS`.** Nothing kept a vehicle's stillness outside Armour Command, and adding a
  count to every vehicle would have changed every battle's saves. So: where Armour Command's `settled` already
  says it has stood still that long he is straight in (`HIJACK_TICKS`); otherwise he watches it stand still
  beside him first, `HIJACK_STILL_TICKS + HIJACK_TICKS` in all. The vehicle moving, a wound, his stepping away or
  a guard arriving stops him.
- **In.** The vehicle changes side; the Commando leaves `s.units` and rides as `Unit.crewOf` (the design's name,
  on the vehicle), his record frozen. Destroyed, he gets out of the wreck at half his health (`ejectCrew` from
  `removeDead`); Unload on it ("Get him out" in its panel) lets him out whenever. Inside he still counts as in the
  field (`heroCount`, heroes.ts), a crewed vehicle is never disbanded, he comes home from a mission inside one
  (`missionOutcome`), and `seatView` swaps him with it.
- **Saves.** A crew kept only as a sound Commando hero of the vehicle's side (at rest, no ability under way); a
  hijack under way only with whole ticks below its need.
- **The computer.** Its Commando, above half health and on no other errand, takes an unguarded, standing enemy
  vehicle within 12 tiles (`aiHijack`); its counter is to drive off from a Commando it sees at one of its own
  (`aiHijackDodge`), since a moving vehicle is safe.
- **Screen.** A ring fills round the vehicle; the selection panel shows the count and, on a crewed vehicle, the
  Commando inside and the button; a toast on the right-click says whether he will take it or shoot.

### 1.5 C5 as built (2026-12-25)

In `commandos.ts`; constants `TRAP_RADIUS`, `TRAP_DAMAGE`, `TRAP_TICKS`, `TRAP_MAX`; two sections in
`drive-commando.ts`.

- **Laying.** Ctrl + right-click (the `task` action, act `'trap'`): he walks to the point (as near as the ground
  lets him, so a site's or a wreck's edge does) and lays it where he stands in `CHARGE_PLANT_TICKS`, a satchel
  spent, any wound stopping him. `TRAP_MAX` is his at a time (a third is refused). `s.traps` (absent until one
  is laid): side, layer, point, tick laid.
- **Going off.** `trapsStep` (tick.ts, after the charges): the nearest enemy ground unit within `TRAP_RADIUS`
  (lowest id on a tie; never an aircraft, a ship or the untouchable) takes `TRAP_DAMAGE`, a kill for the side that
  laid it if he dies; one past `TRAP_TICKS` is gone. It stands without its Commando.
- **Counter.** Seen exactly as a charge (`chargeSeen`, now taking any `{ side, x, y }`); a right-click on a seen
  enemy tripwire with infantry defuses it in `DEFUSE_TICKS`, an Engineer at once, through `defuseTrap`, the one
  way one goes; a man defusing it never sets it off (without that rule defusing would be walking into it). The
  Engineer's sweep (`engineers.ts`, a marked two-line edit) finds them within `CHARGE_SPOT_RANGE`.
- **The computer.** Its Commando, home with full satchels and nothing to raid, lays his tripwires 14 tiles out
  toward the nearest enemy Command Yard (`aiTrap`); every computer side sends its nearest soldier to a tripwire
  it has seen (`aiDefuseTraps`).
- **Screen.** Ours drawn always and theirs once seen (a satchel with its wire); the Commando's panel counts his;
  How to play has a Tripwires entry. Saves keep sound tripwires and drop junk; `seatView` swaps their side.

### 1.6 C6 as built (2026-12-25)

In `commandos.ts`; constants `SNATCH_HP_SHARE`, `SNATCH_TICKS`, `SNATCH_SPEED`, with `SNATCH_REACH` (1.2) and
`SNATCH_DELIVER` (2) added; two sections in `drive-commando.ts`.

- **The order** is his attack on an enemy field General or hero on foot below `SNATCH_HP_SHARE` of his health
  (`snatchable`; the Ace in her tank is not on foot). `snatchErrandStep` (tick.ts, before the hijack) closes to
  `SNATCH_REACH` and starts `hero.active` kind `snatch`; above the share he shoots, as before, and the errand
  takes over the moment the man drops below it.
- **Carried.** After `SNATCH_TICKS` (he gets away or the Commando is hurt: stopped) the kind becomes `carry`, the
  captive is marked `Unit.heldBy` and held at the Commando's side (no orders, no fire, out of the crowd's
  pushing), and the Commando's own order walks him to his side's nearest Command Yard (a Barracks if there is
  none) at `SNATCH_SPEED` of his pace; you may steer him elsewhere. Within `SNATCH_DELIVER` of the yard the
  captive goes to `takePrisoner(s, unit, by, yard)`, so he talks, a General's command falls through
  `generalFalls`, and he is freed as any prisoner (G0.5). Any wound to the Commando and he drops him; the
  Commando down, the mark lapses on the captive's next tick (`heldStill`).
- **Saves** keep a snatch under way (whole ticks below the need) and a carry, and let a captive go whose
  Commando is not carrying him.
- **The computer** snatches a General or hero of yours within 12 tiles that it may (`aiSnatch`), and throws its
  armed units within 14 tiles at a Commando snatching or carrying one of its own (`aiSnatchCounter`).
- **Screen.** A ring on the man, filling while he is overpowered and full while he is carried; the panel says
  which; a toast on the right-click; How to play has a Snatching entry.
- [x] **The Grand War ransom or five-minute ceasefire on the Diplomacy panel.** Left out of C6 at first (diplomacy
  had no offer type naming a prisoner or carrying credits); built since as a strand of its own, §1.7.

### 1.7 The Grand War ransom as built (2026-12-29)

`src/sim/ransom.ts`; constants `RANSOM` (2000) and `RANSOM_*` in `rules.ts`; seven sections in `scripts/drive-ransom.ts`,
listed with the Prisoners sections (`drive-prisoners.ts`, "Prisoners: ransom ...").

- **Where.** Only in a Grand War with diplomacy (`diplomacyOn`), only between a prisoner's side (`p.of`) and his holder
  (`p.by`). Anywhere else nothing reads it: a skirmish with a General taken and a Grand War without diplomacy holding a
  prisoner replay byte-identically to fingerprints recorded before it was built (`BEFORE_RANSOM`).
- **The price.** The fair price is `RANSOM` for a General; for a hero `RANSOM` x (`RANSOM_HERO_BASE` + `RANSOM_HERO_LEVEL`
  a level above the first): 1000 at level one to 3000 at level five, in whole fifties.
- **Who offers.** Either side, in credits at the fair price or, while the two are at war, a ceasefire of
  `RANSOM_CEASEFIRE_TICKS` (five minutes, in place of the usual ten). The `ransom` action; the answer is `ransomAnswer`,
  given only by the side an offer was made to.
- **Refused, the same state back** (`ransomProblem`, `ransomAnswerProblem`): no diplomacy, no such prisoner, not his
  side or his holder, either power out of the war, an offer for him already standing, a ceasefire when not at war (credits
  may be paid at peace), his side unable to pay, nowhere to hand him back; for an answer also no such offer, not made to
  you, lapsed, he is no longer held. Declining needs only the offer.
- **Settled** (`settle`): he walks free through the prisoners module's one way out (`ransomRelease`, which calls its
  `release`: `PRISON_FREED_HP`, a General back in command through `generalUp`, a hero with his record), but beside his own
  side's Command Yard (`handBackAt`, or its structure nearest the prison), not at the prison door where its guns would kill
  him. The credits go from his side's purse to the holder's, the same subtraction and addition the Spy's theft uses, so the
  sum of all purses is unchanged; or the pair's stance becomes a ceasefire through `setPair`, and a treaty offer between them
  to the player is spent, as a signed treaty spends it. Both sides are told through `tell`.
- **Standing offers** (`s.grand.ransoms`, absent while none stands): made to a person (the player, or a person's seat),
  standing `RANSOM_OFFER_TICKS` (two minutes). Void the moment the prisoner is no longer held (freed, rescued, given up for a
  replacement) or either power is out of the war (`ransomStep`, every second after the diplomatic step; both sides told);
  an answer meanwhile is refused.
- **The computer's price** (`askPrice`, `bidMax`): the fair price moved `RANSOM_TRUST_SHARE` (1%) for each point of trust
  from 50, so a holder that trusts you 10 asks 40% more and a payer at 10 pays 40% less; a feared holder (renown, D5) asks
  `RANSOM_FEARED` (25%) more, and a payer that fears its holder pays that much more; it pays up to `RANSOM_NEED_GENERAL`
  (1.5) times for its own General (its command back), the fair price for a hero, and never below `RANSOM_RESERVE` (500)
  credits left. A ceasefire for him: the holder wants a ceasefire's `proposalScore` `RANSOM_CEASEFIRE_PULL` (10) above
  `TREATY_ACCEPT.c`, the payer takes one 10 below it.
- **The computer answers** a player's offer at once (`ransomVerdict`). Refusing credits, or a ceasefire, it counters in
  credits as a standing offer (`counter`): the holder its asking price if the player can pay it, his side the most it pays if
  that is at least `RANSOM_COUNTER_FLOOR` (half) of the fair price. Otherwise it refuses with a reason.
- **The computer offers** on the diplomatic beat, `RANSOM_AI_WAIT` (two minutes) after the capture and then every
  `RANSOM_AI_BEATS` (three) beats while no offer for him stands: the holder asks peace if it wants it, else its price if the
  player can pay; his side offers peace if it would take it, else what it pays up to the fair price. Between two computer
  powers the bargain is struck at once (peace if both would, else credits when the payer's most reaches the asking price).
  Computer purses in a Grand War are thin, so in whole wars computer powers mostly bargain a General home for a ceasefire;
  heroes, worth less to them than their asking price at low trust, mostly stay held.
- **Saves** keep an offer only when sound (whole ids and ticks, the two ends his side and his holder, a prisoner still held,
  a price in credits or 0 with a ceasefire, one per prisoner); `seatView` swaps who offers and who answers.
- **Screen.** The Diplomacy panel has a row for each prisoner either way: who he is and who holds him, the fair price, and
  Offer or Ask (credits, a ceasefire), disabled with the reason; an offer to you shows its terms and time with Accept and
  Decline. The tab's count includes ransom offers. How to play (Grand War) gives the rule from the constants.
- **Changed on the way.** A prisoner's name in the messages lost its "The": "Our Commando is free", never "Our The Commando".

## 2. The Engineer (`src/sim/engineers.ts`, `scripts/drive-engineer.ts`)

Today: repairs vehicles beside him and captures a structure in five seconds.

- [x] **E1 The order.** Right-click an enemy structure: walked and captured in the simulation (G0.4).
  Right-click your own damaged structure: he mends it at `ENGINEER_STRUCT_REPAIR = 1` hp a tick, free.
  Damage interrupts a capture (G0.1). Borrowed Steel's fingerprint in `drive-planet-battle.ts` is
  re-recorded.
- [x] **E2 The sweep.** Standing `ENGINEER_SWEEP_TICKS = 30` within a tile of his own structure he finds a
  listening post in it (`dropBug`), voids forged orders, and finds and defuses Commando charges and
  tripwires within `CHARGE_SPOT_RANGE`. Computer: an idle Engineer patrols its War Factory, Research Lab and
  Command Yard. A found bug still exposes a turned commander.

**As built (G0.1 to G0.4, E1, E2; 2026-12-25).** The errand lives in `src/sim/heroErrand.ts` (`approach`, the
walk shared by all three, and the Commando's `commandoErrandStep`), `spies.ts` (`spyErrandStep`, its walk now
`approach`, its behaviour unchanged) and `src/sim/engineers.ts` (`engineerErrandStep`, `engineerSweepStep`,
`mendable`, `engineerErrandFits`, `engineerStatus`); `tick.ts` calls them from the unit's update. The order is
the ordinary `attack`: `commands.ts` lets an Engineer hero take it on an enemy structure (not a Command Yard)
or on a damaged structure of his own team, though he carries no weapon, and lets nobody else attack their own.
A Commando told to attack an enemy structure with his charge ready walks there and plants it; with it
recharging, or a charge already set there, he shoots as before (kept minimal for C1). The browser's
`pendingAbility` walk is gone; the F-then-click targeting gives the same order. G0.1 keeps `hp` on the capture
(raised if he is healed) and any loss below it interrupts; a save without it is not checked. G0.2 keeps
`chargeAt` only as a whole tick and `chargedBy` only as a unit id beside it; `migrateState` also checks a
capture in progress (target, progress 0 to 1, hp). E1 mends at `ENGINEER_STRUCT_REPAIR` a tick to
`structureMaxHp`. E2's stamp is `Unit.sweep` (the tick he began standing still within
`ENGINEER_SWEEP_REACH = 1` of a structure of his team); from `ENGINEER_SWEEP_TICKS` on he sweeps every tick,
so a charge planted beside a swept Engineer never goes off. Tripwires (C5) do not exist yet: the Commando
strand adds them to the sweep. The computer's idle Engineer mends the most damaged of its structures within
25 tiles of home that nothing armed is near, else patrols its War Factory, Research Lab and Command Yard, 30
seconds at each (`engineerIdle`, `aiHeroes.ts`). The hero bar shows Mending, To mend, To capture, Sweeping and
Swept; the renderer draws the capture ring filling with the structure's health while he mends. Borrowed
Steel's fingerprint did not move; three other `heroes:600` hashes (Fireline, Bastion Line, Last Light) moved
only by the new `sweep` field, and were re-recorded (each equals its old hash with that field left out).
Tests: `scripts/drive-engineer.ts` (six sections, 109 assertions).

- [x] **E3 Booby-trapped structures.** Right-click your own structure with Capture ready: rigged in
  `RIG_TICKS = 50`, at most `RIG_MAX = 3` a side, unseen except by an enemy Engineer within
  `RIG_SPOT_RANGE = 4`. An enemy capture or Spy there sets it off: the structure goes, `RIG_BLAST = 250`
  within `RIG_RADIUS = 2.5`, the Spy dies and plants no bug. Counter: an Engineer who sees it defuses it
  first (`RIG_DEFUSE_TICKS = 40`). The Combine rigs one structure in the mission Fireline.
- [x] **E4 Bridges and field works.** Rebuilds a blown bridge (C2) and raises a sandbag line on his own
  ground. (Replaces the dropped hot-wire.) The sandbag line is built (§2.2); the bridge half is built
  with C2 (§1.2): an Engineer hero or Pioneers rebuild a blown span.
- [x] **E5 Reverse engineering.** Right-click a structure you captured (`Building.takenFrom`): he dismantles
  it over `REVERSE_TICKS = 200`. A War Factory or Barracks of the other army adds its best unit your army
  lacks to your build list for the battle (`Player.reversed`); a Lab or Tech Centre refunds half its cost
  and gives one upgrade. In a mission the plans are kept if you win.
- [x] **E6 Detonate a rig.** A rigged structure gets a Detonate button (`DETONATE_BLAST = 400` within 3
  tiles) while the Engineer lives: capture their Refinery, rig it, let their army gather to retake it,
  blow it. Computer detonates at `DETONATE_VALUE = 2000` of enemy units in reach. Friendly fire on an ally
  costs trust in a Grand War.

### 2.1 E3 as built (2026-12-25)

The rules are the block marked `heroes:E3` in `src/sim/engineers.ts`; the constants (`RIG_TICKS`, `RIG_MAX`,
`RIG_SPOT_RANGE`, `RIG_BLAST`, `RIG_RADIUS`, `RIG_DEFUSE_TICKS`) sit after the Commando's in `rules.ts`.

- **The record.** `GameState.rigs`, absent until the first rig: `{ b, side, by, at, fire?, big? }`, one per
  structure, so keyed by the structure and taking no id (a mission's rig consumes no `nextId`, which keeps
  every other id of the battle where it was). `migrateRigs` keeps one only on a standing structure of the
  side that rigged it (never a Command Yard or a wall), with whole ids and ticks; `seatView` swaps `side`.
- **Rigging.** The right-click on his own structure (`ownJob`): damaged, he mends it (E1); whole, with no rig
  on it and fewer than `RIG_MAX` of his side's standing, he rigs it. The order is taken while Capture
  recharges and he waits beside it, as for a capture. `hero.active` kind `rig` keeps his health as the plant
  does: any wound, a step or another order stops it. Done, Capture's recharge starts.
- **Seen.** `rigSeen`: its own team always; another team only by an Engineer hero of its team within
  `RIG_SPOT_RANGE` of the footprint. Nothing else sees one, the Intelligence Centre included.
- **Set off.** `rigTrip`, called at the top of `completeCapture` and in the Spy's branch of `doAbility`: the
  capture or infiltration does not happen (no side change, no listening post, nothing stolen), the Spy's
  health goes to 0, and the rig gets `fire`. `rigsStep` (tick.ts, after the charges) brings the structure down
  and hurts every ground unit not of the rigging side within `RIG_RADIUS` of the footprint by `RIG_BLAST`,
  half at the edge, as a shell of that side (the kill booked to its Engineer while he stands).
- **Defused.** An Engineer who reaches a structure carrying a rig his side sees starts `hero.active` kind
  `unrig` (`startUnrig`, from his errand and from `doAbility`, so the computer's direct Capture defuses first
  too); `RIG_DEFUSE_TICKS` later it is gone, both sides told, and the errand goes on to the capture.
- **A reading of the design.** An Engineer always comes within `RIG_SPOT_RANGE` of what he captures, so he
  always sees the rig and defuses it first: a capture sets one off only when the rig was laid while he was
  already at work (the harness holds that case). The trap's prey is the Spy, and its cost to an Engineer is
  the four seconds beside it. E6 adds the bait.
- **Harder to spot (2026-12-26, the owner's call).** As first built a capturing Engineer always saw the rig
  first, so traps caught Spies and almost never an Engineer. Now an enemy Engineer finds a rig only standing
  still within `RIG_SPOT_RANGE` (1.5) of the structure for `RIG_SEARCH_TICKS` (3 seconds), not capturing
  (`Unit.search`, `engineerSearchStep`, `searched`). Told to capture at once he goes straight in and a rig goes
  up with him; walked beside it and left standing, he finds it and defuses it first. The computer's Engineer
  looks first on Normal and Hard (`looksFirst`, in its errand and in `aiHeroes.ts`), not on Easy.
- **The computer.** Its idle Engineer, with Capture ready and nothing to capture or mend, rigs the structure
  of its own (Refinery, Generator, War Factory, Barracks, Research Lab, Tech Centre) nearest an enemy
  structure, near home and unguarded (`rigTarget`, `aiHeroes.ts`). Its counter: its Engineer's capture
  defuses a seen rig, and its Spy keeps out of any structure its Engineer has found rigged (`spySkip`).
- **The campaign.** `MissionSpec.rigged`: in Fireline the Combine's first Refinery is rigged from the start
  (`by: 0`, no Engineer), and the briefing warns that only the Engineer will see the wiring, close up.
  campaign-check plays every mission to a win as before; Fireline's four story hashes in
  `drive-planet-battle.ts` were re-recorded, each equal to its old value with `rigs` left out.
- **Screen.** A RIGGED badge (ours always, theirs once our Engineer sees it); a line in the structure's
  selection panel (`src/game/EngineerNotes.tsx`); the hero bar says Rigging, Defusing or To rig; the toast on
  the right-click says rig or mend; How to play has its own paragraph with the numbers from `rules.ts`.
- **Tests.** `scripts/drive-engineer.ts`, six sections marked (E3), 72 assertions.

### 2.2 E4, the field works half, as built (2026-12-25)

The block marked `heroes:E4` in `engineers.ts`; `FIELDWORKS_LENGTH` (3), `FIELDWORKS_TICKS` (30) and
`FIELDWORKS_REACH` (2) in `rules.ts`. The design names no numbers or input; these are mine.

- **The order.** A new action, `{ type: 'fieldworks', id, x, y }`, from Ctrl + right-click on open ground with
  the Engineer alone selected (`GameScreen.tsx`). `fieldworksProblem` refuses it (the same state) unless at
  least one tile of the line passes the side's own Sandbag Wall placement (`placementProblem`: open ground,
  no ore, nobody standing there, inside the build radius or the borders), which is what "his own ground"
  means here.
- **The line.** Three tiles round the point, middle first, running across his way there (`worksTiles`,
  `worksPlan`); he walks to a place 1.2 tiles back from the middle on his side and, standing, lays one Sandbag
  Wall every `FIELDWORKS_TICKS`, free, skipping a tile that has stopped being buildable. `hero.works` holds
  the job (replaced whole each tick it changes); any other order drops it; `migrateState` keeps it only when
  sound and only on the Engineer.
- **The computer.** Its idle Engineer, with nothing to capture, mend or rig, lays one line `WORKS_OUT` (4)
  tiles beyond its Command Yard toward the nearest enemy structure, and another only if no wall of its own
  stands near that spot (`worksSpot`, `aiHeroes.ts`). The counter is the wall's own: it is a target like any.
- **Screen.** The hero bar says Sandbags n/3; the Engineer's selection line (`EngineerHeroNote`) shows the
  line's progress or how to start one; How to play has a paragraph.
- **Tests.** Two sections marked (E4) in `drive-engineer.ts`, 24 assertions.

### 2.3 E5 as built (2026-12-25)

The block marked `heroes:E5` in `engineers.ts`. The design's `REVERSE_TICKS` was taken (Armour Command's
reverse), so the constants are `DISMANTLE_TICKS` (200) and `DISMANTLE_REFUND` (0.5) in `rules.ts`.

- **The mark.** `completeCapture` sets `Building.takenFrom` to the side it was taken from (cleared again if
  that side takes it back). `migrateReversed` keeps it only as another side's number.
- **The order.** The right-click on his own structure (`ownJob`): damaged, mended first; captured (a War
  Factory, Barracks, Research Lab or Tech Centre), taken apart (`reversible`); otherwise rigged (E3). He
  starts at once beside it (no Capture needed), `hero.active` kind `reverse`, stopped by a wound or a step.
- **What it gives.** The structure goes, no crew and no wreck. A War Factory or Barracks: the dearest vehicle
  or soldier the other side may field and his side may not, with its requirements within his side's reach
  (`reverseBlueprint`), goes into `PlayerState.reversed`, which `techAllowed` reads past the army's list and,
  in a mission, past `s.allowed`; the build tab shows it after its own items (`menuFor`). In a campaign mission
  side 0's unit also joins `s.allowed` and `mission.stolen`, the Spy's stolen-plans path, kept on a win. A
  Research Lab or Tech Centre, or anything with nothing to teach: `DISMANTLE_REFUND` of its price, and for a lab
  one technology the other side has finished (`stealableUpgrade`, `grantUpgrade`).
- **The computer.** Its idle Engineer takes apart a captured lab near home, and a captured War Factory or
  Barracks only when it has one of its own of the kind (the computer's builder does not use a learned unit,
  so a factory it cannot replace is worth more standing).
- **Screen.** A line on our captured structure saying what taking it apart would give (`TakenNote`); the hero
  bar says Dismantling or To dismantle; the toast says so; How to play has a paragraph.
- **Tests.** Four sections marked (E5) in `drive-engineer.ts`, 30 assertions: Meridian learning Ashen's
  vehicle in free play, a lab's refund and technology, a mission's plans kept through `missionOutcome`, the
  computer.

### 2.4 E6 as built (2026-12-25)

The block marked `heroes:E6` in `engineers.ts`; `DETONATE_BLAST` (400), `RIG_DETONATE_RADIUS` (3, the design's
"within 3 tiles"), `DETONATE_VALUE` (2000) and `RIG_FRIENDLY_TRUST` (10, mine) in `rules.ts`.

- **The order.** A new action, `{ type: 'detonateRig', id }` (the structure), from the Detonate button on our
  rigged structure's selection panel (`EngineerNotes.tsx`). `rigDetonateProblem` refuses it unless the rig is
  the side's own, not already set off, and the Engineer who laid it (`Rig.by`) stands alive on that side; a
  mission's rig (`by: 0`) is never set off by hand. Pressed, the rig gets `fire` on the next tick and `big`.
- **The blast.** `rigsStep` reads `big`: `DETONATE_BLAST` within `RIG_DETONATE_RADIUS` in place of
  `RIG_BLAST` within `RIG_RADIUS`, the structure lost either way. The bait play works because the Engineer
  rigs any whole structure of his side, a captured Refinery included (a captured War Factory, Barracks or lab
  is taken apart instead, E5).
- **Friendly fire.** Every rig's blast, tripped or by hand, hurts an ally's ground units too, with no kill
  booked to anyone; in a Grand War with diplomacy each ally caught loses `RIG_FRIENDLY_TRUST` of its trust in
  the side, once a blast, and both hear (`friendlyFire`, the block marked `heroes:E6` in `grandDiplomacy.ts`).
- **The computer.** Each decision, with an Engineer (`aiRigDetonate`, from `heroPlan`): a rig of its own whose
  Engineer lives goes up once enemy ground units worth `DETONATE_VALUE` stand within reach (`rigCatch`) and
  none of its allies' do. Its counter to the player's bait is E3's: its Engineer sent to retake a structure
  sees the rig and defuses it first.
- **Screen.** The Detonate button with its reason when refused; How to play has a paragraph.
- **Tests.** Three sections marked (E6) in `drive-engineer.ts`, 22 assertions.

## 3. The Ace (`src/sim/ace.ts`, `scripts/drive-ace.ts`)

Today: a prototype tank with Overdrive; the computer just rides her with the wave.

- [x] **A1 Kill marks, painted or plain.** Each kill adds a mark (`ACE_MARKS_MAX = 20`). Painted, with
  `ACE_DREAD_MARKS = 5` or more, enemy ground units within `ACE_DREAD_RADIUS = 6` that see her waver
  (vehicles reload x1.2, infantry suppressed). Plain (the default), enemies see an ordinary Tank (renderer
  and `seatView`), and the computer's targeting ignores her, until three hits in ten seconds give her
  away for 30 seconds. Repainting takes `ACE_REPAINT_TICKS = 50` standing still. Counter: break sight;
  elite units and a General near by are immune; an enemy Spy or Intelligence Centre sees through plain
  colours. Marks carry between missions.
  Built 2026-12-25 (§3.1 below).
- [x] **A2 Bailed out, walking home.** Her tank's death leaves her on foot (60 hp, unseen beyond
  `ACE_AFOOT_SPOT = 3`, marks halved). Within two tiles of her War Factory or Command Yard she remounts
  after `ACE_REMOUNT_TICKS = 300` (800 credits in free play, free in missions). A second death is the old
  fallen rule. Enemy infantry beside her for `ACE_CAPTURE_TICKS = 40` take her prisoner (G0.5).
  keepAlive objectives are met on foot. Built 2026-12-25 (§3.2 below).
- [x] **A3 Platoon leader.** With up to three tanks selected, Form platoon: members within six tiles
  reload x0.9, fire at her target and share Overdrive's speed; leaderless for 15 seconds if she is
  knocked out. Built 2026-12-25 (§3.3 below).
- [x] **A4 The nemesis.** Rival Aces sense each other within `ACE_SENSE_RANGE = 12` (a ping both ways); in
  sight within seven tiles they duel (x1.3 to each other, three marks to the winner), and one knocked out
  by the other holds a grudge. Campaign: Major Kessel of the Combine appears in Convoy North and Bastion
  Line, escapes when beaten and returns stronger, until he is destroyed on foot. Built 2026-12-25 (§3.4 below).
- [x] **A5 Ram and last stand.** In Overdrive, ram an enemy vehicle beside her (30% of its health, a
  two-second stun, 10% of hers), once per Overdrive. The first time she drops below 20% in a life, 15
  seconds of x1.3 damage, immune to dread, each kill restoring 10%. Built 2026-12-25 (§3.5 below).
- [x] **A6 Take the wheel.** On foot, climb into one of your own tanks beside her and fight it as the Ace
  (her level, talents, marks and Overdrive on its stats). Her prototype comes back only at home. Built 2026-12-25 (§3.6 below).

### 3.1 A1 as built

`src/sim/ace.ts`, constants `ACE_*` in `rules.ts`, `scripts/drive-ace.ts` (ten sections in `npm run drive`).

- **Marks.** `HeroState.marks`, one per enemy unit she destroys (a structure is none), to `ACE_MARKS_MAX`. In a
  campaign the Ace standing at the end brings her marks home (`missionOutcome`, `applyOutcome`, `HeroRecord.marks`,
  never fewer than she brought); fallen, she keeps the marks she brought. In free play a recruited-again Ace gets
  hers back (`heroFallen.ace.marks`).
- **Repaint.** `{type:'paint', id}` starts a repaint (`HeroState.repaint`, ticks) and stops her; any move
  stops it, and a second press cancels it. Buttons: Repaint in the selection panel (`selectionActions.ts`, never
  the F key) and a colours button beside Overdrive on the hero bar.
- **Plain.** `asSeen(s, u, viewer)` turns an unknown enemy Ace into a Tank at the same share of health for the
  renderer, the selection panel and an online seat's view (`seatView`, so a view swapped twice loses the
  disguise: harmless, a view is never stepped or sent). `aceKnown` is true for her own team, painted, given away
  (`HeroState.shown`, after `ACE_GIVEAWAY_HITS` enemy hits in `ACE_GIVEAWAY_TICKS`, kept in `HeroState.hits`), or
  with an enemy Spy or working Intelligence Centre in reach (`spottedBy`, now exported from `spies.ts`).
- **Dread.** Painted with `ACE_DREAD_MARKS`, every `ACE_DREAD_SCAN` ticks enemy ground units within
  `ACE_DREAD_RADIUS` and within their own sight of her get `Unit.dread` for `ACE_DREAD_TICKS`: reload
  `ACE_DREAD_RELOAD` times slower; with Infantry Command a soldier is pinned (suppression raised to
  `SUPPRESS_AT`) instead. Immune: elite, in their General's aura, heroes and Generals; smoke round her hides her.
  Infantry without Infantry Command waver like vehicles (the design's "suppressed" needs that toggle).
- **The computer.** `acquire` scores a painted enemy Ace `ACE_FOCUS_TILES` nearer for a computer side only;
  `aceAi` (from `runAi`, after the commander) switches its idle and attack-moving units within
  `ACE_FOCUS_RANGE` to her. Given away in plain colours she is known (shown as the Ace, open to its Spy) but not
  singled out: focused on every give-away, she was lost in Ace of Spades at Normal by the plan that wins it
  (`campaign-check.ts`). It paints its own Ace with five marks while her wave gathers and repaints plain once she
  is home. Its Spy's prey (`preyFor`) skips a plain Ace it does not know.
- **No speed hook.** A1 changes no unit's speed; dread is a reload effect only.
- **Found on the way.** `migrateState` dropped `HeroState.talents`, so a reloaded battle lost them; kept now.
  And forged orders (`spies.ts` §13) could hand a War Factory's freshly recruited Ace to the Spy's side, giving it
  two (drive-heroes "never more than one of each hero", seed b, once this round moved that battle): a hero never
  comes out forged now, and the orders wait for the next vehicle.

### 3.2 A2 as built

- **Bailing out.** `aceBailOut` (ace.ts), from `removeDead` right after the taken-prisoner branch: an Ace in her
  tank at hp 0 (not deserted, not taken) stays on the field with `HeroState.afoot`, at full health for her level
  on foot (`heroMaxHp` of `ACE_AFOOT_UNIT`, 60 at level 1), her marks halved (rounded down; none left, the field
  goes), and her tank's fields dropped (colours, repaint, give-away, Overdrive's run). The tank still blows up and
  its killer still gets the kill and the mark. No fallen record, so `keepAlive` holds and `missionOutcome` brings
  her home alive.
- **On foot.** `unitSpecOf` (specs.ts) returns `ACE_AFOOT_UNIT` for her: infantry, infantry armour, a pistol, a
  rifleman's pace. Her `kind` stays `'ace'`, so every hero record, `heroCount`, the campaign and the hero bar still
  find her. `stealthSeen` (sites.ts) asks `seenAfoot`: her own team always, an enemy unit or structure within
  `ACE_AFOOT_SPOT`, or the Spy's rule (`spottedBy`). The targeting checks in tick.ts and commands.ts that ask
  `canHide` ask `aceAfoot` beside it. No Overdrive (`abilityProblem`) and no repaint (`paintProblem`) on foot.
- **Remounting.** `aceAfootStep`: within `ACE_REMOUNT_RANGE` of her own War Factory or Command Yard the count
  (`HeroState.remount`) runs to `ACE_REMOUNT_TICKS`, then `remountCost` (800 in free play, free in a mission or a
  planet battle) is paid and she is in a new prototype at full health. Short of credits she waits at the last
  tick, told once every 30 seconds. Leaving starts the count again.
- **Taken.** Enemy infantry within `ACE_CAPTURE_RANGE` (1.5) count `HeroState.caught`; at `ACE_CAPTURE_TICKS` the
  nearest soldier's side takes her through `takePrisoner` (her halved marks on the prisoner's record). With no
  Barracks or Command Yard to hold her the count starts again. Freed, she walks out on foot (`aceFreed`, called
  from `release` in prisoners.ts) and walks home like any Ace bailed out.
- **The computer.** `aceAi`: its own Ace on foot walks to its nearest War Factory or Command Yard (stance hold);
  `heroKeptBack` keeps her out of the waves. Its counter: an enemy Ace on foot that it sees draws up to
  `ACE_CAPTURE_SQUAD` (2) of its idle or attack-moving soldiers within twice `ACE_AFOOT_SPOT`, sent to stand on her.
- **Screen.** Drawn as a soldier (`aceLook`), half see-through to her own side like a hidden Spy, an enemy one
  drawn only when `stealthSeen`; a bar under her fills blue as she remounts and red as she is being taken. The
  selection panel's Ace line and the hero bar (`aceStatus`) say where she is; the colours button is disabled on
  foot. How to play (the heroes list) gives the rule with the numbers from `rules.ts`.
- **Campaign.** `campaign-check` passes unchanged: every mission is still won at every difficulty.

### 3.3 A3 as built

- **Forming.** `{type:'platoon', id, ids}`: up to `ACE_PLATOON_MAX` (3) of her side's tanks (`ACE_TANK_KINDS`: Battle
  Tank, Flame Tank, Bastion, Railgun Tank, Atomic Tank, Tank Destroyer) within `ACE_PLATOON_RANGE` (6) of her, in
  her tank. Each member carries `Unit.platoon` (her id); a new platoon replaces the old, and an empty list breaks it
  up. Buttons: Form platoon (the Ace and the tanks selected) and Break platoon (the Ace alone, leading one).
- **In battle.** Within `ACE_PLATOON_RANGE` of her: reload `ACE_PLATOON_RELOAD` (0.9) times (`platoonReloadMul`, in
  the reload chain), her Overdrive's speed (`platoonSpeedMul`, in `stepAlong`), and every few ticks an idle or
  attack-moving member takes up her target if it can hit it (`platoonStep`). A member that has wandered off keeps
  its place but gets nothing.
- **Leaderless.** Knocked out (bailed out, fallen), her platoon breaks and every member gets the dread mark for
  `ACE_PLATOON_LEADERLESS_TICKS` (15 seconds): the design's "leaderless" is the same wavering her dread causes, one
  rule and one mark on the screen.
- **The computer.** Its Ace takes the three nearest tanks of her gathering wave. Its counter: an enemy Ace it knows
  only by a give-away is singled out (`aceFocusBonus`) while she leads a platoon; painted she always was. Alone and
  given away she still is not (Ace of Spades stays winnable).
- **Screen.** A faint dashed tie from each of our Ace's tanks to her, within range; the selection panel says she
  leads a platoon of N and, for a member, what it gets; the hero bar's line reads "Platoon of N".
- **Saves.** `migratePlatoons` keeps a mark only on a tank of a standing Ace's side who is in her tank.

### 3.4 A4 as built

- **Sensing.** Every few ticks each Ace notes the enemy Aces within `ACE_SENSE_RANGE` (12; 24 for the one she holds a
  grudge against) in `HeroState.sensed`; one newly in range is announced to her side with a compass point and the
  distance. `aceKnown` counts a sensing Ace of the viewer's team, so a rival is known whatever her colours, on
  the screen too (through `asSeen`).
- **The duel.** Both in their tanks within `ACE_DUEL_RANGE` (7): `aceFireMul`, at the point where she fires
  (tick.ts), gives `ACE_DUEL_MUL` (1.3) to each against the other. The design's "in sight" is the sensing: rival
  Aces always know each other at that range. A rival knocked out in her tank is `ACE_DUEL_MARKS` (3) marks in
  place of one (`aceMark` now takes the victim), and the one knocked out keeps `HeroState.grudge`, the winner's
  id: her shots at that rival do `ACE_GRUDGE_MUL` (1.3) at any range, on foot or not, and she senses her from
  twice as far.
- **The computer.** `rivalAi`, first in aceAi's own-Ace branch: losing a duel (under `ACE_DUEL_RETREAT`, 40%, with
  the rival healthier) she pulls back home; holding a grudge and above half health, she goes for the rival she
  senses. Its counter to yours is the same rule from the other side.
- **Major Kessel.** `MissionSpec.kessel` (when, where, where to attack-move, what the player is told) in Convoy
  North (two and a half minutes in, down the eastern track with the buggies) and the Bastion Line (on the line
  from the start). `kesselFor` turns it into `MissionRuntime.kessel` at `kesselStrength(beaten)`: level
  `KESSEL_LEVEL` (2) and `KESSEL_MARKS` (4) painted, a level and `KESSEL_MARKS_PER_RETURN` (3) marks more for every
  mission he got away from. `kesselStep` (from `evaluateMission`) places him when his time comes. Knocked out he is
  an Ace on foot (A2) who walks home, and home he does not remount but gets away (`escaped`); killed or taken on
  foot he is `destroyed` (taking him alive ends him too: the design's "destroyed on foot" is read as finished, by
  either). `missionOutcome.kessel` reports `unbeaten`, `beaten` or `destroyed`; `applyOutcome` keeps
  `CampaignState.kessel` (`beaten` count, `destroyed`), `missionContext` passes the count (null once destroyed, and
  he never comes again), and the campaign save checks it. His mission record is replaced whole, never edited.
  In a mission the free-play hero plan does not run, so `rivalAi` gives him Overdrive in a fight.
- **Screen.** Rival Aces in a duel are ringed red; Kessel is named under his tank and in the selection panel; the
  panel's Ace line names a duel and a grudge; the hero bar reads "Duelling". How to play gives the rules.

### 3.5 A5 as built

- **Ram.** `{type:'ram', id}` (the Ram button): in Overdrive, once per Overdrive (`HeroState.rammed`, dropped when
  the Overdrive ends), the nearest enemy ground vehicle she can see within `ACE_RAM_RANGE` (1.6). The order sets
  `HeroState.ram`; the next hero tick does it (`ramStep`), so a ram that finishes the vehicle is a kill like any
  other (credit, experience, a mark) through a callback from tick.ts. It loses `ACE_RAM_SHARE` (30%) of its full
  health and gets `Unit.stun` for `ACE_RAM_STUN_TICKS` (2 seconds): the unit loop skips it, so it neither moves
  nor fires. She loses `ACE_RAM_SELF` (10%) of hers, which can knock her out.
- **Last stand.** The first time in a life she drops below `ACE_STAND_AT` (20%) in a tank, `HeroState.stand` runs
  for `ACE_STAND_TICKS` (15 seconds): `aceFireMul` gives `ACE_STAND_MUL` (1.3) at anything, multiplied with a duel's,
  and each kill gives back `ACE_STAND_HEAL` (10%) of her health. `HeroState.stood` marks it spent; a life is a tank,
  so bailing out or remounting (`leaveTank`) starts a new one. "Immune to dread" needed nothing: heroes never
  waver already.
- **The computer.** Its Ace rams whenever she is in Overdrive beside an enemy vehicle (`rivalAi`). Its counter: an
  enemy Ace it knows in her last stand is singled out (`aceFocusBonus`), to finish her before her kills mend her.
- **Screen.** A pulsing red ring round her in her last stand, a spinning star over a stunned vehicle; the hero bar
  reads "Ram ready" in Overdrive and "Last stand 12s"; the selection panel says the same. How to play has the rules.

### 3.6 A6 as built

- **The order.** `{type:'wheel', id}` (Take the wheel, shown with the Ace on foot): the nearest of her own side's
  tanks within `ACE_WHEEL_RANGE` (1.6) of a kind in `ACE_WHEEL_KINDS` (the platoon's kinds less the Atomic Tank,
  whose breach is keyed to its own kind), not a hero, in no squad, carrying no one. The tank leaves the field and
  she takes its place with `HeroState.wheel` set to its kind; never an enemy's (the Commando's hijack stays the one
  theft).
- **As herself.** `unitSpecOf` gives a cached copy of that tank's spec under her name (`The Ace in a Battle Tank`),
  so `heroMaxHp` puts her level and talents on its health; she comes in at the tank's share of health, with her
  marks and Overdrive, and may paint, lead a platoon, duel and ram. Plain, the enemy sees the tank she drives
  (`asSeen`), and the screen draws it (`aceLook`). Knocked out, she bails out again, marks halved again.
- **Home.** The remount rule (A2) runs at the wheel too (`homeStep`): at home, after the count and the price, her
  prototype comes back and the borrowed tank is handed back beside her at the share of health it had. Away from
  home she keeps it.
- **The computer.** Its Ace on foot climbs into one of its tanks within six tiles that is nearer than home, walking
  to it first; Kessel never does (he walks home to get away). There is no new counter: an Ace at the wheel is
  knocked out like any other.
- **Saves.** A sound kind kept, never with `afoot`; her remount count kept at the wheel as on foot.

## 4. The field General (`src/sim/generals.ts`, `scripts/drive-general.ts`)

Today: one per side, a 10% damage and reload aura, and the doctrine halves while he is down. No decisions.

- [x] **F1 Field orders.** `{type:'generalOrder'}` on units within `GENERAL_ORDER_RANGE = 8`, one shared
  cooldown `GENERAL_ORDER_CD = 900`: Hold the line (20 s: x0.75 damage taken, not suppressed, half speed),
  Charge (15 s: x1.3 speed, x1.15 damage dealt and taken), Rally (instant: clears suppression, heals
  infantry 15%). Each is shown and logged to anyone in sight. Computer charges in a staged attack, holds
  when outnumbered at home, rallies a battered wave, and answers a seen Charge with Hold.
- [x] **F2 Rank and a choice.** Merit from kills inside his aura; ranks at 1500, 4500 and 10000, one of two
  picks each (Wide command or Iron will; Staff officers or Dig in; Inspiring or Old soldier). Lost when
  he falls. The computer's Spy goes for a General of rank two first.
- [x] **F3 Morale.** Units in his aura shed suppression twice as fast; when he falls his units within eight
  tiles waver for 30 seconds (reload x1.25, infantry pinned with Infantry Command). A replacement's Rally
  ends it. The computer pulls a wavering wave back and focuses an enemy General in reach.
- [x] **F4 The bodyguard.** Squad members within 1.5 tiles take half of each hit on him; with two or more
  guards an assassination fails and blows the Spy's cover (change in `spies.ts`). The computer boxes him
  when it has seen an enemy Spy. Built 2026-12-25 (§4.1 below).
- [x] **F5 Command post and radio range** (sub-toggle `setup.commandPost`). Posted in his Command Yard or
  Uplink, his aura reaches 14 tiles at a lighter strength and his orders reach every unit within 20 tiles
  of a powered Uplink; he cannot be assassinated there. A blackout shuts the post, a Spy cuts the line for
  45 seconds, destroying the building throws him out at half health. Built 2026-12-25 (§4.2 below).
- [x] **F6 Captured, not killed.** Falling within three tiles of enemy infantry with no friend within four,
  he is taken prisoner (G0.5). Rescue by taking or destroying the prison or by a Commando; training a
  replacement forfeits him. Built 2026-12-25 (§0.1 below).
- [x] **F7 Grand War switch.** A Generals switch beside Heroes in the Grand War lobby; presets stay off.

**As built (F1 and F7, 2026-12-25).** The orders live in `src/sim/generalOrders.ts` (kept apart from the
doctrine work in `generals.ts`), the computer's in `src/sim/aiGeneralOrders.ts`, called from `generalPlan`.
An order marks each own ground unit within reach, the General included (`Unit.holdUntil`, `chargeUntil`;
a new Hold or Charge replaces the other, and spent marks are taken off each tick), and keeps the order on
the side as `PlayerState.fieldOrder` with a bit per side that could see the General at that moment (the
seat view swaps the bits). Readers: `damageTakenMul` (research.ts), `stepAlong` and the unit's shot
(tick.ts), `suppressHit` (infantry.ts); each looks only at the unit's own fields. Rally heals infantry
only. The computer gives no field orders on Easy, needs three of its own units in reach, and rallies a
worn wave only with an enemy near (a pinned one at any time). Keys `[`, `]` and `\` (rebindable, in
`keymap.ts`); buttons beside the General's button and in the selection panel; a ring round the General
for three seconds and a mark over each unit under Hold or Charge. In a Grand War the switch brings the
field General alone: `applyDoctrines` gives the computer powers no doctrine there. The name "Hold the
line" is also an Infantry Command research doctrine; the two are unrelated. Tests:
`scripts/drive-general.ts` (seven sections in `npm run drive`).

**As built (F2 and F3, 2026-12-25).** The rules are in `src/sim/generalRank.ts`, the computer's side in
`src/sim/aiGeneralRank.ts` (called at the top of `generalPlan`), all behind `setup.generals`.

- **The fall.** Every way a side loses its field General goes through one helper, `generalFalls(s, owner,
  at?, how?)` in `generals.ts`: `removeDead` calls it the tick he dies, with where he stood; the old fall
  check in `fieldStep` calls it for a General found gone some other way (with his body's place if it is
  still there); the prisoners module (G0.5, F6) is to call it with `how: 'taken'` where he is taken. It is
  idempotent. It books the fall as before (doctrine at half, the replacement wait), drops the side's merit
  and talents, sets the waver marks, and tells every side (an allied General's fall now reads as allied).
- **Merit and rank.** `PlayerState.generalMerit`: the price (`unitSpecOf(...).cost`) of each enemy unit
  killed by a unit with a live aura mark while the side's General stands, added in `credit` (tick.ts)
  through `generalKill`. Ranks at `GENERAL_RANK_MERIT` (1500, 4500, 10000); a new rank is announced with
  its two choices. Picks are the `generalRank` action, in order, one per rank reached
  (`PlayerState.generalTalents`); nothing is picked for a player who leaves it.
- **The six talents** (the design named them only; the numbers are new, in `rules.ts`): Wide command,
  the aura to `GENERAL_WIDE_RANGE` 9 (the scan and the ring); Iron will, the General takes
  `GENERAL_IRON_TAKEN` 0.7; Staff officers, orders every `GENERAL_STAFF_CD` 540 ticks (`orderCooldownOf`);
  Dig in, his units in his aura and not on a move order take `GENERAL_DIG_TAKEN` 0.85; Inspiring, the
  aura's shot at x1.2 damage and x0.8 reload in place of x1.1 and x0.9 (`auraWeapon(w, true)`); Old
  soldier, he mends 2% of his health every two seconds and kills in his aura count twice toward
  veterancy. Iron will and Dig in are read in `damageTakenMul` only for a unit with an aura mark.
- **Morale.** Inside the aura, suppression wears off `GENERAL_STEADY_DECAY` (2) times as fast
  (`infantryStep`). His ground units within `GENERAL_WAVER_RANGE` of his fall carry `Unit.waver` for
  `GENERAL_WAVER_TICKS`: reload x`GENERAL_WAVER_RELOAD` (tick.ts, after veterancy), and with Infantry
  Command their infantry held at `SUPPRESS_AT` at the start of every tick (`generalRankStep`; never under
  Hold the line, a steady kind or a hero). A Rally (in practice the replacement's) clears it; a new
  General arriving does not.
- **The computer.** Picks by its character (`RANK_PICKS`; Steady without one): Bulwark Iron will, Dig in,
  Old soldier; Striker and Steady Wide command, Staff officers, Inspiring; Hunter and Builder a mix. A wave
  out on the attack with half or more (at least two) wavering is stood down at the staging point the way
  a broken wave is, and the next wave comes no later than a minute on. Not on Easy, its armed ground units
  within their weapon's reach plus three tiles of an enemy General it can see turn on him. Its Spy
  (`preyFor`, aiHeroes.ts, now exported) takes an enemy General of rank two or more within 16 tiles
  before any nearer hero.
- **Screen.** Rank picks on the General's bar (`RankPicks`) and in the selection panel with a rank line
  (merit toward the next rank, talents, the order wait); a star plate per rank over a ranked General and
  a zigzag over each wavering unit (`drawGeneralRanks`, art.ts); the aura ring drawn at Wide command's
  reach; How to play's Generals panel has a rank and a morale entry, numbers from the constants.
- Saves: merit, talents (in the offered order and no more than the merit pays for) and waver marks are
  checked in `migrateGeneralRank`, all dropped without Generals on. Tests: six new sections in
  `scripts/drive-general.ts`. Not measured by `ladder:fire`: Generals are off in every preset.

### 4.1 F4 as built (2026-12-25)

`src/sim/bodyguard.ts`, the computer's side in `src/sim/aiGenerals.ts` (`noteSpies`, `boxGeneral`), constants
`GENERAL_GUARD_*` and `GENERAL_AI_BOX_*` in `rules.ts`, tests in `scripts/drive-general.ts` (five sections).
Behind `setup.generals` (fieldGenerals), with nothing stored on the General.

- **Guards** are read, not kept: `guardsOf(s, g)`, the members of his own squad (formations) within
  `GENERAL_GUARD_RANGE` (1.5) of him, alive and on the ground. A General outside a squad has none, so the
  formation (a box best: guns all round, Medics inside) is how a player guards him.
- **Hits shared.** In `hurt` (tick.ts), after every multiplier, a hit on a General in a squad goes through
  `guardSplit`: `GENERAL_GUARD_SHARE` (half) to his guards, split evenly (the odd points to the first), the
  rest to him. A guard killed so is a kill for the shooter as any other. Any other unit, and a General
  outside a squad, goes no further than the first test.
- **The Spy foiled.** `assassinate` (spies.ts): with `GENERAL_GUARDS_FOIL` (2) guards round him the knife
  fails, the Spy's Infiltrate is spent all the same (the assassin's recharge) and his cover blown; the
  General's side is told. In practice a box also stands in the Spy's way: he must reach a corner.
- **The computer.** Its General plan notes any enemy Spy it can see (blown, or spotted by its Spy or
  Intelligence Centre, on a tile in its sight) in `AiMemory.spySeenAt`; for `GENERAL_AI_BOX_MEMORY` (three
  minutes) after, not on Easy, it forms a box of its General and up to `GENERAL_AI_BOX_GUARDS` (4) armed
  ground units within `GENERAL_AI_BOX_REACH` (10) tiles (outside its wave first), sent to his post, at most
  every `GENERAL_AI_BOX_EVERY` (30 s; `AiMemory.boxAt`); a boxed General follows his post in the box and
  does not lead the wave (`generalLeads`). Its own Spy leaves a boxed enemy General alone (`preyFor`).
- **Screen.** A shield beside a well-guarded General (`drawGuardShields`, art.ts); a Guards line in the
  selection panel (`GuardLine`); How to play's Generals panel has a bodyguard entry from the constants.
- Saves: the two memory fields are checked in `migrateGenerals`. Battles with Generals off are held to
  fingerprints recorded before round two (`OFF_PRINTS_R2`). The doctrine harness's `OFF_PRINTS` battles have
  Generals on and still match: in their first ten minutes no General's squad shares a hit.

### 4.2 F5 as built (2026-12-25)

`src/sim/commandPost.ts`, the computer's side in `aiGenerals.ts` (`postPlan`) and `aiHeroes.ts` (`spyTarget`),
constants `GENERAL_POST_*`, `GENERAL_RADIO_RANGE` and `GENERAL_LINE_CUT_TICKS` in `rules.ts`, tests in
`scripts/drive-general.ts` (six sections).

- **The switch.** `setup.commandPost`, stated false in DEFAULT, LEGACY, every Grand War preset and planet
  battles, kept by `normaliseSetup` only with Generals on and advanced tech; the lobby's Command post field
  sits under Generals. Off, nothing reads past the toggle: `Unit.posted` and `PlayerState.lineCut` are never
  written, and `migratePost` drops them.
- **Posted.** `{type:'generalPost', building?}`: the General within `GENERAL_POST_REACH` (3) of his own Command
  Yard or Comms Uplink takes his post there (the one named, else the nearest); `building: 0` leaves it, and
  so does any order he is given (`postStep`). Refusals return the same object. Inside he is out of every
  fight: `canHit`, the target scan (`acquire`), splash, `blast` and `hurt` all pass him by, `assassinTarget`
  refuses him, `updateUnit` skips him, and the computer's focus on an enemy General leaves him out. He keeps
  his place on the map (beside the structure) but is not drawn: the structure's COMMAND POST flag stands
  for him, shown to his side and to anyone who sees the structure (so the computer's knowledge is honest).
- **The post working** (power, and the line whole): his aura is measured from the structure's middle to
  `GENERAL_POST_AURA_RANGE` (14), at `GENERAL_POST_AURA_DAMAGE` 1.05 and `GENERAL_POST_AURA_RELOAD` 0.95 in place
  of the plain or Inspiring aura (`auraWeapon(w, inspired, posted)`, the side's state cached once a tick in
  `lightAura`); his orders reach, beside his own `GENERAL_ORDER_RANGE`, every ground unit within
  `GENERAL_RADIO_RANGE` (20) of one of his Uplinks (`radioReach`, read by `orderReach`).
- **Shut.** Low power or a blackout, or the line cut: a Spy infiltrating his side's Command Yard or an Uplink
  sets `lineCut` for `GENERAL_LINE_CUT_TICKS` (45 s; `cutLine`, called from the Spy's infiltration in
  mission.ts). Shut, he gives no aura and no orders (the order buttons give the reason) but stays safe.
  The design said only "shuts the post"; giving nothing while shut is the cost that makes the post a choice.
- **Thrown out.** The structure destroyed or out of his side's hands: he walks out on open ground at no more
  than `GENERAL_POST_THROWN_HP` (half) of his health.
- **The computer** (not on Easy): posts its General in his nearest Command Yard or Uplink, walking him
  there first, while no attack of its is out or while he recovers, and lets him go (generalPlan's move
  brings him out) when its wave sets out. Its counter: its Spy goes first for an enemy post it can see.
- **Screen.** Take post / Leave post in the selection panel with the post's state (`PostButton`), the
  General's button reads "At his command post" or why it is shut, the flag on the structure, and How to
  play's Generals panel has the rule with the numbers.
- Saves: a posted mark on anyone but a General, or naming no Command Yard or Uplink of his, and a junk cut
  are dropped. Fingerprints of battles with Generals off leave out the setup's new `commandPost` key, which
  is the only change F5 makes to them.

## 5. The doctrine Generals (`src/sim/generals.ts`, `aiDoctrine.ts`, `scripts/drive-doctrine.ts`)

Today: passive prices and timings chosen at setup. The computer never reads them; off in Grand War.
All behind `setup.generalCommand`.

- [x] **D1 Signature powers.** First charged after five minutes; charging at half speed while the field
  General is down; announced under the General's name. Hale, Last Stand (on your ground, x0.6 damage
  taken for 30 s); Voss, Iron Column (vehicles x1.25 speed and repairing for 20 s); Kade, Feint (eight
  phantom tanks march on the enemy and set off its alert; an enemy Spy or Intelligence Centre sees through
  them; never counted by victory, the review or history); Ilse, Radar Jamming (the target's minimap and
  recon dark for 30 s, its anti-air near the point reloading at half speed; an Intelligence Centre halves
  it). Computer fires each at its moment (`aiDoctrine.ts`, beside `useStrikes`).
- [x] **D2 Doctrine talents.** Two milestones (first enemy structure or ten minutes; 30 kills or 25
  minutes), one of two talents each; the first is taken after 90 seconds unchosen.
- [x] **D3 The computer fights in its General's style.** With no lobby pick, its character follows its
  doctrine (Hale Bulwark, Voss Steady, Kade Striker, Ilse Hunter), its army leans to the doctrine's
  cheaper kinds, and the log says so ("General Kade favours speed: expect early raids").
- [x] **D4 Rivalries and intercepted orders.** Hale and Kade, Voss and Ilse are rivals: killing the rival's
  field General resets your signature power and slows theirs. The computer commits its signature target a
  minute ahead; a powered Intelligence Centre reads it early, and a Feint is named as one. Built
  2026-12-25 (§5.3 below).
- [x] **D5 Renown in Grand War.** Structures, cities and Generals earn renown; at 40 weaker powers fear you
  ("They fear General Voss"), and a Spy's assassination costs renown. Older wars replay unchanged. Built
  2026-12-25 (§5.4 below).
- [x] **D6 Two more Generals.** Marlow (Meridian, Logistics; Airlift) and Reyes (Ashen, Partisan; Ambush).
  The seeded draw keeps the original four unless `generalCommand` is on, so old replays hold. Built
  2026-12-25 (§5.5 below).

### 5.1 D1 as built (2026-12-25)

`src/sim/doctrine.ts`, the computer's use in `src/sim/aiDoctrine.ts`, tests in `scripts/drive-doctrine.ts`
(inside `npm run drive`). `setup.generalCommand` is stated false in every preset (DEFAULT, LEGACY, the
Grand War presets, planet battles) and kept by `normaliseSetup` only with advanced tech and a doctrine
pick or Generals on; the lobby has an On/Off field beside Generals. Off, no battle changes: every reader
is gated on the toggle or on `s.doctrineFx` / `s.phantoms`, which only a called power creates.

- The four powers are support powers (`POWERS`, `DOCTRINE_POWER`), first ready after
  `DOCTRINE_FIRST_CHARGE` (five minutes), on the power bar first, under the General's name. Last Stand and
  Iron Column need no point: the button calls them at once. A field General down (`generalLostAt`) gives
  back a tick of the countdown every other tick (`DOCTRINE_DOWN_RATE`). A recon sweep is refused while the
  side is jammed.
- Last Stand: `LAST_STAND_TAKEN` (0.6) in `hurt` for units within `DOCTRINE_GROUND_RANGE` (12) of one of the
  side's structures, and for its structures, for `LAST_STAND_TICKS`.
- Iron Column: `IRON_COLUMN_SPEED` folded into the tick's vehicle speed (exactly 1 without it), and
  `IRON_COLUMN_REPAIR` of health a second, for `IRON_COLUMN_TICKS`.
- Feint: no existing decoy unit could carry it (the Decoy is a disguised structure), so the phantoms are
  their own list, `s.phantoms`, never units: nothing fires at them, victory, the review, the history,
  upkeep and the armies never see them. They appear `FEINT_SPAWN_DISTANCE` short of the point, walk a path
  found once, and fade on contact (`PHANTOM_FADE_RANGE`), at the point or after `PHANTOM_TICKS`. Near an
  enemy's structures they mark it hurt there (`hurtTick`), which is the screen's base alert and the
  computer's defence trigger, so a computer is fooled exactly as a person is. What sees through them is the
  rule that unmasks a Spy (`spottedBy`, now exported from `spies.ts`): an enemy Spy within five tiles or a
  working Intelligence Centre in reach, the same eyes that see through a Decoy's disguise.
- Radar Jamming: the enemy with the structure nearest the point; its minimap reads "Radar jammed", recon is
  refused, and its anti-air within the radius reloads `JAMMING_RELOAD` times slower, for `JAMMING_TICKS`;
  a working Intelligence Centre at the moment of the call halves both.
- The computer: Last Stand with three or more armed enemies on its ground and its base hit; Iron Column
  with a wave of three vehicles near the enemy, or three vehicles near its base under attack; Feint as a
  wave sets out, at the enemy structure farthest from where the wave will strike; Jamming as a wave closes,
  on the enemy anti-air nearest it. Its counter is the rule above: a Feint draws its defenders unless its
  Spy or Intelligence Centre sees through it.
- Screen: phantoms drawn as Battle Tanks (ghosts with a broken ring to their own side and to an enemy who
  sees through them) and on the minimap; Jamming a ring of static over the point. `seatView` swaps the
  phantoms' side and the effects' caller and target.
- Numbers not given by the design (recharges 3600 / 3000 / 3000 / 3000 ticks, Iron Column's repair, the
  Feint's march and alert distances, the ground radius) are named in `rules.ts`. Not measured by
  `ladder:fire`: the toggle is off in every preset.

### 5.2 D2 and D3 as built (2026-12-25)

`src/sim/doctrineTalents.ts`, the picker and How to play's list in `src/components/DoctrineTalents.tsx`,
tests in `scripts/drive-doctrine.ts` (five new sections inside `npm run drive`). All behind
`setup.generalCommand`: off, no talent field is written, `characterOf` and `characterMix` return exactly
what they did, and two whole computer battles with doctrines (one with characters on) match fingerprints
recorded before the change.

- **Milestones.** The first offer opens at the side's first enemy structure destroyed (`credit` in
  `tick.ts`, walls excluded) or `TALENT_FIRST_TICKS` (ten minutes); the second, once the first is taken, at
  `TALENT_SECOND_KILLS` (30) kills or `TALENT_SECOND_TICKS` (25 minutes). An offer is
  `PlayerState.doctrineOffer` (the tick it opened); talents taken are `doctrineTalents`, in order. Left
  unchosen for `TALENT_CHOOSE_TICKS` (90 seconds) the pair's first is taken; the order is
  `{type:'doctrineTalent', talent}`, refused (the same state back) with no offer open or a talent not on it.
- **The talents.** The first pair shapes the signature power, the second the doctrine; every number is a
  named constant in `rules.ts`. Hale: Mortar and stone (structures mend 1% a second while Last Stand holds)
  or Unbroken (Last Stand 45 s); then Masons (defences 35% off, not 20%) or Staff college (powers 20%
  sooner, not 10%). Voss: Field workshops (Iron Column mends twice as fast) or Long column (30 s); then
  Heavy foundries (armour 25% off, not 15%) or Supply lines (the slower harvest lifted). Kade: Grand
  deception (12 phantoms) or Long shadows (phantoms 90 s, alert from 20 tiles); then Lightning (queues 20%
  faster, not 10%) or Tempo (powers 25% sooner, not 15%). Ilse: Deep jamming (45 s) or Wide jamming
  (anti-air slowed within 12 tiles, not 8); then Air wing (aircraft 20% off, not 10%) or Quick turnaround
  (rearm 35% faster, not 20%).
- **Readers.** The doctrine's own numbers go through `talentSpec`, which `doctrineOf` (`generals.ts`) now
  applies, so perks, prices, rearming and the half strength of a fallen General all follow; perks are
  re-set when a talent is taken (`refreshDoctrinePerks`). The signature-power numbers are read in
  `doctrine.ts` through `lastStandTicks`, `ironColumnTicks`, `ironColumnRepair`, `feintPhantoms`,
  `phantomTicks`, `phantomAlertRange`, `jammingTicks` and `jammingRadius`, each the old constant without
  the talent. The aiming ring for Radar Jamming reads `jammingRadius`.
- **The computer** takes its talent the moment an offer opens: the one whose `lean` holds its character,
  else the first (no character leans to both of a pair).
- **D3.** With the command on, a computer side under a General with no lobby pick for its seat takes the
  doctrine's character (`DOCTRINE_LEAN` in `characters.ts`: Hale Bulwark, Voss Steady, Kade Striker, Ilse
  Hunter), with or without the Characters setting; a lobby pick still wins. `characterMix` weights the
  kinds the doctrine makes cheaper by `DOCTRINE_MIX_LEAN` (1.5): Voss's tanks, Hale's none (it prices
  structures), Kade's none (no cheaper kinds), Ilse's aircraft. Each computer General speaks three fixed
  lines (`GENERAL_LINES`) to the sides it fights: at the start, when its first wave forms (once, an alarm
  key), and when its field General falls. Nothing drawn.
- **Screen.** The picker sits in the bar row beside the General's button (and in the phone strip):
  two buttons and the time left. How to play lists every talent from the constants.
- **Not measured** by `ladder:fire`: the toggle is off in every preset.

### 5.3 D4 as built (2026-12-25)

`src/sim/rivals.ts`, the computer's commitment in `aiDoctrine.ts`, constants `GENERAL_RIVALS`,
`DOCTRINE_RIVAL_SETBACK`, `DOCTRINE_COMMIT_TICKS`, `DOCTRINE_COMMITTED` and `DOCTRINE_PLAN_GRACE` in `rules.ts`,
tests in `scripts/drive-doctrine.ts` (two sections). Behind `setup.generalCommand`.

- **Rivals.** `GENERAL_RIVALS` (Hale and Kade, Voss and Ilse; D6 adds Marlow and Reyes), each across the
  armies. `credit` (tick.ts) calls `rivalKill` when a field General is killed: if the killer's side fights
  under the fallen side's rival, its signature power is ready at once and the rival's countdown gains
  `DOCTRINE_RIVAL_SETBACK` (a minute; the design's "slows theirs" read as a set-back, which the fallen
  General's half-speed charge then slows further). Both sides are told. A General taken prisoner is not
  killed, so it does not count.
- **Committed plans.** The computer commits its aimed powers (`DOCTRINE_COMMITTED`: Feint and Radar Jamming;
  D6 adds the Airlift) once the countdown is within `DOCTRINE_COMMIT_TICKS` (a minute) and its aim says go:
  `PlayerState.sigPlan` holds the power, point, the tick it will be called and who read it. At that tick,
  with the power ready, it is called at the committed point (`doctrinePlan`); a plan not called within
  `DOCTRINE_PLAN_GRACE` after is given up (`planStep`). Last Stand and Iron Column answer the moment and are
  never committed. A person's side never commits.
- **Read.** Every enemy side with a working Intelligence Centre reads the plan at the commitment or at any
  second before the call (`readPlan`, a bit per side) and is told what is coming, when, and that it is
  marked on the map; a Feint is named as one. Its phantoms carry the readers (`Phantom.named`), and
  `phantomSeenThrough` holds for them, so a computer that read a Feint does not answer it either.
- **Screen.** A dashed ring at the point with "INTERCEPTED: Feint 45s" for a side that read it
  (`plansReadBy`); How to play's Generals panel names the rivals and the rule. `seatView` swaps the bits.
- Saves: a plan for anything but the side's own signature power, off the map, or with junk ticks or bits is
  dropped, and all of them without the command; `named` is kept only as a bit per side. The two battles
  with the command off (`OFF_PRINTS`) still match.

### 5.4 D5 as built (2026-12-25)

`src/sim/renown.ts`, its diplomacy in `grandDiplomacy.ts` (`fears`), constants `RENOWN_*` in `rules.ts`, tests
in `scripts/drive-grand.ts` (three sections).

- **Where.** A Grand War begun with field Generals on: `startGrand` gives every power `s.grand.renown` at 0
  (`startRenown`). The design ties renown to the doctrine Generals, but a Grand War has no doctrine (F7), so
  it follows the field General's switch, and a power's name is its doctrine General's where it has one,
  else "the General of the" power (`generalName`). A war begun before D5, or without Generals, has no
  table, and every reader is gated on it: such a war loads and plays on exactly as before.
- **Earned.** `RENOWN_STRUCTURE` (1) for an enemy structure destroyed, `RENOWN_CITY` (5) for a city's yard
  destroyed or a town taken, `RENOWN_GENERAL` (10) for an enemy field General killed or taken prisoner
  (`creditRenown` from `credit`, the town capture in sites.ts, `takePrisoner`), never above `RENOWN_MAX`
  (100). **A Spy's assassination** earns nothing and costs the assassin's side `RENOWN_ASSASSIN` (10): the
  design's "costs renown" read as a stain on the assassin's name.
- **Feared.** At `RENOWN_FEAR` (40) every weaker power (by `strengthOf`) fears the side: with diplomacy its
  war interest against it falls `RENOWN_FEAR_WAR` (20) and its ceasefires and trade pacts score
  `RENOWN_FEAR_TERMS` (15) higher, with the reason "They fear General Voss." Crossing the line, either way,
  is told to every power.
- **The computer** answers fear through the diplomacy above (it wants war less, takes terms sooner), and its
  Spy leaves an enemy General alone while the knife would drop its own side under the fear line.
- **Screen.** The Grand War panel's diplomacy tab gives each power's renown and ours, who fears whom, and
  the rule; How to play's Generals panel has an entry.
- Saves: `migrateGrand` keeps the table only with Generals on, one whole number in range per side. A
  Generals war begun without renown matches its fingerprint recorded before round two (`5622c4d8`).

### 5.5 D6 as built (2026-12-25)

In `rules.ts` (the specs, powers and constants), `doctrine.ts` (the two powers), `doctrineTalents.ts` (their
talents, readers and lines) and `aiDoctrine.ts` (the computer's aims); tests in `scripts/drive-doctrine.ts`
(five sections).

- **The draw.** `GENERAL_IDS` now holds six; `ORIGINAL_GENERAL_IDS` the first four. `applyDoctrines` draws a
  computer seat's General from the original four unless `setup.generalCommand` is on, so the seeded pick of
  any battle made without the command is exactly as before (40 seeds checked against the old draw by hand,
  and two whole battles against fingerprints recorded before D6). Either may be picked in the lobby at any
  time; without the command a pick brings its doctrine only, as the others do.
- **Marlow, Logistics** (Meridian): haulers and Supply Trucks 25% cheaper, harvesting 5% faster.
  **Airlift**: up to `AIRLIFT_UNITS` (6) of the side's fighting ground troops within `AIRLIFT_GATHER` (12) of its
  base's middle (never haulers, trucks, the General, a hero or a Spy) are flown at once to open ground the
  side has scouted, no nearer than `AIRLIFT_ENEMY_GAP` (8) to an enemy structure; announced to the enemy as
  troops flown in. Talents: Heavy lift (10 troops) or Hot landing (within 4 tiles); Depots (40% off) or
  Quartermaster (12% faster harvest). The computer commits it a minute ahead (it is in `DOCTRINE_COMMITTED`,
  so an Intelligence Centre reads it), aimed behind its attacking wave clear of enemy structures, with three
  troops or more at home.
- **Reyes, Partisan** (Ashen): fighting infantry (not Medics, heroes or the General) 15% cheaper, support powers
  10% sooner. **Ambush**: for `REYES_AMBUSH_TICKS` (30 s) the side's infantry within the power's radius (8) of the
  point deal `AMBUSH_DAMAGE` (1.3) times the damage, and enemy ground units there move at `AMBUSH_SLOW` (0.7)
  of their speed. The enemy is not told and does not see it; a side whose Spy or working Intelligence Centre
  has the point in reach (the rule that unmasks a Spy) finds it, at the call or within a second, is told,
  sees it marked, and its units pass unslowed (`DoctrineFx.known`). Talents: Killing ground (12 tiles) or Long
  wait (45 s); Militia (25% off) or Networks (powers 20% sooner). The computer springs it where its base is
  pressed by three armed enemies with two of its own infantry there.
- **Rivals** Marlow and Reyes (D4). Characters (D3): Marlow Builder, Reyes Bulwark. Each speaks three lines.
- **Screen.** The power bar's short names, the Ambush's aiming ring at its talent's radius, a dotted ring
  over an ambush for its side and for a side that found it, How to play's blurbs from the constants, and the
  lobby offers three Generals per army.
- Saves: an ambush keeps its point, radius and finders (`known`, a bit per side) and is dropped malformed.
  Not measured by `ladder:fire`: the command is off in every preset.

## 6. The battle screen

Today the aside (`GameScreen.tsx`, `overflowY: auto`, class `fl-scroll`) scrolls at 1366x768 (723 of
818 px). The largest blocks are the square radar (about 278 px), the Orders panel (up to about 520 px with
24 units selected) and the Key bindings legend, open by default early in a battle (about 250 px).

- [x] **U1.1 A Playwright check first** (`scripts/tours/fireline-sidebar.cjs`): `aside.scrollHeight <=
  clientHeight + 1`, no inner scroll box, no sideways scroll, radar at least 132 px, and `fl-credits`,
  `fl-power`, `fl-minimap`, `fl-build-open`, `fl-tech-open` fully on screen, at 1280x720, 1366x768,
  1440x900, 1920x1080, 375x812 and 812x375, across: an empty battle with the legend remembered open; 24
  mixed units; a lone hero; a Training Centre with Projects; a structure with a level and a garrison;
  research with five full queues; Grand War, Industry and Intel at once; eras on. It records today's
  failures before anything changes.
- [x] **U1.2 A fixed column**: `height: 100%`, `overflow: hidden`, no `fl-scroll`; stacked phones a fixed
  44%. Top to bottom: the Tech tree button; Credits and Power in one compact row (48 px; used and made move
  to the tooltip); a status strip only when a mode gauge is on (one 24 px line per gauge, at most two
  rows, the rest in a Status tab, Grand War's ids kept); Build and the queue strip (never wraps; cells
  shrink to icons at six); the radar, flexible from 248 down to 132 px; then the deck.
- [x] **U1.3 The deck**: one tabbed panel taking the rest of the height, tabs Selection, Forces and Status
  (Status only when needed). It follows the selection; a click on a tab holds until the selection changes.
  Forces chips become icon and count, the name in the label.
- [x] **U1.4 Fit levels** (`useDeckFit`, after `useBarFit`), measured before paint: 0 full; 1 compact rows
  (no portrait, blurb clamped to two lines, notes one line); 2 the radar at its minimum; 3 Selection split
  into Units (the grid paged "1-12 of 24"), Orders and Info. Nothing in the aside ever scrolls.
- [x] **U1.5 Key bindings leave the aside**: the legend is deleted (they stay in the Help dialog); the empty
  prompt reads "Nothing selected: click a unit or drag a box. Press ? for keys."
- [x] **U1.6 Tours**: no step targets the legend or the Forces chips; new ids `fl-tech-open` and
  `fl-deck-tab-*`; the Grand War step's gauge stays in view.

- [x] **U2.1 The button** (`#fl-tech-open`, full width at the top of the aside, key V, rebindable as
  `techtree` in `KEY_COMMANDS`). At rest "Tech tree". Lit (`data-news="1"`): an accent border, a dot and
  one pulse (none with reduced motion), and it says what is new: "New: Tank", "New: Tank, Medic +2",
  "Research ready" when a Lab first stands or an upgrade opens, "Lab idle" when research ends with more
  on offer. The full list in its label and a `LiveRegion`.
- [x] **U2.2 When it lights and clears** (a `techNews` store beside `fresh`, fed by the unlock effect in
  `GameScreen.tsx`, research diffed the same way): nothing at battle load; opening the tree clears all;
  seeing an item's tab clears that tab; queuing an item clears it; starting research clears "Lab idle".
  Unit-tested.
- [x] **U2.3 Where it opens**: the same build window docked on the right against the aside (`side:
  'right'`), in tree view without changing the saved preference, one window at a time. It opens on the tab
  of `advise()`'s suggestion (even with the advisor toggle off; the card rings still follow the toggle),
  or the newest news item, focused, scrolled into view and ringed, with "Suggested next: War Factory, and
  why" and news chips in its header. Touch: a 44 px button and the full-screen sheet on the suggested item.
- [x] **U2.4 The advisor also suggests research** (today it never does), so "Research ready" has an item to
  point at.
- [x] **U2.5 Checks**: `fireline-build-window.cjs` (a Generator lights "New: Refinery"; V opens the right
  window with the advised card ringed; opening clears it; Build moves it left), `fireline-touch.cjs`, the
  guided tour's card placement clear of a right-docked window, `check:ui -- fireline` in both modes (new
  colours as tokens in both blocks), `npm run tours`, and a look at 1280x720 and 375 wide.

### Built (2026-12-25)

The bar is `src/game/RightBar.tsx`: `RightBar` lays it out (a flex column; a grid with the radar beside
the controls on a phone, `data-form` stacked or short), `useDeckFit` folds the deck, `TechButton` is
the button. Its pieces stay in `Sidebar.tsx` (`CashGauges`, `BuildOpenButton`, `ProductionStrip`,
`StatusStrip`, `StatusPanel`, `SelectionPanel` with `part`, `ForcesPanel`); `BuildPanel` and the key
bindings legend are gone. The news rules are pure functions in `src/game/techNews.ts`, held in the
`techNews` store (`buildStores.ts`) and tested in `scripts/drive-technews.ts` (in `npm run drive`), which
also tests the advisor's research (`researchPick`, `buildPlan.ts`). Where this differs from the plan:

- **Fit level 3 can still overflow** in a phone on its side (about 100 pixels of deck): a panel too tall
  even split turns pages beside the tabs (`PagedBody`: CSS columns, one shown, "1/3"), never a scroll.
  At level 3 on a desktop the radar takes back any room the split frees.
- **The radar's minimum is its frame**, 142 pixels, so the map inside is the 132 the check asks for.
- **V and the fourth hero.** Z X C V are the heroes where heroes are in play. V opens the tree unless a
  fourth hero stands in the bar (then V is his, as before); a key the player moves the tree to always
  opens it, and V stays the hero's when it does (`remapKey` would otherwise read V as nothing).
- **Phones**: an empty queue strip gives its line to the deck; Credits and Power sit one above the other
  beside the radar on a phone on its side (a bar 280 pixels wide there, was 228).
- **Grand War's line** carries `fl-grand-gauge`, `fl-grand-sites` and `fl-grand-open` (a button labelled
  War); the full gauge on the Status tab has none of them, so each id is on the page once. The guided
  run's Grand War step now says "Press War on the Grand War line".
- The tour card keeps clear of any docked build window it is not pointing into (`GuidedTour.tsx`).
- `window.__flSelect` (development builds only) lets the sidebar check select a structure by id.

The check (`scripts/tours/fireline-sidebar.cjs`, run by `npm run tours -- fireline` after the top bar)
recorded 111 failures against the old bar and none against this one. `checkTechButton` in
`fireline-build-window.cjs` covers U2.5.

## 7. Every strand, every time

For each round: constants named in `rules.ts`; types; migration of every new field with junk dropped;
an illegal order returning the same state object; the computer's use and counter; the campaign and Grand
War effect; renderer badge or effect; the selection panel; How to play; a drive section in the strand's
own script wired into `drive.ts` (a minute or more goes in `HEAVY_DEEP`); `npm run check`; `check:deep`
for any battle, AI or balance change; `ladder:fire` and `sweep:fire` where balance or missions move;
`tours` and `check:ui` for screen changes; a browser check in both colour modes; a build-log line here
and a CLAUDE.md line per strand.

## 8. Build order

Strands touch the same files (`rules.ts`, `types.ts`, `state.ts`, `tick.ts`, `drive.ts`, How to play),
so they are built by agents in separate worktrees and merged one at a time, each merge followed by the
check. Order: groundwork (G0) first, then round one of every strand in parallel (C1, E1 to E2, A1, F1,
D1, U1 to U2), then the later rounds strand by strand.

## Build log

- 2026-12-25: design and to-do list (this document).
- 2026-12-25: F1 field orders (Hold the line, Charge, Rally, the computer's use and its answer to a seen Charge) and F7 the Grand War Generals switch; `generalOrders.ts`, `aiGeneralOrders.ts`, `scripts/drive-general.ts`.
- 2026-12-25: G0.1 to G0.4, E1 and E2 built: the hero errand in the simulation for the Spy, Engineer and Commando, captures broken by any wound, charges and captures checked in saves, round 6's doctrine numbers corrected, the Engineer's mending and sweep, the computer's mending and patrol (`scripts/drive-engineer.ts`).
- 2026-12-25: D1, the doctrine Generals' signature powers behind `setup.generalCommand` (§5.1).
- 2026-12-25: A1 (the Ace's kill marks, painted or plain) built: `ace.ts`, `drive-ace.ts`; hero talents now survive a reload.
- 2026-12-25: U1.1 to U1.6 and U2.1 to U2.5, the right bar that never scrolls and the Tech tree button; `RightBar.tsx`, `techNews.ts`, `scripts/tours/fireline-sidebar.cjs`, `scripts/drive-technews.ts`.
- 2026-12-25: D2 doctrine talents and D3 the computer in its General's style, behind `setup.generalCommand` (§5.2): `doctrineTalents.ts`, `DoctrineTalents.tsx`, five sections in `drive-doctrine.ts`.
- 2026-12-25: F2 rank and a choice, F3 morale (`generalRank.ts`, `aiGeneralRank.ts`, the fall through `generalFalls`); six new sections in `scripts/drive-general.ts`.
- 2026-12-25: G0.5 and F6 built: one prisoners module (`prisoners.ts`, `aiPrisoners.ts`), the field General taken, not killed, freed by his prison taken or destroyed or by a Commando, given up for a replacement; the Spy's debrief shared as `talks` (`scripts/drive-prisoners.ts`).
- 2026-12-25: C1 and C7 built (§1.1): the Commando's remote charges, satchels and Detonate, hidden from the owner and defused by infantry or an Engineer, the computer planting, detonating and defusing; Short fuse and Extra satchel (`commandos.ts`, `drive-commando.ts`).
- 2026-12-25: round one checked together: `npm run check` and `npm run check:deep` pass on the merged
  branch. Ladder with heroes and Generals on (`ladder:fire -- --map random --heroes --generals`, 150 seeds
  per match, 1650 battles): Hard beats Normal 89.3% (86 to 93%), Normal beats Easy 98.0%, the new
  commander beats the frozen one 59.0% at Normal and 73.0% at Hard (it uses the new abilities and the
  frozen one does not); one battle of 1650 unfinished (frozen against frozen). The difficulty order holds
  and nothing stalls.
- 2026-12-25: E3 built (§2.1): the Engineer rigs his own structures, set off by an enemy capture or Spy, seen and defused only by an enemy Engineer; the computer rigs its front and its Spy avoids a found rig; the Combine's rigged Refinery in Fireline (`engineers.ts`, six sections in `drive-engineer.ts`).
- 2026-12-25: E4's field works half (§2.2): the Engineer's sandbag line on his own ground (`fieldworks` action, Ctrl + right-click), the computer's line before its Command Yard; the bridge half stays with the Commando's C2.
- 2026-12-25: E5 built (§2.3): a captured War Factory, Barracks, Research Lab or Tech Centre taken apart by the Engineer (`Building.takenFrom`, `PlayerState.reversed`, plans kept from a mission through the stolen-plans path).
- 2026-12-25: E6 built (§2.4): Detonate on a rigged structure while its Engineer lives, the computer's threshold, friendly fire on an ally costing trust in a Grand War.
- 2026-12-25: C2 and E4's bridge half built (§1.2): the Commando blows a bridge on a vast map, the span read as ravine by occupancy and the route maps, packed in saves; Engineers and Pioneers rebuild it; the computer blows one in front of a wave and rebuilds near home (`bridges.ts`, three sections in `drive-commando.ts`).
- 2026-12-25: C3 built (§1.3): the Commando paints a target (key G, the `mark` action), shells and his side's guns on it, the beam seen from either end and lost to a step, a wound or smoke; the computer paints and dodges.
- 2026-12-25: C4 built (§1.4): the Commando hijacks a standing, unguarded enemy vehicle and rides in it (`Unit.crewOf`), out at half health if it dies or on Unload; the computer takes one and drives off from him.
- 2026-12-25: C5 built (§1.5): tripwires laid by Ctrl + right-click, hidden, spotted and defused like charges (`defuseTrap`) and found by the Engineer's sweep; the computer lays them on its approaches and defuses what it sees.
- 2026-12-25: C6 built (§1.6): the Commando snatches a badly hurt General or hero and carries him to his Command Yard into the prisoners module; the computer snatches and fights for its own. The Grand War ransom is left for a diplomacy strand (§1.6).
- 2026-12-25: F4 the bodyguard (§4.1): `bodyguard.ts`, hits shared with the General's squad, a guarded General foils the Spy, the computer boxes its General after seeing a Spy; five sections in `scripts/drive-general.ts`.
- 2026-12-25: F5 the command post and radio range behind `setup.commandPost` (§4.2): `commandPost.ts`, posted out of the fight, the wide light aura and the radio, shut by a blackout or a Spy, thrown out when the post falls; six sections in `scripts/drive-general.ts`.
- 2026-12-25: D4 rivalries and intercepted orders (§5.3): `rivals.ts`, the rival's General killed readies your power and sets theirs back, the computer commits its aimed powers a minute ahead and an Intelligence Centre reads them, a Feint read so fools nobody; two sections in `scripts/drive-doctrine.ts`.
- 2026-12-25: D5 renown in Grand War (§5.4): `renown.ts`, earned by structures, cities, towns and Generals, lost by a Spy's knife, feared at 40 by weaker powers in diplomacy; a war begun before it plays on unchanged; three sections in `scripts/drive-grand.ts`.
- 2026-12-25: D6 two more Generals (§5.5): Marlow (Logistics, the Airlift) and Reyes (Partisan, the Ambush), their talents, lines and rivalry; the seeded draw keeps the original four without the command; five sections in `scripts/drive-doctrine.ts`.
- 2026-12-25: A2 built (§3.2): the Ace bails out on foot, unseen beyond three tiles, remounts at home, can be taken prisoner; seven sections in `drive-ace.ts`.
- 2026-12-25: A3 built (§3.3): the Ace's platoon, faster reloads, her target and her Overdrive for up to three tanks, leaderless wavering when she is knocked out; four sections in `drive-ace.ts`.
- 2026-12-25: A4 built (§3.4): rival Aces sense each other, duel and hold grudges; Major Kessel in Convoy North and the Bastion Line, carried in the campaign save; six sections in `drive-ace.ts`.
- 2026-12-25: A5 built (§3.5): the Ace's ram in Overdrive with its stun, and her last stand; four sections in `drive-ace.ts`.
- 2026-12-25: A6 built (§3.6): the Ace on foot takes the wheel of one of her own tanks, her prototype back only at home; four sections in `drive-ace.ts`.
- 2026-12-26: round two checked together after merging main (swift aircraft): `npm run check` and
  `npm run check:deep` pass. Ladder with heroes and Generals on (150 seeds per match, 1650 battles): Hard
  beats Normal 89.0%, Normal beats Easy 98.3%, two battles unfinished (one frozen against frozen).
  Campaign sweep (279 battles) is the same as main's in every cell but Fireline, the one mission round
  two changed (the Combine's rigged Refinery): Normal 9/12 against main's 10/12, Hard 8/12 against 6/12.
  Major Kessel's missions are not in the sweep; campaign-check wins them. The touch tour sticks on step 7
  on the iPhone SE on this branch and, run the same way, on main too: it is not from this work.
- 2026-12-26: booby traps made harder to spot: an Engineer must stand and look for `RIG_SEARCH_TICKS` within
  `RIG_SPOT_RANGE` (now 1.5) before he sees one; a hurried capture trips it. The computer looks first on Normal and Hard.
- 2026-12-29: the Grand War ransom built (§1.7): a prisoner bought back in credits or a five-minute ceasefire on the Diplomacy panel, offered by either side, priced and answered by the computer by trust, renown, need and purse, handed back at home through the prisoners module; seven sections in `scripts/drive-ransom.ts`.
