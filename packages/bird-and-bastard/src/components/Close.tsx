/** A chapter's close: how it is judged, and what is put first in the years nobody plays. */
import { useRef, useState } from 'react';
import { useDialog } from './dialog';
import { Button, LiveRegion } from '../lib/Kit';
import { BusyLabel } from '../lib/Loading';
import { CHAPTERS, closesAt, straightOn, whyJudged } from '../sim/chapters';
import { POLICIES } from '../sim/between';
import { money } from '../sim/money';
import { objectives } from '../sim/objectives';
import { yearOf } from '../sim/rules';
import type { GameState, Policy, Result } from '../sim/types';
import { Picks } from './Asking';

export const JUDGED: Record<Result, string> = { thriving: 'Thriving', held: 'Held', faded: 'Faded', lost: 'Lost' };

function Mark({ met }: { met: boolean }) {
  return <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">{met ? <path d="m2.5 8.5 3.7 4L13.5 3.5" /> : <path d="m3.5 3.5 9 9M12.5 3.5l-9 9" />}</svg>;
}

/** The chapter judged, and what is put first in the years nobody plays. The page is turned once, however often the button is pressed. */
export function ChapterClose({ state: s, turn, fold }: { state: GameState; turn: (p: Policy) => void; fold: () => void }) {
  const box = useDialog<HTMLElement>();
  const g = s.saga!;
  const c = CHAPTERS[g.chapter - 1];
  const next = CHAPTERS[g.chapter];
  const past = g.past[g.past.length - 1];
  const before = g.past[g.past.length - 2];
  const all = objectives(s);
  const [policy, setPolicy] = useState<Policy | null>(null);
  const [turning, setTurning] = useState(false);
  const once = useRef(false);
  /** No years between: the next chapter is tomorrow. */
  const straight = straightOn(s);
  const go = () => {
    if (once.current || (!policy && !straight)) return;
    once.current = true;
    setTurning(true);
    // The word that it is under way is on the screen before the work begins, for the work holds up everything else.
    window.requestAnimationFrame(() => window.setTimeout(() => {
      turn(policy ?? 'plant');
      // Still here a moment after: it was refused, and may be asked for again.
      window.setTimeout(() => { once.current = false; setTurning(false); }, 400);
    }, 60));
  };
  const figure = (name: string, now: string, was?: string) => <div key={name}><dt>{name}</dt><dd><b>{now}</b>{was !== undefined && <small>{was} in {yearOf(before!.tick)}</small>}</dd></div>;
  return (
    <div className="bb-over">
      <section ref={box} className="bb-paper bb-leaf" role="dialog" aria-modal="true" aria-labelledby="close-title" aria-busy={turning} data-testid="close">
        <h2 id="close-title">{c.title}: the chapter closes</h2>
        <p className="bb-leaf-when">{closesAt(c)}</p>
        <p className="bb-verdict" data-result={past.result}><b>{JUDGED[past.result]}</b> <span>{whyJudged(s)}</span></p>
        <dl className="bb-stood">
          {figure('Households', String(past.households), before && String(before.households))}
          {figure('Silver', money(past.silver), before && money(before.silver))}
          {past.manors > 0 && figure('Manors', String(past.manors), before && String(before.manors))}
        </dl>
        <h3>Aims: {all.filter(o => past.met.includes(o.id)).length} of {all.length} met</h3>
        <ul className="bb-met">
          {all.map(o => { const met = past.met.includes(o.id); return <li key={o.id} data-met={met ? '' : undefined}><Mark met={met} /><span>{o.text}<span className="kit-sr-only">: {met ? 'met' : 'not met'}</span></span></li>; })}
        </ul>
        {straight ? <>
          <h3>{next.title} follows</h3>
          <p>No years pass this time. {next.title} begins on the same day, with the dale as it stands, and there is no order to leave.</p>
        </> : <>
        <h3>What will the house put first until {next.from}?</h3>
        <p>{next.from - c.to === 1 ? 'One year passes' : `${next.from - c.to} years pass`} before {next.title}. This is the one order you leave the dale.</p>
        <Picks label="What to put first" at={policy} set={id => !turning && setPolicy(id as Policy)} of={(Object.keys(POLICIES) as Policy[]).map(p => ({ id: p, ...POLICIES[p] }))} />
        </>}
        <div className="bb-leaf-foot">
          <div className="bb-row">
            <Button tone="primary" disabled={!policy && !straight} aria-disabled={turning || undefined} onClick={go} data-testid="turn">{turning ? <BusyLabel>Turning to {next.from}</BusyLabel> : straight ? `On to ${next.title}` : `Turn to ${next.from}`}</Button>
            {!turning && <Button tone="quiet" onClick={fold} data-testid="fold">Look at the dale</Button>}
          </div>
          <LiveRegion message={turning ? `Going on to ${next.from}.` : ''} nonce={turning ? 1 : 0} politeness="assertive" />
        </div>
      </section>
    </div>
  );
}
