/**
 * The computer in a seat of Rivals. It runs its dale by the planner every neighbour has (plan.ts) and plays for land by the orders and refusals a person
 * has, sitting where a person would sit (rivalsswap.ts). It has no silver, goods or knowledge that a person in its place would not have, and what its men
 * would meet with on a raid it is told as a person is. Difficulty is how often it looks, what it dares and what it keeps by it, and nothing else.
 */
import { homesIn } from './growth';
import { FREEHOLD, WASTE, manorsOf } from './land';
import { inStore } from './logistics';
import { processAction, refusal } from './orders';
import { growTurn } from './plan';
import { COUNSEL_COST, SUIT_COST, SUIT_TERMS, WALL_STONE, askingPrice, borders, oddsOf, priceOf, wallFee } from './realm';
import { leader } from './rivals';
import { allSuits, bargainRefusal, noTerms, priceOf as priceOfTerms, reckon } from './rivalsbargain';
import { bare, sitAt } from './rivalsswap';
import { MATCH_WAR_FROM, feudOf, kinOf, truceOf } from './rivalswar';
import { played } from './rivalsseat';
import { GOODS, SEASON, YEAR, seasonOf } from './rules';
import { levyForecast, mostMen, raidForecast, raidTargets } from './war';
import { count, noMen } from './warrules';
import { foodInStore } from './tick';
import { owedTo } from './warpeace';
import type { Terms } from './rivalstypes';
import type { Difficulty, GameAction, GameState, Memo, Men } from './types';

export interface Skill {
  /** Ticks between its looks at its dale. */
  looks: number;
  /** Silver it keeps by it when it buys land. */
  keep: number;
  /** Ticks land is for sale before it stirs itself. */
  slow: number;
  /** Goes to law where the chance is so many in a hundred. Nought: never. */
  sues: number;
  /** Has a serjeant when it can pay for one. */
  counsel: boolean;
  /** Rides out against another house where the chance is so many in a hundred, once in so many ticks. Nought: never. */
  raids: number;
  rests: number;
  /** Walls in waste when it has so many households to a manor. */
  crowd: number;
  /** Households in a hundred it would have paying rent in silver, over the third that any steward has: silver is land. */
  rents: number;
}
export const SKILL: Record<Difficulty, Skill> = {
  gentle: { looks: 200, keep: 400, slow: 700, sues: 0, counsel: false, raids: 0, rests: 0, crowd: 3, rents: 0 },
  fair: { looks: 150, keep: 280, slow: 400, sues: 46, counsel: false, raids: 80, rests: 3 * YEAR, crowd: 2, rents: 40 },
  hard: { looks: 100, keep: 140, slow: 50, sues: 40, counsel: true, raids: 70, rests: 2 * YEAR, crowd: 0, rents: 50 },
};

/** What a house does for land at one look, asked and ordered as house 0. */
export function playForLand(s: GameState, memo: Memo, k: Skill): GameState {
  if (!s.realm || !s.rivals || s.status !== 'active') return s;
  const order = (a: GameAction) => { if (refusal(s, a) !== null) return false; s = processAction(s, a); return true; };
  const l = manorsOf(s);
  const r = s.realm;
  const h = homesIn(s);
  if (k.rents && s.buildings.reduce((n, b) => n + (b.tenure === 'customary' ? b.homes : 0), 0) * 100 < h * k.rents) {
    const b = s.buildings.find(x => x.kind === 'cottage' && x.tenure === 'cottar' && x.adults >= 3 && x.homes >= Math.min(x.level, 2) && refusal(s, { type: 'TENURE', id: x.id, tenure: 'customary' }) === null);
    if (b) order({ type: 'TENURE', id: b.id, tenure: 'customary' });
  }
  // What a suit in hand will want is not there to be spent.
  const fees = feesDue(s, 0);
  k = { ...k, keep: k.keep + fees };
  const near = l.manors.filter(x => r.owner[x.id] !== 0 && borders(l, s.holds!, x.id));
  const price = (id: number) => (r.owner[id] > 0 ? askingPrice(s, id) : priceOf(s, id));
  // The best of what is for sale, and it waits for that rather than spend on less when it is most of the way there.
  const sale = near.filter(x => (r.owner[x.id] === FREEHOLD && r.sale.some(q => q.manor === x.id && 2 * YEAR - (q.until - s.tick) >= k.slow)) || (r.owner[x.id] > 0 && r.houses[r.owner[x.id] - 1].failed)).sort((p, q) => q.worth - p.worth || p.id - q.id);
  for (const x of sale) if (s.silver >= price(x.id) + k.keep && order({ type: 'BUY', manor: x.id })) return s;
  const saving = sale.length > 0 && k.keep < 400 && s.silver * 2 > price(sale[0].id);
  if (!saving && homesIn(s) >= s.holds!.length * k.crowd) for (const x of near.filter(q => r.owner[q.id] === WASTE).sort((p, q) => q.worth - p.worth || p.id - q.id)) {
    if (s.silver >= wallFee(s, x.id) + (k.keep - fees) / 2 + fees && inStore(s, 'stone') >= WALL_STONE && order({ type: 'WALL', manor: x.id })) break;
  }
  // Stone for the next wall, from the packmen if it must be.
  if (!saving && s.silver > k.keep + 300 && inStore(s, 'stone') < WALL_STONE + 4 && near.some(q => r.owner[q.id] === WASTE)) order({ type: 'TRADE', good: 'stone', sell: 40, buy: WALL_STONE + 6 });
  if (k.sues && s.silver >= SUIT_COST * SUIT_TERMS + k.keep) {
    const odds = (id: number) => oddsOf(s, { manor: id, by: 0, against: r.owner[id], counsel: k.counsel });
    const x = near.filter(q => refusal(s, { type: 'SUE', manor: q.id }) === null && odds(q.id) >= k.sues && q.worth > SUIT_COST * 2).sort((p, q) => q.worth * odds(q.id) - p.worth * odds(p.id) || p.id - q.id)[0];
    if (x) order({ type: 'SUE', manor: x.id });
  }
  for (const x of r.suits) if (k.counsel && !x.counsel && s.silver > COUNSEL_COST * 2 + k.keep) order({ type: 'COUNSEL', manor: x.manor, on: true });
  return k.raids ? rideOut(s, memo, k) : s;
}

/** So many men, bills before bows. */
function some(s: GameState, n: number): Men {
  const most = mostMen(s);
  const men = noMen();
  men.bill = Math.min(n, most.bill);
  men.bow = Math.min(n - men.bill, most.bow);
  return men;
}
/** Against whoever holds the most land of those it has no peace with, when the chance is good and the corn is not standing. */
function rideOut(s: GameState, memo: Memo, k: Skill): GameState {
  const w = s.war!;
  if (seasonOf(s.tick) === 2 || (memo.rode ?? -99999) > s.tick - k.rests || w.bands.some(b => b.side === 0 || b.against === 0) || s.guard!.shut || foodInStore(s) * 2 < homesIn(s)) return s;
  const order = (a: GameAction) => { if (refusal(s, a) !== null) return false; s = processAction(s, a); return true; };
  const foes = [1, 2, 3].filter(h => !s.realm!.houses[h - 1].failed && !truceOf(s, 0, h) && !kinOf(s, 0, h)).sort((p, q) => s.realm!.houses[q - 1].dale.holds!.length - s.realm!.houses[p - 1].dale.holds!.length || p - q);
  const men = count(s.guard!.men) ? s.guard!.men : some(s, Math.min(14, 6 + Math.floor(homesIn(s) / 5)));
  if (count(men) < 6) return s;
  // It thinks of it once a season, and not at every look: most houses are not worth the ride.
  if ((memo.mused ?? -99999) > s.tick - SEASON) return s;
  memo.mused = s.tick;
  // One house at a time, turn about, for the ways there are long to look out.
  const house = foes[Math.floor(s.tick / SEASON) % Math.max(1, foes.length)];
  if (!house) return s;
  for (const x of raidTargets(s, house).slice(0, 2)) {
    const f = raidForecast(s, house, x.id, men, 'lift');
    if (!f || f.odds < k.raids || f.beasts + f.loot.reduce((n, g) => n + g[1], 0) < 5) continue;
    if (!count(s.guard!.men) && ((levyForecast(s, men, null)?.harvest ?? 0) > 2 || !order({ type: 'LEVY', men, manors: null }))) return s;
    if (order({ type: 'RAID', house, target: x.id, men, aim: 'lift' })) memo.rode = s.tick; else order({ type: 'STAND_DOWN' });
    return s;
  }
  return s;
}

/** What a house would offer the others, when it has something to ask of them: at most one thing at a look. */
export function makeOffers(s: GameState, memo: Memo, k: Skill): GameState {
  if (!s.rivals || (memo.offered ?? -99999) > s.tick - YEAR) return s;
  const l = manorsOf(s);
  const ahead = leader(s);
  const put = (house: number, t: Terms): boolean => {
    // Nothing is put to a house of the computer's that it would not take, nor to anybody that this house would not take itself.
    if (refusal(s, { type: 'OFFER', house, terms: t }) !== null) return false;
    if (!played(s, house) && !priceOfTerms(s, house, t, ahead === 0)?.takes) return false;
    s = processAction(s, { type: 'OFFER', house, terms: t });
    memo.offered = s.tick;
    return true;
  };
  const others = [1, 2, 3].filter(h => !s.realm!.houses[h - 1].failed);
  // A feud in which it has had the worst of it, or as bad as it gave.
  for (const h of others) {
    const f = feudOf(s, 0, h);
    if (h === ahead || !f || f.heat < 15 || owedTo(f) > 0 || truceOf(s, 0, h)) continue;
    if (put(h, { ...noTerms(), truce: 3 })) return s;
  }
  // The same thing is not asked again for two years: whoever would not have it then will not have it now.
  const asked = (what: string) => (memo[`ask:${what}`] ?? -99999) > s.tick - 2 * YEAR;
  const once = (what: string, house: number, t: Terms) => { if (asked(what) || !put(house, t)) return false; memo[`ask:${what}`] = s.tick; return true; };
  // Peace with whoever has a good many more people than it, now that there are raids to be had, and it will pay for it.
  if (s.tick >= MATCH_WAR_FROM) for (const h of others.slice().sort((p, q) => homesIn(s.realm!.houses[q - 1].dale) - homesIn(s.realm!.houses[p - 1].dale) || p - q)) {
    if (h === ahead || homesIn(s.realm!.houses[h - 1].dale) < homesIn(s) + 5 || truceOf(s, 0, h) || kinOf(s, 0, h)) continue;
    const t = { ...noTerms(), truce: 3 };
    t.gives.silver = played(s, h) ? 120 : priceOfTerms(s, h, t, ahead === 0)?.wants ?? 0;
    if (t.gives.silver * 4 <= s.silver && once(`peace${h}`, h, t)) return s;
  }
  // Bread, when there is not a load to a household, of whoever has people enough to have some.
  const food = foodInStore(s);
  if (food * 2 < homesIn(s) && s.silver > 300 && !asked('bread')) for (const h of others) { const t = noTerms(); t.asks.goods = [['bread', 6]]; t.gives.silver = 6 * 36; if (once('bread', h, t)) return s; }
  // Land of another's that lies against its own, for what it would think a good price.
  if (s.silver > k.keep + 900) for (const x of l.manors.filter(q => s.realm!.owner[q.id] > 0 && q.seat < 0 && borders(l, s.holds!, q.id)).sort((p, q) => q.worth - p.worth || p.id - q.id)) {
    const house = s.realm!.owner[x.id];
    const t = noTerms();
    t.asks.manor = x.id;
    t.gives.silver = s.silver - k.keep;
    const fair = reckon(s, 0, house, t, false).has.reduce((n, q) => n + q.pence, 0);
    t.gives.silver = Math.floor(Math.min(fair, t.gives.silver) / 12) * 12;
    if (t.gives.silver >= fair / 2 && once(`land${x.id}`, house, t)) return s;
  }
  return s;
}

/** What a house has still to find for a suit it has brought, to the last quarter day of it. */
export const feesDue = (s: GameState, i: number): number => allSuits(s).reduce((n, x) => n + (x.by === i ? (SUIT_TERMS - x.heard) * SUIT_COST : 0), 0);
/** The dale run with that much put by: the steward does not see it, and the packmen bring nothing but bread while there is little over. */
export function careful(d: GameState, fees: number, memo: Memo, looks: number): GameState {
  if (!fees) return growTurn(d, memo, looks, true);
  const by = Math.min(fees, d.silver);
  let n = growTurn({ ...d, silver: d.silver - by }, memo, looks, true);
  n = { ...n, silver: n.silver + by };
  if (n.silver < fees + 240) for (const g of GOODS) if (g !== 'bread' && n.trade[g].buy) n = processAction(n, { type: 'TRADE', good: g, sell: n.trade[g].sell, buy: 0 });
  return n;
}

/** The computer's house, at one of the court's looks. The state it is given is new, and the match in it a draft. */
export function takeTurn(from: GameState, i: number): GameState {
  let s = from;
  const k = SKILL[s.setup.difficulty];
  const memo = s.rivals!.seats[i].memo;
  // Whatever has been put to it is answered at the next look but one.
  const mine = s.rivals!.bargains.filter(b => b.to === i && s.tick - b.at >= 60);
  // Whoever looks first after the packmen have been has first choice of what is for sale, so the turn goes round with the seasons and the years.
  const thinks = s.tick % k.looks === ((i + Math.floor(s.tick / SEASON) + Math.floor(s.tick / YEAR)) * 50) % k.looks;
  if (!mine.length && !thinks) return s;
  if (thinks) {
    const w = s.war!;
    if (w.bands.some(b => b.against === i && b.seen > 0) || [0, 1, 2, 3].some(h => h !== i && (feudOf(s, i, h)?.heat ?? 0) > 0)) memo.raided = s.tick;
    if (s.tick >= YEAR) memo.armed = s.tick;
    const was = i ? s.realm!.houses[i - 1].dale : bare(s);
    const grown = careful(was, feesDue(s, i), memo, k.looks);
    // Old accounts are nobody's business, and would only fill the save.
    const d = { ...grown, accounts: grown.accounts.slice(-1) };
    if (i) s.realm!.houses[i - 1].dale = d;
    else s = { ...d, setup: s.setup, realm: s.realm, war: s.war, rivals: s.rivals };
    for (const m of Object.keys(memo)) if (memo[m] < s.tick - 4800) delete memo[m];
  }
  let v = sitAt(s, i);
  const kept = { ...memo };
  const ahead = leader(v);
  for (const b of v.rivals!.bargains.filter(x => x.to === 0 && s.tick - x.at >= 60)) {
    const takes = bargainRefusal(v, { type: 'TAKE', bargain: b.id }) === null && reckon(v, 0, b.from, { ...b, gives: b.asks, asks: b.gives }, ahead === b.from).takes;
    v = processAction(v, { type: takes ? 'TAKE' : 'REFUSE', bargain: b.id });
  }
  if (thinks) v = makeOffers(playForLand(v, kept, k), kept, k);
  v = { ...v, rivals: { ...v.rivals!, seats: v.rivals!.seats.map((x, n) => (n ? x : { ...x, memo: kept })) } };
  return sitAt(v, i);
}
