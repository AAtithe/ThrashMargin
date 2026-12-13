# Wedding planner: design and build log

A private planning tool for one couple, served on the portal's accounts at `/wedding/`. Not a game:
it is on the portal because the portal already has sign-in, per-account access, a database and a
deployment, so a planner the couple can both open from their phones costs one package and nothing to run.

## What it plans

A registry wedding in London (target Friday 13 August 2027) and three days in the Lake District over
the August bank holiday weekend: Friday 27 August party, Saturday 28 August the big day, Sunday
29 August lunch for everybody. Monday 30 August is the bank holiday. The four events and their
dates live in `shared/plan.ts` (`EVENTS`); each date can be changed on the Overview.

## Screens

| Section | What it holds |
|---|---|
| Overview | Countdowns, the four events (place, time, date, headcount), the next six open tasks, progress and budget meters |
| Plan | The checklist: add, tick, rename, re-date, assign to Tom, Angelina or Both, notes; filters by open, overdue, person, done. "Load the recommended plan" adds 35 dated tasks worked back from the events |
| Guests | One row per household with a number of people, the events each is invited to, reply and dietary needs; counts per event in people, not rows; CSV download |
| Budget | A cap before food and drink (£20,000 unless changed), lines with estimate, quote or actual and paid, each tagged to an event; food and drink lines listed separately outside the cap; spend by event |
| Suppliers | Status from researching to paid, contact, quote, deposit date, notes |
| Sharing | Who shares the plan, adding the other person by portal username, leaving, the plan's name |

Undo (button or Ctrl or Cmd+Z) reverses the last edits, fifty deep.

## The budget

The cap covers everything except food and drink: £20,000 unless the plan sets another figure. Food and
drink scales with the final guest numbers and the caterer, so it is tracked beside the cap, not in it,
and the screen shows it with an all-in total. Each line is tagged to the whole wedding or to one event
(registry, Friday, Saturday, Sunday). A line's expected cost is its quote or actual once it has one and
its estimate until then; "left" is the cap less the expected cost of every capped line. The starting
split puts exactly £20,000 across fifteen lines with £2,000 held as contingency, and loads six unpriced
food and drink lines. There is no venue hire: the Lakes days are on the couple's own estate, so the big
lines are a marquee in The Long Orchard (left up for Sunday lunch) with toilets, power and lighting, and
bartenders for the Friday party at home. The Lakes ceremony is led by a friend, so the celebrant line is a
thank-you gift; the legal marriage is the London registry.

## Running a private site

The Lakes days are on the couple's own estate, so there is no venue team and no single venue contract.
Three features carry what a venue would otherwise provide.

- Who runs each day. Every event has one named person (`events[k].lead`). The Overview flags any day
  without one. On a private site a day with no owner is how things go wrong.
- Food and drink per head. Each day has a guest cap (`cap`) and a target per head (`pp`), set on the
  Budget tab before any caterer quotes. A day is costed on its cap once set, on the invited headcount
  until then (`foodPerHead`). The per-head figure, against target, is the one to watch every week.
  The Overview shows Saturday's, and flags a day invited beyond its cap.
- The marquee tender (`tender`, Suppliers tab). One written specification (collection `spec`, id
  `marquee`: guests, the items needed from SPEC_ITEMS, up and down days, notes), copied as a plain brief
  to send every supplier. Any supplier whose role names a marquee joins the comparison; each quote is
  ticked against the specification. A quote is complete with a figure and no gaps; the lowest complete
  quote is marked, never the lowest figure with gaps. Done at three complete quotes.

## Gifts

The Gifts tab is the couple's side of a gift list: the list itself (`gifts`), a log of what arrives
(`received`) and the thank-you notes owed. A wish is an item with a quantity or a fund with a target;
what has arrived is counted from the log (`Received.gid`), never typed twice, so the list and the log
cannot disagree. The list copies as plain text for the wedding website, leaving out what has arrived.

There is no guest-facing page where guests claim gifts: that needs a page anyone can open without an
account, which the portal's first invariant forbids. Guests see the list on the wedding website.

Money gifts are checked against the inheritance tax exemption for gifts in consideration of marriage
(IHTA 1984 s.22: £5,000 from a parent, £2,500 from a grandparent or from one of the couple to the other,
£1,000 from anyone else, per giver per marriage), grouped by giver (`giftSummary`). The legal marriage is
the London registry (`marriageDate`), so money given at the Lakes weekend comes after it and is flagged:
a gift after the marriage does not normally qualify. Over the limit, after the date, and undated gifts
are flagged. It is a record to share with the giver, whose exemption it is, not advice.

## How sharing works

- The account that starts a plan owns it. The owner adds others by username (`config.members`), up to
  four. An account in a plan cannot start or be added to another: one plan per account.
- Owner and members read and edit alike. Only the owner adds, removes or deletes; a member may leave.
- Access to the app is still per account (opt-in, Admin page). A member without it gets 403 like any
  game, and the Sharing tab tells the owner who still needs it turned on.

## How edits are kept

The browser never sends the whole plan. Each edit is a list of operations on single items (`put` the
whole item, or `del`), shared by browser and server in `shared/plan.ts`. The server locks the plan's
row, applies the operations to the stored plan, cleans every item to its fields and types, and returns
the result. The browser (`src/sync.ts`) shows its edits at once, sends one request at a time, lays any
unsent edits over each reply, retries when the connection drops, and polls every 15 seconds (and on
returning to the tab) for the other person's edits. Two people editing different items at the same
moment both keep their work; the same item edited by both ends with whichever landed last.

## Opening

The last plan this device saw is kept on it (`src/planCache.ts`, `tm_cache:wedding:<account>`, removed
on sign-out with every other `tm_cache:` key): the server's plan as last received, its version, and the
edits not yet saved. A repeat open shows it at once and asks the server. Edits made before the server
answers are held, not sent; when it answers, its plan becomes the base and the held edits go on top,
each a whole item, so they land cleanly on a plan the partner changed meanwhile. Without a connection
the copy stays on screen, says so, and the open keeps asking (5 seconds, doubling to 30). A first open
with nothing on the device asks four times over about seven seconds before showing an error, and a
busy server is described as slow, never as "unavailable". A CSS particle field in `index.html`, outside
`#root`, runs from first paint until the plan shows (`src/particles.ts`), as in the Founder's Ledger.

The slow, "unavailable" opens of December 2026 were the server: every cold instance ran the portal's
whole database setup (about 25 catalogue queries) under one database-wide lock, and the planner ran it
twice per request (the portal's copy, then its own). Several cold instances at once queued on the lock
past the 8-second query limit and answered 503. The setup now leaves a mark (a hash of its own code) in
`portal_settings`, and a database carrying the current mark costs one read and no lock
(`shared/portal/server/schema.ts`).

Limits: 200 operations per request, 1,500 items per list, 4 KB per item, and the portal's 512 KB per
save and 25 MB per account (counted against the owner).

## Tests

- `npm run drive --workspace=packages/wedding` (in `npm run check`): every refusal and clean-up rule,
  reference equality on a no-op, the item cap, undo over 200 random histories, the templates, the
  sums the screens show, the weekdays of every date, and two simulated browsers editing one plan
  through bursts, a clash on one item, a dropped connection, a refused change and an expired sign-in.
- `npm run test:api`: sign-in and access, start and restart, edits and refusals, polling, an outsider
  unable to read, edit, join or delete by id, sharing by username, sixteen simultaneous edits from two
  accounts all kept, member limits, access removed mid-plan, leaving, removal, size limits.
- `npm run check:ui -- wedding`: every section at 375 and 1440 wide, light and dark.
- `npm run opening --workspace=packages/wedding`: opening in Chromium with the API intercepted. A busy
  server asked again, the device's copy shown at once, an edit held and then sent, an unsaved edit
  surviving a reload, offline and recovery, another plan replacing the copy, the particle field. Needs
  Playwright, so not in `npm run check`.

## Build log

- 2026-12-11: first version. Package, shared plan model, API with sharing, sync with undo, six sections,
  landing card (hidden until an admin turns the planner on), harness, API tests, UI audit.
- 2026-12-11: budget section. £20,000 cap before food and drink, food and drink tracked separately, lines tagged by event, The Long Orchard as the Saturday venue in the events and the plan.
- 2026-12-11: the estate. No venue hire; the split and the plan now cover a marquee in The Long Orchard, bartenders for Friday at home, a field kitchen for the caterer, event insurance, and a friend as celebrant.
- 2026-12-11: running a private site. A named owner for each day, a guest cap and food and drink target per head for each day, and the marquee tender: one specification, a copyable brief, quotes compared line by line.
- 2026-12-12: gifts. A gift list with funds, a log of gifts received linked to it, thank-you tracking, a copyable list for the website, and money gifts checked against the wedding gift exemption with the registry as the marriage date.
- 2026-12-13: opening. Fixed the "Service temporarily unavailable" opens at the server (the portal's
  database setup now costs one read once done), and the planner now opens from the device's copy while
  the server answers, retries a busy server quietly, and shows a particle field while it loads.
