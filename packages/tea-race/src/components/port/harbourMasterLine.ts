import { ADJACENCY, GOOD_BY_ID, goodName, portName } from '../../sim/content';
import { payoutFor } from '../../sim/contracts';
import { piracyRating } from '../../sim/hazards';
import { priceStanding } from '../../sim/pricing';
import { stormRating, type Season } from '../../sim/weather';
import { money } from '../../theme';
import type { Contract, GoodId, Port, Ship } from '../../sim/types';

export type MasterTone = 'news' | 'warn' | 'plain';

export interface MasterLine {
  /** What he says first: the most useful thing this quay can tell the selected ship. */
  text: string;
  /** A second, shorter sentence: weather or pirates beyond the harbour mouth, if any. */
  warning: string | null;
  tone: MasterTone;
  /**
   * The same news in a few words, for the one-line bubble a narrow scene shows (HarbourScene): the
   * figure and the good, without the courtesies. The warning rides beside it unchanged.
   */
  short: string;
}

const list = (names: string[]) =>
  names.length <= 1 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;

/**
 * The harbour master's line, from nothing but what the port panel already knows. Presentation only:
 * every figure is the one the panel's own buttons show (`priceFor`, `payoutFor`), so he never quotes
 * a price the till disagrees with.
 *
 * In order of use to the player: cargo she can land right here; a commission that names this port;
 * a commissioned good this quay sells; a cheap good; what the quay buys when it sells nothing. A
 * pirate or storm warning for the legs out of the harbour rides along as a second sentence.
 */
export function harbourMasterLine({
  port,
  ship,
  contracts,
  priceFor,
  season,
  piracyOn,
}: {
  port: Port;
  ship: Ship;
  contracts: Contract[];
  priceFor: (port: string, good: GoodId) => number;
  season: Season | null;
  piracyOn: boolean;
}): MasterLine {
  const open = contracts.filter(c => c.fills.length < 2);
  const warning = warningFor(port, season, piracyOn);

  // 1. Cargo aboard that a commission here will take.
  const landing = open
    .filter(c => c.destination === port.id)
    .map(c => ({ c, units: ship.hold.filter(l => l.good === c.good).length }))
    .filter(x => x.units > 0);
  if (landing.length > 0) {
    const best = landing.reduce((a, b) => (payoutFor(b.c) * b.units > payoutFor(a.c) * a.units ? b : a));
    return {
      text: `Your ${goodName(best.c.good)} ${isAre(best.c.good)} wanted on this quay, Captain: ${money(payoutFor(best.c) * best.units)} waiting.`,
      short: `${money(payoutFor(best.c) * best.units)} waiting for your ${goodName(best.c.good)}.`,
      warning,
      tone: 'news',
    };
  }

  // 2. A commission naming this port, for a good she has not got.
  const wantedHere = [...new Set(open.filter(c => c.destination === port.id).map(c => c.good))];
  if (wantedHere.length > 0) {
    return {
      text: `The exchange wants ${list(wantedHere.slice(0, 2).map(goodName))} landed here. Bring some, Captain.`,
      short: `${list(wantedHere.slice(0, 2).map(goodName))} wanted here.`,
      warning,
      tone: 'news',
    };
  }

  // 3. A commissioned good this quay sells: the cheapest of them.
  const commissioned = port.supplies.filter(g => open.some(c => c.good === g));
  if (commissioned.length > 0) {
    const g = commissioned.reduce((a, b) => (priceFor(port.id, b) < priceFor(port.id, a) ? b : a));
    const dest = open.find(c => c.good === g)?.destination;
    return {
      text: `${goodName(g)} ${isAre(g)} wanted${dest ? ` at ${portName(dest)}` : ''}. We have ${itThem(g)} at ${money(priceFor(port.id, g))} a lot.`,
      short: `${goodName(g)} ${money(priceFor(port.id, g))}, wanted${dest ? ` at ${portName(dest)}` : ''}.`,
      warning,
      tone: 'news',
    };
  }

  // 4. Nothing to sell: say what the quay buys instead.
  if (port.supplies.length === 0) {
    return {
      text: `Nothing to lade here, Captain. We buy ${list(port.demands.slice(0, 3).map(goodName)) || 'little'}.`,
      short: `Nothing to lade. Buys ${list(port.demands.slice(0, 2).map(goodName)) || 'little'}.`,
      warning,
      tone: 'plain',
    };
  }

  // 5. The best buy on the quay: cheap against the reckoning if anything is.
  const cheap = port.supplies.filter(g => priceStanding(port.id, g) === 'cheap');
  const pick = (cheap.length ? cheap : port.supplies).reduce((a, b) =>
    priceFor(port.id, b) / (GOOD_BY_ID[b]?.basePrice || 1) < priceFor(port.id, a) / (GOOD_BY_ID[a]?.basePrice || 1) ? b : a,
  );
  return {
    text: cheap.length
      ? `Cheap today: ${goodName(pick)} at ${money(priceFor(port.id, pick))} a lot, under the reckoning.`
      : `Fair winds, Captain. ${goodName(pick)} here at ${money(priceFor(port.id, pick))} a lot.`,
    short: cheap.length ? `Cheap: ${goodName(pick)} ${money(priceFor(port.id, pick))}.` : `${goodName(pick)} ${money(priceFor(port.id, pick))} a lot.`,
    warning,
    tone: cheap.length ? 'news' : 'plain',
  };
}

/** Goods named in the plural take a plural verb: "Spices are wanted", "Hides are wanted". */
const PLURAL_GOODS = new Set(['spices', 'hides']);
const isAre = (g: string) => (PLURAL_GOODS.has(g) ? 'are' : 'is');
const itThem = (g: string) => (PLURAL_GOODS.has(g) ? 'them' : 'it');

/** Pirates on any leg out of the harbour, then the worst storm leg this season. */
function warningFor(port: Port, season: Season | null, piracyOn: boolean): string | null {
  const legs = ADJACENCY[port.id] ?? [];
  if (piracyOn) {
    const pirate = legs
      .map(l => ({ to: l.to, r: piracyRating(port.id, l.to) }))
      .filter(l => l.r > 0)
      .sort((a, b) => b.r - a.r)[0];
    if (pirate) return `Pirates off ${portName(pirate.to)}.`;
  }
  if (season) {
    const storm = legs
      .map(l => ({ to: l.to, r: stormRating(port.id, l.to, season) }))
      .filter(l => l.r >= 4)
      .sort((a, b) => b.r - a.r)[0];
    if (storm) return `Gales toward ${portName(storm.to)}.`;
  }
  return null;
}
