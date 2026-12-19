import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Button } from '../lib/Kit';
import { LoadingScreen } from '../lib/Loading';
import { matchApi, showCode, POLL_MS, type MatchView } from '../lib/matchClient';
import { getStoredUser } from '../lib/portalAuth';
import { LockstepLink } from '../online/lockstepClient';
import { openingBattle, type FireOnline } from '../sim/online';
import { seatView } from '../sim/seatView';
import { FONT, UI } from '../theme';
import { Battle } from './GameScreen';

const api = matchApi<FireOnline>('fireline');

/**
 * An online battle (multiplayer-scope.md §4.5), at /online/:id. While the match waits in its lobby this
 * shows its invite code, who is in, and Start for the host; once it runs, the battle itself, played
 * through the relay (online/lockstepClient.ts) from this seat's side; once over, how it ended.
 *
 * The portal keeps the match's record (src/sim/online.ts); every browser builds the same opening battle
 * from it and plays it in step with the other through the relay. When this browser's battle ends, it
 * reports the winner to the portal, and the portal settles the result from both reports.
 */
export default function OnlineBattle() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const user = getStoredUser();
  const [match, setMatch] = useState<MatchView<FireOnline> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);

  const read = useCallback(async () => {
    const r = await api.get(id);
    if (r.ok && r.data.match) {
      setMatch(r.data.match);
      setError(null);
    } else if (!r.ok) setError(r.message);
  }, [id]);

  useEffect(() => {
    if (!user) {
      navigate('/', { replace: true });
      return;
    }
    void read();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [read, attempt]);

  // In the lobby, ask now and then whether the other player has come, or the host has started.
  const waiting = match?.status === 'lobby';
  useEffect(() => {
    if (!waiting) return;
    const t = window.setInterval(() => void read(), POLL_MS);
    return () => window.clearInterval(t);
  }, [waiting, read]);

  if (!match) {
    return (
      <LoadingScreen
        motif="territories"
        caption="Finding the battle…"
        error={error}
        actions={
          <div style={{ display: 'flex', gap: 8 }}>
            <Button onClick={() => setAttempt(a => a + 1)}>Try again</Button>
            <Link to="/" className="fl-chrome-btn">
              Back to the lobby
            </Link>
          </div>
        }
      />
    );
  }

  if (match.status === 'active' && match.state && match.state.status === 'playing') {
    return <Playing key={match.id} match={match} onSettled={() => void read()} />;
  }

  const full = match.seats.every(s => s.userId);
  const isHost = match.hostId === user?.userId;
  const start = async () => {
    setBusy(true);
    const r = await api.start(match.id);
    setBusy(false);
    if (!r.ok) setError(r.message);
    void read();
  };
  const leave = async () => {
    setBusy(true);
    await api.leave(match.id);
    navigate('/');
  };
  const o = match.state;
  return (
    <div style={PAGE}>
      <div style={CARD} data-testid="fl-online-card">
        <p style={KICKER}>Online battle</p>
        <h1 style={TITLE}>{match.name ?? 'Online battle'}</h1>
        {match.status === 'lobby' ? (
          <>
            <p style={TEXT}>
              {full ? 'Both commanders are here.' : 'Send the other commander this code. They join it from Fireline\u2019s lobby, under Online battles.'}
            </p>
            {match.inviteCode && (
              <p style={CODE} data-testid="fl-online-code">
                {showCode(match.inviteCode)}
              </p>
            )}
            <ul style={{ ...TEXT, paddingLeft: '1.1rem' }}>
              {match.seats.map(s => (
                <li key={s.seat} style={{ color: UI.side[s.seat] }}>
                  <span style={{ color: UI.text }}>{s.username ?? 'Waiting for a commander'}</span>
                </li>
              ))}
            </ul>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {isHost && (
                <Button tone="primary" data-testid="fl-online-start" disabled={!full || busy} disabledReason={!full ? 'Waiting for the other commander to join.' : undefined} onClick={() => void start()}>
                  Start the battle
                </Button>
              )}
              <Button data-testid="fl-online-leave" disabled={busy} onClick={() => void leave()}>
                {isHost ? 'Close it' : 'Leave'}
              </Button>
            </div>
            {!isHost && full && <p style={TEXT}>Waiting for the host to start.</p>}
          </>
        ) : (
          <>
            <p style={TEXT} data-testid="fl-online-result">
              {o?.status === 'disputed'
                ? 'The two battles disagreed about who won, so neither of you is credited.'
                : o?.winner === match.seat
                  ? 'Victory. The battle is yours.'
                  : o?.winner !== null && o?.winner !== undefined
                    ? `Defeat. ${o.names[o.winner] ?? 'The other commander'} won.`
                    : 'The battle is over.'}
            </p>
          </>
        )}
        {error && (
          <p role="alert" style={ALERT}>
            {error}
          </p>
        )}
        <Link to="/" className="fl-chrome-btn">
          Back to the lobby
        </Link>
      </div>
    </div>
  );
}

/** The battle itself, while the match runs. */
function Playing({ match, onSettled }: { match: MatchView<FireOnline>; onSettled: () => void }) {
  const record = match.state!;
  const seat = match.seat;
  // Built once per match: a fresh read of the record (a new object, the same battle) must never restart it.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const start = useMemo(() => openingBattle(record, match.id), [match.id]);
  const view = useMemo(() => seatView(start, seat), [start, seat]);
  const [, setTick] = useState(0);
  const [link, setLink] = useState<LockstepLink | null>(null);
  const reported = useRef(false);
  const versionRef = useRef(match.version);
  // The page re-renders with every tick; the latest callback is read through a ref.
  const settled = useRef(onSettled);
  settled.current = onSettled;
  // The link lives as long as this screen: opened by an effect, so a remount (React's strict mode
  // does one on purpose) closes the first and opens another, never leaving a closed one in use.
  useEffect(() => {
    const l = new LockstepLink({
      start,
      seat,
      getTicket: async () => {
        const r = await api.ticket(match.id);
        return r.ok ? { ticket: r.data.ticket, url: r.data.url } : r.message;
      },
      onChange: () => setTick(n => (n + 1) % 1000000),
      onEnd: winner => {
        if (reported.current) return;
        reported.current = true;
        // This browser's result; the portal settles it with the other's report.
        void api.act(match.id, { type: 'report', winner }, versionRef.current).then(r => {
          if (!r.ok && r.code === 'stale') {
            // The other report came first: read the new version and send again.
            void api.get(match.id).then(g => {
              if (g.ok && g.data.match) void api.act(match.id, { type: 'report', winner }, g.data.match.version).then(() => settled.current());
            });
          }
        });
      },
    });
    setLink(l);
    return () => l.close();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [start, seat, match.id]);
  // The other player conceding or leaving ends the match on the portal, not in this battle: watch for it.
  useEffect(() => {
    const t = window.setInterval(() => {
      void api.get(match.id, versionRef.current).then(r => {
        if (!r.ok || !r.data.match) return;
        versionRef.current = r.data.match.version;
        if (r.data.match.status !== 'active' || r.data.match.state?.status !== 'playing') settled.current();
      });
    }, POLL_MS);
    return () => window.clearInterval(t);
  }, [match.id]);
  if (!link) return <LoadingScreen motif="territories" caption="Connecting to the battle…" error={null} />;
  const leave = async () => {
    link.close();
    await api.leave(match.id);
    onSettled();
  };

  const them = record.names[1 - seat] ?? 'the other commander';
  const status = (
    <span style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: '0.8rem', color: UI.textSoft }} data-testid="fl-online-status" data-status={link.status}>
      <span>
        {link.status === 'refused'
          ? link.reason
          : link.status === 'desync'
            ? 'The two battles have gone out of step: it cannot go on.'
            : link.status === 'connecting'
              ? 'Connecting\u2026'
              : link.status === 'waiting'
                ? `Waiting for ${them}\u2026`
                : link.catchingUp
                  ? 'Catching up\u2026'
                  : `Online against ${them}`}
      </span>
      <Button tone="quiet" data-testid="fl-online-concede" onClick={() => void leave()}>
        Concede
      </Button>
    </span>
  );
  return <Battle initial={view} save={() => {}} saveError={null} lastSaved={null} cloud={false} online={{ link, status }} />;
}

const PAGE: CSSProperties = { minHeight: '100vh', display: 'grid', placeItems: 'center', background: UI.ground, color: UI.text, fontFamily: FONT.body, padding: '1rem' };
const CARD: CSSProperties = { maxWidth: 460, width: '100%', background: UI.panel, border: `1px solid ${UI.rule}`, padding: '1.4rem', display: 'flex', flexDirection: 'column', gap: '0.8rem' };
const KICKER: CSSProperties = { margin: 0, fontSize: '0.7rem', letterSpacing: '0.12em', textTransform: 'uppercase', color: UI.textFaint };
const TITLE: CSSProperties = { margin: 0, fontFamily: FONT.display, fontSize: '1.5rem' };
const TEXT: CSSProperties = { margin: 0, fontSize: '0.9rem', color: UI.textSoft, lineHeight: 1.5 };
const CODE: CSSProperties = { margin: 0, fontFamily: FONT.mono, fontSize: '1.6rem', letterSpacing: '0.1em', color: UI.text };
const ALERT: CSSProperties = { margin: 0, fontSize: '0.85rem', color: UI.text, border: `1px solid ${UI.bad}`, background: UI.tintBad, padding: '0.5rem 0.7rem' };
