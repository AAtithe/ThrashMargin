/** A guided first levy, on the live dale: what a soldier costs, before anybody comes. Offered once, where there are raids and feuds. */
import type { GameState } from '../sim/types';

export interface WarTourScreen {
  state: GameState;
  /** The panel open beside the rail, and whether the levy is open within the Guard panel. */
  panel: string | null;
  levy: boolean;
  /** Something else has the screen: a card, an account, another tour, a place being chosen, trouble at the door. */
  hidden: boolean;
}
export function WarTour(_: WarTourScreen & { /** The clock waits while this is true. */ hold: (on: boolean) => void }) { return null; }
