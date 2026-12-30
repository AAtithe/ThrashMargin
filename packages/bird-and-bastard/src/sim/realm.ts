/**
 * Four houses on one valley (dalegarth-design.md §8 and §11). Each neighbour is a whole dale of its own (House.dale),
 * run by the same clock and rules as yours and by a planner with a person's orders. No two houses hold the same land,
 * so between one look round and the next each runs alone; everything that passes between them happens here, at the
 * looks (COURT) and on your orders. Goods and silver that change hands leave one book and enter another.
 */
import { homesIn } from './growth';
import { FREEHOLD, WASTE, manorsOf, type Land, type Manor } from './land';
import { inStore, isStore } from './logistics';
import { pay } from './manor';
import { money } from './money';
import { takeUp } from './orders';
import { growTurn } from './plan';
import { sayTo } from './rivalsseat';
import { roll } from './rng';
import { GOODS, GOOD_NAME, PRICE, SEASON, YEAR, noStock, seasonOf, yearOf } from './rules';
import { settleDale } from './state';
import { askedOnce, chapterCourt, landMoves, landOpen, landSoon, lawSits, promised, promisedPrice } from './chapters';
import { LORDS, courts, lordName, wordInCourt } from './lords';
import { WAR_FROM, WAR_LOOK, newWar } from './warrules';
import { abroad, afield, callOff, landPasses, warTurn } from './warfare';
import { wing } from './wings';
import { seedFromString } from './rng';
import { MARRIES, headGives, joinHouses, matchOf, nextMatch } from './family';
import { draft, foodInStore, run, tell, waits } from './tick';
import type { GameAction, GameState, Good, House, HouseKey, Lease, Realm, Suit, Way } from './types';

/** How often anybody looks beyond his own dale. */
export const COURT = 50;
export const HOUSES: readonly { key: HouseKey; name: string; seat: string; says: string; lay: boolean }[] = [
  { key: 'pennington', name: 'Pennington', seat: 'Muncaster', says: 'Your nearest rival at mill and market. Easily offended, and easily mended.', lay: true },
  { key: 'hudleston', name: 'Hudleston', seat: 'Millom', says: 'A proud house with daughters to marry and a long memory.', lay: true },
  { key: 'furness', name: 'Furness Abbey', seat: 'Dalton', says: 'The monks lease land readily and go to law gladly. They do not marry.', lay: false },
];
/** The ticks between a neighbour's looks at its own dale. Looking oftener has not been found to make them much greater (40 valleys each). */
const THINKS = { gentle: 200, fair: 150, hard: 100 } as const;
export const WALL_STONE = 12;
export const LEASE_YEARS = 12;
export const SUIT_TERMS = 4;
export const SUIT_COST = 120;
export const COUNSEL_COST = 240;
export const FEAST = { silver: 480, ale: 12 } as const;
export const WEDDING_EVERY = 15 * YEAR;
/** Years a marriage keeps the two houses from the courts. */
export const WED_PEACE = 10 * YEAR;
/** Manors each house begins with. */
export const FIRST_MANORS = 3;

/** The two houses of Rivals that are nobody's neighbour elsewhere. In Rivals all four are laymen: the abbey is not among them. */
export const MATCH_HOUSES: typeof HOUSES = [
  { key: 'stanley', name: 'Stanley', seat: 'Austhwaite', says: 'A Cheshire name, come here by marriage.', lay: true }, HOUSES[0], HOUSES[1],
  { key: 'broughton', name: 'Broughton', seat: 'Broughton', says: 'An old house in Furness, and nobody’s man.', lay: true },
];
export const houseOf = (key: HouseKey) => (HOUSES.find(h => h.key === key) ?? MATCH_HOUSES.find(h => h.key === key))!;
/** `eye` is whoever is being spoken to: his own house is his, and in Rivals yours has a name to everybody else. */
export const houseName = (s: GameState, i: number, eye = 0) => (i === eye ? 'your house' : i === 0 ? MATCH_HOUSES[s.seat].name : houseOf(s.realm!.houses[i - 1].key).name);
export const the = (s: GameState, i: number, eye = 0) => (i > 0 && s.realm!.houses[i - 1].key === 'furness' ? 'the abbey' : houseName(s, i, eye));
export const The = (s: GameState, i: number, eye = 0) => { const t = the(s, i, eye); return t.charAt(0).toUpperCase() + t.slice(1); };
const ofHouse = (s: GameState, i: number) => houseOf(s.realm!.houses[i - 1].key);
export const dales = (s: GameState): GameState[] => [s, ...(s.realm?.houses.map(h => h.dale) ?? [])];
/** The manor a node lies in, by name. */
export const placeName = (s: GameState, node: number): string => manorsOf(s).manors[manorsOf(s).of[node]].name;
export const manorOf = (s: GameState, id: number): Manor | undefined => manorsOf(s).manors[id];
const clamp = (n: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, n));

export function foundRealm(s: GameState): void {
  const l = manorsOf(s);
  // They begin alike whatever you chose: difficulty is how much less you begin with than they do.
  const setup = { ...s.setup, neighbours: 0 as const, difficulty: 'gentle' as const, ...(s.setup.chapters ? { mode: 'plain' as const, growth: true, chapters: false, lords: false } : {}), family: false };
  s.realm = {
    owner: l.manors.map(x => x.first), sale: [], leases: [], suits: [], walling: [], standing: 40, courted: 0,
    gained: { walled: 0, bought: 0, leased: 0, married: 0, won: 0, taken: 0 },
    houses: HOUSES.map((h, i): House => ({
      key: h.key, favour: 50, deeds: [], courted: 0, wed: 0, failed: false, memo: {},
      dale: { ...settled({ id: `${s.id}/${h.key}`, name: h.seat, createdAt: s.createdAt, seed: s.seed, setup }, i + 1), news: [] },
    })),
  };
  if (s.setup.conflict) s.war = newWar(seedFromString(`${s.seed}/war`), s.realm.houses.length);
  s.news.push({ tick: 0, text: 'Pennington, Hudleston and the abbey have halls along the valley. The rest is waste, or held by freeholders.', tone: 'plain' });
}

/** A neighbour's dale. In the story the pestilence is theirs as well as yours, and each has made up his mind about it: the monks bar the gate. */
function settled(a: Parameters<typeof settleDale>[0], seat: number): GameState {
  const d = settleDale(a, seat, null);
  return a.setup.pestilence ? { ...d, chapter: { ...d.chapter, choice: seat === 3 ? 'shut' : 'open' } } : d;
}

export const draftRealm = (r: Realm): Realm => ({
  ...r, owner: r.owner.slice(), sale: r.sale.map(x => ({ ...x })), leases: r.leases.map(x => ({ ...x })), suits: r.suits.map(x => ({ ...x })),
  walling: r.walling.map(x => ({ ...x })), gained: { ...r.gained }, houses: r.houses.map(h => ({ ...h, deeds: h.deeds.slice(), memo: { ...h.memo } })),
});

const dice = (s: GameState, n: number): number => { const r = roll(s.rng, n); s.rng = r.seed; return r.value; };

// ---------------------------------------------------------------------------------------------
// What land is worth, and who would part with it.

export const borders = (l: Land, holds: readonly number[], id: number) => l.manors[id].beside.some(n => holds.includes(n));
/** What stands in a manor: its households and its buildings. */
export function standing(s: GameState, id: number): { homes: number; buildings: number } {
  const l = manorsOf(s);
  let homes = 0; let buildings = 0;
  for (const d of dales(s)) for (const b of d.buildings) if (l.of[b.node] === id) { homes += b.homes; buildings++; }
  return { homes, buildings };
}
/** The price of bare land. It rises with what the buyer already has: neighbours grow wary, and freeholders greedy. */
export function priceOf(s: GameState, id: number, buyer = 0): number {
  if (!buyer && promisedPrice(s, id) >= 0) return promisedPrice(s, id);
  const more = Math.max(0, dales(s)[buyer].holds!.length - FIRST_MANORS);
  return Math.max(120, Math.floor((manorsOf(s).manors[id].worth * (4 + more)) / 48) * 12, askedOnce(s, id));
}
/** The licence to wall in waste. */
export const wallFee = (s: GameState, id: number, by = 0) => Math.max(60, Math.floor(priceOf(s, id, by) / 24) * 12);
/** What a house asks for a manor of its own: twice the bare land, and something for all that stands on it. */
export function askingPrice(s: GameState, id: number): number {
  const i = s.realm!.owner[id];
  if (i < 1) return priceOf(s, id);
  const h = s.realm!.houses[i - 1];
  const on = standing(s, id);
  const full = priceOf(s, id) * (h.failed ? 1 : 2) + on.homes * 240 + on.buildings * 60;
  return Math.floor((h.wed ? full * 3 : full * 4) / 48) * 12;
}
export const leaseRent = (s: GameState, id: number) => Math.max(24, Math.floor(askingPrice(s, id) / 144) * 12);

/** Why a house will not part with a manor whatever it is offered, or null. */
export function unwilling(s: GameState, id: number): string | null {
  const r = s.realm!;
  const i = r.owner[id];
  const l = manorsOf(s);
  if (i < 1) return 'No house holds it.';
  if (landSoon(s, id)) return landSoon(s, id);
  const h = r.houses[i - 1];
  if (!borders(l, s.holds!, id)) return 'It does not border your land.';
  if (r.suits.some(x => x.manor === id)) return 'It is before the courts.';
  if (h.failed) return null;
  if (l.manors[id].seat >= 0) return `${The(s, i)} will never part with the land round its own hall.`;
  if (h.dale.holds!.length <= FIRST_MANORS) return `${The(s, i)} has too little land to part with any.`;
  if (standing(s, id).homes * 3 > homesIn(h.dale)) return `Too many of ${the(s, i)}’s people live there.`;
  return null;
}
export const LEASE_FAVOUR = (h: House) => (h.key === 'furness' ? 30 : 40);
export const SELL_FAVOUR = (h: House) => (h.key === 'furness' ? 50 : 60);
export const MARRY_FAVOUR = 60;

/** What a serjeant is worth. In the story it goes by the quarter days he speaks at, of the four: those he has, and those to come while he is retained. */
const spoken = (s: GameState, x: Partial<Suit>): number => (!s.saga ? (x.counsel ? 15 : 0) : Math.floor((15 * ((x.spoke ?? 0) + (x.counsel ? SUIT_TERMS - (x.heard ?? 0) : 0))) / SUIT_TERMS));
/** The chance in a hundred that whoever sues will win. */
export function oddsOf(s: GameState, x: Pick<Suit, 'manor' | 'by' | 'against' | 'counsel'> & Partial<Suit>): number {
  const r = s.realm!;
  if (s.rivals) return wing('rivals').matchOdds(s, x);
  const abbey = (i: number) => i > 0 && r.houses[i - 1].key === 'furness';
  const yours = Math.floor((r.standing - 40) / 2) + spoken(s, x) + wordInCourt(s) + headGives(s, 'law');
  return clamp(30 + manorsOf(s).manors[x.manor].doubt + (x.by === 0 ? yours : -yours) + (abbey(x.by) ? 8 : 0) - (abbey(x.against) ? 8 : 0), 5, 90);
}
export const suitCost = (x: Pick<Suit, 'by' | 'counsel'>) => (x.by === 0 ? SUIT_COST : 0) + (x.counsel ? COUNSEL_COST : 0);
/** Who a marriage would bring land from, and which: the least of what borders you, or 0 and -1 when it would be silver. */
export function dowryOf(s: GameState, house: number): number {
  const r = s.realm!;
  return r.owner.map((o, id) => (o === house && unwilling(s, id) === null ? id : -1)).filter(id => id >= 0).sort((a, b) => askingPrice(s, a) - askingPrice(s, b) || a - b)[0] ?? -1;
}
/** Favour, or standing, that a gift of this worth would buy. */
export const giftBuys = (worth: number, percy: boolean) => Math.min(5, Math.floor(worth / (percy ? 480 : 120)));
export const COURTED_MOST = 10;

// ---------------------------------------------------------------------------------------------
// Orders.

type LandOrder = Extract<GameAction, { type: 'WALL' | 'BUY' | 'LEASE' | 'QUIT' | 'SUE' | 'COUNSEL' | 'DROP' | 'MARRY' | 'GIFT' }>;
const LAND_ORDERS: readonly string[] = ['WALL', 'BUY', 'LEASE', 'QUIT', 'SUE', 'COUNSEL', 'DROP', 'MARRY', 'GIFT'];
export const isLandOrder = (a: GameAction): a is LandOrder => LAND_ORDERS.includes(a.type);
const short = (s: GameState, n: number) => (s.silver < n ? `It would cost ${money(n)}, and the strongbox holds ${money(s.silver)}.` : null);

export function landRefusal(s: GameState, a: LandOrder): string | null {
  const r = s.realm;
  if (!r || !s.holds) return 'There are no neighbours in this dale, and all the land is yours.';
  const l = manorsOf(s);
  const other = s.rivals && wing('rivals').matchLandRefusal(s, a);
  if (other) return other;
  if (a.type === 'GIFT' && s.saga?.lords && a.house < -1) {
    const key = LORDS[-a.house - 2];
    if (!key) return 'There is no such lord.';
    if (a.good !== null) return `${lordName(s, key)} wants silver.`;
    if (!Number.isInteger(a.n) || a.n < 1 || a.n > 99999) return 'That is not a gift.';
    if ((s.saga.marks.courted ?? 0) >= COURTED_MOST) return 'You have sent the great enough this year. More would look like fear.';
    return giftBuys(a.n, true) < 1 ? `Nobody so great would notice less than ${money(480)}.` : short(s, a.n);
  }
  if (a.type === 'MARRY' || a.type === 'GIFT') {
    const percy = a.type === 'GIFT' && a.house === -1;
    if (!percy && !(Number.isInteger(a.house) && a.house >= 1 && a.house <= r.houses.length)) return 'There is no such house.';
    const h = percy ? null : r.houses[a.house - 1];
    if (h?.failed) return 'There is nobody left of that house.';
    if (a.type === 'MARRY') {
      if (!ofHouse(s, a.house).lay) return 'Monks do not marry.';
      const last = Math.max(0, ...r.houses.map(x => x.wed));
      if (s.family) {
        if (last && s.tick - last < WEDDING_EVERY) return `One great match is enough for fifteen years. There can be another in ${yearOf(last + WEDDING_EVERY)}.`;
        if (!matchOf(s)) return `There is nobody in your house to marry who is ${MARRIES} and single.${nextMatch(s) ? ` There will be in ${nextMatch(s)}.` : ''}`;
      } else if (last && s.tick - last < WEDDING_EVERY) return `Nobody in your house is of an age to marry until ${yearOf(last + WEDDING_EVERY)}.`;
      if (s.tier < 1) return 'They will not look at a hamlet. Be a township first.';
      if (h!.favour < MARRY_FAVOUR) return `${The(s, a.house)} would need to think better of you: ${h!.favour} of ${MARRY_FAVOUR}.`;
      if (r.suits.some(x => x.by === a.house || x.against === a.house)) return 'Not while the two houses are at law.';
      if (afield(s, a.house)) return 'Not while there are men in the field between you.';
      if (inStore(s, 'ale') < FEAST.ale) return `A wedding wants ${FEAST.ale} loads of ale, and the stores hold ${inStore(s, 'ale')}.`;
      return short(s, FEAST.silver);
    }
    if (a.good !== null && !GOODS.includes(a.good)) return 'There is no such thing to give.';
    if (!Number.isInteger(a.n) || a.n < 1 || a.n > 99999) return 'That is not a gift.';
    if (percy && a.good !== null) return 'Percy wants silver.';
    if ((percy ? r.courted : h!.courted) >= COURTED_MOST) return 'They have had enough of your gifts this year. More would look like fear.';
    if (giftBuys(giftWorth(s, a), percy) < 1) return percy ? `Percy would not notice less than ${money(480)}.` : `They would not thank you for less than ${money(120)} or its worth.`;
    if (a.good === null) return short(s, a.n);
    return inStore(s, a.good) < a.n ? `The stores hold ${inStore(s, a.good)} of ${GOOD_NAME[a.good]}.` : null;
  }
  const x = Number.isInteger(a.manor) ? l.manors[a.manor] : undefined;
  if (!x) return 'There is no such manor.';
  const i = r.owner[x.id];
  if (i !== 0 && landSoon(s, x.id)) return landSoon(s, x.id);
  const suit = r.suits.find(q => q.manor === x.id);
  switch (a.type) {
    case 'WALL':
      if (i !== WASTE) return i === 0 ? 'It is yours already.' : 'It is not waste: somebody holds it.';
      if (!borders(l, s.holds, x.id)) return 'It does not border your land.';
      if (r.walling.some(w => w.manor === x.id)) return 'It is being walled in already.';
      if (r.walling.some(w => w.by === 0)) return 'Your wallers are at work on another. One at a time.';
      if (inStore(s, 'stone') < WALL_STONE) return `It takes ${WALL_STONE} loads of stone, and the stores hold ${inStore(s, 'stone')}.`;
      return short(s, wallFee(s, x.id));
    case 'BUY': {
      if (i === 0) return 'It is yours already.';
      if (i === WASTE) return 'Nobody holds it to sell. It can be walled in.';
      if (!borders(l, s.holds, x.id) && promised(s) !== x.id) return 'It does not border your land.';
      if (i === FREEHOLD) return r.sale.some(q => q.manor === x.id) ? short(s, priceOf(s, x.id)) : 'Its freeholder is not selling. Such land comes up at Michaelmas, some of it every year.';
      const no = unwilling(s, x.id);
      if (no) return no;
      const h = r.houses[i - 1];
      if (!h.failed && h.favour < SELL_FAVOUR(h)) return `${The(s, i)} would need to think better of you to sell: ${h.favour} of ${SELL_FAVOUR(h)}.`;
      return short(s, askingPrice(s, x.id));
    }
    case 'LEASE': {
      if (i < 1) return i === 0 ? 'It is yours already.' : 'No house holds it to lease.';
      const no = unwilling(s, x.id);
      if (no) return no;
      const h = r.houses[i - 1];
      if (h.failed) return 'There is nobody left to pay rent to. It can be bought.';
      if (h.favour < LEASE_FAVOUR(h)) return `${The(s, i)} would need to think better of you to lease: ${h.favour} of ${LEASE_FAVOUR(h)}.`;
      return short(s, leaseRent(s, x.id));
    }
    case 'QUIT':
      return r.leases.some(q => q.manor === x.id) ? null : 'You hold no lease of it.';
    case 'SUE':
      if (i < 1) return i === 0 ? 'It is yours already.' : 'There is no house to sue for it.';
      if (suit) return 'It is before the courts already.';
      if (r.suits.some(q => q.by === 0)) return 'One suit at a time. Your attorney has only two legs.';
      if (r.houses[i - 1].failed) return 'There is nobody left to sue. It can be bought.';
      if (x.seat >= 0) return 'No court would turn a house out of its own hall.';
      if (!borders(l, s.holds, x.id)) return 'It does not border your land, so you have no claim to make.';
      if (r.standing < 20) return `Percy’s court would not hear you: your standing is ${r.standing} of the 20 it takes.`;
      return short(s, SUIT_COST);
    case 'COUNSEL':
      if (!suit || typeof a.on !== 'boolean') return 'There is no such suit.';
      return suit.counsel === a.on ? 'It is so already.' : null;
    case 'DROP':
      return suit?.by === 0 ? null : 'You have brought no such suit.';
  }
}
/** What a gift is worth to them, in pence. Food to a house that is short of it counts double. */
export function giftWorth(s: GameState, a: Extract<GameAction, { type: 'GIFT' }>): number {
  if (a.good === null) return a.n;
  const d = s.realm!.houses[a.house - 1]?.dale;
  const food = a.good === 'bread' || a.good === 'meal' || a.good === 'fish' || a.good === 'oats' || a.good === 'dairy' || a.good === 'meat';
  return PRICE[a.good] * a.n * (d && food && foodInStore(d) < homesIn(d) ? 2 : 1);
}

/** The most a house can think of you: a burning is remembered past all mending (War.grudge). */
const favourMost = (s: GameState, i: number) => s.war?.grudge[i] ?? 100;
export function deed(s: GameState, i: number, by: number, text: string): void {
  const h = s.realm!.houses[i - 1];
  h.favour = clamp(h.favour + by, 0, favourMost(s, i));
  h.deeds.push({ year: yearOf(s.tick), text, by });
  if (h.deeds.length > 8) h.deeds.shift();
}
/** Loads out of a house's stores and into another's, through both books. */
export function send(from: GameState, to: GameState | null, g: Good, n: number): void {
  let left = n;
  for (const b of from.buildings) if (isStore(b)) { const k = Math.min(left, b.stock[g]); b.stock[g] -= k; left -= k; }
  if (!to) { from.book[g].used += n; return; }
  from.book[g].sold += n;
  to.buildings[0].stock[g] += n;
  to.book[g].in += n;
}
/** A dale that may be changed: yours is the draft itself, a neighbour's is copied the first time it is touched. */
export function open(s: GameState, i: number): GameState {
  if (i === 0) return s;
  const h = s.realm!.houses[i - 1];
  h.dale = draft(h.dale);
  return h.dale;
}

/** Whatever was between two houses is over when they are one family. */
function kin(s: GameState, house: number): void {
  if (!s.war) return;
  callOff(s, house);
  if (s.war.feuds.some(f => f.house === house)) tell(s, `The feud with ${the(s, house)} is ended at the church door.`, 'good');
  s.war.feuds = s.war.feuds.filter(f => f.house !== house);
}

/** Two houses joined by the word of their heads and not by your order: a dowry in silver, as much as they have. */
export function wedHouses(s: GameState, house: number, by: number, dowry: number): void {
  const h = s.realm!.houses[house - 1];
  h.wed = s.tick;
  deed(s, house, by, 'The two houses were joined in marriage');
  kin(s, house);
  const d = open(s, house);
  const n = Math.min(d.silver, dowry);
  pay(d, 'land', n);
  pay(s, 'received', n);
  tell(s, `You are joined with ${the(s, house)}, and ${money(n)} has come with the bride.`, 'good');
}
/** Silver of yours that has gone into another house's box. */
export const takePayment = (s: GameState, house: number, pence: number): void => pay(open(s, house), 'received', pence);

/** An order that has not been refused, on a draft. */
export function landOrder(s: GameState, a: LandOrder): void {
  s.realm = draftRealm(s.realm!);
  const r = s.realm;
  const l = manorsOf(s);
  if (s.rivals && wing('rivals').matchLandOrder(s, a)) return;
  switch (a.type) {
    case 'WALL': beginWalling(s, 0, a.manor); return;
    case 'BUY': {
      const i = r.owner[a.manor];
      const price = i > 0 ? askingPrice(s, a.manor) : priceOf(s, a.manor);
      pay(s, 'land', price);
      if (i > 0) { const d = open(s, i); if (!r.houses[i - 1].failed) pay(d, 'received', price); }
      gain(s, a.manor, 'bought');
      tell(s, `${l.manors[a.manor].name} is bought, for ${money(price)}.`, 'good');
      return;
    }
    case 'LEASE': {
      const of = r.owner[a.manor];
      const rent = leaseRent(s, a.manor);
      pay(s, 'land', rent);
      pay(open(s, of), 'received', rent);
      r.leases.push({ manor: a.manor, of, rent, until: s.tick + LEASE_YEARS * YEAR });
      gain(s, a.manor, 'leased');
      tell(s, `${l.manors[a.manor].name} is leased of ${the(s, of)} for ${LEASE_YEARS} years, at ${money(rent)} a year.`, 'good');
      return;
    }
    case 'QUIT': giveBack(s, r.leases.find(x => x.manor === a.manor)!, 'You give up the lease.'); return;
    case 'SUE': {
      const against = r.owner[a.manor];
      r.suits.push({ manor: a.manor, by: 0, against, counsel: false, heard: 0 });
      const kin = r.houses[against - 1].wed && s.tick - r.houses[against - 1].wed < WED_PEACE;
      deed(s, against, kin ? -40 : -20, kin ? 'You took your own kin to law' : `You went to law for ${l.manors[a.manor].name}`);
      if (kin) r.standing = clamp(r.standing - 10);
      tell(s, `Your suit for ${l.manors[a.manor].name} is before Percy’s court. It will be heard at the next four quarter days.`);
      return;
    }
    case 'COUNSEL': r.suits.find(x => x.manor === a.manor)!.counsel = a.on; return;
    case 'DROP':
      r.suits = r.suits.filter(x => x.manor !== a.manor);
      tell(s, `You let the suit for ${l.manors[a.manor].name} fall.`);
      return;
    case 'MARRY': {
      const h = r.houses[a.house - 1];
      pay(s, 'gifts', FEAST.silver);
      send(s, null, 'ale', FEAST.ale);
      const id = dowryOf(s, a.house);
      h.wed = s.tick;
      deed(s, a.house, 15, 'The two houses were joined in marriage');
      kin(s, a.house);
      // With a family it is somebody's wedding.
      const pair = s.family ? joinHouses(s, h.key, houseName(s, a.house)) : null;
      const joined = pair ? `${pair.who.name} is married to ${pair.to}` : `You are joined with ${the(s, a.house)}`;
      if (id >= 0) { gain(s, id, 'married'); tell(s, `${joined}, and ${l.manors[id].name} comes ${pair?.who.sex === 'f' ? 'to you in the settlement' : 'with the bride'}.`, 'good'); }
      else {
        const d = open(s, a.house);
        const n = Math.min(d.silver, 1920);
        pay(d, 'land', n);
        pay(s, 'received', n);
        tell(s, `${joined}. No land of theirs borders yours, so the dowry is ${money(n)}.`, 'good');
      }
      return;
    }
    case 'GIFT': {
      if (a.house < -1) {
        const key = LORDS[-a.house - 2];
        const by = Math.min(giftBuys(a.n, true), COURTED_MOST - (s.saga!.marks.courted ?? 0));
        pay(s, 'gifts', a.n);
        s.saga!.marks.courted = (s.saga!.marks.courted ?? 0) + by;
        courts(s, key, by, `You sent ${money(a.n)}`);
        tell(s, `${lordName(s, key)} has your gift of ${money(a.n)}.`, 'good');
        return;
      }
      const percy = a.house === -1;
      const by = Math.min(giftBuys(giftWorth(s, a), percy), COURTED_MOST - (percy ? r.courted : r.houses[a.house - 1].courted));
      if (a.good === null) { pay(s, 'gifts', a.n); if (!percy) pay(open(s, a.house), 'received', a.n); } else send(s, open(s, a.house), a.good, a.n);
      if (percy) { r.courted += by; r.standing = clamp(r.standing + by); tell(s, `Percy is pleased to have your ${money(a.n)}.`, 'good'); return; }
      r.houses[a.house - 1].courted += by;
      const what = a.good === null ? money(a.n) : `${a.n} ${a.n === 1 ? 'load' : 'loads'} of ${GOOD_NAME[a.good]}`;
      deed(s, a.house, by, `You sent ${what}`);
      tell(s, `${The(s, a.house)} has your gift of ${what}.`, 'good');
    }
  }
}

export function beginWalling(s: GameState, by: number, id: number): void {
  const d = open(s, by);
  pay(d, 'land', wallFee(s, id, by));
  send(d, null, 'stone', WALL_STONE);
  s.realm!.walling.push({ manor: id, by, until: s.tick + YEAR });
  if (s.rivals) sayTo(s, by, `Wallers go up to ${manorOf(s, id)!.name}. It will be yours in a year.`);
  if (by === 0 && !s.rivals) tell(s, `Wallers go up to ${manorOf(s, id)!.name}. It will be yours in a year.`);
}

/** Land comes to you, with all that stands on it. */
function gain(s: GameState, id: number, way: Way): void {
  s.realm!.gained[way]++;
  passTo(s, id, 0);
}
/** A manor changes hands. */
export function passTo(s: GameState, id: number, to: number): void {
  const r = s.realm!;
  const from = r.owner[id];
  // Before anybody's dale is opened: letting its men go may send others home as well.
  landPasses(s, id, from);
  const d = open(s, to);
  if (from >= 0) handOver(open(s, from), d, manorsOf(s), id);
  d.holds = [...d.holds!, id].sort((a, b) => a - b);
  r.owner[id] = to;
  r.sale = r.sale.filter(x => x.manor !== id);
}
function giveBack(s: GameState, x: Lease, why: string): void {
  s.realm!.leases = s.realm!.leases.filter(q => q.manor !== x.manor);
  passTo(s, x.manor, x.of);
  tell(s, `${why} ${manorOf(s, x.manor)!.name} goes back to ${the(s, x.of)}, with all that stands on it.`, 'bad');
}

/**
 * Everything on a manor goes with it: buildings and their people, flags, the paths that lie wholly inside, every load.
 * Paths that cross its edge are taken up. A building, its door and its fields always lie in one manor (build.ts).
 */
export function handOver(from: GameState, to: GameState, l: Land, id: number): void {
  const inside = (n: number) => l.of[n] === id;
  for (const r of from.roads.slice()) if (r.path.some(inside) && !r.path.every(inside)) takeUp(from, r);
  const ids = new Map<number, number>();
  const fresh = (old: number) => { const n = to.nextId++; ids.set(old, n); return n; };
  const moved: Good[] = [];
  const flags = from.flags.filter(f => inside(f.node));
  const roads = from.roads.filter(r => inside(r.path[0]));
  const buildings = from.buildings.filter(b => inside(b.node));
  for (const f of flags) { moved.push(...f.goods.map(x => x.g)); to.flags.push({ id: fresh(f.id), node: f.node, goods: f.goods.map(x => ({ g: x.g, to: 0 })) }); }
  const gone = new Set<number>([...roads.map(r => r.id), ...buildings.map(b => b.id)]);
  for (const r of roads) {
    for (const x of [r.c?.load, r.c?.second]) if (x) moved.push(x.g);
    // The carriers were the old lord's men. What they had on their backs is set down.
    const at = to.flags.find(f => f.id === ids.get(r.a))!;
    for (const x of [r.c?.load, r.c?.second]) if (x) at.goods.push({ g: x.g, to: 0 });
    to.roads.push({ ...r, id: to.nextId++, a: ids.get(r.a)!, b: ids.get(r.b)!, c: null, pony: false });
  }
  for (const b of buildings) {
    for (const g of GOODS) for (let k = 0; k < b.stock[g] + (b.pile?.[g] ?? 0); k++) moved.push(g);
    moved.push(...b.out);
    to.buildings.push({
      ...b, id: to.nextId++, flag: ids.get(b.flag)!, kind: b.kind === 'hall' ? 'store' : b.kind, stock: { ...b.stock }, pile: b.pile && { ...noStock(), ...b.pile }, out: b.out.slice(),
      staff: 0, mason: 0, masonAt: 0, due: b.up && b.out.length ? to.tick + 5 : -1, first: false,
    });
  }
  for (const g of moved) { from.book[g].sold++; to.book[g].in++; }
  const out = new Set(flags.map(f => f.id));
  from.flags = from.flags.filter(f => !out.has(f.id));
  from.roads = from.roads.filter(r => !gone.has(r.id));
  from.buildings = from.buildings.filter(b => !gone.has(b.id));
  from.walkers = from.walkers.filter(w => !gone.has(w.to));
  // Whoever had gone out from his own land to plant, fell or dig on this has no business there now, and begins again.
  for (const w of from.walkers.filter(x => x.role === 'out' && inside(x.path[x.path.length - 1]))) {
    from.walkers.splice(from.walkers.indexOf(w), 1);
    const b = from.buildings.find(x => x.id === w.to);
    if (b) b.due = from.tick + 5;
  }
  // The woods and the stone as they stand.
  const trees = to.trees.split('');
  for (const n of l.manors[id].nodes) trees[n] = from.trees[n];
  to.trees = trees.join('');
  to.rocks = [...to.rocks.filter(x => !inside(x[0])), ...from.rocks.filter(x => inside(x[0]))].sort((a, b) => a[0] - b[0]);
  to.saplings = [...to.saplings.filter(x => !inside(x[0])), ...from.saplings.filter(x => inside(x[0]))];
  from.saplings = from.saplings.filter(x => !inside(x[0]));
  from.holds = from.holds!.filter(x => x !== id);
}

// ---------------------------------------------------------------------------------------------
// The clock.

/** The whole valley `ticks` later. The looks fall on fixed ticks, so any number at once is the same as one by one. */
export function advanceAll(before: GameState, ticks: number): GameState {
  if (!before.realm) return run(before, ticks);
  if (before.rivals) return wing('rivals').advanceMatch(before, ticks);
  let s = before;
  for (let left = ticks; left > 0 && s.status === 'active'; ) {
    // With bands abroad the valley is looked at five times as often; with none, only at the court's looks.
    const every = abroad(s) ? WAR_LOOK : COURT;
    const n = Math.min(left, every - (s.tick % every));
    const mine = run(s, n);
    const gone = mine.tick - s.tick;
    left -= n;
    s = { ...mine, realm: { ...mine.realm!, houses: mine.realm!.houses.map(h => (h.failed || h.dale.status !== 'active' ? h : { ...h, dale: run(h.dale, gone) })) } };
    if (s.tick % COURT === 0) { s.realm = draftRealm(s.realm!); court(s); }
    if (s.war && s.tick % WAR_LOOK === 0 && s.status === 'active') warTurn(s);
    if (waits(s)) break;
  }
  return s;
}

/** A look round the valley. `s` is new and its realm a draft; the neighbours' dales are copied as they are touched. */
function court(s: GameState): void {
  const r = s.realm!;
  const every = THINKS[s.setup.difficulty];
  r.houses.forEach((h, k) => {
    if (h.failed) return;
    if (h.dale.status !== 'active') {
      h.failed = true;
      r.suits = r.suits.filter(x => x.by !== k + 1 && x.against !== k + 1);
      r.walling = r.walling.filter(x => x.by !== k + 1);
      tell(s, `${The(s, k + 1)} is no more: the last of its people have gone. Its land can be bought of the estate.`, 'bad');
      return;
    }
    if (s.tick % every === (k * COURT) % every) {
      if (s.war && (s.war.feuds.some(f => f.house === k + 1 && f.heat > 0) || s.war.bands.some(b => b.against === k + 1 && b.seen > 0))) h.memo.raided = s.tick;
      if (s.war && s.tick >= WAR_FROM - YEAR) h.memo.armed = s.tick;
      h.dale = growTurn(h.dale, h.memo, every);
      // Its own news and old accounts are nobody's business, and would only fill the save.
      h.dale = { ...h.dale, news: [], accounts: h.dale.accounts.slice(-1) };
      for (const m of Object.keys(h.memo)) if (h.memo[m] < s.tick - 4800) delete h.memo[m];
    }
  });
  wallsClose(s);
  if (s.saga?.ending) wing('field').reckoning(s);
  if (s.saga?.coda && !s.saga.done) wing('piel').pielCourt(s);
  if (s.tick % SEASON !== 0) return;
  chapterCourt(s, seasonOf(s.tick) === 2);
  hear(s);
  if (seasonOf(s.tick) === 2) michaelmas(s);
}

/** Land whose walls are done is whoever's walled it. */
export function wallsClose(s: GameState): void {
  const r = s.realm!;
  for (const w of r.walling.filter(x => x.until <= s.tick)) {
    if (w.by === 0) { r.gained.walled++; tell(s, `The walls round ${manorOf(s, w.manor)!.name} are closed. It is yours.`, 'good'); }
    passTo(s, w.manor, w.by);
  }
  r.walling = r.walling.filter(x => x.until > s.tick);
}

/** A quarter day in Percy's court. */
export function hear(s: GameState): void {
  const r = s.realm!;
  for (const x of r.suits.slice()) {
    const name = manorOf(s, x.manor)!.name;
    const cost = suitCost(x);
    if (cost > s.silver) {
      if (x.by === 0) { r.suits = r.suits.filter(q => q !== x); r.standing = clamp(r.standing - 3); tell(s, `There was no silver for the court’s fees. The suit for ${name} is lost.`, 'bad'); continue; }
      x.counsel = false;
    } else pay(s, 'law', cost);
    if (x.by > 0) { const d = open(s, x.by); pay(d, 'law', Math.min(d.silver, SUIT_COST)); }
    if (s.saga && x.counsel) x.spoke = (x.spoke ?? 0) + 1;
    if (++x.heard < SUIT_TERMS) continue;
    r.suits = r.suits.filter(q => q !== x);
    if (s.saga) s.saga.marks.suits = (s.saga.marks.suits ?? 0) + 1;
    const won = dice(s, 100) < oddsOf(s, x);
    const lease = r.leases.find(q => q.manor === x.manor);
    if (won && lease) r.leases = r.leases.filter(q => q !== lease);
    if (x.by === 0) {
      if (won) { gain(s, x.manor, 'won'); deed(s, x.against, -15, `You won ${name} of them at law`); tell(s, `The court finds for you. ${name} is yours.`, 'good'); }
      else { r.standing = clamp(r.standing - 3); tell(s, `The court finds against you. ${name} stays where it was.`, 'bad'); }
    } else if (won) { passTo(s, x.manor, x.by); deed(s, x.by, 10, `They won ${name} of you at law`); tell(s, `The court finds for ${the(s, x.by)}. ${name} is lost, with all that stands on it.`, 'bad'); }
    else { deed(s, x.by, 5, `They failed to take ${name} at law`); r.standing = clamp(r.standing + 2); tell(s, `The court finds for you against ${the(s, x.by)}. ${name} is safe.`, 'good'); }
  }
}

export function michaelmas(s: GameState): void {
  const r = s.realm!;
  const l = manorsOf(s);
  // What Percy sees: taxes paid, a fine church, and how far your land runs.
  const church = s.buildings.reduce((n, b) => Math.max(n, b.kind === 'chapel' && b.up ? b.level : 0), 0);
  r.standing = clamp(r.standing + (s.owed > 0 ? -4 : 1) + (church > 2 ? 1 : 0) + headGives(s, 'standing'));
  // Over a lifetime a good name with him wears back to what it is worth, or a hundred years of taxes paid would be all anybody needed.
  if (s.saga && r.standing > 70) r.standing = Math.max(70, r.standing - 3);
  r.courted = 0;
  for (const x of r.leases.slice()) {
    const h = r.houses[x.of - 1];
    const name = l.manors[x.manor].name;
    if (h.failed) { r.leases = r.leases.filter(q => q !== x); tell(s, `There is nobody left to ask rent for ${name}. It is yours.`, 'good'); continue; }
    if (s.silver < x.rent) { deed(s, x.of, -10, `You could not pay the rent of ${name}`); r.standing = clamp(r.standing - 5); giveBack(s, x, 'The rent could not be paid.'); continue; }
    if (x.until <= s.tick) {
      if (h.favour < LEASE_FAVOUR(h)) { giveBack(s, x, `The lease is out, and ${the(s, x.of)} will not renew it.`); continue; }
      x.until = s.tick + LEASE_YEARS * YEAR;
      tell(s, `The lease of ${name} is renewed for ${LEASE_YEARS} years.`, 'good');
    } else if (x.until - s.tick <= YEAR && h.favour < LEASE_FAVOUR(h)) tell(s, `The lease of ${name} has a year to run, and ${the(s, x.of)} does not mean to renew it.`, 'bad');
    pay(s, 'land', x.rent);
    pay(open(s, x.of), 'received', x.rent);
    h.favour = clamp(h.favour + 1, 0, favourMost(s, x.of));
  }
  r.houses.forEach((h, k) => {
    if (h.failed) return;
    const i = k + 1;
    h.courted = 0;
    // Time heals, slowly; kinship warms; and nobody likes a neighbour who swallows the valley.
    h.favour = clamp(h.favour + Math.sign(50 - h.favour) + (h.wed ? 2 : 0) + headGives(s, 'favour') - (s.holds!.length > h.dale.holds!.length + 4 ? 2 : 0), 0, favourMost(s, i));
    landHungry(s, i, l);
  });
  // Freeholders die, marry and fall into debt: some of them sell each year.
  r.sale = r.sale.filter(x => x.until > s.tick);
  for (const x of l.manors) if (r.owner[x.id] === FREEHOLD && landMoves(s) && landOpen(s, x.id) && promised(s) !== x.id && !r.sale.some(q => q.manor === x.id) && dice(s, 6) === 0) {
    r.sale.push({ manor: x.id, until: s.tick + 2 * YEAR });
    if (borders(l, s.holds!, x.id)) tell(s, `${x.name} is for sale, at ${money(priceOf(s, x.id))}. It borders your land.`);
  }
}

/** Once a year a neighbour asks itself whether it has land enough, and what it can afford. */
function landHungry(s: GameState, i: number, l: Land): void {
  const r = s.realm!;
  const h = r.houses[i - 1];
  const d = h.dale;
  const homes = homesIn(d);
  const cramped = homes > d.holds!.length * 6 || Object.values(h.memo).filter(t => t > s.tick - YEAR).length > 2;
  if (cramped && homes >= 8 && landMoves(s)) {
    // Land on the market is yours to take for a year before they will.
    const sale = r.sale.filter(x => x.until - s.tick <= YEAR && borders(l, d.holds!, x.manor) && promised(s) !== x.manor && landOpen(s, x.manor)).map(x => x.manor).find(id => d.silver >= Math.floor((priceOf(s, id, i) * 5) / 4));
    if (sale !== undefined) {
      const price = priceOf(s, sale, i);
      pay(open(s, i), 'land', price);
      passTo(s, sale, i);
      tell(s, `${The(s, i)} has bought ${l.manors[sale].name}.`);
      return;
    }
    const waste = r.walling.some(w => w.by === i) ? undefined : l.manors.filter(x => r.owner[x.id] === WASTE && borders(l, d.holds!, x.id) && landOpen(s, x.id) && !r.walling.some(w => w.manor === x.id)).sort((p, q) => q.worth - p.worth || p.id - q.id)[0];
    if (waste && inStore(d, 'stone') >= WALL_STONE + 4 && d.silver >= wallFee(s, waste.id, i) + 60) { beginWalling(s, i, waste.id); tell(s, `${The(s, i)} is walling in ${waste.name}.`); return; }
  }
  // A house that thinks ill of you, with silver to spare, goes to law for what lies against its own land.
  const peace = h.wed && s.tick - h.wed < WED_PEACE;
  if (h.favour < 30 && lawSits(s) && !peace && d.silver > SUIT_COST * 6 && !r.suits.some(x => x.by === i || x.against === i) && dice(s, 3) === 0) {
    const prize = s.holds!.filter(id => l.manors[id].seat < 0 && borders(l, d.holds!, id) && !r.suits.some(x => x.manor === id)).sort((a, b) => l.manors[b].doubt - l.manors[a].doubt || a - b)[0];
    if (prize !== undefined) {
      r.suits.push({ manor: prize, by: i, against: 0, counsel: false, heard: 0 });
      tell(s, `${The(s, i)} has gone to law for ${l.manors[prize].name}. It will be heard at the next four quarter days.`, 'bad');
    }
  }
}
