/**
 * The cards on a scroll: the charter (`Scroll`) every modal is drawn on, the "since you last played"
 * card and the pause screen (both built from sim/summary.ts `summarySince`), and the final chronicle
 * (`finalReport`) when the game is over.
 */
import { useEffect, useRef, useState } from 'react';
import { CHAPTERS, CITY, END_YEAR, formatDate, shortDate } from '../sim/content';
import { MODE_INFO, goalText, modeOf } from '../sim/modes';
import { ledgerView } from '../sim/ledger';
import type { FinalReport, SinceSummary } from '../sim/summary';
import type { Chronicle, GameState, HouseId } from '../sim/types';
import { netWorth } from '../sim/world';
import { HOUSE_INK, UI } from '../theme';
import { Icon } from './icons';
import { NEWS_GROUPS, newsGroupOf } from './NewsPanel';
import { Bar, Empty, SOFT, Stat, d, num } from './ui';
import { LineSample, WorthChart, worthPoints } from './WorthChart';
import { NAME_MAX } from '../hooks/rename';
import type { CopyResult } from '../hooks/useGameLocal';
import { Button } from '../lib/Kit';

/**
 * A charter on a scroll: wooden rollers top and bottom, a title, the text, and a sealed footer that
 * stays in view while the text scrolls.
 */
export function Scroll({ title, kicker, children, foot, wide, onEscape }: {
  title: string;
  kicker?: string;
  children: React.ReactNode;
  foot: React.ReactNode;
  wide?: boolean;
  /**
   * Escape closes the card, where closing it is harmless. Heard on the window, not the dialog, so it
   * still works when the focus has fallen to the page (a button that disabled itself under it).
   */
  onEscape?: () => void;
}) {
  const escape = useRef(onEscape);
  escape.current = onEscape;
  const has = !!onEscape;
  useEffect(() => {
    if (!has) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      e.preventDefault();
      escape.current?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [has]);
  return (
    <div className="hn-modal-back" role="dialog" aria-modal="true" aria-label={title}>
      <div className={`hn-scroll${wide ? ' hn-scroll--wide' : ''}`}>
        <div className="hn-modal hn-parchment">
          {kicker && <p className="hn-kicker" style={{ textAlign: 'center' }}>{kicker}</p>}
          <h2 className="hn-modal-title">{title}</h2>
          <div className="hn-modal-rule" aria-hidden />
          {children}
          <div className="hn-modal-foot">
            <Icon name="seal" size={40} />
            {foot}
          </div>
        </div>
      </div>
    </div>
  );
}

export function Modal({ title, children, onClose, button, kicker, offer }: {
  title: string;
  children: React.ReactNode;
  onClose: () => void;
  button: string;
  kicker?: string;
  /** A second way out, put first and given the focus: the introduction's offer of the guided tour. */
  offer?: { label: string; onClick: () => void };
}) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => { ref.current?.focus({ preventScroll: true }); }, []);
  return (
    <Scroll title={title} kicker={kicker}
      foot={offer ? (
        <span className="hn-row" style={{ gap: '0.5rem', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
          <button type="button" className="kit-btn kit-btn--quiet nr-btn" onClick={onClose}>{button}</button>
          <button ref={ref} type="button" className="kit-btn kit-btn--primary nr-btn" data-tour-offer="" onClick={offer.onClick}>{offer.label}</button>
        </span>
      ) : <button ref={ref} type="button" className="kit-btn kit-btn--primary nr-btn" onClick={onClose}>{button}</button>}>
      {children}
    </Scroll>
  );
}

const signed = (n: number) => (n > 0 ? `+${d(n)}` : n < 0 ? `−${d(-n)}` : 'no change');

/** One chronicle line in a report. */
function Entry({ c }: { c: Chronicle }) {
  return (
    <li className={`hn-entry t-${c.tone}`}>
      <span className="hn-entry-date">{shortDate(c.day)}</span>
      <span>{c.text}</span>
    </li>
  );
}

/** What happened over a stretch of days: figures, chapters, news by group, and the notable entries. */
export function SummaryView({ sum, short }: { sum: SinceSummary; short?: boolean }) {
  const [all, setAll] = useState(false);
  const groups = NEWS_GROUPS.map(g => ({ g, n: g.kinds.reduce((t, k) => t + (sum.counts[k] ?? 0), 0) })).filter(x => x.n > 0);
  const shown = all ? sum.entries : sum.entries.slice(0, short ? 6 : 8);
  return (
    <div className="hn-summary">
      <p className="hn-ledger-place">
        {sum.days === 0
          ? `Still ${formatDate(sum.toDay)}.`
          : `${num(sum.days)} day${sum.days === 1 ? '' : 's'}: ${formatDate(sum.fromDay)} to ${formatDate(sum.toDay)}.`}
      </p>
      <div className="hn-card" style={{ margin: '0.4rem 0 0.8rem' }}>
        <Stat label="Cash" icon="ducats" value={<>{d(sum.cash.to)} <span className="hn-change">{signed(sum.cash.change)}</span></>}
          tone={sum.cash.change < 0 ? 'bad' : sum.cash.change > 0 ? 'good' : undefined} />
        <Stat label="Net worth" icon="worth" value={<>{d(sum.worth.to)} <span className="hn-change">{signed(sum.worth.change)}</span></>}
          tone={sum.worth.change < 0 ? 'bad' : sum.worth.change > 0 ? 'good' : undefined} />
        <Stat label="Owed to the Medici" icon="debt" value={<>{d(sum.debt.to)} <span className="hn-change">{signed(sum.debt.change)}</span></>}
          tone={sum.debt.change > 0 ? 'warn' : undefined} />
        {!sum.exact && sum.days > 0 && <p className="hn-soft" style={{ margin: '0.3rem 0 0' }}>Opening figures from the nearest month's books.</p>}
      </div>
      {sum.chaptersDone.length > 0 && (
        <p style={{ color: UI.good, fontWeight: 700 }}>
          Chapter{sum.chaptersDone.length > 1 ? 's' : ''} won: {sum.chaptersDone.map(c => `${c.title} (${shortDate(c.day)})`).join(', ')}.
        </p>
      )}
      {sum.mode === 'free' && sum.goal?.met && (
        <p style={{ color: UI.good, fontWeight: 700 }}>The goal is met{sum.goal.metDay !== null ? ` (${shortDate(sum.goal.metDay)})` : ''}.</p>
      )}
      {!sum.chapter.won && (
        <div style={{ marginBottom: '0.8rem' }}>
          <h3>{sum.mode === 'free' ? 'Your goal' : `Chapter ${sum.chapter.index + 1}: ${sum.chapter.title}`}</h3>
          {sum.chapter.objectives.map(o => (
            <div key={o.text} className="hn-goal">
              <div className="hn-goal-line">
                <span>{o.have >= o.need && !o.provisional ? '✓ ' : ''}{o.text}</span>
                <span style={{ color: UI.textSoft, whiteSpace: 'nowrap' }}>{o.provisional ?? (o.need === 1 ? (o.have >= 1 ? 'done' : 'not yet') : `${num(o.have)} / ${num(o.need)}`)}</span>
              </div>
              <Bar have={o.provisional ? Math.min(o.have, o.need * 0.9) : o.have} need={o.need} />
            </div>
          ))}
        </div>
      )}
      {groups.length > 0 && (
        <p className="hn-soft">
          In the news: {groups.map(({ g, n }) => `${g.label.toLowerCase()} ${n}`).join(', ')}.
        </p>
      )}
      {sum.entries.length > 0 ? (
        <>
          <ol className="hn-news hn-news--report">{shown.map((c, i) => <Entry key={`${c.day}-${i}`} c={c} />)}</ol>
          {sum.entries.length > shown.length && (
            <button type="button" className="kit-btn kit-btn--small kit-btn--quiet nr-btn" onClick={() => setAll(true)}>
              Show all {sum.entries.length}
            </button>
          )}
        </>
      ) : sum.days > 0 ? <Empty>Nothing of note.</Empty> : null}
    </div>
  );
}

export function SinceCard({ sum, onClose }: { sum: SinceSummary; onClose: () => void }) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => { ref.current?.focus({ preventScroll: true }); }, []);
  return (
    <Scroll title="Since you last played" kicker="Your factor reports" onEscape={onClose}
      foot={<button ref={ref} type="button" className="kit-btn kit-btn--primary nr-btn" onClick={onClose}>Back to the books</button>}>
      <SummaryView sum={sum} short />
    </Scroll>
  );
}

/**
 * The pause screen, which is also the game's menu: this session's summary, Resume, Save a copy,
 * Rename the house, the final chronicle once the game is over, and the way back to the lobby.
 */
export function PauseScreen({ s, sum, onResume, onCopy, onRename, onFinal, onLeave, tour, controls }: {
  s: GameState;
  sum: SinceSummary;
  onResume: () => void;
  onCopy: (name: string) => Promise<CopyResult>;
  onRename: (name: string) => void;
  onFinal: (() => void) | null;
  onLeave: () => void;
  /** The guided first session: start it (or why it cannot start now), and whether it was finished on this save. */
  tour?: { start: () => void; why: string | null; done: boolean; running: boolean };
  /** The keyboard shortcuts sheet, and full screen where the browser offers it (null where it does not). */
  controls?: { keys: () => void; fullscreen: { on: boolean; toggle: () => void } | null; touch: boolean };
}) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => { ref.current?.focus({ preventScroll: true }); }, []);
  const house = s.houses.player.name;
  const [copyName, setCopyName] = useState(`${house}, ${shortDate(s.day)}`.slice(0, NAME_MAX));
  // A copy keeps its house's name and takes a save name of its own: the field offers the house's.
  const [newName, setNewName] = useState(house);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; bad?: boolean }>({ text: '' });
  /** The note takes the focus when the button pressed disables itself, so Escape and Tab carry on from here. */
  const noteRef = useRef<HTMLParagraphElement>(null);
  const toNote = () => window.setTimeout(() => noteRef.current?.focus({ preventScroll: true }), 0);
  const n = newName.trim();
  const renameOk = !!n && (n !== house || n !== s.name);
  return (
    <Scroll title={s.status === 'ended' ? 'The ledger is closed' : 'The house at rest'} kicker="Paused" onEscape={onResume}
      foot={<button ref={ref} type="button" className="kit-btn kit-btn--primary nr-btn" onClick={onResume}>{s.status === 'ended' ? 'Close' : 'Resume'}</button>}>
      <p className="hn-menu-mode" data-mode={modeOf(s)}>
        <strong>{MODE_INFO[modeOf(s)].name}</strong>
        {' · '}{s.difficulty.charAt(0).toUpperCase() + s.difficulty.slice(1)}
        {' · '}Varied fortunes {s.options.variety ? 'on' : 'off'}
        {modeOf(s) === 'free' && s.options.goal && <><br />{goalText(s.options.goal)}</>}
      </p>
      <h3 style={{ marginTop: 0 }}>The house's books</h3>
      <form className="hn-menu-form" onSubmit={async e => {
        e.preventDefault();
        const name = copyName.trim();
        if (busy || !name) return;
        setBusy(true);
        setNote({ text: `Saving a copy as "${name}"…` });
        toNote();
        const r = await onCopy(name);
        setBusy(false);
        setNote('id' in r
          ? { text: `Saved a copy as "${name}". It is in your houses in the lobby; this game carries on here.` }
          : { text: `The copy could not be saved. ${r.error}`, bad: true });
      }}>
        <label htmlFor="hn-copy-name">Save a copy as</label>
        <div className="hn-row hn-btnrow">
          <input id="hn-copy-name" className="kit-input nr-field" value={copyName} maxLength={NAME_MAX} onChange={e => setCopyName(e.target.value)} autoComplete="off" />
          <button type="submit" className="kit-btn kit-btn--small nr-btn" disabled={busy || !copyName.trim()}>{busy ? 'Saving…' : 'Save a copy'}</button>
        </div>
      </form>
      <form className="hn-menu-form" onSubmit={e => {
        e.preventDefault();
        if (!renameOk) return;
        onRename(n);
        setNote({ text: `The house is now ${n.slice(0, NAME_MAX)}${s.name !== house ? ', and so is this save' : ''}.` });
        toNote();
      }}>
        <label htmlFor="hn-new-name">Rename the house</label>
        <div className="hn-row hn-btnrow">
          <input id="hn-new-name" className="kit-input nr-field" value={newName} maxLength={NAME_MAX} onChange={e => setNewName(e.target.value)} autoComplete="off" />
          <button type="submit" className="kit-btn kit-btn--small nr-btn" disabled={!renameOk}>Rename</button>
        </div>
        {s.name !== house && <p className="hn-soft" style={{ margin: '0.25rem 0 0' }}>This save is called {s.name}; renaming names the save as well.</p>}
      </form>
      <p ref={noteRef} tabIndex={-1} className={`hn-soft hn-menu-note${note.bad ? ' is-bad' : ''}`} role="status" style={{ minHeight: '1.3em' }}>{note.text}</p>
      {tour && s.status === 'active' && (
        <>
          <h3>Learning the trade</h3>
          <p className="hn-soft" style={{ marginTop: 0 }}>
            {tour.running
              ? 'The guided session is under way; it carries on when you resume.'
              : `A guided session on your own house: buy, carry, sell, and set a trade route.${tour.done ? ' You have finished it on this house before.' : ''}`}
          </p>
          {!tour.running && (
            <div style={{ marginBottom: '0.8rem' }}>
              <Button size="small" className="nr-btn" data-tour-offer="" disabled={!!tour.why} disabledReason={tour.why ?? undefined} onClick={tour.start}>
                {tour.done ? 'Take the guided session again' : 'Take the guided session'}
              </Button>
            </div>
          )}
        </>
      )}
      {controls && (
        <>
          <h3>Controls</h3>
          <p className="hn-soft" style={{ marginTop: 0 }}>
            {controls.touch
              ? 'Tap one of your units, then tap a town to send it there (or long-press the town).'
              : 'Click one of your units, then right-click a town to send it there. Press ? for every key.'}
          </p>
          <div className="hn-row hn-btnrow" style={{ gap: '0.5rem', marginBottom: '0.8rem' }}>
            <Button size="small" className="nr-btn" id="hn-menu-keys" onClick={controls.keys}>
              <Icon name="keys" size={16} />Keyboard shortcuts
            </Button>
            {controls.fullscreen && (
              <Button size="small" className="nr-btn" id="hn-menu-fullscreen" aria-pressed={controls.fullscreen.on} onClick={controls.fullscreen.toggle}>
                <Icon name={controls.fullscreen.on ? 'fullscreenexit' : 'fullscreen'} size={16} />
                {controls.fullscreen.on ? 'Leave full screen' : 'Full screen'}
              </Button>
            )}
          </div>
        </>
      )}
      <div className="hn-row hn-btnrow" style={{ gap: '0.5rem' }}>
        {onFinal && <button type="button" className="kit-btn kit-btn--small nr-btn" onClick={onFinal}>Read the final chronicle</button>}
        <button type="button" className="kit-btn kit-btn--small kit-btn--quiet nr-btn" onClick={onLeave}>Back to your houses</button>
      </div>

      <h3>This sitting</h3>
      <SummaryView sum={sum} short />
    </Scroll>
  );
}

const PLACE = ['first', 'second', 'third', 'fourth', 'fifth'];

/** The end of the game: where the house finished, how each chapter went, the routes, the totals and the great events. */
export function FinalChronicle({ s, r, onClose, onLeave, touch }: { s: GameState; r: FinalReport; onClose: () => void; onLeave: () => void; touch?: boolean }) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => { ref.current?.focus({ preventScroll: true }); }, []);
  const bankrupt = r.reason === 'bankrupt';
  const view = ledgerView(s);
  const names = Object.fromEntries(r.ranking.map(x => [x.id, x.name])) as Record<HouseId, string>;
  const points = worthPoints(view.series, {
    day: s.day,
    worth: { player: netWorth(s, 'player'), ...Object.fromEntries(view.rivals.map(x => [x.id, x.worth])) } as Record<HouseId, number>,
  });
  const done = r.chapters.filter(c => c.done).length;
  const free = r.mode === 'free';
  const outcome = free
    ? r.goal?.met
      ? `The goal is met${r.wonDay !== null ? `, on ${shortDate(r.wonDay)}` : ''}. `
      : 'The goal was not met. '
    : r.won ? `Every chapter done${r.wonDay !== null ? ` by ${shortDate(r.wonDay)}` : ''}. ` : `${done} of ${CHAPTERS.length} chapters done. `;
  return (
    <Scroll wide title={bankrupt ? 'The Medici call in the debt' : `${END_YEAR}: the final chronicle`} kicker={`The final chronicle · ${MODE_INFO[r.mode].name}`} onEscape={onClose}
      foot={
        <span className="hn-row" style={{ gap: '0.5rem', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
          <button type="button" className="kit-btn kit-btn--quiet nr-btn" onClick={onClose}>Look at the map</button>
          <button ref={ref} type="button" className="kit-btn kit-btn--primary nr-btn" onClick={onLeave}>Back to your houses</button>
        </span>
      }>
      <p className="hn-ledger-place">
        {bankrupt
          ? `On ${formatDate(r.day)} the Bruges branch closed your line. The house is sold up to pay it.`
          : `${outcome}Your house finishes ${PLACE[r.place - 1]} of five.`}
      </p>

      <h3>The houses</h3>
      {/* The table is the chart's legend too: each house's line, as drawn below, beside its name. */}
      <table className="hn-table">
        <caption className="kit-sr-only">Final net worth, richest first</caption>
        <tbody>
          {r.ranking.map(x => {
            const temper = r.variety?.temper[x.id as Exclude<HouseId, 'player'>];
            return (
              <tr key={x.id} style={x.player ? { fontWeight: 700 } : undefined}>
                <td style={{ width: '2rem', color: UI.textSoft }}>{x.rank}.</td>
                <td>
                  <span className="hn-house-cell">
                    <LineSample id={x.id} />
                    <span>
                      <span style={{ color: HOUSE_INK[x.id] }}>{x.name}{x.player ? ' (you)' : ''}</span>
                      {temper && <span className="hn-soft" style={{ margin: 0, fontWeight: 400 }}>, {temper}</span>}
                    </span>
                  </span>
                </td>
                <td className="num">{d(x.worth)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <WorthChart points={points} names={names} height={190} legend={false} />
      {r.peak && <p className="hn-soft">The house was worth most on {formatDate(r.peak.day)}: {d(r.peak.worth)}.</p>}

      {free ? (
        <>
          <h3>Your goal</h3>
          <div className="hn-card" data-final-goal={r.goal?.met ? 'met' : 'unmet'}>
            <p style={{ margin: '0 0 0.3rem' }}>{r.goal?.text}</p>
            <Stat label="Result" icon={r.goal?.met ? 'check' : 'open'} value={r.goal?.met ? `Met${r.wonDay !== null ? `, ${shortDate(r.wonDay)}` : ''}` : 'Not met'}
              tone={r.goal?.met ? 'good' : 'bad'} />
            {r.goal && (r.goal.goal.kind === 'target'
              ? <Stat label="Net worth, against the goal" icon="worth" value={`${d(r.goal.worth)} of ${d(r.goal.target)}`} />
              : <Stat label="Net worth" icon="worth" value={`${d(r.goal.worth)}; richest rival ${d(r.goal.target)}`} />)}
          </div>
        </>
      ) : (
      <>
      <h3>The chapters</h3>
      <ol className="hn-timeline">
        {r.chapters.map(c => (
          <li key={c.index} className={c.done ? 'is-done' : ''}>
            <span className="hn-timeline-mark" aria-hidden><Icon name={c.done ? 'check' : 'open'} size={18} /></span>
            <span className="hn-timeline-title">{c.index + 1}. {c.title}</span>
            <span className="hn-timeline-day">{c.done ? (c.day !== null ? shortDate(c.day) : 'done') : c.index === s.chapter.index ? 'unfinished' : 'not reached'}</span>
          </li>
        ))}
      </ol>
      </>
      )}

      <h3>Trade over the whole game</h3>
      <div className="hn-card">
        <Stat label="Sold for" value={d(r.trade.sold)} />
        <Stat label="Bought for" value={d(r.trade.bought)} />
        <Stat label="Running costs" value={d(r.trade.running)} />
        <Stat label="Profit" value={d(r.trade.profit)} tone={r.trade.profit < 0 ? 'bad' : 'good'} />
      </div>
      {r.sold.length > 0 && <p className="hn-soft">Most sold: {r.sold.slice(0, 5).map(g => `${g.name.toLowerCase()} ${num(g.qty)}`).join(', ')} bales.</p>}
      <div className="hn-final-routes">
        <div>
          <h4>The best earners</h4>
          {r.bestRoutes.length === 0 ? <Empty>None.</Empty> : r.bestRoutes.map(x => <Stat key={x.key} label={routeName(x.name, x.city)} value={d(x.profit)} tone={x.profit < 0 ? 'bad' : 'good'} />)}
        </div>
        <div>
          <h4>The worst</h4>
          {r.worstRoutes.length === 0 ? <Empty>Too few to say.</Empty> : r.worstRoutes.map(x => <Stat key={x.key} label={routeName(x.name, x.city)} value={d(x.profit)} tone={x.profit < 0 ? 'bad' : undefined} />)}
        </div>
      </div>

      <h3>Arms and intrigue</h3>
      <div className="hn-card">
        <Stat label="Condotte fulfilled" icon="condotte" value={`${r.contracts.done}${r.contracts.failed ? `, ${r.contracts.failed} failed` : ''}`} />
        <Stat label="Battles won" icon="lance" value={r.battlesWon} />
        <Stat label="Agents' missions done" icon="agent" value={r.missionsDone} />
        <Stat label="Rival schemes foiled" icon="rivals" value={r.schemesFoiled} />
        <Stat label="Your works burned or idled" icon="workshop" value={r.sabotaged} />
        <Stat label="Princes' loans repaid" icon="bank" value={r.loansRepaid} />
      </div>
      {r.variety && <p className="hn-soft">Varied fortunes: {r.variety.events} extra events came to pass.</p>}

      <h3>The great events</h3>
      {r.highlights.length === 0 ? <Empty>Nothing written.</Empty> : (
        <ol className="hn-news hn-news--report">
          {r.highlights.map((c, i) => (
            <li key={`${c.day}-${i}`} className={`hn-entry t-${c.tone}`}>
              <span className="hn-entry-date">{shortDate(c.day)}</span>
              <span><span className="kit-sr-only">{NEWS_GROUPS.find(g => g.id === newsGroupOf(c.kind))?.label}: </span>{c.text}</span>
            </li>
          ))}
        </ol>
      )}
      <p style={SOFT}>Reached again from the menu (the scroll in the header{touch ? '' : ', or Escape'}).</p>
    </Scroll>
  );
}

function routeName(name: string, city: string | null): string {
  return city ? `Warehouse, ${CITY[city]?.name ?? city}` : name;
}
