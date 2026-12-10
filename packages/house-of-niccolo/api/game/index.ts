import type { VercelRequest, VercelResponse } from '@vercel/node';
import { v4 as uuid } from 'uuid';
import { getDb } from '../_lib/db';
import { requireUser } from '../_lib/auth';
import { handleCors } from '../_lib/cors';
import { queryParam } from '../_lib/query';
import { cleanName, createGame, isGameId, saveState, sendGameLimit, sendSaveResult } from '../_lib/saves';
import { newGame } from '../../src/sim/state';
import { MODES, cleanGoal } from '../../src/sim/modes';

import { yearOf } from '../../src/sim/content';
import type { Difficulty, GameMode } from '../../src/sim/types';

/**
 * The same `games` table every other game in the portal uses, discriminated by the `game` column.
 * 'house_niccolo' is 13 characters, inside the column's VARCHAR(16), and the column carries no
 * CHECK constraint, so a new game needs no migration.
 */
const GAME_KIND = 'house_niccolo';
const DIFFICULTIES: Difficulty[] = ['apprentice', 'factor', 'banker'];

/**
 * One handler for `/api/play/house-of-niccolo` (list, create) and `?id=` (load, save, delete), run
 * by the portal's one shared function, api/play/[kind].ts (the Hobby plan's 12-function ceiling).
 *
 * Every route calls requireUser first and refuses the request without a verified session. That is the portal's real
 * sign-in boundary (CLAUDE.md, invariant 1) and must never be made optional.
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (handleCors(req, res)) return;

  const user = await requireUser(req, res);
  if (!user) return;

  const db = getDb();
  const id = queryParam(req, 'id');
  // A malformed id cannot exist; answered here rather than as a database error.
  if (id !== undefined && !isGameId(id)) return res.status(404).json({ message: 'Game not found' });

  if (id === undefined) {
    if (req.method === 'POST') {
      const name = cleanName(req.body?.name, 'Charetty');
      const seed = typeof req.body?.seed === 'string' ? req.body.seed.slice(0, 64) : undefined;
      const difficulty = DIFFICULTIES.includes(req.body?.difficulty) ? (req.body.difficulty as Difficulty) : 'factor';
      // Varied fortunes (sim/variety.ts): off unless asked for, so the faithful game stays the default.
      const variety = req.body?.variety === true;
      // The way to play (sim/modes.ts). A client that names none gets classic, the game it knows.
      const mode: GameMode = MODES.includes(req.body?.mode) ? (req.body.mode as GameMode) : 'classic';
      const goal = cleanGoal(mode, req.body?.goal);
      const newId = uuid();
      const state = newGame(newId, name, { seed, createdAt: Date.now(), difficulty, variety, mode, goal });
      try {
        const created = await createGame(db, {
          id: newId, ownerId: user.userId, game: GAME_KIND, status: 'active', turn: yearOf(state.day), state, config: { difficulty, variety, mode, goal },
        });
        if (!created) return sendGameLimit(res);
        return res.status(201).json({ gameId: newId, state, version: 0 });
      } catch (err) {
        console.error('create house-of-niccolo game error', err);
        return res.status(500).json({ message: 'Server error' });
      }
    }

    if (req.method === 'GET') {
      try {
        const { rows } = await db.query(
          `SELECT id, status, turn, state->>'name' AS name,
                  state->'options'->>'mode' AS mode, state->'options'->'goal' AS goal,
                  EXTRACT(EPOCH FROM updated_at) * 1000 AS saved_at
           FROM games WHERE owner_id = $1 AND game = $2 ORDER BY updated_at DESC LIMIT 50`,
          [user.userId, GAME_KIND],
        );
        const saves = rows.map(r => ({
          id: r.id,
          name: r.name ?? 'Charetty',
          turn: Number(r.turn) || 1460,
          status: r.status,
          savedAt: Math.round(parseFloat(r.saved_at)),
          // The way to play, read from the save itself; a save from before modes is classic.
          mode: MODES.includes(r.mode) ? (r.mode as GameMode) : 'classic',
          goal: r.mode === 'free' ? cleanGoal('free', r.goal) : null,
        }));
        return res.json({ saves });
      } catch (err) {
        console.error('list house-of-niccolo games error', err);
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
      if (!rows[0]) return res.status(404).json({ message: 'House not found' });
      return res.json({ state: rows[0].state, version: rows[0].version });
    } catch (err) {
      console.error('get house-of-niccolo game error', err);
      return res.status(500).json({ message: 'Server error' });
    }
  }

  if (req.method === 'PUT') {
    const { state } = req.body ?? {};
    if (!state || typeof state !== 'object') return res.status(400).json({ message: 'state required' });
    try {
      // `turn` carries the year the house has reached, for the lobby's list.
      const year = Number.isFinite(state.day) ? yearOf(Number(state.day)) : 1460;
      const status = state.status === 'ended' ? 'completed' : 'active';
      const result = await saveState(db, {
        id, ownerId: user.userId, game: GAME_KIND, state, status, turn: year,
        version: req.body?.version,
      });
      return sendSaveResult(res, result);
    } catch (err) {
      console.error('save house-of-niccolo state error', err);
      return res.status(500).json({ message: 'Server error' });
    }
  }

  if (req.method === 'DELETE') {
    try {
      await db.query('DELETE FROM games WHERE id = $1 AND owner_id = $2 AND game = $3', [id, user.userId, GAME_KIND]);
      return res.json({ success: true });
    } catch (err) {
      console.error('delete house-of-niccolo game error', err);
      return res.status(500).json({ message: 'Server error' });
    }
  }

  return res.status(405).end();
}
