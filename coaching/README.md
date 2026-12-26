# The Founder's Ledger (claude.ai version)

A CEO coaching game for Tom Stanley.

- `founders-ledger.html` is the source of the page published privately on claude.ai at
  https://claude.ai/artifact/6f9k1qFRKeYRbmipR8BrNj. It runs on claude.ai's artifact runtime: saving
  to the account (`db`), and Claude writing the weekly call and the 2030 letter draft (`sample`).
- The portal version is `packages/founders-ledger`, served at `/founders-ledger/` behind sign-in and
  opt-in game access (see CLAUDE.md). Its engine (`src/ledger/engine.js`) began as this page's script.
  The two are separate copies: a coaching change made in one is not made in the other.
- Nothing in this folder is served: `scripts/build-portal.sh` does not copy it.
- The Reset (a three-minute loop for loud days: name it, sort it, one receipt from the ledger, one move)
  exists only in the portal version. It is played as often as a hard day needs, softly capped at six
  a day; its moves score 5 each and only three a day score, so the ledger never rewards reaching for it.
  The rules are in `packages/founders-ledger/scripts/drive.ts`.
- Also portal-only: daily system calls (24, operations and sales alternating, one a day; mastery
  rather than points), the phone-off day (plan, a brief to send the team, then a return log of what
  waited, what was handled and what stalled, each stall becoming a fix), and fear and reality in the
  Friday review. All three feed the Reset receipts and the momentum card on Today.
- Also portal-only: the ideas ledger (its own Ideas section in the tab bar). Ideas are captured in Notes or on the page, scored for
  effect on clients and effort, and decided: made live, made a small action, parked or dropped. One
  initiative is live at a time (a second is refused; a swap parks the live one and takes its open steps off
  the list). Parked ideas rank by effect, then least effort, and come up for review after 30 days, on the
  page and in the month close. Finishing the live initiative scores 40 once it has been live a week;
  parking scores nothing. Rules in `packages/founders-ledger/scripts/drive.ts`, the page in `scripts/choices.cjs`.
- Opening (portal): the last ledger is kept on the device (`src/lib/ledgerCache.ts`, keyed by account,
  removed on sign-out with every `tm_cache:` key), so a repeat open shows it at once while the server is
  asked. Changes made before the server answers are held, then sent; a newer ledger from another device
  replaces the device copy; no connection shows the device copy and says so. On a repeat open the coach
  check no longer holds it up. A CSS particle field in `index.html`, outside `#root`, runs from first paint until the
  ledger shows (`src/lib/particles.ts`), still under reduced motion. Tested in `scripts/choices.cjs`.
- The coach (Claude) on the portal: `packages/founders-ledger/api/game/coach.ts`, reached as
  `/api/play/founders-ledger?coach=<task>` behind sign-in and game access. Switched on by setting
  `ANTHROPIC_API_KEY` in the Vercel project's environment variables; without it the game runs on its
  built-in bank exactly as before. The prompts live on the server; the browser sends only the facts a
  task needs. Tasks: `readback` (Claude's read in the Reset and a suggested move), `pressure` (a call
  written from the player's own line), `call` (the weekly call from the closed week), `letterDraft`
  and `letterCoach`. The model named in coach.ts, with structured output and refusal fallback; 30 an
  hour and 120 a day per account. Words that suggest a crisis get a support card (Samaritans, GP,
  999) with no coaching and no model call. Covered by `npm run drive:fl` (prompts, checks, backstop)
  and `npm run test:api` (the whole path, against a local stand-in for the API).
- Also portal-only: running as a non-negotiable, five a week at any distance (`run` in `DEFAULT_HABITS`).
  An existing ledger gets it once (`habitSeeds` records which defaults it has been offered, so a removed
  one stays removed). Today prompts a run on any day it is not yet logged and the week is not met, with
  the count and the days left, and says plainly when the week is out of reach; the daily reminder names
  the count. "Did it yesterday" catches a run logged a day late. Phone reminders: weekdays 7:00 and a
  Saturday 8:30 catch-up, in the calendar file. Targets go up and down one at a time, 1 to 7. Honours:
  Out the door, Five in a week, A runner now. Rules in `scripts/drive.ts`.
- The deli turnaround (portal): two pillars only, marketing that brings people in and better bagels that
  bring them back (`DELI_PILLARS`; every lever in `DELI_LEVERS` names one). No cost, rota, stock or cash
  levers; the weekly numbers are the scoreboard. The deli coaching cards point at the same two. The
  deli's own back end (WilliamsStanleyCo/thedeliswebsite, the Plan screen) carries the same rule.
- Cohorts (portal only): a group plays the same set of calls (the founding ten, operations, sales or six
  everyday calls) and, once each has answered a call, sees how the group split and the average cost on
  the practice meters. The owner adds people by username. Answers are final; a call's results show only
  once three have answered; names only for those who choose. Reached from the link above the ledger
  (`?cohorts`). Server rules in `packages/founders-ledger/api/game/cohort.ts`, the sets' ids in
  `src/ledger/cohortDecks.ts` (checked against the engine by `scripts/drive.ts`), the screen in
  `src/pages/CohortScreen.tsx`. Covered by `npm run test:api`.
- The leadership team (portal): Future, Your leadership team. Each senior hire or promotion he records
  (role, name, start date; `addLeader`) reshapes the ledger: the role's procedures go to Systems with
  that person as owner (an existing one gets the owner, not a copy), a first-90-days plan goes on his
  list, one call a week on leading them is dealt (`teamDeal`, `LEAD_CALLS`), they lead the handover
  list, Today, the morning reminder and the coach agenda count their first 90 days, and receipts record
  the hire. Roles are read from what he types (`roleKind`). With a CFO in post the coach is told he is
  founder and CEO, not CFO (`roleBlock` in coach.ts, from the team sent with every coach request), the
  weekly call theme becomes leading the people he hired, the stop-being-CFO challenge stands down
  (`gone`), and handing the CFO the month end counts as CFO execution handed over. The ten opening
  calls are a fixed diagnostic and stay as they are. Rules in `scripts/drive.ts`.
- What has changed (portal): Future, What has changed (also linked from the foot of Today). He writes a
  change in plain words; the coach task `adapt` (coach.ts) reads it against a snapshot of the ledger
  (`adaptSnapshot`) and proposes up to six changes from a fixed set of operations (`ADAPT_OPS`: add a
  leader, add, retarget or remove a habit, add or retire a rule, add a person, an action, a procedure, or
  a standing fact), plus an optional practice call. Each change maps to an existing engine function
  (`applyChange`), is checked on the server and again in the browser (`readAdapt`), and applies only
  when he taps Apply. Standing facts (`S.facts`, at most 30) are sent with every coach request and
  placed in every prompt by `roleBlock`, so the coach keeps adapting afterwards. With the coach off he can
  still keep facts. Applied changes are logged in `S.adaptLog`. Rules in `scripts/drive.ts`.
- Adaptive rules and pressure cards (portal). Rules: each shows how often it was chosen on a reset, when
  last and mostly for which pull (`ruleStats`); once he chooses rules on five resets in 90 days, the two
  quietest (45 days unchosen) ask Still true? (`ruleStatsShown`); the reset leads its rule choices with the
  rule he has chosen most for that pull (`ruleFor`); Review my rules with the coach (task `rules`) proposes
  rewordings, retirements and additions through the What has changed page (`reword_rule` added to
  `ADAPT_OPS`). Pressure cards: a personal deck (`S.myCards`, at most 60); a card the coach writes in a
  reset joins it, and Write cards for where I am now (task `deck`) adds a pack from his recent resets,
  missed judgements, rules, team and facts. `pressureFor` deals by spaced repetition over the bank and his
  deck: unmet first, then trap answers (due after 2 days), then workable (7); world-class rests 21 days,
  60 once made twice; his own cards first among equals. No longer fits retires a card (`S.cardsOff`).
  Rules in `scripts/drive.ts`.
