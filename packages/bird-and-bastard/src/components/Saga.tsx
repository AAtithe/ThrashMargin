/**
 * The seven chapters on the screen: the page a chapter opens with and the years between before it, a question and its
 * answers, a chapter's close with the policy for the years to come, the end of what there is, and the aims. What each says
 * is in sim/chapters.ts and sim/between.ts. Which of them has the screen is settled in front.ts.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useDialog } from './dialog';
import { nameIn } from './Family';
import { Vignette } from './Vignette';
import { Button, LiveRegion } from '../lib/Kit';
import { BusyLabel } from '../lib/Loading';
import { CHAPTERS, answerRefusal, chapterOf, openingOf, questionOf, whyJudged } from '../sim/chapters';
import { POLICIES } from '../sim/between';
import { headOf, heirOf } from '../sim/family';
import { money } from '../sim/money';
import { finalAim, objectives, type Objective } from '../sim/objectives';
import { yearOf } from '../sim/rules';
import type { Chronicle, GameState, Policy, Result } from '../sim/types';

const ORDINAL = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh'];
/** How a chapter went, after its name and by itself. */
export const JUDGED: Record<Result, string> = { thriving: 'Thriving', held: 'Held', faded: 'Faded', lost: 'Lost' };
const paragraphs = (text: string) => text.split(/\n\s*\n/).filter(Boolean).map((p, i) => <p key={i}>{p}</p>);

/** How far an aim has got: in silver where it is of silver, and in no figures where there is only the one thing to do. */
const farOn = (o: Objective, [now, need]: [number, number]) => { const n = o.text.includes('£') ? money : String; return need === 1 && now === 0 ? 'Not yet' : `${n(now)} of ${n(need)}`; };

/** Every aim of the chapter in hand, and how far each has got. */
export function AimsList({ state: s, last = true }: { state: GameState; /** With the one it is judged on. */ last?: boolean }) {
  return (
    <ul className="bb-lines" data-testid="aims">
      {objectives(s).map(o => {
        const met = s.chapter.met.includes(o.id);
        return <li key={o.id} className="bb-aim"><span>{o.text}</span><b data-tone={met ? 'good' : undefined}>{met ? 'Done' : farOn(o, o.at(s))}</b></li>;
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
      <p className="bb-leaf-when">The {ORDINAL[c.no - 1]} chapter, from Lady Day {c.from} to {c.to}</p>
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
function Picks({ of, at, set, label }: { of: readonly Answer[]; at: string | null; set: (id: string) => void; label: string }) {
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

// ---------------------------------------------------------------------------------------------
// A chapter's close, and the last page.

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
  const go = () => {
    if (once.current || !policy) return;
    once.current = true;
    setTurning(true);
    // The word that it is under way is on the screen before the work begins, for the work holds up everything else.
    window.requestAnimationFrame(() => window.setTimeout(() => {
      turn(policy);
      // Still here a moment after: it was refused, and may be asked for again.
      window.setTimeout(() => { once.current = false; setTurning(false); }, 400);
    }, 60));
  };
  const figure = (name: string, now: string, was?: string) => <div key={name}><dt>{name}</dt><dd><b>{now}</b>{was !== undefined && <small>{was} in {yearOf(before!.tick)}</small>}</dd></div>;
  return (
    <div className="bb-over">
      <section ref={box} className="bb-paper bb-leaf" role="dialog" aria-modal="true" aria-labelledby="close-title" aria-busy={turning} data-testid="close">
        <h2 id="close-title">{c.title}: the chapter closes</h2>
        <p className="bb-leaf-when">Lady Day, {c.to}</p>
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
        <h3>What will the house put first until {next.from}?</h3>
        <p>{next.from - c.to === 1 ? 'One year passes' : `${next.from - c.to} years pass`} before {next.title}. This is the one order you leave the dale.</p>
        <Picks label="What to put first" at={policy} set={id => !turning && setPolicy(id as Policy)} of={(Object.keys(POLICIES) as Policy[]).map(p => ({ id: p, ...POLICIES[p] }))} />
        <div className="bb-leaf-foot">
          <div className="bb-row">
            <Button tone="primary" disabled={!policy} aria-disabled={turning || undefined} onClick={go} data-testid="turn">{turning ? <BusyLabel>Turning to {next.from}</BusyLabel> : `Turn to ${next.from}`}</Button>
            {!turning && <Button tone="quiet" onClick={fold} data-testid="fold">Look at the dale</Button>}
          </div>
          <LiveRegion message={turning ? `Going on to ${next.from}.` : ''} nonce={turning ? 1 : 0} politeness="assertive" />
        </div>
      </section>
    </div>
  );
}

/** After the seventh: what there is has been told, and what there is not is said plainly. */
export function LastPage({ state: s, on, leave }: { state: GameState; on: () => void; leave: () => void }) {
  const box = useDialog<HTMLElement>();
  const g = s.saga!;
  const c = CHAPTERS[CHAPTERS.length - 1];
  const past = g.past[g.past.length - 1];
  return (
    <div className="bb-over">
      <section ref={box} className="bb-paper bb-leaf" role="dialog" aria-modal="true" aria-labelledby="last-title" data-testid="last-page">
        <h2 id="last-title">Lady Day, {c.to}</h2>
        <p className="bb-leaf-when">{c.title}, the last chapter there is, has closed</p>
        <p className="bb-verdict" data-result={past.result}><b>{JUDGED[past.result]}</b> <span>{whyJudged(s)}</span></p>
        <div className="bb-scroll">
          <table className="bb-chapters">
            <thead><tr><th scope="col">Chapter</th><th scope="col">Closed</th><th scope="col">Judged</th><th scope="col">Households</th><th scope="col" className="wide">Manors</th><th scope="col" className="wide">Silver</th></tr></thead>
            <tbody>{g.past.map(p => <tr key={p.chapter}><td>{CHAPTERS[p.chapter - 1].title}</td><td>{yearOf(p.tick)}</td><td>{JUDGED[p.result]}</td><td>{p.households}</td><td className="wide">{p.manors}</td><td className="wide">{money(p.silver)}</td></tr>)}</tbody>
          </table>
        </div>
        <h3>The road to Bosworth</h3>
        <p>What comes next is the summer of 1485, when the king and Henry Tudor both send to the Stanleys for men. That part of the game has not been made yet, so the story stops here, a year short of the battle.</p>
        <p>The dale does not stop. You may carry on in it for as long as you like, with your family, your neighbours and your land as they are, and no more aims or questions.</p>
        <div className="bb-leaf-foot">
          <div className="bb-row">
            <Button tone="primary" onClick={on} data-testid="carry-on">Carry on in this dale</Button>
            <Button onClick={leave}>Your dales</Button>
          </div>
        </div>
      </section>
    </div>
  );
}

/** A year, and the chapter it belongs to, for the saves list. */
export const chapterWord = (s: GameState): string | null => {
  const c = chapterOf(s);
  return !c ? null : s.saga!.done ? 'All seven chapters' : `Chapter ${c.no}, ${c.title}`;
};
