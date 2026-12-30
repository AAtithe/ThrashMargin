/**
 * A battle on the screen (dalegarth-design.md, D9): the brief, the field itself with its orders, and the reckoning. The rules
 * are sim/battle.ts's: nothing here decides anything, and what an order may be is asked of them. It has the whole window for
 * as long as there is a field (front.ts), and the dale is not drawn meanwhile.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { FieldTour, type FieldTourView } from './FieldTour';
import FieldMap, { everybody, type FieldMapHandle } from './FieldMap';
import { NewsBar, NewsList, Pointers } from './FieldNews';
import { useDialog } from './dialog';
import { NARROW, useNarrow } from '../hooks/useNarrow';
import { ableTo, abreast, near, nearestFoe } from './fieldorders';
import { FieldArmIcon, armMen, doing, foeOf, mineOf, spoken, standing } from './fieldwords';
import { FieldChart, FieldRadar } from './FieldChart';
import { SIDE_INK } from './fieldplain';
import { many, said as listed } from './menpicker';
import { upper } from './warwords';
import { Button, LiveRegion } from '../lib/Kit';
import { usePace } from '../lib/motion';
import { briefOf, captainWill, clockOf, heartOf, heeds, holding, inReach, outcome, watchWill, whyNot } from '../sim/battle';
import { lostMost } from '../sim/bosworth';
import { FIELDS } from '../sim/fields';
import { dead } from '../sim/host';
import { manorsOf } from '../sim/land';
import { processAction, refusal } from '../sim/orders';
import { TICKS_PER_SECOND } from '../sim/rules';
import { SaveTrouble } from './SaveTrouble';
import type { Company, CompanyOrder, Field, FieldSide, GameAction, GameState } from '../sim/types';

const FAST = 3;
const paragraphs = (text: string) => text.split(/\n\s*\n/).filter(Boolean).map((p, i) => <p key={i}>{p}</p>);
type Sheet = 'brief' | 'news' | 'cause' | 'counsel' | 'hand' | 'home' | null;

export default function FieldScreen({ state, dispatch, leave, saveError, tools }: { state: GameState; dispatch: (a: GameAction) => void; leave: () => void; saveError: string | null; tools?: ReactNode }) {
  const f = state.field!;
  const narrow = useNarrow();
  const plan = FIELDS[f.id];
  const [chosen, setChosen] = useState<number[]>([]);
  const [several, setSeveral] = useState(false);
  const [aim, setAim] = useState<'at' | 'charge' | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const [run, setRun] = useState(false);
  const [fast, setFast] = useState(false);
  const [sheet, setSheet] = useState<Sheet>(f.tick === 0 ? 'brief' : null);
  const [told, setTold] = useState({ text: '', n: 0 });
  const [more, setMore] = useState(false);
  const map = useRef<FieldMapHandle>(null);
  const root = useRef<HTMLDivElement>(null);
  /** Everybody is what was last shown: on a wide screen it is what is shown first. */
  const wide = useRef(!narrow);
  const still = usePace() === 'off';
  const latest = useRef(state);
  latest.current = state;
  const won = f.won !== null;
  /** What the guided run has asked for: the clock held, and a place marked. */
  const [lesson, setLesson] = useState<FieldTourView>({ held: false, spot: null, look: null, card: false });
  const going = run && !sheet && !won && !lesson.held;

  // The clock: as the dale's (GameScreen.tsx), in whole ticks as real time passes, and the rest only for drawing.
  const beat = useRef({ x: 0, ahead: 0, tick: f.tick });
  beat.current.x = going ? (fast ? FAST : 1) : 0;
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const b = beat.current;
      const at = latest.current.field?.tick ?? 0;
      const dt = Math.min(0.25, (now - last) / 1000);
      last = now;
      if (b.tick < at || b.tick - at > 30) b.tick = at;
      if (!b.x) return;
      b.ahead += dt * TICKS_PER_SECOND * b.x;
      const n = Math.floor(b.ahead);
      if (n > 0) { b.ahead -= n; b.tick += n; dispatch({ type: 'FIGHT', ticks: n }); }
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [dispatch]);
  const clock = useCallback(() => (beat.current.x ? beat.current.tick + beat.current.ahead : latest.current.field?.tick ?? 0), []);
  // Nobody is looking: it stops.
  useEffect(() => {
    const hide = () => { if (document.visibilityState === 'hidden') setRun(false); };
    document.addEventListener('visibilitychange', hide);
    return () => document.removeEventListener('visibilitychange', hide);
  }, []);

  // The king's ride is over in a minute, and is what everybody has been waiting for: a clock run fast comes back to Normal for it.
  const rides = !!f.marks.charge;
  const rode = useRef(rides);
  useEffect(() => { if (rides && !rode.current) { rode.current = true; setFast(false); } }, [rides]);

  const tell = useCallback((text: string) => setTold(p => ({ text, n: p.n + 1 })), []);
  useEffect(() => {
    if (!told.text) return;
    const t = window.setTimeout(() => setTold(p => ({ ...p, text: '' })), 4500);
    return () => window.clearTimeout(t);
  }, [told]);

  const news = f.said[f.said.length - 1];
  const mine = mineOf(f);
  const able = ableTo(f, chosen);
  // Whoever has broken or fallen is not chosen any longer.
  const gone = chosen.filter(id => !mine.some(c => c.id === id && standing(c))).length;
  useEffect(() => { if (gone) setChosen(p => p.filter(id => mineOf(latest.current.field!).some(c => c.id === id && standing(c)))); }, [gone]);

  /** Orders to several companies. Each that is refused is passed over; when all are, the reason is said. */
  const give = (orders: [number, CompanyOrder][], what: string) => {
    let no: string | null = null;
    const told: number[] = [];
    const not: number[] = [];
    for (const [id, order] of orders) {
      const a: GameAction = { type: 'FIELD', order: { do: 'company', id, order } };
      const why = refusal(latest.current, a);
      if (why) { no ??= why; not.push(id); continue; }
      dispatch(a);
      told.push(id);
    }
    setAim(null);
    const named = (ids: number[]) => (ids.length > 2 ? `${ids.length} companies` : listed(ids.map(id => mine.find(c => c.id === id)!.name)));
    if (told.length) tell(`${named(told)}: ${what}${going ? '' : '. They start when time runs'}.${not.length ? ` Not ${named(not)}: ${no}` : ''}`); else if (no) tell(no);
  };
  const none = () => { if (f.handed) tell(f.marks.left ? 'They are going home.' : 'Your captain has the field.'); else tell(chosen.length ? 'They are running, and hear nothing.' : 'Choose a company of yours first.'); };
  const each = (order: CompanyOrder, what: string) => { if (!able.length) none(); else give(able.map(c => [c.id, order]), what); };
  const against = (kind: 'at' | 'charge', foe: Company) => { if (!able.length) none(); else give(able.map(c => [c.id, { do: kind, foe: foe.id }]), kind === 'charge' ? `charge ${foe.name}` : `at ${foe.name}`); };
  /** Against whoever is chosen next; pressed again, against whoever is nearest to each. */
  const press = (kind: 'at' | 'charge') => {
    if (!able.length) { none(); return; }
    if (aim !== kind) { setAim(kind); return; }
    const pairs = able.flatMap(c => { const e = nearestFoe(f, c); return e ? [[c.id, { do: kind, foe: e.id }] as [number, CompanyOrder]] : []; });
    if (pairs.length) give(pairs, kind === 'charge' ? 'charge the nearest' : 'at the nearest'); else { setAim(null); tell(f.parties[0].side === -1 ? 'You have not said whose you are.' : 'There is no enemy to go at.'); }
  };
  const held = able.length > 0 && able.every(c => c.order.do === 'reserve');
  const reserve = () => {
    if (!held) { each({ do: 'reserve' }, 'held in reserve'); return; }
    give(able.map(c => { const e = nearestFoe(f, c); return [c.id, e ? { do: 'at', foe: e.id } : { do: 'hold' }] as [number, CompanyOrder]; }), 'sent in');
  };
  /** Bowmen among the chosen, and whether all of them are holding their fire. */
  const bows = able.filter(c => holding(c) !== null);
  const quiet = bows.length > 0 && bows.every(c => holding(c));
  const fire = () => {
    if (!able.length) { none(); return; }
    let no: string | null = able.map(c => refusal(latest.current, { type: 'FIELD', order: { do: 'fire', id: c.id, hold: true } })).find(Boolean) ?? null;
    const done = bows.filter(c => { const a: GameAction = { type: 'FIELD', order: { do: 'fire', id: c.id, hold: !quiet } }; if (holding(c) !== quiet) return false; no = refusal(latest.current, a); if (no) return false; dispatch(a); return true; });
    if (done.length) tell(`${done.length > 2 ? `${done.length} companies` : listed(done.map(c => c.name))}: ${quiet ? 'shoot as they see fit' : 'hold their fire until they are told to loose'}.`); else if (no) tell(no);
  };
  const choose = (id: number, more: boolean) => {
    setAim(null);
    setChosen(p => (more ? (p.includes(id) ? p.filter(x => x !== id) : [...p, id]) : p.length === 1 && p[0] === id ? [] : [id]));
  };
  const all = () => setChosen(p => (p.length === mine.filter(standing).length ? [] : mine.filter(standing).map(c => c.id)));
  const onTap = (at: { x: number; y: number }, hit: Company | null, more: boolean) => {
    if (f.handed || won) return;
    if (hit?.party === 0) { choose(hit.id, more || several); return; }
    if (!chosen.length) { tell(hit ? `${hit.name}: ${f.parties[hit.party].name}. Choose a company of yours to send.` : 'Choose a company of yours first.'); return; }
    // Whether they are anybody's enemy is for the rules to say.
    if (hit) { against(aim ?? 'at', hit); return; }
    if (!able.length) { none(); return; }
    give(abreast(f, able, at, aim === 'charge'), aim === 'charge' ? 'on the way, at a run' : 'on the way');
  };
  /** Shown before it is given: where they would go, or at whom. */
  const lead = (at: { x: number; y: number }, hit: Company | null) => {
    if (!able.length || f.handed || won || hit?.party === 0) return undefined;
    const hot = aim === 'charge';
    if (hit) return foeOf(f, hit) ? able.map(c => ({ id: c.id, x: hit.x, y: hit.y, foe: hit.id, hot })) : undefined;
    return abreast(f, able, at, hot).flatMap(([id, o]) => (o.do === 'go' ? [{ id, x: o.x, y: o.y, hot }] : []));
  };
  const reach = useMemo(() => [...new Set(able.flatMap(c => inReach(f, c)))], [f.tick, able.map(c => c.id).join()]); // eslint-disable-line react-hooks/exhaustive-deps

  // The next of the enemy, nearest first, for whoever plays by the keyboard.
  const turn = useRef(0);
  const nextFoe = () => {
    const from = able[0] ?? mine.find(standing);
    const foes = f.companies.filter(c => standing(c) && foeOf(f, c)).sort((a, b) => (from ? near(a, from) - near(b, from) : 0) || a.id - b.id);
    if (!foes.length) { tell('There is no enemy in sight.'); return; }
    const e = foes[turn.current++ % foes.length];
    map.current?.mark(e);
    tell(`${spoken(f, e)} ${able.length ? `Enter ${aim === 'charge' ? 'charges them' : 'goes at them'} with ${able.length === 1 ? able[0].name : `your ${able.length} companies`}.` : 'Choose a company of yours, and then Enter.'}`);
  };

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || sheet || won) return;
      if ((e.target as HTMLElement).closest('input, select, textarea')) return;
      const k = e.key.toLowerCase();
      if (k === ' ' || k === 'p') { if (k === ' ' && (e.target as HTMLElement).closest('button, a, summary')) return; e.preventDefault(); go(!run); return; }
      if (k === 'f') { go(true, !(run && fast)); return; }
      if (f.handed) return;
      if (/^Digit[0-9]$/.test(e.code)) { const c = mine[(Number(e.code[5]) + 9) % 10]; if (c && standing(c)) { choose(c.id, e.shiftKey || several); map.current?.focus(); } return; }
      const act: Record<string, () => void> = { a: all, h: () => each({ do: 'hold' }, 'hold'), l: () => press('at'), c: () => press('charge'), b: () => each({ do: 'back' }, 'fall back'), r: reserve, k: fire, e: nextFoe, escape: () => { if (aim) setAim(null); else setChosen([]); } };
      if (act[k]) { act[k](); e.preventDefault(); }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });

  // How tall the foot is, for whatever stands on it (styles.css).
  useEffect(() => {
    const el = root.current?.querySelector<HTMLElement>('.bb-field-foot');
    if (!el) return;
    const watch = new ResizeObserver(() => root.current?.style.setProperty('--foot', `${el.offsetHeight}px`));
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  /** Run or stop the clock. While the lesson holds it, it says so and waits. */
  const go = (on: boolean, quick = fast) => { if (on && lesson.held) { tell('The clock waits for the lesson.'); return; } setRun(on); setFast(quick); };
  useEffect(() => { if (lesson.held) setRun(false); }, [lesson.held]);
  useEffect(() => { if (lesson.look && lesson.spot) map.current?.look(lesson.spot.x, lesson.spot.y); }, [lesson.look]); // eslint-disable-line react-hooks/exhaustive-deps
  /** What of the ground lies under other things, for the picture and the view. */
  const covered = useCallback(() => {
    const size = (q: string, k: 'offsetHeight' | 'offsetWidth') => root.current?.querySelector<HTMLElement>(q)?.[k] ?? 0;
    const small = window.matchMedia(NARROW).matches;
    const side = window.matchMedia('(max-height: 480px) and (orientation: landscape)').matches;
    const card = '.bb-field-lesson, .bb-field-offer';
    return { top: small && !side ? size(card, 'offsetHeight') + 4 : 4, foot: size('.bb-field-foot', 'offsetHeight') + 4, left: side ? Math.max(size(card, 'offsetWidth'), size('.bb-field-side', 'offsetWidth')) + 14 : !small && size(card, 'offsetWidth') ? size(card, 'offsetWidth') + 14 : 0, right: side ? size('.bb-field-radar', 'offsetWidth') + 72 : small ? 0 : 62 };
  }, []);
  // A card that comes up over the field, before anything has moved on it, takes its room out of the view and lies over nobody.
  useEffect(() => {
    if (!lesson.card || latest.current.field?.tick) return;
    const raf = window.requestAnimationFrame(() => map.current?.fit(narrow ? mineOf(latest.current.field!).filter(standing) : everybody(latest.current.field!)));
    return () => window.cancelAnimationFrame(raf);
  }, [lesson.card]); // eslint-disable-line react-hooks/exhaustive-deps
  // When the button that had the keyboard is gone with what it did, the field has it, and not the top of the page.
  const had = useRef<Element | null>(null);
  useEffect(() => {
    const on = (e: FocusEvent) => { had.current = e.target as Element; };
    const lost = () => { if (had.current && document.activeElement === document.body && !(had.current as HTMLElement).isConnected && !document.querySelector('[aria-modal]')) { had.current = null; map.current?.focus(); } };
    document.addEventListener('focusin', on);
    const watch = new MutationObserver(lost);
    if (root.current) watch.observe(root.current, { childList: true, subtree: true });
    return () => { document.removeEventListener('focusin', on); watch.disconnect(); };
  }, []);
  // Whoever is chosen from the cards or by a key is brought into the clear, once, and nothing moves the view while an order is being given.
  const one = able.length === 1 ? able[0] : null;
  useEffect(() => {
    // The lesson looks where it speaks of.
    if (!one || lesson.held) return;
    const raf = window.requestAnimationFrame(() => {
      const w = map.current?.where(one.x, one.y);
      if (w && (w.at[0] < w.clear[0] + 20 || w.at[0] > w.clear[2] - 20 || w.at[1] < w.clear[1] + 30 || w.at[1] > w.clear[3] - 20)) map.current?.bring(one.x, one.y);
    });
    return () => window.cancelAnimationFrame(raf);
  }, [one?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const hover = over === null ? null : f.companies.find(c => c.id === over && c.party !== 0) ?? null;
  const men = (test: (c: Company) => boolean) => f.companies.filter(c => standing(c) && c.state !== 'rout' && test(c)).reduce((n, c) => n + c.men, 0);
  const yours = men(c => c.party === 0);
  const bosworth = f.id === 'bosworth';
  const why = one && whyNot(f, one);
  /** One line, and the most pressing of what there is to say in it. */
  const line: ReactNode = told.text ? told.text
    : f.handed || won ? null
      : aim ? (aim === 'charge' ? 'Charge whom? Tap one of the enemy, or press again for the nearest. Tap ground, and they go there at a run.' : 'At whom? Tap one of the enemy, or press again for the nearest.')
        : hover ? <>{hover.name}, {f.parties[hover.party].name}. {armMen(hover.arm, hover.men)}, {heartOf(hover)}. {doing(f, hover).text}</>
          : !chosen.length ? (narrow ? 'Tap a company, on the field or below.' : 'Tap a company of yours.')
            : why ? why
              : narrow && one ? <span className="bb-field-one"><b>{one.men}</b> of {one.began}. Heart <i data-low={one.heart < 30 ? '' : undefined}><i style={{ width: `${one.heart}%` }} /></i> Wind <i data-wind="" data-low={one.wind < 20 ? '' : undefined}><i style={{ width: `${one.wind}%` }} /></i> {doing(f, one).text}</span>
                : 'Now tap where to go, or one of the enemy.';
  const wholes = (
    <>
      <Button size="small" onClick={() => { all(); setMore(false); }} data-testid="field-all" title="A">All</Button>
      <Button size="small" aria-pressed={several} onClick={() => { setSeveral(x => !x); setMore(false); }} data-testid="field-several" title="Choose more than one. On a keyboard, hold Shift">Several</Button>
    </>
  );
  const hand = <Button size="small" onClick={() => { setSheet('hand'); setMore(false); }} disabled={won} data-testid="field-hand" title="Leave the rest of it to your captain">Hand over</Button>;

  return (
    <div ref={root} className="bb-game bb-field" data-testid="field" data-aiming={aim ? '' : undefined} data-running={going ? '' : undefined}>
      <header className="bb-bar bb-oak">
        <Button size="small" className="bb-back" onClick={leave} aria-label="Your dales"><svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M9.5 2.5 4 8l5.5 5.5M4.5 8H14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg></Button>
        <h1>{plan.title}</h1>
        <div className="bb-when" data-testid="field-clock"><span className="kit-sr-only">Fought for </span>{clockOf(f)}</div>
        <p className="bb-field-count" data-testid="field-count"><b>{yours}</b> of {mine.reduce((n, c) => n + c.began, 0)}<span> of your men in the line</span></p>
        <div className="bb-tools">{tools}</div>
        <div className="bb-speed" role="group" aria-label="Time" data-testid="field-speed">
          {([['Stop', 'P', !run, 'M6 1h3.500v12H6zM12.500 1H16v12h-3.500z', () => go(false)], ['Normal', 'P', run && !fast, 'm7 1 9 6-9 6z', () => go(true, false)], ['Fast', 'F', run && fast, 'm3 1 8 6-8 6zM11 1l8 6-8 6z', () => go(true, true)]] as [string, string, boolean, string, () => void][]).map(([label, k, on, art, press]) => (
            <Button key={label} size="small" aria-label={label} aria-pressed={on} onClick={press} title={`${label} (${k})`} data-testid={`field-${label.toLowerCase()}`}><svg viewBox="0 0 22 14" width="20" height="13" aria-hidden="true" fill="currentColor"><path d={art} /></svg><span>{label}</span></Button>
          ))}
        </div>
      </header>
      {/* What happens is told over the field and not on it: there is always somebody under a message that is laid on the ground. */}
      <NewsBar f={f} map={map} open={() => setSheet('news')} />
      <div className="bb-field-ground">
        <FieldMap ref={map} field={f} shown={{ chosen, over, aiming: aim !== null, reach }} lead={lead} marker={lesson.spot} clock={clock} still={still} covered={covered} onTap={onTap} onHover={c => setOver(c?.id ?? null)} />
        <Pointers f={f} map={map} />
        <div className="bb-group bb-zoom bb-oak bb-field-zoom">
          {!narrow && <Button aria-label="Zoom in" onClick={() => map.current?.zoom(1.35)}>+</Button>}
          {!narrow && <Button aria-label="Zoom out" onClick={() => map.current?.zoom(1 / 1.35)}>−</Button>}
          <Button aria-label="Show everybody, or all of yours" title="Show everybody. Again, and it shows all of yours" data-testid="field-fit" onClick={() => { wide.current = !wide.current; map.current?.fit(wide.current ? everybody(f) : mine.filter(standing)); }}><svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M2 6V2h4M10 2h4v4M14 10v4h-4M6 14H2v-4" /></svg></Button>
        </div>
        <FieldRadar f={f} map={map} />
        {bosworth && !f.handed && !won && (
          <div className="bb-field-side bb-oak" data-testid="field-side">
            <Button size="small" onClick={() => setSheet('cause')} data-testid="field-cause">{causeWord(f)}</Button>
            <Button size="small" onClick={() => setSheet('counsel')} data-testid="field-counsel">Sir William</Button>
            {f.parties[0].side === -1 && <Button size="small" onClick={() => setSheet('home')} data-testid="field-home">Go home</Button>}
          </div>
        )}
        <div className="bb-field-foot">
          {f.handed ? <p className="bb-field-handed bb-oak">{f.marks.left ? 'Yours are going home.' : 'Your captain gives the orders now.'}{!won && <Button size="small" tone="primary" onClick={() => finish(latest.current, dispatch)} data-testid="field-finish">Go to the end</Button>}</p> : <>
            {line && <p className="bb-field-hint bb-oak" data-testid="field-hint" data-bad={!told.text && why ? '' : undefined} aria-hidden="true">{line}</p>}
            {(!narrow || able.length > 0) && (
              <div className="bb-field-orders bb-oak" role="group" aria-label="Orders to whoever is chosen" data-bows={bows.length ? '' : undefined} data-testid="field-orders">
                {!narrow && <>{wholes}<i aria-hidden="true" /></>}
                <Button size="small" disabled={!able.length} onClick={() => each({ do: 'hold' }, 'hold')} data-testid="field-hold" title="Stand where they are (H)">Hold</Button>
                <Button size="small" disabled={!able.length} aria-pressed={aim === 'at'} onClick={() => press('at')} data-testid="field-at" title="Archers shoot, and anybody else goes at them at a walk (L)">{able.some(c => c.arm === 'bow') ? 'Loose' : 'Go at'}</Button>
                {bows.length > 0 && <Button size="small" aria-pressed={quiet} onClick={fire} data-testid="field-fire" title={quiet ? 'They shoot at nobody. Press, and they shoot as they see fit again (K)' : 'Shoot at nobody until they are told to loose. Left to themselves they shoot at whoever is near, or coming at them (K)'}>Hold fire</Button>}
                <Button size="small" disabled={!able.length} aria-pressed={aim === 'charge'} onClick={() => press('charge')} data-testid="field-charge" title="At a run, at one of the enemy or to a place. It costs wind (C)">Charge</Button>
                <Button size="small" disabled={!able.length} onClick={() => each({ do: 'back' }, 'fall back')} data-testid="field-back" title="Back toward your own edge, facing them. Told again when they can go no farther, they leave the field (B)">{narrow ? 'Back' : 'Fall back'}</Button>
                <Button size="small" disabled={!able.length} onClick={reserve} data-testid="field-reserve" title={held ? 'Send them at the nearest of the enemy (R)' : 'Keep them out of it until you send them (R)'}>{held ? 'Commit' : 'Reserve'}</Button>
                {!narrow && <><i aria-hidden="true" />{hand}</>}
              </div>
            )}
          </>}
          <div className="bb-field-cards">
            <ul className="bb-field-strip" aria-label="Your companies" data-testid="field-strip">
              {mine.map((c, i) => <li key={c.id}><CompanyCard f={f} c={c} n={i + 1} line={narrow} on={chosen.includes(c.id)} press={also => { if (f.handed || won || !standing(c)) map.current?.look(c.x, c.y); else choose(c.id, several || also); }} /></li>)}
            </ul>
            {narrow && !f.handed && <Button size="small" className="bb-field-more" aria-label="More: choose all or several, or hand it over" aria-expanded={more} onClick={() => setMore(x => !x)} data-testid="field-more"><svg viewBox="0 0 18 4" width="18" height="4" aria-hidden="true" fill="currentColor"><circle cx="2" cy="2" r="2" /><circle cx="9" cy="2" r="2" /><circle cx="16" cy="2" r="2" /></svg></Button>}
          </div>
          {narrow && more && !f.handed && <div className="bb-field-menu bb-oak" role="group" aria-label="More">{wholes}{hand}</div>}
        </div>
        {saveError && <SaveTrouble bar said={saveError} id={state.id} leave={leave} />}
      </div>
      <LiveRegion message={told.text} nonce={told.n} politeness="assertive" />
      <LiveRegion message={news?.text ?? ''} nonce={f.said.length} politeness="polite" />
      <FieldTour f={f} chosen={chosen} run={run} hidden={!!sheet || won || f.handed} change={setLesson} />
      {sheet === 'brief' && <Brief state={state} close={() => setSheet(null)} again={f.tick > 0} />}
      {sheet === 'news' && <Ask close={() => setSheet(null)} title="What has happened" testid="field-news-sheet" foot={<Button tone="primary" onClick={() => setSheet(null)} data-testid="news-close">Back to the field</Button>}><NewsList f={f} /></Ask>}
      {sheet === 'hand' && <HandOver f={f} close={() => setSheet(null)} go={end => { dispatch({ type: 'HAND_OVER' }); setSheet(null); setChosen([]); if (end) finish(latest.current, dispatch); else setRun(true); }} />}
      {sheet === 'home' && <GoHome f={f} close={() => setSheet(null)} go={end => { const a: GameAction = { type: 'FIELD', order: { do: 'leave' } }; const no = refusal(latest.current, a); setSheet(null); if (no) { tell(no); return; } dispatch(a); setChosen([]); if (end) finish(latest.current, dispatch); else setRun(true); }} />}
      {sheet === 'cause' && <Cause state={state} close={() => setSheet(null)} declare={side => { dispatch({ type: 'FIELD', order: { do: 'cause', side } }); setSheet(null); }} />}
      {sheet === 'counsel' && <Counsel state={state} close={() => setSheet(null)} say={say => { dispatch({ type: 'FIELD', order: { do: 'counsel', say } }); setSheet(null); }} />}
      {won && <Reckoned state={state} go={() => dispatch({ type: 'LEAVE' })} />}
    </div>
  );
}

/** What is left of it, in one go. The rules stop of themselves when it is over. */
function finish(s: GameState, dispatch: (a: GameAction) => void): void {
  for (let t = s.field!.tick; t < 7800; t += 600) dispatch({ type: 'FIGHT', ticks: 600 });
}

const CompanyCard = ({ f, c, n, on, line, press }: { f: Field; c: Company; n: number; on: boolean; /** One line high, on a phone. */ line: boolean; press: (also: boolean) => void }) => {
  const d = doing(f, c);
  const heart = <span className="bb-company-bar" data-low={c.heart < 30 ? '' : undefined}><small>Heart</small><i><i style={{ transform: `scaleX(${c.heart / 100})` }} /></i></span>;
  return (
    <button type="button" className="bb-company" data-line={line ? '' : undefined} aria-pressed={on} data-out={standing(c) ? undefined : ''} data-bad={d.bad ? '' : undefined} data-company={c.id} aria-label={spoken(f, c)} title={line ? undefined : d.text} onClick={e => press(e.shiftKey || e.ctrlKey || e.metaKey)}>
      <span className="bb-company-top"><FieldArmIcon arm={c.arm} size={20} /><b>{c.name}</b>{line ? <em>{c.men}</em> : n < 11 && <kbd aria-hidden="true">{n % 10}</kbd>}</span>
      {line ? heart : <>
        <span className="bb-company-men"><b>{c.men}</b> of {c.began}{c.arm === 'bow' && standing(c) && <em>{c.shafts > 0 ? many(c.shafts, 'volley') : 'no arrows'}</em>}</span>
        {heart}
        <span className="bb-company-bar" data-wind="" data-low={c.wind < 20 ? '' : undefined}><small>Wind</small><i><i style={{ transform: `scaleX(${c.wind / 100})` }} /></i></span>
        <span className="bb-company-doing">{d.text}</span>
      </>}
    </button>
  );
};

// ---------------------------------------------------------------------------------------------
// Before it.

const LEANS: Record<string, string> = { '0': 'For Henry', '1': 'For King Richard', '-1': 'For neither yet' };
/** Escape puts away whatever may be put away without an answer. */
function useEscape(close: () => void): void {
  const now = useRef(close);
  now.current = close;
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); now.current(); } };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, []);
}
function Brief({ state, close, again }: { state: GameState; close: () => void; again: boolean }) {
  const f = state.field!;
  const p = FIELDS[f.id];
  const box = useDialog<HTMLElement>();
  useEscape(close);
  return (
    <div className="bb-over">
      <section ref={box} className="bb-paper bb-leaf bb-brief" role="dialog" aria-modal="true" aria-labelledby="brief-title" data-testid="field-brief">
        <h2 id="brief-title">{p.title}</h2>
        <p className="bb-leaf-when">{p.where}</p>
        <div className="bb-brief-two">
          <div className="bb-prose">{paragraphs(briefOf(f))}</div>
          <FieldChart f={f} />
        </div>
        <h3>Who is on it</h3>
        <ul className="bb-parties">
          {f.parties.map((q, i) => {
            const own = f.companies.filter(c => c.party === i);
            return <li key={q.key}><i aria-hidden="true" data-testid="swatch" data-mine={i === 0 ? '' : undefined} data-foe={own[0] && foeOf(f, own[0]) ? '' : undefined} style={{ background: own[0] ? SIDE_INK(f, own[0]) : undefined }} /><span><b>{i === 0 ? 'Yours' : q.name}</b>{i > 0 && q.captain && /^[A-Z]/.test(q.captain.name) && `, under ${q.captain.name}`}. {many(own.length, 'company', 'companies')}, {own.reduce((n, c) => n + c.men, 0)} men{f.id === 'bosworth' ? `. ${LEANS[q.side]}` : ''}.</span></li>;
          })}
        </ul>
        {p.note && <details className="bb-note"><summary><span>What is recorded, and what is invented</span></summary>{paragraphs(p.note)}</details>}
        <div className="bb-leaf-foot"><div className="bb-row"><Button tone="primary" onClick={close} data-testid="field-begin">{again ? 'Back to the field' : 'To the field'}</Button></div></div>
      </section>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// In the middle of it.

function Ask({ title, testid, children, foot, close }: { title: string; testid: string; children: ReactNode; foot: ReactNode; close: () => void }) {
  const box = useDialog<HTMLElement>();
  useEscape(close);
  return (
    <div className="bb-over">
      <section ref={box} className="bb-card bb-panel bb-question" role="dialog" aria-modal="true" aria-labelledby="ask-title" data-testid={testid}>
        <h2 id="ask-title">{title}</h2>
        {children}
        <div className="bb-card-foot">{foot}</div>
      </section>
    </div>
  );
}
function HandOver({ f, close, go }: { f: Field; close: () => void; go: (end: boolean) => void }) {
  // Handed over without a word, it is settled whose the house was. It is said on the button itself and not only above it.
  const settles = f.id === 'bosworth' && !f.marks.cause;
  return (
    <Ask close={close} title="Hand it over" testid="field-hand-sheet" foot={<><Button tone="primary" onClick={() => go(true)} data-testid="hand-end">{settles ? 'Be for Henry, and tell me how it ends' : 'Hand it over, and tell me how it ends'}</Button><Button onClick={() => go(false)} data-testid="hand-watch">{settles ? 'Be for Henry, and watch' : 'Hand it over, and watch'}</Button><Button tone="quiet" onClick={close}>Keep it</Button></>}>
      <p>Your captain gives every order to your companies from here to the end. It cannot be taken back.</p>
      <p>{captainWill(f).replace(' That is to declare for Henry Tudor.', '')}</p>
      {settles && <p className="bb-field-settles" data-testid="hand-settles"><b>That is to declare for Henry Tudor.</b> You have not said whose you are, and handing it over says it for you. To be for King Richard, or for nobody, say so yourself first.</p>}
      <p>The same men fight the same enemy by the same rules, whether you watch or not.</p>
    </Ask>
  );
}
function GoHome({ f, close, go }: { f: Field; close: () => void; go: (end: boolean) => void }) {
  return (
    <Ask close={close} title="Take them home" testid="field-home-sheet" foot={<><Button tone="primary" onClick={() => go(true)} data-testid="home-end">Take them home, and tell me how it ends</Button><Button onClick={() => go(false)} data-testid="home-watch">Take them home, and watch</Button><Button tone="quiet" onClick={close} data-testid="home-stay">Stay</Button></>}>
      <p>Every company of yours leaves the field and goes home. It cannot be taken back.</p>
      <p>{f.marks.cause ? 'You have said already that you are for neither of them, and this changes nothing in that.' : <><b>That is to declare for neither.</b> You will have come and gone without striking for either king. Nobody will punish you for it, and nobody will thank you, whoever wins.</>} {!f.marks.cause && watchWill(f, -1)}</p>
      <p>The battle goes on without you, as it would have done.</p>
    </Ask>
  );
}
const causeWord = (f: Field) => (f.marks.cause ? { '0': 'You are for Henry', '1': 'You are for Richard', '-1': 'You are for neither' }[String(f.parties[0].side)]! : 'Whose are you?');
const CAUSES: [FieldSide, string, string][] = [
  [1, 'For King Richard', 'The lawful side. He is the crowned king, and the men of Cumberland were called out for him. It is to be against your own kin. Oxford will turn men of his to meet you, and Sir William is not of your mind.'],
  [0, 'For Henry Tudor', 'The side of your kin, and against the law. Whoever stands with him is a traitor until he wins, as Sir William has been proclaimed already.'],
  [-1, 'For neither', 'None of yours will strike another blow today. Nobody will thank you for it, whoever wins.'],
];
function Cause({ state, close, declare }: { state: GameState; close: () => void; declare: (s: FieldSide) => void }) {
  const [at, setAt] = useState<FieldSide | null>(null);
  const said = !!state.field!.marks.cause;
  if (said) return <Ask close={close} title={causeWord(state.field!)} testid="field-cause-sheet" foot={<Button tone="primary" onClick={close}>Back to the field</Button>}><p>You said so at {clockOf({ ...state.field!, tick: state.field!.marks.cause })}, and it cannot be unsaid.</p></Ask>;
  return (
    <Ask close={close} title="Whose are you?" testid="field-cause-sheet" foot={<><Button tone="primary" disabled={at === null} onClick={() => at !== null && declare(at)} data-testid="cause-say">Say so</Button><Button tone="quiet" onClick={close}>Not yet</Button></>}>
      <p>It is said once, and cannot be unsaid. Until it is, yours may fight whoever the king sends to watch them, and defending yourself is not yet taking a side. They will go at nobody else. It costs nothing to wait and see, but whoever is late is thanked with the others.</p>
      <div className="bb-answers" role="group" aria-label="Whose are you">
        {CAUSES.map(([s, label, does]) => <button key={s} type="button" data-pick={s} aria-pressed={at === s} onClick={() => setAt(s)}><b>{label}</b><span>{does}{watchWill(state.field!, s) ? ` ${watchWill(state.field!, s)}` : ''}</span></button>)}
      </div>
    </Ask>
  );
}
const SAYS: ['go' | 'wait' | 'home', string][] = [['go', 'Go in now'], ['wait', 'Wait'], ['home', 'Go home']];
function Counsel({ state, close, say }: { state: GameState; close: () => void; say: (s: 'go' | 'wait' | 'home') => void }) {
  const [at, setAt] = useState<'go' | 'wait' | 'home' | null>(null);
  const f = state.field!;
  return (
    <Ask close={close} title="A word to Sir William" testid="field-counsel-sheet" foot={<><Button tone="primary" disabled={!at} onClick={() => at && say(at)} data-testid="counsel-say">Send it</Button><Button tone="quiet" onClick={close}>Say nothing</Button></>}>
      <div className="bb-answers" role="group" aria-label="What to tell him">
        {SAYS.map(([k, label]) => { const h = heeds(f, k); const no = refusal(state, { type: 'FIELD', order: { do: 'counsel', say: k } }); return <button key={k} type="button" data-pick={k} aria-pressed={at === k} disabled={!!no} onClick={() => setAt(k)}><b>{label}</b><span>{h ? `${h.odds} in 100 that he does it. ${h.why}` : ''}</span>{no && <span className="bb-answer-no">{no}</span>}</button>; })}
      </div>
    </Ask>
  );
}

// ---------------------------------------------------------------------------------------------
// After it.

/** Who is missing, township by township: what the rules will do when the field is left, asked of them beforehand and not done. */
function missing(s: GameState): { name: string; homes: number; men: number }[] {
  const before = (s.field!.id === 'bosworth' ? s.march?.companies : s.saga?.host) ?? [];
  const after = processAction(s, { type: 'LEAVE' }).saga?.homeward;
  const home = new Map(after?.[after.length - 1]?.from ?? []);
  const had = new Map<number, number>();
  for (const c of before) for (const [b, n] of c.from) had.set(b, (had.get(b) ?? 0) + n);
  const l = manorsOf(s);
  const by = new Map<number, { homes: number; men: number }>();
  for (const [id, n] of had) {
    const gone = n - (home.get(id) ?? 0);
    const b = s.buildings.find(x => x.id === id);
    if (gone <= 0 || !b) continue;
    const m = by.get(l.of[b.node]) ?? { homes: 0, men: 0 };
    by.set(l.of[b.node], { homes: m.homes + 1, men: m.men + gone });
  }
  return [...by].map(([m, x]) => ({ name: l.manors[m]?.name ?? 'the dale', ...x })).sort((p, q) => q.men - p.men);
}
function Reckoned({ state, go }: { state: GameState; go: () => void }) {
  const f = state.field!;
  const p = FIELDS[f.id];
  const box = useDialog<HTMLElement>();
  const mine = mineOf(f);
  const o = outcome(f);
  // At a smaller field no more than a third are lost: some of whoever is down there gets up again.
  const own = (f.id === 'bosworth' ? state.march?.companies : state.saga?.host) ?? [];
  const went = o.came;
  const lost = dead(mine.map(c => ({ fell: c.began - c.men })), f.id === 'bosworth' ? went : lostMost(went));
  const all = lost.reduce((n, x) => n + x, 0);
  const homes = own.length ? missing(state) : [];
  const ofHomes = homes.reduce((n, h) => n + h.men, 0);
  const ours = f.parties[0].side;
  const verdict = f.id === 'bosworth' ? (f.won === 0 ? 'King Richard is dead' : f.won === 1 ? 'King Richard has the field' : 'It is over') : f.won === ours ? 'The field is yours' : f.won === -1 ? 'Nobody has the field' : 'The field is lost';
  return (
    <div className="bb-over">
      <section ref={box} className="bb-paper bb-leaf" role="dialog" aria-modal="true" aria-labelledby="reckoned-title" data-testid="field-reckoned" data-won={String(f.won)}>
        <h2 id="reckoned-title">{verdict}</h2>
        <p className="bb-leaf-when">{p.title}, {p.where}. It lasted {many(Math.max(1, Math.round(f.tick / 600)), 'minute')} on the clock.</p>
        {f.id === 'bosworth' && <p className="bb-verdict"><span>{ours === -1 ? 'You were for neither of them.' : ours === f.won ? `You were for ${ours ? 'King Richard' : 'Henry Tudor'}, and he has won.` : `You were for ${ours ? 'King Richard' : 'Henry Tudor'}, and he has lost.`}</span></p>}
        {o.why.length > 0 && <ul className="bb-march-said">{o.why.map(w => <li key={w}>{w}</li>)}</ul>}
        <h3>{all ? `${all} of your ${went} men will not be going home` : `All of your ${went} men are going home`}</h3>
        <div className="bb-scroll"><table className="bb-chapters bb-reckoned">
          <thead><tr><th scope="col">Company</th><th scope="col">Came</th><th scope="col">Killed</th><th scope="col">Going home</th></tr></thead>
          <tbody>{mine.map((c, i) => <tr key={c.id}><td>{c.name}{o.companies[i]?.left ? ', who left it' : o.companies[i]?.stood ? '' : c.men ? ', who broke' : ''}</td><td>{c.began}</td><td>{lost[i]}</td><td><b>{c.began - lost[i]}</b></td></tr>)}</tbody>
        </table></div>
        {homes.length > 0 && <p>{upper(listed([...homes.map(h => `${h.men} from ${many(h.homes, 'cottage')} in ${h.name}`), ...(all > ofHomes ? [`${all - ofHomes} of your indentured men, who had none`] : [])]))}.</p>}
        <details className="bb-note"><summary><span>What happened, as it was called out</span></summary><ol className="bb-years">{f.said.map((x, i) => <li key={i} data-tone={x.tone}><b>{clockOf({ ...f, tick: x.t })}</b><span>{x.text}</span></li>)}</ol></details>
        <div className="bb-leaf-foot"><div className="bb-row"><Button tone="primary" onClick={go} data-testid="field-leave">Leave the field</Button></div></div>
      </section>
    </div>
  );
}
