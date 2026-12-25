/**
 * The Ace's kill marks, painted or plain (fireline-heroes-design.md §3 A1).
 *
 * - Marks: each enemy unit the Ace destroys adds one (`HeroState.marks`), up to ACE_MARKS_MAX. In a
 *   campaign they are carried between missions in her hero record (missionOutcome, applyOutcome); in free
 *   play an Ace recruited again after falling keeps them (`heroFallen.marks`).
 * - Painted, with ACE_DREAD_MARKS or more: dread. Enemy ground units within ACE_DREAD_RADIUS that can see
 *   her waver (`Unit.dread`): vehicles, and infantry without Infantry Command, reload ACE_DREAD_RELOAD
 *   times slower; with Infantry Command a soldier is pinned down instead. Elite units, units in their own
 *   General's aura, heroes and Generals are immune, and smoke round her hides her.
 * - Plain, the default: to the enemy she is an ordinary Tank (asSeen, for the renderer, the selection
 *   panel and an online seat's view), and the computer's Spy does not go after her, until ACE_GIVEAWAY_HITS
 *   hits within ACE_GIVEAWAY_TICKS give her away for ACE_SHOWN_TICKS.
 *   An enemy Spy within SPY_SPOT_RANGE or a working enemy Intelligence Centre in reach sees through.
 * - Repainting either way (`{type:'paint'}`) takes ACE_REPAINT_TICKS standing still; moving stops it.
 * - The computer paints its Ace while a wave gathers and goes plain once it is home, and its units go
 *   for an enemy Ace wearing her marks painted (aceFocusBonus in acquire, aceAi's switch).
 *
 * - A2, bailed out: her tank destroyed, she climbs out on foot (aceBailOut, from removeDead) with her marks
 *   halved, unseen beyond ACE_AFOOT_SPOT (stealthSeen, sites.ts), and remounts standing by her War Factory
 *   or Command Yard (aceAfootStep). Enemy infantry beside her for ACE_CAPTURE_TICKS take her prisoner
 *   (takePrisoner, prisoners.ts); killed on foot she falls as before. The computer walks its Ace home
 *   and sends soldiers to take an enemy Ace it finds on foot.
 *
 * Nothing here does anything in a battle without an Ace, and nothing reads a clock or the dice.
 */
import { buildingCentre, dist, distToBuilding } from './grid';
import { heroMaxHp, setMaxHp } from './mission';
import { takePrisoner } from './prisoners';
import {
  ACE_AFOOT_SPOT,
  ACE_CAPTURE_RANGE,
  ACE_CAPTURE_SQUAD,
  ACE_CAPTURE_TICKS,
  ACE_REMOUNT_COST,
  ACE_REMOUNT_RANGE,
  ACE_REMOUNT_TICKS,
  ACE_DREAD_MARKS,
  ACE_DREAD_RADIUS,
  ACE_DREAD_RELOAD,
  ACE_DREAD_SCAN,
  ACE_DREAD_TICKS,
  ACE_FOCUS_RANGE,
  ACE_FOCUS_TILES,
  ACE_GIVEAWAY_HITS,
  ACE_GIVEAWAY_TICKS,
  ACE_MARKS_MAX,
  ACE_REPAINT_TICKS,
  ACE_SHOWN_TICKS,
  SUPPRESS_AT,
  UNITS,
  type Owner,
  type UnitKind,
} from './rules';
import { isAlly, isEnemy, playedByPerson, sidesOf } from './sides';
import { spottedBy } from './spies';
import { inAura } from './generals';
import { veiled } from './armour';
import { canHit, isAir } from './air';
import { infantryCommandOn } from './infantry';
import { unitSpecOf } from './specs';
import { alarmTo, maxHpOf, tell } from './state';
import type { Building, GameState, HeroState, Unit } from './types';

/** True for the Ace hero (a unit of kind 'ace' with her hero state). */
export const isAce = (u: Unit): boolean => u.kind === 'ace' && !!u.hero;

/** True for the Ace bailed out and on foot (A2). */
export const aceAfoot = (u: Unit): boolean => u.kind === 'ace' && u.hero?.afoot === true;

/** The kind the screen draws her as: a soldier on foot, otherwise her own (anything else, itself). Never for the rules. */
export const aceLook = (u: Unit): UnitKind => (u.kind === 'ace' && u.hero?.afoot ? 'rifleman' : u.kind);

/** A short line for the hero bar about what the Ace is doing beyond her ability, or null. */
export function aceStatus(_s: GameState, u: Unit): string | null {
  const h = u.hero;
  if (!h || u.kind !== 'ace') return null;
  if (h.afoot) return h.caught ? `Taken in ${Math.ceil((ACE_CAPTURE_TICKS - h.caught) / 10)}s` : h.remount ? `Remounting ${Math.round((h.remount / ACE_REMOUNT_TICKS) * 100)}%` : 'On foot';
  return null;
}

/** Her kill marks, 0 when none. */
export const marksOf = (u: Unit): number => u.hero?.marks ?? 0;

/** True while she wears her kill marks painted on. */
export const acePainted = (u: Unit): boolean => u.hero?.painted === true;

/** True while she has been given away (three hits in ten seconds). */
export const aceShown = (s: GameState, u: Unit): boolean => u.hero?.shown !== undefined && u.hero.shown > s.tick;

/** True while she is painted with enough marks for dread. */
export const aceDreadful = (u: Unit): boolean => isAce(u) && acePainted(u) && marksOf(u) >= ACE_DREAD_MARKS;

/**
 * Whether side `by` knows this unit for what it is. Anything but an Ace, always; the Ace, by her own team
 * always, and by anyone else while she is painted, while she is given away, or while their Spy or working
 * Intelligence Centre has her in reach. Otherwise she is an ordinary Tank to them.
 */
export function aceKnown(s: GameState, u: Unit, by: Owner): boolean {
  if (!isAce(u) || isAlly(s, u.owner, by)) return true;
  if (acePainted(u) || aceShown(s, u)) return true;
  return spottedBy(s, u, by);
}

/**
 * The unit as `viewer` sees it: an Ace in plain colours it does not know, as an ordinary Tank (a copy: kind,
 * health scaled to the Tank's, no hero badge); anything else, itself. For the renderer, the selection panel
 * and an online seat's view (seatView). Never for the rules.
 */
export function asSeen(s: GameState, u: Unit, viewer: Owner): Unit {
  if (aceKnown(s, u, viewer)) return u;
  const share = u.hp / Math.max(1, maxHpOf(u));
  const c: Unit = { ...u, kind: 'tank', hp: Math.max(u.hp > 0 ? 1 : 0, Math.round(share * UNITS.tank.hp)) };
  delete c.hero;
  delete c.maxHp;
  return c;
}

/** A kill (credit, tick.ts): one more mark, to ACE_MARKS_MAX. In place. */
export function aceMark(s: GameState, u: Unit): void {
  const h = u.hero;
  if (!h || u.kind !== 'ace') return;
  const n = Math.min(ACE_MARKS_MAX, (h.marks ?? 0) + 1);
  if (n === (h.marks ?? 0)) return;
  h.marks = n;
  if (n === ACE_DREAD_MARKS) tell(s, u.owner, h.painted ? `The Ace has ${n} kill marks: the enemy near her wavers.` : `The Ace has ${n} kill marks. Paint them on and the enemy near her will waver.`, 'good');
}

/**
 * An enemy hit on her (hurt, tick.ts), in place. In plain colours, the ACE_GIVEAWAY_HITS-th hit within
 * ACE_GIVEAWAY_TICKS gives her away to every enemy for ACE_SHOWN_TICKS. Painted, nothing to give away.
 */
export function aceHit(s: GameState, u: Unit, by: Owner): void {
  const h = u.hero;
  if (!h || u.kind !== 'ace' || h.painted || !isEnemy(s, u.owner, by)) return;
  const recent = (h.hits ?? []).filter(t => s.tick - t < ACE_GIVEAWAY_TICKS);
  recent.push(s.tick);
  if (recent.length >= ACE_GIVEAWAY_HITS) {
    delete h.hits;
    const fresh = !aceShown(s, u);
    h.shown = s.tick + ACE_SHOWN_TICKS;
    if (fresh) {
      tell(s, u.owner, 'The Ace has been recognised under her plain colours: the enemy knows her for 30 seconds.', 'bad');
      for (const o of sidesOf(s)) if (isEnemy(s, o, u.owner)) tell(s, o, 'That Tank fights like no ordinary crew: it is the enemy Ace.', 'good');
    }
    return;
  }
  // Replaced, never edited in place (cloneState copies the hero shallowly).
  h.hits = recent.slice(-(ACE_GIVEAWAY_HITS - 1));
}

/** Why `side` cannot repaint this unit now, or null. */
export function paintProblem(s: GameState, side: Owner, id: number): string | null {
  const u = s.units.find(v => v.id === id);
  if (!u || u.hp <= 0 || u.owner !== side) return 'No such unit';
  if (!isAce(u)) return 'Only the Ace wears kill marks';
  if (u.hero!.afoot) return 'On foot, the Ace has no tank to paint';
  return null;
}

/**
 * Starts repainting her in the other colours, or stops a repaint under way. In place; check paintProblem
 * first. She stops where she is: the paint goes on standing still.
 */
export function doPaint(s: GameState, side: Owner, id: number): void {
  const u = s.units.find(v => v.id === id);
  if (!u || !u.hero || u.owner !== side) return;
  const h = u.hero;
  if (h.repaint !== undefined) {
    delete h.repaint;
    tell(s, side, 'Repainting stopped.', 'info');
    return;
  }
  h.repaint = 0;
  u.order = { type: 'idle' };
  u.path = [];
  u.pathGoal = -1;
  u.queue = [];
  tell(s, side, h.painted ? `The Ace is painting over her kill marks: ${ACE_REPAINT_TICKS / 10} seconds standing still.` : `The Ace is painting on her kill marks: ${ACE_REPAINT_TICKS / 10} seconds standing still.`, 'info');
}

/** True for a unit the Ace's dread never touches. */
const steady = (s: GameState, v: Unit): boolean => v.vet >= 2 || !!v.hero || UNITS[v.kind].hero === true || v.kind === 'general' || inAura(s, v);

/**
 * One tick of the Ace, from the hero tick (tick.ts heroes()), in place: a lapsed give-away dropped, the
 * repaint carried on (or stopped by a move), and, painted with enough marks, her dread on the enemy near.
 */
export function aceTick(s: GameState, u: Unit): void {
  const h = u.hero;
  if (!h || u.kind !== 'ace') return;
  if (h.afoot) {
    aceAfootStep(s, u, h);
    return;
  }
  if (h.shown !== undefined && h.shown <= s.tick) delete h.shown;
  if (h.hits && h.hits.every(t => s.tick - t >= ACE_GIVEAWAY_TICKS)) delete h.hits;
  if (h.repaint !== undefined) repaintStep(s, u, h);
  if (h.painted && (h.marks ?? 0) >= ACE_DREAD_MARKS && (s.tick + u.id) % ACE_DREAD_SCAN === 0) dread(s, u);
}

function repaintStep(s: GameState, u: Unit, h: HeroState): void {
  if (u.order.type !== 'idle' || u.path.length > 0) {
    delete h.repaint;
    tell(s, u.owner, 'Repainting stopped: the Ace moved.', 'bad');
    return;
  }
  const n = h.repaint! + 1;
  if (n < ACE_REPAINT_TICKS) {
    h.repaint = n;
    return;
  }
  delete h.repaint;
  if (h.painted) {
    delete h.painted;
    tell(s, u.owner, 'The Ace is in plain colours: the enemy takes her for an ordinary Tank.', 'good');
  } else {
    h.painted = true;
    delete h.hits;
    const n = h.marks ?? 0;
    tell(s, u.owner, n >= ACE_DREAD_MARKS ? `The Ace wears her ${n} kill marks: the enemy near her wavers.` : `The Ace wears her ${n} kill mark${n === 1 ? '' : 's'}: at ${ACE_DREAD_MARKS} the enemy near her will waver.`, 'good');
  }
}

/** Her dread: every enemy ground unit within ACE_DREAD_RADIUS that can see her, and is not steady, wavers. */
function dread(s: GameState, u: Unit): void {
  if (s.smokes !== undefined && veiled(s, u)) return;
  const r = ACE_DREAD_RADIUS;
  const until = s.tick + ACE_DREAD_TICKS;
  const pin = infantryCommandOn(s);
  for (const v of s.units) {
    if (v.hp <= 0 || Math.abs(v.x - u.x) > r || Math.abs(v.y - u.y) > r || !isEnemy(s, u.owner, v.owner)) continue;
    const cat = UNITS[v.kind].category;
    if ((cat !== 'vehicle' && cat !== 'infantry') || isAir(v) || steady(s, v)) continue;
    const d = dist(u.x, u.y, v.x, v.y);
    if (d > r || d > unitSpecOf(s, v).sight) continue;
    v.dread = until;
    // With Infantry Command, a soldier is pinned down (the shock troopers' steadiness holds).
    if (pin && cat === 'infantry' && !UNITS[v.kind].steady) v.suppress = Math.max(v.suppress ?? 0, SUPPRESS_AT);
  }
}

/** True while this unit wavers under an Ace's dread. */
export const dreaded = (s: GameState, u: Unit): boolean => u.dread !== undefined && u.dread > s.tick;

/**
 * The reload multiplier dread puts on this unit: ACE_DREAD_RELOAD while it wavers (a pinned soldier with
 * Infantry Command already reloads slower, so 1 for him), 1 otherwise.
 */
export function dreadReloadMul(s: GameState, u: Unit): number {
  if (!dreaded(s, u)) return 1;
  if (UNITS[u.kind].category === 'infantry' && infantryCommandOn(s) && !UNITS[u.kind].steady) return 1;
  return ACE_DREAD_RELOAD;
}

/** Drops a lapsed dread mark (the unit loop, tick.ts), in place. */
export function dreadLapse(s: GameState, u: Unit): void {
  if (u.dread !== undefined && u.dread <= s.tick) delete u.dread;
}

/**
 * For acquire (tick.ts): tiles taken off the distance score of a target `e` for `owner`. A computer side
 * prefers an enemy Ace wearing her marks painted on by ACE_FOCUS_TILES; anything else, and any side a person
 * plays, 0. Given away in plain colours she is known (its Spy may go for her) but not singled out: focused
 * on every give-away, she was lost in Ace of Spades at Normal by the plan that wins it (campaign-check).
 */
export function aceFocusBonus(s: GameState, owner: Owner, e: Unit): number {
  if (e.kind !== 'ace' || !e.hero || playedByPerson(s, owner)) return 0;
  return acePainted(e) ? ACE_FOCUS_TILES : 0;
}

/** True when the computer's wave is gathering (phase 1) with this Ace in it. */
const gathering = (s: GameState, owner: Owner, u: Unit): boolean => {
  const m = s.ai[owner];
  return !!m && m.wavePhase === 1 && Array.isArray(m.waveIds) && m.waveIds.includes(u.id);
};

/**
 * The computer's use of the Ace and its counter, once per decision (ai.ts runAi), in place.
 * - Its own Ace with ACE_DREAD_MARKS or more paints her marks on while her wave gathers, standing at the
 *   staging point, and goes back to plain colours once she stands idle at home with no wave out.
 * - Its idle and attack-moving units within ACE_FOCUS_RANGE of an enemy Ace wearing her marks painted on,
 *   that can reach her, switch to her.
 * A no-op without an Ace on the field.
 */
export function aceAi(s: GameState, owner: Owner): void {
  let any = false;
  for (const u of s.units) {
    if (u.kind !== 'ace' || !u.hero || u.hp <= 0) continue;
    any = true;
    if (u.hero.afoot) {
      if (u.owner === owner) walkHome(s, u);
      else if (isEnemy(s, owner, u.owner)) goTake(s, owner, u);
      continue;
    }
    if (u.owner !== owner) continue;
    const h = u.hero;
    if (h.repaint !== undefined || u.order.type !== 'idle' || u.path.length > 0) continue;
    const m = s.ai[owner];
    if (!h.painted && (h.marks ?? 0) >= ACE_DREAD_MARKS && gathering(s, owner, u)) doPaint(s, owner, u.id);
    else if (h.painted && m && m.wavePhase === 0 && !u.engage) doPaint(s, owner, u.id);
  }
  if (!any) return;
  for (const a of s.units) {
    if (a.kind !== 'ace' || !a.hero || a.hp <= 0 || !isEnemy(s, owner, a.owner) || isAir(a) || !acePainted(a) || a.hero.afoot) continue;
    const r = ACE_FOCUS_RANGE;
    for (const v of s.units) {
      if (v.owner !== owner || v.hp <= 0 || v.engage === a.id || v.stance === 'hold' || v.hero || v.kind === 'hauler') continue;
      if (v.order.type !== 'idle' && v.order.type !== 'attackMove') continue;
      if (Math.abs(v.x - a.x) > r || Math.abs(v.y - a.y) > r || dist(v.x, v.y, a.x, a.y) > r) continue;
      const w = unitSpecOf(s, v).weapon;
      if (!w || !canHit(w, { unit: a })) continue;
      v.engage = a.id;
    }
  }
}

/**
 * The Ace has fallen (removeDead, tick.ts, after noteFallen), in place: in free play, where she may be
 * recruited again, her marks are kept on the fallen record (enlistHeroes gives them back). A mission's
 * fallen Ace keeps the marks she brought (applyOutcome leaves her record's marks as they were).
 */
export function aceFallen(s: GameState, u: Unit): void {
  const marks = u.kind === 'ace' ? (u.hero?.marks ?? 0) : 0;
  if (!marks) return;
  const p = s.players[u.owner];
  const f = p.heroFallen?.ace;
  if (f) p.heroFallen = { ...p.heroFallen, ace: { ...f, marks } };
}

// ---------------------------------------------------------------------------------------------
// A2: bailed out, walking home

/** A structure she remounts at: her own side's War Factory or Command Yard, standing. */
const remountsAt = (b: Building, owner: Owner): boolean => b.owner === owner && b.hp > 0 && (b.kind === 'factory' || b.kind === 'hq');

/** Her side's War Factory or Command Yard nearest her, or null. */
export function homeFor(s: GameState, u: Unit): Building | null {
  let best: Building | null = null;
  let bd = Infinity;
  for (const b of s.buildings) {
    if (!remountsAt(b, u.owner)) continue;
    const d = distToBuilding(u.x, u.y, b);
    if (d < bd) {
      bd = d;
      best = b;
    }
  }
  return best;
}

/** What remounting costs this side: ACE_REMOUNT_COST in free play, nothing in a mission or a planet battle. */
export const remountCost = (s: GameState): number => (s.mission || s.planet ? 0 : ACE_REMOUNT_COST);

/** The hero fields that belong to her tank (colours, repaint, give-away, the ability's run). */
function leaveTank(h: HeroState): void {
  delete h.painted;
  delete h.repaint;
  delete h.hits;
  delete h.shown;
  delete h.active;
}

/**
 * The Ace's tank is destroyed this tick (removeDead, tick.ts, before a fallen hero is noted), in place. In her
 * tank, she bails out: on foot at full health for her level, her marks halved, standing where the tank
 * was, and true (she stays on the field). On foot already, deserted or taken, false: the old rule runs.
 */
export function aceBailOut(s: GameState, u: Unit): boolean {
  const h = u.hero;
  if (!h || u.kind !== 'ace' || h.afoot || u.deserted || u.taken) return false;
  const known = sidesOf(s).filter(o => isEnemy(s, o, u.owner) && aceKnown(s, u, o));
  s.effects.push({ id: s.nextId++, kind: 'boom', x: u.x, y: u.y, at: s.tick, size: 1 });
  leaveTank(h);
  const marks = Math.floor((h.marks ?? 0) / 2);
  if (marks > 0) h.marks = marks;
  else delete h.marks;
  h.afoot = true;
  delete h.remount;
  delete h.caught;
  setMaxHp(u, heroMaxHp(s, u, h.level));
  u.hp = maxHpOf(u);
  u.order = { type: 'idle' };
  u.path = [];
  u.pathGoal = -1;
  u.queue = [];
  u.engage = 0;
  u.cooldown = 0;
  const cost = remountCost(s);
  tell(s, u.owner, `The Ace's tank is destroyed, but she got out: she is on foot. Walk her within ${ACE_REMOUNT_RANGE} tiles of a War Factory or Command Yard to remount (${ACE_REMOUNT_TICKS / 10} seconds${cost ? `, ${cost} credits` : ''}).`, 'bad');
  for (const o of known) tell(s, o, 'The enemy Ace\'s tank is destroyed: she bailed out and is on foot. Infantry beside her will take her prisoner.', 'good');
  return true;
}

/**
 * One tick of the Ace on foot (aceTick), in place: enemy infantry beside her count toward taking her
 * prisoner, and standing by her War Factory or Command Yard counts toward remounting.
 */
function aceAfootStep(s: GameState, u: Unit, h: HeroState): void {
  // Taken: enemy infantry within ACE_CAPTURE_RANGE, the nearest soldier's side holding her.
  let by: Owner | null = null;
  let bd = Infinity;
  for (const v of s.units) {
    if (v.hp <= 0 || Math.abs(v.x - u.x) > ACE_CAPTURE_RANGE || Math.abs(v.y - u.y) > ACE_CAPTURE_RANGE || !isEnemy(s, u.owner, v.owner)) continue;
    if (unitSpecOf(s, v).category !== 'infantry' || isAir(v)) continue;
    const d = dist(u.x, u.y, v.x, v.y);
    if (d <= ACE_CAPTURE_RANGE && d < bd) {
      bd = d;
      by = v.owner;
    }
  }
  if (by === null) delete h.caught;
  else {
    const n = (h.caught ?? 0) + 1;
    if (n === 1) tell(s, u.owner, `Enemy infantry are on the Ace: get her away or they take her prisoner in ${ACE_CAPTURE_TICKS / 10} seconds.`, 'bad');
    if (n >= ACE_CAPTURE_TICKS) {
      delete h.caught;
      if (takePrisoner(s, u, by)) return;
    } else h.caught = n;
  }
  // Remounting: within ACE_REMOUNT_RANGE of her side's War Factory or Command Yard.
  const home = s.buildings.some(b => remountsAt(b, u.owner) && distToBuilding(u.x, u.y, b) <= ACE_REMOUNT_RANGE);
  if (!home) {
    delete h.remount;
    return;
  }
  const n = (h.remount ?? 0) + 1;
  if (n < ACE_REMOUNT_TICKS) {
    if (n === 1) tell(s, u.owner, `The Ace is home: a new prototype in ${ACE_REMOUNT_TICKS / 10} seconds.`, 'info');
    h.remount = n;
    return;
  }
  const cost = remountCost(s);
  const p = s.players[u.owner];
  if (p.credits < cost) {
    h.remount = ACE_REMOUNT_TICKS - 1;
    alarmTo(s, u.owner, 'aceremount', `The Ace's new prototype needs ${cost} credits.`, 300, 'bad');
    return;
  }
  p.credits -= cost;
  remount(s, u, h);
  tell(s, u.owner, 'The Ace is back in a new prototype.', 'good');
}

/** A freed Ace (prisoners.ts release) walks out on foot at PRISON_FREED_HP of her on-foot health, in place. */
export function aceFreed(s: GameState, u: Unit): void {
  const h = u.hero!;
  const share = u.hp / Math.max(1, maxHpOf(u));
  leaveTank(h);
  h.afoot = true;
  setMaxHp(u, heroMaxHp(s, u, h.level));
  u.hp = Math.max(1, Math.round(maxHpOf(u) * share));
}

/** Back in a prototype tank, in place: on foot no more, full health for her level, the tank's fields fresh. */
export function remount(s: GameState, u: Unit, h: HeroState): void {
  delete h.afoot;
  delete h.remount;
  delete h.caught;
  leaveTank(h);
  setMaxHp(u, heroMaxHp(s, u, h.level));
  u.hp = maxHpOf(u);
  u.cooldown = 0;
}

/** Her own side's Ace on foot, for the computer: walked to the nearest War Factory or Command Yard unless already going or there. */
function walkHome(s: GameState, u: Unit): void {
  const b = homeFor(s, u);
  if (!b || distToBuilding(u.x, u.y, b) <= ACE_REMOUNT_RANGE - 0.5) return;
  const c = buildingCentre(b);
  if (u.order.type === 'move' && Math.abs(u.order.x - c.x) < 4 && Math.abs(u.order.y - c.y) < 4) return;
  u.order = { type: 'move', x: c.x, y: c.y };
  u.path = [];
  u.pathGoal = -1;
  u.queue = [];
  u.engage = 0;
  u.stance = 'hold';
}

/**
 * The computer's counter to an enemy Ace on foot that it can see (within ACE_AFOOT_SPOT of its units, or
 * through its Spy): up to ACE_CAPTURE_SQUAD of its idle or attack-moving infantry within twice that walk
 * onto her to take her prisoner, if it has a Barracks or Command Yard to hold her.
 */
function goTake(s: GameState, owner: Owner, a: Unit): void {
  if (!seenAfoot(s, a, owner)) return;
  if (!s.buildings.some(b => b.owner === owner && b.hp > 0 && (b.kind === 'barracks' || b.kind === 'hq'))) return;
  const r = ACE_AFOOT_SPOT * 2;
  let sent = 0;
  for (const v of s.units) {
    if (v.owner !== owner || v.hp <= 0 || v.hero || isAir(v) || unitSpecOf(s, v).category !== 'infantry') continue;
    if (Math.abs(v.x - a.x) > r || Math.abs(v.y - a.y) > r) continue;
    if (v.order.type === 'move' && Math.abs(v.order.x - a.x) < 1 && Math.abs(v.order.y - a.y) < 1) {
      sent++;
      continue;
    }
    if (v.order.type !== 'idle' && v.order.type !== 'attackMove') continue;
    if (sent >= ACE_CAPTURE_SQUAD) break;
    v.order = { type: 'move', x: a.x, y: a.y };
    v.path = [];
    v.pathGoal = -1;
    v.engage = 0;
    sent++;
  }
}

/** Whether side `by` sees this Ace on foot: its own team always; an enemy within ACE_AFOOT_SPOT, or by its Spy or Intelligence Centre. */
export function seenAfoot(s: GameState, a: Unit, by: Owner): boolean {
  if (isAlly(s, a.owner, by)) return true;
  for (const v of s.units) {
    if (v.hp <= 0 || !isAlly(s, v.owner, by)) continue;
    if (Math.abs(v.x - a.x) <= ACE_AFOOT_SPOT && Math.abs(v.y - a.y) <= ACE_AFOOT_SPOT && dist(v.x, v.y, a.x, a.y) <= ACE_AFOOT_SPOT) return true;
  }
  for (const b of s.buildings) {
    if (b.hp <= 0 || !isAlly(s, b.owner, by) || Math.abs(b.x - a.x) > ACE_AFOOT_SPOT + 4 || Math.abs(b.y - a.y) > ACE_AFOOT_SPOT + 4) continue;
    if (distToBuilding(a.x, a.y, b) <= ACE_AFOOT_SPOT) return true;
  }
  return spottedBy(s, a, by);
}

