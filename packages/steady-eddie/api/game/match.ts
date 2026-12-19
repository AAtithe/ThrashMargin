import { randomBytes } from 'crypto';
import { matchHandler, type MatchSpec } from '../_lib/matchApi';
import { cleanName } from '../_lib/saves';
import { createInitialState } from '../../src/sim/state';
import { MAX_HAULIERS, MIN_HAULIERS } from '../../src/sim/rules';
import { applyOnline, finishedOnline, retireOnline, turnOfOnline } from '../../src/sim/online';
import type { GameState, Hazards } from '../../src/sim/types';
import { readDifficulty, readHazards } from './index';

/**
 * Steady Eddie online: two to six accounts, each a haulier, with any computer hauliers the host
 * asked for. Served at /api/play/steady-eddie?op=... (see _lib/matchApi.ts for the requests).
 * A fork of The Tea Race's api/game/match.ts; keep the two in step.
 *
 * The rules are src/sim/online.ts, which the browser runs too: hot seat, with the server deciding
 * whose turn it is and the handover card taken inside the move.
 *
 * A match config holds the lobby's settings, read by the same readers a single-player game's are,
 * plus the seed and the start time, both chosen here so no player picks the dice.
 */
export interface EddieMatchConfig {
  name: string;
  aiCount: number;
  difficulty?: 'gentle' | 'steady' | 'hard';
  hazards?: Hazards;
  seed: string;
  createdAt: number;
}

export const steadyEddieMatch: MatchSpec = {
  game: 'steady_eddie',

  prepare(body) {
    const c = (body.config ?? {}) as Record<string, unknown>;
    const players = Number(c.players);
    if (!Number.isInteger(players) || players < MIN_HAULIERS || players > MAX_HAULIERS) {
      return `Choose between ${MIN_HAULIERS} and ${MAX_HAULIERS} players.`;
    }
    const aiCount = Number.isInteger(c.aiCount) ? Number(c.aiCount) : 0;
    if (aiCount < 0 || players + aiCount > MAX_HAULIERS) return `The yard has room for ${MAX_HAULIERS} hauliers.`;
    const config: EddieMatchConfig = {
      name: cleanName(c.name, 'Online run'),
      aiCount,
      difficulty: readDifficulty(c.difficulty),
      hazards: readHazards(c.hazards),
      seed: randomBytes(9).toString('base64url'),
      createdAt: Date.now(),
    };
    return { config, seats: players };
  },

  build(config, seats, matchId) {
    const c = config as EddieMatchConfig;
    return createInitialState(matchId, c.name, {
      humanNames: seats.map(s => s.username ?? `Haulier ${s.seat + 1}`),
      aiCount: c.aiCount,
      seed: c.seed,
      hazards: c.hazards,
      difficulty: c.difficulty,
      createdAt: c.createdAt,
    });
  },

  rules: {
    apply: (state, seat, action) => applyOnline(state as GameState, seat, action),
    finished: state => finishedOnline(state as GameState),
    turnOf: state => turnOfOnline(state as GameState),
    retire: (state, seat) => retireOnline(state as GameState, seat),
    title: state => (state as GameState).name,
  },
};

export default matchHandler(steadyEddieMatch);
