/**
 * Goods and hands: what is wanted where, which store sends it, and who is found the work. Run every
 * LOGISTICS_EVERY ticks and whenever a workplace finishes a load.
 */
import { distance } from './lattice';
import type { DaleMap } from './maps';
import { stepTicks, walkByRoad, type Net } from './route';
import { cropOf } from './farm';
import { handsOf } from './manor';
import { homesIn, raiseCost } from './growth';
import { inSeason } from './work';
import { CALL_AHEAD, FLAG_CAP, GOODS, RECIPES, RULES, IDLE_REST, LOGISTICS_EVERY, STORE_OUT_CAP, WORK_TICKS, seasonOf } from './rules';
import { FLEE, count, isTower, roomIn } from './warrules';
import type { Building, Flag, GameState, Good, Kind, Load } from './types';

export const inStore = (s: GameState, g: Good) => { let n = 0; for (const b of s.buildings) if (isStore(b)) n += b.stock[g]; return n; };
export const isStore = (b: Building) => b.kind === 'hall' || (b.kind === 'store' && b.up);

/** Loads of each good already on their way to each building, on flags or on backs. */
export function onTheWay(s: GameState): (building: number, g: Good) => number {
  const n = new Map<number, number>();
  const count = (l: Load) => { const k = l.to * SORTS + PLACE[l.g]; n.set(k, (n.get(k) ?? 0) + 1); };
  for (const f of s.flags) for (const l of f.goods) count(l);
  for (const r of s.roads) if (r.c) { if (r.c.load) count(r.c.load); if (r.c.second) count(r.c.second); }
  return (b, g) => n.get(b * SORTS + PLACE[g]) ?? 0;
}
const SORTS = GOODS.length;
const PLACE = {} as Record<Good, number>;
GOODS.forEach((g, i) => { PLACE[g] = i; });

/** What raising it a level still leaves room for, in the pile beside it. */
const forPile = (b: Building, g: Good) => (b.pile ? raiseCost(b, b.level + 1)[g] ?? 0 : 0);
/** The most of a good a building will hold: what is left to build with, or its working stock and what it is raised with. */
export function wants(b: Building, g: Good): number {
  if (!b.up) return RULES[b.kind].cost[g] ?? 0;
  return (b.on ? RULES[b.kind].takes[g] ?? 0 : 0) + forPile(b, g);
}
export const holds = (b: Building, g: Good) => (isStore(b) && b.up ? 0 : b.stock[g]) + (b.pile ? b.pile[g] : 0);
/** A load comes in at the door: to the pile while it is being raised and short of it, else to the stock. */
export function receive(b: Building, g: Good): void {
  if (b.pile && b.pile[g] < forPile(b, g)) b.pile[g]++;
  // A load that comes to a cottage after it is finished. Its shelves are not copied from tick to tick (draft), so they are made anew.
  else if (b.kind === 'cottage' && b.up) b.stock = { ...b.stock, [g]: b.stock[g] + 1 };
  else b.stock[g]++;
}

/** The goods a building of each kind works on, and those it is built of: what is worth asking about, in the order of GOODS. */
const TAKES = {} as Record<Kind, Good[]>;
const COSTS = {} as Record<Kind, Good[]>;
for (const k of Object.keys(RULES) as Kind[]) { TAKES[k] = GOODS.filter(g => RULES[k].takes[g]); COSTS[k] = GOODS.filter(g => RULES[k].cost[g]); }

/** Buildings in the order they are served: those the player put first, then building sites, then by age. */
export function served(s: GameState): Building[] {
  const by: Building[][] = [[], [], []];
  let last = -1;
  let sorted = true;
  for (const b of s.buildings) { by[b.first ? 0 : b.up ? 2 : 1].push(b); if (b.id < last) sorted = false; last = b.id; }
  // They stand in the list in the order they were begun, but for those that came with land from another house.
  if (!sorted) for (const l of by) l.sort((a, b) => a.id - b.id);
  return [...by[0], ...by[1], ...by[2]];
}

/**
 * The nearest store by road from a flag, or null. A way is as long there as back, so it is asked from the doors, of which there are few and always the same, and not from
 * wherever somebody happens to stand.
 */
export function nearestStore(s: GameState, net: Net, flag: number, stores: readonly Building[] = s.buildings): Building | null {
  let best: Building | null = null;
  let bd = Infinity;
  for (const b of stores) {
    if (!isStore(b)) continue;
    const v = net.to(b.flag).get(flag);
    if (v !== undefined && v < bd) { best = b; bd = v; }
  }
  return best;
}

/** Where a new load should go: to whoever is short of it, else to the nearest store. */
export function destination(s: GameState, net: Net, from: number, g: Good): Building | null {
  let coming: ReturnType<typeof onTheWay> | null = null;
  let best: Building | null = null;
  let bd = Infinity;
  let firstOnly = false;
  for (const b of s.buildings) {
    if ((b.up && !b.pile && !RULES[b.kind].takes[g]) || (b.flag === from && isStore(b))) continue;
    const most = wants(b, g);
    if (holds(b, g) >= most) continue;
    const v = net.to(b.flag).get(from);
    if (v === undefined || holds(b, g) + (coming ??= onTheWay(s))(b.id, g) >= most) continue;
    if (b.first && !firstOnly) { firstOnly = true; best = b; bd = v; }
    else if (b.first === firstOnly && v < bd) { best = b; bd = v; }
  }
  return best ?? nearestStore(s, net, from);
}

/** Send goods out of the stores to every building that is short, nearest store first. */
export function sendGoods(s: GameState, net: Net): void {
  const stores = s.buildings.filter(isStore);
  // Loads whose building has gone, or can no longer be reached, turn back to a store.
  for (const f of s.flags) {
    for (let i = 0; i < f.goods.length; i++) {
      const b = net.building(f.goods[i].to);
      if (b && (b.flag === f.id || net.to(b.flag).has(f.id))) continue;
      const home = nearestStore(s, net, f.id, stores);
      if (home) f.goods[i] = net.laid(f.id, { g: f.goods[i].g, to: home.id });
    }
  }
  const coming = onTheWay(s);
  const sent = new Map<string, number>();
  for (const b of served(s)) {
    for (const g of b.pile ? GOODS : b.up ? TAKES[b.kind] : COSTS[b.kind]) {
      const max = wants(b, g);
      if (!max) continue;
      const key = `${b.id}/${g}`;
      // At a door that is never clear, the store of a grown dale in the story still sends out what somebody is building with.
      const cap = s.saga && s.setup.growth && (!b.up || b.pile) ? FLAG_CAP * 2 : STORE_OUT_CAP;
      while (holds(b, g) + coming(b.id, g) + (sent.get(key) ?? 0) < max) {
        const d = net.to(b.flag);
        let from: Building | null = null;
        let door: Flag | undefined;
        let bd = Infinity;
        for (const st of stores) {
          const v = d.get(st.flag);
          if (v === undefined || v >= bd || st.stock[g] < 1) continue;
          const f = net.flag(st.flag)!;
          if (f.goods.length >= cap && st.flag !== b.flag) continue;
          from = st; door = f; bd = v;
        }
        if (!from || !door) break;
        from.stock[g]--;
        if (from.flag === b.flag) receive(b, g);
        else { door.goods.push(net.laid(door.id, { g, to: b.id })); sent.set(key, (sent.get(key) ?? 0) + 1); }
      }
    }
  }
  // A load that reaches its own door goes in.
  for (const f of s.flags) f.goods = f.goods.filter(l => {
    const b = net.building(l.to);
    if (!b || b.flag !== f.id) return true;
    receive(b, l.g);
    return false;
  });
}

/** Put finished work at the door. False when the flag is full: the workplace holds it and stops. */
export function setDown(s: GameState, net: Net, b: Building, g: Good): boolean {
  const f = net.flag(b.flag)!;
  const to = destination(s, net, b.flag, g);
  if (to && to.flag === b.flag) { receive(to, g); return true; }
  if (f.goods.length >= FLAG_CAP) return false;
  f.goods.push(net.laid(f.id, { g, to: to ? to.id : 0 }));
  return true;
}

/** Hands the lord can call on: a tenant with land of his own keeps one back. */
export const totalHands = (s: GameState) => {
  let n = 0;
  for (const b of s.buildings) if (b.adults > 0) n += handsOf(b);
  const g = s.guard;
  // Men at the levy work for nobody, and nobody works in a tower.
  return !g ? n : g.shut ? 0 : Math.max(0, n - count(g.men) - count(g.away) - g.pent);
};

/** Hands with work: carriers, builders, workers, and whoever is walking to a job. */
export function busyHands(s: GameState): number {
  let n = 0;
  for (const r of s.roads) if (r.c) n++;
  // The old men and the boys keep the watch by turns: it takes nobody from work.
  for (const b of s.buildings) n += (b.up && b.kind === 'watch' ? 0 : b.staff) + b.mason;
  for (const w of s.walkers) if (w.role === 'carrier' || w.role === 'builder' || w.role === 'worker') n++;
  return n;
}

/** The good a workshop is short of before it can begin again: its work first, then its fuel or feed. */
export function lacking(b: Building): Good | null {
  const r = RECIPES[b.kind];
  if (!r) return null;
  if (r.in && b.stock[r.in] < r.n) return r.in;
  return r.fuel && b.reaped < 1 && b.stock[r.fuel.good] < 1 ? r.fuel.good : null;
}

/** Raiders have had its beasts, and it has nothing to milk or shear until there are more. */
export const robbed = (s: GameState, b: Building): boolean => s.guard !== null && b.fire > s.tick && (b.kind === 'vaccary' || b.kind === 'sheepfold');

/** Whether a workplace has anything for its hands to do in this season, with these goods. */
export function hasWork(s: GameState, b: Building): boolean {
  const season = seasonOf(s.tick);
  if (robbed(s, b)) return false;
  if (b.kind === 'farm') return season === 0 ? b.sown < b.fields.length : season === 2 && b.reaped < cropOf(b, s.harvest);
  if (!inSeason(b, s.tick)) return false;
  if (!RECIPES[b.kind]) return true;
  return b.sown === 1 || lacking(b) === null;
}

/**
 * Hands for so many farms with seed to sow or corn to cut, two to each when everybody is at home. With men at the levy
 * there are fewer in the corn in the same measure: harvest is the whole dale's work, and they are the ones not there.
 */
export const reapers = (farms: number, all: number, out: number): number => Math.max(1, Math.ceil((farms * 2 * Math.max(0, all - out)) / Math.max(1, all)));
/** Hands gone from the dale to a field, to Bosworth, or on their way home (host.ts). They are out of their cottages, and still missed in the corn. */
export const menFar = (s: GameState): number => (!s.saga ? 0 : [...(s.march?.companies ?? []), ...(s.saga.host ?? []), ...(s.saga.homeward ?? [])].reduce((n, c) => n + c.from.reduce((k, r) => k + r[1], 0), 0));
function farmHands(s: GameState, b: Building): number {
  const far = menFar(s);
  const out = far + (s.guard ? count(s.guard.men) + count(s.guard.away) : 0);
  if (!out) return RULES.farm.staff;
  const open = s.buildings.filter(x => x.kind === 'farm' && x.up && x.on && hasWork(s, x));
  const n = reapers(open.length, far + s.buildings.reduce((k, x) => k + handsOf(x), 0), out);
  const k = open.indexOf(b);
  return Number(k < n) + Number(k + open.length < n);
}

/**
 * Hands a building should have: a builder while it goes up, its staff while there is work. Nobody is kept
 * standing: farm hands are free in summer and winter, and a mill without oats calls no miller.
 */
export function staffWanted(s: GameState, b: Building): number {
  if (!b.up) return GOODS.some(g => b.stock[g] > 0) || b.done > 0 ? 1 : 0;
  if (!b.on) return 0;
  if (hasWork(s, b)) return b.kind === 'farm' ? farmHands(s, b) : RULES[b.kind].staff;
  // Those already there wait a little before they go (`eat` is the tick the work ran out).
  return WORK_TICKS[b.kind] && b.eat > 0 && s.tick - b.eat < IDLE_REST ? b.staff : 0;
}

/** Workplaces that lend their hands to the farms at seed-time and harvest, the least pressing first. */
const LENDS = ['smithy', 'tannery', 'fulling', 'weaver', 'stable', 'bloomery', 'charcoal', 'ironpit', 'slate', 'coppice', 'quarry', 'sawpit', 'woodcutter', 'peat', 'fishery'];
const FOOD_FIRST = ['farm', 'mill', 'bakehouse', 'fishery', 'vaccary', 'meadow', 'peat', 'woodcutter', 'sawpit', 'quarry', 'coppice', 'sheepfold', 'malthouse', 'brewhouse', 'slate', 'charcoal', 'ironpit', 'bloomery', 'smithy', 'weaver', 'fulling', 'tannery', 'stable'];

/**
 * Whose work matters least now, when hands are wanted at the levy or in the tower: the order is the same every time, and
 * told before the order is given. The last farm, mill and oven are left last of all, and what you put first before them.
 */
export const SPARED: readonly (Kind | 'carrier' | 'site' | 'mason' | 'path')[] = ['stable', 'tannery', 'fulling', 'weaver', 'smithy', 'bloomery', 'ironpit', 'charcoal', 'slate', 'coppice', 'brewhouse', 'malthouse', 'sheepfold', 'quarry', 'sawpit',
  'path', 'site', 'mason', 'woodcutter', 'meadow', 'vaccary', 'fishery', 'peat', 'carrier', 'bakehouse', 'mill', 'farm'];
export interface Job { kind: Kind | 'carrier'; at: number; rank: number; leave: () => void }
export function jobsHeld(s: GameState): Job[] {
  const jobs: Job[] = [];
  const add = (kind: Job['kind'], as: (typeof SPARED)[number], at: number, leave: () => void, late = 0) => jobs.push({ kind, at, rank: SPARED.indexOf(as) + late, leave });
  const by = new Map(s.buildings.map(b => [b.id, b]));
  for (const w of s.walkers) {
    const b = by.get(w.to);
    const leave = () => { s.walkers.splice(s.walkers.indexOf(w), 1); };
    if (w.role === 'carrier') add('carrier', 'path', w.to, leave);
    else if (b && w.role === 'builder') add(b.kind, b.up ? 'mason' : 'site', b.id, leave);
    else if (b && w.role === 'worker') add(b.kind, b.kind, b.id, leave, b.first ? 40 : 0);
  }
  for (const r of s.roads) if (r.c) {
    const c = r.c;
    add('carrier', c.load || c.second ? 'carrier' : 'path', r.id, () => {
      const f = s.flags.find(x => x.id === (c.i * 2 < r.path.length ? r.a : r.b))!;
      for (const l of [c.load, c.second]) if (l) f.goods.push({ g: l.g, to: l.to });
      r.c = null;
    });
  }
  const last = new Set<Kind>();
  for (const b of s.buildings) {
    if (b.mason) add(b.kind, 'mason', b.id, () => { b.mason = 0; b.masonAt = 0; });
    for (let k = 0; k < b.staff && !(b.up && b.kind === 'watch'); k++) {
      const food = b.up && (b.kind === 'farm' || b.kind === 'mill' || b.kind === 'bakehouse') && !last.has(b.kind);
      if (food) last.add(b.kind);
      add(b.kind, b.up ? b.kind : 'site', b.id, () => dismiss(s, b), food ? 80 : b.up && b.first ? 40 : 0);
    }
  }
  return jobs.sort((p, q) => p.rank - q.rank || q.at - p.at);
}
/** So many hands leave their work, as it stands. Returns how many did. */
export function downTools(s: GameState, n: number): number {
  const go = jobsHeld(s).slice(0, Math.max(0, n));
  for (const j of go) j.leave();
  return go.length;
}

/** Give free hands work: roads with loads waiting, then sites, then workplaces. Take it away when there are too few. */
export function findWork(s: GameState, m: DaleMap, net: Net): void {
  for (const b of s.buildings) if (b.up && b.kind === 'watch') { b.staff = b.on ? 1 : 0; if (s.walkers.some(w => w.to === b.id && w.role === 'worker')) s.walkers = s.walkers.filter(w => w.to !== b.id || w.role !== 'worker'); }
  const stores = s.buildings.filter(isStore);
  let free = totalHands(s) - busyHands(s);
  // Too many jobs held (deaths, or a household gone): the least pressing are left first.
  if (free < 0 && s.guard) free += downTools(s, -free);
  if (free < 0) {
    for (const w of s.walkers.slice().reverse()) {
      if (free >= 0) break;
      if (w.role === 'worker' || w.role === 'builder' || w.role === 'carrier') { s.walkers.splice(s.walkers.indexOf(w), 1); free++; }
    }
    const jobs = s.buildings.filter(b => b.staff > 0).sort((a, b) => Number(a.first) - Number(b.first) || FOOD_FIRST.indexOf(b.kind) - FOOD_FIRST.indexOf(a.kind) || b.id - a.id);
    for (const b of jobs) while (free < 0 && b.staff > 0) { dismiss(s, b); free++; }
    for (const r of s.roads) if (free < 0 && r.c && !r.c.load && !r.c.second) { r.c = null; free++; }
    for (const b of s.buildings) if (free < 0 && b.mason) { b.mason = 0; free++; }
  }
  // Work the player has stopped lets its hands go.
  for (const b of s.buildings) while (b.staff > staffWanted(s, b)) { dismiss(s, b); free++; }
  // Next winter's fuel comes with the food, until there is a load in store for every household and some over.
  const fuelShort = s.setup.growth && inStore(s, 'peat') < Math.floor((homesIn(s) * 5) / 4);
  const levied = (x: GameState) => !!x.guard && count(x.guard.men) + count(x.guard.away) > 0;
  // Seed-time and harvest come first: a farm short of hands takes them from the woods, the saw and the quarry.
  for (const farm of s.buildings) {
    if (farm.kind !== 'farm' || !farm.up || farm.staff + Math.max(0, free) >= staffWanted(s, farm) || nearestStore(s, net, farm.flag, stores) === null) continue;
    const walking = s.walkers.filter(w => w.role === 'worker' && w.to === farm.id).length;
    for (let n = farm.staff + walking + Math.max(0, free); n < staffWanted(s, farm); n++) {
      const from = s.buildings.filter(b => b.up && b.staff > 0 && !b.first && LENDS.includes(b.kind) && !(b.kind === 'peat' && fuelShort)).sort((a, b) => LENDS.indexOf(a.kind) - LENDS.indexOf(b.kind) || b.id - a.id)[0];
      if (from) { dismiss(s, from); free++; continue; }
      // With men at the levy everybody else is called to the corn, whatever he is at, but for the mill and the oven.
      const j = levied(s) ? jobsHeld(s).find(x => x.kind !== 'farm' && x.kind !== 'mill' && x.kind !== 'bakehouse' && x.kind !== 'watch') : undefined;
      if (!j) break;
      j.leave();
      free++;
    }
  }
  if (free <= 0) return;

  // Who is walking to a job already. No path, site or workplace has a number that another has.
  const going: Record<'carrier' | 'builder' | 'worker', Map<number, number>> = { carrier: new Map(), builder: new Map(), worker: new Map() };
  const off = (role: keyof typeof going, to: number) => going[role].get(to) ?? 0;
  const add = (role: keyof typeof going, to: number) => { going[role].set(to, off(role, to) + 1); };
  for (const w of s.walkers) if (w.role === 'carrier' || w.role === 'builder' || w.role === 'worker') add(w.role, w.to);
  const inOrder = served(s);
  const send = (role: 'carrier' | 'builder' | 'worker', to: number, flag: number): boolean => {
    const home = nearestStore(s, net, flag, stores);
    const path = home && walkByRoad(net, home.flag, flag);
    if (!path) return false;
    const t1 = path.length > 1 ? s.tick + stepTicks(m, path[0], path[1]) : s.tick + 1;
    s.walkers.push({ id: s.nextId++, role, to, path, i: 0, t0: s.tick, t1, act: false });
    free--;
    return true;
  };
  // In a dale with growth, whatever the player has put first gets its hands before the paths do.
  // Then the mill and the oven, once they have something to work on: food in hand comes before goods on the way.
  const before = s.buildings.filter(b => b.up && (b.kind === 'farm' || b.kind === 'mill' || b.kind === 'bakehouse' || (b.kind === 'peat' && fuelShort) || (s.setup.growth && b.first)));
  for (const b of before.sort((p, q) => Number(q.kind === 'farm') - Number(p.kind === 'farm') || p.id - q.id)) {
    for (let n = b.staff + off('worker', b.id); n < staffWanted(s, b) && free > 0; n++) {
      if (!send('worker', b.id, b.flag)) break;
      add('worker', b.id);
    }
  }
  // In a dale with growth, so do a builder and a mason with everything to hand: a dale short of hands is mended by
  // more homes, and while they came last it never got them.
  const masons = () => { for (const b of inOrder) if (free > 0 && b.pile && !b.mason && !off('builder', b.id) && pileReady(b) && send('builder', b.id, b.flag)) add('builder', b.id); };
  if (s.setup.growth) {
    masons();
    for (const b of inOrder) if (free > 0 && !b.up && b.staff < 1 && !off('builder', b.id) && staffWanted(s, b) > 0 && send('builder', b.id, b.flag)) add('builder', b.id);
  }
  // Every path a load has still to travel is manned as it sets out, not as it arrives: called one at a time,
  // seven carriers on a new path took a minute to pass the first load along.
  const called = new Set<number>();
  const forWork = new Set<number>(); // of those, the ones something to build with lies on
  const ahead = (from: number, l: Load) => {
    const b = net.building(l.to);
    // On a grown dale's long ways, calling them all left nobody to fell or dig: 17 hands in 20 stood waiting on a path.
    for (let at = from, guard = 0; b && at !== b.flag && guard < (s.setup.growth ? CALL_AHEAD : 200); guard++) {
      const r = at === from ? net.way(at, l) : net.next(at, b.flag);
      if (!r) return;
      if (r.c) r.c.busy = s.tick;
      else if (!off('carrier', r.id)) { called.add(r.id); if (!b.up || b.pile) forWork.add(r.id); }
      at = r.a === at ? r.b : r.a;
    }
  };
  for (const f of s.flags) for (const l of f.goods) ahead(f.id, l);
  for (const r of s.roads) for (const l of [r.c?.load, r.c?.second]) if (l) ahead(r.c!.to === 0 ? r.a : r.b, l);
  // In the story a path nobody has carried on since the last season began, or with something on it that a builder waits for, is called before the rest. Asked always from the oldest, a new path never got a carrier
  // in a dale where every hand is busy, and a cottage stood three years for want of one board lying at the end of it.
  // Among those the first asked is another each time, or the newest of them would be the last again.
  const wait = s.saga && s.setup.growth ? s.roads.filter(r => called.has(r.id) && (r.w0 + r.w1 === 0 || forWork.has(r.id))) : [];
  const turn = wait.length ? Math.floor(s.tick / LOGISTICS_EVERY) % wait.length : 0;
  const asked = wait.length ? [...wait.slice(turn), ...wait.slice(0, turn), ...s.roads.filter(r => r.w0 + r.w1 > 0 && !forWork.has(r.id))] : s.roads;
  for (const r of asked) if (free > 0 && called.has(r.id)) {
    // He comes by whichever end is nearer the store.
    const home = nearestStore(s, net, r.a, stores);
    if (!home) continue;
    const d = net.to(home.flag);
    send('carrier', r.id, (d.get(r.b) ?? Infinity) < (d.get(r.a) ?? Infinity) ? r.b : r.a);
  }
  const order = free <= 0 ? [] : inOrder.filter(b => b.staff + off(b.up ? 'worker' : 'builder', b.id) < staffWanted(s, b)).sort((a, b) => Number(b.first) - Number(a.first) || Number(a.up) - Number(b.up) || FOOD_FIRST.indexOf(a.kind) - FOOD_FIRST.indexOf(b.kind) || a.id - b.id);
  for (const b of order) {
    const role = b.up ? 'worker' : 'builder';
    if (free <= 0) break;
    for (let n = b.staff + off(role, b.id); n < staffWanted(s, b) && free > 0; n++) if (!send(role, b.id, b.flag)) break;
  }
  // Masons, once everything for the work is there.
  masons();
}

/** Everything needed to raise it has been brought. */
export const pileReady = (b: Building) => !!b.pile && GOODS.every(g => b.pile![g] >= forPile(b, g));

/** One hand leaves a building; anybody it has out in the fields or woods comes off the ground with him. */
export function dismiss(s: GameState, b: Building): void {
  b.staff--;
  if (b.staff === 0) {
    b.due = b.out.length ? s.tick + 5 : -1; // what is made still goes out
    b.eat = 0;
    s.walkers = s.walkers.filter(w => !((w.role === 'out' || w.role === 'back') && w.to === b.id));
  }
}

/** The homes whose people are in a besieged tower: the nearest first, while there is room. */
export function within(s: GameState, m: DaleMap, tower: Building): Building[] {
  let room = roomIn(tower);
  return s.buildings.filter(b => b.kind === 'cottage' && b.adults > 0 && distance(m, b.node, tower.node) <= FLEE).sort((p, q) => distance(m, p.node, tower.node) - distance(m, q.node, tower.node) || p.id - q.id).filter(b => b.adults <= room && (room -= b.adults, true));
}

/** The stores a household can draw on, nearest first: people fetch their own food and fuel. */
export const storesNear = (s: GameState, m: DaleMap, node: number) => {
  // In a besieged tower they have what was carried in, and nothing else.
  const held = s.guard ? s.buildings.find(b => isTower(b) && b.eat > 0 && within(s, m, b).some(h => h.node === node)) : undefined;
  return held ? [held] : nearStores(s, m, node);
};
const nearStores = (s: GameState, m: DaleMap, node: number) =>
  s.buildings.filter(isStore).sort((a, b) => distance(m, node, a.node) - distance(m, node, b.node) || a.id - b.id);
