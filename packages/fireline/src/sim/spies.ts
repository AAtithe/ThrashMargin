/**
 * Spies (fireline-spies-design.md).
 *
 * - Cover: a Spy is seen by nothing of the other side but its own Spies within SPY_SPOT_RANGE and
 *   its working Intelligence Centres within INTEL_SWEEP_RADIUS. No soldier, structure, Recon Plane or
 *   recon sweep sees him. Two opposing Spies that come within range unmask each other.
 * - Blown: a Spy who is unmasked, or who fires, has his cover blown to every enemy for SPY_BLOWN_TICKS.
 *   While it is blown anyone sees him, and the enemy's armed troops within SPY_ALERT_RADIUS turn on him.
 * - The order: a Spy hero told to attack an enemy structure walks to it and infiltrates it (tick.ts
 *   calls spyErrandStep, one of the hero errands of heroErrand.ts), waiting beside it if Infiltrate is
 *   still recharging.
 *
 * Everything here reads only the state and the tick: no clock, no dice.
 */
import { buildingCentre, dist, distToBuilding } from './grid';
import { ASSASSIN_RANGE, BUG_SIGHT, DEBRIEF_GATHER, DEBRIEF_SIGHT, DEBRIEF_TICKS, HERO_ABILITY, INTEL_SWEEP_RADIUS, SPY_ALERT_RADIUS, SPY_BLOWN_TICKS, SPY_SPOT_RANGE, UNITS, type Owner } from './rules';
import { canHit, isAir } from './air';
import { isAlly, isEnemy, sidesOf } from './sides';
import { log, tell } from './state';
import { exposeTurn } from './grandDiplomacy';
import { approach } from './heroErrand';
import { wellGuarded } from './bodyguard';
import { unitSpecOf } from './specs';
import { workingIntel } from './structures';
import { buildingSpecOf } from './specs';
import type { AiMemory, Building, GameState, Unit } from './types';

/** True while this Spy's cover is blown. */
export const coverBlown = (s: GameState, u: Unit): boolean => u.blown !== undefined && s.tick < u.blown;

/** True when a Spy of `by`'s team stands within SPY_SPOT_RANGE of this one, or one of its working Intelligence Centres covers him. Also what sees through the Feint's phantoms (doctrine.ts). */
export function spottedBy(s: GameState, u: Unit, by: Owner): boolean {
  for (const e of s.units) {
    if (e.kind !== 'spy' || e.hp <= 0 || e === u || !isAlly(s, e.owner, by)) continue;
    if (Math.abs(e.x - u.x) <= SPY_SPOT_RANGE && Math.abs(e.y - u.y) <= SPY_SPOT_RANGE && dist(e.x, e.y, u.x, u.y) <= SPY_SPOT_RANGE) return true;
  }
  for (const o of sidesOf(s)) {
    if (!isAlly(s, by, o)) continue;
    for (const i of workingIntel(s, o)) {
      const c = buildingCentre(i);
      if (dist(c.x, c.y, u.x, u.y) <= INTEL_SWEEP_RADIUS) return true;
    }
  }
  return false;
}

/**
 * Whether side `by` can currently see this unit. Anything but a Spy, always; a Spy, by his own side
 * and its allies always, by anyone while his cover is blown, and otherwise only by a team whose Spy
 * or Intelligence Centre has him in reach.
 */
export function isDetected(s: GameState, u: Unit, by: Owner): boolean {
  if (u.kind !== 'spy' || isAlly(s, u.owner, by)) return true;
  if (coverBlown(s, u)) return true;
  return spottedBy(s, u, by);
}

/** The first side at war with this Spy's that has him in reach of its Spy or Intelligence Centre, or null. */
function unmaskedBy(s: GameState, u: Unit): Owner | null {
  for (const o of sidesOf(s)) if (isEnemy(s, u.owner, o) && spottedBy(s, u, o)) return o;
  return null;
}

/**
 * Blows this Spy's cover (or keeps it blown) for SPY_BLOWN_TICKS from now. Freshly blown, the enemy's
 * armed troops close by turn on him and both sides hear of it. `by` is the side that unmasked him,
 * or null when he gave himself away by firing.
 */
export function blowCover(s: GameState, u: Unit, by: Owner | null, why = 'Our Spy fired and gave himself away.'): void {
  const fresh = !coverBlown(s, u);
  u.blown = s.tick + SPY_BLOWN_TICKS;
  if (!fresh) return;
  alertNear(s, u);
  // Each side hears its own (tell): against the computer exactly the old log of side 0; online, each person theirs.
  tell(s, u.owner, by === null ? why : 'Our Spy has been unmasked. Get him out.', 'bad');
  if (by !== null) {
    for (const o of sidesOf(s)) if (o !== u.owner && isAlly(s, o, by) && isEnemy(s, o, u.owner)) tell(s, o, 'An enemy Spy has been unmasked. Our troops nearby are on him.', 'good');
  }
}

/** The enemy's armed ground troops within SPY_ALERT_RADIUS of a blown Spy, idle and not holding fire, turn on him. */
function alertNear(s: GameState, u: Unit): void {
  const r = SPY_ALERT_RADIUS;
  for (const v of s.units) {
    if (v.hp <= 0 || v.kind === 'spy' || !isEnemy(s, v.owner, u.owner) || v.order.type !== 'idle' || v.stance === 'hold' || isAir(v)) continue;
    if (Math.abs(v.x - u.x) > r || Math.abs(v.y - u.y) > r || dist(v.x, v.y, u.x, u.y) > r) continue;
    const w = unitSpecOf(s, v).weapon;
    if (!w || !canHit(w, { unit: u }) || UNITS[v.kind].category === 'naval') continue;
    v.engage = u.id;
  }
}

/**
 * One tick of the cover rule, in place: an expired blown mark is dropped, and every Spy an enemy
 * Spy or Intelligence Centre has in reach has his cover blown. A blown Spy keeps the troops round him
 * alert, every SPY_REALERT_TICKS. A no-op in a battle without Spies.
 */
export function spiesStep(s: GameState): void {
  sweepBugs(s);
  expireDebriefs(s);
  for (const u of s.units) {
    if (u.kind !== 'spy' || u.hp <= 0) continue;
    if (u.blown !== undefined && s.tick >= u.blown) delete u.blown;
    const by = unmaskedBy(s, u);
    if (by !== null) blowCover(s, u, by);
    if (coverBlown(s, u) && (s.tick + u.id) % SPY_REALERT_TICKS === 0) alertNear(s, u);
  }
}

/** While a Spy's cover is blown, the troops round him are told of him again this often. */
const SPY_REALERT_TICKS = 20;

/** Assassinate (§11): true for a unit a Spy of `owner` may kill, an enemy hero or General, alive and on the ground. */
export function assassinTarget(s: GameState, owner: Owner, v: Unit): boolean {
  // heroes:F5: never a General in his command post.
  return v.hp > 0 && (!!v.hero || v.kind === 'general') && v.posted === undefined && isEnemy(s, owner, v.owner) && !isAir(v) && UNITS[v.kind].category !== 'naval';
}

/**
 * The Spy `u` kills `v` (in reach, Infiltrate ready), in place: `credit` books the kill, `cooldown` is
 * Infiltrate's recharge for him (ASSASSIN_COOLDOWN_MUL times the usual). His cover is blown at once.
 */
export function assassinate(s: GameState, u: Unit, v: Unit, cooldown: number, credit: () => void): void {
  // heroes:F4. A General with GENERAL_GUARDS_FOIL guards round him (bodyguard.ts): the guards stop the
  // Spy, his Infiltrate is spent all the same, and his cover is blown.
  if (wellGuarded(s, v)) {
    u.hero!.abilityCd = cooldown;
    tell(s, v.owner, 'An enemy Spy went for our General: his guards stopped him. The Spy is in the open.', 'good');
    if (coverBlown(s, u)) tell(s, u.owner, "The Spy could not get past the General's guards.", 'bad');
    blowCover(s, u, null, "The Spy could not get past the enemy General's guards and gave himself away. Get him out.");
    return;
  }
  v.hp = 0;
  credit();
  u.hero!.abilityCd = cooldown;
  s.effects.push({ id: s.nextId++, kind: 'infiltrate', x: v.x, y: v.y, at: s.tick, size: 0 });
  const name = unitSpecOf(s, v).name;
  tell(s, v.owner, `An enemy Spy has killed our ${name}.`, 'bad');
  // Blown already, the cover rule says nothing new: say what he did all the same.
  if (coverBlown(s, u)) tell(s, u.owner, `The Spy killed the enemy ${name}.`, 'good');
  blowCover(s, u, null, `The Spy killed the enemy ${name} and gave himself away. Get him out.`);
}

/**
 * What a Spy hero told to attack an enemy structure does this tick: walk to it, wait beside it while
 * Infiltrate recharges, and go in. `go` moves him (true once as close as the ground allows), `done`
 * ends the order, `use` infiltrates (abilityProblem's refusal, or null once done). Told to attack an
 * enemy hero or General, he follows him and `kill`s him once beside him with Infiltrate ready
 * (Assassinate, §11). Returns false for any other order (any other unit: he shoots, as before).
 */
export function spyErrandStep(
  s: GameState,
  u: Unit,
  go: (x: number, y: number) => boolean,
  stop: () => void,
  done: () => void,
  use: (target: number) => string | null,
  kill: (v: Unit) => void,
): boolean {
  if (u.order.type !== 'attack' || !u.hero) return false;
  const target = u.order.target;
  const b = s.buildings.find(x => x.id === target);
  if (!b) {
    const v = s.units.find(x => x.id === target);
    if (!v || !assassinTarget(s, u.owner, v)) return false;
    u.engage = 0;
    if (dist(u.x, u.y, v.x, v.y) > ASSASSIN_RANGE) {
      go(v.x, v.y);
      return true;
    }
    stop();
    if (u.hero.abilityCd > 0) return true; // Stays by him until Infiltrate is ready.
    kill(v);
    done();
    return true;
  }
  u.engage = 0;
  if (b.hp <= 0 || !isEnemy(s, u.owner, b.owner)) {
    done();
    return true;
  }
  // The walk is the hero errand's (heroErrand.ts), shared with the Engineer and the Commando.
  if (!approach(s, u, b, HERO_ABILITY.spy.range, go, done, 'The Spy cannot find a way in.')) return true;
  stop();
  if (u.hero.abilityCd > 0) return true; // Waits beside it until Infiltrate is ready.
  const why = use(b.id);
  if (why !== null) tell(s, u.owner, `The Spy: ${why}.`, 'info');
  done();
  return true;
}

// ---------------------------------------------------------------------------------------------
// The listening post (fireline-spies-design.md §9)

/** True while a bug of `viewer`'s team sits in this enemy structure. */
export const buggedFor = (s: GameState, b: Building, viewer: Owner): boolean =>
  b.bug !== undefined && b.hp > 0 && isAlly(s, b.bug, viewer) && !isAlly(s, b.owner, viewer);

/** The enemy sides `viewer`'s team has a listening post in: their research and production are read in the Intelligence panel. */
export function buggedSides(s: GameState, viewer: Owner): Owner[] {
  const out: Owner[] = [];
  for (const b of s.buildings) if (buggedFor(s, b, viewer) && !out.includes(b.owner)) out.push(b.owner);
  return out.sort((a, b) => a - b);
}

/** Marks for `owner`'s visibility the ground round each structure its own bugs are in (an ally's are read through teamVisibility). */
export function markBugs(s: GameState, owner: Owner, mark: (cx: number, cy: number, r: number) => void): void {
  for (const b of s.buildings) {
    if (b.bug !== owner || b.hp <= 0) continue;
    const spec = buildingSpecOf(s, b);
    const c = buildingCentre(b);
    mark(c.x, c.y, BUG_SIGHT + Math.max(spec.w, spec.h) / 2);
  }
}

/**
 * Bugs found, in place: one in a structure now held by its planter's team is gone, and so is one
 * that a Spy of the owner's team within SPY_SPOT_RANGE of the structure, or the owner's team's working
 * Intelligence Centre within INTEL_SWEEP_RADIUS of it, has found. Both sides hear of it.
 */
function sweepBugs(s: GameState): void {
  let spies: Unit[] | null = null;
  for (const b of s.buildings) {
    // Forged orders lapse unused.
    if (b.forged !== undefined && s.tick >= b.forged[1]) delete b.forged;
    if (b.bug === undefined) continue;
    if (b.hp <= 0 || isAlly(s, b.owner, b.bug)) {
      delete b.bug;
      continue;
    }
    spies ??= s.units.filter(u => u.kind === 'spy' && u.hp > 0);
    const found =
      spies.some(e => isAlly(s, e.owner, b.owner) && distToBuilding(e.x, e.y, b) <= SPY_SPOT_RANGE) ||
      sidesOf(s).some(o => isAlly(s, o, b.owner) && workingIntel(s, o).some(i => {
        const ic = buildingCentre(i);
        const c = buildingCentre(b);
        return dist(ic.x, ic.y, c.x, c.y) <= INTEL_SWEEP_RADIUS;
      }));
    if (found) dropBug(s, b);
  }
}

/** A bug found and removed, in place: both sides hear of it, and a turned commander's turn is exposed. The Engineer's sweep uses it too (engineers.ts). */
export function dropBug(s: GameState, b: Building): void {
  const by = b.bug!;
  delete b.bug;
  const name = buildingSpecOf(s, b).name;
  tell(s, b.owner, `A listening post was found in our ${name} and removed.`, 'good');
  for (const o of sidesOf(s)) if (o !== b.owner && isAlly(s, by, o)) tell(s, o, `Our listening post in the enemy ${name} has been found.`, 'bad');
  // Found in a Command Yard whose commander the Spy turned: the turn is exposed (Grand War).
  if (b.kind === 'hq') exposeTurn(s, b.owner, by, log);
}

// ---------------------------------------------------------------------------------------------
// Double agent (fireline-spies-design.md §12)

/** The side whose working Intelligence Centre has this fallen enemy Spy in reach (its garrison takes him), or null. */
function captorOf(s: GameState, u: Unit): Owner | null {
  for (const o of sidesOf(s)) {
    if (!isEnemy(s, u.owner, o)) continue;
    for (const i of workingIntel(s, o)) {
      const c = buildingCentre(i);
      if (dist(c.x, c.y, u.x, u.y) <= INTEL_SWEEP_RADIUS) return o;
    }
  }
  return null;
}

/** Where a commander's waves gather: the rally point of its first Barracks or War Factory that has one, or null. */
function gatherPoint(s: GameState, owner: Owner): { x: number; y: number } | null {
  for (const b of s.buildings) if (b.owner === owner && b.hp > 0 && (b.kind === 'barracks' || b.kind === 'factory') && b.rally) return b.rally;
  return null;
}

/** True once the wave a debrief named has been and gone (or the commander has moved past it). */
const waveSpent = (m: AiMemory, wave: number): boolean => m.wave > wave || (m.wave === wave && m.wavePhase === 0);

/**
 * A Spy has fallen (removeDead, before he is taken off the field), in place. Within reach of a
 * working enemy Intelligence Centre, its garrison takes him and he talks: every listening post his
 * team has in the captor's team's structures is found, and, his side being a commander, its next
 * attack wave is shown to the captor (markDebriefs) until it is spent or DEBRIEF_TICKS pass.
 */
export function takenAlive(s: GameState, u: Unit): void {
  if (u.kind !== 'spy' || u.deserted) return;
  const by = captorOf(s, u);
  if (by === null) return;
  talks(s, u.owner, by, 'Our Spy was taken alive at an enemy Intelligence Centre and has talked.', posts =>
    `An enemy Spy was taken at our Intelligence Centre and talked${posts ? `: he gave up ${posts === 1 ? 'a listening post' : `${posts} listening posts`} in our base` : ''}.`,
  );
}

/**
 * A man of side `of` taken by side `by` talks (the debrief path, shared by the Spy taken alive above and
 * every prisoner of prisoners.ts), in place: every listening post his team has in the captor's team's
 * structures is found, his side hears `ours`, the captor's team `theirs(posts found)`, and, his side
 * being a commander, its next attack wave is shown to the captor (markDebriefs) until it is spent or
 * DEBRIEF_TICKS pass.
 */
export function talks(s: GameState, of: Owner, by: Owner, ours: string, theirs: (posts: number) => string): void {
  let posts = 0;
  for (const b of s.buildings) {
    if (b.bug === undefined || b.hp <= 0 || !isAlly(s, b.bug, of) || !isAlly(s, b.owner, by)) continue;
    dropBug(s, b);
    posts++;
  }
  // Only a computer commander has attack waves to give up: never a side a person plays (online).
  const m = of !== 0 && !s.humans?.includes(of) ? s.ai[of] : undefined;
  // The captor's team hears what he says, each person their own (tell); against the computer, side 0 alone.
  const captors = sidesOf(s).filter(o => o !== of && isAlly(s, by, o));
  const told = captors.some(o => o === 0 || !!s.humans?.includes(o));
  const say = (text: string, tone: 'info' | 'good' | 'bad') => { for (const o of captors) tell(s, o, text, tone); };
  tell(s, of, ours, 'bad');
  say(theirs(posts), 'good');
  if (!m) return;
  const out = m.wavePhase >= 1;
  const wave = out ? m.wave : m.wave + 1;
  const due = Math.ceil((m.nextAttack - s.tick) / 600);
  if (!out && due > 10) {
    say('He says they plan no attack for now.', 'info');
    return;
  }
  const entry: [number, number, number, number] = [by, of, wave, s.tick + DEBRIEF_TICKS];
  s.debriefs = [...(s.debriefs ?? []).filter(d => !(d[0] === by && d[1] === of)), entry];
  if (!told) return;
  const g = gatherPoint(s, of);
  if (out) say(`He gave up their attack wave of ${m.waveIds.length}: it is marked on the map.`, 'good');
  else say(`He gave up their next attack wave: it gathers at the marked point, due ${due <= 0 ? 'now' : `in about ${due} min`}.`, 'good');
  if (g) s.effects.push({ id: s.nextId++, kind: 'recon', x: g.x, y: g.y, at: s.tick, size: DEBRIEF_GATHER });
}

/** Debriefs spent (their wave gone, their time up, or the commander gone) dropped, in place. Nothing without any. */
function expireDebriefs(s: GameState): void {
  if (!s.debriefs) return;
  const kept = s.debriefs.filter(([, of, wave, until]) => s.tick < until && !!s.ai[of] && !waveSpent(s.ai[of], wave));
  if (kept.length !== s.debriefs.length) {
    if (kept.length) s.debriefs = kept;
    else delete s.debriefs;
  }
}

/**
 * Marks for `owner`'s visibility what its captured Spies' debriefs show: the named wave's gathering
 * point until it sets off, and each of its members once it has formed (an ally's through teamVisibility).
 */
export function markDebriefs(s: GameState, owner: Owner, mark: (cx: number, cy: number, r: number) => void): void {
  if (!s.debriefs) return;
  for (const [by, of, wave, until] of s.debriefs) {
    const m = s.ai[of];
    if (by !== owner || s.tick >= until || !m || waveSpent(m, wave)) continue;
    const formed = m.wave === wave;
    if (!formed || m.wavePhase === 1) {
      const g = gatherPoint(s, of as Owner);
      if (g) mark(g.x, g.y, DEBRIEF_GATHER);
    }
    if (!formed) continue;
    const ids = new Set(m.waveIds);
    for (const v of s.units) if (v.owner === of && v.hp > 0 && ids.has(v.id)) mark(v.x, v.y, DEBRIEF_SIGHT);
  }
}

// ---------------------------------------------------------------------------------------------
// Forged orders (fireline-spies-design.md §13)

/** True while forged orders of `viewer`'s team stand in this enemy War Factory (for the badge and the panel). */
export const forgedHeld = (s: GameState, b: Building, viewer: Owner): boolean =>
  b.forged !== undefined && s.tick < b.forged[1] && b.hp > 0 && isAlly(s, b.forged[0] as Owner, viewer) && !isAlly(s, b.owner, viewer);

/**
 * The side a vehicle this War Factory has just finished for `owner` goes to: the side whose Spy left
 * forged orders in it, while they stand and the two are still at war, or `owner`. In place: the orders
 * are used up (or dropped once the sides are no longer at war).
 */
export function forgedFor(s: GameState, b: Building, owner: Owner): Owner {
  const f = b.forged;
  if (!f) return owner;
  const to = f[0] as Owner;
  if (s.tick >= f[1] || !isEnemy(s, to, owner)) {
    delete b.forged;
    return owner;
  }
  if (f[2] > 1) b.forged = [f[0], f[1], f[2] - 1];
  else delete b.forged;
  return to;
}

/** Both sides hear of a forged vehicle: `name` drove out of `owner`'s War Factory for side `to`. */
export function tellForged(s: GameState, owner: Owner, to: Owner, name: string): void {
  tell(s, to, `Forged orders: a new enemy ${name} has driven out of their War Factory on our side. Get it out.`, 'good');
  tell(s, owner, `Forged orders: our new ${name} drove out of the War Factory for the enemy.`, 'bad');
}
