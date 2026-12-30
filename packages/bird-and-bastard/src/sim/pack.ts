/**
 * Packing a grown dale for saving. Two hundred households make some 280 buildings, each with 25 goods in stock, nearly
 * all of them nought, and 500 paths: 310 KB as it stands, against a budget of 250 and the portal's limit of 512. What is
 * at its usual value is left out and put back on loading. Only dales with growth are packed, so every other save stays
 * as it was, and migrateState unpacks before anything else reads the state. Pure, and the round trip is exact.
 */
import { step, type Grid } from './lattice';
import { mapOf } from './maps';
import { knownMaker } from './makers';
import { GOODS, MAP_DIMS } from './rules';
import type { Building, GameState, Good, House, Load, Realm, Road, Role, Stock } from './types';

const ROLES: readonly Role[] = ['carrier', 'builder', 'worker', 'out', 'back'];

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

/** The first format, of the first days of growth: read, never written. */
function unpackFirst(p: GameState & { packed?: number }): unknown {
  const { packed: _, ...s } = p;
  return {
    ...s,
    buildings: (p.buildings as unknown as Thin[]).map(({ s: stock, p: pile, ...b }) => ({ ...usualBuilding(), ...b, stock: goodsBack(stock), pile: pile ? goodsBack(pile) : null })),
    roads: p.roads.map(r => ({ ...usualRoad(), ...r })),
    accounts: p.accounts.map(a => ({ ...a, stock: stockLines(a.stock as unknown as number[][]) })),
  };
}
type Thin = Building & { s?: Partial<Stock>; p?: Partial<Stock> };
const stockLines = (rows: number[][]) => rows.map(([g, had, made, came, used, sold, left, taken, lost, won]) => ({ good: GOODS[g] as Good, had, made, in: came, used, sold, left, ...(taken ? { taken } : {}), ...(lost ? { lost } : {}), ...(won ? { won } : {}) }));

// ---------------------------------------------------------------------------------------------
// The second format, for a valley of four houses. A path is its first node and a digit a step; ids are kept as the step
// from the one before; ticks as the time from now; and the woods as what has changed since the ground was made.

type Row = (number | string | Row)[];
const loadRow = (l: Load): Row => (l.via === undefined ? [GOODS.indexOf(l.g), l.to] : [GOODS.indexOf(l.g), l.to, l.via]);
const loadBack = (r: Row): Load => (r.length > 2 ? { g: GOODS[r[0] as number], to: r[1] as number, via: r[2] as number } : { g: GOODS[r[0] as number], to: r[1] as number });

function wayOf(g: Grid, path: readonly number[]): string {
  let out = '';
  for (let i = 1; i < path.length; i++) for (let d = 0; d < 6; d++) if (step(g, path[i - 1], d) === path[i]) { out += d; break; }
  return out;
}
function wayBack(g: Grid, from: number, way: string): number[] {
  const out = [from];
  for (const d of way) out.push(step(g, out[out.length - 1], Number(d)));
  return out;
}
/** Lengths of unchanged and changed woodland, turn about. */
function woods(now: string, was: string): string {
  const runs: string[] = [];
  let same = true;
  let n = 0;
  for (let i = 0; i < now.length; i++) {
    if ((now[i] === was[i]) === same) n++;
    else { runs.push(n.toString(36)); same = !same; n = 1; }
  }
  runs.push(n.toString(36));
  return runs.join(' ');
}
function woodsBack(runs: string, was: string): string {
  let out = '';
  let same = true;
  for (const x of runs.split(' ')) {
    const n = parseInt(x, 36);
    const piece = was.slice(out.length, out.length + n);
    out += same ? piece : piece.replace(/[01]/g, c => (c === '1' ? '0' : '1'));
    same = !same;
  }
  return out;
}

/**
 * The third is the second with its buildings written short: a letter to a field, a number to a good, and the flag left out where it is the one set down
 * just before the building, as it nearly always is. At the end of the story there are nine hundred of them.
 */
const SHORT = {
  id: 'i', kind: 'k', node: 'n', flag: 'f', up: 'u', done: 'd', staff: 'w', due: 'q', on: 'o', first: 'r', out: 'x', level: 'l', mason: 'm', masonAt: 'M', turn: 't', span: 'b', homes: 'h', adults: 'a', health: 'H', eat: 'e', fire: 'F',
  hungry: 'y', cold: 'c', tenure: 'T', since: 'S', heart: 'E', crop: 'C', make: 'K', fields: 'g', sown: 's0', reaped: 'R', w0: 'w0', w1: 'w1', pile: 'P0', stock: 's1',
} as const satisfies Record<keyof Building, string>;
const LONG = Object.fromEntries(Object.entries(SHORT).map(([k, v]) => [v, k]));
const heldShort = (s: Stock): Row => GOODS.flatMap((g, i) => (s[g] ? [i, s[g]] : []));
const heldLong = (r: Row | undefined): Stock => { const s = goodsBack(undefined); for (let i = 0; r && i < r.length; i += 2) s[GOODS[r[i] as number]] = r[i + 1] as number; return s; };
/**
 * The fourth, for a story that goes on to Bosworth: the third with a household's next meal and hearth as the time from now, and the stone left in the
 * outcrops as a figure to each of those the ground was made with, in its order, `-` where one is quarried out.
 */
const TIMES = [SHORT.eat, SHORT.fire] as const;
function stones(now: GameState['rocks'], was: readonly (readonly number[])[]): string | GameState['rocks'] {
  let k = 0;
  const out = was.map(r => (now[k]?.[0] === r[0] ? now[k++][1].toString(36) : '-'));
  return k === now.length && now.every(r => r[1] > 0 && r[1] < 36) ? out.join('') : now;
}
const stonesBack = (x: string | GameState['rocks'], was: readonly (readonly number[])[]): GameState['rocks'] => (typeof x !== 'string' ? x : was.flatMap((r, i): GameState['rocks'] => (x[i] === '-' ? [] : [[r[0], parseInt(x[i], 36)]])));
function shortBuilding(b: Building, now: number): Record<string, unknown> {
  const { stock, pile, ...rest } = b;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(thin(rest, usualBuilding()))) if (k !== 'flag' || v !== b.id - 1) out[SHORT[k as keyof Building]] = v;
  for (const k of TIMES) if (out[k] !== undefined) out[k] = (out[k] as number) - now;
  const s = heldShort(stock);
  if (s.length) out.s = s;
  if (pile) out.p = heldShort(pile);
  return out;
}
function longBuilding(r: Record<string, unknown>, now: number): Building {
  const { s, p, ...rest } = r;
  for (const k of TIMES) if (rest[k] !== undefined) rest[k] = (rest[k] as number) + now;
  const b = { ...usualBuilding(), ...Object.fromEntries(Object.entries(rest).map(([k, v]) => [LONG[k], v])), stock: heldLong(s as Row), pile: p ? heldLong(p as Row) : null } as unknown as Building;
  if (b.flag === undefined) b.flag = b.id - 1;
  return b;
}

/** Things of one kind as a table: the names of what they have, and a row to each, with null for what one of them has not. */
function table<T extends object>(l: readonly T[]): { k: string[]; r: unknown[][] } {
  const k = [...new Set(l.flatMap(x => Object.keys(x)))].sort();
  return { k, r: l.map(x => k.map(q => (x as Record<string, unknown>)[q] ?? null)) };
}
const tableBack = <T>(t: { k: string[]; r: unknown[][] } | T[]): T[] => (Array.isArray(t) ? t : t.r.map(r => Object.fromEntries(t.k.flatMap((q, i) => (r[i] === null ? [] : [[q, r[i]]]))) as T));

export function packState(s: GameState): GameState | Record<string, unknown> {
  if (!s.setup.growth && !s.realm) return s;
  const m = mapOf(s);
  const now = s.tick;
  let last = 0;
  const id = (n: number) => { const d = n - last; last = n; return d; };
  const flags = s.flags.map((f): Row => [id(f.id), f.node, ...f.goods.map(loadRow)]);
  last = 0;
  const roads = s.roads.map((r): Row => {
    const row: Row = [id(r.id), r.id - r.a, r.id - r.b, r.path[0], wayOf(m, r.path), r.len, (r.pony ? 1 : 0) + (r.track ? 2 : 0), r.w0, r.w1];
    const c = r.c;
    if (c) row.push([c.i, c.to, c.t0 - now, c.t1 - now, c.busy - now, c.stuck ? 1 : 0, c.jam, c.load ? loadRow(c.load) : 0, c.second ? loadRow(c.second) : 0]);
    return row;
  });
  const book = (b: GameState['book']) => GOODS.map(g => { const l = b[g]; return l.open || l.made || l.in || l.used || l.sold ? [l.open, l.made, l.in, l.used, l.sold] : 0; });
  return {
    ...s, packed: 5, rocks: stones(s.rocks, m.rocks), flags, roads, trees: woods(s.trees, m.trees), book: book(s.book), since: { ...s.since, book: book(s.since.book) },
    buildings: s.buildings.map(b => shortBuilding(b, now)),
    walkers: s.walkers.map((w): Row => [w.id, ROLES.indexOf(w.role), w.to, w.path[0], wayOf(m, w.path), w.i, w.t0 - now, w.t1 - now, w.act ? 1 : 0]),
    accounts: s.accounts.map(a => ({ ...a, stock: a.stock.map(l => [GOODS.indexOf(l.good), l.had, l.made, l.in, l.used, l.sold, l.left, ...(l.taken || l.lost || l.won ? [l.taken ?? 0, l.lost ?? 0, l.won ?? 0] : [])]) })),
    realm: s.realm && { ...s.realm, houses: s.realm.houses.map(h => ({ ...h, dale: packState(h.dale) })) },
    ...(s.field ? { field: { ...s.field, companies: table(s.field.companies) } } : {}),
    ...(s.war ? { war: { ...s.war, bands: s.war.bands.map(b => ({ ...b, path: [b.path[0], wayOf(m, b.path)] })) } } : {}),
  };
}

function unpackSecond(p: Record<string, unknown>): unknown {
  const { packed, ...rest } = p;
  const s = rest as unknown as GameState;
  if (typeof s.seed !== 'string' || !s.setup || !(s.setup.size in MAP_DIMS) || !knownMaker(s.setup) || typeof p.trees !== 'string') return p;
  const m = mapOf(s);
  const now = s.tick;
  let last = 0;
  const id = (d: number) => (last += d);
  const flags = (p.flags as Row[]).map(([n, node, ...goods]) => ({ id: id(n as number), node, goods: (goods as Row[]).map(loadBack) }));
  last = 0;
  const roads = (p.roads as Row[]).map(([n, a, b, from, way, len, bits, w0, w1, c]) => {
    const k = c as (number | Row)[] | undefined;
    const me = id(n as number);
    // The fifth has a path's two flags as the step back from its own number.
    const end = (x: Row[number]) => (packed === 5 ? me - (x as number) : x);
    const t = (i: number) => k![i] as number;
    return {
      id: me, a: end(a), b: end(b), path: wayBack(m, from as number, way as string), len,
      c: k ? { i: t(0), to: t(1), t0: t(2) + now, t1: t(3) + now, busy: t(4) + now, stuck: t(5) === 1, jam: t(6), load: k[7] ? loadBack(k[7] as Row) : null, second: k[8] ? loadBack(k[8] as Row) : null } : null,
      pony: ((bits as number) & 1) > 0, track: ((bits as number) & 2) > 0, w0, w1,
    };
  });
  const book = (rows: (number[] | 0)[]) => { const out = {} as GameState['book']; GOODS.forEach((g, i) => { const l = rows[i] || [0, 0, 0, 0, 0]; out[g] = { open: l[0], made: l[1], in: l[2], used: l[3], sold: l[4] }; }); return out; };
  const realm = p.realm as (Omit<Realm, 'houses'> & { houses: (Omit<House, 'dale'> & { dale: unknown })[] }) | null;
  return {
    ...s, flags, roads, trees: woodsBack(p.trees, m.trees), book: book(p.book as (number[] | 0)[]), since: { ...s.since, book: book(s.since.book as unknown as (number[] | 0)[]) },
    rocks: stonesBack(p.rocks as string | GameState['rocks'], m.rocks),
    buildings: packed !== 2 ? (p.buildings as Record<string, unknown>[]).map(b => longBuilding(b, (packed as number) > 3 ? now : 0)) : (p.buildings as Thin[]).map(({ s: stock, p: pile, ...b }) => ({ ...usualBuilding(), ...b, stock: goodsBack(stock), pile: pile ? goodsBack(pile) : null })),
    walkers: (p.walkers as Row[]).map(([n, role, to, from, way, i, t0, t1, act]) => ({ id: n, role: ROLES[role as number], to, path: wayBack(m, from as number, way as string), i, t0: (t0 as number) + now, t1: (t1 as number) + now, act: act === 1 })),
    accounts: s.accounts.map(a => ({ ...a, stock: stockLines(a.stock as unknown as number[][]) })),
    realm: realm && { ...realm, houses: realm.houses.map(h => ({ ...h, dale: unpackState(h.dale) })) },
    ...(s.field ? { field: { ...s.field, companies: tableBack(s.field.companies) } } : {}),
    ...(s.war ? { war: { ...s.war, bands: s.war.bands.map(b => { const [from, way] = b.path as unknown as [number, string]; return { ...b, path: wayBack(m, from, way) }; }) } } : {}),
  };
}

export function unpackState(raw: unknown): unknown {
  const p = raw as (GameState & { packed?: number }) | null;
  if (!p || typeof p !== 'object' || !Array.isArray(p.buildings) || !Array.isArray(p.roads) || !Array.isArray(p.accounts)) return raw;
  if (p.packed === 1) return unpackFirst(p);
  // A save damaged on its way comes back as it is, and the check on loading refuses it.
  if (p.packed === 2 || p.packed === 3 || p.packed === 4 || p.packed === 5) try { return unpackSecond(p as unknown as Record<string, unknown>); } catch { return raw; }
  return raw;
}
