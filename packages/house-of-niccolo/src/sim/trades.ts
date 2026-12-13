/**
 * Trade reads for the player's market, cargo and route views: where a good fetches most, the best
 * loads a train or ship could carry from a city, what a cargo would fetch, and what a route earns
 * a loop. All at today's prices (every market's price is public in this game, so none is stale),
 * with the dealing spread and the price moving under the deal itself, and the keep (and any sea
 * passage) of the days on the road taken off. Pure: no dice, no writes; nothing the simulation
 * decides reads it.
 */
import { CITY, GOOD_IDS, UNIT, WORKSHOP } from './content';
import { bestEdge, cityOpen, findPath } from './map';
import { affordable, buyCost, cityTrading, sellProceeds, spread } from './market';
import { purse } from './actions';
import { costPerLoad, routeKeyOf } from './ledger';
import type { CityId, GameState, GoodId, RouteStop, Unit, UnitKind } from './types';
import { saleBanned } from './variety';
import { cargoTotal } from './world';

/** A journey as a unit would make it: its days, and what its keep and any sea passage cost. */
export interface Journey {
  days: number;
  cost: number;
  passage: boolean;
}

/** The road a unit of this kind would take from one city to another (as MOVE takes it), or null. */
export function journey(s: GameState, kind: UnitKind, from: CityId, to: CityId, guards = false): Journey | null {
  const p = findPath(s, 'player', kind, from, to);
  if (!p) return null;
  const keep = UNIT[kind].upkeep + (guards ? 1.2 : 0);
  let cost = 0;
  let passage = false;
  let at = from;
  for (const next of p.path) {
    const leg = bestEdge(kind, at, next);
    if (!leg) return null;
    cost += leg.days * (keep + (leg.passage ? 3 : 0));
    passage ||= leg.passage;
    at = next;
  }
  return { days: p.days, cost, passage };
}

/** Every open city's road from `from` for a unit of this kind (null where there is none), once. */
export type Roads = Map<CityId, Journey | null>;
export function roadsFrom(s: GameState, kind: UnitKind, from: CityId, guards = false): Roads {
  const out: Roads = new Map();
  for (const city of Object.keys(s.cities)) {
    if (city === from) out.set(city, { days: 0, cost: 0, passage: false });
    else if (cityOpen(s, 'player', city)) out.set(city, journey(s, kind, from, city, guards));
  }
  return out;
}

/** True when the house may sell this good in this city today. */
export function canSellIn(s: GameState, city: CityId, good: GoodId): boolean {
  return !!s.cities[city]?.market[good] && cityOpen(s, 'player', city) && cityTrading(s, city) && !saleBanned(s, city, good);
}

/** Goods the house's own works make, by good: the cities whose workshop makes it. */
export function producedByHouse(s: GameState): Partial<Record<GoodId, CityId[]>> {
  const out: Partial<Record<GoodId, CityId[]>> = {};
  for (const b of s.buildings) {
    if (b.owner !== 'player' || b.kind !== 'workshop') continue;
    const wk = CITY[b.city]?.workshop;
    if (!wk) continue;
    for (const g of Object.keys(WORKSHOP[wk].outputs) as GoodId[]) (out[g] ??= []).push(b.city);
  }
  return out;
}

/** One place to sell `qty` of a good: what it fetches there, the road, and what is left after it. */
export interface SaleOption {
  city: CityId;
  qty: number;
  /** Ducats the sale fetches, spread and the price's fall under it included. */
  proceeds: number;
  each: number;
  days: number;
  /** The road's keep and passage. */
  travel: number;
  /** proceeds - travel. */
  net: number;
}

/**
 * The best places to sell `qty` of a good carried by a unit of this kind from `from` (the city
 * itself included, at no travel), best first by what is left after the road's costs.
 */
export function salesFor(
  s: GameState, kind: UnitKind, from: CityId, good: GoodId, qty: number, guards = false, roads?: Roads,
): SaleOption[] {
  if (qty <= 0) return [];
  const out: SaleOption[] = [];
  for (const city of Object.keys(s.cities)) {
    if (!canSellIn(s, city, good)) continue;
    const j = city === from ? { days: 0, cost: 0, passage: false } : roads ? roads.get(city) ?? null : journey(s, kind, from, city, guards);
    if (!j) continue;
    const e = s.cities[city].market[good]!;
    const proceeds = sellProceeds(e, qty, spread(s, 'player', city));
    out.push({ city, qty, proceeds, each: proceeds / qty, days: j.days, travel: j.cost, net: proceeds - j.cost });
  }
  return out.sort((a, b) => b.net - a.net || a.days - b.days || (a.city < b.city ? -1 : 1));
}

/** A load worth carrying: buy `qty` of `good` here, sell it at `to`. */
export interface TradeIdea {
  good: GoodId;
  from: CityId;
  to: CityId;
  qty: number;
  /** What buying the load costs here, spread included. */
  cost: number;
  proceeds: number;
  days: number;
  travel: number;
  /** proceeds - cost - travel: the profit of the run at today's prices. */
  profit: number;
  perDay: number;
}

/**
 * The best loads a unit of this kind could carry from `city` with `room` free and `cash` to spend:
 * one idea per good (its best market), best first by profit a day on the road. Only profitable
 * ones; at most `limit`.
 */
export function tradeIdeas(
  s: GameState, kind: UnitKind, city: CityId, room: number, cash: number, limit = 3, guards = false,
): TradeIdea[] {
  if (room <= 0 || !cityOpen(s, 'player', city) || !cityTrading(s, city)) return [];
  const sp = spread(s, 'player', city);
  const roads = roadsFrom(s, kind, city, guards);
  const ideas: TradeIdea[] = [];
  for (const good of GOOD_IDS) {
    const e = s.cities[city].market[good];
    if (!e) continue;
    const qty = affordable(e, cash, sp, room);
    if (qty <= 0) continue;
    const cost = buyCost(e, qty, sp);
    let best: TradeIdea | null = null;
    for (const o of salesFor(s, kind, city, good, qty, guards, roads)) {
      if (o.city === city) continue;
      const profit = o.net - cost;
      const perDay = profit / Math.max(1, o.days);
      if (!best || perDay > best.perDay) {
        best = { good, from: city, to: o.city, qty, cost, proceeds: o.proceeds, days: o.days, travel: o.travel, profit, perDay };
      }
    }
    if (best && best.profit >= 1) ideas.push(best);
  }
  return ideas.sort((a, b) => b.perDay - a.perDay || b.profit - a.profit).slice(0, limit);
}

/** The ideas for one of the player's units standing in a city, with its room and the house's purse. */
export function ideasForUnit(s: GameState, u: Unit, limit = 3): TradeIdea[] {
  if (!u.at || !UNIT[u.kind].capacity) return [];
  const room = UNIT[u.kind].capacity - cargoTotal(u.cargo);
  return tradeIdeas(s, u.kind, u.at, room, purse(s), limit, u.guards);
}

/** One good of a market seen from the city: its price here and where it fetches most. */
export interface MarketRow {
  good: GoodId;
  buy: number;
  sell: number;
  stock: number;
  /** The open market that pays most for a load bought here (null if none pays more than here). */
  best: { city: CityId; each: number; days: number } | null;
  /** best.each less the price here, a load: the margin before the road's keep. */
  margin: number;
  /** What a lot (`lot` loads) carried to `best` leaves a day on the road, keep paid (0 if none). */
  perDay: number;
}

/**
 * Each good of a city's market at today's prices, with the dearest open market a unit of this kind
 * could take a lot of `lot` loads to (by what it leaves a day on the road), best opportunity first.
 */
export function marketRows(s: GameState, city: CityId, kind: UnitKind = 'mule', lot = 10): MarketRow[] {
  const cs = s.cities[city];
  const sp = spread(s, 'player', city);
  const roads = roadsFrom(s, kind, city);
  const rows: MarketRow[] = [];
  for (const good of GOOD_IDS) {
    const e = cs.market[good];
    if (!e) continue;
    const q = Math.max(1, Math.min(lot, Math.floor(e.stock) - 1));
    const buy = e.stock >= 1 ? buyCost(e, 1, sp) : Infinity;
    const sell = sellProceeds(e, 1, sp);
    const lotBuy = e.stock > q ? buyCost(e, q, sp) / q : buy;
    // The best market for a lot bought here: most left a day on the road, keep and passage paid.
    let best: MarketRow['best'] = null;
    let bestScore = 0;
    if (Number.isFinite(lotBuy)) {
      for (const o of salesFor(s, kind, city, good, q, false, roads)) {
        if (o.city === city) continue;
        const score = (o.net - lotBuy * q) / Math.max(1, o.days);
        if (score > bestScore) { bestScore = score; best = { city: o.city, each: o.each, days: o.days }; }
      }
    }
    const margin = best ? best.each - lotBuy : -Infinity;
    rows.push({ good, buy, sell, stock: Math.floor(e.stock), best, margin, perDay: bestScore });
  }
  return rows.sort((a, b) => b.perDay - a.perDay || (a.good < b.good ? -1 : 1));
}

/** One good aboard: what it cost, what it fetches here, and the best place to take it. */
export interface CargoRow {
  good: GoodId;
  qty: number;
  /** What the loads cost a load, when the house bought them (null if not known). */
  each: number | null;
  /** What they would fetch where the unit stands (null if it is on the road or cannot sell them here). */
  here: number | null;
  /** The best market by what is left after the road (may be where it stands). */
  best: SaleOption | null;
}

export function cargoRows(s: GameState, u: Unit): CargoRow[] {
  const origin = u.at ?? u.to;
  const roads = origin ? roadsFrom(s, u.kind, origin, u.guards) : undefined;
  const rows: CargoRow[] = [];
  for (const good of GOOD_IDS) {
    const qty = u.cargo[good] ?? 0;
    if (qty <= 0) continue;
    const basis = costPerLoad(s, routeKeyOf(u.id, u.at ?? ''), good);
    const here = u.at && canSellIn(s, u.at, good) ? sellProceeds(s.cities[u.at].market[good]!, qty, spread(s, 'player', u.at)) : null;
    // Where to take them: the most gained over selling here, a day on the road (here if nowhere gains).
    let best: SaleOption | null = null;
    if (origin) {
      const opts = salesFor(s, u.kind, origin, good, qty, u.guards, roads);
      const base = here ?? 0;
      let score = 0;
      for (const o of opts) {
        if (o.city === u.at) continue;
        const sc = (o.net - base) / Math.max(1, o.days);
        if (sc > score) { score = sc; best = o; }
      }
      if (!best) best = opts[0] ?? null;
    }
    rows.push({ good, qty, each: basis?.each ?? null, here, best });
  }
  return rows;
}

/** What a route earns a loop at today's prices: each stop's buying valued where the route sells it. */
export interface RouteEstimate {
  days: number;
  /** Bought and sold in the loop, keep and passage. */
  bought: number;
  sold: number;
  travel: number;
  profit: number;
  perDay: number;
  /** The loop's goods: where each is bought and sold. */
  legs: { good: GoodId; qty: number; buyAt: CityId; sellAt: CityId }[];
}

/**
 * Estimate one loop of a route for a unit of this kind with `capacity` loads: every buy order filled
 * (as room allows, cash not counted) and sold at the next stop that sells it. Null for fewer than
 * two stops or a stop that cannot be reached.
 */
export function routeEstimate(s: GameState, kind: UnitKind, stops: RouteStop[], guards = false): RouteEstimate | null {
  if (stops.length < 2) return null;
  const cap = UNIT[kind].capacity;
  let days = 0;
  let travel = 0;
  for (let i = 0; i < stops.length; i++) {
    const a = stops[i].city;
    const b = stops[(i + 1) % stops.length].city;
    if (a === b) continue;
    const j = journey(s, kind, a, b, guards);
    if (!j) return null;
    days += j.days;
    travel += j.cost;
  }
  let bought = 0;
  let sold = 0;
  const legs: RouteEstimate['legs'] = [];
  for (let i = 0; i < stops.length; i++) {
    let room = cap;
    for (const o of stops[i].buy) {
      const e = s.cities[stops[i].city].market[o.good];
      if (!e) continue;
      // Where the route sells it next.
      let sellAt: CityId | null = null;
      for (let k = 1; k <= stops.length; k++) {
        const st = stops[(i + k) % stops.length];
        if (st.sell.some(x => x.good === o.good)) { sellAt = st.city; break; }
      }
      if (!sellAt) continue;
      const se = s.cities[sellAt].market[o.good];
      if (!se) continue;
      const qty = Math.min(o.qty, room, Math.max(0, Math.floor(e.stock) - 1));
      if (qty <= 0) continue;
      room -= qty;
      bought += buyCost(e, qty, spread(s, 'player', stops[i].city));
      sold += sellProceeds(se, qty, spread(s, 'player', sellAt));
      legs.push({ good: o.good, qty, buyAt: stops[i].city, sellAt });
    }
  }
  const profit = sold - bought - travel;
  return { days, bought, sold, travel, profit, perDay: profit / Math.max(1, days), legs };
}

/**
 * The good worth carrying back from `to` to `from` for a unit of this kind with a full hold (cash
 * not counted): the most profit at today's prices, or null when nothing pays the way back.
 */
export function returnLoad(s: GameState, kind: UnitKind, to: CityId, from: CityId, not?: GoodId): GoodId | null {
  if (!cityOpen(s, 'player', to) || !cityOpen(s, 'player', from)) return null;
  const cap = UNIT[kind].capacity;
  let best: { good: GoodId; gain: number } | null = null;
  for (const good of GOOD_IDS) {
    if (good === not) continue;
    const e = s.cities[to].market[good];
    if (!e || !canSellIn(s, from, good)) continue;
    const qty = Math.min(cap, Math.floor(e.stock) - 1);
    if (qty <= 0) continue;
    const gain = sellProceeds(s.cities[from].market[good]!, qty, spread(s, 'player', from)) - buyCost(e, qty, spread(s, 'player', to));
    if (gain >= 1 && (!best || gain > best.gain)) best = { good, gain };
  }
  return best?.good ?? null;
}

/**
 * The round trip a unit's last sale suggests: buy a full hold of the good at `from`, sell it at `to`,
 * and carry back whatever pays the way home (if anything does). Every buy is still capped by the
 * route's own rule, never dearer than the next selling stop pays. Null when the sale's origin is not
 * known or is the same city.
 */
export function routeFromSale(s: GameState, kind: UnitKind, from: CityId | null, to: CityId, good: GoodId): RouteStop[] | null {
  if (!from || from === to) return null;
  const cap = UNIT[kind].capacity;
  const back = returnLoad(s, kind, to, from, good);
  return [
    { city: from, buy: [{ good, qty: cap, maxPrice: 0 }], sell: back ? [{ good: back, minPrice: 0 }] : [], load: [], unload: [] },
    { city: to, buy: back ? [{ good: back, qty: cap, maxPrice: 0 }] : [], sell: [{ good, minPrice: 0 }], load: [], unload: [] },
  ];
}
