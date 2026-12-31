/**
 * Bargains between any two houses of Rivals: silver, goods, a manor, a lease, a truce or a marriage, offered by one and taken, refused or let lapse by the
 * other. Everything here is asked and done as house 0 (rivalsswap.ts lets any seat be that). Nothing is set aside when a bargain is offered: both sides
 * are looked at again when it is taken, and it is carried out whole or not at all. The computer's houses go by `priceOf`, and by nothing else: whoever can
 * see the valley can work out what they will say.
 */
import { homesIn } from './growth';
import { manorsOf } from './land';
import { inStore } from './logistics';
import { pay } from './manor';
import { money } from './money';
import { FEAST, LEASE_YEARS, The, WEDDING_EVERY, borders, dales, draftRealm, open, passTo, send, standing, the } from './realm';
import { played, sayTo, type BargainOrder } from './rivalsseat';
import { kinOf, draftRivals, feudOf, gainedBy, makePeace, pledgeWord, proclaim, raiseStanding, truceOf, BREAK_COSTS, MATCH_WAR_FROM, standingWith } from './rivalswar';
import { owedTo } from './warpeace';
import { foodInStore } from './tick';
import { afield } from './warfare';
import { FOOD, GOODS, GOOD_NAME, PRICE, SEASON, YEAR, someOf, yearOf } from './rules';
import type { Bargain, BargainSide, Terms } from './rivalstypes';
import type { Difficulty, GameState, Good } from './types';

/** An offer lapses after a season. */
export const OFFER_STANDS = SEASON;
/** Offers a house may have open at once: no more than one to each of the others. */
export const TRUCE_MOST = 5;
/** Years a marriage binds two houses to peace, in the field and at law. */
export const KIN_YEARS = 10;
const GOODS_MOST = 6;
/** Below this with Percy, a computer's house takes nobody's word. */
export const WORD_NEEDS = 25;
/** A hundredth part of what it hands over that a computer's house wants in return. */
export const MARGIN: Record<Difficulty, number> = { gentle: 100, fair: 110, hard: 125 };

export const nothing = (): BargainSide => ({ silver: 0, goods: [], manor: -1, lease: -1, rent: 0 });
export const noTerms = (): Terms => ({ gives: nothing(), asks: nothing(), truce: 0, wed: false });

const whole = (n: unknown, lo: number, hi: number): n is number => typeof n === 'number' && Number.isInteger(n) && n >= lo && n <= hi;
/** Terms as they are read out of an order: only what is known, and null when any of it is not what it should be. */
export function termsFrom(raw: unknown): Terms | null {
  const t = raw as Terms | null;
  if (!t || typeof t !== 'object' || !whole(t.truce, 0, TRUCE_MOST) || typeof t.wed !== 'boolean') return null;
  const side = (x: BargainSide | null): BargainSide | null => {
    if (!x || typeof x !== 'object' || !whole(x.silver, 0, 99999) || !whole(x.manor, -1, 999) || !whole(x.lease, -1, 999) || !whole(x.rent, 0, 9999) || !Array.isArray(x.goods) || x.goods.length > GOODS_MOST) return null;
    if (!x.goods.every(g => Array.isArray(g) && g.length === 2 && GOODS.includes(g[0]) && whole(g[1], 1, 999)) || new Set(x.goods.map(g => g[0])).size !== x.goods.length) return null;
    return { silver: x.silver, goods: x.goods.map(([g, n]): [Good, number] => [g, n]), manor: x.manor, lease: x.lease, rent: x.lease < 0 ? 0 : x.rent };
  };
  const [gives, asks] = [side(t.gives), side(t.asks)];
  return gives && asks ? { gives, asks, truce: t.truce, wed: t.wed } : null;
}
const empty = (x: BargainSide) => !x.silver && !x.goods.length && x.manor < 0 && x.lease < 0;

/** Every lease and every suit in the valley, whoever's. */
export const allLeases = (s: GameState) => [...s.realm!.leases, ...(s.rivals?.leases ?? [])];
export const allSuits = (s: GameState) => [...s.realm!.suits, ...(s.rivals?.suits ?? [])];

/** Why a manor could not go from one house to another by agreement, or null: said to house 0. */
export function cannotPass(s: GameState, id: number, from: number, to: number): string | null {
  const l = manorsOf(s);
  const x = l.manors[id];
  if (!x) return 'There is no such manor.';
  const Whose = from === 0 ? 'You do' : `${The(s, from)} does`;
  const lease = allLeases(s).find(q => q.manor === id);
  if (lease) return `${x.name} is held on lease, and nobody can part with it until that is out.`;
  if (s.realm!.owner[id] !== from) return `${Whose} not hold ${x.name}.`;
  if (x.seat >= 0) return `Nobody parts with the land round his own hall, and ${x.name} is that.`;
  if (allSuits(s).some(q => q.manor === id)) return `${x.name} is before the courts.`;
  if (s.war!.sieges.some(q => q.against === from && l.of[dales(s)[from].buildings.find(b => b.id === q.building)?.node ?? 0] === id)) return `There is a siege at ${x.name}.`;
  return borders(l, dales(s)[to].holds!, id) ? null : `${x.name} does not border ${to === 0 ? 'your land' : `${the(s, to)}’s land`}.`;
}

/** What one side would have to find on the day: silver and loads. The bride's feast is with whoever offered. */
function owes(x: BargainSide, other: BargainSide, feast: boolean): { silver: number; goods: Map<Good, number> } {
  const goods = new Map(x.goods);
  if (feast) goods.set('ale', (goods.get('ale') ?? 0) + FEAST.ale);
  return { silver: x.silver + (feast ? FEAST.silver : 0) + (other.lease >= 0 ? other.rent : 0), goods };
}
/** What is wanting for house `i` to keep its side, or null. Another house's stores are nobody's business, so of them only that much is said. */
function cannotFind(s: GameState, i: number, x: BargainSide, other: BargainSide, feast: boolean, beside: { silver: number; goods: Map<Good, number> } | null = null): string | null {
  const d = dales(s)[i];
  const o = owes(x, other, feast);
  const silver = o.silver + (beside?.silver ?? 0);
  if (d.silver < silver) return i ? `${The(s, i)} has not the silver for it.` : beside?.silver ? `With what you have offered elsewhere it comes to ${money(silver)}, and the strongbox holds ${money(d.silver)}.` : `It would take ${money(silver)}, and the strongbox holds ${money(d.silver)}.`;
  for (const [g, n] of o.goods) {
    const all = n + (beside?.goods.get(g) ?? 0);
    if (inStore(d, g) < all) return i ? `${The(s, i)} has not the ${GOOD_NAME[g]} for it.` : `It would take ${someOf(all, g)}${beside?.goods.get(g) ? ', with what you have offered elsewhere' : ''}, and the stores hold ${inStore(d, g)}.`;
  }
  return null;
}

/** Why two houses could not swear a truce or a marriage as things stand. `me` is spoken to. */
function cannotSwear(s: GameState, t: Terms, house: number): string | null {
  if (t.truce && kinOf(s, 0, house)) return `You are kin until ${yearOf(kinOf(s, 0, house))}, and that is better than a truce.`;
  if (t.truce && truceOf(s, 0, house) - s.tick > YEAR) return `There is a truce between you already, until ${yearOf(truceOf(s, 0, house))}.`;
  if (!t.wed) return null;
  if (kinOf(s, 0, house)) return 'The two houses are joined already.';
  for (const i of [0, house]) {
    const last = Math.max(0, ...s.rivals!.weddings.filter(x => x.a === i || x.b === i).map(x => x.from));
    if (last && s.tick - last < WEDDING_EVERY) return `${i ? The(s, i) : 'Your house'} has nobody of an age to marry until ${yearOf(last + WEDDING_EVERY)}.`;
  }
  if (allSuits(s).some(x => (x.by === 0 && x.against === house) || (x.by === house && x.against === 0))) return 'Not while the two houses are at law.';
  return afield(s, house) ? 'Not while there are men in the field between you.' : null;
}

const alive = (s: GameState, house: number): string | null => {
  if (!s.rivals) return 'Nobody strikes such bargains in this dale.';
  if (!whole(house, 1, 3)) return 'There is no such house.';
  return s.rivals.seats[house].failed ? 'There is nobody left of that house.' : null;
};
/** Why this could not be offered to a house, or null. What it can see of the other's side it says; what it cannot, it finds out when it is taken. */
export function offerRefusal(s: GameState, house: number, raw: unknown): string | null {
  const no = alive(s, house);
  if (no) return no;
  const t = termsFrom(raw);
  if (!t) return 'Those are not terms.';
  const { gives, asks } = t;
  if (empty(gives) && empty(asks) && !t.truce && !t.wed) return 'There is nothing in it for anybody.';
  if (gives.silver && asks.silver) return 'Silver goes one way or the other.';
  if (gives.goods.some(g => asks.goods.some(q => q[0] === g[0]))) return 'You would be giving what you were asking for.';
  if (s.rivals!.bargains.some(b => b.from === 0 && b.to === house)) return `You have an offer before ${the(s, house)} already. Take it back first.`;
  if (gives.manor >= 0 && gives.manor === gives.lease) return 'It cannot be both sold and let.';
  if (asks.manor >= 0 && asks.manor === asks.lease) return 'It cannot be both bought and leased.';
  const mine = s.rivals!.bargains.filter(b => b.from === 0);
  for (const id of [gives.manor, gives.lease]) if (id >= 0) {
    if (mine.some(b => b.gives.manor === id || b.gives.lease === id)) return `You have offered ${manorsOf(s).manors[id]?.name ?? 'it'} to another house already.`;
    const cannot = cannotPass(s, id, 0, house);
    if (cannot) return cannot;
  }
  for (const id of [asks.manor, asks.lease]) if (id >= 0) { const cannot = cannotPass(s, id, house, 0); if (cannot) return cannot; }
  // Nothing is promised twice: what is in the offers already out is counted.
  const beside = { silver: 0, goods: new Map<Good, number>() };
  for (const b of mine) { const o = owes(b.gives, b.asks, b.wed); beside.silver += o.silver; for (const [g, n] of o.goods) beside.goods.set(g, (beside.goods.get(g) ?? 0) + n); }
  return cannotSwear(s, t, house) ?? cannotFind(s, 0, gives, asks, t.wed, beside);
}
/** The same bargain from the other side of the table. */
const turned = (b: Terms): Terms => ({ ...b, gives: b.asks, asks: b.gives });

function takeRefusal(s: GameState, b: Bargain): string | null {
  const no = alive(s, b.from);
  if (no) return no;
  for (const id of [b.gives.manor, b.gives.lease]) if (id >= 0) { const cannot = cannotPass(s, id, b.from, 0); if (cannot) return cannot; }
  for (const id of [b.asks.manor, b.asks.lease]) if (id >= 0) { const cannot = cannotPass(s, id, 0, b.from); if (cannot) return cannot; }
  return cannotSwear(s, b, b.from) ?? cannotFind(s, 0, b.asks, b.gives, false) ?? cannotFind(s, b.from, b.gives, b.asks, b.wed);
}

export function bargainRefusal(s: GameState, a: BargainOrder): string | null {
  if (a.type === 'OFFER') return offerRefusal(s, a.house, a.terms);
  if (a.type === 'BREAK') return alive(s, a.house) ?? (truceOf(s, 0, a.house) ? (feudOf(s, 0, a.house)?.judged ? 'It is before Percy. Nobody breaks a peace of his setting while he thinks.' : null) : 'There is no truce between you to break.');
  if (!s.rivals) return 'Nobody strikes such bargains in this dale.';
  const b = s.rivals.bargains.find(x => x.id === a.bargain);
  if (!b || (a.type === 'WITHDRAW' ? b.from !== 0 : b.to !== 0)) return 'There is no such offer.';
  return a.type === 'TAKE' ? takeRefusal(s, b) : null;
}

/** One house's side as it is said in a sentence, or an empty string. */
export function sideSays(s: GameState, x: BargainSide): string {
  const l = manorsOf(s).manors;
  const out = [
    ...(x.silver ? [money(x.silver)] : []), ...x.goods.map(([g, n]) => (n === 1 ? someOf(n, g) : `${n} loads of ${GOOD_NAME[g]}`)), ...(x.manor >= 0 ? [l[x.manor]?.name ?? 'a manor'] : []),
    ...(x.lease >= 0 ? [`${l[x.lease]?.name ?? 'a manor'} on lease for ${LEASE_YEARS} years at ${x.rent ? `${money(x.rent)} a year` : 'no rent'}`] : []),
  ];
  return out.length > 1 ? `${out.slice(0, -1).join(', ')} and ${out[out.length - 1]}` : out[0] ?? '';
}
/** A bargain in a sentence, to whoever is asked: "20s for Birker, and a truce for 3 years". */
export function bargainSays(s: GameState, t: Terms): string {
  const [g, a] = [sideSays(s, t.gives), sideSays(s, t.asks)];
  const goods = g && a ? `${g}, for ${a}` : g ? `${g}, for nothing` : a ? `nothing, for ${a}` : '';
  const sworn = [...(t.truce ? [`a truce for ${t.truce} ${t.truce === 1 ? 'year' : 'years'}`] : []), ...(t.wed ? ['a marriage between the houses'] : [])].join(' and ');
  if (!sworn) return goods;
  // Nothing is said to be for nothing when there is a word sworn for it.
  return g && a ? `${goods}, with ${sworn}` : g ? `${g} for ${sworn}` : a ? `${sworn}, for ${a}` : sworn;
}

function strike(s: GameState, b: Bargain): void {
  const giver = b.from;
  const sides: [number, number, BargainSide, BargainSide, boolean][] = [[giver, 0, b.gives, b.asks, b.wed], [0, giver, b.asks, b.gives, false]];
  for (const [from, to, x, other, feast] of sides) {
    const f = open(s, from);
    const d = open(s, to);
    if (x.silver) { pay(f, other.manor >= 0 || other.lease >= 0 ? 'land' : b.truce ? 'war' : 'gifts', x.silver); pay(d, 'received', x.silver); }
    for (const [g, n] of x.goods) send(f, d, g, n);
    const got = x.goods.reduce((n, g) => n + g[1], 0);
    if (got && !played(s, to)) { const v = s.rivals!; v.bought = (v.bought ?? [0, 0, 0, 0]).map((n, i) => (i === to ? n + got : n)); }
    if (feast) { pay(f, 'gifts', FEAST.silver); send(f, null, 'ale', FEAST.ale); }
  }
  // The land last: what is in its stores goes with it.
  for (const [from, to, x] of sides) {
    if (x.manor >= 0) { passTo(s, x.manor, to); gainedBy(s, to, b.wed ? 'married' : 'bought'); }
    if (x.lease >= 0) {
      if (x.rent) { pay(open(s, to), 'land', x.rent); pay(open(s, from), 'received', x.rent); }
      passTo(s, x.lease, to);
      gainedBy(s, to, 'leased');
      const lease = { manor: x.lease, of: from, rent: x.rent, until: s.tick + LEASE_YEARS * YEAR };
      if (to === 0) s.realm!.leases = [...s.realm!.leases, lease].sort((p, q) => p.manor - q.manor);
      else s.rivals!.leases = [...s.rivals!.leases, { ...lease, to }].sort((p, q) => p.manor - q.manor);
    }
  }
  if (b.truce || b.wed) makePeace(s, 0, giver);
  if (b.truce) pledgeWord(s, 'truces', 0, giver, s.tick + b.truce * YEAR);
  if (b.wed) {
    pledgeWord(s, 'weddings', 0, giver, s.tick + KIN_YEARS * YEAR);
    s.rivals!.truces = s.rivals!.truces.filter(x => !((x.a === 0 && x.b === giver) || (x.a === giver && x.b === 0)));
  }
}

/** An order that has not been refused, on a draft. */
export function bargainOrder(s: GameState, a: BargainOrder): void {
  s.realm = draftRealm(s.realm!);
  s.rivals = draftRivals(s.rivals!);
  const v = s.rivals;
  if (a.type === 'OFFER') {
    const t = termsFrom(a.terms)!;
    v.bargains.push({ ...t, id: v.next++, from: 0, to: a.house, at: s.tick, until: s.tick + OFFER_STANDS });
    sayTo(s, 0, `You offer ${the(s, a.house)} ${bargainSays(s, t)}.`);
    sayTo(s, a.house, `${The(s, 0, a.house)} offers you ${bargainSays(s, t)}. The offer stands for a season.`);
    return;
  }
  if (a.type === 'BREAK') {
    s.rivals.truces = v.truces.filter(x => !((x.a === 0 && x.b === a.house) || (x.a === a.house && x.b === 0)));
    raiseStanding(s, 0, -BREAK_COSTS);
    proclaim(s, [0, a.house], eye => `${The(s, 0, eye)} has broken the truce with ${the(s, a.house, eye)}, in front of everybody.`, 'bad');
    return;
  }
  const b = v.bargains.find(x => x.id === a.bargain)!;
  v.bargains = v.bargains.filter(x => x !== b);
  if (a.type === 'WITHDRAW') { sayTo(s, b.to, `${The(s, 0, b.to)} has taken back the offer of ${bargainSays(s, b)}.`); return; }
  if (a.type === 'REFUSE') { sayTo(s, b.from, `${The(s, 0, b.from)} will not have ${bargainSays(s, b)}.`, 'bad'); return; }
  strike(s, b);
  proclaim(s, [b.from, 0], eye => `${The(s, b.from, eye)} and ${the(s, 0, eye)} have struck a bargain: ${bargainSays(s, b)}.`, 'good');
}

// ---------------------------------------------------------------------------------------------
// What a computer's house says to an offer. Every figure is of what anybody can see: the ground, what stands on it, how many households a house has, what
// each has done to the other, who is ahead, and the packmen's prices.

export interface PriceLine { text: string; pence: number }
export interface Price {
  /** What it would have by it, and what it would be out by it, line by line, as the house reckons them. */
  has: PriceLine[];
  out: PriceLine[];
  /** What the first must come to. */
  wants: number;
  takes: boolean;
  /** The reason, in a sentence, either way. */
  says: string;
}
/** What a manor is put at: the bare ground, and something for all that stands on it. */
export function landWorth(s: GameState, id: number): number {
  const on = standing(s, id);
  return manorsOf(s).manors[id].worth + on.homes * 120 + on.buildings * 30;
}
/** A computer's house sells land at three times that, and gives what the bare ground is worth for it and nothing for huts put up to be sold. A lease wants an eighth of it a year. */
export const SELLS_AT = 300;
/** Loads it will take of everybody together in a season, and only of what it is short of; and what it gives, in a hundredth part of the packmen's price. */
export const TAKES_A_SEASON = 3;
export const GOODS_AT = 50;
/** How many loads of a good a house has a use for beyond what is in its stores. What it eats is one good to it, whichever it is. */
function shortOf(d: GameState, g: Good): number {
  const h = homesIn(d);
  if (FOOD.includes(g)) return Math.max(0, h - foodInStore(d));
  const wants: Partial<Record<Good, number>> = { oats: h, peat: Math.ceil((h * 4) / 5), timber: 10, boards: 10, stone: 12, ale: Math.ceil(h / 5), tools: 1, arms: 2 };
  return Math.max(0, (wants[g] ?? 0) - inStore(d, g));
}
/** Of goods offered to a house, the loads it would pay for, good by good. */
export function usesFor(s: GameState, me: number, goods: readonly (readonly [Good, number])[]): number[] {
  const d = dales(s)[me];
  let room = Math.max(0, TAKES_A_SEASON - (s.rivals!.bought?.[me] ?? 0));
  let food = 0;
  return goods.map(([g, n]) => {
    const k = Math.min(n, room, Math.max(0, shortOf(d, g) - (FOOD.includes(g) ? food : 0)));
    if (FOOD.includes(g)) food += k;
    room -= k;
    return k;
  });
}
export const LET_AT = 8;
/** So long before the end of a match a computer's house sells no more land: there would be no time to lay the silver out again. */
export const KEEPS_LAND = 2 * YEAR;
const endsAt = (s: GameState): number => (s.setup.rivals ?? 0) * YEAR + 2 * SEASON;
/** Pence for a year of peace, of a house that has as many people as you or more, and of one that has fewer. */
export const PEACE_YEAR = { greater: 120, lesser: 48 } as const;

/** What a house of the computer's would say to these terms, put to it by house 0. Null when a person must answer for himself. `ahead`: you hold the most land, and the match is half gone (rivals.ts, `leads`). */
export function priceOf(s: GameState, house: number, t: Terms, ahead: boolean): Price | null {
  if (!s.rivals || played(s, house)) return null;
  return reckon(s, house, 0, turned(t), ahead);
}
/** From the point of view of house `me`: `t.gives` is what it would hand over. */
export function reckon(s: GameState, me: number, other: number, t: Terms, ahead: boolean): Price {
  const has: PriceLine[] = [];
  const out: PriceLine[] = [];
  const no = (says: string): Price => ({ has, out, wants: 0, takes: false, says });
  const l = manorsOf(s).manors;
  const d = dales(s)[me];
  const him = dales(s)[other];
  const Me = The(s, me);
  if (t.asks.silver) has.push({ text: 'Silver', pence: t.asks.silver });
  const uses = usesFor(s, me, t.asks.goods);
  t.asks.goods.forEach(([g, n], i) => has.push({ text: `${n} of ${GOOD_NAME[g]}, ${uses[i] === n ? 'at half the packmen’s price' : uses[i] ? `of which it has a use for ${uses[i]}, at half the packmen’s price` : 'which it has no use for'}`, pence: Math.floor((uses[i] * PRICE[g] * GOODS_AT) / 100) }));
  const spare = t.asks.goods.filter(([, n], i) => uses[i] < n).map(([g]) => GOOD_NAME[g]);
  if (t.asks.manor >= 0) has.push({ text: `${l[t.asks.manor].name}, at the worth of the bare ground`, pence: l[t.asks.manor].worth });
  if (t.gives.silver) out.push({ text: 'Silver', pence: t.gives.silver });
  for (const [g, n] of t.gives.goods) out.push({ text: `${n} of ${GOOD_NAME[g]}, at half as much again as the packmen give`, pence: Math.ceil((n * PRICE[g] * 3) / 2) });
  if (t.gives.manor >= 0) out.push({ text: `${l[t.gives.manor].name}, at three times what it is worth`, pence: Math.floor((landWorth(s, t.gives.manor) * SELLS_AT) / 100) });
  const f = feudOf(s, me, other);
  const owed = f ? owedTo(f) * ((f.of ?? 0) === other ? 1 : -1) : 0;
  const greater = homesIn(d) >= homesIn(him);
  const years = t.wed ? KIN_YEARS : t.truce;
  if (years) {
    // Years in which nobody may ride are not peace that anybody has to be paid for.
    const paid = Math.max(0, years * YEAR - Math.max(0, MATCH_WAR_FROM - s.tick));
    out.push({ text: `${years === 1 ? 'A year' : `${years} years`} of peace with you${s.tick < MATCH_WAR_FROM ? `, counted from Lady Day ${yearOf(MATCH_WAR_FROM)}, since nobody may ride before` : ''}, at ${money(greater ? PEACE_YEAR.greater : PEACE_YEAR.lesser)} a year to a house with ${greater ? 'no more' : 'more'} people than its own`, pence: Math.ceil((paid * (greater ? PEACE_YEAR.greater : PEACE_YEAR.lesser)) / YEAR) });
    if (owed > 0) out.push({ text: 'What you have done to it, over what it has done to you', pence: owed });
  }
  const sum = (x: PriceLine[]) => x.reduce((n, q) => n + q.pence, 0);
  const wants = Math.ceil((sum(out) * MARGIN[s.setup.difficulty]) / 100);
  const told = (says: string): Price => ({ has, out, wants, takes: false, says });
  if (t.asks.lease >= 0) return no(`${Me} pays rent to nobody.`);
  if (t.gives.manor >= 0 && s.tick > endsAt(s) - KEEPS_LAND) return no(`${Me} will part with no land so near the end. Silver wins nothing.`);
  if (ahead && (years || t.gives.manor >= 0 || t.gives.lease >= 0)) return no(`${Me} will part with no land to whoever is ahead, and swear nothing to him.`);
  if ((years || t.gives.lease >= 0) && standingWith(s, other) < WORD_NEEDS) return no(`${Me} does not take the word of a house that stands at ${standingWith(s, other)} with Percy. It would have to be ${WORD_NEEDS}.`);
  if (t.gives.manor >= 0 && d.holds!.length <= 2) return no(`${Me} has too little land to part with any.`);
  if (t.gives.lease >= 0 && t.gives.rent * LET_AT < landWorth(s, t.gives.lease)) return no(`${Me} would want ${money(Math.ceil(landWorth(s, t.gives.lease) / LET_AT))} a year for ${l[t.gives.lease].name}.`);
  for (const [g] of t.gives.goods) if (FOOD.includes(g) && inStore(d, g) - (t.gives.goods.find(q => q[0] === g)![1]) < homesIn(d)) return no(`${Me} has none to spare of ${GOOD_NAME[g]}.`);
  if (sum(has) < wants) return told(`${Me} would want ${money(wants)} or its worth, and this comes to ${money(sum(has))}.${spare.length ? ` It has no use for ${s.rivals!.bought?.[me] ? 'more ' : 'so much '}${spare.length > 1 ? `${spare.slice(0, -1).join(', ')} or ${spare[spare.length - 1]}` : spare[0]}.` : ''}`);
  return { has, out, wants, takes: true, says: `${Me} would shake hands on it.` };
}
