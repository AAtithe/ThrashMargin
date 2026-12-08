/**
 * Markets. Each city good has a base price at its equilibrium stock; buying drains stock and lifts
 * the price, selling floods it and drops the price, and stock drifts back about 5% a day. So a
 * full round ship sold in one small market crashes it, and a route earns most when it spreads.
 */
import { CITY } from './content';
import type { CityId, GameState, GoodId, HouseId, MarketEntry } from './types';

const EQ: Record<'p' | 'c' | 't', number> = { p: 300, c: 90, t: 160 };
export const DRIFT = 0.05;

export function newEntry(base: number, role: 'p' | 'c' | 't'): MarketEntry {
  return { base, eq: EQ[role], stock: EQ[role], mod: 1, modUntil: 0 };
}

/** The mid price at a given stock. */
export function priceAt(e: MarketEntry, stock: number): number {
  const ratio = Math.max(0, stock) / e.eq;
  const f = Math.min(2.4, Math.max(0.5, Math.pow(1.25 / (0.25 + ratio), 0.5)));
  return e.base * e.mod * f;
}

export function midPrice(e: MarketEntry): number {
  return priceAt(e, e.stock);
}

/** The dealing spread a house pays here: smaller with its own agency, larger out of favour. */
export function spread(state: GameState, owner: HouseId, city: CityId): number {
  let s = 0.035;
  if (state.buildings.some(b => b.owner === owner && b.city === city && b.kind === 'agency' && b.disabledUntil <= state.day)) s = 0.02;
  if (owner === 'player') {
    const f = state.favour[state.cities[city].power] ?? 0;
    if (f < -20) s += 0.05;
  }
  return s;
}

/** What buying `qty` would cost, unit by unit up the curve. Infinity when the stock is not there. */
export function buyCost(e: MarketEntry, qty: number, sp: number): number {
  if (qty <= 0) return 0;
  if (qty > Math.floor(e.stock)) return Infinity;
  let total = 0;
  for (let i = 0; i < qty; i++) total += priceAt(e, e.stock - i - 0.5);
  return total * (1 + sp);
}

export function sellProceeds(e: MarketEntry, qty: number, sp: number): number {
  let total = 0;
  for (let i = 0; i < qty; i++) total += priceAt(e, e.stock + i + 0.5);
  return total * (1 - sp);
}

/** The most of a good one could buy here for `cash` (and from the stock on hand). */
export function affordable(e: MarketEntry, cash: number, sp: number, cap: number): number {
  let n = 0;
  let total = 0;
  const max = Math.min(cap, Math.floor(e.stock));
  while (n < max) {
    const next = priceAt(e, e.stock - n - 0.5) * (1 + sp);
    if (total + next > cash) break;
    total += next;
    n++;
  }
  return n;
}

export function marketOf(state: GameState, city: CityId, good: GoodId): MarketEntry | undefined {
  return state.cities[city]?.market[good];
}

/** True when the city trades at all today (plague closes it). */
export function cityTrading(state: GameState, city: CityId): boolean {
  return (state.cities[city]?.plagueUntil ?? 0) <= state.day;
}

export function goodsTraded(city: CityId): GoodId[] {
  return Object.keys(CITY[city]?.market ?? {}) as GoodId[];
}
