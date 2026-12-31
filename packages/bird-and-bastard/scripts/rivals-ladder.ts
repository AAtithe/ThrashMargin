/**
 * How matches of Rivals come out (dalegarth-design.md, D11). Not in check: a match of fourteen years takes a few seconds.
 *   npx tsx scripts/rivals-ladder.ts sound|card|seller|dumper|trader|careless|seats [--n 150] [--years 14] [--at gentle,fair,hard] [--from 0] [--v]
 * sound, careless  one of the scripted people (rivalsplay.ts) against three houses of the computer's. Asked for: sound wins 45 to 65 in 100 at Gentle, about 33 at Fair and
 *                  about 20 at Hard, in that order.
 * card             the Next card followed and nothing else. Asked for: 35 in 100 at the least at Gentle, and last no oftener than one time in four anywhere.
 * seller, dumper, trader   the sound script, who also makes what he can of the computer's houses by bargains. Asked for: at most 5 in 100 more than sound.
 * seats            four houses of the computer's, all alike. Asked for: 18 to 32 in 100 to each, whichever seat.
 */
import '../src/sim/allwings';
import { homesIn } from '../src/sim/growth';
import { advanceMatch, landOfEach, ranking, valleyWorth } from '../src/sim/rivals';
import { MATCH_HOUSES, dales } from '../src/sim/realm';
import { PRESETS } from '../src/sim/rules';
import { createInitialState } from '../src/sim/state';
import { playMatch, type Folk } from './rivalsplay';
import type { GameState } from '../src/sim/types';

const args = process.argv.slice(2);
const opt = (k: string, d: string) => (args.includes(`--${k}`) ? args[args.indexOf(`--${k}`) + 1] : d);
const what = args[0] as Folk | 'seats';
const [n, years, from] = [Number(opt('n', '150')), Number(opt('years', '14')), Number(opt('from', '0'))];
const t0 = Date.now();
for (const difficulty of opt('at', 'gentle,fair,hard').split(',')) {
  const won = [0, 0, 0, 0];
  const why: Record<string, number> = {};
  const land = [0, 0, 0, 0]; const homes = [0, 0, 0, 0]; const manors = [0, 0, 0, 0]; const told: Record<string, number> = {};
  let shared = 0; let dead = 0; let last = 0;
  for (let i = from; i < from + n; i++) {
    let s: GameState = createInitialState('id', 'Match', { seed: `ladder${i}`, createdAt: 1, setup: { ...PRESETS.rivals.setup, rivals: years, difficulty }, ...(what === 'seats' ? { people: [] } : {}) });
    const count = (x: GameState) => { for (const q of x.rivals!.told) if (q.tick > at) { const k = /bargain/.test(q.text) ? (/truce/.test(q.text) ? 'truces' : /loads/.test(q.text) ? 'goods' : 'land') : /court finds for/.test(q.text) ? 'suits won' : /court finds/.test(q.text) ? 'suits lost' : /feud between/.test(q.text) ? 'feuds' : /no more/.test(q.text) ? 'gone' : 'other'; told[k] = (told[k] ?? 0) + 1; } at = x.tick; };
    let at = 0;
    if (what === 'seats') while (!s.rivals!.over) { s = advanceMatch(s, 600); count(s); } else s = playMatch(s, what, Infinity, x => { if (x.tick % 600 === 0 || x.status !== 'active') count(x); });
    const e = s.rivals!.over!;
    if (e.winner < 0) shared++; else won[e.winner]++;
    if (ranking(s)[3].house === 0) last++;
    why[e.why] = (why[e.why] ?? 0) + 1;
    const l = landOfEach(s);
    dales(s).forEach((d, k) => { land[k] += (l[k] * 100) / valleyWorth(s); homes[k] += homesIn(d); manors[k] += d.holds!.length; if (s.rivals!.seats[k].failed) dead++; });
    if (args.includes('--v')) console.log(`${i} ${e.why} ${e.winner} land ${l} homes ${dales(s).map(homesIn)}`);
  }
  const each = (l: number[], f = 0) => l.map((x, k) => `${MATCH_HOUSES[k].name.slice(0, 4)} ${(x / n).toFixed(f)}`).join(', ');
  console.log(`${what} ${difficulty} ${years}y n${n}: won in 100 ${won.map((x, k) => `${MATCH_HOUSES[k].name.slice(0, 4)} ${Math.round((x * 100) / n)}`).join(', ')}, shared ${shared}, Stan last ${Math.round((last * 100) / n)}; ${JSON.stringify(why)}; share of valley ${each(land)}; homes ${each(homes)}; manors ${each(manors, 1)}; gone ${dead}; ${JSON.stringify(told)}; ${Math.round((Date.now() - t0) / 1000)}s`);
}
