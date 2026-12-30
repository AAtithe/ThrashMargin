# The Thrash Margin portal — working notes

The suite is marketed as **Three Stag Race** (`landing/three-stag-race/`, below); Thrash Margin is
one of its games and the repository's name. The name is a nod to the three stags of the Stanley coat of
arms and to three siblings: the owner, a brother and a sister. No crest is shown, by the owner's
choice: the name alone, in spaced capitals. The look is black on white (or white on black), after the
calm of The White Company, with the games' screenshots as the only colour. It was briefly "Race of
Scorpions" (2026-12-20); that name, the title of a Dunnett novel, still belongs to the Niccolò games'
chapter of that name and nowhere else.

Nine games served from one deployment, one Postgres/Supabase instance, and one account system:
`packages/thrash-margin`, `packages/niccolo`, `packages/house-of-niccolo`,
`packages/steady-eddie`, `packages/tea-race`, `packages/fireline`, `packages/mahjong`,
`packages/bird-and-bastard` (Rise of The Bird and The Bastard) and
`packages/founders-ledger` (a CEO coaching game, opt-in: see below). Beside them, one private tool on the same accounts:
`packages/wedding`, a wedding planner shared by two accounts (opt-in; `wedding-planner-design.md`).
Each game's design document is at the repo root (`tea-race-design.md`, and so on) and carries its own
build log; read the relevant one before changing a game's rules.

---

## Invariants — do not break these

### 1. Every game requires a signed-in account. There is no guest path.

All nine lobbies gate on `if (!user)` and show a sign-in panel. **Do not add a guest, anonymous,
demo, or "try it without an account" route back in**, and do not relax the gate to make local
development or testing easier. A guest path existed once and was deliberately removed
(`7c0e0a0`); it is not an oversight and it is not a TODO.

The gate lives at:

| Game | File |
|---|---|
| Thrash Margin | `packages/thrash-margin/client/src/pages/Lobby.tsx` |
| Banco di Niccolò | `packages/niccolo/src/pages/Lobby.tsx` |
| The House of Niccolò | `packages/house-of-niccolo/src/pages/Lobby.tsx` |
| Steady Eddie | `packages/steady-eddie/src/pages/Lobby.tsx` |
| The Tea Race | `packages/tea-race/src/pages/Lobby.tsx` |
| Fireline | `packages/fireline/src/pages/Lobby.tsx` |
| Mahjong | `packages/mahjong/src/pages/Lobby.tsx` (and `src/pages/Learn.tsx`) |
| Rise of The Bird and The Bastard | `packages/bird-and-bastard/src/pages/Lobby.tsx` (and `GameScreen.tsx` sends a signed-out visitor to it) |
| The Founder's Ledger | `packages/founders-ledger/src/App.tsx` |
| Wedding planner | `packages/wedding/src/App.tsx` |

**Where the gate is, and is not, enforced.** Be precise about this, because the two halves are
easy to confuse and only one of them is a security boundary:

- The lobby check is **presentational**. It reads `tm_user` from `localStorage`
  (`lib/portalAuth.ts`) and decides what to render. It is trivially satisfied client-side and
  protects nothing on its own. It still must stay: it is what stops the app inviting anyone to
  start a game they cannot save.
- The **actual boundary is server-side**, in `api/_lib/auth.ts`. `getUser(req)` requires an
  `Authorization: Bearer <jwt>` header and verifies it against `JWT_SECRET`; every game endpoint
  calls it and returns **401** otherwise. That is what protects the data, and it must never be
  removed, made optional, or given a bypass for any environment.

**Verifying the UI locally without weakening the gate.** Set the stored user in the browser
console — client-side only, grants no server access, and cloud saves will correctly 401:

```
localStorage.setItem('tm_user', JSON.stringify({ userId: 'local-dev', username: 'local-dev' }))
```

Use that for local UI checks. Never change the gate, add an env-var escape hatch, or stub
`getUser` to make a test pass.

**The Three Stag Race page is the one public page about the games.** `landing/three-stag-race/`
(served at `/three-stag-race/`; the old `/race-of-scorpions/` redirects there, `vercel.json`) is static marketing: the welcome page (`/`) sends any visitor
without a session there (`landing/portal.js`), and its buttons lead to the sign-in page
(`?mode=register` opens the register tab). It shows the public games only (never an opt-in one),
opens no game, reads no save and calls no API. Keep it that way: it is not a guest path. Its
`page.js` swaps the buttons for "Open your games" when a session is present, presentationally.

**Niccolò Rising is retired** (2026-12-20). The real-time RPG's package, build, route, nav links,
card, emails and harnesses were removed; `/rising/` redirects to `/`. Its `games` rows were left in
the database untouched and no endpoint serves them. It is no longer a key in `shared/games.ts`, so
`resolveAccess` drops it from any stored `game_access`. The design doc stays for the record; the
code is in git history before that date.

### Game access is per account, and enforced in `api/play/[kind].ts`

Admins turn games on and off on the Admin page: per account, per game for every account, and a
"new accounts" setting copied onto each account when it registers (`portal_settings`
`new_account_games`). The value lives in `users.game_access` (NULL means every game, including ones
added later). `api/play/[kind].ts` refuses any game the account lacks with 403 before the game's own
handler runs; that is the boundary. The lobbies' `hasGameAccess` check and the welcome page hiding
cards are presentational, exactly like the sign-in gate. Logic: `packages/thrash-margin/api/_lib/access.ts`.

Accounts also carry a `users.status`: `active`, `pending` (registered while the Admin page's "require
approval" setting was on) or `suspended`. `getUser` refuses any session whose account is not active,
on every request, so suspension takes effect at once; suspending also stamps `password_changed_at`,
so reinstating does not revive an old session. Admin actions on accounts (approve, reject, suspend,
delete) never target the caller or an admin, and every one is written to the access history.

A game marked `optIn` in `shared/games.ts` (The Founder's Ledger and the wedding planner) is the exception to "NULL means every
game": no account has it until an admin turns it on, so adding one never shows it to every account.
Its landing card is `hidden` in the HTML for the same reason. `npm run test:api` covers the rules.
**Releasing one** is taking `optIn` off in `shared/games.ts` and the bar, and showing its card: accounts at NULL have it
at once, and accounts and a "new accounts" list chosen by an admin are never rewritten (no migration may do it). The
owner turns it on for those, as `packages/thrash-margin/DEPLOY.md` section 6 says. Rise of The Bird and The Bastard was
released this way (D10).

**The wedding planner is the one shared save.** Every other row in `games` is read and written only
by its `owner_id`. A plan's row also lists `config.members` (user ids the owner added by username), and
every query in `packages/wedding/api/game/index.ts` names the caller in its WHERE clause as owner or
member: there is no path to a plan by its id alone. Only the owner adds or removes people or deletes the
plan. Members still need the app turned on (403 before the handler, as for any game). Edits are
operations on single items applied under a row lock (`PATCH`), never whole-plan saves, so two people
editing at once both keep their work. Its harness is `npm run drive --workspace=packages/wedding` (in
`npm run check`): the plan's rules and two simulated browsers editing one plan through dropped
connections. Its server rules, sharing included, are in `npm run test:api`.

**The Founder's Ledger's cohorts** are the other shared data. A cohort (`ledger_cohorts`) lists its
people in `ledger_cohort_members`, and every query in `packages/founders-ledger/api/game/cohort.ts`
names the caller as a member: no path by id alone. Answers are final, a call's results show only once
`COHORT_MIN_ANSWERS` (three) have answered, and names only for people who opt in. Answers cascade from
membership, so leaving or removal deletes them. The server checks answers against
`src/ledger/cohortDecks.ts`, never by importing the engine (a browser module); `npm run drive:fl` fails if
the two disagree, so a card added to the engine must be added there too.

**Email friends (Admin page).** Admins keep a list of friends' addresses (`outreach_contacts`) and
send them a sequence of ready-written emails about the games (`TEMPLATES` in
`packages/thrash-margin/api/_lib/outreach.ts`), editable, or rewritten by Claude from a brief. The
server personalises each copy, appends an unsubscribe footer the admin cannot remove, skips anyone
unsubscribed or already sent that email, and records every send (`outreach_sends`, plus the access
history). `api/unsubscribe.ts` is the one public page that touches the database without a session:
its link is an HMAC of the contact id under `JWT_SECRET`, GET only shows a button, and only POST
unsubscribes (mail scanners open links). An unsubscribed friend stays on the list so they cannot be
re-added. The tab's Add someone form can send a new person the first email of the
sequence at once: the server returns the ids it added (`addedIds`) and the page sends through the
same `outreach-send`, so every rule above still applies. Sending needs `RESEND_API_KEY` and `OUTREACH_FROM` (see `packages/thrash-margin/DEPLOY.md`);
`npm run test:api` covers it with the email service stubbed.

The emails are designed HTML (`renderEmail`: tables and inline styles, so Outlook and Gmail draw them),
built from plain text with block markers on their own lines: `[[game:key]]`, `[[feature:key]]`,
`[[games]]`, `[[others:key]]` and `[[button:Label|url]]`. Game pictures are JPEGs in `landing/img/email/`
(not WebP, which Outlook cannot show); replace one when a game's look changes. The Admin page previews
the real HTML in a sandboxed frame (`outreach-preview`). The **monthly letter**
(`api/_lib/outreachMonthly.ts`) is sent by a Vercel cron (`vercel.json`, `api/outreach-monthly.ts`,
refused without `CRON_SECRET`) on the day the admin picks: each friend gets their next introduction, or
the month's letter with a rotating game of the month, at most once a month, and nobody emailed in the
last 20 days. It shares the manual send's advisory lock and records each batch as it goes, so a failed
run is finished the next day.

### 2. `packages/tea-race/src/sim/`, `packages/niccolo/src/sim/`, `packages/house-of-niccolo/src/sim/`, `packages/fireline/src/sim/` and `packages/bird-and-bastard/src/sim/` are pure

No `Math.random`, no clock. Dice come from `rng.ts` against the persisted `rngSeed`, and
`createdAt` is passed in by the caller. The real-time games never read a clock either: the
caller passes elapsed time in as an action. This is what
makes a game replay byte-identically and what makes `scripts/drive.ts` a real test rather than a
smoke test. Banco di Niccolò joined in December 2026: `processAction` opens one stream on
`rngSeed` per action (`src/sim/rng.ts`) and passes its `rand` to whatever rolls;
`scripts/drive-replay.ts` scans for `Math.random`, clocks and module-level `let`, and proves replay.
Banco's handlers refuse an order by throwing a `Refusal` (`src/sim/refusal.ts`), which
`processAction` turns into the same object back; `tryAction` also gives the reason for the screen.
Never refuse with a plain `Error` there: `scripts/drive-refusals.ts` fails on one, and anything that
is not a `Refusal` is treated as a bug and thrown. Banco's week runs through `advanceWeekForHouses` (one house
in single-player, every seat's house online); `scripts/drive-golden.ts` holds fingerprints of whole
games from `scripts/bot.ts`, so any engine change that alters play fails it until re-recorded with
`--record`, deliberately, and said so in the commit.

An **illegal action returns the same state object** (reference equality). The AI loop uses that to
detect a rejected move and the save hooks use it to skip a pointless write.

### 3. The faithful rulesets stay reachable

Optional rules live behind toggles, and every preset states every toggle explicitly — the harness
asserts it, so a newly added rule cannot leak into a faithful game by omission.

---

## Working practices that have earned their place

- **`npm run check` before pushing.** Every typecheck and every game's test suite in one command.
  GitHub Actions runs it on every push (`.github/workflows/ci.yml`). The Vercel build runs only its
  typechecks for a preview (`check.sh --no-suites`): the suites alone took about 40 of Vercel's 45
  build minutes and a preview timed out. Production builds still run the whole check unless the
  Vercel project sets `DEPLOY_TESTS_GATED_BY_CI=1`, which is only for once main refuses changes whose
  GitHub tests have not passed (`scripts/build-portal.sh`). So a preview can be live before its tests
  finish: read the branch's CI result before trusting one. It runs Fireline's suite with `--fast`, which leaves out the
  heaviest whole-battle sections (`DEEP_SECTIONS` in `packages/fireline/scripts/drive.ts`).
  The test suites run side by side, one per core (`CHECK_JOBS` overrides), with Fireline's split
  into parts by `drive.ts --shard k/n`: run one after another they took 40 of Vercel's 45 build
  minutes on its two-core machine, and a deploy ran out of time. A suite's output is printed when it
  ends, whole if it fails.
  **`npm run check:deep`** runs everything, and CI runs it every night (`nightly.yml`, with Fireline's
  battles in four parts on their own machines and `--no-fireline` for the rest); run it
  yourself before pushing any change to the AI, the balance or a battle rule. A new deep section of a
  minute or more goes in `HEAVY_DEEP` (`drive.ts`), or the parts drift apart: one reached 66 minutes
  against a 60-minute limit, and the nightly run was cancelled ten nights of twelve before anyone saw.
- **`npm run test:api` after touching anything under `api/`.** The server code against a real
  Postgres that includes Supabase's own `auth.users` table, built from `db/schema.sql`, plus a second
  pass on a pre-existing database to test the API's automatic setup. Needs
  `API_TEST_DATABASE_URL` pointing at a local database (it is wiped). An admin bug once passed every
  test and failed live because the test database lacked Supabase's tables.
- **Shared portal code lives once, in `shared/portal/`** (server: auth, database, CORS, schema,
  saves, rate limits; browser: session, save queue). Each game gets a generated copy in its own
  `api/_lib/` and `src/lib/`; never edit a copy. Edit the original, run `npm run sync-shared`, and
  `npm run check` fails while any copy differs. Copies, not imports, because a cross-package import
  once broke production: Vercel left the file out of the deployed function (see PROGRESS.md).
- **Online play** (`multiplayer-scope.md`): matches between accounts, with the server running the
  game's own reducer, never trusting a state from a browser. Tables `matches`, `match_seats`,
  `match_actions`; logic in `shared/portal/server/matches.ts` and `matchApi.ts`. A game offers it with
  a `MatchSpec` and one line in `MATCH_HANDLERS` in `api/play/[kind].ts`. Reading a match always takes
  the game's rules, so a seat's view cannot be skipped by mistake. Open to every account with the
  game. Thrash Margin (`api/game/match.ts`), The Tea Race and Steady Eddie (rules in each one's
  `src/sim/online.ts`, run by the server and the browser alike), and Banco di Niccolò (`packages/niccolo/src/sim/online.ts`: one free-play world, a house per
  account, played in rounds; `hooks/useBancoMatch.ts` plays the game screen from the seat's house). `?op=` always goes to a match handler, so a game's own
  extra requests use another parameter. In the browser, `useGameMatch`
  gives the game screen the same interface a save does, at `/match/:id`; the client is
  `shared/portal/client/matchClient.ts`. A match has a turn limit the host picks; past it, another
  player may hand the stalled seat to the computer, and anyone may leave a running match (each game's
  `retire` rule, in its pure engine). The shared `MatchBar` shows the clock and both controls. Turn
  reminders (`api/_lib/turnNudges.ts`) ride on the daily cron in `api/outreach-monthly.ts`, one per
  seat per turn after 12 hours (`match_seats.nudged_key`), off by the Profile toggle or the email's
  `?u=` unsubscribe link. Fireline is real time, so it goes by lockstep instead (`src/sim/lockstep.ts`):
  sides a person plays (`humans`), orders that name their side (`processAction(s, a, side)`), stamped with
  the tick they take effect, and `stateHash` compared between peers; `scripts/drive-lockstep.ts` is the
  desync harness. The relay that carries the orders is `packages/relay` (no database: it trusts only a
  seat ticket signed with `RELAY_SECRET`; its README has the rules), tested in `npm run check`, deployed
  on Render from `render.yaml` (steps in `packages/thrash-margin/DEPLOY.md` §5). The portal's CSP names the
  relay's host in `connect-src`; `scripts/check-relay-csp.mjs` fails the check and the build while
  `render.yaml` or `RELAY_URL` names a host it does not. On the portal Fireline is a match like the others (`api/game/match.ts`, a spec with
  `relay: true`), but the server keeps only a record (`src/sim/online.ts`: setup, seed, each browser's
  report of the winner; two to four seats, teams on the record) and hands out tickets (`op=ticket`, 503 until `RELAY_SECRET` and `RELAY_URL` are
  set). The screen is `src/pages/OnlineBattle.tsx` (`/online/:id`) with `GameScreen`'s `online` prop and
  the link in `src/online/lockstepClient.ts`; side 1 sees the battle mirrored (`src/sim/seatView.ts`, held
  by the harness to give the same battle for every order), so the screen's side-0 code serves both seats.
  A message for one side is `tell(s, owner, ...)` / `alarmTo`, never `if (owner === 0) log(...)`: online
  the other person hears theirs (marked `to`), and against the computer it is exactly the old log. The House of
  Niccolò's online foundation is `src/sim/online.ts`: people in rival seats (`people`, free play), orders
  for their house through a swap with 'player' (`processActionFor`, `houseView`), their own favour,
  loans, battles and relations with every house in `personal`, and the money rules per person
  (`houseMoney`). Anything run for a person goes through `enterHouse`/`leaveHouse` (`src/sim/seat.ts`), so
  it never touches the player's records; a rival's scheme picks a person by the dice only when people play.
  Its lockstep is `src/sim/lockstep.ts` (orders stamped with a day; the relay runs the House's pace, the
  slowest any player asks for, with limited pauses). On the portal it is a match with `relay: true` and
  `relayPace: 1000` (`api/game/match.ts`, record in `src/sim/onlineMatch.ts`), and save points
  (`match_checkpoints`, `op=checkpoint`: kept only when every seat still in sent the same game, which the
  portal checks against the game's own `stateHash` and compares by its own SHA-256; tickets then carry `t0`). Each person keeps their
  own accounts book (`ledgerOf` in `ledger.ts`; every record function takes the owner's book). On the
  screen at `/online/:id` (`src/pages/OnlineHouse.tsx`): the ordinary `GameScreen` with its `online` prop,
  showing the seat's `houseView`, sending orders through `src/online/houseLink.ts` (the relay's clock is
  the game's, its speed buttons ask the relay for a pace or a pause, a save point every 28 days), and the
  lobby's Online fortunes. **A House game's key order matters**: the rules walk object keys, and Postgres
  returns a save point's keys in its own order, so every browser puts its game into one order (`canonical`,
  `lockstep.ts`) at each save point and on loading one; a reloaded browser once went out of step without
  it (the harness's key-order section holds it). The House's tickets stamp orders one day ahead
  (`relayDelay`, the ticket's `d`), not Fireline's three ticks. Leaving the table is an order through
  lockstep (`LEAVE_TABLE`, `leaveTable` in `online.ts`), never through the reducer: a rival house goes back
  to the computer, the player's takes no more orders and its routes run on, and neither can win. **Close-out**
  (the owner's rule): in both real-time games someone away five minutes while the others wait is closed out
  by the relay, which gives their leaving order (`relayCloseOut` on the spec; the ticket's `co`, `ca`) and
  signs its word (`closeOutProof`); a browser passes it on (`op=closeout`) and only that word retires the
  seat. Nobody is closed out while nobody is connected. **The table's call**
  (`packages/thrash-margin/api/_lib/tableCall.ts`, `op=summon`, handled in `api/play/[kind].ts`): after
  20 seconds of waiting a browser at the table asks, and the portal emails each missing seat once in half
  an hour, by the turn-reminder switch, with links only to `PORTAL_URL`. A relay room ends only when every seat still in has said `over`, and a welcome carries `begun`
  and `from`: a link that meets another room keeps what was final and drops the rest. Every request's body passes
  `isStorable` (`api/_lib/saves.ts`) in `api/play/[kind].ts`, 400 otherwise. A game played in rounds returns `{ seats, key }` from `turnOf`: every seat
  still to send its orders, stored in `matches.turn_seats`; lists, reminders and hand-over then work
  per seat.
- **Adding a game:** one entry in `packages/thrash-margin/shared/games.ts` (feedback, profile and
  admin read it), one in `GAMES` in `shared/portal/client/PortalNav.tsx` (the bar), one line in `api/play/[kind].ts` (its saves endpoint), and its build in
  `scripts/build-portal.sh` and `scripts/check.sh`. No new Vercel function.
- **One look from the public page to every lobby: the Three Stag Race bar.** `PortalNav.tsx`,
  `ThemeToggle.tsx`, `MotionToggle.tsx` and `portal.css` live once in `shared/portal/client/` and are
  copied into every game (`src/lib/`, and `src/portal.css`) and into `landing/` by `npm run sync-shared`.
  Each game's `components/PortalNav.tsx` is a one-line re-export (The House of Niccolò adds its sound
  switch through `extra`). The welcome page and the Three Stag Race page draw the same bar from
  `/portal.css` with the same markup. Its colours are `--ts-*` (black and white, a fine rule; the game
  you are in is underlined): never repaint `--portal-link` or `--portal-btn-rule` for the bar,
  because games' own header buttons use them. The welcome page and
  the sign-in page use the public page's palette too. Nine hand-kept copies of the bar had drifted
  apart before this (2026-12-20).
- **Read query values with `queryParam(req, name)`** (`api/_lib/query.ts`), never `req.query`.
  Vercel builds `req.query` with Node's deprecated `url.parse`, which logged a DeprecationWarning
  on every request that read it. Route segments (`[kind]`, `[mode]`, `[resource]`) arrive the same
  way. `npm run test:api` throws if any handler reads `req.query`.
- **Schema changes** go in `db/schema.sql` and, for the live database, in
  `shared/portal/server/schema.ts` (then `npm run sync-shared`), which applies them automatically on
  first use. List every new column or table in its `REQUIRED_COLUMNS`/`REQUIRED_TABLES`: an up-to-date
  database is recognised by those in one query, with no lock. When every cold start took the setup lock,
  the welcome page's requests queued for it and every game answered 503 (2026-12-22). A new column on an
  existing table goes in one of the column lists there (`MATCH_TURN_COLUMNS` and the like, added by
  `addColumns`, which checks every column it adds) or in a block guarded by that column itself, never
  inside a block guarded by an older column: a database that already has the older one would never get
  it. `npm run test:api` drops each added column in turn from a complete database and requires the setup
  to put it back (`match_seats.summoned_at` once sat in the wrong block, and this check found eight more
  columns in the same shape).
- **`npm run drive` before trusting anything.** ~370,000 assertions over 20 seeds in a couple of
  seconds. Use a wide seed set: pathologies in this codebase's history showed up in some seeds and
  not others, and a five-seed run once reported two bugs fixed while they were still there.
- **Fireline has its own harness: `npm run drive:fire`** (whole computer-against-computer battles over
  28 seeds, every order, the campaign's heroes, powers, objectives and mission AI modes, aircraft and
  research, the air war (recon, interceptors, Troop Carriers, the Heavy Bomber), development lines and
  loadouts, game sizes (paces) and paced research, three- and four-sided battles, large, huge and vast maps,
  engineering vehicles, neutral sites and tier three; about 373,000 assertions, about 14 minutes on one core;
  `-- --deep` for the full development-lines and pace sweeps (about 19 minutes),
  `-- --seeds 60` for a wider sweep, `-- --campaign` for the campaign sections alone). `npm run campaign:fire`
  checks progression, builds and runs all fourteen missions at every campaign difficulty, and plays every
  one of them to a win with a scripted player (`scripts/campaign-player.ts`; about a minute); both are in
  `npm run check`. `npm run sweep:fire` plays the campaign missions by every scripted plan at Easy, Normal
  and Hard and counts wins (about 5 minutes on four cores, so not in check); use it for any change to a mission, the
  campaign difficulty, the AI or the balance, and read one plan's result as noise. `npm run ladder:fire`
  pits AI commanders over 150 seeds (about 10 minutes, so not in check; `-- --pace long --size large` for
  a game size on a larger map, far longer); use it for any balance or AI change; `-- --opening-card normal,hard` is the scripted-opening test, three fixed openings against the fixed and the adaptive commander (`src/sim/aiOpening.ts`, test only). Fireline is real time: it
  saves every 15 seconds of play rather than per action, and
  its guided tour runs on the live battle (see `fireline-design.md` §5).
- **Fireline's production chains** (`setup.chains`, `fireline-chains-and-hemisphere-design.md`): rubber
  (Plantation, Synthetic Rubber Plant), rations (Field Kitchen) and parts (Assembly Plant), on top of
  advanced production. Logic in `src/sim/chains.ts`; off, every reader returns what it did before, so
  older battles replay unchanged. Parts come out of the alloy share, so a price's whole is unchanged.
  The commander's chain goes after its Refineries (`chainsPlanFor`, placed in `ai.ts`): ahead of them it
  starved whole battles of vehicles. Tested in `scripts/drive-chains.ts` (inside `npm run drive`);
  `npm run ladder:fire -- ... --production --chains` for its balance.
- **Fireline's Island and Expanse maps** (`fireline-maps-island-expanse.md`) are chosen by name and never
  drawn at random (`RANDOM_MAP_TYPES` keeps the original seven, so every random battle resolves as before).
  The Island's central island is ringed by sea and off every road (`centralIsland`, `maps.ts`, exempted by
  `mapProblem`, `sidesProblem` and the sites' connection check); its Arsenal is a 4 by 4 site placed by its
  own rule (`placeArsenal`, `sites.ts`), never in `SITE_KINDS`. The Expanse's faster aircraft live in
  `airSpeedOf` only and are exactly 1 on every other map. Tested in `scripts/drive-islandmaps.ts` (inside
  `npm run drive`); `scripts/map-probe.ts` shows what the commanders do on either map. Round two
  (`fireline-maps-island-expanse-2.md`) makes both split maps (`GeneratedMap.split`: no base walks to
  another, which `mapProblem`/`sidesProblem` then require) and the Expanse twice as wide below vast
  (`mapTilesOf`); adds the Heavy Lifter, Black Hawk and Aircraft Carrier (`u.deck`, the `rebase` order),
  fuel on the Island only (`fuelOn`, `fuelMaxOf` in `air.ts`; never set elsewhere, so other saves and
  replays are unchanged), and Sonic Jets for the Air strike. The commander ferries its army on those two
  maps only (`aiFerry.ts`). Tested in `scripts/drive-islandmaps2.ts`.
- **Fireline's swift aircraft** (`setup.swiftAir`, 2026-12-25): every aircraft but the Sonic Jet flies 1.5 times
  as fast in new skirmishes, Grand Wars and online battles; `airSpeedOf(s, owner, kind)` (`research.ts`) is the
  one reader. The key is written on a setup only when on, so older saves, replays and matches are unchanged;
  missions, War for the Planet and the Expanse (its own 1.6) never have it, and the daily challenge changes on
  `DAILY_SWIFT_FROM`. A bomb's fall and gap are shorter with it (`SWIFT_BOMB_FLIGHT`, `SWIFT_BOMB_GAP`) so runs
  still land; change the speed and those must follow. Tested in `scripts/drive-swiftair.ts`; `scripts/air-share.ts`
  measures what aircraft are worth with it off and on, `npm run ladder:fire -- ... --swift-air` the balance.
- **Fireline's vast maps** (256 to 320 tiles, `'vast'` in `MAP_SIZES`) are the only size with ravines
  (`'v'`, bridged by `'b'`) and ruined cities (`'x'` ruins, `'p'` streets), laid by `src/sim/hazards.ts`
  through each generator's symmetric brush; standard, large and huge stay exactly as balanced. A new
  walkable tile goes in both `isWalkable` (`map.ts`) and `walkCode` (`grid.ts`). Their saves pack the
  per-tile fields (`src/sim/pack.ts`; `migrateState` unpacks first), or a four-sided vast save would pass
  the portal's 512 KB limit. Tested in `scripts/drive-vast.ts`, inside `npm run drive:fire`.
- **Fireline's Grand War** (`fireline-grand-war-design.md`) merges skirmish and War for the Planet into
  one real-time mode, built in phases G0 to G5. Packed saves (vast and Continental) keep units, structures
  and the commanders' memory as tables (`packRows`, `pack.ts`); `scripts/save-size.ts` shows what a long
  save is made of. Target finding reads units by map cell (`nearIndex`, `tick.ts`) and must pick exactly
  what the full scan picks: run `npm run drive -- --near-check` after touching `acquire`, the unit loop or
  anything that moves units. `scripts/perf-crowd.ts` times a tick at Grand War's crowd (700 units).
  Grand War's rules live in `cities.ts`, `grand.ts` (cities, towns, dominion), `grandDiplomacy.ts` (stance
  per pair, read by `isEnemy`/`isAlly` in `sides.ts`, so every system obeys it) and `grandTrade.ts`
  (convoys); the computer's side in `aiGrand.ts`. All are no-ops without `setup.grand`. Their harness is
  `scripts/drive-grand.ts` (inside `npm run drive`); `scripts/grand-ladder.ts` plays whole computer wars
  per preset and difficulty and reports how they ended. `npm run tours -- fireline-grand` plays the
  guided run in a Grand War. War for the Planet no longer starts new wars (its tour driver is retired);
  older wars still open and play as before, so `npm run drive:planet` stays.
- **Fireline's era tree** (`setup.eras`, `fireline-eras-design.md`) groups the development lines into four
  eras, adds an economy tree beside them and three exclusive paths at each later era's door. Every effect
  goes through `eraMul` (`src/sim/eras.ts`), which is exactly 1 without the toggle; a new reader multiplies
  only when it is not 1, so battles without eras replay unchanged. Tested in `scripts/drive-eras.ts`
  (inside `npm run drive`); `npm run ladder:fire -- --map random --eras` for its balance.
- **Fireline's Spies** (`fireline-spies-design.md`, `src/sim/spies.ts`): nothing sees a Spy but an enemy
  Spy within five tiles or a working enemy Intelligence Centre; unmasked or having fired, his cover is
  blown for 15 seconds and the troops near him turn on him. A Spy hero's `attack` order on a structure is
  the infiltration, walked and waited for in the simulation, never in the browser. A structure he has
  entered is on guard for four minutes (a Generator, the whole grid): without it an unseen Spy kept a
  base blacked out for good. Commanders plan Generators by `gridOf`, never `powerOf`, so a blackout does
  not send them building power. Every infiltration leaves a listening post (`Building.bug`): sight round
  the structure and its owner's queues in the Intelligence panel, until the owner's Spy or Intelligence
  Centre finds it (`sweepBugs`). A Combine agent (a plain `spy` from a mission trigger) never holds
  "destroy everything" open. In a Grand War with Heroes on (a lobby switch; the presets keep them off), a Spy
  in a rival's Command Yard turns its commander (`turnCommander`, `grandDiplomacy.ts`): a ceasefire and five
  minutes of lower war interest, never the player's, exposed if the listening post there is found. Ordered at an enemy hero or General, a Spy
  follows him unseen and kills him (Assassinate, `assassinate` in `spies.ts`; four times the recharge,
  his cover blown). An enemy Spy who falls within reach of a working Intelligence Centre is taken and talks (`takenAlive`):
  his side's listening posts in the captor's base are found and his commander's next attack wave is shown until it is
  spent (`GameState.debriefs`, `markDebriefs`; absent until a Spy is taken). At a War Factory he also leaves forged orders
  (`Building.forged`, `forgedFor` read by `spawnFromQueue`): after the stop, its next vehicle comes out on his side.
- **Fireline's field General's orders** (`fireline-heroes-design.md` §4, `src/sim/generalOrders.ts`, behind
  `setup.generals`): Hold the line, Charge and Rally on his ground units within `GENERAL_ORDER_RANGE`, one
  shared cooldown, kept as `PlayerState.fieldOrder` with a bit per side that saw it; the marks
  (`holdUntil`, `chargeUntil`) are read only where they exist, so battles without Generals replay unchanged.
  The computer's use and its answer to a seen Charge are in `aiGeneralOrders.ts`; the Grand War lobby's
  Generals switch brings the field General without doctrines. Tested in `scripts/drive-general.ts`.
- **Fireline's field General's rank and morale** (`fireline-heroes-design.md` §4 F2, F3, `src/sim/generalRank.ts`,
  behind `setup.generals`): merit from enemy units killed inside his aura, ranks at 1500, 4500 and 10000, a
  pick of two talents at each (the `generalRank` action); his units waver when he falls, until a Rally. Every
  way a side loses its General goes through `generalFalls` (`generals.ts`), which drops the rank and sets the
  waver: a capture must call it too, never delete the unit and leave the fall check to notice. The computer's
  picks, pull-back and focus are in `aiGeneralRank.ts`. Tested in `scripts/drive-general.ts`.
- **Fireline's field General's bodyguard** (`fireline-heroes-design.md` §4 F4, `src/sim/bodyguard.ts`, behind
  `setup.generals`): his guards are read, never stored (`guardsOf`: his own squad's members within
  `GENERAL_GUARD_RANGE`), take `GENERAL_GUARD_SHARE` of each hit on him in `hurt`, and with `GENERAL_GUARDS_FOIL`
  of them a Spy's assassination fails and blows the Spy (`assassinate`). The computer boxes its General after it
  sees an enemy Spy (`boxGeneral`, `aiGenerals.ts`). Tested in `scripts/drive-general.ts`, which also holds
  fingerprints of battles with Generals off (`OFF_PRINTS_R2`): round two of the Generals must not move them.
- **Fireline's command post** (`setup.commandPost`, stated false in every preset and kept only with Generals;
  `fireline-heroes-design.md` §4 F5, `src/sim/commandPost.ts`): a General posted in his Command Yard or an Uplink
  (`Unit.posted`) is out of every fight, so every way of hitting or targeting a unit (`canHit`, `acquire`, splash,
  `blast`, `hurt`) must pass a posted unit by; his aura and radio work only while the post has power and its line
  is whole (`postShut`). Tested in `scripts/drive-general.ts`.
- **Fireline's hero errand and Engineer** (`fireline-heroes-design.md` §0 and §2, `src/sim/heroErrand.ts`,
  `src/sim/engineers.ts`): a hero's `attack` order on a structure is walked and used in the simulation, never
  the browser (the old `pendingAbility` walk forgot itself on a reload): the Spy goes in, the Engineer captures
  an enemy's or mends his own team's damaged one (`commands.ts` lets him take that order without a weapon),
  the Commando plants a remote charge while he has a satchel and otherwise shoots. A capture keeps the Engineer's health and
  any loss breaks it. Standing still beside his structures (`Unit.sweep`, the tick he began) he finds listening
  posts, voids forged orders and defuses charges within `CHARGE_SPOT_RANGE`. Tested in
  `scripts/drive-engineer.ts` (inside `npm run drive`).
- **Fireline's booby-trapped structures** (`fireline-heroes-design.md` §2.1, the `heroes:E3` block of
  `src/sim/engineers.ts`): the Engineer's right-click on his own whole structure rigs it (`GameState.rigs`, one per
  structure, keyed by it and taking no id); hidden from all but an enemy Engineer who has stood still within `RIG_SPOT_RANGE`
  for `RIG_SEARCH_TICKS`, not capturing (`Unit.search`, `searched`, `rigSeen`; the computer looks first on Normal and Hard), set off only through `rigTrip` (a finished capture, a Spy going in), defused through `startUnrig`
  before a capture. Fireline's Combine rigs a Refinery (`MissionSpec.rigged`). His sandbag line (the `fieldworks`
  action, `hero.works`, `heroes:E4`) lays Sandbag Walls only where the side may build one (`placementProblem`).
  Reverse engineering (`heroes:E5`): a captured structure (`Building.takenFrom`) taken apart puts the other army's
  unit in `PlayerState.reversed`, which `techAllowed` reads; in a mission it goes through `mission.stolen`.
  Detonate (`heroes:E6`, the `detonateRig` action) only while `Rig.by` lives; an ally caught in any rig's blast is
  hurt without a kill booked and, in a Grand War, trusts the side less (`friendlyFire`, `grandDiplomacy.ts`).
  Tested in `scripts/drive-engineer.ts`.
- **Fireline's Commando plants remote charges** (`fireline-heroes-design.md` §1, `src/sim/commandos.ts`): each
  charge is an entry in `s.charges` (never a field on the structure), planted by the hero errand in
  `CHARGE_PLANT_TICKS` (any wound stops him), from satchels that refill on his `abilityCd`; his ability is
  Detonate, which sets off every charge of his within `DETONATE_RANGE` on the next tick. Its owner sees one only by
  `chargeSeen` (the renderer draws only those); infantry told to attack their own structure defuse a seen one, and
  every defusal, the Engineer's sweep included, goes through `defuseCharge`. An old save's `chargeAt` fuse migrates
  to a charge that fires at that tick. Tested in `scripts/drive-commando.ts` (inside `npm run drive`).
- **Fireline's blown bridges** (`fireline-heroes-design.md` §1.2, `src/sim/bridges.ts`): a blown span's tiles are
  `s.brokenBridges`, never a change to `tiles`; `occupancy` marks them -1 and the route map and the land labels key
  their caches by `brokenSig`, so anything new that reads walkability from `tiles` alone must check `isBroken` too.
  Jobs at a map point (blow, rebuild, trap, defuse) are `Unit.task` riding a move order to the point (the `task`
  action), dropped by any other order. Packed as gaps in vast saves (`packBroken`). The Commando's Paint is the
  `mark` action (the Ace owns `paint`), `HeroState.paint`, read for the enemy only through `paintSeenBy`. A
  hijacked vehicle carries him as `Unit.crewOf`, off `s.units`: anything that counts a side's heroes must count
  crews too (`heroCount` does). Tripwires are `s.traps`, seen by `chargeSeen` and gone only through `defuseTrap`.
  A snatched man (`Unit.heldBy`) does nothing of his own until his Commando lets go, and is taken only through
  `takePrisoner`.
- **Fireline's doctrine Generals' command** (`setup.generalCommand`, `fireline-heroes-design.md` §5): each
  doctrine General's signature power (Hale's Last Stand, Voss's Iron Column, Kade's Feint, Ilse's Radar
  Jamming) as a support power, logic in `src/sim/doctrine.ts`, the computer's in `aiDoctrine.ts`. The Feint's
  phantoms are `s.phantoms`, never units, so nothing counts them; what sees through them is the Spy's
  unmasking rule (`spottedBy`). Off, nothing reads it. Tested in `scripts/drive-doctrine.ts` (inside `npm run drive`).
  Its talents (`src/sim/doctrineTalents.ts`, §5.2): two milestones, one of two talents each, read through
  `talentSpec` (applied by `doctrineOf`) and the power readers in `doctrine.ts`, each the old constant without
  the talent; with the command a computer General with no lobby pick fights as its doctrine's character
  (`DOCTRINE_LEAN`, `characters.ts`). `drive-doctrine.ts` holds fingerprints of battles with the command off.
  Rivalries and intercepted orders (`src/sim/rivals.ts`, §5.3): a rival's General killed readies the killer's
  power (`rivalKill`, from `credit`); the computer commits its aimed powers a minute ahead (`PlayerState.sigPlan`),
  read by an enemy's working Intelligence Centre, and a Feint read so is seen through (`Phantom.named`).
  Marlow and Reyes (§5.5, D6) were appended to `GENERAL_IDS`: the seeded draw for a computer seat uses
  `ORIGINAL_GENERAL_IDS` unless the command is on, so a new General never moves an older battle's draw.
  Renown in a Grand War begun with field Generals (`src/sim/renown.ts`, §5.4) lives in `s.grand.renown`, made
  at the war's start only: every reader is gated on the table, so a war begun before it plays on unchanged.
- **Fireline's Ace keeps kill marks** (`fireline-heroes-design.md` §3 A1, `src/sim/ace.ts`): one per enemy unit,
  carried between missions in her hero record. Plain (the default), the enemy sees an ordinary Tank (`asSeen`, used
  by the renderer, the selection panel and `seatView`; never by the rules) and the computer's Spy leaves her alone
  until three hits in ten seconds give her away. Painted, the computer's troops go for her first, and with five or
  more marks enemy ground units near her that see her waver (`Unit.dread`). Anything a screen shows of an enemy Ace
  goes through `asSeen`, or plain colours leak. Her tank destroyed, she bails out on foot (A2: `HeroState.afoot`, her
  kind still `'ace'`, so every hero record finds her; `unitSpecOf` gives her the on-foot spec, never read `UNITS.ace`
  for her numbers) and remounts at home; a second death is the old fall, and enemy infantry beside her take her
  through `takePrisoner`. Her platoon (A3) is `Unit.platoon` on each member, her id; knocked out, it wavers through the
  same dread mark. Rival Aces sense and duel (A4, `aceFireMul` where she fires); the campaign's Major Kessel is
  `MissionSpec.kessel` and `CampaignState.kessel`, his mission record replaced whole. A ram (A5) stuns through `Unit.stun`, which the unit loop skips. At the wheel of one of her own tanks (A6, `HeroState.wheel`) she fights on its spec, again through `unitSpecOf`. All of it is a no-op without an Ace; `scripts/drive-ace.ts` (inside `npm run drive`).
- **Fireline's right bar never scrolls** (`fireline-heroes-design.md` §6, `src/game/RightBar.tsx`): Tech tree
  button, Credits and Power, a status line per mode gauge (at most two), Build and its queue, the radar, and
  a tabbed deck (Selection, Forces, Status) taking the rest. `useDeckFit` folds the deck before paint
  (compact rows, a smaller radar, the selection split into Units, Orders and Info, then pages): never add a
  scroll box or a block that only fits by scrolling. Grand War's tour ids live on its status line. Run
  `node scripts/tours/fireline-sidebar.cjs` (inside `npm run tours -- fireline`) after touching the bar
  or the selection panel. The Tech tree button's news rules are pure (`src/game/techNews.ts`, tested in
  `scripts/drive-technews.ts`); V opens the tree docked on the right on the advisor's suggestion.
- **Fireline's prisoners** (`src/sim/prisoners.ts`, `fireline-heroes-design.md` §0.1): one module for every
  capture. `takePrisoner(s, unit, by, prison?)` holds a field General or a hero in the captor's nearest Barracks
  or Command Yard (`s.prisoners`), sets `Unit.taken` so `removeDead` lets him go without a boom or a fallen
  record, and he talks through the Spy's debrief path (`talks`, `spies.ts`). The prison destroyed or taken, or
  a Commando's attack order on it (`rescueErrandStep`, the hook `rescue`), frees him; another of him trained
  gives him up. The field General falling alone among enemy infantry is its first user (`takenOnFall`);
  tested in `scripts/drive-prisoners.ts` (inside `npm run drive`). In a Grand War with diplomacy he can be
  ransomed (`src/sim/ransom.ts`, §1.7): credits or a five-minute ceasefire, offered by either side on the Diplomacy
  panel, priced and answered by the computer; a ransomed man goes home only through `ransomRelease` (the module's
  `release`), credits move purse to purse, and an offer is void once he is no longer held (`scripts/drive-ransom.ts`).
- **Fireline's ground is held in chunks** (`src/game/terrainStore.ts`), on every map size: 512-pixel
  squares painted near the camera by a worker, the furthest dropped past a 96 MB budget, so memory
  follows the screen, not the map. `createTerrainPainter` (`terrain.ts`) paints any region; anything it
  draws per tile must stay within its MARGIN of the tile, and anything drawn from a stream or a group
  must be filtered by where it reaches, never by loop position, or chunks stop matching. Marks draw
  through the store (`paintLive`, `restore`, `permanent`); a permanent mark draws with the seeded
  `rand` it is given, never `Math.random`, because a dropped chunk replays it. Run
  `node packages/fireline/scripts/terrain-check.cjs` after touching the painter, the store, the marks
  or the water (Playwright; not in `npm run check`).
- **Fireline's War for the Planet has its own harness: `npm run drive:planet`** (`packages/fireline/scripts/drive-planet.ts`,
  in `npm run check`; about 35,000 assertions in about 70 seconds, most of it W2's battle sections from
  `drive-planet-battle.ts`). 200 maps per preset, a refusal and a legal case for every action type on
  deep-frozen states, a source scan of `src/planet/` for clocks and dice, trade conservation and
  blockade, every treaty transition and breach, allied battles, encirclement, every way a war ends,
  whole bot-played wars on all three presets checked every turn (stocks, caps, trust, treaties, the
  48 KB strategic budget, the save migrating to itself), exact replay, junk saves and the v1 fixture.
  Run it after touching anything under `src/planet/`; balance changes need `ladder:planet` at its default seed
  counts (Short 150, Long 50, Very long 50 per difficulty; about 2 minutes), and `-- --prefix holdout` as well.
- **The House of Niccolò's harness: `npm run drive:house`** (`packages/house-of-niccolo/scripts/drive.ts`;
  about 14 million assertions in about 6 minutes; Classic, Story and Free play). Four whole games to 1484 played by the scripted
  player (`scripts/bot.ts`), each required to win all eight chapters without bankruptcy, with invariants
  every ten days; Apprentice and Banker games; byte-identical replay and a mid-game JSON round trip;
  34 refusals returning the same object; a purity scan. `npm run check` runs it with `--quick` (two
  games). Real time like Fireline: the clock sends `ADVANCE {days}`, orders save at once and the clock
  every 15 seconds. Its guided first session (`src/components/GuidedTour.tsx`, offered on the intro card
  and from the Menu) holds the clock except while the train travels; `npm run tours -- house-of-niccolo`
  drives it (`scripts/tours/house-of-niccolo.cjs`, design doc §8 and §9). Run the full harness
  after any change to the economy, the rivals or a chapter's objectives. `IDENTITY` in `drive.ts` holds
  hashes of the faithful game (Varied fortunes off): any rule change moves them, so re-record them
  deliberately and say so in the commit. Balance is measured by `npm run ladder:house`
  (`scripts/ladder.ts`: three scripted plans, `bot.ts`, `bot-banker.ts` and `bot-captain.ts`, over 150
  seeds per plan and difficulty; about 40 minutes for 450 games on four cores, so not in check). Use it
  for any balance change; the targets and the last results are in the design doc §7 and §10.
- **Mahjong's harness: `npm run drive:mahjong`** (`packages/mahjong/scripts/drive.ts`, in `npm run check`;
  about 430,000 assertions in about 25 seconds). Hand reading, scoring against the faan table, presets,
  a purity scan, whole four-computer games over five configurations with invariants after every action
  (every tile accounted for, hand sizes, points conserved), illegal actions returning the same object,
  byte-identical replay and a mid-game JSON round trip; `-- --seeds N` widens it. Its engine
  (`packages/mahjong/src/sim/`) is pure like the others. The client saves on the player's own moves and at
  each hand's end only: the computer players are a pure function of the state, so a reload replays them.
  Its lessons check every answer with the engine; its guided first hand is driven by
  `npm run tours -- mahjong`. Design and build log: `mahjong-design.md`.
- **Rise of The Bird and The Bastard** (`packages/bird-and-bastard`, key `bird_bastard`, at `/bird-and-bastard/`; design and
  build log in `dalegarth-design.md`, whose working title it replaced): a settlement game of roads and carriers in
  1345. **`npm run drive:bird`** (in `npm run check`; about 12 million assertions in about a minute and a half, `-- --deep`
  for 200 seeds) holds what the game rests on: no load is made or lost whatever is done to the roads, everything in
  the state is a whole number, any number of ticks at once equals the same ticks one by one, a save plays on the same
  with its keys in any order, and a dale that has stopped for a season always gives a reason (`src/sim/why.ts`: a new
  building or good needs its sentence there). `npm run ladder:bird` plays the chapter by four plans at each difficulty
  (150 seeds for a balance change). The ground is rebuilt from the seed and checked by its sum, never saved: **never
  change what `src/sim/maps.ts`, `lakes.ts` or the dividing in `land.ts` makes**: a save names its maker (`Setup.maker`, `makers.ts`; none is the first), and other ground is a second maker added beside the first in files of its own, its sums recorded in
  `scripts/drive-makers.ts`, and `NEWEST` moved to it. Ask for the ground with `mapOf(s)`. A tick late in the story is held under 8 ms at p99 (`npx tsx scripts/pace.ts`). Anything else held to a time is multiplied by `slowness()` (`scripts/yard.ts`): a bare stopwatch fails on GitHub's crowded machine with nothing wrong.
  Goods, staff and houses move only through `logistics.ts`; `book` must balance at every tick. Silver moves only through
  `pay` (`manor.ts`), so the Michaelmas account (`account.ts`) can be made up from the purse; it and everything else of the
  manor is off in Plain and in saves from before it (`migrateState`, schema 1). The harness checks the reeve's finding against
  its own, read from the sentences on screen, so a change to either `holdUp` or `why.ts` can fail it. Everything past
  the first eleven buildings stands behind `setup.growth` (`growth.ts`: tiers, levels, tracks, ponies, bridges): the
  first chapter and Plain play as they did, held by `GOLDEN` in `drive.ts`, so re-record it (`scripts/golden.ts`) only on
  purpose and say so in the commit. Ask `landOf(s)`, never `mapFor`, where anybody may walk or build: a bridge changes it.
  A dale with growth is saved packed (`pack.ts`; `migrateState` unpacks first). `npx tsx scripts/grow.ts <seed> <years>` sets the
  planner (`plan.ts`) to a dale from hamlet to honour, and prints each year; the deep run takes one dale there per part.
  **Four Houses** (`setup.neighbours`, `realm.ts`, `land.ts`): each neighbour is a whole `GameState` inside `realm.houses`, on
  the same ground, run alone between looks every `COURT` ticks. No two hold the same manor, and nothing may stand across two
  (`siteProblem`), which is what keeps them independent: anything that passes between houses goes through `realm.ts` and both
  books. The planner decides for them, so a change to it moves every neighbour: run `-- --deep` (150 valleys) after one.
  **Raids and feuds** (`setup.conflict`, `war.ts` the door to `war*.ts`): off everywhere but Four Houses, and then nothing reads it. Dice from `war.rng`, acts only on multiples of `WAR_LOOK`. The screens and the picture ask `war.ts`
  and show another house's band only once `seen > 0`. Any change to it or to the planner needs `scripts/war-ladder.ts` over 150 seeds: preparing must pay (at least 97 in 100 of the careless house on Gentle, level or better on Fair and
  Hard). `scripts/look/war_*.json.gz` are saves of an alarm, a fight, a burning, a siege and a raid, for looking at.
  `npx tsx scripts/realm.ts <seed> <years>` prints a valley. `GROUND` in `drive.ts` holds the sums of the old grounds. The picture
  (`src/game/`) reads the state and never the other way round; its squares are painted in workers. Everything that stands is drawn through `Stage`
  in `kit.ts` (one projection, one sun, shadows on their own layer), and anything on or beside a path asks `ways.ts` where it runs, never `Ground.at`. A building's body, site, live parts and
  worker's place come from one plan (`buildings/plans.ts`). Look at a change with `node scripts/look/look.cjs game s_sum out.png` (its header has the options; `--fps` times a frame; the
  gallery pages beside it show every building, tree and person).
  **The one decision** (`src/sim/advice.ts`) is pure and must only offer orders the rules take; its button goes through `act` like any other. What has been
  ordered on it goes through `given`, or a gift is asked for twice; a plot it offers is one `goodPlot` (`suggest.ts`) has found a way to with the building already standing; and every aim of every chapter has a way or a true word on what
  comes first in `aims.ts`: a new aim needs both, and `drive-advice.ts` fails without. The year's review is `review.ts`. Both are held by `drive-advice.ts` and `drive-review.ts` (inside
  `drive:bird`). The planner's `inWant` stops a hungry dale buying or building what does not feed it; valleys at peace keep the old planner on purpose (`PEACE` in `drive.ts`). The picture is painted by workers (`hands.ts`, `work.ts`,
  `picture.ts`): paint through them, never on the main thread, and measure with `scripts/look/perf.cjs`. Sound (`sound.ts`) is made by the browser, off by default, and must never throw into the game.
  **The engine has wings** (`src/sim/wings.ts`): rules a young dale cannot need, `field` (battles, the march, the endings), `story` (the questions and the years between) and `piel` (the ninth chapter), are fetched apart from
  the rest. The engine asks a wing by `wing('field').something(s)`, which throws if it is not there; `needs(s)` says which a dale may want at its next order or tick, `mayNeed(s)` a chapter ahead, and
  `hooks/wings.ts` fetches them, the game standing still under the loader if one is late. Never import `battle.ts`, `bosworth.ts`, `host.ts`, `questions.ts` or `between.ts` from the rest of `src/sim` but as a type
  (`abroad.ts` and `asked.ts` have what a save, a copy and the clock must know of them): `size.mjs` fails. Making, reading and listing a dale want no wing. Anything else that runs the engine imports
  `src/sim/allwings.ts` first. A new rule that waits for a later chapter or another way to play is a wing of its own (the head of `wings.ts` says how); `scripts/drive-wings.ts` fails if one is missing in silence or asked for late.
  **The first load has a budget** (`scripts/size.mjs`, in `npm run check`: 400 KB compressed to the first screen of play, 75 for the lobby). The lobby imports nothing of `src/sim` but `rules.ts`
  and types, and saves and lists through `hooks/useDales.ts`; what a first evening does not need is a piece in `components/parts.tsx` (`later.tsx` shows the loader and Try again; `ahead` says what is fetched quietly):
  never import one from its own file elsewhere. The painters (`buildings.ts`, `flora.ts`, `stage.ts`, `layer.ts`, `paint.ts`, `tents.ts`) belong to the workers: the page asks a worker where a door or smoke is (`standing.ts`)
  and fetches them only where no worker can paint. A machine found to be slow (`ease.ts`, remembered under `bird_ease`) is drawn for by `spare.ts`: what stands is
  kept and only squares with something new in them are drawn. So anything added to the picture goes through `add` in `scene.ts` with its box, a name and whatever its look depends on, or on a slow phone it will not change until something near it does. A script gone because of a new deploy opens the page again with the dale kept (`hooks/fetched.ts`). The two addresses are `hooks/route.ts`, with no router library.
  Run `node scripts/look/hardships.cjs` after touching any of it: older browsers, lost scripts, a new version mid-play, emptied canvases, sound. `scripts/look/sound.cjs out/ --play` measures the sound of real play.
  `npm run tours -- bird-and-bastard bird-levy` after touching a panel, the advice or either guided run.
  **The seven chapters** (preset `saga`; `setup.chapters`, `family`, `lords`): `chapters.ts` (aims, the last aims and their figures by difficulty), `questions.ts` (what is put to the player; every figure in an answer's text is checked against what the answer does),
  `between.ts` (the years between, a pure jump of whole years: every load and penny still goes through the books), `family.ts`, `lords.ts`, and `lakes.ts`, the one hand-made ground, whose sum is recorded: a change to it closes every save of the story. While a question waits (`waits(s)`)
  the clock does not run, so anything that advances must stop on it. `npx tsx scripts/saga.ts <seed> <difficulty>` plays the whole story by the scripted player, `saga.ts many 20 <difficulty>` counts; after any change to the rules, the planner or a figure, run 20 a difficulty (about 90 seconds a story).
  **Coming in and coming back.** What goes to the save is `savedForm` (`hooks/store.ts`): the dale packed, with its chapter written after its name, which is how the list of dales names it on any device; `readSave` takes it off again. Each dale open on the account has a
  keeper (`hooks/keeper.ts`) that outlives its screen, and each save a stamp: a refused save is looked into, and is a conflict only if the row's stamp is none of ours. What has not been seen to arrive is held in the browser for that account alone (`hooks/unsaved.ts`) and put back
  only over the save it was played on from. The queue's extra behaviour is `SaverOptions` in `saveQueue.ts`, off for every other game. Times on the lobby come from `scripts/howlong.ts`. Goods counted for a reader go through `someOf` (`rules.ts`; `drive-words.ts` fails on "1 boards"). `npm run check:loading -- bird-and-bastard` tries an expired
  sign-in, a lost line, a full account, two tabs and a fault; `check:ui` visits every panel and asks the browser's accessibility tree for a name on every control: a new panel wants a line in its `screens`.
  The seven chapters' screens (`Saga.tsx`, `Family.tsx`, `Lords.tsx`) take the screen in the one order written at the head of `src/components/front.ts`: anything new that wants the whole screen
  goes in `frontOf`, never in a state of its own. `npm run tours -- bird-saga` walks them all with every text as long as it may be.
  **The field and Bosworth** (chapter eight; `battle.ts` the door to `field*.ts`, `captain.ts`, `fields.ts`; `bosworth.ts` the muster, march and endings, `lastaccount.ts`, `host.ts`): while a field, a march or a muster is open (`away(s)`) the dale's clock stops and only
  FIGHT, HAND_OVER, LEAVE and the like move it. Screens and picture ask `battle.ts`'s readers, never the companies' own fields. After a change to the engine, a captain or a field run `npx tsx scripts/field-ladder.ts` over 150 seeds (handing over must stay within 5 points of
  `competent`, fields-won in order of difficulty) and `scripts/drive.ts --deep --only bosworth` (every ending, every difficulty). The lone start's house is `src/data/eve.json`, made by `scripts/eve.ts`: make it again after a schema change or a change to its aims. Look at a field with
  `scripts/look/field.html` and time it with `scripts/look/field-perf.cjs`. `npm run tours -- bird-bosworth` plays all three fields' screens, the muster, the march and the end.
  **Rivals** (`setup.rivals`: 0, or a match of 8, 14 or 20 years for land; a wing, `rivals`: `rivals.ts` the match and its clock, `rivalsbargain.ts`, `rivalsland.ts`, `rivalswar.ts`, `rivalsmind.ts` the computer, `rivalsadvice.ts`; `online.ts` is the door, and its head lists
  every reader and order; only `rivalsseat.ts`, `rivalsdeal.ts` and the types are in the first load, and founding a match wants the wing too). The rules are written for house 0, and any other seat plays by `sitAt` (`rivalsswap.ts`): whatever is added to the state that names a
  house by number must be named anew there, or a seat will act on another's, and sitting down twice must give back the same valley. A message is for somebody: `sayTo(s, side, ...)` and `played(s, side)`, never `side === 0`. Bands take their numbers from `s.rivals.next`. An order from
  another browser is read by `cleanAction` (`rivalsclean.ts`), so a new order or field wants its line there. At a table the clock is `advanceTo` (`lockstep.ts`) and never `ADVANCE`, and `rivals.over` says whether it is done, not `status`. What starting land is worth is worked out in
  `rivalsdeal.ts` and is not in the save: a change to it moves matches that people have saved. After any change to `SKILL`, a price, the planner, the advice, or what is for sale, run `npx tsx scripts/rivals-ladder.ts sound|card|seller|dumper|seats --n 150` at all three difficulties
  (some three hours in all on this machine; `--at`, `--from` and `--years` to split it): sound 45 to 65, about 33 and about 20; the card 35 at Gentle and last at most 25 anywhere; selling at most 5 over sound; each seat 18 to 32. `scripts/drive.ts --only rivals` is a minute.
  **Rivals online** (`/online/:id`; `src/pages/OnlineTable.tsx`, `src/online/tableLink.ts`, `src/sim/lockstep.ts`, the record in `src/sim/onlineMatch.ts`, `api/game/match.ts`): lockstep through the relay, seat i being house i, each browser seeing `houseView`.
  It shares `GameScreen`'s `Game` through its `table` prop. The portal never runs the match. A save point is kept only when every seat still played has sent the same match (`saveCheckpoint`), and a result stands only on every word still wanted or on an agreed last page:
  never settle a match on one browser's word, or on silence, while another's is wanted. `idle`, `lapse`, `retire` and `awaited` in `MatchRules` are the record's say in that. After touching any of it, the relay or `matches.ts`, run `npm test --workspace=packages/relay`,
  `npm run test:api` and `scripts/table-check.ts` (its header says how; Playwright and a local Postgres, so not in check). `npm run tours -- bird-rivals` plays the match's guide and holds what a newcomer could not find on its screens. The matches it opens are made by
  `scripts/look/make-match.ts`: make them again after a change to the rules.
  **Piel, 1487** (chapter nine, a wing of its own, `piel`: `piel.ts` the rules, `pielrules.ts` the figures, `pielquestions.ts`, `pielwords.ts`, `pielaccount.ts`; only `pielbase.ts` is in the first load): two years after Bosworth, to Christmas 1487.
  It is only ever begun by the order `CODA`, from the offer on the last account (`components/PielOffer.tsx`), never by a save being opened: a finished story stays finished. `STORY` (8) is where the story ends and `CHAPTERS.length` (9) is not: whatever means "the
  end of the story" says `STORY`. The landing (`landing(s)`) stops the clock like a question. Its field, `esk`, is in `fields.ts` with the rest. `npx tsx scripts/piel.ts 20 0 gentle,fair,hard turn,early,late,stay,stand,king,word each` plays 20 codas a difficulty from each way
  out of Bosworth (over an hour; run it after a change to a figure), `scripts/piel-idle.ts` the advice card against doing nothing (which must not thrive), `scripts/drive.ts --only piel` its checks, `npm run tours -- bird-piel` its screens. The lone start's house is `src/data/piel.json`, made with `eve.json` by `scripts/eve.ts`; the days the tour opens are made by
  `scripts/look/make-piel.ts`, again after a change to a rule. A question that a dated event could overtake wants a last day (`by`): it waits for riders to leave the door until then. What is recorded and what is invented is in `bird-and-bastard-history.md`: a new sentence with a date or a name in it goes there first.
- **Thrash Margin has its own harness: `npm run drive:tm`** (about 11,000 assertions, every map and
  difficulty). Its engine (`packages/thrash-margin/shared/sim/`) follows the same purity rule as the
  Tea Race's `sim/`: no `Math.random`, no clock, illegal actions return the same state object.
- **Typecheck before trusting any measurement taken mid-refactor.** `tsx` transpiles without
  typechecking, so a half-finished rename makes every game look broken and can cost half a session.
- **Win-rate comparisons need 150+ seeds.** At 20 the noise is about ±10 points and at 40 about ±8;
  three difficulty levels once read as non-monotonic purely from sampling.
- **Load the page after adding a React hook.** Hooks placed after an early return render
  conditionally; `tsc` and the harness both pass and the screen is blank.
- **`npm run tours` after touching any tutorial, tour, coach or onboarding screen.** Plays every
  game's tutorial in a real browser (`scripts/tours/<game>.cjs`, started by `scripts/tours/run.mjs`,
  which runs each game's Vite server itself); `--quick` is what CI runs on every push, and naming games runs only
  those. The full matrix runs every night, a machine per game (`nightly.yml`, its list from
  `run.mjs --list`); run a game's full matrix yourself after changing its phone layout. Every tour driver waits 1.5s on each new step before acting and fails if the step moved:
  a step that completes itself is the bug that hides from a fast script, and it shipped once
  (Thrash Margin's attack step read as done on arrival because it watched the game log). Each
  driver also checks the save for the real effects of the run, and none of them may pass on timing
  luck. Thrash Margin's card also carries `data-tour-done` while it pauses after a finished step.
- **A guided tour is only verified by driving it in a browser.** Every tour card carries
  `data-tour-target`, naming the element actually being ringed — the resolved one, where a step
  offers several candidates — so a script can walk every step by clicking what the card names
  rather than guessing from the copy. Five classes of bug show up there and nowhere
  else: a step whose predicate reads true before the run begins, a step that can un-complete
  itself, a spotlight measured while a smooth scroll is still moving the target, a step pointing
  at a control the game has disabled until some other thing is done first, and a target that is
  simply off the bottom of the window because nothing scrolled to it. None are visible to `tsc`
  or to `npm run drive`, which never render anything. Banco di Niccolò's tour was the last to get
  the hooks and was carrying two of the five (see PROGRESS.md, 2026-11-08) after months of being
  played by hand without either being noticed.
- **Where a tour resumes is the caller's business, not the tour's.** Guessing it from the game
  state cannot work: predicates that are honest mid-run read true on an untouched board, so the
  guess opens past the welcome card. Four of the five walk their steps in order and stop at the
  first unfinished one, which never reaches the dishonest predicates; Niccolò always opens a fresh
  tour on the welcome card. All of them stay mounted through modals (a `hidden` prop, returned
  after every hook), so an interrupted run keeps its own place.
- **Light and dark mode: colours are CSS variables.** Each game's `theme.ts` hands out
  `var(--…)` strings; the values, one block per mode, are in that game's `styles.css` (portal
  chrome in `portal.css`, generated from `shared/portal/client/` into every package). `lib/colorScheme.ts` stores the choice under
  `tm_theme`, shared by all five games and the landing page, and `theme-init.js` (an external file,
  because the CSP forbids inline scripts) applies it before first paint. Both live in
  `shared/portal/client/` and are copied out by `npm run sync-shared`. A new colour is a token in both blocks, never a hex literal in a component, and never
  hex alpha appended to a token (`${UI.bad}55` is invalid CSS). Check both modes in the browser.
- **Loading states use the shared loader**, `lib/Loading.tsx` (original in `shared/portal/client/`):
  `LoadingScreen` for a game screen waiting on its save, `LoadingRows` for a saves list,
  `BusyLabel` for a button whose request is in flight. Nothing shows for the first 300ms, a load
  still running at 8 seconds offers Try again, errors show at once with Try again (an expired
  sign-in gets Sign in again instead), reduced motion stops all movement. The standard and its
  reasons are in `loading-animations-plan.md`. Each `index.html` also carries a CSS-only loader
  inside `#root` for the bundle download, with colours copied from the game's tokens; keep it, and
  keep the colours in step, when editing those files.
- **`npm run check:loading` after touching a loading state** (the shared loader, a game screen's
  load branch, a lobby's saves list, an `index.html`, or a game's palette). Drives every game in
  Chromium with the API intercepted (the Founder's Ledger, which has no lobby, through its own
  routine), about 180 checks in a few minutes; starts and stops its
  own dev servers. Needs Playwright, so it is not part of `npm run check`.
- **Controls come from the shared UI kit**, `lib/Kit.tsx` and `lib/kit.css` (originals in
  `shared/portal/client/`, adoption guide in `KIT.md` beside them): `Button` (with `disabledReason`, which shows
  why a button is disabled as visible text, since phones never show a tooltip), `Field`, `SelectField`, `Toggle`
  and `LiveRegion`. Each game maps the kit's `--kit-*` variables to its own palette in its `styles.css`. Hover,
  focus, disabled and 40px phone targets live in the kit once; do not re-add them per game.
- **`npm run check:ui` after any visual change.** Drives every game and the landing page at 375 and 1440 in
  light and dark, and fails on sideways scroll, text under WCAG AA contrast, phone tap targets under 40px, and
  page errors (`scripts/ui-check.cjs`; each exclusion is documented in `scripts/ui-check/audit.cjs`). Name games
  to run only those. Needs Playwright, so like `check:loading` it is not in `npm run check`; CI runs it.
- **Never `git add -A` without reading `git status` first.** A commit in this repo once swept four
  other games' uncommitted lobby changes in under an unrelated message. Stage deliberately.
