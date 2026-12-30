# The relay

Carries a lockstep battle's orders between the browsers playing it (`multiplayer-scope.md` §3.4 and
§4.5). It runs no game and holds no database: every browser runs Fireline's own simulation
(`packages/fireline/src/sim/lockstep.ts`), and the relay keeps the clock, stamps each order with the
tick it takes effect, keeps the battle's orders so a browser that drops out can replay, and compares the
browsers' fingerprints of the battle.

It runs on Render, from `render.yaml` at the repository's root (decided 21 December 2026; decision 5 in
`multiplayer-scope.md` §7). The steps, and the portal's side, are in `packages/thrash-margin/DEPLOY.md` §5.

## Running it

```
RELAY_SECRET=<at least 32 characters> RELAY_ORIGINS=https://<the portal's origin> npm start --workspace=packages/relay
```

- `RELAY_SECRET`: shared with the portal, which signs the seat tickets (`src/ticket.ts`; the portal's
  signer is `shared/portal/server/relayTicket.ts`, and the tests check the two agree). The portal also
  needs `RELAY_URL` (`packages/thrash-margin/DEPLOY.md`). The relay
  refuses to start without one. Never the same value as `JWT_SECRET`.
- `RELAY_ORIGINS`: the origins whose pages may connect, comma-separated. Leave it unset only in
  development.
- `PORT`: where to listen (default 8787). `GET /health` answers `ok <rooms>`.

On Render: the Blueprint in `render.yaml` (a Web Service on the Starter plan, which never sleeps; build
installs the relay's nine packages only; start `npm start --workspace=packages/relay`; health check
`/health`; one instance, since rooms live in memory and a second would split a game's players). The
portal's CSP allows `connect-src wss://three-stag-relay.onrender.com`; `scripts/check-relay-csp.mjs`
(in `npm run check`, and at the start of every portal build) fails while `render.yaml`'s service, or
`RELAY_URL`, names a host the policy does not allow.

## The rules it keeps

- A browser's first message is `{ t: 'hello', ticket }`; nothing else is read before it, and a
  connection that has not said hello in ten seconds is closed.
- A ticket names one seat of one match and expires in five minutes. It is the portal's word that the
  account holds that seat: the relay never sees a session.
- The clock runs only while every seat still played is connected (not one that has left, or said `over`), at the game's pace from the ticket (`r`; Fireline's
  ten ticks a second, the House's a day a tick). Each seat may ask for a pace (`{ t: 'speed', ms }`, a
  quarter to four times the game's); the clock runs at the slowest asked for. Any seat may pause
  (`{ t: 'pause' }`) three times a game, for at most a minute; any seat may resume (`{ t: 'resume' }`).
- An order is stamped three ticks ahead of the clock (or the ticket's `d`, one to thirty: the House uses one,
  since its tick is a day) and sent to every seat at once, so it always arrives before the frame that
  reaches its tick: messages on one connection arrive in order, so any delay of a tick or more is safe. No order is late, and none is judged: every browser's
  reducer refuses an illegal one alike. The relay checks only shape, size (4 KB) and rate (40 a second).
- **Close-out** (the owner's rule, December 2026: play on rather than wait). A ticket may carry `co`
  (milliseconds, one minute to an hour) and `ca` (the game's own leaving order: the House's `LEAVE_TABLE`,
  Fireline's `surrender`); both games use five minutes. While at least one seat is connected and waiting,
  a seat away that long (counted from when the waiting began, or from when it went, whichever is later) is
  closed out: the relay gives `ca` for it as an order stamped like any other, so every browser applies it on
  the same tick, departs the seat, and sends everyone `{ t: 'closed', seat, why: 'closed', proof }`. The proof is an HMAC
  under `RELAY_SECRET` (`closeOutProof`), which a browser passes to the portal (`op=closeout`) so the seat is
  retired there too: only the relay can make one, so nobody can close a rival out. Nobody is closed out
  while nobody is connected, so a table that all stopped together waits for the first back. A seat closed
  out is refused if it returns, and told why.
- **Over.** `{ t: 'over' }` is a seat's word that its game has ended, or that it only watches from now on. The
  others are told (`{ t: 'over', seat }`) and play on: that seat is waited for no longer, is not closed out, sets no
  pace, and its fingerprints are not compared, though it may stay or come back. The room ends (`{ t: 'ended' }`)
  only when every seat still in has said it, and the last order stamped has been played, so one seat's word stops
  nobody's game and an onlooker sees the last player's leaving. Such a seat gives no orders but its leaving.
- A welcome carries `begun`, which tells this room from another of the same match, and `from`, the tick it began at. A
  link that meets another room keeps what was stamped before the old one's last frame, which is final for everybody,
  and drops what came after it (Rivals goes back to the save point instead).
- What the portal knows and a fresh room does not comes on the ticket: `g`, the seats gone for good (their leaving
  order is given if it has not been) and `i`, the seats nobody waits for.
- Two seats' fingerprints differing at a tick is a desync: everyone is told and the clock stops.
- A ticket may carry `t0`, the match's save point on the portal: a fresh room's clock starts there. A room that has not
  reached it was begun from an older one, and begins again from it with everybody in it (`catchUp`). A room in play is
  past every save point agreed in it, and only the portal writes `t0`, so nobody can set a room back or on with it.
- A player who surrenders sends the surrender as an order, then `{ t: 'leave' }`: the relay stops waiting
  for that seat, refuses it ever after (`why: 'left'`), and sends the others its signed word for the portal
  (`{ t: 'closed', seat, why: 'left', proof }`), so that a leaver whose own request to the portal failed is out there too. A seat that merely drops still stops the clock until it is back.
- Rooms nobody has been in for 30 minutes are cleared; a battle stops at two hours.

## Tests

`npm test --workspace=packages/relay` (inside `npm run check`): tickets, a room on its own, the
service over real sockets, and two Fireline battles played through it by scripted people, one side
dropping out and coming back, every checkpoint's fingerprint compared; and Rivals (Rise of The Bird
and The Bastard) by that game's own end of the line (`scripts/bird.ts`): a line cut, a save point agreed, the relay begun
afresh, one player leaving and one closed out. Rivals played whole in real browsers is
`packages/bird-and-bastard/scripts/table-check.ts`.
