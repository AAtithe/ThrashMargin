import { MatchBar } from '../lib/MatchBar';
import type { BancoOnline } from '../hooks/useBancoMatch';
import { FONT, UI } from '../theme';

/**
 * The online match under the game screen's header: the shared turn bar (who is still giving their
 * week, the time left, hand a late house over, leave), the table of houses with each one's net worth
 * and whether its week is in, and the final standings once the match is decided.
 *
 * Of another house it shows only what free play already shows of a rival: name and net worth. Its
 * purse, fleet and books never reach this browser (sim/online.ts, viewBanco).
 */
export default function OnlineStrip({ online }: { online: BancoOnline }) {
  const nameOf = (seat: number) => online.table.find(r => r.seat === seat)?.name ?? `House ${seat + 1}`;
  const waitingOthers = online.table.filter(r => r.seat !== online.seat && !r.ended).map(r => r.name);

  return (
    <div data-testid="nc-online" style={{ padding: '0.3rem 1rem 0.5rem', borderBottom: `1px solid ${UI.rule}`, background: UI.panel }}>
      <MatchBar
        status={online.status}
        mySeat={online.seat}
        seats={online.seats}
        turnSeat={online.turnSeat}
        turnSeats={online.turnSeats}
        turnSince={online.turnSince}
        turnHours={online.turnHours}
        serverTime={online.serverTime}
        receivedAt={online.receivedAt}
        nameOf={nameOf}
        piece="house"
        onHandover={online.handover}
        onLeave={online.leave}
        idPrefix="nc"
      />
      {online.ended && online.status === 'active' && !online.result && (
        <p data-testid="nc-week-in" role="status" style={{ margin: '0.2rem 0', fontSize: '0.8rem', color: UI.textSoft }}>
          Your week is in. {waitingOthers.length
            ? `The week turns when ${waitingOthers.join(' and ')} ${waitingOthers.length === 1 ? 'has' : 'have'} given theirs; this page checks every few seconds.`
            : 'The week is turning.'}
        </p>
      )}
      <div data-testid="nc-table" style={{ display: 'flex', flexWrap: 'wrap', gap: '0.3rem 1.2rem', fontSize: '0.78rem', color: UI.textSoft, marginTop: '0.2rem' }}>
        {online.table.map(r => (
          <span key={r.seat} data-testid="nc-table-row" style={{ fontFamily: FONT.data }}>
            <span style={{ color: r.seat === online.seat ? UI.brass : UI.text }}>{r.name}{r.seat === online.seat ? ' (you)' : ''}</span>
            {' '}{r.netWorth.toLocaleString()}f
            {' · '}{r.out ? 'out' : r.computer ? 'kept by a steward' : r.ended ? 'week in' : 'still giving orders'}
          </span>
        ))}
      </div>
      {online.result && (
        <div data-testid="nc-result" role="status" style={{ marginTop: '0.5rem', border: `1px solid ${UI.brass}`, background: UI.tintBrass, padding: '0.5rem 0.7rem' }}>
          <div style={{ fontFamily: FONT.display, fontSize: '1rem', color: UI.text }}>
            {online.result[0]?.seat === online.seat ? 'Your house has won.' : `${online.result[0]?.name ?? 'Nobody'} has won.`}
          </div>
          <ol style={{ margin: '0.3rem 0 0', paddingLeft: '1.2rem', fontSize: '0.8rem', color: UI.textSoft }}>
            {online.result.map(r => (
              <li key={r.id}>
                {r.name}{r.seat === online.seat ? ' (you)' : ''}: {Math.round(r.netWorth).toLocaleString()}f{r.out ? ', out' : ''}
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
}
