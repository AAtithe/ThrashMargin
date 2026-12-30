/**
 * The Western Lakes (src/sim/lakes.ts) and its manors: that the ground is one ground, that everything the chapters need is
 * where they need it, and that people can live there. Run by drive.ts; the long games are its deep run's.
 */
import { siteProblem } from '../src/sim/build';
import { homesIn, landOf } from '../src/sim/growth';
import { lakesMap } from '../src/sim/lakes';
import { FREEHOLD, WASTE, manorsOf } from '../src/sim/land';
import { around } from '../src/sim/lattice';
import { mapFor, mapProblem, passable } from '../src/sim/maps';
import { dales, foundRealm } from '../src/sim/realm';
import { occupied } from '../src/sim/route';
import { CHAPTER_END, PRESETS, RULES, YEAR } from '../src/sim/rules';
import { createInitialState, settleDale } from '../src/sim/state';
import { spotFor } from '../src/sim/suggest';
import type { GameState, Kind } from '../src/sim/types';
import { playBot } from './bot';
import { playRealm } from './realm';
import { slowness } from './yard';

type Check = (ok: unknown, what: string) => void;
/** What the ground adds up to. After release it may never change: every save made on it would be refused. */
const LAKES = -314093516;
const setup = { ...PRESETS.houses.setup, size: 'lakes' as const };
/** Four houses on this ground by the rules of a grown valley, which the chapters come to one at a time. */
export function lakesValley(seed: string): GameState {
  const s = settleDale({ id: `lakes/${seed}`, name: 'Austhwaite', createdAt: 0, seed, setup }, 0, null);
  foundRealm(s);
  return s;
}

export function lakesSections(section: (name: string, fn: () => void) => void, check: Check, deep: boolean, part: number, parts: number): void {
  section('the Western Lakes: the ground', () => {
    const t = performance.now();
    const m = lakesMap();
    const took = performance.now() - t;
    const busy = slowness();
    check(took < 1500 * busy, `the ground is made in under a second and a half (${took.toFixed(0)} ms, on a machine ${busy.toFixed(1)} times as slow as a quiet one)`);
    check(m.sum === LAKES && lakesMap().sum === LAKES, `the ground is what it was (${m.sum})`);
    check(mapFor('one', 'lakes', undefined) === mapFor('another', 'lakes', undefined), 'and the same whatever the dice');
    check(m.height.every(h => Number.isInteger(h) && h >= 0 && h <= 60), 'heights are whole');
    check(m.ground.every((g, n) => (g !== 'd' || m.height[n] === 0) && (!m.salt![n] || (g === 'w' && m.height[n] === 0))), 'sea and sand lie at the level of the sea');
    check(m.beck.every((b, n) => !b || m.ground[n] !== 'w') && m.ford.every((f, n) => !f || m.ground[n] === 'w'), 'a beck is on land and a ford in water');
    m.seats.forEach((hall, i) => check(mapProblem({ ...m, hall }) === null, `seat ${i}: ${mapProblem({ ...m, hall })}`));
    // Everybody can walk to everybody.
    const seen = new Set([m.hall]);
    const way = [m.hall];
    for (let i = 0; i < way.length; i++) for (const n of around(m, way[i])) if (!seen.has(n) && passable(m, n)) { seen.add(n); way.push(n); }
    check(m.seats.every(n => seen.has(n)), 'every hall can be walked to');
    const land = m.ground.filter(g => g !== 'w' && g !== 'c' && g !== 'd').length;
    check(way.filter(n => m.ground[n] !== 'w' && m.ground[n] !== 'd').length > land * 0.98, 'and nearly every step of the land');
    check(m.ground.filter(g => g === 'g' || g === 'm').length < m.ground.length * 0.45, 'level ground is scarce');
  });

  section('the Western Lakes: the manors', () => {
    const s = { seed: 'x', setup };
    const m = mapFor('x', 'lakes', undefined);
    const l = manorsOf(s);
    check(l.manors.length === 42 && new Set(l.manors.map(x => x.name)).size === 42, 'forty-two manors, each its own name');
    check(l.of.every((id, n) => (id < 0 ? m.salt![n] : l.manors[id] !== undefined)), 'only the open sea is nobody’s');
    check(l.manors.every(x => x.nodes.length > 0 && x.nodes.every(n => l.of[n] === x.id) && l.of[x.at] === x.id && passable(m, x.at)), 'each manor’s middle lies in it, and can be stood on');
    check(m.seats.every((n, seat) => l.manors[l.of[n]].seat === seat && l.manors.filter(x => x.first === seat).length === 3), 'each house begins with its hall’s manor and two more');
    check(l.manors.every(x => (x.first >= 0 || x.first === WASTE || x.first === FREEHOLD) && x.opens! >= 1 && x.opens! <= 6), 'and every other is waste or a freeholder’s, and opens in a chapter');
    check(l.manors.filter(x => x.opens === 1).every(x => x.first === 0) && l.manors.filter(x => x.first === 0).every(x => x.opens === 1), 'only your own are open from the first');
    for (let c = 2; c <= 6; c++) check(l.manors.some(x => x.opens === c && x.first < 0), `chapter ${c} opens land that nobody of the four holds`);
    // From what is open there is always a way on to what opens next.
    for (let c = 2; c <= 6; c++) { const open = new Set(l.manors.filter(x => x.opens! < c).map(x => x.id)); check(l.manors.some(x => x.opens === c && x.beside.some(k => open.has(k))), `chapter ${c}’s land touches what was open before`); }
    for (const x of l.manors) {
      check(x.worth > 0 && x.doubt >= 0 && x.doubt <= 20 && x.beside.length > 0 && x.beside.every(k => l.manors[k].beside.includes(x.id)), `${x.name}: worth something, and its bounds are shared`);
      const seen = new Set([x.nodes[0]]);
      const q = [x.nodes[0]];
      for (let k = 0; k < q.length; k++) for (const n of around(m, q[k])) if (l.of[n] === x.id && !seen.has(n)) { seen.add(n); q.push(n); }
      check(seen.size === x.nodes.length, `${x.name} is in one piece (${seen.size} of ${x.nodes.length})`);
    }
    const all = Object.keys(RULES) as Kind[];
    for (let seat = 0; seat < 4; seat++) {
      const d = settleDale({ id: `s${seat}`, name: 'x', createdAt: 0, seed: 'x', setup }, seat, null);
      check(homesIn(d) === 6 && d.buildings.filter(b => b.kind === 'farm').length === 1, `seat ${seat}: six households and a farm`);
      for (const k of all) if (k !== 'hall' && !(k === 'quay' && seat === 0)) check(spotFor(d, k, 60) >= 0, `seat ${seat}: somewhere of its own for a ${RULES[k].name}`);
    }
    // The tide is not in Eskdale, but it is at Ravenglass.
    const d = settleDale({ id: 'quay', name: 'x', createdAt: 0, seed: 'x', setup }, 0, null);
    const at = l.manors.find(x => x.name === 'Ravenglass')!;
    check(spotFor(d, 'quay', 60) < 0, 'no quay can stand in upper Eskdale');
    const with2 = { ...d, holds: [...d.holds!, at.id].sort((p, q) => p - q) };
    check(at.nodes.some(n => siteProblem(landOf(with2), occupied(with2), with2, 'quay', n) === null), 'a quay can stand at Ravenglass');
    const sand = m.ground.indexOf('d', m.w * 90);
    check(/tide/.test(siteProblem(m, occupied(d), d, 'cottage', sand) ?? '') && m.salt!.some(Boolean), 'nothing is built on the sands');
  });

  section('the Western Lakes: people live there', () => {
    const n = deep ? 20 : 2;
    for (const difficulty of ['gentle', 'fair', 'hard']) {
      let lost = 0; let played = 0;
      for (let i = part - 1; i < n; i += deep ? parts : 1) { played++; if (playBot(createInitialState('lk', 'Austhwaite', { seed: `lakes${i}`, setup: { mode: 'story', chapters: true, difficulty }, createdAt: 0 }), CHAPTER_END + 100).result === 'lost') lost++; }
      check(lost <= Math.floor(played / 10), `the first six years at ${difficulty}: ${lost} of ${played} lost`);
    }
    for (let i = part - 1; i < (deep ? 10 : 1); i += deep ? parts : 1) {
      const s = playRealm(lakesValley(`w${i}`), (deep ? 12 : 5) * YEAR, {});
      check(dales(s).every(d => d.status === 'active' && homesIn(d) >= (deep ? 9 : 6)), `w${i}: all four houses live (${dales(s).map(homesIn).join(', ')})`);
    }
  });
}
