import { randomBytes } from 'crypto';
// Every wing of the rules is at hand here, before anything asks for one (src/sim/wings.ts).
import '../../src/sim/allwings';
import { matchHandler, type MatchSpec } from '../_lib/matchApi';
import { cleanName } from '../_lib/saves';
import {
  applyBirdOnline, awaitedBirdOnline, CLOSE_OUT_MS, finishedBirdOnline, idleBirdOnline, lapseBirdOnline, matchSettings, newBirdOnline, retireBirdOnline, SEATS_LEAST, SEATS_MOST, titleBirdOnline, type BirdOnline,
} from '../../src/sim/onlineMatch';
import { openSavePoint, savePointHash } from '../../src/sim/lockstep';

/**
 * Rivals online (dalegarth-design.md, D11): two to four people at one table, a house to each, and the computer in the houses nobody took. It is played in
 * lockstep in the browsers and carried by the relay, ten ticks a second at Normal. Served at /api/play/bird-and-bastard?op=... (_lib/matchApi.ts has
 * the requests), behind the sign-in and game access checks of api/play/[kind].ts.
 *
 * The server never runs the match. It keeps the record (src/sim/onlineMatch.ts) with the seed chosen here, gives each seat its ticket to the relay, keeps
 * the save point every seat agrees on after reckoning its fingerprint itself, and settles the result from what each browser reports.
 */
export const birdMatch: MatchSpec = {
  game: 'bird_bastard',
  relay: true,
  // The owner's rule for every real-time table: away five minutes while the others wait, and the relay gives the leaving order for him.
  relayCloseOut: { afterMs: CLOSE_OUT_MS, action: 'LEAVE_TABLE' },
  checkpoints: { hashOf: savePointHash, plain: openSavePoint },

  prepare(body) {
    const c = (body.config && typeof body.config === 'object' ? body.config : {}) as Record<string, unknown>;
    const seats = c.players === undefined ? SEATS_LEAST : c.players;
    if (!Number.isInteger(seats) || (seats as number) < SEATS_LEAST || (seats as number) > SEATS_MOST) return 'A match is for two, three or four people.';
    const settings = matchSettings(c);
    if (!settings) return 'Those are not settings a match can have.';
    return { config: { name: cleanName(c.name, 'Rivals'), seed: randomBytes(9).toString('base64url'), ...settings }, seats: seats as number };
  },

  build(config, seats) {
    const c = config as Pick<BirdOnline, 'name' | 'seed' | 'years' | 'difficulty'>;
    return newBirdOnline(c.name, c.seed, seats.map(s => s.username ?? `Player ${s.seat + 1}`), { years: c.years, difficulty: c.difficulty });
  },

  rules: { apply: applyBirdOnline, finished: finishedBirdOnline, retire: retireBirdOnline, title: titleBirdOnline, idle: idleBirdOnline, lapse: lapseBirdOnline, awaited: awaitedBirdOnline },
};

export default matchHandler(birdMatch);
