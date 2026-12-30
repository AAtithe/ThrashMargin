/**
 * The ninth chapter's own pages (sim/piel.ts): the landing, where it is settled who hides and who stands, and the last page of all, which sets 1485 beside 1487.
 * Its questions are asked as any others are (Asking.tsx), its field is fought on the field's screen, and what goes on to it is PielOffer.tsx.
 */
import { Fragment, useState } from 'react';
import { useDialog } from './dialog';
import { Bar, Counter, many } from './menpicker';
import { MoreBelow } from './morebelow';
import { Button } from '../lib/Kit';
import { CHAPTERS, whyJudged } from '../sim/chapters';
import { STAND_LEAST, CARRIES } from '../sim/pielrules';
import { hiding, landingOf } from '../sim/piel';
import { closedOn, pielAccount } from '../sim/pielaccount';
import { money } from '../sim/money';
import { yearOf } from '../sim/rules';
import { JUDGED } from './Close';
import type { GameAction, GameState } from '../sim/types';

const paragraphs = (text: string) => text.split(/\n\s*\n/).filter(Boolean).map((p, i) => <p key={i}>{p}</p>);

/** Who hides, and who stands. It waits as a question does, and what each choice comes to is said before it is made. */
export function LandingPage({ state: s, act, fold }: { state: GameState; act: (a: GameAction) => boolean | void; fold: () => void }) {
  const l = landingOf(s);
  const [hide, setHide] = useState(Math.min(Math.floor(l.ready / 2), Math.ceil(l.food / CARRIES)));
  const box = useDialog<HTMLElement>();
  const h = hiding(s, hide);
  const line = h.line >= STAND_LEAST;
  const at = h.seat ? `, ${h.seat} of them the men at arms, who are always there` : '';
  return (
    <div className="bb-over">
      <section ref={box} className="bb-paper bb-leaf bb-muster" role="dialog" aria-modal="true" aria-labelledby="landing-title" data-testid="landing">
        <h2 id="landing-title">Who hides, and who stands?</h2>
        <p className="bb-leaf-when">5 June 1487</p>
        <div className="bb-prose">
          <p>An army came ashore in Furness yesterday: Germans and Irish, in a great many ships, with the Earl of Lincoln, Lord Lovell, and a boy they call King Edward. Sir Thomas Broughton has gone with them.</p>
          <p>They have gone east, to York, and will not come by here. But they are thousands, and have to eat, and some of Broughton’s people know the way over the fell. There will be a company of them at your ford the day after tomorrow, asking for corn.</p>
          <p>{l.ready ? `You can get ${many(l.ready, 'man', 'men')} together in the time. Whoever is carrying oatmeal up to the fell is not standing at the ford.` : 'There is nobody to be got together in the time.'}{l.away ? ` Your ${l.away} men who went to the Earl are at Lathom, and no use to you.` : ''}</p>
        </div>
        {l.ready > 0 && <>
          <div className="bb-landing">
            <label htmlFor="landing-hide">Men to hide and drive</label>
            <Counter label="men to hide and drive" value={hide} most={l.ready} onChange={setHide} testid="landing-hide" />
            <input id="landing-hide" type="range" min={0} max={l.ready} value={hide} onChange={e => setHide(Number(e.target.value))} aria-valuetext={`${hide} hide, ${h.stand} stand`} />
          </div>
          <div className="bb-row"><Button size="small" onClick={() => setHide(l.ready)}>All of them hide</Button><Button size="small" onClick={() => setHide(Math.floor(l.ready / 2))}>Half and half</Button><Button size="small" onClick={() => setHide(0)}>All of them stand</Button></div>
        </>}
        <dl className="bb-stood bb-landing-sum" role="status" data-testid="landing-sum">
          <div><dt>Up to the fell</dt><dd><b>{many(h.hidden, 'load')}</b><small>{hide ? `A load to a man${h.ponies ? `, and ${h.ponies === 1 ? 'the pony driven' : `${h.ponies} ponies driven`} up besides` : ''}. ${h.spoilt ? `About ${h.spoilt} will be spoilt.` : 'Little of it will be spoilt.'}` : 'Nobody is carrying.'}</small></dd></div>
          <div><dt>Left to be found</dt><dd><b>{many(h.found, 'load')}</b><Bar share={l.food ? h.found / l.food : 0} label={`${h.found} loads of ${l.food} are left where they can be found`} tone={h.found * 2 > l.food ? 'bad' : 'good'} /><small>{h.asked ? `They would ask to buy ${h.asked}, or take ${h.taken}.` : 'It is not enough for them to ask about.'}</small></dd></div>
          <div><dt>At the ford</dt><dd><b data-testid="landing-line">{many(line ? h.line : h.stand, 'man', 'men')}</b><small>{line ? `They would stand${at}.${h.stand + h.seat > h.line ? ` There are not the arms or the ponies for ${many(h.stand + h.seat - h.line, 'other', 'others')}.` : ''}` : `It wants ${STAND_LEAST} at the least, with something in their hands, to hold it.`}</small></dd></div>
        </dl>
        <p className="bb-soft">Nothing more is settled today. When they come you may sell to them, hold the ford, shut the door, or go with them.</p>
        <div className="bb-leaf-foot">{l.ready > 0 && <MoreBelow box={box} find=".bb-landing-sum > :last-child">Who hides, and who would stand, is below</MoreBelow>}<div className="bb-row">
          <Button tone="primary" onClick={() => act({ type: 'LANDING', hide })} data-testid="landing-go">{hide ? `Send ${many(hide, 'man', 'men')} up` : 'Hide nothing'}</Button>
          <Button tone="quiet" onClick={fold} data-testid="fold">Look at the dale first</Button>
        </div></div>
      </section>
    </div>
  );
}

export function PielAccountPage({ state: s, on, leave }: { state: GameState; on: () => void; leave: () => void }) {
  const box = useDialog<HTMLElement>();
  const a = pielAccount(s)!;
  const past = s.saga!.past;
  const c = CHAPTERS[8];
  // The figures are of the day it was begun, which for a dale carried on is not 1485.
  const began = yearOf(s.saga!.coda!.from);
  return (
    <div className="bb-over bb-closing-over">
      <article ref={box} className="bb-paper bb-closing" role="dialog" aria-modal="true" aria-labelledby="closing-title" data-testid="piel-account" data-ending={a.key}>
        <header>
          <p className="bb-closing-kicker">Piel. {closedOn()}</p>
          <h2 id="closing-title">{a.title}</h2>
          <div className="bb-closing-lede">{paragraphs(a.text)}</div>
        </header>
        <p className="bb-verdict" data-result={past[past.length - 1].result}><b>{JUDGED[past[past.length - 1].result]}</b> <span>{whyJudged(s)}</span></p>
        <section aria-labelledby="closing-then">
          <h3 id="closing-then">Then and now</h3>
          <table className="bb-closing-then">
            <thead><tr><td /><th scope="col">{began}</th><th scope="col">1487</th></tr></thead>
            <tbody>{a.lines.map(l => { const show = l.pence ? money : String; return <Fragment key={l.name}><tr><th scope="row">{l.name}</th><td>{show(l.then)}</td><td>{show(l.now)}</td></tr>{l.why && <tr className="why"><td colSpan={3}>{l.why}</td></tr>}</Fragment>; })}</tbody>
          </table>
        </section>
        <section aria-labelledby="closing-friends">
          <h3 id="closing-friends">What they think of you</h3>
          <table className="bb-closing-then">
            <thead><tr><td /><th scope="col">{began}</th><th scope="col">1487</th></tr></thead>
            <tbody>{a.friends.map(f => <Fragment key={f.name}><tr><th scope="row">{f.name}</th><td>{f.then}</td><td>{f.now}</td></tr><tr className="why"><td colSpan={3}>{f.text ? `The last he heard: ${f.text.charAt(0).toLowerCase()}${f.text.slice(1)}.` : 'He has heard nothing of you since.'}</td></tr></Fragment>)}</tbody>
          </table>
        </section>
        {a.companies.length > 0 && <section aria-labelledby="closing-men">
          <h3 id="closing-men">Who went, and who came home</h3>
          <ul className="bb-closing-men">{a.companies.map((x, i) => <li key={i}><b>{x.name}</b><span className="tally" aria-label={`${x.home} of ${x.went} came home`}><i>{x.home}</i> of {x.went} home</span><p>{x.where}</p></li>)}</ul>
        </section>}
        <section aria-labelledby="closing-chapters">
          <h3 id="closing-chapters">The chapters</h3>
          <table className="bb-closing-chapters">
            <thead><tr><td /><th scope="col">Closed</th><th scope="col">Households</th><th scope="col">Judged</th></tr></thead>
            <tbody>{past.map(p => <tr key={p.chapter}><th scope="row">{CHAPTERS[p.chapter - 1].title}</th><td>{yearOf(p.tick)}</td><td>{p.households}</td><td>{JUDGED[p.result]}</td></tr>)}</tbody>
          </table>
        </section>
        <section aria-labelledby="closing-fact" className="bb-closing-fact">
          <h3 id="closing-fact">What became of them in fact</h3>
          {a.fact.map(f => <Fragment key={f.name}><h4>{f.name}</h4>{paragraphs(f.text)}</Fragment>)}
          <h3>What is recorded, and what is invented</h3>
          {paragraphs(c.note)}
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
