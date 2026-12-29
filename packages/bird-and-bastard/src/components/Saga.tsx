/**
 * The eight chapters on the screen: the page a chapter opens with and the years between before it, a question and its
 * answers, a chapter's close with the policy for the years to come, the end of what there is, and the aims. What each says
 * is in sim/chapters.ts and sim/between.ts. Which of them has the screen is settled in front.ts.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useDialog } from './dialog';
import { nameIn } from './familywords';
import { Vignette } from './Vignette';
import { OldWords } from './OldWords';
import { Button } from '../lib/Kit';
import { answerRefusal, chapterOf, closesAt, openingOf, questionOf } from '../sim/chapters';
import { POLICIES } from '../sim/between';
import { headOf, heirOf } from '../sim/family';
import { money } from '../sim/money';
import { finalAim, objectives, type Objective } from '../sim/objectives';
import { comesFirst } from '../sim/aims';
import { yearOf } from '../sim/rules';
import type { Chronicle, GameState } from '../sim/types';

const ORDINAL = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth'];
/** How a chapter went, after its name and by itself. */
const paragraphs = (text: string) => text.split(/\n\s*\n/).filter(Boolean).map((p, i) => <p key={i}>{p}</p>);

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

type Figure = Chronicle['figures'][number];
/** The figures that are of another house, which are there for whoever asks. */
const theirs = (f: Figure) => f.name.startsWith('Households of ');
/** A figure's reasons, the weightiest first, as an account sets them out: what it was, and what it put on or took off. Anything else that is said of it stays as it is. */
function Reasons({ why }: { why: string }) {
  const l = [...why.matchAll(/(Up|Down) (.+?) by (.+?)\.(?: |$)/g)];
  if (!l.length || l.reduce((n, m) => n + m[0].length, 0) !== why.length) return <>{why}</>;
  return <ul className="bb-reasons">{l.map(m => <li key={m[3]}>{m[3]} <b>{m[1] === 'Up' ? '+' : '−'}{m[2]}</b></li>)}</ul>;
}
function Figures({ t, of }: { t: Chronicle; of: readonly Figure[] }) {
  return (
    <table className="bb-was">
      <thead><tr><td /><th scope="col">{t.from}</th><th scope="col">{t.to}</th><th scope="col">Change</th></tr></thead>
      {of.map(f => {
        const show = f.pence ? money : String;
        const by = f.now - f.was;
        return (
          <tbody key={f.name}>
            <tr><th scope="row">{theirs(f) ? f.name.slice(14).replace(/^t/, 'T') : f.name}</th><td>{show(f.was)}</td><td className="now">{show(f.now)}</td><td>{by === 0 ? 'none' : `${by > 0 ? '+' : '−'}${show(Math.abs(by))}`}</td></tr>
            <tr className="why"><td colSpan={4}><Reasons why={f.why} /></td></tr>
          </tbody>
        );
      })}
    </table>
  );
}

/** The years nobody played, as they are written down: what happened, and each figure with its reason. */
function Between({ t, on }: { t: Chronicle; on: ReactNode }) {
  const still = t.figures.filter(f => !theirs(f) && f.now === f.was);
  const next = t.figures.filter(theirs);
  const box = useDialog<HTMLElement>();
  return (
    <section ref={box} className="bb-paper bb-leaf bb-tale-leaf" role="dialog" aria-modal="true" aria-labelledby="tale-title" data-short={t.lines.length < 4 ? '' : undefined} data-testid="chronicle">
      <h2 id="tale-title">{t.to - t.from === 1 ? 'The year' : 'The years'} between, {t.from} to {t.to}</h2>
      <p>You chose to {POLICIES[t.policy].label.toLowerCase()}. {POLICIES[t.policy].does}</p>
      <div className="bb-tale-two">
        <section>
          <h3>What happened</h3>
          {t.lines.length ? (
            <ol className="bb-years">
              {t.lines.map((l, i) => <li key={i} data-tone={l.tone}><b>{i && t.lines[i - 1].year === l.year ? <span className="kit-sr-only">{l.year}</span> : l.year}</b><span>{l.text}</span></li>)}
            </ol>
          ) : <p>Nothing that anybody wrote down.</p>}
        </section>
        {t.figures.length > 0 && <section>
          <h3>What it came to</h3>
          <Figures t={t} of={t.figures.filter(f => !theirs(f) && f.now !== f.was)} />
          {still.length > 0 && <p className="bb-still"><b>As they were:</b> {still.map(f => `${/^Percy/.test(f.name) ? f.name : f.name.charAt(0).toLowerCase() + f.name.slice(1)}, ${f.pence ? money(f.now) : f.now}`).join('; ')}.</p>}
          {next.length > 0 && <details className="bb-note bb-next"><summary><span>The neighbours’ households</span></summary><Figures t={t} of={next} /></details>}
        </section>}
      </div>
      <div className="bb-leaf-foot"><div className="bb-row">{on}</div></div>
    </section>
  );
}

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
        ? <Between key="tale" t={tale} on={<Button tone="primary" data-testid="to-opening" onClick={() => setLeaf('opening')}>{again ? 'Back to the chapter' : `On to ${c.title}, ${c.from}`}</Button>} />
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
// A question.

export interface Answer { id: string; label: string; does: string; no?: string | null }

/** Things to choose one of, each with what it does. None is chosen for you. */
export function Picks({ of, at, set, label }: { of: readonly Answer[]; at: string | null; set: (id: string) => void; label: string }) {
  return (
    <div className="bb-answers" role="group" aria-label={label}>
      {of.map(a => (
        <button key={a.id} type="button" data-pick={a.id} aria-pressed={at === a.id} disabled={!!a.no} onClick={() => set(a.id)}>
          <b>{a.label}</b>
          <span>{a.does}</span>
          {a.no && <span className="bb-answer-no">{a.no}</span>}
        </button>
      ))}
    </div>
  );
}

/** What is asked of the head of the house. Nothing goes on until it is answered, but the map can be looked over first. */
export function QuestionCard({ title, text, answers, give, fold, testid }: { title: string; text: string; answers: readonly Answer[]; give: (id: string) => void; fold: () => void; testid: string }) {
  const box = useDialog<HTMLElement>();
  const [at, setAt] = useState<string | null>(null);
  return (
    <div className="bb-over">
      <section ref={box} className="bb-card bb-panel bb-question" role="dialog" aria-modal="true" aria-labelledby="question-title" aria-describedby="question-text" data-testid={testid}>
        <h2 id="question-title">{title}</h2>
        <div className="bb-prose" id="question-text">{paragraphs(text)}</div>
        <Picks of={answers} at={at} set={setAt} label="Your answer" />
        <div className="bb-card-foot">
          <Button tone="primary" disabled={at === null} onClick={() => at && give(at)} data-testid="answer">Give this answer</Button>
          <Button tone="quiet" onClick={fold} data-testid="fold">Look at the dale first</Button>
        </div>
      </section>
    </div>
  );
}

/** The question the chapter asks, from the rules. */
export function ChapterQuestion({ state: s, give, fold }: { state: GameState; give: (id: string) => void; fold: () => void }) {
  const q = questionOf(s);
  if (!q) return null;
  return <QuestionCard testid="question" title={q.title} text={q.text} answers={q.choices.map(c => ({ ...c, no: answerRefusal(s, s.saga!.ask!.id, c.id) }))} give={give} fold={fold} />;
}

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

