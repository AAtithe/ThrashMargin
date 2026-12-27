/**
 * The one thing worth putting right first, why, and a button that does it. Laid in SidePanel above the list of all that
 * is held up. What to advise is worked out in sim/advice.ts from the state alone.
 */
import type { GameAction, GameState, Kind } from '../sim/types';
import type { Picked } from '../game/scene';

export interface AdviceProps {
  state: GameState;
  /** Gives an order, or says why not. */
  act: (a: GameAction) => boolean | void;
  choose: (p: Picked, go?: boolean) => void;
  lead: (flag: number) => void;
  /** Take up a building to place. */
  begin: (k: Kind) => void;
}
export function Advice(_: AdviceProps) { return null; }
