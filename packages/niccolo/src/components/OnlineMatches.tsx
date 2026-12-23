import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { LoadingRows } from '../lib/Loading';
import { Button } from '../lib/Kit';
import { cleanCode, describeMatch, matchApi, type MatchSummary } from '../lib/matchClient';
import { FONT, UI } from '../theme';

const api = matchApi('niccolo');

/**
 * The lobby's online matches: join one by its invite code, and reopen the ones this account is in,
 * those waiting on its week first. A match is created from the free-play form with Online chosen.
 */
export default function OnlineMatches({ me }: { me: string }) {
  const navigate = useNavigate();
  const [matches, setMatches] = useState<MatchSummary[] | null>(null);
  const [code, setCode] = useState('');
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchMatches = useCallback(async () => {
    const r = await api.list();
    // A reply without a list (an old server, a stub) reads as none, never as a crash.
    if (r.ok) { setMatches(Array.isArray(r.data.matches) ? r.data.matches : []); return; }
    setMatches([]);
    setError(r.message);
  }, []);
  useEffect(() => { void fetchMatches(); }, [fetchMatches]);

  const join = async () => {
    const clean = cleanCode(code);
    if (!clean) { setError('An invite code is eight letters and numbers, like ABCD-2345.'); return; }
    setJoining(true);
    setError(null);
    const r = await api.join(clean);
    setJoining(false);
    if (!r.ok) {
      setError(r.status === 404 ? 'No open match has that code. Check it with the host; a code stops working once the match starts.' : r.message);
      return;
    }
    navigate(`/match/${r.data.matchId}`);
  };

  return (
    <section data-testid="nc-online-matches" style={{ marginBottom: '2rem' }}>
      <p style={LABEL}>Online matches</p>
      <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'flex-end', flexWrap: 'wrap', marginBottom: '0.7rem' }}>
        <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.75rem', color: UI.textSoft }}>
          Join a match
          <input
            id="nc-join-code"
            className="kit-input"
            style={{ width: 170, textTransform: 'uppercase', fontFamily: FONT.data }}
            value={code}
            placeholder="ABCD-2345"
            autoComplete="off"
            onChange={e => setCode(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') void join(); }}
          />
        </label>
        <Button id="nc-join" onClick={() => void join()} disabled={joining || !code.trim()}>
          {joining ? 'Joining…' : 'Join'}
        </Button>
      </div>
      {error && (
        <p role="alert" style={{ fontSize: '0.8rem', color: UI.text, border: `1px solid ${UI.badRule}`, background: UI.tintBad, padding: '0.5rem 0.7rem', margin: '0 0 0.7rem' }}>
          {error}
        </p>
      )}
      {matches === null ? (
        <LoadingRows rows={1} label="Loading your online matches" />
      ) : matches.length === 0 ? (
        <p style={{ color: UI.textFaint, fontSize: '0.85rem', border: `1px dashed ${UI.rule}`, padding: '0.9rem 1rem', margin: 0 }}>
          None yet. Start one above in free play with Online chosen, or join with a code another merchant sent you.
        </p>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
          {matches.map(m => {
            const d = describeMatch(m, me, 'Waiting for houses', 'house');
            return (
              <button
                key={m.id}
                type="button"
                data-testid="nc-match-row"
                data-your-turn={d.yourTurn ? 'true' : undefined}
                onClick={() => navigate(`/match/${m.id}`)}
                style={{
                  display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: '0.15rem', width: '100%', textAlign: 'left',
                  padding: '0.6rem 0.8rem', background: UI.panel, border: `1px solid ${d.yourTurn ? UI.brass : UI.rule}`,
                  color: UI.text, cursor: 'pointer', font: 'inherit', minHeight: 44,
                }}
              >
                <span style={{ fontWeight: 600 }}>{d.title}</span>
                <span style={{ fontSize: '0.78rem', color: d.yourTurn ? UI.brass : UI.textSoft }}>
                  {d.people ? `${d.people} · ` : ''}{d.status}{m.isHost ? ' · you host' : ''}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}

const LABEL: React.CSSProperties = {
  fontSize: '0.7rem',
  letterSpacing: '0.12em',
  textTransform: 'uppercase',
  color: UI.textFaint,
  margin: '0 0 0.6rem',
};
