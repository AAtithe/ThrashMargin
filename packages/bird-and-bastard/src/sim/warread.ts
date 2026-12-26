/** What the screens and the scripts ask of war. Every one is a pure reading of the state: nothing here changes it or rolls its dice. */
import { homesIn } from './growth';
import { busyHands, inStore, jobsHeld, totalHands } from './logistics';
import { money } from './money';
import { The, placeName, the } from './realm';
import { roll } from './rng';
import { GOODS, OUT_TICKS, RECIPES, RULES, SEASON, seasonOf } from './rules';
import { cropOf } from './farm';
import { GOES_OUT, inSeason } from './work';
import { covered, wouldDraw } from './warmen';
import { bandName, breaks, fallen, heads, HEART_LOST, kindName, nodeOf, paceOf, prizes, strengthOf, takings } from './warfare';
import { enough, ticksLeft } from './warmind';
import { owedTo } from './warpeace';
import { doorAt, sees, sightOf, ticksOf, wayFor } from './warroad';
import { FAVOUR, GATHER_TICKS, HEAT, PAY, STANDING, count, isTower, noMen } from './warrules';
import type { Band, BandAim, GameState, Good, Kind, Men } from './types';

const whole = (m: Men): boolean => !!m && typeof m === 'object' && [m.bill, m.bow, m.horse].every(n => Number.isInteger(n) && n >= 0 && n <= 999);
export const anyone = (m: Men): boolean => whole(m) && count(m) > 0;

/** What calling up these men would cost, worked out before the order is given. */
export interface LevyForecast {
  men: number;
  /** Hands standing idle now, who would go first. */
  free: number;
  /** Then these jobs would stand empty: how many hands from each kind of work. */
  leaves: { kind: Kind | 'carrier'; hands: number }[];
  /** Loads fewer by the end of the coming harvest, for as long as they are kept until then: what the acceptance test holds this to. */
  harvest: number;
  /** Loads fewer in the next season, by good, the greatest first. */
  season: [Good, number][];
  /** What they would draw from the stores, and what is there. */
  needs: { good: Good; n: number; have: number }[];
  ponies: number;
  /** Pence a season to keep them. */
  pay: number;
}
export function levyForecast(s: GameState, men: Men, _manors: number[] | null): LevyForecast | null {
  if (!s.guard || !anyone(men)) return null;
  const n = count(men);
  const total = totalHands(s);
  const free = Math.max(0, total - busyHands(s));
  const go = jobsHeld(s).slice(0, Math.max(0, n - free));
  const by = new Map<Kind | 'carrier', number>();
  const lost = new Map<Good, number>();
  for (const j of go) {
    by.set(j.kind, (by.get(j.kind) ?? 0) + 1);
    const b = s.buildings.find(x => x.id === j.at && x.kind === j.kind && x.up);
    if (!b || b.mason || b.kind === 'farm' || !inSeason(b, s.tick + SEASON / 2)) continue;
    const r = RECIPES[b.kind];
    const g = r ? r.out[0] : GOES_OUT.has(b.kind) ? RULES[b.kind].gives : null;
    // In hundredths of a load: what one of its hands gets through in a season.
    if (g) lost.set(g, (lost.get(g) ?? 0) + Math.floor((SEASON * 25 * (3 + b.level)) / (r ? r.ticks * Math.max(1, RULES[b.kind].staff) : OUT_TICKS)));
  }
  const draw = wouldDraw(s, men);
  return {
    men: n, free: Math.min(n, free), leaves: [...by].map(([kind, hands]) => ({ kind, hands })), harvest: harvestCost(s, n),
    season: [...lost].map(([g, x]): [Good, number] => [g, Math.round(x / 100)]).filter(x => x[1] > 0).sort((p, q) => q[1] - p[1] || GOODS.indexOf(p[0]) - GOODS.indexOf(q[0])),
    needs: (['arms', 'timber'] as const).filter(g => draw[g] > 0).map(good => ({ good, n: draw[good], have: inStore(s, good) })),
    ponies: men.horse, pay: n * PAY,
  };
}

/** Corn the dale would get in by the end of the next harvest with so many hands fewer than now. */
export function cornWith(s: GameState, fewer: number): number {
  const total = totalHands(s) - fewer;
  const season = seasonOf(s.tick);
  const left = SEASON - (s.tick % SEASON);
  // Hands no farm can have: carriers with the corn on their backs, the stones and the oven.
  const kept = s.buildings.filter(b => b.up && (b.kind === 'mill' || b.kind === 'bakehouse' || b.kind === 'watch')).length + Math.min(Math.floor(total / 4), s.roads.filter(r => r.c).length);
  const farms = s.buildings.filter(b => b.kind === 'farm' && b.up);
  const hands = Math.max(0, total - kept);
  const work = (time: number, want: (i: number) => number, one: number, two: number): number[] => {
    // The farms are manned in their order, two to each, and whoever has done goes on to the next.
    const done = farms.map(() => 0);
    const at = farms.map((_, i) => ({ n: 0, free: 0, i }));
    let pool = hands;
    for (const f of at) { f.n = Math.min(2, pool); pool -= f.n; }
    let spare = 0;
    for (const f of at) {
      const t = Math.max(0, time - 60);
      if (f.n < 2 && spare > 0) { f.n++; spare--; }
      done[f.i] = Math.min(want(f.i), f.n ? Math.floor(t / (f.n > 1 ? two : one)) : 0);
      if (done[f.i] >= want(f.i)) spare += 0;
    }
    return done;
  };
  if (season === 2) { const w = work(left, i => cropOf(farms[i], s.harvest) - farms[i].reaped, 50, 25); return w.reduce((n, x) => n + x, 0); }
  const sown = season === 0 ? work(left, i => farms[i].fields.length - farms[i].sown, 80, 45).map((x, i) => x + farms[i].sown) : farms.map(b => (season === 3 ? b.fields.length : b.sown));
  const next = farms.map((b, i) => cropOf({ sown: sown[i], level: b.level }, season === 3 ? 4 : s.harvest));
  return work(SEASON, i => next[i], 50, 25).reduce((n, x) => n + x, 0);
}
export const harvestCost = (s: GameState, n: number): number => Math.max(0, cornWith(s, 0) - cornWith(s, n));

// ---------------------------------------------------------------------------------------------
/** Trouble in sight. The nearest and the worst first. */
export interface Alarm {
  band: Band;
  who: string;
  /** Rough numbers: a watch counts heads in tens, or in fives from a beacon. */
  about: number;
  /** Ticks until it reaches what it is making for, as far as anyone can tell; -1 when it is going away. */
  ticks: number;
  toward: string;
}
/** Bands your people can see, or are in: what the picture may show. */
export const inView = (s: GameState): Band[] => (s.war?.bands ?? []).filter(b => b.side === 0 || (b.stage !== 'gather' && (b.against === 0 ? b.seen > 0 && (b.stage !== 'home' || sees(s, nodeOf(b)) || s.war!.bands.some(x => x.side === 0 && x.target === b.id)) : sees(s, nodeOf(b)))));
export function alarms(s: GameState): Alarm[] {
  if (!s.war || !s.guard) return [];
  return inView(s).filter(b => b.side !== 0).map((band): Alarm => {
    const mine = band.against === 0;
    const x = mine ? s.buildings.find(b => b.id === band.target) : undefined;
    const coming = mine && band.stage !== 'home';
    return { band, who: bandName(s, band), about: heads(s, count(band.men)), ticks: !coming ? -1 : band.stage === 'out' ? ticksLeft(s, band) : 0, toward: x ? (x.kind === 'hall' ? 'your hall' : `the ${kindName(x)} at ${placeName(s, x.node)}`) : 'your land' };
  }).sort((p, q) => Number(q.band.against === 0) - Number(p.band.against === 0) || (p.ticks < 0 ? 1e9 : p.ticks) - (q.ticks < 0 ? 1e9 : q.ticks) || q.about - p.about || p.band.id - q.band.id);
}
export const sight = (s: GameState): readonly boolean[] | null => sightOf(s);

// ---------------------------------------------------------------------------------------------
/** What a raid would find, as far as your people know. */
export interface RaidForecast {
  there: number;
  back: number;
  /** Men thought to be within call of it. */
  guard: number;
  /** Your chance of coming away with something, in a hundred. */
  odds: number;
  /** What is likely to be brought away. */
  loot: [Good, number][];
  beasts: number;
  /** What it does to the feud, to their favour and to your standing with Percy. */
  heat: number;
  favour: number;
  standing: number;
}
/** Whether one side beats the other, tried so many times over: the rules' own rounds, by dice of its own. */
export function chance(a: { men: Men; at: number; bows: number }, b: { men: Men; at: number; bows: number }): number {
  const nA = count(a.men);
  const nB = count(b.men);
  if (!nB) return 100;
  if (!nA) return 0;
  let seed = nA * 7919 + nB * 104729 + a.at * 31 + b.at;
  const d = (n: number) => { const r = roll(seed, n); seed = r.seed; return r.value; };
  let won = 0;
  const TRIES = 60;
  for (let k = 0; k < TRIES; k++) {
    let A = nA; let B = nB;
    for (let r = a.men.bow + b.men.bow ? 0 : 2; r < 60; r++) {
      const sA = Math.floor((a.at * A) / nA); const sB = Math.floor((b.at * B) / nB);
      const hB = fallen(d, r < 2 ? Math.floor((a.bows * A) / nA) : sA, sB, B);
      const hA = fallen(d, r < 2 ? Math.floor((b.bows * B) / nB) : sB, sA, A);
      A -= hA; B -= hB;
      if (!A || (hA && breaks(d, 100 - Math.floor(((nA - A) * HEART_LOST) / nA)))) break;
      if (!B || (hB && breaks(d, 100 - Math.floor(((nB - B) * HEART_LOST) / nB)))) { won++; break; }
    }
  }
  return Math.round((won * 100) / TRIES);
}
export function raidForecast(s: GameState, house: number, target: number, men: Men, aim: BandAim): RaidForecast | null {
  const d = s.realm?.houses[house - 1]?.dale;
  const b = d?.buildings.find(x => x.id === target);
  if (!s.guard || !d?.guard || !b || !anyone(men) || (aim !== 'lift' && aim !== 'burn' && aim !== 'siege')) return null;
  const hall = doorAt(s, s.buildings[0]);
  const door = doorAt(s, b);
  const way = wayFor(s, hall, door, paceOf({ men, beasts: 0 }));
  if (!way) return null;
  const k = aim === 'lift' && b.up ? takings(d, b, count(men)) : { loot: [], beasts: 0 };
  // What they would do is what they do whenever they see a band: stand if they have the men for it, and if not, shut the gates.
  const at = strengthOf(s, 0, men, door);
  const all = enough(s, house, d, Math.floor((at * 14) / 10), door);
  const have = strengthOf(s, house, all, door);
  const tower = d.buildings.some(isTower);
  const stands = count(d.guard.men) > 0 || (have * 100 >= at * (tower ? 110 : 75) && count(all) >= 2);
  const guard = count(d.guard.men) ? d.guard.men : stands ? all : noMen();
  const shut = { ...d, guard: { ...d.guard, shut: true } };
  let odds = stands ? chance({ men, at, bows: strengthOf(s, 0, { ...noMen(), bow: men.bow }, door) }, { men: guard, at: strengthOf(s, house, guard, door), bows: strengthOf(s, house, { ...noMen(), bow: guard.bow }, door) })
    : tower && aim !== 'siege' && covered(shut, b.node) ? (prizes(shut, aim, count(men)).some(p => p.b.id !== b.id) ? 50 : 10) : 95;
  if (stands && at * 100 < strengthOf(s, house, guard, door) * 60) odds = 5;
  if (aim === 'siege') { const food = Math.min(10 * b.level, inStore(d, 'bread') + inStore(d, 'meal') + inStore(d, 'fish')); odds = Math.floor((odds * (food * 1200 > homesIn(d) * 0 + SEASON * 3 * Math.min(homesIn(d), b.level * 10) ? 15 : 60)) / 100); }
  if (aim === 'lift' && !k.beasts && !k.loot.length) odds = 0;
  return {
    there: way.ticks + GATHER_TICKS, back: ticksOf(s, way.path.slice().reverse(), 0, k.beasts ? 'drive' : paceOf({ men, beasts: 0 })), guard: count(guard), odds: Math.max(0, Math.min(95, odds)), loot: k.loot, beasts: k.beasts,
    heat: HEAT[aim], favour: FAVOUR[aim], standing: STANDING[aim],
  };
}
/** Their buildings a band could go against, best first. */
export function raidTargets(s: GameState, house: number): { id: number; kind: Kind; node: number; says: string }[] {
  const d = s.realm?.houses[house - 1]?.dale;
  if (!s.guard || !d?.guard) return [];
  const g = Math.max(4, count(s.guard.men));
  const lift = prizes(d, 'lift', g);
  const words = (id: number): string => { const x = takings(d, d.buildings.find(b => b.id === id)!, g); return [...(x.beasts ? [`${x.beasts} beasts`] : []), ...x.loot.slice(0, 2).map(l => l[0])].join(', '); };
  const near = (node: number) => (d.buildings.some(b => isTower(b)) && covered({ ...d, guard: { ...d.guard!, shut: true } }, node) ? ' Within reach of their tower.' : '');
  const out = lift.map(p => ({ id: p.b.id, kind: p.b.kind, node: p.b.node, says: `${words(p.b.id)}, at ${placeName(s, p.b.node)}.${near(p.b.node)}`, rank: p.worth * (near(p.b.node) ? 1 : 2) }));
  for (const b of d.buildings.filter(isTower)) { const o = out.find(x => x.id === b.id); const says = `A ${b.kind === 'hall' ? 'strong hall' : 'tower'} at ${placeName(s, b.node)}. It would have to be starved.`; if (o) o.says = says; else out.push({ id: b.id, kind: b.kind, node: b.node, says, rank: 40 }); }
  for (const p of prizes(d, 'burn', g)) if (!out.some(x => x.id === p.b.id)) out.push({ id: p.b.id, kind: p.b.kind, node: p.b.node, says: `Nothing to lift, but it would burn. At ${placeName(s, p.b.node)}.${near(p.b.node)}`, rank: Math.floor(p.worth / 20) });
  return out.sort((p, q) => q.rank - p.rank || p.id - q.id).map(({ rank: _, ...x }) => x);
}

/** The price of peace: who would pay whom, how much, and whether they would take it. `says` is the reason, either way. */
export interface Terms { pence: number; youPay: boolean; willing: boolean; says: string }
export function termsOf(s: GameState, house: number): Terms | null {
  const f = s.war?.feuds.find(x => x.house === house);
  const h = s.realm?.houses[house - 1];
  if (!f || !h) return null;
  const owed = owedTo(f);
  const n = Math.abs(owed);
  const no = (says: string): Terms => ({ pence: n, youPay: owed > 0, willing: false, says });
  const name = The(s, house);
  if (f.truce > s.tick) return no('It has been settled, and the peace holds.');
  if (s.war!.sieges.some(x => (x.side === house && x.against === 0) || (x.side === 0 && x.against === house))) return no('Nobody talks of peace while there is a tower shut up.');
  if (f.heat >= 85) return no(`${name} will not hear of it. There is too much blood hot over it.`);
  if (owed > 0) return { pence: n, youPay: true, willing: true, says: `You have done them more harm than they have you. ${name} would shake hands for ${money(n)}.` };
  if (owed < 0) {
    if (h.dale.silver < n) return no(`They have done you more harm than you have them, but ${the(s, house)} has not ${money(n)} to pay.`);
    if (f.heat >= 50) return no(`They have done you more harm than you have them, by ${money(n)}, and will not own to it yet. Let it cool, or ask Percy.`);
    return { pence: n, youPay: false, willing: true, says: `They have done you more harm than you have them. ${name} would pay ${money(n)} to be done with it.` };
  }
  return { pence: 0, youPay: false, willing: true, says: `Neither has done the other more harm. ${name} would shake hands and call it even.` };
}
