/**
 * The clock. Everybody and everything with work in hand carries the tick it ends (`t1`, `due`), so a
 * tick only touches what falls due. Changes a draft made by `advance`, never the state it was given.
 */
import type { DaleMap } from './maps';
import { homesIn, landOf, quicker, raiseCost, reachedNext } from './growth';
import { roadLoads } from './roads';
import { network, occupied, pathTicks, stepTicks, type Net, type Occupied } from './route';
import { GOES_OUT, errand, inSeason } from './work';
import { drift, deal, meanHeart, michaelmasDues, payWages, roadOpen, takeUpHolding } from './manor';
import { lookRound, makeUpAccount } from './account';
import { ate, groundByHand, dealtWith, keepBook, madeBy, payDay, tookIn } from './review';
import { money } from './money';
import { cropOf } from './farm';
import { busyHands, findWork, hasWork, totalHands, inStore, isStore, lacking, receive, sendGoods, setDown, storesNear } from './logistics';
import {
  ACT_TICKS, an, ALE_SHARE, BRINGS, BUILD_TICKS, CARRIER_REST, CARRIER_REST_SHORT, CHAPTER_END, DIFFICULTY, FLAG_CAP, FOOD, GOODS, someOf, HUNGRY_AGAIN, IDLE_EVERY, LEVEL_NAME, RECIPES, TIERS,
  INCOMERS_EVERY, GRIDLOCK_TRIES, JAM_TRIES, LOGISTICS_EVERY, MEAL_EVERY, OFFROAD_STEP, PACKMEN_AT, POTTAGE_EVERY, QUERN, RULES, SEASON, SHUT_SAVES, TREE_GROWS,
  YEAR, plagueOf, seasonOf,
} from './rules';
import { roll, seedFromString } from './rng';
import { checkObjectives } from './objectives';
import { copyGuard, copyWar, isTower } from './warrules';
import { STORY, landing } from './pielbase';
import { CHAPTERS, chapterTick, closesAt, copySaga, endOf, judge, reached } from './chapters';
import { copyField } from './battle';
import { away, copyMarch } from './bosworth';
import { copyFamily, familyYear, headGives } from './family';
import { guardQuarter, guardYear, hasMenOut, homeless } from './warmen';
import type { Building, Carrier, GameState, Good, Road, Tone, Walker } from './types';

/** A copy deep enough to change: every object the clock writes to is new; paths and field lists are shared. */
export function draft(s: GameState): GameState {
  const book = {} as GameState['book'];
  for (const g of GOODS) book[g] = { ...s.book[g] };
  return {
    ...s,
    saplings: s.saplings.slice(),
    rocks: s.rocks.slice(),
    flags: s.flags.map(f => ({ ...f, goods: f.goods.slice() })),
    roads: s.roads.map(r => ({ ...r, c: r.c && { ...r.c } })),
    // Nothing is ever kept in a cottage that stands (what it is raised with is in its pile), and there are more of those than of anything: the empty shelf is not copied.
    buildings: s.buildings.map(b => (b.kind === 'cottage' && b.up ? { ...b, pile: b.pile && { ...b.pile }, out: b.out.slice() } : { ...b, stock: { ...b.stock }, pile: b.pile && { ...b.pile }, out: b.out.slice() })),
    walkers: s.walkers.map(w => ({ ...w })),
    book,
    news: s.news.slice(),
    chapter: { ...s.chapter, met: s.chapter.met.slice() },
    purse: { ...s.purse },
    terms: { ...s.terms },
    trade: { ...s.trade },
    idle: s.idle.map(l => ({ ...l })),
    accounts: s.accounts.slice(),
    guard: s.guard && copyGuard(s.guard),
    war: s.war && copyWar(s.war),
    saga: s.saga && copySaga(s.saga),
    family: s.family && copyFamily(s.family),
    field: s.field && copyField(s.field),
    march: s.march && copyMarch(s.march),
  };
}

export function tell(s: GameState, text: string, tone: Tone = 'plain'): void {
  s.news.push({ tick: s.tick, text, tone });
  if (s.news.length > 40) s.news.splice(0, s.news.length - 40);
}

const dice = (s: GameState, n: number): number => {
  const r = roll(s.rng, n);
  s.rng = r.seed;
  return r.value;
};

/** Ticks to build in one load: fewer under a head who knows the work. */
const buildTicks = (s: GameState) => Math.floor((BUILD_TICKS * (100 - headGives(s, 'build'))) / 100);

export { inStore };
export const isHome = (b: Building) => b.kind === 'cottage' && b.up && b.adults > 0;
export const households = homesIn;
export const foodInStore = (s: GameState) => s.buildings.filter(isStore).reduce((n, b) => n + FOOD.reduce((t, g) => t + b.stock[g], 0), 0);

// ---------------------------------------------------------------------------------------------
// Carriers.

function walkCarrier(s: GameState, m: DaleMap, r: Road, c: Carrier, to: number, working: boolean): void {
  c.to = to;
  c.stuck = false;
  const next = c.i + Math.sign(to - c.i);
  const t = stepTicks(m, r.path[c.i], r.path[next], r.track);
  c.t0 = s.tick;
  c.t1 = s.tick + t;
  if (working) { r.w1 += t; c.busy = s.tick; }
}

/**
 * The load at a flag that takes this road next: the first there, but that in a grown dale of the story what somebody is building with goes before what is only going into store.
 * On a path that is never empty the last loads for a house were left lying for years.
 */
function loadFor(s: GameState, net: Net, r: Road, flag: number): number {
  const goods = net.flag(flag)!.goods;
  if (s.saga && s.setup.growth) {
    const k = goods.findIndex(l => { const b = net.building(l.to); return !!b && (!b.up || b.pile !== null) && net.way(flag, l)?.id === r.id; });
    if (k >= 0) return k;
  }
  return goods.findIndex(l => net.way(flag, l)?.id === r.id);
}

function carrierDue(s: GameState, m: DaleMap, net: Net, r: Road): void {
  const c = r.c!;
  const last = r.path.length - 1;
  if (c.i !== c.to) {
    c.i += Math.sign(c.to - c.i);
    // Only a step that ends at an end, or in the middle with nothing to do, needs a thought.
    if (c.i !== c.to) return walkCarrier(s, m, r, c, c.to, c.load !== null || c.second !== null || c.to === 0 || c.to === last);
  }
  const wait = (t: number) => { c.t0 = s.tick; c.t1 = s.tick + t; };
  const atEnd = c.i === 0 || c.i === last;
  if (atEnd) {
    const here = net.flag(c.i === 0 ? r.a : r.b)!;
    const far = c.i === 0 ? last : 0;
    // Set down what he carries: the pony's load first, then his own.
    for (const slot of ['second', 'load'] as const) {
      const l = c[slot];
      if (!l) continue;
      const b = net.building(l.to);
      if (b && b.flag === here.id) { receive(b, l.g); c[slot] = null; }
      else if (b && net.next(here.id, b.flag)?.id === r.id) return walkCarrier(s, m, r, c, far, true); // the way changed under him
      else if (here.goods.length < FLAG_CAP || c.jam >= (s.setup.growth ? JAM_TRIES : GRIDLOCK_TRIES)) { c.jam = 0; here.goods.push(net.laid(here.id, l)); c[slot] = null; }
      else {
        // A full flag: he can still change loads with it, if it holds one going his way.
        const k = loadFor(s, net, r, here.id);
        if (k < 0) { c.stuck = true; c.jam++; r.w1 += 5; c.busy = s.tick; return wait(5); }
        c.jam = 0;
        const take = here.goods[k];
        // What he sets down waits its turn behind the rest: put where the other lay, it went before all that had lain there longer.
        if (s.saga && s.setup.growth) { here.goods.splice(k, 1); here.goods.push(net.laid(here.id, l)); } else here.goods[k] = net.laid(here.id, l);
        c[slot] = take;
        return walkCarrier(s, m, r, c, far, true);
      }
    }
    const k = loadFor(s, net, r, here.id);
    if (k >= 0) {
      c.load = here.goods.splice(k, 1)[0];
      const more = r.pony ? loadFor(s, net, r, here.id) : -1;
      if (more >= 0) c.second = here.goods.splice(more, 1)[0];
      return walkCarrier(s, m, r, c, far, true);
    }
    if (loadFor(s, net, r, c.i === 0 ? r.b : r.a) >= 0) return walkCarrier(s, m, r, c, far, true);
    c.stuck = false;
    const mid = last >> 1;
    if (mid !== c.i) return walkCarrier(s, m, r, c, mid, false);
    return wait(5);
  }
  // Waiting in the middle.
  const a = loadFor(s, net, r, r.a) >= 0;
  const b = loadFor(s, net, r, r.b) >= 0;
  if (a || b) return walkCarrier(s, m, r, c, a && (!b || c.i * 2 <= last) ? 0 : last, true);
  // In a dale with growth, a quiet path gives its carrier up at once when somebody else wants a hand.
  const rested = s.tick - c.busy;
  if (rested >= CARRIER_REST || (rested >= CARRIER_REST_SHORT && s.setup.growth && busyHands(s) >= totalHands(s))) { r.c = null; return; }
  wait(5);
}

// ---------------------------------------------------------------------------------------------
// People walking.

function arrive(s: GameState, m: DaleMap, net: Net, w: Walker): void {
  const gone = () => { s.walkers = s.walkers.filter(x => x !== w); };
  if (w.role === 'carrier') {
    gone();
    const r = net.road(w.to);
    if (!r || r.c) return;
    const node = w.path[w.path.length - 1];
    r.c = { i: r.path[0] === node ? 0 : r.path.length - 1, to: 0, t0: s.tick, t1: s.tick + 1, load: null, second: null, busy: s.tick, stuck: false, jam: 0 };
    r.c.to = r.c.i;
    return;
  }
  const b = net.building(w.to);
  if (w.role === 'builder' || w.role === 'worker') {
    gone();
    if (b?.up && b.pile && w.role === 'builder') {
      b.mason = 1;
      b.masonAt = s.tick + buildTicks(s) * GOODS.reduce((n, g) => n + (raiseCost(b, b.level + 1)[g] ?? 0), 0);
      return;
    }
    if (b && b.up === (w.role === 'worker')) { b.staff++; if (b.staff === 1) b.due = s.tick + 1; }
    return;
  }
  if (!b) return gone();
  if (w.role === 'out') {
    if (!w.act) {
      w.act = true;
      w.t0 = s.tick;
      w.t1 = s.tick + quicker(ACT_TICKS[b.kind] ?? 60, b.level);
      return;
    }
    const node = w.path[w.path.length - 1];
    if (b.kind === 'woodcutter') s.trees = `${s.trees.slice(0, node)}0${s.trees.slice(node + 1)}`;
    if (b.kind === 'quarry') s.rocks = s.rocks.map(r => (r[0] === node ? [r[0], r[1] - 1] as [number, number] : r)).filter(r => r[1] > 0);
    if (b.kind === 'coppice') s.saplings.push([node, s.tick + TREE_GROWS]);
    w.role = 'back';
    w.act = false;
    w.path = w.path.slice().reverse();
    w.i = 0;
    w.t0 = s.tick;
    w.t1 = s.tick + OFFROAD_STEP;
    return;
  }
  gone();
  b.due = s.tick + 1;
  const brings = BRINGS[b.kind];
  const g = brings ? brings[b.turn % brings.length] : RULES[b.kind].gives;
  if (brings) b.turn = (b.turn + 1) % brings.length;
  if (g) { b.out.push(g); s.book[g].made++; madeBy(s, b, g); }
}

function walkerDue(s: GameState, m: DaleMap, net: Net, w: Walker): void {
  if (w.act || w.i >= w.path.length - 1) return arrive(s, m, net, w);
  w.i++;
  if (w.i >= w.path.length - 1) return arrive(s, m, net, w);
  const road = w.role !== 'out' && w.role !== 'back';
  w.t0 = s.tick;
  w.t1 = s.tick + (road ? stepTicks(m, w.path[w.i], w.path[w.i + 1]) : OFFROAD_STEP);
}

// ---------------------------------------------------------------------------------------------
// Workplaces.

function buildingDue(s: GameState, m: DaleMap, net: Net, occ: () => Occupied, b: Building): void {
  const again = (t: number) => { b.due = s.tick + t; };
  if (!b.up) {
    // The builder lays one unit of material at a time, as it comes.
    const cost = RULES[b.kind].cost;
    const total = GOODS.reduce((n, g) => n + (cost[g] ?? 0), 0);
    const here = GOODS.reduce((n, g) => n + b.stock[g], 0);
    if (b.due > 0 && b.sown === 1) { b.done++; b.sown = 0; b.w1 += buildTicks(s); }
    if (b.done >= total) return finish(s, b);
    if (b.done < here) { b.sown = 1; return again(buildTicks(s)); }
    return again(10);
  }
  // What it has made goes out before anything more is begun.
  while (b.out.length) {
    if (!setDown(s, net, b, b.out[0])) {
      // Where there may be war, and in the first chapter of the story, corn is got in to the farm's own barn and waits there for the carriers: a harvest is lost
      // for want of reapers and nothing else, and what a levy costs it can be told beforehand.
      if ((s.guard || (s.setup.size === 'lakes' && s.tick < CHAPTER_END)) && b.kind === 'farm' && b.staff > 0 && b.on && hasWork(s, b)) break;
      return again(5);
    }
    b.out.shift();
  }
  if (b.staff < 1) { b.due = -1; return; }
  if (!b.on || !inSeason(b, s.tick)) return again(20);
  if (GOES_OUT.has(b.kind)) {
    if (s.walkers.some(w => (w.role === 'out' || w.role === 'back') && w.to === b.id)) { b.due = -1; return; }
    const path = errand(s, m, occ(), b);
    if (!path) return again(100);
    s.walkers.push({ id: s.nextId++, role: 'out', to: b.id, path, i: 0, t0: s.tick, t1: s.tick + OFFROAD_STEP, act: false });
    b.w1 += (path.length - 1) * OFFROAD_STEP * 2 + quicker(ACT_TICKS[b.kind] ?? 0, b.level);
    b.due = -1;
    return;
  }
  if (b.kind === 'farm') return farmDue(s, b, again);
  const recipe = RECIPES[b.kind];
  if (!recipe) { b.due = -1; return; }
  // `sown` marks a piece of work in hand at the saw, the stones or the oven.
  if (b.sown === 1) {
    b.sown = 0;
    if (b.kind === 'stable') s.ponies++;
    else {
      const g = b.kind === 'smithy' ? b.make : recipe.out[b.turn % recipe.out.length];
      if (recipe.out.length > 1) b.turn = (b.turn + 1) % recipe.out.length;
      b.out.push(g);
      s.book[g].made++;
      madeBy(s, b, g);
    }
    return again(1);
  }
  if (lacking(b) || (b.kind === 'stable' && s.ponies >= s.roads.length)) { if (!b.eat) b.eat = s.tick; return again(10); }
  if (recipe.fuel) {
    // `reaped` counts the batches left in the last load of fuel or feed.
    if (b.reaped < 1) {
      b.stock[recipe.fuel.good]--;
      s.book[recipe.fuel.good].used++;
      b.reaped = recipe.fuel.per;
    }
    b.reaped--;
  }
  b.eat = 0;
  if (recipe.in) { b.stock[recipe.in] -= recipe.n; s.book[recipe.in].used += recipe.n; }
  b.sown = 1;
  // Half the hands, half the pace; a better building, a better one.
  const t = quicker(Math.floor((recipe.ticks * RULES[b.kind].staff) / b.staff), b.level);
  b.w1 += t;
  again(t);
}

/** The masons are done: a level better, on the same spot. */
function raised(s: GameState, b: Building): void {
  for (const g of GOODS) s.book[g].used += b.pile![g];
  b.level++;
  b.pile = null;
  b.mason = 0;
  b.masonAt = 0;
  tell(s, `The ${b.kind === 'chapel' && b.level === 2 ? 'chapel is raised to a church' : `${RULES[b.kind].name.toLowerCase().replace('austhwaite ', '')} is raised: ${LEVEL_NAME[b.level].toLowerCase()}`}.`, 'good');
}

/** Ponies go where the need is greatest, and come off a path that has gone quiet at the turn of a season. */
function placePonies(s: GameState, net: Net): void {
  let free = s.ponies - s.roads.filter(r => r.pony).length;
  if (free <= 0) return;
  const load = roadLoads(s, net);
  const want = s.roads.filter(r => !r.pony).map(r => ({ r, l: load(r) })).filter(x => x.l.level !== 'light').sort((p, q) => q.l.share + q.l.waiting * 8 - p.l.share - p.l.waiting * 8 || p.r.id - q.r.id);
  for (const { r } of want) { if (free <= 0) return; r.pony = true; free--; }
}

function finish(s: GameState, b: Building): void {
  for (const g of GOODS) { s.book[g].used += b.stock[g]; b.stock[g] = 0; }
  b.up = true;
  b.staff = 0;
  b.due = -1;
  b.sown = 0;
  b.done = 0;
  b.w1 = 0;
  b.reaped = 0;
  if (b.masonAt > 0) { rebuilt(s, b); return; }
  b.eat = 0;
  tell(s, b.kind === 'pele' ? 'The pele tower is built. There is somewhere to go now when the beacon is lit.' : b.kind === 'cottage' ? 'A new cottage stands ready for a household.' : b.kind === 'bridge' ? 'The bridge stands. The river is no longer in the way.' : `The ${RULES[b.kind].name.toLowerCase()} is built.`, 'good');
}

/** What raiders burnt stands again. Those who had camped beside it have a roof. */
function rebuilt(s: GameState, b: Building): void {
  b.masonAt = 0;
  tell(s, b.adults > 0 ? 'A burnt cottage has its roof again, and its people are under it.' : `The burnt ${RULES[b.kind].name.toLowerCase()} stands again.`, 'good');
}

function farmDue(s: GameState, b: Building, again: (t: number) => void): void {
  const season = seasonOf(s.tick);
  if (season === 0 && b.sown < b.fields.length) {
    // Sowing: a field at a time, two hands twice as fast as one.
    b.sown++;
    const t = Math.floor(70 / b.staff) + 10;
    b.w1 += t;
    return again(t);
  }
  if (season === 2 && b.reaped < cropOf(b, s.harvest)) {
    b.reaped++;
    b.out.push(b.crop);
    s.book[b.crop].made++;
    madeBy(s, b, b.crop);
    const t = Math.floor(50 / b.staff);
    b.w1 += t;
    return again(t);
  }
  again(20);
}

// ---------------------------------------------------------------------------------------------
// Households.

function householdDue(s: GameState, m: DaleMap, b: Building): void {
  if (s.tick >= b.eat) {
    // Every household under the roof eats, or none is said to have.
    const stores = storesNear(s, m, b.node);
    const plenty = stores.reduce((n, st) => n + FOOD.reduce((t, g) => t + st.stock[g], 0), 0) >= b.homes;
    if (plenty) {
      let last: Good = 'bread';
      for (let k = 0; k < b.homes; k++) {
        const from = stores.find(st => FOOD.some(g => st.stock[g] > 0))!;
        last = FOOD.find(g => from.stock[g] > 0)!;
        from.stock[last]--;
        s.book[last].used++;
      }
      ate(s, b.homes, 0);
      // A husbandman's own strip feeds his house half the time.
      b.eat = s.tick + (last === 'meal' ? POTTAGE_EVERY : MEAL_EVERY) * (b.tenure === 'husbandman' ? 2 : 1);
      b.hungry = 0;
      b.health = Math.min(100, b.health + (last === 'meal' ? 8 : 25));
    } else if (s.setup.size === 'lakes' && stores.reduce((n, st) => n + st.stock.oats, 0) >= b.homes * QUERN) {
      // Nobody in the story starves beside his own corn. It is ground at the hearth, on a quern, and half of it is lost in the doing.
      for (let left = b.homes * QUERN; left > 0;) { const from = stores.find(st => st.stock.oats > 0)!; const k = Math.min(left, from.stock.oats); from.stock.oats -= k; left -= k; }
      s.book.oats.used += b.homes * QUERN;
      groundByHand(s, b.homes * QUERN);
      b.eat = s.tick + POTTAGE_EVERY * (b.tenure === 'husbandman' ? 2 : 1);
      b.hungry = 0;
      const text = `There is corn in store and nothing made of it. People are grinding it by hand, ${QUERN} loads of oats to a meal.`;
      if (!s.news.some(n => n.text === text)) tell(s, text, 'bad');
    } else {
      b.hungry++;
      b.eat = s.tick + HUNGRY_AGAIN;
      if (b.hungry > 1) b.health -= 12;
      if (b.hungry === 1) tell(s, 'A household has found the food store empty.', 'bad');
    }
  }
  if (s.tick >= b.fire) {
    const stores = storesNear(s, m, b.node);
    let cold = false;
    // Two households under one roof share a hearth: a raised cottage saves fuel as well as ground.
    for (let k = 0; k < Math.ceil(b.homes / 2) && !cold; k++) {
      const from = stores.find(st => st.stock.peat > 0) ?? stores.find(st => st.stock.timber > 0);
      if (!from) { cold = true; break; }
      const g = from.stock.peat > 0 ? 'peat' : 'timber';
      from.stock[g]--;
      s.book[g].used++;
    }
    b.fire += YEAR;
    b.cold = cold;
    if (cold) {
      b.health -= 40;
      ate(s, 0, b.homes);
      tell(s, 'A household has no fuel for the winter.', 'bad');
    }
  }
  // Nobody goes while a man of the house is at the levy: they wait for him.
  if (b.health <= 0 && hasMenOut(s, b.id)) b.health = 1;
  if (b.health <= 0) {
    b.adults = 0;
    b.homes = 0;
    b.health = 0;
    tell(s, 'A household has left the dale, cold or hungry.', 'bad');
  }
}

function incomers(s: GameState): void {
  const c = s.chapter;
  // Nor to one where raiders do as they please.
  if (s.guard?.shy && s.tick < s.guard.shy) return;
  // Nor to one with a siege in it.
  if (s.guard && s.buildings.some(b => isTower(b) && b.eat > 0)) return;
  if (s.setup.pestilence && (c.stage === 'sick' || (c.stage === 'after' && s.tick < plagueOf(s).again) || (c.stage === 'warned' && c.choice === 'shut'))) return;
  // A hamlet draws one household at a time; a place of note draws more.
  for (let k = 0; k <= s.tier; k++) {
    const room = s.buildings.find(b => b.kind === 'cottage' && b.up && b.homes < b.level);
    if (!room || foodInStore(s) * 2 < households(s) + 1) return;
    // Nobody moves to a dale with a bad name.
    if (s.setup.manor && meanHeart(s) < 40) return;
    const grown = 2 + dice(s, 2);
    settle(s, room, grown);
    takeUpHolding(s);
    tookIn(s, room, grown);
    tell(s, 'A household has taken the empty cottage.', 'good');
  }
}

export function settle(s: GameState, b: Building, adults: number): void {
  // A second household under a raised roof joins the first on its terms.
  b.homes++;
  if (b.homes > 1) { b.adults += adults; s.chapter.peak = Math.max(s.chapter.peak, households(s)); return; }
  b.adults = adults;
  b.health = 80;
  b.hungry = 0;
  b.cold = false;
  b.tenure = 'cottar';
  b.since = s.tick;
  b.heart = 60;
  b.eat = s.tick + MEAL_EVERY / 2 + dice(s, 400);
  const y = Math.floor(s.tick / YEAR);
  const winter = y * YEAR + 3 * SEASON;
  b.fire = (s.tick < winter ? winter : winter + YEAR) + dice(s, 300);
  s.chapter.peak = Math.max(s.chapter.peak, households(s));
}

// ---------------------------------------------------------------------------------------------
// The year.

/** So many loads out of the stores, wherever they are. */
function takeFrom(s: GameState, g: Good, n: number): void {
  for (const b of s.buildings) if (isStore(b)) { const k = Math.min(n, b.stock[g]); b.stock[g] -= k; n -= k; }
}

/** A quarter day on the manor: wages, then what each household makes of its lot. */
function quarterDay(s: GameState): void {
  if (!s.setup.manor) return;
  payDay(s);
  const short = payWages(s);
  if (short > 0) tell(s, `The strongbox was ${money(short)} short of the wages.`, 'bad');
  if (s.setup.growth) {
    const share = Math.ceil(households(s) / ALE_SHARE);
    s.ale = inStore(s, 'ale') >= share;
    if (s.ale) { takeFrom(s, 'ale', share); s.book.ale.used += share; }
  }
  guardQuarter(s);
  for (const b of drift(s)) {
    if (hasMenOut(s, b.id)) continue;
    b.adults = 0;
    b.homes = 0;
    b.health = 0;
    tell(s, 'A household has packed up and gone, sick of its terms.', 'bad');
  }
}

/** The packmen's tale, in the autumn of 1346, when Sir Thomas Lathom was alive to be talked of. */
const TALE_AT = YEAR + 2 * SEASON + PACKMEN_AT;
function packmen(s: GameState): void {
  if (!s.setup.manor || !roadOpen(s)) return;
  const d = deal(s);
  dealtWith(s, d);
  const list = (x: [Good, number][]) => x.map(([g, n]) => someOf(n, g)).join(', ');
  if (s.setup.mode === 'story' && s.tick === TALE_AT) tell(s, 'A packman has a tale from Lathom: a lord with no son, an eagle’s nest, and a child found crying under it. His lady believes it.');
  if (d.sold.length) tell(s, `The packmen took ${list(d.sold)} for ${money(d.got)}.`, 'good');
  if (d.bought.length) tell(s, `The packmen left ${list(d.bought)} for ${money(d.spent)}.`);
}

/** The year's harvest where there may be war: 3 poor, 4 fair, 5 good. */
export const weatherOf = (s: Pick<GameState, 'seed' | 'setup'>, year: number): number => (s.setup.weather ? [3, 4, 4, 4, 5][roll(seedFromString(`${s.seed}/weather/${year}`), 5).value] : 4);
function newSeason(s: GameState): void {
  const season = seasonOf(s.tick);
  quarterDay(s);
  for (const r of s.roads) { r.w0 = r.w1; r.w1 = 0; }
  for (const b of s.buildings) { b.w0 = b.w1; b.w1 = 0; }
  if (season === 0) {
    guardYear(s);
    if (s.family) familyYear(s);
    // Where there may be war the weather is the year's own, the same for the whole valley, and no order can change it.
    s.harvest = s.guard ? weatherOf(s, Math.floor(s.tick / YEAR)) : s.setup.weather ? [3, 4, 4, 4, 5][dice(s, 5)] : 4;
    for (const b of s.buildings) if (b.kind === 'farm' && b.up) { b.sown = 0; b.reaped = 0; }
  }
  if (season === 2) {
    if (s.setup.manor) michaelmasDues(s);
    makeUpAccount(s);
    if (s.owed > 0) tell(s, `The king is still owed ${money(s.owed)}.`, 'bad');
    tell(s, `Michaelmas, ${s.accounts[s.accounts.length - 1].year}. The reeve has his account ready.`);
  }
  if (season === 1 && s.setup.weather && s.harvest !== 4) {
    tell(s, s.harvest < 4 ? 'A wet summer. The harvest will be poor: a quarter down.' : 'A fine summer. The harvest will be good: a quarter up.', s.harvest < 4 ? 'bad' : 'good');
  }
  if (s.setup.growth && s.ponies) {
    if (season === 3) {
      const fed = Math.min(s.ponies, inStore(s, 'hay'));
      takeFrom(s, 'hay', fed);
      s.book.hay.used += fed;
      if (fed < s.ponies) tell(s, `${s.ponies - fed} ${s.ponies - fed === 1 ? 'pony' : 'ponies'} turned off the dale: there was no hay to winter them.`, 'bad');
      s.ponies = fed;
    }
    let kept = 0;
    for (const r of s.roads) if (r.pony) { if (kept < s.ponies && r.w0 * 4 >= SEASON) kept++; else r.pony = false; }
  }
  if (season === 3) {
    const farms = s.buildings.filter(b => b.kind === 'farm' && b.up && cropOf(b, s.harvest) > b.reaped);
    const lost = farms.reduce((n, b) => n + cropOf(b, s.harvest) - b.reaped, 0);
    // Reapers with a cut load still at the door were not short of hands: the path could not take it from them.
    const held = farms.filter(b => b.staff > 0 && b.out.length > 0).reduce((n, b) => n + cropOf(b, s.harvest) - b.reaped, 0);
    if (lost > 0) tell(s, `${lost} ${lost === 1 ? 'load' : 'loads'} of corn stood unreaped and rotted. ${held * 2 > lost ? 'The reapers stood waiting, with the path from the farm full of what they had cut.' : 'There were not the hands to bring it all in.'}`, 'bad');
  }
}

/** The pestilence: word of it, the year of it, and the end of the chapter. */
function plague(s: GameState): void {
  const c = s.chapter;
  const p = plagueOf(s);
  if (c.stage === 'before' && s.tick >= p.warned) {
    c.stage = 'warned';
    tell(s, p.milder ? 'Packmen bring word that the pestilence is abroad again.' : 'Packmen bring word of a great pestilence, in the south now and moving.', 'bad');
  }
  if (c.stage === 'warned' && s.tick >= p.from) {
    c.stage = 'sick';
    tell(s, 'The pestilence is in the dale.', 'bad');
  }
  if (c.stage === 'sick') {
    if (s.tick >= p.to) {
      c.stage = 'after';
      tell(s, c.dead ? `The sickness has passed. ${c.dead} of the dale’s grown hands ${c.dead === 1 ? 'is' : 'are'} dead.` : 'The sickness has passed, and nobody here has died of it.', 'plain');
    } else {
      // Each household is visited once in the two seasons, on its own day.
      const homes = s.buildings.filter(b => b.kind === 'cottage' && b.up);
      const span = p.to - p.from;
      for (const [i, b] of homes.entries()) {
        if (Math.floor((span * (i + 1)) / (homes.length + 1)) + p.from !== s.tick || b.adults === 0) continue;
        const odds = DIFFICULTY[s.setup.difficulty].death - p.milder - (c.choice === 'shut' ? SHUT_SAVES : 0) - (b.health >= 80 ? 6 : 0);
        let died = 0;
        for (let k = 0; k < b.adults; k++) if (dice(s, 100) < odds) died++;
        if (!died) continue;
        b.adults -= died;
        b.homes = Math.min(b.homes, b.adults);
        c.dead += died;
        tell(s, b.adults === 0 ? 'A whole household has died.' : `${died === 1 ? 'One' : 'Two'} dead in a cottage.`, 'bad');
      }
    }
  }
}

/** The clock waits on the player's word. */
export const waits = (s: GameState): boolean => (s.chapter.stage === 'warned' && s.chapter.choice === null) || !!s.saga?.ask || away(s) || landing(s);

function endCheck(s: GameState): void {
  if (households(s) === 0) {
    s.status = 'ended';
    s.result = 'lost';
    tell(s, 'The last household has gone. The dale is empty.', 'bad');
    return;
  }
  if (s.saga) {
    const g = s.saga;
    const c = CHAPTERS[g.chapter - 1];
    if (g.done || s.tick < endOf(c)) return;
    s.status = 'ended';
    s.result = judge(s);
    g.past.push({ chapter: c.no, result: s.result, tick: s.tick, households: households(s), silver: s.silver, manors: s.holds?.length ?? 0, met: s.chapter.met.slice(), reached: reached(s) });
    if (c.no >= STORY) g.done = true;
    tell(s, `${closesAt(c)}. ${c.title}: the chapter closes.`, 'good');
    return;
  }
  if (s.setup.mode === 'story' && s.result === null && s.tick >= CHAPTER_END) {
    const n = households(s);
    s.status = 'ended';
    s.result = n >= DIFFICULTY[s.setup.difficulty].goal ? 'thriving' : n >= 5 ? 'held' : 'faded';
    tell(s, 'Lady Day, 1351. The first chapter closes.', 'good');
  }
}

/** One house's dale `ticks` later: realm.ts runs the valley. Stops early if the chapter ends or a choice must be made. */
export function run(before: GameState, ticks: number): GameState {
  const s = draft(before);
  keepBook(s);
  let m = landOf(s);
  let net = network(s);
  let occ: Occupied | null = null;
  const occupiedNow = () => (occ ??= occupied(s));
  for (let i = 0; i < ticks; i++) {
    s.tick++;
    if (s.tick % SEASON === 0) newSeason(s);
    if (s.setup.pestilence && s.chapter.stage !== 'after') plague(s);
    for (const w of s.walkers.slice()) if (w.t1 <= s.tick) walkerDue(s, m, net, w);
    for (const r of s.roads) if (r.c && r.c.t1 <= s.tick) carrierDue(s, m, net, r);
    for (const b of s.buildings) {
      if (b.due >= 0 && b.due <= s.tick) {
        const was = b.up;
        buildingDue(s, m, net, occupiedNow, b);
        if (b.kind === 'bridge' && b.up && !was) {
          // The ground has changed: paths over it are quicker from this moment.
          m = landOf(s);
          for (const r of s.roads) r.len = pathTicks(m, r.path, r.track);
          net = network(s);
        }
      }
      if (b.mason && b.masonAt <= s.tick) raised(s, b);
      if (b.adults > 0 && (b.eat <= s.tick || b.fire <= s.tick)) householdDue(s, m, b);
    }
    if (s.saplings.length && s.saplings.some(p => p[1] <= s.tick)) {
      const grown = s.saplings.filter(p => p[1] <= s.tick).map(p => p[0]);
      s.saplings = s.saplings.filter(p => p[1] > s.tick);
      for (const n of grown) s.trees = `${s.trees.slice(0, n)}1${s.trees.slice(n + 1)}`;
    }
    if (s.tick % LOGISTICS_EVERY === 0) {
      sendGoods(s, net);
      findWork(s, m, net);
      checkObjectives(s);
    }
    if (s.tick % IDLE_EVERY === 0) {
      // The reeve's tally is for whoever reads his account. In the story nobody reads a neighbour's, and three grown dales of them would be felt.
      if (!s.seat || s.setup.size !== 'lakes') lookRound(s, net);
      if (s.setup.growth) {
        placePonies(s, net);
        while (reachedNext(s)) { s.tier++; tell(s, `The dale is ${an(TIERS[s.tier].toLowerCase())} now. There is more that can be built, and higher that it can be raised.`, 'good'); }
      }
    }
    if (s.tick % SEASON === PACKMEN_AT) packmen(s);
    if (s.tick % INCOMERS_EVERY === 0) { homeless(s); incomers(s); }
    if (s.saga) chapterTick(s);
    endCheck(s);
    if (s.status !== 'active' || waits(s)) break;
  }
  return s;
}
