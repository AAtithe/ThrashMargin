# Multiplayer with live players: scope

Status: scoping only. Nothing here is built. Written 2026-12-10 against `main` at the time of writing.

The question: what it takes to let signed-in accounts play the portal's games against, or alongside,
other live players, and in what order to do it.

---

## 1. The short answer

"Make all eight games multiplayer" is not one project. It is one shared platform plus four different
kinds of multiplayer, because the eight games run on four different clocks:

| Kind | Games | What "live" means | Where the game runs |
|---|---|---|---|
| A. Turn-based | Thrash Margin, The Tea Race, Steady Eddie, Banco di Niccolò | Players take turns; each sees the other's move within a second of it being made | On the server, one action at a time |
| B. Real-time battle | Fireline, The House of Niccolò | Everyone plays at once on a running clock | In every player's browser, kept in step by exchanging orders (lockstep) |
| C. Persistent world | Niccolò Rising | Characters share one world; duels, markets, houses | On the server, which owns the clock |
| D. Cohort | The Founder's Ledger | Not a contest. A group works the same scenario and compares decisions | Each browser, with a shared results board |

Kind A fits today's hosting almost unchanged and four games are already half-way there because they
have same-device hot seat. Kind B needs a new piece of infrastructure (a persistent connection), which
the current Vercel setup cannot provide. Kind C is a trust-model change the Rising design doc already
flagged. Kind D is a product decision more than an engineering one.

Recommendation: build the platform once, pilot on Thrash Margin, then roll kind A across the other
three turn-based games before touching kinds B and C. Rough size for the whole programme: 20 to 30
engineering weeks. Kind A alone, all four games: 7 to 10 weeks.

---

## 2. What the codebase gives us today

Facts established by reading the code, because the plan depends on them.

1. Every game is client-authoritative. The browser runs the simulation and PUTs the whole state as a
   JSON blob (`shared/portal/server/saves.ts`). The server never runs a rule. It checks the save's
   size and version and stores it. Fine for one player; unusable for two, because either browser
   could write any state it likes.
2. Saves are owned by one account. `games.owner_id` is a single user; every query filters on it.
   There is no notion of a second account touching a game.
3. Optimistic concurrency already exists. Each save carries a version and a stale one gets 409. That
   is the right primitive for turn-based play and carries straight over.
4. `games.mode` already exists with the comment `'single' | 'pvp'`. Every row is `'single'`. Someone
   anticipated this; nothing uses it.
5. Same-device hot seat exists in four games: Thrash Margin (`hotseat` in its config), The Tea Race
   and Steady Eddie (human captains or hauliers, with a handover card), and Banco di Niccolò (one
   "hotseat house" a human controls). The rules for more than one human seat, whose turn it is, and
   what each human may do are therefore already written and tested. Online play in these games is
   mostly a change of where the action comes from, not of the rules.
6. The simulations are pure and deterministic in seven of eight games: no `Math.random`, no clock,
   dice from a seeded `rng.ts`, an illegal action returns the same object. That is what makes
   server-side play and lockstep possible at all. The exception is Banco di Niccolò, whose sim still
   calls `Math.random()` (`expedition.ts`, `credit.ts`, `freeplay.ts`). It must be moved to a seeded
   RNG before it can go online, and doing so changes its outcomes, so its harness results must be
   re-recorded deliberately.
7. The server can already run a game's rules. Thrash Margin's API imports its `shared/sim` to build
   and check saves. The PROGRESS.md history of a cross-package import breaking production applies: a
   game's server code may only import from inside its own package (or a `sync-shared` copy).
8. Hosting is Vercel serverless on the Hobby plan, with all game saves behind one function
   (`api/play/[kind].ts`) to stay under the 12-function limit. Serverless functions cannot hold a
   WebSocket open, so there is no push channel to a browser today.
9. The Content-Security-Policy in `vercel.json` has `connect-src 'self'`. Any realtime service on
   another host (Supabase Realtime, a relay on Render, Ably) is blocked until that line is widened.
10. Auth is the portal's own JWT (`JWT_SECRET`), not Supabase Auth. Supabase Realtime's access
    control expects Supabase-signed tokens, so using it needs either a token exchange or a relay that
    verifies our JWT itself.

---

## 3. The shared platform (build once, in `shared/portal/`)

Same pattern as saves and auth: originals in `shared/portal/`, copied into each game by
`npm run sync-shared`.

### 3.1 Data

New tables in `db/schema.sql` and `packages/thrash-margin/api/_lib/schema.ts`:

- `matches`: id, game key, status (`lobby`, `active`, `finished`, `abandoned`), ruleset and config,
  the authoritative state, version, seed, created and updated times, the turn clock settings.
- `match_seats`: match id, seat index, user id (NULL for a computer seat), joined at, last seen,
  status (`invited`, `joined`, `left`, `replaced_by_ai`).
- `match_actions`: an append-only log. Match id, sequence number, seat, action JSON, applied at.
  The log is the source of truth; the state is a cache of replaying it. This gives replays, dispute
  resolution and a bug report for free, and it is the same idea Fireline's long-campaign doc listed
  as a wanted feature.
- `match_invites`: invite code, match id, expiry, created by.

Keep these apart from `games`. Multiplayer state is not owned by one account, and reusing `games`
would mean loosening the `owner_id` filter that every single-player query relies on.

### 3.2 Endpoints

All behind `requireUser` and the game-access check, inside the existing `api/play/[kind].ts`
dispatcher or one new function `api/match/[action].ts` (one function, so the Hobby limit holds):

- create a match (host picks config, seats, computer opponents);
- join by invite code; leave; list my matches;
- `POST action`: the heart of it. Load the match, check the caller holds the seat whose turn it is,
  run the game's own reducer (`step(state, action)`), reject if it returns the same object (the
  existing illegal-move signal), append to the log, save with the version check, return the new
  state;
- `GET state?since=version`: fetch the current view.

### 3.3 Rules the platform must hold

These follow directly from the invariants in CLAUDE.md:

- No guest seats. Every human seat is a signed-in, active account. A suspended account's seat stops
  acting at once, because `getUser` already refuses it on every request.
- Game access applies to every seat. An invite to a game the invitee's account lacks is refused
  with 403, the same as opening it.
- The server checks seat ownership on every action. The client never says which seat it is; the
  server derives it from the JWT.
- Deleting an account must not delete other players' matches. Its seats pass to a computer player.
- Rate limits per account on actions and on match creation, using the existing `rate_events`.
- Size limits: the per-account 25 MB storage cap does not map cleanly onto shared state. Count a
  match against its host, and cap active matches per account.

### 3.4 Live updates (the push channel)

Turn-based play works on polling alone, but "live" means the other player's move appears without a
refresh. Three options:

| Option | For | Against |
|---|---|---|
| Supabase Realtime (Broadcast or Postgres changes) | Already in the stack, no new vendor, cheap | Needs a token exchange from our JWT to a Supabase-signed one, plus row policies; CSP change |
| A small WebSocket relay on Render or Fly (Node, around 200 lines) | Verifies our own JWT directly; we control it; also serves kind B | A second service to deploy, monitor and pay for (low, single digits per month to start) |
| A managed service (Ably, Pusher, PartyKit, Cloudflare Durable Objects) | No servers to run | New vendor, new data processor for GDPR, per-message pricing |

Recommendation: start kind A with short polling (every 2 to 3 seconds while a match is open and it
is not your turn). It ships the pilot with zero new infrastructure and proves the platform. Add the
relay on Render when kind B starts, and switch kind A's notifications onto it then. Doing the relay
first would put the riskiest new piece of infrastructure in front of the easiest game.

---

## 4. Game by game

### 4.1 Thrash Margin (kind A, the pilot)

Pure `step(state, action)`, already imported by the server, hot seat with multiple human factions,
AI factions that play between human turns. Online play: each human faction is a seat; ending a turn
runs the AI factions server-side until the next human's turn.

Work: wire the reducer behind the action endpoint, a lobby panel for create and join, a waiting
state ("Waiting for Alex"), turn timers with an AI takeover for a player who walks away.

Hidden information: Thrash Margin has `fogOfWar`. If the server sends the whole state, the other
player can read it in the browser's developer tools. Decide whether to redact per seat. For a private
portal among colleagues, shipping without redaction and saying so is defensible; for anything wider
it is not.

Size: 2 to 3 weeks on top of the platform.

### 4.2 The Tea Race and Steady Eddie (kind A)

Steady Eddie is a fork of The Tea Race, so the work is done once and copied. Both already have human
captains or hauliers and a handover card, which online play replaces with "Waiting for…". The Tea
Race's design doc records that turn order is worth more than difficulty; online play makes that a
fairness issue between real people, so the seating order should be drawn from the match seed and
shown.

The sabotage window (buying shares off the leader) is the one place where two players may want to
act at once. Keep it turn-ordered, as the rules already are.

Size: 2 weeks for the first, 1 for the second.

### 4.3 Banco di Niccolò (kind A, with a prerequisite)

First, replace every `Math.random()` in `src/sim/` with the seeded RNG and bring the sim under the
same purity rule as the others. This is worth doing even if multiplayer never ships: it makes Banco
replayable and testable like the rest.

Then the existing "hotseat house" becomes "a human house": each human runs a house; the weekly
advance waits until every human has submitted their week (simultaneous turns, not sequential, since
a week is one shared step). The `HotseatDecision` attached to `ADVANCE_WEEK` is already the right
shape: collect one per human seat, then advance.

Size: 1 to 2 weeks for the RNG work, 2 to 3 for online houses.

### 4.4 Niccolò Rising (kind C)

The design doc (§6, phase 7) already says it: duels against other accounts need the server to own
time and resolve fights. Its sim is pure and `advance(state, now)` takes the time as an argument, so
the change is that the server supplies `now`, not the browser.

Scope it as asynchronous first, the way Torn is: attack another character, the server resolves the
duel against both saved states, both players see the result. Shared market and houses come after.
No live connection needed for the first release.

Size: 3 to 5 weeks.

### 4.5 Fireline (kind B)

Real time at 10 ticks a second, up to four sides, up to about 700 units in Grand War, fog of war,
saves every 15 seconds. Running it on the server would mean a long-lived process per battle doing
the full simulation; that is not serverless and it is expensive.

The standard answer for a deterministic RTS is lockstep: every browser runs the same simulation; the
only thing sent is each player's orders, stamped with the tick they take effect (two or three ticks
ahead, so 200 to 300 ms of input delay, which is normal for the genre). The relay forwards orders and
holds the log. Every few seconds each browser sends a hash of its state; a mismatch is a desync and
is a bug.

Fireline is well placed for this: deterministic `step`, byte-identical replays already tested, seats
and teams already modelled for three- and four-sided battles. The work that remains:

- an orders log; today the UI mutates state directly in places, and every player input must become
  a serialisable command applied at a given tick;
- the relay (section 3.4);
- a desync harness in `scripts/`: two simulations fed the same orders with different delays must
  hash identically at every checkpoint;
- reconnect: a player who drops reloads from the last checkpoint and replays the log;
- the guided tour and the speed controls must be off in online battles (no one may pause or speed
  up a shared clock alone).

Known limit: in lockstep every browser holds the whole state, so fog of war can be read from the
developer tools. Accept it for a private portal or do not ship competitive Fireline.

Start with 1v1 skirmish on standard maps, then 2v2. Leave Grand War and the campaign single-player.

Size: 6 to 9 weeks, most of it the orders log and the desync testing.

### 4.6 The House of Niccolò (kind B, simpler)

Real time on a day clock (`ADVANCE {days}`), four rival houses. Online play: humans replace rival
houses. The clock is shared, so speed and pause need an agreed rule (slowest player sets the speed;
any player can pause, with a limit). Orders already save at once, so it is closer to lockstep than
Fireline: orders stamped with the day they apply.

Size: 3 to 4 weeks once Fireline's relay exists.

### 4.7 The Founder's Ledger (kind D)

A single-player CEO coaching engine (`src/ledger/engine.js`, with an optional Claude coach). Head-to-
head play does not fit its purpose. What does fit: a cohort mode, where a group (a leadership team,
a training cohort) runs the same scenario seed and, after each stage, sees how the group decided and
what it cost, without names unless each person opts in.

This is a product decision for the owner before it is an engineering one. Size, once decided: 2 to 3
weeks.

Decided and built on 2026-12-21 (see the build log): the owner asked for it. The engine has no staged
scenarios, so the unit is the judgement call: everyone answers the same set of calls, then sees the split.

---

## 5. Order of work

| Phase | Content | Size | Depends on |
|---|---|---|---|
| 0 | Decisions in section 7. Platform: tables, invite and lobby endpoints, action endpoint, polling client in `shared/portal/client/`, `test:api` coverage | 3 to 4 weeks | none |
| 1 | Thrash Margin online, two humans plus AI factions, polling | 2 to 3 weeks | 0 |
| 2 | The Tea Race, then Steady Eddie | 3 weeks | 1 |
| 3 | Banco di Niccolò: seeded RNG, then online houses | 3 to 5 weeks | 1 |
| 4 | Niccolò Rising: server clock, asynchronous duels | 3 to 5 weeks | 0 |
| 5 | Relay service; move kind A notifications onto it; Fireline 1v1 lockstep | 6 to 9 weeks | 0 |
| 6 | The House of Niccolò online houses | 3 to 4 weeks | 5 |
| 7 | The Founder's Ledger cohort mode | 2 to 3 weeks | decision |

Phases 3, 4 and 5 can run in parallel once phase 1 has proved the platform.

## 6. Testing

Every working practice in CLAUDE.md carries over, plus:

- `npm run test:api`: matches, seats, invites, seat ownership on every action, game access for every
  seat, suspension mid-match, account deletion mid-match, version conflicts from two players acting
  at once.
- Each game's `drive` harness gains a two-seat run: two scripted players through the server's action
  path, asserting the server's state equals a local replay of the action log.
- Fireline: the desync harness above, over the usual wide seed set, in `npm run check`.
- A browser test with two contexts (two signed-in accounts) playing a short match end to end, in the
  style of `npm run tours`.

## 7. Decisions needed before any build

1. Who may play whom. Today game access is per account and admin-controlled. Multiplayer can only
   pair accounts that both hold the game. Is that enough, or do matches stay within groups?
2. Hidden information. Accept that fog of war can be read by a determined player (private portal),
   or pay for per-seat redaction in kind A and keep competitive Fireline off the table.
3. Abandonment. How long before an absent player's seat goes to the computer, and does that count as
   a loss.
4. The three Dunnett games and the two after Ocean Trader. Their design docs mark them private, and
   Banco's says never to be distributed or hosted publicly. Inviting more players widens who sees
   them. Keep them limited to admin-approved accounts, as now, or leave them out of multiplayer.
5. Hosting for phase 5: the relay on Render (recommended) or a managed service, which then needs to
   go on the firm's processor list.
6. The Founder's Ledger: cohort mode wanted or not. Decided 2026-12-21: wanted, and built.

---

## 8. Risks

- Scope creep across eight games at once. The platform will be designed wrong in some way until a
  real game has used it. That is why one game pilots before the others start.
- Turn-based matches stall when one player stops coming back. Without turn timers and a takeover
  rule, the feature produces a list of dead matches.
- Lockstep desyncs are the hardest bugs in this codebase's future: one floating-point or iteration-
  order difference and two players see different battles. The existing determinism discipline is
  the defence; the desync harness is what enforces it.
- Vercel Hobby's function limit. Multiplayer endpoints must share an existing function or the one
  new one.
- Cost: modest for kind A (more database writes, no new service). Kind B adds a running service.

---

## 9. Build log

### 2026-12-11: Phase 0, step 1: the match tables and the server library

Built slowly, as asked: the data and the rules of a match, with no endpoint and no screen, so
nothing a player can reach has changed.

- Three tables, `matches`, `match_seats` and `match_actions`, in `db/schema.sql` and created by the
  API on first use (`shared/portal/server/schema.ts`), closed to Supabase's Data API like every
  other table.
- `shared/portal/server/matches.ts`, copied into every game by `npm run sync-shared`: create a match
  with an invite code, join, leave a lobby, start, apply one seat's action through the game's own
  reducer, read a match through the seat's view, list an account's matches, and read the action log
  once a match is over.
- Decisions taken in the code, each reversible:
  - only seated accounts can read or act in a match; a guessed id answers exactly as a missing one;
  - every function matches on the game key, so one game's handler cannot reach another game's match;
  - reading a match needs the game's rules, not an optional view, so a handler cannot forget the
    view and hand every seat the whole state;
  - the action log is closed until the match ends, because during play it would bypass the view;
  - a deleted account's seat empties and its match carries on for the others; its moves stay in
    the log;
  - leaving a running match is refused until a game decides what happens to the seat (section 7,
    decision 3);
  - at most 10 open matches per account per game, joining included.
- `npm run test:api`: 51 new checks per database pass, using a toy game (seats take turns adding 1
  to 3; first to 10 ends it). Covers seats, turns, illegal and oversized actions, stale boards,
  two players joining at once, the same move sent twice at once, polling, the view, replaying the
  log to the final state, the cap, and account deletion mid-match.

### 2026-12-12: Phase 0, step 2: the endpoint, and Thrash Margin's rules behind it

Still no screen. Thrash Margin can now be played online end to end through the API, by admin
accounts only.

- `shared/portal/server/matchApi.ts` (copied into every game): the HTTP side of a match, as
  `/api/play/<game>?op=list|get|create|join|start|leave|act|log`. One more module inside the
  existing `api/play/[kind].ts` function, so the Vercel function count is unchanged. A game offers
  online play by adding one line to `MATCH_HANDLERS` there.
- Sign-in, then the account's access to the game, then (for now) admin only. The admin gate comes
  off when the screen ships; until then nothing on screen offers online play, so nobody else should
  reach it.
- Creating and joining share a rate limit: 30 an hour per account.
- `packages/thrash-margin/api/game/match.ts`: built on the existing hot seat. Seat 0 plays faction
  1, seat 1 plays faction 2, computer factions play inside END_TURN as before. The server chooses the
  dice seed, so neither player picks the dice. Always two seats; the tutorial map and the campaign
  are single-player.
- Fog of war is forced off in online matches. Both browsers receive the whole board, so fog would
  only hide the enemy from players who never open the developer tools: a promise the game could
  not keep. It comes back when the server can send each seat only what it may see.
- `parseAction` (`shared/sim/validate.ts`): moves now arrive from the network, so the server first
  checks their shape (whole numbers in range, known names, nothing extra). Legality is still
  `explain`'s alone. `npm run drive:tm` checks that every move the computer proposes in every
  whole game passes it unchanged (14,383 assertions, up from 11,915).
- `npm run test:api` plays a whole online match through the real dispatcher, both seats making the
  computer's choices one request at a time, and after every move compares the server's board with
  a local replay. They never differed. That matters more than it looks: Postgres stores JSON with
  its keys reordered, and if any rule depended on key order the server and the browsers would be
  playing different games.

Next step: the screen. A lobby panel in Thrash Margin to create, join by code and start; the game
screen driven by the match instead of a save, polling while it is the other player's turn.

### 2026-12-12: Phase 0, step 3: the screens, The Tea Race and Steady Eddie, and open to everyone

Three games can now be played online from their own screens, by any account that has the game.

- **The admin gate is off.** `api/play/[kind].ts` checks sign-in and the account's access to the
  game, then hands the request to the game's match handler. `npm run test:api` now checks that an
  ordinary account can list, create and join.
- **The shared browser client**, `shared/portal/client/matchClient.ts` (copied into every game as
  `lib/matchClient.ts`): typed calls for every request, a signed-out answer read as such, and the
  invite code shown as `ABCD-EFGH` and read back however it is typed.
- **How a browser plays a match.** Each game has a `useGameMatch` hook that gives the game screen the
  same interface a saved game does. A move is applied locally at once, with the same rules the
  server runs, then sent to the server in order with the version it was made on. The server's reply
  only confirms; if it refuses, the local board is dropped and the server's loaded. While another
  player has the turn, or the match waits in its lobby, the hook asks every 3 seconds whether
  anything changed (the "no change" answer carries no board), and stops asking while the tab is
  hidden.
- **Thrash Margin**: an Online choice beside Players in the lobby, join by code, a list of the
  account's matches, the waiting room (`/match/:id`), and the game screen with a waiting screen over
  the board between turns. No undo online, since an accepted move is the other player's game too.
- **The Tea Race and Steady Eddie**: `src/sim/online.ts` in each holds the match rules, called by the
  server (`api/game/match.ts`) and by the browser alike, so the two cannot disagree. Two to six
  accounts, seated first as p1 to pN, then any computer rivals the host asked for; the server picks
  the seed. Built on hot seat: only the seat with the turn may move, and the handover card is taken
  inside the move, since each player has their own screen. Every action has a strict shape check.
  The lobby gains Where (this device or online) and an Online matches panel; the board stays live
  while others play, with the turn bar saying whose turn it is. Everything in these two games is
  public, so nothing needs hiding from a seat.
- **Tests.** Each game's harness plays four whole online games, every move sent as JSON, checked
  against the reducer and against a state with its keys reordered (as Postgres returns them), with
  refusals for every malformed shape and every out-of-turn seat. `npm run test:api` plays both games
  through the endpoint, three accounts and a computer rival, 160 moves each, comparing the server's
  board with the browser's rules after every move (1,071 checks). A two-account Playwright drive
  (scratch, not in the repo) created, joined, started and played three rounds of each game,
  including a reload mid-turn, as ordinary accounts, with no page errors.

Not done yet: a "your turn" mark in the match list, a match name in the list, a nudge or time limit
for a player who never moves, and leaving a match once it has started (all four done in step 4).

### 2026-12-12: Phase 0, step 4: turn limits, the computer taking a seat, leaving, and turn reminders

A match no longer depends on every player coming back.

- **Whose turn, since when.** `matches` gains `name`, `turn_hours`, `turn_seat`, `turn_key`,
  `turn_since` and `nudged_at`; `match_seats` gains `retired_at` and `retired_why`. A game's
  `MatchRules` gives `turnOf(state)` (the seat waited on and a key for the turn) and `title(state)`;
  `stampTurn` in `matches.ts` restarts the clock and clears the reminder only when the key changes,
  so moves within a turn do not reset it. An act reply carries the new clock.
- **Turn limit.** The host picks a day, three days (the default), a week or none when creating the
  match; anything else is stored as none. Past the limit, any other seated player may hand the
  stalled seat to the computer (`op=handover`, body `{ seat }`): refused before the time is up
  (`not_late`), with no limit (`no_limit`), for one's own seat or a seat not on turn (`illegal`).
- **The computer takes a seat.** `MatchRules.retire(state, seat)` in each game: `retireOnline` in
  The Tea Race and Steady Eddie (`src/sim/online.ts`), `retireTm` in Thrash Margin
  (`shared/sim/online.ts`). The seat's piece becomes a computer one, the table is told in the log
  (and, in Thrash Margin, in the other player's dispatch), and if it was that seat's turn the
  computer plays it out and ends it. Pure, like the rest of each engine. The server logs it as an
  `@retire` move under that seat and marks the seat; a retired account can still read the match but
  cannot move (`retired`). With no seated account left the match is abandoned; in Thrash Margin,
  with both humans gone, the game's own victory check ends it as finished.
- **Leaving a running match.** `op=leave` after the start does the same with why `left`.
- **The list.** `listMatches` gives each match's name, `yourTurn` (such matches first) and whether
  the account's seat was taken; `describeMatch` in `matchClient.ts` words a row, so the three games
  agree: "Your turn", "Their turn", "Watching: the computer plays your captain".
- **The screens.** A shared `MatchBar` (`shared/portal/client/MatchBar.tsx`) under each online game's
  header, and on Thrash Margin's waiting card: whose turn and for how long, the time left (rounded up),
  the hand-over button once late, and Leave match; both actions confirm in place. Times are measured
  against the server's clock, not the browser's. The lobbies offer the limit (`TurnLimitField`).
  The screens now also poll every 30 seconds during the player's own turn, so a tab left open learns
  that its seat was handed over.
- **Turn reminders.** `packages/thrash-margin/api/_lib/turnNudges.ts`, run by the existing daily cron
  (`api/outreach-monthly.ts`, 09:00 UTC; no new function): one email per turn to a player whose turn
  has waited 12 hours, never to an inactive account, a retired seat, or anyone who turned reminders
  off (`users.turn_emails`: the Profile page's Emails toggle, or the email's own link, which
  `api/unsubscribe.ts` serves under `?u=` with its own HMAC, GET showing a button and only POST
  acting). Each batch is claimed and committed before sending, under a lock a second run skips, and
  the claims are undone if the email service refuses. Needs `RESEND_API_KEY`, `OUTREACH_FROM` and
  `CRON_SECRET`, as the monthly letter does.
- **Tests.** Harness sections in all three games (on turn and off, twice, an unknown seat, replay,
  a reordered state, all humans gone, an event waiting on the seat). `npm run test:api` adds the
  limits offered, every hand-over refusal, a hand-over after backdating the clock, the move log
  entry, leaving on one's own turn, the list's marks and order, abandonment, and the reminders with
  the email service stubbed (1,183 checks). A Playwright drive (scratch) of all three games: pick a
  limit, play, backdate the clock, hand over from the other screen, see the retired player told,
  check both lists, leave; 34, 34 and 26 checks, no page errors.

Next games by the plan in §5: Banco di Niccolò needs its hidden information split out first (§4.3);
Fireline and Niccolò Rising are real time and need the relay of phase 2.

### 2026-12-13: Phase 3, step 1: Banco di Niccolò's dice come from the save

The first half of §4.3. Banco's engine called `Math.random` in about 25 places across nine files and
kept three module-level id counters, so the same week could not be run twice with the same result,
which a server checking a browser's week needs. Now `processAction` opens one seeded stream per action
on `GameState.rngSeed` (`packages/niccolo/src/sim/rng.ts`), passes its `rand` to every function that
rolls, and stores where the stream ended; ids come from the same stream. No probability changed.
`scripts/drive-replay.ts` proves it (source scan, byte-identical replay of campaign and free play,
a mid-game JSON resume, old saves without a seed). All eight Banco suites pass (533 checks), and its
guided tour passes in the browser.

Still to do before Banco can go online: the engine throws on an illegal order where the server needs
the same state back (the other online games' rule), and the hot-seat house becomes a human house per
account, with the week advancing once every human has submitted (§4.3's second half).

### 2026-12-17: Phase 3, step 2: a refused Banco order gives the state back

Banco's 104 refusals now throw a `Refusal` (`packages/niccolo/src/sim/refusal.ts`) that
`processAction` turns into the same object back, so a server can judge a Banco move exactly as it
judges the other three games': by reference. `tryAction` returns the reason too; the save hooks use
it, so players see the same sentences. Anything thrown that is not a `Refusal` is a bug and still
surfaces. `scripts/drive-refusals.ts` covers every order type and the malformed values a hostile
client could send. Nine Banco suites (803 checks) and its guided tour pass.

Next for Banco: online houses (§4.3's second half). Each account runs a house, the week advances once
every human has submitted, and each house sees only what it should of the others. That needs the
match platform to take a move from every seat in the same turn, which it does not do yet.

### 2026-12-18: Phase 3, step 3: a turn that waits on several seats at once

The platform half of Banco's online houses. A game's `MatchRules.turnOf` may now return
`{ seats, key }`: every seat still to send its orders for the round. `matches.turn_seats` stores them
(`turn_seat` stays as the first, for anything that reads one), and a seat leaves the list once it has
sent; the key is the round's, so the clock runs on for the others and restarts only with a new round.

- **Lists**: "Your turn" for every seat still waited on, and only those.
- **Reminders** move from the match to the seat (`match_seats.nudged_key`, the turn key that seat was
  last emailed about), so in a round every player still to send gets one, once, and one who has
  sent gets none. The upgrade carries a running match over: its waiting seat is listed, and a
  player already reminded is marked as such, so nobody is emailed twice for the same turn.
- **Hand-over**: past the limit, any seat still waited on (never one's own, never one that has sent)
  may be handed to the computer.
- **The bar** (`MatchBar`, `turnSeats`) names everyone still to play and offers a hand-over button for
  each late one; with one seat it reads as before. The three online games pass the list through.
- **Tests**: `npm run test:api` plays a made-up three-seat game in rounds through the real match code
  (hidden orders seen as "sent", sending twice refused, a round resolving, reminders to exactly the
  seats still to send and only once, a failed send undone for every seat, a late seat handed over
  while one that has sent cannot be). Keeping only the first waiting seat fails it 8 ways a pass. The
  Tea Race and Thrash Margin two-player browser drives, rerun, caught one real bug: the hand-over
  confirm did not appear for seat 0. Fixed; both pass (34 and 26 checks). `check:ui` passes.

Next: Banco's online houses themselves. Its engine has one house played by the player and a hot-seat
second house; that becomes one house per account, its week advancing once every house has sent its
orders, with each house seeing only its own books and what its agents learn of the others.

### 2026-12-19: Phase 3, step 4: Banco's week split into the shared world and each house

Banco kept one house per game, with the player's books at the top of the state beside the market, and
its weekly advance moved both in one interleaved pass. `advanceWeekForHouses` (in
`packages/niccolo/src/sim/actions.ts`) now advances any number of houses sharing one world, in four
stages: the calendar and exchange rates (world); each house's dues, wages, escorts, fleet and sheds;
the market, which pools every house's forced sales (`mergeScarcity`), then flows and drifts, takes
the noble houses' trade, takes each house's agents' lies to the rivals in seat order, lets the rivals
trade, and starts and ends market events (world); then each house's intelligence, voyages, sabotage,
estate, expedition and news. Single-player is one house through the same function.

**Decided here:** a house's trades during the week move only its own copy of the market; the copies
are pooled when the week closes. Within a week each house sees the market as it opened plus its own
trades, which is what simultaneous orders mean, and two houses selling the same good move its price
twice as far as one.

**Proof that nothing changed for one player:** `scripts/drive-golden.ts` holds fingerprints of five
whole games (332 weeks: 129 voyages, 90 loans and bills, 20 agent plants in rivals, 15 voyage losses,
a bankruptcy), recorded on the engine before the split and played by a new scripted player
(`scripts/bot.ts`). All 38 match after it; one extra roll anywhere in the week breaks all five games.
`scripts/drive-houses.ts` tests the shared path: one house through it equals the single-player week,
three houses leave every week in one world over 40 weeks, a house's orders never reach another's
purse, fleet, books or agents, the pooling arithmetic and bounds, and two houses' agents inside one
rival. All eleven Banco suites pass.

Next: `src/sim/online.ts` for Banco, the match state (one world, one house per seat), the orders a
seat may send, sending the week, `turnOf` returning every house still to send, what each seat may
see of the others, and a house handed to the computer; then the server's `MatchSpec` and the screens.

### 2026-12-19: Phase 3, step 5: Banco's online rules

`packages/niccolo/src/sim/online.ts`, pure, for the server and the browser alike. Nothing is served yet.

- **A match** is one free-play world with one house per account, two to four of them (four keeps a
  long match well inside the portal's 512 KB: a four-house match measured 205 KB at week 89), plus
  the computer rivals the host asks for and free play's goal. Each house has its own id, name and
  dice; the world has its own dice, used only to turn the week.
- **Orders**: every single-player order except the week's advance, checked for shape and rebuilt from
  its known fields (`parseBancoOrder`), then run on that house through the single-player engine, so
  a refusal gives the same reason as offline. `END_WEEK` ends a house's week.
- **The week turns** when the last house still playing ends it: sales pooled into the one market,
  `advanceWeekForHouses` once, and every house leaves holding the very same world objects. The order
  in which houses send makes no difference to the result.
- **Who is waited on** (`turnOfBanco`): every house still playing that has not ended its week, keyed
  by the week, in the platform's round form from step 3.
- **What a seat sees** (`viewBanco`): its own house whole (with its own dice, which draw only its own
  orders, as in a single-player save); of the others, name, net worth, whether out, whether their week
  is in. Never another house's books, agents or news, and never the world's dice.
- **A house handed over** (`retireBanco`) is kept by a steward who sells what its ships carry, brings
  empty ships home and starts nothing new; it never holds the table up. A bankrupt house sits the
  week out, as offline.
- **The end** (`judge`): free play's goal across every house and rival together; a house that is out
  ranks below every house still trading. With no player left, the match ends as it stands.

`scripts/drive-online.ts` (71 checks, in `npm run drive`) covers setup, 20 shapes no screen sends,
orders touching only their own house, the week's waiting and turning, whole three-house matches sent
as JSON messages (repeatable, independent of the order seats send in, resumable from a save), what a
seat sees, the steward, bankruptcy and all three goals. Two mutations (keep waiting on a house whose
week is in; give a seat every house) fail it 11 and 3 ways. Found on the way: an early version
ranked a bankrupt house first in "last house solvent" on its remaining net worth; fixed. Matches are
compared in canonical form (sorted keys), because a field set to `undefined` changes its position in
the JSON text after a save without changing anything in the game.

Next: the server's `MatchSpec` for Banco (create with names, rivals and goal; build; the rules
above), `npm run test:api` through the endpoint, then the browser: the lobby's online choice, the
match list, and the game screen played from a view with "End my week" and the shared `MatchBar`.

### 2026-12-19: Phase 3, step 6: Banco online on the server

`packages/niccolo/api/game/match.ts` is Banco's `MatchSpec`, one line in `MATCH_HANDLERS`
(`api/play/[kind].ts`), served at `/api/play/niccolo?op=...` like the other three. Create takes two to
four houses, the computer rivals (0 to 3, default 2), free play's goal (an unknown goal reads as
"first to the target") and a name; the server picks the world's seed. Build is `createBancoMatch` with
the seated accounts' names; the rules are step 5's, with the seat's view always applied. No new
Vercel function and no schema change: the round form of `turnOf` (step 3) carries the rest.

`npm run test:api` plays a three-account match through the endpoint for six weeks: each house's
orders are chosen by the scripted player from what its own seat is shown, sent one by one, and every
reply is compared with the same rules run locally (none differed; the stored match equals the local
one). It checks the refusals (a week already in, the week's advance, a malformed order), that each
seat reads only its own house, the lists, a late house handed to the steward (and one whose week is
in refused), a player leaving, and the log closed while the match runs (1,379 checks). Serving each
seat the whole match instead of its view fails it.

Next: the screens. Banco's lobby offers Online beside its single-player modes, the match list, the
waiting room, and the game screen played from the seat's own house with "End my week", the table of
houses, and the shared `MatchBar`.

### 2026-12-19: Phase 3, step 7: Banco online in the browser

Banco di Niccolò can now be played online. Free play gains a Where choice in the lobby (on this
device, or online with friends: two to four houses and a turn limit), an Online matches panel (join
by code; your matches, those waiting on your week first), the waiting room at `/match/:id`, and the
ordinary game screen played from your own house.

- `hooks/useBancoMatch.ts` gives the game screen the interface a save does, with this seat's house as
  the state. An order runs at once through the single-player engine on that house, exactly as the
  server will run it (the view carries the house's own dice, so even a new loan's id matches), then
  goes to the server; a refusal shows the engine's own reason. Orders carry no version: in a round
  game other houses' orders move the match while this one gives its own, so the shared client's
  `act` now takes the version as optional.
- The game screen's `online` mode: "Advance one week" becomes "End my week" (sending any orders still
  on their way first), then "Your week is in"; under the header, `components/OnlineStrip.tsx` holds the
  shared `MatchBar`, a row per house (net worth, week in or still giving orders, kept by a steward,
  out), whom the week waits on, and the final standings once decided. Nothing deletes an online game
  (Leave match hands the house over) and there is no guided tour online.
- A Playwright drive with two accounts (scratch, not in the repo): Online chosen and explained, the
  invite code, joining with it typed loosely, Start held until every house is taken, both moved onto
  the game, the clock naming the other house still to play, a cloth purchase shown at once and kept
  after a reload, one week in and the other house's table showing it, the last week in turning the
  week for both screens by themselves, and the list's "Your turn": 19 checks, no page errors.
  `check:ui`, `check:loading` and the guided tour pass for Banco.

What is still to do for Banco online: nothing for play. A computer house for an empty seat at the
start (as the Tea Race's computer captains) is not offered; the rivals fill that role.

### 2026-12-20: Phase 4, step 1: a Niccolò Rising character kept by the server

Duels between accounts (§4.4) cannot rest on characters a browser saves: a player could edit their
own save, or wind their clock on. So the first piece is a character the server keeps.

- **Chosen at creation** in the lobby ("Kept by the server", signed-in players only) and never
  afterwards: `GameState.keptByServer` is set only by the server when it creates the character, and
  a browser's whole-save write that carries the flag is refused, so an edited save can never become a
  kept one.
- **Every action goes through the server**: `POST /api/play/niccolo-rising?id=...&act=1` (not `op`,
  which the dispatcher sends to match handlers). The action is checked for shape and rebuilt from
  its known fields (`src/sim/serverKept.ts`), stamped with the database's clock in place of whatever
  the browser claimed, run by the game's own reducer under a row lock (two at once are applied one
  after the other), and stored. A refusal answers 422 with the reducer's reason (`whyIllegal`) and
  the character as kept. A whole-save write to a kept character is refused (409).
- **The browser** (`hooks/useGameCloud.ts`) shows each action at once with the same reducer, sends
  them in order, and once nothing is left to send takes the server's character, so the server's clock
  counts. Ticks stay in the browser: every action brings the character up to its own time on the
  server anyway. An ordinary character saves exactly as before.
- **Tests**: Rising's harness checks the flag and the shape check (10.4 million checks);
  `npm run test:api` checks creation and the list, both refused writes, the server's time beating a
  browser claiming thirty days ahead, refusals with their reason, other accounts and the signed-out,
  and two actions at once (1,413 checks). A browser drive created a kept character, trained once,
  saw the server keep it with no save written from the browser, and the lobby mark it. Rising's
  `check:ui`, `check:loading` and guided tour pass.

**Found on the way, Banco:** Postgres's `jsonb` keeps object keys in its own order (shortest first),
and Banco's week hands its rolls out by walking the market's keys, so a copy of a match kept in a
browser's insertion order turns a different week from the server's. Play is unaffected: the server
always reloads the match, so it is consistent with itself, and a browser never turns the week. The
API test's local copy now takes Postgres's key order after every message (it had failed on one run in
four), and the Banco hook takes the server's house after each order. Making Banco's rolls
independent of key order would be the root fix; it changes every single-player game's dice, so it
waits for a deliberate re-recording of the fingerprints.

Next: duels between kept characters. Other players' kept characters appear as opponents, the server
resolves the duel against both stored characters at its own time, and both see the result.

### 2026-12-20: Phase 4, step 2: duels between players' characters

Niccolò Rising's first player-against-player feature, asynchronous as §4.4 planned: no live
connection, no waiting for the other player.

- **The rules** (`duelPlayer`, `src/sim/actions.ts`, pure): the same fight as against a street
  opponent (`simulateDuel`, the attacker's dice, 25 energy), with both characters first brought up to
  the server's time. Only a character free in Bruges can be attacked (not in the Infirmary or the
  Steen, on the road or abroad), only between two kept characters, never one's own. The winner gains
  standing and experience as for a street opponent of that level; a beaten defender spends an hour in
  the Infirmary, a beaten attacker the time a street beating costs. **No groats change hands**: taking
  each other's purse is a griefing question left for a later, deliberate decision. Both logs say what
  happened.
- **The server** (`packages/niccolo-rising/api/game/index.ts`): `GET ?id=...&rivals=1` lists other
  accounts' kept characters (active accounts only, nearest in level first) with name, level, player
  and whereabouts, never stats or purse. `POST ?id=...&duel=<their id>` locks both rows in id order
  (two duels at once cannot deadlock), runs the duel at the database's clock and stores both; a
  refusal answers 422 with its reason.
- **The screen**: the Duels place shows a Rivals panel for a kept character, each rival's whereabouts,
  and a Fight button that says why when it cannot be pressed; the last fight names the other player's
  character. The defender reads it in their own Chronicle.
- **Tests**: Rising's harness (outcomes over forty fights each way, both characters' results, no
  purse moving, repeatability, nine refusals on deep-frozen characters, a defender healed by the
  duel's time); `npm run test:api` (the list's privacy, a fight stored for both, the beaten defender
  unattackable and shown so, one's own, ordinary characters, another account, a junk id; listing
  one's own characters fails it); a two-account browser drive (listed, fought, won, the defender in the
  Infirmary on both sides, the defender's Chronicle; 10 checks, no page errors). `check:ui` and the
  guided tour pass.

Next for Niccolò Rising, by §4.4: a shared market and houses between players, after duels. Phase 5
(the live connection, then Fireline one-on-one) is the other remaining track.

### 2026-12-20: Phase 4, step 3: Niccolò Rising's market between players

Kept characters can now trade with each other at the Waterhalle, Torn's item market in this game's
terms.

- **The rules** (`listItem`, `unlistItem`, `buyListed` in `src/sim/actions.ts`, pure): putting a lot up
  needs a kept character free in Bruges, the items held, and a whole price of 1 to 1,000,000 groats
  each; the items leave the character at once and stand in the stall, so nothing is sold twice. A
  buyer must be free in Bruges and able to pay; the seller is paid at once wherever they are, and
  told. A lot taken down comes back whole. **Decided here:** no fee, and never a purchase from one's
  own characters (it would let a player pass goods and groats between their characters).
- **The server**: a new table, `rising_listings` (row-level security on; a deleted character takes its
  lots with it), and four requests on Rising's endpoint: `GET ?market=1` (every lot from active
  accounts, cheapest first, with the seller's name), `POST ?stall=1` (at most 10 lots a character),
  `POST ?unstall=<lot>`, `POST ?purchase=<lot>` (the lot locked first, then both characters in id
  order, as duels lock them, so no two requests deadlock).
- **The screen**: the Waterhalle gains a "From other players" panel for a kept character: lots on
  offer with Buy one, your own stalls with Take down, and a form to put up something carried.
- **Tests**: Rising's harness (the stall holding goods, groats conserved buyer to seller, repeatability,
  twelve refusals on frozen characters); `npm run test:api` (listing and its refusals, what each side
  sees, a purchase paid both ways and told, the lot shrinking, one's own characters, another's lot,
  two buyers racing for the last one and exactly one getting it, no goods made or lost, the ten-lot
  limit, a deleted character's lots going; 1,483 checks); a two-account browser drive (put up from the
  screen, bought from the other, both paid in the database, taken down; 9 checks, no page errors).
  Rising's `check:ui` and guided tour pass.

Next for Niccolò Rising, by §4.4: houses between players (Torn's factions). Then the other remaining
track: phase 5, the live connection, and Fireline one-on-one.

### 2026-12-20: Phase 4, step 4: Niccolò Rising's houses between players

Kept characters can now band together in houses, Torn's factions in this game's terms.

- **The rules** (`foundHouse`, `joinHouse`, `leaveHouse` in `src/sim/actions.ts`, pure; the character
  carries `house: { id, name }`): founding costs 500 groats and needs a kept character free in Bruges
  and in no house; joining needs the same, without the cost; leaving, or being turned out, is told in
  the character's log. `duelPlayer` refuses a housemate. **Decided here:** at most ten members, a house
  joined only by its invite code (eight letters and numbers, shown only to members), and a house's
  standing is its members' standing added together. No shared purse: it would be the first money held
  by no character, and needs its own rules for who spends it.
- **The server**: two tables, `rising_houses` (name unique whatever its case) and
  `rising_house_members` (one row a character, so one house at a time), row-level security on both;
  five requests on Rising's endpoint: `GET ?houses=1` (the fifty strongest houses, and your own in full),
  `POST ?found=1`, `?join=1` (the house row locked first, so two joiners cannot both take the tenth
  place), `?quit=1` and `?expel=<id>` (the head only). A head who leaves hands the house to the member
  there longest; the last one out closes it. Deleting a character only cascades its membership, so
  reading or founding first settles what that leaves (`settleHouses`): an empty house is closed and its
  name freed, a headless one passes on as above. `?rivals=1` marks housemates.
- **The screen**: a Houses place, shown only to kept characters: your house with its code and
  members (Turn out for the head, Leave with a confirmation), forms to found or join, and the ranking.
  In Duels, a housemate's Fight is disabled with the reason given.
- **Tests**: Rising's harness (founding paid, joining, leaving and being turned out, the housemate
  refusal, refusals on frozen characters); `npm run test:api` (the not-kept refusal, a short or taken
  name, one house at a time, the code and who sees it, a loosely typed code, standing added together,
  housemates refused a duel, only the head turns out, the ten-member limit, a head leaving, the last
  one out, a deleted head and a deleted last member; 1,531 checks); a two-account browser drive (found
  from the screen and paid, joined by code, both members and the ranking shown, the housemate's Fight
  disabled with its reason, the founder leaving and the other becoming head; 10 checks, no page errors).
  Rising's `check:ui` and guided tour pass.

  Correction to step 3: its race for the last lot used a second account whose sign-in had expired by
  that point of the test, so the "loser" was turned away by a 401, not by the sale. The race now uses a
  fresh account and also checks that the other buyer was refused by the sale itself. It passes.

Niccolò Rising's part of §4.4 is now built except taking a beaten player's purse, left out on purpose.
The remaining track: phase 5, the live connection, and Fireline one-on-one.

### 2026-12-20: Phase 5, step 1: Fireline's battle in lockstep, without the relay

The first piece of §4.5 that needs no new service: a Fireline battle two people can play by sending
each other only orders, and the harness that proves two browsers stay in step.

- **Found first**: §4.5 expected the orders log to be most of the work ("today the UI mutates state
  directly in places"). It no longer does: the game screen changes the battle only through
  `processAction`, once for an order and once for a tick. What was missing was a side for each order.
- **Seats** (`src/sim/state.ts`, `sides.ts`): a battle created with `humans` (sides other than 0, only
  with a setup, never under the autopilot) is played by people on those sides. `computerSides` leaves
  them out, so the commander gives them no orders; a rank's or Brutal's terms (credits, income, build
  speed) are the computer's and never theirs; each keeps its own explored map (`exploredBy`, read with
  `exploredOf`), so standing orders and the support powers that need scouted ground work by the side's
  own map. A save whose seats are unsound loses them whole, and the computer plays those sides again.
  Without `humans` every rule reads exactly as before.
- **Orders name their side**: `processAction(state, action, side)`. Side 0 is the default; another side
  is obeyed only when a person plays it, and never runs the clock. Two exceptions, said here: the Recon
  sweep is refused in online battles (its picture is side 0's alone), and Grand War's offers are
  answered by side 0 only (Grand War stays single-player, §4.5).
- **Lockstep** (`src/sim/lockstep.ts`, pure): an order travels as `{ tick, side, seq, action }`, stamped
  `ORDER_DELAY` (3) ticks ahead. `advanceTo` applies a tick's orders before it steps, by side then the
  sender's count, so arrival order never matters; an order for a tick already past is late and dropped by
  every peer alike. `stateHash` fingerprints the whole battle with its keys sorted, so a battle read
  back from a save hashes as the one in memory; peers compare it every `CHECK_EVERY` (50) ticks.
- **Tests** (`scripts/drive-lockstep.ts`, inside `npm run drive:fire`; 60 checks): who plays which side
  and every way seats are refused or dropped from a save; orders refused for the other side, a side the
  battle lacks, the clock and the computer's side; the computer leaving a person's side alone for 1,500
  ticks while it builds on the same map without one; the order of orders and late orders. The desync
  harness: three battles of 3,000 ticks between two scripted people who build, train and attack. A second
  peer gets the same orders shuffled and advances in uneven stretches; a third joins from a save at tick
  2,000 and replays the rest. All match at every one of the 61 checkpoints, refuse the same orders, and
  leaving out one order gives a different battle.

Still to come in phase 5: the relay (§3.4, decision 5 in §7: Render or a managed service), the screen
playing through `advanceTo` with the guided tour and speed controls off, reconnecting, and the lobby.

### 2026-12-20: Phase 5, step 2: the relay, built and tested, not deployed

The relay from §3.4: a small WebSocket service (`packages/relay`, Node with the `ws` package, about
350 lines) that carries a lockstep battle's orders. Not deployed: where it runs is decision 5 in §7.

- **Who may connect**: the relay holds no database and never sees a session. The portal, which does,
  will sign a seat ticket with `RELAY_SECRET` (`src/ticket.ts`: one seat of one match, five minutes);
  the relay checks the signature and the expiry and trusts nothing else. Origins are limited to the
  portal's (`RELAY_ORIGINS`).
- **The clock is the relay's**: ten ticks a second, running only while every seat is connected. Each
  order is stamped three ticks ahead of the relay's clock (`ORDER_DELAY`, checked equal to Fireline's)
  and sent to every seat at once, so it reaches every browser before the frame that reaches its tick.
  So no order is ever late, and arrival order between browsers cannot matter. **Decided here**, against
  step 1's design where each browser stamped its own: one clock removes the late-order case entirely.
- **What it keeps**: every order of the battle, so a browser that drops out, or opens the battle on
  another device, replays from the start. Fingerprints at checkpoints: two seats differing stops the
  clock and tells everyone (a desync). It judges no order beyond shape, size (4 KB) and rate (40 a
  second); every browser's reducer refuses an illegal order alike.
- **Tests** (`npm test --workspace=packages/relay`, in `npm run check`; 54 checks, stable over three
  runs): tickets forged, re-signed, expired and malformed; a room on its own (the clock waiting, stamping,
  every refusal, rejoining to the whole log, a seat opened twice, a desync, the end); the service over
  real sockets (a refused ticket, the clock stopping when a seat drops, an order heard before its frame,
  a page from another origin refused); and two Fireline battles of 1,500 ticks played through it, each
  browser running the game's own simulation and both people's orders given by Fireline's scripted
  person, one side dropping out at tick 700 and coming back as a new browser: every shared checkpoint
  matches and the relay sees no desync.

Still to come: the portal's side (Fireline as an online game, so a match signs tickets), the screen
playing through the relay with the guided tour and speed controls off, the lobby, and deploying the
relay once decision 5 is made.

### 2026-12-20: Phase 5, step 3: Fireline as an online game on the portal

The portal's side of an online battle: Fireline joins the match platform, so two accounts can open,
join and start a battle, and each seat gets its ticket to the relay.

- **The record, not the battle** (`src/sim/online.ts`, pure): the server never runs Fireline. A match
  keeps a small record (under 4 KB): the battle's name, its setup and a seed chosen on the server, each
  player's name, and how it ended. `openingBattle` builds the same battle from the record in every
  browser (id, seed, setup, time 0, side 1 a person). The setup is cleaned to what a one-on-one battle
  may choose (map, ore, credits); always two sides, a standard map, no rank, no Grand War.
- **How it ends, decided here**: the server cannot see the battle, so each browser reports the winner
  its own simulation reached. Two reports that agree settle it. Leaving or conceding loses at once.
  Two that differ end it **disputed**, with no winner credited: either the relay missed a desync or a
  browser was tampered with, and in neither case does the server know who won.
- **Tickets** (`shared/portal/server/relayTicket.ts`, `op=ticket` in `matchApi.ts` for a spec with
  `relay: true`): only a seat holder of a running match, not handed to the computer, gets one; it is
  signed with `RELAY_SECRET` and comes with `RELAY_URL`. Without both set, the answer is 503, "online
  battles are not open yet", which is where production stands until the relay is deployed. No schema
  change and no new Vercel function: Fireline is one more line in `MATCH_HANDLERS`.
- **Tests**: Fireline's harness (the record: choices cleaned, the opening battle identical from a copy,
  every refusal, agreement, dispute, leaving after reporting, conceding); `npm run test:api` (three
  players refused, the setup cleaned on the server, the record small, both browsers' opening battle the
  same, no ticket without the relay set up, in the lobby, to an account without a seat, after the end,
  or for a game not played through the relay; each seat's ticket read by the relay's own reader;
  agreement, dispute and leaving through the endpoint; 1,579 checks); the relay's tests check the
  portal's signer produces exactly the relay's tickets.

Still to come: the screen (opening a battle from the record, playing through the relay with the guided
tour and speed controls off, reporting the end), the lobby's online panel, and deploying the relay once
decision 5 is made.

### 2026-12-20: Phase 5, step 4: Fireline online on the screen

Two accounts can now play a Fireline battle against each other from the lobby, end to end, wherever a
relay runs. Production still answers "not open yet" until the relay is deployed (decision 5).

- **Side 1 sees the battle as its own** (`src/sim/seatView.ts`): Fireline's screen assumes "you" are
  side 0 in about 145 places. Rather than teach each a seat, the second player is shown the battle
  with sides 0 and 1 swapped (units, structures, purses, explored ground, powers, mines, sites, the
  review's history and more). Orders never name a side, so an order given on the view is side 1's order
  in the real battle. The harness holds the view to that: 1,552 orders at six moments of a battle, each
  applied to the battle as side 1 and to the view as side 0, must be taken or refused alike and give the
  same battle (207 were legal). Breaking one swap on purpose fails it. The view's log is empty: side 0's
  messages are not side 1's (a gap, said here).
- **The browser's link** (`src/online/lockstepClient.ts`, no React, so the relay's tests run it under
  Node): opens the relay with a ticket from the portal and opens it again with a fresh one whenever the
  connection drops; advances the battle towards the relay's frame a bounded number of ticks at a time,
  so a replay after joining never freezes the page; sends fingerprints; reports the winner once.
- **The screen** (`GameScreen.tsx`, an `online` prop): the clock is the relay's, so no pause, speed,
  saving or guided tour; an order goes to the relay and is applied when it comes back stamped; the top bar
  shows whom you face, waiting, catching up or a desync, and Concede. `src/pages/OnlineBattle.tsx` at
  `/online/:id`: the lobby with the code and Start for the host, the battle, and the result. While the
  battle runs it watches the match, so the other player conceding ends it at once. The lobby gains
  section 05, Online battles: open one on a chosen map, join by code, and the list.
- **Tests**: the seat view in Fireline's harness (above); the relay's tests now play the browser's own
  link against the real relay, each person's orders asked of their own seat's view first, side 1's
  connection cut at tick 600 and the link finding its own way back: every checkpoint matches, no desync
  (65 checks). A two-browser drive with the relay, the API and Fireline's dev server running locally:
  Ana opens a battle on the River map, Ben joins by code, Ana starts, both screens play through the relay
  with no pause or save, both queue a Generator and each pays from their own purse, ten seconds on there
  is no desync, Ben concedes and Ana is shown victory and Ben defeat (11 checks, no page errors).
  Fireline's `check:ui` (32) and guided tour pass.

Known gaps, for later: side 1 gets none of side 0's battle messages; the top bar still names a
difficulty ("Normal"), which means nothing against a person; the support bar lists the Recon sweep,
which online battles refuse. Still to come in phase 5: deploying the relay (decision 5), then 2v2.

### 2026-12-20: Phase 5, step 5: the three gaps closed

- **Each side hears its own messages.** The battle's messages were written for side 0 alone: some 60
  places in `src/sim/` read "if this is side 0, log it". Those a skirmish can reach now say
  `tell(s, owner, ...)` (and `alarmTo`, `state.ts`; Grand War's diplomacy and the Generals', season and
  upkeep messages, none of them in an online battle, keep their own): side 0's log as always, and in an online battle a message marked `to` for the
  other person; for a computer side, nothing, exactly as before. Messages about another side (an enemy's
  structure destroyed, an enemy's missile) go to every other person by `peopleOf` and `warnOthers`. A
  capture now tells both halves, the taker and the loser, where only one could be side 0 before.
  `seatView` shows each seat its own and no one else's.
- **The Recon sweep works online.** A sweep now carries its side (side 0's still carry none, so saves
  and replays are unchanged), shows only that side the ground, and is drawn only on its own side's
  screen. The online refusal is gone.
- **"One on one"** in the top bar in place of a difficulty.
- **Tests**: the seat view's check now also requires each order's message to reach side 1 in the same
  words it reaches side 0 on the view (1,552 orders, 207 legal, 32 with a message); side 1 heard 23 of
  its own messages in one battle and none of side 0's; a battle against the computer marks no message;
  the Recon sweep per side (5 checks). **Offline identity**: twelve whole computer battles of 6,000 ticks
  (two, three and four sides, teams, the Island, events and sites, naval) hash byte for byte the same
  before and after, messages included. The two-browser drive adds two checks (the label, and Ben told
  his Generator is ready): 13 of 13.

Still to come in phase 5: deploying the relay (decision 5), then 2v2.

### 2026-12-20: Phase 5, step 6: two against two, and three or four for themselves

Online Fireline now takes two, three or four commanders: one on one, each for themselves, or two
against two.

- **Every seat sees itself as side 0** (`seatView`): the view now swaps side 0 with any seat and leaves
  every other side where it is, teams included. The harness checks every seat of a two-against-two
  battle (about 1,600 orders each) and a seat of a three-sided one. An attack on every other side's
  Command Yard was added to the orders tried, after a deliberate break of the team swap was caught by
  the direct check but not by the order-by-order one; both catch it now.
- **Surrender is an order in the battle** (`{ type: 'surrender' }`, `commands.ts`): every structure and
  unit of the side falls at one tick in every browser; the side's team-mates play on. The browser sends
  it to the relay, then `{ t: 'leave' }` on the same connection: the relay stops waiting for that seat
  and never lets it back (`Room.depart`).
- **The record** (`online.ts`): seats 2 to 4, the battle's teams kept on it. One on one, leaving still
  hands the other the win at once. With more, the battle goes on in the browsers and every seat still in
  must report the same winner; differing reports are disputed; everyone gone, nobody won. `wonOnline`
  says whether a seat's team won. Reports are now sent **without a version**: in testing, four
  browsers' departures and reports moved the version at once and one report was lost on a retry
  against a version that had moved again. A report does not depend on the board, and a browser now asks
  first whether the match is still being played.
- **The screens**: the lobby chooses two, three or four commanders and, with four, two against two. The
  top bar says whom you face and with whom; Concede is now Surrender; a player who has surrendered sees
  that the battle goes on without them, and the result when it ends.
- **Found in the browser, not by any harness**: a React hook added after the battle page's early return
  (the repo's own warning, "load the page after adding a React hook"). Typecheck and every harness
  passed; the page failed to render. Moved above the return.
- **Tests**: Fireline's harness (four people in step through a shuffled peer at every checkpoint; every
  seat's view; surrender one on one and in teams; the record with three and four seats; 115 checks in
  the lockstep sections); the relay's (a seat leaving for good, the clock running on, no coming back;
  four browsers' links through the real relay with one surrendering mid-battle, the other three matching
  at every shared checkpoint; 76 checks); `npm run test:api` (four seats, teams on the record, the fourth
  seat's ticket, one leaving without ending it, the three still in settling it; 1,591 checks); a
  four-browser drive (four join, all four play, each told their team-mate, each pays from their own purse,
  Cleo surrenders and the others play on, Ana surrenders and Ben and Dan are shown victory, Cleo comes
  back to the defeat; 10 of 10 on four runs) and the one-on-one drive again (13 of 13).

Still to come in phase 5: deploying the relay (decision 5).

### 2026-12-21: Phase 6, step 1: The House of Niccolò, people in rival houses' seats

The engine's foundation for §4.6: a free-play game where people play rival houses beside the player.

- **Found first**: the rivals already use the same units, warehouses, buildings and purses as the player,
  but about 160 places treat 'player' as special: the order rules, the Medici credit line, household and
  interest, favour with the powers, loans to princes, the ledger, chapters, the rivals' schemes, alerts.
- **Seats** (`src/sim/state.ts`, `people` in free play only): the rival houses people play. The computer
  neither thinks nor schemes for them (`thinkHouses`).
- **Orders through a swap** (`src/sim/online.ts`): an order for a person's house is applied to the game
  with that house and 'player' swapped (`swapHouses`, exact values and keys only, so 'medici' as a word
  elsewhere is safe) and swapped back: all forty-odd order rules serve every seat unchanged, as Fireline's
  `seatView` does. `houseView` is that person's game, with their own favour, loans and battles
  (`personal`), no ledger, and only their chronicle entries. Nothing a person does reaches the player's
  records: the harness requires it of every order tried. The clock is nobody's to move by order.
- **Money per house**: debt instead of a negative purse, the household, the Medici line's interest,
  paydown and reckoning (`houseMoney`, `creditLimit(s, owner)`) run for every person, the player first so
  a game without people runs exactly as before. A person ruined by the Medici loses their house (`ruin`)
  and the game goes on; the player's ruin still ends it. Loans to princes are repaid to each person's
  own book (`loansDue`).
- **Messages per house** (`tell`, `world.ts`): arrivals, raids, robberies, agents' missions and the
  Medici's letters reach the person whose house it is, marked `to`.
- **Unchanged without people**: the harness's recorded fingerprints of whole faithful games
  (`IDENTITY`) still match.
- **Tests** (`scripts/drive-online.ts`, inside `npm run drive:house`; 29 checks): seats and every way
  they are refused; the computer standing aside; 23 orders for St Pol (21 taken) giving the same game as
  on its view and never touching the player's records; borrowing on St Pol's own credit line; messages
  marked and shown to the right house; debt instead of a negative purse; ruin; the view; a loan to a
  prince made, repaid and counted to St Pol alone. Breaking the isolation, or letting the computer think
  for a person's house, fails it.

Still to come for §4.6, in order: the rivals' schemes against people other than the player (today they
target only the player, as their relations, regard and spies are kept towards the player); per-house
alerts and the ledger; the shared day clock in lockstep through the relay, with the agreed rule for
speed and pause; the portal's match record; the screens.

### 2026-12-21: Phase 6, step 2: each person's relations, and the rivals scheme against everyone

- **A leak found in step 1, closed**: what a rival thinks of the player (`regard`) and the player's
  spies on it (`watchedUntil`) are kept once, on the rival's own record. Step 1 left them shared, so a
  person's spy on Doria set the player's spy relation with Doria, and a person's sabotage soured Doria
  against the player. Each person now has their own relations with every house (`personal.rel`), and the
  agents' missions read and write the sender's (`relation`, `seat.ts`); the player's and the computer's
  stay on the house record as before.
- **One way in and out** (`src/sim/seat.ts`): `enterHouse` gives a person's view (that house as
  'player', their favour, loans, battles and relations in place of the player's), `leaveHouse` folds what
  happened there back and restores the player's records exactly. Orders (`processActionFor`) and schemes
  both go through it.
- **Schemes against every person**: when a rival's scheme falls due in a game with people, the dice pick
  one of the people (only then, so a game without people draws exactly as before), and the scheme runs in
  that person's view: it reads their regard and their spies, strikes their house, and tells them.
- **Tests** (`scripts/drive-online.ts`; 39 checks in all): St Pol's spy watches Doria for St Pol alone and
  St Pol is told; one scheme forced until the dice pick St Pol, then the player's favour, standing,
  relations and chronicle all checked untouched; three years of play with two people, schemes reaching
  them; a game without people replaying exactly. Breaking either the person target or the per-person
  relation fails them. The faithful game's `IDENTITY` hashes are unchanged, and step 1's full harness and
  `check:deep` passed before this step began.

Still to come for §4.6: per-house alerts and the ledger; the shared day clock in lockstep through the
relay, with the agreed rule for speed and pause; the portal's match record; the screens.

### 2026-12-21: Phase 6, step 3: the shared day clock, in lockstep through the relay

- **Lockstep for the House** (`packages/house-of-niccolo/src/sim/lockstep.ts`, pure): an order travels as
  `{ day, house, seq, action }`, stamped a day ahead (`ORDER_DELAY`). Each day's orders apply before the
  day runs, the player's house first, then the people's in order, each in the sender's own count; through
  `processActionFor`, so a house orders only its own. An order to move the clock is refused for every
  house, the player's too: the clock is the relay's. `stateHash` every seven days.
- **The relay's clock per game** (`packages/relay`): the ticket carries the game's pace (`r`, ms a tick:
  Fireline's a tenth of a second, the House's a day); the room ticks at it (`Room.due`). **The agreed rule
  for speed and pause, decided here**: each seat may ask for a pace from a quarter to four times the
  game's own, and the clock runs at the slowest any seat still in has asked for, so nobody is rushed; any
  seat may pause, three times a game, for at most a minute, and any seat may resume. Fireline's screen
  sends neither, so its battles run as before.
- **Tests**: the House harness (`scripts/drive-online.ts`): a year with the scripted player playing the
  player's house, St Pol and Doria from each one's own view; a peer fed the orders shuffled in uneven
  stretches matches at every weekly checkpoint, a peer joining from a save reaches the same game, an
  order taken left out gives another game, the clock refused by order, late orders dropped. The relay's
  tests: pace, the slowest-wins rule and its limits, pause, resume, the pause running out, the limit of
  three; a ticket's pace and one out of range; and the House played through the real relay by two
  browsers at its own pace, matching at every shared week (96 checks).

Still to come for §4.6: per-house alerts and the ledger; the portal's match record and tickets for the
House; the screens (the clock controls send `speed`, `pause` and `resume`).

### 2026-12-21: Phase 6, step 4: The House of Niccolò on the portal

- **The record** (`packages/house-of-niccolo/src/sim/onlineMatch.ts`, pure): the server keeps a small
  record (under 2 KB): name, a seed chosen on the server, the rival house each seat after the first
  plays (St Pol, Doria, the Vatachino, in that order; seat 0 the player's house), the names, and each
  browser's report. `openingHouseGame` is the same free-play game in every browser (variety on, the
  richest-house goal, the people seated). **Decided here, how a game ends**: at the first day of 1484,
  or when only one person's house is left, the person's house worth the most has won (`houseWinner`;
  the player's ruin ends it for all, the best of the rest winning). Reports settle it as in Fireline:
  all still in must agree, differing ones are disputed, and with two a leaver hands the other the win.
- **The server** (`api/game/match.ts`, one line in `MATCH_HANDLERS`): two to four seats; `relayPace`
  1000 on the spec, so each seat's ticket carries the House's pace (a day a second at normal speed, the
  relay's slowest-wins rule on top). Tickets 503 until the relay is set up, as for Fireline.
- **Tests**: the House harness (seats to houses, the opening game identical from a copy of the record,
  the winner at the end and as the last house standing, every refusal, three seats with one leaving,
  two with one leaving, a dispute; 12 checks); `npm run test:api` (five refused, three joining and
  starting, the small record, the opening game every browser builds, no ticket before the relay is set
  up, the third seat's ticket at the House's pace and read by the relay's own reader, three reports
  settling it; 1,607 checks in all).

Found and **not yet solved**: an online House game runs for hours (24 years at a day a second is about
two and a half), longer than the relay keeps an idle room (30 minutes) or a battle (two hours). A game
played over several sittings needs checkpoints kept on the portal, from which the relay's room can be
opened again. That is the next step, then per-house alerts and the ledger, then the screens.

### 2026-12-21: Phase 6, step 5: save points, for a game over several sittings

- **The table** `match_checkpoints` (`db/schema.sql` and `schema.ts`, row-level security on, data-API
  roles revoked): per match the agreed save point (tick, fingerprint, state), each seat's latest claim,
  and a state awaiting agreement.
- **Agreement, never trust** (`saveCheckpoint`, `shared/portal/server/matches.ts`; `op=checkpoint` for a
  spec with `checkpoints`): each seat sends its fingerprint of the game at a tick; any seat may send the
  state too. The portal computes the fingerprint of an uploaded state itself, with the game's own
  `stateHash` (`checkpoints.hashOf` on the spec; for the House, `isCurrentShape` first), and refuses one
  that is not the game it claims. A state becomes the save point only when **every seat still in** has
  claimed that same tick and fingerprint. A forged game with its own true fingerprint is held but never
  kept, since the honest seats claim another; an older claim never takes a save point back. At most
  512 KB (a House game is about 52 KB).
- **Resuming**: a seat's ticket carries the save point's tick (`t0`), and a fresh relay room starts its
  clock there, so every stamp follows on from it; the browsers load the save point (`GET op=checkpoint`)
  and play on. What was played after the last save point and before everyone left is lost: the browsers
  will send a save point every game month or so (the screen step), so a sitting loses at most that.
- **Tests**: `npm run test:api` (none at first; a state not matching its fingerprint refused; a forged
  game held, not kept; waiting for the others; a seat disagreeing; agreement making day 30 the save
  point; read back the same game; nothing for an account without a seat; an older claim refused; over
  512 KB refused; the next ticket's `t0`; no save points for Fireline; and the second pass, a database
  from before the table, set up by the API itself; 1,633 checks); the relay's tests (a room opened at a
  save point stamping from it; a ticket's start, and one out of range; the House resumed through the real
  relay from a weekly save point, the two browsers agreeing again; 101 checks).

Also noted: a free-play House left wholly alone goes bankrupt in about a year and a half, and today the
player's ruin ends the game for everyone (`houseWinner` then crowns the richest of the rest). Whether an
online game should instead go on without the player's house is a rule to decide before the screens.

Still to come for §4.6: per-house alerts and the ledger, then the screens (with the clock controls and
save points every game month).

### 2026-12-21: Phase 6, step 6: each person's own accounts book and alerts

- **Books per person** (`ledger.ts`, `ledgerOf`): the accounts book (routes, cities, lifetime lines, the
  cost of goods in each hold, the latest sales, the monthly balance-sheet series) was the player's alone,
  and another person's orders ran with none. Each person now keeps their own (`personal.ledger`), written
  by the same rules: every record function takes the owner's book, the cost-of-goods lookup names the
  owner's warehouse rather than the player's, the monthly series puts the player's house in the column a
  person's view shows for it, and `ledgerDay` keeps every person's book. Their view (`enterHouse`)
  carries their book, so the accounts page and the hold costs read theirs. Against the computer only the
  player's book exists and is kept exactly as before: the `IDENTITY` hashes did not move.
- **Alerts per person** need no new code: `alerts(houseView(s, house))` reads the person's own purse,
  credit, units and book through the view.
- **Tests** (`scripts/drive-online.ts`, 65 checks in the online sections): a year of play by the scripted
  player for the player's house and St Pol: St Pol's book has its own routes and twelve months; no unit
  of either house in the other's book; St Pol's accounts page shows its own worth and purse; St Pol over
  its line is warned (over credit, cash low, an idle unit) and the player is told nothing of it. Making
  every person share the player's book fails them.

Still to come for §4.6: the screens (the clock controls, save points every game month, the accounts
page and alerts from the person's view), and the open rule: whether the player's ruin ends an online
game for everyone (as today) or only breaks up the player's house.

### 2026-12-21: Phase 6, step 7: the player's ruin, decided

**Decided with the owner**: online, the player's ruin breaks up only the player's house, as any other
person's does, and the others play on; when no person's house is left standing, the game is over.
Against the computer it still ends the game, exactly as before (`IDENTITY` unchanged). `ruined` now
takes any house; a ruined house, the player's included, takes no orders and cannot win (`houseWinner`).
Tested in `scripts/drive-online.ts`: online, the player's house broken up and St Pol playing on, the
player's orders refused and St Pol's taken, St Pol told, everyone ruined ending the game, a lone game
still ending at the player's ruin, and the ruined player unable to win at the end.

Still to come for §4.6: the screens.

### 2026-12-21: Merged with main: Niccolò Rising retired, Mahjong added, Fireline's replays

- **Niccolò Rising was retired on main** (#106, the owner's decision): its package, routes and harnesses
  are gone, so this branch's online work for it (characters kept by the server, duels, the market and
  houses between players, phase 4 above) left with it, and its three tables (`rising_listings`,
  `rising_houses`, `rising_house_members`) were taken out of the schema before ever reaching the live
  database. The build log entries above stay as the record of what was built.
- **Fireline**: main added battle replays (`replay.ts`, every order of side 0 recorded), survival, the daily
  challenge (lobby section 04) and the map editor. `processAction(s, a, side)` now records only side 0's
  orders; an online battle is never created with a replay log. Online battles move to lobby section 06.
  Main's `fireline-online-play-decision.md` (10 December: "decided, not built; decide on the relay
  first") is superseded: the owner chose to host the relay on Render (21 December), and this branch
  builds the plan that record set out.
- **Mahjong**, a ninth game on main, gets the shared copies; it offers no online play.
- **Schema**: the save-point table (`match_checkpoints`) now has its own creation block, so a database
  that already has the match tables gets it too.

### 2026-12-21: Merged with main again, and Fireline's large Expanse maps

Main's production chains, the Three Stag Race look and two Founder's Ledger changes merged in. Two
conflicts: the shared-code list (main's portal bar files and this branch's match client, both kept) and
DEPLOY.md (main's page name, this branch's turn reminders). The 100 deep-check failures in "Larger maps:
maps at large and huge" were the test, not the maps: it measured every map type at the size's width,
and the Expanse has been twice as wide since round two. It now reads `mapTilesOf` per type and asserts
the doubling.

### 2026-12-21: Phase 7: The Founder's Ledger cohorts

A cohort is a group (a leadership team, a training group) working through the same set of judgement
calls. The owner names it, picks the set (the founding ten, operations, sales or six everyday calls)
and adds people by username, as the wedding planner shares a plan. Everyone answers on their own; once
you have answered a call you see how the group split across the three options, who chose to be named,
and the group's average cost on the four practice meters beside your own.

The rules, all on the server (`packages/founders-ledger/api/game/cohort.ts`, `?cohort=<op>` on the
game's endpoint, so no new Vercel function):

- Every query names the caller as a member. No path to a cohort, its people or answers by id alone.
- An answer is final: the first stands, so nobody looks at the group and then changes their mind.
- A call's results show only to someone who has answered it, and only once three people have
  (`COHORT_MIN_ANSWERS`): with two, each could work out the other's choice.
- Names only for people who switch on "Show my name". Only the owner sees who is in the cohort.
- Only the owner adds, removes or deletes; a member may leave. Leaving or removal deletes that
  person's answers (the answers table cascades from membership).
- Limits: 40 people a cohort, 10 cohorts an owner, names up to 60 characters.

Three tables (`ledger_cohorts`, `ledger_cohort_members`, `ledger_cohort_answers`), in `db/schema.sql`
and `schema.ts`, row-level security on and the Data API roles revoked like every other.

The server checks answers against `src/ledger/cohortDecks.ts` (each set's card ids and option counts),
not against the engine: the engine is a plain JavaScript browser module, and importing it into a Vercel
function risked the kind of production failure the shared-code copies exist to avoid. `npm run drive:fl`
fails if that list and the engine disagree (proved by changing one option count).

Tests: `npm run test:api` (63 checks, run twice: every refusal, finality, the three-answer threshold, names,
leaving, removal, limits, and nothing left behind on delete; on a fresh and an older database), the
drive's drift and cost checks, `npm run check:ui` now visits the cohort list and an answered cohort,
and a three-browser drive (19 checks: start, add, answer, the hidden split at one and two, the split
and names at three, a phone in dark mode without sideways scroll, leave, delete).

### 2026-12-21: Phase 6, step 8: The House of Niccolò on the screen

- **The lobby** (`components/OnlineFortunes.tsx`): open a table of two, three or four merchants, pass its
  code on, join by code, reopen your games. The waiting room shows which house each seat will play.
- **The game** (`src/pages/OnlineHouse.tsx`, `/online/:id`): the ordinary `GameScreen` with an `online`
  prop, so every panel and order serves every seat (the view puts the person's house in the player's
  place). Orders go to the relay rather than the reducer and land the next day in every browser. The speed
  buttons ask the relay: a pace (the slowest anyone asks for wins; Fast is two days a second online and
  Very fast four, the relay's limit) or a pause (three each, a minute each, anyone may resume). Cards and the
  Menu never stop the shared clock. A bar above the map shows the table's standings, orders on their way
  and the connection; the header's place and the Goal tab count only the people's houses. The Menu offers
  the pauses left and leaving the table for good. At the end, the result and standings; each browser reports
  the winner and the portal settles it.
- **The browser's link** (`src/online/houseLink.ts`): the relay's clock is the game's (a tick a day from the
  opening day); fingerprints every week; a save point offered to the portal every 28 days with the game; on
  opening, the agreed save point if there is one. Tested against the real relay in `packages/relay`'s suite
  (three people, a pace, a pause and a resume seen by all, a connection cut and restored, one leaving, save
  points agreeing on every shared day; 120 checks).
- **The relay**: a ticket may carry its game's order delay (`d`, one to thirty ticks; `relayDelay` on the
  spec). The House's is one day: Fireline's three ticks would have been three seconds an order.
- **Found and fixed, a desync.** The three-browser drive reloaded one browser, which opened from the save
  point the portal had kept, and it went out of step at once. Postgres's JSONB returns object keys in its own
  order, and the House's rules walk object keys in about forty places, so a copy with every value the same
  played on differently from the next day. Every browser now puts its game into one order (`canonical`,
  `lockstep.ts`) at each save point, on the same day, and puts a save point read back into it too. The
  harness holds both sides (`drive-online.ts`, key order: the hazard real, and fixed by the one order).
- **Verified** with three accounts in three browsers through a local relay (27 checks, three runs clean):
  joining, each seat told its house, the shared pace and its labels, orders landing in each person's own
  house, a pause and a resume, a save point agreed by all three, a reload staying in step, another sitting
  from the save point after the relay restarted, one leaving and the others playing on, the Goal tab, and a
  phone without sideways scroll. `npm run check:ui` for the House (52 checks) and its guided tour unchanged.

Still open: the map moves units in whole days between the relay's frames at 4 a second, smoothed
between days as the game alone is. Both are for a later round if they matter in play.

### 2026-12-21: The relay, ready to deploy on Render

- **Found, a blocker for going live:** the portal's Content-Security-Policy (`vercel.json`) allowed
  `connect-src 'self'` only, so once the relay ran on Render every browser would have refused to connect
  to it, and both real-time games would have failed with nothing but "cannot connect".
- **The policy** now allows `wss://three-stag-relay.onrender.com`, the address `render.yaml` gives the
  relay. `scripts/check-relay-csp.mjs` keeps the two in step: `npm run check` fails while the blueprint's
  service is a host the policy does not name, and every portal build fails at its first step while
  `RELAY_URL` is not a `wss://` address the policy allows, saying what to change. Tried: the blueprint's own
  name passes; a renamed service, another host and an `https://` address each fail with their reason.
- **The blueprint** (`render.yaml`): one web service, Starter plan (the free plan sleeps and drops every
  connection), Frankfurt, one instance (rooms live in memory), health check `/health`, builds only when the
  relay changes. Its build and start commands were run on a fresh checkout: nine packages in two seconds,
  and `/health` answered.
- **The steps** for the owner, Render then Vercel, are `packages/thrash-margin/DEPLOY.md` §5.

### 2026-12-21: The House of Niccolò: leaving the table hands the house on

- **The rule** (`leaveTable`, `src/sim/online.ts`): a person who leaves the table for good leaves on the day
  their leaving lands, in every browser alike. A rival house (St Pol, Doria, the Vatachino) goes back to the
  computer, which thinks for it from that day with the units, buildings and money the person left. The
  player's house, which the computer has never run, takes no more orders, and its trade routes run on.
  Either way the house is out (`left`): it cannot win, and when every person's house is out or broken up
  the game is over. Everyone is told in the news. In a game against the computer it does nothing.
- **How it travels:** not one of the game's own orders, so the single-player reducer never sees it. The
  leaving browser sends it to the relay as an order (`LEAVE_TABLE`, a `LockAction` in `lockstep.ts`), then
  says it has gone, on the same connection, so the order is stamped first; every browser applies it on its
  day. The screen's Menu says which of the two happens to your house.
- **Found by the harness:** without a check, leaving would have applied to a game against the computer too
  (its one house is the player's). It now applies only to a game with people.
- **Tests:** the House harness's leaving section (the computer thinking for Doria again, her old seat's
  orders refused, the same game whatever order the orders arrive in, the player's units moving day by day
  exactly as if the person had stayed and given no orders, a richer house that left not winning, the last
  person leaving ending the game, nothing at all against the computer; `IDENTITY` unchanged); the relay
  suite (a leave through the real relay hands Doria to the computer in both remaining games; 122 checks);
  the three-browser drive (the bar, the Goal tab and the news after Cleo leaves; 30 checks, two runs clean).

### 2026-12-22: Close-out: the table plays on without someone away five minutes

**Decided with the owner**: in a real-time game, rather than wait for someone who has closed the page, the
others play on after a few minutes and that person is closed out. Five minutes, in both real-time games,
one constant each (`CLOSE_OUT_MS`, the House's `onlineMatch.ts`, Fireline's `online.ts`).

- **The relay** keeps the rule (`closeOutAway`, `room.ts`): while at least one seat is connected and
  waiting, a seat away five minutes (from when the waiting began, or from when it went, whichever is later)
  is closed out. The relay gives the game's own leaving order for it (the House's `LEAVE_TABLE`, so the house
  is handed on exactly as if they had left; Fireline's `surrender`), stamped like any order, so every browser
  applies it on the same tick; then departs the seat, so the clock runs on, and refuses it if it returns,
  saying why. Nobody is closed out while nobody is connected: a table that all stopped for the day waits
  for the first back, and the others then have five minutes to arrive.
- **The portal** has to know, or the result could never be settled. The relay sends everyone its word, an
  HMAC under the secret it already shares with the portal (`closeOutProof`); a browser at the table passes
  it on (`op=closeout`), and the portal retires the seat (`retired_why` 'closed') only with that word. Nobody
  can close a rival out: a made-up word, the word for another seat or another match are refused.
- **The screens** count down while the table waits ("the table plays on without them in 4:59"), and someone
  closed out is told so when they return. The House's introduction, menu and Goal tab, and Fireline's lobby,
  say what five minutes away means.
- **Tests**: the relay suite (on a fake clock: never a moment early, never while nobody is here, a seat back
  in time stays; the tickets' fields; the portal believing exactly the relay's word; and through the real
  relay with the House's links, a three-person table losing one, closed out at five minutes, Doria handed to
  the computer, the two playing on in step, the one closed out refused; 146 checks). `npm run test:api` (the
  tickets carry the rule; every false word refused; the true one retires the seat; a second report harmless;
  no ticket afterwards; none for a game without the relay; 1,673 checks). In real browsers, a real five
  minutes: the countdown, the table playing on at 299 seconds, the portal recording the close-out from the
  browsers' word, the news, and the one closed out told why on return (7 checks). Fireline's two-browser
  drive unchanged (13 checks).

### 2026-12-22: The table's call, and a database setup bug found on the way

- **Why:** with close-out, someone who would gladly have played could be closed out without ever knowing
  the table had sat down. Now the missing are emailed at once.
- **The rule** (`packages/thrash-margin/api/_lib/tableCall.ts`, `op=summon` on a real-time game, handled in
  `api/play/[kind].ts`, where the email service is): a browser at a table that has waited 20 seconds (so
  people sitting down together are never emailed) names the seats the relay waits for. The portal emails
  each, at most once in half an hour however many browsers ask (each seat claimed before the send; a failed
  send undoes the claim), never the caller, never a seat out, never an account inactive, without an
  address or with game reminders off (the turn reminders' switch and unsubscribe link). It says who waits
  and what five minutes away means, and links only to `PORTAL_URL`: without it, or without the email
  service, nothing is sent. The screens say who has been emailed, while they are still missing.
- **Found on the way, a setup bug:** the new column (`match_seats.summoned_at`) first sat inside a block of
  the automatic setup guarded by an older column, so it would never have reached a database that already
  had that column; the development database showed it. A new check in `npm run test:api` drops each
  column the setup adds from a complete database, one at a time, and requires it back. It found eight more
  columns in the same shape (harmless today, since each was added with its guard, but the same trap for
  the next person). The blocks now take their columns from lists (`addColumns`, `MATCH_TURN_COLUMNS`,
  `MATCH_ROUND_COLUMNS`), so a guard and its columns cannot disagree.
- **Tests:** `npm run test:api` (the table call: nothing without the email service or `PORTAL_URL`, the
  seats checked, one email each, who waits and the link, once in half an hour, not the caller, not someone
  with reminders off, a failed send undone, nobody outside the table, none for a turn-based game; every
  added column reaching a database that lacks only it; 1,721 checks). In real browsers with the emails
  caught locally: one email, to the person missing alone, not to someone who sat down a moment late, and
  the bar saying so (4 checks); the main three-browser House drive unchanged (30).

### 2026-12-22: Merged with main: the Tea Race's phase 3, Fireline's spies

- **The Tea Race**: main's phase 3 (the Command Deck, contested quays, privateers, port upgrades) added
  orders the online check did not know: `BID_BERTH`, `HIRE_ESCORT`, `TAKE_MARQUE`, `RAID`, `UPGRADE_PORT`,
  `STORE_CARGO`, `TAKE_CARGO` and `COMPOUND` would have been refused in every online game. They are in the
  check now (a berth bid's amount as a sum of money), and `scripts/drive.ts` reads the game's own order list
  and fails while any is missing (proved by leaving one out). Two whole online games on the full preset send
  the new orders through the check as a browser would (escorts, letters of marque and raids were taken;
  the computer's chooser picked no port upgrade or berth bid, which the shape test covers). The screen took
  main's new layout, with the match bar, this browser's captain as the viewer everywhere main reads one, and
  the online alert carried into it.
- **Fireline**: main's spy rebuild wrote its messages the single-player way (`if (owner === 0) log(...)`),
  so online the second person would never have heard of their own Spy. Every one now goes to the side it
  concerns (`tell`), as do the stolen-research, research-finished and fuel messages main had also written
  that way: against the computer exactly the old lines, so battles replay unchanged. A section in
  `drive-lockstep.ts` holds it. A computer commander's attack wave is never read for a side a person plays.
  Grand War's diplomacy keeps the single-player voice: an online battle is never a Grand War.

### 2026-12-22: The Tea Race's rarer orders tried online in real games

The computer's chooser never hires an agent, so port upgrades and the warehouse never came up in a whole
online game. The full-preset online games in `scripts/drive.ts` now try them at human turns, on the side:
hire an agent where a ship lies, upgrade to a warehouse, store a lot, take it back, each sent through the
online check as a browser would and required to give exactly what the reducer gives. All four were taken
and matched. A berth bid still has only its shape tested: it needs a full quay with a ship in the roads,
which these four-captain games never produced.
