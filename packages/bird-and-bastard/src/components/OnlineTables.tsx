/**
 * Playing with friends, on the lobby: open a table and pass its code on, sit down at one by its code, and go back to the tables this account is at. Until
 * there is a relay to carry matches it says that this is not open yet, and offers nothing that would not work (online/portal.ts).
 */
import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from '../hooks/route';
import { isOpen, tables, NOT_OPEN } from '../online/portal';
import { Button, Field, SelectField } from '../lib/Kit';
import { BusyLabel, LoadingRows } from '../lib/Loading';
import { cleanCode, type MatchSummary } from '../lib/matchClient';
import { DIFFICULTY } from '../sim/rules';
import type { Difficulty } from '../sim/types';

const HOW: Record<Difficulty, string> = {
  gentle: 'They buy land and wall it in, and never go to law or ride out.',
  fair: 'They go to law where the odds are close to even, and ride out when they are fairly sure of it.',
  hard: 'They decide twice as often as at Gentle, sue on less than even odds, and ride out more readily.',
};
const COMPUTERS: Record<number, string> = { 2: 'The computer plays the other two houses.', 3: 'The computer plays the fourth house.', 4: 'Nobody but people.' };

export function OnlineTables() {
  const navigate = useNavigate();
  const [open, setOpen] = useState<boolean | null | undefined>(undefined);
  const [list, setList] = useState<MatchSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<'open' | 'join' | null>(null);
  const [players, setPlayers] = useState(2);
  const [years, setYears] = useState(8);
  const [difficulty, setDifficulty] = useState<Difficulty>('fair');
  const [code, setCode] = useState('');

  const fetchAll = useCallback(async () => {
    setError(null);
    const [o, r] = await Promise.all([isOpen(), tables.list()]);
    setOpen(o);
    if (r.ok) setList(Array.isArray(r.data.matches) ? r.data.matches : []);
    else { setList([]); if (r.code !== 'signed_out') setError(r.message); }
  }, []);
  useEffect(() => { void fetchAll(); }, [fetchAll]);

  const make = async () => {
    setBusy('open');
    setError(null);
    // One clock for everybody, and no turns to be late with.
    const r = await tables.create({ players, years, difficulty, name: 'Rivals' }, null);
    setBusy(null);
    if (!r.ok) { setError(r.message); return; }
    navigate(`/online/${encodeURIComponent(r.data.matchId)}`);
  };
  const join = async () => {
    const clean = cleanCode(code);
    if (!clean) { setError('A code is eight letters and figures, like ABCD-2345.'); return; }
    setBusy('join');
    setError(null);
    const r = await tables.join(clean);
    setBusy(null);
    if (!r.ok) { setError(r.status === 404 ? 'No table has that code. A code is of no more use once its match has begun.' : r.message); return; }
    navigate(`/online/${encodeURIComponent(r.data.matchId)}`);
  };
  const mine = list ?? [];
  return (
    <section className="bb-online" aria-labelledby="online-title" data-testid="online" data-open={open === undefined ? undefined : String(open)}>
      <h2 id="online-title">Playing with friends</h2>
      {open === undefined ? <LoadingRows rows={1} label="Asking after your tables" /> : (
        <>
          {open === false && <p data-testid="online-shut">{NOT_OPEN}</p>}
          {open === null && <div role="alert"><p>Whether there is anybody to play with could not be asked just now.</p><Button onClick={() => { setOpen(undefined); void fetchAll(); }}>Try again</Button></div>}
          {open && (
            <>
              <p>Rivals, for two to four people, each with an account and a browser of his own, all at the table together. One clock serves everybody.</p>
              <details className="bb-online-new">
                <summary data-testid="online-new"><span>Open a table</span></summary>
                <div className="bb-form">
                  <SelectField label="People" value={players} hint={COMPUTERS[players]} onChange={e => setPlayers(Number(e.target.value))} data-testid="online-players">
                    <option value={2}>Two</option><option value={3}>Three</option><option value={4}>Four</option>
                  </SelectField>
                  <SelectField label="How long" value={years} hint="At Normal a year is four minutes. The match is kept every half year, and can be gone on with another day." onChange={e => setYears(Number(e.target.value))} data-testid="online-years">
                    {[8, 14, 20].map(y => <option key={y} value={y}>{y} years, to Michaelmas {1345 + y}</option>)}
                  </SelectField>
                  {players < 4 && <SelectField label="The computer’s houses" value={difficulty} hint={HOW[difficulty]} onChange={e => setDifficulty(e.target.value as Difficulty)}>
                    {(Object.keys(DIFFICULTY) as Difficulty[]).map(d => <option key={d} value={d}>{DIFFICULTY[d].label}</option>)}
                  </SelectField>}
                  <Button tone="primary" disabled={busy !== null} onClick={() => void make()} data-testid="online-open">{busy === 'open' ? <BusyLabel>Opening</BusyLabel> : 'Open the table'}</Button>
                </div>
              </details>
              <form className="bb-online-join" onSubmit={e => { e.preventDefault(); void join(); }}>
                <Field label="Sit down with a code" value={code} placeholder="ABCD-2345" autoComplete="off" autoCapitalize="characters" maxLength={12} onChange={e => setCode(e.target.value)} data-testid="online-code" />
                <Button type="submit" disabled={busy !== null || !code.trim()} data-testid="online-join">{busy === 'join' ? <BusyLabel>Sitting down</BusyLabel> : 'Sit down'}</Button>
              </form>
            </>
          )}
          {error && <p role="alert" className="bb-error" data-testid="online-error">{error}</p>}
          {mine.length > 0 && (
            <ul className="bb-saves" data-testid="online-list">
              {mine.map(m => {
                const others = m.players.filter((p, i) => p && i !== m.seat);
                const where = m.status === 'lobby' ? (m.players.some(p => !p) ? 'Waiting for people to sit down' : 'Ready to begin') : m.status === 'active' ? (m.retired ? 'Going on without you' : m.awaited ? 'Somebody says that it is over, and your word is waited for' : 'Being played') : 'Over';
                // With no relay nobody can sit down, at this table or any other: what has ended can still be read.
                const kept = open === false && (m.status === 'lobby' || (m.status === 'active' && !m.retired));
                return (
                  <li key={m.id}>
                    <div><b>{others.length ? `With ${others.join(', ')}` : 'A table of your own'}</b><small>{where} · {new Date(m.updatedAt).toLocaleString()}</small></div>
                    {kept ? <span className="bb-soft" data-testid="online-kept">Kept until there is playing with friends</span> : <Button size="small" tone={m.status === 'active' && !m.retired ? 'primary' : undefined} onClick={() => navigate(`/online/${encodeURIComponent(m.id)}`)}>{m.status === 'active' && !m.retired ? 'Sit down' : 'Open'}</Button>}
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
