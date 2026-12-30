/**
 * What lies between any two of four houses alike: wrongs, truces, Percy's word, and where trouble comes from. The bands, fights and sieges themselves
 * are those of every valley (warfare.ts). In Rivals there is no favour: what a house has done is in the feud between the two, in Percy's opinion of it,
 * and told to everybody.
 */
import { manorsOf } from './land';
import { pay } from './manor';
import { money } from './money';
import { The, houseName, the } from './realm';
import { people, played, sayTo } from './rivalsseat';
import { pairOff, pledged } from './rivalsswap';
import type { Pledge, Rivals } from './rivalstypes';
import { SEASON, YEAR, seasonOf, yearOf } from './rules';
import { callOff, die, passBySword, type Turn } from './warfare';
import { WRONG, none, owedTo, riders, type Wrong } from './warpeace';
import { HEAT, STANDING, STRONG, TROUBLE, WAR_TIER, YIELDED } from './warrules';
import type { Feud, GameState, Side, Way } from './types';

const clamp = (n: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, n));
/** Nobody strikes a blow for the first two years. */
export const MATCH_WAR_FROM = 2 * YEAR;
/** What it costs with Percy to break a truce in front of everybody. */
export const BREAK_COSTS = 20;
/** The peace Percy sets between two houses. */
export const PERCY_PEACE = 3 * YEAR;
/** At each look for trouble, riders come down on a house once in so many: on any of the four alike. */
export const RIDERS_ONE_IN = 48;
/** What Percy takes off, or puts on, for a point between the standing of the two. */
export const PERCY_LEAN = 6;

/** Said where peace is offered for years in which there is nobody to keep it from: or null, once there is. */
export const nobodyRides = (s: GameState): string | null => (s.tick < MATCH_WAR_FROM ? `Nobody may ride before Lady Day ${yearOf(MATCH_WAR_FROM)}, truce or none.` : null);

/** So that whatever is written to is new: the same as draftRealm for the realm. */
export const draftRivals = (v: Rivals): Rivals => ({
  ...v, seats: v.seats.map(x => ({ ...x, memo: { ...x.memo }, own: x.own && { ...x.own, gained: { ...x.own.gained }, reports: x.own.reports.slice() } })), bargains: v.bargains.slice(), truces: v.truces.slice(), weddings: v.weddings.slice(),
  feuds: v.feuds.map(f => ({ ...f, done: { ...f.done }, had: { ...f.had } })), leases: v.leases.map(x => ({ ...x })), suits: v.suits.map(x => ({ ...x })), told: v.told.slice(), heard: v.heard.slice(), ...(v.bought ? { bought: v.bought.slice() } : {}), half: v.half && { ...v.half }, post: v.post.slice(),
});

export const standingWith = (s: GameState, i: number): number => (i === 0 ? s.realm!.standing : s.rivals!.seats[i].own!.standing);
export function raiseStanding(s: GameState, i: number, by: number): void {
  if (i === 0) s.realm!.standing = clamp(s.realm!.standing + by); else { const o = s.rivals!.seats[i].own!; o.standing = clamp(o.standing + by); }
}
export function gainedBy(s: GameState, i: Side, way: Way): void {
  if (i === 0) s.realm!.gained[way]++; else if (i > 0) s.rivals!.seats[i].own!.gained[way]++;
}
/** For everybody to hear, in the names each of them would use, and kept for the last twenty. `as` is given a house to speak to, or -1 for nobody in particular. */
export function proclaim(s: GameState, who: number[], as: (eye: number) => string, tone: 'good' | 'bad' | 'plain' = 'plain', but: readonly number[] = []): void {
  const v = s.rivals!;
  v.told.push({ tick: s.tick, text: as(-1), who });
  if (v.told.length > 20) v.told.shift();
  for (const p of people(s)) if (!but.includes(p)) sayTo(s, p, as(p), tone);
}

const pledge = (l: readonly Pledge[], a: number, b: number) => l.find(x => (x.a === a && x.b === b) || (x.a === b && x.b === a));
/** The tick a truce between two houses runs out, or 0 when there is none. */
export const truceOf = (s: GameState, a: number, b: number): number => { const x = s.rivals && pledge(s.rivals.truces, a, b); return x && x.until > s.tick ? x.until : 0; };
/** The tick kinship by marriage no longer binds two houses, or 0. */
export const kinOf = (s: GameState, a: number, b: number): number => { const x = s.rivals && pledge(s.rivals.weddings, a, b); return x && x.until > s.tick ? x.until : 0; };
export const feudOf = (s: GameState, a: number, b: number): Feud | undefined => {
  const [p, q] = a < b ? [a, b] : [b, a];
  return p === 0 ? s.war!.feuds.find(f => f.house === q) : s.rivals!.feuds.find(f => f.of === p && f.house === q);
};
export function pledgeWord(s: GameState, what: 'truces' | 'weddings', a: number, b: number, until: number): void {
  const v = s.rivals!;
  v[what] = pledged([...v[what].filter(x => !((x.a === a && x.b === b) || (x.a === b && x.b === a))), { a, b, from: s.tick, until }]);
}
/** Whatever was between two houses is over: nothing is owed, and whoever is on the road turns back. */
export function makePeace(s: GameState, a: number, b: number): void {
  const f = feudOf(s, a, b);
  if (f) { s.war!.feuds = s.war!.feuds.filter(x => x !== f); s.rivals!.feuds = s.rivals!.feuds.filter(x => x !== f); }
  callOff(s, b, a);
}

/** Why a band cannot be sent against a house, over and above what refuses it in any valley. */
export function strikeRefusal(s: GameState, house: number): string | null {
  if (s.tick < MATCH_WAR_FROM) return `Nobody rides out against a neighbour before Lady Day ${yearOf(MATCH_WAR_FROM)}.`;
  if (kinOf(s, 0, house)) return `They are your kin by marriage until ${yearOf(kinOf(s, 0, house))}.`;
  return truceOf(s, 0, house) ? `There is a truce between you until ${yearOf(truceOf(s, 0, house))}. It would have to be broken first, in front of everybody.` : null;
}

export function wrongDone(t: Turn, by: Side, to: Side, what: Wrong, n: number, place: string, driven: number, more: boolean): void {
  if (by < 0 || to < 0 || by === to) return;
  const { s, w } = t;
  const v = s.rivals!;
  let f = feudOf(s, by, to);
  if (!f) {
    const [of, house] = by < to ? [by, to] : [to, by];
    const says = by < to ? WRONG[what].you(place) : WRONG[what].they(place);
    f = { ...(of ? { of } : {}), house, cause: `${says} in ${yearOf(s.tick)}`, since: s.tick, heat: 0, done: none(), had: none(), truce: 0, judged: 0 };
    if (of) v.feuds = pairOff([...v.feuds, f]); else w.feuds = pairOff([...w.feuds, f]);
    f = feudOf(s, by, to)!;
    proclaim(s, [by, to], eye => (eye === by || eye === to ? `There is a feud between you and ${the(s, eye === by ? to : by, eye)}.` : `There is a feud between ${houseName(s, by, eye)} and ${houseName(s, to, eye)}.`), 'bad');
  }
  const tally = (f.of ?? 0) === by ? f.done : f.had;
  if (what === 'dead') tally.dead += n;
  if (what === 'burn') { tally.burnt += n; tally.lifted += driven; }
  if (what === 'lift') tally.lifted += n;
  if (more) return;
  f.heat = clamp(f.heat + HEAT[what] * (what === 'dead' ? Math.min(n, 4) : 1));
  raiseStanding(s, by, STANDING[what] * (what === 'dead' ? Math.min(n, 5) : 1));
}
/** A tower has yielded: they have had what they came for, and there is peace for a while whether it was sworn or not. */
export function yielded(s: GameState, a: Side, b: Side): void {
  if (a < 0 || b < 0) return;
  const f = feudOf(s, a, b);
  if (f) f.heat = Math.max(0, f.heat - 20);
  pledgeWord(s, 'truces', a, b, s.tick + YIELDED);
}

/** ARBITRATE in Rivals: there is to be peace until he has spoken. */
export function broughtToPercy(s: GameState, f: Feud): void {
  const other = f.house;
  sayTo(s, other, `${The(s, 0, other)} has put the feud between you to Percy. He will give his word at the next quarter day but one, and there is to be peace until then.`);
}
/** What the first of a feud's two houses owes the second by Percy's word, in pence, or is owed when it is below nought. He leans toward whoever stands better with him. */
export const matchAward = (s: GameState, f: Feud): number => owedTo(f) - (standingWith(s, f.of ?? 0) - standingWith(s, f.house)) * PERCY_LEAN;
function judged(t: Turn, f: Feud): void {
  const { s, w } = t;
  const [a, b] = [f.of ?? 0, f.house];
  const award = matchAward(s, f);
  const [from, to] = award > 0 ? [a, b] : [b, a];
  const paid = Math.min(Math.abs(award), t.peek(from).silver);
  pay(t.dale(from), 'war', paid);
  pay(t.dale(to), 'received', paid);
  if (paid < Math.abs(award)) raiseStanding(s, from, -5);
  makePeace(s, a, b);
  pledgeWord(s, 'truces', a, b, s.tick + PERCY_PEACE);
  proclaim(s, [a, b], eye => `Percy has given his word between ${houseName(s, a, eye)} and ${houseName(s, b, eye)}: ${paid ? `${the(s, from, eye)} pays ${money(paid)}` : 'neither owes the other'}. There is to be peace until ${yearOf(s.tick + PERCY_PEACE)}.`);
  for (const x of w.taken.filter(q => (q.by === a && q.from === b) || (q.from === a && q.by === b))) givenBack(t, x, 60);
}
/** Percy orders a manor taken by the sword given back, or lets it lie: likelier against whoever he likes less. */
function givenBack(t: Turn, x: { manor: number; by: Side; from: Side; at: number }, base: number): void {
  const { s, w } = t;
  const drop = () => { w.taken = w.taken.filter(q => q !== x); };
  if (s.realm!.owner[x.manor] !== x.by || s.rivals!.seats[x.from].failed) return drop();
  if (die(w, 100) >= clamp(base + Math.floor((standingWith(s, x.from) - standingWith(s, x.by)) / 2), 5, 95)) return;
  drop();
  passBySword(t, x.manor, x.from, x.by);
  const name = manorsOf(s).manors[x.manor].name;
  proclaim(s, [x.by, x.from], eye => `Percy will not have land taken by the sword. ${name} goes back from ${houseName(s, x.by, eye)} to ${houseName(s, x.from, eye)}.`);
  raiseStanding(s, x.by, 5);
}

/** The court's look at war in Rivals. */
export function rivalsPeace(t: Turn): void {
  const { s, w } = t;
  const v = s.rivals!;
  if (s.tick % SEASON === 0) {
    const season = seasonOf(s.tick);
    for (const f of [...w.feuds, ...v.feuds]) {
      f.heat = Math.max(0, f.heat - 1 - (season % 2));
      if (f.judged && f.judged <= s.tick) judged(t, f);
    }
    for (const x of w.taken.slice()) { if (s.tick - x.at > YEAR) w.taken = w.taken.filter(q => q !== x); else if (s.tick > x.at) givenBack(t, x, 12); }
  }
  if (s.tick >= MATCH_WAR_FROM && s.tick % TROUBLE === 150) for (let k = 0; k < 4; k++) {
    // Each house is as likely as another, whoever is first at the table.
    const i = (k + s.tick / 50) % 4;
    if (die(w, RIDERS_ONE_IN) || v.seats[i].failed || t.peek(i).tier < WAR_TIER || w.bands.some(b => b.against === i)) continue;
    riders(t, i, STRONG.fair);
  }
  for (const what of ['truces', 'weddings'] as const) for (const x of v[what].filter(q => q.until <= s.tick)) {
    v[what] = v[what].filter(q => q !== x);
    for (const [me, other] of [[x.a, x.b], [x.b, x.a]]) if (played(s, me)) sayTo(s, me, what === 'truces' ? `The truce with ${the(s, other, me)} has run its time.` : `It is ten years since the wedding, and ${the(s, other, me)} no longer owes you a kinsman’s peace.`);
  }
  const live = (f: Feud) => {
    const [a, b] = [f.of ?? 0, f.house];
    if (!v.seats[a].failed && !v.seats[b].failed && (f.heat > 0 || f.judged > 0)) return true;
    for (const [me, other] of [[a, b], [b, a]]) if (!v.seats[other].failed) sayTo(s, me, `The feud with ${the(s, other, me)} has burnt itself out. Nobody speaks of it now.`, 'good');
    return false;
  };
  w.feuds = w.feuds.filter(live);
  v.feuds = v.feuds.filter(live);
}
