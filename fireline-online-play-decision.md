# Fireline: online play between people, a decision record

Date: 2026-12-10. Status: **superseded on 2026-12-21.** The owner chose to host a long-lived relay on
Render, which this record named as the condition for reopening the question ("decide on the relay
first"). Live play is built on that basis: the relay (`packages/relay`), lockstep with a desync harness
(`src/sim/lockstep.ts`, `scripts/drive-lockstep.ts`), reconnection by replaying the relay's order log, a
lobby with invite codes, and two to four players (`multiplayer-scope.md` §9, phase 5). The trust point
below still stands: every browser holds the whole battle, so fog can be read by a modified client, and
results are settled only when every player's report agrees. The record is kept as written.

## The question

Should two signed-in players be able to fight each other in real time?

## The decision

No, not on the current deployment. Instead, ship the forms of play against other people that fit the
architecture: the daily challenge's shared results table (built), battle replays that can be watched
(built), and, if wanted later, asynchronous challenges built from the same pieces (described below).
Live play is reopened only if the portal takes on a long-lived relay, and the cost of that is set out
here so the call can be made on numbers rather than enthusiasm.

## Why not now

1. **The server cannot relay ticks.** The portal is Vercel serverless functions in front of Postgres.
   A function lives for one request, holds no socket and keeps nothing between calls. Fireline runs at
   `TICK_MS` per tick in the browser; a lockstep game needs both clients to exchange every order within a
   tick or two of latency, held by something that stays up for the whole battle. Polling a function
   every 100 ms from two browsers is roughly 36,000 invocations an hour per battle, before retries, and
   still gives a worse tick than a socket.
2. **Lockstep is the right model, and it is unforgiving.** The sim is already deterministic (no
   `Math.random`, no clock, seeded dice, `processAction` and `step` pure), which is exactly what
   lockstep needs: send orders, not state. But lockstep stalls both players on the slower link, needs a
   desync check every few seconds (hash the state, compare, and decide what to do when they differ),
   and needs reconnection that replays missed orders. None of that exists, and each piece is a source
   of bugs that only appear under real network conditions.
3. **Trust.** In single-player, the save is the player's own, and the server only checks shape. In a
   battle between two people, each client sees the whole state (fog is drawn, not enforced), so a
   modified client can see through the fog. Fixing that means an authoritative server that runs the sim
   and sends each player only what they may see: a long-running process per battle, which is a
   different product from the one deployed.
4. **Balance and AI work is unfinished.** Seat fairness in free-for-all (side 3 out first too often,
   plains favouring seat 0) and Grand War's Hard setting are still open. Human-versus-human play makes
   seat bias visible and personal; it should be closed first.

## What it would take

| Piece | What | Rough size |
|---|---|---|
| Relay | A WebSocket service (a small Node process on a host that keeps connections, or a managed realtime service) that pairs two players and forwards `[tick, action]` messages. No game logic. | Small to build, a new thing to run and pay for |
| Lockstep client | Orders scheduled two or three ticks ahead, the battle held until both sides' orders for a tick are in, a pause banner when one side lags | Medium |
| Desync check | Hash of the state every 5 seconds from both clients, compared by the relay; on a mismatch, end the battle as a draw and keep both replays for diagnosis | Small, but needs a harness of its own |
| Reconnect | The relay keeps the order log; a returning client rebuilds from the setup and replays (the replay code in `src/sim/replay.ts` already does this) | Small, given replays |
| Lobby | Invite by username, accept, choose setup, ready check | Medium |
| Anti-cheat | Authoritative server with per-player fog, if wanted | Large |

The replay log (`replay.ts`) is the same order stream a lockstep relay would carry, so the work done
this round is not wasted if live play is taken up.

## What fits now: asynchronous challenges

Without a relay, players can still compete directly:

- **Seeded duels.** One player sends another a setup and seed; both play the same battle against the
  same computer commander; the server scores both from the saved state, as the daily challenge does.
  Needs only a challenges table and an inbox, on the existing functions.
- **Ghost races.** Watch another player's replay of the same seed before or after playing it.

Both reuse the daily challenge's server-side scoring (`recordDaily` in `api/game/index.ts`), which is
already the trust model: the server, not the client, decides what a finished battle scored.

## Revisit when

- the portal adds any long-lived service for another reason, or
- seat fairness and Grand War Hard are closed, and players ask for live play in feedback.

Coaching note for the decision-maker: the expensive mistake here is not "we never built multiplayer",
it is building half of it on infrastructure that cannot carry it, then spending months on desync bugs
nobody can reproduce. Decide on the relay first; everything else follows from that one choice.
