import type { Hazards } from '../sim/types';

/** The player-facing name of each optional rule, as the stage readings and the career panel list them. */
export const RULE_LABELS: Partial<Record<keyof Hazards, string>> = {
  weather: 'wind and weather',
  shipClasses: 'ship classes',
  quaysideSales: 'quayside sales',
  charters: 'charters',
  piracy: 'pirates',
  encounters: 'encounters',
  pressSail: 'cracking on',
  renown: 'renown',
  letters: 'letters',
  events: 'world events',
  wages: 'wages',
  loans: 'loans',
  teaRace: 'the tea race',
  deadlines: 'commissions on a clock',
  stocks: 'the exchange',
  agents: 'port agents',
  hostileBids: 'hostile bids',
  contested: 'contested quays',
  privateers: 'escorts and privateers',
  portUpgrades: 'port upgrades',
};

/** Roman numerals for the calendar's eras (I to V); anything past them as a plain number. */
export const roman = (n: number): string => ['I', 'II', 'III', 'IV', 'V'][n - 1] ?? String(n);
