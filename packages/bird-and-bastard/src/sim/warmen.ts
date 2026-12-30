/**
 * Men and what they carry, within one dale: who is called, what he draws from the stores, what comes back and what does
 * not. Every man is a grown hand out of a cottage; every load of arms goes through the book and every penny through the
 * purse. Nothing here looks beyond the dale it is given, so a neighbour's works exactly as yours does.
 */
import { distance } from './lattice';
import { landOf } from './growth';
import { manorsOf } from './land';
import { busyHands, downTools, inStore, isStore, totalHands, within } from './logistics';
import { handsOf, pay } from './manor';
import { GOODS, noStock } from './rules';
import { tell } from './tick';
import { ARMS_KINDS, BOWMEN, CALL_MOST, FALSE_ALARM, HOMELESS, MEN_A_LOAD, MUSTER, PAY, PRACTICE_DOWN, PRACTICE_UP, count, isTower, less, noMen, noted, plus, reachOf, roomIn } from './warrules';
import type { Building, GameState, Good, Guard, Men } from './types';

type Rows = [number, number][];
/** What so many men have in their hands: a load of arms to two of the bill or the saddle, a load of timber to two bows. */
export const gearOf = (m: Men): { arms: number; timber: number } => ({ arms: Math.ceil((m.bill + m.horse) / MEN_A_LOAD), timber: Math.ceil(m.bow / MEN_A_LOAD) });
/** Everybody a house has under arms, at home or away. */
export const allOut = (g: Guard): Men => plus(g.men, g.away);
export const underArms = (s: GameState): number => (s.guard ? count(s.guard.men) + count(s.guard.away) : 0);
const rowOf = (l: Rows, id: number) => l.find(r => r[0] === id)?.[1] ?? 0;
/** Men a cottage has at the levy now. */
export const menOut = (s: GameState, id: number): number => (s.guard ? rowOf(s.guard.from, id) + rowOf(s.guard.awayFrom, id) : 0);
export const hasMenOut = (s: GameState, id: number): boolean => menOut(s, id) > 0;

export function add(l: Rows, id: number, n: number): void {
  const r = l.find(x => x[0] === id);
  if (r) r[1] += n; else l.push([id, n]);
  for (let i = l.length - 1; i >= 0; i--) if (l[i][1] <= 0) l.splice(i, 1);
}
/** So many out of a list, first come first. */
export function takeRows(l: Rows, n: number): Rows {
  const out: Rows = [];
  for (const [id, k] of l.map(r => [r[0], r[1]])) { const t = Math.min(n, k); if (t > 0) { add(out, id, t); add(l, id, -t); n -= t; } }
  return out;
}

export function fromStores(s: GameState, g: Good, n: number): void {
  for (const b of s.buildings) if (isStore(b)) { const k = Math.min(n, b.stock[g]); b.stock[g] -= k; n -= k; }
}
/** After men are called, sent home or killed: the difference in what they hold comes out of the stores, goes back, or is used up. */
function gear(s: GameState, before: Men, home: boolean): void {
  const was = gearOf(before);
  const now = gearOf(allOut(s.guard!));
  for (const g of ['arms', 'timber'] as const) {
    const d = now[g] - was[g];
    if (d > 0) fromStores(s, g, d);
    else if (d < 0) { if (home) s.buildings[0].stock[g] -= d; else { s.book[g].used -= d; noted(s, 'lost', g, -d); } }
  }
}

/** Hands each cottage could still give, of the manors named or of all. */
export function callable(s: GameState, manors: readonly number[] | null): [Building, number][] {
  // Nobody comes out of a tower with an enemy round it to answer a call.
  const held = s.guard?.pent ? new Set(towers(s).filter(b => b.eat > 0).flatMap(b => within(s, landOf(s), b).map(h => h.id))) : null;
  const l = manors && s.holds ? manorsOf(s) : null;
  return s.buildings.filter(b => b.kind === 'cottage' && b.adults > 0 && !held?.has(b.id) && (!l || manors!.includes(l.of[b.node]))).map((b): [Building, number] => [b, handsOf(b) - menOut(s, b.id)]).filter(x => x[1] > 0);
}
const allHands = (s: GameState) => s.buildings.reduce((n, b) => n + handsOf(b), 0);
/** How many more would answer a call. */
export const canCall = (s: GameState): number => (s.guard && s.tier >= 1 ? Math.max(0, Math.min(allHands(s) - underArms(s) - s.guard.pent, Math.floor((allHands(s) * CALL_MOST.of) / CALL_MOST.in) - underArms(s))) : 0);
/** How many more could be called who can draw a bow to any purpose. */
export const bowmen = (s: GameState): number => Math.max(0, Math.floor((allHands(s) * (BOWMEN.always + s.guard!.practice)) / BOWMEN.of) - allOut(s.guard!).bow);
/** The most of one arm that so much gear would serve, beside those who have theirs already. */
const served = (now: number, store: number) => store * MEN_A_LOAD + (now % MEN_A_LOAD);
export function mostMen(s: GameState, manors: readonly number[] | null = null): Men {
  if (!s.guard) return noMen();
  const n = Math.min(canCall(s), callable(s, manors).reduce((k, x) => k + x[1], 0));
  const o = allOut(s.guard);
  const armed = served(o.bill + o.horse, inStore(s, 'arms'));
  return { bill: Math.min(n, armed), bow: Math.min(n, bowmen(s), served(o.bow, inStore(s, 'timber'))), horse: Math.min(n, armed, s.ponies) };
}
/** What these men would draw beside what is drawn already. */
export function wouldDraw(s: GameState, m: Men): { arms: number; timber: number } {
  const o = allOut(s.guard!);
  const was = gearOf(o);
  const now = gearOf(plus(o, m));
  return { arms: now.arms - was.arms, timber: now.timber - was.timber };
}

/** Call them up: the cottages with most hands give first. Nothing is refused here. */
export function callUp(s: GameState, m: Men, manors: readonly number[] | null): void {
  const g = s.guard!;
  const before = allOut(g);
  if (!count(before)) g.since = s.tick;
  const list = callable(s, manors);
  for (let n = count(m); n > 0; n--) {
    const x = list.reduce((p, q) => (q[1] > p[1] ? q : p));
    x[1]--;
    add(g.from, x[0].id, 1);
  }
  g.men = plus(g.men, m);
  gear(s, before, true);
  s.ponies -= m.horse;
  offThePaths(s);
  pay(s, 'war', Math.min(s.silver, count(m) * PAY));
  g.ready = Math.max(g.ready, s.tick + MUSTER);
  downTools(s, busyHands(s) - totalHands(s));
}
/** Ponies ridden are ponies off the paths, the quietest path's first. */
export function offThePaths(s: GameState): void {
  const on = s.roads.filter(r => r.pony).sort((p, q) => p.w0 + p.w1 - q.w0 - q.w1 || q.id - p.id);
  for (let k = on.length - s.ponies; k > 0; k--) on[on.length - s.ponies - k].pony = false;
}
/** Those at home go back to their doors, and what they carried to the store. */
export function sendHome(s: GameState): void {
  const g = s.guard!;
  const before = allOut(g);
  s.ponies += g.men.horse;
  g.men = noMen();
  g.from = [];
  gear(s, before, true);
  g.post = -1;
  g.ready = 0;
  if (!count(g.away)) g.since = 0;
}
/** Out of those at home into a band. Returns the cottages they are of. */
export function march(s: GameState, m: Men): Rows {
  const g = s.guard!;
  g.men = less(g.men, m);
  g.away = plus(g.away, m);
  const of = takeRows(g.from, count(m));
  for (const [id, n] of of) add(g.awayFrom, id, n);
  if (!count(g.men)) g.post = -1;
  return of;
}
/** And back again. */
export function comeBack(s: GameState, m: Men, of: Rows): void {
  const g = s.guard!;
  g.away = less(g.away, m);
  g.men = plus(g.men, m);
  for (const [id, n] of of) { add(g.awayFrom, id, -n); add(g.from, id, n); }
  g.ready = Math.max(g.ready, s.tick);
}

/** One man of an arm falls. `of` is his band's list, or null for one of those at home. What he carried is lost with him. */
export function fall(s: GameState, arm: keyof Men, of: Rows | null, which: number): void {
  const g = s.guard!;
  const before = allOut(g);
  const from = of ?? g.from;
  // Which house loses him is the dice's, counted along the list.
  let k = which % Math.max(1, from.reduce((n, r) => n + r[1], 0));
  const row = from.find(r => (k -= r[1]) < 0)!;
  const id = row[0];
  add(from, id, -1);
  if (of) { add(g.awayFrom, id, -1); g.away[arm]--; } else g.men[arm]--;
  gear(s, before, false);
  if (!of && !count(g.men)) g.post = -1;
  bury(s, s.buildings.find(b => b.id === id)!);
}
/** A household has lost a grown hand. */
export function bury(s: GameState, b: Building): void {
  b.adults--;
  b.homes = Math.min(b.homes, b.adults);
  if (b.adults <= 0) { b.homes = 0; b.health = 0; }
  s.guard!.dead++;
}

/** Before land changes hands: the men of these cottages are let go, wherever they are, and their arms come back. */
export function letGo(s: GameState, ids: readonly number[], bands: readonly { men: Men; from: Rows }[]): void {
  const g = s.guard;
  if (!g) return;
  const drop = (m: Men, l: Rows, n: number) => { for (; n > 0; n--) { const a = ARMS_KINDS.find(x => m[x] > 0)!; m[a]--; if (a === 'horse') s.ponies++; } for (const id of ids) add(l, id, -rowOf(l, id)); };
  const of = (l: Rows) => ids.reduce((n, id) => n + rowOf(l, id), 0);
  const before = allOut(g);
  drop(g.men, g.from, of(g.from));
  for (const b of bands) {
    const n = of(b.from);
    if (!n) continue;
    const was = { ...b.men };
    const ponies = s.ponies;
    drop(b.men, b.from, n);
    s.ponies = ponies + was.horse - b.men.horse;
    g.away = less(g.away, less(was, b.men));
  }
  for (const id of ids) add(g.awayFrom, id, -rowOf(g.awayFrom, id));
  gear(s, before, true);
  if (!count(g.men)) g.post = -1;
}

// ---------------------------------------------------------------------------------------------
// Towers.

export const towers = (s: GameState): Building[] => s.buildings.filter(isTower);
export const grown = (s: GameState): number => s.buildings.reduce((n, b) => n + b.adults, 0);
export const room = (s: GameState): number => towers(s).reduce((n, b) => n + roomIn(b), 0);
/** Grown people in the dale today: those away in a band are not in it. */
const athome = (s: GameState): number => grown(s) - (s.guard ? count(s.guard.away) : 0);
/** Who is in the towers when the gates are shut, and who found no room and has taken to the woods. `says` is the sentence for it. */
export function sheltered(s: GameState): { within: number; without: number; says: string } {
  const n = athome(s);
  const within = Math.min(n, room(s));
  const without = n - within;
  const towers2 = towers(s).length > 1;
  return {
    within, without,
    says: without ? `The gates are shut with ${within} in the ${towers2 ? 'towers' : 'tower'}. ${without === 1 ? 'One other' : `The other ${without}`} found no room, and ${without === 1 ? 'has' : 'have'} taken to the woods.` : `Everybody is in the ${towers2 ? 'towers' : 'tower'}, and the gates are shut.`,
  };
}
/** People raiders at work might come on: all of them, or those with no room when the gates are shut. */
export const abroadIn = (s: GameState): number => (s.guard?.shut ? sheltered(s).without : athome(s));
/** Whether a building lies within reach of a tower that has people in it. */
export function covered(s: GameState, node: number): boolean {
  const g = s.guard;
  if (!g) return false;
  const m = landOf(s);
  return towers(s).some(t => (g.shut || t.eat > 0) && distance(m, t.node, node) <= reachOf(t));
}
/** `stow`: in good time, so that the beasts and whatever can be carried came in first (`penned`, warfare.ts). */
export function shutUp(s: GameState, danger: boolean, stow: boolean): void {
  s.guard!.shut = true;
  s.guard!.stowed = stow;
  s.guard!.alert = s.tick + (danger ? 0 : FALSE_ALARM);
  downTools(s, busyHands(s));
}

// ---------------------------------------------------------------------------------------------
// By the season and the year.

export function guardQuarter(s: GameState): void {
  const g = s.guard;
  if (!g) return;
  const n = underArms(s);
  if (n) {
    const paid = Math.min(s.silver, n * PAY);
    pay(s, 'war', paid);
    if (paid < n * PAY) { s.terms.unpaid = true; tell(s, 'There was nothing in the strongbox for the men at the levy.', 'bad'); }
  }
  const butts = s.buildings.some(b => b.kind === 'butts' && b.up) && s.buildings.some(b => b.homes > 0);
  g.practice = Math.max(0, Math.min(100, g.practice + (butts ? PRACTICE_UP : -PRACTICE_DOWN)));
}
export const guardYear = (s: GameState): void => { if (s.guard) s.guard.served = 0; };

/** Households burnt out of doors move in wherever there is room. One that finds none, and no roof again, goes after half a year. */
export function homeless(s: GameState): void {
  if (!s.guard) return;
  for (const b of s.buildings) {
    if (b.kind !== 'cottage' || b.adults < 1 || hasMenOut(s, b.id) || (b.up && b.homes <= b.level)) continue;
    while (b.homes > (b.up ? b.level : 0)) {
      const n = Math.ceil(b.adults / b.homes);
      const to = s.buildings.find(x => x.kind === 'cottage' && x.up && x.homes < x.level && !hasMenOut(s, x.id));
      if (to) {
        if (!to.homes) Object.assign(to, { health: b.health, hungry: b.hungry, cold: b.cold, tenure: b.tenure, since: b.since, heart: b.heart, eat: b.eat, fire: b.fire });
        to.homes++;
        to.adults += n;
        tell(s, 'A household burnt out of its cottage has found another roof.');
      } else if (b.up || s.tick - b.masonAt >= HOMELESS) tell(s, 'A household with no roof has given up and left the dale.', 'bad');
      else break;
      b.adults -= n;
      b.homes--;
    }
    if (b.adults < 1) { b.homes = 0; b.health = 0; }
  }
}

/** Everything a building held is burnt with it, and it is a site again. */
export function burnDown(s: GameState, b: Building): void {
  for (const g of GOODS) { const n = b.stock[g] + (b.pile?.[g] ?? 0) + b.out.filter(x => x === g).length; s.book[g].used += n; noted(s, 'lost', g, n); }
  // New shelves, and not the old ones emptied: those of a cottage may be the last state's as well.
  b.stock = noStock();
  for (const f of s.flags) f.goods = f.goods.map(l => (l.to === b.id ? { g: l.g, to: 0 } : l));
  for (const r of s.roads) if (r.c) for (const k of ['load', 'second'] as const) { const l = r.c[k]; if (l && l.to === b.id) r.c[k] = { g: l.g, to: 0 }; }
  s.walkers = s.walkers.filter(w => w.role === 'carrier' || w.to !== b.id);
  const home = b.kind === 'cottage';
  Object.assign(b, { up: false, done: 0, staff: 0, due: -1, out: [], pile: null, mason: 0, masonAt: s.tick, sown: 0, reaped: 0, level: Math.max(1, b.level - 1), w1: 0, turn: 0, first: false });
  if (!home) { b.eat = 0; b.fire = 0; }
  s.guard!.burnt++;
}
