/**
 * The closing pages of the whole game (sim/lastaccount.ts): how it ended, 1345 against 1485, the heads of the house, each
 * company and what made it, and what is true. It is the page a player shows somebody else, so it is set as a page is, and prints as one.
 */
import { Fragment } from 'react';
import { useDialog } from './dialog';
import { Button } from '../lib/Kit';
import { ENDINGS, endingOf } from '../sim/bosworth';
import { CHAPTERS } from '../sim/chapters';
import { lastAccount } from '../sim/lastaccount';
import { money } from '../sim/money';
import { yearOf } from '../sim/rules';
import { JUDGED } from './Close';
import { PielOffer } from './PielOffer';
import type { GameAction, GameState } from '../sim/types';

const paragraphs = (text: string) => text.split(/\n\s*\n/).filter(Boolean).map((p, i) => <p key={i}>{p}</p>);

export function LastAccountPage({ state: s, act, on, leave }: { state: GameState; act: (a: GameAction) => boolean | void; on: () => void; leave: () => void }) {
  const box = useDialog<HTMLElement>();
  const a = lastAccount(s);
  const e = endingOf(s);
  const past = s.saga!.past;
  // Closed by some other road than the rules know of. Nobody is left in front of nothing.
  if (!a) return (
    <div className="bb-over"><section ref={box} className="bb-card bb-panel" role="dialog" aria-modal="true" aria-labelledby="closing-title" data-testid="last-account">
      <h2 id="closing-title">The story has closed</h2>
      <p>You may carry on in the dale for as long as you like.</p>
      <div className="bb-row"><Button tone="primary" onClick={on} data-testid="carry-on">Carry on in this dale</Button><Button onClick={leave}>Your dales</Button></div>
    </section></div>
  );
  return (
    <div className="bb-over bb-closing-over">
      <article ref={box} className="bb-paper bb-closing" role="dialog" aria-modal="true" aria-labelledby="closing-title" data-testid="last-account">
        <header>
          <p className="bb-closing-kicker">The Stanleys of Dalegarth, 1345 to 1485</p>
          <h2 id="closing-title">{a.title || (e ? ENDINGS[e.key].name : 'The last account')}</h2>
          <div className="bb-closing-lede">{paragraphs(a.text)}</div>
        </header>
        <section aria-labelledby="closing-then">
          <h3 id="closing-then">Then and now</h3>
          <table className="bb-closing-then">
            <thead><tr><td /><th scope="col">1345</th><th scope="col">1485</th></tr></thead>
            <tbody>{a.lines.map(l => { const show = l.pence ? money : String; return <Fragment key={l.name}><tr><th scope="row">{l.name}</th><td>{show(l.then)}</td><td>{show(l.now)}</td></tr>{l.why && <tr className="why"><td colSpan={3}>{l.why}</td></tr>}</Fragment>; })}</tbody>
          </table>
        </section>
        {past.length > 1 && <section aria-labelledby="closing-chapters">
          <h3 id="closing-chapters">The chapters</h3>
          <table className="bb-closing-chapters">
            <thead><tr><td /><th scope="col">Closed</th><th scope="col">Households</th><th scope="col">Judged</th></tr></thead>
            <tbody>{past.map(p => <tr key={p.chapter}><th scope="row">{CHAPTERS[p.chapter - 1].title}</th><td>{yearOf(p.tick)}</td><td>{p.households}</td><td>{JUDGED[p.result]}</td></tr>)}</tbody>
          </table>
        </section>}
        {a.heads.length > 0 && <section aria-labelledby="closing-heads">
          <h3 id="closing-heads">The heads of the house</h3>
          <ol className="bb-closing-heads">{a.heads.map((h, i) => <li key={i}><b>{h.name}</b><span className="years">{h.from} to {h.to || 'this day'}</span><span>{h.text}</span></li>)}</ol>
        </section>}
        {a.companies.length > 0 && <section aria-labelledby="closing-men">
          <h3 id="closing-men">Who went, and who came home</h3>
          <ul className="bb-closing-men">{a.companies.map((c, i) => <li key={i}><b>{c.name}</b><span className="tally" aria-label={`${c.home} of ${c.went} came home`}><i>{c.home}</i> of {c.went} home</span><p>{c.text}</p></li>)}</ul>
        </section>}
        <PielOffer state={s} act={act} />
        <section aria-labelledby="closing-fact" className="bb-closing-fact">
          <h3 id="closing-fact">What became of them in fact</h3>
          {paragraphs(a.fact)}
          <h3>What is recorded, and what is invented</h3>
          {paragraphs(CHAPTERS[7].note)}
        </section>
        <div className="bb-leaf-foot"><div className="bb-row">
          <Button tone="primary" onClick={on} data-testid="carry-on">Carry on in this dale</Button>
          <Button onClick={() => window.print()} data-testid="print">Print this page</Button>
          <Button tone="quiet" onClick={leave}>Your dales</Button>
        </div></div>
      </article>
    </div>
  );
}
