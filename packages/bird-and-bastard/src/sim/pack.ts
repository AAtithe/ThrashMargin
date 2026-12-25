/**
 * Packing a grown dale for saving. Two hundred households make some 280 buildings, each with 25 goods in stock, nearly
 * all of them nought, and 500 paths: 310 KB as it stands, against a budget of 250 and the portal's limit of 512. What is
 * at its usual value is left out and put back on loading. Only dales with growth are packed, so every other save stays
 * as it was, and migrateState unpacks before anything else reads the state. Pure, and the round trip is exact.
 */
import { GOODS } from './rules';
import type { Building, GameState, Good, Road, Stock } from './types';

const goodsHeld = (s: Stock) => Object.fromEntries(GOODS.filter(g => s[g]).map(g => [g, s[g]]));
const goodsBack = (s: Partial<Stock> | undefined): Stock => { const out = {} as Stock; for (const g of GOODS) out[g] = s?.[g] ?? 0; return out; };
/** What most buildings and paths have most of the time. */
const usualBuilding = (): Partial<Building> => ({
  up: true, done: 0, level: 1, pile: null, mason: 0, masonAt: 0, turn: 0, span: [], staff: 0, due: -1, on: true, first: false, out: [],
  homes: 0, adults: 0, health: 0, eat: 0, fire: 0, hungry: 0, cold: false, tenure: 'cottar', since: 0, heart: 0, crop: 'oats', make: 'tools', fields: [], sown: 0, reaped: 0, w0: 0, w1: 0,
});
const usualRoad = (): Partial<Road> => ({ c: null, pony: false, track: false, w0: 0, w1: 0 });

function thin<T extends object>(x: T, usual: Partial<T>): Partial<T> {
  const out: Partial<T> = {};
  for (const k of Object.keys(x) as (keyof T)[]) {
    const u = usual[k];
    if (k in usual && (x[k] === u || (Array.isArray(u) && (x[k] as unknown[]).length === 0))) continue;
    out[k] = x[k];
  }
  return out;
}

export function packState(s: GameState): GameState | Record<string, unknown> {
  if (!s.setup.growth) return s;
  return {
    ...s, packed: 1,
    buildings: s.buildings.map(b => { const { stock, pile, ...rest } = b; return { ...thin(rest, usualBuilding()), s: goodsHeld(stock), ...(pile ? { p: goodsHeld(pile) } : {}) }; }),
    roads: s.roads.map(r => thin(r, usualRoad())),
    accounts: s.accounts.map(a => ({ ...a, stock: a.stock.map(l => [GOODS.indexOf(l.good), l.had, l.made, l.in, l.used, l.sold, l.left]) })),
  };
}

export function unpackState(raw: unknown): unknown {
  const p = raw as (GameState & { packed?: number }) | null;
  if (!p || typeof p !== 'object' || p.packed !== 1 || !Array.isArray(p.buildings) || !Array.isArray(p.roads) || !Array.isArray(p.accounts)) return raw;
  const { packed: _, ...s } = p;
  return {
    ...s,
    buildings: (p.buildings as unknown as (Building & { s?: Partial<Stock>; p?: Partial<Stock> })[]).map(({ s: stock, p: pile, ...b }) => ({ ...usualBuilding(), ...b, stock: goodsBack(stock), pile: pile ? goodsBack(pile) : null })),
    roads: p.roads.map(r => ({ ...usualRoad(), ...r })),
    accounts: p.accounts.map(a => ({ ...a, stock: (a.stock as unknown as number[][]).map(([g, had, made, came, used, sold, left]) => ({ good: GOODS[g] as Good, had, made, in: came, used, sold, left })) })),
  };
}
