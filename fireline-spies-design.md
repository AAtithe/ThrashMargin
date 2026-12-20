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

2. **Turn a commander.** In Grand War, an infiltrated Command Yard spends their trust in their allies:
   a cheap way to break an alliance before the big attack.
3. **Assassinate.** Spend Infiltrate on an enemy General or hero within a tile: a long cooldown, and it
   blows his cover.
4. **Double agent.** An enemy Spy unmasked by yours and killed by an Intelligence Centre's garrison
   gives up the location of their next attack wave.
5. **Forged orders.** At their War Factory, the next vehicle comes out on your side.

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
