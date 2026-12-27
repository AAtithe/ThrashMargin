/**
 * What happens when men are abroad: bands gather, march, meet, fight, lift, burn, sit down round a tower and go home.
 * `warTurn` is called only at a look (WAR_LOOK, or COURT with nobody abroad), on a draft, and everything with a time to
 * it carries the tick it falls due, so any number of ticks at once is the same as one by one.
 */
import { distance } from './lattice';
import { homesIn } from './growth';
import { manorsOf } from './land';
import { busyHands, downTools, isStore, totalHands, within } from './logistics';
import { handsOf, pay } from './manor';
import { money } from './money';
import { draftRealm, passTo, placeName, the, The } from './realm';
import { roll } from './rng';
import { FOOD, GOODS, GOOD_NAME, PRICE, RULES, SEASON, seasonOf } from './rules';
import { draft, foodInStore, tell } from './tick';
import { mapFor } from './maps';
import { burnDown, bury, comeBack, covered, fall, grown, letGo, march, menOut, room, sendHome, underArms } from './warmen';
import { mind } from './warmind';
import { peaceTurn, wrong } from './warpeace';
import { doorAt, fieldOf, overFell, sees, spread, stride, trace, wayFor } from './warroad';
import {
  ARMS_KINDS, BEAST_TICKS, BOW_PRACTICE, BURN_TICKS, CAUGHT, CHASE_MOST, FIGHT_ROUND, GATHER_TICKS, LARDER, LIFT_TICKS, MEET, NERVE, NEVER_BURNT, RAID_MOST, RANSOM, RIDERS, SIEGE_MOST, WORTH, YIELDED, carries, copyWar, count, isTower, noMen, noted,
  type Pace,
} from './warrules';
import type { Band, BandAim, Building, Fight, GameState, Good, Men, Side, Siege, Tone, War } from './types';

/** One look, or one order: the state being changed, and the neighbours' dales, each copied the first time it is touched. */
export interface Turn { s: GameState; w: War; dale: (side: Side) => GameState; peek: (side: Side) => GameState }
export function turnOf(s: GameState): Turn {
  s.realm = draftRealm(s.realm!);
  s.war = copyWar(s.war!);
  const open = new Set<Side>();
  const peek = (i: Side) => (i === 0 ? s : i < 0 ? (undefined as unknown as GameState) : s.realm!.houses[i - 1].dale);
  return {
    s, w: s.war, peek,
    dale: i => {
      if (i > 0 && !open.has(i)) { open.add(i); s.realm!.houses[i - 1].dale = draft(peek(i)); }
      return peek(i);
    },
  };
}
export function die(w: War, n: number): number { const r = roll(w.rng, n); w.rng = r.seed; return r.value; }
/** Told as news, and kept for the account of what came of it. */
export function report(s: GameState, node: number, text: string, tone: Tone): void {
  tell(s, text, tone);
  s.war!.reports.push({ tick: s.tick, node, text, tone });
  if (s.war!.reports.length > 12) s.war!.reports.shift();
}

export const nodeOf = (b: Band): number => b.path[Math.min(b.i, b.path.length - 1)];
export const fightOf = (w: War, id: number): Fight | undefined => w.fights.find(f => f.a === id || f.b === id);
export const paceOf = (b: Pick<Band, 'beasts' | 'men'>): Pace => (b.beasts > 0 ? 'drive' : b.men.horse > 0 && b.men.bill + b.men.bow === 0 ? 'ride' : 'foot');
export function bandName(s: GameState, b: Pick<Band, 'side'>): string {
  if (b.side === 0) return 'Your men';
  if (b.side === RIDERS) return 'Riders from over the Solway';
  return `${The(s, b.side)}’s men`;
}
const lower = (t: string) => (/^(Your|Riders|The) /.test(t) ? t.charAt(0).toLowerCase() + t.slice(1) : t);
export const kindName = (b: Pick<Building, 'kind'>): string => (b.kind === 'hall' ? 'hall' : RULES[b.kind].name.toLowerCase());
/** Where a dale's men at home stand. */
export const postOf = (d: GameState): number => (d.guard!.post >= 0 ? d.guard!.post : doorAt(d, d.buildings[0]));

// ---------------------------------------------------------------------------------------------
// Strength.

/** What men are worth at a node, in whole numbers: arms and practice, then their own ground and walls, or another's ford. */
export function strengthOf(s: GameState, side: Side, men: Men, node: number): number {
  const d = side >= 0 ? (side === 0 ? s : s.realm?.houses[side - 1]?.dale) : null;
  const bow = WORTH.bow + Math.floor((d?.guard?.practice ?? 0) / BOW_PRACTICE);
  const n = men.bill * WORTH.bill + men.bow * bow + men.horse * WORTH.horse;
  if (!s.realm) return n;
  let by = 100;
  const m = mapFor(s.seed, s.setup.size);
  if (d && s.realm.owner[manorsOf(s).of[node]] === side) {
    // Ground that falls away on some side of them, and the nearest wall at their backs.
    const low = Math.min(...[-1, 1, -m.w, m.w].map(k => m.height[node + k] ?? m.height[node]));
    by += Math.min(15, Math.max(0, m.height[node] - low) * 5);
    by += Math.max(0, ...d.buildings.filter(b => b.up && (b.kind === 'pele' || b.kind === 'hall') && distance(m, b.node, node) <= 3).map(b => (b.kind === 'pele' ? 10 : 5) * (b.level + 1)));
  } else if (fieldOf(s).walk[node] === 3) by -= 25;
  return Math.floor((n * by) / 100);
}

/** How many fall in a round to so much strength, by a die. Arrows come first; then everybody is in it. */
export function fallen(roll100: (n: number) => number, by: number, of: number, men: number): number {
  const hundredths = Math.floor((men * 6 * Math.min(400, Math.floor((by * 100) / Math.max(1, of))) * (50 + roll100(101))) / 10000);
  return Math.min(men, Math.floor(hundredths / 100) + (roll100(100) < hundredths % 100 ? 1 : 0));
}
export const HEART_LOST = 250;
/** Whether a side breaks: usually when a fifth to a third of it is down. */
export const breaks = (roll100: (n: number) => number, heart: number): boolean => heart < 25 + roll100(25);
const bows = (m: Men): Men => ({ ...noMen(), bow: m.bow });

// ---------------------------------------------------------------------------------------------
// Bands.

export function sendBand(t: Turn, side: Side, against: Side, aim: BandAim, men: Men, target: number): Band {
  const { s, w } = t;
  const d = t.dale(side);
  const of = march(d, men);
  const b: Band = {
    id: s.nextId++, side, against, aim, stage: 'gather', men: { ...men }, began: count(men), morale: 100, target, path: [doorAt(s, d.buildings[0])], i: 0, t0: s.tick, t1: s.tick + GATHER_TICKS, loot: [], beasts: 0, seen: 0, since: s.tick, from: of,
  };
  w.bands.push(b);
  return b;
}
export function sendRiders(t: Turn, against: Side, target: Building, n: number, aim: 'lift' | 'burn'): Band | null {
  const { s, w } = t;
  const door = doorAt(s, target);
  const top = overFell(s, door, die(w, 100), 'ride');
  const way = top < 0 ? null : wayFor(s, top, door, 'ride');
  if (!way || way.path.length < 2) return null;
  const b: Band = {
    id: s.nextId++, side: RIDERS, against, aim, stage: 'out', men: { bill: 0, bow: 0, horse: n }, began: n, morale: 100, target: target.id, path: way.path.slice(), i: 0, t0: s.tick, t1: s.tick + stride(fieldOf(s), way.path[0], way.path[1], 'ride'), loot: [], beasts: 0, seen: 0, since: s.tick, from: [],
  };
  w.bands.push(b);
  return b;
}

/** Turn a band onto a new way. A step it has begun is finished first, so nobody jumps. False when there is no way. */
function turnTo(s: GameState, b: Band, to: number, path?: number[]): boolean {
  const pace = paceOf(b);
  const mid = b.i < b.path.length - 1 && b.t1 > s.tick && b.stage !== 'work' && b.stage !== 'sit' && b.stage !== 'gather';
  const from = mid ? b.path[b.i + 1] : nodeOf(b);
  const way = path ?? wayFor(s, from, to, pace)?.path;
  if (!way) return false;
  if (mid) { b.path = [b.path[b.i], ...way]; b.i = 0; return true; }
  b.path = way.slice();
  b.i = 0;
  b.t0 = s.tick;
  b.t1 = s.tick + (way.length > 1 ? stride(fieldOf(s), way[0], way[1], pace) : 0);
  return true;
}
/** The day's business is over. Riders go back over the fell; everybody else to his own hall. */
export function goHome(t: Turn, b: Band): void {
  const { s } = t;
  const from = b.i < b.path.length - 1 ? b.path[b.i + 1] : nodeOf(b);
  const to = b.side === RIDERS ? overFell(s, from, 0, paceOf(b)) : doorAt(s, t.peek(b.side).buildings[0]);
  const gathering = b.stage === 'gather';
  if (gathering || to < 0 || !turnTo(s, b, to)) { b.stage = 'home'; b.target = -1; return reachHome(t, b); }
  b.stage = 'home';
  b.target = -1;
  clear(t, b.against);
}
/** No more of them are coming: the gates are opened, unless you keep them yourself. */
function clear(t: Turn, side: Side): void {
  const g = t.peek(side)?.guard;
  if (!g?.shut || t.w.bands.some(b => b.against === side && b.seen > 0 && b.stage !== 'home') || (side === 0 && g.posture === 'none')) return;
  t.dale(side).guard!.shut = false;
  if (side === 0) tell(t.s, 'They have turned for home. The gates are opened, and everybody goes back to work.', 'good');
}
function remove(t: Turn, b: Band): void {
  const { s, w } = t;
  w.bands = w.bands.filter(x => x !== b);
  w.fights = w.fights.filter(f => f.a !== b.id && f.b !== b.id);
  clear(t, b.against);
  const g = t.peek(b.against)?.guard;
  // When the last of them is gone, whoever was called for them goes home. Under "neither", that waits for your word.
  if (g && count(g.men) && b.seen > 0 && (b.aim === 'lift' || b.aim === 'burn' || b.aim === 'siege') && !w.bands.some(x => x.against === b.against && x.seen > 0) && (b.against !== 0 || g.posture !== 'none')) {
    sendHome(t.dale(b.against));
    if (b.against === 0) tell(s, 'It is over. The men have gone back to their work.');
  }
}

const listGoods = (loot: readonly [Good, number][], beasts: number): string => [...(beasts ? [`${beasts} ${beasts === 1 ? 'beast' : 'beasts'}`] : []), ...loot.map(([g, n]) => (n === 1 ? `a load of ${GOOD_NAME[g]}` : `${n} ${GOOD_NAME[g]}`))].join(', ');
/** Back at their own door: goods to the store and through the book, beasts to the slaughter, men to where they stood. */
function reachHome(t: Turn, b: Band): void {
  const { s } = t;
  if (b.side === RIDERS) { remove(t, b); return; }
  const d = t.dale(b.side);
  const hall = d.buildings[0];
  const got: [Good, number][] = b.loot.slice();
  if (b.beasts) { const meat = Math.ceil((b.beasts * 3) / 4); got.push(['meat', meat]); if (b.beasts > meat) got.push(['hides', b.beasts - meat]); }
  for (const [g, n] of got) { hall.stock[g] += n; d.book[g].in += n; noted(d, 'won', g, n); }
  const others = count(d.guard!.men) > 0;
  comeBack(d, b.men, b.from);
  const what = listGoods(b.loot, b.beasts);
  if (b.side === 0 && count(b.men)) report(s, hall.node, `Your men are home${what ? ` with ${what}` : ''}${count(b.men) < b.began ? `, ${b.began - count(b.men)} fewer than they were` : ''}.`, what || count(b.men) === b.began ? 'good' : 'plain');
  b.loot = []; b.beasts = 0; b.from = [];
  t.w.bands = t.w.bands.filter(x => x !== b);
  // Nobody else is standing to arms, so neither need they.
  if (!others && count(d.guard!.men) && !t.w.bands.some(x => x.against === b.side && x.seen > 0 && x.stage !== 'home') && (b.side !== 0 || d.guard!.posture !== 'none')) sendHome(d);
  remove(t, b);
}

/** What they were driving off comes back to whoever it was taken from. */
function restore(t: Turn, b: Band): void {
  if (!b.loot.length && !b.beasts) return;
  const { s } = t;
  const d = t.dale(b.against);
  for (const [g, n] of b.loot) { d.buildings[0].stock[g] += n; d.book[g].in += n; noted(d, 'won', g, n); }
  const byre = d.buildings.filter(x => x.fire > s.tick && (x.kind === 'vaccary' || x.kind === 'sheepfold')).sort((p, q) => q.fire - p.fire || p.id - q.id)[0];
  if (byre) byre.fire = Math.max(s.tick, byre.fire - b.beasts * BEAST_TICKS);
  const f = t.w.feuds.find(x => x.house === (b.side === 0 ? b.against : b.side));
  const n = b.beasts + b.loot.reduce((k, l) => k + l[1], 0);
  if (f && b.side === 0) f.done.lifted = Math.max(0, f.done.lifted - n);
  if (f && b.against === 0) f.had.lifted = Math.max(0, f.had.lifted - n);
  if (b.against === 0) report(s, nodeOf(b), `What they had taken is brought back: ${listGoods(b.loot, b.beasts)}.`, 'good');
  b.loot = [];
  b.beasts = 0;
}

/** The first place on its way that a chase can be before the quarry. */
function headOff(s: GameState, b: Band, q: Band): number[] | null {
  const f = fieldOf(s);
  const mid = b.i < b.path.length - 1 && b.t1 > s.tick && b.stage !== 'gather';
  const from = mid ? b.path[b.i + 1] : nodeOf(b);
  const { at, back } = spread(f, from, paceOf(b));
  const start = mid ? b.t1 : s.tick;
  const pace = paceOf(q);
  let when = q.stage === 'work' || q.stage === 'sit' ? Infinity : Math.max(s.tick, q.t1);
  for (let i = q.i; i < q.path.length; i++) {
    if (i > q.i + 1) when += stride(f, q.path[i - 1], q.path[i], pace);
    const there = q.stage === 'work' || q.stage === 'sit' ? Infinity : i === q.i ? s.tick : when;
    if (at[q.path[i]] >= 0 && start + at[q.path[i]] <= there) return trace(back, q.path[i]);
  }
  const last = q.path[q.path.length - 1];
  return at[last] < 0 ? null : trace(back, last);
}

/** Buildings of a house a band could go against, with what each is worth to it in pence. Nothing with people round it in a tower. */
export function prizes(d: GameState, aim: BandAim, men: number): { b: Building; worth: number }[] {
  if (aim === 'siege') return d.buildings.filter(isTower).map(b => ({ b, worth: b.kind === 'pele' ? 100 : 50 }));
  const out: { b: Building; worth: number }[] = [];
  for (const b of d.buildings) {
    if (!b.up || covered(d, b.node)) continue;
    if (aim === 'burn') { if (!NEVER_BURNT.includes(b.kind)) out.push({ b, worth: Math.floor(((RULES[b.kind].cost.boards ?? 0) * 12 + (RULES[b.kind].cost.stone ?? 0) * 8 + (RULES[b.kind].cost.timber ?? 0) * 6) * (b.level + 1) / 2) }); continue; }
    const k = takings(d, b, men);
    const worth = k.beasts * PRICE.meat + k.loot.reduce((n, [g, x]) => n + PRICE[g] * x, 0);
    if (worth) out.push({ b, worth });
  }
  return out.sort((p, q) => q.worth - p.worth || p.b.id - q.b.id);
}
/** What so many men could carry and drive off from a building: beasts first, then the dearest goods, and never more than half of any. */
export function takings(d: GameState, b: Building, men: number): { loot: [Good, number][]; beasts: number } {
  let most = carries(men);
  const beasts = (b.kind === 'vaccary' || b.kind === 'sheepfold') && b.fire <= d.tick ? Math.min(most, 2 + b.level * 2) : 0;
  most -= beasts;
  const loot: [Good, number][] = [];
  for (const g of BY_PRICE()) { const n = Math.min(most, Math.ceil(b.stock[g] / 2)); if (n > 0) { loot.push([g, n]); most -= n; } }
  return { loot, beasts };
}
/** What is worth the carrying, dearest first. Nobody lifts peat. */
const BY_PRICE = (): Good[] => GOODS.filter(g => PRICE[g] > 10).sort((p, q) => PRICE[q] - PRICE[p] || GOODS.indexOf(p) - GOODS.indexOf(q));

function arrive(t: Turn, b: Band): void {
  const { s, w } = t;
  if (b.aim === 'chase' || b.aim === 'relieve') {
    const q = quarry(w, b);
    if (!q || s.tick - b.since > CHASE_MOST) { if (b.side === 0) report(s, nodeOf(b), 'They have got clean away.', 'bad'); return goHome(t, b); }
    const way = headOff(s, b, q);
    if (!way || way.length < 2) { b.t0 = s.tick; b.t1 = s.tick + 10; return; }
    turnTo(s, b, 0, way);
    return;
  }
  const d = t.dale(b.against);
  const x = d.buildings.find(k => k.id === b.target);
  if (b.aim === 'siege') { if (x && isTower(x) && !w.sieges.some(k => k.building === x.id && k.against === b.against)) return sitDown(t, b, d, x); return goHome(t, b); }
  if (!x || !x.up || covered(d, x.node)) return elsewhere(t, b);
  b.stage = 'work';
  b.t0 = s.tick;
  b.t1 = s.tick + (b.aim === 'burn' ? BURN_TICKS : LIFT_TICKS);
}
/** What they came for is out of reach. They look about them once for something else near by, and then go home. */
function elsewhere(t: Turn, b: Band): void {
  const { s } = t;
  const m = mapFor(s.seed, s.setup.size);
  const near = prizes(t.peek(b.against), b.aim, count(b.men)).find(p => p.b.id !== b.target && distance(m, p.b.node, nodeOf(b)) <= 16);
  if (near && s.tick - b.since < RAID_MOST) { b.target = near.b.id; b.stage = 'out'; if (turnTo(s, b, doorAt(s, near.b))) return; }
  if (b.against === 0) report(s, nodeOf(b), `${bandName(s, b)} found nothing within reach, and have gone home with nothing.`, 'good');
  if (b.side === 0) report(s, nodeOf(b), 'Your men found nothing they could come at, and are coming home.', 'plain');
  goHome(t, b);
}
const quarry = (w: War, b: Band): Band | undefined => {
  if (b.aim === 'chase') return w.bands.find(x => x.id === b.target);
  const x = w.sieges.find(k => k.building === b.target && k.against === b.side);
  return x && w.bands.find(k => k.id === x.band);
};

/** The goods are out of the door, or the thatch is alight. */
function work(t: Turn, b: Band): void {
  const { s, w } = t;
  const d = t.dale(b.against);
  const x = d.buildings.find(k => k.id === b.target);
  if (!x || !x.up || covered(d, x.node)) return elsewhere(t, b);
  const place = placeName(s, x.node);
  // Whoever is not in a tower may be caught. Those who found no room in it are as badly off as those with none.
  const m = mapFor(s.seed, s.setup.size);
  const outside = d.guard!.shut ? Math.max(0, grown(d) - room(d)) : grown(d);
  const house = d.buildings.filter(k => k.adults > menOut(d, k.id) && k.kind === 'cottage' && distance(m, k.node, x.node) <= 14).sort((p, q) => distance(m, p.node, x.node) - distance(m, q.node, x.node) || p.id - q.id)[0];
  const killed = house && die(w, 100) * Math.max(1, grown(d)) < CAUGHT * outside ? 1 : 0;
  if (killed) { bury(d, house); if (busyHands(d) > totalHands(d)) downTools(d, busyHands(d) - totalHands(d)); }
  // What stands in the byre and on the shelves goes with them, whether they burn the place after or not.
  const k = takings(d, x, count(b.men));
  for (const [g, n] of k.loot) { x.stock[g] -= n; d.book[g].sold += n; noted(d, 'taken', g, n); }
  if (k.beasts) x.fire = s.tick + k.beasts * BEAST_TICKS;
  b.loot = k.loot;
  b.beasts = k.beasts;
  const n = k.beasts + k.loot.reduce((q, l) => q + l[1], 0);
  const what = listGoods(k.loot, k.beasts);
  if (b.aim === 'burn') {
    burnDown(d, x);
    wrong(t, b.side, b.against, 'burn', 1, place, n);
    if (b.against === 0) report(s, x.node, `${bandName(s, b)} have burnt the ${kindName(x)} at ${place}${what ? ` and driven off ${what}` : ''}${killed ? ', and killed a man who stood in the door' : ''}.`, 'bad');
    if (b.side === 0) report(s, x.node, `Your men have burnt the ${kindName(x)} at ${place}${what ? `, and are bringing away ${what}` : ''}.`, 'plain');
  } else {
    if (n) wrong(t, b.side, b.against, 'lift', n, place);
    if (b.against === 0) report(s, x.node, `${bandName(s, b)} have ${what ? `taken ${what} from the ${kindName(x)} at ${place}` : `found the ${kindName(x)} at ${place} empty`}${killed ? ', and killed a man who would not give way' : ''}.`, 'bad');
    if (b.side === 0) report(s, x.node, what ? `Your men have ${what} from the ${kindName(x)} at ${place}, and are coming home.` : `The ${kindName(x)} at ${place} was empty.`, what ? 'good' : 'plain');
  }
  if (killed) wrong(t, b.side, b.against, 'dead', 1, place);
  if (b.against > 0 && b.side !== 0) tell(s, `Word comes of ${lower(bandName(s, b))} at ${place}, against ${the(s, b.against)}.`);
  goHome(t, b);
}

function step(t: Turn, b: Band): void {
  const { s } = t;
  const f = fieldOf(s);
  for (let guard = 0; guard < 40; guard++) {
    if (b.t1 > s.tick || !t.w.bands.includes(b)) return;
    if (b.stage === 'gather') {
      b.stage = 'out';
      const d = b.aim === 'chase' || b.aim === 'relieve' ? null : t.peek(b.against).buildings.find(x => x.id === b.target);
      if (b.aim === 'chase' || b.aim === 'relieve') { const q = quarry(t.w, b); const way = q && headOff(s, b, q); if (way) turnTo(s, b, 0, way); else return goHome(t, b); if (b.path.length < 2) return; } else if (!d || !turnTo(s, b, doorAt(s, d))) return goHome(t, b);
      continue;
    }
    if (b.stage === 'work') return work(t, b);
    if (b.stage !== 'out' && b.stage !== 'home') return;
    if (b.i < b.path.length - 1) {
      b.i++;
      if (b.i < b.path.length - 1) { b.t0 = b.t1; b.t1 += stride(f, b.path[b.i], b.path[b.i + 1], paceOf(b)); continue; }
    }
    return b.stage === 'home' ? reachHome(t, b) : arrive(t, b);
  }
}

// ---------------------------------------------------------------------------------------------
// Fights.

const atHome = (d: GameState): boolean => count(d.guard!.men) > 0 && !d.guard!.shut && d.guard!.ready <= d.tick;

function begin(t: Turn, a: Band, b: Band | null, side: Side, node: number): void {
  const { s, w } = t;
  const them = b ? b.men : t.peek(side).guard!.men;
  w.fights.push({ node, a: a.id, b: b?.id ?? 0, sideA: a.side, sideB: side, round: a.men.bow + them.bow > 0 ? 0 : 2, next: s.tick + FIGHT_ROUND, fellA: 0, fellB: 0 });
  a.stage = 'fight';
  if (b) b.stage = 'fight';
  if (a.side === 0 || side === 0) report(s, node, a.side === 0 ? `Your men have come up with ${side > 0 && !b ? `${the(s, side)}’s men` : lower(bandName(s, b!))} at ${placeName(s, node)}.` : `${bandName(s, a)} have come up against ${b ? 'your band' : 'your men'} at ${placeName(s, node)}.`, 'plain');
}
/** Whoever has come within reach of an enemy fights him, unless he thinks better of it. */
function meet(t: Turn): void {
  const { s, w } = t;
  const m = mapFor(s.seed, s.setup.size);
  for (const b of w.bands.slice()) {
    if (b.stage === 'gather' || b.stage === 'fight' || !w.bands.includes(b)) continue;
    const q = b.aim === 'chase' || b.aim === 'relieve' ? (b.stage === 'home' ? undefined : quarry(w, b)) : undefined;
    if (q && q.stage !== 'fight' && q.stage !== 'gather' && distance(m, nodeOf(b), nodeOf(q)) <= (b.aim === 'relieve' ? 2 : 1)) { begin(t, b, q, q.side, nodeOf(q)); continue; }
    // Men with nothing, running for home, are let run: only somebody sent after them goes on with it.
    if (b.stage === 'home' && !b.loot.length && !b.beasts) continue;
    const d = t.peek(b.against);
    if (!d?.guard || !atHome(d) || w.fights.some(f => f.sideB === b.against && !f.b)) continue;
    const post = postOf(d);
    if (distance(m, nodeOf(b), post) > MEET) continue;
    // Seeing more than they can beat, raiders go home; and those already going do not stop for a few.
    const ours = strengthOf(s, b.side, b.men, post);
    const theirs = strengthOf(s, b.against, d.guard.men, post);
    if (b.stage === 'out' && theirs * 100 > ours * NERVE) {
      if (b.against === 0) report(s, nodeOf(b), `${bandName(s, b)} saw how many were waiting for them, and turned back.`, 'good');
      if (b.side === 0) report(s, nodeOf(b), 'There were too many waiting. Your men have turned back.', 'bad');
      goHome(t, b);
      continue;
    }
    begin(t, b, null, b.against, post);
  }
}

function round(t: Turn, f: Fight): void {
  const { s, w } = t;
  const A = w.bands.find(b => b.id === f.a);
  const B = f.b ? w.bands.find(b => b.id === f.b) ?? null : null;
  if (!A || (f.b && !B)) { w.fights = w.fights.filter(x => x !== f); for (const b of [A, B]) if (b) resume(t, b); return; }
  const home = B ? null : t.dale(f.sideB);
  const menB = B ? B.men : home!.guard!.men;
  if (!count(menB)) { w.fights = w.fights.filter(x => x !== f); return resume(t, A); }
  const arrows = f.round < 2;
  const sA = strengthOf(s, f.sideA, A.men, f.node);
  const sB = strengthOf(s, f.sideB, menB, f.node);
  const d = (n: number) => die(w, n);
  const hitB = fallen(d, arrows ? strengthOf(s, f.sideA, bows(A.men), f.node) : sA, sB, count(menB));
  const hitA = fallen(d, arrows ? strengthOf(s, f.sideB, bows(menB), f.node) : sB, sA, count(A.men));
  for (let k = 0; k < hitA; k++) down(t, f.sideA, A);
  for (let k = 0; k < hitB; k++) down(t, f.sideB, B);
  f.fellA += hitA;
  f.fellB += hitB;
  f.round++;
  f.next += FIGHT_ROUND;
  const heart = (fell: number, began: number) => 100 - Math.floor((fell * HEART_LOST) / Math.max(1, began));
  A.morale = Math.max(0, Math.min(A.morale, heart(f.fellA, count(A.men) + f.fellA)));
  const heartB = heart(f.fellB, count(menB) + f.fellB);
  if (B) B.morale = Math.max(0, Math.min(B.morale, heartB));
  const goesA = !count(A.men) || (hitA > 0 && breaks(d, A.morale));
  const goesB = !count(menB) || (hitB > 0 && breaks(d, B ? B.morale : heartB));
  if (goesA || goesB) end(t, f, A, B ?? null, goesA);
}
/** One man down, taken from the arms as they stand. */
function down(t: Turn, side: Side, b: Band | null): void {
  const men = b ? b.men : t.dale(side).guard!.men;
  if (!count(men)) return;
  let k = die(t.w, count(men));
  const arm = ARMS_KINDS.find(a => (k -= men[a]) < 0)!;
  if (b) b.men[arm]--;
  if (side !== RIDERS) fall(t.dale(side), arm, b ? b.from : null, die(t.w, 997));
}
/** Who they were. The parish knew them, if nobody else does: the names are of the dale and of the day. */
const FIRST = ['John', 'William', 'Adam', 'Robert', 'Thomas', 'Hugh', 'Wat', 'Gilbert', 'Richard', 'Simon', 'Roger', 'Alan'];
const LAST = ['Tyson', 'Benson', 'Fisher', 'Dawson', 'Nicholson', 'of the Boot', 'Gunson', 'Porter', 'of Birker', 'Walker', 'Stainton', 'Hartley', 'Sharp', 'Mossop', 'Caddy', 'Wilson', 'Fleming'];
export function theDead(tick: number, n: number): string {
  const names = Array.from({ length: Math.min(n, 3) }, (_, k) => `${FIRST[(Math.floor(tick / 10) + k * 5) % FIRST.length]} ${LAST[(Math.floor(tick / 10) * 3 + k * 7) % LAST.length]}`);
  if (n > 3) names.push(`${n - 3} more`);
  return `${names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0]} ${n > 1 ? 'are' : 'is'} dead.`;
}
function end(t: Turn, f: Fight, A: Band, B: Band | null, lostA: boolean): void {
  const { s, w } = t;
  w.fights = w.fights.filter(x => x !== f);
  // Horse ride down some of those who run.
  const won = lostA ? (B ? B.men : t.peek(f.sideB).guard!.men) : A.men;
  const ran = lostA ? A.men : B ? B.men : t.peek(f.sideB).guard!.men;
  for (let k = Math.min(won.horse, Math.floor(count(ran) / 2)); k > 0; k--) if (die(w, 100) < (ran.horse * 2 > count(ran) ? 15 : 30)) { down(t, lostA ? f.sideA : f.sideB, lostA ? A : B); if (lostA) f.fellA++; else f.fellB++; }
  // Only those who fell to somebody in the wrong are counted against him: a man who dies on another's land died there of his own will.
  const raider = [A, B].find(b => b && (b.aim === 'lift' || b.aim === 'burn' || b.aim === 'siege'));
  if (raider) { const fell = raider === A ? f.fellB : f.fellA; if (fell) wrong(t, raider.side, raider.against, 'dead', fell, placeName(s, f.node)); }
  if (f.sideA === 0 || f.sideB === 0) {
    const mine = f.sideA === 0;
    const good = mine !== lostA;
    const [lost, felled] = mine ? [f.fellA, f.fellB] : [f.fellB, f.fellA];
    const who = lower(bandName(s, { side: mine ? f.sideB : f.sideA }));
    const named = lost ? ` ${theDead(s.tick, lost)}` : '';
    const men = (n: number) => (n === 0 ? 'none' : n === 1 ? 'one man' : `${n} men`);
    report(s, f.node, good ? `Your men have beaten ${who}. They left ${men(felled)} on the ground, and you lost ${men(lost)}.${named}` : `Your men have broken and run from ${who}. You lost ${men(lost)}, and they ${men(felled)}.${named}`, !good ? 'bad' : lost ? 'plain' : 'good');
  }
  const loser = lostA ? A : B;
  const winner = lostA ? B : A;
  const winSide = lostA ? f.sideB : f.sideA;
  if (loser) {
    if (loser.against === winSide) restore(t, loser);
    if (!count(loser.men)) { strand(t, loser); } else goHome(t, loser);
  } else sendHome(t.dale(f.sideB));
  if (winner && w.bands.includes(winner)) resume(t, winner);
}
/** A band with nobody left in it. What it was driving is found by whoever owned it. */
function strand(t: Turn, b: Band): void {
  restore(t, b);
  if (b.side === 0) report(t.s, nodeOf(b), 'None of your band is left to come home.', 'bad');
  remove(t, b);
}
/** After a fight won, or broken off: on with what they were about. */
function resume(t: Turn, b: Band): void {
  const { s, w } = t;
  if (!count(b.men)) return strand(t, b);
  if (b.target < 0 || b.aim === 'chase' || b.aim === 'relieve' || b.loot.length || b.beasts) { b.stage = 'out'; b.t1 = Math.min(b.t1, s.tick); return goHome(t, b); }
  if (w.sieges.some(x => x.band === b.id)) { b.stage = 'sit'; return; }
  b.stage = 'out';
  const x = t.peek(b.against).buildings.find(k => k.id === b.target);
  if (!x || !turnTo(s, b, doorAt(s, x))) goHome(t, b);
}

// ---------------------------------------------------------------------------------------------
// Sieges.

function sitDown(t: Turn, b: Band, d: GameState, x: Building): void {
  const { s, w } = t;
  b.stage = 'sit';
  b.t0 = s.tick;
  b.t1 = s.tick;
  x.eat = s.tick;
  // In at the door ahead of them, as much as there is room for: what is eaten soonest goes last.
  let most = x.kind === 'pele' ? LARDER * x.level : 0;
  const m = mapFor(s.seed, s.setup.size);
  const stores = d.buildings.filter(isStore).sort((p, q) => distance(m, p.node, x.node) - distance(m, q.node, x.node) || p.id - q.id);
  for (const g of FOOD) for (const from of stores) { const n = Math.min(most, from.stock[g]); from.stock[g] -= n; x.stock[g] += n; most -= n; }
  const siege: Siege = { band: b.id, side: b.side, against: b.against, building: x.id, since: s.tick, mouths: 0, food: 0 };
  w.sieges.push(siege);
  wrong(t, b.side, b.against, 'siege', 1, placeName(s, x.node));
  look(d, x, siege);
  if (b.against === 0) report(s, x.node, `${bandName(s, b)} have sat down round your ${x.kind === 'hall' ? 'hall' : 'tower'} at ${placeName(s, x.node)}. There is food within for ${siege.mouths ? `${siege.food} loads’ worth of eating` : 'nobody'}.`, 'bad');
  if (b.side === 0) report(s, x.node, `Your men have sat down round the ${x.kind === 'hall' ? 'hall' : 'tower'} at ${placeName(s, x.node)}.`, 'plain');
}
/** Who is inside, and what they have. */
function look(d: GameState, x: Building, siege: Siege): void {
  const m = mapFor(d.seed, d.setup.size);
  const inside = within(d, m, x);
  siege.mouths = inside.reduce((n, b) => n + b.adults, 0);
  siege.food = FOOD.reduce((n, g) => n + x.stock[g], 0);
  d.guard!.pent = inside.reduce((n, b) => n + Math.max(0, handsOf(b) - menOut(d, b.id)), 0);
  if (busyHands(d) > totalHands(d)) downTools(d, busyHands(d) - totalHands(d));
}
/** The siege is over, however it went: the larder goes back to the hall. */
function rise(t: Turn, x: Siege): void {
  t.w.sieges = t.w.sieges.filter(k => k !== x);
  const d = t.dale(x.against);
  d.guard!.pent = 0;
  const b = d.buildings.find(k => k.id === x.building);
  if (!b) return;
  b.eat = 0;
  if (b.kind === 'pele') for (const g of FOOD) { d.buildings[0].stock[g] += b.stock[g]; b.stock[g] = 0; }
}
function sieges(t: Turn): void {
  const { s, w } = t;
  for (const x of w.sieges.slice()) {
    const b = w.bands.find(k => k.id === x.band);
    const tower = t.peek(x.against).buildings.find(k => k.id === x.building);
    if (!b || (b.stage !== 'sit' && b.stage !== 'fight') || !tower) { rise(t, x); if (b && b.stage === 'sit') goHome(t, b); continue; }
    if (b.stage === 'fight') continue;
    const d = t.dale(x.against);
    look(d, tower, x);
    const place = placeName(s, tower.node);
    if (x.food === 0 && s.tick - x.since >= 100) { yields(t, x, b, tower, place); continue; }
    const hungry = foodInStore(t.peek(b.side)) * 4 < homesIn(t.peek(b.side));
    if ((seasonOf(s.tick) === 2 && s.tick - x.since > SEASON) || s.tick - x.since > SIEGE_MOST || hungry) {
      rise(t, x);
      const why = hungry ? 'Their own food has failed' : seasonOf(s.tick) === 2 ? 'Their corn is ripe' : 'They have sat long enough';
      if (x.against === 0) report(s, tower.node, `${why}. ${bandName(s, b)} have gone from the tower at ${place}.`, 'good');
      if (x.side === 0) report(s, tower.node, `${why.replace(/^Their/, 'Your').replace(/^They/, 'Your men')}. The tower at ${place} has held, and they are coming home.`, 'bad');
      goHome(t, b);
    }
  }
}
/** Its food is gone, and the tower yields: a ransom, or the manor it stands in. Never the land round a hall. */
function yields(t: Turn, x: Siege, b: Band, tower: Building, place: string): void {
  const { s, w } = t;
  const l = manorsOf(s);
  const id = l.of[tower.node];
  const seat = l.manors[id].seat >= 0 || tower.kind === 'hall';
  rise(t, x);
  if (seat || b.side === RIDERS) {
    const d = t.dale(x.against);
    const n = Math.min(d.silver, RANSOM * (2 + tower.level));
    pay(d, 'war', n);
    pay(t.dale(b.side), 'received', n);
    if (x.against === 0) report(s, tower.node, `The tower at ${place} had nothing left to eat, and has yielded. You have paid ${money(n)} for it.`, 'bad');
    if (x.side === 0) report(s, tower.node, `The tower at ${place} has yielded. They have paid ${money(n)} to have it back.`, 'good');
  } else {
    takeManor(t, id, x.side, x.against);
    if (x.against === 0) report(s, tower.node, `The tower at ${place} had nothing left to eat, and has yielded. ${place} is lost, with all that stands on it. Percy may yet order it given back.`, 'bad');
    if (x.side === 0) report(s, tower.node, `The tower at ${place} has yielded, and ${place} is yours. Percy will hear of it.`, 'good');
  }
  const f = w.feuds.find(k => k.house === (x.side === 0 ? x.against : x.side));
  // They have had what they came for, and it is quiet for a while.
  if (f) { f.heat = Math.min(60, Math.max(0, f.heat - 20)); f.truce = Math.max(f.truce, s.tick + YIELDED); }
  goHome(t, b);
}
/** Land that passes by war, or by Percy's word upon it: what goes with it was neither sold nor bought. */
export function passBySword(t: Turn, id: number, to: Side, from: Side): void {
  const { s } = t;
  const was = [t.peek(from), t.peek(to)].map(d => GOODS.map(g => ({ ...d.book[g] })));
  passTo(s, id, to);
  GOODS.forEach((g, i) => { noted(t.peek(from), 'taken', g, t.peek(from).book[g].sold - was[0][i].sold); noted(t.peek(to), 'won', g, t.peek(to).book[g].in - was[1][i].in); });
}
export function takeManor(t: Turn, id: number, by: Side, from: Side): void {
  const { s, w } = t;
  wrong(t, by, from, 'taken', 1, manorsOf(s).manors[id].name);
  s.realm!.leases = s.realm!.leases.filter(q => q.manor !== id);
  s.realm!.suits = s.realm!.suits.filter(q => q.manor !== id);
  if (by === 0) s.realm!.gained.taken++;
  passBySword(t, id, by, from);
  w.taken.push({ manor: id, by, from, at: s.tick });
}

/** Before a manor passes from one house to another, its men are let go: they have a new lord. Called by realm.ts. */
export function landPasses(s: GameState, id: number, from: Side): void {
  const w = s.war;
  if (!w || from < 0) return;
  const d = from === 0 ? s : s.realm!.houses[from - 1].dale;
  const of = manorsOf(s).of;
  letGo(d, d.buildings.filter(b => of[b.node] === id && b.kind === 'cottage' && menOut(d, b.id) > 0).map(b => b.id), w.bands.filter(b => b.side === from));
}

// ---------------------------------------------------------------------------------------------
// The clock.

/** Whether anybody is abroad, and so whether the next look is a near one. */
export const abroad = (s: GameState): boolean => !!s.war && (s.war.bands.length > 0 || s.war.fights.length > 0 || s.war.sieges.length > 0);

export function warTurn(s: GameState): void {
  if (!s.war || !s.realm) return;
  const court = s.tick % 50 === 0;
  if (!abroad(s) && !court) return;
  const t = turnOf(s);
  const { w } = t;
  if (court) for (const i of [0, 1, 2, 3]) if (t.peek(i).guard && underArms(t.peek(i))) t.dale(i).guard!.served += 50;
  for (const b of w.bands.slice()) if (!count(b.men)) strand(t, b);
  for (const f of w.fights.slice()) while (w.fights.includes(f) && f.next <= s.tick) round(t, f);
  for (const b of w.bands.slice()) {
    // A house that has died out, or a business that has run too long, is nobody's to go on with.
    if (b.against > 0 && s.realm.houses[b.against - 1].failed && b.stage !== 'home' && b.stage !== 'fight') goHome(t, b);
    else if (b.stage === 'out' && s.tick - b.since > RAID_MOST) goHome(t, b);
    step(t, b);
  }
  for (const b of w.bands) if (!b.seen && b.stage !== 'gather' && b.against >= 0 && sees(t.peek(b.against), nodeOf(b))) spotted(t, b);
  meet(t);
  sieges(t);
  mind(t);
  if (court) peaceTurn(t);
}
/** Heads, as a watch counts them: in fives from a beacon, in tens without. */
export function heads(s: GameState, n: number): number {
  const by = s.buildings.some(b => b.kind === 'watch' && b.up) ? 5 : 10;
  return Math.max(5, Math.round(n / by) * by);
}
function spotted(t: Turn, b: Band): void {
  const { s } = t;
  b.seen = s.tick;
  if (b.against !== 0) return;
  const own = s.holds!.includes(manorsOf(s).of[nodeOf(b)]);
  const x = s.buildings.find(k => k.id === b.target);
  report(s, nodeOf(b), `${own ? '' : 'The beacon is lit. '}${bandName(s, b)}, about ${heads(s, count(b.men))}, are ${own ? 'on your land at' : 'at'} ${placeName(s, nodeOf(b))}${x ? `, making for the ${kindName(x)}` : ''}.`, 'bad');
}
