import { useCallback, useEffect, useState } from 'react';
import { HOUSE_FOUNDING_COST } from '../../sim/actions';
import type { HouseBoard } from '../../hooks/useGameHybrid';
import { Button } from '../../lib/Kit';
import { gr } from '../../lib/format';
import { UI } from '../../theme';
import { Blurb, Meta, Panel, Row } from '../ui';
import type { PlaceProps } from '../types';

/**
 * Houses between players: the houses ranked by their members' standing, this character's own house
 * (its members, its code to pass on, the head's power to turn a member out, leaving), and founding or
 * joining one. Housemates cannot duel each other. Every change is made by the server
 * (api/game/index.ts); this place only asks. Shown only for a character kept by the server.
 */
export default function Houses(p: PlaceProps) {
  const { s } = p;
  const [board, setBoard] = useState<HouseBoard | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [leaving, setLeaving] = useState(false);

  const refresh = useCallback(async () => {
    if (!p.houses) return;
    const r = await p.houses.list();
    if (typeof r === 'string') setError(r); else setBoard(r);
  }, [p.houses]);
  useEffect(() => { void refresh(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  if (!p.houses) {
    return (
      <Panel title="Houses">
        <Blurb>Houses are for characters kept by the server. Make one in the lobby to found or join a house.</Blurb>
      </Panel>
    );
  }
  const run = async (f: () => Promise<string | null>) => {
    setBusy(true);
    setError(null);
    const e = await f();
    setBusy(false);
    setLeaving(false);
    if (e) setError(e);
    await refresh();
  };
  const mine = board?.house ?? null;
  const notFree = s.status.kind !== 'free' ? 'You must be free in Bruges to found a house.' : null;

  return (
    <>
      {error && <div role="alert" style={{ fontSize: '0.8rem', color: UI.bad, margin: '0 0 0.5rem' }}>{error}</div>}
      {mine ? (
        <Panel title={mine.name} aside={<Meta>{mine.isHead ? 'you are its head' : 'your house'}</Meta>}>
          <Blurb>
            Pass on its code to bring someone in: <span data-testid="nr-house-code" style={{ fontFamily: 'var(--ui-font-data, monospace)', color: UI.text }}>{mine.inviteCode}</span>.
            Housemates cannot duel each other. At most ten members.
          </Blurb>
          {mine.members.map(m => (
            <Row key={m.id}>
              <div style={{ flex: 1 }} data-testid="nr-house-member">
                <div style={{ fontSize: '0.88rem' }}>
                  {m.name}{m.you ? ' (you)' : ''} <span style={{ color: UI.textFaint, fontSize: '0.75rem' }}>level {m.level}</span>
                </div>
                <Meta>{m.owner}'s character · standing {m.standing}{m.head ? ' · head of the house' : ''}</Meta>
              </div>
              {mine.isHead && !m.you && (
                <Button size="small" tone="quiet" disabled={busy} onClick={() => void run(() => p.houses!.expel(m.id))}>Turn out</Button>
              )}
            </Row>
          ))}
          <div style={{ marginTop: '0.6rem', display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
            {!leaving ? (
              <Button data-testid="nr-house-leave" size="small" tone="quiet" disabled={busy} onClick={() => setLeaving(true)}>Leave the house</Button>
            ) : (
              <>
                <span style={{ fontSize: '0.8rem' }}>
                  Leave {mine.name}?{mine.isHead && mine.members.length > 1 ? ' The member there longest becomes its head.' : mine.members.length === 1 ? ' You are its last member, so it closes.' : ''}
                </span>
                <Button data-testid="nr-house-leave-confirm" size="small" tone="danger" disabled={busy} onClick={() => void run(() => p.houses!.quit())}>Leave</Button>
                <Button size="small" tone="quiet" disabled={busy} onClick={() => setLeaving(false)}>Stay</Button>
              </>
            )}
          </div>
        </Panel>
      ) : (
        <Panel title="A house of your own" aside={<Meta>{gr(HOUSE_FOUNDING_COST)} to found</Meta>}>
          <Blurb>
            Found a house and pass its code to other players, or join one with the code its members give you.
            A house's standing is its members' standing together. Housemates cannot duel each other.
          </Blurb>
          <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'flex-end', flexWrap: 'wrap', marginBottom: '0.6rem' }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem', fontSize: '0.75rem', color: UI.textSoft }}>
              Name
              <input id="nr-house-name" className="kit-input" maxLength={40} value={name} onChange={e => setName(e.target.value)} placeholder="The Charetty" />
            </label>
            <Button id="nr-house-found" size="small" tone="primary"
              disabled={busy || name.trim().length < 3 || !!notFree || s.groats < HOUSE_FOUNDING_COST}
              disabledReason={notFree ?? (s.groats < HOUSE_FOUNDING_COST ? `Founding costs ${gr(HOUSE_FOUNDING_COST)}.` : name.trim().length < 3 ? 'Give it a name of three letters or more.' : undefined)}
              onClick={() => void run(() => p.houses!.found(name.trim()))}>
              Found
            </Button>
          </div>
          <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'flex-end', flexWrap: 'wrap' }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem', fontSize: '0.75rem', color: UI.textSoft }}>
              Join with a code
              <input id="nr-house-code-in" className="kit-input" style={{ textTransform: 'uppercase', width: 150 }} value={code} onChange={e => setCode(e.target.value)} placeholder="ABCD-2345" autoComplete="off" />
            </label>
            <Button id="nr-house-join" size="small" disabled={busy || !code.trim()} onClick={() => void run(() => p.houses!.join(code))}>Join</Button>
          </div>
        </Panel>
      )}
      <Panel title="The houses of Bruges" aside={<Meta>by standing</Meta>}>
        {board === null && <Meta>Reading the houses…</Meta>}
        {board !== null && board.houses.length === 0 && <Meta>No player has founded a house yet.</Meta>}
        {(board?.houses ?? []).map((h, i) => (
          <Row key={h.id}>
            <div style={{ flex: 1 }} data-testid="nr-house-row">
              <div style={{ fontSize: '0.88rem' }}>{i + 1}. {h.name}</div>
              <Meta>{h.members} member{h.members === 1 ? '' : 's'} · standing {h.standing}</Meta>
            </div>
          </Row>
        ))}
      </Panel>
    </>
  );
}
