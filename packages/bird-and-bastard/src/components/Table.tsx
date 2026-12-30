/** A table of people round a match (pages/OnlineTable.tsx): the strip that says who is there, and the pages that take the screen: the way out, and a match that cannot go on. */
import { useEffect, useState } from 'react';
import { Button } from '../lib/Kit';
import { useDialog } from './dialog';
import { SideMark } from './warwords';
import type { TableLink } from '../online/tableLink';
import { CLOSE_OUT_MS } from '../sim/onlineMatch';

/** How long until the relay closes out whoever the table waits for: "4:12". */
export function countdown(since: number | null): string {
  const left = Math.max(0, CLOSE_OUT_MS - (since === null ? 0 : Date.now() - since));
  const sec = Math.ceil(left / 1000);
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
}
export const said = (l: readonly string[]) => (l.length < 2 ? l[0] ?? '' : `${l.slice(0, -1).join(', ')} and ${l[l.length - 1]}`);

/** In the order of the seats: a name, and whether he is there. */
export interface Sitter { seat: number; name: string; house: number; how: 'here' | 'away' | 'left' }

export function TableBar({ link, sitters, note, called, pace }: { link: TableLink; sitters: Sitter[]; note: string | null; /** Who has been emailed that the table waits. */ called: string[]; /** Whose pace it is, where it is not yours. */ pace: string | null }) {
  // The countdown goes on though nothing else moves while the table waits.
  const [, tick] = useState(0);
  const waiting = link.status === 'waiting';
  useEffect(() => { if (!waiting) return; const t = window.setInterval(() => tick(n => n + 1), 1000); return () => window.clearInterval(t); }, [waiting]);
  const away = link.missing.map(i => sitters[i]?.name ?? 'somebody');
  const still = called.filter(n => away.includes(n));
  const said1 = link.status === 'connecting' ? (link.sat ? 'The line to the table is down. Trying again.' : 'Sitting down at the table.')
    : waiting ? `Waiting for ${said(away)}.`
    : link.status === 'desync' ? 'The match has gone out of step, and has stopped.'
    : link.status === 'refused' ? link.reason
    : link.status === 'ended' ? 'The match is over.'
    : link.behind > 100 ? 'Catching up with the table.'
    : link.clock?.pausedBy != null ? `${link.clock.pausedBy === link.seat ? 'You have' : `${sitters[link.clock.pausedBy].name} has`} stopped the clock.`
    : pace ?? 'Everybody is at the table.';
  return (
    <div className="bb-tablebar bb-oak" data-testid="table-bar" data-status={link.status} data-more={link.behind > 100 || link.clock?.pausedBy != null ? '' : undefined}>
      <p><i className="bb-lamp" data-tone={link.status === 'playing' || link.status === 'ended' ? 'good' : 'bad'} aria-hidden="true" /><span role="status">{said1}</span>
        {waiting && <span className="bb-table-soft"> Without {away.length > 1 ? 'them' : 'him'} the match goes on in <b>{countdown(link.waitingSince)}</b>, and the computer has {away.length > 1 ? 'their houses' : 'his house'}.{still.length ? ` ${said(still)} ${still.length > 1 ? 'have' : 'has'} been emailed.` : ''}</span>}
        {link.inFlight > 0 && link.status === 'playing' && <span className="bb-table-soft"> {link.inFlight === 1 ? 'An order is on its way.' : `${link.inFlight} orders are on their way.`}</span>}
      </p>
      <ul aria-label="At the table">
        {sitters.map(x => <li key={x.seat} data-how={x.how}><SideMark side={x.house} size={13} /> {x.name}{x.house === 0 ? ' (you)' : ''}{x.how === 'left' ? <small> left</small> : x.how === 'away' ? <small> away</small> : null}</li>)}
      </ul>
      {note && <p className="bb-table-note" role="alert">{note}</p>}
    </div>
  );
}

/** The way out, and how each of them is taken. */
export function LeaveSheet({ pauses, over, back, rise, leave }: { /** Pauses you have left. */ pauses: number; /** You have nothing more to lose by it: the match is over, or your house is gone and the match is not. */ over: 'match' | 'house' | null; back: () => void; rise: () => void; leave: () => void }) {
  const box = useDialog<HTMLElement>();
  const [sure, setSure] = useState(false);
  return (
    <div className="bb-over">
      <section ref={box} className="bb-card bb-panel" role="dialog" aria-modal="true" aria-labelledby="table-out" data-testid="table-out">
        <h2 id="table-out">The table</h2>
        {over === 'match' ? <p>The match is over. This browser’s word on how it ended goes to the portal, whether this page is open or not, and how it was settled is told here.</p> : over === 'house' ? <p>Your house is gone from the match, and the others play on without waiting for you. You may go and come back as you like, to look on, and how it ends is told at this table. Nothing is given up by going.</p> : <>
        <p>The clock does not stop for this page: the others play on. Pause stops it for everybody, for a minute at the most. You have {pauses === 0 ? 'no pauses' : pauses === 1 ? 'one pause' : `${pauses} pauses`} left.</p>
        <p><b>To stop for the day</b>, all go together. The match is kept every half year of play, and goes on from there when you are all back.</p>
        <p><b>If the others play on</b>, your seat is kept for five minutes while they wait. After that the computer has your house, and you cannot win.</p></>}
        {sure ? (
          <div className="bb-callout" data-bad="">
            <p>{over === 'match' ? 'Leave for good? Your word on how it ended goes with you, unless everybody’s last page says the same, and you cannot win.' : over === 'house' ? 'Leave for good? You cannot come back to look on, and how it ended is told here all the same.' : 'Leave for good? The computer has your house from this moment, and it cannot win.'}</p>
            <div className="bb-row"><Button tone="danger" onClick={leave} data-testid="table-leave-sure">Leave for good</Button><Button onClick={() => setSure(false)}>Stay</Button></div>
          </div>
        ) : null}
        <div className="bb-card-foot">
          <Button tone="primary" onClick={back} data-testid="table-back">{over ? 'Stay and look' : 'Back to the match'}</Button>
          <Button onClick={rise} data-testid="table-rise">{over === 'match' ? 'Back to your dales' : 'Go to your dales, and come back'}</Button>
          {!sure && <Button tone="quiet" onClick={() => setSure(true)} data-testid="table-leave">Leave for good</Button>}
        </div>
      </section>
    </div>
  );
}

/** Another browser says that the match has ended, and this one does not agree with it: his word is never taken for this seat's without being asked. */
export function WordSheet({ who, won, mine, agree, stay }: { who: string; /** What it says, as a sentence's end: "that Ann has won". */ won: string; /** What this browser makes of it, or null while the match goes on here. */ mine: string | null; agree: () => void; stay: () => void }) {
  const box = useDialog<HTMLElement>();
  return (
    <div className="bb-over">
      <section ref={box} className="bb-card bb-panel" role="dialog" aria-modal="true" aria-labelledby="table-word-title" data-testid="table-differs">
        <h2 id="table-word-title">{who}’s browser says that the match is over</h2>
        <p>It says {won}. {mine ? `This browser has it ${mine}.` : 'Here it is still being played, and nobody waits for that seat any more.'}</p>
        <p>The result stands when every browser still playing says the same. If they differ, nobody is credited.</p>
        <div className="bb-card-foot">
          <Button tone="primary" onClick={stay} data-testid="table-differ">{mine ? 'Say what this browser has' : 'Play on'}</Button>
          <Button onClick={agree} data-testid="table-agree">Agree with {who}</Button>
        </div>
      </section>
    </div>
  );
}

/** A match that cannot go on here: said plainly, with what becomes of it. */
export function StopSheet({ why, leave, look, again }: { why: 'desync' | string; leave: () => void; look: () => void; /** Sit down again, where that may help. */ again?: () => void }) {
  const box = useDialog<HTMLElement>();
  const step = why === 'desync';
  return (
    <div className="bb-over">
      <section ref={box} className="bb-card bb-panel" role="dialog" aria-modal="true" aria-labelledby="table-stop" data-testid="table-stop" data-why={step ? 'desync' : 'refused'}>
        <h2 id="table-stop">{step ? 'The match has gone out of step' : 'You are not at the table'}</h2>
        {step ? (
          <>
            <p>Every browser at the table works the match out for itself, and two of them no longer have the same valley. It cannot go on from here. It is a fault in the game, and nobody’s doing.</p>
            <p>Nobody has won, and nobody has lost. If you have a moment, tell us that it happened, and about when.</p>
          </>
        ) : <p>{why}</p>}
        <div className="bb-card-foot">
          {again && <Button tone="primary" onClick={again} data-testid="table-again">Sit down here</Button>}
          <Button tone={again ? undefined : 'primary'} onClick={leave} data-testid="table-stop-leave">Back to your dales</Button>
          <Button onClick={look}>Look at the valley</Button>
          {step && <a className="kit-btn kit-btn--quiet" href="/thrash-margin/feedback" target="_blank" rel="noreferrer">Tell us</a>}
        </div>
      </section>
    </div>
  );
}
