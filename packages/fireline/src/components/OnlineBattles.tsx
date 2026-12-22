import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, SelectField, Toggle } from '../lib/Kit';
import { LoadingRows } from '../lib/Loading';
import { cleanCode, matchApi, type MatchSummary } from '../lib/matchClient';
import { MAP_TYPES } from '../sim/rules';
import { FONT, UI } from '../theme';

const api = matchApi('fireline');

const MAP_NAMES: Record<string, string> = {
  random: 'Random map',
  classic: 'Classic',
  river: 'River',
  highlands: 'Highlands',
  lakes: 'Lakes',
  plains: 'Plains',
  canyon: 'Canyon',
  coast: 'Coast',
  island: 'Island',
  expanse: 'Expanse',
};

/**
 * The lobby's online battles (multiplayer-scope.md §4.5): open a one-on-one battle and pass its code on,
 * join one by its code, and reopen the ones this account is in. Each opens at /online/:id.
 */
export default function OnlineBattles() {
  const navigate = useNavigate();
  const [matches, setMatches] = useState<MatchSummary[] | null>(null);
  const [map, setMap] = useState('random');
  const [players, setPlayers] = useState(2);
  const [teams, setTeams] = useState(false);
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
    // A real-time battle has no turns to time: no turn limit.
    const r = await api.create({ players, mode: players === 4 && teams ? 'teams' : 'ffa', map, name: players === 4 && teams ? 'Two against two' : 'Online battle' }, null);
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
    if (!r.ok) return setError(r.status === 404 ? 'No open battle has that code. A code stops working once its battle starts.' : r.message);
    navigate(`/online/${r.data.matchId}`);
  };

  return (
    <div data-testid="fl-online" style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
      <p style={{ margin: 0, color: UI.textSoft, fontSize: '0.9rem', lineHeight: 1.5 }}>
        Against other commanders, in real time: one on one, three or four each for themselves, or two against two. Nobody can pause or change the speed. Leaving a battle surrenders it, and so does being away five minutes while the others wait.
      </p>
      <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <SelectField id="fl-online-map" label="Map" value={map} onChange={e => setMap(e.target.value)}>
          {['random', ...MAP_TYPES].map(m => (
            <option key={m} value={m}>
              {MAP_NAMES[m] ?? m}
            </option>
          ))}
        </SelectField>
        <SelectField id="fl-online-players" label="Commanders" value={String(players)} onChange={e => setPlayers(Number(e.target.value))}>
          <option value="2">Two</option>
          <option value="3">Three</option>
          <option value="4">Four</option>
        </SelectField>
        {players === 4 && (
          <Toggle id="fl-online-teams" pressed={teams} onPressedChange={setTeams}>
            Two against two
          </Toggle>
        )}
        <Button tone="primary" id="fl-online-open" disabled={busy} onClick={() => void open()}>
          Open a battle
        </Button>
      </div>
      <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.8rem', color: UI.textSoft }}>
          Join with a code
          <input
            id="fl-online-code-in"
            className="kit-input"
            style={{ width: 170, textTransform: 'uppercase', fontFamily: FONT.mono }}
            value={code}
            placeholder="ABCD-2345"
            autoComplete="off"
            onChange={e => setCode(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter') void join();
            }}
          />
        </label>
        <Button id="fl-online-join" disabled={busy || !code.trim()} onClick={() => void join()}>
          Join
        </Button>
      </div>
      {error && (
        <p role="alert" style={{ margin: 0, fontSize: '0.85rem', color: UI.text, border: `1px solid ${UI.bad}`, background: UI.tintBad, padding: '0.5rem 0.7rem' }}>
          {error}
        </p>
      )}
      {matches === null ? (
        <LoadingRows rows={1} label="Loading your online battles" />
      ) : matches.length === 0 ? (
        <p style={{ margin: 0, color: UI.textFaint, fontSize: '0.85rem' }}>No online battles yet.</p>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
          {matches.map(m => (
            <button
              key={m.id}
              type="button"
              data-testid="fl-online-row"
              onClick={() => navigate(`/online/${m.id}`)}
              style={{
                display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: '0.15rem', width: '100%', textAlign: 'left',
                padding: '0.6rem 0.8rem', background: UI.panel, border: `1px solid ${UI.rule}`, color: UI.text, cursor: 'pointer', font: 'inherit', minHeight: 44,
              }}
            >
              <span style={{ fontWeight: 600 }}>{m.players.filter(Boolean).join(' against ') || 'Online battle'}</span>
              <span style={{ fontSize: '0.78rem', color: UI.textSoft }}>
                {m.status === 'lobby' ? 'Waiting to start' : m.status === 'active' ? 'Being fought' : 'Over'}
                {m.isHost ? ' · you opened it' : ''}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
