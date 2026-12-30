/** What is asked of the head of the house, and the answers. The first of it comes years into a dale, so it is fetched soon after the game and not with it. */
import { useEffect, useRef, useState } from 'react';
import { useDialog } from './dialog';
import { MoreBelow } from './morebelow';
import { paragraphs } from './Saga';
import { Button } from '../lib/Kit';
import { answerRefusal, questionOf } from '../sim/chapters';
import type { GameState } from '../sim/types';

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
          <MoreBelow box={box} find=".bb-answers button:last-child">There is another answer below</MoreBelow>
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
