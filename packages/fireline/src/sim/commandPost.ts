/**
 * The field General's command post and radio range (fireline-heroes-design.md §4 F5), behind
 * `setup.commandPost`, which normaliseSetup keeps only with Generals on. Off, nothing here is read past
 * the toggle and no field below is ever written.
 *
 * - Posted: the General, standing within GENERAL_POST_REACH of his own Command Yard or a Comms Uplink
 *   (GENERAL_POST_KINDS), goes in ({type:'generalPost'}): `Unit.posted` holds the structure's id. Inside he
 *   is out of every fight: nothing targets, hits or splashes him (canHit, acquire, hurt), no Spy can knife
 *   him, and he neither moves nor fires. Any order he is given (or {type:'generalPost', building: 0})
 *   brings him out where he went in.
 * - The post working: his aura reaches GENERAL_POST_AURA_RANGE from the structure's middle at a lighter
 *   strength (GENERAL_POST_AURA_DAMAGE, GENERAL_POST_AURA_RELOAD), and his field orders reach, beside his
 *   own GENERAL_ORDER_RANGE, every ground unit of his within GENERAL_RADIO_RANGE of one of his Uplinks
 *   while his side has power.
 * - Shut: a blackout or low power, or the line cut by a Spy in his Command Yard or an Uplink
 *   (`PlayerState.lineCut`, GENERAL_LINE_CUT_TICKS). Shut, he gives no aura and no orders; he is still safe.
 * - Thrown out: the post destroyed or out of his side's hands, he walks out at no more than
 *   GENERAL_POST_THROWN_HP of his health.
 *
 * Pure: no Math.random, no clock.
 */
import { buildingCentre, distToBuilding, nearestPassable, occupancy } from './grid';
import { fieldGenerals, generalOf } from './generals';
import {
  GENERAL_LINE_CUT_TICKS,
  GENERAL_POST_AURA_RANGE,
  GENERAL_POST_KINDS,
  GENERAL_POST_REACH,
  GENERAL_POST_THROWN_HP,
  GENERAL_RADIO_RANGE,
  UNITS,
  type Owner,
} from './rules';
import { isEnemy } from './sides';
import { buildingSpecOf } from './specs';
import { maxHpOf, powerOf, tell, visibility } from './state';
import type { Building, GameState, Unit } from './types';

/** The command post is in this battle: a battle with field Generals and the post switched on. */
export const postOn = (s: GameState): boolean => s.setup?.commandPost === true && fieldGenerals(s);

/** The structure this General is posted in, if it still stands as his side's. */
export function postOf(s: GameState, g: Unit): Building | undefined {
  if (g.posted === undefined) return undefined;
  const b = s.buildings.find(x => x.id === g.posted);
  return b && b.hp > 0 && b.owner === g.owner ? b : undefined;
}

/** This side's General, if he is posted. */
export function postedGeneral(s: GameState, owner: Owner): Unit | undefined {
  const g = generalOf(s, owner);
  return g && g.posted !== undefined ? g : undefined;
}

/** Ticks this side's line stays cut; 0 when it is not. */
export const lineCutLeft = (s: GameState, owner: Owner): number => Math.max(0, (s.players[owner]?.lineCut ?? 0) - s.tick);

/** Why this side's post is shut now, or null while it works. */
export function postShut(s: GameState, owner: Owner): string | null {
  if (powerOf(s, owner).low) return 'The command post is dark: no power';
  if (lineCutLeft(s, owner) > 0) return `The line is cut: back in ${Math.ceil(lineCutLeft(s, owner) / 10)}s`;
  return null;
}

/** True while this side's General is posted and the post works: the wide aura and the radio. */
export const postWorking = (s: GameState, owner: Owner): boolean => {
  const g = postedGeneral(s, owner);
  return !!g && !!postOf(s, g) && postShut(s, owner) === null;
};

const lightCache = new WeakMap<GameState, { tick: number; sides: boolean[] }>();
/** heroes:F5. True while this side's aura comes from a working post, so it is the lighter one (tick.ts, at each shot): worked out once a tick. */
export function lightAura(s: GameState, owner: Owner): boolean {
  if (!postOn(s)) return false;
  let c = lightCache.get(s);
  if (!c || c.tick !== s.tick) {
    c = { tick: s.tick, sides: s.players.map((_, o) => postWorking(s, o as Owner)) };
    lightCache.set(s, c);
  }
  return c.sides[owner] === true;
}

/** The aura's centre and reach for a posted General: the structure's middle and GENERAL_POST_AURA_RANGE; null while the post is shut (no aura at all). */
export function postAura(s: GameState, g: Unit): { x: number; y: number; range: number } | null {
  const b = postOf(s, g);
  if (!b || postShut(s, g.owner) !== null) return null;
  const c = buildingCentre(b);
  return { x: c.x, y: c.y, range: GENERAL_POST_AURA_RANGE };
}

/** The post he would take: the structure given, or his nearest Command Yard or Uplink within reach. */
function postFor(s: GameState, g: Unit, building?: number): Building | undefined {
  let best: Building | undefined;
  let bestD = Infinity;
  for (const b of s.buildings) {
    if (b.owner !== g.owner || b.hp <= 0 || !GENERAL_POST_KINDS.includes(b.kind) || (building !== undefined && b.id !== building)) continue;
    const d = distToBuilding(g.x, g.y, b);
    if (d < bestD) {
      bestD = d;
      best = b;
    }
  }
  return best && bestD <= GENERAL_POST_REACH ? best : undefined;
}

/** Why this side's General may not take (or, with building 0, leave) a post now, or null. */
export function postProblem(s: GameState, owner: Owner, building: unknown): string | null {
  if (!postOn(s) || s.winner !== null || !s.players[owner]) return 'Not in this battle';
  if (building !== undefined && !(Number.isInteger(building) && (building as number) >= 0)) return 'No such structure';
  const g = generalOf(s, owner);
  if (!g) return 'No General in the field';
  if (building === 0) return g.posted === undefined ? 'He is not posted' : null;
  if (g.posted !== undefined) return 'Already posted';
  if (!postFor(s, g, building as number | undefined)) return `Walk him within ${GENERAL_POST_REACH} tiles of your Command Yard or a Comms Uplink`;
  return null;
}

/** Takes the post (or leaves it, building 0), on a cloned state; postProblem has said null. */
export function doPost(s: GameState, owner: Owner, building: number | undefined): void {
  const g = generalOf(s, owner)!;
  if (building === 0) {
    leavePost(s, g);
    return;
  }
  const b = postFor(s, g, building)!;
  g.posted = b.id;
  g.order = { type: 'idle' };
  g.queue = [];
  g.engage = 0;
  // Out of any squad: inside he leads nobody's march.
  if (g.squad !== undefined) delete g.squad;
  const shut = postShut(s, owner);
  tell(s, owner, `Your General has taken his post in the ${buildingSpecOf(s, b).name}.${shut ? ` ${shut}.` : ''}`, 'good');
}

function leavePost(s: GameState, g: Unit, thrown = false): void {
  delete g.posted;
  if (thrown) {
    const cap = Math.max(1, Math.round(maxHpOf(g) * GENERAL_POST_THROWN_HP));
    if (g.hp > cap) g.hp = cap;
    const occ = occupancy(s);
    const k = nearestPassable(s, occ, g.x, g.y, 6);
    if (k >= 0) {
      g.x = (k % s.mapW) + 0.5;
      g.y = Math.floor(k / s.mapW) + 0.5;
    }
    tell(s, g.owner, 'The command post is lost: your General is thrown out, hurt.', 'bad');
  } else tell(s, g.owner, 'Your General has left his post.', 'info');
}

/** A unit posted: out of every fight (canHit, acquire and hurt read this). */
export const isPosted = (u: Unit): boolean => u.posted !== undefined;

/**
 * Once a tick, from step (tick.ts), with the post on: a General given an order walks out, one whose
 * post is gone is thrown out, and a cut line that has healed is dropped.
 */
export function postStep(s: GameState): void {
  for (const g of s.units) {
    if (g.posted === undefined || g.hp <= 0) continue;
    if (!postOf(s, g)) leavePost(s, g, true);
    else if (g.order.type !== 'idle') leavePost(s, g);
    else g.engage = 0;
  }
  for (const p of s.players) if (p.lineCut !== undefined && p.lineCut <= s.tick) delete p.lineCut;
}

/** The Spy's infiltration of a Command Yard or Uplink (mission.ts doAbility): the side's line cut for GENERAL_LINE_CUT_TICKS. */
export function cutLine(s: GameState, victim: Owner, say: (text: string, tone?: 'info' | 'good' | 'bad') => void): void {
  if (!postOn(s) || !s.players[victim]) return;
  s.players[victim].lineCut = s.tick + GENERAL_LINE_CUT_TICKS;
  const secs = Math.round(GENERAL_LINE_CUT_TICKS / 10);
  if (postedGeneral(s, victim)) {
    say(`The Spy cut the enemy General's line: his command post is silent for ${secs} seconds.`);
    tell(s, victim, `An enemy Spy has cut our General's line: no aura and no orders from the post for ${secs} seconds.`, 'bad');
  }
}

/** The extra ground units a posted General's orders reach by radio: his within GENERAL_RADIO_RANGE of one of his Uplinks, with power. */
export function radioReach(s: GameState, owner: Owner): Unit[] {
  if (!postWorking(s, owner)) return [];
  const ups = s.buildings.filter(b => b.owner === owner && b.kind === 'uplink' && b.hp > 0);
  if (!ups.length) return [];
  const r = GENERAL_RADIO_RANGE;
  return s.units.filter(u => u.owner === owner && u.hp > 0 && UNITS[u.kind].category !== 'air' && ups.some(b => distToBuilding(u.x, u.y, b) <= r));
}

/** True when a General is posted in this structure. */
export const holdsPost = (s: GameState, b: Building): boolean => s.units.some(u => u.posted === b.id && u.owner === b.owner && u.hp > 0);

/** Who knows this structure holds a General's post: its own side and allies, and anyone who can see it (the post's flag flies on the roof). */
export function postSeenBy(s: GameState, b: Building, viewer: Owner): boolean {
  if (!holdsPost(s, b)) return false;
  if (!isEnemy(s, viewer, b.owner)) return true;
  const c = buildingCentre(b);
  return visibility(s, viewer)[Math.floor(c.y) * s.mapW + Math.floor(c.x)] === 1;
}

/**
 * migrateState's part, on the copy it builds: without the post every mark goes; with it, a posted mark
 * on anyone but a General, or naming no structure of his of the right kind, is dropped, and a malformed
 * line cut too. A state without any is left as it was.
 */
export function migratePost(out: GameState): void {
  const on = postOn(out);
  const badPosted = (u: Unit): boolean => {
    if (u.posted === undefined) return false;
    if (!on || u.kind !== 'general' || !Number.isInteger(u.posted)) return true;
    const b = out.buildings.find(x => x.id === u.posted);
    return !b || b.owner !== u.owner || !GENERAL_POST_KINDS.includes(b.kind);
  };
  if (out.units.some(badPosted)) {
    out.units = out.units.map(u => {
      if (!badPosted(u)) return u;
      const c = { ...u };
      delete c.posted;
      return c;
    });
  }
  const badCut = (v: unknown) => v !== undefined && (!on || !Number.isInteger(v) || (v as number) < 0);
  if (out.players.some(p => badCut(p.lineCut))) {
    out.players = out.players.map(p => {
      if (!badCut(p.lineCut)) return p;
      const c = { ...p };
      delete c.lineCut;
      return c;
    });
  }
}
