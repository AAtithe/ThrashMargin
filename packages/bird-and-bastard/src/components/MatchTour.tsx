/**
 * The first match explained, on the live valley: what it is for, where the standing is, what a bargain is and what land there is to be had. Offered once
 * to an account on a device, never forced, and only in a match played alone: at a table of people the clock would not wait for it.
 *
 * The conventions are GuidedTour's (CLAUDE.md): data-tour-step, data-tour-target (the element really ringed), data-tour-manual on a step that is read;
 * steps in order; an action step is done by pressing what is ringed, and one that is so already is passed over and never done on arrival. It gives no
 * order: nothing in the match is changed by going through it. The clock stands still while there is a card.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '../lib/Kit';
import { insets } from './dialog';
import { MATCH_WAR_FROM, endsAt, valleyWorth } from '../sim/online';
import { money } from '../sim/money';
import { yearOf } from '../sim/rules';
import type { GameState } from '../sim/types';

interface Now { state: GameState; panel: string | null; tab: string | null; narrow: boolean }
interface Step {
  id: string;
  title: string;
  body: (n: Now) => ReactNode;
  /** What to ring. Where there are several, the first that is on the screen. */
  target: (n: Now) => readonly string[];
  /** Read, and put away by its own button. */
  manual: boolean;
  done?: (n: Now) => boolean;
}
const T = (id: string) => `[data-testid="${id}"]`;

export const MATCH_STEPS: Step[] = [
  {
    id: 'what', title: 'A match for land', manual: true, target: () => [],
    body: ({ state: s }) => <><p>Four houses, all alike, on one valley. At Michaelmas {yearOf(endsAt(s.setup.rivals!))} whoever holds the most land has won. The whole valley is worth {money(valleyWorth(s))}, and a house that holds more than half of it for a year has won sooner.</p><p>You run your dale as ever. Feed it first: a hungry house gains nothing.</p></>,
  },
  {
    id: 'where', title: 'Where you stand', manual: false, target: n => (n.narrow ? [T('when')] : [T('standing-open')]), done: n => n.panel === 'match',
    body: () => <p>Your place in the match is always here, with the time there is left. Open it.</p>,
  },
  {
    id: 'decides', title: 'What would decide it', manual: true, target: () => [T('ranking'), T('match')],
    body: () => <p>All four houses, in order. Only the bare worth of the land counts, not what is built on it. What everybody has done in front of the valley is told below.</p>,
  },
  {
    id: 'bargains', title: 'Bargains', manual: false, target: () => [T('tab-bargains'), T('match-open')], done: n => n.panel === 'match' && n.tab === 'bargains',
    body: () => <p>There is no favour to be earned here. What you want of another house you offer it something for. Open the bargains.</p>,
  },
  {
    id: 'price', title: 'What they would say', manual: true, target: () => [T('match')],
    body: () => <p>Make a house an offer and you see how it reckons it, line by line, before you put it to them. A truce can be asked for too, but nobody may ride against you before Lady Day {yearOf(MATCH_WAR_FROM)}, truce or none: it is the years after that which are worth having.</p>,
  },
  {
    id: 'valley', title: 'Land for the taking', manual: false, target: () => [T('valley-open')], done: n => n.panel === 'valley',
    body: () => <p>The other half of the match is here. Open the valley.</p>,
  },
  {
    id: 'land', title: 'The ways to gain it', manual: true, target: () => [T('land-near'), T('valley')],
    body: () => <><p>Waste can be walled in, for stone and a fee. A freeholder sells when it suits him. What a rival holds can be had by a bargain, in Percy’s court, or by the sword.</p><p>It must lie beside what you hold already. That is all there is to it.</p></>,
  },
];

interface Rect { top: number; left: number; width: number; height: number }
const near = (a: Rect | null, b: Rect | null) => a === b || (!!a && !!b && Math.abs(a.top - b.top) < 0.5 && Math.abs(a.left - b.left) < 0.5 && Math.abs(a.width - b.width) < 0.5 && Math.abs(a.height - b.height) < 0.5);
const boxOf = (e: Element): Rect => { const r = e.getBoundingClientRect(); return { top: r.top, left: r.left, width: r.width, height: r.height }; };
const tabNow = () => document.querySelector('[data-testid="match"] [data-testid="tab-bargains"][aria-pressed="true"]') ? 'bargains' : 'standing';

export function MatchTour({ state, panel, narrow, hidden, hold, told, settled }: {
  state: GameState;
  panel: string | null;
  narrow: boolean;
  /** Something else has the screen, or the clock is stopped. */
  hidden: boolean;
  /** The clock waits while this is true. */
  hold: (on: boolean) => void;
  /** It has been offered already. */
  told: boolean;
  settled: () => void;
}) {
  const [index, setIndex] = useState<number | null>(null);
  const [offer, setOffer] = useState(false);
  const [tab, setTab] = useState<string | null>(null);
  const [rect, setRect] = useState<Rect | null>(null);
  const [panelAt, setPanelAt] = useState<Rect | null>(null);
  const [ringed, setRinged] = useState<string | null>(null);
  const [tall, setTall] = useState(220);
  const card = useRef<HTMLDivElement>(null);
  const now: Now = { state, panel, tab, narrow };
  const latest = useRef(now);
  latest.current = now;
  const step = index === null ? null : MATCH_STEPS[index];

  const to = useCallback((i: number) => {
    const n = { ...latest.current, tab: tabNow() };
    while (i < MATCH_STEPS.length - 1 && MATCH_STEPS[i].done?.(n)) i++;
    setTab(n.tab);
    setIndex(i);
  }, []);
  const end = useCallback(() => { settled(); setOffer(false); setIndex(null); }, [settled]);
  const begin = useCallback(() => { setOffer(false); to(0); }, [to]);

  // Offered when nothing is going on, and it has stayed so for a little.
  const quiet = !told && index === null && !hidden && panel === null && !state.rivals!.over;
  useEffect(() => {
    if (!quiet) { setOffer(false); return; }
    const t = window.setTimeout(() => setOffer(true), 1500);
    return () => window.clearTimeout(t);
  }, [quiet]);

  const still = !!step && !hidden;
  useEffect(() => { hold(still); return () => hold(false); }, [still, hold]);

  // The target may move (a panel slides, a list grows, the panel is put away), so it is measured on every frame.
  useLayoutEffect(() => {
    if (!step || hidden) return;
    let raf = 0;
    let shown: string | null = null;
    const game = document.querySelector<HTMLElement>('.bb-game');
    const look = () => {
      raf = requestAnimationFrame(look);
      setTab(tabNow());
      const at = step.target(latest.current).find(t => document.querySelector(t)) ?? null;
      const el = at ? document.querySelector<HTMLElement>(at) : null;
      const box = el?.closest<HTMLElement>('.bb-build') ?? null;
      setRinged(at);
      if (el && shown !== at) { shown = at; if (box && box !== el) { if (el.getBoundingClientRect().top < box.getBoundingClientRect().top + 50 || el.getBoundingClientRect().bottom > box.getBoundingClientRect().bottom - 6) box.scrollTop += el.getBoundingClientRect().top - box.getBoundingClientRect().top - 60; } else if (!box) el.scrollIntoView({ block: 'nearest', inline: 'center' }); }
      let r = el && boxOf(el);
      if (r && box && box !== el) { const p = boxOf(box); const top = Math.max(r.top, p.top + 2); r = { ...r, top, height: Math.max(0, Math.min(r.top + r.height, p.top + p.height - 2) - top) }; }
      setRect(old => (near(old, r) ? old : r));
      const p = box && boxOf(box);
      setPanelAt(old => (near(old, p) ? old : p));
      if (card.current) { const h = card.current.offsetHeight; setTall(h); game?.style.setProperty('--levy-tall', `${h}px`); }
    };
    look();
    return () => { cancelAnimationFrame(raf); game?.style.removeProperty('--levy-tall'); };
  }, [step, hidden]);

  const finished = !!step?.done?.(now);
  useEffect(() => {
    if (!finished || index === null) return;
    const t = window.setTimeout(() => to(index + 1), 350);
    return () => window.clearTimeout(t);
  }, [finished, index, to]);

  if (offer && quiet) {
    const map = document.querySelector('.bb-map');
    return map && createPortal(
      <section className="bb-levy-offer bb-panel" aria-label="The first match explained" data-testid="match-offer">
        <div role="status"><h2>Your first match?</h2><p>See what it is for, and the ways to win it. It takes a minute, and time stands still meanwhile.</p></div>
        <div className="bb-levy-acts">
          <Button tone="primary" onClick={begin} data-testid="match-offer-yes">Show me</Button>
          <Button tone="quiet" onClick={end} data-testid="match-offer-no">Not now</Button>
        </div>
      </section>, map);
  }
  if (!step || hidden || index === null) return null;
  const last = index === MATCH_STEPS.length - 1;
  const edge = insets();
  const vw = window.innerWidth - edge.right;
  const vh = window.innerHeight - edge.bottom;
  const beside = panelAt ? vw - panelAt.left - panelAt.width - 22 : 0;
  const width = Math.min(352, beside >= 250 ? beside : vw - edge.left - 16);
  const place = (): CSSProperties => {
    if (!ringed || !rect) return { left: (vw + edge.left - width) / 2, top: Math.max(edge.top + 8, (vh - tall) / 2) };
    const level = Math.max(edge.top + 8, Math.min(vh - tall - 8, rect.top));
    // Beside the panel, never over it, where there is room; above it on a phone, where the panel makes way (styles.css).
    if (panelAt && beside >= width) return { left: panelAt.left + panelAt.width + 14, top: level };
    const left = Math.max(edge.left + 8, Math.min(vw - width - 8, rect.left + rect.width / 2 - width / 2));
    if (panelAt) return { left, top: edge.top + 8 };
    if (rect.left + rect.width + 14 + width < vw && rect.width < 120 && vw > 900) return { left: rect.left + rect.width + 14, top: level };
    if (rect.left - 14 - width > edge.left && rect.width > 120 && vw > 900) return { left: rect.left - 14 - width, top: level };
    if (rect.top - 14 - tall > edge.top + 8) return { left, top: rect.top - 14 - tall };
    return { left, top: Math.min(vh - tall - 8, rect.top + rect.height + 14) };
  };
  return (
    <>
      {!step.target(now).length && <div aria-hidden="true" className="bb-levy-scrim" />}
      {rect && rect.height > 0 && <div aria-hidden="true" data-tour-ring className="bb-levy-ring" style={{ top: rect.top - 5, left: rect.left - 5, width: rect.width + 10, height: rect.height + 10 }} />}
      <div ref={card} role="dialog" aria-label={step.title} className="bb-panel bb-tour bb-levy" data-tour-step={step.id} data-tour-target={ringed ?? undefined} data-tour-manual={step.manual ? '' : undefined} style={{ width, ...place() }}>
        <h2>{step.title}</h2>
        {step.body(now)}
        <div className="bb-levy-acts">
          {step.manual && <Button tone="primary" data-testid="tour-next" onClick={() => (last ? end() : to(index + 1))}>{last ? 'Done' : 'Next'}</Button>}
          {!last && <Button tone="quiet" data-testid="tour-skip" onClick={end}>Leave it</Button>}
          <span className="bb-soft">{index + 1} of {MATCH_STEPS.length}</span>
        </div>
      </div>
    </>
  );
}
