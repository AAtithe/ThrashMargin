# Thrash Margin: design document

Territory strategy where warfare and economics are one ledger. This document states the rules as
built, the numbers behind them, and the build log. Code: `packages/thrash-margin/`. Engine:
`shared/sim/`. Harness: `npm run drive:tm`.

---

## 1. The loop

Each turn a faction spends **action points** on strategic moves, recruits with gold, then ends
its turn. Ending a turn collects income and feeds the army, then every AI faction plays in id
order until the next human's turn. A round is complete when play returns to the lowest living
faction; `turn` counts rounds.

| Action | Action points | Notes |
|---|---|---|
| Attack | 2 (1 with Iron Will) | Columns from every bordering territory may join one assault |
| March | 1 next door, 2 farther | Any destination reachable through your own land |
| Build or upgrade a building | 1 | |
| Raise a settlement | 1 | |
| Research | 1 | |
| Annex a neutral | 1 | Diplomacy only |
| Spy (watch or sabotage) | 1 | Spies only |
| Ceasefire | 1 | Diplomacy only |
| Recruit | 0 | Costs gold; capped by territory capacity |
| Trade at the exchange | 0 | Needs a market; 4 lots per resource per turn |

Presets give 5 action points (6 on Easy). 99 means unlimited for humans; AI factions are capped at 7.

## 2. Economy

| Resource | Source | Spent on |
|---|---|---|
| Gold | Settlement level, capital (+2), strongholds (+3), coast (+2), markets | Recruits, buildings, upgrades, research, trade |
| Food | Settlement level (1-4), capital (+3), farms, forest (+1) | Upkeep: 1 per troop per turn |
| Materials | Capital (+2), mines, mountain and desert (+1) | Buildings, upgrades, research |
| Population | Farms (1/2/3 per tier) | Settlement levels 5 and above |
| Influence | 1 per 3 territories + 1 per market, with diplomacy or spies on | Annexation, ceasefires, spies |

**Starvation.** If food would go below zero, each missing unit kills one troop, taken from the
largest garrison first (ties to the lowest id). Supply Lines halves it.

**Settlement levels** (1-8) add slots, troop capacity, gold and food. Level costs rise steeply in
materials; level 5 onwards also needs population.

| Level | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 |
|---|---|---|---|---|---|---|---|---|
| Slots | 1 | 2 | 3 | 4 | 5 | 5 | 6 | 6 |
| Gold | 2 | 3 | 4 | 6 | 8 | 11 | 14 | 18 |
| Food | 1 | 1 | 2 | 2 | 3 | 3 | 4 | 4 |
| Troop capacity | 6 | 10 | 14 | 18 | 22 | 28 | 34 | 42 |

**Buildings** (one slot each; upgrades replace in place): Farm → Large Farm → Granary; Mine → Deep
Mine → Foundry; Barracks → Fort; Market → Grand Market; Tower → Fortress.

**The exchange.** With a market, buy 5 materials for 15 gold or 5 food for 6 gold; sell for half.

## 3. Combat

Fully deterministic. Strength = troops × (1 + human bonus) × (1.25 with Siege Craft). Defence =
garrison + capital (3) + level (the level number above 1) + towers (4/8, ×1.5 with Fortifications)
+ terrain (mountain +3, forest -1).

| Odds | Result | Attacker loses |
|---|---|---|
| 2.5 : 1 | Rout | 15% |
| 1.8 : 1 | Decisive | 35% |
| 1.3 : 1 | Costly | 55% |
| 1.0 : 1 | Pyrrhic | 80% (at least one survives) |
| 0.75 : 1 | Repelled | all; defenders lose 55% |
| 0.5 : 1 | Beaten back | all; defenders lose 25% |
| below | Slaughtered | all |

**Combined assaults.** An attack names a main column and any number of supporting columns from
other bordering territories; they fight as one force and the survivors occupy the target. Without
this, a fortified capital could out-defend the capacity of every territory next to it and never
fall (the prototype had exactly that stalemate).

**Capitals.** One per living faction. A captured capital stops being a capital; the victor
plunders 25% of the loser's gold, and the loser's court moves to its best remaining territory.

## 4. Factions, AI and difficulty

Every faction, human or AI, has its own treasury, research, treaties, spy reveals and statistics.
The AI plays through the same action handlers as a human, from its own treasury and action points.
Its planner is a priority list: fix food, reinforce a threatened border, take a fight worth having
(pricing in whether it can hold what it takes), research one technology a turn that pays for
itself when no border is in danger, stage troops for the next fight, raise capacity for a siege,
march idle troops to the front, sell idle stock for gold, then grow the economy. It builds what it
is short of (no farms while food is in surplus), and a treasury over 150 gold makes it fight
harder, so a rich faction on a big map closes the game instead of hoarding.

Difficulty applies to AI factions only:

| | Income | Action points | Attacks from | Focus on humans |
|---|---|---|---|---|
| Easy | 60% | -1 | 1.8 : 1 | 0.5 |
| Normal | 90% | ±0 | 1.3 : 1 | 1.0 |
| Hard | 105% | ±0 | 1.3 : 1 | 1.5 |
| Brutal | 90% | ±0 | 1.0 : 1 | 0.8 |

Income was cut when the AI learned to spend it (build log, December 2026): the rivals play a
sharper game rather than being handed a bigger one. Brutal's edge is three rivals, heavier
garrisons and bold attacks, not money.

**Historical leaders** (`factionLeaders`, on in every preset; `shared/sim/leaders.ts`). Every
faction is led by a historical figure: the player picks one in the lobby or draws, and rivals draw
the others from a stream of their own, so a seed's board and dice are the same with leaders on or
off. A faction takes its leader's realm as its name and its capital's name for its seat (unless
the map already uses that name), and its leader's trait. Traits are effect data like a
technology's, summed through the faction's effect list (`fxOf`: research plus trait), and never
enter the research list. Colours stay with the seat. Off: the original four factions, all alike.
Saves from before the rule lack the key and play without leaders.

| Leader | Realm, seat | Trait |
|---|---|---|
| Elizabeth I | England, London | Sea Dogs: coast +2 gold, markets +1 gold |
| Genghis Khan | Mongol Empire, Karakorum | Steppe Riders: recruits -1 gold, long marches 1 action |
| Julius Caesar | Rome, Rome | The Legions: +15% attack, +2 capacity everywhere |
| Cleopatra VII | Egypt, Alexandria | Gift of the Nile: farms +1 food, capital +4 gold |
| Qin Shi Huang | Qin, Xianyang | Walls and Measures: +1 defence everywhere, upkeep -15%, levels -25% materials |
| Lorenzo de' Medici | Florence, Florence | House of Medici: +15% gold income, capital +2 gold |
| Mansa Musa | Mali, Niani | Wangara Gold: desert +2 gold, mountains +1 gold, capital +2 gold |
| Saladin | Ayyubids, Cairo | Citadels: +2 defence everywhere |

Balance, 150 seeds per leader as the player (AI standing in), Hard: Random map 25% to 33% against
29% with leaders off; Heartlands 43% (Mansa Musa, no desert there) to 68% against 69%. Brutal,
Random: 15% (Qin) to 31% against 21%. Terrain traits make the map a real choice of leader.

**Wonders** (`enableWonders`, on in every preset; `shared/sim/wonders.ts`). Six one-of-a-kind
works, one each in the whole game: the first faction to raise one locks it for everyone. Raising
one costs 1 action and its price, in your own territory at the settlement level it needs and with
no wonder already there. A wonder belongs to whoever holds its territory, so capturing the ground
takes the wonder, and each is worth 20 score. Effects run through the holder's effect list, like
research and traits. Wonders show through fog of war. Saves from before the rule play without.

| Wonder | Level | Price (gold / materials) | Effect |
|---|---|---|---|
| Pharos of Alexandria | 2, coast | 45 / 45 | Coast territories +2 gold, +1 food |
| Grand Bazaar | 2 | 50 / 40 | Markets +2 gold, 2 more exchange lots |
| Library of Alexandria | 3 | 50 / 60 | Technologies cost a quarter less |
| Colosseum | 3 | 60 / 70 | Troop upkeep cut by a fifth |
| Terracotta Army | 3 | 60 / 70 | Recruits 1 gold cheaper, +2 capacity everywhere |
| Great Wall | 3 | 65 / 80 | +2 defence everywhere |

Balance, 150 seeds on Heartlands with the AI standing in: win rates unchanged (Normal 99% on and
off, Hard 59% on and off). A wonder stands by the end of 69% of Normal games and 40% of Hard
games, the first at turn 16 to 23, and wonders change hands by capture 9 to 28 times per 150
games. The AI weighs a wonder at the same point as research, valued by measured income.

**Rivals use diplomacy and spies** (Hard and Brutal, where the rules are on). *Ceasefire*
(`bestCeasefire`): when a rival borders two or more hostile factions, or one with an army over 1.2
times its own, it buys peace from the neighbour threatening the most of its defence (capitals
weighted), never from the neighbour it is best placed to attack: peace on one border is bought to
fight on another, or to survive. *Sabotage* (`bestSabotage`): first, against a tower or fortress
guarding a fight it is massing troops for; otherwise, with influence to spare after annexing (and
a ceasefire's price kept back on two fronts), against the best building just over the border,
weighted toward the leading faction and, by difficulty, toward human players. *Reveal* is not
used: the AI only acts on territories next to its own, which it already sees. Both are announced
in the player's dispatch.

**Rivals plan for wonders** (`wonderPlan`, ai.ts). With no border in danger, from turn 5, a rival
picks the wonder it values most that it can afford within 3 turns of income, at its safest
territory behind the front, or its capital when it has nothing behind the front (one level short
is allowed: it raises the level first), and only
while its army is at least 1.3 times every hostile neighbour's. It buys missing materials with
spare gold. In the last turn before it can pay, it holds the price back from buildings, upgrades
and research; never from troops or food. The plan is recomputed from the board every turn, so it
holds steady until built, taken or out of reach. Rivals now complete 0.8 to 1.2 wonders a game on
Hard and Brutal on Random and Grand Continent (about 0.1 before), at no cost to their strength.

Presets (every rule toggle stated explicitly):

| | Rivals | Rival start | Garrison scale | Neutrals | Your bonus | Rules on |
|---|---|---|---|---|---|---|
| Easy | 1 | 1 territory | 0.75 | 2 | +25% | events, tech |
| Normal | 1 | 1 territory | 1.0 | 3 | 0 | events, tech |
| Hard | 2 | 2 territories, built | 1.0 | 4 | 0 | everything |
| Brutal | 3 | 2 territories, built | 1.25 | 5 | 0 | everything |

**Balance, 150 seeds on Heartlands** (a regression signal, not a prediction of human results).
Two measures. *Fixed player*: the previous AI planner stands in for the player against today's
rivals, which is the closest thing to a player of unchanged skill. *Mirror*: today's planner on
both sides.

| | Easy | Normal | Hard | Brutal |
|---|---|---|---|---|
| Fixed player (now) | 100% (avg 25 turns) | 76% (31) | 37% (25) | 5% (17) |
| Fixed player, before the AI round | 100% (26) | 83% (33) | 17% (24) | 6% (24) |
| Mirror (now) | 100% (15) | 99% (22) | 69% (22) | 31% (18) |

Hard is easier than before on Heartlands and harder on the other maps (fixed player, 60 seeds:
Narrows 8%, Random 10%, Grand Continent 5%, against 68%, 25% and 8% before), close to the old
average. Big maps finish: Grand Continent on Normal went from 6 of 40 games unfinished at turn 80
to 1, and from 45 to 38 turns.

## 5. Victory

- **Conquest:** the last faction standing. In single player the game ends the moment faction 1
  falls; in hot seat it continues while either human lives.
- **Economic** (alternative victories on): hold the target in gold at the end of your own turn.
  AI factions' target scales by their income multiplier, so the race is the same effort for all.
- **Research** (alternative victories and tech tree on): on the expanded tree, research any one
  capstone (The Art of War, Golden Age, Pax Imperia); on the classic tree, complete any branch.

Rivals can win all three ways.

## 6. Maps

Each map declares a start layout per rival count, and a rival never starts next to the player's
capital. The lobby caps rivals at what a map seats.

| Map | Territories | Rivals | Character |
|---|---|---|---|
| Tutorial | 8 | 1 | Coached first game |
| Heartlands | 20 | 1-3 | Balanced grid |
| The Narrows | 14 | 1-2 | Two flanks, a two-territory pass |
| Crossroads | 16 | 1-3 | Four arms, a mountain centre |
| Frontier | 18 | 1-3 | Open staggered grid |
| Grand Continent | 34 | 1-3 | Long economic game |
| Random | 28 | 1-3 | Generated from the seed: terrain, names, strongholds, missing roads |

## 7. Events, diplomacy, spies, tech

**Events** are drawn from a weighted pool at the start of a human's turn from turn 2, through the
seeded stream. A choice event must be answered before anything else; an unaffordable choice is
refused, and every choice set has a free option.

**Diplomacy:** annex an adjacent neutral for 20 influence (12 with Colonisation; half its militia
joins you); buy a 4-round ceasefire with any faction for 30 influence, binding both sides.

**Spies:** watch a territory for 3 turns (15 influence, fog of war only); sabotage an adjacent
rival territory's best building down a tier (25 influence).

**Tech tree.** Two trees, chosen in the lobby (`expandedTech`; every preset says which). Research
costs 1 action plus gold and materials and lands at once. Code and every number: `shared/sim/tech.ts`.

*Expanded* (the default for new games): 36 technologies over five eras, three branches, with
prerequisites that cross branches and three choices of one. Taking one option of a choice closes the
others for the rest of the game; the log says what closed, and the Research tab boxes each choice
with that warning before it is made. At most 31 can be researched in one game.

| Era | Military | Economic | Expansion |
|---|---|---|---|
| I Foundations | Bronze Working (recruits -1 gold), Iron Will | Crop Rotation (+1 food per farm), Trade Routes, Quarrying (+1 material on mountain and desert) | Cartography, Masonry (levels -20% materials) |
| II Kingdoms | Siege Craft, Drill Yards (+4 capacity per barracks or fort) | Irrigation (+1 food on plains and coast), Industrialisation, Currency (+1 gold per market, +2 exchange lots) | Colonisation, Seafaring (coast +2 gold, +1 food), Code of Laws (capital +4 gold, levels a third less population) |
| III Statecraft | **Doctrine:** Shock Doctrine (+15% attack, victory losses -15%) or Defence in Depth (+2 defence everywhere); War Doctrine | **Economy:** Agrarian Reform (+1 food and +1 population per farm), Heavy Industry (+2 materials per mine) or Mercantilism (+2 gold per market, Trade Routes doubled); Supply Lines, Banking (+15% gold) | **Government:** Monarchy (+3 capacity everywhere, upkeep -10%), Republic (+1 gold per territory) or Federation (+1 food per territory, annexing -4 influence); Fortifications, Roads (long marches 1 action) |
| IV Industry | Total War, Conscription (recruits -1 gold, +2 capacity everywhere) | Market Dominance, Steam Power (+2 materials per settlement at level 3+) | Grand Strategy |
| V Ascendancy | The Art of War (+20% attack) | Golden Age (+20% gold, food and materials) | Pax Imperia (+1 gold and +3 capacity per territory; needs a government) |

The capstones are the research victory, and each needs work in all three branches, so a research
win is a whole-empire project (roughly 13 to 15 technologies) rather than a sprint down one line.
Percentage income applies to the faction total, rounded down, before an AI's difficulty multiplier.

*Classic*: the original three branches of four, unchanged. Military: Iron Will, Siege Craft, War
Doctrine, Total War. Economic: Trade Routes, Industrialisation, Supply Lines, Market Dominance.
Expansion: Cartography, Colonisation, Fortifications, Grand Strategy. A technology in both trees has
the same effect in both. A save made before the expanded tree existed has no `expandedTech` key and
plays the classic tree it was started with; nothing migrates.

## 8. Saves

State is `version: 2`. `migrateState` upgrades a version 1 (prototype) save: factions built from its
single treasury, a seed derived from its id, duplicate capitals resolved, its log and history
reshaped, a pending event rebuilt from the current definition. The cloud hook saves every change
(debounced 700 ms, flushed on End Turn and on page hide).


**The server checks every save** (`checkSave`, `shared/sim/validate.ts`, run by the PUT in
`api/game/index.ts`). It refuses, with a 400 and the reason, anything the engine could never have
produced: a save for another game, a malformed or out-of-range field, an unknown building,
technology, leader, wonder or achievement, a wonder standing twice or held by the wrong faction,
more buildings than slots, and any setting the lobby could not have produced (each setting present
is passed back through `sanitizeConfig` and must come back unchanged). Missing fields and unknown
extra fields are allowed, so an old save is never locked out. It is not a replay and cannot prove
a game was played fairly: the client remains authoritative for play. A save sent without a version
is still accepted, as every game on the portal does; that is a portal-wide choice. The harness runs
`checkSave` on every state of every whole game, so a legitimate save is never refused.
---

## Build log

### Online: turn limits and the computer taking a realm (December 2026)

See `multiplayer-scope.md`, §9 step 4. `shared/sim/online.ts` holds `turnOfTm` (the seat waited on,
keyed by turn and faction) and `retireTm(state, seat)`: the realm stops being human, the log and the
other player's dispatch say so, and if it was its turn the computer answers any event waiting on it,
plays the turn and ends it. From then on it is an ordinary computer faction, so the difficulty's
income and action budget apply to it. With both humans gone, END_TURN's victory check ends the game.
Tested in the harness's "online: whose turn it is" section.

### Normal's rival builds wonders (December 2026)

Normal's single rival built no wonders. A probe of its turns found why: its median realm was 2
territories, 11 gold and 6 gold a turn, every territory bordered the player on 77% of its turns,
and it was out-armed on 66%. Three looser saving rules (the capital as a site, saving at army
parity, a 5-turn horizon) changed nothing in 150 games: the constraint was money, not rules.
The owner chose to raise Normal's rival income from 75% to 90%, from four measured options. The
capital rule shipped with it, for every difficulty. 150 seeds, the AI standing in for the player:

| | Rival wonders a game, before / now | Stand-in win rate, before / now |
|---|---|---|
| Normal, Random | 0.05 / 0.39 | 98% / 89% |
| Normal, Heartlands | 0 / 0 | 100% / 99% |
| Normal, Grand Continent | not measured / 0.05 | not measured / 99% |
| Hard, Random | 0.80 / 1.11 | 36% / 35% |
| Hard, Grand Continent | 1.20 / 1.49 | 45% / 51% |
| Brutal, Random | 0.89 / 1.31 | 21% / 20% |

On Heartlands the Normal rival still builds none: the map is small and the player is always
next door. Only a second starting territory changed that (0.15 a game), and it was not chosen.


### The server checks saves (December 2026)

The save endpoint stored whatever it was sent: no check of shape, ids or values, and a fractional
turn reached Postgres and came back as a 500. Now `checkSave` (section 8) refuses impossible saves
with a 400 and a reason, and the client shows that reason rather than retrying forever. The first
harness run caught a false refusal at once: the dice seed becomes a signed 32-bit integer after the
first roll, outside the range first allowed, which is why the harness checks every state of every
game rather than a handful. A save for another game id is a 400 only when the target game exists,
so a save to a missing game keeps the portal's 404. `npm run test:api` (639 checks, local
Postgres with TLS as on Supabase) covers the endpoint, and the harness covers 24 tampered saves and
an old save with missing and legacy fields.


### The map refits around the panel (December 2026)

The board was fitted to the free space once, on load and on resize, so opening the side panel
left the right of the board, often a rival's capital, underneath it. Now the map knows whether
the player has moved it. Untouched, it refits to the space the panel leaves whenever the panel
opens or closes; panned or zoomed, the player's view is kept and shifted by half the panel's
edge, so what was in the middle of the open part stays there. The fit button refits to the open
space at any time. Measured in Chromium at 1440: with the panel open the board's badges now span
145 to 916 pixels inside a free area ending at 1068 (before: 294 to 1151, under the panel); on a
phone with the sheet open, 5 territories show fully in the open part of the board against 2.


### Rivals use ceasefires and spies (December 2026)

Before this, no rival had ever bought a ceasefire or sent a saboteur; influence went to annexing
or sat idle. Measured at 150 seeds with the previous planner standing in for the player:

| | Rival ceasefires a game | Rival sabotage a game | Stand-in win rate, before / now |
|---|---|---|---|
| Heartlands Hard | 0.04 | 0.15 | 60% / 59% |
| Heartlands Brutal | 0.09 | 0.09 | 35% / 35% |
| Random Hard | 0.19 | 0.51 | 36% / 36% |
| Random Brutal | 0.49 | 0.49 | 21% / 21% |
| Grand Continent Hard | 0.88 | 0.69 | 49% / 45% |
| Grand Continent Brutal | 1.03 | 1.09 | 47% / 46% |

Strength is unchanged or slightly greater; the change is in texture. Most ceasefires are with the
player, who is usually the most dangerous neighbour: a rival under pressure buys four turns of
peace to deal with someone else, and the rule binds both sides, as it always has for a player's
own ceasefire. Heartlands sees little of either because influence is scarce on a small map.
Harness: rivals must agree at least 10 ceasefires and sabotage at least 10 times across the whole
games.


### Rivals save for wonders (December 2026)

Rivals almost never built wonders: on reduced income they seldom had the spare gold at the moment
they looked. A rival has no memory between turns, so saving is a plan recomputed from the board
each turn (same board, same plan). Seven versions were measured at 150 seeds with the previous
planner standing in for the player (its win rate: higher means weaker rivals). Baseline, previous rivals: Heartlands Hard 59%,
Brutal 37%; Grand Continent Hard 48%; Random Brutal 21%.

1. Hold the price back for up to 8 turns, from everything: Heartlands Hard 85%, Brutal 51%;
   wonders captured 196 times per 150 games against 9.
2. Up to 4 turns, sites behind the front only, troops staged for attacks exempt: Heartlands Hard
   67%, Random Brutal 42%.
3. Plus an army at least equal to every hostile neighbour's: Grand Continent Hard 64%, Random
   Brutal 40%.
4. Edge 1.3 and 3 turns: 68% and 41%. No movement, so the army was not the cause.
5. Never hold back troop money: 62% and 33%.
6. No hold at all, the plan only: 47% and 24%; rivals still built 0.8 to 1.1 wonders a game.
7. Shipped: hold only in the last turn before paying. Heartlands Hard 60%, Brutal 37%; Grand
   Continent Hard 49%, Brutal 50% (54% before); Random Hard 35%, Brutal 21%.

Long saving starved the army and the savers' wonders were captured twentyfold more often. What gets wonders built is having a target,
raising its site and buying its materials; what costs strength is idle money. The shipped plan
saves only the final turn. Harness: rivals must complete at least 25 wonders across the whole
games (36 at the time of writing), and all six now get built.


### Wonders (December 2026)

Six real works with this game's own effects, one each in the world, held by whoever holds the
territory. The first cut required settlement levels 3 to 5 and not one was built in 450 games: a
probe showed the median faction's best settlement is level 2, and the AI only looked at wonders
after its actions were spent. Levels came down to 2 and 3, and the AI now weighs a wonder at the
same point as research, valued the same way (its income measured with and without). The two
cheap wonders still dominate; the player builds most wonders, because rivals on reduced income
rarely have the gold to spare. A faction's wonders are kept on its FactionState beside the
territory's `wonder`, moved together on capture, and the harness checks after every action that
they agree and that no wonder stands twice. The Library needed a research discount, so
technology prices now go through `techCostFor` (explain, the price paid, the AI and the screen).
Screen: a Wonders card on your own territories (what it would need, or Raise), a wonder line on
any territory that has one, a temple marker on the map, and "Wonders of the world" in the Realm
tab. UI check's Realm screen carries a standing wonder.


### Historical leaders (December 2026)

The owner's brief: faction identities, with historical figures and idents. Eight leaders, each
with a realm, a seat, an epithet, a motto or line tied to their realm, a one-sentence biography,
a two-letter seal in the faction's colour, and a trait.

- **Effect lists.** A trait has to reach every number research does. Production functions now take
  a branded `FxList` (research plus the leader's trait, from `fxOf`) rather than a bare research
  list, so the compiler refused every one of the 37 engine and 17 client call sites until each
  was given the faction's list: none could silently show a number without the trait.
- **Setup.** Leaders draw from their own seeded stream (the board and the dice of a seed are the
  same either way), the player's pick is honoured, no two factions share a leader, and each
  faction's seat takes its leader's capital's name.
- **Balance.** First traits measured at 150 seeds per leader: Qin's tower bonus did nothing
  (almost nobody builds towers) and Lorenzo's leaned on markets, which rarely get built; both
  were weakest. Elizabeth and Saladin were strongest. Retuned twice toward gold, upkeep and
  defence everywhere (table in section 4).
- **Screen.** Lobby: a leader picker (or a draw) with each trait spelled out. Realm tab: the
  player's leader card, and every rival's leader and trait under its standing. UI check gains a
  Realm-tab screen. Achievements: win as each leader.


### The run-through: AI, bugs, events and the turn (December 2026)

Four read-only audits ran in parallel (the AI, engine bugs, the player's screen in a browser,
content and replay value), then the findings were built in two batches on separate files.

- **The AI was broke, not timid.** Rivals were short of gold on 96 to 100% of their turns while
  food and materials piled up and 3 of 5 action points went unused, so they researched under one
  technology a game. Now: buildings chosen by what is scarce (farms skipped while food is in
  surplus, mines while materials pile up); a research step from turn 4, one a turn, valued with
  shadow prices (surplus food at 0.15, piled materials at 0.4) and keeping back half a turn's gold
  rather than a flat 20; idle food and materials sold when gold is short; and a treasury over 150
  makes losses and exposure count for a third, so big maps finish. Rivals now research about 4 to
  6 technologies a game. Income was then cut (table in section 4) so a player of unchanged skill
  faces about the same game. Spies and ceasefires are still never used by the AI.
- **Bugs.** Undo could hand back the price of a Cartography or an annexation after it had lifted
  the fog (undo is now judged by whether visibility grew). 98 action points plus Grand Strategy
  landed on the unlimited sentinel and stopped spending. The attack forecast's capacity warning
  counted a captured capital's bonus. `troopsToWin` could fall a hair short of the asked odds in
  floating point. A request could start a game with a capstone already researched (bonus
  technologies now obey the tree). `effectsOf` results are frozen.
- **Events.** Windfalls and losses scale with the turn (double by turn 11). The merchant, the
  rebels and the vault were solved choices and are repriced. New: Border Dispute and Refugees, both
  with a free option. A quiet season is a seventh of draws rather than a fifth.
- **Expanded technologies that never paid back:** Code of Laws capital gold 2 to 4, Banking 10% to
  15%, Steam Power from level 3. **Achievements** for winning under each government, economic
  model and doctrine, and for winning with no research.
- **The turn.** End turn warns when troops will starve or actions are unspent (not during the
  guided turn, and not for actions on the tutorial map, where the coach asks for End turn). The
  dispatch lists what each rival did, with territory links. A forecast defeat asks before sending.
  The recruit card shows food per turn before and after, with a "most fed" pick. Research shows
  what each technology unlocks, the whole path to a locked one with its total price, an
  "available now" filter and folding branches. The hover card shows terrain, income and the best
  assault available. The end screen's chart labels no longer collide, it shows the final turn, and
  it offers a rematch. Phone: End keeps a label and the order panels' close buttons meet 40px. A
  dismissed dispatch stays dismissed after a reload.
- **Deferred:** faction identities (traits need effects per faction rather than per research
  list, a wider change), wonders, refitting the map around the open panel, and validation of
  saves sent to the API.


### The expanded tech tree (November 2026)

The owner's brief: a longer tech tree in the manner of Civilization III, more levels, choices that
close the other route, and technology that reaches resource production.

- **Effects are data.** Every technology carries an `fx` record (production per building family
  and terrain, capacity, defence, attack, costs, action points, upkeep, income percentages) summed
  by `effectsOf` and read where each number is computed. The twelve hard-coded id checks in
  rules.ts, actions.ts, turn.ts and state.ts went; the classic numbers are asserted unchanged.
- **Every production function takes the owner's research** (`goldOf`, `foodOf`, `matOf`, `popOf`,
  `troopCapOf`, `fortificationOf`, `defenceOf`, now required), as do `upgradeCost`, the new
  `recruitCostOf` and `tradeLotsOf`, so the sidebar can never disagree with the engine.
- **The AI** values an expanded technology by measuring its own income with and without it (which
  is how it picks among the choices: mines take Heavy Industry, markets Mercantilism), prices
  military effects from its army and borders, and with alternative victories on leans toward the
  nearest capstone. The classic tree keeps its original preference list exactly.
- **Balance, 150 seeds on Heartlands, AI standing in for the player** (classic / expanded): Easy
  100% / 100%, Normal 79% / 81%, Hard 20% / 19%, Brutal 11% / 14%. Within noise. The AI's planner
  still puts research behind fighting and building, so it researches only one or two technologies
  a game in either tree; the depth is for the human player.
- **Harness:** structure (prerequisites from earlier eras, every capstone open under all 18
  combinations of the three choices, each capstone needing all three branches, shared ids
  identical), forks, `anyOf`, every effect's number, old saves, campaign bonuses, and a research
  invariant after every action of every whole game. **UI check:** a Research-tab screen on a game
  mid-tree; it caught the closed rows' faded text and the branch titles' coloured text failing AA.

### The guided turn (November 2026)

The game had a tutorial map, a lobby quick-start and the `Coach` panel, whose text follows the
board state. Two gaps, and the first is the one that mattered: the coach is rendered only under
`mapId === 'tutorial'`, so a player who pressed the lobby's own main button got nothing at all.
The second is that a sentence in a side panel about a shape on a map is not a ring round the shape.

`client/src/components/GuidedTour.tsx` runs on any map: select the capital, recruit, build, pick a
target, attack, end the turn. Eight steps, each spotlighting one real control, waiting on real
state, on the player's own campaign. `planFirstTurn` reads the board rather than hardcoding
anything — the player's actual capital, the softest adjacent territory, and the cheapest base
building the treasury can pay for — so the copy names the right things on every map. `Game.tsx`
stands the coach down while the run is up so the two are never talking at once.

Two things worth keeping:

- **A step may name more than one control.** The building picker is two stages — an opener that is
  replaced by the list it reveals — so that step names the building row and the opener, in that
  order, and the first one on screen is spotlit. The `data-tour-target` attribute reports the one
  actually ringed, not the first preference: reporting the preference sent an automated pass
  hunting for a row that was not on screen yet while the ring sat correctly on the opener.
- **The pointer-capture trap, avoided here by accident.** The prototype's map took the pointer on
  `pointerdown` for every pointer type, and pointer capture retargets the compatibility mouse
  events — `click` among them — to the capturing element, so a plain mouse click on a territory
  did nothing at all. `MapView.tsx` takes it in the move handler past `MOVE_THRESHOLD` instead,
  which is the only thing it is needed for. Do not move it back.

### The overhaul (October 2026)

The prototype engine was a single 1,700-line file with a 1,800-line game screen. An audit found:

1. **Rival factions were mostly fake.** Five of seven maps hard-coded every rival slot to faction
   2, so Hard and Brutal's "2-3 factions" on the default map produced one faction with two capitals.
2. **Hot seat shared one treasury and one research list**, and player 2 never earned income.
3. **The AI conjured troops from gold** every turn, paid nothing for buildings, ignored food and
   attacked without limit, so difficulty had nothing to do with the economy the player managed.
4. **Capturing a capital gave the captor a second capital.**
5. **Choice events auto-paid on End Turn** (the merchant and the rebels took gold unasked).
6. **Influence never accrued with spies alone**, so the spy panel was unusable without diplomacy.
7. **Achievements grepped a capped log**, so a long game could forget what it had counted.
8. **Illegal clicks wrote complaints into the battle log.**
9. **Cloud saves happened only on End Turn**: a reload mid-turn lost the turn.
10. **Non-deterministic**: Math.random and Date.now throughout.

The rebuild split the engine by concern under the Tea Race's purity rule, gave every faction its
own state, and made the AI play by the human's rules. Measuring it then surfaced four structural
problems the prototype also had, each fixed and re-measured:

- **Fortified capitals could never fall.** No single territory can hold enough troops to beat a
  capital with towers on a mountain. Fixed with combined assaults.
- **Armies starved by turn 3.** Settlements produced no food, so a new player's eight troops ate
  eight against a capital that grew two. Every settlement level now yields food.
- **Border territories flipped back and forth every turn**, bleeding both sides into stalemate.
  The AI now prices in being retaken, and leaving a column too thin to hold.
- **Action points went on bookkeeping.** With recruiting at 1 action, the AI (and a player) spent
  turns on two-troop recruits while materials piled up. Recruiting now costs gold only, and presets
  give 5 actions; median game length on Normal fell from over 60 turns to 27.

The economic victory, scaled for AI income, stopped being the rivals' main route to winning.

New: the exchange, marches through friendly land, per-player turn dispatches, the ledger,
undo within a turn, a seeded random map, a coached tutorial, version 1 save migration, and a rules
harness of about 12,000 assertions.

### Time and motion (November 2026)

The owner's brief: the game should feel less like clicking away. All of it is presentation; the
engine, the saves and `drive:tm` are untouched, and with `Motion: off` the screen is as before.

- **AI turns replayed.** After End turn the board briefly shows the old owners, then steps through
  each AI faction: a banner (name, "took 2 · 1 attack repelled"), then each capture, repulse and
  annexation in order, the territory flipping colour with a pop, a red flash and shake when it was
  yours, and your losses floating off it. Derived from the new chronicle lines and the board before
  and after (`client/src/game/replay.ts`, stepped by `hooks/useBeats.ts`). About 0.3–0.8s per
  faction at full pace (long turns keep the six beats that matter most to you), 40% of that on
  quick. Any click or key skips it; the dispatch, a pending decision and the end screen wait until
  it finishes, and keys stay blocked exactly as before while a dispatch is due.
- **Battles.** Your attack pops the badge of a captured territory or shakes one that held, and
  floats the troops each side lost (green: theirs, red: yours).
- **Treasury and actions.** Gold, food, materials, influence and population count to their new
  figures; action pips drain and refill one at a time; the turn number pops when it changes.
- **Income and upkeep** float off the chips at turn end (gold, harvest, `−N upkeep`), and any
  spending (recruits, buildings, trades) floats its cost.
- **Toasts** rise in, modal scrims fade in, the hot-seat hand-over pops.
- Fixed in passing: the shared motion keyframes (`tm-pulse`, `tm-rise`) share names with this
  game's own, and being injected later they replaced them (the pulsing ring on a territory hit
  while away became a scale pulse about the map's origin). This game's are now `tm-hit-pulse` and
  `tm-modal-rise`.
