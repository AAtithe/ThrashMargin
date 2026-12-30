import { randomBytes } from 'crypto';
import { matchHandler, type MatchSpec } from '../_lib/matchApi';
import { cleanName } from '../_lib/saves';
import { applyOnline, cleanChoices, CLOSE_OUT_MS, finishedOnline, idleOnline, newOnline, onlineSetup, retireOnline, titleOnline } from '../../src/sim/online';

/**
 * Fireline online: two to four commanders (one on one, three or four for themselves, or two against two),
 * played in lockstep in the two browsers and carried by the relay
 * (packages/relay). Served at /api/play/fireline?op=... (see _lib/matchApi.ts for the requests).
 *
 * The server never runs the battle. It keeps the match's record (src/sim/online.ts): the setup and the
 * seed, chosen here so neither player picks the map, and how the battle ended, from each browser's
 * report. `op=ticket` gives a seat its ticket to the relay while the match runs.
 */
export const firelineMatch: MatchSpec = {
  game: 'fireline',
  relay: true,
  // The owner's rule: a commander away five minutes while the others wait is closed out (they surrender),
  // so nobody is left waiting.
  relayCloseOut: { afterMs: CLOSE_OUT_MS, action: 'surrender' },

  prepare(body) {
    const c = (body.config ?? {}) as Record<string, unknown>;
    if (c.players !== undefined && c.players !== 2 && c.players !== 3 && c.players !== 4) return 'Online battles are for two, three or four commanders.';
    const choices = cleanChoices(c);
    const config = {
      name: cleanName(c.name, 'Online battle'),
      seed: randomBytes(9).toString('base64url'),
      choices,
    };
    return { config, seats: choices.players };
  },

  build(config, seats) {
    const c = config as { name: string; seed: string; choices: ReturnType<typeof cleanChoices> };
    return newOnline(c.name, c.seed, onlineSetup(c.choices), seats.map(s => s.username ?? `Commander ${s.seat + 1}`));
  },

  rules: {
    apply: applyOnline,
    finished: finishedOnline,
    retire: retireOnline,
    title: titleOnline,
    idle: idleOnline,
  },
};

export default matchHandler(firelineMatch);
