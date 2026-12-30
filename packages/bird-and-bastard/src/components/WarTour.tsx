/**
 * A guided first levy, on the live dale: what a soldier costs, before anybody comes. Offered once on a device, where there
 * are raids and feuds, and run again from the Guard panel.
 *
 * The conventions are GuidedTour's (CLAUDE.md): data-tour-step, data-tour-target (the element really ringed),
 * data-tour-manual on a step that is read; steps in order; an action step compares with what was true when it began. What
 * is already so when a step would begin is passed over before it is shown, never done on arrival. No order is given here:
 * the player gives them, with the game's own buttons. The clock stands still but for the one step in which men are away
 * from their work. When anything else has the screen it stands aside, and comes back at its own step.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '../lib/Kit';
import { insets } from './dialog';
import { getStoredUser } from '../lib/portalAuth';
import { totalHands } from '../sim/logistics';
import { money } from '../sim/money';
import { refusal } from '../sim/orders';
import { SEASON, seasonOf, yearOf } from '../sim/rules';
import type { Arm, GameState, Men } from '../sim/types';
import { ARMS_KINDS, alarms, canCall, count, isTower, levyForecast, mostMen, noMen, underArms } from '../sim/war';
import { WAR_TIER } from '../sim/warrules';
import { many, said, warFrom } from './menpicker';

export interface WarTourScreen {
  state: GameState;
  /** The panel open beside the rail, and whether the levy is open within the Guard panel. */
  panel: string | null;
  levy: boolean;
  /** Something else has the screen: a card, an account, another tour, a place being chosen, trouble at the door. */
  hidden: boolean;
}

/** Accounts on this device that have been offered it. */
export const LEVY_TOUR_KEY = 'bird_levy_tour';
const me = () => getStoredUser()?.userId ?? '';
function offered(): boolean {
  try { const v = JSON.parse(localStorage.getItem(LEVY_TOUR_KEY) || '[]'); return Array.isArray(v) && v.includes(me()); } catch { return false; }
}
function settled(): void {
  try {
    const v = JSON.parse(localStorage.getItem(LEVY_TOUR_KEY) || '[]');
    localStorage.setItem(LEVY_TOUR_KEY, JSON.stringify([...new Set([...(Array.isArray(v) ? v : []), me()])].slice(-20)));
  } catch { /* private mode */ }
}

/** The levy being made up, as the form shows it: how many of each, and what it says they cost. */
interface Asked { men: Men; idle: number; leave: number; harvest: number }
/** What a step is told and asked about: the screen now, and as it was when the step began. */
interface Now extends WarTourScreen { asked: Asked | null }

/** Why not one man of any arm can be called, in the rules' own words, or null when somebody can. */
function nobody(s: GameState): string | null {
  let first: string | null = null;
  for (const a of ARMS_KINDS) {
    const no = refusal(s, { type: 'LEVY', men: { ...noMen(), [a]: 1 }, manors: null });
    if (no === null) return null;
    first ??= no;
  }
  return first;
}
/** So many men, of whichever arm there is most of first, or null when they could not all be armed. */
function made(s: GameState, n: number): Men | null {
  const most = mostMen(s);
  const men = noMen();
  for (const a of ARMS_KINDS.slice().sort((p, q) => most[q] - most[p])) { men[a] = Math.min(most[a], n); n -= men[a]; }
  return n || refusal(s, { type: 'LEVY', men, manors: null }) ? null : men;
}
/** More taps than this is work and not a lesson. */
const TAPS = 14;
/** Enough to be a levy, and to see who leaves what. */
const FEW = 6;
/** The fewest men that cost the harvest something; failing that, a few, and enough of them to leave work standing. */
function bite(s: GameState): Men {
  let work: Men | null = null;
  let few = noMen();
  for (let n = 1; n <= TAPS; n++) {
    const men = made(s, n);
    if (!men) break;
    if (n <= FEW) few = men;
    const f = levyForecast(s, men, null);
    if (f && f.harvest > 0) return men;
    if (f && !work && f.leaves.some(x => x.hands > 0)) work = men;
  }
  return work && count(work) > count(few) ? work : few;
}

const FORM = '[data-testid="levy-men"]';
const GUARD = '[data-testid="guard-open"]';
const OPEN = '[data-testid="levy-open"]';
/** Read off the form itself, so that what is said here is what is written there, whichever manors it is to be out of. */
function asking(): Asked | null {
  const d = document.querySelector<HTMLElement>(FORM)?.dataset;
  if (!d) return null;
  const [bill, bow, horse, idle, leave, harvest] = (d.asked ?? '').split(' ').map(Number);
  return { men: { bill, bow, horse }, idle, leave, harvest };
}
const same = (a: Asked | null, b: Asked | null) => JSON.stringify(a) === JSON.stringify(b);
const enough = (n: Now, goal: Men) => !!n.asked && count(n.asked.men) > 0 && (count(n.asked.men) >= count(goal) || n.asked.harvest > 0);

/** The cost, in a line that changes with every press. */
function costLine(a: Asked): string {
  const n = count(a.men);
  const from = [...(a.idle ? [`${a.idle === n && n > 1 ? `all ${n}` : a.idle} standing idle`] : []), ...(a.leave ? [`${a.leave} taken from work`] : [])];
  return `${many(n, 'man', 'men')}: ${said(from)}. ${a.harvest ? `The harvest loses ${many(a.harvest, 'load')}.` : 'No corn lost that anybody can foresee.'}`;
}

/** What the run remembers of itself from one step to the next. */
interface Run { goal: Men; hands: number; before: number; called: number; paid: number; dead: number; at: number; idle: boolean }

interface Step {
  id: string;
  title: string;
  body: (n: Now, r: Run) => ReactNode;
  /** What to ring. Where there are several, the first that is on the screen. */
  target: (n: Now, r: Run) => readonly string[];
  manual: (n: Now, r: Run) => boolean;
  done?: (n: Now, start: Now) => boolean;
  /** Nothing to do or to learn here as things stand: never shown. */
  moot?: (n: Now) => boolean;
  /** The other right answer, on the card. */
  other?: string;
}
const ARM_MANY: Record<Arm, string> = { bill: 'billmen', bow: 'archers', horse: 'border horse' };

export const LEVY_STEPS: Step[] = [
  {
    id: 'why', title: 'What a soldier costs', target: () => [], manual: () => true,
    body: ({ state: s }) => (
      <>
        <p>{s.tier < WAR_TIER ? 'Once this is a township, raiders' : s.tick < warFrom(s) ? `From Lady Day ${yearOf(warFrom(s))} raiders` : 'Raiders'} may come out of the next valley or over the fell. They want beasts and stores, not land, and go home once they are laden.</p>
        <p>You keep no soldiers. You call your own people away from their work.</p>
      </>
    ),
  },
  {
    id: 'guard', title: 'The Guard', target: () => [GUARD], manual: () => false, moot: n => n.panel === 'guard', done: (n, a) => n.panel === 'guard' && a.panel !== 'guard',
    body: () => <p>Everything to do with raiders is kept here. Open it.</p>,
  },
  {
    id: 'means', title: 'What there is to meet them with', target: () => ['[data-testid="guard"]', GUARD], manual: () => true,
    body: ({ state: s }) => {
      const beacons = s.buildings.filter(b => b.up && b.kind === 'watch');
      const rows: [string, string, boolean, string][] = [
        ['Tower', 'keeps people and whatever is near it safe.', s.buildings.some(isTower), 'You have none.'],
        ['Beacon', 'sees them while they are still far off.', beacons.some(b => b.staff > 0), beacons.length ? 'Nobody is on watch.' : 'You have none.'],
        ['Butts', 'make archers, over years.', s.buildings.some(b => b.up && b.kind === 'butts'), 'You have none.'],
      ];
      const lacks = rows.filter(r => !r[2]).length;
      return (
        <>
          <ul className="bb-levy-means">{rows.map(([name, does, has, no]) => <li key={name} data-has={has ? '' : undefined}><svg viewBox="0 0 14 14" width="14" height="14" aria-hidden="true"><path d={has ? 'm2 7.500 3.500 3.500L12 3.500' : 'M3 3l8 8M11 3l-8 8'} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg><span><b>{name}</b> {does} {has ? 'You have it.' : no}</span></li>)}</ul>
          <p>{lacks ? 'None of it is needed to call men up.' : 'You are better off than most. Men are still the last word.'}</p>
        </>
      );
    },
  },
  {
    id: 'levy', title: 'Open the levy', target: () => [OPEN, GUARD], manual: () => false, moot: n => n.levy, done: (n, a) => n.levy && !a.levy,
    body: () => <p>This only opens the muster. Nobody is called until you say so.</p>,
  },
  {
    id: 'men', title: 'Watch what it takes',
    target: ({ state: s, asked }, { goal }) => {
      if (nobody(s)) return [FORM, OPEN, GUARD];
      if (asked && count(asked.men) && (count(asked.men) >= count(goal) || asked.harvest > 0)) return ['[data-testid="forecast"]', OPEN, GUARD];
      const arm = ARMS_KINDS.find(a => (asked?.men[a] ?? 0) < goal[a]) ?? 'bow';
      return [`[data-testid="men-${arm}"]`, OPEN, GUARD];
    },
    manual: (n, r) => nobody(n.state) !== null || enough(n, r.goal),
    body: (n, r) => {
      const no = nobody(n.state);
      if (no) return <><p>Nobody can be called up as things stand:</p><p><b>{no}</b></p><p>When they can, what they cost is told here before you give the order.</p></>;
      const a = n.asked;
      const some = a !== null && count(a.men) > 0;
      const arm = ARMS_KINDS.find(k => (a?.men[k] ?? 0) < r.goal[k]) ?? 'bow';
      const live = <p className="bb-levy-live" data-testid="levy-live" data-bad={a?.harvest || a?.leave ? '' : undefined}>{some ? costLine(a) : 'Nobody chosen yet.'}</p>;
      if (!enough(n, r.goal)) return <><p>Add {ARM_MANY[arm]} with the plus{count(r.goal) > 5 ? ', or hold it down,' : ''} and keep an eye on the cost. Nothing is ordered yet.</p>{live}</>;
      return (
        <>
          {live}
          <p>{a!.harvest ? 'That is corn you would not have, if they were kept until it is in.' : a!.leave ? 'What they leave stands undone until they are home.' : 'Today that is only gear and pay.'}{!a!.harvest && seasonOf(n.state.tick) !== 2 && ' At harvest every hand is wanted, and the same call may cost corn.'} Try other numbers if you like.</p>
        </>
      );
    },
  },
  {
    id: 'choose', title: 'Call them, or not', target: () => ['[data-testid="levy"]', OPEN, GUARD], manual: () => false, moot: n => nobody(n.state) !== null,
    done: (n, a) => count(n.state.guard!.men) > count(a.state.guard!.men), other: 'Leave them at work',
    body: ({ asked }) => (
      <>
        <p>Both are right, at different times. Called, they are armed when trouble comes and their work waits. Left, the work goes on, but arming takes time once raiders are seen.</p>
        <p>{asked && !count(asked.men) ? 'Nobody is chosen now. Choose some again, or leave them.' : 'If you call them you can send them straight home. Their pay is a penny each.'}</p>
      </>
    ),
  },
  {
    id: 'home', title: 'Their places are empty', target: () => ['[data-testid="stand-down"]', GUARD], manual: () => false, moot: n => !count(n.state.guard!.men),
    done: (n, a) => count(a.state.guard!.men) > 0 && !count(n.state.guard!.men), other: 'Keep them at arms',
    body: ({ state: s }, r) => (
      <>
        <p className="bb-levy-live" data-bad="">Hands to work with: {r.hands} before, {totalHands(s)} now.</p>
        <p>{r.idle ? 'The clock is running. Nobody was at work who is gone, but new work will find no hand to do it.' : `The clock is running, and what ${r.called === 1 ? 'he' : 'they'} did is not being done.`} Send them home when you have seen enough.{r.before ? ' It sends home those you had out before as well.' : ''}</p>
      </>
    ),
  },
  {
    id: 'posture', title: 'If you say nothing', target: () => ['[data-testid="postures"]', GUARD], manual: () => true,
    body: ({ state: s }, r) => {
      const g = s.guard!;
      const out = underArms(s);
      const away = r.called > 0 && !out;
      // Nothing else has happened since that could have cost anything: no quarter day, and no raid.
      const only = g.dead === r.dead && Math.floor(s.tick / SEASON) === Math.floor(r.at / SEASON) && !s.war!.reports.some(x => x.tick > r.at);
      return (
        <>
          {out > 0 ? <p>{out === 1 ? 'One man is' : `${out} men are`} still at arms. Remember to send {out === 1 ? 'him' : 'them'} home.</p>
            : away ? <p>They are home: {totalHands(s)} hands again, and their gear is back in store.{only && ` Only the ${money(r.paid)} is gone.`}</p> : null}
          <p>When raiders are seen and you give no order, your people do what is set here. <b>Shut up</b> saves whoever there is room for and stops all work. <b>Stand</b> calls men and meets them, if there are enough. <b>Do nothing</b> lets them take what they like.{s.buildings.some(isTower) ? '' : ' With no tower, nobody can shut up.'}</p>
        </>
      );
    },
  },
];

interface Rect { top: number; left: number; width: number; height: number }
const near = (a: Rect | null, b: Rect | null) => a === b || (!!a && !!b && Math.abs(a.top - b.top) < 0.5 && Math.abs(a.left - b.left) < 0.5 && Math.abs(a.width - b.width) < 0.5 && Math.abs(a.height - b.height) < 0.5);
const boxOf = (e: Element): Rect => { const r = e.getBoundingClientRect(); return { top: r.top, left: r.left, width: r.width, height: r.height }; };

export function WarTour({ hold, lesson, guard, pressing, ...screen }: WarTourScreen & {
  /** The clock waits while this is true. */
  hold: (on: boolean) => void;
  /** The console beside the map says that people will go hungry or cold: a lesson can wait. */
  pressing: boolean;
  /** Counts up each time it is asked for from the Guard panel. */
  lesson: number;
  /** Put the levy away and show the Guard: what was left at the last step is not to stand in front of what it speaks of. */
  guard: () => void;
}) {
  const [index, setIndex] = useState<number | null>(null);
  const [offer, setOffer] = useState(false);
  const [never, setNever] = useState(offered);
  const [asked, setAsked] = useState<Asked | null>(null);
  const [rect, setRect] = useState<Rect | null>(null);
  const [panelAt, setPanelAt] = useState<Rect | null>(null);
  const [ringed, setRinged] = useState<string | null>(null);
  const [tall, setTall] = useState(230);
  const card = useRef<HTMLDivElement>(null);
  const { state: s, hidden } = screen;
  const now: Now = { ...screen, asked };
  const latest = useRef(now);
  latest.current = now;
  const start = useRef<{ index: number | null; at: Now }>({ index: null, at: now });
  if (start.current.index !== index) start.current = { index, at: now };
  const showGuard = useRef(guard);
  showGuard.current = guard;
  const run = useRef<Run>({ goal: noMen(), hands: 0, before: 0, called: 0, paid: 0, dead: 0, at: 0, idle: false });
  // How many the levy last made up would take from their work. The form is gone by the time they are called.
  const gone = useRef(0);
  if (asked && count(asked.men)) gone.current = asked.leave;
  const step = index === null ? null : LEVY_STEPS[index];

  /** On to the next step that has something to say as things stand. */
  const to = useCallback((i: number) => {
    const n = latest.current;
    while (i < LEVY_STEPS.length - 1 && LEVY_STEPS[i].moot?.(n)) i++;
    const g = n.state.guard!;
    if (i === 0) run.current = { goal: noMen(), hands: 0, before: count(g.men), called: 0, paid: 0, dead: g.dead, at: n.state.tick, idle: false };
    if (LEVY_STEPS[i].id === 'men') run.current.goal = nobody(n.state) ? noMen() : bite(n.state);
    if (LEVY_STEPS[i].id === 'choose') { run.current.at = n.state.tick; run.current.hands = totalHands(n.state); run.current.before = count(g.men); }
    if (LEVY_STEPS[i].id === 'home') { run.current.idle = !gone.current; run.current.called = count(g.men) - run.current.before; run.current.paid = Math.min(run.current.called, start.current.at.state.silver); }
    if (LEVY_STEPS[i].id === 'posture') showGuard.current();
    setIndex(i);
  }, []);
  const end = useCallback(() => { settled(); setNever(true); setOffer(false); setIndex(null); }, []);
  const begin = useCallback(() => { setOffer(false); to(0); }, [to]);

  const heard = useRef(lesson);
  useEffect(() => { if (lesson !== heard.current) { heard.current = lesson; begin(); } }, [lesson, begin]);

  // Offered when there is a levy to call and nothing is going on, and it has stayed so for a little.
  const quiet = !never && !pressing && index === null && !hidden && screen.panel === null && s.status === 'active' && s.tier >= WAR_TIER && !underArms(s) && !s.guard!.shut && !s.guard!.pent && canCall(s) > 0 && !alarms(s).length;
  useEffect(() => {
    if (!quiet) { setOffer(false); return; }
    const t = window.setInterval(() => { if (!document.querySelector('.bb-reckoning')) setOffer(true); }, 2500);
    return () => window.clearInterval(t);
  }, [quiet]);

  // The clock: still while there is a card to read, and running while the men are away, for that is what is to be seen.
  const still = !!step && !hidden && step.id !== 'home';
  useEffect(() => { hold(still); return () => hold(false); }, [still, hold]);

  // The target may move (a panel slides, a list grows, the panel is put away), so it is measured on every frame.
  useLayoutEffect(() => {
    if (!step || hidden) return;
    let raf = 0;
    let shown: string | null = null;
    const game = document.querySelector<HTMLElement>('.bb-game');
    const look = () => {
      raf = requestAnimationFrame(look);
      const a = asking();
      setAsked(old => (same(old, a) ? old : a));
      const at = step.target({ ...latest.current, asked: a }, run.current).find(t => document.querySelector(t)) ?? null;
      const el = at ? document.querySelector<HTMLElement>(at) : null;
      const box = el?.closest<HTMLElement>('.bb-build') ?? null;
      setRinged(at);
      if (el && shown !== at) { shown = at; bring(el, box); }
      let r = el && boxOf(el);
      // What has scrolled out of its panel, or under the order at its foot, is not ringed over the edge.
      if (r && box && box !== el) { const p = boxOf(box); const foot = box.querySelector('.bb-orderbar'); const end = foot && !foot.contains(el) ? foot.getBoundingClientRect().top - 6 : p.top + p.height - 2; const top = Math.max(r.top, p.top + 2); r = { ...r, top, height: Math.max(0, Math.min(r.top + r.height, end) - top) }; }
      setRect(old => (near(old, r) ? old : r));
      const p = box && boxOf(box);
      setPanelAt(old => (near(old, p) ? old : p));
      if (card.current) { const h = card.current.offsetHeight; setTall(h); game?.style.setProperty('--levy-tall', `${h}px`); }
    };
    look();
    return () => { cancelAnimationFrame(raf); game?.style.removeProperty('--levy-tall'); };
  }, [step, hidden]);

  const finished = !!step?.done?.(now, start.current.at);
  useEffect(() => {
    if (!finished || index === null) return;
    const t = window.setTimeout(() => to(index + 1), 450);
    return () => window.clearTimeout(t);
  }, [finished, index, to]);

  if (offer && quiet) {
    const map = document.querySelector('.bb-map');
    return map && createPortal(
      <section className="bb-levy-offer bb-panel" aria-label="A lesson in calling men up" data-testid="levy-offer">
        <div role="status"><h2>{s.tick < warFrom(s) ? 'Before raiders come' : 'Before the next raid'}</h2><p>See what a soldier costs, before you need one. It takes two minutes.</p></div>
        <div className="bb-levy-acts">
          <Button tone="primary" onClick={begin} data-testid="levy-offer-yes">Show me</Button>
          <Button tone="quiet" onClick={end} data-testid="levy-offer-no">Not now</Button>
        </div>
      </section>, map);
  }
  if (!step || hidden || index === null) return null;
  const last = index === LEVY_STEPS.length - 1;
  const manual = step.manual(now, run.current);
  const edge = insets();
  const vw = window.innerWidth - edge.right;
  const vh = window.innerHeight - edge.bottom;
  // On a phone on its side the panel has half the map, and the card what is left beside it.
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
    if (rect.top - 14 - tall > edge.top + 8) return { left, top: rect.top - 14 - tall };
    return { left, top: Math.min(vh - tall - 8, rect.top + rect.height + 14) };
  };
  return (
    <>
      {!step.target(now, run.current).length && <div aria-hidden="true" className="bb-levy-scrim" />}
      {rect && rect.height > 0 && <div aria-hidden="true" data-tour-ring className="bb-levy-ring" style={{ top: rect.top - 5, left: rect.left - 5, width: rect.width + 10, height: rect.height + 10 }} />}
      <div ref={card} role="dialog" aria-label={step.title} className="bb-panel bb-tour bb-levy" data-tour-step={step.id} data-tour-target={ringed ?? undefined} data-tour-manual={manual ? '' : undefined} style={{ width, ...place() }}>
        <h2>{step.title}</h2>
        {step.body(now, run.current)}
        <div className="bb-levy-acts">
          {manual && <Button tone="primary" data-testid="tour-next" onClick={() => (last ? end() : to(index + 1))}>{last ? 'Done' : 'Next'}</Button>}
          {!manual && step.other && <Button data-testid="tour-other" onClick={() => to(step.id === 'choose' ? LEVY_STEPS.length - 1 : index + 1)}>{step.other}</Button>}
          {!last && <Button tone="quiet" data-testid="tour-skip" onClick={end}>Leave the lesson</Button>}
          <span className="bb-soft">{index + 1} of {LEVY_STEPS.length}</span>
        </div>
      </div>
    </>
  );
}

/** Brings a target into sight: within its own panel, or along the rail of a phone. */
function bring(el: HTMLElement, box: HTMLElement | null): void {
  if (box === el) { el.scrollTop = 0; return; }
  if (!box) { el.scrollIntoView({ block: 'nearest', inline: 'center' }); return; }
  const r = el.getBoundingClientRect();
  const p = box.getBoundingClientRect();
  const foot = box.querySelector<HTMLElement>('.bb-orderbar');
  if (foot?.contains(el)) return;
  const low = p.bottom - 10 - (foot?.offsetHeight ?? 0);
  if (r.top < p.top + 8 || r.bottom > low) box.scrollTop += r.height > low - p.top - 16 ? r.top - p.top - 10 : r.top - p.top < 8 ? r.top - p.top - 10 : r.bottom - low;
}
