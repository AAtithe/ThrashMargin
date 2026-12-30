/**
 * The guided start's steps, and where a dale's run had got to: what the game's screen must know before the card itself has come (GuidedTour.tsx).
 */
import { homesIn } from '../sim/growth';
import { network } from '../sim/route';
import { spotFor } from '../sim/suggest';
import { toolsFor } from '../sim/orders';
import { money } from '../sim/money';
import type { GameState, Kind } from '../sim/types';
import type { View } from '../game/scene';

export const TOUR_DONE_KEY = 'bird_tour_done';

/** What the screen is doing, for the steps that ask for a button rather than an order. */
export interface TourScreen {
  s: GameState;
  /** The group of the build list that is open, if any. */
  building: string | null;
  placing: Kind | null;
  view: View;
}
interface Step {
  id: string;
  title: string | ((s: GameState) => string);
  body: string | ((s: GameState, narrow: boolean) => string);
  /** What to ring. Where there are several, the first that is on the screen: a list may have been shut again. */
  target: string | readonly string[] | null;
  manual: boolean;
  done?: (now: TourScreen, start: TourScreen) => boolean;
}
const cutters = (s: GameState) => s.buildings.filter(b => b.kind === 'woodcutter');
const joined = (s: GameState) => { const d = network(s).to(s.buildings[0].flag); return cutters(s).filter(b => d.has(b.flag)).length; };

export const STEPS: Step[] = [
  { id: 'welcome', title: s => (s.setup.mode === 'story' ? 'Austhwaite, Lady Day 1345' : s.name), body: s => (s.saga ? 'Everything here is carried by somebody, on foot, along a path. So your paths matter more than your buildings. This takes a minute or two, and makes the first of both.' : `${s.setup.mode === 'story' ? 'You have married its heiress. ' : ''}The dale is a hall, a farm and ${homesIn(s) === 6 ? 'six' : homesIn(s)} households. Nothing moves here unless somebody carries it, so your paths matter more than your buildings.`), target: null, manual: true },
  { id: 'stock', title: 'What is in store', body: 'These are the chains the dale lives by, with the loads in store at each step. A green link is being worked, an amber one waits, and a red one has stopped. The oats need a mill and an oven before the bread runs out.', target: '[data-testid="supply"]', manual: true },
  { id: 'build', title: 'Begin with timber', body: 'Most buildings are made of boards, and boards begin as trees. The pictures here are the trades. Open Timber.', target: '[data-testid="rail-timber"]', manual: false, done: n => n.building === 'timber' || n.placing !== null },
  { id: 'choose', title: 'A woodcutter', body: s => { const t = toolsFor(s, 'woodcutter'); return `He costs two loads of timber${t ? `, and ${money(t)} for his tools,` : ''} and takes one pair of hands. Choose him.`; }, target: ['[data-build="woodcutter"]', '[data-testid="rail-timber"]'], manual: false, done: n => n.placing === 'woodcutter' },
  { id: 'place', title: 'Where he can reach the trees', body: s => (spotFor(s, 'woodcutter') < 0 ? 'White marks show where he may live. Tap one with trees about it.' : 'White marks show where he may live. The one ringed stands by a good wood. Tap it.'), target: '[data-testid="map-target"]', manual: false, done: (n, a) => cutters(n.s).length > cutters(a.s).length },
  { id: 'path', title: 'Give him a path', body: 'A building without a path gets nothing and sends nothing. You could tap any flag or path to lead one there. This button takes the quickest way.', target: '[data-testid="join"]', manual: false, done: (n, a) => joined(n.s) > joined(a.s) },
  { id: 'watch', title: 'Watch it come', body: 'A carrier brings the timber from the hall, flag to flag, and a builder walks out after it. It takes about half a minute. Press Fast if you like.', target: '[data-testid="speed"]', manual: false, done: n => cutters(n.s).some(b => b.up) },
  { id: 'ask', title: 'Why is it idle?', body: 'Tap anything on the map and this panel says, in one sentence, whether it is working and what it lacks. With nothing chosen, it says what to put right first, and does it for you.', target: '[data-testid="side"]', manual: true },
  { id: 'load', title: 'Find the bottleneck', body: 'This view paints every path by how hard its carrier works. Few are busy yet. Later, when something waits, look here: wide and red cannot keep up. Turn it on.', target: '[data-testid="view-load"]', manual: false, done: (n, a) => n.view === 'load' && a.view !== 'load' },
  { id: 'finish', title: 'The dale is yours', body: (s, narrow) => `A mill and a bakehouse come first, before the bread runs out. What to do next is always written ${narrow ? 'in the line over the stores. Tap it for the reasons, and to have it done' : 'on the right, with a button that does it'}.${s.saga ? ` Your aims are ${narrow ? 'behind the date' : 'just above it'}.` : ''} The dale saves itself as you play.`, target: null, manual: true },
];

/**
 * How far a dale's run had got when the page was left, on this device, so that it goes on from there. What was open on the screen is gone with
 * the page, so a step that needed it goes back to the last one that can stand by itself: the plot to the list it was chosen from. The path does
 * not go back, for GameScreen takes the path up again.
 */
const AT_KEY = 'bird_tour_at';
const readAt = (): Record<string, string> => { try { const v = JSON.parse(localStorage.getItem(AT_KEY) || '{}'); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch { return {}; } };
export function noteTour(id: string, index: number | null): void {
  const { [id]: _, ...rest } = readAt();
  try { localStorage.setItem(AT_KEY, JSON.stringify(Object.fromEntries([...Object.entries(rest), ...(index === null ? [] : [[id, STEPS[index].id]])].slice(-20)))); } catch { /* private mode: it begins again */ }
}
export function tourAt(s: GameState): number | null {
  if (tourDone(s.id)) return null;
  const id = readAt()[s.id];
  const at = STEPS.findIndex(x => x.id === (id === 'choose' || id === 'place' ? 'build' : id));
  return at >= 0 ? at : s.setup.mode === 'story' && s.tick === 0 ? 0 : null;
}
/** The woodcutter of the run, whose path is not laid yet. */
export const unjoined = (s: GameState) => { const d = network(s).to(s.buildings[0].flag); return cutters(s).find(b => !d.has(b.flag)); };
export const stepAt = (id: string) => STEPS.findIndex(x => x.id === id);

export function tourDone(id: string): boolean {
  try {
    const v = JSON.parse(localStorage.getItem(TOUR_DONE_KEY) || '[]');
    return Array.isArray(v) && v.includes(id);
  } catch {
    return false;
  }
}
export function markDone(id: string): void {
  try {
    const v = JSON.parse(localStorage.getItem(TOUR_DONE_KEY) || '[]');
    localStorage.setItem(TOUR_DONE_KEY, JSON.stringify([...new Set([...(Array.isArray(v) ? v : []), id])].slice(-100)));
  } catch {
    /* private mode */
  }
}
