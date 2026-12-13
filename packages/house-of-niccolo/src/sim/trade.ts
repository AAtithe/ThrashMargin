/**
 * Dealing: buying into a hold or warehouse, selling out of one. Used by the player's orders, by
 * trade routes and by the AI houses alike, so everyone moves the same markets.
 */
import { CITY, ITALY } from './content';
import { buyCost, cityTrading, sellProceeds, spread } from './market';
import type { Cargo, CityId, GameState, GoodId, HouseId } from './types';
import { recordTrade } from './ledger';
import { saleBanned } from './variety';
import { systemOpen } from './modes';
import { addCargo, creditLimit, spend, earn } from './world';

/** Buy up to `qty`, limited by stock, room and (for AI houses) cash. Returns what was bought. */
export function buyInto(
  s: GameState, owner: HouseId, city: CityId, good: GoodId, qty: number, into: Cargo, room: number, maxPrice = 0,
  unitId: string | null = null,
): number {
  if (!cityTrading(s, city)) return 0;
  const e = s.cities[city]?.market[good];
  if (!e) return 0;
  const sp = spread(s, owner, city);
  let n = Math.min(qty, room, Math.floor(e.stock));
  if (n <= 0) return 0;
  const h = s.houses[owner];
  // The player may run into credit (spend draws on it); AI houses may not spend what they lack.
  // In Story the line is not open until the second chapter: until then the player spends cash only.
  const purse = owner === 'player' ? h.cash + (systemOpen(s, 'credit') ? Math.max(0, creditRoom(s)) : 0) : h.cash;
  while (n > 0) {
    const cost = buyCost(e, n, sp);
    const unit = cost / n;
    if (cost <= purse && (maxPrice <= 0 || unit <= maxPrice)) break;
    n--;
  }
  if (n <= 0) return 0;
  const cost = buyCost(e, n, sp);
  e.stock -= n;
  spend(s, owner, cost, 'purchases');
  addCargo(into, good, n);
  h.stats.tradeProfit -= cost;
  recordTrade(s, owner, city, 'buy', n, cost, unitId, good);
  return n;
}

/** Sell up to `qty` from a hold or warehouse. Returns the ducats received. */
export function sellFrom(
  s: GameState, owner: HouseId, city: CityId, good: GoodId, qty: number, from: Cargo, minPrice = 0,
  unitId: string | null = null,
): number {
  if (!cityTrading(s, city)) return 0;
  if (saleBanned(s, city, good)) return 0;
  const e = s.cities[city]?.market[good];
  if (!e) return 0;
  let n = Math.min(qty, from[good] ?? 0);
  if (n <= 0) return 0;
  const sp = spread(s, owner, city);
  if (minPrice > 0) {
    while (n > 0 && sellProceeds(e, n, sp) / n < minPrice) n--;
    if (n <= 0) return 0;
  }
  const got = sellProceeds(e, n, sp);
  e.stock += n;
  addCargo(from, good, -n);
  earn(s, owner, got, 'sales');
  const h = s.houses[owner];
  h.stats.tradeProfit += got;
  h.stats.sold[good] = (h.stats.sold[good] ?? 0) + n;
  const region = ITALY.includes(city) ? 'italy' : CITY[city].region;
  const bucket = (h.stats.soldIn[region] ??= {});
  bucket[good] = (bucket[good] ?? 0) + n;
  recordTrade(s, owner, city, 'sell', n, got, unitId, good);
  return got;
}

function creditRoom(s: GameState): number {
  return creditLimit(s) - s.houses.player.debt;
}
