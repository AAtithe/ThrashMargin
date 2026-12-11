import type { VercelRequest, VercelResponse } from '@vercel/node';
import { v4 as uuid } from 'uuid';
import { getDb } from '../_lib/db';
import { requireUser } from '../_lib/auth';
import { handleCors } from '../_lib/cors';
import { queryParam } from '../_lib/query';
import { cleanName, createGame, isGameId, saveState, sendGameLimit, sendSaveResult } from '../_lib/saves';
import { checkSave, createInitialState, sanitizeConfig } from '../../shared/sim';

/**
 * Same `games` table Niccolo and The Tea Race use (same Postgres/Supabase instance, same
 * users/auth), discriminated by the `game` column so no app's list or lookup queries see
 * another's rows.
 */
const GAME_KIND = 'thrash_margin';

/**
 * Served at /api/play/<game> through api/play/[kind].ts, which all five games now share.
 *
 * Originally one Vercel function of its own, covering both `/api/play/race-of-scorpions` (list/create) and `/api/play/race-of-scorpions?id=:id`
 * (load/save/delete) as a single function — the two were separate functions until a 4th
 * game's own pair would have pushed the Hobby-plan function count past its 12-function ceiling.
 * A path-based `[[...id]].ts` catch-all doesn't work here — that's a Next.js routing
 * convention, not something plain Vercel Functions understand, so it silently 404s on every
 * request in production even though it looks fine locally. Query-string `id` on a single
 * plain `index.ts` sidesteps that entirely. `queryParam(req, 'id')` is `undefined` on the collection
 * route and a plain string (or one-element array, if the key is repeated) otherwise.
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
      // sanitizeConfig copies only known keys through a clamp, so the body cannot smuggle in an
      // out-of-range or unknown setting.
      // Inside the try: a throw here used to escape the handler, and Vercel answered with a
      // plain-text 500 the browser reported as a network error.
      try {
        const config = sanitizeConfig(req.body?.config ?? {});
        const name = cleanName(req.body?.name, 'Campaign');
        const rawSeed = Number(req.body?.seed);
        const seed = Number.isFinite(rawSeed) ? rawSeed >>> 0 : Math.floor(Math.random() * 0xffffffff) >>> 0;
        const newId = uuid();
        const state = createInitialState(newId, config, { seed, createdAt: Date.now(), name });
        const created = await createGame(db, {
          id: newId, ownerId: user.userId, game: GAME_KIND,
          status: state.status, turn: state.turn, state, config: state.config,
        });
        if (!created) return sendGameLimit(res);
        return res.status(201).json({ gameId: newId, state, version: 0 });
      } catch (err) {
        console.error('create game error', err);
        return res.status(500).json({ message: 'Server error' });
      }
    }

    if (req.method === 'GET') {
      try {
        const { rows } = await db.query(
          `SELECT id, status, turn,
                  state->>'name' AS name,
                  config->>'diff' AS diff,
                  config->>'mapId' AS map_id,
                  (config->>'campaignScenario')::int AS campaign_scenario,
                  state->'achievements' AS achievements,
                  EXTRACT(EPOCH FROM updated_at) * 1000 AS saved_at
           FROM games WHERE owner_id = $1 AND game = $2 ORDER BY updated_at DESC LIMIT 50`,
          [user.userId, GAME_KIND],
        );
        const saves = rows.map(r => ({
          id: r.id,
          name: r.name ?? 'Campaign',
          turn: Number(r.turn) || 1,
          status: r.status,
          diff: r.diff ?? 'normal',
          ...(r.map_id ? { mapId: r.map_id } : {}),
          savedAt: Math.round(parseFloat(r.saved_at)),
          ...(r.campaign_scenario != null && { campaignScenario: Number(r.campaign_scenario) }),
          ...(Array.isArray(r.achievements) && r.achievements.length && { achievements: r.achievements }),
        }));
        return res.json({ saves });
      } catch (err) {
        console.error('list games error', err);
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
      console.error('get game error', err);
      return res.status(500).json({ message: 'Server error' });
    }
  }

  if (req.method === 'PUT') {
    // Overwrite full state — client batches local actions and syncs once at end-of-turn
    const { state } = req.body ?? {};
    if (!state) return res.status(400).json({ message: 'state required' });
    // Refuse anything the engine could never have produced (shared/sim/validate.ts): another game's
    // save, a malformed field, an impossible setting. A fractional turn used to reach Postgres here
    // and come back as a 500. This is not a replay, so it cannot prove a game was played fairly.
    // The save is checked as itself first; a save for another game id is a 400 only when this game
    // exists, so a save to a missing game stays the 404 every game answers (scripts/api-test.ts).
    const why = checkSave(state, typeof state?.id === 'string' ? state.id : id);
    if (why) return res.status(400).json({ message: `Save refused: ${why}.` });
    try {
      if (state.id !== id) {
        const { rowCount } = await db.query('SELECT 1 FROM games WHERE id = $1 AND owner_id = $2 AND game = $3', [id, user.userId, GAME_KIND]);
        return rowCount
          ? res.status(400).json({ message: 'Save refused: the save belongs to a different game.' })
          : res.status(404).json({ message: 'Game not found' });
      }
      const newStatus = state.status === 'victory' ? 'victory'
        : state.status === 'defeated' ? 'defeated' : 'active';
      const result = await saveState(db, {
        id, ownerId: user.userId, game: GAME_KIND, state, status: newStatus, turn: state.turn,
        version: req.body?.version,
      });
      return sendSaveResult(res, result);
    } catch (err) {
      console.error('save state error', err);
      return res.status(500).json({ message: 'Server error' });
    }
  }

  if (req.method === 'DELETE') {
    try {
      await db.query(
        'DELETE FROM games WHERE id = $1 AND owner_id = $2 AND game = $3',
        [id, user.userId, GAME_KIND],
      );
      return res.json({ success: true });
    } catch (err) {
      console.error('delete game error', err);
      return res.status(500).json({ message: 'Server error' });
    }
  }

  return res.status(405).end();
}
