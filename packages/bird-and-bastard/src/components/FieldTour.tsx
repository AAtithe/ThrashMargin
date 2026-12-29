/**
 * The first field teaches: a short guided run on the live battle, offered once on a device when a field opens and time has not
 * begun to run. It is at Millom for whoever plays the story, and at Bosworth for whoever begins there.
 *
 * The conventions are GuidedTour's (CLAUDE.md): data-tour-step, data-tour-target (the element really ringed), data-tour-manual
 * on a step that is read; steps in order; each done by doing it, against what was true when it began. No order is given here.
 * The clock is held but for the step in which it is to be run and stopped.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Button } from '../lib/Kit';
import { getStoredUser } from '../lib/portalAuth';
import { FIELDS } from '../sim/fields';
import type { Company, Field } from '../sim/types';
import { mineOf, standing } from './fieldwords';

export const FIELD_TOUR_KEY = 'bird_field_tour';
const me = () => getStoredUser()?.userId ?? '';
function offered(): boolean {
  try { return JSON.parse(localStorage.getItem(FIELD_TOUR_KEY) || '[]').includes(me()); } catch { return false; }
}
function settled(): void {
  try { const l = JSON.parse(localStorage.getItem(FIELD_TOUR_KEY) || '[]'); localStorage.setItem(FIELD_TOUR_KEY, JSON.stringify([...(Array.isArray(l) ? l : []).filter((x: unknown) => x !== me()), me()].slice(-20))); } catch { /* private mode: it is offered again */ }
}

/** Whoever is to hold, and the bowmen, if there are any. */
const footOf = (f: Field): Company => { const l = mineOf(f).filter(standing); return l.filter(c => c.arm === 'bill' || c.arm === 'arms').sort((a, b) => b.men - a.men || a.id - b.id)[0] ?? l[0]; };
const bowsOf = (f: Field): Company | undefined => mineOf(f).filter(standing).find(c => c.arm === 'bow' && c.id !== footOf(f).id);
const AHEAD = [[1, 0], [0, 1], [-1, 0], [0, -1]];
/** Where the lesson sends them: the top of the hill where there is one, and otherwise a little way forward; the bowmen a little beyond. */
export function spotFor(f: Field, bows: boolean): { x: number; y: number } {
  const c = footOf(f);
  const [dx, dy] = AHEAD[(c.face >> 2) & 3];
  const hill = f.id === 'millom' ? FIELDS.millom.posts.hill : null;
  const [x, y] = hill ?? [c.x + dx * 500, c.y + dy * 500];
  return bows ? { x: x + dx * 160, y: y + dy * 160 } : { x, y };
}

interface Now { f: Field; chosen: readonly number[]; run: boolean }
interface Step { id: string; title: string; body: (n: Now) => ReactNode; target: (n: Now) => string | null; manual?: true; done?: (n: Now, a: Now) => boolean; moot?: (n: Now) => boolean; spot?: (n: Now) => { x: number; y: number } | null }
const card = (c: Company) => `[data-company="${c.id}"]`;
const SPOT = '[data-testid="field-spot"]';
const only = (n: Now, c: Company) => n.chosen.length === 1 && n.chosen[0] === c.id;
/** Sent to the place that was marked, or as near as makes no matter: anywhere else is an order, and not this lesson. */
const NEAR = 400;
const sentTo = (n: Now, id: number, at: { x: number; y: number }) => { const o = n.f.companies.find(c => c.id === id)?.order; return o?.do === 'go' && Math.hypot(o.x - at.x, o.y - at.y) <= NEAR; };
const orderOf = (n: Now, id: number) => JSON.stringify(n.f.companies.find(c => c.id === id)?.order);

export const FIELD_STEPS: Step[] = [
  {
    id: 'yours', title: 'These are yours', manual: true, target: () => '[data-testid="field-strip"]',
    body: () => <p>A card for each company: how many are standing, and in what heart. Running and fighting cost them wind as well. When heart goes, they do. Time stands still until you let it run.</p>,
  },
  {
    id: 'choose', title: 'Choose a company', moot: n => only(n, footOf(n.f)), target: n => card(footOf(n.f)), done: n => only(n, footOf(n.f)),
    body: n => <p>Tap {footOf(n.f).name}, on the card or on the field.</p>,
  },
  {
    id: 'send', title: 'Send them', target: () => SPOT, spot: n => spotFor(n.f, false),
    done: (n, a) => orderOf(n, footOf(a.f).id) !== orderOf(a, footOf(a.f).id) && sentTo(n, footOf(a.f).id, spotFor(a.f, false)),
    body: n => <p>{n.f.id === 'millom' ? 'Now tap the top of the hill. Whoever stands on it strikes harder than whoever climbs it.' : 'Now tap the ground at the mark, a little way ahead.'} At the mark, that is: anywhere else and they go there, and this waits.{window.matchMedia('(pointer: fine)').matches && ' On a keyboard the mark is there already, and Enter sends them.'}</p>,
  },
  {
    id: 'bows', title: 'And the bowmen', moot: n => !bowsOf(n.f), spot: n => (only(n, bowsOf(n.f)!) ? spotFor(n.f, true) : null),
    target: n => (only(n, bowsOf(n.f)!) ? SPOT : card(bowsOf(n.f)!)),
    done: (n, a) => { const b = bowsOf(a.f); return !!b && orderOf(n, b.id) !== orderOf(a, b.id) && sentTo(n, b.id, spotFor(a.f, true)); },
    body: n => <p>{only(n, bowsOf(n.f)!) ? 'Tap the ground just in front of the others. They shoot of themselves at whoever comes near.' : `Choose ${bowsOf(n.f)!.name}.`} Send them back behind the rest before anybody closes with them.</p>,
  },
  {
    id: 'run', title: 'Let time run, and stop it', target: n => (n.run ? '[data-testid="field-stop"]' : '[data-testid="field-normal"]'), done: (n, a) => !n.run && n.f.tick > a.f.tick,
    body: n => (n.run ? <p>They are on their way. Stop whenever you want to think. Do it now.</p> : <p>Press Normal, and they will go where they were sent.</p>),
  },
  {
    id: 'know', title: 'Three things to know', manual: true, target: () => (document.querySelector('[data-testid="field-orders"]') ? '[data-testid="field-orders"]' : '[data-testid="field-strip"]'),
    body: () => (
      <ul className="bb-lines">
        <li>Whoever has had no order stands where he is. Orders can be given while time is stopped.</li>
        <li>A company struck from the side or behind breaks long before one struck in front.</li>
        <li>You can hand the rest over to your captain at any time.</li>
      </ul>
    ),
  },
];

export interface FieldTourView { held: boolean; spot: { x: number; y: number } | null; look: string | null; /** Something of it is over the field. */ card: boolean }
export function FieldTour({ hidden, change, ...now }: Now & { hidden: boolean; /** What the screen is to do for the lesson: hold the clock, and mark a place. */ change: (v: FieldTourView) => void }) {
  const [index, setIndex] = useState<number | null>(null);
  const [offer, setOffer] = useState(() => !offered() && now.f.tick === 0);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const latest = useRef(now);
  latest.current = now;
  const start = useRef<{ index: number | null; at: Now }>({ index: null, at: now });
  if (start.current.index !== index) start.current = { index, at: now };
  const step = index === null ? null : FIELD_STEPS[index];
  const to = useCallback((i: number) => { while (i < FIELD_STEPS.length - 1 && FIELD_STEPS[i].moot?.(latest.current)) i++; setIndex(i); }, []);
  const end = useCallback(() => { settled(); setOffer(false); setIndex(null); }, []);

  // Somebody who has begun without it has no need of it.
  useEffect(() => { if (offer && now.f.tick > 0) setOffer(false); }, [offer, now.f.tick]);
  const spot = (step && !hidden && step.spot?.(now)) || null;
  const held = !!step && step.id !== 'run';
  const card = !hidden && (!!step || offer);
  const key = `${held}/${spot?.x}/${spot?.y}/${index}/${card}`;
  useLayoutEffect(() => { change({ held, spot, look: spot ? key : null, card }); }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const finished = !!step?.done?.(now, start.current.at);
  useEffect(() => {
    if (!finished || index === null) return;
    const t = window.setTimeout(() => to(index + 1), 450);
    return () => window.clearTimeout(t);
  }, [finished, index, to]);

  const target = step && !hidden ? step.target(now) : null;
  useEffect(() => {
    if (!target) { setRect(null); return; }
    let raf = 0;
    const look = () => {
      raf = requestAnimationFrame(look);
      const el = document.querySelector<HTMLElement>(target);
      let r = el?.getBoundingClientRect() ?? null;
      // The card of a company stands in a strip that may be longer than the screen.
      const strip = el?.dataset.company ? el.closest('.bb-field-strip')?.getBoundingClientRect() : null;
      if (el && r && strip && (r.left < strip.left - 1 || r.right > strip.right + 1) && r.width <= strip.width) { el.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'instant' }); r = el.getBoundingClientRect(); }
      setRect(old => (old && r && Math.abs(old.top - r.top) < 0.5 && Math.abs(old.left - r.left) < 0.5 && Math.abs(old.width - r.width) < 0.5 && Math.abs(old.height - r.height) < 0.5 ? old : r));
    };
    look();
    return () => cancelAnimationFrame(raf);
  }, [target]);

  if (hidden) return null;
  if (offer && index === null) return (
    <section className="bb-field-offer bb-panel" aria-label="A lesson in commanding a field" data-testid="field-offer">
      <div role="status"><h2>Your first field</h2><p>Shall I show you how orders are given? It takes a minute, on this field, with nothing lost by it.</p></div>
      <div className="bb-levy-acts"><Button tone="primary" onClick={() => { setOffer(false); to(0); }} data-testid="field-offer-yes">Show me</Button><Button tone="quiet" onClick={end} data-testid="field-offer-no">I will manage</Button></div>
    </section>
  );
  if (!step || index === null) return null;
  const last = index === FIELD_STEPS.length - 1;
  return (
    <>
      {rect && rect.width > 0 && <div aria-hidden="true" data-tour-ring className="bb-levy-ring" style={{ top: rect.top - 5, left: rect.left - 5, width: rect.width + 10, height: rect.height + 10 }} />}
      <div role="dialog" aria-label={step.title} className="bb-panel bb-tour bb-field-lesson" data-tour-step={step.id} data-tour-target={target ?? undefined} data-tour-manual={step.manual ? '' : undefined}>
        <h2>{step.title}</h2>
        <div aria-live="polite">{step.body(now)}</div>
        <div className="bb-levy-acts">
          {step.manual && <Button tone="primary" data-testid="tour-next" onClick={() => (last ? end() : to(index + 1))}>{last ? 'Begin' : 'Next'}</Button>}
          {!last && <Button tone="quiet" data-testid="tour-skip" onClick={end}>Leave the lesson</Button>}
          <span className="bb-soft">{index + 1} of {FIELD_STEPS.length}</span>
        </div>
      </div>
    </>
  );
}
