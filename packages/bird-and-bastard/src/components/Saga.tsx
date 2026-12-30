/**
 * The eight chapters on the screen: the page a chapter opens with and the years between before it, a question and its
 * answers, a chapter's close with the policy for the years to come, the end of what there is, and the aims. What each says
 * is in sim/chapters.ts and sim/between.ts. Which of them has the screen is settled in front.ts.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useDialog } from './dialog';
import { nameIn } from './familywords';
import { Vignette } from './Vignette';
import { OldWords, YearsBetween } from './parts';
import { Button } from '../lib/Kit';
import { chapterOf, closesAt, openingOf } from '../sim/chapters';
import { headOf, heirOf } from '../sim/family';
import { money } from '../sim/money';
import { finalAim, objectives, type Objective } from '../sim/objectives';
import { comesFirst } from '../sim/aims';
import { yearOf } from '../sim/rules';
import type { GameState } from '../sim/types';

const ORDINAL = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth'];
/** How a chapter went, after its name and by itself. */
export const paragraphs = (text: string) => text.split(/\n\s*\n/).filter(Boolean).map((p, i) => <p key={i}>{p}</p>);

/** How far an aim has got: in silver where it is of silver, and in no figures where there is only the one thing to do. */
const farOn = (o: Objective, [now, need]: [number, number]) => { const n = o.text.includes('£') ? money : String; return need === 1 && now === 0 ? 'Not yet' : `${n(now)} of ${n(need)}`; };

/** Every aim of the chapter in hand, and how far each has got. */
export function AimsList({ state: s, last = true }: { state: GameState; /** With the one it is judged on. */ last?: boolean }) {
  return (
    <ul className="bb-lines" data-testid="aims">
      {objectives(s).map(o => {
        const met = s.chapter.met.includes(o.id);
        const first = met || !last || !s.saga || s.saga.chapter < 2 ? '' : comesFirst(s, o.id);
        return <li key={o.id} className="bb-aim"><span>{o.text}{first && <small className="bb-first">{first}</small>}</span><b data-tone={met ? 'good' : undefined}>{met ? 'Done' : farOn(o, o.at(s))}</b></li>;
      })}
      {last && <li>{finalAim(s)}</li>}
    </ul>
  );
}
/** How many aims there are, and how many are met. */
export const aimsMet = (s: GameState): [number, number] => { const all = objectives(s); return [all.filter(o => s.chapter.met.includes(o.id)).length, all.length]; };

/** At the head of the console: the chapter, how its aims stand, and the next of them. The whole page is behind it. */
export function AimsBox({ state: s, open }: { state: GameState; open: () => void }) {
  const c = chapterOf(s);
  if (!c || s.saga!.done) return null;
  const [met, all] = aimsMet(s);
  const next = objectives(s).find(o => !s.chapter.met.includes(o.id));
  return (
    <button type="button" className="bb-aimsbox" onClick={open} data-testid="aims-open" aria-haspopup="dialog">
      <span className="bb-aimsbox-top"><b>{c.title}</b><span>{met} of {all} aims</span></span>
      <span className="bb-aim"><span>{next ? next.text : finalAim(s)}</span>{next && <b>{farOn(next, next.at(s))}</b>}</span>
    </button>
  );
}

// ---------------------------------------------------------------------------------------------
// The page a chapter opens with.

function Opening({ state: s, on }: { state: GameState; on: ReactNode }) {
  const box = useDialog<HTMLElement>();
  const c = chapterOf(s)!;
  const head = headOf(s);
  const heir = heirOf(s);
  const year = yearOf(s.tick);
  return (
    <section ref={box} className="bb-paper bb-leaf" role="dialog" aria-modal="true" aria-labelledby="opening-title" data-testid="opening">
      <Vignette no={c.no} />
      <h2 id="opening-title">{c.title}</h2>
      <p className="bb-leaf-when">The {ORDINAL[c.no - 1]} chapter, from Lady Day, {c.from}, to {closesAt(c)}</p>
      <div className="bb-prose">{paragraphs(openingOf(s))}</div>
      {head && <p className="bb-leaf-house">Head of the house: {nameIn(s.family!, head)}, aged {year - head.born}. {heir ? `Heir: ${heir.name}, aged ${year - heir.born}.` : 'There is no heir yet.'}</p>}
      <div className="bb-leaf-two">
        <section>
          <h3>Your aims</h3>
          <AimsList state={s} last={false} />
          <p className="bb-last-aim"><b>By the end:</b> {finalAim(s)}</p>
        </section>
        {c.opens.length > 0 && (
          <section>
            <h3>New in this chapter</h3>
            <ul className="bb-opens">{c.opens.map(o => <li key={o}>{o} </li>)}</ul>
          </section>
        )}
      </div>
      {c.no === 1 && <OldWords />}
      {c.note && <details className="bb-note"><summary><span>What is recorded, and what is invented</span></summary>{paragraphs(c.note)}</details>}
      <div className="bb-leaf-foot"><div className="bb-row">{on}</div></div>
    </section>
  );
}

/** The chronicle and then the opening, or either of them read again later. */
export function ChapterPage({ state: s, again, close }: { state: GameState; /** Asked for in the middle of a chapter. */ again?: boolean; close: () => void }) {
  const g = s.saga!;
  const c = chapterOf(s)!;
  const tale = g.tale && g.tale.to === c.from ? g.tale : null;
  const [leaf, setLeaf] = useState<'tale' | 'opening'>(tale && !again ? 'tale' : 'opening');
  const over = useRef<HTMLDivElement>(null);
  useEffect(() => { over.current?.scrollTo(0, 0); }, [leaf]);
  return (
    <div className="bb-over" ref={over}>
      {leaf === 'tale' && tale
        ? <YearsBetween key="tale" t={tale} on={<Button tone="primary" data-testid="to-opening" onClick={() => setLeaf('opening')}>{again ? 'Back to the chapter' : `On to ${c.title}, ${c.from}`}</Button>} />
        : (
          <Opening key="opening" state={s} on={(
            <>
              <Button tone="primary" data-testid="opening-close" onClick={close}>{again ? 'Back to the dale' : 'Begin the chapter'}</Button>
              {tale && <Button data-testid="to-tale" onClick={() => setLeaf('tale')}>{tale.to - tale.from === 1 ? 'The year between' : 'The years between'}</Button>}
            </>
          )} />
        )}
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// While something waits.

/** What waits while the dale is looked at: along the top of the map, with the map live under it. */
export function Waiting({ title, text, label, back }: { title: string; text: string; label: string; back: () => void }) {
  const box = useRef<HTMLElement>(null);
  useEffect(() => { box.current?.querySelector('button')?.focus({ preventScroll: true }); }, []);
  return (
    <section ref={box} className="bb-paused bb-panel bb-waiting" aria-label={title} data-testid="waiting">
      <div role="status"><h2>{title}</h2><p>{text}</p></div>
      <div className="bb-paused-acts"><Button tone="primary" size="small" onClick={back} data-testid="unfold">{label}</Button></div>
    </section>
  );
}

