import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, Label, Panel, bodySmall } from './ui';
import { LoadingRows } from '../lib/Loading';
import { cleanCode, matchApi, type MatchSummary } from '../lib/matchClient';
import { UI } from '../theme';

const api = matchApi('tea-race');

/**
 * The lobby's online matches: join one by its invite code, and reopen the ones this account is in.
 * A match is created from "A new voyage" with Where set to Online (Lobby.tsx).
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
    <Panel title="Online matches" style={{ marginBottom: '1.5rem' }} aside={matches && matches.length > 0 ? <Label>{matches.length}</Label> : undefined}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'flex-end', flexWrap: 'wrap' }}>
          <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
            <Label>Join a match</Label>
            <input
              id="tr-join-code"
              className="kit-input tr-input"
              style={{ width: 170, textTransform: 'uppercase' }}
              value={code}
              placeholder="ABCD-2345"
              autoComplete="off"
              onChange={e => setCode(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') void join(); }}
            />
          </label>
          <Button id="tr-join" onClick={() => void join()} disabled={joining || !code.trim()}>
            {joining ? 'Joining…' : 'Join'}
          </Button>
        </div>
        {error && (
          <div role="alert" style={{ ...bodySmall, border: `1px solid ${UI.bad}`, color: UI.text, padding: '0.5rem 0.7rem' }}>
            {error}
          </div>
        )}
        {matches === null ? (
          <LoadingRows rows={1} label="Loading your online matches" />
        ) : matches.length === 0 ? (
          <p style={{ ...bodySmall, margin: 0, color: UI.textFaint }}>
            None yet. Start one above with Where set to Online, or join with a code another captain sent you.
          </p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
            {matches.map(m => {
              const others = m.players.filter(p => p && p !== me);
              const status = m.status === 'lobby'
                ? (m.players.some(p => !p) ? 'Waiting for captains' : 'Ready to start')
                : m.status === 'active' ? 'In play' : m.status === 'finished' ? 'Finished' : 'Abandoned';
              return (
                <button
                  key={m.id}
                  type="button"
                  className="tr-row-btn"
                  data-testid="tr-match-row"
                  style={row}
                  onClick={() => navigate(`/match/${m.id}`)}
                >
                  <span style={{ color: UI.text, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {others.length ? `With ${others.join(', ')}` : 'Open match'}
                  </span>
                  <span style={{ ...bodySmall, fontSize: '0.75rem', color: m.status === 'active' ? UI.brass : UI.textFaint }}>
                    {status}{m.isHost ? ' · you host' : ''}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </Panel>
  );
}

const row: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'flex-start',
  gap: '0.15rem',
  width: '100%',
  textAlign: 'left',
  padding: '0.55rem 0.7rem',
  background: 'transparent',
  border: `1px solid ${UI.rule}`,
  cursor: 'pointer',
  font: 'inherit',
};
