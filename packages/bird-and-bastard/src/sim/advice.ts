/**
 * The one thing worth putting right first. Everything that could be done is weighed in pence a year, by what is really
 * being lost: the reeve's own tally of idle work, already followed back to where it began (account.ts), what the stores
 * will need before the next harvest and the next winter, and what the households would do with more. People hungry or
 * cold come before any of it.
 *
 * Nothing here is an order: it only reads. What it offers is always something `refusal` allows at this moment and the
 * stores can pay for, or a thing to look at where only the player can judge. `keepTo` is the same with a memory, so that
 * what is on the screen stays there until it is done or something is clearly worse.
 */
import { distance, within } from './lattice';
import { homesIn, landOf, needsFor, raiseCost, spanFrom, tierName } from './growth';
import { doorOf, siteProblem } from './build';
import { comesFirst, leadTo, madeFor, makersOf, spends, towards } from './aims';
import { WALL_STONE, borders, priceOf as landPrice, wallFee } from './realm';
import { groundKey } from './makers';
import { findRoad, network, occupied, type Net, type Occupied } from './route';
import { roadLoad } from './roads';
import { busyHands, isStore, onTheWay, staffWanted, totalHands } from './logistics';
import { cropOf } from './farm';
import { billsAhead, loadsAVisit, meanHeart, nextPackmen, priceOf, roadOpen, wageBill } from './manor';
import { isWanted, roadName } from './account';
import { closed, refusal, spots, toolsFor, trackCost } from './orders';
import { goodPlot, spotFor, wayToHall } from './suggest';
import { money } from './money';
import { PIEL } from './pielbase';
import { finalAim, objectives } from './objectives';
import { lastAim, promised, promisedPrice } from './chapters';
import { manorsOf } from './land';
import { alarms } from './warread';
import { underArms } from './warmen';
import { waits } from './tick';
import { wing } from './wings';
import { bottlenecks, whyBuilding } from './why';
import { DIFFICULTY, FOOD, GOODS, GOOD_NAME, someOf, LEVEL_NAME, MAX_LEVEL, PRICE, RECIPES, RULES, SEASON, TAX_EACH, TIERS, YEAR, an, makes, noStock, plagueOf, seasonOf } from './rules';
import type { Building, GameAction, GameState, Good, Kind, Road, Stock } from './types';

export type AdviceAction =
  | { do: 'order'; order: GameAction; label: string }
  /** Take up a building to place. `node` is a plot that is good for it now. */
  | { do: 'build'; kind: Kind; node: number; label: string }
  | { do: 'lead'; flag: number; label: string }
  | { do: 'look'; at: { type: 'building' | 'road'; id: number }; label: string };
export interface Advice {
  /** The same trouble has the same id for as long as it lasts. */
  id: string;
  /** danger: people will be hungry or cold. held: work is being lost. aim: nothing is wrong, and this is the way on. */
  grade: 'danger' | 'held' | 'aim';
  title: string;
  why: string;
  cost: string;
  brings: string;
  /** What it is worth, in pence a year. */
  worth: number;
  action: AdviceAction;
  /** What it is about, to be looked at first. */
  more: { type: 'building' | 'road'; id: number } | null;
  /** An aim that will not wait: it stands with what is held up, and is weighed against it. There is always some path that wants stone, and a chapter has an end. */
  due?: true;
  /** Nothing in the dale is held up at all, and the screen may say so. */
  calm?: true;
}

type Want =
  | { how: 'build'; kind: Kind; at?: () => number; label?: string }
  | { how: 'order'; order: GameAction; label: string; cost: string }
  | { how: 'lead'; flag: number }
  | { how: 'look'; at: { type: 'building' | 'road'; id: number }; label: string };
interface Case {
  id: string;
  grade: Advice['grade'];
  title: string;
  /** What is wrong, in one sentence. */
  cause: string;
  /** The same in a few words, for when something else is put before it. */
  called: string;
  brings: string;
  worth: number;
  want: Want;
  more?: Advice['more'];
  /** Worth taking hands off other work for: there is nobody at all doing it, or nobody who still can. */
  must?: boolean;
  due?: true;
  /** What was ordered the other way within the year is asked for again only because the dale has truly changed since: people cold or hungry, or the last of something gone. */
  turned?: boolean;
}

/** Whether there is anything left for it to work on. */
const canWork = (s: GameState, b: Building): boolean => !(b.kind === 'quarry' && !s.rocks.some(x => x[1] > 0 && distance(landOf(s), x[0], b.node) <= 5)) && !(b.kind === 'woodcutter' && treesBy(s, b.node) < TREES_NEAR);

const GRADE = { danger: 2, held: 1, aim: 0 } as const;
const many = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;
const loads = (n: number, g?: Good) => `${many(Math.max(1, Math.round(n)), 'load')}${g ? ` of ${GOOD_NAME[g]}` : ''}`;
/** What there is of something, said as a sentence begins: never one load where there is none. */
const there = (n: number, g: Good) => (n < 1 ? `There ${are(g)} no ${GOOD_NAME[g]}` : `There ${n === 1 ? 'is' : 'are'} ${loads(n, g)}`);
const nameOf = (k: Kind) => RULES[k].name.toLowerCase().replace('austhwaite ', '');
const a = (k: Kind) => an(nameOf(k));
const few = (g: Good) => ['too', are(g) === 'are' ? 'few' : 'little', GOOD_NAME[g]].join(' ');
/** Of the hands with nothing to do, how many there are. */
const ofFree = (l: Look) => (l.free === 1 ? 'the only one that is free' : `of the ${l.free} that are free`);
const own = (n: number) => (n === 1 ? 'He will work his own land.' : 'They will work their own land.');
const are = (g: Good) => (/s$/.test(GOOD_NAME[g]) ? 'are' : 'is');
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const list = (x: string[]) => (x.length < 2 ? x.join('') : `${x.slice(0, -1).join(', ')} and ${x[x.length - 1]}`);
const listGoods = (c: Partial<Stock>) => list(GOODS.filter(g => c[g]).map(g => someOf(c[g]!, g)));
const seasons = (ticks: number) => (ticks < SEASON * 0.75 ? 'within the season' : ticks < SEASON * 1.5 ? 'in about a season' : ticks < SEASON * 2.5 ? 'in about two seasons' : 'within the year');

/** How much an order to keep so many in store will bring, in one figure for the whole of a card: what is wanting, and no more than they carry at a time. */
const toBuy = (l: Look, g: Good, n: number) => n - l.has(g);
const atATime = (l: Look, m: number) => (m > loadsAVisit(l.s) ? `, ${loadsAVisit(l.s)} at most at a visit` : '');

/** Loads a year a hand brings home from the ground, walking there and back. */
const A_YEAR: Partial<Record<Kind, number>> = { woodcutter: 11, quarry: 11, peat: 9, fishery: 6, meadow: 9, slate: 8, ironpit: 10 };
const yearly = (b: Pick<Building, 'kind' | 'level'>): number => ((RECIPES[b.kind] ? Math.floor(YEAR / RECIPES[b.kind]!.ticks) : A_YEAR[b.kind] ?? 0) * (3 + b.level)) / 4;
/** Whose hands are let go first when there are not enough. Never those that feed or warm the dale. */
const LESSER: readonly Kind[] = ['stable', 'tannery', 'fulling', 'weaver', 'smithy', 'bloomery', 'ironpit', 'charcoal', 'sheepfold', 'brewhouse', 'malthouse', 'slate', 'quarry', 'coppice', 'sawpit', 'woodcutter'];

/** Those that make what everything is built of: begun again on advice, they are not stopped again within the year, whatever else is short. */
const BUILT_OF: readonly Kind[] = ['woodcutter', 'sawpit', 'quarry'];

/** Good plots already looked for. Everything that decides one is in its key, so remembering it changes no result. */
const plots = new Map<string, number | number[] | null>();
const TREES_NEAR = 5;

/** The dale as it stands this moment, each part worked out once and only if it is asked for. */
class Look {
  readonly h: number;
  readonly net: Net;
  readonly coming: ReturnType<typeof onTheWay>;
  readonly free: number;
  /** Every hand has work, and there is more waiting for one. */
  readonly tight: boolean;
  readonly sites: Building[];
  private occ: Occupied | null = null;
  private ground = '';
  constructor(readonly s: GameState) {
    this.h = homesIn(s);
    this.net = network(s);
    this.coming = onTheWay(s);
    this.free = totalHands(s) - busyHands(s);
    this.sites = s.buildings.filter(b => !b.up);
    this.tight = this.free <= 0 && this.waiting > 0;
  }
  /** Places of work, sites and paths that want a hand and have none. */
  get waiting(): number { return (this.wait ??= this.countWaiting()); }
  private wait: number | null = null;
  /** Hands that would be at the work there is, if every place had its own. */
  get places(): number { return this.s.buildings.reduce((n, b) => n + (b.kind === 'watch' || (b.up && !b.on) ? 0 : RULES[b.kind].staff), 0); }
  private countWaiting(): number {
    const { s } = this;
    const going = new Set(s.walkers.filter(w => w.role === 'worker' || w.role === 'builder' || w.role === 'carrier').map(w => w.to));
    let n = 0;
    for (const b of s.buildings) if (b.kind !== 'watch' && b.staff < staffWanted(s, b) && !going.has(b.id)) n++;
    const idle = new Set<number>();
    for (const f of s.flags) for (const l of f.goods) { const r = this.net.way(f.id, l); if (r && !r.c && !going.has(r.id)) idle.add(r.id); }
    return n + idle.size;
  }
  get o(): Occupied { return (this.occ ??= occupied(this.s)); }
  count(k: Kind, up = false): number { return this.s.buildings.reduce((n, b) => n + Number(b.kind === k && (b.up || !up)), 0); }
  private stock: Stock | null = null;
  private due: Stock | null = null;
  has(g: Good): number {
    if (!this.stock) { this.stock = noStock(); for (const b of this.s.buildings) if (isStore(b)) for (const x of GOODS) this.stock[x] += b.stock[x]; }
    return this.stock[g];
  }
  /** What sites, and buildings being raised, have still to be sent. */
  owed(g: Good): number {
    if (!this.due) {
      this.due = noStock();
      for (const b of this.s.buildings) {
        if (b.up && !b.pile) continue;
        const cost = b.up ? raiseCost(b, b.level + 1) : RULES[b.kind].cost;
        for (const x of GOODS) if (cost[x]) this.due[x] += Math.max(0, cost[x]! - (b.up ? b.pile![x] : b.stock[x]) - this.coming(b.id, x));
      }
    }
    return this.due[g];
  }
  private stuck: ReturnType<typeof bottlenecks> | null = null;
  /** All that is held up at this moment, as the screen lists it. */
  get held(): ReturnType<typeof bottlenecks> { return (this.stuck ??= bottlenecks(this.s)); }
  /** What the hall can send: what lies in a storehouse on land by itself builds nothing here. */
  private near: Stock | null = null;
  spare(g: Good): number {
    if (!this.near) { this.near = noStock(); for (const b of this.s.buildings) if (isStore(b) && (b === this.s.buildings[0] || this.joined(b.flag))) for (const x of GOODS) this.near[x] += b.stock[x]; }
    return this.near[g] - this.owed(g);
  }
  /** Anything the lie of the buildings and paths alone decides, found once for as long as they stand so. */
  once<T extends number | number[] | null>(what: string, find: () => T): T {
    const { s } = this;
    if (!this.ground) this.ground = `${groundKey(s)}/${s.seat}/${s.holds?.join() ?? ''}/${s.buildings.map(b => `${b.node}${b.up ? '' : '.'}${b.flag}`).join()}/${s.flags.map(f => `${f.id}:${f.node}`).join()}/${s.roads.map(r => `${r.id}:${r.len}:${r.path.join(' ')}`).join()}/${s.rocks.map(r => r[0]).join()}`;
    const key = `${what}/${this.ground}`;
    let n = plots.get(key);
    if (n === undefined) { if (plots.size > 160) plots.clear(); plots.set(key, (n = find())); }
    return n as T;
  }
  /** A plot for it, or -1. */
  plot(k: Kind, find: () => number = () => spotFor(this.s, k, 70), as = ''): number { return this.once(`${k}${as}${k === 'woodcutter' ? this.s.trees : ''}`, () => goodPlot(this.s, k, find())); }
  wayHome(flag: number): number[] | null { return this.once(`way${flag}`, () => wayToHall(this.s, flag)); }
  wayRound(r: Road): number[] | null { return this.once(`round${r.id}`, () => round(this, r)); }
  joined(flag: number): boolean { return this.net.to(this.s.buildings[0].flag).has(flag); }
}

const treesBy = (s: GameState, node: number, r = 7) => within(landOf(s), node, r).filter(n => s.trees[n] === '1').length;

/** Whether an empty cottage would be taken: the food, the road, and the dale's good name. */
function settlers(s: GameState): boolean {
  const c = s.chapter;
  if (s.setup.pestilence && (c.stage === 'sick' || (c.stage === 'after' && s.tick < plagueOf(s).again) || (c.stage === 'warned' && c.choice === 'shut'))) return false;
  if (s.guard?.shy && s.tick < s.guard.shy) return false;
  return !s.setup.manor || meanHeart(s) >= 40;
}

/** Everything worth doing, weighed. */
function cases(l: Look): Case[] {
  const { s, h } = l;
  const out: Case[] = [];
  const add = (c: Case) => { if (c.worth >= 1) out.push({ ...c, worth: Math.round(c.worth) }); };
  const build = (kind: Kind, c: Omit<Case, 'id' | 'want' | 'title'> & { title?: string; at?: () => number }) => {
    if (closed(s, kind) !== null) return;
    // What stands already and was stopped is begun again before another is built beside it.
    const shut = RULES[kind].staff ? s.buildings.find(b => b.kind === kind && b.up && !b.on && canWork(s, b)) : undefined;
    if (shut) {
      if (l.tight && !c.must && s.buildings.some(b => b !== shut && b.kind === kind && b.on)) return;
      const n = RULES[kind].staff;
      add({ ...c, id: `start:${shut.id}`, title: `Start the ${nameOf(kind)} again`, brings: `One stands already, and was stopped. ${c.brings}`, turned: c.turned || c.grade === 'danger' || (c.must && kind !== 'coppice'), want: { how: 'order', order: { type: 'WORK', id: shut.id, on: true }, label: 'Start work again', cost: `${cap(many(n, 'hand'))}, ${l.free >= n ? ofFree(l) : 'taken from other work'}.` }, more: at(shut) });
      return;
    }
    add({ title: `Build ${a(kind)}`, ...c, id: `build:${kind}`, want: { how: 'build', kind, at: c.at } });
  };
  const up = (k: Kind) => s.buildings.filter(b => b.kind === k && b.up);
  const find = (k: Kind) => s.buildings.find(b => b.kind === k && b.up);
  const at = (b: Building | undefined): Advice['more'] => (b ? { type: 'building', id: b.id } : null);
  const season = seasonOf(s.tick);
  const year = s.tick % YEAR;
  // The tally began at Michaelmas, or on the first day. Too young a tally is read as if it were a season old.
  const share = YEAR / Math.max(SEASON, s.tick - s.since.tick);
  const lost = (kind: 'hands' | 'none' | 'more' | 'spent', g?: Good) => s.idle.reduce((n, x) => n + (x.kind === kind && (!g || x.good === g) ? x.lost : 0), 0) * share / 100;
  const open = s.setup.manor && roadOpen(s);
  const empty = s.buildings.reduce((n, b) => n + (b.kind === 'cottage' && b.up ? Math.max(0, b.level - b.homes) : 0), 0);
  const homeSites = l.sites.filter(b => b.kind === 'cottage' && !b.adults).length + s.buildings.filter(b => b.kind === 'cottage' && b.pile).length;
  const soon = h + empty + homeSites;

  // ---- Bread. ----
  const farms = s.buildings.filter(b => b.kind === 'farm');
  const oats = farms.filter(b => b.crop === 'oats');
  const harvest = oats.reduce((n, b) => n + b.fields.length * 2 * (3 + b.level) / 4, 0);
  const mills = l.count('mill');
  const ovens = l.count('bakehouse');
  const fish = s.buildings.filter(b => b.kind === 'fishery').reduce((n, b) => n + yearly(b), 0);
  const dairy = s.buildings.filter(b => b.kind === 'vaccary').reduce((n, b) => n + yearly(b) * 0.8, 0);
  const corn = l.has('oats') + s.buildings.reduce((n, b) => n + (b.kind === 'mill' ? b.stock.oats : b.kind === 'bakehouse' ? b.stock.meal : 0), 0);
  const food = FOOD.reduce((n, g) => n + l.has(g), 0);
  const eats = s.buildings.reduce((n, b) => n + (b.tenure === 'husbandman' ? b.homes : b.homes * 2), 0);
  // Loads eaten between now and the first of the next corn, less what is in hand and what comes in by then.
  const next = year < 2 * SEASON ? 2 * SEASON - year + 250 : 2 * SEASON + YEAR - year + 250;
  const reaping = season === 2 ? farms.reduce((n, b) => n + (b.up && b.crop === 'oats' ? Math.max(0, cropOf(b, s.harvest) - b.reaped) : 0), 0) : 0;
  const inHand = food + (mills ? corn + reaping : 0);
  const gap = Math.ceil((eats * next) / YEAR - inHand - ((fish + dairy) * next) / YEAR);
  const lasts = eats ? Math.floor((inHand * YEAR) / eats) : YEAR * 9;
  const hungry = s.buildings.filter(b => b.kind === 'cottage' && b.homes && b.hungry > 0).length;
  const bare = hungry > 0 || lasts < SEASON * 1.5;
  // What husbandmen pay at Michaelmas comes in with the harvest.
  const growing = harvest + fish + dairy + 5 * s.buildings.reduce((n, b) => n + (b.tenure === 'husbandman' ? b.homes : 0), 0);
  const wantFood = (soon + 1) * 2;
  const least = `${many(h, 'household')} will eat ${loads(eats)} a year`;
  const gives = growing >= 1 ? `about ${Math.round(growing)}` : 'none';
  /** Why more is to be grown: for those who are here, or, when they are fed, for those who would come. */
  const grow = growing < eats ? `${least}, and the fields and the river give ${gives}.` : `The fields and the river give ${gives} loads a year. That feeds the ${many(h, 'household')} there ${h === 1 ? 'is' : 'are'}, who eat ${Math.round(eats)}, with little to spare for a bad harvest or for anybody new.`;

  if (harvest + corn > 0 && !mills) build('mill', {
    grade: food < eats * 0.75 ? 'danger' : 'held', worth: Math.max(harvest, corn) * PRICE.bread,
    cause: `${harvest ? `The dale grows ${loads(harvest, 'oats')} a year` : `There ${Math.round(corn) === 1 ? 'is' : 'are'} ${loads(corn, 'oats')} in store`} and nothing to grind ${harvest || corn > 1 ? 'them' : 'it'} with, and the food in store will last ${lasts < YEAR ? 'less than a year' : lasts < YEAR * 1.35 ? 'little more than a year' : lasts < YEAR * 1.75 ? 'about a year and a half' : 'two years or so'}.`,
    called: 'the want of a mill', brings: `Meal from every load of oats. ${least}.`, more: at(farms[0]),
  });
  else if (harvest + corn > 0 && !ovens) build('bakehouse', {
    grade: 'held', worth: Math.min(eats, harvest + corn) * PRICE.bread / 2 + (l.count('mill', true) ? 80 : 0),
    cause: 'Meal boiled for pottage feeds a house for two thirds as long as the same meal baked.',
    called: 'the want of an oven', brings: `Half as many meals again from the same oats: about ${loads(Math.min(eats, harvest + corn) / 3)} of food saved in a year.`, more: at(find('mill')),
  });
  else for (const k of ['mill', 'bakehouse'] as const) {
    const g: Good = k === 'mill' ? 'oats' : 'meal';
    const heap = k === 'mill' ? corn : l.has('meal') + corn / 2;
    if (heap > h * 2 + 20 && l.count(k) < h / 22 + 1 + heap / 80 && !l.sites.some(b => b.kind === k)) build(k, { grade: 'held', worth: (heap - h * 2) * 4, cause: `${there(l.has(g), g)} in store and more coming than one ${nameOf(k)} can work.`, called: `the heap of ${GOOD_NAME[g]}`, brings: `Another ${loads(yearly({ kind: k, level: 1 }))} a year ${k === 'mill' ? 'ground' : 'baked'}.`, more: at(find(k)), title: `Build another ${nameOf(k)}` });
  }
  // What stands idle for want of a hand while people are hungry gets the next one.
  if (bare && corn > 1) for (const k of ['mill', 'bakehouse'] as const) {
    const b = s.buildings.find(x => x.kind === k && !x.first && !(x.up && x.staff) && (!x.up || x.stock[k === 'mill' ? 'oats' : 'meal'] < 2));
    if (b) add({ id: `first:${b.id}`, grade: 'danger', title: `Serve the ${nameOf(k)} first`, cause: `${lasts >= SEASON * 1.5 ? `There is corn enough, and ${many(hungry, 'cottage')} ${hungry === 1 ? 'has' : 'have'} gone without a meal for want of bread.` : `Food runs out ${lasts < 60 ? 'now' : seasons(lasts)}.`} The ${nameOf(k)} waits its turn behind other work.`, called: `the ${nameOf(k)} kept waiting`, brings: `Whatever it lacks is sent there before anywhere else. ${loads(corn)} of corn and meal are in hand.`, worth: corn * PRICE.meal, want: { how: 'order', order: { type: 'FIRST', id: b.id, first: true }, label: 'Serve it first', cost: 'Nothing but the wait of others.' }, more: at(b) });
  }
  // Corn that nobody cuts before the winter is lost, and the farms do not go before other work unless they are told to.
  if (season === 2 || (season === 1 && year > 1.7 * SEASON)) {
    const left = (b: Building) => (season === 2 ? cropOf(b, s.harvest) - b.reaped : b.fields.length * 2);
    const slow = farms.filter(b => b.up && b.on && !b.first && b.staff < 2 && left(b) > 3).sort((p, q) => left(q) - left(p) || p.id - q.id)[0];
    if (slow && l.free < 1) add({
      id: `first:${slow.id}`, grade: bare ? 'danger' : 'held', title: 'Put the harvest first', cause: `${season === 2 ? `There ${left(slow) === 1 ? 'is' : 'are'} ${loads(left(slow))} of corn standing at the farm, and` : 'Harvest is near, and'} every hand is at other work. What is not cut before winter rots.`, called: 'the corn standing uncut', brings: 'Two hands to the farm before anything else gets them, and the corn in the barn.', worth: left(slow) * PRICE.oats,
      want: { how: 'order', order: { type: 'FIRST', id: slow.id, first: true }, label: 'Serve the farm first', cost: 'Whatever else those two hands were doing.' }, more: { type: 'building', id: slow.id },
    });
  }
  if (gap > 0 && s.setup.manor) {
    // The cheapest thing there is to eat. Meal goes two thirds as far.
    const best = FOOD.filter(g => s.setup.growth || g === 'bread' || g === 'fish' || g === 'meal').map(g => ({ g, ask: priceOf(s, g).ask * (g === 'meal' ? 1.5 : 1) })).sort((p, q) => p.ask - q.ask || FOOD.indexOf(p.g) - FOOD.indexOf(q.g))[0].g;
    const ask = priceOf(s, best).ask;
    const n = Math.min(24, l.has(best) + gap, l.has(best) + Math.floor((s.silver - 10) / ask));
    const comes = nextPackmen(s.tick);
    if (n > l.has(best) && s.trade[best].buy < n - 1 && open && (bare || lasts < next - SEASON / 2)) add({
      id: 'buy:food', turned: bare, grade: 'danger', title: `Buy ${GOOD_NAME[best]} of the packmen`, cause: `${food ? `The food in hand will be gone ${seasons(lasts)}` : 'There is nothing to eat in store'}, and the next corn is ${next > SEASON * 2.5 ? 'most of a year' : 'a season or more'} away.`, called: 'food running out',
      brings: `Up to ${loads(toBuy(l, best, n))} from when they come ${comes - s.tick < SEASON / 2 ? 'this season' : 'next season'}${atATime(l, toBuy(l, best, n))}. It is the cheapest food they carry. The order stands until you change it.`, worth: Math.min(gap, n) * 48,
      want: { how: 'order', order: { type: 'TRADE', good: best, sell: s.trade[best].sell < 0 ? -1 : Math.max(s.trade[best].sell, n), buy: n }, label: `Buy up to ${loads(toBuy(l, best, n))}`, cost: `${money(ask)} a load. The strongbox holds ${money(s.silver)}.` },
    });
  }
  const short = wantFood * 1.1 - growing;
  if (short > 1 && !l.sites.some(b => b.kind === 'farm' || b.kind === 'fishery')) {
    const worth = Math.min(short, 12) * PRICE.bread * (gap > 0 ? 1 : 0.7);
    // A farm gives most, but not before a harvest. The river gives at once, and a little.
    const river = l.plot('fishery') >= 0;
    const field = l.plot('farm') >= 0;
    const c = { grade: 'held' as Case['grade'], worth, cause: grow, called: 'too little food being grown' };
    if (river && (!field || l.count('fishery') < 1 + h / 40) && (gap > 0 || !field || l.count('fishery') < 1)) build('fishery', { ...c, grade: gap > 0 && lasts < next - SEASON ? 'danger' : 'held', worth: Math.min(worth, 7 * PRICE.bread), brings: 'About 6 loads of fish a year, in every season, for three households.' });
    if (field) build('farm', { ...c, brings: `About 12 loads of oats at each harvest, for six households.${season > 0 ? ' It is sown in spring.' : ''}`, more: at(farms[0]) });
  }

  // ---- Fire. ----
  const hearths = s.buildings.reduce((n, b) => n + (b.kind === 'cottage' ? Math.ceil(Math.max(b.homes, b.up ? 0 : 1) / 2) : 0), 0) + Math.max(0, empty > 0 ? 1 : 0);
  // One that has been stopped, or that has stood through a season with nobody to work it, cuts nothing.
  const idle = s.buildings.filter(b => b.kind === 'peat' && b.up && b.on && !b.staff && l.tight);
  const cuts = (b: Building) => (b.kind === 'peat' && b.on && !idle.includes(b) ? yearly(b) : 0);
  const cutters = s.buildings.reduce((n, b) => n + cuts(b), 0);
  const cutting = season < 2 ? 2 * SEASON - year : 0;
  const winter = season === 3 && year - 3 * SEASON < 300 ? 0 : (3 * SEASON - year + YEAR) % YEAR;
  const baked = ovens ? Math.ceil((Math.min(harvest, eats) + 2) / 9) : 0;
  const cold = hearths + Math.ceil((baked * winter) / YEAR) - l.has('peat') - (cutters * cutting) / (2 * SEASON);
  /** Loads a year that would be wanting if every winter had to be met from that year's cutting, and a hearth more. */
  const year2 = hearths + baked + 1 - cutters;
  /** Whether there would still be enough without this one. */
  const warmWithout = (b: Building) => cold + (cuts(b) * cutting) / (2 * SEASON) <= 0;
  /** Whether it can be stopped, and not be wanted again before the year is out. */
  const peatOver = (b: Building) => warmWithout(b) && (year2 + cuts(b) <= 1 || l.has('peat') >= hearths * 1.5 + 4);
  const logs = Math.max(0, l.spare('timber'));
  if (s.buildings.some(b => b.kind === 'cottage' && b.homes)) {
    const colder = `${cap(many(hearths, 'hearth'))} will want a load each at midwinter, and ${there(l.has('peat'), 'peat').replace('There', 'there')} in store.`;
    if ((cold > 0 || (year2 > 1 && l.has('peat') < hearths * 1.5 + 4)) && !idle.length && !l.sites.some(b => b.kind === 'peat')) build('peat', {
      grade: cold > logs && season < 2 ? 'danger' : 'held', worth: (cold > 0 ? cold * 40 : 0) + Math.max(0, year2) * 9 * (season === 1 && year > SEASON * 1.6 ? 0.5 : 1),
      cause: cold > 0 ? colder : `The hearths${baked ? ' and the oven' : ''} burn about ${loads(hearths + baked)} a year, and ${cutters ? `about ${loads(cutters)} ${Math.round(cutters) === 1 ? 'is' : 'are'} cut` : 'none is cut'}. What is in store will see one winter out, and not the next.`, called: 'too little fuel', brings: `About 9 loads a year, cut in spring and summer. A house without fire loses its health, and leaves.`, more: at(find('peat')),
    });
    else if (cold > 0 && season < 2 && idle.length && !idle.some(b => b.first)) add({
      id: `first:${idle[0].id}`, grade: cold > logs ? 'danger' : 'held', title: 'Serve the peat cutting first', worth: Math.ceil(cold) * 40, cause: `${colder} The peat cutting stands empty while its hands are at other work.`,
      called: 'too little fuel', brings: `The next hand to come free, and about ${loads(yearly(idle[0]))} a year. Peat is cut in spring and summer only.`, want: { how: 'order', order: { type: 'FIRST', id: idle[0].id, first: true }, label: 'Serve it first', cost: 'Nothing but the wait of others.' }, more: at(idle[0]),
    });
    if (cold > 0 && open && season > 0) {
      const ask = priceOf(s, 'peat').ask;
      const n = Math.min(40, l.has('peat') + Math.ceil(cold) + 2, l.has('peat') + Math.floor(Math.max(0, s.silver - (cold > logs ? 0 : wageBill(s))) / ask));
      if (n > l.has('peat') && s.trade.peat.buy < n - 3) add({
        id: 'buy:peat', turned: cold > logs, grade: cold > logs ? 'danger' : 'held', title: 'Buy peat before the winter', cause: colder, called: 'the winter’s fuel', worth: Math.ceil(cold) * (cold > logs ? 60 : 12),
        brings: `Up to ${loads(toBuy(l, 'peat', n))} from the packmen${atATime(l, toBuy(l, 'peat', n))}, and nobody cold. They do not come in winter.`,
        want: { how: 'order', order: { type: 'TRADE', good: 'peat', sell: s.trade.peat.sell < 0 ? -1 : Math.max(s.trade.peat.sell, n), buy: n }, label: `Buy up to ${loads(toBuy(l, 'peat', n))}`, cost: `${money(ask)} a load. The strongbox holds ${money(s.silver)}.` },
      });
    }
  }

  // ---- What stands with no path to it. ----
  // Where a manor was lost there may be several: the first a path can be led to, or else the first that can be pulled down. A full store that is neither must not hide the rest.
  const cutOff = s.buildings.filter(b => b.kind !== 'bridge' && !l.joined(b.flag) && (b.kind !== 'cottage' || !b.up || l.wayHome(b.flag)));
  // Land that came by law or by marriage comes with what stands on it: where there is a storehouse among it, it all goes on as it did, and nothing need come down.
  const served = (x: Building) => s.buildings.some(q => isStore(q) && l.net.to(q.flag).has(x.flag));
  const useless = (x: Building) => (!x.up || (RULES[x.kind].staff > 0 && !served(x))) && refusal(s, { type: 'DEMOLISH', id: x.id }) === null;
  const b = cutOff.find(x => l.wayHome(x.flag)) ?? cutOff.find(useless) ?? cutOff.find(x => !x.up) ?? cutOff[0];
  const path = b && l.wayHome(b.flag);
  // The land between may be had again, and then nothing need come down.
  const between = b && !path && s.realm && s.holds ? l.once(`gap:${b.flag}`, () => {
    const land = manorsOf(s);
    return land.manors.filter(m => !s.holds!.includes(m.id) && borders(land, s.holds!, m.id)).slice(0, 12).find(m => wayToHall({ ...s, holds: [...s.holds!, m.id].sort((p, q) => p - q) }, b.flag))?.id ?? -1;
  }) : -1;
  const back = between < 0 ? null : (['WALL', 'BUY'] as const).find(type => refusal(s, { type, manor: between }) === null && s.silver - spends(s, { type, manor: between }) >= billsAhead(s));
  if (b && back) {
    const m = manorsOf(s).manors[between];
    const pence = spends(s, { type: back, manor: between });
    add({ id: `land:${between}`, grade: 'held', title: `${back === 'WALL' ? 'Wall in' : 'Buy'} ${m.name}`, cause: `${cutOff.length === 1 ? `The ${nameOf(b.kind)} is` : `${cap(many(cutOff.length, 'building'))} are`} cut off from the hall, and the only way back is over ${m.name}.`, called: 'what is cut off from the hall', brings: 'Ground to lead a path over, and whatever else the land is good for.', worth: 300, want: { how: 'order', order: { type: back, manor: between }, label: back === 'WALL' ? 'Wall it in' : 'Buy it', cost: `${back === 'WALL' ? `${cap(loads(WALL_STONE, 'stone'))}, and ` : ''}${money(pence)}, of the ${money(s.silver)} in the strongbox.` } });
  } else if (b) {
    const c = { id: `join:${b.id}`, grade: 'held' as const, title: `Lead a path to the ${nameOf(b.kind)}`, cause: `No path joins the ${nameOf(b.kind)} to the hall, so nothing can reach it and nothing can leave.`, called: `the ${nameOf(b.kind)} with no path`, brings: b.up ? 'It can be worked, and what it makes can be carried.' : 'It can be built.', worth: b.up ? 300 : 260, more: at(b) };
    if (path) add({ ...c, want: { how: 'order', order: { type: 'ROAD', path }, label: 'Lead the shortest path', cost: `${many(path.length - 1, 'step')} of path, and a carrier when there is something to carry.` } });
    else if (useless(b)) add({ ...c, title: `Pull down the ${nameOf(b.kind)} that no path can reach`, cause: `No path joins the ${nameOf(b.kind)} to the hall, and there is no ground left to lead one over.`, brings: 'A clear plot, and one thing the fewer waiting for what cannot come.', want: { how: 'order', order: { type: 'DEMOLISH', id: b.id }, label: 'Pull it down', cost: 'What went into it will not come back.' } });
    else if (!served(b)) add({ ...c, worth: 40, brings: 'No short way was found. It may have to go round, or be pulled down.', want: { how: 'lead', flag: b.flag } });
  }

  // ---- Timber, boards and stone: what everything is built of. ----
  const saws = l.count('sawpit');
  const woods = up('woodcutter').filter(b => treesBy(s, b.node) >= TREES_NEAR).length + l.sites.filter(b => b.kind === 'woodcutter').length;
  const lean = l.has('boards') < 6;
  if (!saws) build('sawpit', { grade: 'held', worth: lean ? 340 : 230, cause: `Nearly everything is built of boards. ${there(l.has('boards'), 'boards')} in store, and nobody in the dale can saw another.`, called: 'having no sawpit', brings: 'About 24 loads of boards a year while there is timber: eight cottages’ worth.' });
  const wantWoods = saws ? 2 + h / 22 : 1;
  if (woods < Math.floor(wantWoods) && (l.has('timber') < 14 || !woods)) build('woodcutter', {
    grade: 'held', worth: (woods ? 90 + lost('more', 'timber') * 12 : 250) + (l.has('timber') < 4 ? 60 : 0), cause: woods ? `The saw could cut 24 loads of timber a year, and ${woods === 1 ? 'one man fells' : `${woods} men fell`} about ${woods * 11}.` : `${there(l.has('timber'), 'timber')} in store, and nobody ${up('woodcutter').length ? 'has enough trees within reach' : 'fells more'}.`,
    called: 'too little timber', brings: 'About 11 loads of timber a year.', must: !woods || l.has('timber') < 4, more: at(find('sawpit')), ...(woods ? { title: 'Build another woodcutter' } : {}),
  });
  else if (saws === 1 && h > 40 && lost('more', 'boards') + lost('none', 'boards') > 3) build('sawpit', { grade: 'held', worth: lost('more', 'boards') * 12, cause: 'The one sawpit cannot keep up with what is being built.', called: 'too few boards', brings: 'About 24 more loads of boards a year.', title: 'Build another sawpit' });
  const worked = up('woodcutter');
  const planted = s.buildings.filter(b => b.kind === 'coppice');
  if (worked.length && planted.length < Math.floor(1 + h / 16) && !l.sites.some(b => b.kind === 'coppice')) {
    const m = landOf(s);
    const bald = worked.filter(b => !planted.some(p => distance(m, p.node, b.node) <= 5)).sort((p, q) => treesBy(s, p.node) - treesBy(s, q.node) || p.id - q.id)[0];
    if (bald) {
      const left = treesBy(s, bald.node);
      build('coppice', { grade: 'held', must: left < 8, worth: left < 12 ? 130 : left < 24 ? 75 : 30, cause: `The woodcutter has ${left ? many(left, 'tree') : 'no trees'} left within reach, and a planted one takes a year to grow.`, called: 'the wood running out', brings: 'A wood that lasts. Set him down close by the woodcutter.', more: at(bald),
        at: () => { for (const n of within(m, bald.node, 5)) if (siteProblem(m, l.o, s, 'coppice', n) === null) return n; return spotFor(s, 'coppice', 40); } });
    }
  }
  const rocky = (b: Building) => s.rocks.some(x => x[1] > 0 && distance(landOf(s), x[0], b.node) <= 5);
  const spent = worked.find(b => woods > 0 && !treesBy(s, b.node) && !planted.some(p => distance(landOf(s), p.node, b.node) <= 6)) ?? up('quarry').find(b => !rocky(b));
  if (spent) {
    const wood = spent.kind === 'woodcutter';
    add({ id: `clear:${spent.id}`, grade: 'held', title: `Pull down the spent ${nameOf(spent.kind)}`, cause: wood ? 'He has felled every tree within reach, and nobody is planting there.' : 'The outcrop beside it is worked out, and stone does not grow again.', called: `${a(spent.kind)} with nothing to ${wood ? 'fell' : 'cut'}`, brings: 'A clear plot, and one hand who is not kept waiting.', worth: 24, want: { how: 'order', order: { type: 'DEMOLISH', id: spent.id }, label: 'Pull it down', cost: `${cap(listGoods(RULES[spent.kind].cost))} went into it, and will not come back.` }, more: at(spent) });
  }
  const cutsStone = s.buildings.some(b => (b.kind === 'quarry' && (!b.up || rocky(b))) || b.kind === 'slate');
  if (!cutsStone) {
    const c = { grade: 'held' as const, worth: l.has('stone') < 5 ? 210 : l.has('stone') < 9 ? 160 : 80, cause: `Every hearth and footing wants stone. ${there(l.has('stone'), 'stone')} left, and nobody cuts it.`, called: 'no stone being cut', must: true };
    if (s.rocks.some(r => r[1] > 0) && l.plot('quarry') >= 0) build('quarry', { ...c, brings: 'About 11 loads of stone a year, until the outcrop is worked out.' });
    else if (closed(s, 'slate') === null) build('slate', { ...c, brings: 'About 8 loads a year, stone and slate, and the fellside is never worked out.' });
  }
  if (open) for (const g of ['stone', 'timber', 'boards'] as const) {
    const ask = priceOf(s, g).ask;
    const made = s.buildings.some(b => b.up && b.on && makes(b.kind, g));
    // A grown dale builds with what silver there is over what must be kept: by as many loads as it has use for, and no fewer than are worth the asking.
    const over = s.setup.growth ? Math.floor((s.silver - keptBy(s)) / (2 * ask)) : 0;
    const stock = Math.min(30, 10 + Math.floor(h / 6));
    // What has been begun and cannot go on without it is bought whatever is being saved for, while the next wages can be paid.
    const begun = s.setup.growth && l.spare(g) < 0 && s.trade[g].buy <= l.has(g) ? Math.min(8, 2 - l.spare(g), Math.floor((s.silver - wageBill(s)) / ask)) : 0;
    const more = over >= 4 && l.spare(g) < stock / 2 && s.trade[g].buy < stock - 4;
    if (!more && begun < 3 && (l.spare(g) >= (g === 'stone' ? 4 : 3) || s.trade[g].buy > 0)) continue;
    if (!more && begun < 3 && made && !(l.spare(g) < 1 && lost('none', g) + lost('more', g) > 2)) continue;
    const n = more ? Math.min(stock, l.has(g) + over) : begun >= 3 ? l.has(g) + begun : l.has(g) + Math.min(8 - l.has(g), Math.floor((s.silver - Math.max(60, wageBill(s))) / ask));
    if (toBuy(l, g, n) >= 3 && n > s.trade[g].buy) add({ id: `buy:${g}`, grade: 'held', title: `Buy ${GOOD_NAME[g]} of the packmen`, cause: `${l.has(g) ? `Only ${loads(l.has(g), g)} ${l.has(g) === 1 ? 'is' : 'are'} in store` : `There ${are(g)} no ${GOOD_NAME[g]} in store`}, and ${more ? `there is silver to build with sooner than the dale can ${g === 'stone' ? 'cut' : g === 'boards' ? 'saw' : 'fell'} for itself` : 'nothing can be built until there is more'}.`, called: few(g), brings: `Up to ${loads(toBuy(l, g, n))} at their next visit.`, worth: more ? 150 : made ? 60 : 100,
      want: { how: 'order', order: { type: 'TRADE', good: g, sell: s.trade[g].sell < 0 ? -1 : Math.max(n, s.trade[g].sell), buy: n }, label: `Buy up to ${loads(toBuy(l, g, n))}`, cost: `${money(ask)} a load. The strongbox holds ${money(s.silver)}.` } });
  }

  // ---- Hands. ----
  // What an open aim is being made at is not stopped for want of hands, but where people have gone without a meal.
  // In the ninth chapter not there either: there is somebody to ask for bread, and nobody to ask for the rest.
  const aimed = hungry && s.saga?.chapter !== PIEL ? new Set<Kind>() : madeFor(s);
  const come = settlers(s);
  const still = s.buildings.filter(b => b.up && !b.on).length;
  const fed = food * 2 >= h + 1 && food >= Math.min(8, h) && (growing >= (soon + 1) * 1.6 || food + corn > h * 1.5);
  const idleHands = lost('hands');
  const wanting = l.waiting;
  // What is being built and has its stuff lying on a path: which path, and which building. Whatever would move it is worth more than the load is.
  const stuck = new Map<number, Building>();
  if (s.setup.growth) {
    const going = new Map(s.buildings.filter(b => !b.up || b.pile).map(b => [b.id, b]));
    for (const f of s.flags) for (const x of f.goods) { const b = going.get(x.to); const r = b && l.net.way(f.id, x); if (r && !stuck.has(r.id)) stuck.set(r.id, b); }
  }
  /** One of those that waits for want of a carrier. */
  const unmanned = [...stuck].map(([id, b]) => ({ r: l.net.road(id)!, b })).find(x => !x.r.c && l.net.flag(x.r.a)!.goods.concat(l.net.flag(x.r.b)!.goods).filter(y => y.to === x.b.id).length > 1)?.b;
  const room = come && fed && empty === 0 && homeSites < 1 + Math.floor(h / 24) && (s.setup.growth || h < 30);
  const men = s.guard ? underArms(s) : 0;
  if (men && s.guard && s.war && !alarms(s).length && !s.war.bands.some(b => b.side === 0 || b.against === 0) && refusal(s, { type: 'STAND_DOWN' }) === null) add({
    id: 'home:levy', grade: 'held', title: 'Send the levy home', cause: `${many(men, 'man', 'men')} ${men === 1 ? 'stands' : 'stand'} under arms, and nobody has been seen on your land.`, called: 'men kept under arms', brings: `${many(men, 'hand')} back at work, and hearts the easier for it.`, worth: men * 90,
    want: { how: 'order', order: { type: 'STAND_DOWN' }, label: 'Send them home', cost: 'Nothing. They can be called again.' },
  });
  /** Bread will not last two seasons, and there is nobody to spare for anything else. */
  const starving = gap > 0 && lasts < SEASON * 2 && l.free < 1;
  if (l.tight || idleHands > 6) {
    const cause = l.tight ? `Every one of the ${totalHands(s)} hands is busy, and ${many(wanting, 'job')} ${wanting === 1 ? 'waits' : 'wait'} for somebody to do ${wanting === 1 ? 'it' : 'them'}.` : `Work has stood waiting for hands since ${s.tick - s.since.tick < 60 ? 'Michaelmas' : 'the last account'}: about ${loads(idleHands)} a year go unmade.`;
    const worth = 90 + idleHands * 14 + (l.tight ? wanting * 30 : 0);
    if (room) home({ grade: 'held', cause, called: 'the want of hands', worth });
    // One place at a time, and only where another goes on making the same: stop them all, and the dale wants for it within the year.
    if (l.tight && (wanting > 1 || bare || unmanned) && still < 1 + h / 25 + (bare ? 4 : unmanned ? 1 : 0)) {
      // Whoever makes what the dale has plenty of, the least pressing trade first.
      const spare = s.buildings.filter(b => b.up && b.on && b.staff > 0 && !aimed.has(b.kind) && (LESSER.includes(b.kind) || (bare && b.kind === 'peat' && peatOver(b))) && enough(l, b, bare || !!unmanned) && (!['woodcutter', 'sawpit', 'quarry'].includes(b.kind) || hungry > 0 || s.buildings.some(x => x !== b && x.kind === b.kind && x.up && x.on))).sort((p, q) => LESSER.indexOf(p.kind) - LESSER.indexOf(q.kind) || q.id - p.id)[0];
      if (spare) {
        const g = RULES[spare.kind].gives;
        add({ id: `stop:${spare.id}`, turned: hungry > 0 && !BUILT_OF.includes(spare.kind), grade: bare || (gap > 0 && lasts < SEASON * 2) ? 'danger' : 'held', title: `Stop work at the ${nameOf(spare.kind)}`, cause: unmanned ? `The ${nameOf(unmanned.kind)} waits for what lies on a path with nobody to carry it, and every one of the ${totalHands(s)} hands is busy.` : cause, called: 'hands at work that can wait', brings: `${many(spare.staff, 'hand')} for work that cannot wait.${g ? ` ${there(l.has(g), g)} in store.` : ''}`, worth: worth * (room ? 0.6 : 0.9), want: { how: 'order', order: { type: 'WORK', id: spare.id, on: false }, label: 'Stop work there', cost: `No more ${g ? GOOD_NAME[g] : 'from it'} until you start it again.` }, more: at(spare) });
      }
    }
    // Where the plague has left few hands and many farms, the farms may have them all, with more corn cut than anybody can carry in.
    if (l.tight && unmanned && farms.length > 1 && farms.every(b => b.on || !b.up)) {
      const cut = l.has('oats') + s.flags.reduce((n, f) => n + f.goods.filter(x => x.g === 'oats').length, 0);
      const last = cut > eats * 2 ? oats.filter(b => b.up && b.staff > 0).slice(1).pop() : undefined;
      if (last) add({ id: `stop:${last.id}`, grade: 'held', title: `Stop work at the ${nameOf('farm')}`, cause: `The ${nameOf(unmanned.kind)} waits for what lies on a path with nobody to carry it, and every one of the ${totalHands(s)} hands is busy. ${loads(cut, 'oats')} are cut already, and much of it lies where it was set down.`, called: 'more corn than can be carried', brings: `${many(last.staff, 'hand')} for work that cannot wait.`, worth: worth + 60, want: { how: 'order', order: { type: 'WORK', id: last.id, on: false }, label: 'Stop work there', cost: 'Its fields lie fallow until you start it again.' }, more: at(last) });
    }
    // Silver comes of tenants and work of cottars. A dale that has let a third of its cottages and has nobody to spare for the rest has let too many: one goes back to the lord's work.
    if (s.setup.growth && !s.rivals && l.tight && h < 40 && savingFor(s) <= s.silver && !s.terms.unpaid && s.buildings.reduce((n, b) => n + (b.tenure === 'customary' ? b.homes : 0), 0) * 3 >= h) {
      const t = s.buildings.filter(b => b.kind === 'cottage' && b.homes && b.tenure === 'customary' && b.heart >= 55 && refusal(s, { type: 'TENURE', id: b.id, tenure: 'cottar' }) === null).sort((p, q) => q.homes - p.homes || p.id - q.id)[0];
      if (t) add({ id: 'cottar', grade: starving ? 'danger' : 'held', title: 'Take a tenant back into your work', cause, called: 'the want of hands', brings: `${cap(many(t.homes, 'hand'))} for your work, from today.`, worth: Math.ceil(worth * 0.85) + (starving ? 60 : 0), want: { how: 'order', order: { type: 'TENURE', id: t.id, tenure: 'cottar' }, label: 'Make him a cottar', cost: `${cap(money(60 * t.homes))} of rent every Michaelmas, and his goodwill for a while. The terms stand for a year.` }, more: at(t) });
    }
  } else if (room && h < (s.setup.growth ? 1e9 : 24)) {
    const goal = s.setup.mode === 'story' && !s.setup.growth ? DIFFICULTY[s.setup.difficulty].goal : 0;
    home({ grade: 'aim', cause: goal && h < goal + 3 ? `Lady Day of 1351 asks for ${goal} households, and the pestilence will take some of the ${h} there are.` : l.free < 2 + h / 12 ? `${l.free < 1 ? `None of the ${totalHands(s)} hands is` : `Only ${l.free} of the ${totalHands(s)} hands ${l.free === 1 ? 'is' : 'are'}`} free, and whatever is built next will want more.` : `There is food for more than the ${h} households there are.`, called: 'room for another household', worth: l.free < 2 + h / 12 ? 170 : 100 });
  }
  function home(c: Pick<Case, 'grade' | 'cause' | 'called' | 'worth'>): void {
    const brings = `A household, with two or three pairs of hands${s.setup.manor ? ' and a shilling for its entry' : ''}. They come while there is food to spare.`;
    const over = s.setup.growth ? s.buildings.filter(b => b.kind === 'cottage' && b.homes === b.level && l.joined(b.flag) && refusal(s, { type: 'RAISE', id: b.id }) === null && payable(l, raiseCost(b, b.level + 1))).sort((p, q) => p.level - q.level || p.id - q.id)[0] : undefined;
    if (over) add({ ...c, id: 'home', title: 'Raise a cottage for another household', brings: `${brings} It takes no more ground, and no more path.`, want: { how: 'order', order: { type: 'RAISE', id: over.id }, label: 'Raise the cottage', cost: `${cap(listGoods(raiseCost(over, over.level + 1)))}.` }, more: at(over) });
    else add({ ...c, id: 'home', title: 'Build a cottage', brings, want: { how: 'build', kind: 'cottage' } });
  }
  // What everything is built of comes before goods on the way, when there is none of it.
  if (l.tight) for (const [k, g] of [['sawpit', 'boards'], ['woodcutter', 'timber'], ['quarry', 'stone']] as const) {
    if (l.spare(g) >= 3 || (k === 'sawpit' && l.has('timber') < 3) || s.buildings.some(b => b.up && b.kind === k && b.staff > 0)) continue;
    const b = s.buildings.find(x => x.up && x.on && x.kind === k && !x.first && (k !== 'woodcutter' || treesBy(s, x.node) >= TREES_NEAR) && (k !== 'quarry' || rocky(x)));
    if (!b) continue;
    add({ id: `first:${b.id}`, grade: 'held', title: `Serve the ${nameOf(k)} first`, cause: `${there(l.has(g), g)} in store, and the ${nameOf(k)} stands empty while its hands are at other work.`, called: `the ${nameOf(k)} standing empty`, brings: `The next ${RULES[k].staff === 1 ? 'hand' : `${RULES[k].staff} hands`} to come free, and about ${loads(yearly(b), g)} a year.`, worth: 230, want: { how: 'order', order: { type: 'FIRST', id: b.id, first: true }, label: 'Serve it first', cost: 'Nothing but the wait of others.' }, more: at(b) });
    break;
  }
  // Work once stopped is begun again when there is somebody to do it and a use for it.
  const again = (b: Building) => {
    const g = RULES[b.kind].gives;
    if (!b.up || b.on || !RULES[b.kind].staff || !canWork(s, b)) return false;
    // The last of its trade is wanted again as soon as what it made is gone, whoever has to be taken off something else.
    if (g && (g === 'boards' || g === 'timber' || g === 'stone') && l.spare(g) < 3 && !s.buildings.some(x => x.up && x.on && makes(x.kind, g))) return true;
    return l.free >= Math.max(4, RULES[b.kind].staff + 2) && (!g || isWanted(s, g));
  };
  const last = (b: Building) => { const g = RULES[b.kind].gives; return !!g && (g === 'boards' || g === 'timber' || g === 'stone' ? l.spare(g) < 3 : l.owed(g) > l.has(g)) && !s.buildings.some(x => x.up && x.on && makes(x.kind, g)); };
  const stopped = s.buildings.find(again);
  if (stopped && !(s.setup.growth && starving)) add({ id: `start:${stopped.id}`, turned: last(stopped), grade: 'held', title: `Start the ${nameOf(stopped.kind)} again`, cause: `Work was stopped at the ${nameOf(stopped.kind)}, and ${l.free > 1 ? `there are ${l.free} hands free now` : `nobody else makes ${GOOD_NAME[RULES[stopped.kind].gives!]}`}.`, called: `the ${nameOf(stopped.kind)} standing idle`, brings: RULES[stopped.kind].gives ? `More ${GOOD_NAME[RULES[stopped.kind].gives!]}, of which there ${l.has(RULES[stopped.kind].gives!) === 1 ? 'is' : 'are'} ${l.has(RULES[stopped.kind].gives!)} in store.` : 'Its work begun again.', worth: l.free < 4 ? 220 : 110, want: { how: 'order', order: { type: 'WORK', id: stopped.id, on: true }, label: 'Start work again', cost: `${cap(many(RULES[stopped.kind].staff, 'hand'))}, ${l.free > 1 ? ofFree(l) : 'taken from other work'}.` }, more: at(stopped) });

  // ---- Paths. ----
  const slow: { r: Road; worth: number; waiting: number; lost: number }[] = [];
  const jams = s.flags.filter(f => f.goods.length >= 8).length;
  for (const r of s.roads) {
    if (!r.c) continue;
    const line = s.idle.reduce((n, x) => n + (x.kind === 'path' && x.road === r.id ? x.lost : 0), 0) * share / 100;
    if (!line && !r.c.stuck && !stuck.has(r.id) && r.w0 + r.w1 < 240 && l.net.flag(r.a)!.goods.length < 3 && l.net.flag(r.b)!.goods.length < 3) continue;
    const load = roadLoad(s, r, l.net);
    // While others stand about and a building waits for what lies on it, a path need not be at its wits' end to be worth a second carrier.
    const eased = (l.free >= IDLE && load.waiting >= 4 && l.sites.length > 0) || (stuck.has(r.id) && load.waiting >= 2);
    if (!eased && (load.level !== 'full' || (load.waiting < 3 && !line))) continue;
    slow.push({ r, worth: Math.max(30, line * 13 + load.waiting * (eased ? 30 : 12) + (stuck.has(r.id) ? 60 : 0)), waiting: load.waiting, lost: line });
  }
  const m = landOf(s);
  const holds = s.buildings.filter(isStore);
  const off = (n: number) => Math.min(...holds.map(b => distance(m, b.node, n)));
  /** A plot for a store close by a building, but not close by a store. */
  const beside = (by: Building) => () => { for (const n of within(m, by.node, 7)) if (off(n) > 5 && siteProblem(m, l.o, s, 'store', n) === null) return n; return spotFor(s, 'store', 34); };
  const unmade = (n: number) => `about ${loads(n)} a year ${Math.round(n) > 1 ? 'go' : 'goes'} unmade`;
  slow.sort((p, q) => q.worth - p.worth || p.r.id - q.r.id);
  // Two or three of the worst: what is done or put off at one leaves the next to be said.
  let ways = 0;
  for (const { r, worth, waiting, lost } of s.setup.growth ? slow : slow.slice(0, 4)) {
    const where = roadName(s, r.id);
    // Corn and bread held on it, with the store bare, is hunger and not trade.
    const corn = food < eats / 2 && [r.a, r.b].some(f => { const x = l.net.flag(f)!.goods; return x.length > 5 && x.some(y => FOOD.includes(y.g) || y.g === 'oats'); });
    const c = { grade: corn ? 'danger' as const : 'held' as const, cause: `${cap(where)} cannot keep up: ${waiting ? `${many(waiting, 'load')} ${waiting === 1 ? 'lies' : 'lie'} waiting for its one carrier${corn ? ', and food for the store is held up behind them' : lost >= 1 ? `, and ${unmade(lost)} for it` : ''}` : `${unmade(lost)} for the wait at it`}.`, called: where, worth: worth + (corn ? 200 : 0), more: { type: 'road' as const, id: r.id } };
    const room = spots(s, landOf(s), r).length;
    // The carriers take a hand from something
    // With nobody free, one more path is one more carrier taken from the work that fills it: only while there are not too many already.
    const spare = l.free > 0 || ((worth > 90 || corn) && s.roads.length < totalHands(s) * 1.5);
    // A flag to every second step of a long path would take every hand in the dale to walk it.
    const few = room <= Math.max(2, l.free);
    const hands = l.free > 0 ? ofFree(l) : 'taken from other work';
    let way: number[] | null = null;
    if (room && few && spare) add({ ...c, id: `space:${r.id}`, title: 'Share out an overworked path', brings: `${cap(many(room + 1, 'carrier'))} where there was one, each with a shorter walk.`, want: { how: 'order', order: { type: 'SPACE', road: r.id }, label: 'Set flags along it', cost: `${cap(many(room, 'more hand', 'more hands'))} when it is busy, ${hands}.` } });
    else if (refusal(s, { type: 'TRACK', road: r.id }) === null && l.spare('stone') >= trackCost(r) + 2) add({ ...c, id: `track:${r.id}`, title: 'Lay an overworked path with stone', brings: 'A walk nearly twice as quick, uphill or over the wet, for the same one carrier.', want: { how: 'order', order: { type: 'TRACK', road: r.id }, label: 'Lay it with stone', cost: `${cap(loads(trackCost(r), 'stone'))}, of ${l.has('stone')} in store.` } });
    else if (spare && (way = l.wayRound(r))) add({ ...c, id: `round:${r.id}`, title: 'Lead a second path round', brings: 'Half of what is waiting goes the other way.', want: { how: 'order', order: { type: 'ROAD', path: way }, label: 'Lead it round', cost: `${many(way.length - 1, 'step')} of path, and a hand to carry on it, ${hands}.` } });
    else {
      // No room for a flag and no way round: what comes along it must have somewhere nearer to go, or less must be sent.
      const by = l.sites.some(b => b.kind === 'store') || worth < 60 ? undefined : s.buildings.filter(b => b.up && b.kind !== 'cottage' && !isStore(b) && off(b.node) > 5 && leads(l, b.flag, r)).sort((p, q) => off(q.node) - off(p.node) || p.id - q.id)[0];
      if (r.track && !r.pony && !l.count('stable') && s.ponies < s.roads.length) build('stable', { ...c, grade: 'held', title: 'Breed ponies for the paths', brings: 'A pony on an overworked path carries a second load at every trip. It wants hay in the winter, and leather for its harness.' });
      if (by && holds.length < 2 + h / 8) build('store', { ...c, grade: 'held', brings: `What is made on the far side of it need come no farther. Set it down by the ${nameOf(by.kind)}.`, more: at(by), at: beside(by) });
      const b = ways > 0 || still > h / 25 + (corn ? 4 : 0) ? undefined : s.buildings.filter(x => x.up && x.on && x.staff > 0 && !aimed.has(x.kind) && (LESSER.includes(x.kind) || (x.kind === 'peat' && peatOver(x) && l.has('peat') > hearths)) && enough(l, x, corn) && l.net.next(x.flag, s.buildings[0].flag) !== null && leads(l, x.flag, r)).sort((p, q) => LESSER.indexOf(p.kind) - LESSER.indexOf(q.kind) || q.id - p.id)[0];
      if (b) add({ ...c, id: `stop:${b.id}`, turned: corn && hungry > 0 && !BUILT_OF.includes(b.kind), title: `Stop work at the ${nameOf(b.kind)}`, brings: `Room on the path for what is wanted more. ${there(l.has(RULES[b.kind].gives ?? 'timber'), RULES[b.kind].gives ?? 'timber')} in store.`, want: { how: 'order', order: { type: 'WORK', id: b.id, on: false }, label: 'Stop work there', cost: 'No more from it until you start it again.' }, more: { type: 'building', id: b.id } });
      else if (!by) continue;
    }
    if (++ways > (s.setup.growth ? 2 : 0)) break;
  }
  const stores = l.count('store');
  if ((s.setup.growth || jams > 2) && !l.sites.some(b => b.kind === 'store') && stores < h / 11 - 0.9 + jams / 5) {
    const full = s.flags.filter(f => f.goods.length >= 8);
    const jam = full.slice().sort((p, q) => off(q.node) - off(p.node) || p.id - q.id)[0];
    const by = s.buildings.filter(b => b.kind !== 'cottage' && !isStore(b)).sort((p, q) => (jam ? distance(m, p.node, jam.node) - distance(m, q.node, jam.node) : off(q.node) - off(p.node)) || p.id - q.id)[0];
    if (by && off(by.node) > 5) build('store', { grade: 'held', worth: 40 + jams * 35 + (h > 20 ? 40 : 0), cause: jams ? `${cap(many(jams, 'flag'))} ${jams === 1 ? 'is' : 'are'} full, and everything has to be carried to ${stores ? 'the stores' : 'the hall'} and out again.` : `Everything is carried to ${stores ? `${stores + 1} stores` : 'the hall'} and out again, whatever the distance.`, called: 'long carries', brings: `Shorter walks for everybody near it. Set it down by the ${nameOf(by.kind)}.`, more: at(by),
      at: beside(by) });
  }

  // ---- Silver, and what they think of you. ----
  if (s.setup.manor) {
    const bill = wageBill(s);
    if (open || season === 3) {
      // Bread keeps, but not for ever: what is over a year's eating and a bad harvest is silver lying on a shelf.
      const larder = Math.ceil(eats * 1.5) + 8;
      const keep: Partial<Record<Good, number>> = { ...(s.setup.growth ? { bread: larder, meal: larder } : {}), boards: 14, stone: 14, timber: 20, peat: hearths + baked + 6, fish: h + 6, slate: 16, wool: 10, hides: 8, cloth: 4, leather: 6, iron: 10, dairy: h + 10, meat: h + 6, ale: h, oats: h * 3 + 16 };
      let best: { g: Good; n: number; keep: number; worth: number } | null = null;
      for (const g of GOODS) {
        const k = keep[g];
        if (k === undefined || s.trade[g].sell >= 0) continue;
        const least = Math.max(k, s.trade[g].buy);
        const n = l.spare(g) - least;
        if (n >= 3 && (!best || n * PRICE[g] > best.worth)) best = { g, n, keep: least, worth: n * PRICE[g] };
      }
      if (best) add({ id: `sell:${best.g}`, grade: 'held', title: `Sell ${GOOD_NAME[best.g]} to the packmen`, cause: `There are ${loads(l.has(best.g), best.g)} in store, more than the dale has a use for, and wages come to ${money(bill)} every quarter day.`, called: 'goods lying unsold', brings: `${cap(money(priceOf(s, best.g).give))} a load, whenever they come and there is more than ${best.keep}.`, worth: Math.min(260, best.worth) + (s.silver < bill * 2 ? 150 : 0), want: { how: 'order', order: { type: 'TRADE', good: best.g, sell: best.keep, buy: s.trade[best.g].buy }, label: `Sell what is over ${best.keep}`, cost: `Nothing. ${best.keep} loads are always kept.` } });
    }
    // An empty larder and an empty strongbox: what is lying in store buys bread.
    const poor = gap > 0 && lasts < SEASON * 2.5 && s.silver < priceOf(s, 'fish').ask * 6;
    if (poor && open) {
      // The order stands until it is changed, and the packmen come once more before the winter: what the hearths will want is never sold.
      const fuel = hearths + baked + 1;
      const g = (['boards', 'stone', 'timber', 'peat'] as const).filter(x => l.spare(x) - (x === 'peat' ? fuel : 4) >= 3 && (s.trade[x].sell < 0 || s.trade[x].sell > Math.max(8, fuel)) && s.trade[x].buy <= 4).sort((p, q) => l.spare(q) * PRICE[q] - l.spare(p) * PRICE[p])[0];
      const least = g === 'peat' ? fuel : 4;
      if (g) add({ id: `turn:${g}`, grade: 'danger', title: `Sell ${GOOD_NAME[g]} to buy food`, cause: `${food ? `The food in hand will be gone ${seasons(lasts)}` : 'There is nothing to eat in store'}, and the strongbox holds ${money(s.silver)}.`, called: 'food running out', brings: `${cap(money(priceOf(s, g).give))} a load at their next visit, for up to ${many(Math.min(8, l.spare(g) - least), 'load')}. Fish is ${money(priceOf(s, 'fish').ask)}.`, worth: 60 + l.spare(g) * PRICE[g], want: { how: 'order', order: { type: 'TRADE', good: g, sell: least, buy: 0 }, label: `Sell what is over ${least}`, cost: `Less to build with. ${least} loads are kept.` } });
    }
    const buying = GOODS.filter(g => s.trade[g].buy > 0 && s.trade[g].buy > l.has(g));
    const needless = buying.find(g => (FOOD.includes(g) ? gap <= -4 && food > h * 1.5 && (growing >= eats || !s.setup.growth) : g === 'peat' ? cold <= -4 && (year2 <= 1 || !s.setup.growth) : l.has(g) >= 6));
    if (needless && s.silver < bill * 3 + 60 && s.silver < keptBy(s)) add({ id: `end:${needless}`, turned: s.terms.unpaid || s.silver * 2 < bill, grade: 'held', title: `Buy no more ${GOOD_NAME[needless]}`, cause: `The strongbox holds ${money(s.silver)}, wages take ${money(bill)} a quarter, and ${needless === 'peat' && l.has('peat') < hearths ? 'there is time to cut enough peat before the winter' : `there ${FOOD.includes(needless) ? 'is enough food' : `${are(needless)} enough ${GOOD_NAME[needless]}`} without buying`}.`, called: 'silver going out', brings: `Up to ${money(Math.max(1, s.trade[needless].buy - l.has(needless)) * priceOf(s, needless).ask)} saved at each visit.`, worth: 130, want: { how: 'order', order: { type: 'TRADE', good: needless, sell: s.trade[needless].sell, buy: 0 }, label: 'Stop buying it', cost: 'Nothing. You can order it again.' } });
    // A grown dale that has nothing by it at a quarter day does not pay its people, and one bad harvest or one lost suit is then a disaster. What is being bought and could wait is said first.
    const ahead = billsAhead(s);
    if (s.setup.growth && (s.tier > 0 || s.terms.unpaid) && s.silver < ahead && !needless && !(s.rivals && wing('rivals').daysToPay(s) < 2)) {
      const g = buying.filter(x => (FOOD.includes(x) ? gap <= 0 : x !== 'peat' || cold <= 0)).sort((p, q) => (s.trade[q].buy - l.has(q)) * priceOf(s, q).ask - (s.trade[p].buy - l.has(p)) * priceOf(s, p).ask || GOODS.indexOf(p) - GOODS.indexOf(q))[0];
      if (g) add({ id: `keep:${g}`, turned: s.terms.unpaid || s.silver * 2 < bill, grade: 'held', title: `Buy no ${GOOD_NAME[g]} until there is silver by`, cause: `The strongbox holds ${money(s.silver)}, and the next two quarter days will want ${money(ahead)}.`, called: 'having nothing laid by', brings: `Up to ${money((s.trade[g].buy - l.has(g)) * priceOf(s, g).ask)} kept at each visit of the packmen. Wages that are not paid cost more goodwill than they are worth.`, worth: 140, want: { how: 'order', order: { type: 'TRADE', good: g, sell: s.trade[g].sell, buy: 0 }, label: 'Buy no more of it', cost: `No ${GOOD_NAME[g]} but what the dale makes.` } });
    }
    const rented = s.buildings.reduce((n, b) => n + (b.tenure === 'customary' ? b.homes : 0), 0);
    // Before there is trade to speak of, rent is all that ever comes in: a small dale is told of it while there is still a year's wages and tax in the box.
    const saving = savingFor(s);
    // What is paid at the last Michaelmas of a match buys nothing in it.
    const rents = !s.rivals || s.tick + YEAR < wing('rivals').endsAt(s.setup.rivals!);
    if (rents && s.silver < bill * 4 + 24 + saving + (s.setup.growth ? 0 : h * 5) && (l.free > 1 || (s.terms.unpaid && (rented * 4 < h || s.silver < bill)) || saving > s.silver || (!s.setup.growth && s.silver < bill * 3)) && rented * (saving > s.silver || (s.terms.unpaid && s.silver < bill) ? 2 : s.setup.growth ? 3 : 4) < h) {
      const t = s.buildings.filter(b => b.kind === 'cottage' && b.homes && b.tenure === 'cottar' && b.adults >= 3 && refusal(s, { type: 'TENURE', id: b.id, tenure: 'customary' }) === null).sort((p, q) => q.adults - p.adults || p.id - q.id)[0];
      if (t) add({ id: 'tenant', turned: s.terms.unpaid && s.silver < bill, grade: 'held', title: 'Let a cottage at a rent', cause: `The strongbox holds ${money(s.silver)}, and ${saving > s.silver ? `there is ${money(stillFor(s))} still to find for ${savedName(s)}` : `wages take ${money(bill)} every quarter day`}.`, called: 'an empty strongbox', brings: `${cap(money(60 * t.homes))} every Michaelmas, and a tenant who is glad to hold his land by right.`, worth: 95 * t.homes + (s.terms.unpaid ? 80 : 0), want: { how: 'order', order: { type: 'TENURE', id: t.id, tenure: 'customary' }, label: 'Give him the tenancy', cost: `${cap(many(t.homes, 'hand'))}${l.free > 1 ? ` of ${l.free} free` : ', taken from other work'}. ${own(t.homes)} The terms stand for a year.` }, more: at(t) });
    }
    // In a match land is bought with rents, and there is no such thing as silver enough: four households in nine pay one, from the first.
    if (s.rivals && rents && !out.some(c => c.id === 'tenant') && rented * 9 < h * 4) {
      const t = s.buildings.filter(b => b.kind === 'cottage' && b.homes && b.tenure === 'cottar' && b.adults >= 3 && b.homes >= Math.min(b.level, 2) && refusal(s, { type: 'TENURE', id: b.id, tenure: 'customary' }) === null).sort((p, q) => q.adults - p.adults || p.id - q.id)[0];
      if (t) add({ id: 'tenant', grade: 'held', title: 'Let a cottage at a rent', cause: `Land is bought with silver, and ${rented ? `only ${many(rented, 'household')} of ${h} pay${rented === 1 ? 's' : ''} any` : 'nobody here pays any'} rent.`, called: 'too little rent coming in', brings: `${cap(money(60 * t.homes))} every Michaelmas toward the next manor, and a tenant who is glad to hold his land by right.`, worth: 150 + 95 * t.homes, want: { how: 'order', order: { type: 'TENURE', id: t.id, tenure: 'customary' }, label: 'Give him the tenancy', cost: `${cap(many(t.homes, 'hand'))}${l.free > 1 ? ` of ${l.free} free` : ', taken from other work'}. ${own(t.homes)} The terms stand for a year.` }, more: at(t) });
    }
    const strips = s.buildings.reduce((n, b) => n + (b.tenure === 'husbandman' ? b.homes : 0), 0);
    if (short > 1 && l.free > 1 && strips * 3 < h) {
      const t = s.buildings.filter(b => b.kind === 'cottage' && b.homes && b.tenure === 'cottar' && b.adults >= 3 && refusal(s, { type: 'TENURE', id: b.id, tenure: 'husbandman' }) === null).sort((p, q) => q.adults - p.adults || p.id - q.id)[0];
      if (t) add({ id: 'strip', grade: 'held', title: 'Give a man his own strip', cause: grow, called: 'too little food being grown', brings: `A husbandman pays ${many(4 * t.homes, 'load')} of oats every Michaelmas, and eats half as much from your store.`, worth: 85 * t.homes, want: { how: 'order', order: { type: 'TENURE', id: t.id, tenure: 'husbandman' }, label: 'Make him a husbandman', cost: `${cap(many(t.homes, 'hand'))} of ${l.free} free. ${own(t.homes)} The terms stand for a year.` }, more: at(t) });
    }
    const heart = meanHeart(s);
    const near = s.buildings.filter(b => b.kind === 'cottage' && b.homes && b.heart < 40).reduce((n, b) => n + b.homes, 0);
    if (h && (heart < 45 || near > h / 4)) {
      const cause = `${near ? `${cap(many(near, 'household'))} of ${h} ${near === 1 ? 'is' : 'are'} uneasy or worse` : 'Hearts are low'}. Nobody settles in a dale with a bad name, and the sullen leave it.`;
      const c = { grade: 'held' as const, cause, called: 'low hearts', worth: 90 + near * 30 + (heart < 38 ? 80 : 0) };
      if (s.terms.wage === 'none' && s.silver > bill * 2 + h * 5) add({ ...c, id: 'wage', title: 'Pay wages by custom', brings: 'Hearts that rise by the season instead of falling.', want: { how: 'order', order: { type: 'TERMS', wage: 'custom', rent: s.terms.rent }, label: 'Pay by custom', cost: 'A penny a hand every quarter day.' } });
      else if (s.terms.wage === 'custom' && s.silver > bill * 8 + 60) add({ ...c, id: 'wage', title: 'Pay better wages', brings: 'Every heart in the dale a little higher each season.', want: { how: 'order', order: { type: 'TERMS', wage: 'good', rent: s.terms.rent }, label: 'Pay good wages', cost: `Another ${money(bill)} every quarter day. The strongbox holds ${money(s.silver)}.` } });
      if (s.setup.growth && !l.count('chapel')) build('chapel', { ...c, brings: 'A lift to every household within eighteen steps, and the first thing a township needs.' });
    }
    if (s.terms.wage === 'good' && s.silver < bill * 1.5 && heart > 40) add({ id: 'thrift', grade: 'held', title: 'Go back to customary wages', cause: `Good wages take ${money(bill)} a quarter, and the strongbox holds ${money(s.silver)}. Wages that cannot be paid cost more goodwill than small ones.`, called: 'wages that cannot be met', brings: `${cap(money(Math.floor(bill / 2)))} kept every quarter day.`, worth: 150, want: { how: 'order', order: { type: 'TERMS', wage: 'custom', rent: s.terms.rent }, label: 'Pay by custom', cost: 'Hearts sink a little.' } });
  }

  // ---- Land. A dale that is full can only be raised higher, and then not at all. ----
  if (s.rivals) {
    // In a match it is what everything else is for, and does not wait until the dale is full.
    for (const c of wing('rivals').matchCases(s, mustKeep(s))) add({ id: c.id, grade: 'aim', due: true, title: c.title, cause: c.cause, called: 'land to be had', brings: c.brings, worth: c.worth, want: { how: 'order', order: c.order, label: c.label, cost: c.cost } });
  } else if (s.realm && s.holds && s.tier > 0 && !savingFor(s)) {
    const none = l.plot('cottage') < 0;
    if (none || h > s.holds.length * 6) {
      const land = manorsOf(s);
      const purse = s.silver - keptBy(s);
      const x = land.manors.filter(m => borders(land, s.holds!, m.id) && (refusal(s, { type: 'WALL', manor: m.id }) === null || refusal(s, { type: 'BUY', manor: m.id }) === null))
        .map(m => { const wall = refusal(s, { type: 'WALL', manor: m.id }) === null; return { m, wall, pence: wall ? wallFee(s, m.id) : landPrice(s, m.id) }; })
        .filter(q => q.pence <= purse && s.realm!.owner[q.m.id] < 1).sort((p, q) => q.m.worth * p.pence - p.m.worth * q.pence || p.m.id - q.m.id)[0];
      if (x) add({
        id: `land:${x.m.id}`, grade: none ? 'held' : 'aim', title: `${x.wall ? 'Wall in' : 'Buy'} ${x.m.name}`, worth: none ? 420 : 160,
        cause: none ? `There is no ground left for another cottage: ${h} households live on ${many(s.holds.length, 'manor')}.` : `${h} households live on ${many(s.holds.length, 'manor')}, and good ground is getting scarce.`, called: 'the want of land',
        brings: `${x.wall ? 'It is waste, and is yours when the walls are closed' : 'It is yours from today'}: room for more cottages, and more ground to plough or to graze.`,
        want: { how: 'order', order: { type: x.wall ? 'WALL' : 'BUY', manor: x.m.id }, label: `${x.wall ? 'Wall it in' : 'Buy it'}`, cost: `${x.wall ? `${cap(loads(WALL_STONE, 'stone'))}, and ` : ''}${money(x.pence)}, of the ${money(s.silver)} in the strongbox.` },
      });
    }
  }

  // ---- Raids that have been, and the way on. ----
  if (s.guard && s.tier > 0 && (s.guard.burnt > 0 || s.guard.dead > 0) && !l.count('pele')) build('pele', { grade: 'held', worth: 120, cause: 'Raiders have been here and will come again, and there is nowhere to shut the people and the stock up.', called: 'having no tower', brings: 'Somewhere to go when they are seen, for people, beasts and stores.' });
  if (s.setup.growth) growth(l, add, build);
  return out;
}

/** Whether what a building makes is not needed for now. */
function enough(l: Look, b: Building, bare = false): boolean {
  const { s } = l;
  const g = RULES[b.kind].gives;
  if (b.kind === 'coppice') return treesBy(s, b.node) > 20;
  // Ponies are what a path wants that is stoned already and still cannot keep up.
  if (b.kind === 'stable') return !s.roads.some(r => r.track && !r.pony && r.w0 * 100 > SEASON * 85);
  if (!g) return true;
  // One woodcutter of three can be spared, and not all three one after another.
  if (BUILT_OF.includes(b.kind) && s.setup.growth && s.buildings.some(x => x !== b && x.kind === b.kind && x.up && !x.on)) return false;
  if (g === 'peat') return true;
  // With nothing to eat, everything else can wait that there is any of.
  if (g === 'boards' || g === 'timber' || g === 'stone') return l.spare(g) > (bare ? 6 : 14);
  return !isWanted(s, g);
}
/** Whether the stores can pay for it over what is promised already. */
const payable = (l: Look, cost: Partial<Stock>, kept?: Partial<Stock>) => GOODS.every(g => !cost[g] || cost[g]! + (kept?.[g] ?? 0) <= l.spare(g));

/** Whether what leaves by this flag for the hall goes along the path. */
function leads(l: Look, flag: number, r: Road): boolean {
  const hall = l.s.buildings[0].flag;
  for (let at = flag, n = 0; at !== hall && n < 400; n++) {
    const x = l.net.next(at, hall);
    if (!x) return false;
    if (x.id === r.id) return true;
    at = x.a === at ? x.b : x.a;
  }
  return false;
}
/** A way round a path that cannot keep up: from its far end to a flag nearer the hall, or to the middle of a path there. */
function round(l: Look, r: Road): number[] | null {
  const { s, net } = l;
  const hall = net.to(s.buildings[0].flag);
  const d = (f: number) => hall.get(f) ?? Infinity;
  const far = d(r.a) > d(r.b) ? r.a : r.b;
  // Where a load may choose between two ways, any flag nearer than this one is a help. Where it only ever takes the shortest, the new way must be as short.
  const most = s.setup.growth ? d(far) - 3 : d(far === r.a ? r.b : r.a) + 1;
  const m = landOf(s);
  const path = findRoad(m, l.o, net.flag(far)!.node, n => {
    const f = l.o.flag.get(n);
    if (f) return f.id !== far && d(f.id) < most;
    const x = l.o.road.get(n);
    return !!x && x.id !== r.id && Math.max(d(x.a), d(x.b)) < most;
  }, Math.min(400, r.len * 3 + 100));
  return path && refusal(s, { type: 'ROAD', path }) === null ? path : null;
}

/** What the next tier asks for, and the trades a growing dale leans on. */
function growth(l: Look, add: (c: Case) => void, build: (k: Kind, c: Omit<Case, 'id' | 'want' | 'title'> & { title?: string }) => void): void {
  const { s, h } = l;
  /** The first thing wanting on the way to making something: a farm sown with barley, a building, or work that was stopped. */
  const make = (g: Good, c: Omit<Case, 'id' | 'want' | 'title'>) => {
    const k = towards(s, g);
    if (k === 'barley') {
      const f = s.buildings.filter(b => b.kind === 'farm' && b.up && refusal(s, { type: 'CROP', id: b.id, crop: 'barley' }) === null);
      if (f.length > 1) add({ ...c, id: 'crop:barley', title: 'Sow one farm with barley', want: { how: 'order', order: { type: 'CROP', id: f[f.length - 1].id, crop: 'barley' }, label: 'Sow it with barley', cost: 'About 12 loads of oats a year that will be barley instead.' }, more: { type: 'building', id: f[f.length - 1].id } });
    } else if (k) build(k, { ...c, brings: `${cap(RULES[k].does)}. ${c.brings}` });
    // It all stands: whatever of it was stopped is begun again (build does no more than that where there is one standing idle).
    else for (const x of makersOf(g)) if (!s.buildings.some(b => b.kind === x && (b.on || !b.up))) { build(x, c); break; }
  };
  if (s.tier < TIERS.length - 1) {
    const next = tierName(s.tier + 1).toLowerCase();
    const of = cap(an(next));
    const needs = needsFor(s, s.tier + 1);
    const left = needs.filter(n => n.now < n.need);
    for (const n of left) {
      const c = { grade: 'aim' as const, ...(s.saga ? { due: true as const } : {}), called: `becoming ${of.toLowerCase()}`, worth: left.length === 1 ? 260 : 120, cause: `${of} needs ${needWords(n.text)}, and there ${n.need === 1 ? 'is none yet' : n.now ? `${n.now === 1 ? 'is' : 'are'} only ${n.now} of the ${n.need}` : 'are none so far'}.`, brings: `One step nearer to ${of.toLowerCase()}, where more can be built, and higher.` };
      if (/mill/.test(n.text)) build('mill', c);
      else if (/^A chapel$/.test(n.text)) build('chapel', { ...c, brings: `A lift to every heart near it. ${c.brings}` });
      else if (/market/.test(n.text)) build('market', c);
      else if (/bridge/.test(n.text)) build('bridge', c);
      else if (/quay/.test(n.text)) build('quay', c);
      else if (/church|hall/.test(n.text)) {
        const b = s.buildings.find(x => x.kind === (/church/.test(n.text) ? 'chapel' : 'hall') && x.up);
        if (b && !b.pile && b.level < MAX_LEVEL) raise(l, add, b, c);
      } else if (/ale/.test(n.text)) make('ale', c);
      else if (/cloth or of iron/.test(n.text)) make(s.book.cloth.made > s.book.iron.made || !towards(s, 'cloth') ? 'cloth' : 'iron', c);
      else if (/cloth/.test(n.text)) make('cloth', c);
      else if (/iron/.test(n.text)) make('iron', c);
    }
  }
  if (s.saga && s.saga.chapter > 1) {
    const left = objectives(s).filter(o => !s.chapter.met.includes(o.id));
    for (const o of [...left, { id: 'last', text: finalAim(s), at: () => lastAim(s) }]) {
      const [now, need] = o.at(s);
      if (now >= need) continue;
      const w = leadTo(s, o.id);
      if (!w) continue;
      const what = needWords(o.text);
      const c = { grade: 'aim' as const, called: 'an aim of the chapter', due: true as const, worth: 200 - Math.min(80, left.findIndex(x => x.id === o.id) * 20), cause: `It is an aim of this chapter to ${what}.`, brings: `One aim nearer to the chapter’s last: ${needWords(finalAim(s))}.` };
      // An open aim is reason enough to take back an order to stop.
      if ('make' in w) make(w.make, { ...c, turned: true });
      else if ('build' in w) build(w.build, { ...c, brings: `${cap(RULES[w.build].does)}. ${c.brings}` });
      else if ('raise' in w) { const b = s.buildings.filter(x => x.kind === w.raise && x.up && !x.pile).sort((p, q) => q.level - p.level || p.id - q.id)[0]; if (b) raise(l, add, b, c); }
      else if (refusal(s, w.order) === null) add({ ...c, id: `aim:${w.order.type}${w.order.type === 'TRADE' ? `:${w.order.good}` : ''}`, title: w.order.type === 'TRADE' ? `Buy ${GOOD_NAME[w.order.good]} of the packmen` : w.label, worth: 240,
        ...(w.order.type === 'TRADE' ? { brings: `Up to ${loads(toBuy(l, w.order.good, w.order.buy))} from when they next come${atATime(l, toBuy(l, w.order.good, w.order.buy))}. ${c.brings}` } : {}), want: { how: 'order', order: w.order, label: w.label, cost: w.cost } });
    }
  }
  const site = (k: Kind) => l.sites.some(b => b.kind === k);
  if (s.tier > 0) {
    if (l.count('meadow') < h / 14 && !site('meadow')) build('meadow', { grade: 'aim', worth: 60, cause: 'Cattle want hay, and nobody mows enough of it.', called: 'too little hay', brings: 'About 9 loads of hay a year, in summer and autumn.' });
    if (l.count('meadow') && l.count('vaccary') < h / 24 && !site('vaccary')) build('vaccary', { grade: 'aim', worth: 130, cause: l.count('vaccary') ? `${cap(many(l.count('vaccary'), 'vaccary', 'vaccaries'))} ${l.count('vaccary') === 1 ? 'is' : 'are'} not many for ${h} households, and butter, cheese and meat spare the corn.` : l.has('dairy') + l.has('meat') > 0 ? `Nobody keeps cattle here, and what butter, cheese and meat there is for ${h} households will not last.` : `Oats and fish are all the ${h} households have to live on.`, called: l.count('vaccary') ? 'too few cattle' : 'having no cattle', brings: 'About 11 loads of butter, cheese and meat a year, and hides.' });
    if (l.count('slate') < h / 24 && !site('slate')) build('slate', { grade: 'aim', worth: l.spare('stone') < 8 ? 130 : 60, cause: 'Raising what stands takes stone and slate, and both come off the crags.', called: 'too little slate', brings: 'About 8 loads a year, two of stone to one of slate.' });
    // Whatever makes too little of what is wanted is made a better place to work before another is built beside it.
    const slow = s.idle.filter(x => x.kind === 'more' && x.good && x.lost > 300).sort((p, q) => q.lost - p.lost || GOODS.indexOf(p.good!) - GOODS.indexOf(q.good!))[0];
    if (slow) {
      const b = s.buildings.filter(x => x.up && !x.pile && makes(x.kind, slow.good!) && l.joined(x.flag) && refusal(s, { type: 'RAISE', id: x.id }) === null).sort((p, q) => p.level - q.level || p.id - q.id)[0];
      if (b) raise(l, add, b, { grade: 'held', called: few(slow.good!), worth: 60 + Math.min(150, slow.lost / 100 * 4), cause: `Everybody who makes ${GOOD_NAME[slow.good!]} is making all they can, and others stand idle for want of more.`, brings: 'A quarter more from the same hands.' });
    }
  }
}
const needWords = (t: string) => (/^[A-Z]/.test(t) ? t.charAt(0).toLowerCase() + t.slice(1) : t);
function raise(l: Look, add: (c: Case) => void, b: Building, c: Omit<Case, 'id' | 'want' | 'title'>): void {
  const order: GameAction = { type: 'RAISE', id: b.id };
  // Nothing from the hall gets to what stands on land by itself.
  if (!l.joined(b.flag) || refusal(l.s, order) !== null) return;
  add({ ...c, id: `raise:${b.id}`, title: `Raise the ${b.kind === 'chapel' && b.level > 1 ? 'church' : nameOf(b.kind)}`, want: { how: 'order', order, label: `Raise it: ${LEVEL_NAME[b.level + 1].toLowerCase()}`, cost: `${cap(listGoods(raiseCost(b, b.level + 1)))}, and a mason.` }, more: { type: 'building', id: b.id } });
}

// ---------------------------------------------------------------------------------------------
// From what is wanted to what can be done.

/** What the player has said, and what is on the screen. */
export interface Kept {
  now: Advice | null;
  /** The tick it was last found true. */
  seen: number;
  /** Things put off, and until when. */
  later: Record<string, number>;
  /** Things that have just left the screen, and until when they stay off it. */
  gone?: Record<string, number>;
  /** What was ordered on advice, by what it would be to take it back, and when: nobody is told to undo within the year what he was told to do. */
  gave?: Record<string, number>;
  /** What is being saved for, and how long its stuff is kept by: while that is said, nothing else is advised that would use it. */
  holding?: { kind: Kind; until: number };
}
export const nothingKept = (): Kept => ({ now: null, seen: 0, later: {} });

const gradeOf = (x: { grade: Advice['grade']; due?: true }): number => (x.due ? GRADE.held : GRADE[x.grade]);
const rank = (x: { grade: Advice['grade']; worth: number; due?: true }) => gradeOf(x) * 1e6 + x.worth;
/** Building sites a dale can have in hand at once and still finish: one or two more where there are hands standing about. */
const crews = (l: Look) => 2 + l.s.tier + Math.max(0, Math.min(1, Math.floor((l.free - 1) / 3)));
/** Places of work a dale can have to every hundred hands: the rest build, and carry. Farms are counted, though they want nobody for half the year. */
const PLACES = 90;
/** So many hands without work are too many to say nothing about. */
const IDLE = 3;

/** What an order comes to, and what would undo it: work stopped and begun, a cottage let and taken back, a good bought in and then not. */
function sense(s: GameState, o: GameAction): { is: string; undo: string | null } | null {
  switch (o.type) {
    case 'WORK': return { is: `work${o.id}${o.on}`, undo: `work${o.id}${!o.on}` };
    case 'TENURE': return o.tenure === 'cottar' ? { is: 'back', undo: 'let' } : { is: 'let', undo: 'back' };
    case 'TRADE': return o.buy > s.trade[o.good].buy ? { is: `${o.good}+`, undo: `${o.good}-` } : { is: `${o.good}-`, undo: o.buy < s.trade[o.good].buy ? `${o.good}+` : null };
    default: return null;
  }
}
/** Whether this would take back what was ordered on advice within the year, with nothing truly changed since. */
function undoes(s: GameState, c: Case, gave: Record<string, number> | undefined): boolean {
  if (!gave || c.want.how !== 'order') return false;
  const x = sense(s, c.want.order);
  const at = x ? gave[x.is] : undefined;
  return at !== undefined && s.tick - at < (c.turned ? SEASON / 2 : YEAR);
}

function choose(s: GameState, later: Record<string, number>, hold: string | null, gave?: Record<string, number>, holding?: Kept['holding']): { best: Advice | null; held: Advice | null } {
  const l = new Look(s);
  const all = cases(l).sort((p, q) => rank(q) - rank(p) || (p.id < q.id ? -1 : 1));
  const first = new Map<string, Case>();
  for (const c of all) if (!first.has(c.id)) first.set(c.id, c);
  const open = [...first.values()].filter(c => !(later[c.id] > s.tick) && !undoes(s, c, gave));
  let best: Advice | null = null;
  let held: Advice | null = null;
  let saving: Case | null = null;
  let waiting: Case | null = null;
  let nowhere: Case | null = null;
  // What was said to be kept by is kept by, from everything but hunger and cold.
  const by = holding && holding.until > s.tick && !(later[`save:${holding.kind}`] > s.tick) ? holding.kind : null;
  let kept: Partial<Stock> | undefined = by ? RULES[by].cost : undefined;
  for (const c of open) {
    if (best && (!hold || held)) break;
    if (best && c.id !== hold) continue;
    const r = settle(l, c, c.grade === 'danger' || (c.want.how === 'build' && c.want.kind === by) ? undefined : kept);
    if (r === 'busy') { waiting ??= c; continue; }
    if (r === 'nowhere') { nowhere ??= c; continue; }
    if (r === 'dear') { if (!saving && c.want.how === 'build' && (!by || c.want.kind === by)) { saving = c; kept = RULES[c.want.kind].cost; } continue; }
    if (!r) continue;
    const x = finish(c, r, open, l);
    if (!best) best = x;
    if (c.id === hold) held = x;
  }
  // What is wanted has no good place to stand: say so, and offer what would make one.
  if (nowhere && (!best || rank(best) < rank(nowhere))) { const x = makeRoom(l, nowhere, open); if (x && !(later[x.id] > s.tick) && !(best && best.id === x.id)) { best = x; if (hold === x.id) held = x; } }
  // Nothing else is worth doing before it: say what is being saved for, and where that comes from.
  if (saving && (!best || best.grade === 'aim' && saving.grade !== 'aim') && saving.want.how === 'build') { const x = save(l, saving, saving.want.kind); if (x && !(later[x.id] > s.tick)) { best = x; if (hold === x.id) held = x; } }
  // Hands with nothing to do are never passed over in silence.
  if (waiting && !best && (s.setup.growth || l.free >= IDLE)) { const x = after(l, waiting); if (x && !(later[x.id] > s.tick)) { best = x; if (hold === x.id) held = x; } }
  return { best, held };
}
/**
 * There is no plot for it that a path could reach: land to be walled in or bought, something idle or cut off to be pulled down, or a bridge, whichever is shown to open one. Each
 * is tried on the ground as it would then lie, and nothing is offered that would not do.
 */
function makeRoom(l: Look, c: Case, open: Case[]): Advice | null {
  const { s } = l;
  if (c.want.how !== 'build') return null;
  const { kind } = c.want;
  const would = (t: GameState) => new Look(t).plot(kind) >= 0;
  const base = { grade: c.grade, worth: c.worth, called: c.called, more: null, ...(c.due ? { due: true as const } : {}), cause: `${c.cause} There is no good place for ${a(kind)} on your land that a path could reach.` };
  const say = (x: Omit<Case, 'grade' | 'worth' | 'called' | 'cause' | 'id'>): Advice | null => { const k: Case = { ...base, ...x, id: `room:${kind}` }; const q = settle(l, k); return q && typeof q === 'object' ? finish(k, q, open, l) : null; };
  if (s.realm && s.holds && kind !== 'cottage') {
    const land = manorsOf(s);
    const id = l.once(`land:${kind}`, () => {
      const near = land.manors.filter(m => s.realm!.owner[m.id] < 1 && !s.holds!.includes(m.id) && borders(land, s.holds!, m.id));
      return near.slice(0, 8).find(m => would({ ...s, holds: [...s.holds!, m.id].sort((p, q) => p - q) }))?.id ?? -1;
    });
    for (const type of ['WALL', 'BUY'] as const) if (id >= 0 && refusal(s, { type, manor: id }) === null) {
      const pence = spends(s, { type, manor: id });
      const x = pence <= s.silver - keptBy(s) ? say({ title: `${type === 'WALL' ? 'Wall in' : 'Buy'} ${land.manors[id].name}`, brings: `Room for ${a(kind)}, and for more besides.`, want: { how: 'order', order: { type, manor: id }, label: type === 'WALL' ? 'Wall it in' : 'Buy it', cost: `${type === 'WALL' ? `${cap(loads(WALL_STONE, 'stone'))}, and ` : ''}${money(pence)}, of the ${money(s.silver)} in the strongbox.` } }) : null;
      if (x) return x;
    }
  }
  const down = l.once(`down:${kind}`, () => s.buildings.filter(b => b.up && !b.adults && b.kind !== 'hall' && (!b.on || !l.joined(b.flag) || (RULES[b.kind].staff > 0 && !canWork(s, b))) && refusal(s, { type: 'DEMOLISH', id: b.id }) === null).slice(0, 8)
    .find(b => would({ ...s, buildings: s.buildings.filter(x => x !== b) }))?.id ?? -1);
  const b = down >= 0 ? l.net.building(down) : undefined;
  if (b) { const x = say({ title: `Pull down the ${nameOf(b.kind)} that stands idle`, brings: `A plot that ${a(kind)} can stand on, with a path to it.`, more: { type: 'building', id: b.id }, want: { how: 'order', order: { type: 'DEMOLISH', id: b.id }, label: 'Pull it down', cost: 'What went into it will not come back.' } }); if (x) return x; }
  if (closed(s, 'bridge') === null && kind !== 'bridge' && !l.sites.some(x => x.kind === 'bridge')) {
    const node = l.plot('bridge');
    const m = landOf(s);
    const opens = node >= 0 && l.once(`over:${kind}`, () => {
      const door = doorOf(m, node);
      const built: Building = { ...s.buildings[0], id: s.nextId, kind: 'bridge', node, flag: s.nextId + 1, up: true, level: 1, pile: null, span: spanFrom(m, door), fields: [], stock: noStock() };
      return Number(would({ ...s, buildings: [...s.buildings, built], flags: [...s.flags, { id: s.nextId + 1, node: door, goods: [] }] }));
    });
    if (opens) return say({ title: 'Build a bridge', brings: `Ground over the river, with room on it for ${a(kind)}.`, want: { how: 'build', kind: 'bridge' } });
  }
  return null;
}

/** What nobody can do without, whatever is in the box. */
const FIRST_NEEDS: readonly Kind[] = ['mill', 'bakehouse', 'farm', 'fishery', 'woodcutter', 'sawpit'];
/** What the box must meet before long, and no advice spends: two quarter days of wages, and the king's tax at Michaelmas. */
const fallsDue = (s: GameState): number => (s.rivals ? wing('rivals').daysToPay(s) * (wageBill(s) + 30) : s.setup.manor ? wageBill(s) * 2 + homesIn(s) * TAX_EACH : 0);
/** What must be kept by before any silver is spent on what could be done without: what falls due, and a little over. */
const savedName = (s: GameState): string => (s.rivals ? wing('rivals').landSaved(s, mustKeep(s))?.name ?? 'land' : manorsOf(s).manors[promised(s)].name);
/** In a match silver is land: the wages of the next two quarter days there are before it ends, and a little over. The king is paid out of the rents that come in on the same day. */
const mustKeep = (s: GameState): number => (s.rivals ? fallsDue(s) : Math.max(fallsDue(s), billsAhead(s)) + 60);
const keptBy = (s: GameState): number => mustKeep(s) + savingFor(s);
/** What is still to be found for the manor the third chapter is about: until it is bought, silver is for that. */
const savingFor = (s: GameState): number => (s.rivals ? wing('rivals').landSaved(s, mustKeep(s))?.pence ?? 0 : s.saga?.chapter === 3 && promised(s) >= 0 && !s.holds!.includes(promised(s)) ? promisedPrice(s, promised(s)) : 0);
/** What is still to be found for it. In a match what must stay in the box is not counted toward it (rivalsadvice.ts), so the sum is the same wherever it is said. */
const stillFor = (s: GameState): number => (s.rivals ? wing('rivals').landSaved(s, mustKeep(s))?.still ?? 0 : savingFor(s) - s.silver);
/** The action itself, when it can be done at this moment; 'dear' when only the stores stand in the way, and 'busy' when only the building already in hand does. */
function settle(l: Look, c: Case, kept?: Partial<Stock>): { action: AdviceAction; cost: string } | 'dear' | 'busy' | 'nowhere' | null {
  const { s } = l;
  const w = c.want;
  if (w.how === 'order') {
    if (refusal(s, w.order) !== null) return null;
    if (w.order.type === 'RAISE') { const b = l.net.building(w.order.id)!; if (!payable(l, raiseCost(b, b.level + 1), kept)) return null; }
    if (kept?.stone && (w.order.type === 'TRACK' || w.order.type === 'WALL') && l.spare('stone') - (w.order.type === 'WALL' ? WALL_STONE : trackCost(l.net.road(w.order.road)!)) < kept.stone) return null;
    return { action: { do: 'order', order: w.order, label: w.label }, cost: w.cost };
  }
  if (w.how === 'lead') return { action: { do: 'lead', flag: w.flag, label: 'Lead a path from it' }, cost: 'A path, and a carrier to walk it.' };
  if (w.how === 'look') return { action: { do: 'look', at: w.at, label: w.label }, cost: 'Nothing.' };
  const rule = RULES[w.kind];
  // Another place to work is no use to a dale with nobody to work it, and a third site only slows the other two.
  // Work that nobody does is worth taking a hand off something else for, while there are hands enough to carry between the places there are.
  const alone = l.s.setup.growth ? c.must || (!l.count(w.kind) && (l.places + rule.staff) * 100 <= totalHands(s) * PLACES) : w.kind === 'peat' && !l.count('peat');
  if ((rule.staff > 0 && l.tight && !alone) || l.sites.some(b => b.kind === w.kind && w.kind !== 'cottage')) return null;
  if (l.sites.length >= crews(l)) return 'busy';
  const tools = toolsFor(s, w.kind);
  if (tools > s.silver || (tools && !(FIRST_NEEDS.includes(w.kind) && (c.grade === 'danger' || w.kind === 'farm' || w.kind === 'fishery' || !l.count(w.kind))) && s.silver - tools < fallsDue(s) + (s.rivals ? savingFor(s) : 0))) return null;
  if (!payable(l, rule.cost, w.kind === 'sawpit' || w.kind === 'woodcutter' || w.kind === 'quarry' ? undefined : kept)) return 'dear';
  const node = l.plot(w.kind, w.at, w.at ? c.more ? `@${c.more.id}` : '' : '');
  if (node < 0) return 'nowhere';
  if (refusal(s, { type: 'PLACE', kind: w.kind, node }) !== null) return null;
  const parts = [...(tools ? [`${money(tools)} for ${w.kind === 'mill' ? 'its stones' : w.kind === 'market' ? 'its charter' : 'its gear'}`] : []), ...(rule.staff ? [many(rule.staff, 'hand')] : [])];
  return { action: { do: 'build', kind: w.kind, node, label: `Build ${/another/.test(c.title) ? 'it' : a(w.kind)}` }, cost: `${cap(list([...GOODS.filter(g => rule.cost[g]).map(g => someOf(rule.cost[g]!, g)), ...parts]))}.` };
}

/** Two sentences: what is wrong, and why it comes before the rest. */
function finish(c: Case, r: { action: AdviceAction; cost: string }, open: Case[], l: Look): Advice {
  // What the chapter or the next tier asks for is not a thing that is wrong, and is never called the next worst.
  const next = open.find(x => x.id !== c.id && x.called !== c.called && !x.due && x.grade !== 'aim' && rank(x) <= rank(c));
  // The same screen lists all that is held up: it is only called nothing when that list is empty.
  const calm = c.grade === 'aim' && l.held.length === 0 && !open.some(x => x.grade !== 'aim' && x.worth >= 40);
  const then = c.grade === 'danger' ? 'People come before everything else.'
    : calm ? 'Nothing is held up, so this is the time for it.'
      : c.grade === 'aim' && c.due ? 'It will not wait until everything else is put right.'
      : c.grade === 'aim' ? 'Whatever is held up has its hands or its goods to wait for, and this need not wait with it.'
      : !next ? 'Nothing else is worth putting before it.'
        : next.worth * 2 < c.worth ? `Nothing else costs the dale half as much.` : `The next worst thing is ${next.called}.`;
  return { id: c.id, grade: c.grade, title: c.title, why: `${c.cause} ${then}`, cost: r.cost, brings: c.brings, worth: c.worth, action: r.action, more: c.more ?? null, ...(c.due ? { due: true as const } : {}), ...(calm ? { calm: true as const } : {}) };
}

/** What a site still wants before its walls can go up. */
const wants = (l: Look, b: Building) => GOODS.reduce((n, g) => n + Math.max(0, (RULES[b.kind].cost[g] ?? 0) - b.stock[g]), 0);
/** As many buildings in hand as can be finished: what comes next, and which of them to look to meanwhile. */
function after(l: Look, c: Case): Advice | null {
  if (c.want.how !== 'build') return null;
  const { kind } = c.want;
  const b = l.sites.slice().sort((p, q) => wants(l, p) - wants(l, q) || p.id - q.id)[0];
  if (!b) return null;
  const left = wants(l, b);
  const held = l.s.flags.map(f => ({ f, x: f.goods.find(x => x.to === b.id) })).find(q => q.x);
  const on = held && l.net.way(held.f.id, held.x!);
  return {
    id: `next:${kind}`, grade: 'aim', title: `${cap(a(kind))} to come`, worth: c.worth,
    why: `${c.cause} Begin it when the ${nameOf(b.kind)} is up: the ${many(l.sites.length, 'building')} in hand ${l.sites.length === 1 ? 'is' : 'are'} as many as can be got on with at once.`,
    cost: `Until then, only the wait: the ${nameOf(b.kind)} ${left ? `is waiting for ${many(left, 'load')}${on ? `, ${left === 1 ? 'which lies' : 'some of which lie'} on ${roadName(l.s, on.id)}` : ''}` : 'has all it needs, and wants only the mason’s time'}.`,
    brings: c.brings, action: { do: 'look', at: { type: 'building', id: b.id }, label: `See how the ${nameOf(b.kind)} comes on` }, more: { type: 'building', id: b.id },
  };
}

/** What to wait for, and where it is made. */
function save(l: Look, c: Case, kind: Kind): Advice | null {
  const { s } = l;
  const cost = RULES[kind].cost;
  const short = GOODS.filter(g => (cost[g] ?? 0) > l.spare(g));
  const g = short[0];
  const maker = g && (s.buildings.find(b => b.up && RULES[b.kind].gives === g) ?? s.buildings.find(b => makes(b.kind, g)));
  if (!g || !maker) return null;
  // By what is made in a year by those at work on it, or what the packmen have been told to bring.
  const rate = s.buildings.reduce((n, b) => n + (b.up && b.on && b.staff > 0 && makes(b.kind, g) ? yearly(b) : 0), 0);
  const soonest = rate ? seasons(((cost[g]! - l.spare(g)) * YEAR) / rate) : s.trade[g].buy > l.has(g) && roadOpen(s) ? 'when the packmen next come' : '';
  return {
    id: `save:${kind}`, grade: c.grade === 'aim' ? 'aim' : 'held', title: `Save for ${a(kind)}`, worth: c.worth,
    why: `${c.cause} Build nothing else with ${GOOD_NAME[g]} until there is enough for it${soonest ? `, which should be ${soonest}` : ''}.`,
    cost: `${cap(listGoods(cost))}. ${cap(list(short.map(x => (l.spare(x) > 0 ? someOf(l.spare(x), x) : `no ${GOOD_NAME[x]}`))))} ${short.length > 1 || (l.spare(g) > 0 ? l.spare(g) !== 1 : are(g) === 'are') ? 'are' : 'is'} to spare.`, brings: c.brings,
    action: { do: 'look', at: { type: 'building', id: maker.id }, label: `See how the ${nameOf(maker.kind)} does` }, more: { type: 'building', id: maker.id },
  };
}

const quiet = (s: GameState) => s.status !== 'active' || waits(s) || !!s.guard?.shut;

/** The one thing worth putting right first, or null when nothing is, or when there is a more pressing word on the screen. */
export function advise(s: GameState): Advice | null {
  return quiet(s) ? null : choose(s, {}, null).best;
}

/** How long something stays on the screen after it was last found true, if it could still be done: work comes and goes by the minute. */
const LINGER = 150;
/** The same, for whoever is reading it: what was said last stays until it is done or something is clearly worse. */
export function keepTo(s: GameState, k: Kept): Kept {
  if (quiet(s)) return k.now ? { ...k, now: null } : k;
  // Kept by for half a year and still not begun: it is not to be had so, and for a year it is not said again.
  const h = k.holding;
  if (h && s.buildings.some(b => b.kind === h.kind && !b.up)) k = { ...k, holding: undefined };
  else if (h && s.tick >= h.until) k = { ...k, holding: undefined, later: { ...k.later, [`save:${h.kind}`]: s.tick + YEAR } };
  let next = look(s, k);
  const x = next.now;
  if (x?.id.startsWith('save:') && next.holding?.kind !== x.id.slice(5)) next = { ...next, holding: { kind: x.id.slice(5) as Kind, until: s.tick + 2 * SEASON } };
  if (!k.now || next.now?.id === k.now.id) return next;
  // What has just gone from the screen stays away a while: with hands coming and going, the same thing would come and go with them.
  const gone = Object.fromEntries(Object.entries(k.gone ?? {}).filter(x => x[1] > s.tick));
  return { ...next, gone: { ...gone, [k.now.id]: s.tick + AWAY } };
}
const AWAY = 99;
/** How long what spends is not asked for again once it has been ordered: the packmen come but once a season, and a gift is remembered. */
const QUIET: Partial<Record<GameAction['type'], number>> = { TENURE: (SEASON * 3) / 2, GIFT: SEASON, BUY: SEASON / 2, WALL: SEASON / 2, SUE: SEASON, MARRY: SEASON, RETAIN: SEASON, TERMS: SEASON, TRADE: SEASON / 2, STAND_DOWN: SEASON / 4, LEASE: SEASON };
/** What was advised has been done, by the button or by hand: it leaves the screen at once, whatever it spent is not asked for again directly, and what would undo it is not advised for a year. */
export function given(before: GameState, s: GameState, k: Kept): Kept {
  const x = k.now;
  if (!x || done(before, s, x) === null) return k;
  const o = x.action.do === 'order' ? x.action.order : null;
  const undo = o && sense(before, o)?.undo;
  const quiet = o ? QUIET[o.type] ?? 0 : 0;
  return { ...k, now: null, ...(quiet ? { gone: { ...k.gone, [x.id]: s.tick + quiet } } : {}), ...(undo ? { gave: { ...k.gave, [undo]: s.tick } } : {}) };
}
function look(s: GameState, k: Kept): Kept {
  const was = k.now && !(k.later[k.now.id] > s.tick) && s.tick >= k.seen ? k.now : null;
  const { best, held } = choose(s, k.gone ? { ...k.later, ...Object.fromEntries(Object.entries(k.gone).map(([id, t]) => [id, Math.max(t, k.later[id] ?? 0)])) } : k.later, was?.id ?? null, k.gave, k.holding);
  if (was && held) return clearlyWorse(best, held) ? { ...k, now: best, seen: s.tick } : { ...k, now: held, seen: s.tick };
  if (was && s.tick - k.seen < LINGER && possible(s, was) && !clearlyWorse(best, was)) return k;
  return { ...k, now: best, seen: s.tick };
}
const clearlyWorse = (x: Advice | null, y: Advice) => !!x && x.id !== y.id && (gradeOf(x) > gradeOf(y) || (gradeOf(x) === gradeOf(y) && x.worth > y.worth * 1.6 + 40));
/** Whether it could still be done, and has not been. */
export function possible(s: GameState, x: Advice): boolean {
  const act = x.action;
  if (act.do === 'order') return refusal(s, act.order) === null;
  if (act.do === 'build') return refusal(s, { type: 'PLACE', kind: act.kind, node: act.node }) === null && payable(new Look(s), RULES[act.kind].cost);
  if (act.do === 'lead') return s.flags.some(f => f.id === act.flag);
  return act.at.type === 'building' ? s.buildings.some(b => b.id === act.at.id) : s.roads.some(r => r.id === act.at.id);
}
/** Put off for a season. */
export const notNow = (s: GameState, k: Kept): Kept => (k.now ? keepTo(s, { ...k, now: null, later: { ...k.later, [k.now.id]: s.tick + SEASON } }) : k);

/** Cottages that could be let today, though the dale would miss the hands in them. */
function lettable(s: GameState): string {
  const n = s.buildings.filter(b => b.kind === 'cottage' && b.homes && b.tenure === 'cottar' && refusal(s, { type: 'TENURE', id: b.id, tenure: 'customary' }) === null).length;
  return n ? `${cap(many(n, 'cottage'))} could still be let at a rent, for the price of the hands in ${n === 1 ? 'it' : 'them'}. ` : '';
}
/** What the dale is waiting for, when nothing that could be ordered would bring it sooner, and why it is not there. */
function waitedFor(s: GameState): string {
  const net = network(s);
  const sites = s.buildings.filter(b => !b.up);
  const b = sites.slice().sort((p, q) => q.done - p.done || p.id - q.id)[0];
  const up = sites.length ? `${cap(list([...new Set(sites.map(x => x.kind))].map(k => { const n = sites.filter(x => x.kind === k).length; return n > 1 ? many(n, nameOf(k)) : a(k); })))} ${sites.length === 1 ? 'is' : 'are'} going up. ` : '';
  const why = b && whyBuilding(s, b, net);
  const held = why && why.tone !== 'good' ? `${sites.length > 1 ? `The ${nameOf(b.kind)} comes first. ` : ''}${why.text} ` : '';
  const all = totalHands(s);
  const on = s.roads.filter(r => r.c).length;
  const busy = !held && all > 0 && busyHands(s) >= all ? `Every one of the ${all} hands has work, ${on} of them carrying, and whoever comes free goes to what waits. ` : '';
  // In a match it is said with where you stand (matchAim), and once is enough.
  const still = s.rivals ? 0 : stillFor(s);
  const poor = s.terms.unpaid ? `Wages went unpaid at the last quarter day. ${s.silver < wageBill(s) ? `${lettable(s)}Silver comes with the packmen and at Michaelmas. ` : 'They can be paid at the next. '}` : still > 0 ? `There is ${money(still)} still to find for ${savedName(s)}. ` : '';
  // Hands to spare and something still stands: say which, and why.
  const stuck = held || busy || poor ? '' : bottlenecks(s)[0]?.text;
  return `${up}${held}${busy}${poor}${stuck ? `${stuck} ` : ''}`;
}
/** What to say when there is nothing to advise: what is in hand, what it waits for, and what the dale is making for. */
export function wayOn(s: GameState): string {
  const hand = waitedFor(s);
  if (s.rivals) return `${hand}${wing('rivals').matchAim(s, mustKeep(s))}`;
  if (s.saga && s.saga.chapter > 1) {
    const o = objectives(s).find(x => !s.chapter.met.includes(x.id));
    if (!o) return `${hand}The last aim: ${needWords(finalAim(s))}. ${comesFirst(s, 'last')}`;
    const [now, need] = o.at(s);
    const first = comesFirst(s, o.id);
    return `${hand}The next aim: ${needWords(o.text)}.${need > 1 ? ` ${now} of ${need} so far.` : ''}${first ? ` ${first}` : ''}`;
  }
  if (s.setup.growth && s.tier < TIERS.length - 1) {
    const n = needsFor(s, s.tier + 1).find(x => x.now < x.need);
    if (n) return `${hand}The next aim is ${needWords(n.text)}${n.need > 1 ? `: ${n.now} so far` : ''}.`;
  }
  if (s.setup.mode === 'story' && !s.setup.growth) {
    const o = objectives(s).find(x => !s.chapter.met.includes(x.id));
    if (o) { const [now, need] = o.at(s); return `${hand}The next aim: ${needWords(o.text)}. ${now} of ${need} so far.`; }
    return `${hand}The last aim: ${needWords(finalAim(s))}.`;
  }
  return `${hand}Let it run a while.`;
}

/** A short word for the thing done, or null when it only passed: `before` is the dale as it stood when the word was given. */
export function done(before: GameState, s: GameState, x: Advice): string | null {
  const act = x.action;
  if (act.do === 'build') {
    const n = (g: GameState) => g.buildings.filter(b => b.kind === act.kind).length;
    return n(s) > n(before) ? `${cap(act.kind === 'cottage' ? 'the cottage' : `the ${nameOf(act.kind)}`)} is begun.` : null;
  }
  if (act.do !== 'order' || s.orders === before.orders) return null;
  const o = act.order;
  // A gift can be given again the moment it has been given: it is what they have had of you that says whether it was.
  if (o.type === 'GIFT') {
    const had = (g: GameState) => (o.house === -1 ? g.realm?.courted : o.house < -1 ? g.saga?.marks.courted : g.realm?.houses[o.house - 1]?.courted) ?? 0;
    return had(s) > had(before) ? 'It is sent.' : null;
  }
  if (refusal(s, o) === null) return null;
  switch (o.type) {
    case 'ROAD': return 'The path is laid.';
    case 'SPACE': return 'The flags are set.';
    case 'TRACK': return 'The path is laid with stone.';
    case 'TRADE': return 'The packmen have the order.';
    case 'WORK': return o.on ? 'Work begins again.' : 'Work is stopped there.';
    case 'FIRST': return 'It will be served first.';
    case 'RAISE': return 'The masons have the order.';
    case 'TENURE': return o.tenure === 'cottar' ? 'He is back in your work.' : 'He has his tenancy.';
    case 'TERMS': return 'The new wages are given out.';
    case 'CROP': return 'It will be sown with barley.';
    case 'STAND_DOWN': return 'The men are going home.';
    case 'DEMOLISH': return 'It is pulled down.';
    default: return 'It is done.';
  }
}
/** For the harness: everything that could be advised at this moment, each as its card would read. */
export function everything(s: GameState): Advice[] {
  if (quiet(s)) return [];
  const l = new Look(s);
  const all = cases(l).sort((p, q) => rank(q) - rank(p) || (p.id < q.id ? -1 : 1));
  return all.flatMap(c => { const q = settle(l, c); return q === 'nowhere' ? makeRoom(l, c, all) ?? [] : q && typeof q === 'object' ? finish(c, q, all, l) : []; });
}
/** For the harness: every case there is, and what becomes of it. */
export function weighed(s: GameState): string[] {
  const l = new Look(s);
  return cases(l).sort((p, q) => rank(q) - rank(p) || (p.id < q.id ? -1 : 1)).map(c => { const r = settle(l, c); return `${c.id} ${c.grade} ${c.worth} ${typeof r === 'string' ? r : r ? 'ok' : 'no'}`; });
}
