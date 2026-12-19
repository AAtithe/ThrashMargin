import { randomInt } from 'crypto';
import { matchHandler, type MatchSpec } from '../_lib/matchApi';
import { cleanName } from '../_lib/saves';
import {
  MAX_HOUSES, MIN_HOUSES, applyBanco, createBancoMatch, finishedBanco, retireBanco, turnOfBanco, viewBanco,
  type BancoMatch,
} from '../../src/sim/online';
import type { FreeplayGoal, RivalCount } from '../../src/sim/freeplay';

/**
 * Banco di Niccolò online: two to four accounts, each running a house in one free-play world, with
 * the computer rivals and the goal the host chose. Served at /api/play/niccolo?op=... (see
 * _lib/matchApi.ts for the requests).
 *
 * The rules are src/sim/online.ts, which the browser runs too: every house gives its week's orders
 * and ends its week; the week turns for everyone once the last house is in. The match waits on every
 * house still to send (a round, in the platform's terms), and each seat reads only its own house and
 * what free play shows of the others.
 *
 * What a match config holds: the lobby's settings, and the world's seed, chosen here so no player
 * picks the dice.
 */
export interface BancoMatchConfig {
  name: string;
  rivals: RivalCount;
  goal: FreeplayGoal;
  seed: number;
}

const GOALS: FreeplayGoal[] = ['target', 'by_year', 'survivor'];

export const bancoMatch: MatchSpec = {
  game: 'niccolo',

  prepare(body) {
    const c = (body.config ?? {}) as Record<string, unknown>;
    const players = Number(c.players);
    if (!Number.isInteger(players) || players < MIN_HOUSES || players > MAX_HOUSES) {
      return `Choose between ${MIN_HOUSES} and ${MAX_HOUSES} houses.`;
    }
    const rawRivals = Number(c.rivals);
    const config: BancoMatchConfig = {
      name: cleanName(c.name, 'Online season'),
      rivals: (Number.isInteger(rawRivals) && rawRivals >= 0 && rawRivals <= 3 ? rawRivals : 2) as RivalCount,
      goal: GOALS.includes(c.goal as FreeplayGoal) ? (c.goal as FreeplayGoal) : 'target',
      seed: randomInt(1, 2 ** 31 - 1),
    };
    return { config, seats: players };
  },

  build(config, seats, matchId) {
    const c = config as BancoMatchConfig;
    return createBancoMatch({
      id: matchId,
      name: c.name,
      seed: c.seed,
      names: seats.map(s => s.username ?? `House ${s.seat + 1}`),
      rivals: c.rivals,
      goal: c.goal,
    });
  },

  rules: {
    apply: (state, seat, action) => applyBanco(state as BancoMatch, seat, action),
    finished: state => finishedBanco(state as BancoMatch),
    view: (state, seat) => viewBanco(state as BancoMatch, seat),
    turnOf: state => turnOfBanco(state as BancoMatch),
    retire: (state, seat) => retireBanco(state as BancoMatch, seat),
    title: state => (state as BancoMatch).name,
  },
};

export default matchHandler(bancoMatch);
