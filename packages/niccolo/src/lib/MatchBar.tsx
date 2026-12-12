// GENERATED from shared/portal/client/MatchBar.tsx by scripts/sync-shared.mjs. Do not edit this copy: edit the original,
// then run `npm run sync-shared`. `npm run check` fails while any copy differs.
import { useEffect, useState } from 'react';
import { Button, SelectField } from './Kit';
import { TURN_LIMITS, spoken, turnClock, type MatchSeat, type MatchStatus } from './matchClient';

/**
 * The strip an online game screen shows under its header: whose turn it is and for how long, the
 * time left on the turn limit, a way to hand a stalled seat to the computer once that time is up,
 * and a way to leave. Shared by every game with online play (the server half is retireSeat in
 * shared/portal/server/matches.ts); each game passes its own names for the seats.
 *
 * Both actions ask once more before they go, in place, because neither can be undone: a seat handed
 * to the computer stays the computer's.
 */
export interface MatchBarProps {
  status: MatchStatus;
  mySeat: number;
  seats: MatchSeat[];
  turnSeat: number | null;
  turnSince: string | null;
  turnHours: number | null;
  serverTime: string;
  /** Date.now() when the match was last read from the server. */
  receivedAt: number;
  /** What the screen calls a seat's player: their account name, or their captain's. */
  nameOf: (seat: number) => string;
  /** "captain", "haulier", "realm": what the computer takes over. */
  piece: string;
  /** Each answers an error message, or null when it worked. */
  onHandover: (seat: number) => Promise<string | null>;
  onLeave: () => Promise<string | null>;
  /** Prefix for the test ids ('tr', 'se', 'tm'). */
  idPrefix: string;
}

export function MatchBar(p: MatchBarProps) {
  const [now, setNow] = useState(() => Date.now());
  const [asking, setAsking] = useState<'leave' | 'handover' | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Minutes are the finest figure shown, so redrawing twice a minute is plenty.
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 30000);
    return () => window.clearInterval(t);
  }, []);
  useEffect(() => { setNow(Date.now()); setAsking(null); }, [p.turnSeat, p.turnSince]);

  if (p.status !== 'active') return null;
  const mine = p.seats.find(s => s.seat === p.mySeat);
  const clock = turnClock(p, p.receivedAt, now);
  const onTurn = p.turnSeat;
  const theirName = onTurn !== null ? p.nameOf(onTurn) : '';

  let line: string;
  if (mine?.retired) {
    line = mine.retired === 'timeout'
      ? `Your time ran out and the computer plays your ${p.piece} now. You can watch the rest of the match.`
      : `You left, and the computer plays your ${p.piece} now. You can watch the rest of the match.`;
  } else if (onTurn === null || !clock) {
    line = 'The computer is playing.';
  } else if (onTurn === p.mySeat) {
    line = clock.leftMs === null ? 'Your turn. There is no time limit.' : `Your turn. You have ${spoken(clock.leftMs, true)} left.`;
  } else {
    const limit = clock.leftMs === null ? ''
      : clock.late ? ' Their time is up.' : ` ${cap(spoken(clock.leftMs, true))} left on their turn.`;
    line = `Waiting on ${theirName} for ${spoken(clock.waitedMs)}.${limit}`;
  }

  const canHandOver = !mine?.retired && onTurn !== null && onTurn !== p.mySeat && !!clock?.late;
  const run = async (what: () => Promise<string | null>) => {
    setBusy(true);
    setError(null);
    const e = await what();
    setBusy(false);
    setAsking(null);
    if (e) setError(e);
  };

  return (
    <div
      data-testid={`${p.idPrefix}-match-bar`}
      style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.4rem 0.75rem', fontSize: '0.85rem', color: 'var(--kit-text-soft)', margin: '0.35rem 0' }}
    >
      <span data-testid={`${p.idPrefix}-turn-clock`} role="status" style={{ flex: '1 1 16rem' }}>{line}</span>
      {asking === null && canHandOver && (
        <Button size="small" tone="danger" data-testid={`${p.idPrefix}-handover`} disabled={busy} onClick={() => setAsking('handover')}>
          Hand {theirName}'s seat to the computer
        </Button>
      )}
      {asking === null && !mine?.retired && (
        <Button size="small" tone="quiet" data-testid={`${p.idPrefix}-leave`} disabled={busy} onClick={() => setAsking('leave')}>
          Leave match
        </Button>
      )}
      {asking && (
        <span style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.4rem', flex: '1 1 100%' }}>
          <span style={{ color: 'var(--kit-text)' }}>
            {asking === 'leave'
              ? `Leave for good? The computer plays your ${p.piece} for the rest of the match, and you cannot take it back.`
              : `Hand ${theirName}'s ${p.piece} to the computer for the rest of the match? They cannot take it back.`}
          </span>
          <Button
            size="small"
            tone="danger"
            data-testid={`${p.idPrefix}-${asking}-confirm`}
            disabled={busy}
            onClick={() => void run(asking === 'leave' ? p.onLeave : () => p.onHandover(onTurn!))}
          >
            {asking === 'leave' ? 'Leave' : 'Hand over'}
          </Button>
          <Button size="small" tone="quiet" disabled={busy} onClick={() => setAsking(null)}>
            {asking === 'leave' ? 'Stay' : 'Keep waiting'}
          </Button>
        </span>
      )}
      {error && <span role="alert" style={{ color: 'var(--kit-danger)', flex: '1 1 100%' }}>{error}</span>}
    </div>
  );
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * The host's choice of turn limit, for a lobby's "create an online match" form. Past the limit, any
 * other player may hand the stalled seat to the computer.
 */
export function TurnLimitField({ value, onChange, id }: { value: number | null; onChange: (hours: number | null) => void; id: string }) {
  return (
    <SelectField
      id={id}
      label="Time for each turn"
      hint="Once a player's time is up, anyone else at the table may hand their seat to the computer."
      value={value === null ? 'none' : String(value)}
      onChange={e => onChange(e.target.value === 'none' ? null : Number(e.target.value))}
    >
      {TURN_LIMITS.map(t => (
        <option key={t.label} value={t.hours === null ? 'none' : String(t.hours)}>{t.label}</option>
      ))}
    </SelectField>
  );
}
