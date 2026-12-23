# The Tea Race — design

A digital clipper-trading race, after **Ocean Trader** (Clipper Games Ltd, 1988). Third game on the
portal, alongside Thrash Margin and Banco di Niccolò, sharing one deployment, one `users` table and
one JWT session.

- **Package:** `packages/tea-race/`
- **Path:** `/tea-race/`
- **DB discriminator:** `games.game = 'tea_race'`
- **Ruleset:** `classic` (the 1988 board). A second ruleset, `voyage`, is designed in §7 and
  deliberately not built.

---

## 1. What the original game is

Sourced in two passes, and the difference matters.

**Pass one (2026-08-02)** worked from published *descriptions* of the 1988 board — the skeleton
only. Everything the descriptions did not cover was authored from scratch and marked as such.

**Pass two (2026-08-05)** worked from a compiled rules manual the owner supplied, which is far more
detailed and showed that six things pass one had invented were in the real game, done differently.

**Treat that document as a strong hint, not as authority.** On re-reading it carries the marks of an
AI-generated compilation rather than a transcription of the printed rules: bracketed citation markers
(`[1, 2]`), the phrase "formatted for direct copy-pasting", and a sign-off offering to draft an
appendix. It is confident and specific, which is exactly how a confabulation reads.

It has already been caught out once, and the correction has now been *tested*. The document states
that a commodity card locks buying to one named port — "Alternate routing or selling to unauthorized
ports is illegal" — and the owner, who has actually played the game, remembers the opposite: the card
tells you where the good is available at that price, and you may buy it anywhere that stocks it.
**Where the owner's memory and that document disagree, the owner wins.**

**Resolved 2026-08-10.** Before changing a line, a ship was put at Bombay, loaded with opium and
sailed to Foochow to land it on a card reading "Calcutta → Foochow". It paid the full 4×, because
`doDeliver` has only ever matched the good and the destination. **The lock was never implemented and
the document's claim was never in force** — the card's own label was the only thing enforcing it, and
only on the player. The owner's recollection was correct twice over: about the board game, and about
this implementation. §6a phase 2 records the change that stopped the UI implying otherwise.

That is one confabulation confirmed, and it is the only mark in the table below with direct evidence
either way. The rest still stand on that document alone, so the pass-two FAITHFUL marks continue to be
held with less confidence than pass one's, and several may yet move back to AUTHORED — the way to
settle any of them is to ask the owner, not to re-read the file.

**One mark has effectively moved.** "Four times the purchase price" is now read as four times the
*card's reckoned* price, because §6a phase 2 gave each quay its own price and the two readings came
apart. With a single global price they are numerically identical, so nothing published is
contradicted; but the choice is ours and it is recorded in `sim/pricing.ts` rather than claimed as
faithful.

What the real rules give:

- 2–6 players, each starting with one clipper at **Liverpool** and a bankroll of **£500–£1,000**.
- A world map of shipping lanes marked by **movement nodes**, one node = one movement point.
- **Every ship has exactly three cargo slots.** A full fleet of three ships carries nine.
- **Five commodity cards face up at all times.** ~~Each locks one good to one source and one
  destination; selling to any other port is illegal.~~ **Disproved — see above.** A card names a good,
  a buyer and a price; load it wherever it is stocked.
- **Independent dice per ship** — movement points are not shared across a fleet.
- Exact rolls are not needed to dock, and **excess points are forfeited on arrival**.
- Ports have infinite capacity; ships never block one another.
- Payouts by arrival order: **4× the purchase price first, 2× second, nothing after.**
- **Speculation is legal** — buy goods no card calls for and hope one turns up. The source names the
  cost of guessing wrong the *speculation bottleneck*: spec cargo locks up a third to two thirds of
  a ship's capacity.
- **Dumping cargo returns exactly £0.** The whole purchase price is forfeit to the bank. There is no
  selling back.
- Up to **three ships** per player.
- **Ten shares**, paying no dividends, whose price **scales upward as the pool empties**,
  "preventing a wealthy player from buying a victory in a single turn".
- Holding 6+ shares lets you **declare**, which starts a **twelve-turn countdown**. The source calls
  this the **sabotage window**: "Opponents use this window to buy shares away from the leader."
- At the end of it the declarer must hold 6+ shares, **£750** and at least one ship. **If they fail
  they lose automatically**, and the player with the highest total asset value wins instead.

### What pass two corrected

| Rule | Pass one had | The source says |
|---|---|---|
| Cargo capacity | One lot per ship | **Three slots**, nine across a fleet |
| Dumping | Half price back at a port that wanted it | **£0, anywhere** |
| Share price | Flat £120 | **Scales as the pool empties** |
| A failed claim | Lapses; trading continues | **Declarer loses; highest assets wins** |
| The countdown | Leader's shares untouchable | **A sabotage window** — raid the leader |
| Starting capital | £250 | **£500–£1,000** (we use £600) |

The three-slot hull was the most consequential. Pass one's single-lot ship made every voyage a
there-and-back errand, which is precisely the "flat gameplay" the owner reported. Three slots turn a
voyage into a routing puzzle and give the speculation bottleneck something to bite on — and it only
bites because dumping now returns nothing.

---

## 2. Authored rulings

What follows is **not** in the source, even in the detailed manual, and is my own ruling. Each one
fills a real gap; several were forced by measurement rather than taste.

### 2.1 Forced buy-outs, and why they have to exist

**The rule.** When the bank has sold all ten shares, a captain may still buy one — from the captain
holding the **fewest**, at **double** price, and only if the buyer already holds at least as many
shares as the seller. During a countdown that last restriction lifts entirely, which *is* faithful:
the source's sabotage window explicitly lets opponents buy shares off the leader.

**Why any such rule is needed.** With bank purchases alone, ten shares among four captains can
settle as 3/3/2/2. Nobody reaches six, nobody can declare, and the game has no ending. The harness
produced exactly that: five games, none finished, every captain rich, all ten shares out, no
majority anywhere.

**Why the specific shape.** Two obvious versions fail, and both were tried and measured:

| Rule tried | What happened |
|---|---|
| Buy from the **largest** holder | A raids B to six, B raids A back to five, forever. One game declared and lapsed **32 times**. |
| Buy from the **smallest**, no restriction on the buyer | The next captain strips it straight back. **10,850** share transactions in one game — a forced sale moves money between players, so nothing is ever spent down. |

`buyer.shares >= seller.shares` is what makes it terminate. Take the sum of the squares of every
holding: moving a share from a captain with `s` to one with `b >= s` changes it by `2(b − s) + 2`,
always positive, and the sum is bounded above by 100. So only a bounded number of forced sales can
ever happen, and the holding always concentrates.

### 2.2 Selling a share back — the softlock escape

A captain may sell a share to the bank at half the current price band. This exists because the
harness found a real dead end: a captain who spends down to £10 cannot afford the cheapest lot on any
quay, so she has no way to earn and nothing to sell. One sat on a *winning* majority with £10 for
**370 rounds**. Half is deliberately a bad price.

### 2.3 Movement, in sail points rather than nodes

The board uses printed nodes at one point each. We use **sail points** — roughly nautical miles ÷
500 — which is the same idea at a different granularity, chosen so that real geography could drive
the chart. A 2d6 roll averages 7, the world is about seven turns across.

Faithful within that: independent dice per ship, no exact roll needed to dock, excess forfeited on
arrival, infinite port capacity.

**Authored:** a course may cross several legs in one plot, sailing past intermediate ports. And a
ship at sea may be re-ordered to either end of the leg she is on — carry on, or put about and lose
the ground she made. The source is silent on both; the second exists because forbidding any change
of course once set was simply annoying.

### 2.4 Money

| Constant | Value | Note |
|---|---|---|
| Starting cash | £600 | FAITHFUL — inside the source's £500–£1,000 |
| Share, from the bank | £90 rising £45 a step | FAITHFUL in shape; the numbers are ours |
| Share, forced buy-out | 2× the top band | Authored |
| Share sold back | half the band | Authored |
| A new clipper | £250 | Authored |
| Cargo | £20–£90 a lot | Authored |

Cargo prices are flat per good rather than varying by port. The payout is "four times **the purchase
price**", which is only unambiguous if that price is a property of the card rather than of where you
happened to buy.

### 2.5 The deck

A card is only dealt if source and destination are within **24 sail points**. Without a cap the deck
contains genuinely undeliverable runs — Hamburg timber to Yokohama is the width of the chart — which
would sit face-up and dead in one of only five slots. At 24 the median run is about two turns and
every good still appears; at 18, guano drops out of the game entirely.

The five face-up cards are kept distinct, so the same run never appears twice.

### 2.6 Everything in §5a

Weather, wind, storms, piracy, ransoms, insurance, guns and copper are **entirely authored**. The
source says nothing about any of them. They are all optional and off in the 1988 preset.

---

## 3. The world

26 real clipper ports, 19 goods, 49 sea legs. Ports carry real WGS84 coordinates; screen positions
are **derived** from them by `sim/geography.ts`, never authored — that is what keeps a port on its
own coastline without anyone placing it by hand.

Sail-point distances are roughly nautical miles ÷ 500, adjusted to play well. A 2d6 roll averages 7,
so the whole world is about seven turns across and the mean port-to-port hop is about three.

**There is deliberately no Suez route.** The 1869 canal is what killed the clippers; including it
would make the Cape routes pointless.

**The chart wraps east–west, because the ocean does.** Four legs cross the Pacific — San Francisco
to Yokohama and to Hong Kong, and both Cape Horn runs to Australia. Drawn as plain straight lines
between projected points, every one of them went the *long* way: San Francisco to Yokohama rendered
as 1164px straight across Europe and Asia instead of 436px across the Pacific. The routes were
always right in the graph, and a full circumnavigation was always possible; only the drawing was
wrong. `wrapDx` now takes every hop the short way and the whole chart is drawn three times side by
side, so a line leaving one edge is picked up by the copy beyond it, and panning east or west
continues forever instead of hitting a wall. **Any new leg spanning more than half the sheet is
handled automatically; nothing needs authoring per-leg.**

Two content bugs found by audit rather than by play, both worth remembering as a class:

- **Indigo was a dead-end good.** Its only sources (Bombay, Calcutta) sat further from its only
  sinks (the northern European ports) than the deck's distance cap, so no indigo card could ever be
  dealt. Fixed by adding nearer entrepôt demand at Singapore, Hong Kong and Alexandria — the same
  fix Niccolò needed for sugar. **Whenever a good is added, check it has a source and a sink within
  the cap.**
- **Liverpool sold nothing.** Every captain started there with an empty hold and no way to load,
  making turn one always "sail somewhere else". Manufactured **cloth** is the historical outbound
  cargo and fixes it.

---

## 4. Architecture

Mirrors `packages/niccolo` — the established pattern for an app on this portal.

```
src/sim/           pure, no React, no clock, no Math.random
  types.ts         every interface
  rules.ts         every tunable number, each marked FAITHFUL or AUTHORED
  rng.ts           seeded mulberry32 against GameState.rngSeed
  content.ts       loads content/*.json; Dijkstra planRoute; distance matrix
  geography.ts     plate carrée projection; ports and coastlines share one project()
  movement.ts      spending sail points along a course
  contracts.ts     deck, draw, replenish, payout ladder
  state.ts         createInitialState — the only place a game is born
  actions.ts       processAction, the single reducer
  ai.ts            computer captains (nextAiAction)
src/content/       ports, goods, legs, worldChart (all data, no logic)
scripts/
  build_chart.py   regenerates worldChart.json from Natural Earth
  drive.ts         headless rules harness
api/               self-contained db/auth/cors + game endpoints
```

Two conventions the whole codebase leans on:

1. **An illegal action returns the same object it was given** — reference equality, not a copy. The
   AI loop uses that to detect a rejected move and stop rather than spin; the hooks use it to skip a
   pointless save.
2. **Nothing in `sim/` reads a clock or calls `Math.random`.** Dice come from `rng.ts` against the
   persisted seed, timestamps are passed in at creation. A game therefore replays byte-identically
   from its seed, which is what makes the harness a test rather than a smoke check.

### Turn flow

`roll` → `act` → (`handover`) → next seat. `END_TURN` automatically plays every consecutive computer
captain and stops at the next human. An all-AI table drives turns explicitly via the exported
`runAiTurn`, because the auto-run only fires when there is a human waiting.

### The AI

Reduced fidelity, the same modelling level as Niccolò's AI houses: it plays the real rules through
the real reducer but reasons with one greedy score, profit per turn. Three temperaments — `racer`,
`speculator`, `financier` — differ only in cash reserves, willingness to load on spec, and patience
with an unwanted lot.

One piece of it earns its keep: **contest awareness**. Before starting a run, a captain counts rival
ships already carrying that good and closer to the destination. Only two ships are ever paid, so a
run with two rivals ahead is worth nothing. Before this check, computer captains **dumped cargo more
often than they landed it** — 185 sell-offs against 132 deliveries in one game.

---

## 4a. Accounts — no guest path, and why the two checks are different

**A signed-in account is required to play, on every game on the portal. There is no guest route and
none is to be added back.** One existed and was deliberately removed. If a future session finds the
gate inconvenient — for local development, for a screenshot, for a test — the answer is never to
weaken it. See `CLAUDE.md` at the repo root, which carries the same invariant for all four games.

The important part is that there are *two* checks and only one of them is a security boundary:

| | Where | What it is |
|---|---|---|
| The lobby check | `src/pages/Lobby.tsx`, `if (!user)` | **Presentational.** Reads `tm_user` from localStorage via `lib/portalAuth.ts` and decides what to render. Anyone can satisfy it from the browser console; it protects nothing by itself. It stays because it is what stops the app inviting somebody to start a game they cannot save. |
| The API check | `api/_lib/auth.ts`, `getUser(req)` | **The real boundary.** Requires `Authorization: Bearer <jwt>` and verifies it against `JWT_SECRET`. The game endpoint calls it and returns 401 otherwise. This is what protects the data. |

Confusing the two is the failure mode to guard against — the lobby check *looks* like
authentication and is not, so hardening it would be wasted work and relaxing it would look harmless.

**Checking the UI locally.** Satisfy the presentational check from the console rather than touching
either check:

```js
localStorage.setItem('tm_user', JSON.stringify({ userId: 'local-dev', username: 'local-dev' }))
```

That renders the lobby and grants no server access — cloud saves correctly 401, and local saves are
the only ones that work, which is exactly the honest local-dev state.

---

## 5. Verification

`npm run drive:tea` — around 300,000 assertions in a couple of seconds.

Focused rule checks drive `processAction` directly (payout ladder including a rejected third
delivery, cargo and port rules, sailing distance floors, the fleet and share caps, buy-out legality
in both directions, the declaration clock and all three victory conditions). Then twenty full AI
games run end to end, asserting on every turn that five cards are face up and distinct, that ten
shares exist, that no captain exceeds three ships or goes overdrawn, and that every ship is either
in port or at sea but never both. Finally one game is replayed from its seed and compared
byte-for-byte, which is what would catch a stray `Math.random`.

**Deliveries are audited from the log, not by diffing state.** Filling a card for the second time
and dealing its replacement happen inside a single action, so no observer watching state between
actions can ever catch a card holding two fills. `LogEntry.data` carries the structured numbers for
exactly this reason.

**A wide seed set is not optional.** Every pathology in this game's history showed up in some seeds
and not others, and a five-seed run twice reported a bug fixed while it was still there.

Current pacing across twenty seeds with hazards on: every game finishes, median **87 rounds**,
range 34–149. Three cargo slots roughly doubled throughput and brought this down from 155.

---

## 5a. Weather, wind and piracy

Optional, per game, both defaulting on. A save with no `hazards` field reads as off, so anything
made before they existed still plays the pure 1988 rules.

**This moved the game toward its source, not past it.** Before it, every captain raced round the
world in the same direction, because raw distance was the only thing telling one route from another.
That is a circuit, not clipper sailing.

### The wind is derived, not authored

`sim/weather.ts` computes wind from the same real lon/lat the chart is built on — six bands from the
leg's mid-latitude and the direction it is sailed. Two properties carry the whole feature:

- **It is directional.** `windFor(a, b, s)` and `windFor(b, a, s)` are different questions. In every
  band with a fair side, the reverse is strictly worse.
- **The monsoon reverses**, which is why seasons exist at all. Seasons are a pure function of the
  round — derived, never stored, nothing to migrate.

**Every directional band must net to zero over both directions.** The wind's job is to redistribute
speed, not remove it; a net-negative field just makes the whole fleet slower and stretches the game.
The first pass came out at −0.41 points distance-weighted, a 5.8% fleet-wide slowdown, because the
horse latitudes and doldrums were −2 in *both* directions while nothing was +2 in both. Those two
genuinely have no fair side and keep a −1, giving a residual −0.25. **Check this with the mean
modifier, not by eye** — the harness asserts it per band.

Four seasons must behave four ways. A first pass had the monsoon flip at the half-year and the
Forties strengthen for the other half, which made spring identical to summer — two seasons wearing
four names. The monsoon now has two settled phases and two turning ones, and the Forties peak in
northern *summer* (southern winter), six months from the northern westerlies' own peak.

### Route choice is the point

Directional wind is worthless if the game still tells everyone to sail the same way. `planRoute`
gained a pluggable edge cost; `planFastestRoute` costs edges by expected turns in a season. The raw
distance matrix stays for things that should be stable facts about geography — the contract deck's
cap and the port table's "how far".

Measured: **154 of 650 port pairs change route with the season, 290 differ from the shortest path,
and all 650 have a different way home than way out.** Liverpool to Foochow switches from the Cape
and India in spring to running the easting down through Melbourne in autumn — the real clipper
strategy, falling out of the latitudes rather than authored.

`SAIL_TO` carries an optional `via`, so a player choosing the longer fair-wind route actually sails
it instead of being quietly re-planned onto the shortest.

### Storms cost time, pirates cost money

Kept strictly distinct so the two never blur into one tax. A storm forfeits the rest of the turn and
sets the ship back, never past her leg's start, and never touches ship or cargo. Piracy lives on
`SeaLeg.piracy` — **authored**, unlike the wind, because the Malacca Strait was dangerous for
reasons no formula over latitude would find. Measured at 93% ransoms to 7% seizures: taking the
cargo off a captain who was winning is the harshest thing this game can do, so it is the rare case.

### Three mitigations, each covering a different failure

**Guns** halve encounters and talk most seizures down to a ransom. **Copper** cuts storm setback and
adds a point of speed always. **Insurance** is a standing open policy — set once, premium taken at
cast-off, priced from the route's real risk — and covers goods taken and ransoms paid, **never lost
time**. Routing and timing fall out of the above for free.

### What the harness caught here

| Symptom | Cause |
|---|---|
| Median game 114 → 179 rounds | The net-negative wind field, not the hazard rates. Halving the rates barely moved it. |
| A game of 20 never finishing | A captain held a majority for **1,170 consecutive turns** and was cash-ready on none of them, because every time she reached £370 she bought a *seventh* share. Shares past a majority are worthless and the AI no longer buys them. |
| Zero fittings and zero policies in 1,085 rounds | The AI ordered every docked ship to sea before it ever considered fitting her out. Fit-out now happens before sailing. |
| 800 policy toggles of log noise | The AI opened and closed policies as holds filled and emptied. A policy is never closed now. |

## 6. Things deliberately not built

Crew and captain skills, ship speed classes beyond copper, weather forecasting as a purchasable
information layer, networked multiplayer, and Voyage mode below.

**Requested and not yet built:** optional *multiple stocks* — several shipping companies whose share
prices move with the trade flowing through their regions, so shares become a market to read rather
than a counter to fill. Designed in conversation, not started.

---

## 6a. Roadmap — three phases

Agreed with the owner 2026-08-05, ordered so each phase ships on its own and the risk climbs as it
goes. Phase 1 changes no rules at all; phase 2 changes the core economy; phase 3 adds systems.

### Phase 1 — make what already happens visible ✅

The owner's report was "pirates don't seem to do anything". They do: measured over 1,394 rounds,
268 storms, 70 ransoms and 8 seizures — roughly a storm every five rounds. But every one of them
produces only a line in a scrolling log, and if it fired on a computer captain's turn nobody ever
sees it. **This is a presentation failure, not a rules one**, which is why it comes first and why it
is cheap.

**Shipped 2026-08-10.** All three parts are in, and the ruleset is untouched: a game with the
`events` toggle off plays exactly as it did before, byte-identically, which the harness asserts.

- **The event card** (`components/EventCards.tsx`) — the universal reporting surface. Driven off
  `state.log` rather than a parallel event channel, because everything notable already writes one
  entry with structured `data`, so there is nothing to keep in step. Seen-ness is tracked by
  `LogEntry.seq`, never by index, and everything present at mount counts as seen so a reload does
  not dump the backlog.
- **The event deck** (`sim/events.ts`) — five kinds: a **strike** shutting a port to all trade, an
  **embargo** stopping a good being loaded anywhere, a **glut** paying ×0.55, a **shortage** paying
  ×1.5, and an **Admiralty bounty** paying +£45 a unit. Drawn at the top of a round, at most two at
  once, never the same kind twice running.
- **The news banner** (`components/NewsBanner.tsx`) — what is in force right now, with rounds
  remaining. The cards are the notification; the banner is the state.

Three properties hold the deck together, and each was a bug first:

- **Everything expires**, and expiry runs unconditionally. New draws stop once a declaration is
  live — a strike on the declarer's home port mid-countdown would settle the game by dice — but the
  first version gated the whole round-turn on the declaration and quietly froze the deck, so
  anything in force when somebody declared stayed in force forever.
- **The AI prices the news with the same call the reducer uses** (`landedValue`), so a glut deters it
  and a bounty tempts it. Left news-blind it kept sailing to shut ports: median game 106 rounds
  against 87. Taught to read it, 88 — with the deck on.
- **Nothing repeats.** "No two of a kind at once" was not enough: four shortages in a row, each
  retiring as the next was dealt, read as a stuck deck. The deck now remembers its last two draws.

Pacing with everything on, 20 seeds: **min 35, median 88, max 151** — the same as before the deck
existed, so the variety is free.

### Phase 2 — make trading dynamic ✅

The rules change the owner cares most about, and the one that makes the map matter.

- ✅ **A card no longer locks its source** (2026-08-10). It names a good, a buyer and a price; load it
  at any port that stocks it.

  The finding that reframed this: **the source lock never existed in the rules.** `doDeliver` has
  always matched only the good and the destination, so opium bought at Bombay filled a
  "Calcutta → Foochow" card for the full 4× and always would have. The card's own label was the only
  lock. The owner's recollection of the board game was right and the implementation was already
  right — the UI was lying about it. Verified before changing anything, by loading off-source in the
  harness and watching it pay.

  So this was a presentation-and-model change, not a rules change. `Contract` lost its `source`
  field; card keys went from `good|source|destination` to `good|destination` (three-part keys from
  older saves still parse, with the middle field dropped, so an existing game keeps its draw pile);
  the deck's distance cap became a *reachability* test — some seller within
  `CONTRACT_MAX_DISTANCE` of the buyer — rather than a property of one named pair. Cards now read
  "Coffee, wanted at London, load at Rio de Janeiro, Zanzibar, Batavia", nearest seller picked out.

  The AI had to change most: it now costs the whole out-and-back for *every* port stocking the good
  and keeps the best, which is the work it previously got for free by being told where to load.
  Pacing improved as a result — 20 seeds went from min 35 / median 88 / max 151 to
  **min 49 / median 73 / max 123**, faster and much tighter, because nobody treks past a nearer
  supplier any more.
- ✅ **Prices vary by port** (2026-08-10). Each quay has its own price for each good it stocks, so the
  port table is a price sheet rather than a reference card.

  Nothing is hand-authored: `sim/pricing.ts` derives every figure from the content, from two forces.
  **Volume** — a port shipping many goods is a place trade passes through and prices below the
  reckoning, so Singapore is cheap because everything comes past it. **Local conditions** — a fixed
  per-quay idiosyncrasy, so two entrepôts of equal size are still worth choosing between. The band is
  0.78–1.22 of the card's price; observed across the actual content, 0.83–1.17. Deterministic and
  game-independent, because two players reading the same port table must agree on what a lot costs.

  **The trap, and it inverts the whole game if missed:** a delivery used to pay `lot.paid × 4`. Leave
  that alone once quays disagree on price and the cheapest port earns the *least*, making "always buy
  at the dearest quay" correct. Payout is therefore reckoned on the **card's** stated price per unit,
  and what you pay at the quay is the margin. The harness asserts the direction explicitly — buying at
  the cheapest seller must net strictly more than the dearest, by exactly the price difference — so
  this cannot silently regress. See the note in §1 on how this re-reads "four times the purchase
  price".

  The AI shops on it: it costs every seller's price against the card's reckoning, and its speculative
  load now ranks on *underpricing* rather than on the dearest lot it can afford, which was exactly
  backwards once prices stopped agreeing.
- ✅ **Re-audited §1's FAITHFUL marks** (2026-08-10) — see §1. The source-lock claim is now disproved by
  test rather than merely doubted; the remaining pass-two marks still rest on that one document and are
  flagged as such.

### Phase 3 — add depth

- **Named ship classes** — a fast clipper with two slots, a slow barque with four, an armed Indiaman
  with three. Fleet composition becomes strategy, and it slots into the copper and guns economy that
  already exists.
- **Port agents** — a cheap standing investment: early word of new cards, or cheaper loading. Gives
  money a use besides shares and makes where you trade matter over time.
- **Multiple stocks** — several shipping companies whose prices move with the trade flowing through
  their regions, so shares become a market to read rather than a counter to fill.
- ✅ **Seamanship** (2026-10-24): the Great Tea Race, cracking on, encounters at sea. See session 12.

## 7. Voyage mode — free play built, full simulation still not

The classic ruleset is a dice-and-cards board game. Voyage mode would be the same world run as a
continuous simulation, in the manner of Banco di Niccolò.

**Free play shipped 2026-08-22** (`sim/voyage.ts`, `rules: 'voyage'`). The full continuous
simulation below is still *not* built, and the distinction matters:

| §7 pillar | status |
|---|---|
| Cards replaced by a live market | ✅ built — no deck is dealt; you trade the spread between ports |
| Prices that drift and respond to trade | ✅ built — every purchase lifts a port's price, every landing depresses it, easing back over following rounds |
| Standing costs | ✅ already existed — wages, loans, insurance |
| The race becomes implicit | ✅ built — no first-home multiplier; a rival landing ahead of you moves the price against you |
| Victory by reckoning, not majority | ✅ built — 120 rounds, largest fortune on `assetValue` |
| **Weeks instead of dice** | ❌ **not built** — movement is still 2d6 |
| **Courier-latency news** | ❌ **not built** — prices are known exactly, everywhere |
| **A rewritten AI** | ⚠️ partly — `voyageAction` is a spread-trader, not a market model |

Movement was deliberately left on the dice. Changing it would invalidate every pacing measurement in
this document and every weather figure in §5a, for a mode that already plays as a different game
without it.

**The finding that mattered most.** Free play did not work at all until producing ports were made
cheap and consuming ports dear. `priceAt` prices every port within ±22% of the reckoning whether it
grows a good or craves it, so buying and selling were the same number give or take noise: computer
captains sailed twenty times per trade hunting a spread that was not there and finished a 120-round
season *poorer* than they started — median £258 against £600 of starting capital. With the structural
spread, £927; with the AI also filling its hold rather than carrying one lot, £1,849. **Supply cheap
and demand dear is not a balance knob, it is what trade is**, and its absence is invisible until you
measure the outcome rather than the mechanism.

What would change:

- **Time.** Weeks instead of turns; `movement.ts` spends a fixed weekly distance modified by
  season, latitude and rig, instead of 2d6. The trade winds and the monsoon become real: the eastward
  run through the Roaring Forties is fast and dangerous, the westward run is not.
- **Prices.** Cards go away. Each port keeps a live price per good that drifts, responds to what is
  actually landed there, and is only known as accurately as your last report from it — Niccolò's
  courier-latency news model applies directly. `contracts.ts` becomes a market rather than a deck.
- **The race becomes implicit.** Nobody is "first home" for a fixed multiplier; you simply get a
  worse price because a rival landed 400 chests of tea last week. This is the single biggest change
  and the reason the two modes cannot share a scoring path.
- **Standing costs.** Crew wages, victualling, refits, insurance per voyage. Cash stops being a
  score and starts being a constraint.
- **Victory.** The share majority stops making sense without a fixed-length game. Most likely a
  season structure with an end-of-season reckoning.

What could be reused unchanged: the ports, goods and legs data; the projection and chart; the whole
UI shell; `state.ts`'s creation path; the save and API layer.

What could not: `contracts.ts` entirely, most of `actions.ts`, and all of `ai.ts` — a greedy
profit-per-turn score against five known cards has nothing to say about a drifting market.

---

## 8. Build log

### Round 15 (2026-12-21) — the round-30 share leader's ties go to the captain worth more (harness only)

The harness's "round-30 share leader" once broke ties on `assetValue(s, b.id)`: a captain's id where
the captain belongs, which read NaN and so left every tie in seat order (session 25 found it and made
seat order explicit, pending the owner's decision). By the owner's decision the tie now goes to real
worth, `assetValue(s, b)`, sorted on a copy of the captains, so the state is untouched. A measurement
change in the harness's own statistic, not a rule change: the whole `drive.ts` output before and after
differs in one line, "round-30 share leader went on to win" from 8/20 (40%) to 10/20 (50%). No other
place in `drive.ts` passes an id where a captain belongs: it typechecks clean under `--strict`, which
would refuse one, and the four per-preset ladders' own round-30 leaders already break ties on cash.

### Round 13 (2026-12-21) — the chart's generated tables are checked for staleness

Two tables are generated from the chart and checked in, so the first render reads them instead of
searching the coast. **After moving a port (its `nudge` or `lon`/`lat` in `ports.json`) or changing
the coast (`worldChart.json`), rerun both builders**, then `drive.ts`:

    npx tsx scripts/build_seaward.ts               # src/content/seaward.json (seawardSideOf)
    npx tsx src/components/map/buildBerthFans.ts   # src/components/map/berthFans.json (searchSeaward)

`npx tsx scripts/build_seaward.ts --check` writes nothing and exits 1 if its table is stale. A lane
whose ends moved may also need its turning points in `src/content/legPaths.json` (hand-authored;
section "lane geometry" says which). Until then nothing breaks visibly, which is the reason for the
check: a stale `berthFans.json` entry is ignored for a moved port (`seawardOf` falls back to the open
water off the quay), and a stale `seaward.json` bearing points the fans, roads and pennants at the
old coast. Section "generated tables" in `drive.ts` (also run by `--lanes`) rebuilds both and compares
them byte for byte with the checked-in files, failing with the builder to run and the ports that
differ. `seaward.json` comes from `seawardFile()`, now exported by `build_seaward.ts` (which writes
only when run as the script). `berthFans.json` comes from running `buildBerthFans.ts` itself with
`writeFileSync` caught, so whatever that builder writes today is what the file must hold and a rebuild
by the chart's owner passes untouched; `map/labels.ts` imports nothing from the DOM at load (its text
measuring falls back where there is no `document`). It also checks that `berthFans.json` names every
port. Cost about 0.4s, nearly all of it the 26 coast searches (`searchSeaward` under Node). Rules
unchanged: the full `drive.ts` output before and after differs only in the new section's line and
the check count (494,231 to 494,235).

### Round 12 (2026-12-21) — ports on their coast, and seaward sides worked out ahead (display only)

**Ports moved onto the water's edge.** Three drawn points sat behind the simplified coast, so the
ships at their quays, roads and wharves stood on land. Only the legibility `nudge` in `ports.json`
changed (chart units, after projection); `lon`/`lat` are untouched because the wind reads them
(`weather.ts`), and nothing else under `src/sim` reads a port's position (distances are in
`legs.json`). Alexandria (932.9, 278.2) to (931.9, 276.2), nudge [-1, -2]: off the tip of the
coastal strip it sat on, onto the open water of its harbour. Calcutta (1192.9, 336.8), 6.4 units
inland up the Hooghly, to (1192.9, 344.8), nudge [0, 8]: the head of the Bay, its river mouth.
New Orleans (399.6, 286.4), 4.0 inland, to (404.6, 289.4), nudge [5, 3]: towards the Mississippi's
mouth. Every drawn port now lies at most 2.5 units inside the coast (Yokohama). No lane waypoint
needed moving; the lane check's quay margin tightened from 14 to 6 units (at 4, Liverpool and
Batavia's lanes graze their own coast), worst depth beyond the quays still 0.0. London and Hamburg
were left: their water (the Thames, the Elbe) is narrower than a berth on this chart wherever their
points could go without moving the names into Liverpool's.

**Seaward sides, precomputed.** `sim/geography.ts` adds a land raster (`landAt`, one cell per chart
unit, scanline-filled from `LAND_RINGS`), `openWaterAlong(point, bearing)`, `seawardSideOf(point)`,
and per port `seawardBearing(port)` (degrees, 0 east, clockwise on the chart, so the unit vector is
`(cos, sin)` with y down, the convention of map/labels.ts's search) and `seawardReach(port)` (open
water along it, at most `SEAWARD_MAX` = 100 units). Of 72 bearings, each is marched out along a
corridor 8 units either side until it meets land; the score is the least reach within 15 degrees
either side, ties to the middle of the open arc. Raster and search cost about 40ms cold, so the
answers are checked in as `src/content/seaward.json` (`npx tsx scripts/build_seaward.ts`) and the
two exports are a lookup (all 26 in about 6 microseconds). Section "seaward sides" in `drive.ts`
(also run by `--lanes`): the file matches the function for exactly the ports there are, the raster
agrees with the rings away from the coast, every drawn port is at most 3 units inland, every port
has at least 40 units of open water but the three named narrow ones (London 8, Hamburg 9, Batavia
27, each checked still narrow), the seaward point and the berth fan along each bearing (12 units a
berth from 14 out, 3 aside) stand at sea by the rings, and no other sim file reads any of it. Rules
unchanged: the full `drive.ts` output before and after differs only in the lane line's narrowest
water (the tighter margin), the new section's line and the check count.

### Round 11 (2026-12-21) — lanes that stay at sea (display only)

The owner: "fix the ships on land". Every lane was a straight line between two ports, so 33 of the
49 legs crossed land on the chart (Lisbon to Cape Town ran 70 chart units deep over Africa; the
Gulf ports to Rio over Brazil), and so did every ship drawn along them.

**Display only, by construction.** `src/content/legPaths.json` gives 39 legs a few turning points
in `[lon, lat]` (round Ireland, Scotland and Skagen; through Gibraltar and the Mediterranean, the
Malacca, Sunda, Torres and Bass Straits; round the Cape, the Horn, Sri Lanka and Madagascar's north
tip; the other ten were already clear and stay straight). `sim/geography.ts` exports
`legPath(from, to)`: the full path in chart units, both ports included at their drawn (nudged)
points, projected by the same `project()` as land and ports, reversed for the other direction and
unwrapped step by step exactly as `unwrapRun` does a course, so the Pacific legs still cross the
date line onto the repeated copy. `pointOnLeg(from, to, fraction)` returns `{ x, y, heading }`
that fraction of the way along the drawn length (heading in the ship marks' convention), and
`polylineLength` and `LAND_RINGS` (the chart's rings in chart units) go with them. Nothing that
decides anything reads the new file: distances, wind, storms, piracy and both route planners read
`legs.json` through `content.ts` as before. A ship's progress on a leg is still the rule's
`legRemaining / legDistance`; only where that fraction is drawn has changed.

**How it is checked.** `drive.ts` section "lane geometry" (`npx tsx scripts/drive.ts --lanes` alone):
every key is a real leg in `legs.json`'s direction with 1 to 14 points; each path starts and ends on
its ports, is the same line reversed the other way, takes every step the short way round, and turns
less than 120 degrees at any point; `pointOnLeg` hits both ports at 0 and 1, lies on the line and
gives the same spot from either end; and every lane, sampled every 2 chart units against the land
rings the chart draws, has **no point on land** beyond 14 units of either port (ports sit on, or
after their legibility nudge just inside, the simplified coast, so the lane must be allowed to leave
the quay). It reports the worst depth onto land (0.0), the narrowest water (0.8 units, the Strait of
Gibraltar, which is that narrow at this simplification) and what straight lines would have done. A
source scan fails if any other file in `src/sim` reads the lanes. Rules unchanged: the full
`drive.ts` output before and after is identical but for the new section's line and the check count.

### Session 26 (2026-12-21) — log entries carry a port

The alert feed found the port a log line was about by searching its text for port names
(`hud/geo.ts`, `portInText`). Now every line about a place says so: `LogEntry.port?: PortId`, a
top-level optional field, written by `log()` in `actions.ts` from a new last argument.

**Why top-level, not `data.port`.** `data` is an untyped bag of figures (`Record<string, string |
number>`) that several lines already fill with a `port` of their own (agents, upgrades, warehouse
moves, berths, events); a typed field cannot collide with any of them, needs no `data` object on the
many lines that had none (`"port":"x"` rather than `"data":{"port":"x"}`), and is written only when
there is a port, so a line about no place keeps exactly the shape it had. The existing `data.port`
keys are left as they were.

**Which port.** Arrivals, the roads, berths and bids: the quay. Departures: the port she clears
(the insurance endorsed or lapsed at cast-off likewise). Loading, landing, quayside sales,
deliveries, warehouse moves, fittings, the letter of marque, repairs, buying (home) and selling a
ship: the quay. Contracts posted: the new card's destination; withdrawn: the withdrawn card's (the
first port that line names). At sea (wind, storms, pirates, encounters offered and answered, escorts, raids,
indemnities, cracking on, jettisoning): the port at the end of the leg she is on, which is the port
an encounter is met "off"; the sailing lines that name her destination ("still to run to",
"re-ordered") carry that. The tea race, opened, closed and placed: London. Events: the event's
port, when it has one (strikes, bounties), on the opening and the ending line. Letters: the
dispatches' port, the shipwright's quay, the wagered card's destination; wagers opened and won: the
card's destination; the merchant prince's bonus: the landing. The game's opening line: home. No
port on the wind roll, wages, loans, the composition, shares, the exchange, the declaration,
victory, eras, charters (regional), renown, levels, skills, shore leave, the patron, a void wager
or a policy opened or closed.

**The reader.** `portOfLog(entry)` in `sim/logPort.ts`: the field when it names a known port,
otherwise (an entry without the field) the first port its text names, longest names first, exactly
as the feed read it. That fallback is right for both kinds of entry without the field: an old
save's line recovers the old behaviour, and a new line without a port names none (asserted), so it
reads as no place. Old saves load untouched (the field is optional; nothing migrates).

**Harness** (`testLogPorts`, `--log-ports` alone): 20 whole computer games on each of the four
presets, every line audited as it is written: a port is a real port and, when the text names any
port, one of those; a line without one names none; every line of the always-placed kinds (arrive,
sail, buy, deliver, missed, storm, piracy, escort, raid, warehouse, fitting, repair, encounter,
crackOn, contract, agent, teaRace, ship) carries one and the placeless kinds (roll, wages, stock,
share, declare, lapse, victory, era, charter, renown) never do; insurance, events, letters, wagers
and career lines by their own rule; the reader agrees with the field. Plus the reader by hand, an old
save loading and reading by name, and a refused action still returning the same object.

**Unchanged:** the text of every line, every rule, dice and decision (the AI never reads the log);
every harness summary line except two save-size figures: port upgrades (merchant) largest save
72,191 -> 77,561 bytes (+5,370), port upgrades (full) 80,003 -> 85,478 (+5,475). New: the Log ports
line, and 492,525 -> 492,551 checks (25 in the new section, 1 purity scan of `logPort.ts`). The
largest save in any of the 80 games is 86,170 bytes (the full race), of which 5,554 are ports: 16%
of the portal's 512 KB. The log is capped at 400 lines, so the cost is bounded at roughly 6 KB.

### Session 25 (2026-12-21) — the broke captain's exit: a composition with her creditors

Session 24 left one gap open: a captain with one ship, no shares, no cash, no credit and wage
arrears has no move that raises a penny. She cannot buy a lot, so cannot earn, so falls further behind
every round; she cannot sell her last hull and has no share to sell back. It no longer stops a game
ending (the others play on), but a human in that seat sits with nothing to do until someone else wins.

**How often.** Measured over 150 seeds (`cp-ladder-N`) per preset and difficulty, counting captains
sitting in that exact state at each turn of the round: the merchant's game 155 captain-rounds in 5
games at steady, **4,186 in 92 of 150 games at gentle** (the handicapped captains go broke readily),
39 at hard; the full race 0, 228 in 10 games, 4. The trap was real and, at gentle, common.

**The choice: a composition.** Three exits were weighed against session 13's reasoning, which gave
every other position a way out (sell a share back, sell a hull) and refused bankruptcy outright:

- *Let the distress sale fire with a laden ship at sea.* That condition is the computer's (the
  human may sell a docked hull at any time), and it helps only a captain with two hulls. The stuck
  captain has one. It would not close the gap.
- *Retire from the table, shares returned to the bank.* An ending, not an exit: the human in a solo
  game simply loses, and session 13 ruled out eliminating a captain ("there is no bankruptcy in this
  game and inventing one would need a whole resolution path").
- *A composition with her creditors* (chosen). What a Victorian trader in that hole actually did:
  rather than break him up for a few shillings, his creditors accepted terms and let him go on
  trading. She stays at the table, on the same rules as everyone else, and has something to do.

**The rule** (`sim/composition.ts`, `COMPOUND`). Everything she owes, the crew's arrears, the bank's
loan and any patron's advance, is written off against her hull; the bank takes a mortgage on the hull
for her yard value (`shipSalePrice`: £125 for a clipper) and advances that sum in cash. She ends owing
exactly the mortgage (as `debt`), holding exactly the mortgage, with the same ship and nothing else:
her worth rises by exactly what was written off, nobody else's moves, and the cash created is the
mortgage alone, exactly as a loan creates it. It is offered only when nothing else can raise money,
and every refusal names the move she still has (`compoundRefusal`):

| Refusal | Why |
|---|---|
| Only with crew wages or loans in play | they make the trap; the 1988 board never sees the rule |
| Free play has no composition | the season closes on a fixed round anyway |
| Only on your turn, once the dice are thrown | the act phase, like a loan |
| You owe your crew nothing | there is nothing to compound |
| You still have £N in hand, enough for a lot | below `CHEAPEST_LOT` only |
| Sell a share back to the bank first | session 2.2's exit comes first |
| Sell a hull to the yard first: you have more than one | session 13's exit comes first |
| You have no hull to compound against | never happens in play (ships are never lost) |
| Land, sell or jettison the cargo aboard first | cargo is money |
| Take on the lots in your warehouse first | port upgrades |
| Sell your holdings on the exchange first | the exchange |
| Borrow against your ship first | loans: the one step a going concern can always raise |
| Your creditors compounded with you in round N; they will not again before round M | once a year |

Once a year (`COMPOSITION_ROUNDS` 24, the span the tea race comes round in) is the price of the mercy:
a captain thrown back into the hole by one bad season gets a second chance, and nobody can live on
her creditors' patience. Writing off is bounded by what she could borrow on one hull and no shares
(one £250 step) plus arrears, and she has no shares, so it is never a road to winning: in the
ladders a compounding captain went on to win 5 of 168 compositions' games at gentle, none elsewhere.

With loans out of play (a custom table with wages only) the mortgage is still `debt`: it carries no
interest, counts against her worth, and may be repaid (`REPAY_LOAN` accepts it from a captain who has
compounded, `Captain.compoundedRound`; the computer repays it as it repays a loan).

**Faithful rulesets.** No toggle: the rule lives inside the wages and loans rules' own logic, as the
ship sale does, and both are off in the 1988 board and the high seas, so neither game can see it.
Their summary lines are byte-identical, and so is the AI games table (the board).

**The computer** compounds exactly when `compoundRefusal` is null (step 4c of `nextAiAction`, after
the share and hull sales): by construction the only move that raises money. A by-hand check: the stuck
computer compounds; with a share it sells the share; with credit left it does not compound.

**The screen's side** (for the screen agent, not built here): a "Compound with your creditors" button
in the counting house's money section, shown whenever wages or loans are in play, disabled with
`compoundRefusal(state, me.id)` as its visible reason; its confirmation shows `compositionTerms`
(`written`, by creditor: `arrears`, `debt`, `patron`; and `mortgage`). Dispatch `{ type: 'COMPOUND' }`.
The log line (kind `wages`, data `{ composition: 1, shipId, arrears, debt, patron, written, mortgage }`):
"Capt. Hale's creditors accept a composition: £490 owed (£40 to the crew, £250 to the bank, £200 to a
patron) is written off against Ariel, and the bank takes a mortgage on her for £125, advanced to
trade with." With loans off, the counting house should show `debt` and the Repay button for a captain
with `compoundedRound` set.

**Harness.** New section `testComposition` (`--composition` alone, about 4 seconds; 46 checks): the
legal case and fourteen refusals on deep-frozen states, each refusal returning the same object with a
reason; the money (cash in play rises by the mortgage alone, her worth by exactly what was written
off, no other captain and no share touched, no loan on top); the wages-only case and its repayment;
the computer's three cases; then 40 whole games (merchant and full, the harness's seeds at the three
levels): 10 compositions by 8 captains, every game to a winner, a game with a composition replaying
byte-identically, a JSON round trip across the composition playing on identically, and the readers
and the AI on a frozen state. `npx tsx scripts/drive.ts --composition-ladder [seeds]` is the ladder
below. The purity scan of `src/sim/` picks up the new file (one check). The count goes from 492,478
to 492,525.

**Summary lines that moved, and why.** Only the merchant's game's two lines, because only those 20
games contain compositions (the full race's harness games have none, and the board and high seas
cannot): contested quays (merchant) 25,906 states, 62 arrivals in the roads, 36 berthings, 22 bids,
now 26,906, 58, 28, 13; port upgrades (merchant) 27,197 states, now 28,197, every other count and the
largest save identical. The two lines play the same twenty games, so they move by the same states
(six of the twenty games change course; that both sum to exactly 1,000 is a coincidence, checked per
game). New line: "Composition (merchant and full, three levels): 40 whole games, 10 compositions by
8 captains, 40 to a winner". Every other line is byte-identical. `testNoStalls` passes, and the full
sweep (`--sweep 150`) still reaches a winner in 624 of 624 games per preset (longest: board 140,
merchant 223, high seas 159, full 245).

**Ladders** (150 seeds per row, `cp-ladder-N`, before / after; the rows with no composition are
identical game for game):

| | rounds mean / median / p90 | round-30 leader won | wins by seat p1 / p2 / p3 / p4 | compositions | stuck captain-rounds |
|---|---|---|---|---|---|
| merchant, steady | 81.1 / 86 / 117 → 81.0 / 86 / 117 | 60 → 59 of 140 | 56 28 28 38 → 55 29 29 37 | 6 in 5 games | 155 → 18 |
| merchant, gentle | 61.3 / 60 / 105 → 62.5 / 54 / 116 | 78 → 80 of 131 | 50 43 32 25 → 52 41 28 29 | 168 in 92 games | 4,186 → 238 |
| merchant, hard | 89.3 / 89 / 121 → same | 49 of 147 → same | 69 22 27 32 → same | 3 in 2 games | 39 → 10 |
| full, steady | 76.7 / 75 / 116 → same | 57 of 145 → same | 74 17 24 35 → same | 0 | 0 → 0 |
| full, gentle | 54.5 / 40 / 116 → 54.4 / 40 / 115 | 60 of 99 → same | 45 35 45 25 → same | 11 in 10 games | 228 → 19 |
| full, hard | 88.0 / 89 / 111 → same | 73 of 150 → same | 71 18 25 36 → same | 1 in 1 game | 4 → 1 |

Every game to a winner before and after. Length, the round-30 leader and the seat split move nothing
beyond the ±8-point noise. Time stuck falls by 88% to 95% wherever the trap occurs; what is left is
captains who fell back in within the year their creditors make them wait.

**Also this session: the harness typechecks.** Typechecking `scripts/drive.ts` on its own showed eight
errors; all fixed with the output byte-identical (diffed whole): a duplicate `SHIP_PRICE` import, a
`source` field on a forced card that `Contract` has no longer (nothing read it), two tea race states
annotated `GameState` so `teaRace: undefined` is assignable, and the round-30 leader's tie-break,
which passed a captain's id to `assetValue` where the captain belongs. That read NaN, which sorts as a
tie, so ties have always gone to seat order: the line now says so (shares only, a stable sort), and
the published figure stays comparable. Breaking ties on real worth would move this seed set's
"round-30 share leader went on to win" from 8/20 to 10/20; that is a measurement change, left for a
deliberate decision. `--noUnusedLocals` finds nothing in `src/sim` (the one unused import, `GOODS` in
`ai.ts`, went when `CHEAPEST_LOT` moved to `sim/composition.ts`).

**Left as it is.** A captain who falls back into the hole within a year of compounding waits out the
year; the rest of the table plays on, as before. Free play (`rules: 'voyage'`) has no composition.

### Fog of the sea removed by the owner's decision, 2026-12-21

The owner decided to remove fog of the sea from the Tea Race entirely: every ship is in view of every
captain again, as on the board. Sessions 20 and 21 below (the rule, and fog memory) are kept as the
record; git history before this change keeps the code (`sim/fog.ts`, the chart's veil and ghosts, the
HUD's fog filters, `testFog` and `testFogMemory`).

- **The rule.** `Hazards.fog` is gone from the type, from every preset, from `RULE_LABELS`
  (`EraBanner.tsx`), `RULE_NAMES` (`sim/actions.ts`), both era schedules' `brings` (`sim/eras.ts`), the
  lobby's switches (that row only; the high seas and full race chips lead with privateers instead) and
  the API's `HAZARD_KEYS`, so a create request carrying `fog` has it dropped by the server.
  `FOG_SIGHT` is gone from `sim/rules.ts`.
- **Fog memory.** `Captain.sightings`, `Captain.visited`, the `Sighting` and `PortVisit` types,
  `rememberSea` (no longer called after each action or computer turn), `lastSightings` and
  `portMemory`. `sim/fog.ts` is deleted: nothing needed any piece of it once every ship is visible.
- **Old saves.** `migrateState` drops `fog` from `hazards` and `rampPlan` and `sightings`/`visited`
  from every captain, touching only what carried them, so an old fog save loads and plays on with
  every ship in view, and a save that never had them comes through exactly as it was. The harness's
  new `testFogRetired` proves both, to a winner.
- **The sim's readers, now "all visible", exactly as they behaved with fog off.** The AI reads rivals
  directly again (`rivalsAhead`, the wager reckoning, the escort's rival-letter check); `reachFor`
  lost its visibility filter; `quayOutlook` counts every ship at the quay and in its roads;
  `raidTargets` lost its visibility test. Contested quays, privateers and port upgrades therefore play
  exactly as they did in fog-off games: run against the code before this change with the presets'
  fog switched off, the contested quays (full), both escorts and privateers lines and the port
  upgrades (full) line give exactly the counts below, number for number.
- **The screen.** Deleted `map/SeaFog.tsx` and `hud/fog.ts`. MapView lost `visibleShipIds`,
  `sightRadius`, `sightPorts`, `ghosts`, `visitedPorts`, `portRoundSeen`, `FOG_SIGHT_RADIUS`,
  `ChartGhost`, the ghost marker, card and keyboard targets, the unvisited ports' faded names and the
  fog layer (base, life, mid and top remain); the port card lost "prices as of round N" and "not
  visited". `ShipIntel` lost `GhostIntel`/`ghostSummary`, `labels.ts` lost `ghostBox`. The minimap
  lost its ghosts and hiding; the alert feed, chronicle, Gazette and event cards read the whole log;
  the replay (`useAiReplay`) lost its unseen grouping and "A ship moves out of sight" lines, and the
  replay bar its fog glyph (`IconUnseen`); the resource bar's and alert feed's Fog chip and In force
  line are gone (the remaining In force chips are now `.tr-rule-chip` / `.tr-inforce__rule`);
  `useBoardEvents` lost `seesShip`; RivalFleets lost "out of sight", "last seen", `allShips` and
  `lastSeen`. The `--tr-sea-fog` token, `HUD.seaFog` and the unused fog-drift keyframes went with
  them. The closing scene's weather fog (`EndScene`, `--tr-fog-*`) is not this rule and stays.
- **Harness.** `testFog`, `testFogMemory`, the fog ladder (`--fog-ladder`) and the privateers and port
  upgrades fairness-under-fog audits are removed (without fog there is nothing hidden for a decision
  to depend on), as are the privateers' "raid only on a ship her owner can see" and "RAID_REACH inside
  FOG_SIGHT" checks. The purity scan of `src/sim/`, which lived inside `testFog`, is kept as its own
  section (`testPurity`). The stall sweep keeps its seed names (`fog-ladder-125`, the `fog-ladder-N`
  set): they are seeds, not the rule. Before: 492,640 checks, about 95 seconds. After: 492,478
  checks, 0 failed, about 28 seconds (visibility was most of the run's cost).
- **Summary lines.** Removed: "Fog of the sea", "Fog memory" and its save-size line. Byte-identical:
  contested quays (merchant), the AI games table and every line under it. Port upgrades (merchant):
  every count identical, the fog clause dropped, largest save 72,203 to 72,191 bytes (the preset's
  `"fog":false,`, 12 bytes). Lines from presets that had fog on, whose computer captains now see every
  rival, as their fog-off games always did: contested quays (full) 16,987 states, 16 arrivals in the
  roads, 10 berthings, 2 bids, now 18,134, 36, 31, 15; escorts and privateers (high seas) 23,611
  states, 211 escorts, 38 letters, 94 raids (46 won, 43 indemnified), 14 seizures, now 22,482, 290,
  39, 65 (31, 30), 12; (full) 20,087, 111, 40, 60 (28, 27), 8, now 23,964, 274, 39, 65 (34, 31), 7;
  port upgrades (full) 19,332 states, 15 warehouses, 8 wharves, 31 stored, 4 taken (2 landed), 7
  wharf turns, 133 early word, 89,547 bytes, now 20,457, 17, 8, 33, 6 (3), 0, 347, 80,003. No stall:
  `testNoStalls` passes for every preset.

### Session 24 (2026-12-21) — the merchant's game that never finished (AI, contested quays)

A release blocker found in session 23: the merchant's game on seed `up-off` never ended. All four
computer captains sat on £0 in wage arrears (£5,000 to £25,000) at round 751, when the harness's
3,000-turn guard stops it.

- **Which change.** Each commit's own `src/sim` and merchant preset, played from scratch copies:
  `e510baf` (before phase 3) won in round 100; `0545998` (fog) round 100; `d0bf9a9` (contested quays)
  round 114; `b04fec7` (privateers and the AI's quay sense) and today: stalled at 751. The second stall
  the sweep found, `fog-ladder-125`, has the same history (won at `e510baf` and `d0bf9a9`, stalled from
  `b04fec7`). Privateers need piracy, which the merchant's game lacks, so it was the quay sense.
- **The mechanism.** The quay sense (session 22) adds a wait to a run's score when the quay at either
  end is full, "never to the quay she lies at": true for a laden ship, but not for an empty one's
  source. An empty ship lying at a full great port (Calcutta: three berths, herself and two rivals)
  read her own quay as full, because `quayOutlook` counts her among the berthed, and so scored loading
  there with a wait she would never have. The other source (Bombay) won; at Bombay, Calcutta was
  again the better source. She sailed between them, empty, for ever. In `up-off` that ship was the
  financier's only hull, and the financier held six shares from round 50 with about £400: she never
  loaded, never reached the £750 bar, and could not declare. With her not landing anything the board
  froze (four of the five cards one fill from spent, the fifth hers to take), the other three, already
  short, stopped buying by round 60 and fell into arrears, and session 13's distress rule (sell a hull when broke with nothing under way)
  never fired, because a laden ship of theirs was always at sea, ping-ponging the same way. Nobody
  could win, so nobody did.
- **The fix** (`bestRunForEmptyShip`, `sim/ai.ts`): no quay wait for a source she already lies at.
  One condition; the rules are untouched. A by-hand check (an empty ship at a full Calcutta, opium
  wanted at Hong Kong, sold at Calcutta and Bombay) now loads where she lies; with the old line it
  sails for Bombay.
- **The sweep** (`npx tsx scripts/drive.ts --sweep 150`, about 5 minutes): every preset over 624
  seeds (the harness's 20, four named section seeds, and `fog-ladder`, `cq-ladder`, `pv-ladder` and
  `up-ladder` 0 to 149), counting games without a winner by round 300.

  | | before | after | longest game after |
  |---|---|---|---|
  | The 1988 board | 624/624 | 624/624 | 140 |
  | A merchant's game | 622/624 (`up-off`, `fog-ladder-125`) | 624/624 | 223 |
  | The high seas | 624/624 | 624/624 | 256 |
  | The full race | 624/624 | 624/624 | 227 |

  Only the merchant's game stalled, because only it has contested quays from the first turn: the full
  race brings them at stage 4, when shares are usually settled.
- **The bound.** `STALL_ROUND` 300: the longest of the 2,496 sweep games ran 256 rounds and the
  ladders' p90 is about 128, while a stalled game runs to the guard at 751. The suite's new section
  (`testNoStalls`, `--stalls` alone, about 15 seconds) plays every preset over the harness's seeds, the
  named seeds and both stall seeds to that bound, plus the by-hand check: 6 checks, and the count goes
  from 492,634 to 492,640. Run against the old line it fails twice (the by-hand check, and the
  merchant's sweep naming both seeds), so it has teeth.
- **Summary lines that moved, and why.** Only games with contested quays in force can change, since
  the fix is inside `quayDelay`'s use: contested quays' merchant line (26,994 states, 63 arrivals in
  the roads, 37 berthings, 20 bids, now 25,906, 62, 36, 22) and full line (20,251, 38, 20, 8, now
  16,987, 16, 10, 2); escorts and privateers' full-race line (108 escorts, 39 letters, 60 raids with
  27 won, now 111, 40, 60 with 28 won; the full race brings the quays at stage 4); both port upgrades
  lines (session 23's figures are updated in place). The main AI games, the board, the high seas, fog,
  fog memory and every other line are byte-identical.
- **Ladders after.** `--contested-ladder 150`: full off/on 77.8 / 78.2 rounds, leader 51 / 57 of 146,
  4.4 ship-turns in the roads a game; merchant 82.7 / 85.1, leader 71 / 60 of 141-142, 3.9; high seas
  (forced on) 76.0 / 75.8, leader 74 / 80 of 143; every game to a winner, none past two rounds in the
  roads. Session 22's "after" rows are superseded by these. The port upgrades ladder is in session 23.
- **Left as it is.** A captain on one ship with no shares, no cash and arrears still has no way out
  (she cannot sell her last hull and has no share to sell), and the distress rule stays blocked while
  a laden ship is at sea. Neither stops a game ending while any captain can still trade, which the
  sweep shows holds everywhere now; making the exit wider would move every wage game's numbers, and
  is a separate, measured change if wanted.

### Session 23 (2026-12-21) — port upgrades (phase 3, AUTHORED)

The fourth and last of the Command Deck's phase 3 rules (`tea-race-element-design.md` §8.4). Rules
engine only: the chart's plaque, warehouse block and jetty, the port scene's warehouse bay and the
counting house's Establishments table are the chart and HUD agents' work against the interface
below.

**Port upgrades (§8.4).** Toggle `portUpgrades` (the bible's table names it so). Not a second system:
it extends port agents (`hazards.agents`, `sim/agents.ts`), and is in force only with agents as well
(`upgradesOn`): the switch without agents does nothing, is never announced and writes nothing.

- **The rule (AUTHORED, as the bible).** A port where a captain keeps an agent has three tiers
  (`establishmentAt`: 0 none, 1 agent, 2 warehouse, 3 wharf). `UPGRADE_PORT {port}` builds the next,
  paid to the bank; no ship need be there (an agent is hired the same way).
  - *Warehouse.* Room ashore for `WAREHOUSE_LOTS` 2 lots. `STORE_CARGO {shipId, good}` puts the first
    lot of that good in a ship's hold into her owner's warehouse at the ship's quay; `TAKE_CARGO
    {shipId, good}` loads the first stored lot of that good into a free slot. A lot ashore is the same
    object, `paid`, `boughtOnTurn`, `season` and all, so freshness keeps running and a card pays on it
    exactly as if it had stayed aboard. Moving cargo is quay work: refused at sea, from the roads and
    in a strike, as lading is. A stored lot counts in her worth (`assetValue`) as a lot in a hold does.
  - *Wharf.* A private berth, immune to contested quays: one ship of hers lies at it (`wharfShip`: her
    first berthed ship there, in table order, so the game replays), counted against none of the
    quay's berths (`publicBerthed` in `sim/quays.ts`), never sent to the roads while it stands empty
    (`mustAnchor`) and never put out by a bid (`berthTarget` reads only public berths). A wharf built
    while a ship of hers waits in that port's roads takes her in at once. Without contested quays the
    berth does nothing. And **early word**: `earlyWord(state, captainId)` shows her the commissions the
    deck will post next that name a port where she has a wharf. **This is the one deliberate exception
    to "the board is public"** (the bible asks that it be stated in the rules doc, and this is it): the
    deck order is in every save, as it always was, but only this reader, asked for the viewer alone,
    ever shows it, and no log line carries it.
  - *Prices rise per establishment owned*: each upgrade costs its tier's price plus
    `ESTABLISHMENT_STEP` for every upgrade she already owns anywhere (a wharf counts two).
- **Interpretations the bible left open.** Fog: an upgrade widens no sight (the agent's quay is a
  sight point already; the bible gives a warehouse or wharf nothing more), and a warehouse's contents
  are public like holds and cash (the fog hides ships, not counting houses). Contested quays: a
  warehouse reserves nothing; only the wharf's one berth is private, and a second ship of hers at that
  port competes for the public berths like anyone's. Storing and taking do not count as trading for
  contested quays' "recently traded" protection (`lastTradedTurn` is about loading and landing).
  Privateers: nothing. "One round before they are dealt" is turned into cards by measurement, since the
  deck deals at fills and expiries rather than by the calendar (below). Upgrades log as `agent` lines;
  storing and taking as a new kind, `warehouse`.
- **Numbers (AUTHORED, not tuned).** Warehouse £150 (about the guns' price: it saves two or three lots
  from the sea, where the published rule forfeits all of a £20 to £60 lot, or frees a slot for a
  card's cargo); wharf £180 (a berth no £35-and-up bid can take, and early word for one port); £40 more
  per upgrade already owned, so a second warehouse is £190 and a fourth upgrade £270 or more.
  `EARLY_WORD_DRAWS` 1: the ladder below measured the deck dealing 0.37 cards a round in the
  merchant's game and 0.49 in the full race, so the next card comes two to three rounds after the
  last, and word of that one card is already at least the round's notice the bible asks; two cards
  would be four or five rounds.
- **Staging.** Presets as the bible's table: board off, merchant on (no eras, so from the first turn),
  high seas off, full on. The bible asked for "era 4 / round 25, with agents". On the level schedule
  that is exactly `LEVEL_ERAS` stage 4 (level 4), the stage that brings agents. The calendar has no
  round-25 era and does not stage agents at all (they are economy, in force from the start), so on
  `ERAS` it rides era III (round 31) beside contested quays, whose berths a wharf escapes: the
  nearest fit that moves no existing timeline. Every full race opens without it, and the harness
  proves a full race identical, turn for turn, to the same game without the rule until it arrives. The
  era blurbs do not name it. Lobby row in Money ("Needs port agents" first in the blurb); the
  merchant preset's blurb mentions it; `RULE_LABELS`, the era log's `RULE_NAMES` and the API's
  `HAZARD_KEYS` have it.
- **The AI** (`upgradeAction`, `warehouseAction` in `sim/ai.ts`). Upgrades, at every difficulty that
  fits out (the gentle captains build nothing), at a quay one of her ships lies at, after her hulls,
  from the same surplus an agent needs, and never once she holds a majority. A wharf only while
  contested quays are in force: its berth is the half of it she plays. She does not read early word
  (less than she may know, never more, as with fog memory); using it is left for a measured change.
  The warehouse, at any difficulty: take a stored lot aboard when a live card (or the tea race) wants
  it and she has a slot; put one ashore when no card wants it and it has sat aboard past her patience.
  The two tests are opposites, so she never stores and takes the same lot in one state. She reads only
  her own warehouse and the public board, and her quay planning counts her empty wharf as no wait
  (`quayOutlook(...).ownBerth`), so she plays fair under fog.
- **Harness** (`testUpgrades`, `testUpgradesGames`; `--upgrades` runs only those): presets and staging
  (one era of each schedule, level 4 with agents, round 31, blurbs silent); readers with the rule off;
  25 refusals on deep-frozen states (an upgrade with the rule off, without agents, with no agent there,
  at no such port, unpaid, before the roll, past a wharf; storing with the rule off, an agent only, a
  good not aboard, a rival's ship, at sea, from the roads, at another port, before the roll, in a
  strike, past two lots; taking with the rule off, a good not stored, a full hold, a rival's ship, from
  the roads, at sea, in a strike, with no warehouse there), all the same object; prices exact and paid
  to the bank, the step and a wharf counting two; a stored lot moving unchanged and back, no money
  moving, every lot accounted for, her worth unchanged, freshness running ashore, an emptied warehouse
  dropping its port; the wharf at a full quay (ties up, holds no public berth, never a bid's target, a
  second ship anchors, a new wharf taking in a waiting ship, nothing written without contested
  quays); early word (skips face-up cards, one draw deep, nothing for another captain, a warehouse or
  free play, and the draw then dealing exactly the card foretold); the AI storing a stale lot and
  taking a wanted one on frozen states. 20 merchant's games and 20 full races (Steady, Gentle, Hard) to
  a winner with, at every action: each upgrade paying exactly its price to the bank, storing and
  taking moving no money and no lot created or destroyed, no warehouse over two lots, establishments
  only at her agents' ports, no public berth passed, her ship never left in the roads beside her empty
  wharf, no wharf ship displaced, early word only for her own wharves and its card the draw's next, no
  field before the rule arrives, the largest save under 200 KB (89,930 bytes); **fairness under fog**
  in the full race: at each of 15,116 computer decisions with a rival hidden, every hidden rival's
  hold and course rewritten moved none (2,887 with the fog lifted, so the test has teeth). Off is
  identical to the key absent to a winner, and on without agents identical to off; byte-identical
  replay and a JSON round trip with a lot in a warehouse. In the 20-game sets (after session 24's fix)
  the merchant's game saw 16 warehouses, 9 wharves, 29 lots stored and 8 taken (5 then landed on a
  card); the full race 15, 8, 31 and 4 (2), and 7 ship-turns at a wharf beside a full quay.
- **Everything else unchanged.** The sections written before this rule play the presets without the
  `portUpgrades` key (the harness's `PRESETS` is the table with it stripped; `testPresets` and the new
  sections read `RULE_PRESETS`), so their games and save bytes are exactly as before: every earlier
  table and summary line is identical. The count rises from 492,493 to 492,634: the new sections' 136,
  four "states portUpgrades explicitly" preset checks, and the purity scan's line for `upgrades.ts`.
  Found on the way: the merchant preset on seed `up-off` never finished (fixed in session 24; the
  off-versus-absent test uses seed `up-off-b`, chosen before the fix).
- **Balance** (`npx tsx scripts/drive.ts --upgrades-ladder 150`, about 90 seconds; seeds
  `up-ladder-0..149`, four computer captains, Steady; re-run after session 24's stall fix, which
  changes every game with contested quays in force, so both rows of each pair moved):

  | | to a winner | rounds mean / median (p10-p90) | round-30 leader won | warehouses / wharves / stored / taken per game | jettisons per game | wins racer p1 / spec p2 / fin p3 / racer p4 |
  |---|---|---|---|---|---|---|
  | Merchant, off | 150/150 | 78.8 / 79 (40-115) | 60/142 | 0 / 0 / 0 / 0 | 0.75 | 70 / 25 / 29 / 26 |
  | Merchant, on | 150/150 | 80.3 / 81 (40-119) | 64/142 | 1.28 / 0.67 / 2.41 / 0.39 | 0.93 | 63 / 34 / 25 / 28 |
  | Full, off | 150/150 | 81.5 / 79 (48-119) | 58/148 | 0 / 0 / 0 / 0 | 1.61 | 80 / 15 / 19 / 36 |
  | Full, on | 150/150 | 82.3 / 78 (49-125) | 58/148 | 1.37 / 0.87 / 2.70 / 0.41 | 1.70 | 77 / 12 / 18 / 43 |

  Every game finishes; length moves about a round and a half, and the split of wins and the round-30
  leader's conversion stay within the noise (±8 points; the merchant's speculator, 25 to 34, is the
  largest move). Before the fix the same ladder had the merchant's round-30 leader at 63 and 52 of
  141; that apparent move went with the stall fix. Racers build about three quarters of the upgrades. The rule is quiet in
  computer hands: about two upgrades a game, two or three lots stored, one in two taken out again,
  and jettisons do not fall, because a stored lot is seldom wanted later (a card for it must come up
  while she is passing that quay). Wharves rarely matter to four computer captains (0.13 ship-turns a
  merchant's game at a wharf beside a full quay, 0.03 in the full race), for the reason contested
  quays rarely bite at all: four captains with three ships seldom meet two to a quay (0.06 and 0.00
  after the fix). Like the quays,
  it is a rule for a table with humans. The levers if it should matter more: count a stored lot as a
  free source in the AI's run scoring (so she sails to fetch it), and have her read early word.

**Interface for the chart and HUD** (all pure, in `sim/upgrades.ts` unless said):

- Actions: `UPGRADE_PORT {port}`, `STORE_CARGO {shipId, good}`, `TAKE_CARGO {shipId, good}`.
- State: `Hazards.portUpgrades`; `Captain.establishments?: Record<PortId, 2 | 3>` (absent means agent
  only), `Captain.warehouse?: Record<PortId, CargoLot[]>` (a port's key is dropped when emptied).
- Log: an upgrade is an `agent` line with `data` `{ port, tier: 2 | 3, price, upgrades }` (upgrades
  owned after it); a new kind `warehouse` for storing (`{ shipId, good, port, paid, stored: 1, lots }`)
  and taking (`{ shipId, good, port, paid, taken: 1, lots }`), `lots` being what is left in that
  warehouse. A new wharf taking in a waiting ship logs an `arrive` line with `{ shipId, berthed: 1,
  wharf: 1, port }`. The alert feed's fog filter should treat `warehouse` lines as positional (they
  say where a rival ship lies); `LogKind` gained `warehouse`, so `TONE`, `KIND_COLOUR` and
  `PRESENTATION` may want an entry.
- Readers: `upgradesOn(state)`; `establishmentAt(state, captainId, port)` (0 to 3, for the fort's
  plaque, warehouse block and jetty, drawn for every captain: establishments are public);
  `establishmentsOf(state, captainId)` (`{ port, tier }[]`, the counting house's table);
  `upgradesOwned`; `upgradePrice(state, captainId, port)` (null when nothing to buy);
  `upgradeRefusal(state, captainId, port)` ("She needs an agent here first", "Her wharf here is
  already built", "A warehouse costs £150", ...); `warehouseAt(state, captainId, port)` (lots, for the
  bay's goods icons), `warehouseRoom`, `storedLots(state, captainId)`; `storeRefusal(state, shipId,
  good, struck?)` and `takeRefusal(state, shipId, good, struck?)` (pass `portStruck(state, port)` from
  `sim/events.ts` as `struck`; reasons "No warehouse of hers here", "The warehouse holds 2 lots", "Her
  hold is full", "She is in the roads: no berth, no cargo", "The dockers are out", ...);
  `hasWharf`, `wharfShip(state, captainId, port)`, `atWharf(state, ship)` (draw her at the jetty, not
  on the quay), `wharfFree`; `earlyWord(state, viewerId)` (`{ good, destination, draw }[]`, for the
  viewer only: never render it for anyone else, and under hot-seat only behind the handover cover);
  `upgradeText`, `TIER_NAMES`; constants `WAREHOUSE_PRICE`, `WHARF_PRICE`, `ESTABLISHMENT_STEP`,
  `WAREHOUSE_LOTS`, `EARLY_WORD_DRAWS`. Contested quays (`sim/quays.ts`): `publicBerthed(state, port)`
  (the berth pips should count this, not `berthedAt`), `mustAnchor`, and `quayOutlook(...).ownBerth`
  (her wharf there stands empty).
- Button ids the bible names for a future tour: `store-cargo-<good>`, `take-cargo-<good>`.
- Left to the UI: the lobby greying the switch without agents ("Needs port agents"; the sim already
  treats it as off); the fort's three marks; the port scene's warehouse bay with Store and Take; the
  Establishments table; an early-word line on the exchange for the viewer's wharf ports.

### Session 22 (2026-12-20) — escorts and privateers (phase 3, AUTHORED), and the AI's quay sense

The third of the Command Deck's phase 3 rules (`tea-race-element-design.md` §8.3), and the follow-up
session 21 left on contested quays. Rules engine only: the chart's escort sloop, swallow-tail and raid
arc, and the HUD's Escort, Letter of marque and Raid commands, are the chart and HUD agents' work
against the interface below.

**Escorts and privateers (§8.3).** Toggle `privateers` (the bible's table names it so).

- **The rule (AUTHORED, as the bible).** In force only with piracy as well (`privateersOn`): the
  switch without pirates does nothing, is never announced and writes nothing.
  - *Escort.* On the turn a ship casts off her owner may hire an escort for the passage
    (`HIRE_ESCORT {shipId}`), priced by the route's risk as insurance is (`routeRisk` over the rest of
    her passage). An escorted ship meets pirates at `ESCORT_ENCOUNTER_FACTOR` 0.35 of the normal
    chance, never below `ESCORT_GUNS_FLOOR` 0.25 with guns as well (guns alone 0.5; multiplied the
    pair would be 0.175), and a seizure that survives the guns' talk-down becomes a fight her escort
    wins on 4+ on one die (`resolvePiracy`, a new outcome `beatenOff`: nothing lost, logged as kind
    `escort`). The escort parts when she ties up, by any arrival.
  - *Privateer.* An armed ship (guns, or a gunner's ship, which pirates already treat as armed) takes
    her owner's letter of marque at any quay (`TAKE_MARQUE {shipId}`, `MARQUE_FEE` £60, logged as a
    fitting). One letter per captain: taking it for another ship moves it. On her owner's turn a
    privateer at sea may raise the flag (`RAID {shipId, targetId}`) on a rival's laden ship on the
    same leg (either direction) within `RAID_REACH` 3 sail points, that her owner can see under fog.
    2d6 each: the privateer adds guns +1 and renown (`renownSpeed`, 0 to 2, with renown in play); the
    defender guns +1, escort +2 and renown; ties to the defender. A win takes the defender's dearest
    lot (by price paid; the first in the hold on a tie) into her hold, and an insured defender is paid
    what it cost by her underwriters, as for a seizure. A loss damages the privateer. Either way the
    raid takes the rest of her wind. Public: the `raid` log line names both captains and ships.
- **Interpretations the bible left open.** "At cast-off" is the turn she clears port, recorded on the
  ship (`sailedTurn`), so the fee can be shown on the button with the route known; the old Voyage is
  rebuilt at each waypoint, so it could not carry the mark. At most one raid per privateer per turn
  (`raidedTurn`), a damaged ship cannot raid (otherwise a privateer already damaged would raid for
  free), and a ship with a full hold cannot take a prize (so a lot always moves, never vanishes).
  Within reach is always within sight (3 points against the fog's 6), so the fog check never refuses
  a legal raid; it is there so the rule is right if either number moves.
- **Numbers (AUTHORED).** Escort £4 plus £16 times the route risk: the piratical legs score 0.3 to
  0.94, a calm passage about 0.1, so £9 to £19 where the danger is and £6 where it is not. A ship with
  £150 aboard and £400 in hand loses about £9 a roll in rating-3 water, and an escort takes about three
  quarters of that away: worth it on a laden, uninsured passage through pirate water, never on a calm
  one, and the same order as the insurance premium (which pays after the loss where the escort
  prevents it). A first cut at £10 plus £40 was dearer than anything it could save: the computer
  captains, pricing it honestly, hired four escorts in twenty games. The letter (£60) is half the
  guns' price, so the whole outfit costs about what a good raid takes. The roll: a plain privateer
  against a bare hull wins 721 of 1,296 throws (56%), against guns 44%, an escort 34%, both 24%; the
  most lopsided pairings are 76% and 10%.
- **Staging.** Presets as the bible's table: board off, merchant off, high seas on, full on. It
  arrives **with the pirates**: `ERAS` era II (round 13) and `LEVEL_ERAS` stage 3 (level 3), so every
  full race and every high-seas game opens without it, and the harness proves both identical, turn
  for turn, to the same game without the rule until it arrives. Lobby row in The world ("Needs
  pirates" first in the blurb); `RULE_LABELS`, the era log's `RULE_NAMES` and the API's `HAZARD_KEYS`
  have it.
- **The AI** (`escortAction`, `raidAction`, `marqueAction` in `sim/ai.ts`, at every difficulty that
  fits out; the gentle captains, who buy no fittings, hire no escorts and take no letters). An escort
  when the expected saving against pirates, computed from the same chances `resolvePiracy` rolls (a
  roll per turn spent on each piratical leg of the rest of her passage, her guns, her cash for the
  ransom; nothing for an insured hold, whose losses come back), plus a tenth of her dearest lot when
  she can see a rival privateer, is worth the fee and she keeps her trading float. A letter for a racer or
  a speculator with an armed ship in port, a real surplus and no majority yet (a financier leaves the
  sea to others). A raid when the chance times the prize (twice its cost when a card still wants it,
  half otherwise, plus half again for taking it off a rival) beats the repair and the slower passages
  of a beating; never from a ship racing for the tea, never once she has declared. Targets come from
  `raidTargets`, which goes through the fog, so she raids only what she sees.
- **Harness** (`testPrivateers`, `testPrivateersGames`; `--privateers` runs only those): presets and
  staging; the roll's exact odds and order; by trial against the worst pirate leg, an escort meeting
  pirates at 0.35 of the chance, guns and escort stopping at the 0.25 floor, about half the seizures
  beaten off, an empty escorted hold never seized; 29 refusals on deep-frozen states (raid with the
  rule off, without piracy, without a letter, from port, damaged, twice in a turn, hold full, at 4
  points, on another leg, an empty hold, her own ship, a ship in port, a rival's privateer, before the
  roll, an unknown or missing target; a letter with the rule off, unarmed, at sea, twice, unpaid, for a
  rival; an escort with the rule off, in port, after her sailing turn, with no sailing turn, twice,
  unpaid, for a rival), all the same object; a won raid moving the dearest lot, an insured defender
  indemnified exactly the lot's cost by the bank, a lost raid damaging and moving nothing; letters
  moving between ships; a gunner's ship counting as armed; an escort hired at cast-off for exactly its
  fee and gone at the next arrival; the rule off writing nothing at cast-off; 20 high-seas games and
  20 full races (Steady, Gentle, Hard) to a winner with, at every action: every escort and letter
  paying exactly its fee to the bank, escorts only on the sailing turn, no raid creating money but an
  indemnity or creating or destroying a lot, the dearest lot moved on a win and the raider damaged on
  a loss, every raid on a laden rival on her leg within reach and in sight, no two raids by one ship
  in a turn or any by a damaged one, never two letters for one captain, no escort kept in port, no
  field before the rule arrives; off identical to the key absent to a winner, and on without piracy
  identical to off; byte-identical replay and a JSON round trip with a privateer aboard; readers and
  the AI on deep-frozen states. **Fairness under fog**: at each of the 35,249 computer decisions taken
  under fog with a rival hidden, every hidden rival's hold and course were rewritten and its letter,
  escort and policy flipped: no decision moved; the same surgery with the fog lifted moved 6,478, so
  the test has teeth. In the 20-game sets the high seas saw 211 escorts, 38 letters and 94 raids (46
  won, 43 of those indemnified), the full race 108, 39 and 60 (27 won).
- **Everything else unchanged.** The sections written before this rule (fog, fog memory, contested
  quays and their ladders) play the presets without the `privateers` key (`noPrivateers` in the
  harness: absent means off), so their games and save bytes are exactly as before. With the rule off
  every table and summary line is identical. The count rises from 492,343 to 492,493: the new
  sections' 145, four "states privateers explicitly" preset checks, and one data-driven check in the
  contested games, which play differently after the AI change below. The only summary lines that
  moved are contested quays', from that change.
- **Balance** (`npx tsx scripts/drive.ts --privateers-ladder 150`, about 3 minutes; seeds
  `pv-ladder-0..149`, four computer captains, Steady):

  | | to a winner | rounds mean / median (p10-p90) | round-30 leader won | escorts / letters / raids per game | wins racer p1 / spec p2 / fin p3 / racer p4 |
  |---|---|---|---|---|---|
  | High seas, off | 150/150 | 74.8 / 74 (41-105) | 85/144 | 0 / 0 / 0 | 66 / 36 / 24 / 24 |
  | High seas, on | 150/150 | 77.0 / 78 (43-111) | 93/144 | 12.9 / 2.9 / 5.6 (422 of 835 won) | 65 / 26 / 33 / 26 |
  | Full, off | 150/150 | 77.4 / 76 (43-116) | 65/148 | 0 / 0 / 0 | 79 / 11 / 15 / 45 |
  | Full, on | 150/150 | 81.5 / 78 (47-122) | 54/147 | 12.3 / 2.9 / 5.8 (417 of 865 won) | 77 / 15 / 16 / 42 |

  Every game finishes. Raids are visible (between five and six a game, half of them won: the
  "pirates don't do anything" history in `EventCards.tsx` does not repeat), and racers make about
  70% of them. The race runs about two rounds longer on the high seas (3%) and four in the full race
  (5%, its p90 from 116 to 122); the split of wins and the round-30 leader's conversion move within
  ±8 points (the high seas' speculator, 36 to 26, and the full race's leader, 65 to 54 of about 147,
  are the largest moves, both near the edge of the noise, and worth watching). Most won raids are
  indemnified, because the computer captains insure laden holds: the underwriters carry most of a
  raid's cost and the defender loses the landing, not the money. Escorts almost never fight: an
  escorted ship meets pirates so seldom that the 300 games with the rule on saw no boarding beaten
  off (a first run saw two); they earn their fee as encounters never had. Nothing was tuned after
  the fee.

**The AI's quay sense (contested quays follow-up).**

- **Planning.** A run's score now counts a wait at a quay the captain can see is full
  (`quayOutlook`, `sim/quays.ts`: berths, and the berthed and waiting ships she can see, so under fog
  only rivals in sight): `QUAY_WAIT_TURNS` 1 turn plus one for every rival already in its roads, but
  only when she would reach it within `QUAY_LOOKAHEAD` 3 turns (further off the picture will have
  changed). Applied to the source and the buyer of an empty ship's run and the buyer of a laden
  ship's, never to the quay she lies at. Reading the quay is reading rivals, so like the other
  knowledge handicaps the gentle captains (`seesRivals` false) go without it.
- **Patience.** A ship in the roads that has not bought a berth sails on after `ROADS_PATIENCE` 2 of
  her owner's turns: to her next best run elsewhere, else to the nearest quay she can see has room,
  else the home port, which never fills. That needs to know when she anchored: `Ship.roadsTurn`,
  written with `roads` and cleared with it (only with contested quays in force); `turnsInRoads` reads
  it.
- **Before and after** (`--contested-ladder 150`, which now also counts ship-turns lying in the
  roads at turns' end, and those past two rounds; "before" is this code with the two changes switched
  off, and reproduces session 21's table exactly):

  | | rounds mean / median | round-30 leader won | bids per game | ship-turns in the roads per game (past two rounds) | wins racer p1 / spec p2 / fin p3 / racer p4 |
  |---|---|---|---|---|---|
  | Full, before | 78.2 / 77 | 55/146 | 0.2 | 5.2 (0.4) | 72 / 17 / 12 / 49 |
  | Full, after | 77.7 / 75 | 62/147 | 0.2 | 4.5 (0.0) | 81 / 12 / 6 / 51 |
  | Merchant, before | 83.8 / 87 | 69/142 | 0.4 | 4.3 (0.2) | 61 / 25 / 34 / 30 |
  | Merchant, after | 84.8 / 84 | 67/140 | 0.2 | 2.8 (0.0) | 67 / 25 / 25 / 33 |
  | High seas (forced on), before | 75.4 / 75 | 82/143 | 0.2 | 6.2 (0.7) | 49 / 29 / 49 / 23 |
  | High seas (forced on), after | 77.9 / 80 | 75/143 | 0.2 | 4.4 (0.0) | 50 / 32 / 42 / 26 |

  Time lost in the roads falls by 13 to 35%, and no ship waits past two rounds any more; game length
  and the split of wins stay within the noise (the full race's financier, 12 to 6, is the largest
  move). The suite's contested lines moved with it (merchant 60 arrivals in the roads, 49 berthings,
  24 bids before; 63, 37, 20 after; full race 18, 12, 3 before; 38, 20, 8 after: more ships reach the
  quays and fewer wait for a berth), and the contested round-trip test now looks along a few seeds
  for a ship in the roads, since its first seed no longer leaves one there at a turn's end.

**Interface for the chart and HUD** (all pure, in `sim/privateers.ts` unless said):

- Actions: `HIRE_ESCORT {shipId}`, `TAKE_MARQUE {shipId}`, `RAID {shipId, targetId}`.
- State: `Hazards.privateers`; `Ship.sailedTurn` (turn she cleared port), `Ship.escorted`,
  `Ship.marque`, `Ship.raidedTurn`; `Ship.roadsTurn` (contested quays). Log kinds `escort` (hired:
  `data.fee`, `data.risk`; boarding beaten off: `data.beatenOff` 1) and `raid` (`shipId`, `targetId`,
  `attackerId`, `defenderId`, `attack`, `defence` totals, `won` 1/0, and on a win `good`, `paid`,
  `indemnity`); a letter is a `fitting` line with `data.fitting` `'marque'` (and `from` when moved).
- Readers: `privateersOn(state)`; `isArmed(state, ship)`; `escortFee(state, ship)`,
  `escortRisk(state, ship)`, `escortRefusal(state, shipId)` (reason or null); `marqueRefusal(state,
  shipId)`, `privateerOf(state, captainId)`; `raidTargets(state, shipId)` (fog-aware),
  `raidRefusal(state, shipId, targetId?)` ("No laden rival within 3 points", "She has no letter of
  marque", "She is damaged: repair her first", ...), `raidOdds(state, shipId, targetId)` (`attack`,
  `defence`, `chance`, `prize`), `raidBonuses`, `raidChance`, `raidGap`, `raidPrize`; constants
  `RAID_REACH`, `MARQUE_FEE`, `ESCORT_FEE` (`sim/rules.ts`). Contested quays: `quayOutlook(state,
  port, viewerId)` (`berths`, `berthed`, `waiting`, `rivalsWaiting`, `full`, fog-aware) for the hover
  card's "Berths: 2 of 2 (1 waiting)", and `turnsInRoads(state, ship)`.
- Left to the UI: the lobby greying the switch without piracy ("Needs pirates"; the sim already
  treats it as off); the alert feed's fog filter should treat `escort` lines as positional (a hired
  escort says a rival ship has just cleared port); event cards for raids involving the viewer; the
  cannon sound.

### Session 21 (2026-12-20) — fog memory, and contested quays (phase 3, AUTHORED)

> Fog of the sea was removed by the owner's decision on 2026-12-21 (see that entry at the top of
> the build log); this entry is kept as the record.

Two rules-engine pieces of the Command Deck's phase 3 (`tea-race-element-design.md` §8.1 and §8.2).
The chart's ghosts, berth pips and anchored ships, and the HUD's Bid command, are the chart and HUD
agents' work against the interfaces below.

**Fog memory (§8.1, the half session 20 left out).**

- **State.** `Captain.sightings?: Record<ShipId, Sighting>` (for each rival ship last seen: `round`,
  `location` (null at sea), at sea `legFrom`/`legTo`/`legDistance`/`legMade` and `bound` (her route's
  last port), and `hold` as a list of goods) and `Captain.visited?: Record<PortId, PortVisit>`
  (`round` and `prices`, the quay's `livePrice` for each good the port supplies). Both optional.
- **When it is written.** `rememberSea(state)` (`sim/fog.ts`) runs after every accepted action
  (`processAction` wraps the reducer; a refused action still returns the same object) and after a
  computer turn hands the seat on (`runAiTurn`). It writes only while the fog is in force: a ship in
  sight is recorded as she is now, a ship out of sight keeps her last record untouched, a port is
  recorded whenever one of the captain's own ships lies at it. A ship sold back to the yard is
  forgotten (the sale is public). Rounds only, no clock; when nothing is new it returns its argument.
- **Readers** (the chart and HUD code against these): `lastSightings(state, viewerId)` returns the
  records of rival ships she cannot see now, newest first, each with `shipId` and `ownerId` added
  (empty with the fog off); `portMemory(state, viewerId, portId)` returns `{ round, prices }` or null
  (never visited, or the fog not in force, when prices are known everywhere). Agents' ports and the
  home port are not "visited" unless her ship lies there; the UI may treat them as live.
- **Cap.** `SIGHTINGS_CAP` 15, oldest dropped first: a table holds at most five rivals of three ships,
  so a legal game never reaches it. Measured over 20 whole fog games: at most 9 sightings a captain,
  memory at most 10,617 bytes of the save, the largest save 88,556 bytes (a whole game's final save
  84,197), far inside the portal's 512 KB.
- **The AI does not read it.** The computer captains still play on present sight alone, so the fog
  fairness test and the session 20 ladder stand unchanged; the harness samples their decisions with
  memory stripped and none moves. That uses less than she may know, never more. Using her own
  sightings would be fair, and is left for a measured change.
- **Fog off** writes nothing: every existing table, total and summary line is identical (492,205
  checks before), and old saves (no fields) read as empty memory and start remembering on their
  next action.

**Contested quays (§8.2).** Toggle `contested` (the lead's name; the bible's table says
`contestedQuays`).

- **The rule (AUTHORED, as the bible).** `berthsAt`: three berths at London, Liverpool, Hong Kong,
  Shanghai, Bombay, Calcutta and New York, two elsewhere, no limit at the home port (always, not only
  at the start: every fleet begins there and every hull is launched there). A ship arriving at a full
  quay anchors in the roads (`Ship.roads`): she lies at the port but cannot load, land, sell cargo,
  repair or fit out. At the top of her owner's next turn she takes a berth if one is free. Or she
  bids (`BID_BERTH {shipId, amount}`), at least the harbour price, paid to the bank, to take the berth
  of the ship that has lain longest at that quay without trading; she then lands or loads at once.
  The displaced ship goes to the roads and berths as any waiting ship does.
- **Numbers (AUTHORED).** Harbour price `BERTH_PRICE_BASE` £25 plus `BERTH_PRICE_STEP` £10 per ship
  waiting there, the bidder included: £35 for a lone waiter, the bible's example. Against the game's
  money (a lot costs £20 to £60, a first-home landing pays four times its card) a berth to land a
  commission always pays; one to load a single speculative lot rarely does.
- **Interpretations.** "This turn or last" is one table round of turns (`recentlyTraded`: traded at
  this quay within `captains.length` turns). "Lain longest" needs to know when she berthed, so a third
  field, `Ship.berthedTurn`, sits beside the bible's `lastTradedTurn`; a trade at another quay before
  she arrived does not protect her. A captain never puts out her own ship. Ties go to seat order, then
  ship id. Ships already at a port when the rule arrives keep their berths even past the count (no
  ship is put out by the calendar) and, with no berthing turn, are the first a bidder can displace.
  Dispatches go ashore from the roads (a packet of letters, by boat); the new season's tea does not.
  Selling the hull to the yard, insurance, cracking on and the shipwright's letter are not quay work
  and stay open; casting off gives up her place.
- **Staging.** Presets as the bible's table: board off, merchant on (no eras, so from the first turn),
  high seas off, full on. The bible asked for "era 4 / round 25", but the calendar has three eras
  and none opens at 25; adding one would move every staged game's timeline, so it rides the last
  stage of each schedule: `ERAS` era III (round 31, with the race and the hostile bid) and
  `LEVEL_ERAS` stage 4 (level 4). Every full race opens without it. Lobby row in Money;
  `RULE_LABELS`, the era log's `RULE_NAMES` and the API's `HAZARD_KEYS` have it.
- **The AI** (`berthAction` in `sim/ai.ts`): a ship in the roads bids the harbour price when she has a
  commission to land there, or the source of her best run is there and she can pay for berth and lot;
  otherwise a laden ship with a buyer elsewhere and an empty one with a source elsewhere sail on;
  failing all that she waits. Every quay decision skips ships in the roads, so the AI never proposes a
  move the reducer refuses. It reads only the quay she lies at and her own hold, so it plays fair
  under fog. Same at every difficulty.
- **Harness** (`testContested`, `testContestedGames`): presets and staging (level 4 in every full
  game, round 31 on the calendar, from turn one in the merchant's game); berth counts; 14 refusals on
  deep-frozen states (load, land, sell, repair, fit out from the roads; under the price, a fraction,
  more than she has, a rival's ship, from a berth, before the roll, rule off, every berthed ship
  trading, at sea), all the same object; displacement order, protection, own ships, ties; a legal bid
  paying exactly its amount to the bank; berthing at the owner's roll; casting off; 20 merchant's
  games and 20 full races (Steady, Gentle, Hard) to a winner with, at every action, no arrival,
  berthing or bid passing a quay's count, nothing traded from the roads, no recent trader or own ship
  displaced, every bid conserving money; the full race identical to one without the rule until its
  stage; a game without it never carrying a quay field; byte-identical replay and a JSON round trip.
  In the 20-game sets the merchant's game saw 60 arrivals in the roads, 49 berthings and 24 bids, the
  full race 18, 12 and 3.
- **Balance** (`npx tsx scripts/drive.ts --contested-ladder 150`, about 2 minutes; seeds
  `cq-ladder-0..149`, four computer captains, Steady; high seas with the rule forced on for
  comparison):

  | | to a winner | rounds mean / median (p10-p90) | round-30 leader won | bids per game | wins racer p1 / spec p2 / fin p3 / racer p4 |
  |---|---|---|---|---|---|
  | Full, off | 150/150 | 77.8 / 75 (46-113) | 51/146 | 0 | 73 / 23 / 13 / 41 |
  | Full, on | 150/150 | 78.2 / 77 (46-112) | 55/146 | 0.2 | 72 / 17 / 12 / 49 |
  | Merchant, off | 150/150 | 82.7 / 85 (37-124) | 71/141 | 0 | 54 / 28 / 30 / 38 |
  | Merchant, on | 150/150 | 83.8 / 87 (41-123) | 69/142 | 0.4 | 61 / 25 / 34 / 30 |
  | High seas, off | 150/150 | 76.0 / 75 (41-108) | 74/143 | 0 | 50 / 31 / 43 / 26 |
  | High seas, on | 150/150 | 75.4 / 75 (41-113) | 82/143 | 0.2 | 49 / 29 / 49 / 23 |

  Every game finishes and nothing moves outside the noise (±8 points at 150 seeds; game length within
  about a round). Four computer captains with at most three ships each rarely meet two to a quay, so
  the rule bites seldom. It is a rule for a
  table with humans who lie idle, and a cheap one to leave on. If it is to matter more, two berths
  everywhere but London is the obvious lever; nothing was tuned.

### Session 20 (2026-12-20) — fog of the sea (phase 3, AUTHORED)

> Fog of the sea was removed by the owner's decision on 2026-12-21 (see that entry at the top of
> the build log); this entry is kept as the record.

The first of the Command Deck's phase 3 rules (`tea-race-element-design.md` §8.1), built in the rules
engine; the chart's veil and the HUD's hidden rival lines are the chart and HUD agents' work against
the interface below.

- **The rule.** With `fog` in force a captain sees a rival's ship only (a) within `FOG_SIGHT` sail
  points of one of her own ships, (b) docked at a quay where she keeps an agent, or (c) docked at the
  home port, whose shipping news every owner reads. Everything the UI shows about an unseen ship
  (position, hold, destination) is hidden. Shares, cash, commissions and the log stay public, as on
  the board. Distance is measured along the chart: a docked ship is at her port; a ship at sea is
  her progress from the port she left and the remainder to the next, so a ship sees along her own
  lane and into the ports at either end; two ships on the same leg measure the water between them.
  That distance is the same from either end, so lookouts always see each other both ways; the agent
  and home-port rules are deliberately one-sided.
- **The radius: 6 points** (the bible's proposal, kept on the chart's numbers). The median leg is 6
  points and the shortest 2; a turn's roll averages 7. So a captain sees a rival on her own leg, one
  ordinary leg away, or one she could reach in a turn, and nothing an ocean off: only 26 of the 325
  port pairs lie within 6. At 8 the Channel, the Straits and the China coast become one circle each.
- **Nothing is stored.** `sim/fog.ts` derives visibility from the state on every call (cached per
  state object in a WeakMap, which changes no answer), so there is no field to migrate and a replay
  cannot drift. The interface the chart and HUD code against: `fogOn(state)`, `visibleShipIds(state,
  viewerId)` (null when the fog is off or not yet arrived, meaning everything is visible; a fresh
  copy otherwise, her own ships always in it), `seesShip(state, viewerId, shipId)`; plus
  `sightDistance`/`withinSight` and `visibleTo` (the shared read-only set the AI uses).
- **Not built from the bible's sketch:** last-seen ghosts (`Captain.sightings`) and remote prices
  "as of your last visit". Both need stored, per-captain memory; the rule is complete without them
  and they can follow as a second step behind the same switch.
- **Toggle and staging.** `Hazards.fog`, optional and absent meaning off. Presets as the bible's
  table: board off, merchant off (its game stays fully public), high seas on, full on, so the
  harness's "full turns everything on" and "every preset states every key" hold unchanged. It
  arrives **with the dangers**: `ERAS` era II (round 13) and `LEVEL_ERAS` stage 3 (level 3), so
  every full race opens on the plain, fully visible board. Over 150 all-computer full races it
  arrived at a median round 15 (p10 10, p90 20), never absent. The era blurbs were left unchanged on
  purpose: they are logged when a stage brings nothing, and changing them would have changed the log
  of games without fog; the stage card and the era log line name it from `brings` when the game has
  it ("fog of the sea"). Lobby row in The world; `RULE_LABELS` and the API's `HAZARD_KEYS` have it.
  The plan a game gets when no rules are stated at all (`createInitialState`'s default, used by the
  harness's 20-seed table) was left without fog, so that table is untouched.
- **Old saves** have no `fog` in `hazards` or `rampPlan`, so the fog never arrives and they play
  exactly as before; the harness proves it by playing a fog-less plan through JSON reloads against an
  explicit `fog: false` game to a winner, field for field.
- **The AI plays fair.** The computer captains read rivals in two places and both now go through
  `visibleTo`: `rivalsAhead` (how many rivals already carry a card's good and are nearer its buyer)
  counts only ships she can see, and the wager letter reckons the rival's reach from the ships she
  can see (`reachFor`'s new optional filter), declining a blind bet when she sees none. With the fog
  off both are exactly the old code (the filter is null). Deterministic: no dice, no order effects.
- **Harness** (`testFog`, 134 checks, about 12 seconds): presets and staging; fog off identical to an
  absent field through reloads; a fog game byte-identical to a fog-free one until its era (and
  announced when it comes); the high seas holding it until round 13; hand-placed cases (in sight at
  6, out at 7, same quay, the home port, an agent's quay and only for his captain, two ships on one
  leg, opposite courses, a ship leaving port); refusals on a deep-frozen fog state return the same
  object and the fog reads and the AI touch nothing; a JSON round trip sees the same ships and plays
  on identically; 20 whole fog games (Steady, Gentle and Hard in turn) all to a winner with, at every
  action, every captain's set checked against the three reasons, her own ships always in it,
  `seesShip` agreeing, distances symmetric and mutual, docked distances equal to the chart's, and the
  set a copy. **Fairness**: at each of the 21,904 computer decisions taken under fog (21,767 with a
  rival hidden), every hidden rival's hold and destination were rewritten and the AI's next action
  compared: never moved; the same surgery with the fog lifted moved 3,946 of them, so the test has
  teeth. A fog game replays byte-identically, and a purity scan of `src/sim/` (comments stripped)
  finds no `Math.random` or clock. The existing suite is unchanged: every table and total identical,
  492,067 checks plus 4 new "states fog explicitly" preset checks plus the 134 = 492,205.
- **Balance** (`npx tsx scripts/drive.ts --fog-ladder 150`, about 40 seconds; four computer captains,
  seeds `fog-ladder-0..149`, Steady):

  | | to a winner | rounds mean / median (p10-p90) | round-30 leader won | wins racer p1 / spec p2 / fin p3 / racer p4 |
  |---|---|---|---|---|
  | Full, fog off | 150/150 | 70.4 / 69 (39-104) | 62/147 | 79 / 22 / 16 / 33 |
  | Full, fog on | 150/150 | 76.6 / 75 (48-107) | 64/147 | 76 / 18 / 20 / 36 |
  | High seas, fog off | 150/150 | 69.6 / 70 (37-96) | 98/146 | 70 / 29 / 30 / 21 |
  | High seas, fog on | 150/150 | 75.9 / 77 (45-106) | 86/146 | 63 / 33 / 28 / 26 |

  Every game still finishes. Fog makes the race about six rounds (9%) longer in both presets: blind to
  rivals already carrying a card's good, captains start more runs that end in second money or none.
  The split of wins by temperament moves within the noise (±8 points at 150 seeds), and the
  round-30 leader converts no more often; on the high seas slightly less (59% against 67%), the
  direction a hidden lead should push. No other rule was tuned.

### 2026-12-12: online play

The Tea Race can be played online between accounts (see `multiplayer-scope.md`, §9 step 3). The rules
a match runs are `src/sim/online.ts`: hot seat with the server deciding whose turn it is, the
handover card taken inside the move, and a strict shape check on every action. The server's half is
`api/game/match.ts`; the browser's is `hooks/useGameMatch.ts`, `pages/Match.tsx` and
`components/OnlineMatches.tsx`, with `GameScreen` told which captain is this browser's. No rule
changed: a two-human game offline plays exactly as before. `scripts/drive.ts` gains `testOnline`.

Turn limits, the computer taking a seat and turn reminders (`multiplayer-scope.md`, §9 step 4):
`retireOnline(state, seat)` makes a seat's captain a computer one, logs it, and if it was that seat's
turn plays the turn out with the game's own AI and ends it; `turnOfOnline` names the seat waited on.
Both pure, tested by `testRetire` in `scripts/drive.ts`. The game screen shows the shared `MatchBar`.

### Session 19 (2026-11-08) — time on the board: small animations

The owner asked for "time elements so you feel it less like you have to just click away". All of it
is presentation; `sim/` is untouched, nothing waits on an animation before saving, and every piece
follows the portal-wide pace (`Motion: full / quick / off`, `lib/motion.ts`). With motion off the
screen is what it was, including the old straight 700ms glide of a ship marker.

- **Dice tumble** (`components/Motion.tsx`, `TumblingDice`). After a roll the fleet panel's dice
  spin through faces for about half a second, then show the throw already in the state; the points
  appear with them. Dice already on the table when the panel mounts (a reload mid-turn) stay still.
- **Ships sail the route** (`MapView.tsx`, `ShipMarker`). A ship that moves follows the legs port
  by port from where she was last drawn. At sea the passed ports are in her voyage; leaving port the
  course is re-planned the way doSailTo plans it (fastest for the season, else shortest — both are
  tried) and used only if it agrees with the voyage she now has, otherwise she glides straight as
  before. Checked over 11,674 AI moves in 20 games: every one inferred.
- **The rivals' turns replayed** (`hooks/useAiReplay.ts`). END_TURN still runs every computer turn
  at once and saves at once. The replay re-derives the in-between states by re-running those turns
  from the pre-END_TURN state through the exported `runAiTurn` with its `observe` hook (on a copy
  with every captain marked 'ai', so END_TURN only advances the seat), restores the real captain
  kinds, and is **discarded unless its last state is byte-identical to the reducer's**. Checked over
  1,696 human turns in 30 games: all identical, worst case 11ms. The chart, exchange, table, rival
  list, log and event cards then step through it (about 0.4s an action, 0.75s a roll or a sail),
  with a narration bar and a Skip button; any click or key skips. Your own panels and the turn
  controls always read the real state, so you can roll the moment you like. Not shown when the turn
  ends in a hotseat handover or the end of the game — the cover or the result is the screen then.
  The Shipping Gazette waits until the replay is done.
- **Counting and floating figures.** Header cash, shares and worth, the table, and the counting
  house count to their new value; a sale or purchase floats "+£120" / "−£52" beside the header cash.
- **Entrances.** Event cards rise in; the orders panel rises in when you pick another ship or she
  reaches a new berth.

No new colours: everything uses existing tokens.

### Session 18 (2026-11-08) — the game grows with the captain

The owner's brief: start as a very simple game and get more complicated as you level up, so a new
player builds into it rather than being overwhelmed on the first turn. Session 15's eras ramped the
game up by the calendar; whether or not the player had found their feet, round 13 brought pirates.

**Level-driven progression** (`sim/eras.ts`, `LEVEL_ERAS`). With careers and eras both on, the
stages follow the career level instead of the round:

| Level | Stage | What arrives |
|---|---|---|
| 1 | The 1988 board | Dice, five cards, ten shares, and owners' charters |
| 2 | The chart opens | Wind and weather, ship classes, quayside sales |
| 3 | Rough seas | Pirates, encounters, cracking on, renown, letters |
| 4 | The full race | Events, wages, loans, the tea race, the clock, the exchange, agents, hostile bids |

The pace is set by the highest human captain (`tableLevel`), so a computer captain racing ahead
never drags a learner into rules they have not reached; an all-computer table follows its
strongest. Stages change at the turn of the round, announced with a "New at level N" card. Rules
arriving mid-game are set up as they arrive (charters dealt, the commission clock restamped). The
calendar schedule is unchanged when careers are off. Panels for rules not yet in play are hidden,
the skill tree is one line until the first point, and the banner and career panel say what the
next level opens.

Three measurements shaped it:

- **At the old levelling pace a learner never saw the whole game.** A median captain reached level
  4 at round 50, and in 18 games in 100 not before the end. The early levels are quicker now:
  level 2 around round 15, 3 around 24, 4 around 37 for a median captain, and every game reaches the
  full race.
- **Quicker levels meant earlier skills, which cost ten rounds of game length** (74 to 64). Level 2
  is now a milestone without a skill point; points start at level 3 (`FIRST_SKILL_LEVEL`). Back to
  74, then 70 once charters moved into the opening.
- **A plain opening locks in an early leader.** On the 1988 board itself the round-30 share leader
  wins 71% of games. With charters held to level 2 the progression game sat at 48.5% against 40.7%
  with every rule in from the start. Hostile bids were not the lever (computer captains at the
  default difficulty never bid); charters, which carry the catch-up payment, were. In force from
  level 1: **43.7%**, inside the noise. They also give a beginner something to aim at.

Pacing, 100 seeds: the 1988 board 73, merchant 84, high seas 68, full race 70. All finish.
Verified: `npm run check` green (tea race 492,067 checks, 0 failed, including new progression
tests), the guided tour run end to end, a new game in the browser opening as the plain board and
reaching stage 2 at level 2, both modes and phone width.

### Session 17 (2026-11-08) — the captain's letters, wagers, and weather on the chart

The owner asked for the game to be more interesting still. What was left flat: captains barely
touched one another. Everybody raced the same cards, but nothing ever passed between two named
captains, and nothing personal ever landed on anyone's desk.

**The captain's letters** (`letters`, `sim/letters.ts`). About one turn in six a sealed letter
arrives at the top of the turn, good for that turn only:

| Letter | Yes | No |
|---|---|---|
| Admiralty dispatches | Lodge a bond; tie up at a named port within 8 rounds for £100 and the bond back, plus a point of renown | Nothing |
| The hands want leave | Pay £30 | Every ship sails 3 short on the next roll |
| A shipwright's slip | Copper or guns at half price | Nothing |
| A patron | £150 now, £200 back in 12 rounds, the rest taken off later landings | Nothing |
| A rival's wager | Both stakes (£50) held at the exchange; first of the two to land the card takes both | Nothing |

Stakes rise a quarter a year. Every letter is a trade-off, never free money. With eras on, the post
arrives in Era II. Unanswered letters lapse with the turn and are flagged on the end-turn button.

**Wagers and rivalries.** Both stakes go into escrow when a wager is matched, so a wager never
creates or destroys money. A card filled by a third captain, or withdrawn by the clock, calls it off
and returns both stakes; the harness asserts no wager outlives its card. Wins are kept as a
head-to-head record per pair, shown in the post panel and reported in the Gazette.

**On the chart:** drifting storm clouds over this season's stormiest legs (2 in spring, 10 in
winter), the black flag over the 10 most piratical legs, and a blue Admiralty pennant over ports you
carry dispatches for.

What measurement changed:

- **The AI forfeited half its bonds.** Accepting whenever a ship could reach the port, captains took
  8.4 dispatches a game and failed 3.5. A stricter acceptance rule barely helped, because the real
  fault was routing: ships only carried dispatches when idle. An urgency rule (the nearest docked
  ship goes when time is short) took it to **6.7 delivered against 0.9 failed**.
- **Dispatch renown, not dispatch money, shortened games.** The merchant's game fell from 82 rounds
  to 75. Cutting the reward from £110 to £80 changed nothing. Having the AI decline each letter kind
  in turn isolated dispatches, and within them the renown: at 2 points, eight times a game, ships
  reached their speed bonuses too soon. At 1 point: **79 against 82**.
- **No help to the leader.** Over 288 games each, the round-30 leader wins 35.8% with letters
  against 38.2% without.

Also: the captains table's spacing tightened, because the level column added in session 15 ran past
the narrow left column's edge.

**Open, and worth its own session:** seat 0 wins 35–45% of all-AI games where parity is 25%, with
or without any of the optional rules. Session 9 recorded turn order outweighing the difficulty dial;
it still does.

Pacing, 100–150 seeds: the 1988 board 73, merchant 79, high seas 68, full race 80–83. All finish.
Verified: `npm run check` green (tea race 525,019 checks, 0 failed), `npm run test:api` 325 passed,
browser in both modes and at phone width, dispatches accepted from the letter.

### Session 16 (2026-11-08) — the guided run

The how-to-play page (`pages/Tutorial.tsx`) was the only onboarding this game had. It is a good
reference and it stays, but it is a page a new captain reads *instead of* playing, and it teaches
the one thing hardest to learn from prose: that a commission names a buyer and never a seller, so
the whole first move is a sourcing decision the card will not make for you.

`components/GuidedTour.tsx` teaches that by making the player do it. It spotlights one real control
at a time, waits for the game state to say the player used it, and runs the full loop on their own
live game — roll, pick the commission, lay off a course to a port that actually stocks the good,
cast off, sail, load, fill the hull, run it home, land it, buy a share. Fourteen steps, all of them
real actions with real money.

**The route is computed, not scripted.** Niccolò's tour hardcodes Bruges→Antwerp with cloth because
that campaign has one fixed starting market. This game cannot: Liverpool sells only cloth, the five
commissions are dealt from nineteen goods, and on most new games there is no commission the home
port can load for. `planFirstRun` scores every live commission against every port that sells its
good, on total distance, filtered by what the captain can afford, and the step list is built from
the plan — the three sail-to-the-seller steps appear only when the cargo has to be fetched, which
is usually.

Four things the browser found that the typechecker and the harness could not — and the first is
the one worth remembering, because nothing static could have caught it:

- **A ship arrives at the end of a turn, and the quay is dead until the next roll.** Every control
  in the Orders panel and the counting house is driven by `canAct`, which is false in the roll
  phase. So the step *after* an arrival was always reached with a roll pending, and the tour spent
  that turn pointing at a disabled button. Unattended, the ship then sat at the quay while the
  rivals played the game out around her — a tour that looked finished in the logs and was in fact
  stuck on turn four. Those steps are now wrapped: while a roll is pending they point at the roll
  and say why, and their own completion is untouched, because rolling is not what finishes them,
  it is what makes finishing them possible.

- **A step that reads true before the run begins skips the welcome card.** "Land the cargo" was
  satisfied by an empty hold, which is the state the tour starts in. Opening on the first step that
  is not done is now a *prefix* scan — walk forward, stop at the first unfinished step — so a
  predicate that is only honest about the state it is actually reached in cannot mislead it.
- **A step that can un-complete itself is a step the tour sticks on.** The commissions board toggles
  focus, so clicking the card twice undid a finished step. Latched.
- **A smooth `scrollIntoView` leaves the ring behind.** Measured drift of up to 275px between the
  spotlight and the control it was pointing at, because the element was still moving when it was
  measured. Instant scroll, re-measured synchronously; checked at zero drift on every step.

Verified by driving every step in a real browser across several seeds — both the sourcing-leg
shape and the rarer load-it-where-she-stands one — clicking whatever control the card points at
(it carries `data-tour-target` for exactly that), with no console or page errors, plus
`npm run drive:tea` at 369,678 checks and a clean typecheck.

### Session 15 (2026-10-24) — captain careers and eras: a game that ramps up

The owner asked for an RPG element and for play that ramps up over time. Read both ways: the
captain grows in power, and the world grows more demanding. Both optional, both off in the 1988
board.

**Captain careers** (`career`, `sim/career.ts`). Experience from landing lots (2 each), first home
(+3), the tea race (10 / 5), charters (6), encounters taken up (2), storms and pirates weathered
(1). Levels at 25, 60, 110, 175, 255, 350, 460, 590, each with a skill point. Nine skills in three
branches, each learned in order:

| Seamanship | Trade | Command |
|---|---|---|
| Weather eye: storm setback halved | Haggler: lading 4% cheaper | Bosun: repairs half price, wages £1 a ship less |
| Driver: cracking on +1, no cape risk | Factor: charters pay £20 more | Gunner: every ship sails as if armed |
| Navigator: +1 point every ship every roll | Merchant prince: first home pays £8 more a lot | Commodore: a third charter |

Merchant prince's bonus is paid on its own log line, never folded into the delivery, so the card's
payout stays exactly what the card says and the harness audits it as it always has. Computer
captains spend every point at once down the branch that suits their temperament.

Three measurements shaped it:

- **Levelling was too fast.** The first thresholds had captains at level 3.5 by round 30 and 6.2
  by the close, so most owned all of Seamanship, a point of speed everywhere, long before the late
  game. Doubled: now **2.3 at round 30, 4.3 at the close**, so the top of a branch is a late prize.
- **The money skills shorten games.** With no skills learned, careers left the merchant's game at
  90 rounds; Haggler alone took it to 84, Bosun to 86, everything to 78. Trimmed Haggler 6% → 4%,
  Factor £30 → £20, Merchant prince £12 → £8: now 82 (150 seeds), full race 81 against 88.
- **Levelling did not hand the leader a runaway.** Learning from the charters session, the comeback
  term went in from the start: experience is worth 15% more per share behind the leader. Over 293
  games each, round-30 leader wins **38.2% with careers, 36.9% without**, inside the noise.

**Eras** (`ramp`, `sim/eras.ts`). The game's chosen rules are kept as `rampPlan`; `hazards` holds
only those in force. Era I (rounds 1–12), *Fair winds*: trade and the wind. Era II from round 13,
*Rough seas*: pirates, encounters, cracking on, world events. Era III from round 31, *The race is
on*: the tea race (its year-two race opens the same round), the commission clock, hostile bids. The
economy rules are in force from the start, since they carry state from round one. Only rules in the
plan ever arrive. Cards face up when the clock arrives are restamped to that round; otherwise the
first round of Era III would have withdrawn the whole board at once. On its own, eras lengthen the
high seas game slightly (69 → 73), as holding dangers back should.

**Interface:** a career panel with a ship's-wheel level badge, experience bar and an illustrated
skill tree you click to learn; an era timeline under the season banner saying what arrives next; a
level column in the table; era and promotion cards; both in the Gazette.

Pacing, 100–150 seeds: the 1988 board 73, merchant 82, high seas 73, full race 81. All finish.
Verified: `npm run check` green (tea race 450,229 checks, 0 failed), `npm run test:api` 233 passed,
browser in both modes and at phone width, a skill learned by clicking the tree.

### Session 14 (2026-10-24) — charters, renown and the Gazette

The owner asked to make the game more interesting still. Three things were flat. Every captain
wanted the same card every turn, so the table converged on one plan. Ships were interchangeable.
And rival turns resolved in an instant, so the race was hard to follow.

**Owners' charters** (`charters`, `sim/charters.ts`). Two personal objectives per captain: land six
lots in a named region, be first home on three cards, land five lots of one good, trade into five
regions, place in a tea race, run a fleet of three. Paid on completion and replaced at once with a
kind she does not already hold. Progress is recorded by the reducer at the moment of the event,
never rebuilt from the trimmed log. Charters are public, so reading a rival's is part of the game.
The AI adds a charter's share of value to its run scoring (`charterValue`), so captains' plans pull
apart.

Two measurements shaped them:

- **Rewards were cut twice.** At £120–£200, captains completed eleven or twelve a game (about £2,000
  of new money), the merchant's game fell from a median of 101 rounds to 69, and one full race was
  won in ten. Now £45–£75. Cutting further barely moved length, so the remaining shortening comes
  from captains steering better, not from cash.
- **Flat rewards favoured the leader.** Over 300 seeds, the round-30 share leader won 44.8% with
  the new rules against 40.0% without, and charters alone were the cause (renown alone matched the
  baseline). They pay whoever trades most, and the leader trades most: the hostile bid's lesson
  again. A charter now pays £20 more for every share its holder trails the leader by
  (`charterReward`). Re-measured over 282 games: **39.7% against 40.0%**, neutralised.

**Ship renown** (`renown`). First home on a card +1, a tea race win +3, second +1, capped at 15. A
smart ship (6) sails a point faster every roll, a famous clipper (12) two. Stars on the fleet panel
and over the ship on the chart. On its own it leaves pacing and the leader's edge where they were.

**The Shipping Gazette** (`components/ShippingGazette.tsx`, presentation only). At the top of each
human turn, everything the rest of the table did since your last turn as a front page: an editor's
headline and news in brief, weighted (a tea race win outranks a claim, which outranks the biggest
delivery). The pop-up cards now stand aside for anything the paper prints, so a rival's turn is
reported once, not twice.

Pacing, 100 seeds per preset: the 1988 board 73 (unchanged), merchant 90, high seas 69, full race
86. All 400 finish. Both new rules are off in the 1988 board; merchant and full have both, high
seas has renown.

Verified: `npm run check` green (tea race 685,602 checks, 0 failed), `npm run test:api` 233 passed,
browser play-through in both modes and at phone width.

### Session 13 (2026-10-24) — the arrears trap, and finishing seamanship

Worked from an explicit list of eleven items, all closed.

**The stall was a debt spiral, not the share market.** Session 12 recorded the three unfinished
full-race games as the share-market endgame. Tracing them showed every stalled table had captains on
£0 with three ships and thousands in arrears. Two causes compounded. The AI borrowed to pay the
interest on what it had already borrowed: one captain carried £2,000 against a single ship, whose
interest alone outran anything that ship could earn. And the rules had no exit: with nothing aboard
and nothing in hand a captain cannot buy a lot, so cannot earn, so falls further behind every round.
**A human could reach that state too**, so the fix is partly a rule.

- **`SELL_SHIP`** (authored, §2.2's reasoning applied to hulls): a docked ship sold to the yard at
  half her price, fittings and cargo thrown in, the proceeds paying arrears first. Only when wages or
  loans are on, since those make the trap, so the 1988 board is untouched. Never the last ship.
- **AI borrowing cap:** never more than a hull's price per hull.
- **AI distress rule:** in arrears, broke and nothing under way, sell the least valuable docked hull,
  or a share if she has only one ship.

100 seeds per preset, all AI, before and after:

| Preset | unfinished | median | p90 |
|---|---|---|---|
| The 1988 board | 0 → 0 | 73 → 73 | 108 → 108 |
| A merchant's game | 0 → 0 | 98 → 101 | 152 → 156 |
| The high seas | 0 → 0 | 70 → 70 | 102 → 102 |
| The full race | **3 → 0** | 95 → 107 | 166 → 167 |

**Free-play captains now use seamanship** (they had ignored it). The first cut cost them money: the
racer temperament drove every laden ship every turn, about one throw in six cost a £40 repair, and
median final cash fell from about £300 to £247. Cracking on is now only for a ship one die from port
or in the race, which also applies to the classic game. Free play is back to £316. Note the design
log's older £1,849 free-play figure predates wages being on by default; with wages the baseline is
about £300.

**Fairness, 150 seeds each, full race:** round-30 share leader wins 44% with seamanship on and 41%
with it off; seat 0 wins 31% and 34%. Both differences are inside the ±8-point noise, so the new rules
do not measurably favour the leader. A captain who won a tea race went on to take the company about
half the time against a 25% baseline, which most likely means strong captains win races rather than
races making winners. Worth watching once humans play it.

Also: an end-of-turn warning for unanswered encounters (`offersAwaiting` in `attention.ts`); tea race
honours stored on each captain (`teaRaceWins`, `teaRaceSeconds`, since the log is trimmed) and shown
in the table and on a victory screen that now carries final standings; ships glide along their legs
on the chart (skipped on the Pacific seam, off under reduced motion); a banner on the lobby, a ship
on the handover card and a vignette beside every optional rule in how-to-play; chronicle colours for
the new log kinds. The harness now asserts the new rules actually happen in AI play (races
contested, spar rate 10–30%, encounters offered), that every race placing falls inside its window,
and covers the ship sale. A pre-existing phone-width overflow in the shipping exchange rows is fixed.

Verified: `npm run check` green (tea race 486,252 checks, 0 failed; fewer than session 12 only
because games are shorter now that none stall). Browser-checked at 390, 820 and 1400 wide in both
modes with no horizontal scroll. No `api/` change this session.

### Session 12 (2026-10-24) — seamanship: the turn gets a second dimension

The owner's report: "game play currently feels quite one-dimensional", plus a request for more
graphics. The diagnosis was structural, not a missing rule. **A ship at sea had no decisions at all.**
`ROLL` advanced her and that was her whole turn, so most of a fleet spent most of a game as spectators,
and every turn collapsed to "roll, click a port". Three switches, all off in the 1988 board
(`sim/seamanship.ts`, constants at the foot of `rules.ts`):

| Switch | What it adds | Presets |
|---|---|---|
| `teaRace` | Every summer (round 7 of each 24-round year) tea loaded at Foochow, Shanghai or Hong Kong is the new season's. First ship to tie up in London with it takes £150 and 3x tea's reckoning a lot; second £75 and 2x. Lands itself on arrival. Open 18 rounds or until two have placed. | merchant, high seas, full |
| `pressSail` | `CRACK_ON`: any ship, once a turn, throws one more die. At sea she runs it at once; in port it adds to her wind. A 1 (1–2 rounding a cape) carries away a spar instead: nothing gained, −2 every roll until `REPAIR_SHIP` (£40 at a quay). | merchant, high seas, full |
| `encounters` | About one ship-turn at sea in seven meets a derelict, castaways, a country trader or a pilot. Each is a choice (`RESOLVE_ENCOUNTER`) that lapses at the end of the turn. | high seas, full |

The race is the namesake made literal: the one contest a year the whole table can see coming and
plan towards. It is deterministic, a date in the calendar and never a draw, so it keeps running
through a declaration. The AI reasons about it as a virtual card (`raceCard` in `ai.ts`), so its one
scoring routine weighs the race against the five face-up commissions with no second brain. A lot
carries `season` and only that year's tea answers that year's race.

**What the harness caught, and it was not in the new rules.** With encounters on, 8 games in 100
spiralled into wage arrears and never finished. The cause was an old AI blind spot that salvage made
common: a ship holding *one* unwanted lot was neither empty enough for the "go hunting" branch nor
full enough for the "clear the hold" branch, so she sat in port for the rest of the game. One trace
showed three ships idle from round 20 to round 120. Fixed in the AI, not the rule: a ship with spare
slots and nothing aboard worth steering for now hunts work for the empty ones. That also fixed the
baseline. With all three new switches off, 100 seeds went from 1 unfinished, median 64, to
**0 unfinished, median 89, max 190**. The AI also now declines salvage nobody would pay for.

Pacing, 100 seeds per preset, all AI:

| Preset | unfinished | median | p90 |
|---|---|---|---|
| The 1988 board | 0 | 73 | 108 |
| A merchant's game | 0 | 98 | 152 |
| The high seas | 0 | 70 | 102 |
| The full race | 3 | 95 | 166 |

**Still open at the time:** the full race's three unfinished games. Diagnosed and fixed in session 13.

**Graphics** (`components/Art.tsx`, all inline SVG, line work in `currentColor` so every piece
follows light and dark mode): real dice faces for every roll and the crack-on die; ship profiles
per hull class, with a broken topmast when damaged and a gold pennant when racing; engraved
vignettes on every event card (the emoji glyphs are gone); a Tea Race panel with a race-course
graphic placing every runner by her distance from London; a Seamanship panel for encounters,
cracking on and repairs; and on the chart a sea swell texture, a compass rose, a title cartouche,
top-down clipper hulls with braced yards and cargo pips, tea chests on the China ports and a
chequered flag over London while a race runs.

Verified: `npm run check` green (tea race 543,686 checks, 0 failed); `npm run test:api` 233 passed;
browser play-through in both modes. The pilot put Cutty Sark on a reef and she still came second
home for £435.


### Session 11 (2026-08-22) — free play made reachable, and a silent transport bug

Voyage mode was built the session before. Checking whether it was actually *playable* found something
much larger.

**`useGameCloud.createGame` sent four fields and dropped three.** name, humanNames, aiCount and seed
went over the wire; `rules`, `hazards` and `difficulty` did not. Because the sign-in gate means every
real player takes the cloud path, that means free play was unreachable, all eleven rule toggles were
ignored, all four presets were ignored, and the difficulty dial did nothing. **The settings screen
worked perfectly and changed nothing.** Everything built behind a toggle across several sessions had
never once applied for a signed-in player.

**Steady Eddie had the identical bug** — its lobby was passing hazards and difficulty and its cloud
path was discarding both. Niccolò is clean.

The general lesson, and it is the important part of this session:

> A settings screen wired end to end in the local path and truncated in the remote one fails
> **completely silently**. Nothing errors, nothing logs, the UI reflects the choice back at you, and
> the game ignores it. **The harness cannot catch this class of bug at all**, because it calls
> `createInitialState` directly — the gap is in the transport, not the sim. The only thing that finds
> it is following a setting from the click to the state it produces.

Both endpoints now validate rather than trust the body: enumerated values for `rules` and
`difficulty`, and `hazards` rebuilt key by key from an explicit switch list, so nothing unrecognised
reaches the sim and anything malformed falls back to the default. Checked directly — unknown strings,
numbers, objects and null all yield an ordinary game, and a body carrying `__proto__`, a bogus key and
`wages: 'yes'` sanitises to the booleans it actually set.

With that fixed, free play needed finishing rather than building. It had been offering a company that
does not exist in it: the counting house sold shares and invited a declaration the reducer silently
refused, under a headline telling you to collect six of them; the top bar and standings reported a
share count permanently at zero; the end screen announced somebody had carried the company. All of it
now reads **worth** — the same `assetValue` the reckoning settles on — and the share machinery is
hidden rather than disabled.


Kept here rather than in `PROGRESS.md`, which is Banco di Niccolò's own record and titled as such.

### Session 1 (2026-08-02) — the vertical slice

Shipped: the package, the API and cloud saves, the portal wiring, the full classic ruleset, computer
captains, local hotseat, the chart, and the whole UI. Playable end to end and deployable.

Decisions taken with the owner before building: keep the 1988 rules faithful now and document
Voyage mode for later; ship both AI rivals and hotseat; a stylised board chart rather than the
real-coastline pipeline Niccolò needed several sessions of rework to get right; the name.

Two chart treatments were mocked up as a throwaway Artifact — with real port coordinates and real
legs, not a sketch — before `MapView.tsx` was written. Both palettes live in `src/theme.ts` and
`CHART_STYLE` picks between them, so the choice costs one word either way. **The owner chose
`printed`** — the pale one, which reads like an actual board on a table.

Bugs found and fixed during the build, all by measurement rather than by looking:

| Found by | Bug |
|---|---|
| Harness | The share deadlock, the buy-out oscillation, and the 10,850-transaction rotation (§2.1) |
| Harness | The £10 softlock on a winning majority (§2.2) |
| Harness | Computer captains dumping cargo more often than landing it (§4) |
| Deck audit | Indigo had no deliverable route anywhere in the game (§3) |
| Deck audit | Liverpool sold nothing, so turn one was always "sail elsewhere" (§3) |
| DOM label-collision check | Calcutta's and Hong Kong's labels overlapped on the chart |
| Browser play-through | The contract highlight ring swallowed clicks on the port beneath it |
| Browser play-through | Clicking your own port read "No sea route from Lisbon to Lisbon" |
| Browser play-through | The sidebar pushed the chart off screen, making "click a port" impossible |

### Session 9 (2026-08-16) — the exchange, and how hard the rivals play

**The shipping exchange.** Three companies priced off cargo actually landed in their waters.
Investments only: the ten shares of a captain's own company remain the sole route to a win, at the
owner's direction, because a second majority race would put the whole endgame back in play.

The first price model was a decoration — **zero computer trades across 20 games**. Volume is never
negative, so a price could rise on trade and drift back toward base but never below it; nothing was
ever cheap and "buy low" could not fire. **A price has to be able to disappoint.** There is now an
expected volume a company must clear merely to hold its price. Widening the swing from a 0.93–1.14
band to 0.85–1.86 took it to 98 trades.

**Difficulty.** Every handicap is knowledge or discipline, never dice — asserted, by checking that a
gentle and a hard table roll identically. Gentle ignores rivals and the wind chart, never fits out or
bids for shares, clogs her hold, hoards cash instead of buying shares, and overbuys hulls.

The measurement matters more than the feature. One strong captain against three of each level, 150
seeds: **48% / 45% / 41%**. Monotonic and real, but only a seven-point spread — and seat 0 takes 41%
against *equal* opponents where parity is 25%, so **turn order is worth more than difficulty is**.
Pushing the gentle handicaps harder barely moved it.

Two things follow, and they matter more than any further tuning:

- **This game carries a lot of variance** — 2d6 movement, storms, piracy, events, card draws — which
  caps how far any skill gap can show. Do not expect a difficulty dial to produce a 20-point swing
  here; the dice will not allow it.
- **The owner's "the AI wins 95% of the time" needs reframing.** Against three rivals, *some* rival
  winning is the expected outcome three times in four even at perfect parity. 95% against a 75%
  baseline is a modest gap, not a wall. **Rival count is a bigger difficulty lever than the dial.**

Difficulty is stored per captain as well as per table, because with one shared setting every seat is
handicapped identically and the win rates only report seat order.

### The toggle count was the problem — four named games now (2026-08-16)

**Done.** `PRESETS` in `rules.ts` carries four, each a *different kind* of game rather than more or
less of the same one:

| | what it adds | median | final cash |
|---|---|---|---|
| **The 1988 board** | nothing — the published rules | 81 | £2,563 |
| **A merchant's game** | economics only; no randomness but the dice | **99** | £1,457 |
| **The high seas** | danger and a changing world; money stays simple | 65 | £2,006 |
| **The full race** | everything | **61** | £1,133 |

Measured over 30 seeds apiece; all four reach a winner every time.

Note the last row, because the blurb said the opposite until the numbers were checked: **everything
on is the *shortest* game, not the longest.** Expiring commissions force turnover far harder than
wages slow it down. Worth remembering when adding any future switch — "more rules" does not mean
"longer game", and the two levers pull opposite ways.

The lobby was refactored alongside it. Ten `useState` booleans with the preset comparison hand-written
in three places became one `hazards` object and a `SWITCHES` table; the checkbox list and the
preset-matching are both generated from that table, so an eleventh rule is one row rather than six
edit sites. The harness asserts every preset states every switch explicitly, so a new rule can never
leak into the faithful game by omission.

### The old note, kept because the reasoning still applies

Eleven independent switches. They interact in ways only measurement reveals — wages starve the hostile
bid because bids cost money; deadlines *shorten* the games wages lengthened. **Recommendation: curate
three or four named presets as the front door** (the 1988 board; an economy game; everything on) and
keep the individual switches as tinkering behind them.

And the honest limit on all of it: **every number in this game has been tuned against AI-versus-AI
play.** The harness can measure length, termination, win concentration and price bands. It cannot
measure whether a game is enjoyable, and nothing here has been calibrated against a human yet.

### Session 8 (2026-08-16) — insurance, and four new systems

Six things, all toggleable, all off in the 1988 preset. The owner's questions were "what does
insuring do", "shouldn't insuring have a cost", and "what else can we do to make gameplay dynamic,
longer and more complex".

**Insurance was a tax.** It had a cost — 4,507 premiums totalling £29,715 over 20 games — and
returned £8,343. **28p in the pound.** Three causes: the button showed no price and the previous
session had stripped premium notices out of the event cards as noise, so nothing surfaced the charge
at all; the minimum premium applied to an *empty hull*, so most of those charges insured nothing;
and the rate was set by eye rather than against the measured hazard. It is a cargo policy now —
nothing aboard, nothing to pay, nothing covered — swept against the harness to about 0.9 in the
pound, deliberately a shade under fair because the reason to buy is variance, not return.

**Quayside sales.** Cargo can be sold off at a loss rather than dumped for nothing. Pricing it off
`priceAt` at both kinds of port inverted the decision the mechanic exists for, because `priceAt`
gives a notional price to any port for any good and a port that ships little carries a scarcity
premium — Callao paid 43 for tea against Foochow's 40, for a good it has no buyer for. A quay that
deals in the good now quotes locally; one that does not is a flat distress price.

**Crew wages** are the big lever on length, and the first attempt destroyed the game. At £26 a ship
only 4 of 20 seeds finished, captains ended on £42, and the table spent 38,525 turns in arrears. A
captain earns about £50 a round; a bill near that is not pressure, it is an ending. At £5 a ship plus
£2 a laden slot every seed still finishes and the median goes 84 → 126. Arrears rather than
bankruptcy, because eliminating a player would interact badly with a share market that needs everyone
to keep holding shares.

**Loans** at 2.5% a round against ships and shares, netted out of asset value. The ceiling needed a
floor under it: at 60% gearing a single £250 hull is £150 of credit, rounding down to nothing — so
the captain the facility exists for was the one who could not use it.

**Deadlines** make games *shorter*, which was the surprise. A captain who can see a card will lapse
before she reaches it just picks a nearer run, so throughput rises: an 18-round life took the median
from 126 to 97. 24 rounds keeps most of the length the wage bill bought.

**Ship classes.** A dominance check in the harness caught a real bug — the Indiaman was priced at
£400 for £120 of guns and a speed penalty, strictly worse than arming a clipper yourself. She is £300
now, undercutting the armed clipper by £70. The check has to compare net of built-in fittings.

Two general lessons:

- **Measure what a mechanic returns before assuming it is balanced.** Insurance had been in the game
  for four sessions paying 28p in the pound, and nothing about reading the code said so.
- **Size an economic cost against measured income, never by eye.** Both the wage bill and the
  insurance rate were an order of magnitude out on the first pass, in opposite directions.

Cumulative effect on the owner's original complaint: the round-30 share leader went from winning 10
of 20 games to **4 of 20**, and captains shut out of the share market entirely now sometimes recover
where before they never did.

### Session 7 (2026-08-15) — the way back in, and ships left standing

Two owner reports, both about agency.

**"If you fall behind in shares, there is nothing you can do to win?"** Very nearly yes, and the code
already admitted it: `canBuyOut` requires the buyer to hold at least as many shares as the seller,
and nobody holds fewer than zero, so once the bank empties a captain on nothing is locked out for
good. Its own comment called the cost "real and deliberate". Measured: two captains across 20 seeds
finished the bank-emptying round holding nothing and **neither ever won**; one of them, in
`levanter`, ended on £27,623 — the richest on the board and unable to make a single share move.

The fix is the **hostile bid**: buy a share off anyone, including the leader, whatever your own
holding. Priced off two compounding terms — how much the buyer already holds, and how many bids
anyone has made this game (which doubles each time).

Getting it right needed measurement twice over, and the first version was wrong in an instructive
way. Priced **flat**, a hostile bid is just a machine for turning money into shares, so it is won by
whoever has the most money — and the captain leading at round 30 leads because they have been trading
well, so they are also the richest. A/B over 20 identical seeds:

| | round-30 leader wins | lead changes after r30 | median rounds |
|---|---|---|---|
| No hostile bid | 50% | 16 | 83 |
| Flat price | **65%** | 49 | 78 |
| Priced on the buyer's holding | **45%** | 155 | 99 |
| …and doubling per bid (shipped) | **35%** | 97 | 89 |

**An expensive comeback mechanic favours the rich, and the rich are usually the leader.** Charging on
the buyer's own holding fixes it at the root — a captain with nothing pays £180 for a way in, while
the captain going from five to a winning six pays the most anyone pays.

The escalation rate was picked the same way. 1.6× churned harder but ran 19% long; 2× is lowest on
leader-conversion *and* back to a normal median with a tighter worst case. 1.8× was worse than both,
which is the useful reminder that at 20 seeds these figures carry about ±10 points of noise — 2× was
taken because it wins on all three axes at once, not on any one of them.

Termination is the thing this move puts at risk, since a bid from a captain holding fewer shares than
the seller *lowers* the sum of squares that the ordinary buy-out's proof depends on — precisely the
oscillation that once produced a 10,850-transaction game. What replaces the proof: bids double in
price globally, so they are bounded by cash and settle at about five a game; sum-of-squares is
non-decreasing everywhere else. Bounded rather than proven, which is why the harness asserts the
count stays small instead of trusting the algebra.

Victory stays **share-only** at the owner's direction. The existing rule where a *failed* claim
resolves on asset value is untouched, because that happens at the close of the countdown — inside the
sabotage window.

**"There should be a reminder when boats are stuck at port."** `sim/attention.ts`, and the signal
turns out to be exact: `ROLL` writes `sailPoints` for every ship and sailing spends it down, so a
docked ship still holding points is precisely one that was rolled for and never sent anywhere. No log
scanning. The fleet panel marks her "awaiting orders", and `End the turn` becomes one extra
click naming her and what she could be doing — never a block, because waiting in port for cash or a
better card is a real move.

The judgement lives in `sim/` rather than the component on purpose: a warning that nags about a ship
with nothing to do is worse than none, because it trains you to click through. So the *hints* are
what the harness tests — a full hold is told to sail rather than to shop, a shut port is named as the
reason, a penniless captain is told she can afford nothing.

One bug worth recording, because typechecking cannot catch it: the new hooks were first placed beside
the code that used them, which is **after** `GameScreen`'s `if (!state)` bail-out. Hooks after an
early return render conditionally, React counts them, and the whole screen died with "rendered more
hooks than during the previous render". Clean `tsc`, clean harness, blank page. Only the browser
found it.

Verified: 421,554 assertions, 0 failed, all 20 seeds reaching a winner, min 63 / median 89 / max 135.
Browser-verified end to end: the idle warning fires and clears correctly, and a bid of £180 took a
share off the leader with £54 destroyed in brokerage.

Still open: the two AI captains who hold nothing when the bank empties still won 0 of 2, because the
AI only reaches for a bid *after* the bank is dry. A human is not so restricted, but the AI could
probably use it earlier.

### Session 6 (2026-08-10) — phase 2: sourcing becomes a decision

Two changes, and the first one turned out to be a discovery rather than a change.

**Cards name a buyer, never a seller.** The owner remembered the board game not making you buy at a
named port. Before touching anything I tested it: a ship at Bombay, loaded with opium, landed it on a
"Calcutta → Foochow" card and was paid the full 4×. `doDeliver` has only ever matched the good and
the destination, so **the source lock was never implemented** — the card's label was the only thing
enforcing it, and only on the player. The owner was right about the board game *and* about this
codebase; the UI was lying about the rules. So the work was to stop it lying: `Contract` lost its
`source`, card keys went to `good|destination` (three-part keys still parse, so existing saves keep
their draw pile), and the deck's distance cap became a reachability test rather than a property of one
named pair.

The AI changed most, and improved: it now costs the whole out-and-back for every port stocking the
good instead of being told where to load. Pacing went from min 35 / median 88 / max 151 to
min 49 / median 73 / max 123 — faster and much tighter, because nobody treks past a nearer supplier.

**Prices vary by port**, derived from the content rather than authored: a volume discount for
entrepôts, plus a fixed per-quay idiosyncrasy, banded 0.78–1.22 of the card's reckoning.

That change carries a trap worth recording, because it is easy to write by accident and it inverts the
whole game. Payout was `lot.paid × multiplier`. Leave that as it is once quays disagree on price and
**the cheapest port earns the least**, so the correct play becomes "always buy at the dearest quay" —
nonsense, and it would have looked like working code. Payout is now reckoned on the card's stated
price per unit; what the quay charges is the margin. The harness asserts the direction outright:
buying at the cheapest seller must net strictly more than the dearest, by exactly the price
difference. Two more general lessons from this session:

- **Test the belief before implementing it.** An hour's worth of change turned into a five-line probe
  and a much better commit message, because the rule I was about to "add" was already there.
- **When a derived quantity changes meaning, re-check every formula that consumed it.** `lot.paid`
  went from "the card's price" to "what this quay charged" without changing type, so nothing broke and
  everything reading it silently changed meaning.

Verified: 370,788 assertions, 0 failed, all 20 seeds reaching a winner. Browser-verified against a
pre-change round-41 save: it loads clean, cards read "wanted at London / load at Rio de Janeiro,
Zanzibar, Batavia", and Liverpool asks £52 for cloth reckoned at £45.

### Session 5 (2026-08-10) — phase 1: the event deck

Shipped the whole of phase 1 above: the event card, the five-kind world event deck, and the news
banner. No rule changed for anyone playing with `events` off.

Four bugs, all found by the harness or the browser rather than by reading:

- **Insurance premiums drowned the card surface.** A standing policy writes a premium line at every
  cast-off; promoting log kinds wholesale to cards buried a storm under three identical notices about
  paperwork. Notability is now a predicate, not a list of kinds: only an actual payout is news.
- **The cards covered the orders panel.** Floating bottom-right put them squarely over the one column
  you click. They live bottom-left now, over the exchange, which is read rather than operated.
- **Gating the round-turn on the declaration froze expiry**, so events in force when somebody
  declared never retired. Only *drawing* belongs outside the endgame; retiring news never does.
- **An unpayable premium could imprison a ship for good.** `SAIL_TO` charged the premium at cast-off
  and refused the whole voyage if the captain could not pay — sound reasoning ("better than sailing
  uninsured while believing you are covered") with a fatal consequence. The harness found a captain
  holding a *winning* six shares with two lots of opium aboard, orders for Shanghai and £1 in hand:
  every cast-off rejected, so she never sailed, never sold, never reached the £750 the win also
  needs, and could not be raided because a forced buy-out requires the buyer to hold at least as many
  shares as the seller and she held the most. Four hundred rounds tied up at Bombay. **An unpayable
  bill must never be able to hold a ship alongside.** The cover lapses instead, which is also what
  really happens. This one was latent long before the event deck — longer games merely reached it.

That last bug also exposed a second latent one: the AI's softlock escape (`SELL_SHARE` when too poor
to buy the cheapest lot) sat *after* the sailing branch and was therefore unreachable, because a
captain with ships always finds some card worth steering for. It now comes first. A majority you
cannot turn into £750 is worth nothing.

Verification: 391,352 assertions over 20 seeds, 0 failed. Pacing min 35 / median 88 / max 151 —
indistinguishable from before the deck, so the added variety costs no length. Browser-verified:
banner, cards, retirement notices and expiry all observed in one six-round game, and the orders panel
stays clear.

### Session 4 (2026-08-05) — the real rulebook

The owner supplied a compiled rules manual for the actual 1988 game, which invalidated six authored
rulings at once (§1). Correcting them was the most productive change the game has had:

- **Three cargo slots** answered the "flat gameplay" complaint directly, and roughly doubled
  throughput — median game 155 rounds → **87**.
- **The scaling share price and the sabotage window** fixed a genuine dead end the owner spotted:
  the bank sold out by round 37–63 of a ~155-round game at a flat £120, after which a captain on
  zero shares could never buy in, because a forced buy-out requires already holding as many as your
  target. Six shares now cost ~£1,600 across the whole game.
- **A failed claim ending the game on asset value** means out-trading the table is a real route to
  victory, so nobody is locked out by the share race.

Also this session: mid-voyage redirect, the three-column board (exchange left, chart centre, controls
right), rival ships made legible with wakes, captain names and cargo pips, a RivalFleets panel, and
two lobby presets.

**A methodology note worth keeping.** Half a session was spent diagnosing a "stuck game" against a
working tree where an in-progress rename had left `actions.ts` uncompilable. `tsx` transpiles without
typechecking, so every game looked broken for reasons unrelated to the bug being hunted. **Typecheck
before trusting any measurement taken mid-refactor.**

### Session 3 (2026-08-03) — weather, wind, piracy, and a stuck endgame

Two bugs made a live game look like it would never finish. The declared-majority countdown ran for
twelve complete table **rounds** — forty-eight turns at a four-captain table — because "the game
lasts for 12 more turns" was read as rounds; it is twelve individual turns, which is both shorter and
more faithful. And the AI declared on money it did not have, failing and re-declaring: **five
declare-and-lapse cycles in one 91-round game**, each putting the countdown banner back at full.
It now declares only holding the £750, and protects that cash once it has. One declaration per game,
zero lapses, across twenty seeds.

Then weather, wind and piracy — see §5a.

### Session 2 (2026-08-03) — owner feedback

- **Printed board palette selected.** `CHART_STYLE = 'printed'`. The zoom buttons had hardcoded
  dark-chart colours and became a black box floating in a pale ocean; they are palette-driven now.
- **The chart wraps** (§3). Found by the owner asking to "sail around the world" — the graph always
  allowed circumnavigation, but four Pacific legs were drawn backwards across the whole sheet, which
  made the map look like a wall. Verified numerically: the longest drawn leg went from 1164px to
  652px, and no leg now spans more than half the chart.
- **The port trade table is on the board at all times** (`components/PortLedger.tsx`), under the
  chart, the way the printed board carried it round the map edge. Sells and buys are separate views;
  a filled chip means a face-up commission wants that good from that quay; clicking a port lays off
  a course exactly as clicking the chart does. The chart is no longer sticky, because the table is
  part of the same column and has to scroll with it.

Three of those — the label collision, the click-swallowing ring, and the sticky map — are the same
lessons Niccolò's map taught, arriving again in new clothes. The label check in particular is worth
rerunning after **any** change to port coordinates or label sides: it is a pairwise bounding-box
test on the rendered labels, and it catches what a screenshot does not.

---

## 9. Attribution

Rules are adapted from Ocean Trader (Clipper Games Ltd, 1988). This is an original implementation
with an original name, original content data and a substantial number of authored rulings where the
source rules are undocumented; it reproduces no text, art or components from the published game.
