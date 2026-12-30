/**
 * Makes the saves the screens of Rivals are looked at with, by real play and real orders only:
 *   npx tsx scripts/look/make-match.ts
 * match_new, match_mid (offers both ways, a truce, a feud), match_end and match_lost: scripts/look/<name>.json.gz, packed as a game saves itself.
 */
import '../../src/sim/allwings';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { packState } from '../../src/sim/pack';
import { createInitialState } from '../../src/sim/state';
import { processAction, refusal } from '../../src/sim/orders';
import { borders } from '../../src/sim/realm';
import { manorsOf } from '../../src/sim/land';
import { PRESETS, YEAR } from '../../src/sim/rules';
import { growTurn } from '../../src/sim/plan';
import { SKILL, playForLand } from '../../src/sim/rivalsmind';
import { bare } from '../../src/sim/rivalsswap';
import { bargainSays, endsAt, feudOf, howItEnded, noTerms, orderAs, priceOf, refusalFor, ranking, truceOf, whatDecides } from '../../src/sim/online';
import type { Difficulty, GameAction, GameState } from '../../src/sim/types';

const begin = (seed: string, difficulty: Difficulty, rivals: 8 | 14 | 20): GameState => createInitialState('match', 'Austhwaite', { seed, setup: { ...PRESETS.rivals.setup, rivals, difficulty }, createdAt: 1 });
const play = (from: GameState, ticks: number, stop: (s: GameState) => boolean = () => false): GameState => {
  let s = from;
  const memo = {};
  for (const end = s.tick + ticks; s.tick < end && !s.rivals!.over && !stop(s);) {
    if (s.tick % 100 === 0 && s.status === 'active') {
      const grown = growTurn(bare(s), memo, 100);
      s = playForLand({ ...grown, setup: s.setup, realm: s.realm, war: s.war, rivals: s.rivals }, memo, SKILL.fair);
    }
    s = processAction(s, { type: 'ADVANCE', ticks: 50 - (s.tick % 50) });
  }
  return s;
};
const give = (s: GameState, a: GameAction): GameState => { const no = refusal(s, a); if (no) throw new Error(`${a.type}: ${no}`); return processAction(s, a); };
const keep = (name: string, s: GameState) => {
  writeFileSync(path.join(__dirname, `${name}.json.gz`), gzipSync(JSON.stringify(packState(s)), { level: 9 }));
  console.log(name, JSON.stringify(packState(s)).length, `tick ${s.tick}`, ranking(s).map(r => `${r.name} ${r.land}/${r.households}`).join(', '), '|', s.rivals!.over ? howItEnded(s) : whatDecides(s));
};

const first = begin('match', 'fair', 8);
keep('match_new', first);
/** Nobody out on the road or at anybody's door: the bargains are looked at in peace. */
const quiet = (x: GameState): boolean => !x.war!.bands.length && !x.war!.fights.length;
// Late enough for a feud, and with silver to bargain with.
let s = play(first, 6 * YEAR, x => x.tick > 2.5 * YEAR && x.silver > 500 && (x.tick > 3.5 * YEAR || [1, 2, 3].some(h => feudOf(x, 0, h))) && quiet(x));
// A truce sworn with one of them, an offer of theirs to be answered, and one of yours to be thought about.
const l = manorsOf(s);
for (const h of [1, 2, 3]) {
  const terms = { ...noTerms(), truce: 3, gives: { ...noTerms().gives, silver: Math.min(480, s.silver - 240) } };
  if (truceOf(s, 0, h) || feudOf(s, 0, h) || !priceOf(s, h, terms)?.takes || refusal(s, { type: 'OFFER', house: h, terms }) !== null) continue;
  s = play(give(s, { type: 'OFFER', house: h, terms }), 200);
  if (!quiet(s)) s = play(s, YEAR, quiet);
  break;
}
const theirs = l.manors.find(x => s.realm!.owner[x.id] > 0 && x.seat < 0 && borders(l, s.holds!, x.id));
for (const from of [1, 2, 3]) {
  const mine = l.manors.find(x => s.realm!.owner[x.id] === 0 && x.seat < 0 && borders(l, s.realm!.houses[from - 1].dale.holds!, x.id));
  const some = Math.floor(Math.min(240, s.realm!.houses[from - 1].dale.silver) / 12) * 12;
  const t = noTerms();
  if (mine) { t.asks.manor = mine.id; t.gives.silver = some; } else t.truce = 2;
  const no = refusalFor(s, from, { type: 'OFFER', house: 0, terms: t });
  const n = orderAs(s, from, { type: 'OFFER', house: from, terms: t });
  if (n !== s) { s = n; console.log('offered by', from, bargainSays(s, t)); if (s.rivals!.bargains.filter(b => b.to === 0).length > 1) break; } else console.log('not offered by', from, no);
}
if (theirs) { const t = noTerms(); t.asks.manor = theirs.id; t.gives.silver = Math.min(s.silver, 480); const h = s.realm!.owner[theirs.id]; console.log('price', priceOf(s, h, t)); if (refusal(s, { type: 'OFFER', house: h, terms: t }) === null) s = give(s, { type: 'OFFER', house: h, terms: t }); }
keep('match_mid', s);
console.log('feuds', [1, 2, 3].map(h => feudOf(s, 0, h)?.heat ?? 0), 'truces', [1, 2, 3].map(h => truceOf(s, 0, h)), 'offers', s.rivals!.bargains.length, 'told', s.rivals!.told.map(x => x.text));
keep('match_end', play(s, endsAt(8)));
