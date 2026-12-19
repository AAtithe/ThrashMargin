import { useCallback, useEffect, useState } from 'react';
import { OPPONENTS, OPPONENT, CONFIG } from '../../sim/content';
import { Button } from '../../lib/Kit';
import type { Rival } from '../../hooks/useGameHybrid';
import { BATTLE_STATS } from '../../sim/types';
import { UI } from '../../theme';
import { duration, gr } from '../../lib/format';
import { Blurb, Meta, Panel, Row } from '../ui';
import ActButton from './ActButton';
import type { PlaceProps } from '../types';

/** A rough reading of an opponent against the player's own total, in the words a street would use. */
function reading(mine: number, theirs: number): { text: string; colour: string } {
  const r = mine / theirs;
  if (r > 2) return { text: 'no contest', colour: UI.good };
  if (r > 1.25) return { text: 'you should win', colour: UI.good };
  if (r > 0.85) return { text: 'an even fight', colour: UI.warn };
  if (r > 0.5) return { text: 'you will probably lose', colour: UI.bad };
  return { text: 'do not', colour: UI.bad };
}

export default function Duels(p: PlaceProps) {
  const { s, now } = p;
  const mine = BATTLE_STATS.reduce((n, k) => n + s.battle[k], 0);
  const last = s.lastFight;
  return (
    <>
      {last && (
        <Panel title={`Last fight: ${OPPONENT[last.opponentId]?.name ?? last.opponentName ?? 'a stranger'}`} aside={<Meta colour={last.outcome === 'won' ? UI.good : last.outcome === 'lost' ? UI.bad : UI.warn}>{last.outcome}</Meta>}>
          <div style={{ maxHeight: 180, overflowY: 'auto' }}>
            {last.lines.map((line, i) => (
              <div key={i} style={{ fontSize: '0.75rem', color: UI.textSoft, lineHeight: 1.5 }}>{line}</div>
            ))}
          </div>
        </Panel>
      )}
      {p.rivals && <Rivals p={p} />}
      <Panel title="Duels" aside={<Meta>{CONFIG.duel.energyCost} energy a fight</Meta>}>
        <Blurb>
          You fight with the Health you have. A beaten opponent needs {CONFIG.duel.opponentRecoveryMinutes} minutes before
          they can be fought again; a beaten player goes to the Infirmary.
        </Blurb>
        {OPPONENTS.map(o => {
          const theirs = BATTLE_STATS.reduce((n, k) => n + o.stats[k], 0);
          const read = reading(mine, theirs);
          const recovering = (s.opponents[o.id] ?? 0) > now;
          return (
            <Row key={o.id} style={{ alignItems: 'flex-start' }}>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: '0.88rem' }}>{o.name} <span style={{ color: UI.textFaint, fontSize: '0.75rem' }}>level {o.level}</span></div>
                <Blurb>{o.blurb}</Blurb>
                <Meta>
                  <span style={{ color: read.colour }}>{read.text}</span> · purse {gr(o.groats[0])} to {gr(o.groats[1])}
                  {recovering ? ` · recovering, ${duration((s.opponents[o.id] ?? 0) - now)}` : ''}
                </Meta>
              </div>
              <ActButton p={p} verb={{ type: 'DUEL', opponentId: o.id }} tone={read.colour === UI.bad ? 'danger' : 'default'}>Fight</ActButton>
            </Row>
          );
        })}
      </Panel>
    </>
  );
}

/** Where a rival is, in the street's words. */
function whereabouts(r: Rival, now: number): { text: string; free: boolean } {
  const left = r.until && r.until > now ? duration(r.until - now) : null;
  switch (r.status) {
    case 'infirmary': return left ? { text: `in the Infirmary, ${left}`, free: false } : { text: 'about the city', free: true };
    case 'steen': return left ? { text: `in the Steen, ${left}`, free: false } : { text: 'about the city', free: true };
    case 'travelling': return { text: left ? `on the road, ${left}` : 'on the road', free: false };
    case 'abroad': return { text: 'abroad', free: false };
    default: return { text: 'about the city', free: true };
  }
}

/**
 * Other players' characters kept by the server, for this kept character to fight. The server fights
 * the duel against both stored characters at its own time; no groats change hands, and the loser goes
 * to the Infirmary. Of a rival, only name, level, player and whereabouts are ever sent here.
 */
function Rivals({ p }: { p: PlaceProps }) {
  const { s, now } = p;
  const [list, setList] = useState<Rival[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const refresh = useCallback(async () => {
    const r = await p.rivals!.list();
    if (typeof r === 'string') { setError(r); setList([]); } else setList(r);
  }, [p.rivals]);
  useEffect(() => { void refresh(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const mineReason = s.status.kind !== 'free' ? 'You are not free to fight.'
    : s.bars.energy.cur < CONFIG.duel.energyCost ? `A fight takes ${CONFIG.duel.energyCost} energy.` : null;

  const fight = async (r: Rival) => {
    setBusy(r.id);
    setError(null);
    const e = await p.rivals!.duel(r.id);
    setBusy(null);
    if (e) setError(e);
    await refresh();
  };

  return (
    <Panel title="Rivals" aside={<Meta>other players, kept by the server</Meta>}>
      <Blurb>
        Characters other players keep on the server. The server fights the duel at its own time, against both
        characters as they stand; no purse changes hands, and whoever loses goes to the Infirmary.
      </Blurb>
      {error && <div role="alert" style={{ fontSize: '0.8rem', color: UI.bad, margin: '0.3rem 0' }}>{error}</div>}
      {list === null && <Meta>Looking for rivals…</Meta>}
      {list !== null && list.length === 0 && !error && (
        <Meta>No other player keeps a character on the server yet.</Meta>
      )}
      {(list ?? []).map(r => {
        const w = whereabouts(r, now);
        const reason = mineReason ?? (r.housemate ? `${r.name} is of your own house.` : w.free ? null : `${r.name} is ${w.text.split(',')[0]}.`);
        return (
          <Row key={r.id} style={{ alignItems: 'flex-start' }}>
            <div style={{ flex: 1 }} data-testid="nr-rival">
              <div style={{ fontSize: '0.88rem' }}>{r.name} <span style={{ color: UI.textFaint, fontSize: '0.75rem' }}>level {r.level}</span></div>
              <Meta>{r.owner}'s character · {w.text}</Meta>
            </div>
            <Button
              data-testid="nr-rival-fight"
              size="small"
              disabled={!!reason || busy !== null}
              disabledReason={reason ?? undefined}
              onClick={() => void fight(r)}
            >
              {busy === r.id ? 'Fighting…' : 'Fight'}
            </Button>
          </Row>
        );
      })}
    </Panel>
  );
}
