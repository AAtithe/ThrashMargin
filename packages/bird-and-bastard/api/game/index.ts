import type { VercelRequest, VercelResponse } from '@vercel/node';
import { v4 as uuid } from 'uuid';
import { getDb } from '../_lib/db';
import { requireUser } from '../_lib/auth';
import { handleCors } from '../_lib/cors';
import { queryParam } from '../_lib/query';
import { cleanName, createGame, isGameId, saveState, sendGameLimit, sendSaveResult } from '../_lib/saves';
// The rules of a match are fetched apart in a browser (src/sim/wings.ts); here they are all at hand, and must be before one is made.
import '../../src/sim/allwings';
import { createInitialState, setupFrom } from '../../src/sim/state';
import { yearOf } from '../../src/sim/rules';

/**
 * Rise of The Bird and The Bastard: saves, in the shared `games` table under game = 'bird_bastard'.
 * Served at /api/play/bird-and-bastard through api/play/[kind].ts, which checks sign-in and game access
 * before this runs; this handler checks sign-in again and reads only the caller's own rows.
 *
 * The client is authoritative, as in the other single-player games: it runs the clock and saves the
 * whole state. A new game's settings are read key by key (setupFrom), so nothing unrecognised in the
 * request reaches the state.
 */
const GAME_KIND = 'bird_bastard';
/** The year reached, for the saves list; never trusted for anything else. */
const yearIn = (state: { tick?: unknown }) => yearOf(Math.max(0, Math.min(1e9, Math.floor(Number(state.tick) || 0))));

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (handleCors(req, res)) return;

  const user = await requireUser(req, res);
  if (!user) return;

  const db = getDb();
  const id = queryParam(req, 'id');
  if (id !== undefined && !isGameId(id)) return res.status(404).json({ message: 'Game not found' });

  if (id === undefined) {
    if (req.method === 'POST') {
      const name = cleanName(req.body?.name, 'Austhwaite');
      const setup = setupFrom(req.body?.setup);
      const seed = typeof req.body?.seed === 'string' ? req.body.seed.slice(0, 64) : undefined;
      const newId = uuid();
      const state = createInitialState(newId, name, { setup, seed, createdAt: Date.now() });
      try {
        const created = await createGame(db, {
          id: newId, ownerId: user.userId, game: GAME_KIND, status: 'active', turn: yearIn(state), state, config: {},
        });
        if (!created) return sendGameLimit(res);
        return res.status(201).json({ gameId: newId, state, version: 0 });
      } catch (err) {
        console.error('create bird and bastard game error', err);
        return res.status(500).json({ message: 'Server error' });
      }
    }

    if (req.method === 'GET') {
      try {
        const { rows } = await db.query(
          `SELECT id, status, turn, state->>'name' AS name,
                  EXTRACT(EPOCH FROM updated_at) * 1000 AS saved_at
           FROM games WHERE owner_id = $1 AND game = $2 ORDER BY updated_at DESC LIMIT 50`,
          [user.userId, GAME_KIND],
        );
        const saves = rows.map(r => ({
          id: r.id,
          name: r.name ?? 'Austhwaite',
          turn: Number(r.turn) || 0,
          status: r.status,
          savedAt: Math.round(parseFloat(r.saved_at)),
        }));
        return res.json({ saves });
      } catch (err) {
        console.error('list bird and bastard games error', err);
        return res.status(500).json({ message: 'Server error' });
      }
    }

    return res.status(405).end();
  }

  if (req.method === 'GET') {
    try {
      const { rows } = await db.query(
        'SELECT state, version FROM games WHERE id = $1 AND owner_id = $2 AND game = $3',
        [id, user.userId, GAME_KIND],
      );
      if (!rows[0]) return res.status(404).json({ message: 'Game not found' });
      return res.json({ state: rows[0].state, version: rows[0].version });
    } catch (err) {
      console.error('get bird and bastard game error', err);
      return res.status(500).json({ message: 'Server error' });
    }
  }

  if (req.method === 'PUT') {
    const { state } = req.body ?? {};
    if (!state || typeof state !== 'object') return res.status(400).json({ message: 'state required' });
    try {
      const status = state.status !== 'ended' ? 'active' : state.result === 'lost' ? 'defeated' : 'victory';
      const result = await saveState(db, {
        id, ownerId: user.userId, game: GAME_KIND, state, status, turn: yearIn(state),
        version: req.body?.version,
      });
      return sendSaveResult(res, result);
    } catch (err) {
      console.error('save bird and bastard state error', err);
      return res.status(500).json({ message: 'Server error' });
    }
  }

  if (req.method === 'DELETE') {
    try {
      await db.query('DELETE FROM games WHERE id = $1 AND owner_id = $2 AND game = $3', [id, user.userId, GAME_KIND]);
      return res.json({ success: true });
    } catch (err) {
      console.error('delete bird and bastard game error', err);
      return res.status(500).json({ message: 'Server error' });
    }
  }

  return res.status(405).end();
}
