/**
 * What the reeve says of a match: land, and nothing before it but bread and warmth. A dale that is only run well comes last of four, since what is won is won by the
 * worth of what is held (advice.ts asks; this answers, in the shape of its own cases). Only orders the rules take are offered.
 */
import { FREEHOLD, WASTE, manorsOf } from './land';
import { inStore } from './logistics';
import { money } from './money';
import { refusal } from './orders';
import { SUIT_COST, SUIT_TERMS, WALL_STONE, askingPrice, borders, oddsOf, priceOf, wallFee } from './realm';
import { endsAt, ranking } from './rivals';
import { feesDue } from './rivalsmind';
import { SEASON, YEAR, yearOf } from './rules';
import type { GameAction, GameState } from './types';

/** A manor to be had, and by what way. */
export interface Wanted { manor: number; name: string; order: GameAction; pence: number; worth: number }
/** Every manor beside your land that is to be had for silver as things stand, the richest first. */
function toBeHad(s: GameState, over: number): Wanted[] {
  const l = manorsOf(s);
  const r = s.realm!;
  const out: Wanted[] = [];
  for (const x of l.manors) {
    const o = r.owner[x.id];
    if (o === 0 || !borders(l, s.holds!, x.id)) continue;
    if (o === WASTE && !r.walling.some(w => w.by === 0 || w.manor === x.id)) out.push({ manor: x.id, name: x.name, order: { type: 'WALL', manor: x.id }, pence: wallFee(s, x.id), worth: x.worth });
    if ((o === FREEHOLD && r.sale.some(q => q.manor === x.id)) || (o > 0 && r.houses[o - 1].failed)) out.push({ manor: x.id, name: x.name, order: { type: 'BUY', manor: x.id }, pence: o > 0 ? askingPrice(s, x.id) : priceOf(s, x.id), worth: x.worth });
  }
  // A wall takes a year to close. One that would not be closed in time wins nothing.
  const open = out.filter(x => x.order.type !== 'WALL' || s.tick + YEAR < endsAt(s.setup.rivals!));
  // The broad manors are what a match is won by: one that is half saved for is not let go for a strip of fell.
  const great = (x: Wanted) => (x.order.type === 'BUY' && over * 2 >= x.pence ? x.worth : 0);
  // Then the richest: only one wall goes up at a time, a year to each, and all waste takes the same stone.
  return open.sort((p, q) => great(q) - great(p) || q.worth - p.worth || p.manor - q.manor);
}
/** What silver is to be put by for: the best land to be had that there is not the silver for yet, but half of it. `kept` is what the box must hold in any case. */
export function landSaved(s: GameState, kept: number): (Wanted & { /** What has still to be found for it, over all that must stay in the box: the one figure there is of it, wherever it is said. */ still: number }) | null {
  const over = s.silver - kept - feesDue(s, 0);
  const x = toBeHad(s, over)[0];
  return x && x.order.type === 'BUY' && x.pence > over && over * 2 >= x.pence ? { ...x, still: x.pence - over } : null;
}
/** Quarter days whose wages must be found, two at the most: the last of a match is the day it ends on, and nothing is kept for that or for any after it. */
export const daysToPay = (s: GameState): number => Math.max(0, Math.min(2, Math.ceil((endsAt(s.setup.rivals!) - s.tick) / SEASON) - 1));
const PLACES = ['first', 'second', 'third', 'last'] as const;
/** Where you stand, in a few words. */
export function placeSays(s: GameState): string {
  const l = ranking(s);
  const k = l.findIndex(r => r.house === 0);
  const [top, next] = [l[0], l[1]];
  if (l.every(r => r.land === top.land)) return 'All four hold land of the same worth.';
  if (l[k].land === top.land) return next.land === top.land ? 'You are level with the first.' : `You are first, by ${money(top.land - next.land)} of land.`;
  return `You are ${PLACES[k]} of four, ${money(top.land - l[k].land)} of land behind.`;
}

export interface MatchCase { id: string; title: string; cause: string; brings: string; worth: number; order: GameAction; label: string; cost: string }
/** What could be ordered today that wins land, and what would soonest make it possible. */
export function matchCases(s: GameState, kept: number): MatchCase[] {
  const out: MatchCase[] = [];
  const over = s.silver - kept - feesDue(s, 0);
  const all = toBeHad(s, over);
  const place = placeSays(s);
  const saved = landSaved(s, kept);
  const x = all.find(q => q.pence <= over && refusal(s, q.order) === null && !(saved && q.order.type === 'WALL'));
  if (x) {
    const wall = x.order.type === 'WALL';
    out.push({
      id: `land:${x.manor}`, title: `${wall ? 'Wall in' : 'Buy'} ${x.name}`, worth: 300 + Math.floor(x.worth / 2), order: x.order, label: wall ? 'Wall it in' : 'Buy it',
      cause: `A match is won by land. ${place}`, brings: `Land worth ${money(x.worth)}, ${wall ? 'yours when the walls are closed, in a year' : 'yours from today'}, and room to build and plough.`,
      cost: `${wall ? `${WALL_STONE} loads of stone, and ` : ''}${money(x.pence)}, of the ${money(s.silver)} in the strongbox.`,
    });
  }
  // Waste to be walled and silver for it, and only the stone wanting.
  const w = all.find(q => q.order.type === 'WALL' && q.pence + 160 <= over);
  const stone = inStore(s, 'stone');
  if (!saved && w && stone < WALL_STONE && s.trade.stone.buy < WALL_STONE + 4 && s.setup.manor) {
    const order: GameAction = { type: 'TRADE', good: 'stone', sell: s.trade.stone.sell < 0 ? -1 : Math.max(s.trade.stone.sell, WALL_STONE + 4), buy: WALL_STONE + 4 };
    if (refusal(s, order) === null) out.push({ id: 'buy:wall', title: 'Buy stone for a wall', cause: `${w.name} is waste, and yours for the walling. That takes ${WALL_STONE} loads of stone, and the stores hold ${stone}.`, brings: `Land worth ${money(w.worth)}. ${place}`, worth: 280, order, label: `Keep ${WALL_STONE + 4} loads in store`, cost: 'About a shilling a load, when the packmen next come.' });
  }
  // The court is slower and may be lost: it is for when there is nothing to buy, and the fees are all in the box.
  const need = SUIT_COST * SUIT_TERMS;
  if (!x && !saved && over >= need && s.tick + 5 * SEASON < endsAt(s.setup.rivals!)) {
    const l = manorsOf(s);
    const odds = (id: number) => oddsOf(s, { manor: id, by: 0, against: s.realm!.owner[id], counsel: false });
    const m = l.manors.filter(q => s.realm!.owner[q.id] > 0 && borders(l, s.holds!, q.id) && q.worth > need / 2 && refusal(s, { type: 'SUE', manor: q.id }) === null && odds(q.id) >= 45).sort((p, q) => q.worth * odds(q.id) - p.worth * odds(p.id) || p.id - q.id)[0];
    if (m) out.push({ id: `sue:${m.id}`, title: `Go to law for ${m.name}`, cause: `There is nothing beside your land to be bought today. ${place}`, brings: `${odds(m.id)} chances in a hundred of land worth ${money(m.worth)}, when it has been heard at four quarter days.`, worth: 200 + Math.floor((m.worth * odds(m.id)) / 400), order: { type: 'SUE', manor: m.id }, label: 'Bring the suit', cost: `${money(SUIT_COST)} at each of four quarter days, ${money(need)} in all.` });
  }
  return out;
}
/** What to say of the match when there is nothing to advise. */
export function matchAim(s: GameState, kept: number): string {
  const x = landSaved(s, kept);
  const still = x ? ` ${x.name} is for sale at ${money(x.pence)}, and there is ${money(x.still)} still to find for it.` : '';
  return `${placeSays(s)}${still} The most land at Michaelmas ${yearOf(endsAt(s.setup.rivals!))} wins.`;
}
