# NICCOLÒ RISING

> **Retired 2026-12-20.** The game was closed out and its code removed from the portal
> (`packages/niccolo-rising`, its route, build and harnesses); `/rising/` now redirects to the
> welcome page and existing saves were left in the database unread. This document is kept as the
> record of what was built. The code is in git history before that date.
## Game design and build specification
### Personal project. Private use only. Never to be distributed, published, hosted publicly, or sold.

---

## 0. What this is

A persistent, real-time, text-and-panel RPG in the shape of *Torn*, set in the world of Dorothy
Dunnett's House of Niccolò (Bruges, 1460 onwards). Where *Banco di Niccolò* puts the player at the
head of a bank and moves the world a week per turn, *Niccolò Rising* puts them in the street as a
nobody with a name, and moves the world in **real time**: bars refill while you are away, a course at
Louvain takes hours of wall-clock time, a journey to Trebizond is a journey you come back to.

It is a sibling app in the monorepo (`packages/niccolo-rising`), served at `/rising/`, sharing the
portal's account system, the `games` table (`game = 'niccolo_rising'`) and the visual palette. It
reuses Banco di Niccolò's world (cities, goods, houses, cast) as content, not as code: the two
simulations are different shapes and are not entangled.

Name: *Niccolò Rising* is the first novel's title, and the arc of the game is that novel's arc: the
dyeworks apprentice who becomes someone the city cannot ignore.

---

## 1. Design pillars

1. **Time is the resource.** Every meaningful verb spends something that only time gives back:
   Energy, Nerve, a course's hours, a voyage's length, a spell in the Steen. The game is played in
   short sessions spread across a day, which is the Torn rhythm.
2. **Build, then spend.** Battle stats are trained, never bought. Schemes grow the skill that makes
   the next scheme pay. Courses unlock verbs rather than numbers where they can.
3. **Claes's city.** Content comes from the novels: the Charetty dyeworks, Astorre's company, the
   Medici branch, the Steen, the St Pol vendetta, the alum and the silk. The flavour text carries the
   world; the mechanics stay readable.
4. **Pure and replayable.** The simulation is a pure reducer over a persisted seed and caller-supplied
   timestamps, exactly as Tea Race's is (portal invariant 2). A driver script can play months of
   compressed real time in seconds and assert on every step.

---

## 2. The character

| Group | Fields | Torn equivalent |
|---|---|---|
| Bars | Energy, Nerve, Spirits, Health | Energy, Nerve, Happy, Life |
| Battle stats | Strength, Defence, Speed, Dexterity | identical |
| Working stats | Craft, Wit, Stamina | Manual labour, Intelligence, Endurance |
| Progress | Level, Experience, Standing | Level, EXP, Respect |
| Purse | Groats in hand, a Medici deposit | Money, bank investment |
| Status | Free, Infirmary, Steen, Travelling, Abroad | Okay, Hospital, Jail, Travelling, Abroad |

**Bars regenerate by the clock.** Each bar holds `current`, `max` and an anchor timestamp; the reducer
adds whole regeneration ticks since the anchor and moves the anchor forward by exactly those ticks,
so a bar never drifts or double-counts across saves. A bar at or above maximum does not tick, and
items may push it over its maximum (Torn's overflow), where it stays until spent.

| Bar | Max | Regen |
|---|---|---|
| Energy | 100 | 5 every 10 minutes |
| Nerve | 10 at level 1, +1 per 2 levels (cap 60) | 1 every 5 minutes |
| Spirits | from lodging (100 to 2,500) | 5 every 15 minutes |
| Health | 100 + 25 per level | 6% of max every 5 minutes |

All tunables live in `content/config.json`.

---

## 3. Places and verbs

The left rail lists the places. Each is one panel.

### 3.1 The training yard (gym)
Spend Energy to raise one battle stat. Four yards, unlocked by level, each with its own energy per
train and quality ("dots"). Gain per train:

```
gain = dots × (1 + spirits / 1500) × 4 / (1 + log10(1 + stat / 50)) × perks
```

then `spirits -= floor(energy × 0.5)`. Spirits therefore matter (eat, drink, live somewhere better
before a session) and stats taper rather than stop. Yards: Astorre's drill yard behind the Charetty
works, the Bruges fencing school, the Duke's archers' butts, and the Burgundian tiltyard.

### 3.2 Schemes (crimes)
Spend Nerve on a scheme. Each has a nerve cost, a difficulty, a payout range, and an outcome table:
success, a clean failure, caught (the Steen), or hurt (the Infirmary). The chance of success rises
with the player's **scheme skill** (a single number gained by attempting, more by succeeding) and
with course perks. Schemes are drawn from the novels: Claes's practical jokes, cardsharping in the
inns, lifting a purse at the Waterhalle, running Spanish alum past the toll, forging a bill on a
Medici factor, reading a cipher letter that is not yours. Some need a completed course.

### 3.3 Work (jobs)
Four employers, each a ladder of ranks with working-stat requirements: the Charetty dyeworks
(Craft), the Medici branch (Wit), the notary Julius (Wit and Stamina), Astorre's company (Stamina
and Craft). A job pays once per elapsed real day and adds working stats daily, as Torn's city jobs
do. Promotion is a deliberate verb that checks the next rank's requirements.

### 3.4 Schooling (education)
One course at a time, measured in real hours. Completing a course grants its perk permanently:
percentage boosts to gym gains, scheme success, travel speed, carrying capacity, infirmary time,
job pay; or unlocks schemes and destinations. Courses: Reckoning at the abacus school, Cipher,
Tuscan and Venetian, Seamanship, Swordsmanship under Astorre, Law at Louvain, Physic under Tobie,
Dyeing and mordants, Greek, Arabic.

### 3.5 Travel
Real-time journeys out of Bruges to a dozen cities from the Niccolò map, from Ghent (15 minutes) to
Timbuktu (5 hours). While travelling the player can do nothing but wait (bars still refill).
Abroad, each city has a market of local goods with limited stock that restocks hourly; the player
can carry a limited number of items home (a pack mule's worth, raised by Seamanship and by buying
a better kit). Goods sell at the Bruges Waterhalle for a value that moves day to day. This is
Torn's flying-and-plushies loop, made into the Dunnett trade in alum, silk, spices and gold.

### 3.6 The Waterhalle (market and shops)
Buy consumables and kit; sell anything carried. Consumables: ale and Malmsey (Nerve), marchpane
and sugared almonds (Spirits), theriac and bandages (Health, and leave the Infirmary early), coffee
of the Turk (Energy, rare, from abroad only). Kit: weapons and armour that equip into two slots.

### 3.7 Lodging (property)
Lodging sets maximum Spirits. From a pallet in the dyeworks loft to a merchant's house on the
Spiegelrei. Bought once, kept forever, the best one owned is the one lived in.

### 3.8 Duels (attacks)
Spend 25 Energy to fight a named character. Combat is simulated to a conclusion in up to 25 rounds:
each round both sides strike in speed order; to-hit is speed against dexterity, damage is
strength-against-defence scaled by the weapon, reduced by armour. Win: groats, experience, standing,
and the opponent goes to the infirmary for an hour (cannot be fought). Lose: the player goes to the
Infirmary for a time proportional to the beating. Opponents run from street toughs to Simon de St
Pol and Jordan de Ribérac, the vicomte, whom nobody should fight early.

### 3.9 The Infirmary and the Steen
Status, not places to visit. In either, almost everything is barred until the timer runs. The
Infirmary can be shortened by theriac; the Steen by a bribe that scales with level.

### 3.10 The Medici counting house (bank)
One deposit at a time for a fixed term (1, 3 or 7 days) at a rate that rises with the term.
Withdrawable only at maturity. The interest is the only income that needs no bar.

### 3.11 Honours
Milestones (first scheme, first duel won, first voyage, a level, a fortune) logged in the
Chronicle. They are a record, not a currency.

### 3.12 Missions (Phase 5)
Thirteen missions in one unbroken chain, told from the first novel: the goose and the
burgomaster, Astorre's yard, the Scots at Sluys, the woad run to Ghent, the snowball that puts
Simon de St Pol in a fountain (and the player in the Infirmary for it), the Geneva courier run, the
Medici cipher, Felix leaving for the war, Spanish alum, silk from Florence, the news of Felix's
death, the marriage to Marian that makes Claes into Nicholas vander Poele, and finally beating
Simon in the street. All content in `content/missions.json`; the logic is `sim/missions.ts` plus
three verbs in `actions.ts`.

One mission in hand at a time, from whoever gives it in the story. Objectives come in two kinds.
**Counting** objectives (schemes, duels, training gains, arrivals) count only what happens after
accepting, as Torn's do; the reducer emits an event for each and the mission tracks it, capped at
the target. **Holding** objectives (goods, groats, a course, a post, a level, a working stat) are
read live and checked when the player reports back in Bruges; goods and groats are handed over
then. A mission may carry a deadline in real hours; if it passes, the mission fails and can be
taken up again from the start. Rewards are groats, experience, standing, items, lodging and
honours, and once a scripted consequence: Simon's men put the player in the Infirmary.

---

## 4. Architecture

- `src/sim/` is **pure**: no `Math.random`, no `Date.now()`. Every action carries `at` (ms). The
  reducer first advances the state to `at` (regeneration, arrivals, course completion, release,
  paydays, restocks) and then applies the verb.
- **An illegal action returns the same state object** (reference equality), discarding the advance
  as well. The save hooks use it to skip a write. A `TICK` that changes nothing also returns the
  same object, so the client can tick every minute without writing every minute.
- The UI renders through `advance(state, now)` as a selector, so countdowns and bars move every
  second without dispatching anything.
- Persistence: the portal's hybrid cloud/local hooks and a single Vercel function at
  `api/niccolo-rising/game` (list, create, load, save, delete), behind `getUser` like every other
  game. The client is authoritative, which is the same trust model the other four games have.

**What the client-authoritative model means here.** Torn is multiplayer and its server owns the
clock. This game is single-player and its client supplies the timestamp, so a player who edits
their own clock can cheat themselves. That is acceptable for a private single-player game and must
be revisited before any player-versus-player feature ships (see §6).

---

## 5. Build phases

| Phase | Content | Status |
|---|---|---|
| 1 | Package scaffold, sign-in gate, cloud and local saves, portal wiring | Done |
| 2 | Pure sim: bars, regen, gym, schemes, jobs, courses, travel, market, lodging, duels, infirmary, Steen, bank, honours | Done |
| 3 | Game screen: status rail with live bars, one panel per place, the Chronicle | Done |
| 4 | Driver: many seeds, months of compressed time, invariants and determinism | Done |
| 5 | Missions: a Dunnett story spine told as Torn-style missions (the first novel's arc) | Done |
| 6 | Houses (factions): join Charetty, Medici, St Pol or Doria; house perks and chain duels | Not started |
| 7 | Player versus player: server-authoritative clock and combat resolution in the API | Not started |

---

## 6. Deferred, and why

- **Multiplayer.** Duels against other accounts' characters need the server to own time and
  resolve fights, otherwise a client could forge both. That is a different trust model from every
  other game in the portal and is a phase of its own. Its first piece is built (December 2026): a
  character kept by the server (`keptByServer`, chosen at creation; every action through
  `?act=1` at the server's time; see the build log), and duels between such characters
  (`duelPlayer`, December 2026), a market between them at the Waterhalle (`rising_listings`), and
  houses between players (`rising_houses`). Still deferred: taking a beaten player's purse, and a
  house's shared purse.
- **A player market.** Torn's item market is between players; here the Waterhalle is an NPC market,
  and since December 2026 also holds lots from players' kept characters (see the build log).
- **Stocks.** Banco di Niccolò already is the stock game.

---

## 7. Build log

### Houses between players, 2026-12-20

Kept characters found a house for 500 groats (`foundHouse`), join one by its invite code
(`joinHouse`), and leave or are turned out by its head (`leaveHouse`). At most ten members; a house's
standing is its members' added together; housemates cannot duel. A head who leaves hands the house to
the member there longest, and the last one out closes it. Rows in `rising_houses` and
`rising_house_members`; shown as the Houses place, for kept characters only. See
`multiplayer-scope.md` §9.

### The market between players, 2026-12-20

Kept characters put lots up at the Waterhalle at their own price (`listItem`: the items leave them for
the stall), take them down (`unlistItem`), and buy from each other (`buyListed`: the seller is paid
at once). Stalls are rows in `rising_listings`, at most ten a character. No fee, and never from one's
own characters. Shown as "From other players" in the Waterhalle. See `multiplayer-scope.md` §9.

### Duels between players' characters, 2026-12-20

Two accounts' kept characters can now fight (`duelPlayer` in `sim/actions.ts`, served by
`?rivals=1` and `?duel=<id>`, shown as Rivals in the Duels place). Same fight, energy and Infirmary as
a street duel, both characters brought to the server's time first; only a character free in Bruges
can be attacked; the winner gains standing and experience, the loser goes to the Infirmary, and no
purse changes hands. See `multiplayer-scope.md` §9 for the tests.

### A character kept by the server, 2026-12-20

The first step of duels between accounts (`multiplayer-scope.md` §4.4 and §9). A character created
with "Kept by the server" is never saved by its browser: every action goes to the server, which
stamps its own time, runs `processAction`, and stores the result; a refusal comes back with
`whyIllegal`'s reason. The flag can only be set at creation, so no edited save can become one.
`src/sim/serverKept.ts` checks an action's shape and replaces its time. An ordinary character is
unchanged. Section 4's note on the client-authoritative model still describes ordinary characters.

### The guided first hour, 2026-11-08

The fifth and last game to get the portal's guided-run treatment, and the one that needed the most
rethinking, because the other four are turn-based and this one is not.

`components/GuidedTour.tsx` spotlights one real control at a time on the player's own character:
read the bars, take the first mission, spend Energy on a stat, spend Nerve on a scheme, take a
post. Seven steps, everything real, everything kept.

Two differences from the other four, both forced by the shape of this game:

- **It opens on the bars and asks for nothing.** §1's first pillar is that time is the resource,
  and that is the one thing a Torn-shaped game cannot teach by pointing at a button: the lesson is
  what happens while the tab is shut. So the second step rings the four bars in the status rail,
  reads the live figures out of state, and advances on a press rather than an action. That makes
  it the portal's first guided step that is read rather than done, which the card now declares in
  `data-tour-manual` — an automated pass that knew only the target clicked a div for ever waiting
  for something to happen.
- **Navigation is folded into the steps.** The verbs live in eleven places behind a nav row. A
  step carries the place it belongs to, and when the player is elsewhere it points at that place's
  button and retitles itself "Go to the training yard". Making each move its own step would have
  doubled the length for no teaching; forcing the place open behind the player's back, which is
  what Banco di Niccolò's tour does with its popup sections, would have taught them nothing about
  where anything is.

`planFirstHours` reads the character rather than hardcoding: the yard is one they already belong
to, the scheme is the cheapest their Nerve will carry, and the post is the first whose
requirements they already meet. On a fresh character that is Astorre's drill yard, the practical
joke and the Charetty dyeworks — which is also the first mission's objective, so the scheme step
advances the story it just told them to accept.

Verified by driving all seven steps in a real browser with no console or page errors, plus
`npm run drive --workspace=packages/niccolo-rising` at 10,417,487 assertions and a clean
typecheck.

### Phases 1 to 4, 2026-10-03
Initial build. Package, API (`api/niccolo-rising/game`, the portal's tenth Vercel function), sign-in
gate, pure sim, every place in §3, game screen and driver. `npm run drive:rising` from the root.

**What the driver checks.** After every action: shape, no non-finite numbers, integer bars, health
within [1, max], purse never negative, inventory and equipment referencing real items, experience
below the next threshold, log ordering. Across a game: an illegal action returns the same object and
`whyIllegal` agrees with `processAction` on every verb; a TICK twice at the same time returns the same
object; `advance()` and TICK agree; a whole game replays byte-identically; and advancing nine hours
in seven-minute steps reaches the same state as one step (log aside). Sixty fuzzed garbage actions
per game (NaN quantities, `__proto__` ids, unknown stats) must neither throw nor corrupt.

**A defect the driver caught on its first run.** Path independence failed on every seed: a bar
that filled part-way through a long absence kept counting ticks past full, so its anchor depended
on how often the player looked. Invisible in play until the bar was next spent, when the first tick
could land early. Fixed in `advanceDraft` by stopping the count at the tick that fills the bar.

**Balance, first pass.** 40 seeds, 30 simulated days, medians:

| Rhythm | Day 7 level | Day 30 level | Day 30 battle stats | Day 30 net worth | Courses by day 14 |
|---|---|---|---|---|---|
| Keen (every 2h) | 5 | 12 | 5,762 | 362,383 gr | 10 of 10 |
| Steady (4 a day) | 4 | 10 | 4,165 | 220,927 gr | 10 of 10 |
| Casual (twice a day) | 2 | 7 | 1,755 | 55,868 gr | 8 of 10 |

Two retunes before these numbers: abroad costs were 35 to 60% of home value (every trip roughly
doubled the money carried) and are now 50 to 72%, longer journeys keeping the wider margin; the bank
paid about 60% a month compounded and now pays about 12%. Course hours were multiplied by four.

**Open for the next tuning pass.** Trade remains the dominant income (about 60% of all groats
earned), and a keen player can afford the top lodging inside a month, after which money has nothing
left to buy. The fix is more sinks rather than a weaker trade loop: lodging upkeep, better kit
tiers, and the house dues Phase 6 brings. Courses are all done by day 14 for an active player,
which is faster than Torn's months; that is a content gap (more courses) more than a tuning one.

### Phase 5, missions, 2026-10-03
Built as §3.12 describes. A new `missions` field on the save; `migrateState` gives a character
created before Phase 5 an empty record, so it loads and starts the chain at the beginning whatever
its level. Checked in the browser by deleting the field from a real save and reloading it.

**What the driver adds.** Mission invariants after every action (no mission done before the one it
follows, progress never over target, holding objectives never counting); a content check that every
id a mission names exists, that the chain is one unbroken line, and that every item a mission asks
for is sold somewhere; the migration of a pre-Phase-5 save; the three new verbs in the fuzz; and a
bot that plays the story (keeps goods it must deliver, travels where the mission sends it, prefers
the opponent and the scheme the mission names). A table of how many characters finish each
mission within 30 days, and on which day, per play rhythm.

**A design fault the table caught on its first run.** The Geneva courier run had a 24-hour
deadline. A twice-a-day player needs three sessions for it (accept and set out; buy and sail home;
report back), which is exactly 24 hours, so it failed on the boundary every time and no casual
character ever got past it. Nothing in the code was wrong; the number was. Geneva is now 48 hours
and the Florence run 72. The rule worth keeping: **a deadline must fit the slowest rhythm the game
means to support, with a session to spare.**

**Where the story falls, 40 seeds, median day of completion:**

| Mission | Keen (every 2h) | Steady (4 a day) | Casual (twice a day) |
|---|---|---|---|
| The goose and the burgomaster | day 1 | day 1 | day 2 |
| Woad from Ghent | day 2 | day 3 | day 5 |
| Courier to Geneva | day 4 | day 7 | day 14 |
| Felix goes for a soldier | day 6 | day 8 | day 16 |
| Silk from Florence | day 8 | day 11 | day 23 |
| News from the south | day 10 | day 15 | day 28 (73% by day 30) |
| Marian | day 14 | day 19 | not within 30 days |
| The vendetta (Simon) | not within 30 days | not within 30 days | not within 30 days |

The first book takes two to three weeks of active play and most of a month of casual play, which
is the pace intended. Beating Simon is deliberately a long goal: at day 30 a keen character's
battle stats (6,000) only just match his. Mission rewards are story, not income: about 0.2% of
all groats earned, against about two-thirds from trade.

### Motion and time, 2026-11-08

The brief: make the real time the game already runs on visible, and give actions some feel, so it
reads less like clicking away. Presentation only (`motion-and-time-plan.md`): nothing under `sim/`
changed, no new actions, and the driver passes unchanged. Everything is built on the portal's
`lib/motion.ts`; the game's own pieces are in `components/motion.tsx`. With motion off (or the OS
reduced-motion preference and nothing stored) every screen renders the markup it had before.

- **Bars creep up between ticks.** A faint layer behind each bar's solid fill sits where the bar is
  part way to its next refill (`cur + amount × elapsed / tick`), redrawn on the screen's one-second
  clock with a matching one-second linear transition, so it moves continuously and meets the solid
  fill exactly when the sim's tick lands. The number beside it stays the true whole value. A loss
  leaves the faint layer trailing down behind the bar for a second.
- **Timers have bars.** Journey (Travel panel and rail), course (Schooling and rail), payday (Work),
  deposit maturity (Bank; the term is read back from the rate), mission deadline (Missions), and the
  Infirmary and the Steen (which record no start, so their bar runs from when the screen first showed
  the stay). Same one-second linear glide.
- **Numbers count.** Groats, standing, level, experience, bar values, battle and working stats count
  to their new value and pulse once. Groats, experience and bar values float the difference beside
  themselves (so a refill tick shows a small `+5` too).
- **Actions answer the button.** Each ActButton passes its id with the verb; after the press commits
  the screen compares the state before and after (never delaying the dispatch or the save) and the
  button floats what changed in stats and standing. It shakes when the action was refused (the sim
  returned the same state object) or went badly (a new log line in the bad tone: a duel lost, the
  Watch). The button is never held.
- **The Chronicle's new lines rise in**, oldest first, a beat apart. Lines already there when the
  character loads, or written while motion was off, appear at once.

### Shared motion toolkit, and stays that survive a reload, 2026-11-08

- **Onto the portal's helpers.** `components/motion.tsx` now builds on `lib/motion.ts` instead of
  its own copies: `replay` became the shared `replayClass`, `useFloats` the shared one (sized here
  by `useGameFloats`: 1.1 s, at most three), and `Floats` renders the shared `FloatText`, keeping
  only this game's placement (left of a value, right of it, or above a button) and the data face.
  `Tally`'s fallback float text is the shared `signed`. `Tally`, `TimerBar`, `Countdown`,
  `Outcome`/`OutcomeContext` and `Anchor` stay here, being this game's own. Nothing looks different;
  the reduced-motion rule in `styles.css` now hides `.tm-anim-float` (the old `.nr-float` class is
  gone with the local markup).
- **The Infirmary and the Steen record when the stay began.** Both statuses gain an optional
  `since`, set to the action's `at` at every site that puts a character there (a scheme caught by
  the Watch or gone wrong, a duel lost, a mission's injury: `sim/actions.ts`). The one sim change,
  and a pure one: no clock, only `at`. A bandage or theriac shortening the stay keeps `since` and
  moves `until`, so the bar jumps forward, as it should. The progress bar now runs from `since`, so a
  reload resumes it at the right fraction instead of from empty; saves written before this lack
  `since` and still load, and their bar falls back to running from when the screen first showed the
  stay. The driver passes unchanged at 10,417,487 assertions.
