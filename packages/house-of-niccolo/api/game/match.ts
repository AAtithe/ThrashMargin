import { randomBytes } from 'crypto';
import { matchHandler, type MatchSpec } from '../_lib/matchApi';
import { cleanName } from '../_lib/saves';
import { applyHouseOnline, CLOSE_OUT_MS, finishedHouseOnline, idleHouseOnline, newHouseOnline, retireHouseOnline, titleHouseOnline } from '../../src/sim/onlineMatch';
import { stateHash } from '../../src/sim/lockstep';
import { isCurrentShape } from '../../src/sim/state';

/**
 * The House of Niccolò online: two to four people, the player's house and up to three rival houses,
 * played in lockstep in the browsers and carried by the relay at the House's pace (a day a second at
 * normal speed; the slowest pace any player asks for). Served at /api/play/house-of-niccolo?op=... (see
 * _lib/matchApi.ts for the requests).
 *
 * The server never runs the game: it keeps the record (src/sim/onlineMatch.ts), with the seed chosen here,
 * and settles the result from each browser's report. `op=ticket` gives a seat its ticket to the relay.
 */
export const houseMatch: MatchSpec = {
  game: 'house_niccolo',
  relay: true,
  relayPace: 1000,
  // A day between an order and the day it takes effect: three, as Fireline's tenths, would be three seconds.
  relayDelay: 1,
  // The owner's rule: someone away five minutes while the others wait is closed out, their house handed on
  // as if they had left the table (LEAVE_TABLE), so nobody is left waiting.
  relayCloseOut: { afterMs: CLOSE_OUT_MS, action: 'LEAVE_TABLE' },
  // A game runs for hours, longer than the relay keeps an idle room: save points on the portal, checked
  // by the game's own fingerprint, from which a fresh room starts again.
  checkpoints: { hashOf: state => (isCurrentShape(state) ? stateHash(state) : null) },

  prepare(body) {
    const c = (body.config ?? {}) as Record<string, unknown>;
    const players = c.players === undefined ? 2 : c.players;
    if (players !== 2 && players !== 3 && players !== 4) return 'An online game is for two, three or four merchants.';
    return { config: { name: cleanName(c.name, 'Online fortunes'), seed: randomBytes(9).toString('base64url') }, seats: players };
  },

  build(config, seats) {
    const c = config as { name: string; seed: string };
    return newHouseOnline(c.name, c.seed, seats.map(s => s.username ?? `Merchant ${s.seat + 1}`));
  },

  rules: {
    apply: applyHouseOnline,
    finished: finishedHouseOnline,
    retire: retireHouseOnline,
    title: titleHouseOnline,
    idle: idleHouseOnline,
  },
};

export default matchHandler(houseMatch);
