/**
 * The House of Niccolò's guided first session, played on the live game.
 *
 * It rings one control at a time, waits for the game to say the player used it, and moves on.
 * Everything is real: the cloth is bought with the house's money, the train really walks to the
 * city that pays more, the sale is booked in the ledger, and the trade route keeps running after
 * the tour is over. It teaches the loop the rest of the game is built from: see a price, buy,
 * carry, sell, then hand the round trip to a route.
 *
 * ## The clock
 *
 * This game runs in real time, and nothing in the first lesson needs time to pass except the
 * journey. So the tour holds the clock (`hold`, which the game screen obeys by keeping the speed at
 * Pause) on every step but two: the one that asks the player to set it running, and the journey
 * itself, until the train arrives. Prices do not drift under the player while they read.
 *
 * ## What the predicates have to tolerate (the portal's other tours, and their bugs)
 *
 * - **No step may complete on arrival.** Every predicate compares the live view with a snapshot
 *   taken when the step became current (`Baseline`), and the ones that are about a click count
 *   clicks (`nonce`), never a state that might already hold: Bruges is selected when the game
 *   opens, so "Bruges is selected" proves nothing.
 * - **No step may un-complete.** Completion is latched the first time it is seen, and the advance
 *   runs from the latch.
 * - **Where the run opens is the caller's business.** It always opens on the welcome card.
 * - **It stays mounted through modals** (`hidden`), returning null after every hook, so the menu,
 *   a chapter card or "since you last played" keep its place.
 * - **The card names what it rings** (`data-tour-target`, the element actually ringed, an id), the
 *   option to pick when that is a select (`data-tour-value`), whether the step is read rather than
 *   acted on (`data-tour-manual`), whether it is waiting on the clock (`data-tour-wait`), and
 *   `data-tour-done` while it pauses after a finished step, so `scripts/tours/house-of-niccolo.cjs`
 *   can drive it honestly.
 * - **Nothing it rings is disabled.** Every control it names is one the reducer would accept at that
 *   moment: the plan is checked with `refusal` before the run starts, and the steps that can go
 *   wrong mid-run (brigands on the road) turn into a card to read rather than a dead button.
 * - **The road is real, so the copy follows it.** Brigands take a fifth to a half of a robbed train's
 *   load, so the sale still happens, smaller (the sale step says how many bales went, and the profit
 *   card may honestly read a loss); now and then they take the train itself, and then the sale and the
 *   route become cards to read, and the closing card does not claim a route was set. What the train
 *   carried and what it arrived with are remembered for the run (`Journey`), not guessed afterwards.
 * - **Back shows a step as still to do.** Going back clears that step's latch and takes a new
 *   baseline, so it waits for the player again (or Skip this step) rather than reading "Done" and
 *   jumping forward on the strength of what was done the first time.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { refusal } from '../sim/actions';
import { CITY, GOOD, UNIT } from '../sim/content';
import { ledgerView } from '../sim/ledger';
import { cityOpen, findPath } from '../sim/map';
import { priceAt, spread } from '../sim/market';
import { modeOf } from '../sim/modes';
import type { GameState, GoodId, RouteStop, Unit } from '../sim/types';
import { Button } from '../lib/Kit';
import type { Selection } from './MapView';
import { num } from './ui';

// ---------------------------------------------------------------------------------------------
// Remembered per save

const tourKey = (id: string) => `hn_tour_${id}`;

/** How this save's tour ended last time in this browser: finished, skipped, or never run. */
export function tourRecord(id: string): 'done' | 'skipped' | null {
  try {
    const v = localStorage.getItem(tourKey(id));
    return v === 'done' || v === 'skipped' ? v : null;
  } catch {
    return null;
  }
}

function markTour(id: string, how: 'done' | 'skipped'): void {
  try {
    // A finished run is not downgraded by a later skipped one.
    if (how === 'skipped' && tourRecord(id) === 'done') return;
    localStorage.setItem(tourKey(id), how);
  } catch {
    /* Blocked storage: the tour is offered again next time, which is harmless. */
  }
}

// ---------------------------------------------------------------------------------------------
// The plan: which train, which good, which city

export interface TourPlan {
  trainId: string;
  /** Where the train stands now: the city the lesson buys in. */
  home: string;
  good: GoodId;
  /** The nearby open city that pays most over the price at home. */
  dest: string;
  days: number;
  buyPrice: number;
  sellPrice: number;
}

/** Bales bought on the buy step: the market's quantity box starts at this. */
const LOT = 10;
/** The furthest the lesson walks a train, in days: a journey long enough to watch, short enough to wait for. */
const NEAR_DAYS = 4;

const buyAt = (s: GameState, city: string, g: GoodId) => {
  const e = s.cities[city].market[g];
  return e ? priceAt(e, e.stock) * (1 + spread(s, 'player', city)) : null;
};
const sellAt = (s: GameState, city: string, g: GoodId) => {
  const e = s.cities[city].market[g];
  return e ? priceAt(e, e.stock) * (1 - spread(s, 'player', city)) : null;
};

/**
 * Work out the lesson from the house as it stands. Nothing is hard-coded: on a fresh game it is
 * the Bruges mule train, the chapter's own cloth, and the dearest market within four days (Calais);
 * started from the menu later on it is whatever train is standing in a city. Returns a sentence
 * saying why not, when there is nothing to teach on.
 */
export function planTour(s: GameState): TourPlan | { why: string } {
  if (s.status !== 'active') return { why: 'The game is over.' };
  const trains = s.units
    .filter(u => u.owner === 'player' && UNIT[u.kind].capacity > 0 && u.at && u.task.kind === 'none')
    .sort((a, b) => Number(b.at === 'bruges') - Number(a.at === 'bruges') || Number(!!a.route) - Number(!!b.route));
  if (!trains.length) return { why: 'Every ship and train of yours is on the road. The guided session starts from one standing in a city.' };
  let best: (TourPlan & { margin: number }) | null = null;
  let lastWhy = '';
  for (const u of trains) {
    const home = u.at!;
    const market = s.cities[home].market;
    // The chapter's opening good where there is one to buy (Feed the dyeworks, sell its cloth).
    const goods = (s.chapter.index === 0 && market.cloth ? ['cloth'] : Object.keys(market)) as GoodId[];
    for (const g of goods) {
      const buy = buyAt(s, home, g);
      if (buy === null) continue;
      const why = refusal(s, { type: 'BUY', unitId: u.id, city: home, good: g, qty: LOT });
      if (why) { lastWhy = why; continue; }
      for (const c of Object.keys(s.cities)) {
        if (c === home || !cityOpen(s, 'player', c)) continue;
        const sell = sellAt(s, c, g);
        if (sell === null) continue;
        const p = findPath(s, 'player', u.kind, home, c);
        if (!p || p.days > NEAR_DAYS) continue;
        const margin = sell - buy;
        if (!best || margin > best.margin + 1e-9 || (Math.abs(margin - best.margin) < 1e-9 && p.days < best.days)) {
          best = { trainId: u.id, home, good: g, dest: c, days: p.days, buyPrice: buy, sellPrice: sell, margin };
        }
      }
    }
    if (best) break;
  }
  const found = best as (TourPlan & { margin: number }) | null;
  if (!found) return { why: lastWhy || 'No market near your trains to carry goods to.' };
  const { trainId, home, good, dest, days, buyPrice, sellPrice } = found;
  return { trainId, home, good, dest, days, buyPrice, sellPrice };
}

// ---------------------------------------------------------------------------------------------
// What a step reads

/** The route editor's open draft, reported by `RouteEditor` so the tour can point inside it. */
export interface RouteEditorState {
  unitId: string;
  draft: RouteStop[] | null;
  /** The city chosen in "Choose a city…". */
  addCity: string;
  /** The good chosen at each stop of the draft. */
  picks: GoodId[];
}

export interface TourView {
  s: GameState;
  selection: Selection;
  tab: string;
  targeting: boolean;
  speed: number;
  /** The city panel's "Deal from": the city, and '' for the warehouse or a unit's id. */
  hold: { city: string; id: string } | null;
  editor: RouteEditorState | null;
  touch: boolean;
  /** Counts of the player's own clicks: a selection, a tab, a speed. Predicates measure these, not a state. */
  nonce: { select: number; tab: number; speed: number };
}

interface Baseline {
  select: number;
  tab: number;
  speed: number;
  cargo: number;
  course: string;
  sold: number;
  route: string;
}

const trainOf = (v: TourView, p: TourPlan): Unit | undefined => v.s.units.find(u => u.id === p.trainId);

/** What the run remembers about the journey, updated on every render from the live game. */
interface Journey {
  /** The train's name, kept for when brigands have taken the train itself. */
  name: string;
  /** Loads of the lesson's good aboard while the train last stood in a city short of the market. */
  carried: number;
  /** Loads aboard the first time it was seen standing in the market city (null until then). */
  arrived: number | null;
  /** The house's sales of the good when the run began. */
  soldAtStart: number;
}

function observe(j: Journey, v: TourView, p: TourPlan): void {
  const u = trainOf(v, p);
  if (!u) return;
  j.name = u.name;
  const have = u.cargo[p.good] ?? 0;
  if (u.at && u.at !== p.dest) {
    j.carried = have;
    j.arrived = null;
  } else if (u.at === p.dest && j.arrived === null) j.arrived = have;
}

/** Loads the brigands took on the road (0 if none, or while the train is still travelling). */
const lostOnRoad = (j: Journey) => (j.arrived === null ? 0 : Math.max(0, j.carried - j.arrived));
const courseOf = (u: Unit | undefined) => JSON.stringify(u ? [u.at, u.to, u.path] : null);
/** Where a unit is finally bound, or where it stands. */
const boundFor = (u: Unit) => (u.path.length ? u.path[u.path.length - 1] : u.to ?? u.at);

function baselineOf(v: TourView, p: TourPlan): Baseline {
  const u = trainOf(v, p);
  return {
    select: v.nonce.select,
    tab: v.nonce.tab,
    speed: v.nonce.speed,
    cargo: u?.cargo[p.good] ?? 0,
    course: courseOf(u),
    sold: v.s.houses.player.stats.sold[p.good] ?? 0,
    route: JSON.stringify(u?.route?.stops ?? null),
  };
}

interface Target {
  id: string;
  /** For a select: the option to choose. */
  value?: string;
}

interface Step {
  title: string;
  /** The title as this game tells it, where it differs by mode (free play has a goal, not chapters). */
  titleFor?: (v: TourView) => string;
  body: (v: TourView, p: TourPlan, t: Target | null) => string;
  target: (v: TourView, p: TourPlan) => Target | null;
  isComplete: (v: TourView, p: TourPlan, b: Baseline) => boolean;
  /** Read and dismissed with Next rather than acted on (may depend on the view). */
  manual?: (v: TourView, p: TourPlan) => boolean;
  /** Waiting on the clock, not on a click: the card says so and the driver waits. */
  wait?: (v: TourView, p: TourPlan) => boolean;
  /** Keep the clock at Pause while this step is current. */
  hold: (v: TourView, p: TourPlan) => boolean;
}

const cityName = (c: string) => CITY[c]?.name ?? c;
const goodName = (g: GoodId) => GOOD[g].name.toLowerCase();
const unitWord = (g: GoodId) => GOOD[g].unit;
const shown = (v: TourView, kind: 'city' | 'unit', id: string) => v.tab === 'selected' && v.selection?.kind === kind && v.selection.id === id;
const click = (v: TourView) => (v.touch ? 'Tap' : 'Click');

/** The way to the train's own panel: from its city's "Here now", or from the House tab's list. */
function toTrain(v: TourView, p: TourPlan): Target {
  const u = trainOf(v, p);
  if (u?.at && shown(v, 'city', u.at)) return { id: `hn-here-${p.trainId}` };
  if (v.tab !== 'house') return { id: 'hn-tab-house' };
  return { id: `hn-house-unit-${p.trainId}` };
}

function toTrainNote(v: TourView, p: TourPlan, t: Target | null): string {
  const u = trainOf(v, p);
  if (!t || !u) return '';
  if (t.id === 'hn-tab-house') return `First open the House tab, which lists everything the house owns. `;
  if (t.id === `hn-house-unit-${p.trainId}`) return `${click(v)} ${u.name} in the list. `;
  return '';
}

/** "Deal from" must name the train before the market's buttons deal with its hold. */
function dealFromTrain(v: TourView, p: TourPlan, city: string): boolean {
  return !!v.hold && v.hold.city === city && v.hold.id === p.trainId;
}

function buildSteps(j: Journey): Step[] {
  const holdAll = () => true;
  const gone = (v: TourView, p: TourPlan) => !trainOf(v, p);
  const soldAny = (v: TourView, p: TourPlan) => (v.s.houses.player.stats.sold[p.good] ?? 0) > j.soldAtStart;
  return [
    {
      title: 'Your first season in Bruges',
      body: (_v, p) =>
        `I will point at one thing at a time and wait while you do it. This is your real house: the ${goodName(p.good)} you buy, the journey and the sale are all kept. ` +
        'The clock stands still while you learn, except when there is a road to travel. Skip at any time; the Menu offers the tour again.',
      target: () => null,
      isComplete: () => false,
      manual: () => true,
      hold: holdAll,
    },
    {
      title: 'Open the market',
      body: (v, p) =>
        `${click(v)} ${cityName(p.home)} on the map. A city's panel shows its market: what each good costs to buy, what it fetches, and how much is in stock.`,
      target: (_v, p) => ({ id: `hn-city-${p.home}` }),
      isComplete: (v, p, b) => v.nonce.select > b.select && v.selection?.kind === 'city' && v.selection.id === p.home,
      hold: holdAll,
    },
    {
      title: 'Buy cheap',
      body: (v, p, t) => {
        const u = trainOf(v, p);
        const lead = `${cityName(p.home)} sells ${goodName(p.good)} at about ${num(p.buyPrice)} d a ${unitWord(p.good)}; ${cityName(p.dest)}, ${p.days} days off, pays about ${num(p.sellPrice)}. `;
        if (t?.id === `hn-city-${p.home}`) return `${lead}Open ${cityName(p.home)} again on the map.`;
        if (t?.id === 'hn-hold')
          return `${lead}"Deal from" says whose goods you trade: the warehouse here, or a train in the city. Choose ${u?.name ?? 'your train'}, so the ${goodName(p.good)} goes straight into its hold.`;
        return `${lead}Now Buy, on the ${goodName(p.good)} line: ${LOT} ${unitWord(p.good)}s into ${u?.name ?? 'the train'}. Buying lifts the price a little; it drifts back by the day.`;
      },
      target: (v, p) => {
        if (!shown(v, 'city', p.home)) return { id: `hn-city-${p.home}` };
        if (!dealFromTrain(v, p, p.home)) return { id: 'hn-hold', value: p.trainId };
        return { id: `hn-buy-${p.good}` };
      },
      isComplete: (v, p, b) => (trainOf(v, p)?.cargo[p.good] ?? 0) > b.cargo,
      hold: holdAll,
    },
    {
      title: 'Select the train',
      body: (v, p, t) => {
        const u = trainOf(v, p);
        return `${toTrainNote(v, p, t)}${t?.id === `hn-here-${p.trainId}` ? `${click(v)} ${u?.name ?? 'your train'} under "Here now". ` : ''}` +
          'A unit\'s own panel is where you give it orders: where to go, guards for the road, and a route to run.';
      },
      target: (v, p) => toTrain(v, p),
      isComplete: (v, p, b) => v.nonce.select > b.select && v.selection?.kind === 'unit' && v.selection.id === p.trainId,
      hold: holdAll,
    },
    {
      title: 'Send it to market',
      body: (v, p, t) => {
        if (t?.id === `hn-city-${p.dest}`)
          return `${click(v)} ${cityName(p.dest)} on the map. ${v.touch ? 'Later, tap the train and then a city (or long-press the city) to do it in one go.' : 'Later, right-click a city to do the same in one go: hover first and the map shows the road and the days.'}`;
        if (t?.id === 'hn-sendto') return `Press "Send to", then choose ${cityName(p.dest)} on the map. It is ${p.days} days' walk, and the train finds its own road.`;
        return `${toTrainNote(v, p, t)}The train's orders are on its own panel.`;
      },
      target: (v, p) => {
        if (!shown(v, 'unit', p.trainId)) return toTrain(v, p);
        if (!v.targeting) return { id: 'hn-sendto' };
        return { id: `hn-city-${p.dest}` };
      },
      isComplete: (v, p, b) => {
        const u = trainOf(v, p);
        return !!u && courseOf(u) !== b.course && boundFor(u) === p.dest;
      },
      hold: holdAll,
    },
    {
      title: 'Set the clock running',
      body: v =>
        'Time has stood still while you learned. Press Normal: a day passes every second. ' +
        `${v.touch ? 'The speeds are at the top of the screen; Pause stops it again.' : 'Space pauses and resumes; keys 1 to 5 choose a speed.'} Nothing ever happens while the clock is stopped.`,
      target: () => ({ id: 'hn-speed-2' }),
      isComplete: (v, _p, b) => v.speed > 0 && v.nonce.speed > b.speed,
      hold: () => false,
    },
    {
      title: 'Sell dear',
      body: (v, p, t) => {
        const u = trainOf(v, p);
        if (!u)
          return `Brigands have taken ${j.name} on the road to ${cityName(p.dest)}, with the ${goodName(p.good)} aboard. ` +
            'It happens on the roads, now and then; guards, set on a train\'s own panel, make it rarer. There is nothing to sell this time. Read on.';
        if (u.at !== p.dest) {
          if (t?.id === 'hn-speed-2') return `The clock is stopped, so ${u.name} is standing still on the road. Set it going again.`;
          const left = Math.max(0, Math.ceil(u.legDays - u.progress)) + (u.path.length ? 1 : 0);
          return `${u.name} is on the road to ${cityName(p.dest)}${left ? `, about ${left} day${left === 1 ? '' : 's'} out` : ''}. Watch it go: the clock stops by itself when it arrives.`;
        }
        if ((u.cargo[p.good] ?? 0) === 0) return `Brigands took the ${goodName(p.good)} on the road: it happens, and guards make it rarer. Read on.`;
        const lost = lostOnRoad(j);
        const robbed = lost
          ? `Brigands took ${lost} of the ${j.carried} ${unitWord(p.good)}s on the road; ${u.cargo[p.good] ?? 0} are left to sell. Guards make that rarer. `
          : '';
        if (t?.id === 'hn-open-city') return `${robbed}${u.name} has arrived. Open ${cityName(p.dest)}'s market from the train's panel.`;
        if (t?.id === `hn-city-${p.dest}`) return `${robbed}${u.name} has arrived. ${click(v)} ${cityName(p.dest)} on the map to open its market.`;
        if (t?.id === 'hn-hold') return `${robbed}Deal from ${u.name}: its hold is what you are selling.`;
        return `${robbed}${cityName(p.dest)} pays about ${num(sellAt(v.s, p.dest, p.good) ?? p.sellPrice)} d a ${unitWord(p.good)}. Sell, on the ${goodName(p.good)} line. Selling drops the price as you go, so a big load sells best split between two cities.`;
      },
      target: (v, p) => {
        const u = trainOf(v, p);
        if (!u) return null;
        if (u.at !== p.dest) return v.speed === 0 ? { id: 'hn-speed-2' } : { id: `hn-unit-${p.trainId}` };
        if ((u.cargo[p.good] ?? 0) === 0) return null;
        if (shown(v, 'city', p.dest)) return dealFromTrain(v, p, p.dest) ? { id: `hn-sell-${p.good}` } : { id: 'hn-hold', value: p.trainId };
        if (shown(v, 'unit', p.trainId)) return { id: 'hn-open-city' };
        return { id: `hn-city-${p.dest}` };
      },
      isComplete: (v, p, b) => (v.s.houses.player.stats.sold[p.good] ?? 0) > b.sold,
      manual: (v, p) => {
        const u = trainOf(v, p);
        return !u || (u.at === p.dest && (u.cargo[p.good] ?? 0) === 0);
      },
      wait: (v, p) => {
        const u = trainOf(v, p);
        return !!u && u.at !== p.dest && v.speed > 0;
      },
      // Held once the train is in the market, and at once if brigands took it: the run reads from here.
      hold: (v, p) => !trainOf(v, p) || trainOf(v, p)?.at === p.dest,
    },
    {
      title: 'Let a route do it',
      body: (v, p, t) => {
        const u = trainOf(v, p);
        if (!u)
          return `With ${j.name} gone there is no route to set today. A ship or train runs a round trip by itself once it has one: ` +
            'buy another train in a city where you have an agency, and its own panel has the same "Trade route" box.';
        const name = u.name;
        const id = t?.id ?? '';
        if (id === 'hn-tab-house' || id === `hn-house-unit-${p.trainId}` || id === `hn-here-${p.trainId}`)
          return `${toTrainNote(v, p, t)}${id === `hn-here-${p.trainId}` ? `${click(v)} ${name} under "Here now". ` : ''}A route is set on the train's own panel.`;
        if (id === 'hn-route-plan') return `${name} can run that round trip by itself for ever. Under "Trade route", press "${u?.route ? 'Edit' : 'Plan one'}".`;
        if (id === 'hn-route-city') return `Choose ${cityName(t!.value!)} as the next stop.`;
        if (id === 'hn-route-add') return `Add ${cityName(v.editor?.addCity || p.home)} to the route.`;
        if (/^hn-stop-\d+-good$/.test(id)) return `Choose ${GOOD[p.good].name} for this stop's orders.`;
        if (/^hn-stop-\d+-buy$/.test(id)) return `Buy ${goodName(p.good)} at ${cityName(p.home)}. A route never buys dearer than the next stop will pay.`;
        if (/^hn-stop-\d+-sell$/.test(id)) return `Sell it at ${cityName(p.dest)}.`;
        return `Set the route. ${name} will go round its stops, buying and selling as told, until you clear it.`;
      },
      target: (v, p) => {
        if (gone(v, p)) return null;
        if (!shown(v, 'unit', p.trainId)) return toTrain(v, p);
        const ed = v.editor && v.editor.unitId === p.trainId ? v.editor : null;
        if (!ed || !ed.draft) return { id: 'hn-route-plan' };
        const draft = ed.draft;
        const need = [p.home, p.dest].find(c => !draft.some(st => st.city === c));
        if (need) return ed.addCity === need ? { id: 'hn-route-add' } : { id: 'hn-route-city', value: need };
        const hi = draft.findIndex(st => st.city === p.home);
        const di = draft.findIndex(st => st.city === p.dest);
        if (!draft[hi].buy.some(o => o.good === p.good))
          return ed.picks[hi] === p.good ? { id: `hn-stop-${hi}-buy` } : { id: `hn-stop-${hi}-good`, value: p.good };
        if (!draft[di].sell.some(o => o.good === p.good))
          return ed.picks[di] === p.good ? { id: `hn-stop-${di}-sell` } : { id: `hn-stop-${di}-good`, value: p.good };
        return { id: 'hn-route-set' };
      },
      isComplete: (v, p, b) => {
        const u = trainOf(v, p);
        return !!u?.route && JSON.stringify(u.route.stops) !== b.route;
      },
      manual: gone,
      hold: holdAll,
    },
    {
      title: 'What this chapter asks',
      titleFor: v => (modeOf(v.s) === 'free' ? 'Your goal' : 'What this chapter asks'),
      body: v => modeOf(v.s) === 'free'
        ? 'Open the Goal tab. Free play has no chapters: it shows the goal you set, how near the house is, and where it stands among the five houses.'
        : 'Open the Chapter tab. Each chapter of the story asks four things of the house, and pays when all four are done.',
      target: () => ({ id: 'hn-tab-chapter' }),
      isComplete: (v, _p, b) => v.tab === 'chapter' && v.nonce.tab > b.tab,
      hold: holdAll,
    },
    {
      title: 'The objectives',
      titleFor: v => (modeOf(v.s) === 'free' ? 'How near the house is' : 'The objectives'),
      body: (v, p) => {
        const mode = modeOf(v.s);
        if (v.tab !== 'chapter') return `The ${mode === 'free' ? 'goal is on the Goal' : 'objectives are on the Chapter'} tab. Open it again.`;
        if (mode === 'free') return 'The bar fills as the house grows. Every region and every part of the business is open already: the way there is yours to choose.';
        const cloth = v.s.chapter.index === 0 && p.good === 'cloth' && soldAny(v, p) ? ' The cloth you just sold already counts toward the 80 bales.' : '';
        if (mode === 'story') {
          return `Each bar fills as you go.${cloth} The route you set counts once the train has run it round. Finish all four and the next chapter opens more of the map, and a new part of the business.`;
        }
        return `Each bar fills as you go.${cloth} Finish all four and the next chapter opens more of the map.`;
      },
      target: v => (v.tab === 'chapter' ? { id: 'hn-objectives' } : { id: 'hn-tab-chapter' }),
      isComplete: () => false,
      manual: v => v.tab === 'chapter',
      hold: holdAll,
    },
    {
      title: 'The books',
      body: () => 'Open the Ledger: what every ship, train and warehouse has made this year.',
      target: () => ({ id: 'hn-tab-ledger' }),
      isComplete: (v, _p, b) => v.tab === 'ledger' && v.nonce.tab > b.tab,
      hold: holdAll,
    },
    {
      title: 'Your profit',
      body: (v, p) => {
        if (v.tab !== 'ledger') return 'The figures are on the Ledger tab. Open it again.';
        const row = ledgerView(v.s).routes.current.find(r => r.unitId === p.trainId);
        if (!row) return 'Sales, less purchases, less running costs: every line of trade the house has.';
        const figures = `${row.name} sold for ${num(row.sold)} d, bought for ${num(row.bought)} and cost ${num(row.running)} to run: ${row.profit >= 0 ? 'a profit' : 'a loss'} of ${num(Math.abs(row.profit))} d. `;
        if (gone(v, p)) return `${figures}The brigands had the train and its load, so the purchase stands as a loss. Guards cost a little a day and save trips like this one.`;
        if (lostOnRoad(j)) return `${figures}The bales the brigands took were paid for and never sold: that is the difference. Guards make it rarer.`;
        return `${figures}A full hold every trip is where the money is.`;
      },
      target: (v, p) => {
        if (v.tab !== 'ledger') return { id: 'hn-tab-ledger' };
        return ledgerView(v.s).routes.current.some(r => r.unitId === p.trainId) ? { id: `hn-ledger-row-${p.trainId}` } : { id: 'hn-ledger-totals' };
      },
      isComplete: () => false,
      manual: v => v.tab === 'ledger',
      hold: holdAll,
    },
    {
      title: 'What needs you',
      body: () =>
        'This bar lists what waits on a decision, the most urgent first: a train standing idle, a debt coming due, a rival\'s scheme. Press one and it takes you to what it is about.',
      target: () => ({ id: 'hn-alerts' }),
      isComplete: () => false,
      manual: () => true,
      hold: holdAll,
    },
    {
      title: 'The news',
      body: () => 'Open News: the chronicle of everything that happens to the house and the world, filtered by kind.',
      target: () => ({ id: 'hn-tab-chronicle' }),
      isComplete: (v, _p, b) => v.tab === 'chronicle' && v.nonce.tab > b.tab,
      hold: holdAll,
    },
    {
      title: 'The house is yours',
      body: (v, p) => {
        const u = trainOf(v, p);
        const set = !!u?.route && u.route.stops.some(st => st.city === p.home) && u.route.stops.some(st => st.city === p.dest);
        const lesson = 'That is the trade: buy where it is cheap, carry it, sell where it is dear, then give the round trip to a route. ';
        const now = !u
          ? `This time the brigands had ${j.name}: buy another train, put guards on it, and give it the same round trip. `
          : set
            ? `The ${goodName(p.good)} route is set; set the clock going and it runs. `
            : `${u.name} has no route yet: its panel's "Trade route" box sets one whenever you are ready. `;
        const mode = modeOf(v.s);
        const next = mode === 'story'
          ? `Next: enlarge the dyeworks, sell more cloth, and ${u ? 'buy a second train' : 'replace the train'}; each chapter opens one more part of the business.`
          : mode === 'free'
            ? `Next: enlarge the dyeworks, put Astorre's company under contract, and ${u ? 'buy a second train' : 'replace the train'}. The whole map is yours from today.`
            : `Next: enlarge the dyeworks, put Astorre's company under contract, and ${u ? 'buy a second train' : 'replace the train'}.`;
        return `${lesson}${now}${next} The clock is stopped until you start it.`;
      },
      target: () => null,
      isComplete: () => false,
      manual: () => true,
      hold: holdAll,
    },
  ];
}

// ---------------------------------------------------------------------------------------------
// Placement

/**
 * Track where the ringed element is. Polled, because the game re-renders every quarter second
 * while the clock runs and a unit on the road moves. Only the panel is ever scrolled, once, instantly,
 * and only once the element has stopped moving (the phone's sheet animates its height): a smooth
 * scroll, or one taken mid-animation, leaves the ring measured where the element was, not where it
 * lands. Elements on the map are brought into view by the game screen, which pans the map to them.
 */
function useTargetRect(targetId: string | null): DOMRect | null {
  const [rect, setRect] = useState<DOMRect | null>(null);
  useEffect(() => {
    if (!targetId) {
      setRect(null);
      return;
    }
    let scrolled = false;
    let last = '';
    const measure = () => {
      const el = document.getElementById(targetId);
      if (!el) {
        setRect(null);
        return;
      }
      let r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) {
        setRect(null);
        return;
      }
      const key = [r.left, r.top, r.width, r.height].map(Math.round).join(',');
      const still = key === last;
      last = key;
      // Only the panel scrolls, and only by setting its own scrollTop: scrollIntoView also scrolls
      // every overflow-hidden ancestor, and on this 100dvh screen that pushed the header off the top.
      const panel = el.closest<HTMLElement>('#hn-sheet-panel');
      if (!scrolled && still && panel) {
        const box = panel.getBoundingClientRect();
        if (r.top < box.top || r.bottom > box.bottom) {
          panel.scrollTop += r.top - box.top - Math.max(0, (box.height - r.height) / 2);
          scrolled = true;
          r = el.getBoundingClientRect();
          last = [r.left, r.top, r.width, r.height].map(Math.round).join(',');
        }
      }
      setRect(prev =>
        prev && prev.left === r.left && prev.top === r.top && prev.width === r.width && prev.height === r.height ? prev : r,
      );
    };
    measure();
    // A train on the road moves every frame: follow it closely. Everything else, four times a second.
    const iv = window.setInterval(measure, targetId.startsWith('hn-unit-') ? 80 : 250);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      window.clearInterval(iv);
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [targetId]);
  return rect;
}

/**
 * Where the card goes: below the target, then above, then to its right, then to its left, the
 * first that fits on screen without covering it; else whichever corner overlaps it least. The
 * same rule as the portal's other tours.
 */
function placeCard(rect: DOMRect, w: number, h: number): { top: number; left: number } {
  const W = window.innerWidth, H = window.innerHeight, M = 12, GAP = 14;
  const clampX = (x: number) => Math.max(M, Math.min(x, W - M - w));
  const clampY = (y: number) => Math.max(M, Math.min(y, H - M - h));
  const candidates = [
    { top: rect.bottom + GAP, left: clampX(rect.left), ok: rect.bottom + GAP + h <= H - M },
    { top: rect.top - GAP - h, left: clampX(rect.left), ok: rect.top - GAP - h >= M },
    { top: clampY(rect.top), left: rect.right + GAP, ok: rect.right + GAP + w <= W - M },
    { top: clampY(rect.top), left: rect.left - GAP - w, ok: rect.left - GAP - w >= M },
  ];
  const fit = candidates.find(c => c.ok);
  if (fit) return { top: fit.top, left: fit.left };
  const overlap = (x: number, y: number) =>
    Math.max(0, Math.min(x + w, rect.right) - Math.max(x, rect.left)) * Math.max(0, Math.min(y + h, rect.bottom) - Math.max(y, rect.top));
  const corners = [
    { left: W - M - w, top: H - M - h }, { left: M, top: H - M - h }, { left: W - M - w, top: M }, { left: M, top: M },
  ];
  return corners.reduce((best, c) => (overlap(c.left, c.top) < overlap(best.left, best.top) ? c : best));
}

// ---------------------------------------------------------------------------------------------
// The component

interface Props {
  view: TourView;
  plan: TourPlan;
  /** The tour has ended: finished or skipped (already remembered for this save). */
  onEnd: () => void;
  /** What the game screen must do for this step: hold the clock, and bring the ringed element into reach. */
  onStep: (st: { hold: boolean; target: string | null }) => void;
  /** Draw nothing but stay mounted, so a modal does not cost the run its place. */
  hidden?: boolean;
}

export default function GuidedTour({ view, plan, onEnd, onStep, hidden = false }: Props) {
  // In full screen only the full-screen element is drawn: the card goes into it, not into <body>.
  const [portalHost, setPortalHost] = useState<Element | null>(() => document.fullscreenElement);
  useEffect(() => {
    const read = () => setPortalHost(document.fullscreenElement);
    document.addEventListener('fullscreenchange', read);
    return () => document.removeEventListener('fullscreenchange', read);
  }, []);
  // The journey, remembered across renders: what the train carried and what it arrived with.
  const journey = useRef<Journey | null>(null);
  if (!journey.current) {
    journey.current = {
      name: trainOf(view, plan)?.name ?? 'the train', carried: 0, arrived: null,
      soldAtStart: view.s.houses.player.stats.sold[plan.good] ?? 0,
    };
  }
  observe(journey.current, view, plan);
  const j = journey.current;
  const steps = useMemo(() => buildSteps(j), [j]);
  const [stepIndex, setStepIndex] = useState(0);
  const [latched, setLatched] = useState(-1);
  const baseline = useRef<{ index: number; b: Baseline }>({ index: 0, b: baselineOf(view, plan) });
  // A new step takes its snapshot the first time it renders as current.
  if (baseline.current.index !== stepIndex) baseline.current = { index: stepIndex, b: baselineOf(view, plan) };

  const step = steps[stepIndex];
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === steps.length - 1;
  // Met by the game in this very render, not one render later when the latch lands. A step met is
  // never also read-only: the sale empties the hold, and an empty hold on arrival is otherwise the
  // brigands' card.
  const met = step.isComplete(view, plan, baseline.current.b);
  const manual = !met && !!step.manual?.(view, plan);
  const done = latched === stepIndex || (!manual && met);
  const live = step.target(view, plan);
  const lastTarget = useRef<Target | null>(null);
  // A finished step keeps ringing what it last rang while it pauses.
  const target = done ? lastTarget.current : live;
  if (!done) lastTarget.current = live;
  const waiting = !done && !!step.wait?.(view, plan);
  const targetId = hidden ? null : target?.id ?? null;
  const rect = useTargetRect(targetId);
  const hold = step.hold(view, plan);

  // Latch completion the first time the game says so; later state cannot take it back.
  useEffect(() => {
    if (latched === stepIndex) return;
    if (met) setLatched(stepIndex);
  }, [met, latched, stepIndex]);

  // Advance from the latch, after a pause long enough to see what just happened.
  useEffect(() => {
    if (!done) return;
    const t = window.setTimeout(() => setStepIndex(i => Math.min(i + 1, steps.length - 1)), 900);
    return () => window.clearTimeout(t);
  }, [done, steps.length]);

  // Tell the game screen what this step needs. Not while hidden: a modal stops the clock itself.
  const reportTarget = hidden ? null : targetId;
  useEffect(() => {
    onStep({ hold, target: reportTarget });
  }, [hold, reportTarget, onStep]);
  useEffect(() => () => onStep({ hold: false, target: null }), [onStep]);

  // The card's real height, so a phone can fit it above or below its target rather than over it.
  const cardRef = useRef<HTMLDivElement>(null);
  const [cardH, setCardH] = useState(220);
  useLayoutEffect(() => {
    const h = cardRef.current?.offsetHeight;
    if (h && Math.abs(h - cardH) > 2) setCardH(h);
  });

  // Every hook above this line, so the run keeps its place while it is out of sight.
  if (hidden) return null;

  const end = (how: 'done' | 'skipped') => {
    markTour(view.s.id, how);
    onEnd();
  };

  const CARD_W = Math.min(360, window.innerWidth - 24);
  const pos = rect
    ? placeCard(rect, CARD_W, cardH)
    : waiting
      ? { left: 12, top: 12 }
      : { left: window.innerWidth / 2 - CARD_W / 2, top: Math.max(12, window.innerHeight / 2 - cardH / 2) };
  const PAD = 6;
  const ring: CSSProperties | null = rect
    ? { left: rect.left - PAD, top: rect.top - PAD, width: rect.width + PAD * 2, height: rect.height + PAD * 2 }
    : null;

  const title = done ? 'Done' : step.titleFor?.(view) ?? step.title;
  const body = done ? 'Good. Next step in a moment.' : step.body(view, plan, target);

  // Rendered into <body>: the game screen's sheet and map make their own stacking contexts, and the
  // card must sit over both.
  return createPortal(
    <>
      {!rect && !waiting && <div className="hn-tour-scrim" aria-hidden />}
      {ring && <div className={`hn-tour-ring${waiting ? ' is-light' : ''}`} style={ring} data-tour-ring="" aria-hidden />}
      <div
        ref={cardRef}
        role="dialog"
        aria-label="Guided first session"
        className="hn-tour-card hn-parchment"
        style={{ left: pos.left, top: pos.top, width: CARD_W }}
        data-tour-step={String(stepIndex)}
        data-tour-target={targetId ?? ''}
        data-tour-manual={manual ? '1' : '0'}
        {...(target?.value ? { 'data-tour-value': target.value } : {})}
        {...(waiting ? { 'data-tour-wait': '1' } : {})}
        {...(done ? { 'data-tour-done': '1' } : {})}
      >
        <div className="hn-tour-head">
          <p className="hn-tour-label">Guided first session · {stepIndex + 1} of {steps.length}</p>
          <span className="hn-tour-prog" aria-hidden>
            <span style={{ width: `${((stepIndex + (done ? 1 : 0)) / steps.length) * 100}%` }} />
          </span>
        </div>
        <h3 className="hn-tour-title" data-done={done ? '1' : '0'}>{title}</h3>
        <p className="hn-tour-body" aria-live="polite">{body}</p>
        <div className="hn-tour-foot">
          <Button tone="quiet" size="small" className="nr-btn hn-tour-skip" onClick={() => end(isLast ? 'done' : 'skipped')}>
            {isLast ? 'Close' : 'Skip the tour'}
          </Button>
          {!done && (
            <span className="hn-tour-nav">
              {!isFirst && (
                <Button
                  size="small"
                  className="nr-btn"
                  onClick={() => {
                    // The step goes back to waiting: a new baseline (taken as the index changes) and no latch.
                    setLatched(-1);
                    setStepIndex(i => Math.max(0, i - 1));
                  }}
                >
                  Back
                </Button>
              )}
              <Button
                size="small"
                tone={manual ? 'primary' : 'default'}
                className="nr-btn"
                onClick={() => (isLast ? end('done') : setStepIndex(i => Math.min(i + 1, steps.length - 1)))}
              >
                {isLast ? 'Finish' : isFirst ? 'Start' : manual ? 'Next' : 'Skip this step'}
              </Button>
            </span>
          )}
        </div>
      </div>
    </>,
    portalHost ?? document.body,
  );
}
