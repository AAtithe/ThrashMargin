/**
 * The second scripted player: it takes a dale with growth from hamlet toward honour, through the same orders and
 * refusals a person has. It keeps each trade in proportion to the households, stores near the work, and raises what
 * stands before it spreads. `npx tsx scripts/grow.ts [seed] [years]` prints how it got on.
 */
import { writeFileSync } from 'node:fs';
import { distance, within } from '../src/sim/lattice';
import { landOf, homesIn, needsFor, raiseCost, tierName } from '../src/sim/growth';
import { siteProblem } from '../src/sim/build';
import { findRoad, network, occupied } from '../src/sim/route';
import { errand } from '../src/sim/work';
import { spotFor, wayToHall } from '../src/sim/suggest';
import { busyHands, inStore, isStore, totalHands } from '../src/sim/logistics';
import { processAction, refusal } from '../src/sim/orders';
import { foodInStore } from '../src/sim/tick';
import { roadLoad } from '../src/sim/roads';
import { bottlenecks } from '../src/sim/why';
import { money } from '../src/sim/money';
import { createInitialState } from '../src/sim/state';
import { FLAG_CAP, FOOD, GOODS, PRESETS, RULES, YEAR } from '../src/sim/rules';
import type { GameAction, GameState, Good, Kind } from '../src/sim/types';

const SELL: Partial<Record<Good, number>> = { boards: 24, stone: 24, timber: 24, peat: 60, fish: 24, bread: 24, cloth: 4, leather: 8, iron: 14, tools: 4, arms: 0, slate: 40, wool: 24, web: 12, hides: 16, ale: 50, dairy: 80, meat: 60, malt: 24, hay: 60, oats: 90, meal: 40, charcoal: 24 };

const jams = (s: GameState) => s.flags.filter(f => f.goods.length >= FLAG_CAP).length;
/** How many of each trade so many households want, once its tier is open. */
function wanted(s: GameState): [Kind, number][] {
  const h = homesIn(s);
  const t = s.tier;
  // A store full of oats wants stones and ovens, not more ploughs.
  const glut = inStore(s, 'oats') > h * 2 + 20;
  return [
    ['woodcutter', 2 + h / 22], ['sawpit', 1 + h / 45], ['mill', h / 22 + 0.4 + (glut ? 1 : 0)], ['bakehouse', h / 22 + 0.4 + (glut ? 1 : 0)], ['peat', h / 7.5], ['farm', glut ? 0 : h / 8.5 + 0.6], ['chapel', h > 13 ? 1 + h / 90 : 0], ['fishery', 1 + h / 40],
    ['quarry', s.rocks.length ? 1 + h / 60 : 0], ['coppice', 1 + h / 16], ['store', h / 11 + jams(s) / 5], ['meadow', t ? h / 11 : 0], ['vaccary', t ? h / 24 : 0], ['slate', t ? 1 + h / 18 : 0],
    ['malthouse', t ? 1 + h / 110 : 0], ['brewhouse', t ? 1 + h / 110 : 0], ['bridge', t ? 1 : 0], ['sheepfold', t > 1 ? 1 + h / 45 : 0], ['weaver', t > 1 ? h / 60 : 0], ['fulling', t > 1 ? 1 : 0],
    ['market', t > 1 ? 1 : 0], ['charcoal', t > 1 ? 1 + h / 90 : 0], ['ironpit', t > 1 ? 1 + h / 70 : 0], ['bloomery', t > 1 ? 1 + h / 110 : 0], ['tannery', t > 1 ? 1 : 0], ['stable', t > 1 ? 1 : 0], ['smithy', t > 1 ? 1 : 0], ['quay', t > 2 ? 1 : 0],
  ];
}

const tried = new Map<string, number>();
/** Where a path is overworked and too short to share out, a second one round it to somewhere nearer the hall. */
function secondPath(s: GameState): GameState {
  const net = network(s);
  const hall = net.to(s.buildings[0].flag);
  const worst = s.roads.filter(r => (r.c?.stuck || roadLoad(s, r, net).level === 'full') && (tried.get(`${s.id}/${r.a}/${r.b}`) ?? -9999) < s.tick - 4800).sort((p, q) => roadLoad(s, q, net).waiting - roadLoad(s, p, net).waiting || p.id - q.id)[0];
  if (!worst) return s;
  tried.set(`${s.id}/${worst.a}/${worst.b}`, s.tick);
  const far = (hall.get(worst.a) ?? 0) > (hall.get(worst.b) ?? 0) ? worst.a : worst.b;
  const near = far === worst.a ? worst.b : worst.a;
  const from = net.flag(far)!;
  const o = occupied(s);
  const path = findRoad(landOf(s), o, from.node, n => { const f = o.flag.get(n); return !!f && (hall.get(f.id) ?? Infinity) < (hall.get(near) ?? 0) + 1; }, worst.len * 3 + 60);
  if (!path) return s;
  const t = processAction(s, { type: 'ROAD', path });
  return t !== s && path.length > 5 ? processAction(t, { type: 'SPACE', road: t.roads[t.roads.length - 1].id }) : t;
}

const missed = new Map<string, number>();
/** A place for it: near the store with the most room round it that is not too far from the hall. */
function placeFor(s: GameState, kind: Kind): number {
  const m = landOf(s);
  const o = occupied(s);
  if (kind === 'store') {
    const stores = s.buildings.filter(b => b.kind === 'hall' || b.kind === 'store');
    // Where the queue is: beside the full flag that lies furthest from any store there is.
    const off = (n: number) => Math.min(...stores.map(b => distance(m, b.node, n)));
    const jam = s.flags.filter(f => f.goods.length >= FLAG_CAP).sort((p, q) => off(q.node) - off(p.node) || p.id - q.id)[0];
    if (jam && off(jam.node) > 5) for (const n of within(m, jam.node, 5)) if (off(n) > 5 && siteProblem(m, o, s, kind, n) === null) return n;
    for (const n of within(m, m.hall, 34)) if (stores.every(b => distance(m, b.node, n) >= 11) && siteProblem(m, o, s, kind, n) === null) return n;
    return -1;
  }
  if (kind === 'woodcutter' || kind === 'coppice') {
    const cutters = s.buildings.filter(b => b.kind === 'woodcutter');
    if (kind === 'coppice') { for (const c of cutters) if (!s.buildings.some(b => b.kind === 'coppice' && distance(m, b.node, c.node) < 6)) for (const n of within(m, c.node, 4)) if (siteProblem(m, o, s, kind, n) === null) return n; return -1; }
    let best = -1; let bt = 0;
    for (const n of within(m, m.hall, 30)) {
      if (cutters.some(b => distance(m, b.node, n) < 7) || siteProblem(m, o, s, kind, n) !== null) continue;
      const t = within(m, n, 5).filter(k => s.trees[k] === '1').length;
      if (t > bt + 6) { bt = t; best = n; if (t > 26) break; }
    }
    return best;
  }
  return spotFor(s, kind, 38);
}

function build(s: GameState, kind: Kind): GameState {
  const key = `${s.id}/${kind}`;
  if ((missed.get(key) ?? -9999) > s.tick - 1200) return s;
  const node = placeFor(s, kind);
  const first = node < 0 ? s : put(s, kind, node);
  if (first !== s) return first;
  // The first plot may be ringed with paths. Look a little further before giving up.
  if (node >= 0 && kind !== 'store' && kind !== 'woodcutter' && kind !== 'coppice') {
    const m = landOf(s);
    const o = occupied(s);
    let tries = 0;
    for (const n of within(m, m.hall, 45)) {
      if (n === node || siteProblem(m, o, s, kind, n) !== null) continue;
      const t = put(s, kind, n);
      if (t !== s) return t;
      if (++tries > 24) break;
    }
  }
  missed.set(key, s.tick);
  return s;
}
/** Set it down there and lead a path to it, or leave the dale as it was. */
function put(s: GameState, kind: Kind, node: number): GameState {
  const t = processAction(s, { type: 'PLACE', kind, node });
  if (t === s) return s;
  const b = t.buildings[t.buildings.length - 1];
  const way = wayToHall(t, b.flag);
  let u = t;
  if (way) {
    u = processAction(t, { type: 'ROAD', path: way });
    if (u !== t && way.length > 9) u = processAction(u, { type: 'SPACE', road: u.roads[u.roads.length - 1].id });
  }
  return network(u).to(u.buildings[0].flag).has(b.flag) ? u : s;
}

export function growTurn(s: GameState): GameState {
  if (s.status !== 'active') return s;
  const order = (a: GameAction) => { if (refusal(s, a) === null) { s = processAction(s, a); return true; } return false; };
  const h = homesIn(s);
  if (s.setup.manor) for (const g of GOODS) {
    const sell = SELL[g] === undefined ? -1 : FOOD.includes(g) ? Math.floor(SELL[g]! / 3) + h : SELL[g]!;
    const buy = g === 'bread' && s.silver > 400 && foodInStore(s) < h ? Math.min(60, h) : g === 'stone' && s.silver > 300 && inStore(s, 'stone') < 10 ? 16 : g === 'boards' && s.silver > 260 && inStore(s, 'boards') < 12 ? 16 : g === 'timber' && s.silver > 120 && inStore(s, 'timber') < 8 ? 12 : 0;
    const rich = s.silver > 1200 && (g === 'timber' || g === 'peat' || g === 'boards' || g === 'bread') ? Math.min(60, 8 + Math.floor(h / 3)) : 0;
    order({ type: 'TRADE', good: g, sell: sell < 0 ? -1 : Math.min(99, Math.max(sell, buy, rich)), buy: Math.max(buy, rich) });
  }
  if (s.setup.manor && s.terms.wage !== 'good' && s.silver > 1500) order({ type: 'TERMS', wage: 'good', rent: 'custom' });
  if (s.setup.manor && s.terms.wage === 'good' && s.silver < 500) order({ type: 'TERMS', wage: 'custom', rent: 'custom' });
  // Tenants carry the dale: some for their silver, some for their corn. The rest stay cottars, for their hands.
  if (s.setup.manor) for (const b of s.buildings) {
    if (b.kind !== 'cottage' || b.tenure !== 'cottar' || b.adults < 3 || b.homes < Math.min(b.level, 2)) continue;
    const t = (k: string) => s.buildings.reduce((n, x) => n + (x.tenure === k ? x.homes : 0), 0);
    if (t('customary') * 3 < h || (inStore(s, 'oats') > h * 2 + 20 && t('customary') * 3 < h * 2)) order({ type: 'TENURE', id: b.id, tenure: 'customary' });
    else if (t('husbandman') * 3 < h) order({ type: 'TENURE', id: b.id, tenure: 'husbandman' });
  }
  const farms = s.buildings.filter(b => b.kind === 'farm' && b.up);
  if (s.tier > 0) { const f = farms.filter(b => b.crop === 'barley').length; if (f < 1 + h / 70 && farms.length > 1) for (const b of farms) if (b.crop === 'oats' && order({ type: 'CROP', id: b.id, crop: 'barley' })) break; }
  for (const r of s.roads.filter(x => x.path.length > 4 && roadLoad(s, x).level === 'full').slice(0, 2)) order({ type: 'SPACE', road: r.id });
  if (s.tier > 0 && inStore(s, 'stone') > 10) {
    const net = network(s);
    const r = s.roads.filter(x => !x.track).map(x => ({ x, l: roadLoad(s, x, net) })).filter(x => x.l.level !== 'light').sort((p, q) => q.l.share + q.l.waiting * 10 - p.l.share - p.l.waiting * 10 || p.x.id - q.x.id)[0];
    if (r) order({ type: 'TRACK', road: r.x.id });
    else if (inStore(s, 'stone') > 30) { const long = s.roads.filter(x => !x.track).sort((p, q) => q.w0 + q.w1 - p.w0 - p.w1 || p.id - q.id)[0]; if (long && long.w0 + long.w1 > 120) order({ type: 'TRACK', road: long.id }); }
  }
  s = secondPath(s);
  // A cutter who has felled his wood is moved on to another.
  if (s.tick % 1000 === 0) for (const b of s.buildings) if (b.kind === 'woodcutter' && b.up && !s.walkers.some(w => w.to === b.id) && !errand(s, landOf(s), occupied(s), b) && s.buildings.filter(x => x.kind === 'woodcutter' && x.up).length > 1) { order({ type: 'DEMOLISH', id: b.id }); break; }
  const sites = s.buildings.filter(b => !b.up);
  const raising = s.buildings.filter(b => b.pile).length;
  const crews = 2 + s.tier;
  const owed = (g: Good) => sites.reduce((n, b) => n + Math.max(0, (RULES[b.kind].cost[g] ?? 0) - b.stock[g]), 0);
  const afford = (k: Kind) => GOODS.every(g => (RULES[k].cost[g] ?? 0) <= inStore(s, g) - owed(g));
  const free = totalHands(s) - busyHands(s);
  const room = s.buildings.reduce((n, b) => n + (b.kind === 'cottage' ? b.level - b.homes : 0), 0);
  // The saw, then the axe, get their hands before the paths do whenever the dale is out of what they make.
  for (const b of s.buildings) if (b.up && (b.kind === 'sawpit' || b.kind === 'woodcutter' || b.kind === 'coppice')) {
    const want = b.kind === 'sawpit' ? inStore(s, 'boards') < 8 + h / 8 && inStore(s, 'timber') > 0 : inStore(s, 'timber') < 6 + h / 5;
    if (b.first !== want) order({ type: 'FIRST', id: b.id, first: want });
  }
  const count = (k: Kind) => s.buildings.filter(b => b.kind === k).reduce((n, b) => n + (3 + b.level) / 4, 0);
  const homeSites = sites.filter(b => b.kind === 'cottage').length;
  const short = free < 2 + h / 12;
  // A home over a home before a home beside it: no more ground, no more path. Then a new cottage.
  const wantHomes = short && homeSites + room + s.buildings.filter(b => b.pile && b.kind === 'cottage').length < 2 + s.tier && foodInStore(s) * 2 > h;
  const raise = wantHomes ? s.buildings.filter(b => b.kind === 'cottage' && refusal(s, { type: 'RAISE', id: b.id }) === null && GOODS.every(g => (raiseCost(b, b.level + 1)[g] ?? 0) <= inStore(s, g))).sort((p, q) => p.level - q.level || p.id - q.id)[0] : undefined;
  if (raise) order({ type: 'RAISE', id: raise.id });
  else if (wantHomes && afford('cottage')) s = build(s, 'cottage');
  else if (sites.length - homeSites < crews - 1) {
    // What is furthest behind its share comes first; with no hands to spare, only what is far behind.
    const behind = wanted(s).map(([k, n]) => [k, n, count(k)] as const).filter(x => x[1] - x[2] > 0.35 && (!short || x[2] < x[1] * 0.7) && !/^That/.test(refusal(s, { type: 'PLACE', kind: x[0], node: -1 }) ?? '')).sort((p, q) => p[2] / p[1] - q[2] / q[1]);
    for (const [k] of behind) if (afford(k)) { const t = build(s, k); if (t !== s) { s = t; break; } }
  }
  if (raising < 1 + s.tier) {
    const first = needsFor(s, s.tier + 1).some(n => n.now < n.need && /church|hall/.test(n.text));
    const rank = (k: Kind) => (first && (k === 'chapel' || (k === 'hall' && s.tier === 3)) ? 0 : k === 'cottage' ? 6 : k === 'mill' || k === 'bakehouse' || k === 'farm' ? 2 : k === 'hall' ? 5 : 4);
    if (inStore(s, 'stone') >= 6 && (s.tier < 2 || inStore(s, 'slate') >= 4)) for (const b of s.buildings.filter(x => x.up && !x.pile).sort((p, q) => rank(p.kind) - rank(q.kind) || p.level - q.level || p.id - q.id).slice(0, 12)) if (order({ type: 'RAISE', id: b.id })) break;
  }
  return s;
}

export function playGrow(s: GameState, until: number, each?: (s: GameState) => boolean | void): GameState {
  // What it remembers of plots and paths that failed is this run's alone, or one dale's luck would turn on the last one's.
  tried.clear();
  missed.clear();
  while (s.status === 'active' && s.tick < until) {
    s = growTurn(s);
    s = processAction(s, { type: 'ADVANCE', ticks: 100 });
    if (each?.(s)) break;
  }
  return s;
}

if (process.argv[1]?.endsWith('grow.ts')) {
  let s = createInitialState('grow', 'The Long Dale', { seed: process.argv[2] ?? 'long', setup: PRESETS.long.setup, createdAt: 0 });
  const t0 = Date.now();
  let tier = 0;
  for (let y = 1; y <= Number(process.argv[3] ?? 20) && s.status === 'active' && s.tier < 4; y++) {
    s = playGrow(s, y * YEAR, x => { if (x.tier > tier) { tier = x.tier; console.log(`** ${tierName(tier)} at ${(x.tick / YEAR).toFixed(1)} years`); } });
    const n = (k: Kind) => s.buildings.filter(b => b.kind === k).length;
    console.log(`${y}: homes ${homesIn(s)} hands ${busyHands(s)}/${totalHands(s)} bld ${s.buildings.length} (cot ${n('cottage')} farm ${n('farm')} store ${s.buildings.filter(isStore).length}) roads ${s.roads.length} ponies ${s.ponies} silver ${money(s.silver)} food ${foodInStore(s)} ${((Date.now() - t0) / 1000).toFixed(0)}s ${(JSON.stringify(s).length / 1024).toFixed(0)}KB`);
    console.log(`    ${GOODS.filter(g => s.book[g].made).map(g => `${g} ${inStore(s, g)}/${s.book[g].made}`).join(' ')}`);
    console.log(`    needs: ${needsFor(s, s.tier + 1).filter(x => x.now < x.need).map(x => `${x.text} (${x.now})`).join(', ')}`);
    const c = new Map<string, number>(); for (const b of bottlenecks(s)) c.set(b.text, (c.get(b.text) ?? 0) + 1);
    console.log(`    ${[...c].sort((p, q) => q[1] - p[1]).slice(0, 4).map(x => `${x[1]}x ${x[0]}`).join(' | ')}`);
  }
  if (process.env.DUMP) writeFileSync(process.env.DUMP, JSON.stringify(s));
}
