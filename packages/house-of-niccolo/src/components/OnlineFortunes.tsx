import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, SelectField } from '../lib/Kit';
import { LoadingRows } from '../lib/Loading';
import { cleanCode, matchApi, type MatchSummary } from '../lib/matchClient';
import { Icon } from './icons';
import { FONT, UI } from '../theme';

const api = matchApi('house-of-niccolo');

/**
 * The lobby's online fortunes (multiplayer-scope.md §4.6): open a table of two to four merchants and pass
 * its code on, join one by its code, and reopen the games this account is in. Each opens at /online/:id.
 */
export default function OnlineFortunes() {
  const navigate = useNavigate();
  const [matches, setMatches] = useState<MatchSummary[] | null>(null);
  const [players, setPlayers] = useState(2);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchMatches = useCallback(async () => {
    const r = await api.list();
    if (r.ok) {
      setMatches(Array.isArray(r.data.matches) ? r.data.matches : []);
      return;
    }
    setMatches([]);
    setError(r.message);
  }, []);
  useEffect(() => {
    void fetchMatches();
  }, [fetchMatches]);

  const open = async () => {
    setBusy(true);
    setError(null);
    // Real time, with a shared clock: no turns to time, so no turn limit.
    const r = await api.create({ players, name: 'Online fortunes' }, null);
    setBusy(false);
    if (!r.ok) return setError(r.message);
    navigate(`/online/${r.data.matchId}`);
  };
  const join = async () => {
    const clean = cleanCode(code);
    if (!clean) return setError('A code is eight letters and numbers, like ABCD-2345.');
    setBusy(true);
    setError(null);
    const r = await api.join(clean);
    setBusy(false);
    if (!r.ok) return setError(r.status === 404 ? 'No open table has that code. A code stops working once its game begins.' : r.message);
    navigate(`/online/${r.data.matchId}`);
  };

  return (
    <div data-testid="hn-online" style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem', margin: '0 0 1.8rem' }}>
      <h2 className="hn-h3" style={{ fontSize: '1.08rem', margin: 0 }}><Icon name="rivals" size={20} /><span>Online fortunes</span></h2>
      <p style={{ margin: 0, color: UI.textSoft, fontSize: '0.88rem', lineHeight: 1.6 }}>
        Two to four merchants at one table, in real time: one plays the Charetty house, the others St Pol, Doria and the Vatachino.
        The clock is shared and runs at the slowest pace anyone asks for. The richest house of the people at the table in 1484 wins.
      </p>
      <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <SelectField id="hn-online-players" label="Merchants" value={String(players)} onChange={e => setPlayers(Number(e.target.value))}>
          <option value="2">Two</option>
          <option value="3">Three</option>
          <option value="4">Four</option>
        </SelectField>
        <Button tone="primary" id="hn-online-open" className="nr-btn" disabled={busy} onClick={() => void open()}>
          Open a table
        </Button>
      </div>
      <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.85rem', color: UI.textSoft }}>
          Join with a code
          <input
            id="hn-online-code-in"
            className="kit-input"
            style={{ width: 170, textTransform: 'uppercase', fontFamily: FONT.data }}
            value={code}
            placeholder="ABCD-2345"
            autoComplete="off"
            onChange={e => setCode(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter') void join();
            }}
          />
        </label>
        <Button id="hn-online-join" className="nr-btn" disabled={busy || !code.trim()} onClick={() => void join()}>
          Join
        </Button>
      </div>
      {error && (
        <p role="alert" style={{ margin: 0, fontSize: '0.86rem', color: UI.text, border: `1px solid ${UI.badRule}`, background: UI.tintBad, borderRadius: 4, padding: '0.5rem 0.7rem' }}>
          {error}
        </p>
      )}
      {matches === null ? (
        <LoadingRows rows={1} label="Loading your online games" />
      ) : matches.length === 0 ? (
        <p style={{ margin: 0, color: UI.textSoft, fontSize: '0.86rem', fontStyle: 'italic' }}>No online games yet.</p>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
          {matches.map(m => (
            <button
              key={m.id}
              type="button"
              data-testid="hn-online-row"
              className="hn-online-row"
              onClick={() => navigate(`/online/${m.id}`)}
            >
              <span style={{ fontWeight: 700 }}>{m.players.filter(Boolean).join(', ') || 'Online fortunes'}</span>
              <span style={{ fontSize: '0.8rem', color: UI.textSoft }}>
                {m.status === 'lobby' ? 'Waiting to begin' : m.status === 'active' ? 'Being played' : 'Over'}
                {m.isHost ? ' · you opened it' : ''}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
