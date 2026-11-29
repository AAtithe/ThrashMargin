/**
 * The computer commander's era tree (2026-11-29, setup.eras; eras.ts). Pure, like the rest of src/sim/.
 *
 * - Paths: the commander takes one as soon as the next era's door opens, by its character (the seat's
 *   drawn one, even with characters off, so every seat differs and the same seed plays the same war):
 *   the attackers take War Economy, Manoeuvre Warfare and Total War; the defenders Planned Economy,
 *   Defence in Depth and Autarky; the builder the market and the long game.
 * - Research: the difficulty's list, skipping whatever its era does not yet allow, alternated with the
 *   economy tree (a path's own tech first), so the economy grows as the army's techs do and the
 *   commander never stalls on a Mk II it cannot start.
 */
import { characterForSeed, characterOf, type CharacterId } from './characters';
import { canAdvance, eraOf, erasOn, isEraTech } from './eras';
import { doPath, pathProblem, researchProblem } from './research';
import { ERA_PATHS, ERA_TECHS, ERA_TECH_ORDER, PATHS, type Owner, type PathId, type UpgradeId } from './rules';
import type { GameState } from './types';

/** Each character's path at Era II, III and IV. */
export const CHARACTER_PATHS: Record<CharacterId, [PathId, PathId, PathId]> = {
  steady: ['planned', 'firepower', 'technocracy'],
  striker: ['wareconomy', 'manoeuvre', 'totalwar'],
  bulwark: ['planned', 'depth', 'autarky'],
  hunter: ['wareconomy', 'manoeuvre', 'totalwar'],
  builder: ['freemarket', 'depth', 'technocracy'],
};

/** The path this side's commander takes at this era's door. */
export function pathFor(s: GameState, owner: Owner, era: 2 | 3 | 4): PathId {
  const c = characterOf(s, owner) ?? characterForSeed(s.seedText ?? '', owner);
  const want = CHARACTER_PATHS[c][era - 2];
  return ERA_PATHS[era].includes(want) ? want : ERA_PATHS[era][0];
}

/** Takes the next era's path when its door is open. Free, so it never waits. */
export function aiChoosePath(s: GameState, owner: Owner): void {
  if (!erasOn(s) || !canAdvance(s, owner)) return;
  const era = (eraOf(s, owner) + 1) as 2 | 3 | 4;
  const path = pathFor(s, owner, era);
  if (pathProblem(s, owner, path) === null) doPath(s, owner, path);
}

/** True when this side could start this upgrade but for the credits (and the Lab's current work). */
export function researchReady(s: GameState, owner: Owner, id: UpgradeId): boolean {
  const p = s.players[owner];
  const busy = p.research;
  p.research = null; // Read the problem as if the Lab were free; put back at once.
  const why = researchProblem(s, owner, id);
  p.research = busy;
  return why === null || why === 'Not enough credits' || why === 'Choose a doctrine first';
}

/**
 * What to research next with the era tree on: the first ready id from the difficulty's list or the
 * first ready economy tech, whichever side of the tree is behind (the economy when even).
 */
export function eraNext(s: GameState, owner: Owner, list: readonly UpgradeId[]): UpgradeId | undefined {
  const p = s.players[owner];
  const held = p.upgrades ?? [];
  const lineNext = list.find(id => !held.includes(id) && researchReady(s, owner, id));
  const own = (p.paths ?? []).map(path => PATHS[path].tech);
  const econ = [...own, ...ERA_TECH_ORDER.filter(id => !ERA_TECHS[id].path)].find(id => !held.includes(id) && researchReady(s, owner, id));
  const econHeld = held.filter(isEraTech).length;
  const linesHeld = held.length - econHeld;
  if (econ && (econHeld <= linesHeld || !lineNext)) return econ;
  return lineNext ?? econ;
}
