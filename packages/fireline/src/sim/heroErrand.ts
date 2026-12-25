/**
 * The hero errand (fireline-heroes-design.md G0.4): a hero told to attack a structure walks to it in the
 * simulation and uses his ability there, so the order survives a reload and plays the same online and
 * against the computer. It was the browser's job once (a `pendingAbility` walk in GameScreen.tsx),
 * which a reload forgot.
 *
 * - The Spy (spies.ts, spyErrandStep): goes into an enemy structure, or follows an enemy hero or
 *   General and kills him.
 * - The Engineer (engineers.ts, engineerErrandStep): captures an enemy structure, or mends one of his
 *   own side's damaged structures.
 * - The Commando (commandoErrandStep, below): plants his Demolition charge on an enemy structure when it
 *   is ready; otherwise he shoots at it as any soldier would.
 *
 * tick.ts calls each from the unit's update with the same hooks. Everything here reads only the state
 * and the tick: no clock, no dice.
 */
import { buildingCentre, distToBuilding } from './grid';
import { HERO_ABILITY } from './rules';
import { isEnemy } from './sides';
import { tell } from './state';
import type { Building, GameState, Unit } from './types';

/** What an errand may do to its hero, given by tick.ts. */
export interface ErrandHooks {
  /** Walks him toward (x, y); true once as close as the ground allows. */
  go: (x: number, y: number) => boolean;
  /** Stops him where he stands. */
  stop: () => void;
  /** Ends the order (the next queued one, or idle). */
  done: () => void;
  /** Uses his ability on the structure: abilityProblem's refusal, or null once done. */
  use: (target: number) => string | null;
}

/**
 * Walks `u` toward structure `b` until he is within `range` tiles of its footprint. True once there.
 * If the ground will take him no nearer and he is still short, his side hears `lost` and the order ends.
 */
export function approach(s: GameState, u: Unit, b: Building, range: number, go: (x: number, y: number) => boolean, done: () => void, lost: string): boolean {
  if (distToBuilding(u.x, u.y, b) <= range) return true;
  const c = buildingCentre(b);
  if (go(c.x, c.y) && distToBuilding(u.x, u.y, b) > range) {
    tell(s, u.owner, lost, 'info');
    done();
  }
  return false;
}

/**
 * The Commando told to attack an enemy structure, this tick: with his Demolition charge ready and none
 * set there already, he walks to it and plants it. Returns false otherwise (a unit, a charge still
 * recharging, one already set): he shoots, as before.
 */
export function commandoErrandStep(s: GameState, u: Unit, h: ErrandHooks): boolean {
  if (u.order.type !== 'attack' || !u.hero) return false;
  const target = u.order.target;
  const b = s.buildings.find(x => x.id === target);
  if (!b || b.hp <= 0 || !isEnemy(s, u.owner, b.owner) || u.hero.abilityCd > 0 || b.chargeAt !== undefined) return false;
  u.engage = 0;
  if (!approach(s, u, b, HERO_ABILITY.commando.range, h.go, h.done, 'The Commando cannot reach it.')) return true;
  h.stop();
  const why = h.use(b.id);
  if (why !== null) tell(s, u.owner, `The Commando: ${why}.`, 'info');
  h.done();
  return true;
}
