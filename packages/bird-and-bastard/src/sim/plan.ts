/**
 * The planner: how a house that is not yours runs its dale, and how the scripted player does. It keeps each trade in
 * proportion to the households, stores where the queue forms, and raises what stands before it spreads. It has only the
 * orders and refusals a person has, and no goods or silver but what its own people make.
 */
import { distance, within } from './lattice';
import { homesIn, landOf, needsFor, raiseCost } from './growth';
import { siteProblem } from './build';
import { findRoad, network, occupied } from './route';
import { errand } from './work';
import { spotFor, treesAbout, wayToHall, wouldDo } from './suggest';
import { busyHands, inStore, totalHands } from './logistics';
import { processAction, refusal } from './orders';
import { foodInStore } from './tick';
import { roadLoads } from './roads';
import { FLAG_CAP, FOOD, GOODS, RULES, WAR_BUILDINGS, seasonOf } from './rules';
import type { Building, GameAction, GameState, Good, Kind, Memo } from './types';

/** How far from its hall a house with manors looks for a plot. */
const REACH = 60;
const SELL: Partial<Record<Good, number>> = { boards: 24, stone: 24, timber: 24, peat: 60, fish: 24, bread: 24, cloth: 4, leather: 8, iron: 14, tools: 4, arms: 0, slate: 40, wool: 24, web: 12, hides: 16, ale: 50, dairy: 80, meat: 60, malt: 24, hay: 60, oats: 90, meal: 40, charcoal: 24 };

const jams = (s: GameState) => s.flags.filter(f => f.goods.length >= FLAG_CAP).length;
/** How many of each trade so many households want, once its tier is open. */
export function wanted(s: GameState, wary: boolean, armed: boolean, /** For whoever would feed his people by his own ploughs, and not by the packmen in a bad year. */ provident = false): [Kind, number][] {
  const h = homesIn(s);
  const t = s.tier;
  // A small dale can buy its way through a bad harvest. A large one cannot: the packmen do not carry so much.
  provident &&= h >= 40;
  // A store full of oats wants stones and ovens, not more ploughs.
  const glut = inStore(s, 'oats') > h * 2 + 20;
  return [
    // Of things equally wanted the first is begun first: the stones and the oven, or the dale starves beside its own oats.
    ['mill', h / (provident ? 17 : 22) + 0.4 + (glut ? 1 : 0)], ['bakehouse', h / (provident ? 17 : 22) + 0.4 + (glut ? 1 : 0)], ['woodcutter', 2 + h / 22], ['sawpit', 1 + h / 45], ['peat', h / 7.5], ['farm', glut ? 0 : provident ? h / 6.4 + 0.6 : h / 8.5 + 0.6], ['chapel', h > 13 ? 1 + h / 90 : 0], ['fishery', 1 + h / (provident ? 28 : 40)],
    ['quarry', s.rocks.length ? 1 + h / 60 : 0], ['coppice', 1 + h / 16], ['store', h / 11 + jams(s) / 5], ['meadow', !t ? 0 : !provident ? h / 11 : inStore(s, 'hay') > h ? 0 : h / 18], ['vaccary', t ? h / (provident ? 18 : 24) : 0], ['slate', t ? 1 + h / 18 : 0],
    ['malthouse', t ? 1 + h / 110 : 0], ['brewhouse', t ? 1 + h / 110 : 0], ['bridge', t ? 1 : 0], ['sheepfold', t > 1 ? 1 + h / 45 : 0], ['weaver', t > 1 ? h / 60 : 0], ['fulling', t > 1 ? 1 : 0],
    ['market', t > 1 ? 1 : 0], ['charcoal', t > 1 ? 1 + h / 90 : 0], ['ironpit', t > 1 ? 1 + h / 70 : 0], ['bloomery', t > 1 ? 1 + h / 110 : 0], ['tannery', t > 1 ? 1 : 0], ['stable', t > 1 ? 1 : 0], ['smithy', t > 1 ? 1 : 0], ['quay', t > 2 ? 1 : 0],
    // A house that has been raided, or is at feud, wants somewhere to go, warning in time to go there, and bowmen.
    ...(wary && t ? [['pele', h < 80 ? 1 : 2], ['watch', 1], ['butts', 1]] as [Kind, number][] : s.guard && t && (h > 22 || armed) ? [['butts', 1]] as [Kind, number][] : []),
  ];
}

/** Where a path is overworked and too short to share out, a second one round it to somewhere nearer the hall. */
function secondPath(s: GameState, memo: Memo): GameState {
  const net = network(s);
  const hall = net.to(s.buildings[0].flag);
  const load = roadLoads(s, net);
  const worst = s.roads.filter(r => (r.c?.stuck || load(r).level === 'full') && (memo[`${r.a}/${r.b}`] ?? -9999) < s.tick - 4800).sort((p, q) => load(q).waiting - load(p).waiting || p.id - q.id)[0];
  if (!worst) return s;
  memo[`${worst.a}/${worst.b}`] = s.tick;
  const far = (hall.get(worst.a) ?? 0) > (hall.get(worst.b) ?? 0) ? worst.a : worst.b;
  const near = far === worst.a ? worst.b : worst.a;
  const from = net.flag(far)!;
  const o = occupied(s);
  const path = findRoad(landOf(s), o, from.node, n => { const f = o.flag.get(n); return !!f && (hall.get(f.id) ?? Infinity) < (hall.get(near) ?? 0) + 1; }, worst.len * 3 + 60);
  if (!path) return s;
  const t = processAction(s, { type: 'ROAD', path });
  return t !== s && path.length > 5 ? processAction(t, { type: 'SPACE', road: t.roads[t.roads.length - 1].id }) : t;
}

/** A place for it: near the store with the most room round it that is not too far from the hall. */
export function placeFor(s: GameState, kind: Kind): number {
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
  if (kind === 'pele') {
    // By the hall and its stores, or it guards nothing.
    const n = spotFor(s, kind, 9);
    if (n >= 0) return n;
  }
  if (kind === 'watch') {
    // As high as there is, within a walk of the hall.
    let best = -1; let top = -1;
    for (const n of within(m, m.hall, 24)) { const v = m.height[n] * 2 - distance(m, n, m.hall); if (v > top && siteProblem(m, o, s, kind, n) === null) { top = v; best = n; } }
    return best;
  }
  if (kind === 'woodcutter' || kind === 'coppice') {
    const cutters = s.buildings.filter(b => b.kind === 'woodcutter');
    if (kind === 'coppice') { for (const c of cutters) if (!s.buildings.some(b => b.kind === 'coppice' && distance(m, b.node, c.node) < 6)) for (const n of within(m, c.node, 4)) if (siteProblem(m, o, s, kind, n) === null) return n; return -1; }
    let best = -1; let bt = 0;
    const trees = treesAbout(m, s.trees, 5);
    const could = wouldDo(m, s, kind);
    for (const n of within(m, m.hall, 30)) {
      // What costs least to ask is asked first: whether there is wood enough to be worth more than the best there is.
      const t = trees(n);
      if (t <= bt + 6 || !could(n) || cutters.some(b => distance(m, b.node, n) < 7) || siteProblem(m, o, s, kind, n) !== null) continue;
      bt = t; best = n;
      if (t > 26) break;
    }
    return best;
  }
  return spotFor(s, kind, s.holds ? REACH : 38);
}

function build(s: GameState, kind: Kind, memo: Memo): GameState {
  if ((memo[kind] ?? -9999) > s.tick - 1200) return s;
  const node = placeFor(s, kind);
  const first = node < 0 ? s : put(s, kind, node);
  if (first !== s) return first;
  // The first plot may be ringed with paths. Look a little further before giving up.
  if (node >= 0 && kind !== 'store' && kind !== 'woodcutter' && kind !== 'coppice') {
    const m = landOf(s);
    const o = occupied(s);
    let tries = 0;
    for (const n of within(m, m.hall, s.holds ? REACH : 45)) {
      if (n === node || siteProblem(m, o, s, kind, n) !== null) continue;
      const t = put(s, kind, n);
      if (t !== s) return t;
      if (++tries > 24) break;
    }
  }
  memo[kind] = s.tick;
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

/** What is still worth a hand and a place in the queue when the store is nearly bare: food, fuel, and the watch. */
const FEEDS: readonly Kind[] = ['farm', 'mill', 'bakehouse', 'fishery', 'vaccary', 'meadow', 'peat', 'watch'];
/**
 * A dale is in want when there is not half a load of food in store for each household, and until there is a load. It was
 * in want that dales died: buying stone with the silver and the packmen's room, sowing barley, raising a chapel, and the
 * meal lying at a flag behind forty loads of timber.
 */
function inWant(s: GameState, memo: Memo): boolean {
  const food = foodInStore(s);
  const h = homesIn(s);
  if (food * 4 < h) memo.want = s.tick;
  else if (food * 2 >= h) delete memo.want;
  return memo.want !== undefined;
}
/** In want everything that feeds nobody stops, but for one axe where there is no peat. When it is over it is all set going again. */
function stopWork(s: GameState, want: boolean): GameState {
  const order = (a: GameAction) => { if (refusal(s, a) === null) s = processAction(s, a); };
  const fuel = inStore(s, 'peat') + inStore(s, 'timber') < homesIn(s);
  let axes = 0;
  for (const b of s.buildings) {
    if (!b.up || !RULES[b.kind].staff) continue;
    const on = !want || FEEDS.includes(b.kind) || (b.kind === 'woodcutter' && fuel && axes++ < 1);
    if (b.on !== on) order({ type: 'WORK', id: b.id, on });
  }
  return s;
}

/**
 * One look at the dale and a few things begun, through the orders and refusals a person has. `memo` is changed.
 * `careful` has it look to its food before anything else. Neighbours in a valley at peace are planned for without it, as they always were.

 * `lean`: no more paths while half the hands there are carry on those there are, and terms are left to whoever asks for it. Only the scripted player of the story does.
 */
export function growTurn(s: GameState, memo: Memo, every = 100, careful = s.guard !== null, lean = false): GameState {
  if (s.status !== 'active') return s;
  const want = careful && inWant(s, memo);
  if (careful) s = stopWork(s, want);
  const order = (a: GameAction) => { if (refusal(s, a) === null) { s = processAction(s, a); return true; } return false; };
  const h = homesIn(s);
  const wary = !!s.guard && (memo.raided ?? -99999) > s.tick - 4800;
  // A lord with neighbours like these keeps something in the armoury, and his tenants at the butts, from the day he has a township to lose, or will have soon.
  const armed = !!s.guard && (s.tier > 0 || h >= 17) && (memo.armed ?? -99999) > s.tick - 4800;
  // A tower is a great heap of stone. In the winter, until it is begun, none goes on tracks or on raising what stands.
  const saving = wary && s.tier > 0 && h >= 18 && seasonOf(s.tick) === 3 && !s.buildings.some(b => b.kind === 'pele') && (memo.pele ?? -9999) < s.tick - 1200;
  const arms = !s.guard || (!s.tier && !armed) ? 0 : wary ? Math.min(12, 2 + Math.floor(h / 14)) : Math.min(4, Math.max(armed ? 4 : 0, Math.floor(h / 14)));
  // The packmen carry so much and no more: while the armoury is to be filled, nothing but bread is asked for before it.
  const arming = armed && s.silver > 300 && inStore(s, 'arms') < arms;
  if (s.setup.manor && want) for (const g of GOODS) {
    // Bread, with whatever is in the box, and nothing else: the packmen carry so many loads and no more. What can be spared is sold for it.
    const poor = s.silver < 12 * h;
    const sell = g === 'arms' || g === 'tools' ? s.trade[g].sell : g === 'bread' || g === 'meal' || g === 'fish' ? 99 : g === 'timber' || g === 'boards' || g === 'stone' || g === 'slate' ? (poor ? 6 : 12) : SELL[g] === undefined ? -1 : Math.min(FOOD.includes(g) ? h : g === 'oats' ? h + 10 : g === 'peat' ? h + 12 : 12, SELL[g]!);
    order({ type: 'TRADE', good: g, sell, buy: g === 'bread' ? Math.min(60, h + 8) : 0 });
  } else if (s.setup.manor) for (const g of GOODS) {
    if (g === 'arms' && arms) { order({ type: 'TRADE', good: g, sell: arms, buy: s.silver > (armed ? 300 : wary ? 600 : 700) ? arms : 0 }); continue; }
    const sell = SELL[g] === undefined ? -1 : FOOD.includes(g) ? Math.floor(SELL[g]! / 3) + h : SELL[g]!;
    const buy = g === 'bread' && s.silver > (h < 20 ? 160 : 400) && foodInStore(s) < h ? Math.min(60, h) : g === 'stone' && s.silver > (saving ? 200 : 300) && inStore(s, 'stone') < (saving ? 20 : 10) ? (saving ? 22 : 16) : g === 'boards' && s.silver > 260 && inStore(s, 'boards') < 12 ? 16 : g === 'timber' && s.silver > 120 && inStore(s, 'timber') < 8 ? 12 : 0;
    const rich = s.silver > 1200 && (g === 'timber' || g === 'peat' || g === 'boards' || g === 'bread') ? Math.min(60, 8 + Math.floor(h / 3)) : 0;
    order({ type: 'TRADE', good: g, sell: sell < 0 ? -1 : Math.min(99, Math.max(sell, buy, rich)), buy: arming && g !== 'bread' ? 0 : Math.max(buy, rich) });
  }
  if (s.setup.manor && s.terms.wage !== 'good' && s.silver > 1500) order({ type: 'TERMS', wage: 'good', rent: 'custom' });
  if (s.setup.manor && s.terms.wage === 'good' && s.silver < 500) order({ type: 'TERMS', wage: 'custom', rent: 'custom' });
  // Tenants carry the dale: some for their silver, some for their corn. The rest stay cottars, for their hands.
  if (s.setup.manor && !lean) {
    const held = { customary: 0, husbandman: 0 };
    for (const b of s.buildings) if (b.tenure !== 'cottar') held[b.tenure] += b.homes;
    const let_ = (b: Building, tenure: keyof typeof held) => { if (order({ type: 'TENURE', id: b.id, tenure })) held[tenure] += b.homes; };
    const oats = inStore(s, 'oats') > h * 2 + 20;
    if (held.customary * 3 < h || held.husbandman * 3 < h || (oats && held.customary * 3 < h * 2)) for (const b of s.buildings) {
      if (b.kind !== 'cottage' || b.tenure !== 'cottar' || b.adults < 3 || b.homes < Math.min(b.level, 2)) continue;
      if (held.customary * 3 < h || (oats && held.customary * 3 < h * 2)) let_(b, 'customary');
      else if (held.husbandman * 3 < h) let_(b, 'husbandman');
    }
  }
  if (arms) for (const b of s.buildings) if (b.kind === 'smithy') order({ type: 'MAKE', id: b.id, make: inStore(s, 'arms') < arms && inStore(s, 'tools') > 1 ? 'arms' : 'tools' });
  const farms = s.buildings.filter(b => b.kind === 'farm' && b.up);
  // Bread before ale: with little corn in the barn it is all oats.
  const bare = careful && (want || inStore(s, 'oats') < h / 2);
  if (bare) for (const b of farms) if (b.crop === 'barley' && farms.length < 1 + h / 8) order({ type: 'CROP', id: b.id, crop: 'oats' });
  if (s.tier > 0 && !bare) { const f = farms.filter(b => b.crop === 'barley').length; if (f < 1 + h / 70 && farms.length > 1) for (const b of farms) if (b.crop === 'oats' && order({ type: 'CROP', id: b.id, crop: 'barley' })) break; }
  const walked = lean && s.roads.filter(r => r.c).length * 100 > totalHands(s) * 42 && totalHands(s) <= busyHands(s);
  if (!walked) { const load = roadLoads(s); for (const r of s.roads.filter(x => x.path.length > 4 && load(x).level === 'full').slice(0, 2)) order({ type: 'SPACE', road: r.id }); }
  if (s.tier > 0 && inStore(s, 'stone') > 10 && !saving) {
    const load = roadLoads(s);
    const r = s.roads.filter(x => !x.track).map(x => ({ x, l: load(x) })).filter(x => x.l.level !== 'light').sort((p, q) => q.l.share + q.l.waiting * 10 - p.l.share - p.l.waiting * 10 || p.x.id - q.x.id)[0];
    if (r) order({ type: 'TRACK', road: r.x.id });
    else if (inStore(s, 'stone') > 30) { const long = s.roads.filter(x => !x.track).sort((p, q) => q.w0 + q.w1 - p.w0 - p.w1 || p.id - q.id)[0]; if (long && long.w0 + long.w1 > 120) order({ type: 'TRACK', road: long.id }); }
  }
  if (!walked) s = secondPath(s, memo);
  // A cutter who has felled his wood is moved on to another.
  if (s.tick % 1000 < every) for (const b of s.buildings) if (b.kind === 'woodcutter' && b.up && !s.walkers.some(w => w.to === b.id) && !errand(s, landOf(s), occupied(s), b) && s.buildings.filter(x => x.kind === 'woodcutter' && x.up).length > 1) { order({ type: 'DEMOLISH', id: b.id }); break; }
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
  for (const b of s.buildings) if (!b.up && !b.first && (b.kind === 'mill' || b.kind === 'bakehouse') && h < 24) order({ type: 'FIRST', id: b.id, first: true });
  const have = new Map<Kind, number>();
  for (const b of s.buildings) have.set(b.kind, (have.get(b.kind) ?? 0) + (3 + b.level) / 4);
  const count = (k: Kind) => have.get(k) ?? 0;
  const homeSites = sites.filter(b => b.kind === 'cottage').length;
  const short = free < 2 + h / 12;
  // A home over a home before a home beside it: no more ground, no more path. Then a new cottage.
  const fed = ['mill', 'bakehouse'].every(k => s.buildings.some(b => b.kind === k && b.up)) && h + homeSites < 4 + s.buildings.reduce((n, b) => n + (b.up && b.kind === 'farm' ? 6 : b.up && b.kind === 'fishery' ? 5 : 0), 0);
  const wantHomes = short && (h >= 24 || fed) && homeSites + room + s.buildings.filter(b => b.pile && b.kind === 'cottage').length < 2 + s.tier && foodInStore(s) * 2 > h;
  // Whether there is the stuff for it is asked once for each height of cottage, and whether it may be raised only of those there is stuff for, the lowest first.
  const stuff = new Map<number, boolean>();
  const canRaise = (b: Building) => { let y = stuff.get(b.level); if (y === undefined) stuff.set(b.level, (y = GOODS.every(g => (raiseCost(b, b.level + 1)[g] ?? 0) <= inStore(s, g)))); return y; };
  const raise = wantHomes ? s.buildings.filter(b => b.kind === 'cottage' && canRaise(b)).sort((p, q) => p.level - q.level || p.id - q.id).find(b => refusal(s, { type: 'RAISE', id: b.id }) === null) : undefined;
  if (want) {
    // Only what will feed them is begun, and that not three at a time.
    if (sites.filter(b => FEEDS.includes(b.kind)).length < 2) for (const [k, n] of wanted(s, false, false, lean)) if (FEEDS.includes(k) && k !== 'watch' && n - count(k) > 0.35 && afford(k)) { const t = build(s, k, memo); if (t !== s) { s = t; break; } }
    return s;
  }
  if (raise) order({ type: 'RAISE', id: raise.id });
  else if (wantHomes && afford('cottage')) s = build(s, 'cottage', memo);
  else if (saving && afford('pele')) s = build(s, 'pele', memo);
  else if (sites.length - homeSites < crews - 1) {
    // What is furthest behind its share comes first; with no hands to spare, only what is far behind.
    const behind = wanted(s, wary, armed, lean).map(([k, n]) => [k, n, count(k)] as const).filter(x => x[1] - x[2] > 0.35 && (!short || (x[2] < x[1] * 0.7 && (!WAR_BUILDINGS.includes(x[0]) || (armed && x[0] === 'butts'))) || (x[0] === 'farm' && h < 24)) && !/^That/.test(refusal(s, { type: 'PLACE', kind: x[0], node: -1 }) ?? '')).sort((p, q) => p[2] / p[1] - q[2] / q[1]);
    for (const [k] of behind) if (afford(k)) { const t = build(s, k, memo); if (t !== s) { s = t; break; } }
  }
  if (raising < 1 + s.tier && !saving) {
    const first = needsFor(s, s.tier + 1).some(n => n.now < n.need && /church|hall/.test(n.text));
    const rank = (k: Kind) => (first && (k === 'chapel' || (k === 'hall' && s.tier === 3)) ? 0 : k === 'pele' || k === 'watch' ? 7 : k === 'cottage' ? 6 : k === 'mill' || k === 'bakehouse' || k === 'farm' ? 2 : k === 'hall' ? 5 : 4);
    if (inStore(s, 'stone') >= 6 && (s.tier < 2 || inStore(s, 'slate') >= 4)) for (const b of s.buildings.filter(x => x.up && !x.pile).sort((p, q) => rank(p.kind) - rank(q.kind) || p.level - q.level || p.id - q.id).slice(0, 12)) if (order({ type: 'RAISE', id: b.id })) break;
  }
  return s;
}

