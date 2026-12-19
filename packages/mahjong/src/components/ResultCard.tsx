/**
 * The end of a hand (who won, how the score was made, who paid) and the end of the game.
 */
import { Button } from '../lib/Kit';
import Tile from './Tile';
import { MeldRow, BonusRow } from './Table';
import { FONT, UI, signedPoints } from '../theme';
import { seatWind, type GameState } from '../sim/state';
import { WIND_NAMES, kindName, kindOf } from '../sim/tiles';

function Overlay({ children, label }: { children: React.ReactNode; label: string }) {
  return (
    <div role="dialog" aria-modal="true" aria-label={label} style={{ position: 'fixed', inset: 0, background: UI.scrim, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 12, zIndex: 50, overflowY: 'auto' }}>
      <div className="mj-card mj-modal-in" style={{ width: 640, maxWidth: '100%', maxHeight: '96vh', overflowY: 'auto', padding: 'clamp(14px, 3vw, 24px)' }}>{children}</div>
    </div>
  );
}

export function HandResultCard({ s, onNext, showIndex, tileW }: { s: GameState; onNext: () => void; showIndex: boolean; tileW: number }) {
  const r = s.result!;
  const youWon = r.winner === 0;
  if (r.outcome === 'draw') {
    return (
      <Overlay label="The hand is drawn">
        <h2 style={{ fontFamily: FONT.display, margin: '0 0 0.5rem', color: UI.text }}>A drawn hand</h2>
        <p style={{ color: UI.soft, lineHeight: 1.6, margin: '0 0 1rem' }}>
          The wall ran out before anyone completed a hand. Nobody pays, and {s.dealer === 0 ? 'you stay' : `${s.players[s.dealer].name} stays`} as
          East for the next deal. Drawn hands are common when everyone is waiting for the same tiles.
        </p>
        <Button tone="primary" onClick={onNext} data-testid="next-hand" autoFocus>
          Next hand
        </Button>
      </Overlay>
    );
  }
  const w = r.winner!;
  const winner = s.players[w];
  const sc = r.score!;
  const title = youWon ? 'Mahjong! You win the hand.' : `${winner.name} wins the hand.`;
  const how =
    r.from === null
      ? `${youWon ? 'You' : winner.name} drew the ${kindName(kindOf(r.tile!))} from the wall: a self-drawn win, so all three opponents pay.`
      : `${youWon ? 'You' : winner.name} claimed ${r.from === 0 ? 'your' : `${s.players[r.from].name}'s`} discarded ${kindName(kindOf(r.tile!))}. The discarder pays the full amount and the other two pay half.`;
  const wonWith = r.tile;
  return (
    <Overlay label={title}>
      <p style={{ textTransform: 'uppercase', letterSpacing: '0.14em', fontSize: '0.72rem', fontWeight: 700, color: youWon ? UI.gold : UI.accent, margin: '0 0 0.3rem' }}>
        Hand {s.handNo} · {WIND_NAMES[s.roundWind]} round · {WIND_NAMES[seatWind(s, w)]} seat
      </p>
      <h2 data-testid="result-title" style={{ fontFamily: FONT.display, margin: '0 0 0.4rem', color: UI.text, fontSize: '1.6rem' }}>
        {title}
      </h2>
      <p style={{ color: UI.soft, lineHeight: 1.55, margin: '0 0 0.9rem' }}>{how}</p>

      <div style={{ background: 'var(--felt-b)', borderRadius: 12, padding: 10, display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'flex-end', marginBottom: 12 }}>
        <div style={{ display: 'flex', gap: 2, flexWrap: 'wrap' }}>
          {r.hand.map(t => (
            <Tile key={t} kind={kindOf(t)} w={tileW} showIndex={showIndex} suggested={t === wonWith} />
          ))}
        </div>
        <MeldRow melds={winner.melds} w={tileW} showIndex={showIndex} />
        <BonusRow tiles={winner.bonus} w={Math.round(tileW * 0.7)} />
      </div>

      <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: 12 }} data-testid="faan-table">
        <tbody>
          {sc.items.length === 0 && (
            <tr>
              <td style={{ padding: '6px 4px', color: UI.soft }} colSpan={2}>
                A Chicken Hand: complete, but with no scoring patterns. It scores the minimum.
              </td>
            </tr>
          )}
          {sc.items.map((i, n) => (
            <tr key={n} style={{ borderTop: `1px solid ${UI.rule}` }}>
              <td style={{ padding: '6px 4px', verticalAlign: 'top' }}>
                <div style={{ fontWeight: 700, color: UI.text }}>{i.name}</div>
                <div style={{ fontSize: '0.82rem', color: UI.faint, lineHeight: 1.45 }}>{i.why}</div>
              </td>
              <td style={{ padding: '6px 4px', textAlign: 'right', fontWeight: 700, color: UI.gold, whiteSpace: 'nowrap', verticalAlign: 'top' }}>
                {i.faan >= 13 ? 'Limit' : `${i.faan} faan`}
              </td>
            </tr>
          ))}
          <tr style={{ borderTop: `2px solid ${UI.ruleStrong}` }}>
            <td style={{ padding: '8px 4px', fontWeight: 800, color: UI.text }}>Total{sc.limit ? ' (limit hand)' : ''}</td>
            <td style={{ padding: '8px 4px', textAlign: 'right', fontWeight: 800, color: UI.text }} data-testid="faan-total">
              {sc.faan} faan
            </td>
          </tr>
        </tbody>
      </table>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 8, marginBottom: 14 }}>
        {s.players.map((p, i) => (
          <div key={i} style={{ border: `1px solid ${UI.rule}`, borderRadius: 10, padding: '6px 10px', background: UI.raised }}>
            <div style={{ fontSize: '0.8rem', color: UI.faint }}>{p.name}</div>
            <div style={{ fontWeight: 800, color: r.delta[i] > 0 ? UI.good : r.delta[i] < 0 ? UI.bad : UI.soft, fontVariantNumeric: 'tabular-nums' }}>
              {signedPoints(r.delta[i])}
            </div>
            <div style={{ fontSize: '0.78rem', color: UI.soft, fontVariantNumeric: 'tabular-nums' }}>now {p.score}</div>
          </div>
        ))}
      </div>
      <Button tone="primary" onClick={onNext} data-testid="next-hand" autoFocus>
        Next hand
      </Button>
    </Overlay>
  );
}

export function GameOverCard({ s, onLobby, onAgain }: { s: GameState; onLobby: () => void; onAgain: () => void }) {
  const order = [0, 1, 2, 3].sort((a, b) => s.players[b].score - s.players[a].score);
  const place = order.indexOf(0);
  const placeWords = ['first', 'second', 'third', 'fourth'][place];
  const wins = s.history.filter(h => h.winner === 0).length;
  return (
    <Overlay label="The game is over">
      <h2 style={{ fontFamily: FONT.display, margin: '0 0 0.4rem', color: UI.text, fontSize: '1.7rem' }} data-testid="game-over">
        {place === 0 ? 'You top the table.' : `You finish ${placeWords}.`}
      </h2>
      <p style={{ color: UI.soft, lineHeight: 1.55, margin: '0 0 1rem' }}>
        {s.history.length} hands played. You won {wins} of them
        {s.history.filter(h => h.outcome === 'draw').length ? `, and ${s.history.filter(h => h.outcome === 'draw').length} were drawn` : ''}.
      </p>
      <ol style={{ listStyle: 'none', padding: 0, margin: '0 0 1rem', display: 'grid', gap: 6 }}>
        {order.map((i, n) => (
          <li key={i} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 12px', borderRadius: 10, background: n === 0 ? UI.goldSoft : UI.raised, border: `1px solid ${UI.rule}` }}>
            <span style={{ fontWeight: 800, color: UI.gold, width: 22 }}>{n + 1}</span>
            <span style={{ fontWeight: 700, color: UI.text, flex: 1 }}>{s.players[i].name}</span>
            <span style={{ fontVariantNumeric: 'tabular-nums', color: UI.text }}>{s.players[i].score}</span>
          </li>
        ))}
      </ol>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <Button tone="primary" onClick={onAgain}>New game</Button>
        <Button onClick={onLobby}>Back to the lobby</Button>
      </div>
    </Overlay>
  );
}
