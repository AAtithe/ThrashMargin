/**
 * Blowing and rebuilding bridges (fireline-heroes-design.md §1 C2 and §2 E4's bridge half), and the
 * jobs at a map point that carry them (`Unit.task`, the `task` order).
 *
 * - C2: told to a bridge (a right-click on one, the `task` order with act 'bridge'), the Commando walks
 *   onto it and plants a charge in CHARGE_PLANT_TICKS, a satchel spent; any wound stops him. The charge
 *   is one of his remote charges (commandos.ts, `Charge.span`): hidden, seen and defused by the same
 *   rules, dead when he dies or walks off, and set off by Detonate with the rest. Gone off, the whole
 *   span (every bridge tile joined to it four ways) is added to `s.brokenBridges` and every ground unit
 *   on it dies. A blown span reads as ravine to everything that walks: occupancy marks its tiles (so
 *   `passable`, the tile search and every placement check refuse them), the route map leaves them out
 *   (regions.ts, by `brokenSig`), and so does the commander's map of the land (aiFerry.ts). The `tiles`
 *   string never changes, so every cache keyed on it still holds.
 * - E4: an Engineer hero or Pioneers told to a blown span walk beside it and rebuild it in
 *   BRIDGE_REPAIR_TICKS; any other order stops them, and the work starts again.
 * - Infantry told to a bridge carrying an enemy charge their side has seen walk to it and defuse it
 *   (DEFUSE_TICKS, an Engineer at once), through defuseCharge like any other.
 * - The computer (aiBridges, from aiHeroes.ts): its Commando blows the bridge in front of an enemy wave
 *   of AI_BRIDGE_WAVE ground units or more coming at it, and detonates as they reach it; its Engineer or
 *   Pioneers rebuild a blown span near home. Its army reroutes by the route map, which knows the span is gone.
 *
 * Bridges exist only on vast maps, and heroes and Pioneers only where they are in play, so nothing here
 * acts anywhere else; `s.brokenBridges` is absent until a bridge is blown. No clock, no dice.
 */
import { chargeSeen, defuseCharge, plantOnSpan, satchelsOf, trapTaskFor, trapTaskStep } from './commandos';
import { dist, tileAt } from './grid';
import { AI_BRIDGE_WATCH, AI_BRIDGE_WAVE, BRIDGE_REACH, BRIDGE_REPAIR_TICKS, CHARGE_PLANT_TICKS, DEFUSE_REACH, DEFUSE_TICKS, UNITS, type Owner } from './rules';
import { isAlly, isEnemy, sidesOf } from './sides';
import { tell } from './state';
import type { Charge, GameState, Unit } from './types';

// ---- Reading the broken bridges --------------------------------------------------------------

const sets = new WeakMap<number[], Set<number>>();
const sigs = new WeakMap<number[], string>();

/** The blown bridge tiles as a set, or null when none. Cached by the list, which is replaced whole. */
export function brokenSet(s: Pick<GameState, 'brokenBridges'>): Set<number> | null {
  const list = s.brokenBridges;
  if (!list?.length) return null;
  let set = sets.get(list);
  if (!set) {
    set = new Set(list);
    sets.set(list, set);
  }
  return set;
}

/** A short key for the blown tiles ('' when none), for caches built from the ground. */
export function brokenSig(s: Pick<GameState, 'brokenBridges'>): string {
  const list = s.brokenBridges;
  if (!list?.length) return '';
  let sig = sigs.get(list);
  if (sig === undefined) {
    sig = list.join(',');
    sigs.set(list, sig);
  }
  return sig;
}

/** True for a bridge tile that has been blown. */
export const isBroken = (s: Pick<GameState, 'brokenBridges'>, k: number): boolean => !!brokenSet(s)?.has(k);

/** Marks every blown bridge tile taken in an occupancy grid (grid.ts), so nothing walks or builds there. */
export function occupyBroken(s: GameState, occ: Int32Array): void {
  for (const k of s.brokenBridges!) occ[k] = -1;
}

/** The span tile `k` belongs to: every bridge tile joined to it four ways, ascending. Empty if `k` is no bridge. */
export function spanOf(s: Pick<GameState, 'tiles' | 'mapW' | 'mapH'>, k: number): number[] {
  if (s.tiles[k] !== 'b') return [];
  const W = s.mapW;
  const seen = new Set<number>([k]);
  const q = [k];
  while (q.length) {
    const c = q.pop()!;
    const x = c % W;
    for (const n of [x > 0 ? c - 1 : -1, x < W - 1 ? c + 1 : -1, c - W, c + W]) {
      if (n < 0 || n >= s.tiles.length || seen.has(n) || s.tiles[n] !== 'b') continue;
      seen.add(n);
      q.push(n);
    }
  }
  return [...seen].sort((a, b) => a - b);
}

/**
 * The bridge tile at (x, y), or the nearest within a tile of it, that is blown (`broken`) or standing;
 * -1 if none. A click on the deck's edge still finds the span.
 */
export function bridgeTileAt(s: GameState, x: number, y: number, broken: boolean): number {
  const fx = Math.floor(x);
  const fy = Math.floor(y);
  let best = -1;
  let bestD = Infinity;
  for (let dy = -1; dy <= 1; dy++)
    for (let dx = -1; dx <= 1; dx++) {
      const tx = fx + dx;
      const ty = fy + dy;
      if (tx < 0 || ty < 0 || tx >= s.mapW || ty >= s.mapH) continue;
      const k = tileAt(s, tx, ty);
      if (s.tiles[k] !== 'b' || isBroken(s, k) !== broken) continue;
      const d = (tx + 0.5 - x) ** 2 + (ty + 0.5 - y) ** 2;
      if (d < bestD) {
        bestD = d;
        best = k;
      }
    }
  return best;
}

/** The centre of tile k. */
const centre = (s: GameState, k: number) => ({ x: (k % s.mapW) + 0.5, y: Math.floor(k / s.mapW) + 0.5 });

/** How far (x, y) is from the nearest tile centre of span `tiles`. */
function distToSpan(s: GameState, x: number, y: number, tiles: readonly number[]): number {
  let m = Infinity;
  for (const k of tiles) {
    const c = centre(s, k);
    m = Math.min(m, dist(x, y, c.x, c.y));
  }
  return m;
}

// ---- Blowing and rebuilding -------------------------------------------------------------------

/**
 * Brings down the span tile `k` belongs to, in place: its tiles go into `s.brokenBridges`, every
 * ground unit on them dies (`kill` books each), and every ground unit walking looks for a new route.
 * Side `side` blew it. Nothing happens if it is already down.
 */
export function blowSpan(s: GameState, k: number, side: Owner, kill: (v: Unit) => void): boolean {
  const tiles = spanOf(s, k).filter(t => !isBroken(s, t));
  if (!tiles.length) return false;
  const now = new Set(tiles);
  s.brokenBridges = [...(s.brokenBridges ?? []), ...tiles].sort((a, b) => a - b);
  for (const v of s.units) {
    if (v.hp <= 0 || UNITS[v.kind].category === 'air' || UNITS[v.kind].category === 'naval') continue;
    if (!now.has(tileAt(s, Math.floor(v.x), Math.floor(v.y)))) continue;
    v.hp = 0;
    kill(v);
  }
  // Every route through the span is gone: walkers ask again on their next step.
  for (const v of s.units) {
    if (v.hp <= 0 || !v.path.length || UNITS[v.kind].category === 'air' || UNITS[v.kind].category === 'naval') continue;
    v.path = [];
    v.pathGoal = -1;
    if (v.pathLeg) delete v.pathLeg;
  }
  for (let i = 0; i < tiles.length; i += 3) {
    const c = centre(s, tiles[i]);
    s.effects.push({ id: s.nextId++, kind: 'boom', x: c.x, y: c.y, at: s.tick, size: 2 });
  }
  for (const o of sidesOf(s)) tell(s, o, isAlly(s, o, side) ? 'The Commando: the bridge is down.' : 'The enemy has blown a bridge.', isAlly(s, o, side) ? 'good' : 'bad');
  return true;
}

/** Rebuilds the blown span tile `k` belongs to, in place: its tiles leave `s.brokenBridges`. */
export function rebuildSpan(s: GameState, k: number, side: Owner): void {
  const tiles = new Set(spanOf(s, k));
  s.brokenBridges = (s.brokenBridges ?? []).filter(t => !tiles.has(t));
  tell(s, side, 'The bridge is rebuilt.', 'good');
}

// ---- The task order ----------------------------------------------------------------------------

/** What one unit would do with a `task` order at (x, y): its job, or null if none fits it. */
export function taskFor(s: GameState, u: Unit, x: number, y: number, act: 'bridge' | 'trap'): NonNullable<Unit['task']>['act'] | null {
  if (u.hp <= 0) return null;
  const infantry = UNITS[u.kind].category === 'infantry';
  if (act === 'bridge') {
    const whole = bridgeTileAt(s, x, y, false);
    const down = bridgeTileAt(s, x, y, true);
    if (u.kind === 'commando' && u.hero && whole >= 0 && satchels(u) > 0 && !chargeOnSpan(s, u.owner, whole)) return 'blow';
    if (((u.kind === 'engineer' && u.hero) || u.kind === 'pioneer') && down >= 0) return 'rebuild';
    if (infantry && whole >= 0 && hostileOnSpan(s, u.owner, whole, x, y)) return 'defuse';
    return null;
  }
  // heroes:C5. The Commando lays a tripwire; infantry defuse a seen enemy one there.
  return trapTaskFor(s, u, x, y);
}

const satchels = (u: Unit): number => satchelsOf(u);

/** True when side `side` already has a charge on the span tile `k` belongs to. */
function chargeOnSpan(s: GameState, side: Owner, k: number): boolean {
  if (!s.charges?.length) return false;
  const tiles = new Set(spanOf(s, k));
  return s.charges.some(c => c.span !== undefined && tiles.has(c.span) && isAlly(s, side, c.side));
}

/** An enemy charge on the span tile `k` belongs to that side `side` can see, nearest (x, y) first. */
export function hostileOnSpan(s: GameState, side: Owner, k: number, x: number, y: number): Charge | undefined {
  if (!s.charges?.length) return undefined;
  const tiles = new Set(spanOf(s, k));
  let best: Charge | undefined;
  for (const c of s.charges) {
    if (c.span === undefined || !tiles.has(c.span) || isAlly(s, side, c.side) || !chargeSeen(s, c, side)) continue;
    if (!best || dist(x, y, c.x, c.y) < dist(x, y, best.x, best.y)) best = c;
  }
  return best;
}

/** Why side `side` cannot give these units a `task` order at (x, y), or null. */
export function taskProblem(s: GameState, side: Owner, ids: number[], x: number, y: number, act: unknown): string | null {
  if (act !== 'bridge' && act !== 'trap') return 'Unknown order';
  if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || y < 0 || x >= s.mapW || y >= s.mapH) return 'Off the map';
  const mine = ids.map(id => s.units.find(u => u.id === id && u.owner === side && u.hp > 0));
  if (!mine.length || mine.some(u => !u)) return 'Choose your units';
  if (!mine.some(u => taskFor(s, u!, x, y, act) !== null)) return act === 'bridge' ? 'Nothing to do on this bridge' : 'Nothing to do here';
  return null;
}

/** Gives the task order, in place: each unit that has a job there takes it; the rest are left as they were. */
export function doTask(s: GameState, side: Owner, ids: number[], x: number, y: number, act: 'bridge' | 'trap'): void {
  for (const id of ids) {
    const u = s.units.find(v => v.id === id && v.owner === side && v.hp > 0);
    const job = u ? taskFor(s, u, x, y, act) : null;
    if (!u || !job) continue;
    u.task = { act: job, x, y };
    u.order = { type: 'move', x, y };
    u.queue = [];
    u.engage = 0;
    u.path = [];
    u.pathGoal = -1;
    if (u.hero?.active?.kind === 'plant') delete u.hero.active;
  }
}

/** What a task may do to its unit, given by tick.ts. */
export interface TaskHooks {
  go: (x: number, y: number) => boolean;
  stop: () => void;
  done: () => void;
}

/**
 * A unit on a task, this tick (tick.ts, before its order): walks to the point and does the job there.
 * Returns false when it has no task, or another order has replaced it (the task is dropped).
 */
export function taskStep(s: GameState, u: Unit, h: TaskHooks): boolean {
  const t = u.task;
  if (!t) return false;
  if (u.order.type !== 'move' || u.order.x !== t.x || u.order.y !== t.y) {
    delete u.task;
    return false;
  }
  u.engage = 0;
  const end = (text?: string, tone: 'info' | 'good' | 'bad' = 'info') => {
    if (text) tell(s, u.owner, text, tone);
    delete u.task;
    h.done();
  };
  // heroes:C5. Laying a tripwire, or defusing one (commandos.ts).
  if (t.act === 'trap' || (t.act === 'defuse' && bridgeTileAt(s, t.x, t.y, false) < 0)) {
    trapTaskStep(s, u, h);
    return true;
  }
  if (t.act === 'rebuild') {
    const k = bridgeTileAt(s, t.x, t.y, true);
    if (k < 0) return end(), true; // Rebuilt by someone else already.
    const span = spanOf(s, k).filter(x => isBroken(s, x));
    if (distToSpan(s, u.x, u.y, span) > BRIDGE_REACH + 0.2) {
      if (t.n) u.task = { ...t, n: 0 };
      if (h.go(t.x, t.y) && distToSpan(s, u.x, u.y, span) > BRIDGE_REACH + 0.2) end(`The ${UNITS[u.kind].name} cannot reach the bridge.`);
      return true;
    }
    h.stop();
    const n = (t.n ?? 0) + 1;
    if (n < BRIDGE_REPAIR_TICKS) {
      u.task = { ...t, n };
      return true;
    }
    rebuildSpan(s, k, u.owner);
    end();
    return true;
  }
  const k = bridgeTileAt(s, t.x, t.y, false);
  if (k < 0) return end(t.act === 'blow' ? 'The bridge is already down.' : undefined), true;
  if (t.act === 'defuse') {
    const c = hostileOnSpan(s, u.owner, k, u.x, u.y);
    if (!c) return end(), true;
    if (dist(u.x, u.y, c.x, c.y) > DEFUSE_REACH) {
      if (t.n) u.task = { ...t, n: 0 };
      if (h.go(c.x, c.y) && dist(u.x, u.y, c.x, c.y) > DEFUSE_REACH) end('They cannot reach the charge.');
      return true;
    }
    h.stop();
    const n = (t.n ?? 0) + 1;
    if (u.kind !== 'engineer' && n < DEFUSE_TICKS) {
      u.task = { ...t, n };
      return true;
    }
    defuseCharge(s, c, u.kind === 'engineer' ? 'The Engineer' : 'Our troops', u.owner);
    end();
    return true;
  }
  // 'blow': onto the span, then the plant.
  const span = spanOf(s, k);
  if (distToSpan(s, u.x, u.y, span) > BRIDGE_REACH) {
    if (t.n) {
      tell(s, u.owner, 'The Commando stopped: the charge is not set.', 'bad');
      u.task = { act: t.act, x: t.x, y: t.y };
    }
    if (h.go(t.x, t.y) && distToSpan(s, u.x, u.y, span) > BRIDGE_REACH) end('The Commando cannot reach the bridge.');
    return true;
  }
  h.stop();
  if (satchels(u) <= 0) return end('The Commando: no satchels left.'), true;
  if (chargeOnSpan(s, u.owner, k)) return end('The Commando: a charge is already set on this bridge.'), true;
  const hp = t.hp ?? u.hp;
  if (u.hp < hp) return end('The Commando was hit: the charge is not set.', 'bad'), true;
  const n = (t.n ?? 0) + 1;
  if (n < CHARGE_PLANT_TICKS) {
    u.task = { ...t, n, hp: Math.max(hp, u.hp) };
    return true;
  }
  plantOnSpan(s, u, k);
  end();
  return true;
}

// ---- The computer ------------------------------------------------------------------------------

/** How far from home the computer's builders go to rebuild a span. */
const AI_REBUILD_RANGE = 40;

/**
 * The computer's answer to a blown bridge, each decision (ai.ts): its idle Engineer hero or Pioneers sent
 * to rebuild the blown span nearest its home, within AI_REBUILD_RANGE, one at a time. A no-op until a
 * bridge is blown. (Its Commando's blowing is in aiHeroes.ts, by aiBridgeTarget.)
 */
export function aiRebuild(s: GameState, owner: Owner): void {
  if (!s.brokenBridges?.length) return;
  const mine = s.units.filter(u => u.owner === owner && u.hp > 0);
  if (mine.some(u => u.task?.act === 'rebuild')) return;
  const builders = mine.filter(u => ((u.kind === 'engineer' && u.hero && !u.hero.active) || u.kind === 'pioneer') && u.order.type === 'idle' && !u.task);
  if (!builders.length) return;
  const hq = s.buildings.find(b => b.owner === owner && b.kind === 'hq' && b.hp > 0);
  const home = hq ? { x: hq.x + 1.5, y: hq.y + 1.5 } : builders[0];
  let best = -1;
  let bestD = AI_REBUILD_RANGE;
  for (const k of s.brokenBridges) {
    const c = centre(s, k);
    const d = dist(c.x, c.y, home.x, home.y);
    if (d < bestD) {
      bestD = d;
      best = k;
    }
  }
  if (best < 0) return;
  const c = centre(s, best);
  const b = builders.reduce((p, q) => (dist(q.x, q.y, c.x, c.y) < dist(p.x, p.y, c.x, c.y) ? q : p));
  doTask(s, owner, [b.id], c.x, c.y, 'bridge');
}

/** The standing bridge tile the computer's Commando `k` should blow: in front of an enemy wave and within his reach, or -1. */
export function aiBridgeTarget(s: GameState, owner: Owner, home: { x: number; y: number }, k: Unit): number {
  const foes = s.units.filter(v => v.hp > 0 && isEnemy(s, owner, v.owner) && (UNITS[v.kind].category === 'vehicle' || UNITS[v.kind].category === 'infantry'));
  if (foes.length < AI_BRIDGE_WAVE) return -1;
  let best = -1;
  let bestD = Infinity;
  const seenSpans = new Set<number>();
  // Only the bridges near him (DETONATE-style reach), so he can get there before them.
  const R = AI_BRIDGE_WATCH * 2;
  const x0 = Math.max(0, Math.floor(k.x - R));
  const x1 = Math.min(s.mapW - 1, Math.ceil(k.x + R));
  const y0 = Math.max(0, Math.floor(k.y - R));
  const y1 = Math.min(s.mapH - 1, Math.ceil(k.y + R));
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const t = tileAt(s, x, y);
      if (s.tiles[t] !== 'b' || isBroken(s, t) || seenSpans.has(t)) continue;
      const span = spanOf(s, t);
      for (const q of span) seenSpans.add(q);
      if (chargeOnSpan(s, owner, t)) continue;
      const c = centre(s, span[Math.floor(span.length / 2)]);
      const dHome = dist(c.x, c.y, home.x, home.y);
      const near = foes.filter(v => dist(v.x, v.y, c.x, c.y) <= AI_BRIDGE_WATCH && dist(v.x, v.y, home.x, home.y) > dHome);
      if (near.length < AI_BRIDGE_WAVE) continue;
      const d = dist(k.x, k.y, c.x, c.y);
      if (d < bestD) {
        bestD = d;
        best = span[Math.floor(span.length / 2)];
      }
    }
  return best;
}

/** True when the computer's Commando should set off his charge on a bridge: an enemy ground unit stands on it. */
export function aiSpanReady(s: GameState, owner: Owner, c: Charge): boolean {
  if (c.span === undefined) return false;
  const tiles = new Set(spanOf(s, c.span));
  return s.units.some(v => v.hp > 0 && isEnemy(s, owner, v.owner) && UNITS[v.kind].category !== 'air' && UNITS[v.kind].category !== 'naval' && tiles.has(tileAt(s, Math.floor(v.x), Math.floor(v.y))));
}

/** The centre of a span's tile, for the computer and the screen. */
export const spanCentre = (s: GameState, k: number) => centre(s, k);

/** A unit's job at a point in a few words, for the selection panel and the hero bar; null without one. */
export function taskLine(u: Unit): string | null {
  const t = u.task;
  if (!t) return null;
  const n = t.n ?? 0;
  const pct = (of: number) => `${Math.min(99, Math.floor((n / of) * 100))}%`;
  if (t.act === 'blow') return n ? `Planting on the bridge: ${pct(CHARGE_PLANT_TICKS)}` : 'To the bridge, to blow it';
  if (t.act === 'rebuild') return n ? `Rebuilding the bridge: ${pct(BRIDGE_REPAIR_TICKS)}` : 'To the blown bridge, to rebuild it';
  if (t.act === 'trap') return n ? `Laying a tripwire: ${pct(CHARGE_PLANT_TICKS)}` : 'To lay a tripwire';
  return n ? `Defusing: ${pct(DEFUSE_TICKS)}` : 'To defuse the charge';
}
