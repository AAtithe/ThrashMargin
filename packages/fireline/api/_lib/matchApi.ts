// GENERATED from shared/portal/server/matchApi.ts by scripts/sync-shared.mjs. Do not edit this copy: edit the original,
// then run `npm run sync-shared`. `npm run check` fails while any copy differs.
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { requireUser } from './auth';
import { handleCors } from './cors';
import { getDb } from './db';
import { queryParam } from './query';
import { outProof, RELAY_TICKET_LIFE_MS, relaySecret, signRelayTicket } from './relayTicket';
import { LIMITS, isOverLimit, recordEvent } from './rateLimit';
import {
  applyMatchAction,
  cleanInviteCode,
  createMatch,
  getMatch,
  joinMatch,
  leaveLobby,
  listMatches,
  isStorable,
  matchLog,
  readCheckpoint,
  retireSeat,
  saveCheckpoint,
  startMatch,
  type MatchRules,
  type SeatInfo,
} from './matches';

/**
 * The HTTP side of matches.ts, one handler per game that offers online play. Served at
 * /api/play/<game>?op=... through api/play/[kind].ts, which has already checked sign-in and the
 * account's access to the game before this runs; this checks sign-in again, as every handler does.
 *
 *   GET  ?op=list                          the caller's matches in this game
 *   GET  ?op=get&match=<id>[&since=<v>]    one match; { unchanged: true } if still at version v
 *   POST ?op=create   { config, turnHours } a new lobby; answers its id and invite code. turnHours
 *                                          is 24, 72 or 168, or null for no turn limit
 *   POST ?op=join     { code }              take a seat by invite code
 *   POST ?op=start&match=<id>               the host starts a full lobby
 *   POST ?op=leave&match=<id>               leave a lobby (the host leaving closes it), or a running
 *                                          match (your seat is handed to the computer)
 *   POST ?op=closeout&match=<id>  { seat, proof }  the relay says a seat is out (spec.relayCloseOut), closed
 *                                          out or left for good: its signed word, passed on by a browser at the table
 *   POST ?op=handover&match=<id>  { seat }  hand the seat on turn to the computer, once its turn
 *                                          has run past the match's turn limit
 *   POST ?op=act&match=<id>  { action, version }   one move
 *   GET  ?op=log&match=<id>                 the moves in order, once the match is over
 *   POST ?op=ticket&match=<id>              a game played in lockstep (spec.relay): a seat ticket for
 *                                          the relay, and where the relay is (see relayTicket.ts)
 *   POST ?op=checkpoint&match=<id> { tick, hash, state? }   a seat's word on the game at a tick
 *                                          (spec.checkpoints; matches.ts saveCheckpoint)
 *   GET  ?op=checkpoint&match=<id>          the agreed save point: { tick, hash, state }
 */
export interface MatchSpec {
  /** The game key, as games.game and shared/games.ts. */
  game: string;
  rules: MatchRules;
  /**
   * From a create request's body: the config to store (cleaned: nothing the lobby could not have
   * produced) and the number of seats. Anything the game needs chosen once, such as the dice seed,
   * is chosen here, on the server. A string is a reason to refuse, shown to the player.
   */
  prepare(body: Record<string, unknown>): { config: unknown; seats: number } | string;
  /** The opening state. Pure: everything it needs is in the config prepare returned. */
  build(config: unknown, seats: SeatInfo[], matchId: string): unknown;
  /**
   * A real-time game played in lockstep through the relay (Fireline): the server keeps only the match's
   * record, and `op=ticket` hands each seat a signed ticket to the relay while the match runs.
   */
  relay?: boolean;
  /** With `relay`: the game's pace on the relay's clock, ms a tick (the House's a day). Absent: the relay's own. */
  relayPace?: number;
  /** With `relay`: ticks between an order and the tick it takes effect (1 to 30). Absent: the relay's own. */
  relayDelay?: number;
  /**
   * With `relay`: close-out (the owner's rule, December 2026: play on rather than wait). A seat away this
   * long while others wait is closed out by the relay, which gives `action`, the game's own leaving order,
   * for it; a browser passes the relay's signed word on (op=closeout) and the seat is retired here.
   */
  relayCloseOut?: { afterMs: number; action: string };
  /**
   * With `relay`: save points for a game longer than one sitting (op=checkpoint). `hashOf` is the game's
   * own fingerprint (its lockstep stateHash), so the portal checks an uploaded state itself; null for
   * anything that is not the game. Tickets then start the relay's clock at the save point's tick. `plain`: the
   * game as it is compared between seats, where it is uploaded in a form that need not be the same for all
   * (packed); absent, as it was sent.
   */
  checkpoints?: { hashOf: (state: unknown) => string | null; plain?: (state: unknown) => unknown };
}

const REFUSALS: Record<string, [number, string]> = {
  not_found: [404, 'Match not found.'],
  bad_seats: [400, 'That number of players is not offered.'],
  limit: [409, 'You are in as many open matches of this game as one account may be. Finish or leave one first.'],
  full: [409, 'That match is full.'],
  not_host: [403, 'Only the host can start the match.'],
  started: [409, 'That match has already started.'],
  seats_open: [409, 'Every seat must be taken before the match can start.'],
  too_large: [413, 'That is larger than the portal accepts.'],
  illegal: [422, 'That move is not allowed now.'],
  stale: [409, 'The board has changed since you last saw it. It has been refreshed.'],
  not_active: [409, 'That match is not being played.'],
  retired: [409, 'Your seat has been handed to the computer, so you can watch but not move.'],
  mismatch: [422, 'That state is not the game its fingerprint says.'],
  no_relay: [503, 'Online battles are not open yet: the relay that carries them is not set up.'],
  unstorable: [400, 'That could not be read.'],
  no_limit: [409, 'This match has no turn limit, so nobody can be timed out.'],
  not_late: [409, 'Their time is not up yet.'],
};

function refuse(res: VercelResponse, reason: string) {
  const [status, message] = REFUSALS[reason] ?? [500, 'Server error'];
  return res.status(status).json({ message, code: reason });
}

const toInt = (v: string | undefined) => (v !== undefined && /^\d{1,9}$/.test(v) ? Number(v) : undefined);

export function matchHandler(spec: MatchSpec) {
  return async function handler(req: VercelRequest, res: VercelResponse) {
    if (handleCors(req, res)) return;
    const user = await requireUser(req, res);
    if (!user) return;
    const db = getDb();
    const op = queryParam(req, 'op');
    const matchId = queryParam(req, 'match') ?? '';
    const body = (req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {}) as Record<string, unknown>;
    const game = spec.game;
    const userId = user.userId;

    try {
      if (req.method === 'GET') {
        if (op === 'list') return res.json({ matches: await listMatches(db, { game, userId }) });
        if (op === 'get') {
          const m = await getMatch(db, { game, matchId, userId, rules: spec.rules, sinceVersion: toInt(queryParam(req, 'since')) });
          if (m === null) return refuse(res, 'not_found');
          return res.json(m === 'unchanged' ? { unchanged: true } : { match: m });
        }
        if (op === 'checkpoint') {
          if (!spec.checkpoints) return res.status(404).json({ message: 'Unknown request' });
          const cp = await readCheckpoint(db, { game, matchId, userId });
          return cp === null ? refuse(res, 'not_found') : res.json(cp);
        }
        if (op === 'log') {
          const log = await matchLog(db, { game, matchId, userId });
          return log === null ? refuse(res, 'not_found') : res.json({ log });
        }
        return res.status(404).json({ message: 'Unknown request' });
      }

      if (req.method !== 'POST') return res.status(405).end();
      // Nothing the database would choke on: every request's body is stored in part, sooner or later.
      if (!isStorable(body)) return refuse(res, 'unstorable');

      if (op === 'create' || op === 'join') {
        // Creating and joining share one limit: both put a row in the database at a stranger's
        // request (a join is the code holder's request, but codes are guessable in bulk).
        if (await isOverLimit(db, LIMITS.match, userId)) {
          return res.status(429).json({ message: 'Too many matches started or joined in the last hour. Try again later.' });
        }
        await recordEvent(db, LIMITS.match, userId);
        if (op === 'create') {
          const prepared = spec.prepare(body);
          if (typeof prepared === 'string') return res.status(400).json({ message: prepared });
          // Absent means the default, three days; null (sent as such) means no limit.
          const turnHours = body.turnHours === undefined ? 72 : (body.turnHours as number | null);
          const r = await createMatch(db, { game, hostId: userId, seats: prepared.seats, config: prepared.config, turnHours });
          return r.ok ? res.status(201).json({ matchId: r.id, inviteCode: r.inviteCode }) : refuse(res, r.reason);
        }
        const code = cleanInviteCode(body.code);
        if (!code) return refuse(res, 'not_found');
        const r = await joinMatch(db, { game, code, userId });
        return r.ok ? res.json({ matchId: r.id, seat: r.seat }) : refuse(res, r.reason);
      }

      if (op === 'start') {
        const r = await startMatch(db, { game, matchId, userId, build: spec.build, rules: spec.rules });
        return r.ok ? res.json({ version: r.version }) : refuse(res, r.reason);
      }
      if (op === 'leave') {
        const r = await leaveLobby(db, { game, matchId, userId });
        if (r.ok) return res.json({ deleted: r.deleted });
        if (r.reason !== 'started' || !spec.rules.retire) return refuse(res, r.reason);
        const left = await retireSeat(db, { game, matchId, userId, why: 'left', rules: spec.rules });
        return left.ok ? res.json({ deleted: false, version: left.version, status: left.status }) : refuse(res, left.reason);
      }
      if (op === 'handover') {
        const r = await retireSeat(db, { game, matchId, userId, why: 'timeout', seat: body.seat, rules: spec.rules });
        return r.ok ? res.json({ version: r.version, status: r.status }) : refuse(res, r.reason);
      }
      if (op === 'closeout') {
        // The relay closed a seat out: believed only with its signed word, which only the relay can make.
        if (!spec.relay || !spec.relayCloseOut) return res.status(404).json({ message: 'Unknown request' });
        const secret = relaySecret();
        if (!secret) return refuse(res, 'no_relay');
        const why = outProof(secret, matchId, body.seat, body.proof);
        if (!why) return refuse(res, 'illegal');
        const r = await retireSeat(db, { game, matchId, userId, why, proven: true, seat: body.seat, rules: spec.rules });
        return r.ok ? res.json({ version: r.version, status: r.status }) : refuse(res, r.reason);
      }
      if (op === 'ticket') {
        if (!spec.relay) return res.status(404).json({ message: 'Unknown request' });
        const secret = relaySecret();
        const url = process.env.RELAY_URL ?? '';
        if (!secret || !/^wss?:\/\//.test(url)) return refuse(res, 'no_relay');
        // Read as the caller: only a seat holder gets anything back.
        const m = await getMatch(db, { game, matchId, userId, rules: spec.rules });
        if (m === null || m === 'unchanged') return refuse(res, 'not_found');
        if (m.status !== 'active') return refuse(res, 'not_active');
        if (m.seats[m.seat]?.retired) return refuse(res, 'retired');
        const expires = Date.now() + RELAY_TICKET_LIFE_MS;
        // A game with save points starts a fresh relay room at the agreed save point.
        const t0 = spec.checkpoints ? ((await readCheckpoint(db, { game, matchId, userId }))?.tick ?? 0) : 0;
        const gone = m.seats.filter(s => s.retired).map(s => s.seat);
        const idle = (spec.rules.idle?.(m.state) ?? []).filter(s => !gone.includes(s));
        const ticket = signRelayTicket(secret, {
          m: m.id, s: m.seat, n: m.seats.length, u: userId, e: expires, ...(spec.relayPace ? { r: spec.relayPace } : {}), ...(spec.relayDelay ? { d: spec.relayDelay } : {}), ...(spec.relayCloseOut ? { co: spec.relayCloseOut.afterMs, ca: spec.relayCloseOut.action } : {}), ...(t0 ? { t0 } : {}),
          // Whom a relay that knows nothing of it is not to wait for: a relay begun afresh, or one that never heard somebody leave.
          ...(spec.relayCloseOut && gone.length ? { g: gone } : {}), ...(idle.length ? { i: idle } : {}),
        });
        return res.json({ ticket, url, seat: m.seat, expires });
      }
      if (op === 'checkpoint') {
        if (!spec.checkpoints) return res.status(404).json({ message: 'Unknown request' });
        const r = await saveCheckpoint(db, { game, matchId, userId, tick: body.tick, hash: body.hash, state: body.state, hashOf: spec.checkpoints.hashOf, plain: spec.checkpoints.plain, idle: spec.rules.idle });
        return r.ok ? res.json({ tick: r.tick }) : refuse(res, r.reason);
      }
      if (op === 'act') {
        const r = await applyMatchAction(db, {
          game, matchId, userId, action: body.action, expectedVersion: body.version, rules: spec.rules,
        });
        if (r.ok) {
          return res.json({
            version: r.version, seq: r.seq, status: r.status, state: r.state,
            turnSeat: r.turnSeat, turnSeats: r.turnSeats, turnSince: r.turnSince, serverTime: r.serverTime,
          });
        }
        return refuse(res, r.reason);
      }
      return res.status(404).json({ message: 'Unknown request' });
    } catch (err) {
      console.error(`match ${op} error`, err);
      return res.status(500).json({ message: 'Server error' });
    }
  };
}
