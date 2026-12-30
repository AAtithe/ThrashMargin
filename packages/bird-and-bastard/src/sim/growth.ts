/**
 * Growth: tiers, levels, ponies and bridges (dalegarth-design.md §8). Nothing here acts in a dale whose setup leaves
 * growth out, so the first chapter and Plain play as they did before there was any.
 */
import { mapOf, passable, type DaleMap } from './maps';
import { groundOf, manorsOf } from './land';
import { groundKey } from './makers';
import { MAX_LEVEL, RAISE_COST, TIERS } from './rules';
import type { Building, GameState, Good, Stock } from './types';

export const homesIn = (s: GameState) => s.buildings.reduce((n, b) => n + b.homes, 0);
const has = (s: GameState, kind: Building['kind'], level = 1) => s.buildings.some(b => b.kind === kind && b.up && b.level >= level);

export interface Need {
  text: string;
  now: number;
  need: number;
}
/** What the next tier asks for, and how far along each thing is. Empty at the last. */
export function needsFor(s: GameState, tier: number): Need[] {
  const yes = (text: string, ok: boolean): Need => ({ text, now: ok ? 1 : 0, need: 1 });
  const homes = (n: number): Need => ({ text: `${n} households`, now: Math.min(n, homesIn(s)), need: n });
  const made = (g: Good, n: number, text: string): Need => ({ text, now: Math.min(n, s.book[g].made), need: n });
  switch (tier) {
    case 1: return [homes(20), yes('A corn mill', has(s, 'mill')), yes('A chapel', has(s, 'chapel'))];
    case 2: return [homes(50), yes('A chapel raised to a church', has(s, 'chapel', 2)), made('ale', 12, '12 loads of ale brewed')];
    case 3: return [homes(110), yes('A market', has(s, 'market')), yes('A bridge', has(s, 'bridge')), { text: '12 loads of cloth or of iron made', now: Math.min(12, Math.max(s.book.cloth.made, s.book.iron.made)), need: 12 }];
    case 4: return [homes(200), yes('The hall raised to its height', has(s, 'hall', MAX_LEVEL)), yes('A quay', has(s, 'quay')), made('cloth', 40, '40 loads of cloth made'), made('iron', 40, '40 loads of iron made'),
      // Among neighbours, an honour is land and a name as well.
      ...(s.realm && !s.rivals ? [{ text: 'Three manors gained', now: Math.max(0, Math.min(3, s.holds!.length - 3)), need: 3 }, { text: 'Standing of 70 with Percy', now: Math.min(70, s.realm.standing), need: 70 }] : [])];
    default: return [];
  }
}
export const tierName = (t: number) => TIERS[t];
export const reachedNext = (s: GameState) => s.tier < TIERS.length - 1 && needsFor(s, s.tier + 1).every(n => n.now >= n.need);

/** The highest level a dale of this tier can raise a building to. */
export const levelCap = (tier: number) => Math.min(MAX_LEVEL, tier + 1);
export function raiseCost(b: Pick<Building, 'kind'>, level: number): Partial<Stock> {
  const c = RAISE_COST[level] ?? {};
  if (b.kind !== 'hall') return c;
  return Object.fromEntries(Object.entries(c).map(([g, n]) => [g, (n ?? 0) * 2]));
}
/** What a better house gets done: a quarter more with each level. */
export const quicker = (ticks: number, level: number) => Math.max(1, Math.floor((ticks * 4) / (3 + level)));

// ---------------------------------------------------------------------------------------------
// Bridges.

/** The water a bridge with its door here would span, bank to bank straight up or down the picture; empty when it cannot. */
export function spanFrom(m: DaleMap, door: number): number[] {
  if (door < 0) return [];
  for (const dir of [1, -1]) {
    const out: number[] = [];
    const y0 = Math.floor(door / m.w);
    const x = door - y0 * m.w;
    for (let i = 1; i <= 6; i++) {
      const y = y0 + i * dir;
      if (y < 1 || y >= m.h - 1) break;
      const n = y * m.w + x;
      if (m.ground[n] === 'w') { if (out.length || i <= 2) out.push(n); else break; if (out.length > 4) break; }
      else if (out.length) { if (passable(m, n)) return out; break; }
      else if (!passable(m, n)) break;
    }
  }
  return [];
}
/** By house, the last ground asked for: it is asked for by every order, and the answer is nearly always the same. */
const latest = new Map<number, { base: DaleMap; holds: readonly number[] | null; doors: number[]; land: DaleMap }>();
const alike = (a: readonly number[], b: readonly number[]) => { if (a.length !== b.length) return false; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; };
const lands = new Map<string, DaleMap>();
/** The ground as it is walked today: the dale's own, with its bridges. Remembering it changes no result. */
export function landOf(s: Pick<GameState, 'seed' | 'setup' | 'buildings' | 'holds' | 'seat'>): DaleMap {
  const m = mapOf(s);
  const doors: number[] = [];
  for (const b of s.buildings) if (b.kind === 'bridge' && b.up) doors.push(b.node);
  const l = latest.get(s.seat);
  // The very map, and not one like it: two seeds never share one.
  if (l && l.base === m && (l.holds === s.holds || (l.holds && s.holds && alike(l.holds, s.holds))) && alike(l.doors, doors)) return l.land;
  const land = landFor(s, m);
  latest.set(s.seat, { base: m, holds: s.holds && s.holds.slice(), doors, land });
  return land;
}
function landFor(s: Pick<GameState, 'seed' | 'setup' | 'buildings' | 'holds' | 'seat'>, m: DaleMap): DaleMap {
  let key = s.holds ? `${s.seat}:${s.holds.join()}/` : '';
  for (const b of s.buildings) if (b.kind === 'bridge' && b.up) key += `${b.node},`;
  if (!key) return m;
  key = `${groundKey(s)}/${key}`;
  let l = lands.get(key);
  if (!l) {
    const bridge = new Set<number>();
    for (const b of s.buildings) if (b.kind === 'bridge' && b.up) b.span.forEach(n => bridge.add(n));
    l = { ...m, ford: bridge.size ? m.ford.map((f, n) => f || bridge.has(n)) : m.ford, bridge };
    if (s.holds) { l.own = groundOf(s, s.holds); l.part = manorsOf(s).of; l.hall = m.seats[s.seat]; }
    if (lands.size > 16) lands.clear();
    lands.set(key, l);
  }
  return l;
}
