# Fireline: Spies and the Intelligence Centre

Design and build log, 2026-12-20. The owner's brief: choose the Spy, then the building, and he goes in;
Spies totally invisible except to other Spies; when a Spy sees the opposite number, the army nearby is
alerted and kills him; the Intelligence Centre given a point; the same in the campaign, with Spies able to
steal technology and unlocked by certain buildings.

Code: `src/sim/spies.ts` (cover, blown cover, the order), `mission.ts` (`doAbility`'s Spy branch,
`stealableBlueprint`, `spawnGroup`, `destroyAll`), `research.ts` (`grantUpgrade`, `stealableUpgrade`),
`state.ts` (`techAllowed`, `gridOf`, migration), `aiHeroes.ts` (the computer's Spy). Numbers in `rules.ts`
beside `SPY_SPOT_RANGE`.

## 1. The order

Select the Spy and right-click an enemy structure. That is an ordinary `attack` order; a Spy hero holding
one on a structure (`spyErrandStep`, called from `updateUnit` in `tick.ts`) walks to it, waits beside it
while Infiltrate recharges, and goes in. A refusal (a Gun Turret, a structure on guard) ends the order
with a line in the log; a structure he cannot reach ends it too. On a unit, the order is what it was: he
fires. Because it lives in the simulation, the computer, a saved battle and a replay all see it; the old
walk-then-use lived in the browser (`pendingAbility`) and was lost on a reload. The ability button and
`F` still work; for the Spy they now issue the same order.

## 2. Cover

- **Nothing sees a Spy but an enemy Spy within `SPY_SPOT_RANGE` (5) tiles or a working enemy Intelligence
  Centre within `INTEL_SWEEP_RADIUS` (9).** Soldiers, structures, Recon Planes, Outriders, the Stratos
  and recon sweeps no longer do. Two opposing Spies in range unmask each other.
- **Blown cover.** Unmasked, or having fired, his cover is blown for `SPY_BLOWN_TICKS` (15 s): every enemy
  sees him, and their armed, idle ground troops within `SPY_ALERT_RADIUS` (8) turn on him at once, and
  again every 2 s while it lasts. Your own blown Spy is drawn at full strength rather than half; both
  sides hear of it in the log. `Unit.blown` is the tick it ends (migrated: a whole tick, Spies only).
- **Consequence for the player:** an enemy Spy is invisible to you unless you have a Spy of your own
  walking your base, or an Intelligence Centre. That is the point of both.

## 3. What he does inside

As before (Refinery, Generator, Comms Uplink, War Factory and Barracks, Command Yard), plus:

- **Research Lab or Tech Centre:** the first upgrade the enemy finished that you lack and could research
  in this battle is yours at once (`grantUpgrade`: health raises reach units already standing; research
  of the same upgrade under way is refunded and stopped). A side that may not build a Research Lab (a
  campaign mission's tech list) can take any classic upgrade. Nothing to take: the research they have
  under way loses half its progress.
- **Tech Centre, in a campaign mission:** the plans of the most valuable machine the enemy fields (or has
  queued) that your tech list lacks and could build with the structures it allows. It joins your build
  list for the battle (`s.allowed`), is recorded in `mission.stolen`, carried in `MissionOutcome.stolen`,
  and `applyOutcome` adds it to the campaign's tech on a win.
- **On guard.** A structure a Spy has been into is on guard for `SPY_WARY_TICKS` (4 minutes); no Spy gets
  in until then. A Generator puts the side's whole grid on guard. Without this an unseen Spy cut a base's
  power for good: a scripted Blackout run logged 21 blackouts in a row. `Building.wary`, migrated.

## 4. The Intelligence Centre

Strategic structures on (skirmish only). It was a read-out (enemy queues, structures within 28 tiles,
decoys seen through) that few players built. Now it is the home of the Spy:

- **Recruitment.** With heroes on, the Spy joins the Barracks list once an Intelligence Centre stands,
  in place of the Command Academy (the Commando, Engineer and Ace still need the Academy). Strategic
  structures off: the Academy, as before.
- **Counter-intelligence.** While powered it unmasks any enemy Spy within 9 tiles of it.
- **Analysts.** While powered, each of your Spy's infiltrations is half as strong again
  (`INTEL_SPY_BOOST`): blackouts and sabotage last longer, a Refinery gives up 75% of the credits up to
  2,250, a Lab with nothing to steal loses three quarters of its research.
- Everything it did before stays.

## 5. The computer

- Its Spy (heroes on) avoids structures within reach of a player's Intelligence Centre, skips structures
  on guard, and now goes for a Research Lab after a War Factory.
- With strategic structures on it waits for an Intelligence Centre before recruiting the Spy.
- **`gridOf`:** the commander plans its Generators by the power its standing structures make, a blackout
  aside. Read through `powerOf`, a blackout read as no power at all, and a commander under one built
  Generator after Generator (ten extra in one Blackout run), starving its army. Without a blackout the two
  read the same, so no other battle changes.

## 6. The campaign

The new cover rule applies to every mission. Missions where nothing but troops stood between the Spy and
his target would lose their tension, so the Combine gets agents (`spawnGroup` now allows one `spy` for a
side other than the player: a plain unit, no ability or levels). An agent left alive never holds
"Destroy every enemy unit and structure" open.

- **The Quiet Man.** An agent guards the Refinery (a bonus, not the way in); a second rides with the
  eastern patrol at two minutes; a third goes with the squad sent to the extraction point and stays there,
  so the Spy has to unmask him on the way in with the riflemen close enough to shoot. Briefing rewritten.
  Scripted (`playQuietMan`, three ways, two escorts, three levels): 17 of 18 won; the loss is Normal,
  middle way, riflemen shadowing the Spy. The script no longer waits for an agent to leave the extraction
  point (no player would).
- **Blackout.** No mission change. The cover rule alone moves it: the player's Spy, shot at home in
  the first raid until now, survives, and the battle takes another path (states compared tick for tick:
  identical to 11 minutes, apart after). `npm run sweep:fire -- blackout`: before 12/9/5 of 12 at Easy,
  Normal and Hard; after 12/7/5. At Normal the plans sending the army at 10, 12 and 15 minutes win, those
  at 0, 6 and 8 do not, so `campaign-check` now plays Blackout with the 10-minute plan.
- **A base lost with only the Spy left is a lost mission** (`spyCanFinish`), unless every objective left
  is one a Spy does himself (infiltrate, reach, keep alive), as in The Quiet Man. Without it, four
  Blackout plans ran to the 45-minute limit with nothing left but an unseen Spy nobody could find.
- `drive-planet-battle.ts` pins every story mission's state at the start and after a minute: The Quiet
  Man's two fingerprints were re-recorded for its new triggers; no other mission's moved.

## 7. Tests

- `scripts/drive.ts`, "Stealth and detection" (rewritten) and "Spies: the order, the Research Lab, the
  save": unseen at arm's length by soldiers and turrets, a recon sweep shows nothing, firing blows cover
  and the soldier nearby answers, Spy against Spy (mutual unmasking, the troops alerted, the Spy killed,
  cover back after `SPY_BLOWN_TICKS`), the order (walk in, wait for the ability, a turret refused), the
  Research Lab (theft, setback, refund), the guard (the grid, refusal, expiry, save), `gridOf`, the
  Tech Centre's plans into the campaign, the Combine agent, saves.
- `scripts/drive-structures.ts`, "the Intelligence Centre and Spies": recruitment, counter-intelligence
  (in reach, out of reach, dark short of power), the analysts' boost.
- `scripts/drive-airwar.ts`: a Recon Plane no longer spots a Spy.
- `npm run drive -- --only <text>` (new) runs only the sections whose names contain the text.

## 8. Next, not built

What else a Spy could do, in the order I would build them (the first, the listening post, is now §9):

2. **Turn a commander.** Built 2026-12-21: §10.
3. **Assassinate.** Built 2026-12-21: §11.
4. **Double agent.** Built 2026-12-21: §12.
5. **Forged orders.** Built 2026-12-21: §13.

## 9. The listening post (built 2026-12-20, second round)

- **Planted** by every infiltration: `Building.bug` is the Spy's side, one per structure (a later Spy's
  replaces it). The log says so.
- **What it gives:** the planter's side sees `BUG_SIGHT` (7) tiles round the structure from its edge
  (`markBugs`, read by `visibility`, so allies share it through `teamVisibility`); the owner's research and
  production show in the Intelligence panel without an Intelligence Centre (`buggedSides`; with a working
  Centre every enemy shows, as before). The structure carries a BUGGED badge and a line in its panel.
- **Found** (`sweepBugs`, first thing in `spiesStep`): by a Spy of the owner's team within
  `SPY_SPOT_RANGE` of the structure, or the owner's team's working Intelligence Centre within
  `INTEL_SWEEP_RADIUS` of it. Both sides are told. A structure now held by the planter's team (captured)
  keeps none; a destroyed one takes it with it. No time limit: a bug lasts until found.
- **Why this shape:** it gives the Spy a lasting return for each visit, now that the guard stops him
  repeating one, and gives the defender a reason to walk his own Spy round his base, which is the
  counter-espionage the cover rule was built for.
- **The computer** plants them (any infiltration) but sees the whole map already, so they give it nothing;
  its Spy at home and its Intelligence Centre find the player's.
- **Saves:** kept only as another side's number (`migrateState`).
- **Tests:** `drive.ts` "Spies: the order...": planted, read in the panel, the ground in sight only with
  it, found by their Spy within range and not beyond, gone on capture, saves and junk.
  `drive-structures.ts`: found by an Intelligence Centre, not when it is short of power.

## 10. Turning a commander (built 2026-12-21, third round)

The note in §8 had the Spy break the enemy's alliances. Built instead the other way round: he turns the
rival's commander toward his own side. A ceasefire you did not have to negotiate is worth more to the
player than a quarrel between two computers, and it reads plainly on the Diplomacy panel.

- **Where:** a Grand War with diplomacy and Heroes on. The presets keep Heroes off, as balanced; the
  lobby's new Heroes switch turns them on (off by default, like production chains).
- **How:** the Spy's ordinary infiltration of a rival power's Command Yard (right-click, walked in the
  simulation). The Command Yard's old effect still applies; `turnCommander` (`grandDiplomacy.ts`) adds:
  - a war between the two becomes a ceasefire at once, for the ceasefire's usual ten minutes;
  - the turned power's trust in the Spy's side rises by `TURN_TRUST` (20);
  - for `TURN_TICKS` (five minutes) its interest in war on that side is `TURN_WAR` (40) lower, which
    `warInterest` applies to everything it decides: accepting a proposal, renewing, breaking a treaty.
    Its reasons say so ("Their commander leans your way.").
- **Limits:** never the player's commander, autopilot or not (the player decides for themself; a
  computer Spy in the player's Command Yard does only the old thing). Only between powers that have met.
  Once per `TURN_COOL` (ten minutes) per pair. Since a Spy may enter only an enemy's structure, in practice
  he turns a power he is at war with.
- **Risk:** the listening post he leaves in the Command Yard. If its owner finds it while the turn lasts
  (their Spy within five tiles, their working Intelligence Centre within nine), the turn is exposed: it ends,
  their trust in his side falls by `TURN_EXPOSED` (30), and the ceasefire already signed runs its term.
- **State:** `grand.turned`, the tick each pair's turn ends, by the diplomacy index; absent until the first
  turn, so older wars replay unchanged. Kept by `migrateGrand`; an unsound table is dropped alone by
  `migrateDiplomacy`, the rest of the diplomacy kept.
- **The computer** turns deliberately: at war with two powers or more, its Spy goes for the Command Yard of
  one it is not about to attack (`turnTarget`, `aiHeroes.ts`), and never into the Command Yard of the
  power it is about to attack when that would turn it (the ceasefire would call off its own wave).
- **The Intelligence Centre with Heroes on.** With strategic structures on, the Spy comes from an
  Intelligence Centre (§1), but the computer planned one only on Hard in long games, so a Normal computer
  never fielded a Spy. With Heroes on, a commander with an Academy now plans one at any difficulty above
  Easy (`strategicPlanFor`). This changes skirmishes with Heroes and strategic structures on, at Normal.
- **Shown:** the Diplomacy panel says when a power's commander is turned and for how long; the lobby's
  Heroes note and How to play explain it.
- **Tests:** `drive-grand.ts`, "Grand War: Spies turn a commander": the right-click order walks in, the
  ceasefire and its term, trust, the war interest exactly `TURN_WAR` lower, the reason named, the wait,
  the end, exposure by their Spy, the player never turned, diplomacy off, saves, junk, older saves,
  replay. "Grand War: Spies, whole computer battles" (deep): computer wars with Heroes on.

## 11. Assassinate (built 2026-12-21, fourth round)

- **How:** the same right-click as Infiltrate. A Spy ordered at an enemy hero (Spy, Commando, Engineer,
  Ace) or a General does not shoot: he follows him unseen (`spyErrandStep`, `spies.ts`), and within
  `ASSASSIN_RANGE` (1.5 tiles) with Infiltrate ready he kills him outright (`assassinate`). Recharging, he
  stays by him and strikes when it is ready; if the mark walks off, he follows.
- **The cost:** Infiltrate then recharges `ASSASSIN_COOLDOWN_MUL` (4) times as long, about three minutes
  at level one, and his cover is blown at once for `SPY_BLOWN_TICKS`: everyone sees him, and the troops
  nearby turn on him. Getting him out is the player's problem, which is the point.
- **What it is not:** aircraft and ships are not marks, and nor is any ordinary unit; ordered at one he
  shoots, as before, and gives himself away.
- **The kill** is booked like any other (`credit` in `tick.ts`: kills, veterancy, hero xp, the review),
  and a hero killed comes back after the usual wait at half price (`heroFallen`). Both sides are told.
- **The computer:** its Spy, Infiltrate ready, hunts an enemy hero or General within 12 tiles of him that
  no working Intelligence Centre watches (`preyFor`, `aiHeroes.ts`), ahead of any structure, and gives the
  chase up if the mark gets half as far again away. The chase itself is the simulation's.
- **The counter:** the same as for every Spy: your own Spy near your heroes, or an Intelligence Centre
  where they stand.
- **Tests:** `scripts/drive-assassin.ts` (inside `npm run drive`): the walk, the kill, the cooldown, the
  blown cover, the kill booked and the hero's revival, waiting and following, a tank shot as before, a
  General, an enemy Spy on our Engineer, a save mid-chase, replay, and the computer's hunt near and far.

## 12. The double agent (built 2026-12-21, fifth round)

- **How:** an enemy Spy who falls within `INTEL_SWEEP_RADIUS` (9) of a working Intelligence Centre is taken
  by its garrison and talks (`takenAlive`, `spies.ts`, called from `removeDead` in `tick.ts` before he is
  taken off the field). In practice that means unmasked by the Centre or by your Spy and shot by the troops
  there; how he fell does not matter, where he fell does. A Centre short of power takes nobody.
- **What he gives up:**
  - every listening post his team has in the captor's team's structures, found as if swept (`dropBug`,
    shared with `sweepBugs`, so one found in a Command Yard still exposes a turned commander);
  - his commander's next attack wave (the one out now, if one is out): `GameState.debriefs`, tuples of
    captor, side, the wave (`AiMemory.wave` as it reads once that wave forms) and the tick it lapses.
    While it stands, the captor sees `DEBRIEF_GATHER` (5) tiles round the point where the wave gathers (the
    rally point of the commander's first Barracks or War Factory) until it sets off, and `DEBRIEF_SIGHT` (3)
    tiles round each of its members once it has formed (`markDebriefs`, read by `visibility`, so allies share
    it). The log says when it is due, and the gathering point is marked.
  - It lapses when that wave is spent (back home, broken, or a later wave formed), after `DEBRIEF_TICKS`
    (5 minutes), or at once if the commander plans no attack within 10 minutes (he says so).
- **The player's Spy** taken at a computer's Centre gives up the player's listening posts in that base, and
  the player is told. The player has no waves, so there is nothing more to give.
- **Nothing changes without it:** the field is absent until a Spy is taken (migrated: whole numbers, real
  sides, never a side's own), so every other battle and save plays and saves exactly as before.
- **The computer:** no new code. Against the player a debrief it takes costs only the listening posts; in a
  battle of several computers, the adaptive commander's look through its team's sight (`aiAdapt.ts`) takes in
  a rival wave a debrief shows like anything else it sees. It already keeps its Spies away from the player's Centre
  (§5), which is also what keeps them from being taken.
- **Tests:** `scripts/drive-double.ts` (inside `npm run drive`): the capture by a rifleman, the listening
  post found, the log, the gathering point seen and then the wave, a tank outside the wave unseen, the
  debrief spent with its wave and after five minutes, a later wave not shown, out of reach and short of
  power taking nobody, no attack planned, a wave already out, the player's Spy taken, saves (and junk),
  replay, and a battle without Spies never carrying the field.

## 13. Forged orders (built 2026-12-21, sixth round)

- **How:** the Spy's infiltration of a War Factory. It stops production for `SPY_SABOTAGE_TICKS` (45 s) as
  before, and now also leaves forged orders (`Building.forged`: [his side, until, count], set in
  `doAbility`): the next vehicle that factory finishes, from the end of the stop until `FORGED_TICKS`
  (5 minutes) after it, comes out on his side (`forgedFor`, `spies.ts`, read by `spawnFromQueue` in
  `tick.ts`). With his side's working Intelligence Centre the analysts make it two vehicles, in keeping
  with "half as strong again" for every infiltration. A Barracks is sabotaged only.
- **The vehicle:** built and paid for by them, it comes out at their door with every upgrade and module
  its new side has (`upgradeNewUnit` reads the new owner), counts as trained for its new side, and makes
  for its new side's Command Yard through their base. A Hauler goes to work for its new side. Both sides
  are told; ours carries a FORGED badge and a note in the structure's panel until it pays out or lapses.
- **Void:** unused by the deadline (dropped in `sweepBugs`'s pass over the structures), the factory
  captured by an Engineer (`completeCapture`), or the two sides no longer at war when the vehicle comes
  out (Grand War diplomacy).
- **Why keep the stop:** forged orders without it would make the War Factory the one infiltration that
  costs the victim nothing at the moment it happens; with it, the stop is the cover for the switch.
- **The computer:** no new code. Its Spy already goes for a War Factory second (after a Generator), so
  the player now loses a vehicle to it as well as 45 s of production. The counter is the usual one: your
  own Spy near the factory, or an Intelligence Centre covering it.
- **Saves:** the field is migrated only on a War Factory, as another side's number, whole ticks, a count of
  1 or 2; anything else is dropped. Absent unless a Spy has been into a War Factory, so other battles play
  and save as before.
- **Tests:** `scripts/drive-forged.ts` (inside `npm run drive`): the stop and the orders, nothing built
  during the stop, the first tank ours and making for our yard, the second theirs, two with the analysts,
  the lapse, a Hauler, void past time and never redirected to its own side, their Spy in our factory,
  a Barracks never forged, saves (and junk), replay.
