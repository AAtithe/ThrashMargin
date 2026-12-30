/**
 * Four houses on one valley: `npx tsx scripts/realm.ts [seed] [years] [difficulty]` plays your house by the planner and by
 * a plain policy for land, beside the three neighbours, and prints each few years.
 */
import '../src/sim/allwings';
import { writeFileSync } from 'node:fs';
import { homesIn, tierName } from '../src/sim/growth';
import { manorsOf } from '../src/sim/land';
import { borders, dales, landRefusal, oddsOf } from '../src/sim/realm';
import { growTurn } from '../src/sim/plan';
import { processAction, refusal } from '../src/sim/orders';
import { money } from '../src/sim/money';
import { packState } from '../src/sim/pack';
import { createInitialState } from '../src/sim/state';
import { PRESETS, YEAR } from '../src/sim/rules';
import type { GameAction, GameState, Memo } from '../src/sim/types';

/** What your steward does about land: whatever he can afford, by every way there is. */
export function landTurn(s: GameState, /** Whether he courts his neighbours with silver, and pays rent for land of theirs. */ courting = true, /** What he keeps in the box. */ keep = 240): GameState {
  if (!s.realm || s.status !== 'active') return s;
  const order = (a: GameAction) => { if (refusal(s, a) !== null) return false; s = processAction(s, a); return true; };
  const l = manorsOf(s);
  const mine = s.holds!;
  const near = l.manors.filter(x => !mine.includes(x.id) && borders(l, mine, x.id));
  for (const x of s.realm.suits) if (s.silver > 1500 && !x.counsel) order({ type: 'COUNSEL', manor: x.manor, on: true });
  // Land follows people: a dale that is not full wants no more.
  const full = homesIn(s) > mine.length * 5;
  if (full) for (const x of near.slice().sort((p, q) => q.worth - p.worth || p.id - q.id)) {
    if (s.silver < keep) break;
    if (order({ type: 'WALL', manor: x.id }) || order({ type: 'BUY', manor: x.id })) return s;
    // Rent comes round every year: no more of it than the box can bear.
    if (courting && s.realm!.leases.length < 3 && s.silver > 700 && order({ type: 'LEASE', manor: x.id })) return s;
  }
  for (const [k, h] of s.realm.houses.entries()) {
    if (order({ type: 'MARRY', house: k + 1 })) return s;
    if (courting && !h.failed && h.favour < 62 && s.silver > 1400) for (let i = 0; i < 2; i++) order({ type: 'GIFT', house: k + 1, good: null, n: 600 });
  }
  if (courting && s.realm.standing < 72 && s.silver > 3000) order({ type: 'GIFT', house: -1, good: null, n: 2400 });
  if (full && s.silver > 2400) for (const x of near) if (landRefusal(s, { type: 'SUE', manor: x.id }) === null && oddsOf(s, { manor: x.id, by: 0, against: s.realm.owner[x.id], counsel: true }) >= 45) { order({ type: 'SUE', manor: x.id }); break; }
  return s;
}

export function playRealm(s: GameState, until: number, memo: Memo, each?: (s: GameState) => void): GameState {
  while (s.status === 'active' && s.tick < until) {
    if (s.war && (s.war.reports.length || s.war.feuds.length)) memo.raided = s.tick;
    s = landTurn(growTurn(s, memo));
    s = processAction(s, { type: 'ADVANCE', ticks: 100 });
    each?.(s);
  }
  return s;
}

if (process.argv[1]?.endsWith('realm.ts')) {
  const setup = { ...PRESETS.houses.setup, difficulty: process.argv[4] ?? 'gentle' };
  let s = createInitialState('realm', 'Four Houses', { seed: process.argv[2] ?? 'h1', setup, createdAt: 0 });
  const memo: Memo = {};
  const t0 = Date.now();
  for (let y = 4; y <= Number(process.argv[3] ?? 24) && s.status === 'active'; y += 4) {
    s = playRealm(s, y * YEAR, memo);
    console.log(`${y}: ${dales(s).map((d, i) => `${i ? s.realm!.houses[i - 1].key.slice(0, 4) : 'YOU'} ${tierName(d.tier)} ${homesIn(d)}h ${d.holds!.length}m ${money(d.silver)}${i ? ` f${s.realm!.houses[i - 1].favour}` : ` st${s.realm!.standing}`}${d.status === 'active' ? '' : ' GONE'}`).join(' | ')} || ${JSON.stringify(s.realm!.gained)} ${((Date.now() - t0) / 1000).toFixed(0)}s ${(JSON.stringify(packState(s)).length / 1024).toFixed(0)}KB`);
    console.log(`    ${s.news.filter(n => /suit|bought|leased|joined|court|walling|walls|goes back|sale|no more/.test(n.text)).slice(-4).map(n => n.text).join(' ')}`);
  }
  if (process.env.DUMP) writeFileSync(process.env.DUMP, JSON.stringify(s));
}
