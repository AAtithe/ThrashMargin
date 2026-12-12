import { randomBytes } from 'crypto';
import { matchHandler, type MatchSpec } from '../_lib/matchApi';
import { cleanName } from '../_lib/saves';
import { createInitialState } from '../../src/sim/state';
import { MAX_CAPTAINS, MIN_CAPTAINS } from '../../src/sim/rules';
import { applyOnline, finishedOnline, retireOnline, turnOfOnline } from '../../src/sim/online';
import type { GameState, Hazards } from '../../src/sim/types';
import { readDifficulty, readHazards, readRules } from './index';

/**
 * The Tea Race online: two to six accounts, each a captain, with any computer captains the host
 * asked for. Served at /api/play/tea-race?op=... (see _lib/matchApi.ts for the requests).
 *
 * The rules are src/sim/online.ts, which the browser runs too: hot seat, with the server deciding
 * whose turn it is and the handover card taken inside the move.
 *
 * A match config holds the lobby's settings, read by the same readers a single-player game's are,
 * plus the seed and the start time, both chosen here so no player picks the wind.
 */
export interface TeaMatchConfig {
  name: string;
  aiCount: number;
  rules?: 'classic' | 'voyage';
  difficulty?: 'gentle' | 'steady' | 'hard';
  hazards?: Hazards;
  seed: string;
  createdAt: number;
}

export const teaRaceMatch: MatchSpec = {
  game: 'tea_race',

  prepare(body) {
    const c = (body.config ?? {}) as Record<string, unknown>;
    const players = Number(c.players);
    if (!Number.isInteger(players) || players < MIN_CAPTAINS || players > MAX_CAPTAINS) {
      return `Choose between ${MIN_CAPTAINS} and ${MAX_CAPTAINS} players.`;
    }
    const aiCount = Number.isInteger(c.aiCount) ? Number(c.aiCount) : 0;
    if (aiCount < 0 || players + aiCount > MAX_CAPTAINS) return `The table seats ${MAX_CAPTAINS} captains.`;
    const config: TeaMatchConfig = {
      name: cleanName(c.name, 'Online voyage'),
      aiCount,
      rules: readRules(c.rules),
      difficulty: readDifficulty(c.difficulty),
      hazards: readHazards(c.hazards),
      seed: randomBytes(9).toString('base64url'),
      createdAt: Date.now(),
    };
    return { config, seats: players };
  },

  build(config, seats, matchId) {
    const c = config as TeaMatchConfig;
    return createInitialState(matchId, c.name, {
      humanNames: seats.map(s => s.username ?? `Captain ${s.seat + 1}`),
      aiCount: c.aiCount,
      seed: c.seed,
      rules: c.rules,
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

export default matchHandler(teaRaceMatch);
