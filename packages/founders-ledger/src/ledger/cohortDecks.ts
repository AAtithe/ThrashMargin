/**
 * The sets of calls a cohort can play (api/game/cohort.ts, src/pages/CohortScreen.tsx).
 *
 * The cards themselves, with their scenes, options and coaching, live in the engine (engine.js:
 * FOUNDING, SYSTEM by theme, BANK). The server checks an answer against this list only: a card's id
 * and how many options it has. It is a list rather than an import of the engine because the engine is
 * a plain JavaScript browser module, and a Vercel function that imported it could fail in production.
 * `npm run drive:fl` fails if this list and the engine ever disagree.
 */
export interface CohortCardRef {
  id: string;
  options: number;
}
export interface CohortDeck {
  name: string;
  blurb: string;
  cards: CohortCardRef[];
}

export const COHORT_DECKS = {
  founding: {
    name: 'The founding ten',
    blurb: 'The ten calls every ledger opens with, from the Monday inbox onwards.',
    cards: [{ id: 'inbox', options: 3 }, { id: 'knock', options: 3 }, { id: 'client', options: 3 }, { id: 'cfo', options: 3 }, { id: 'friday', options: 3 }, { id: 'deal', options: 3 }, { id: 'meetings', options: 3 }, { id: 'people', options: 3 }, { id: 'ideas', options: 3 }, { id: 'pay', options: 3 }],
  },
  ops: {
    name: 'Operations',
    blurb: 'Twelve calls about running the firm through systems rather than through you.',
    cards: [{ id: 's-ops1', options: 3 }, { id: 's-ops2', options: 3 }, { id: 's-ops3', options: 3 }, { id: 's-ops4', options: 3 }, { id: 's-ops5', options: 3 }, { id: 's-ops6', options: 3 }, { id: 's-ops7', options: 3 }, { id: 's-ops8', options: 3 }, { id: 's-ops9', options: 3 }, { id: 's-ops10', options: 3 }, { id: 's-ops11', options: 3 }, { id: 's-ops12', options: 3 }],
  },
  sales: {
    name: 'Sales',
    blurb: 'Twelve calls about winning the right work at the right price.',
    cards: [{ id: 's-sales1', options: 3 }, { id: 's-sales2', options: 3 }, { id: 's-sales3', options: 3 }, { id: 's-sales4', options: 3 }, { id: 's-sales5', options: 3 }, { id: 's-sales6', options: 3 }, { id: 's-sales7', options: 3 }, { id: 's-sales8', options: 3 }, { id: 's-sales9', options: 3 }, { id: 's-sales10', options: 3 }, { id: 's-sales11', options: 3 }, { id: 's-sales12', options: 3 }],
  },
  everyday: {
    name: 'Six everyday calls',
    blurb: 'Six short calls about space, status games and the 2030 you.',
    cards: [{ id: 'b-good', options: 3 }, { id: 'b-space', options: 3 }, { id: 'b-game', options: 3 }, { id: 'b-system', options: 3 }, { id: 'b-sunday', options: 3 }, { id: 'b-future', options: 3 }],
  },
} satisfies Record<string, CohortDeck>;

export type CohortDeckKey = keyof typeof COHORT_DECKS;
export const COHORT_DECK_KEYS = Object.keys(COHORT_DECKS) as CohortDeckKey[];
export const isCohortDeck = (k: unknown): k is CohortDeckKey => typeof k === 'string' && Object.prototype.hasOwnProperty.call(COHORT_DECKS, k);

/** How many answers a call needs before anyone sees how the group decided: with fewer, a person's choice could be worked out. */
export const COHORT_MIN_ANSWERS = 3;
/** The most people in one cohort, the owner included. */
export const COHORT_MAX_MEMBERS = 40;
/** The most cohorts one account may own at a time. */
export const COHORT_MAX_OWNED = 10;
/** The longest cohort name. */
export const COHORT_NAME_MAX = 60;

/**
 * What the group's choices cost on average, per practice meter: each option's meter changes
 * (the engine's deltaFor) weighted by how many chose it. All zeros when nobody has answered.
 */
export function groupCost(counts: readonly number[], deltaOf: (option: number) => readonly number[]): number[] {
  const n = counts.reduce((a, b) => a + b, 0);
  const sum = [0, 0, 0, 0];
  if (!n) return sum;
  counts.forEach((c, i) => deltaOf(i).forEach((d, k) => { sum[k] += c * d; }));
  return sum.map(v => Math.round((v / n) * 10) / 10);
}
