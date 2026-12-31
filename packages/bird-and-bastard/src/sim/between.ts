/**
 * The years nobody plays (dalegarth-design.md §5). A pure function of the closing state and the policy: what carries over,
 * what decays, who dies, and a line and a figure for each in the chronicle. Every load and penny goes through the books.
 *
 * How it goes. First everything in hand is put down (`layDown`): men come home, sieges and bands disperse, loads on the road and at doors come
 * into store, suits are heard and paid for to their end. Sites and raisings that were begun are gone on with, so many a year, as far as there is stuff or
 * silver for them, and what is left at the last is given up. So at the opening nobody is walking anywhere, and
 * nothing waits on anything that is gone. Then the years go by one at a time, each on its own Lady Day: corn is got in and eaten, dues,
 * wages and living are paid, people die, leave, are born and come, roofs and ploughs are found for them on real ground by real paths, and
 * what nobody mended wears out. Your dale and your neighbours' go by the same rules, each under a policy of its own. Land passes by
 * the realm's own Michaelmas (realm.ts), and the family has its own year (family.ts).
 *
 * What the clock does. Ticks that say how far on a piece of work is, or when somebody will next want something, are moved with
 * the years by `moveClock`; ticks that say when a thing happened, or that wait on the date, are not:
 *   moved      Carrier.t0 t1 busy; Walker.t0 t1; Building.due, masonAt, and `eat` of a cottage, a workshop and a tower; a cottage's `fire`;
 *              Guard.ready alert since; Band.t0 t1 seen since; Fight.next; Siege.since.
 *   not moved  Building.since (when terms were given); a byre's `fire` (beasts are bred back); saplings (they grow); Guard.shy; Feud.since truce judged;
 *              Lease.until; Walling.until; sales; War.taken; House.wed and Person.wed; deeds and heads, which are years. These come due in the gap as the years do.
 *   begun anew Snapshot, accounts, idle, the year's book, news and reports, and a planner's memo, which is of plots that failed two years ago at most.
 */
import { CHAPTERS, openChapter, overlord, straightOn } from './chapters';
import { STORY } from './pielbase';
import { snapshot } from './account';
import { cropOf } from './farm';
import { familyYear } from './family';
import { homesIn, landOf, levelCap, raiseCost, reachedNext, tierName } from './growth';
import { distance, within } from './lattice';
import { siteProblem } from './build';
import { inStore, isStore } from './logistics';
import { IN, OUT, drift, handsOf, loadsAVisit, meanHeart, michaelmasDues, pay, payWages, priceOf, takeUpHolding } from './manor';
import { mapOf, type DaleMap } from './maps';
import { money } from './money';
import { clear, closed, layRoad, ownTools, place, roadProblem, setFlag, spots, toolsFor } from './orders';
import { placeFor, wanted } from './plan';
import { The, dales, draftRealm, hear, houseName, michaelmas, wallsClose } from './realm';
import { roll } from './rng';
import { network, occupied, pathTicks } from './route';
import { FOOD, GOODS, PRICE, RECIPES, RENTS, RULES, WAGES, WAR_BUILDINGS, YEAR, makes, yearOf } from './rules';
import { wayToHall } from './suggest';
import { draft, foodInStore, settle, tell, weatherOf } from './tick';
import { asTurn, disperse } from './warfare';
import { judge, raidSize } from './warpeace';
import { noted } from './warrules';
import type { Building, Chronicle, GameState, Good, Kind, Policy, PurseLine, Stock, Tenure, Tone } from './types';

/**
 * The rates of the years between, all in one place. The first few decide how big a dale opens a chapter: `fit` is what a sound
 * dale holds at each date, and every year a dale closes `close` in a thousand of the way to it, on top of its own increase.
 */
export const RATES = {
  /** Households a sound dale has as each chapter opens and as it closes. Between the two dates it is in proportion. */
  fit: [[6, 9], [16, 25], [32, 42], [48, 66], [74, 95], [97, 118], [128, 150], [150, 152]] as readonly (readonly [number, number])[],
  close: 55,
  /** Increase in a thousand households a year, wherever there is food. A dale already a quarter over `fit` has the increase of one that size, and no more. */
  natural: 6,
  /** Households in a thousand that a lord loses each year for every point his terms take off a heart (manor.ts), over whatever they do to it. */
  harsh: 2,
  /** What a policy puts on that over the whole gap, in a thousand, and takes off the chest, in a hundred; of a gap shorter than `whole` years, its part. */
  whole: 10,
  grow: { plant: 160, save: 0, arm: -30 } as Record<Policy, number>,
  spend: { plant: 15, save: 0, arm: 8 } as Record<Policy, number>,
  /** One building in so many goes down a level, or falls, each year. */
  decay: { plant: 160, save: 70, arm: 160 } as Record<Policy, number>,
  /** Pence a year for every four buildings, for keeping up what is kept up. */
  repair: { plant: 1, save: 0, arm: 1 } as Record<Policy, number>,
  /** The family keeps what was in the chest, and lives on so much in a hundred of whatever a year brings over it. */
  living: { plant: 85, save: 83, arm: 85 } as Record<Policy, number>,
  /** Loads of arms that Arm lays in over the gap: one to so many households, and one at the least. */
  armsTo: 17,
  /** Practice with the bow: gained in a year with butts, and by Arm beside; the most it comes to so, and to Arm. Without butts a point is lost every so many years, and under Arm none. */
  practice: { butts: 2, arm: 1, most: 60, more: 15, lost: 3 },
  /** A dale without a mill, a plough or a fish in it still has this many households, and never fewer. */
  fewest: 5,
  /** Of those who cannot be fed, no more than one household in so many goes in a year. */
  leave: 8,
  /** Of what the dale made and sold in its last year of account, how much in a hundred it goes on making and selling. */
  trade: 60,
  /** Riders come to a dale once in so many years, once there is war. One that is armed or has a tower turns half of them back. */
  riders: 14,
  /** Trees grown back where there was wood and nobody has built, in a hundred for each year. */
  woods: 6,
} as const;
/** What each puts first, in figures out of the table above. A gap shorter than `whole` years has its part of them. */
export const POLICIES: Record<Policy, { label: string; does: string }> = {
  plant: { label: 'Plant', does: `About ${RATES.grow.plant / 10} households more in every 100 where ten years or more go by, and fewer where it is less. It costs ${RATES.spend.plant} in 100 of the chest, and a little for repairs.` },
  save: { label: 'Save', does: `The family lives a little closer, and the chest is left alone. Less is mended: in a year one building in ${RATES.decay.save} falls or goes down a level, where it would have been one in ${RATES.decay.plant}.` },
  arm: { label: 'Arm', does: `A load of arms for every ${RATES.armsTo} households, and better bowmen. It costs ${RATES.spend.arm} in 100 of the chest, and rather fewer people come.` },
};
/**
 * The sickness in the years nobody plays, and how many in a hundred of the grown it takes. Those the chapters play (1349, 1369 and 1391) are not here.
 */
export const SICKNESS: Readonly<Record<number, number>> = { 1361: 14, 1379: 9, 1400: 7, 1413: 5, 1434: 5, 1438: 5, 1471: 6 };

// ---------------------------------------------------------------------------------------------
// The clock.

/** Everything counted from a tick, moved on by so many ticks: work in hand goes on where it stood. One dale, and the war if it holds one. */
export function moveClock(s: GameState, by: number): void {
  for (const r of s.roads) if (r.c) { r.c.t0 += by; r.c.t1 += by; r.c.busy += by; }
  for (const w of s.walkers) { w.t0 += by; w.t1 += by; }
  for (const b of s.buildings) {
    if (b.due >= 0) b.due += by;
    if (b.masonAt > 0) b.masonAt += by;
    if (b.eat > 0) b.eat += by;
    if (b.fire > 0 && b.kind === 'cottage') b.fire += by;
  }
  const g = s.guard;
  if (g) for (const k of ['ready', 'alert', 'since'] as const) if (g[k] > 0) g[k] += by;
  const w = s.war;
  if (!w) return;
  for (const b of w.bands) { b.t0 += by; b.t1 += by; b.since += by; if (b.seen > 0) b.seen += by; }
  for (const f of w.fights) f.next += by;
  for (const x of w.sieges) x.since += by;
}

// ---------------------------------------------------------------------------------------------
// Small things.

const dice = (s: GameState, n: number): number => { const r = roll(s.rng, n); s.rng = r.seed; return r.value; };
const share = (n: number, i: number, of: number) => Math.floor((n * (i + 1)) / of) - Math.floor((n * i) / of);
const hall = (d: GameState): Building => d.buildings[0];
function takeOut(d: GameState, g: Good, n: number): number {
  let left = n;
  for (const b of d.buildings) if (isStore(b)) { const k = Math.min(left, b.stock[g]); b.stock[g] -= k; left -= k; }
  return n - left;
}
/** Made and put in store. */
const made = (d: GameState, g: Good, n: number) => { if (n > 0) { d.book[g].made += n; hall(d).stock[g] += n; } };
const used = (d: GameState, g: Good, n: number): number => { const k = takeOut(d, g, n); d.book[g].used += k; return k; };
const sold = (d: GameState, g: Good, n: number): number => { const k = takeOut(d, g, n); d.book[g].sold += k; pay(d, 'sales', k * priceOf(d, g).give); return k; };
const canMake = (d: GameState, g: Good) => g === 'timber' || g === 'stone' || g === 'boards' || d.buildings.some(b => b.up && makes(b.kind, g));
/** What goes into a wall or a roof: cut, sawn or quarried for it over the year, or bought where nobody here makes it. False when it can be neither. */
function materials(d: GameState, cost: Partial<Stock>): boolean {
  const buy = GOODS.filter(g => (cost[g] ?? 0) > 0 && !canMake(d, g));
  const price = buy.reduce((n, g) => n + (cost[g] ?? 0) * priceOf(d, g).ask, 0);
  if (price > d.silver) return false;
  for (const g of GOODS) {
    const n = cost[g] ?? 0;
    if (n <= 0) continue;
    if (buy.includes(g)) d.book[g].in += n; else d.book[g].made += n;
    d.book[g].used += n;
  }
  if (price) pay(d, 'bought', price);
  return true;
}
const less = (cost: Partial<Stock>, has: Stock): Partial<Stock> => Object.fromEntries(GOODS.map(g => [g, Math.max(0, (cost[g] ?? 0) - has[g])]));
export function fitOf(year: number): number {
  const at = CHAPTERS.slice(0, STORY).flatMap((c, i): [number, number][] => [[c.from, RATES.fit[i][0]], [c.to, RATES.fit[i][1]]]);
  if (year <= at[0][0]) return at[0][1];
  for (let i = 1; i < at.length; i++) if (year <= at[i][0]) { const [y0, n0] = at[i - 1]; const [y1, n1] = at[i]; return n0 + Math.floor(((n1 - n0) * (year - y0)) / (y1 - y0)); }
  return at[at.length - 1][1];
}

// ---------------------------------------------------------------------------------------------
// Everything in hand is put down.

/** Every load that is not in a building goes to the hall, and everybody at work or on the way to it goes home. */
export function sweep(d: GameState): void {
  const stock = hall(d).stock;
  for (const f of d.flags) { for (const l of f.goods) stock[l.g]++; f.goods = []; }
  for (const r of d.roads) { for (const l of [r.c?.load, r.c?.second]) if (l) stock[l.g]++; r.c = null; r.w1 = 0; }
  for (const b of d.buildings) { for (const g of b.out) stock[g]++; b.out = []; b.staff = 0; b.due = -1; b.w1 = 0; if (b.kind !== 'cottage') b.eat = 0; }
  d.walkers = [];
}
function layDown(d: GameState): void {
  for (const b of d.buildings) {
    // What was on the bench is finished. Fields are bare on Lady Day.
    const r = RECIPES[b.kind];
    if (b.up && r && b.sown === 1) {
      if (b.kind === 'stable') d.ponies++;
      else { const g = b.kind === 'smithy' ? b.make : r.out[b.turn % r.out.length]; made(d, g, 1); if (r.out.length > 1) b.turn = (b.turn + 1) % r.out.length; }
    }
    b.sown = 0;
    if (b.kind === 'farm') b.reaped = 0;
    b.mason = 0;
    if (b.up) b.masonAt = 0;
  }
  sweep(d);
  d.terms.unpaid = false;
}
/**
 * Everything in its place for the day the clock starts: the workshops have by them what they work on, and the rest is shared out among the stores. All of it
 * in the hall, a dale of two hundred households had six hundred loads of corn behind one door, and starved.
 */
function putAway(d: GameState): void {
  for (const b of d.buildings) if (b.up && b.on && !isStore(b)) for (const g of GOODS) {
    const n = Math.max(0, (RULES[b.kind].takes[g] ?? 0) - b.stock[g]);
    if (n) b.stock[g] += takeOut(d, g, n);
  }
  const stores = d.buildings.filter(isStore);
  for (const g of GOODS) { const all = inStore(d, g); stores.forEach((b, i) => { b.stock[g] = share(all, i, stores.length); }); }
}
/** What is still wanting for something you began: out of the stores as far as they go, and the rest of the packmen while there is silver. False, and nothing touched, when it cannot be had. */
function found(d: GameState, cost: Partial<Stock>): boolean {
  const lack = (g: Good) => Math.max(0, (cost[g] ?? 0) - inStore(d, g));
  const price = GOODS.reduce((n, g) => n + lack(g) * priceOf(d, g).ask, 0);
  if (price > 0 && (!d.setup.manor || price > d.silver)) return false;
  for (const g of GOODS) {
    const n = cost[g] ?? 0;
    if (n <= 0) continue;
    const buy = lack(g);
    takeOut(d, g, n);
    d.book[g].in += buy;
    d.book[g].used += n;
  }
  if (price) pay(d, 'bought', price);
  return true;
}
/** Things begun that a dale gets on with in a year. */
const crews = (d: GameState) => 2 + Math.floor(homesIn(d) / 20);
/** What was begun is gone on with: sites first and then raisings, the oldest before the newest. Burnt cottages with people camped by them do not wait their turn. */
function finishSome(d: GameState): number {
  let n = 0;
  for (const b of d.buildings) if (!b.up && b.homes > 0 && materials(d, less(RULES[b.kind].cost, b.stock))) stand(d, b);
  for (const b of d.buildings) if (!b.up && n < crews(d) && found(d, less(RULES[b.kind].cost, b.stock))) { stand(d, b); n++; }
  for (const b of d.buildings) if (b.up && b.pile && n < crews(d) && found(d, less(raiseCost(b, b.level + 1), b.pile))) { for (const g of GOODS) d.book[g].used += b.pile[g]; b.pile = null; b.level++; n++; }
  return n;
}
/** What never came to anything: the stuff goes back into store, and the site to grass. */
function giveUp(d: GameState): number {
  let n = 0;
  for (const b of d.buildings.slice()) {
    if (b.pile) { for (const g of GOODS) hall(d).stock[g] += b.pile[g]; b.pile = null; n++; }
    if (!b.up && !b.homes) { clear(d, b); sweep(d); n++; }
  }
  return n;
}
/** Roofs for whoever has none. */
function housed(d: GameState): void {
  // A household burnt out of doors has its roof again or somebody else's.
  for (const b of d.buildings) while (b.kind === 'cottage' && b.homes > (b.up ? b.level : 0)) {
    const n = Math.floor(b.adults / b.homes);
    const to = d.buildings.find(x => x.kind === 'cottage' && x.up && x.homes < x.level);
    b.homes--;
    b.adults -= n;
    if (to) { if (!to.homes) Object.assign(to, { health: b.health, tenure: b.tenure, since: b.since, heart: b.heart, eat: b.eat, fire: b.fire, hungry: 0, cold: false }); to.homes++; to.adults += n; }
  }
}
/** A building finished: what was brought to it goes into it. */
function stand(d: GameState, b: Building): void {
  for (const g of GOODS) { d.book[g].used += b.stock[g]; b.stock[g] = 0; }
  Object.assign(b, { up: true, done: 0, sown: 0, reaped: 0, masonAt: 0, staff: 0, due: -1 });
  if (b.kind !== 'cottage') b.eat = 0;
  if (b.kind === 'bridge') { const m = landOf(d); for (const r of d.roads) r.len = pathTicks(m, r.path, r.track); }
}

// ---------------------------------------------------------------------------------------------
// Building, on ground a player could build on and by paths he could lay.

/** A path from a door to the hall, if it wants one and the rules allow it, with flags along it when it is long. */
function lead(d: GameState, m: DaleMap, b: Building): void {
  const way = wayToHall(d, b.flag);
  if (!way || roadProblem(d, m, way) !== null) return;
  const r = layRoad(d, m, way);
  if (way.length > 9) for (const n of spots(d, m, r)) setFlag(d, m, n);
}
/** A new building with a path to the hall, finished; or null, and nothing changed, when there is no ground, no way or no stuff for it. */
function raiseNew(d: GameState, kind: Kind): Building | null {
  if (closed(d, kind) !== null || (WAR_BUILDINGS.includes(kind) && !d.setup.conflict)) return null;
  const node = placeFor(d, kind);
  if (node < 0) return null;
  const b = raiseAt(d, kind, node);
  if (b || kind !== 'farm') return b;
  // Ploughs are worth looking further for: the first plot may be ringed about, with no way out of it.
  const m = landOf(d);
  const o = occupied(d);
  const tried = [node];
  for (const n of within(m, m.hall, 60)) {
    if (tried.length > 10) break;
    if (tried.some(x => distance(m, x, n) < 6) || siteProblem(m, o, d, kind, n) !== null) continue;
    tried.push(n);
    const f = raiseAt(d, kind, n);
    if (f) return f;
  }
  return null;
}
function raiseAt(d: GameState, kind: Kind, node: number): Building | null {
  const was = { flags: d.flags.slice(), roads: d.roads.slice(), buildings: d.buildings.slice(), trees: d.trees, saplings: d.saplings.slice(), nextId: d.nextId };
  const m = landOf(d);
  const b = place(d, m, kind, node);
  lead(d, m, b);
  if (!network(d).to(hall(d).flag).has(b.flag) || !materials(d, RULES[kind].cost)) { Object.assign(d, was); return null; }
  stand(d, b);
  const own = ownTools(d, kind);
  if (own) used(d, 'tools', 1);
  const gear = own || kind === 'market' ? 0 : Math.min(d.silver, toolsFor(d, kind));
  if (gear) pay(d, 'tools', gear);
  return b;
}
/** A path again for any door that has lost its own, when land has changed hands. */
function rejoin(d: GameState): void {
  const m = landOf(d);
  let to = network(d).to(hall(d).flag);
  for (const b of d.buildings) if (!to.has(b.flag)) { const n = d.roads.length; lead(d, m, b); if (d.roads.length !== n) to = network(d).to(hall(d).flag); }
}
/** A better building where one stands, or null. */
function raiseUp(d: GameState, b: Building): boolean {
  if (!d.setup.growth || b.level >= levelCap(d.tier) || !materials(d, raiseCost(b, b.level + 1))) return false;
  b.level++;
  return true;
}
const NOT_RAISED: readonly Kind[] = ['bridge', 'sheepfold', 'market', 'butts', 'cottage'];
/** A roof with room under it: one that is empty, one more on what stands, or a new cottage. */
function roof(d: GameState): Building | null {
  const homes = d.buildings.filter(b => b.kind === 'cottage' && b.up);
  const room = homes.find(b => b.homes < b.level);
  if (room) return room;
  const higher = () => { for (const b of homes.slice().sort((p, q) => p.level - q.level || p.id - q.id).slice(0, 1)) if (raiseUp(d, b)) return b; return null; };
  return homesIn(d) >= 24 ? higher() ?? raiseNew(d, 'cottage') : raiseNew(d, 'cottage') ?? higher();
}

/** What your people see to for themselves: ploughs, stones, ovens, fuel, and somewhere to put it. What else is built is for you to say. */
const THEIRS: readonly Kind[] = ['farm', 'mill', 'bakehouse', 'peat', 'store', 'fishery', 'coppice', 'woodcutter'];
const count = (d: GameState, k: Kind) => d.buildings.filter(b => b.kind === k).reduce((n, b) => n + (3 + b.level) / 4, 0);
/** One thing the dale is furthest behind in, if it is behind in anything. */
function works(d: GameState, all: boolean, failed: Set<Kind>, planting = false): Building | null {
  // Nobody leaves it to the packmen to feed him for sixteen years: ploughs for everybody, however small the dale.
  // One who plants has ploughs out ahead of the people, and so has bread for more of them.
  const ploughs = (homesIn(d) * (planting ? 5 : 4)) / 25.6 + 0.6;
  const behind = wanted(d, all && d.guard !== null, all && d.guard !== null, true).map(([k, n]): [Kind, number] => [k, k === 'farm' && n > 0 ? Math.max(n, ploughs) : n])
    .filter(([k]) => (all || THEIRS.includes(k)) && !failed.has(k) && closed(d, k) === null).map(([k, n]) => [k, n, count(d, k)] as const)
    .filter(([, n, has]) => n - has > 0.35).sort((p, q) => p[2] / p[1] - q[2] / q[1]);
  for (const [k] of behind) { const b = raiseNew(d, k); if (b) return b; failed.add(k); }
  return null;
}

// ---------------------------------------------------------------------------------------------
// A year in one dale.

/** Loads a year of a building at its work, all in all: what a year of play comes to once walking and waiting are counted. */
const YIELDS = { mill: 30, bakehouse: 30, fishery: 6, vaccary: 6 } as const;
const yieldOf = (d: GameState, k: keyof typeof YIELDS) => d.buildings.reduce((n, b) => n + (b.kind === k && b.up && b.on ? Math.floor((YIELDS[k] * (3 + b.level)) / 4) : 0), 0);
/** What the dale did in its last whole year of account, for what it goes on doing. */
interface Habit { good: Good; sold: number; used: number }
function habitOf(d: GameState): Habit[] {
  const a = d.accounts.slice().reverse().find(x => x.whole);
  if (!a) return [];
  return a.stock.filter(l => l.made > 0 && !FOOD.includes(l.good) && l.good !== 'oats' && l.good !== 'barley' && l.good !== 'peat').map(l => {
    const out = Math.max(0, l.sold - (l.taken ?? 0));
    return { good: l.good, sold: Math.floor((Math.min(out, l.made) * RATES.trade) / 100), used: Math.floor((Math.min(l.used - (l.lost ?? 0), l.made) * RATES.trade) / 100) };
  });
}
/** Corn is cut, ground and baked, and fish are caught. Returns what will be eaten in the year, and whether the dale could feed them all and more by its own work, in a poor year as well. */
function harvest(d: GameState): { eats: number; feeds: boolean } {
  const h = homesIn(d);
  // Two hands to a farm get it all in. With fewer there is less.
  const farms = d.buildings.filter(b => b.kind === 'farm' && b.up && b.on);
  const hands = d.buildings.reduce((n, b) => n + handsOf(b), 0);
  for (const b of farms) {
    const n = Math.floor((cropOf({ sown: b.fields.length, level: b.level }, d.harvest) * Math.min(farms.length * 2, hands)) / Math.max(1, farms.length * 2));
    made(d, b.crop, n);
  }
  // Barley goes to the brewer where there is one.
  const ale = d.buildings.some(b => b.kind === 'malthouse' && b.up) && d.buildings.some(b => b.kind === 'brewhouse' && b.up) ? used(d, 'barley', inStore(d, 'barley')) : 0;
  d.book.malt.made += ale; d.book.malt.used += ale; d.book.ale.made += ale; d.book.ale.used += ale;
  made(d, 'fish', yieldOf(d, 'fishery'));
  made(d, 'dairy', yieldOf(d, 'vaccary'));
  const eats = eaten(d);
  // Bread for the year and a working store of it, and no more than the stones and the ovens can do.
  const stones = yieldOf(d, 'mill');
  const ovens = Math.min(stones, yieldOf(d, 'bakehouse'));
  const lack = Math.max(0, eats + h + 8 - foodInStore(d));
  // Bread bought keeps a dale alive, but nobody founds a household on it.
  const own = yieldOf(d, 'fishery') + yieldOf(d, 'vaccary');
  const poor = farms.reduce((n, b) => n + (b.crop === 'oats' ? cropOf({ sown: b.fields.length, level: b.level }, 3) : 0), 0);
  const feeds = Math.min(stones, inStore(d, 'oats')) + own > eats && Math.min(stones, poor) + own + Math.floor(inStore(d, 'oats') / 4) >= Math.floor((eats * 9) / 10);
  const loaves = used(d, 'oats', Math.min(ovens, lack));
  d.book.meal.made += loaves; d.book.meal.used += loaves;
  made(d, 'bread', loaves);
  made(d, 'meal', used(d, 'oats', Math.min(stones - loaves, lack - loaves)));
  // Fuel for the ovens and the hearths, cut or felled in the year.
  const fuel = Math.ceil(h / 2) + Math.floor(loaves / 9);
  const dug = d.buildings.filter(b => b.kind === 'peat' && b.up).length * 9;
  made(d, 'peat', Math.max(0, Math.min(dug, fuel + Math.floor((h * 5) / 4) - inStore(d, 'peat'))));
  const burnt = used(d, 'peat', fuel);
  d.book.timber.made += fuel - burnt; d.book.timber.used += fuel - burnt;
  return { eats, feeds };
}
const eaten = (d: GameState): number => d.buildings.reduce((n, b) => n + b.homes * (b.tenure === 'husbandman' ? 1 : 2), 0);
/** Everybody eats, and what is wanting is bought first, with a little over, out of the year's silver. Returns how many households there was nothing for. */
function table(d: GameState, eats: number): number {
  const need = eats + Math.floor(homesIn(d) / 3) - foodInStore(d);
  if (need > 0 && d.setup.manor) {
    const n = Math.min(need, loadsAVisit(d) * 3, Math.floor(d.silver / priceOf(d, 'bread').ask));
    if (n > 0) { pay(d, 'bought', n * priceOf(d, 'bread').ask); d.book.bread.in += n; hall(d).stock.bread += n; }
  }
  let left = eats;
  for (const g of FOOD) left -= used(d, g, left);
  for (const b of d.buildings) if (b.homes > 0) { b.hungry = 0; b.cold = false; b.health = left > 0 ? 50 : Math.min(100, Math.max(80, b.health)); }
  return Math.ceil(left / 2);
}
/** Rents, wages and the king, and what the packmen carry off. `short`: there will not be food enough without buying. */
function income(d: GameState, { policy, habit }: Years, short: boolean): void {
  if (!d.setup.manor) return;
  let room = loadsAVisit(d) * 3;
  for (const x of habit) {
    const n = Math.min(room, x.sold);
    made(d, x.good, n);
    sold(d, x.good, n);
    room -= n;
    d.book[x.good].made += x.used; d.book[x.good].used += x.used;
  }
  const h = homesIn(d);
  // Corn over what will be wanted is sold, and what cannot be is spoilt.
  if (!short) for (const [g, keep] of [['oats', h + 12], ['barley', 12]] as [Good, number][]) {
    room -= sold(d, g, Math.min(room, Math.max(0, inStore(d, g) - keep)));
    used(d, g, Math.max(0, inStore(d, g) - keep * 3));
  }
  michaelmasDues(d);
  for (let q = 0; q < 4; q++) payWages(d);
  if (RATES.repair[policy]) pay(d, 'tools', Math.min(d.silver, (d.buildings.length >> 2) * RATES.repair[policy]));
}
/** What the house lives on, and what its policy costs. */
function living(d: GameState, w: Years, i: number, years: number): void {
  if (!d.setup.manor) return;
  const { policy } = w;
  const h = homesIn(d);
  // Rent for leased land is set aside before anything is lived on.
  const over = d.silver - w.keep - (d.realm?.leases.reduce((n, x) => n + x.rent, 0) ?? 0);
  if (over > 0) { const lives = Math.floor((over * RATES.living[policy]) / 100); pay(d, 'gifts', lives); w.keep += over - lives; }
  // A policy costs a share of the chest, a little every year.
  const part = Math.floor((d.silver * RATES.spend[policy]) / (100 * Math.max(years, RATES.whole)));
  if (part) { pay(d, policy === 'arm' ? 'war' : 'tools', part); w.keep -= part; }
  if (policy === 'arm') {
    const n = Math.min(share(Math.max(1, Math.floor(h / RATES.armsTo)), i, Math.max(years, RATES.whole)), Math.floor(d.silver / PRICE.arms));
    if (n > 0) { pay(d, 'war', n * PRICE.arms); d.book.arms.in += n; hall(d).stock.arms += n; w.keep -= n * PRICE.arms; }
  }
}
/** The sickness goes from door to door. */
function sicken(d: GameState, odds: number): number {
  let died = 0;
  for (const b of d.buildings) {
    if (b.kind !== 'cottage' || b.adults < 1) continue;
    for (let k = b.adults; k > 0; k--) if (dice(d, 100) < odds) { b.adults--; died++; }
    b.homes = Math.min(b.homes, b.adults);
    if (!b.adults) b.health = 0;
  }
  return died;
}
/** So many households go, those worst content first, but never the last of them. */
function depart(d: GameState, n: number): number {
  let gone = 0;
  for (const b of d.buildings.filter(x => x.homes > 0).sort((p, q) => p.heart - q.heart || q.id - p.id)) while (gone < n && b.homes > 0 && homesIn(d) > RATES.fewest) {
    const k = Math.floor(b.adults / b.homes);
    b.adults -= k; b.homes--; gone++;
    if (!b.homes) { b.adults = 0; b.health = 0; }
  }
  return gone;
}
/** What one dale carries from year to year of the gap, and nobody saves. */
interface Years { left: number; going: number; policy: Policy; habit: Habit[]; due: number; built: number; fell: number; worn: number; full: boolean; keep: number }
/** What his terms are worth to a lord's name, in points of heart (manor.ts): below nought when he pays nothing, or takes too much. */
const repute = (d: GameState): number => (d.setup.manor ? WAGES[d.terms.wage].heart + Math.trunc((RENTS[d.terms.rent].heart * d.buildings.reduce((n, b) => n + (b.tenure !== 'cottar' ? b.homes : 0), 0)) / Math.max(1, homesIn(d))) : 0);
/** Word goes round of what a lord pays and what he takes. Harsh terms lose people every year, however well they are housed and fed. */
function quit(d: GameState, y: Years): number {
  y.going += homesIn(d) * Math.max(0, -repute(d)) * RATES.harsh;
  const n = Math.floor(y.going / 1000);
  y.going -= n * 1000;
  return n ? depart(d, n) : 0;
}
function grow(d: GameState, y: Years, year: number, years: number, fed: boolean, theirs: boolean): void {
  // Children grow up: a widow's house has a man in it again.
  for (const b of d.buildings) if (b.homes > 0 && b.adults < b.homes * 2 && dice(d, 3) === 0) b.adults++;
  const h = homesIn(d);
  const fewest = Math.max(0, RATES.fewest - h);
  if (fed && (!d.setup.manor || meanHeart(d) >= 40 || h < 8)) y.due += Math.max(0, Math.min(h, Math.floor((fitOf(year) * 5) / 4)) * (RATES.natural + Math.trunc(RATES.grow[y.policy] / Math.max(years, RATES.whole))) + Math.max(0, fitOf(year) - h) * RATES.close);
  // Good terms bring a few more, and harsh ones keep them away.
  y.due = Math.max(0, y.due + h * Math.trunc(repute(d) / 3));
  let come = Math.max(fewest, Math.floor(y.due / 1000));
  y.due = Math.max(0, y.due - come * 1000);
  for (; come > 0; come--) {
    const b = roof(d);
    if (!b) { y.full = true; break; }
    settle(d, b, 2 + dice(d, 2));
    // Terms in your dale are for you to give. The neighbours let a third of their land for silver and a third for corn.
    if (theirs && b.homes === 1) { const on = (t: Tenure) => d.buildings.reduce((n, x) => n + (x.tenure === t ? x.homes : 0), 0) * 3 < homesIn(d); if (on('customary')) b.tenure = 'customary'; else if (on('husbandman')) b.tenure = 'husbandman'; }
    // Half of them are the dale's own sons and daughters, who pay nothing for their father's holding.
    if (come % 2) takeUpHolding(d);
  }
}
const KEPT: readonly Kind[] = ['hall', 'bridge', 'pele', 'cottage', 'chapel', 'store', 'market', 'quay', 'butts', 'watch'];
function wear(d: GameState, y: Years): void {
  for (const b of d.buildings.slice()) {
    if (!b.up || b.kind === 'hall' || b.kind === 'bridge' || b.homes > 0 || dice(d, RATES.decay[y.policy]) > 0) continue;
    if (b.level > 1) { b.level--; y.worn++; continue; }
    if (KEPT.includes(b.kind) && !(b.kind === 'cottage' && d.buildings.filter(x => x.kind === 'cottage').length > RATES.fewest)) continue;
    if (d.buildings.filter(x => x.kind === b.kind && x.up).length < 2) continue;
    clear(d, b);
    sweep(d);
    y.fell++;
  }
}
/** Riders out of the north: what one dale loses to them, in words. */
function riders(d: GameState, armed: boolean): string {
  const guarded = armed || d.buildings.some(b => b.kind === 'pele' && b.up);
  if (dice(d, RATES.riders) > 0) return '';
  if (guarded && dice(d, 2) === 0) return 'Riders came down from the north, and found the gates shut and men on the wall.';
  let n = raidSize(d, 80);
  let worth = 0;
  for (const g of GOODS.slice().sort((p, q) => PRICE[q] - PRICE[p] || GOODS.indexOf(p) - GOODS.indexOf(q))) {
    // Nobody leaves an armoury open to them.
    if (PRICE[g] <= 10 || g === 'arms') continue;
    const k = takeOut(d, g, Math.min(n, Math.ceil(inStore(d, g) / 2)));
    if (!k) continue;
    d.book[g].sold += k;
    noted(d, 'taken', g, k);
    n -= k;
    worth += k * PRICE[g];
  }
  return worth ? `Riders came down from the north and carried off goods worth ${money(worth)}.` : '';
}
/** Wood comes back where there was wood, and nobody has cleared it to build on or plough. */
function woods(d: GameState, years: number): void {
  const was = mapOf(d).trees;
  const m = landOf(d);
  const o = occupied(d);
  const now = d.trees.split('');
  const odds = Math.min(90, years * RATES.woods);
  for (let n = 0; n < now.length; n++) if (was[n] === '1' && now[n] !== '1' && (!m.own || m.own[n]) && !o.building.has(n) && !o.flag.has(n) && !o.road.has(n) && !o.field.has(n) && dice(d, 100) < odds) now[n] = '1';
  d.trees = now.join('');
  d.saplings = d.saplings.filter(p => d.trees[p[0]] !== '1');
}

/** What a neighbour puts first, by how it stands. */
function theirPolicy(s: GameState, k: number): Policy {
  const h = s.realm!.houses[k];
  if (foodInStore(h.dale) < homesIn(h.dale)) return 'plant';
  if (h.dale.guard && h.key !== 'furness' && (h.favour < 35 || s.war?.feuds.some(f => f.house === k + 1 && f.heat > 0))) return 'arm';
  if (h.key === 'furness') return 'save';
  return dice(h.dale, 2) ? 'plant' : 'save';
}

// ---------------------------------------------------------------------------------------------
// The chronicle: every figure is watched through every thing that is done, so its reasons add up because they are all there is.

type Fig = 'homes' | 'food' | 'buildings' | 'arms' | 'manors' | 'standing';
interface Sight { homes: number; food: number; buildings: number; arms: number; manors: number; standing: number }
const look = (s: GameState, d: GameState): Sight => ({
  homes: homesIn(d), food: foodInStore(d), buildings: d.buildings.length, arms: inStore(d, 'arms'), manors: d.holds?.length ?? 0, standing: d === s ? s.realm?.standing ?? 0 : 0,
});
type Why = [string, number][];
const add = (w: Why, text: string, by: number) => { if (!by) return; const x = w.find(q => q[0] === text); if (x) x[1] += by; else w.push([text, by]); };
const PURSE_SAYS: Record<PurseLine, string> = {
  rents: 'rents and fines', fines: 'rents and fines', sales: 'goods sold', received: 'silver from other houses', wages: 'wages', tax: 'the king’s tax', tools: 'building and repairs', bought: 'goods bought',
  land: 'land', law: 'the courts', gifts: 'what the family lived on', war: 'arms and men',
};
/** The weightiest reasons, and the rest in one, so that they fit a page and still add up. */
function says(why: Why, pence: boolean): string {
  const l = why.filter(x => x[1]).sort((p, q) => Math.abs(q[1]) - Math.abs(p[1]));
  if (l.length > 6) { const rest = l.splice(5).reduce((n, x) => n + x[1], 0); if (rest) l.push(['smaller things', rest]); }
  return l.length ? l.map(([t, n]) => `${n > 0 ? 'Up' : 'Down'} ${pence ? money(Math.abs(n)) : Math.abs(n)} by ${t}.`).join(' ') : 'As it was.';
}
/** Sentences of the valley's news that are not worth a line of a chronicle. */
const DULL = /for sale|gone back to their work|gates are opened|has a year to run/;
const some = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;

/** From a closed chapter to the first tick of the next. On a draft. */
export function passYears(s: GameState, policy: Policy): void {
  const last = CHAPTERS[s.saga!.chapter - 1];
  const next = CHAPTERS[s.saga!.chapter];
  // Straight on: no year is passed over, and nothing is changed but the page, and the tale of the years before the last chapter is told and done with. The books and everybody in the middle of his work go on.
  if (straightOn(s)) { s.status = 'active'; s.result = null; openChapter(s, next.no); s.saga!.tale = null; return; }
  goBy(s, policy, next.from - yearOf(s.tick));
  s.saga!.tale = { ...s.saga!.tale!, from: last.to, to: next.from };
  openChapter(s, next.no);
  beginBooks(s);
}
/** The accounts begin again from what there is. */
function beginBooks(s: GameState): void {
  for (const d of dales(s)) { d.accounts = []; d.idle = []; d.since = snapshot(d); }
  delete s.year;
}

/** So many years go by, and the chronicle of them is left in `saga.tale`. On a draft. */
export function goBy(s: GameState, policy: Policy, years: number): void {
  const from = yearOf(s.tick);
  s.status = 'active';
  s.result = null;
  s.news = [];
  if (s.realm) { s.realm = draftRealm(s.realm); for (const h of s.realm.houses) { if (!h.failed) h.dale = draft(h.dale); if (h.dale.status !== 'active' || !homesIn(h.dale)) h.failed = true; } }
  const n = 1 + (s.realm?.houses.length ?? 0);
  const at = (i: number): GameState => (i === 0 ? s : s.realm!.houses[i - 1].dale);
  const alive = Array.from({ length: n }, (_, i) => i).filter(i => i === 0 || !s.realm!.houses[i - 1].failed);
  const was = alive.map(i => look(s, at(i)));
  const purse = { ...s.purse };
  const silver = s.silver;
  const why: Record<Fig, Why>[] = Array.from({ length: n }, () => ({ homes: [], food: [], buildings: [], arms: [], manors: [], standing: [] }));
  /** Do it, and put down what it changed to these reasons. A figure it names no reason for is put to the first. */
  const during = (text: string, fn: () => void, by: Partial<Record<Fig, string>> = {}) => {
    const a = alive.map(i => look(s, at(i)));
    fn();
    alive.forEach((i, k) => { const b = look(s, at(i)); for (const f of Object.keys(b) as Fig[]) add(why[i][f], by[f] ?? text, b[f] - a[k][f]); });
  };
  let begun = 0; let ended = 0; let dropped = 0;
  const lines: Chronicle['lines'] = [];
  const news = (year: number, extra: [string, Tone][] = []) => {
    const l = [...extra, ...s.news.filter(x => !DULL.test(x.text)).map((x): [string, Tone] => [x.text, x.tone])];
    s.news = [];
    if (l.length) lines.push({ year, text: l.map(x => x[0]).join(' '), tone: l.some(x => x[1] === 'bad') ? 'bad' : l.some(x => x[1] === 'good') ? 'good' : 'plain' });
  };

  // The day the chapter closes.
  const ways = alive.map((i): Years => ({ left: 0, going: 0, policy: i ? theirPolicy(s, i - 1) : policy, habit: habitOf(at(i)), due: 500, built: 0, fell: 0, worn: 0, full: false, keep: at(i).silver }));
  // Every term there is to come is heard, and paid for.
  const law = () => { for (let k = 0; k < 9 && s.realm!.suits.length; k++) hear(s); };
  during('men and loads come home', () => { disperse(s); for (const i of alive) layDown(at(i)); });
  if (s.realm) during('suits settled', law, { homes: 'land that changed hands', buildings: 'land that changed hands', food: 'land that changed hands', arms: 'land that changed hands' });
  news(from);

  for (let y = 0; y < years; y++) {
    const year = from + y + 1;
    const extra: [string, Tone][] = [];
    for (const d of dales(s)) { if (d !== s && d.status !== 'active') continue; d.tick += YEAR; moveClock(d, YEAR); }
    for (const [k, i] of alive.entries()) {
      const w = ways[k];
      // Asked for afresh each time: a dale is copied whenever land passes.
      const d = at(i);
      if (!y) { begun = i ? begun : d.buildings.filter(b => (!b.up && !b.homes) || b.pile).length; }
      during('what was begun being finished', () => { const k2 = finishSome(d); if (!i) ended += k2; if (!y) housed(d); });
      let gone = 0;
      const food = d.book;
      const cooked = FOOD.reduce((t, g) => t + food[g].used, 0) - food.meal.made;
      const store = foodInStore(d);
      const bought = food.bread.in;
      // The corn is last summer's, and the weather of the year that begins is settled today.
      const corn = harvest(d);
      income(d, w, foodInStore(d) < corn.eats);
      const hungry = table(d, corn.eats);
      // Nobody founds a household in a year that has eaten the store bare.
      const feeds = corn.feeds && (foodInStore(d) + inStore(d, 'oats')) * 2 >= homesIn(d);
      d.harvest = d.guard ? weatherOf(d, Math.floor(d.tick / YEAR)) : d.setup.weather ? [3, 4, 4, 4, 5][dice(d, 5)] : 4;
      // Eaten, and got: the two halves of the same change.
      const ate = FOOD.reduce((t, g) => t + d.book[g].used, 0) - d.book.meal.made - cooked;
      const came = d.book.bread.in - bought;
      add(why[i].food, 'what was eaten', -ate);
      add(why[i].food, 'food bought', came);
      add(why[i].food, 'corn, fish and the byre', foodInStore(d) - store + ate - came);
      during('the year’s trade', () => living(d, w, y, years), { arms: 'arms laid in' });
      const plague = SICKNESS[year];
      if (plague) during(`the sickness of ${year}`, () => { const died = sicken(d, plague); if (!i) extra.push([died ? `The sickness came back, and took ${died === 1 ? 'one' : died} of the dale’s grown hands.` : 'The sickness came back, and passed this dale by.', 'bad']); });
      during('hunger', () => { gone = hungry ? depart(d, Math.min(hungry, Math.ceil(homesIn(d) / RATES.leave))) : 0; });
      if (gone && !i) extra.push([`There was not bread for everybody, and ${some(gone, 'household')} left.`, 'bad']);
      during('the terms they were offered', () => { w.left += quit(d, w); });
      during('what fell down unmended', () => wear(d, w));
      const stood = d.buildings.length;
      during('births and new households', () => grow(d, w, year, years, feeds && !hungry, i > 0), { buildings: 'new building' });
      during('new building', () => {
        const failed = new Set<Kind>();
        for (let k2 = 0; k2 < (w.policy === 'plant' ? 3 : 2) + Math.floor(homesIn(d) / 40); k2++) if (!works(d, i > 0, failed, w.policy === 'plant')) break;
        if (!i) return;
        const need = d.buildings.find(b => b.kind === 'chapel' && b.up && b.level < 2 && d.tier > 0);
        const b = need ?? d.buildings.filter(x => x.up && !NOT_RAISED.includes(x.kind) && x.level < levelCap(d.tier)).sort((p, q) => p.level - q.level || p.id - q.id)[0];
        if (b) raiseUp(d, b);
        while (reachedNext(d)) { d.tier++; tell(s, `${The(s, i)} has made ${/^H/.test(tierName(d.tier)) && d.tier > 0 ? 'an' : 'a'} ${tierName(d.tier).toLowerCase()} of ${d.name}.`); }
      });
      w.built += d.buildings.length - stood;
      const g = d.guard;
      if (g) {
        const butts = d.buildings.some(b => b.kind === 'butts' && b.up);
        const arm = w.policy === 'arm';
        if (butts) g.practice = Math.max(g.practice, Math.min(g.practice + RATES.practice.butts + (arm ? RATES.practice.arm : 0), RATES.practice.most + (arm ? RATES.practice.more : 0)));
        else if (!arm && y % RATES.practice.lost === 0) g.practice = Math.max(0, g.practice - 1);
        if (s.war) during('riders out of the north', () => { const t = riders(d, w.policy === 'arm'); if (t && !i) extra.push([t, /carried off/.test(t) ? 'bad' : 'good']); });
      }
      if (d.setup.manor) for (let q = 0; q < 4; q++) drift(d);
      for (const b of d.buildings) if (b.homes > 0) b.heart = Math.max(25, b.heart);
    }
    if (s.realm) {
      const land = { homes: 'land that changed hands', buildings: 'land that changed hands', food: 'land that changed hands', arms: 'land that changed hands' };
      during('land that changed hands', () => wallsClose(s));
      during('suits settled', law, land);
      during(s.buildings.some(b => b.kind === 'chapel' && b.up && b.level > 1) ? 'taxes paid, a church kept, and the years’ dealings' : 'taxes paid, and the years’ dealings', () => michaelmas(s), { ...land, manors: 'land that changed hands' });
      if (s.war) during('Percy’s judgement', () => peace(s), { ...land, manors: 'Percy’s judgement' });
    }
    if (s.family) during('the family', () => familyYear(s));
    news(year, extra);
  }
  if (s.realm) during('suits settled', law, { homes: 'land that changed hands', buildings: 'land that changed hands', food: 'land that changed hands', arms: 'land that changed hands' });
  for (const i of alive) { const d = at(i); during('what was given up', () => { const k = giveUp(d); if (!i) dropped = k; }); sweep(d); during('new building', () => rejoin(d)); during('what the ovens have by them', () => putAway(d)); woods(d, years); d.idle = []; d.news = []; }
  if (s.realm) for (const h of s.realm.houses) { h.memo = {}; h.courted = 0; }
  const mine = ways[0];
  const end = from + years;
  const these = years > 1 ? 'In these years' : 'In the year';
  if (begun) lines.push({ year: from + 1, text: ended >= begun && !dropped ? `${begun === 1 ? 'The one thing' : `The ${begun} things`} begun when the chapter closed ${begun === 1 ? 'was' : 'were all'} finished, out of the stores and the strongbox.` : `Of the ${some(begun, 'thing')} begun when the chapter closed, ${ended ? `${ended} ${ended === 1 ? 'was' : 'were'} finished, out of the stores and the strongbox` : 'none was finished'}${dropped ? `, and ${dropped} ${dropped === 1 ? 'was' : 'were'} given up for want of stuff, silver or hands` : ''}.`, tone: dropped ? 'bad' : 'good' });
  if (mine.left) lines.push({ year: end, text: `${some(mine.left, 'household')} left for a lord with better terms.`, tone: 'bad' });
  if (mine.built || mine.worn || mine.fell) lines.push({ year: end, text: [mine.built ? `${these} ${some(mine.built, 'building')} went up.` : '', mine.worn ? `${some(mine.worn, 'building')} went down a level for want of mending.` : '', mine.fell ? `${some(mine.fell, 'building')} fell.` : ''].filter(Boolean).join(' '), tone: mine.worn + mine.fell > mine.built ? 'bad' : 'plain' });
  if (mine.full) lines.push({ year: end, text: 'More would have come, but there was no more ground of yours to house them on.', tone: 'bad' });

  lines.sort((p, q) => p.year - q.year);

  // The figures.
  const now = alive.map(i => look(s, at(i)));
  const figures: Chronicle['figures'] = [];
  const fig = (name: string, i: number, f: Fig) => { const k = alive.indexOf(i); if (was[k][f] || now[k][f]) figures.push({ name, was: was[k][f], now: now[k][f], why: says(why[i][f], false) }); };
  fig('Households', 0, 'homes');
  if (s.setup.manor) {
    const coin: Why = [];
    for (const l of [...IN, ...OUT]) add(coin, PURSE_SAYS[l], (IN.includes(l) ? 1 : -1) * (s.purse[l] - purse[l]));
    figures.push({ name: 'Silver', was: silver, now: s.silver, pence: true, why: says(coin, true) });
  }
  fig('Food in store', 0, 'food');
  fig('Buildings', 0, 'buildings');
  fig('Arms in store', 0, 'arms');
  if (s.realm) {
    fig('Manors', 0, 'manors');
    fig(`${overlord(s).replace(/^y/, 'Y')}’s opinion`, 0, 'standing');
    for (const i of alive) if (i) fig(`Households of ${s.realm.houses[i - 1].key === 'furness' ? 'the abbey' : houseName(s, i)}`, i, 'homes');
  }
  const tale: Chronicle = { from, to: end, policy, lines, figures };
  if (s.saga) s.saga.tale = tale;
}

/** Quarrels cool, what Percy was asked to judge he judges, and land taken by the sword is nobody's to order back any more. */
function peace(s: GameState): void {
  const t = asTurn(s);
  for (const f of t.w.feuds) { f.heat = Math.max(0, f.heat - 6); if (f.judged) judge(t, f); }
  t.w.feuds = t.w.feuds.filter(f => !s.realm!.houses[f.house - 1].failed && (f.heat > 0 || f.truce > s.tick));
  t.w.grudge = t.w.grudge.map(n => Math.min(100, n + 1));
  t.w.taken = [];
  t.w.reports = [];
}
