/**
 * The route graph and pathfinding. Sea units sail sea lanes only. Land units walk roads and may
 * take passage on a sea lane at half again its days and a fee per day: that is how a mule train
 * reaches Timbuktu or a company reaches Cyprus.
 */
import { CHAPTERS, CITY, ROUTES, UNIT, type RouteDef } from './content';
import { presetOf } from './modes';
import type { CityId, GameState, HouseId, UnitKind } from './types';

export const PASSAGE_SLOW = 1.5;

export interface Edge {
  to: CityId;
  days: number;
  kind: 'land' | 'sea';
  route: RouteDef;
}

const ADJ: Record<CityId, Edge[]> = {};
for (const r of ROUTES) {
  (ADJ[r.a] ??= []).push({ to: r.b, days: r.days, kind: r.kind, route: r });
  (ADJ[r.b] ??= []).push({ to: r.a, days: r.days, kind: r.kind, route: r });
}

export function edgesFrom(city: CityId): Edge[] {
  return ADJ[city] ?? [];
}

export function routeKey(a: CityId, b: CityId): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

/**
 * Regions open to a house: AI houses have the run of the map; the player's opens by chapter, except
 * in free play, where it is all open from the start (null, as for the rivals).
 */
export function openRegions(state: GameState, owner: HouseId): Set<string> | null {
  if (owner !== 'player') return null;
  if (!presetOf(state).mapByChapter) return null;
  const open = new Set<string>();
  for (let i = 0; i <= Math.min(state.chapter.index, CHAPTERS.length - 1); i++) {
    for (const r of CHAPTERS[i].opens) open.add(r);
  }
  return open;
}

export function cityOpen(state: GameState, owner: HouseId, city: CityId): boolean {
  const open = openRegions(state, owner);
  return !open || open.has(CITY[city]?.region);
}

/** The days a unit of this kind takes on an edge, or null if it cannot use it at all. */
export function legDays(kind: UnitKind, e: Edge, allowPassage = true): { days: number; passage: boolean } | null {
  const def = UNIT[kind];
  if (def.medium === 'sea') {
    if (e.kind !== 'sea') return null;
    return { days: Math.max(1, Math.round(e.days * def.pace)), passage: false };
  }
  if (e.kind === 'land') return { days: Math.max(1, Math.round(e.days * def.pace)), passage: false };
  if (!allowPassage) return null;
  return { days: Math.max(1, Math.round(e.days * def.pace * PASSAGE_SLOW)), passage: true };
}

export interface PathResult {
  path: CityId[];
  days: number;
}

/**
 * Dijkstra over the graph for one unit kind. `path` excludes the start. Null when unreachable.
 * A city closed to the owner cannot be the destination, but a path may pass through it: ships
 * sail past Lisbon long before the house may trade there.
 */
export function findPath(
  state: GameState | null,
  owner: HouseId,
  kind: UnitKind,
  from: CityId,
  to: CityId,
  allowPassage = true,
): PathResult | null {
  if (from === to) return { path: [], days: 0 };
  const open = state ? openRegions(state, owner) : null;
  const closed = state?.variety?.closed;
  const dist: Record<string, number> = { [from]: 0 };
  const prev: Record<string, CityId> = {};
  const done = new Set<CityId>();
  // The graph has forty nodes: a linear scan for the minimum is quicker than a heap here.
  const frontier = new Set<CityId>([from]);
  while (frontier.size) {
    let best: CityId | null = null;
    for (const c of frontier) if (best === null || dist[c] < dist[best] || (dist[c] === dist[best] && c < best)) best = c;
    const cur = best!;
    frontier.delete(cur);
    if (cur === to) break;
    done.add(cur);
    for (const e of edgesFrom(cur)) {
      if (done.has(e.to)) continue;
      // A closed city may be sailed or marched through, but not made a destination.
      if (open && e.to === to && !open.has(CITY[e.to].region)) continue;
      // A road closed by war (variety only) is not taken.
      if (closed && e.kind === 'land' && (closed[routeKey(cur, e.to)] ?? 0) > state!.day) continue;
      const leg = legDays(kind, e, allowPassage);
      if (!leg) continue;
      const nd = dist[cur] + leg.days;
      if (dist[e.to] === undefined || nd < dist[e.to]) {
        dist[e.to] = nd;
        prev[e.to] = cur;
        frontier.add(e.to);
      }
    }
  }
  if (dist[to] === undefined) return null;
  const path: CityId[] = [];
  for (let c = to; c !== from; c = prev[c]) path.unshift(c);
  return { path, days: dist[to] };
}

/** The edge a unit would take between two adjacent cities: the quickest it may use. */
export function bestEdge(kind: UnitKind, a: CityId, b: CityId): { edge: Edge; days: number; passage: boolean } | null {
  let best: { edge: Edge; days: number; passage: boolean } | null = null;
  for (const e of edgesFrom(a)) {
    if (e.to !== b) continue;
    const leg = legDays(kind, e);
    if (!leg) continue;
    if (!best || leg.days < best.days) best = { edge: e, ...leg };
  }
  return best;
}

/** Shortest-days table from one city for a medium, memoised (the AI asks constantly). */
const DIST_MEMO = new Map<string, Record<CityId, number>>();
export function distancesFrom(kind: UnitKind, from: CityId): Record<CityId, number> {
  const key = `${kind}:${from}`;
  const hit = DIST_MEMO.get(key);
  if (hit) return hit;
  const dist: Record<CityId, number> = { [from]: 0 };
  const frontier = new Set<CityId>([from]);
  const done = new Set<CityId>();
  while (frontier.size) {
    let best: CityId | null = null;
    for (const c of frontier) if (best === null || dist[c] < dist[best] || (dist[c] === dist[best] && c < best)) best = c;
    const cur = best!;
    frontier.delete(cur);
    done.add(cur);
    for (const e of edgesFrom(cur)) {
      if (done.has(e.to)) continue;
      // The AI does not ship its mules by sea: it buys ships for that.
      const leg = legDays(kind, e, false);
      if (!leg) continue;
      const nd = dist[cur] + leg.days;
      if (dist[e.to] === undefined || nd < dist[e.to]) {
        dist[e.to] = nd;
        frontier.add(e.to);
      }
    }
  }
  DIST_MEMO.set(key, dist);
  return dist;
}
