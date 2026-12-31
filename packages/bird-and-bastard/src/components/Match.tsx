/**
 * Rivals on the screen (dalegarth-design.md, D11): the standing, which is always in reach and never in the way, what would decide the match, the
 * bargains, and its last page. The land and the other houses are in MatchLand.tsx. Every figure and refusal is the rules' own (sim/online.ts), and
 * is read from a view in which whoever is looking is house 0: so one screen serves a match alone and every seat of one between people.
 */
import { useState, type ReactNode } from 'react';
import { Button } from '../lib/Kit';
import { BusyLabel } from '../lib/Loading';
import { useDales } from '../hooks/useDales';
import { useDialog } from './dialog';
import { Tabs } from './Family';
import { Bargains, type Deal } from './Bargain';
import { when } from './Panels';
import { SideMark } from './warwords';
import { gapOf, known, leftOf, placeOf, placed, standingOf } from './matchwords';
import { endsAt, howItEnded, offersTo, whatDecides, type Rank } from '../sim/online';
import { money } from '../sim/money';
import { yearOf } from '../sim/rules';
import type { GameAction, GameState } from '../sim/types';

const many = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;
interface Order { state: GameState; act: (a: GameAction) => boolean | void }

/** At the head of the console, where a chapter's aims stand in the story. */
export function StandingBox({ state: s, open }: { state: GameState; open: () => void }) {
  const waits = offersTo(s).length;
  return (
    <button type="button" className="bb-aimsbox bb-standbox" onClick={open} data-testid="standing-open">
      <span className="bb-aimsbox-top"><b>The match</b><span>{placeOf(s).words}</span></span>
      <span className="bb-aim"><span>{gapOf(s)}</span><b>{s.rivals!.over ? 'Over' : `${leftOf(s, true)} left`}</b></span>
      {waits > 0 && <span className="bb-stand-offer"><i className="bb-lamp" data-tone="bad" aria-hidden="true" />{waits === 1 ? 'An offer waits for your answer' : `${waits} offers wait for your answer`}</span>}
    </button>
  );
}
/** The same on a phone, in the bar with the date: the year, and the place you are in. */
export function MatchWhen({ state: s, open }: { state: GameState; open: () => void }) {
  const waits = offersTo(s).length;
  return (
    <button type="button" className="bb-when bb-when-aims" data-testid="when" data-waits={waits || undefined} onClick={open} aria-label={`${when(s.tick)}. ${placeOf(s).words} in the match. ${gapOf(s)}.${waits ? ` ${many(waits, 'offer')} ${waits === 1 ? 'waits' : 'wait'} for your answer.` : ''}`}>
      <span>{when(s.tick)}</span><small>{placeOf(s).words}</small>{waits > 0 && <i className="bb-lamp" data-tone="bad" aria-hidden="true" />}
    </button>
  );
}

function Standing({ s, r, at }: { s: GameState; r: Rank; /** Its place, in words. */ at: string }) {
  const x = s.rivals!.seats[r.house];
  return (
    <li className="bb-stand" data-mine={r.house === 0 ? '' : undefined} data-out={r.in ? undefined : ''}>
      <span className="bb-stand-at">{r.in ? at : 'Out'}</span>
      <span className="bb-stand-who"><SideMark side={r.house} size={16} /> <b>{r.name}</b>{r.house === 0 ? ' (you)' : x.name ? ` (${x.name})` : ''}{x.left ? ', left to the computer' : x.failed ? ', nobody left' : ''}</span>
      <b className="bb-stand-land">{money(r.land)}</b>
      <span className="bb-stand-bar" role="img" aria-label={`${r.share} in 100 of the valley`}><i style={{ width: `${Math.min(100, r.share)}%` }} /></span>
      <small>{r.share} in 100 of the valley, {many(r.manors, 'manor')}, {many(r.households, 'household')}</small>
    </li>
  );
}
function StandingTab({ s }: { s: GameState }) {
  const told = s.rivals!.told.slice().reverse();
  const end = yearOf(endsAt(s.setup.rivals!));
  return (
    <>
      <h2 id="match-title">The standing</h2>
      <p data-testid="decides">{whatDecides(s)}</p>
      <ol className="bb-stands" data-testid="ranking">{standingOf(s).map((r, i, rows) => <Standing key={r.house} s={s} r={r} at={placed(rows, i)} />)}</ol>
      <p className="bb-soft">The mark on each bar is half the valley. {s.rivals!.over ? '' : `${leftOf(s)} to go, to Michaelmas ${end}. `.replace(/^./, c => c.toUpperCase())}Level for land, the house with more households has it, and then the one with more silver. Land let on a lease counts for whoever let it.</p>
      <h3>Said in the valley</h3>
      <ul className="bb-lines" data-testid="told">
        {told.length === 0 && <li>Nobody has struck a bargain, gone to law or broken his word yet.</li>}
        {told.map((x, i) => <li key={`${x.tick}/${i}`} data-mine={x.who.includes(0) ? '' : undefined}>{x.text} <span className="bb-soft">{when(x.tick)}</span></li>)}
      </ul>
    </>
  );
}

export function MatchPanel({ state: s, act, first, deal, look }: Order & { /** The half to open at: a bargain asked for on another panel comes with its terms begun. */ first: 'standing' | 'bargains'; deal: Deal | null; look: (manor: number) => void }) {
  const [tab, setTab] = useState(first);
  const waits = offersTo(s).length > 0;
  return (
    <>
      <Tabs label="What to look at" of={[{ id: 'standing', name: 'The standing' }, { id: 'bargains', name: 'Bargains', bad: waits }]} at={tab} set={setTab} />
      {tab === 'standing' ? <StandingTab s={s} /> : <Bargains state={s} act={act} deal={deal} look={look} />}
    </>
  );
}

// ---------------------------------------------------------------------------------------------
// The last page.

const WAYS = ['walled', 'bought', 'leased', 'married', 'won', 'taken'] as const;
const WAY_NAME: Record<(typeof WAYS)[number], string> = { walled: 'Walled in', bought: 'Bought', leased: 'Leased', married: 'By marriage', won: 'Won at law', taken: 'By the sword' };
function verdict(s: GameState): string {
  const e = s.rivals!.over;
  if (!e) return 'Your house is gone';
  if (e.winner === 0) return 'The match is yours';
  if (e.winner > 0) return `${known(s, e.winner).split(',')[0]} has won`;
  return e.shared.includes(0) ? 'The match is shared, and you have a share in it' : e.shared.length ? 'The match is shared' : 'Nobody has won';
}
/** The foot of the last sheet for whoever plays by himself: another match on the same terms and other ground, and the ways out. */
function PlayAgain({ state: s, go, children }: { state: GameState; go: (id: string) => void; children: ReactNode }) {
  const { createGame, error } = useDales(false);
  const [busy, setBusy] = useState(false);
  const begin = async () => {
    setBusy(true);
    // No seed is given, so it has one of its own.
    const id = await createGame(s.name, s.setup);
    if (id) go(id); else setBusy(false);
  };
  return (
    <div className="bb-leaf-foot">
      {error && !busy && <p role="alert" className="bb-error">{error}</p>}
      <div className="bb-row bb-again">
        <Button tone="primary" onClick={begin} disabled={busy} data-testid="match-again">{busy ? <BusyLabel>Settling</BusyLabel> : error ? 'Try again' : 'Play again'}</Button>
        {children}
      </div>
    </div>
  );
}
/** Who won, by what, and the four houses side by side. */
export function MatchEnd({ state: s, close, leave, foot, again, look = 'Look at the valley' }: { look?: string; /** Goes to a match begun after this one. Left out at a table of people, where another match is for all of them to agree on. */ again?: (id: string) => void; state: GameState; /** Look at the valley as it was left. */ close: () => void; leave: () => void; /** What else is to be said, at a table of people. */ foot?: ReactNode }) {
  const box = useDialog<HTMLElement>();
  const rows = standingOf(s);
  const v = s.rivals!;
  const ways = (
    <>
      <Button tone={again ? undefined : 'primary'} onClick={leave} data-testid="match-leave">Back to your dales</Button>
      <Button onClick={close} data-testid="match-look">{look}</Button>
    </>
  );
  const gained = (i: number) => (i ? v.seats[i].own!.gained : s.realm!.gained);
  const any = WAYS.filter(w => rows.some(r => gained(r.house)[w]));
  return (
    <div className="bb-over">
      <article ref={box} className="bb-paper bb-leaf bb-matchend" role="dialog" aria-modal="true" aria-labelledby="match-end" data-testid="match-end">
        <p className="bb-leaf-when">Rivals, 1345 to {yearOf(v.over?.tick ?? s.tick)}</p>
        <h2 id="match-end">{verdict(s)}</h2>
        <p className="bb-matchend-how">{v.over ? howItEnded(s) : 'The last of your people have gone, and there is nobody to play for you.'}</p>
        <div className="bb-scroll" tabIndex={0} role="group" aria-label="The four houses side by side">
          <table>
            <thead><tr><td />{rows.map((r, i) => <th key={r.house} scope="col"><SideMark side={r.house} size={14} /> <b>{r.name}</b><small>{r.house === 0 ? 'You' : r.player || 'Computer'}</small><small>{r.in ? placed(rows, i) : v.seats[r.house].left ? 'Left' : 'Gone'}</small></th>)}</tr></thead>
            <tbody>
              <tr className="t"><th scope="row">Land</th>{rows.map(r => <td key={r.house}>{money(r.land)}</td>)}</tr>
              <tr><th scope="row">Share, in 100</th>{rows.map(r => <td key={r.house}>{r.share}</td>)}</tr>
              <tr><th scope="row">Manors</th>{rows.map(r => <td key={r.house}>{r.manors}</td>)}</tr>
              <tr><th scope="row">Households</th>{rows.map(r => <td key={r.house}>{r.households}</td>)}</tr>
              {any.length > 0 && <tr className="bb-matchend-by"><th scope="row" colSpan={rows.length + 1}>Manors gained</th></tr>}
              {any.map(w => <tr key={w}><th scope="row">{WAY_NAME[w]}</th>{rows.map(r => <td key={r.house}>{gained(r.house)[w] || ''}</td>)}</tr>)}
            </tbody>
          </table>
        </div>
        {v.told.length > 0 && (
          <details className="bb-note"><summary><span>What was said in the valley</span></summary><ul className="bb-lines">{v.told.slice().reverse().map((x, i) => <li key={i}>{x.text} <span className="bb-soft">{when(x.tick)}</span></li>)}</ul></details>
        )}
        {foot}
        {again ? <PlayAgain state={s} go={again}>{ways}</PlayAgain> : <div className="bb-leaf-foot"><div className="bb-row">{ways}</div></div>}
      </article>
    </div>
  );
}
