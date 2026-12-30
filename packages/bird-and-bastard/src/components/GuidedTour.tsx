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
import { STEPS, markDone, type TourScreen } from './toursteps';
import type { GameState } from '../sim/types';

interface Rect { top: number; left: number; width: number; height: number }

export function GuidedTour({ screen, index, setIndex, hidden, narrow = false }: { screen: TourScreen; index: number | null; setIndex: (i: number | null) => void; hidden?: boolean; narrow?: boolean }) {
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
  // button, and its words are said.
  const [heard, setHeard] = useState({ text: '', n: 0 });
  useEffect(() => {
    if (!step || hidden) return;
    const t = window.setTimeout(() => {
      const c = card.current;
      if (!c) return;
      if (step.manual) { c.focus({ preventScroll: true }); return; }
      // Whatever has it was the last step's, and is done with.
      [step.target ?? []].flat().map(q => document.querySelector<HTMLElement>(q)).find(Boolean)?.focus({ preventScroll: true });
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
