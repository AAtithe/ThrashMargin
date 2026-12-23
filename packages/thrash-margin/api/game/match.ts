import { randomInt } from 'crypto';
import { matchHandler, type MatchSpec } from '../_lib/matchApi';
import {
  createInitialState, parseAction, processAction, retireTm, sanitizeConfig, turnOfTm,
  type GameConfig, type GameState,
} from '../../shared/sim';

/**
 * Thrash Margin online: two accounts, each a human faction, against the computer factions the host
 * chose. Served at /api/play/thrash-margin?op=... (see _lib/matchApi.ts for the requests).
 *
 * Built on the game's existing hot seat, which already seats two humans as factions 1 and 2 and
 * plays every computer faction inside END_TURN until the next human's turn. Online, seat 0 is
 * faction 1 and seat 1 is faction 2; the only change is that the server, not a shared screen,
 * decides whose turn it is.
 *
 * What a match config holds: the game's own settings, cleaned by sanitizeConfig exactly as a
 * single-player game's are, plus the dice seed and the start time, both chosen here on the server
 * so neither player picks the dice.
 */
export interface TmMatchConfig {
  game: GameConfig;
  seed: number;
  createdAt: number;
}

/** Seats are fixed: hot seat has exactly two human factions. */
export const TM_SEATS = 2;

/** The faction a seat plays. */
export const factionOfSeat = (seat: number) => seat + 1;


export const tmMatch: MatchSpec = {
  game: 'thrash_margin',

  prepare(body) {
    const game = sanitizeConfig((body.config ?? {}) as Record<string, unknown>);
    if (game.mapId === 'tutorial') return 'The tutorial map is for one player.';
    // Two humans, always. The campaign is single-player.
    game.hotseat = true;
    delete game.campaignScenario;
    delete game.campaignBonusGold;
    delete game.campaignBonusTechs;
    // Off until the server can hide what each seat should not see. The whole state goes to both
    // browsers, so fog would only hide the enemy from players who do not open the developer tools:
    // a promise of secrecy the game could not keep. See multiplayer-scope.md §7, decision 2.
    game.fogOfWar = false;
    const config: TmMatchConfig = { game, seed: randomInt(0x7fffffff), createdAt: Date.now() };
    return { config, seats: TM_SEATS };
  },

  build(config, seats, matchId) {
    const c = config as TmMatchConfig;
    const names = seats.map(s => s.username ?? `Seat ${s.seat + 1}`);
    return createInitialState(matchId, c.game, { seed: c.seed, createdAt: c.createdAt, name: names.join(' v ') });
  },

  rules: {
    apply(state, seat, raw) {
      const s = state as GameState;
      if (s.status !== 'active' || s.activeFaction !== factionOfSeat(seat)) return state;
      const action = parseAction(raw);
      if (!action) return state;
      // processAction returns the same object for an illegal move (explain decides), which
      // matches.ts reads as a refusal.
      return processAction(s, action);
    },
    finished: state => (state as GameState).status !== 'active',
    turnOf: state => turnOfTm(state as GameState),
    retire: (state, seat) => retireTm(state as GameState, seat),
    title: state => (state as GameState).name ?? '',
  },
};

export default matchHandler(tmMatch);
