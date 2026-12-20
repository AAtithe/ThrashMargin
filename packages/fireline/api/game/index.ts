import type { VercelRequest, VercelResponse } from '@vercel/node';
import { v4 as uuid } from 'uuid';
import { getDb } from '../_lib/db';
import { requireUser } from '../_lib/auth';
import { handleCors } from '../_lib/cors';
import { queryParam } from '../_lib/query';
import { cleanName, createGame, isGameId, saveState, sendGameLimit, sendSaveResult } from '../_lib/saves';
import { createInitialState, normaliseSetup } from '../../src/sim/state';
import { packState } from '../../src/sim/pack';
import { DEFAULT_SETUP, MAP_TYPES } from '../../src/sim/rules';
import { normaliseHabits } from '../../src/sim/habits';
import { campaignSaveStatus, campaignSaveTurn, isCampaignSave, migrateCampaignSave, newCampaignSave } from '../../src/campaign/save';
import { isPlanetSave, migratePlanetSave, newPlanetSave, PLANET_SAVE_MAX_BYTES, planetSaveStatus, planetSaveTurn, readPreset } from '../../src/planet/save';
import { LENGTH_PRESETS } from '../../src/planet/rules';
import { DAILY_DIFFICULTY, dailyDay, dailyName, dailySeed, dailySetup, isDailyBattle, isDay } from '../../src/sim/daily';
import { survivalScore } from '../../src/sim/survival';
import type { GameState } from '../../src/sim/types';

/**
 * Fireline's saves, in the shared `games` table, discriminated by `game = 'fireline'` so no other
 * game's queries see these rows. Served at /api/play/fireline through api/play/[kind].ts, which
 * checks sign-in and game access before this runs; this handler checks sign-in again itself.
 *
 * The client is authoritative (single player against the computer, the same trust model as every
 * game here): it saves the whole battle state every few seconds of play.
 */
const GAME_KIND = 'fireline';
const DIFFICULTIES = ['easy', 'normal', 'hard'] as const;
// Round 9 (fireline-round9-air.md 3.4): Brutal is a skirmish and Grand War difficulty, never War for the Planet's.
const SKIRMISH_DIFFICULTIES = [...DIFFICULTIES, 'brutal'] as const;

function readDifficulty(raw: unknown): (typeof DIFFICULTIES)[number] | undefined {
  return typeof raw === 'string' && (DIFFICULTIES as readonly string[]).includes(raw) ? (raw as (typeof DIFFICULTIES)[number]) : undefined;
}
function readSkirmishDifficulty(raw: unknown): (typeof SKIRMISH_DIFFICULTIES)[number] | undefined {
  return typeof raw === 'string' && (SKIRMISH_DIFFICULTIES as readonly string[]).includes(raw) ? (raw as (typeof SKIRMISH_DIFFICULTIES)[number]) : undefined;
}

/** Saves report minutes of battle in the `turn` column, which the lobby shows. */
const minutes = (state: { tick?: unknown }) => (typeof state.tick === 'number' ? Math.floor(state.tick / 600) : 0);

/**
 * A finished battle names its winner by side (0 to 3). Side 0 is the player, and `winner` is 0
 * whenever the player's team won (see GameState.winner), so any other side means a defeat.
 */
const statusOf = (state: { winner?: unknown }) =>
  state.winner === 0 ? 'victory' : state.winner === 1 || state.winner === 2 || state.winner === 3 ? 'defeated' : 'active';

/**
 * A campaign is one row holding the whole career (`kind: 'campaign'`). Its `turn` is missions won and
 * its status is 'victory' once the last mission is won, 'active' until then: a lost mission can be
 * retried, so a campaign is never 'defeated'.
 *
 * A planet war is one row too (`kind: 'planet'`): its `turn` is the strategic turn and its status
 * follows the war's result (fireline-planet-design.md, section 15.2).
 */
function rowFields(state: object): { status: string; turn: number } {
  if (isCampaignSave(state)) {
    const c = migrateCampaignSave(state);
    return c ? { status: campaignSaveStatus(c), turn: campaignSaveTurn(c) } : { status: 'active', turn: 0 };
  }
  if (isPlanetSave(state)) {
    const p = migratePlanetSave(state);
    return p ? { status: planetSaveStatus(p), turn: planetSaveTurn(p) } : { status: 'active', turn: 0 };
  }
  return { status: statusOf(state), turn: minutes(state) };
}

/**
 * A finished daily attempt (isDailyBattle, ended with the base fallen) goes on the day's table: the
 * account's best only. The score is worked out here from the saved state, never read from the request.
 * Never fails the save it follows: a table that cannot be written is logged and left.
 */
async function recordDaily(db: ReturnType<typeof getDb>, userId: string, gameId: string, s: GameState): Promise<void> {
  try {
    if (!s || typeof s !== 'object' || typeof s.daily !== 'string' || s.winner === null || s.winner === undefined) return;
    if (!isDailyBattle(s, s.daily) || !s.survival || s.survival.endedAt === undefined) return;
    const score = survivalScore(s);
    const held = Math.max(0, Math.floor(s.survival.held));
    const ticks = Math.max(0, Math.floor(s.survival.endedAt));
    if (!Number.isFinite(score) || score < 0 || score > 10_000_000) return;
    await db.query(
      `INSERT INTO fireline_daily (user_id, day, score, held, ticks, game_id) VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (user_id, day) DO UPDATE SET score = EXCLUDED.score, held = EXCLUDED.held, ticks = EXCLUDED.ticks,
         game_id = EXCLUDED.game_id, updated_at = NOW()
       WHERE EXCLUDED.score > fireline_daily.score`,
      [userId, s.daily, score, held, ticks, gameId],
    );
  } catch (err) {
    console.error('fireline daily record error', err);
  }
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (handleCors(req, res)) return;

  const user = await requireUser(req, res);
  if (!user) return;

  const db = getDb();
  // Read from req.url, never req.query: Vercel builds req.query with url.parse (DEP0169). See _lib/query.ts.
  const id = queryParam(req, 'id');
  if (id !== undefined && !isGameId(id)) return res.status(404).json({ message: 'Game not found' });

  if (id === undefined) {
    // The daily challenge (src/sim/daily.ts): today's results, or another day's (?daily=YYYY-MM-DD).
    const dailyQ = queryParam(req, 'daily');
    if (req.method === 'GET' && dailyQ !== undefined) {
      const day = dailyQ === '' || dailyQ === 'today' ? dailyDay(Date.now()) : dailyQ;
      if (!isDay(day)) return res.status(400).json({ message: 'Not a day' });
      try {
        const { rows } = await db.query(
          `SELECT d.user_id, u.username, d.score, d.held, d.ticks FROM fireline_daily d JOIN users u ON u.id = d.user_id
           WHERE d.day = $1 ORDER BY d.score DESC, d.updated_at ASC LIMIT 20`,
          [day],
        );
        const { rows: mine } = await db.query('SELECT score, held, ticks FROM fireline_daily WHERE day = $1 AND user_id = $2', [day, user.userId]);
        const { rows: count } = await db.query('SELECT COUNT(*)::int AS n FROM fireline_daily WHERE day = $1', [day]);
        return res.json({
          day,
          map: dailySetup(day).map,
          entries: count[0].n,
          top: rows.map(r => ({ username: r.username, score: r.score, held: r.held, ticks: r.ticks, you: r.user_id === user.userId })),
          mine: mine[0] ? { score: mine[0].score, held: mine[0].held, ticks: mine[0].ticks } : null,
        });
      } catch (err) {
        console.error('fireline daily results error', err);
        return res.status(500).json({ message: 'Server error' });
      }
    }

    // A new attempt at today's challenge: the day's seed, setup and difficulty, whatever the body says.
    if (req.method === 'POST' && req.body?.mode === 'daily') {
      const day = dailyDay(Date.now());
      const newId = uuid();
      const state = createInitialState(newId, dailyName(day), {
        seed: dailySeed(day),
        difficulty: DAILY_DIFFICULTY,
        createdAt: Date.now(),
        setup: dailySetup(day),
        record: true,
      });
      state.daily = day;
      try {
        const created = await createGame(db, {
          id: newId, ownerId: user.userId, game: GAME_KIND, status: 'active', turn: 0, state, config: {},
        });
        if (!created) return sendGameLimit(res);
        return res.status(201).json({ gameId: newId, state, version: 0 });
      } catch (err) {
        console.error('create fireline daily error', err);
        return res.status(500).json({ message: 'Server error' });
      }
    }

    if (req.method === 'POST' && req.body?.mode === 'campaign') {
      const name = cleanName(req.body?.name, 'Campaign');
      const commander = cleanName(req.body?.commander, 'Commander');
      const newId = uuid();
      const state = newCampaignSave(newId, name, commander, Date.now());
      try {
        const created = await createGame(db, {
          id: newId, ownerId: user.userId, game: GAME_KIND, status: 'active', turn: 0, state, config: {},
        });
        if (!created) return sendGameLimit(res);
        return res.status(201).json({ gameId: newId, state, version: 0 });
      } catch (err) {
        console.error('create fireline campaign error', err);
        return res.status(500).json({ message: 'Server error' });
      }
    }

    if (req.method === 'POST' && req.body?.mode === 'planet') {
      // Every field is untrusted: newPlanetState normalises the options against the preset itself.
      const newId = uuid();
      const name = cleanName(req.body?.name, 'War');
      const commander = cleanName(req.body?.commander, 'Commander');
      const seed = typeof req.body?.seed === 'string' ? req.body.seed.slice(0, 64) : '';
      const preset = readPreset(req.body?.preset);
      const state = newPlanetSave(newId, name, {
        seedText: seed.trim() ? seed : newId,
        preset,
        options: req.body?.options,
        difficulty: readDifficulty(req.body?.difficulty) ?? 'normal',
        commander,
        createdAt: Date.now(),
      });
      try {
        const created = await createGame(db, {
          id: newId, ownerId: user.userId, game: GAME_KIND, status: 'active', turn: 1, state, config: {},
        });
        if (!created) return sendGameLimit(res);
        return res.status(201).json({ gameId: newId, state, version: 0 });
      } catch (err) {
        console.error('create fireline planet error', err);
        return res.status(500).json({ message: 'Server error' });
      }
    }

    // A save point: a copy of one of the caller's own skirmish battles under a new id and name, made
    // mid-battle from the Save and load panel. The client then saves its live state into the copy
    // with an ordinary PUT, so every size and shape check still runs there. A campaign or a war is
    // one row holding a whole career, not a battle, and is not copied.
    if (req.method === 'POST' && req.body?.mode === 'copy') {
      const from = req.body?.from;
      if (typeof from !== 'string' || !isGameId(from)) return res.status(404).json({ message: 'Game not found' });
      try {
        const { rows } = await db.query('SELECT state, status, turn FROM games WHERE id = $1 AND owner_id = $2 AND game = $3', [
          from,
          user.userId,
          GAME_KIND,
        ]);
        const src = rows[0];
        if (!src) return res.status(404).json({ message: 'Game not found' });
        const srcState = src.state;
        if (!srcState || typeof srcState !== 'object' || isCampaignSave(srcState) || isPlanetSave(srcState)) {
          return res.status(400).json({ message: 'Only a skirmish battle can be copied.' });
        }
        const newId = uuid();
        const name = cleanName(req.body?.name, `${typeof srcState.name === 'string' ? srcState.name : 'Battle'} (copy)`);
        const state = { ...srcState, id: newId, name };
        const created = await createGame(db, {
          id: newId, ownerId: user.userId, game: GAME_KIND, status: src.status, turn: Number(src.turn) || 0, state, config: {},
        });
        if (!created) return sendGameLimit(res);
        return res.status(201).json({ gameId: newId, version: 0 });
      } catch (err) {
        console.error('copy fireline game error', err);
        return res.status(500).json({ message: 'Server error' });
      }
    }

    if (req.method === 'POST') {
      const name = cleanName(req.body?.name, 'Battle');
      const seed = typeof req.body?.seed === 'string' ? req.body.seed.slice(0, 64) : undefined;
      const newId = uuid();
      // A skirmish setup from the lobby (map type, tech, credits, ore). Untrusted: normaliseSetup keeps
      // only known values and clamps credits. No setup (an older client) gives the original game.
      const rawSetup = req.body?.setup;
      const setup =
        rawSetup && typeof rawSetup === 'object' && !Array.isArray(rawSetup) ? normaliseSetup(rawSetup, DEFAULT_SETUP) : undefined;
      const state = createInitialState(newId, name, {
        seed,
        difficulty: readSkirmishDifficulty(req.body?.difficulty),
        createdAt: Date.now(),
        setup,
        // Battle replays (replay.ts): a skirmish keeps its orders, so it can be watched again.
        record: true,
      });
      try {
        // A vast battle is stored with its per-tile fields packed, as the client saves it (pack.ts).
        const packed = packState(state);
        const created = await createGame(db, {
          id: newId, ownerId: user.userId, game: GAME_KIND, status: 'active', turn: 0, state: packed, config: {},
        });
        if (!created) return sendGameLimit(res);
        return res.status(201).json({ gameId: newId, state: packed, version: 0 });
      } catch (err) {
        console.error('create fireline game error', err);
        return res.status(500).json({ message: 'Server error' });
      }
    }

    if (req.method === 'GET') {
      try {
        const { rows } = await db.query(
          `SELECT id, status, turn, state->>'name' AS name, state->>'kind' AS kind, state->>'mapType' AS map_type,
                  CASE WHEN jsonb_typeof(state->'players') = 'array' THEN jsonb_array_length(state->'players') END AS sides,
                  state->'setup'->>'mode' AS mode, state->'setup'->>'size' AS size,
                  state->'planet'->'options'->>'preset' AS preset, state->'habits' AS habits,
                  EXTRACT(EPOCH FROM updated_at) * 1000 AS saved_at
           FROM games WHERE owner_id = $1 AND game = $2 ORDER BY updated_at DESC LIMIT 50`,
          [user.userId, GAME_KIND],
        );
        const saves = rows.map(r => ({
          id: r.id,
          name: r.name ?? 'Battle',
          turn: Number(r.turn) || 0,
          status: r.status,
          savedAt: Math.round(parseFloat(r.saved_at)),
          ...(r.kind === 'campaign' ? { kind: 'campaign' as const } : {}),
          ...(r.kind === 'planet'
            ? { kind: 'planet' as const, ...((LENGTH_PRESETS as string[]).includes(r.preset) ? { preset: r.preset } : {}) }
            : {}),
          ...(typeof r.map_type === 'string' && (MAP_TYPES as readonly string[]).includes(r.map_type) ? { mapType: r.map_type } : {}),
          // Battles of three or four sides: how many, and whether they were played as teams.
          ...(Number(r.sides) === 3 || Number(r.sides) === 4 ? { sides: Number(r.sides), mode: r.mode === 'teams' || r.mode === 'alone' ? r.mode : 'ffa' } : {}),
          // Round 5: a battle on a larger map says so.
          ...(r.size === 'large' || r.size === 'huge' || r.size === 'vast' ? { size: r.size } : {}),
          // 2026-12-12: a finished battle's habits, for the commander's memory of this player (habits.ts).
          ...habitsField(r.habits),
        }));
        return res.json({ saves });
      } catch (err) {
        console.error('list fireline games error', err);
        return res.status(500).json({ message: 'Server error' });
      }
    }

    return res.status(405).end();
  }

  if (req.method === 'GET') {
    try {
      const { rows } = await db.query('SELECT state, version FROM games WHERE id = $1 AND owner_id = $2 AND game = $3', [
        id,
        user.userId,
        GAME_KIND,
      ]);
      if (!rows[0]) return res.status(404).json({ message: 'Game not found' });
      return res.json({ state: rows[0].state, version: rows[0].version });
    } catch (err) {
      console.error('get fireline game error', err);
      return res.status(500).json({ message: 'Server error' });
    }
  }

  if (req.method === 'PUT') {
    const { state } = req.body ?? {};
    if (!state || typeof state !== 'object') return res.status(400).json({ message: 'state required' });
    // A war is checked whole before it is stored: a save the game could not open is refused, and one
    // over the war's own budget (half the portal's limit) is refused before the portal's check.
    try {
      if (isPlanetSave(state)) {
        if (!migratePlanetSave(state)) return res.status(400).json({ message: 'Not a valid war save' });
        if (JSON.stringify(state).length > PLANET_SAVE_MAX_BYTES) {
          return res.status(413).json({ message: 'This war is too large to save. Please report it.' });
        }
      }
      const result = await saveState(db, {
        id, ownerId: user.userId, game: GAME_KIND, state, ...rowFields(state),
        version: req.body?.version,
      });
      // The daily challenge: a finished attempt saved goes on the day's table, scored here from the battle.
      if (result.ok) await recordDaily(db, user.userId, id, state as GameState);
      return sendSaveResult(res, result);
    } catch (err) {
      console.error('save fireline state error', err);
      return res.status(500).json({ message: 'Server error' });
    }
  }

  if (req.method === 'DELETE') {
    try {
      await db.query('DELETE FROM games WHERE id = $1 AND owner_id = $2 AND game = $3', [id, user.userId, GAME_KIND]);
      return res.json({ success: true });
    } catch (err) {
      console.error('delete fireline game error', err);
      return res.status(500).json({ message: 'Server error' });
    }
  }

  return res.status(405).end();
}

/** A stored battle's habits, checked, as a field to spread into its list row; nothing when absent or malformed. */
function habitsField(raw: unknown): { habits?: ReturnType<typeof normaliseHabits> } {
  const habits = normaliseHabits(raw);
  return habits ? { habits } : {};
}
