/**
 * The one thing worth putting right first, why, and a button that does it. It stands at the head of the console, over the
 * small map, so that its button is never below the fold; the rest that is held up is folded in SidePanel. What to advise is worked out in sim/advice.ts from the state alone; what is kept here is only what this
 * player has been told and has put off, by dale, so that looking at a building and coming back changes nothing.
 */
import { useEffect, useState } from 'react';
import { Button } from '../lib/Kit';
import { BuildingIcon } from './icons';
import { done, keepTo, notNow, nothingKept, wayOn, type Advice as Said, type Kept } from '../sim/advice';
import { TICKS_PER_SECOND } from '../sim/rules';
import type { GameAction, GameState, Kind } from '../sim/types';
import type { Picked } from '../game/scene';

export interface AdviceProps {
  state: GameState;
  /** Gives an order, or says why not. */
  act: (a: GameAction) => boolean | void;
  choose: (p: Picked, go?: boolean) => void;
  lead: (flag: number) => void;
  /** Take up a building to place, with the plot it is best put on where there is one. */
  begin: (k: Kind, node?: number) => void;
  /** A plot or a path is being chosen: it waits, and answers to nothing till that is done. */
  aside?: boolean;
  /** There is a siege, which comes before all of it. */
  second?: boolean;
}

/** What each dale's player has been told: the look it was worked out at, and the dale as it stood when the word was first given. */
interface Told { look: string; kept: Kept; since: GameState | null; done: string | null; at: number }
const told = new Map<string, Told>();

/** What to say now. Looked over once a second of the game, and at every order, as the list below it is. */
export function adviceFor(s: GameState): Told {
  const look = `${s.orders}/${Math.floor(s.tick / TICKS_PER_SECOND)}`;
  const had = told.get(s.id);
  if (had?.look === look) return had;
  // The same dale opened again from an older save starts afresh.
  const old = had && had.since && had.since.tick > s.tick ? undefined : had;
  // What has been done is not said a moment longer: a second mill could be built where the first was asked for, and so it would linger.
  const did = !!old?.kept.now && !!old.since && done(old.since, s, old.kept.now) !== null;
  const kept = keepTo(s, did ? { ...old!.kept, now: null } : old?.kept ?? nothingKept());
  const now = settled(old, kept, s);
  told.set(s.id, { ...now, look });
  return told.get(s.id)!;
}
function settled(old: Told | undefined, kept: Kept, s: GameState): Told {
  const same = old?.kept.now?.id === kept.now?.id && old?.kept.now != null;
  // Built or given by hand as well as by the button: it is the dale that is asked, and not the click.
  const word = !same && old?.kept.now && old.since ? done(old.since, s, old.kept.now) : null;
  return { look: '', kept, since: same ? old!.since : s, done: word ?? (old && s.tick - old.at < 8 * TICKS_PER_SECOND ? old.done : null), at: word ? s.tick : old?.at ?? 0 };
}

const HEAD: Record<Said['grade'], string> = { danger: 'Before anything else', held: 'Put this right first', aim: 'Nothing is badly held up. Next' };

export function Advice({ state: s, act, choose, lead, begin, aside, second }: AdviceProps) {
  const [, again] = useState(0);
  const now = adviceFor(s);
  const word = now.done;
  // The word of what was done stays a few seconds, paused or not.
  const [gone, setGone] = useState<string | null>(null);
  const key = word ? `${word}${now.at}/${now.since?.orders}` : null;
  useEffect(() => {
    if (!key) return;
    const t = window.setTimeout(() => setGone(key), 7000);
    return () => window.clearTimeout(t);
  }, [key]);
  if (s.status !== 'active' || s.guard?.shut) return null;
  const x = now.kept.now;
  const said = <p className="bb-advice-done" role="status">{word && gone !== key ? word : ''}</p>;
  if (!x) return (
    <section className="bb-advice" data-grade="calm" data-testid="advice" aria-label="Advice">
      {said}
      <h3>No order to give just now</h3>
      <p>{wayOn(s)}</p>
    </section>
  );
  const go = () => {
    const a = x.action;
    if (a.do === 'order') act(a.order);
    else if (a.do === 'build') begin(a.kind, a.node);
    else if (a.do === 'lead') lead(a.flag);
    else choose(a.at, true);
  };
  const later = () => {
    const kept = notNow(s, now.kept);
    told.set(s.id, { ...now, kept, since: s, done: null });
    again(n => n + 1);
  };
  return (
    <section className="bb-advice" data-grade={x.grade} data-testid="advice" data-advice={x.id} aria-label="Advice" {...(aside ? { inert: '' } : {})}>
      {said}
      <p className="bb-advice-head">{second ? 'Meanwhile, besides the siege' : HEAD[x.grade]}</p>
      <div className="bb-advice-what">
        {x.action.do === 'build' && <span className="bb-thumb"><BuildingIcon kind={x.action.kind} width={58} /></span>}
        <h3>{x.title}</h3>
      </div>
      <p>{x.why}</p>
      <dl>
        <div><dt>Costs</dt><dd>{x.cost}</dd></div>
        <div><dt>Brings</dt><dd>{x.brings}</dd></div>
      </dl>
      <div className="bb-advice-acts">
        <Button tone="primary" onClick={go} data-testid="advice-do">{x.action.label}</Button>
        <Button tone="quiet" onClick={later} data-testid="advice-later" title="Put it off for a season, and hear the next">Not now</Button>
      </div>
      {x.more && x.action.do !== 'look' && <button type="button" className="bb-advice-show" onClick={() => choose(x.more, true)}>Show me the place</button>}
    </section>
  );
}

/** The same in a line, over the stores of a phone, where the card is behind a button: what to do next is never out of sight. */
export function NextLine({ state: s, open }: { state: GameState; open: () => void }) {
  const x = adviceFor(s).kept.now;
  if (!x || s.status !== 'active' || s.guard?.shut) return null;
  return (
    <button type="button" className="bb-next-line bb-panel" data-grade={x.grade} data-testid="next" onClick={open}>
      <small>{x.grade === 'danger' ? 'First of all' : 'Next'}</small><b>{x.title}</b>
      <svg viewBox="0 0 12 16" width="10" height="14" aria-hidden="true"><path d="M3 2l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>
    </button>
  );
}
