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
 * - A3, platoon leader: up to ACE_PLATOON_MAX of her side's tanks follow her (`Unit.platoon`, her id): within
 *   ACE_PLATOON_RANGE they reload faster, take up her target and share Overdrive's speed; knocked out, the
 *   platoon breaks and wavers. The computer forms one for an attack, and goes for an enemy Ace it knows who leads one.
 * - A4, the nemesis: rival Aces sense each other (ACE_SENSE_RANGE: told where, and known), duel within
 *   ACE_DUEL_RANGE (aceFireMul), and the one knocked out holds a grudge; knocking out a rival is worth
 *   ACE_DUEL_MARKS. The campaign's Major Kessel (MissionSpec.kessel, kesselStep) escapes on foot and returns
 *   stronger, until he is destroyed on foot.
 * - A5, ram and last stand: in Overdrive, once, she rams an enemy vehicle beside her (stunned, `Unit.stun`); the
 *   first time in a life she drops below ACE_STAND_AT she fights harder for ACE_STAND_TICKS, kills mending her.
 * - A6, taking the wheel: on foot she climbs into one of her side's tanks beside her (`HeroState.wheel`) and fights
 *   it as herself; her prototype comes back only at home, where the borrowed tank is handed back.
 *
 * Nothing here does anything in a battle without an Ace, and nothing reads a clock or the dice.
 */
import { buildingCentre, dist, distToBuilding } from './grid';
import { abilityCooldown, heroMaxHp, placeUnits, setMaxHp } from './mission';
import { takePrisoner } from './prisoners';
import { seenBy } from './sites';
import {
  ACE_WHEEL_KINDS,
  ACE_WHEEL_RANGE,
  ACE_RAM_RANGE,
  ACE_RAM_SELF,
  ACE_RAM_SHARE,
  ACE_RAM_STUN_TICKS,
  ACE_STAND_AT,
  ACE_STAND_HEAL,
  ACE_STAND_MUL,
  ACE_STAND_TICKS,
  ACE_DUEL_MARKS,
  ACE_DUEL_MUL,
  ACE_DUEL_RANGE,
  ACE_DUEL_RETREAT,
  ACE_GRUDGE_MUL,
  ACE_SENSE_RANGE,
  HERO_LEVEL_XP,
  HERO_MAX_LEVEL,
  KESSEL_LEVEL,
  KESSEL_MARKS,
  KESSEL_MARKS_PER_RETURN,
  ACE_PLATOON_LEADERLESS_TICKS,
  ACE_PLATOON_MAX,
  ACE_PLATOON_RANGE,
  ACE_PLATOON_RELOAD,
  ACE_TANK_KINDS,
  OVERDRIVE_SPEED,
  OVERDRIVE_TICKS,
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
import type { Building, GameState, HeroState, KesselRuntime, MissionRuntime, MissionSpec, Unit } from './types';

/** True for the Ace hero (a unit of kind 'ace' with her hero state). */
export const isAce = (u: Unit): boolean => u.kind === 'ace' && !!u.hero;

/** True for the Ace bailed out and on foot (A2). */
export const aceAfoot = (u: Unit): boolean => u.kind === 'ace' && u.hero?.afoot === true;

/** The kind the screen draws her as: a soldier on foot, otherwise her own (anything else, itself). Never for the rules. */
export const aceLook = (u: Unit): UnitKind => (u.kind !== 'ace' || !u.hero ? u.kind : u.hero.afoot ? 'rifleman' : (u.hero.wheel ?? u.kind));

/** A short line for the hero bar about what the Ace is doing beyond her ability, or null. */
export function aceStatus(s: GameState, u: Unit): string | null {
  const h = u.hero;
  if (!h || u.kind !== 'ace') return null;
  if (h.afoot) return h.caught ? `Taken in ${Math.ceil((ACE_CAPTURE_TICKS - h.caught) / 10)}s` : h.remount ? `Remounting ${Math.round((h.remount / ACE_REMOUNT_TICKS) * 100)}%` : 'On foot';
  if (standing(s, u)) return `Last stand ${Math.ceil((h.stand! - s.tick) / 10)}s`;
  if (h.active?.kind === 'overdrive' && !h.rammed && h.active.until > s.tick) return 'Ram ready';
  if (inDuel(s, u)) return 'Duelling';
  const n = platoonOf(s, u).length;
  if (n) return `Platoon of ${n}`;
  if (h.wheel) return h.remount ? `Remounting ${Math.round((h.remount / ACE_REMOUNT_TICKS) * 100)}%` : `In a ${UNITS[h.wheel].name}`;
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
  // A4: an Ace of `by`'s team senses her.
  if (sensedBy(s, u, by)) return true;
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
  // At the wheel of one of her side's tanks (A6), she passes for that tank.
  const kind = u.hero?.wheel ?? 'tank';
  const c: Unit = { ...u, kind, hp: Math.max(u.hp > 0 ? 1 : 0, Math.round(share * UNITS[kind].hp)) };
  delete c.hero;
  delete c.maxHp;
  return c;
}

/**
 * A kill (credit, tick.ts): one more mark, to ACE_MARKS_MAX, in place. A4: a rival Ace knocked out in her tank
 * is ACE_DUEL_MARKS, and she holds a grudge against the one who did it.
 */
export function aceMark(s: GameState, u: Unit, victim?: Unit): void {
  const h = u.hero;
  if (!h || u.kind !== 'ace') return;
  const rival = !!victim && isAce(victim) && !victim.hero!.afoot && isEnemy(s, u.owner, victim.owner);
  if (rival) {
    victim!.hero!.grudge = u.id;
    tell(s, u.owner, `The Ace has knocked out the enemy Ace: ${ACE_DUEL_MARKS} kill marks.`, 'good');
    tell(s, victim!.owner, 'Our Ace was knocked out by the enemy Ace. She will not forget it.', 'bad');
  }
  // A5: in her last stand, each kill gives back ACE_STAND_HEAL of her health.
  if (standing(s, u)) u.hp = Math.min(maxHpOf(u), u.hp + Math.round(maxHpOf(u) * ACE_STAND_HEAL));
  const n = Math.min(ACE_MARKS_MAX, (h.marks ?? 0) + (rival ? ACE_DUEL_MARKS : 1));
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
export function aceTick(s: GameState, u: Unit, kill?: (v: Unit) => void): void {
  const h = u.hero;
  if (!h || u.kind !== 'ace') return;
  if ((s.tick + u.id) % 5 === 0 && (h.sensed || s.units.some(v => v !== u && v.kind === 'ace' && v.hero && v.hp > 0 && isEnemy(s, u.owner, v.owner)))) senseStep(s, u, h);
  if (h.afoot) {
    aceAfootStep(s, u, h);
    return;
  }
  if (h.shown !== undefined && h.shown <= s.tick) delete h.shown;
  if (h.hits && h.hits.every(t => s.tick - t >= ACE_GIVEAWAY_TICKS)) delete h.hits;
  if (h.repaint !== undefined) repaintStep(s, u, h);
  // A6: at the wheel of a borrowed tank, home brings her prototype back.
  if (h.wheel) homeStep(s, u, h);
  // A5: the ram, and the last stand.
  if (h.rammed && !(h.active?.kind === 'overdrive' && h.active.until > s.tick)) delete h.rammed;
  if (h.ram !== undefined) ramStep(s, u, h, kill);
  if (h.stand !== undefined && h.stand <= s.tick) delete h.stand;
  if (!h.stood && u.hp > 0 && u.hp < maxHpOf(u) * ACE_STAND_AT) {
    h.stood = true;
    h.stand = s.tick + ACE_STAND_TICKS;
    tell(s, u.owner, `The Ace is making a last stand: ${ACE_STAND_TICKS / 10} seconds of harder hitting, each kill patching her up.`, 'good');
  }
  if ((s.tick + u.id) % 5 === 0 && s.units.some(v => v.platoon === u.id)) platoonStep(s, u);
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
  if (acePainted(e)) return ACE_FOCUS_TILES;
  // A5: a known Ace in her last stand is nearly done; finish her before she mends.
  if (standing(s, e) && aceKnown(s, e, owner)) return ACE_FOCUS_TILES;
  // A3: a known Ace leading a platoon is its head; take it off.
  return aceShown(s, e) && leads(s, e) ? ACE_FOCUS_TILES : 0;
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
      if (u.owner === owner) {
        if (!u.hero.nemesis && aiWheel(s, owner, u)) continue;
        walkHome(s, u);
      }
      else if (isEnemy(s, owner, u.owner)) goTake(s, owner, u);
      continue;
    }
    if (u.owner !== owner) continue;
    const h = u.hero;
    // A4: the duel, the grudge, and Kessel's Overdrive.
    if (rivalAi(s, owner, u)) continue;
    if (h.repaint !== undefined || u.order.type !== 'idle' || u.path.length > 0) continue;
    const m = s.ai[owner];
    // A3: a platoon of the nearest tanks in her wave while it gathers.
    if (gathering(s, owner, u) && !leads(s, u)) aiPlatoon(s, owner, u);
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
  platoonBroken(s, u);
  if (u.hero?.nemesis === 'kessel') kesselEnds(s, 'destroyed', 'Major Kessel is dead. The Combine\'s Ace will not come back.');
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
  delete h.wheel;
  delete h.ram;
  delete h.rammed;
  delete h.stood;
  delete h.stand;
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
  platoonBroken(s, u);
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
      if (takePrisoner(s, u, by)) {
        if (h.nemesis === 'kessel') kesselEnds(s, 'destroyed', 'Major Kessel is our prisoner. The Combine\'s Ace will not come back.');
        return;
      }
    } else h.caught = n;
  }
  homeStep(s, u, h);
}

/**
 * Remounting (A2, and A6 at the wheel of a borrowed tank), in place: within ACE_REMOUNT_RANGE of her side's War
 * Factory or Command Yard the count runs to ACE_REMOUNT_TICKS, then she is in a new prototype (paid for in free play).
 */
function homeStep(s: GameState, u: Unit, h: HeroState): void {
  const home = s.buildings.some(b => remountsAt(b, u.owner) && distToBuilding(u.x, u.y, b) <= ACE_REMOUNT_RANGE);
  if (!home) {
    delete h.remount;
    return;
  }
  // A4: Major Kessel does not remount; home on foot, he gets away, to come back stronger.
  if (h.nemesis === 'kessel' && h.afoot) {
    u.hp = 0;
    u.taken = true;
    kesselEnds(s, 'escaped', 'Major Kessel has got away on foot. He will be back, and stronger.');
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
  // A6: the tank she borrowed is handed back beside her, as worn as it was.
  if (h.wheel) {
    const share = u.hp / Math.max(1, maxHpOf(u));
    const [t] = placeUnits(s, u.owner, [h.wheel], u.x, u.y + 1);
    if (t) t.hp = Math.max(1, Math.round(maxHpOf(t) * share));
  }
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

// ---------------------------------------------------------------------------------------------
// A3: platoon leader

/** True for a tank of a kind that may follow the Ace (ACE_TANK_KINDS), not a hero. */
export const isTankKind = (u: Unit): boolean => ACE_TANK_KINDS.includes(u.kind) && !u.hero;

/** The tanks following this Ace, standing. */
export function platoonOf(s: GameState, a: Unit): Unit[] {
  return s.units.filter(v => v.platoon === a.id && v.hp > 0);
}

/** True when this Ace leads a platoon. */
export const leads = (s: GameState, a: Unit): boolean => s.units.some(v => v.platoon === a.id && v.hp > 0);

/** Why side `side` cannot give the Ace `id` these tanks as her platoon now (none: break it up), or null. */
export function platoonProblem(s: GameState, side: Owner, id: number, ids: unknown): string | null {
  const a = s.units.find(v => v.id === id);
  if (!a || a.hp <= 0 || a.owner !== side || !isAce(a)) return 'Choose the Ace';
  if (a.hero!.afoot) return 'On foot, the Ace leads nobody';
  if (!Array.isArray(ids) || ids.length > ACE_PLATOON_MAX || !ids.every(x => Number.isInteger(x)) || new Set(ids).size !== ids.length) return `Choose up to ${ACE_PLATOON_MAX} tanks`;
  if (!ids.length) return leads(s, a) ? null : 'She leads no platoon';
  for (const x of ids as number[]) {
    const v = s.units.find(w => w.id === x);
    if (!v || v.hp <= 0 || v.owner !== side || !isTankKind(v)) return 'Only her own side\'s tanks can follow her';
    if (dist(v.x, v.y, a.x, a.y) > ACE_PLATOON_RANGE) return `Her platoon must be within ${ACE_PLATOON_RANGE} tiles of her`;
  }
  return null;
}

/** Forms her platoon from these tanks (replacing any before), or breaks it up with none. In place; check platoonProblem first. */
export function doPlatoon(s: GameState, side: Owner, id: number, ids: number[]): void {
  for (const v of s.units) if (v.platoon === id) delete v.platoon;
  for (const v of s.units) if (ids.includes(v.id)) v.platoon = id;
  tell(s, side, ids.length ? `The Ace leads a platoon of ${ids.length}: within ${ACE_PLATOON_RANGE} tiles they reload faster, take up her target and keep up with her Overdrive.` : 'The Ace\'s platoon is broken up.', 'info');
}

/**
 * Every few ticks, from aceTick, in place: each member within ACE_PLATOON_RANGE that is idle or attack-moving
 * takes up her target, if it can hit it. A member that has wandered off stays hers but does nothing.
 */
function platoonStep(s: GameState, a: Unit): void {
  const target = a.engage;
  if (!target) return;
  const tu = s.units.find(v => v.id === target && v.hp > 0);
  const tb = tu ? undefined : s.buildings.find(b => b.id === target && b.hp > 0);
  if (!tu && !tb) return;
  for (const v of s.units) {
    if (v.platoon !== a.id || v.hp <= 0 || v.engage === target) continue;
    if (v.order.type !== 'idle' && v.order.type !== 'attackMove') continue;
    if (dist(v.x, v.y, a.x, a.y) > ACE_PLATOON_RANGE) continue;
    const w = unitSpecOf(s, v).weapon;
    if (!w || !canHit(w, tu ? { unit: tu } : { building: tb! })) continue;
    v.engage = target;
  }
}

/** The leader of this platoon member, if she is in her tank and within ACE_PLATOON_RANGE. */
function leaderNear(s: GameState, v: Unit): Unit | undefined {
  const a = s.units.find(x => x.id === v.platoon);
  if (!a || a.hp <= 0 || !a.hero || a.hero.afoot) return undefined;
  return Math.abs(a.x - v.x) <= ACE_PLATOON_RANGE && Math.abs(a.y - v.y) <= ACE_PLATOON_RANGE && dist(a.x, a.y, v.x, v.y) <= ACE_PLATOON_RANGE ? a : undefined;
}

/** The reload multiplier her platoon gives a member near her (tick.ts): ACE_PLATOON_RELOAD, else 1. */
export const platoonReloadMul = (s: GameState, v: Unit): number => (v.platoon !== undefined && leaderNear(s, v) ? ACE_PLATOON_RELOAD : 1);

/** The speed multiplier her Overdrive gives a member near her (stepAlong, tick.ts): OVERDRIVE_SPEED, else 1. */
export function platoonSpeedMul(s: GameState, v: Unit): number {
  if (v.platoon === undefined) return 1;
  const a = leaderNear(s, v);
  return a?.hero?.active?.kind === 'overdrive' && a.hero.active.until > s.tick ? OVERDRIVE_SPEED : 1;
}

/** She is knocked out or gone (aceBailOut, aceFallen), in place: her platoon is broken and wavers for ACE_PLATOON_LEADERLESS_TICKS. */
export function platoonBroken(s: GameState, a: Unit): void {
  let n = 0;
  const until = s.tick + ACE_PLATOON_LEADERLESS_TICKS;
  for (const v of s.units) {
    if (v.platoon !== a.id) continue;
    delete v.platoon;
    if (v.hp <= 0) continue;
    v.dread = Math.max(v.dread ?? 0, until);
    n++;
  }
  if (n) tell(s, a.owner, `The Ace is knocked out: her platoon is leaderless and wavers for ${ACE_PLATOON_LEADERLESS_TICKS / 10} seconds.`, 'bad');
}

/** The computer's Ace, gathering for an attack: a platoon of the nearest tanks in her wave within ACE_PLATOON_RANGE. */
function aiPlatoon(s: GameState, owner: Owner, a: Unit): void {
  const wave = s.ai[owner]?.waveIds;
  if (!Array.isArray(wave)) return;
  const near = s.units
    .filter(v => v.owner === owner && v.hp > 0 && isTankKind(v) && wave.includes(v.id) && v.platoon === undefined && dist(v.x, v.y, a.x, a.y) <= ACE_PLATOON_RANGE)
    .sort((p, q) => dist(p.x, p.y, a.x, a.y) - dist(q.x, q.y, a.x, a.y) || p.id - q.id)
    .slice(0, ACE_PLATOON_MAX)
    .map(v => v.id);
  if (near.length && platoonProblem(s, owner, a.id, near) === null) doPlatoon(s, owner, a.id, near);
}

/** migrateState's part: a platoon mark kept only on a tank of its Ace's side whose Ace stands in her tank. */
export function migratePlatoons(out: GameState): void {
  if (!out.units.some(u => u.platoon !== undefined)) return;
  out.units = out.units.map(v => {
    if (v.platoon === undefined) return v;
    const a = Number.isInteger(v.platoon) ? out.units.find(x => x.id === v.platoon) : undefined;
    if (a && isAce(a) && !a.hero!.afoot && a.owner === v.owner && isTankKind(v)) return v;
    const c = { ...v };
    delete c.platoon;
    return c;
  });
}

// ---------------------------------------------------------------------------------------------
// A4: the nemesis

/** How far this Ace senses rival `v`: ACE_SENSE_RANGE, twice that for the one she holds a grudge against. */
const senseRange = (a: Unit, v: Unit): number => (a.hero?.grudge === v.id ? ACE_SENSE_RANGE * 2 : ACE_SENSE_RANGE);

/** True when an Ace of side `by`'s team senses this enemy Ace. */
function sensedBy(s: GameState, u: Unit, by: Owner): boolean {
  for (const a of s.units) {
    if (a === u || a.kind !== 'ace' || !a.hero || a.hp <= 0 || !isAlly(s, a.owner, by)) continue;
    const r = senseRange(a, u);
    if (Math.abs(a.x - u.x) <= r && Math.abs(a.y - u.y) <= r && dist(a.x, a.y, u.x, u.y) <= r) return true;
  }
  return false;
}

/** A compass word for the way from (x, y) to (tx, ty). */
function compass(x: number, y: number, tx: number, ty: number): string {
  const ang = Math.atan2(ty - y, tx - x);
  const names = ['east', 'south-east', 'south', 'south-west', 'west', 'north-west', 'north', 'north-east'];
  return names[((Math.round(ang / (Math.PI / 4)) % 8) + 8) % 8];
}

/** Every few ticks, from aceTick, in place: rival Aces coming into her sense are announced to her side, once each time. */
function senseStep(s: GameState, u: Unit, h: HeroState): void {
  const now: number[] = [];
  for (const v of s.units) {
    if (v === u || v.kind !== 'ace' || !v.hero || v.hp <= 0 || !isEnemy(s, u.owner, v.owner)) continue;
    const r = senseRange(u, v);
    if (dist(u.x, u.y, v.x, v.y) > r) continue;
    now.push(v.id);
    if (h.sensed?.includes(v.id)) continue;
    const who = v.hero.nemesis === 'kessel' ? 'Major Kessel' : 'the enemy Ace';
    tell(s, u.owner, `The Ace senses ${who} to the ${compass(u.x, u.y, v.x, v.y)}, ${Math.round(dist(u.x, u.y, v.x, v.y))} tiles off${h.grudge === v.id ? ': the one who knocked her out' : ''}.`, 'info');
  }
  // Replaced, never edited in place (cloneState copies the hero shallowly).
  if (now.length) h.sensed = now;
  else delete h.sensed;
}

/** The rival this Ace is duelling: an enemy Ace, both in their tanks, within ACE_DUEL_RANGE. */
export function duelRival(s: GameState, u: Unit): Unit | undefined {
  if (!isAce(u) || u.hero!.afoot) return undefined;
  return s.units.find(v => v !== u && isAce(v) && v.hp > 0 && !v.hero!.afoot && isEnemy(s, u.owner, v.owner) && dist(u.x, u.y, v.x, v.y) <= ACE_DUEL_RANGE);
}

/** True while this Ace is in a duel. */
export const inDuel = (s: GameState, u: Unit): boolean => !!duelRival(s, u);

/**
 * The damage multiplier on the Ace's shot at target `t` (tick.ts, where she fires): ACE_DUEL_MUL at a rival Ace
 * she is duelling, ACE_GRUDGE_MUL at the one she holds a grudge against (any range, on foot or not), else 1.
 */
export function aceFireMul(s: GameState, u: Unit, t: { unit?: Unit }): number {
  const v = t.unit;
  const h = u.hero;
  // A5: her last stand, at anything.
  const stand = standing(s, u) ? ACE_STAND_MUL : 1;
  if (!h || u.kind !== 'ace' || !v || v.kind !== 'ace' || !v.hero || !isEnemy(s, u.owner, v.owner)) return stand;
  let m = 1;
  if (!h.afoot && !v.hero.afoot && dist(u.x, u.y, v.x, v.y) <= ACE_DUEL_RANGE) m = ACE_DUEL_MUL;
  if (h.grudge === v.id) m = Math.max(m, ACE_GRUDGE_MUL);
  return m * stand;
}

/**
 * The computer's own Ace and her rival, once per decision (aceAi), in place; true when it gave her an order.
 * - In a duel, under ACE_DUEL_RETREAT of her health while the rival has more: she pulls back home.
 * - Otherwise, sensing the rival she holds a grudge against (and above half health), she goes for her.
 * - Kessel (a mission's computer Ace, where the free-play hero plan never runs) uses Overdrive in a fight.
 */
function rivalAi(s: GameState, owner: Owner, u: Unit): boolean {
  const h = u.hero!;
  if (h.afoot) return false;
  if (h.nemesis && u.engage && !h.active && h.abilityCd === 0) doOverdrive(s, u);
  // A5: in Overdrive with an enemy vehicle beside her, she rams it.
  if (ramProblem(s, owner, u.id) === null) doRam(s, owner, u.id);
  const share = (x: Unit) => x.hp / Math.max(1, maxHpOf(x));
  const r = duelRival(s, u);
  if (r && share(u) < ACE_DUEL_RETREAT && share(r) > share(u)) {
    const b = homeFor(s, u);
    if (b && !(u.order.type === 'move' && u.queue.length === 0 && distToBuilding(u.order.x, u.order.y, b) < 3)) {
      const c = buildingCentre(b);
      u.order = { type: 'move', x: c.x, y: c.y };
      u.path = [];
      u.pathGoal = -1;
      u.engage = 0;
      return true;
    }
    return false;
  }
  if (h.grudge !== undefined && share(u) > 0.5 && u.engage !== h.grudge) {
    const v = s.units.find(x => x.id === h.grudge && x.hp > 0 && isEnemy(s, owner, x.owner));
    if (v && dist(u.x, u.y, v.x, v.y) <= senseRange(u, v) && (u.order.type === 'idle' || u.order.type === 'attackMove')) {
      u.order = { type: 'attack', target: v.id };
      u.path = [];
      u.pathGoal = -1;
      u.engage = v.id;
      return true;
    }
  }
  return false;
}

/** Overdrive for a computer Ace outside the free-play hero plan (mission.ts doAbility's rule, in place). */
function doOverdrive(s: GameState, u: Unit): void {
  const h = u.hero!;
  h.active = { kind: 'overdrive', until: s.tick + OVERDRIVE_TICKS };
  h.abilityCd = abilityCooldown('ace', h.level, h.talents);
}

// ---- Major Kessel -----------------------------------------------------------------------------

/** Kessel's level and marks after getting away from `beaten` missions. */
export function kesselStrength(beaten: number): { level: number; marks: number } {
  return { level: Math.min(HERO_MAX_LEVEL, KESSEL_LEVEL + beaten), marks: Math.min(ACE_MARKS_MAX, KESSEL_MARKS + KESSEL_MARKS_PER_RETURN * beaten) };
}

/** The runtime record for a mission's Kessel, from its spec and the campaign's count (createMissionState); null if he is destroyed or not in it. */
export function kesselFor(spec: MissionSpec, beaten: number | null | undefined): KesselRuntime | null {
  if (!spec.kessel || beaten === null) return null;
  const k = spec.kessel;
  return { at: k.at, x: k.x, y: k.y, ...(k.tx !== undefined && k.ty !== undefined ? { tx: k.tx, ty: k.ty } : {}), say: k.say, ...kesselStrength(beaten ?? 0), state: 'waiting' };
}

/** What has become of Kessel, replaced whole (never edited in place), with the player told. */
function kesselEnds(s: GameState, state: 'escaped' | 'destroyed', text: string): void {
  const k = s.mission?.kessel;
  if (!k || k.state !== 'field') return;
  s.mission!.kessel = { ...k, state };
  tell(s, 0, text, state === 'destroyed' ? 'good' : 'bad');
}

/** Once a tick, from evaluateMission, in place: Kessel arrives when his time comes. A no-op without him. */
export function kesselStep(s: GameState): void {
  const k = s.mission?.kessel;
  if (!k || k.state !== 'waiting' || s.tick < k.at) return;
  const [u] = placeUnits(s, 1, ['ace'], k.x, k.y);
  if (!u) return;
  u.hero = { level: k.level, xp: HERO_LEVEL_XP[k.level - 1] ?? 0, abilityCd: 0, marks: k.marks, painted: true, nemesis: 'kessel' };
  setMaxHp(u, heroMaxHp(s, u, k.level));
  u.hp = maxHpOf(u);
  if (k.tx !== undefined && k.ty !== undefined) u.order = { type: 'attackMove', x: k.tx, y: k.ty };
  s.mission!.kessel = { ...k, state: 'field', id: u.id };
  tell(s, 0, k.say, 'bad');
}

/** For missionOutcome: what became of Kessel in this battle, or undefined when he was not in it. */
export function kesselFate(s: GameState): 'unbeaten' | 'beaten' | 'destroyed' | undefined {
  const k = s.mission?.kessel;
  if (!k) return undefined;
  if (k.state === 'destroyed') return 'destroyed';
  if (k.state === 'escaped') return 'beaten';
  if (k.state === 'field') return s.units.some(u => u.id === k.id && u.hp > 0 && u.hero?.afoot) ? 'beaten' : s.units.some(u => u.id === k.id && u.hp > 0) ? 'unbeaten' : 'destroyed';
  return 'unbeaten';
}

/** migrateState's part for a mission's Kessel: kept only when sound, else dropped. */
export function migrateKessel(m: MissionRuntime): void {
  const k = m.kessel as Partial<KesselRuntime> | undefined;
  if (k === undefined) return;
  const fin = (v: unknown) => typeof v === 'number' && Number.isFinite(v);
  const whole = (v: unknown, lo: number, hi: number) => Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi;
  const ok =
    !!k && typeof k === 'object' && whole(k.at, 0, Number.MAX_SAFE_INTEGER) && fin(k.x) && fin(k.y) && typeof k.say === 'string' &&
    whole(k.level, 1, HERO_MAX_LEVEL) && whole(k.marks, 1, ACE_MARKS_MAX) && (k.state === 'waiting' || k.state === 'field' || k.state === 'escaped' || k.state === 'destroyed') &&
    (k.state !== 'field' || whole(k.id, 1, Number.MAX_SAFE_INTEGER)) && (k.tx === undefined) === (k.ty === undefined) && (k.tx === undefined || (fin(k.tx) && fin(k.ty)));
  if (!ok) {
    delete m.kessel;
    return;
  }
  m.kessel = { at: k.at!, x: k.x!, y: k.y!, ...(k.tx !== undefined ? { tx: k.tx, ty: k.ty } : {}), say: k.say!, level: k.level!, marks: k.marks!, state: k.state!, ...(k.state === 'field' ? { id: k.id } : {}) };
}

// ---------------------------------------------------------------------------------------------
// A5: ram and last stand

/** True while this Ace makes her last stand. */
export const standing = (s: GameState, u: Unit): boolean => u.hero?.stand !== undefined && u.hero.stand > s.tick;

/** The enemy ground vehicle nearest her within ACE_RAM_RANGE that her side can see, or undefined. */
function ramTarget(s: GameState, u: Unit): Unit | undefined {
  let best: Unit | undefined;
  let bd = Infinity;
  for (const v of s.units) {
    if (v.hp <= 0 || !isEnemy(s, u.owner, v.owner) || Math.abs(v.x - u.x) > ACE_RAM_RANGE || Math.abs(v.y - u.y) > ACE_RAM_RANGE) continue;
    if (unitSpecOf(s, v).category !== 'vehicle' || isAir(v)) continue;
    if (v.kind === 'ace' && v.hero?.afoot) continue;
    const d = dist(u.x, u.y, v.x, v.y);
    if (d <= ACE_RAM_RANGE && d < bd && seenBy(s, v, u.owner)) {
      bd = d;
      best = v;
    }
  }
  return best;
}

/** Why side `side` cannot have the Ace `id` ram now, or null. */
export function ramProblem(s: GameState, side: Owner, id: number): string | null {
  const u = s.units.find(v => v.id === id);
  if (!u || u.hp <= 0 || u.owner !== side || !isAce(u)) return 'Choose the Ace';
  const h = u.hero!;
  if (h.afoot) return 'On foot, the Ace has no tank to ram with';
  if (!(h.active?.kind === 'overdrive' && h.active.until > s.tick)) return 'She rams only in Overdrive';
  if (h.rammed || h.ram !== undefined) return 'She has rammed in this Overdrive';
  if (!ramTarget(s, u)) return `No enemy vehicle within ${ACE_RAM_RANGE} tiles`;
  return null;
}

/** Sets her ram on the nearest enemy vehicle beside her, done on the next tick (ramStep). In place; check ramProblem first. */
export function doRam(s: GameState, side: Owner, id: number): void {
  const u = s.units.find(v => v.id === id)!;
  const v = ramTarget(s, u)!;
  u.hero!.ram = v.id;
}

/** The ram itself, from aceTick, in place: the vehicle hit and stunned (or destroyed, a kill as any other), and her own share. */
function ramStep(s: GameState, u: Unit, h: HeroState, kill?: (v: Unit) => void): void {
  const id = h.ram!;
  delete h.ram;
  const v = s.units.find(x => x.id === id);
  if (!v || v.hp <= 0 || !isEnemy(s, u.owner, v.owner) || dist(u.x, u.y, v.x, v.y) > ACE_RAM_RANGE + 0.5) {
    tell(s, u.owner, 'The Ace missed her ram.', 'bad');
    return;
  }
  h.rammed = true;
  v.hp -= Math.max(1, Math.round(maxHpOf(v) * ACE_RAM_SHARE));
  u.hp -= Math.max(1, Math.round(maxHpOf(u) * ACE_RAM_SELF));
  s.effects.push({ id: s.nextId++, kind: 'boom', x: (u.x + v.x) / 2, y: (u.y + v.y) / 2, at: s.tick, size: 0.5 });
  if (v.hp <= 0) {
    if (kill) kill(v);
    tell(s, u.owner, 'The Ace rammed an enemy vehicle to pieces.', 'good');
    return;
  }
  v.stun = s.tick + ACE_RAM_STUN_TICKS;
  v.path = [];
  tell(s, u.owner, `The Ace rammed an enemy vehicle: stunned for ${ACE_RAM_STUN_TICKS / 10} seconds.`, 'good');
  tell(s, v.owner, 'The enemy Ace rammed one of our vehicles.', 'bad');
}

/** True while this unit is stunned by a ram (the unit loop, tick.ts, skips it). */
export const stunned = (s: GameState, u: Unit): boolean => u.stun !== undefined && u.stun > s.tick;

// ---------------------------------------------------------------------------------------------
// A6: taking the wheel

/** True for one of side `owner`'s tanks the Ace may climb into: a kind in ACE_WHEEL_KINDS, not a hero, in no squad, carrying no one, not driven by a Commando's crew (C3). */
const wheelable = (v: Unit, owner: Owner): boolean => v.owner === owner && v.hp > 0 && ACE_WHEEL_KINDS.includes(v.kind) && !v.hero && v.squad === undefined && !v.carried?.length && !v.crewOf;

/** The nearest such tank of hers within `r` of her, or undefined. */
function wheelTarget(s: GameState, u: Unit, r = ACE_WHEEL_RANGE): Unit | undefined {
  let best: Unit | undefined;
  let bd = Infinity;
  for (const v of s.units) {
    if (!wheelable(v, u.owner) || Math.abs(v.x - u.x) > r || Math.abs(v.y - u.y) > r) continue;
    const d = dist(u.x, u.y, v.x, v.y);
    if (d <= r && d < bd) {
      bd = d;
      best = v;
    }
  }
  return best;
}

/** Why side `side`'s Ace `id` cannot take the wheel now, or null. */
export function wheelProblem(s: GameState, side: Owner, id: number): string | null {
  const u = s.units.find(v => v.id === id);
  if (!u || u.hp <= 0 || u.owner !== side || !isAce(u)) return 'Choose the Ace';
  if (!u.hero!.afoot) return 'She takes the wheel only on foot';
  if (!wheelTarget(s, u)) return `None of your tanks within ${ACE_WHEEL_RANGE} tiles`;
  return null;
}

/**
 * She climbs into the nearest of her side's tanks beside her, in place (check wheelProblem first): the tank leaves
 * the field and she takes its place, its kind in `HeroState.wheel`, at its share of health on her own full health
 * for that kind (her level and talents on its numbers).
 */
export function doWheel(s: GameState, side: Owner, id: number): void {
  const u = s.units.find(v => v.id === id)!;
  const v = wheelTarget(s, u)!;
  const h = u.hero!;
  const share = v.hp / Math.max(1, maxHpOf(v));
  s.units = s.units.filter(x => x !== v);
  delete h.afoot;
  delete h.remount;
  delete h.caught;
  h.wheel = v.kind;
  u.x = v.x;
  u.y = v.y;
  u.fx = v.fx;
  u.fy = v.fy;
  setMaxHp(u, heroMaxHp(s, u, h.level));
  u.hp = Math.max(1, Math.round(maxHpOf(u) * share));
  u.cooldown = 0;
  u.order = { type: 'idle' };
  u.path = [];
  u.pathGoal = -1;
  u.queue = [];
  u.engage = 0;
  tell(s, side, `The Ace has taken the wheel of a ${UNITS[v.kind].name}. Her prototype comes back only at home.`, 'good');
}

/**
 * The computer's own Ace on foot (aceAi): one of its tanks within ACE_PLATOON_RANGE and nearer than home is
 * climbed into, or walked to. True when it gave her an order.
 */
function aiWheel(s: GameState, owner: Owner, u: Unit): boolean {
  if (wheelProblem(s, owner, u.id) === null) {
    doWheel(s, owner, u.id);
    return true;
  }
  const v = wheelTarget(s, u, ACE_PLATOON_RANGE);
  if (!v) return false;
  const home = homeFor(s, u);
  if (home && distToBuilding(u.x, u.y, home) <= dist(u.x, u.y, v.x, v.y)) return false;
  if (u.order.type === 'move' && Math.abs(u.order.x - v.x) < 1 && Math.abs(u.order.y - v.y) < 1) return true;
  u.order = { type: 'move', x: v.x, y: v.y };
  u.path = [];
  u.pathGoal = -1;
  u.queue = [];
  u.engage = 0;
  return true;
}
