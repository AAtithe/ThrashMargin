/**
 * Prisoners (fireline-heroes-design.md G0.5): one module for every capture in the heroes design.
 *
 * - Taken: `takePrisoner(s, u, by)` takes a General or a hero of another side off the field and holds
 *   him in side `by`'s nearest Barracks or Command Yard (`prisonFor`), recorded in `s.prisoners`. He
 *   talks at once: the captor's team gets the Spy's debrief path (`talks`, spies.ts): every listening
 *   post of his team in theirs found, and a computer side's next attack wave shown.
 * - Freed: the prison captured (out of the captor's team's hands) or destroyed, he walks out beside it
 *   at PRISON_FREED_HP of his health (`prisonersStep`); or a Commando of his team gets in
 *   (`rescue`, through the Commando's attack order on the prison: `rescueErrandStep`).
 * - Forfeit: his side trains another of him (a replacement General queued or standing, or the same hero
 *   recruited again), and he is given up for good.
 *
 * F6 is the first user: a field General falling within PRISON_TAKE_RANGE of enemy infantry with no
 * unit of his own team within PRISON_ALONE_RANGE is taken, not killed (`takenOnFall`, from removeDead).
 * The Ace on foot (A2) and the Commando's snatch (C6) each need one call to takePrisoner.
 *
 * Pure: reads only the state and the tick. Nothing here runs without `s.prisoners`, and nothing creates
 * it but a capture, so a battle without one is exactly as before.
 */
import { gainRenown } from './renown';
import { RENOWN_GENERAL } from './rules';
import { isAir } from './air';
import { aceFreed } from './ace';
import { buildingCentre, dist, distToBuilding, nearestPassable, occupancy } from './grid';
import { fieldGenerals, generalFalls, generalUp, generalsOf } from './generals';
import { approach, type ErrandHooks } from './heroErrand';
import { isHeroKind } from './heroes';
import { ACE_MARKS_MAX, HERO_ABILITY, HERO_MAX_LEVEL, PRISON_ALONE_RANGE, PRISON_FREED_HP, PRISON_TAKE_RANGE, UNITS, type Owner } from './rules';
import { isAlly, isEnemy, sidesOf } from './sides';
import { buildingSpecOf } from './specs';
import { talks } from './spies';
import { addUnit, maxHpOf, tell } from './state';
import type { Building, GameState, Prisoner, Unit } from './types';

/** The kinds of structure a prisoner is held in. */
export const isPrisonKind = (kind: string): boolean => kind === 'barracks' || kind === 'hq';

/** Side `by`'s Barracks or Command Yard nearest (x, y), standing, or null. */
export function prisonFor(s: GameState, by: Owner, x: number, y: number): Building | null {
  let best: Building | null = null;
  let bd = Infinity;
  for (const b of s.buildings) {
    if (b.owner !== by || b.hp <= 0 || !isPrisonKind(b.kind)) continue;
    const d = distToBuilding(x, y, b);
    if (d < bd) {
      bd = d;
      best = b;
    }
  }
  return best;
}

/** The prisoners held in this structure (by its owner's team), in the order taken. */
export function prisonersIn(s: GameState, b: Building): Prisoner[] {
  return s.prisoners ? s.prisoners.filter(p => p.prison === b.id) : [];
}

/** The prisoners of side `of` (his side's own, not an ally's). */
export function prisonersOf(s: GameState, of: Owner): Prisoner[] {
  return s.prisoners ? s.prisoners.filter(p => p.of === of) : [];
}

/** Side `of`'s field General, if he is held prisoner. */
export const generalHeld = (s: GameState, of: Owner): Prisoner | undefined => s.prisoners?.find(p => p.of === of && p.kind === 'general');

/** "General", or the hero's name without its "The" ("our Commando", never "our The Commando"). */
export const nameOf = (p: Prisoner): string => (p.kind === 'general' ? 'General' : UNITS[p.kind].name.replace(/^The /, ''));

/**
 * Takes `u` (a field General or a hero, alive or falling) prisoner for side `by`, in place, and true; false
 * (nothing changed) when `by` is not at war with him or has no Barracks or Command Yard to hold him.
 * He leaves the field this tick (hp 0, `taken`: removeDead lets him go without a boom or a fallen hero's
 * record), his side's General is gone (the doctrine at half, the replacement cooldown running), and he
 * talks. `prison` overrides the nearest (the Commando's snatch carries him to a chosen Command Yard).
 */
export function takePrisoner(s: GameState, u: Unit, by: Owner, prison?: Building): boolean {
  if (u.taken || (u.kind !== 'general' && !(u.hero && isHeroKind(u.kind))) || !isEnemy(s, by, u.owner)) return false;
  const b = prison ?? prisonFor(s, by, u.x, u.y);
  if (!b || b.hp <= 0 || !isAlly(s, b.owner, by) || !isPrisonKind(b.kind)) return false;
  const c = buildingCentre(b);
  const p: Prisoner = { id: s.nextId++, kind: u.kind, of: u.owner, by: b.owner, prison: b.id, x: c.x, y: c.y, at: s.tick };
  if (u.hero) {
    const h = u.hero;
    p.hero = { level: h.level, xp: h.xp, ...(h.talents !== undefined ? { talents: h.talents } : {}), ...(h.marks !== undefined ? { marks: h.marks } : {}) };
  }
  s.prisoners = [...(s.prisoners ?? []), p];
  u.hp = 0;
  u.taken = true;
  // His side loses its General the one way (generals.ts): doctrine halved, the wait begun, rank lost, his units near him waver, every side told.
  if (u.kind === 'general' && s.players[u.owner].generalUnit === u.id) generalFalls(s, u.owner, { x: u.x, y: u.y }, 'taken');
  // heroes:D5. A General taken prisoner earns his captor renown, in a Grand War that keeps it (renown.ts).
  if (u.kind === 'general' && s.grand?.renown) gainRenown(s, p.by, RENOWN_GENERAL);
  const who = nameOf(p);
  const where = buildingSpecOf(s, b).name;
  const general = u.kind === 'general';
  talks(
    s,
    u.owner,
    p.by,
    `Our ${who} has been taken prisoner and is held in their ${where}. Take it or destroy it to free him${general ? '; training a replacement gives him up' : ''}. He has talked.`,
    posts => `We have taken the enemy ${who} prisoner: he is held in our ${where}${posts ? `, and he gave up ${posts === 1 ? 'a listening post' : `${posts} listening posts`} in our base` : ''}.`,
  );
  return true;
}

/**
 * F6, from removeDead: a field General falling (hp 0) within PRISON_TAKE_RANGE of enemy infantry, with no
 * ground unit of his own team within PRISON_ALONE_RANGE, is taken prisoner by the side of the nearest
 * soldier that has somewhere to hold him. True if he was taken. Only with field Generals.
 */
export function takenOnFall(s: GameState, u: Unit): boolean {
  if (u.kind !== 'general' || u.taken || u.deserted || !fieldGenerals(s)) return false;
  const near: [number, Owner][] = [];
  for (const v of s.units) {
    if (v === u || v.hp <= 0 || isAir(v)) continue;
    const d = dist(u.x, u.y, v.x, v.y);
    if (isAlly(s, v.owner, u.owner)) {
      if (UNITS[v.kind].category !== 'naval' && d <= PRISON_ALONE_RANGE) return false;
      continue;
    }
    if (d <= PRISON_TAKE_RANGE && UNITS[v.kind].category === 'infantry' && isEnemy(s, v.owner, u.owner)) near.push([d, v.owner]);
  }
  near.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  for (const [, by] of near) if (takePrisoner(s, u, by)) return true;
  return false;
}

/** True when side `of` has another of this prisoner: a General standing or queued, or the same hero on the field or in training. */
function replaced(s: GameState, p: Prisoner): boolean {
  if (p.kind === 'general') return generalsOf(s, p.of) > 0;
  if (s.units.some(u => u.owner === p.of && u.kind === p.kind && u.hp > 0)) return true;
  const q = s.players[p.of].queues;
  return [q.infantry, q.vehicle].some(list => list.some(x => x.kind === p.kind));
}

/**
 * Frees prisoner `p` (already taken off the list by the caller), in place: he walks out on the clear
 * ground nearest his prison at PRISON_FREED_HP of his health, a General taking command again, and both
 * sides hear `how`. Returns the unit, or null when his side has nothing left or there is no room.
 * heroes:ransom: `home` puts him out beside that point instead of the prison (a ransomed man is handed
 * back at his own side's structure, not shot at the prison door), and `theirs` is the holder's line.
 */
function release(s: GameState, p: Prisoner, how: string, home?: { x: number; y: number }, theirs?: string): Unit | null {
  if (!s.buildings.some(b => b.owner === p.of && b.hp > 0)) return null;
  const occ = occupancy(s);
  const k = nearestPassable(s, occ, home?.x ?? p.x, home?.y ?? p.y, 8);
  if (k < 0) return null;
  const u = addUnit(s, p.of, p.kind, (k % s.mapW) + 0.5, Math.floor(k / s.mapW) + 0.5);
  u.hp = Math.max(1, Math.round(maxHpOf(u) * PRISON_FREED_HP));
  if (p.hero) u.hero = { level: p.hero.level, xp: p.hero.xp, abilityCd: 0, ...(p.hero.talents !== undefined ? { talents: p.hero.talents } : {}), ...(p.hero.marks !== undefined ? { marks: p.hero.marks } : {}) };
  if (p.kind === 'general') generalUp(s, p.of, u);
  // The Ace walks out on foot, to remount at home like any Ace bailed out (ace.ts, A2).
  if (p.kind === 'ace' && u.hero) aceFreed(s, u);
  const who = nameOf(p);
  tell(s, p.of, `Our ${who} is free: ${how}.${p.kind === 'general' ? ' He takes command again.' : ''}`, 'good');
  for (const o of sidesOf(s)) if (o !== p.of && isAlly(s, o, p.by)) tell(s, o, theirs ?? `The enemy ${who} we held has got away: ${how}.`, theirs ? 'info' : 'bad');
  return u;
}

// heroes:ransom begin.
/**
 * Where a ransomed prisoner is handed back: beside his side's Command Yard nearest his prison, or failing
 * that its structure nearest it; null when his side has none standing or no clear ground is near it.
 */
export function handBackAt(s: GameState, p: Prisoner): { x: number; y: number } | null {
  let best: Building | null = null;
  let bd = Infinity;
  for (const b of s.buildings) {
    if (b.owner !== p.of || b.hp <= 0) continue;
    const d = distToBuilding(p.x, p.y, b) + (b.kind === 'hq' ? 0 : 1e6);
    if (d < bd) {
      bd = d;
      best = b;
    }
  }
  if (!best) return null;
  const c = buildingCentre(best);
  return nearestPassable(s, occupancy(s), c.x, c.y, 8) < 0 ? null : c;
}

/**
 * A ransom settled (ransom.ts): prisoner `id` leaves the list and walks free through `release`, handed back
 * beside his own side's structure (handBackAt). Returns the unit, or null (nothing changed) when he is not
 * held or cannot be handed back.
 */
export function ransomRelease(s: GameState, id: number, how: string, theirs: string): Unit | null {
  const p = s.prisoners?.find(x => x.id === id);
  const home = p && handBackAt(s, p);
  if (!p || !home) return null;
  const kept = s.prisoners!.filter(x => x !== p);
  if (kept.length) s.prisoners = kept;
  else delete s.prisoners;
  return release(s, p, how, home, theirs);
}
// heroes:ransom end.

/**
 * Once a tick, after removeDead: a prisoner whose side has trained another of him is given up; one whose
 * prison is destroyed or out of the captor's team's hands walks free. A no-op without prisoners.
 */
export function prisonersStep(s: GameState): void {
  if (!s.prisoners) return;
  const kept: Prisoner[] = [];
  const free: [Prisoner, string][] = [];
  for (const p of s.prisoners) {
    if (replaced(s, p)) {
      const who = nameOf(p);
      tell(s, p.of, `We have trained a new ${who}: the one they hold is given up.`, 'bad');
      for (const o of sidesOf(s)) if (o !== p.of && isAlly(s, o, p.by)) tell(s, o, `The enemy have given up the ${who} we held.`, 'info');
      continue;
    }
    const b = s.buildings.find(x => x.id === p.prison);
    if (!b || b.hp <= 0) free.push([p, `his prison was destroyed`]);
    else if (!isAlly(s, b.owner, p.by)) free.push([p, `his prison was taken`]);
    else kept.push(p);
  }
  if (kept.length === s.prisoners.length) return;
  if (kept.length) s.prisoners = kept;
  else delete s.prisoners;
  for (const [p, how] of free) release(s, p, how);
}

/**
 * A Commando of side `by` has got into structure `b` (the hook for the Commando strand, C6): every prisoner
 * of his team held there walks free beside it. Returns how many.
 */
export function rescue(s: GameState, b: Building, by: Owner): number {
  if (!s.prisoners) return 0;
  const out = s.prisoners.filter(p => p.prison === b.id && isAlly(s, p.of, by) && !isAlly(s, b.owner, by));
  if (!out.length) return 0;
  const kept = s.prisoners.filter(p => !out.includes(p));
  if (kept.length) s.prisoners = kept;
  else delete s.prisoners;
  for (const p of out) release(s, p, 'our Commando got him out');
  return out.length;
}

/** True when this structure holds a prisoner of side `owner`'s team (an enemy prison a Commando of his could open). */
export function holdsOurs(s: GameState, b: Building, owner: Owner): boolean {
  return !!s.prisoners?.some(p => p.prison === b.id && isAlly(s, p.of, owner)) && !isAlly(s, b.owner, owner);
}

/**
 * The Commando told to attack an enemy structure holding prisoners of his team, this tick: he walks to it,
 * gets in and frees them (rescue), whatever his charge. Returns false for anything else, so his other
 * errands run as before. tick.ts calls it before commandoErrandStep.
 */
export function rescueErrandStep(s: GameState, u: Unit, h: ErrandHooks): boolean {
  if (u.kind !== 'commando' || !u.hero || u.order.type !== 'attack' || !s.prisoners) return false;
  const target = u.order.target;
  const b = s.buildings.find(x => x.id === target);
  if (!b || b.hp <= 0 || !holdsOurs(s, b, u.owner)) return false;
  u.engage = 0;
  if (!approach(s, u, b, HERO_ABILITY.commando.range, h.go, h.done, 'The Commando cannot reach the prison.')) return true;
  h.stop();
  rescue(s, b, u.owner);
  h.done();
  return true;
}

/** The hero kinds and 'general': what a prisoner may be. */
const prisonerKind = (k: unknown): k is Prisoner['kind'] => typeof k === 'string' && (k === 'general' || isHeroKind(k));

/** migrateState's part: prisoners kept only when well formed (sides that exist and differ, whole ids, a point on the map); none left, the field goes. */
export function migratePrisoners(out: GameState): void {
  if (out.prisoners === undefined) return;
  const n = out.players.length;
  const int = (v: unknown, min: number) => Number.isInteger(v) && (v as number) >= min;
  const side = (v: unknown) => int(v, 0) && (v as number) < n;
  const kept: Prisoner[] = [];
  for (const raw of Array.isArray(out.prisoners) ? (out.prisoners as unknown[]) : []) {
    if (!raw || typeof raw !== 'object') continue;
    const p = raw as Partial<Prisoner>;
    if (!int(p.id, 1) || !prisonerKind(p.kind) || !side(p.of) || !side(p.by) || p.of === p.by || !int(p.prison, 1) || !int(p.at, 0)) continue;
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y) || p.x! < 0 || p.y! < 0 || p.x! > out.mapW || p.y! > out.mapH) continue;
    if (kept.some(k => k.id === p.id)) continue;
    // A General only where field Generals are (the switch off, his record goes with it).
    if (p.kind === 'general' && !fieldGenerals(out)) continue;
    const c: Prisoner = { id: p.id!, kind: p.kind, of: p.of!, by: p.by!, prison: p.prison!, x: p.x!, y: p.y!, at: p.at! };
    const h = p.hero as Prisoner['hero'] | undefined;
    if (p.kind !== 'general') {
      // A hero must bring his record; a General has none.
      if (!h || typeof h !== 'object' || !int(h.level, 1) || h.level > HERO_MAX_LEVEL || !Number.isFinite(h.xp) || h.xp < 0) continue;
      c.hero = { level: h.level, xp: h.xp };
      if (typeof h.talents === 'string' && /^[ab-]{1,2}$/.test(h.talents) && /[ab]/.test(h.talents)) c.hero.talents = h.talents;
      if (p.kind === 'ace' && int(h.marks, 1) && h.marks! <= ACE_MARKS_MAX) c.hero.marks = h.marks;
    }
    kept.push(c);
  }
  if (kept.length) out.prisoners = kept;
  else delete out.prisoners;
}

/** For the screen: a short line naming what this structure holds, as `viewer` sees it, or null. */
export function prisonNote(s: GameState, b: Building, viewer: Owner): string | null {
  const held = prisonersIn(s, b);
  if (!held.length) return null;
  const names = held.map(p => `${isAlly(s, p.of, viewer) ? 'our' : 'the enemy'} ${nameOf(p)}`);
  return names.join(', ');
}
