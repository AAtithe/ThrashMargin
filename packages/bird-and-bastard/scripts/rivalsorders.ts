/** Orders of every kind there is in a match, as somebody in house 0 of a view might give them: some of them sound, some not. For the harness. */
import '../src/sim/allwings';
import { manorsOf } from '../src/sim/land';
import { TENURE_IDS } from '../src/sim/manor';
import { noTerms, offersFrom, offersTo } from '../src/sim/online';
import { borders } from '../src/sim/realm';
import { roll } from '../src/sim/rng';
import { BUILDABLE, GOODS, RENTS, WAGES, WAR_BUILDINGS } from '../src/sim/rules';
import { spotFor, wayToHall } from '../src/sim/suggest';
import { landOf } from '../src/sim/growth';
import { flagProblem, network, occupied } from '../src/sim/route';
import { mostMen, noMen, raidTargets } from '../src/sim/war';
import type { Terms } from '../src/sim/rivalstypes';
import type { Building, GameAction, GameState, Kind, Rent, Wage } from '../src/sim/types';

export class Dice {
  constructor(private seed: number) {}
  of(n: number): number { const r = roll(this.seed, Math.max(1, n)); this.seed = r.seed; return r.value; }
  one<T>(l: readonly T[]): T { return l[this.of(l.length)]; }
}
export const KINDS: readonly GameAction['type'][] = [
  'PLACE', 'ROAD', 'FLAG', 'SPACE', 'REMOVE_ROAD', 'REMOVE_FLAG', 'DEMOLISH', 'WORK', 'FIRST', 'TENURE', 'TERMS', 'TRADE', 'RAISE', 'TRACK', 'CROP', 'MAKE', 'WALL', 'BUY', 'QUIT', 'SUE', 'COUNSEL', 'DROP', 'GIFT', 'LEVY', 'STAND_DOWN', 'POST', 'POSTURE',
  'SHUT', 'RAID', 'CHASE', 'RELIEVE', 'RECALL', 'ARBITRATE', 'OFFER', 'TAKE', 'REFUSE', 'WITHDRAW', 'BREAK',
];
/** Always refused in a match, with the reason. */
export const NEVER: readonly GameAction[] = [
  { type: 'MARRY', house: 1 }, { type: 'LEASE', manor: 3 }, { type: 'SETTLE', house: 2 }, { type: 'RETAIN', men: 2 }, { type: 'CONTINUE' }, { type: 'TURN', policy: 'plant' }, { type: 'CHOOSE', choice: 'open' }, { type: 'CODA' },
];

export function terms(v: GameState, d: Dice, house: number): Terms {
  const t = noTerms();
  const l = manorsOf(v).manors;
  const r = v.realm!;
  const give = d.of(2) ? t.gives : t.asks;
  const get = give === t.gives ? t.asks : t.gives;
  if (d.of(3)) give.silver = d.of(40) * 12;
  if (!d.of(2)) { const g = d.one(['timber', 'boards', 'bread', 'oats', 'peat', 'stone'] as const); get.goods = [[g, 1 + d.of(6)]]; }
  const theirs = l.filter(x => r.owner[x.id] === house && x.seat < 0 && borders(manorsOf(v), v.holds!, x.id));
  const mine = l.filter(x => r.owner[x.id] === 0 && x.seat < 0 && borders(manorsOf(v), r.houses[house - 1].dale.holds!, x.id));
  const land = d.of(5);
  if (land === 0 && theirs.length) t.asks.manor = d.one(theirs).id;
  if (land === 1 && mine.length) t.gives.manor = d.one(mine).id;
  if (land === 2 && theirs.length) { t.asks.lease = d.one(theirs).id; t.asks.rent = d.of(20) * 12; }
  if (land === 3 && mine.length) { t.gives.lease = d.one(mine).id; t.gives.rent = d.of(20) * 12; }
  if (!d.of(3)) t.truce = 1 + d.of(5);
  if (!d.of(8)) t.wed = true;
  return t;
}

/** One of a kind, chosen by the dice; or null when there is nothing to be tried. */
export function tried(v: GameState, kind: GameAction['type'], d: Dice): GameAction | null {
  // Now and then something that is not there.
  const lost = d.of(8) === 0;
  const b = (f: (x: Building) => boolean = () => true) => { if (lost) return 999999; const l = v.buildings.filter(f); return l.length ? d.one(l).id : 1; };
  const l = manorsOf(v);
  const near = () => { const x = l.manors.filter(m => v.realm!.owner[m.id] !== 0 && borders(l, v.holds!, m.id)); return x.length ? d.one(x).id : 0; };
  const house = 1 + d.of(3);
  const node = () => d.one(l.manors[d.one(v.holds!)].nodes);
  switch (kind) {
    case 'PLACE': { const k = d.one([...BUILDABLE, ...WAR_BUILDINGS] as Kind[]); return { type: kind, kind: k, node: d.of(4) ? spotFor(v, k, 40) : node() }; }
    case 'ROAD': { const net = network(v).to(v.buildings[0].flag); const f = v.flags.find(x => !net.has(x.id)) ?? d.one(v.flags); const path = wayToHall(v, f.id); return { type: kind, path: path ?? [f.node, f.node + 1, f.node + 2] }; }
    case 'FLAG': { const m = landOf(v); const o = occupied(v); const free = v.roads.flatMap(r => r.path).filter(n => flagProblem(m, o, n) === null); return { type: kind, node: lost || !free.length ? -1 : d.one(free) }; }
    case 'SPACE': case 'TRACK': case 'REMOVE_ROAD': return { type: kind, road: lost ? 999999 : v.roads.length ? d.one(kind === 'SPACE' ? v.roads.filter(r => r.path.length > 4).concat(v.roads.slice(0, 1)) : v.roads).id : 1 };
    case 'REMOVE_FLAG': { const l = v.flags.filter(f => v.roads.filter(r => r.a === f.id || r.b === f.id).length === 2 && !v.buildings.some(x => x.flag === f.id)); return { type: kind, flag: d.one(lost || !l.length ? v.flags : l).id }; }
    case 'DEMOLISH': return { type: kind, id: b(x => x.kind !== 'cottage' && x.kind !== 'hall') };
    case 'WORK': return { type: kind, id: b(x => x.kind !== 'cottage'), on: !!d.of(3) };
    case 'FIRST': return { type: kind, id: b(), first: !!d.of(2) };
    case 'TENURE': return { type: kind, id: b(x => x.kind === 'cottage'), tenure: d.one(TENURE_IDS) };
    case 'TERMS': return { type: kind, wage: d.one(Object.keys(WAGES)) as Wage, rent: d.one(Object.keys(RENTS)) as Rent };
    case 'TRADE': return { type: kind, good: d.one(GOODS), sell: d.of(40) - 1, buy: d.of(4) ? 0 : d.of(20) };
    case 'RAISE': return { type: kind, id: b() };
    case 'CROP': return { type: kind, id: b(x => x.kind === 'farm'), crop: d.of(2) ? 'oats' : 'barley' };
    case 'MAKE': return { type: kind, id: b(x => x.kind === 'smithy'), make: d.of(2) ? 'tools' : 'arms' };
    case 'WALL': case 'BUY': case 'SUE': return { type: kind, manor: near() };
    case 'QUIT': return { type: kind, manor: v.realm!.leases[0]?.manor ?? 0 };
    case 'COUNSEL': return { type: kind, manor: v.realm!.suits.length ? d.one(v.realm!.suits).manor : 0, on: !!d.of(2) };
    case 'DROP': return { type: kind, manor: v.realm!.suits.length ? d.one(v.realm!.suits).manor : 0 };
    case 'GIFT': return { type: kind, house: d.of(3) ? -1 : house, good: null, n: 480 };
    case 'LEVY': { const m = mostMen(v); const men = { bill: Math.min(m.bill, d.of(5)), bow: 0, horse: 0 }; if (!men.bill) men.bow = Math.min(m.bow, 1 + d.of(3)); return { type: kind, men, manors: d.of(3) ? null : [d.one(v.holds!)] }; }
    case 'STAND_DOWN': return { type: kind };
    case 'POST': return { type: kind, node: d.of(3) ? node() : -1 };
    case 'POSTURE': return { type: kind, posture: d.one(['hide', 'stand', 'none'] as const) };
    case 'SHUT': return { type: kind, shut: !!d.of(2) };
    case 'RAID': { const x = raidTargets(v, house); return { type: kind, house, target: x.length ? d.one(x).id : 1, men: { ...v.guard!.men }, aim: d.one(['lift', 'burn', 'siege'] as const) }; }
    case 'CHASE': return { type: kind, band: v.war!.bands.find(x => x.against === 0)?.id ?? 1, men: { ...v.guard!.men } };
    case 'RELIEVE': return { type: kind, siege: 0, men: { ...v.guard!.men } };
    case 'RECALL': return { type: kind, band: v.war!.bands.find(x => x.side === 0)?.id ?? 1 };
    case 'ARBITRATE': case 'BREAK': return { type: kind, house };
    case 'OFFER': return { type: kind, house, terms: terms(v, d, house) };
    case 'TAKE': case 'REFUSE': return { type: kind, bargain: offersTo(v)[0]?.id ?? 1 };
    case 'WITHDRAW': return { type: kind, bargain: offersFrom(v)[0]?.id ?? 1 };
    default: return null;
  }
}
/** What somebody at the table might send next: mostly building and trade, sometimes land, war or a bargain. */
export function next(v: GameState, d: Dice): GameAction | null {
  const net = network(v).to(v.buildings[0].flag);
  if (v.buildings.some(b => !net.has(b.flag)) && d.of(3)) return tried(v, 'ROAD', d);
  if (offersTo(v).length && d.of(2)) return tried(v, d.of(3) ? 'TAKE' : 'REFUSE', d);
  return tried(v, d.of(3) ? d.one(KINDS) : d.one(['PLACE', 'TRADE', 'RAISE', 'WALL', 'BUY', 'OFFER', 'TENURE', 'LEVY', 'RAID'] as const), d);
}
/** Things that are not orders, from a browser that means harm. */
export const JUNK: readonly unknown[] = [
  null, undefined, 7, 'LEAVE_TABLE', [], {}, { type: null }, { type: 'NOPE' }, { type: '__proto__' }, { type: 'ADVANCE', ticks: 500 }, { type: 'PLACE' }, { type: 'PLACE', kind: '__proto__', node: 5 }, { type: 'PLACE', kind: 'constructor', node: 5 }, { type: 'PLACE', kind: 'mill', node: 1.5 },
  { type: 'PLACE', kind: 'mill', node: NaN }, { type: 'ROAD', path: 'abc' }, { type: 'ROAD', path: [1, 2, null] }, { type: 'ROAD', path: { length: 3 } }, { type: 'ROAD', path: new Array(5000).fill(1) }, { type: 'TRADE', good: 'gold', sell: 1, buy: 1 }, { type: 'TRADE', good: 'bread', sell: 1e99, buy: 1 },
  { type: 'LEVY', men: null, manors: null }, { type: 'LEVY', men: { bill: -5, bow: 0, horse: 0 }, manors: null }, { type: 'LEVY', men: { bill: 1, bow: 0, horse: 0 }, manors: 'all' }, { type: 'RAID', house: 0, target: 1, men: noMen(), aim: 'lift' }, { type: 'RAID', house: 9, target: 1, men: { bill: 5, bow: 0, horse: 0 }, aim: 'lift' },
  { type: 'GIFT', house: 1, good: null, n: -480 }, { type: 'GIFT', house: -1, good: null, n: -480 }, { type: 'OFFER', house: 0, terms: noTerms() }, { type: 'OFFER', house: 1, terms: null }, { type: 'OFFER', house: 1, terms: { ...noTerms(), gives: { ...noTerms().gives, silver: -500 } } },
  { type: 'OFFER', house: 1, terms: { ...noTerms(), asks: { ...noTerms().asks, goods: [['bread', -3]] } } }, { type: 'OFFER', house: 1, terms: { ...noTerms(), asks: { ...noTerms().asks, goods: [['bread', 1], ['bread', 1]] } } }, { type: 'OFFER', house: 1, terms: { ...noTerms(), truce: 1e6 } },
  { type: 'OFFER', house: 1, terms: { gives: noTerms().gives, asks: noTerms().asks, truce: 0, wed: 'yes' } }, { type: 'TAKE', bargain: '1' }, { type: 'BREAK', house: '1' }, { type: 'MUSTER', send: null }, { type: 'FIELD', order: { do: 'leave' } }, { type: 'SCHOOL', person: 1, school: 'law' }, { type: 'ANSWER', ask: 'x', choice: 'y' },
];
