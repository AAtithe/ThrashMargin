/**
 * Rivals (dalegarth-design.md, D11): four houses alike, each a person or the computer, and a match for land. Here are how a match is begun, its clock, who
 * is ahead, and how it ends. Everything that is true of any four houses on one valley is where it always was; what is otherwise is in the files beside this.
 */
import { homesIn, landOf } from './growth';
import { FREEHOLD, WASTE, manorsOf, type Land } from './land';
import { NEWEST } from './makers';
import { keepBook } from './review';
import { snapshot } from './account';
import { money } from './money';
import { layRoad, place, setFlag, spots } from './orders';
import { COURT, MATCH_HOUSES, The, dales, draftRealm, manorOf, passTo, the } from './realm';
import { spotFor, wayToHall } from './suggest';
import { GOODS, SEASON, YEAR, seasonOf, yearOf } from './rules';
import { seedFromString } from './rng';
import { settleDale, type NewGameOptions } from './state';
import { draft, run, settle } from './tick';
import { abroad, callOff, warTurn } from './warfare';
import { WAR_LOOK, copyWar, newWar } from './warrules';
import { MATCH_START, people, sayTo } from './rivalsseat';
import { bare } from './rivalsswap';
import { draftRivals, gainedBy, proclaim } from './rivalswar';
import { allLeases } from './rivalsbargain';
import { matchHears, matchMichaelmas } from './rivalsland';
import { takeTurn } from './rivalsmind';
import type { MatchEnd, MatchYears, RivalSeat } from './rivalstypes';
import type { GameAction, GameState, Kind, Setup } from './types';

export const MATCH_YEARS: readonly Exclude<MatchYears, 0>[] = [8, 14, 20];
/** The seats' lands are within so many in a hundred of each other. */
export const ALIKE = 5;

// ---------------------------------------------------------------------------------------------
// The beginning.

/**
 * Who holds what at the start. A seat's own land is its hall's manor and two beside it, chosen so that all four are worth the same, or as nearly as the
 * ground allows: the ground itself is the maker's, and is not touched. Null when it cannot be done to within ALIKE.
 */
export function dealLand(l: Land): number[] | null {
  const home = [0, 1, 2, 3].map(k => l.manors.find(x => x.seat === k)!);
  // The broad manors of the valley floor belong to nobody at the start. They are what the match is about.
  const free = (id: number, k: number) => l.manors[id].seat < 0 && (l.manors[id].first === k || (l.manors[id].first < 0 && l.manors[id].worth < 700));
  const pairs = home.map((x, k) => {
    const near = x.beside.filter(id => free(id, k));
    return near.flatMap((a, i) => near.slice(i + 1).map(b => ({ ids: [a, b], worth: x.worth + l.manors[a].worth + l.manors[b].worth, own: Number(l.manors[a].first === k) + Number(l.manors[b].first === k) })));
  });
  let best: { spread: number; own: number; owner: number[] } | null = null;
  for (const target of [...new Set(pairs.flat().map(p => p.worth))].sort((a, b) => a - b)) {
    const owner = l.manors.map(x => (x.seat >= 0 ? x.seat : x.first >= 0 ? (x.worth >= 400 ? FREEHOLD : WASTE) : x.first));
    const got: number[] = [];
    let own = 0;
    pairs.forEach((all, k) => {
      const x = all.filter(p => p.ids.every(id => owner[id] < 0)).sort((p, q) => Math.abs(p.worth - target) - Math.abs(q.worth - target) || q.own - p.own || p.ids[0] - q.ids[0])[0];
      if (!x) return;
      for (const id of x.ids) owner[id] = k;
      got.push(x.worth);
      own += x.own;
    });
    if (got.length < 4) continue;
    const spread = Math.max(...got) * 1000 - Math.min(...got) * (1000 + ALIKE * 10);
    if (spread <= 0 && (!best || own > best.own || (own === best.own && spread < best.spread))) best = { spread, own, owner };
  }
  return best?.owner ?? null;
}

/** Everything a township has at its beginning, set down by the orders' own changes and finished at once, as the first hamlet is (state.ts). */
function raiseTownship(s: GameState): void {
  const m = landOf(s);
  const join = (flag: number) => {
    const path = wayToHall(s, flag);
    if (!path) return;
    const r = layRoad(s, m, path);
    for (const n of spots(s, m, r)) setFlag(s, m, n);
  };
  const stand = (kind: Kind) => {
    const node = spotFor(s, kind, 60);
    if (node < 0) return null;
    const b = place(s, m, kind, node);
    b.up = true;
    join(b.flag);
    return b;
  };
  for (const kind of MATCH_START.also) stand(kind);
  for (let k = homesIn(s); k < MATCH_START.homes; k++) { const b = stand('cottage'); if (b) settle(s, b, k % 2 ? 3 : 2); }
  const hall = s.buildings[0];
  for (const g of GOODS) { hall.stock[g] = MATCH_START.stock[g] ?? 0; s.book[g].open = hall.stock[g]; }
  s.tier = 1;
  s.orders = 0;
  s.since = snapshot(s);
}

/** A match. The seed's own ground, or the first after it where four houses can be given land alike. */
export function foundMatch(id: string, name: string, o: NewGameOptions & { setup: Setup }): GameState {
  const setup: Setup = { ...o.setup, maker: o.maker ?? NEWEST };
  const asked = (o.seed ?? '').trim().slice(0, 56) || id.slice(0, 56);
  let seed = asked;
  let owner: number[] | null = null;
  for (let i = 1; ; i++) {
    owner = dealLand(manorsOf({ seed, setup }));
    if (owner || i > 60) break;
    seed = `${asked}~${i}`;
  }
  const l = manorsOf({ seed, setup });
  const holders = owner ?? l.manors.map(x => x.first);
  const alone = { ...setup, neighbours: 0 as const };
  const folk = o.people ?? [''];
  const played = (i: number) => i < folk.length;
  const house = (i: number): GameState => {
    const d = settleDale({ id: i ? `${id}/${MATCH_HOUSES[i].key}` : id, name: i ? MATCH_HOUSES[i].seat : name, createdAt: o.createdAt, seed, setup: alone }, i, holders.flatMap((x, m) => (x === i ? [m] : [])));
    raiseTownship(d);
    d.news = [];
    if (played(i)) {
      d.news = [
        { tick: 0, text: `Four houses, all alike: a township and three manors to each. Yours is ${MATCH_HOUSES[i].name} of ${MATCH_HOUSES[i].seat}.`, tone: 'plain' },
        { tick: 0, text: `Whoever holds the most land at Michaelmas ${yearOf(endsAt(setup.rivals!))} has won.`, tone: 'plain' },
        { tick: 0, text: `The strongbox holds ${money(d.silver)}.`, tone: 'plain' },
      ];
      keepBook(d, true);
    }
    return d;
  };
  const all = [0, 1, 2, 3].map(house);
  const s: GameState = { ...all[0], setup };
  const none = () => ({ walled: 0, bought: 0, leased: 0, married: 0, won: 0, taken: 0 });
  s.realm = {
    owner: holders.slice(), sale: [], leases: [], suits: [], walling: [], standing: 40, courted: 0, gained: none(),
    houses: [1, 2, 3].map(i => ({ key: MATCH_HOUSES[i].key, favour: 50, deeds: [], courted: 0, wed: 0, failed: false, memo: {}, dale: all[i] })),
  };
  s.war = newWar(seedFromString(`${seed}/war`), 3);
  s.rivals = {
    seats: all.map((_, i): RivalSeat => ({ name: played(i) ? folk[i].slice(0, 40) : '', person: played(i), left: false, failed: false, memo: {}, own: i ? { standing: 40, courted: 0, gained: none(), reports: [] } : null })),
    table: !!o.people, next: 1, bargains: [], truces: [], weddings: [], feuds: [], leases: [], suits: [], told: [], half: null, over: null, post: [],
  };
  return s;
}

const whole = (n: unknown): boolean => typeof n === 'number' && Number.isSafeInteger(n);
const house = (n: unknown): boolean => whole(n) && (n as number) >= 0 && (n as number) < 4;
/** Whether the match in a save is one, and whole. A save damaged here would open, and then fall over. */
export function matchShape(s: GameState): boolean {
  const v = s.rivals!;
  if (!MATCH_YEARS.includes(s.setup.rivals as 8) || typeof v !== 'object' || !Array.isArray(v.seats) || v.seats.length !== 4 || !whole(v.next) || typeof v.table !== 'boolean') return false;
  if (![v.bargains, v.truces, v.weddings, v.feuds, v.leases, v.suits, v.told, v.post].every(Array.isArray)) return false;
  if (!v.seats.every((x, i) => x && typeof x.name === 'string' && typeof x.person === 'boolean' && typeof x.left === 'boolean' && typeof x.failed === 'boolean' && !!x.memo && typeof x.memo === 'object' && (i === s.seat ? x.own === null : !!x.own && whole(x.own.standing) && Array.isArray(x.own.reports) && !!x.own.gained))) return false;
  if (!v.bargains.every(b => b && house(b.from) && house(b.to) && whole(b.id) && whole(b.until) && !!b.gives && !!b.asks && Array.isArray(b.gives.goods) && Array.isArray(b.asks.goods))) return false;
  return [...v.truces, ...v.weddings].every(x => x && house(x.a) && house(x.b) && whole(x.until)) && v.feuds.every(f => f && house(f.of) && house(f.house) && !!f.done && !!f.had) && (v.half === null || house(v.half.house)) && (v.over === null || Array.isArray(v.over.shared));
}

/** Orders there are in a match. The chapters', the field's and the pestilence's are not among them. */
const NOT_HERE: readonly string[] = ['CONTINUE', 'TURN', 'CHOOSE', 'ANSWER', 'SCHOOL', 'MUSTER', 'MARCH', 'FIELD', 'FIGHT', 'HAND_OVER', 'LEAVE'];
export const matchOrder = (a: GameAction): boolean => !NOT_HERE.includes(a.type);

/** News that has been waiting goes to whoever it is for. `s` is new, and its lists with it. */
export function deliver(s: GameState): void {
  const v = s.rivals!;
  if (!v.post.length) return;
  s.realm = draftRealm(s.realm!);
  s.rivals = draftRivals(v);
  for (const x of v.post) {
    const h = s.realm.houses[x.to - 1];
    h.dale = { ...h.dale, news: [...h.dale.news, { tick: s.tick, text: x.text, tone: x.tone }].slice(-40) };
    if (x.node !== null) { const o = s.rivals.seats[x.to].own!; o.reports = [...o.reports, { tick: s.tick, node: x.node, text: x.text, tone: x.tone }].slice(-12); }
  }
  s.rivals.post = [];
}

// ---------------------------------------------------------------------------------------------
// Who is ahead.

/** The last Michaelmas of a match: that of the year it was begun in, and as many years on as it lasts. */
export const endsAt = (years: MatchYears): number => years * YEAR + 2 * SEASON;
/** Pence of land each house holds. Land on lease is the landlord's: a tenant has the use of it and no more. */
export function landOfEach(s: GameState): number[] {
  const l = manorsOf(s);
  const let_ = new Map(allLeases(s).map(x => [x.manor, x.of]));
  const out = [0, 0, 0, 0];
  s.realm!.owner.forEach((o, id) => { const i = let_.get(id) ?? o; if (i >= 0 && !s.rivals!.seats[i].failed) out[i] += l.manors[id].worth; });
  return out;
}
export const valleyWorth = (s: GameState): number => manorsOf(s).manors.reduce((n, x) => n + x.worth, 0);
const mayWin = (x: RivalSeat): boolean => !x.failed && !x.left;
/** One house's line in the standing. Yours is house 0, as everywhere. */
export interface Rank {
  house: number;
  /** The name of the house, and whoever plays it, or an empty string. */
  name: string;
  player: string;
  person: boolean;
  /** Still in it: neither gone nor left to the computer by whoever had it. */
  in: boolean;
  land: number;
  /** Of the whole valley, in a hundred. */
  share: number;
  manors: number;
  households: number;
  /** Shares its place with another as things stand. */
  level: boolean;
}
/** The standing, the first first: land, then households, then silver, which is not shown: nobody sees another's strongbox. */
export function ranking(s: GameState): Rank[] {
  const land = landOfEach(s);
  const all = valleyWorth(s);
  const d = dales(s);
  const v = s.rivals!;
  const rows = [0, 1, 2, 3].map(i => ({ i, land: land[i], homes: v.seats[i].failed ? 0 : homesIn(d[i]), silver: d[i].silver, in: mayWin(v.seats[i]) }));
  rows.sort((p, q) => Number(q.in) - Number(p.in) || q.land - p.land || q.homes - p.homes || q.silver - p.silver || p.i - q.i);
  const same = (p: (typeof rows)[number] | undefined, q: (typeof rows)[number]) => !!p && p.in === q.in && p.land === q.land && p.homes === q.homes && p.silver === q.silver;
  return rows.map((r, k) => ({
    house: r.i, name: MATCH_HOUSES[d[r.i].seat].name, player: v.seats[r.i].name, person: v.seats[r.i].person, in: r.in, land: r.land, share: Math.floor((r.land * 100) / all), manors: v.seats[r.i].failed ? 0 : d[r.i].holds!.length, households: r.homes,
    level: same(rows[k - 1], r) || same(rows[k + 1], r),
  }));
}
/** The house that is ahead, for as long as there is a match, once half of it is gone; or -1. The computer's houses give him nothing. */
export function leader(s: GameState): number {
  if (!s.rivals || s.tick * 2 < endsAt(s.setup.rivals!)) return -1;
  const [a, b] = ranking(s);
  return a.in && a.land > (b?.land ?? 0) ? a.house : -1;
}
/** What would decide it, in a sentence or two, said to house 0. */
export function whatDecides(s: GameState): string {
  const v = s.rivals!;
  const [a, b] = ranking(s);
  if (v.over) return howItEnded(s);
  const end = yearOf(endsAt(s.setup.rivals!));
  const by = a.level ? `${The(s, a.house)} and ${the(s, b.house)} are level in everything` : a.land > b.land ? `${The(s, a.house)} is ahead of ${the(s, b.house)} by ${money(a.land - b.land)} of land` : a.households > b.households ? `${The(s, a.house)} and ${the(s, b.house)} hold land of the same worth, and ${the(s, a.house)} has ${a.households - b.households} more ${a.households - b.households === 1 ? 'household' : 'households'}` : `${The(s, a.house)} and ${the(s, b.house)} are level for land and for households, and silver would decide it`;
  const half = v.half ? ` ${The(s, v.half.house)} has held more than half the valley since ${dayOf(v.half.since)}, and wins at ${dayOf(v.half.since + YEAR)} if nothing changes.` : '';
  return `${by}. The most land at Michaelmas ${end} wins it, or more than half the valley for a year.${half}`;
}
const dayOf = (tick: number): string => `${['spring', 'summer', 'autumn', 'winter'][seasonOf(tick)]} ${yearOf(tick)}`;
export function howItEnded(s: GameState): string {
  const e = s.rivals!.over!;
  const land = landOfEach(s);
  if (e.winner < 0) return e.shared.length ? `It is shared between ${e.shared.map(i => the(s, i)).join(' and ')}, who have land of the same worth, as many households and as much silver.` : 'Nobody has won it.';
  const w = The(s, e.winner);
  switch (e.why) {
    case 'time': return `Michaelmas ${yearOf(e.tick)}. ${w} has won, with land worth ${money(land[e.winner])}.`;
    case 'half': return `${w} has won, with more than half the valley for a whole year.`;
    case 'last': return `${w} has won. There is nobody else left.`;
    case 'table': return `${w} has won. Everybody else has left the table.`;
    case 'gone': return `The match is over. ${w} was ahead of those that were left.`;
  }
}

function finish(s: GameState, why: MatchEnd['why'], winner: number, shared: number[] = [winner]): void {
  s.realm = draftRealm(s.realm!);
  s.rivals = draftRivals(s.rivals!);
  s.rivals.over = { tick: s.tick, winner, shared: winner < 0 && shared[0] === -1 ? [] : shared, why };
  s.rivals.bargains = [];
  for (const p of people(s)) sayTo(s, p, why === 'time' ? `Michaelmas ${yearOf(s.tick)}. The match is over.` : 'The match is over.', winner === p ? 'good' : 'plain');
  const close = (d: GameState, i: number): GameState => (d.status === 'ended' && d.result === 'lost' ? d : { ...d, status: 'ended', result: s.rivals!.over!.shared.includes(i) ? 'thriving' : 'held' });
  s.realm.houses.forEach((h, k) => { h.dale = close(h.dale, k + 1); });
  Object.assign(s, close(s, 0));
}
/** Whether anybody has won, at a look. */
function decide(s: GameState): void {
  const v = s.rivals!;
  const land = landOfEach(s);
  const live = [0, 1, 2, 3].filter(i => !v.seats[i].failed);
  const rows = ranking(s).filter(r => r.in);
  const top = rows[0]?.house ?? -1;
  if (!v.seats.some(x => x.person && !x.failed)) return finish(s, 'gone', top);
  if (live.length === 1) return finish(s, 'last', mayWin(v.seats[live[0]]) ? live[0] : -1);
  if (v.table && v.seats.some(x => x.left) && v.seats.filter(x => x.person && !x.failed).length === 1) return finish(s, 'table', v.seats.findIndex(x => x.person && !x.failed));
  const most = land.findIndex((n, i) => n * 2 > valleyWorth(s) && mayWin(v.seats[i]));
  if (most < 0) v.half = null;
  else if (v.half?.house !== most) { v.half = { house: most, since: s.tick }; proclaim(s, [most], eye => `${The(s, most, eye)} holds more than half the valley. If that is still so in a year, the match is won.`, 'bad'); }
  else if (s.tick - v.half.since >= YEAR) return finish(s, 'half', most);
  if (s.tick < endsAt(s.setup.rivals!)) return;
  const [a] = rows;
  const level = rows.filter(r => r.land === a.land && r.households === a.households && dales(s)[r.house].silver === dales(s)[a.house].silver);
  finish(s, 'time', level.length > 1 ? -1 : a.house, level.map(r => r.house));
}

// ---------------------------------------------------------------------------------------------
// The clock.

/** One house's dale so many ticks on. A dale whose last household has gone keeps the time, and nothing else happens in it. */
function onward(d: GameState, ticks: number): GameState {
  if (d.status !== 'active') return { ...d, tick: d.tick + ticks };
  const n = run(d, ticks);
  return n.tick === d.tick + ticks ? n : { ...n, tick: d.tick + ticks };
}
/** The whole valley `ticks` later, or as far as the end of the match. Every house runs alone between looks, and yours by the same rule as the rest. */
export function advanceMatch(before: GameState, ticks: number): GameState {
  let s = before;
  for (let left = ticks; left > 0 && !s.rivals!.over; ) {
    const every = abroad(s) ? WAR_LOOK : COURT;
    const n = Math.min(left, every - (s.tick % every));
    left -= n;
    const mine = onward(bare(s), n);
    s = { ...(mine.status === 'active' ? mine : draft(mine)), setup: s.setup, realm: { ...s.realm!, houses: s.realm!.houses.map(h => ({ ...h, dale: onward(h.dale, n) })) }, war: s.war, rivals: s.rivals };
    if (s.tick % COURT === 0) s = court(s);
    if (s.tick % WAR_LOOK === 0 && !s.rivals!.over) warTurn(s);
    deliver(s);
  }
  return s;
}

/** A look round the valley. Each house in turn is first, so that no seat is always served before another. */
function court(from: GameState): GameState {
  let s = from;
  s.realm = draftRealm(s.realm!);
  s.rivals = draftRivals(s.rivals!);
  s.war = copyWar(s.war!);
  for (const i of [0, 1, 2, 3]) if (dales(s)[i].status !== 'active' && !s.rivals.seats[i].failed) gone(s, i);
  const first = Math.floor(s.tick / COURT) % 4;
  for (let k = 0; k < 4; k++) { const i = (first + k) % 4; if (!s.rivals!.seats[i].person && !s.rivals!.seats[i].failed) s = takeTurn(s, i); }
  s.realm = draftRealm(s.realm!);
  s.rivals = draftRivals(s.rivals!);
  s.war = copyWar(s.war!);
  const r = s.realm;
  for (const w of r.walling.filter(x => x.until <= s.tick)) {
    gainedBy(s, w.by, 'walled');
    sayTo(s, w.by, `The walls round ${manorOf(s, w.manor)!.name} are closed. It is yours.`, 'good');
    passTo(s, w.manor, w.by);
  }
  r.walling = r.walling.filter(x => x.until > s.tick);
  for (const b of s.rivals.bargains.filter(x => x.until <= s.tick)) sayTo(s, b.from, `Your offer to ${the(s, b.to, b.from)} has lapsed.`);
  s.rivals.bargains = s.rivals.bargains.filter(x => x.until > s.tick);
  if (s.tick % SEASON === 0) { matchHears(s); if (seasonOf(s.tick) === 2) matchMichaelmas(s); }
  decide(s);
  return s;
}

/** The last of a house's people have gone. What it was party to is at an end, and its land is for sale. */
function gone(s: GameState, i: number): void {
  const v = s.rivals!;
  const r = s.realm!;
  v.seats[i].failed = true;
  if (i) r.houses[i - 1].failed = true;
  const touches = (x: { by: number; against: number }) => x.by === i || x.against === i;
  r.suits = r.suits.filter(x => !touches(x));
  v.suits = v.suits.filter(x => !touches(x));
  r.walling = r.walling.filter(x => x.by !== i);
  v.bargains = v.bargains.filter(x => x.from !== i && x.to !== i);
  v.truces = v.truces.filter(x => x.a !== i && x.b !== i);
  v.weddings = v.weddings.filter(x => x.a !== i && x.b !== i);
  for (const x of allLeases(s).filter(q => (q.to ?? 0) === i)) { r.leases = r.leases.filter(q => q !== x); v.leases = v.leases.filter(q => q !== x); passTo(s, x.manor, x.of); }
  for (const x of allLeases(s).filter(q => q.of === i)) { r.leases = r.leases.filter(q => q !== x); v.leases = v.leases.filter(q => q !== x); }
  for (const k of [0, 1, 2, 3]) if (k !== i) callOff(s, i, k);
  proclaim(s, [i], eye => `${The(s, i, eye)} is no more: the last of its people have gone. Its land can be bought of the estate.`, 'bad');
}

/** Whoever has a house gets up from the table for good (online.ts, LEAVE_TABLE). The computer has the house from that moment, and it cannot win. */
export function standUp(from: GameState, i: number): GameState {
  const s: GameState = { ...from, realm: draftRealm(from.realm!), rivals: draftRivals(from.rivals!), war: copyWar(from.war!), news: from.news.slice() };
  const v = s.rivals!;
  const x = v.seats[i];
  Object.assign(x, { person: false, left: true, memo: {} });
  const quiet = (d: GameState): GameState => { const { year: _, ...rest } = d; return { ...rest, news: [], accounts: d.accounts.slice(-1) }; };
  if (i) { const h = s.realm!.houses[i - 1]; h.dale = quiet(h.dale); } else { delete s.year; s.news = []; s.accounts = s.accounts.slice(-1); }
  proclaim(s, [i], eye => `${x.name || The(s, i, eye)} has left the table. The computer has ${MATCH_HOUSES[dales(s)[i].seat].name} from today, and it cannot win.`);
  if (v.half?.house === i) v.half = null;
  decide(s);
  deliver(s);
  return s;
}
