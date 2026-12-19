import type { GameAction, GameState } from '../sim/types';
import type { HouseBoard, Lot, Rival } from '../hooks/useGameHybrid';

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

/** An action as a panel builds it: the screen stamps the time when it is dispatched. */
export type Verb = DistributiveOmit<GameAction, 'at'>;

export interface PlaceProps {
  /** The state advanced to `now`, so every timer and bar on the panel is current. */
  s: GameState;
  now: number;
  /** Dispatch a verb. `origin` names the button that pressed it, so the screen can answer that button. */
  act: (v: Verb, origin?: string) => void;
  /** Why a verb would be refused right now, or null. Drives disabled buttons and their tooltips. */
  why: (v: Verb) => string | null;
  /** Duels against other players' kept characters, when this character is kept by the server. */
  rivals?: {
    list: () => Promise<Rival[] | string>;
    duel: (rivalId: string) => Promise<string | null>;
  };
  /** The market between players, when this character is kept by the server. */
  market?: {
    list: () => Promise<Lot[] | string>;
    putUp: (itemId: string, qty: number, price: number) => Promise<string | null>;
    takeDown: (lotId: string) => Promise<string | null>;
    buy: (lotId: string, qty: number) => Promise<string | null>;
  };
  /** Houses between players, when this character is kept by the server. */
  houses?: {
    list: () => Promise<HouseBoard | string>;
    found: (name: string) => Promise<string | null>;
    join: (code: string) => Promise<string | null>;
    quit: () => Promise<string | null>;
    expel: (memberId: string) => Promise<string | null>;
  };
}
