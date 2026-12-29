/**
 * The guided start: the first building and the first path, on the live dale.
 *
 * Conventions shared with every game's tour (CLAUDE.md): the card carries data-tour-step and data-tour-target
 * (the element really ringed), and data-tour-manual on a step that is read rather than acted on; steps go in
 * order and nothing guesses where to resume; an action step compares with what was true when it began, so it
 * cannot be done on arrival; the ring is measured again as things move. The clock stands still while a card
 * is being read.
 */
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Button, LiveRegion } from '../lib/Kit';
import { insets } from './dialog';
import { homesIn } from '../sim/growth';
import { network } from '../sim/route';
import { spotFor } from '../sim/suggest';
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
  { id: 'choose', title: 'A woodcutter', body: 'He costs two loads of timber and takes one pair of hands. Choose him.', target: ['[data-build="woodcutter"]', '[data-testid="rail-timber"]'], manual: false, done: n => n.placing === 'woodcutter' },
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
function markDone(id: string): void {
  try {
    const v = JSON.parse(localStorage.getItem(TOUR_DONE_KEY) || '[]');
    localStorage.setItem(TOUR_DONE_KEY, JSON.stringify([...new Set([...(Array.isArray(v) ? v : []), id])].slice(-100)));
  } catch {
    /* private mode */
  }
}

interface Rect { top: number; left: number; width: number; height: number }

export default function GuidedTour({ screen, index, setIndex, hidden, narrow = false }: { screen: TourScreen; index: number | null; setIndex: (i: number | null) => void; hidden?: boolean; narrow?: boolean }) {
  const [rect, setRect] = useState<Rect | null>(null);
  const [ringed, setRinged] = useState<string | null>(null);
  const [tall, setTall] = useState(210);
  const card = useRef<HTMLDivElement>(null);
  const now = useRef(screen);
  now.current = screen;
  const start = useRef<{ index: number | null; screen: TourScreen }>({ index: null, screen });
  if (start.current.index !== index) start.current = { index, screen };
  const step = index === null ? null : STEPS[index];

  // The target may move (the dale scrolls under it, a panel opens), so it is measured on every frame.
  useEffect(() => {
    if (!step || hidden) return;
    let raf = 0;
    let scrolled = false;
    const look = () => {
      raf = requestAnimationFrame(look);
      const at = [step.target ?? []].flat().find(t => document.querySelector(t)) ?? null;
      const el = at ? document.querySelector<HTMLElement>(at) : null;
      setRinged(at);
      if (el && !scrolled) { scrolled = true; const r = el.getBoundingClientRect(); if (r.bottom > window.innerHeight || r.top < 0 || r.right > window.innerWidth || r.left < 0) el.scrollIntoView({ block: 'nearest', inline: 'center' }); }
      const r = el?.getBoundingClientRect();
      setRect(old => (!r ? null : old && Math.abs(old.top - r.top) < 0.5 && Math.abs(old.left - r.left) < 0.5 && Math.abs(old.width - r.width) < 0.5 && Math.abs(old.height - r.height) < 0.5 ? old : { top: r.top, left: r.left, width: r.width, height: r.height }));
      if (card.current) setTall(card.current.offsetHeight);
    };
    look();
    return () => cancelAnimationFrame(raf);
  }, [step, hidden]);

  const finished = !!step?.done?.(screen, start.current.screen);
  useEffect(() => {
    if (!finished || index === null) return;
    const t = window.setTimeout(() => setIndex(index + 1), 450);
    return () => window.clearTimeout(t);
  }, [finished, index, setIndex]);

  // The keyboard and whoever hears the screen go along with it. A card to be read takes the focus; one that asks for a button gives it to that
  // button, unless something else has it, and its words are said.
  const [heard, setHeard] = useState({ text: '', n: 0 });
  useEffect(() => {
    if (!step || hidden) return;
    const t = window.setTimeout(() => {
      const c = card.current;
      if (!c) return;
      // The map has it when a button that had it is gone (GameScreen.tsx), and is nobody's choice.
      const at = document.activeElement;
      const free = !at || at === document.body || c.contains(at) || at.matches('canvas.bb-dale');
      if (step.manual) { c.focus({ preventScroll: true }); return; }
      if (free) { const el = [step.target ?? []].flat().map(q => document.querySelector<HTMLElement>(q)).find(Boolean); el?.focus({ preventScroll: true }); }
      setHeard(p => ({ text: `${c.querySelector('h2')?.textContent}. ${c.querySelector('p')?.textContent}`, n: p.n + 1 }));
    }, 250);
    return () => window.clearTimeout(t);
  }, [step, hidden]);

  if (!step || hidden || index === null) return null;
  const words = (t: string | ((s: GameState, narrow: boolean) => string)) => (typeof t === 'string' ? t : t(screen.s, narrow));
  const last = index === STEPS.length - 1;
  const end = () => { markDone(screen.s.id); setIndex(null); };
  const edge = insets();
  const vw = window.innerWidth - edge.right;
  const vh = window.innerHeight - edge.bottom;
  const width = Math.min(340, vw - edge.left - 24);
  const place = (): CSSProperties => {
    if (!step.target || !rect) return { left: (vw + edge.left - width) / 2, top: Math.max(edge.top + 12, (vh - tall) / 2) };
    const left = Math.max(edge.left + 12, Math.min(vw - width - 12, rect.left + rect.width / 2 - width / 2));
    if (rect.top + rect.height + 14 + tall < vh - 8) return { left, top: rect.top + rect.height + 14 };
    if (rect.top - 14 - tall > edge.top + 8) return { left, top: rect.top - 14 - tall };
    // No room above or below: beside it.
    return { left: rect.left > width + 24 ? rect.left - width - 14 : Math.min(vw - width - 12, rect.left + rect.width + 14), top: Math.max(edge.top + 12, Math.min(vh - tall - 12, rect.top)) };
  };
  return (
    <>
      <LiveRegion message={heard.text} nonce={heard.n} politeness="polite" />
      {step.target === null && <div aria-hidden="true" style={{ position: 'fixed', inset: 0, zIndex: 58, background: 'var(--ui-scrim)' }} />}
      {rect && <div aria-hidden="true" data-tour-ring style={{ position: 'fixed', zIndex: 59, pointerEvents: 'none', top: rect.top - 5, left: rect.left - 5, width: rect.width + 10, height: rect.height + 10, border: '3px solid var(--mark)', borderRadius: 8, boxShadow: '0 0 0 2px var(--on-mark)' }} />}
      <div
        ref={card}
        role="dialog"
        tabIndex={-1}
        aria-describedby="tour-body"
        aria-label={words(step.title)}
        className="bb-panel bb-tour"
        data-tour-step={step.id}
        data-tour-target={ringed ?? undefined}
        data-tour-manual={step.manual ? '' : undefined}
        style={{ position: 'fixed', zIndex: 60, width, padding: 16, borderRadius: 8, boxShadow: '0 6px 26px rgba(0, 0, 0, 0.5)', ...place() }}
      >
        <h2 style={{ fontFamily: 'var(--fell)', fontWeight: 400, fontSize: '1.4rem', margin: '0 0 6px', lineHeight: 1.1 }}>{words(step.title)}</h2>
        <p id="tour-body" style={{ margin: '0 0 12px', lineHeight: 1.4 }}>{words(step.body)}</p>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          {step.manual && <Button tone="primary" data-testid="tour-next" onClick={() => (last ? end() : setIndex(index + 1))}>{last ? 'Begin' : index === 0 ? 'Show me' : 'Next'}</Button>}
          {!last && <Button tone="quiet" data-testid="tour-skip" onClick={end}>Skip the tour</Button>}
          <span className="bb-soft" style={{ marginLeft: 'auto' }}>{index + 1} of {STEPS.length}</span>
        </div>
      </div>
    </>
  );
}
