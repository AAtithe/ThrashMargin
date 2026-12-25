/**
 * The clock. Everybody and everything with work in hand carries the tick it ends (`t1`, `due`), so a
 * tick only touches what falls due. Changes a draft made by `advance`, never the state it was given.
 */
import { mapFor, type DaleMap } from './maps';
import { network, occupied, stepTicks, type Net, type Occupied } from './route';
import { errand, inSeason } from './work';
import { drift, deal, meanHeart, michaelmasDues, payWages, roadOpen, takeUpHolding } from './manor';
import { lookRound, makeUpAccount } from './account';
import { money } from './money';
import { cropOf } from './farm';
import { findWork, inStore, isStore, workedGood, sendGoods, setDown, storesNear } from './logistics';
import {
  ACT_TICKS, BREAD_PER_PEAT, BUILD_TICKS, CARRIER_REST, CHAPTER_END, DIFFICULTY, FLAG_CAP, FOOD, GOODS, HUNGRY_AGAIN, IDLE_EVERY,
  INCOMERS_AGAIN, INCOMERS_EVERY, LOGISTICS_EVERY, MEAL_EVERY, OFFROAD_STEP, PACKMEN_AT, POTTAGE_EVERY, RULES, SEASON, SHUT_SAVES, SICK_FROM, SICK_TO, TREE_GROWS,
  WARNED_AT, WORK_TICKS, YEAR, seasonOf,
} from './rules';
import { roll } from './rng';
import { checkObjectives } from './objectives';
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
    buildings: s.buildings.map(b => ({ ...b, stock: { ...b.stock }, out: b.out.slice() })),
    walkers: s.walkers.map(w => ({ ...w })),
    book,
    news: s.news.slice(),
    chapter: { ...s.chapter, met: s.chapter.met.slice() },
    purse: { ...s.purse },
    terms: { ...s.terms },
    trade: { ...s.trade },
    idle: s.idle.map(l => ({ ...l })),
    accounts: s.accounts.slice(),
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

export { inStore };
export const isHome = (b: Building) => b.kind === 'cottage' && b.up && b.adults > 0;
export const households = (s: GameState) => s.buildings.filter(isHome).length;
export const foodInStore = (s: GameState) => s.buildings.filter(isStore).reduce((n, b) => n + FOOD.reduce((t, g) => t + b.stock[g], 0), 0);

// ---------------------------------------------------------------------------------------------
// Carriers.

function walkCarrier(s: GameState, m: DaleMap, r: Road, c: Carrier, to: number, working: boolean): void {
  c.to = to;
  c.stuck = false;
  const next = c.i + Math.sign(to - c.i);
  const t = stepTicks(m, r.path[c.i], r.path[next]);
  c.t0 = s.tick;
  c.t1 = s.tick + t;
  if (working) { r.w1 += t; c.busy = s.tick; }
}

/** The first load at a flag that takes this road next. */
function loadFor(net: Net, r: Road, flag: number): number {
  const f = net.flag(flag)!;
  return f.goods.findIndex(l => {
    const b = net.building(l.to);
    return !!b && net.next(flag, b.flag)?.id === r.id;
  });
}

function carrierDue(s: GameState, m: DaleMap, net: Net, r: Road): void {
  const c = r.c!;
  const last = r.path.length - 1;
  if (c.i !== c.to) {
    c.i += Math.sign(c.to - c.i);
    // Only a step that ends at an end, or in the middle with nothing to do, needs a thought.
    if (c.i !== c.to) return walkCarrier(s, m, r, c, c.to, c.load !== null || c.to === 0 || c.to === last);
  }
  const wait = (t: number) => { c.t0 = s.tick; c.t1 = s.tick + t; };
  const atEnd = c.i === 0 || c.i === last;
  if (atEnd) {
    const here = net.flag(c.i === 0 ? r.a : r.b)!;
    const far = c.i === 0 ? last : 0;
    if (c.load) {
      const b = net.building(c.load.to);
      if (b && b.flag === here.id) { b.stock[c.load.g]++; c.load = null; }
      else if (b && net.next(here.id, b.flag)?.id === r.id) return walkCarrier(s, m, r, c, far, true); // the way changed under him
      else if (here.goods.length < FLAG_CAP) { here.goods.push(c.load); c.load = null; }
      else {
        // A full flag: he can still change loads with it, if it holds one going his way.
        const k = loadFor(net, r, here.id);
        if (k < 0) { c.stuck = true; r.w1 += 5; c.busy = s.tick; return wait(5); }
        const take = here.goods[k];
        here.goods[k] = c.load;
        c.load = take;
        return walkCarrier(s, m, r, c, far, true);
      }
    }
    const k = loadFor(net, r, here.id);
    if (k >= 0) {
      c.load = here.goods.splice(k, 1)[0];
      return walkCarrier(s, m, r, c, far, true);
    }
    if (loadFor(net, r, c.i === 0 ? r.b : r.a) >= 0) return walkCarrier(s, m, r, c, far, true);
    c.stuck = false;
    const mid = last >> 1;
    if (mid !== c.i) return walkCarrier(s, m, r, c, mid, false);
    return wait(5);
  }
  // Waiting in the middle.
  const a = loadFor(net, r, r.a) >= 0;
  const b = loadFor(net, r, r.b) >= 0;
  if (a || b) return walkCarrier(s, m, r, c, a && (!b || c.i * 2 <= last) ? 0 : last, true);
  if (s.tick - c.busy >= CARRIER_REST) { r.c = null; return; }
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
    r.c = { i: r.path[0] === node ? 0 : r.path.length - 1, to: 0, t0: s.tick, t1: s.tick + 1, load: null, busy: s.tick, stuck: false };
    r.c.to = r.c.i;
    return;
  }
  const b = net.building(w.to);
  if (w.role === 'builder' || w.role === 'worker') {
    gone();
    if (b && b.up === (w.role === 'worker')) { b.staff++; if (b.staff === 1) b.due = s.tick + 1; }
    return;
  }
  if (!b) return gone();
  if (w.role === 'out') {
    if (!w.act) {
      w.act = true;
      w.t0 = s.tick;
      w.t1 = s.tick + (ACT_TICKS[b.kind] ?? 60);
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
  const g = RULES[b.kind].gives;
  if (g) { b.out.push(g); s.book[g].made++; }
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

const GOES_OUT = new Set(['woodcutter', 'coppice', 'quarry', 'peat', 'fishery']);

function buildingDue(s: GameState, m: DaleMap, net: Net, occ: () => Occupied, b: Building): void {
  const again = (t: number) => { b.due = s.tick + t; };
  if (!b.up) {
    // The builder lays one unit of material at a time, as it comes.
    const cost = RULES[b.kind].cost;
    const total = GOODS.reduce((n, g) => n + (cost[g] ?? 0), 0);
    const here = GOODS.reduce((n, g) => n + b.stock[g], 0);
    if (b.due > 0 && b.sown === 1) { b.done++; b.sown = 0; b.w1 += BUILD_TICKS; }
    if (b.done >= total) return finish(s, b);
    if (b.done < here) { b.sown = 1; return again(BUILD_TICKS); }
    return again(10);
  }
  // What it has made goes out before anything more is begun.
  while (b.out.length) {
    if (!setDown(s, net, b, b.out[0])) return again(5);
    b.out.shift();
  }
  if (b.staff < 1) { b.due = -1; return; }
  if (!b.on || !inSeason(b, s.tick)) return again(20);
  if (GOES_OUT.has(b.kind)) {
    if (s.walkers.some(w => (w.role === 'out' || w.role === 'back') && w.to === b.id)) { b.due = -1; return; }
    const path = errand(s, m, occ(), b);
    if (!path) return again(100);
    s.walkers.push({ id: s.nextId++, role: 'out', to: b.id, path, i: 0, t0: s.tick, t1: s.tick + OFFROAD_STEP, act: false });
    b.w1 += (path.length - 1) * OFFROAD_STEP * 2 + (ACT_TICKS[b.kind] ?? 0);
    b.due = -1;
    return;
  }
  if (b.kind === 'farm') return farmDue(s, b, again);
  const time = WORK_TICKS[b.kind];
  if (!time) { b.due = -1; return; }
  // `sown` marks a piece of work in hand at the saw, the stones or the oven.
  if (b.sown === 1) {
    b.sown = 0;
    const g = RULES[b.kind].gives!;
    b.out.push(g);
    s.book[g].made++;
    return again(1);
  }
  const need = workedGood(b)!;
  const starved = () => { if (!b.eat) b.eat = s.tick; again(10); };
  if (b.stock[need] < 1) return starved();
  if (b.kind === 'bakehouse' && b.reaped < 1) {
    // `reaped` counts the loaves left in the last load of peat.
    if (b.stock.peat < 1) return starved();
    b.stock.peat--;
    s.book.peat.used++;
    b.reaped = BREAD_PER_PEAT;
  }
  if (b.kind === 'bakehouse') b.reaped--;
  b.eat = 0;
  b.stock[need]--;
  s.book[need].used++;
  b.sown = 1;
  // Half the hands, half the pace.
  const t = Math.floor((time * RULES[b.kind].staff) / b.staff);
  b.w1 += t;
  again(t);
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
  b.eat = 0;
  tell(s, b.kind === 'cottage' ? 'A new cottage stands ready for a household.' : `The ${RULES[b.kind].name.toLowerCase()} is built.`, 'good');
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
    b.out.push('oats');
    s.book.oats.made++;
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
    const from = storesNear(s, m, b.node).find(st => FOOD.some(g => st.stock[g] > 0));
    if (from) {
      const g = FOOD.find(k => from.stock[k] > 0)!;
      from.stock[g]--;
      s.book[g].used++;
      // A husbandman's own strip feeds his house half the time.
      b.eat = s.tick + (g === 'meal' ? POTTAGE_EVERY : MEAL_EVERY) * (b.tenure === 'husbandman' ? 2 : 1);
      b.hungry = 0;
      b.health = Math.min(100, b.health + (g === 'meal' ? 8 : 25));
    } else {
      b.hungry++;
      b.eat = s.tick + HUNGRY_AGAIN;
      if (b.hungry > 1) b.health -= 12;
      if (b.hungry === 1) tell(s, 'A household has found the food store empty.', 'bad');
    }
  }
  if (s.tick >= b.fire) {
    const stores = storesNear(s, m, b.node);
    const from = stores.find(st => st.stock.peat > 0) ?? stores.find(st => st.stock.timber > 0);
    b.fire += YEAR;
    if (from) {
      const g = from.stock.peat > 0 ? 'peat' : 'timber';
      from.stock[g]--;
      s.book[g].used++;
      b.cold = false;
    } else {
      b.cold = true;
      b.health -= 40;
      tell(s, 'A household has no fuel for the winter.', 'bad');
    }
  }
  if (b.health <= 0) {
    b.adults = 0;
    b.health = 0;
    tell(s, 'A household has left the dale, cold or hungry.', 'bad');
  }
}

function incomers(s: GameState): void {
  const c = s.chapter;
  if (s.setup.pestilence && (c.stage === 'sick' || (c.stage === 'after' && s.tick < INCOMERS_AGAIN) || (c.stage === 'warned' && c.choice === 'shut'))) return;
  const empty = s.buildings.find(b => b.kind === 'cottage' && b.up && b.adults === 0);
  if (!empty || foodInStore(s) * 2 < households(s) + 1) return;
  // Nobody moves to a dale with a bad name.
  if (s.setup.manor && meanHeart(s) < 40) return;
  settle(s, empty, 2 + dice(s, 2));
  takeUpHolding(s);
  tell(s, 'A household has taken the empty cottage.', 'good');
}

export function settle(s: GameState, b: Building, adults: number): void {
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

/** A quarter day on the manor: wages, then what each household makes of its lot. */
function quarterDay(s: GameState): void {
  if (!s.setup.manor) return;
  const short = payWages(s);
  if (short > 0) tell(s, `The strongbox was ${money(short)} short of the wages.`, 'bad');
  for (const b of drift(s)) {
    b.adults = 0;
    b.health = 0;
    tell(s, 'A household has packed up and gone, sick of its terms.', 'bad');
  }
}

/** The packmen's tale, in the autumn of 1346, when Sir Thomas Lathom was alive to be talked of. */
const TALE_AT = YEAR + 2 * SEASON + PACKMEN_AT;
function packmen(s: GameState): void {
  if (!s.setup.manor || !roadOpen(s)) return;
  const d = deal(s);
  const list = (x: [Good, number][]) => x.map(([g, n]) => `${n} ${g}`).join(', ');
  if (s.setup.mode === 'story' && s.tick === TALE_AT) tell(s, 'A packman has a tale from Lathom: a lord with no son, an eagle’s nest, and a child found crying under it. His lady believes it.');
  if (d.sold.length) tell(s, `The packmen took ${list(d.sold)} for ${money(d.got)}.`, 'good');
  if (d.bought.length) tell(s, `The packmen left ${list(d.bought)} for ${money(d.spent)}.`);
}

function newSeason(s: GameState): void {
  const season = seasonOf(s.tick);
  quarterDay(s);
  for (const r of s.roads) { r.w0 = r.w1; r.w1 = 0; }
  for (const b of s.buildings) { b.w0 = b.w1; b.w1 = 0; }
  if (season === 0) {
    s.harvest = s.setup.weather ? [3, 4, 4, 4, 5][dice(s, 5)] : 4;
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
  if (season === 3) {
    const lost = s.buildings.reduce((n, b) => n + (b.kind === 'farm' && b.up ? cropOf(b, s.harvest) - b.reaped : 0), 0);
    if (lost > 0) tell(s, `${lost} ${lost === 1 ? 'load' : 'loads'} of oats stood unreaped and rotted. The farms were short of hands.`, 'bad');
  }
}

/** The pestilence: word of it, the year of it, and the end of the chapter. */
function plague(s: GameState): void {
  const c = s.chapter;
  if (c.stage === 'before' && s.tick >= WARNED_AT) {
    c.stage = 'warned';
    tell(s, 'Packmen bring word of a great pestilence, in the south now and moving.', 'bad');
  }
  if (c.stage === 'warned' && s.tick >= SICK_FROM) {
    c.stage = 'sick';
    tell(s, 'The pestilence is in the dale.', 'bad');
  }
  if (c.stage === 'sick') {
    if (s.tick >= SICK_TO) {
      c.stage = 'after';
      tell(s, `The sickness has passed. ${c.dead} of the dale’s grown hands are dead.`, 'plain');
    } else {
      // Each household is visited once in the two seasons, on its own day.
      const homes = s.buildings.filter(b => b.kind === 'cottage' && b.up);
      const span = SICK_TO - SICK_FROM;
      for (const [i, b] of homes.entries()) {
        if (Math.floor((span * (i + 1)) / (homes.length + 1)) + SICK_FROM !== s.tick || b.adults === 0) continue;
        const odds = DIFFICULTY[s.setup.difficulty].death - (c.choice === 'shut' ? SHUT_SAVES : 0) - (b.health >= 80 ? 6 : 0);
        let died = 0;
        for (let k = 0; k < b.adults; k++) if (dice(s, 100) < odds) died++;
        if (!died) continue;
        b.adults -= died;
        c.dead += died;
        tell(s, b.adults === 0 ? 'A whole household has died.' : `${died === 1 ? 'One' : 'Two'} dead in a cottage.`, 'bad');
      }
    }
  }
}

function endCheck(s: GameState): void {
  if (households(s) === 0) {
    s.status = 'ended';
    s.result = 'lost';
    tell(s, 'The last household has gone. The dale is empty.', 'bad');
    return;
  }
  if (s.setup.mode === 'story' && s.result === null && s.tick >= CHAPTER_END) {
    const n = households(s);
    s.status = 'ended';
    s.result = n >= DIFFICULTY[s.setup.difficulty].goal ? 'thriving' : n >= 5 ? 'held' : 'faded';
    tell(s, 'Lady Day, 1351. The first chapter closes.', 'good');
  }
}

/** The dale `ticks` later. Stops early if the chapter ends or a choice must be made. */
export function advance(before: GameState, ticks: number): GameState {
  const s = draft(before);
  const m = mapFor(s.seed, s.setup.size);
  const net = network(s);
  let occ: Occupied | null = null;
  const occupiedNow = () => (occ ??= occupied(s));
  for (let i = 0; i < ticks; i++) {
    s.tick++;
    if (s.tick % SEASON === 0) newSeason(s);
    if (s.setup.pestilence && s.chapter.stage !== 'after') plague(s);
    for (const w of s.walkers.slice()) if (w.t1 <= s.tick) walkerDue(s, m, net, w);
    for (const r of s.roads) if (r.c && r.c.t1 <= s.tick) carrierDue(s, m, net, r);
    for (const b of s.buildings) {
      if (b.due >= 0 && b.due <= s.tick) buildingDue(s, m, net, occupiedNow, b);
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
    if (s.tick % IDLE_EVERY === 0) lookRound(s, net);
    if (s.tick % SEASON === PACKMEN_AT) packmen(s);
    if (s.tick % INCOMERS_EVERY === 0) incomers(s);
    endCheck(s);
    if (s.status !== 'active' || (s.chapter.stage === 'warned' && s.chapter.choice === null)) break;
  }
  return s;
}
