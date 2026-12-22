/**
 * The close of the voyage as a full scene rather than a plain card: a painted picture over the
 * reckoning. A human captain's win is the fleet under sail at sunrise with the winner's banner at
 * the main; a computer captain's win is fog on a grey sea and one ship alone. Below the picture, the
 * same words, standings and button the old victory card carried (the tour driver reads the heading:
 * "carry/carries the company" or "finish/finishes richest" must stay in it).
 *
 * All art is original inline SVG coloured by tokens (both modes, styles.css); the sun, the swell and
 * the fog move only under the Motion rules (`.tr-scene-*` in styles.css).
 */
import type { CSSProperties, ReactNode } from 'react';
import { FONT, UI, HUD, captainInk, money } from '../../theme';
import { assetValue } from '../../sim/actions';
import type { Captain, GameState } from '../../sim/types';
import { TeaChest } from '../Art';
import { Button } from '../ui';

export interface EndSceneProps {
  state: GameState;
  winner: Captain;
  onLobby: () => void;
}

export default function EndScene({ state, winner, onLobby }: EndSceneProps) {
  const won = winner.kind === 'human';
  const voyage = state.rules === 'voyage';
  const fleetOf = (c: Captain) => state.ships.filter(s => s.ownerId === c.id).length;
  const ships = fleetOf(winner);
  const standings = [...state.captains].sort((a, b) =>
    a.id === winner.id ? -1 : b.id === winner.id ? 1 : assetValue(state, b) - assetValue(state, a),
  );
  const rivals = state.captains.filter(c => c.id !== winner.id).map(c => c.colour);

  return (
    <div style={backdrop} className={won ? 'tr-scene tr-scene--dawn' : 'tr-scene tr-scene--fog'} role="dialog" aria-modal="true" aria-labelledby="tr-end-title">
      <div style={card} className="tr-hud-card tr-card-enter">
        <div style={picture} aria-hidden="true">
          {won ? <Sunrise winner={winner.colour} fleet={rivals} /> : <Fog />}
        </div>
        <div style={body}>
          <span className="tr-eyebrow" style={{ letterSpacing: '0.2em' }}>
            Round {state.round} · {won ? (voyage ? 'The season closes' : 'The company is yours') : voyage ? 'The season closes' : 'The company passes to a rival'}
          </span>
          <h2 id="tr-end-title" style={{ fontFamily: FONT.display, fontSize: 'clamp(1.4rem, 4.6vw, 2rem)', lineHeight: 1.15, margin: 0, color: HUD.hudText }}>
            <span aria-hidden="true" style={{ display: 'inline-block', width: 12, height: 12, borderRadius: '50%', background: winner.colour, marginRight: 8, verticalAlign: '0.12em', boxShadow: `0 0 0 2px ${HUD.card}, 0 0 0 3px ${HUD.hairline}` }} />
            {winner.name === 'You'
              ? voyage ? 'You finish richest' : 'You carry the company'
              : voyage ? `${winner.name} finishes richest` : `${winner.name} carries the company`}
          </h2>
          <p style={{ fontFamily: FONT.body, fontSize: '0.86rem', lineHeight: 1.5, margin: 0, color: HUD.hudTextSoft }}>
            {voyage ? (
              <>
                Worth {money(assetValue(state, winner))} at the close: {money(winner.cash)} in hand, {ships} ship
                {ships === 1 ? '' : 's'} and whatever was still in the holds.
              </>
            ) : (
              <>
                {winner.shares} shares, {money(winner.cash)} in hand and {ships} ship{ships === 1 ? '' : 's'} still afloat.
              </>
            )}
            {!won && ' The fog closes on the rest of the table. There is always another season.'}
          </p>
          {/* The final standings, so the close reads as the end of a race rather than one name. */}
          <table style={{ width: '100%', borderCollapse: 'collapse', fontFamily: FONT.data, fontSize: '0.76rem', color: HUD.hudText }}>
            <tbody>
              {standings.map((c, i) => (
                <tr key={c.id} style={{ borderTop: `1px solid ${HUD.hairlineSoft}`, background: i === 0 ? UI.tintBrass : undefined }}>
                  <td style={{ ...cell, width: 28, color: HUD.hudTextSoft }}>{i === 0 ? <Laurel /> : i + 1}</td>
                  {/* The name in its seat's ink (AA in both modes), never the raw seat colour (2.5). */}
                  <td style={{ ...cell, fontFamily: FONT.display, fontSize: '0.88rem', color: captainInk(c.colour) }}>
                    <span aria-hidden="true" style={{ display: 'inline-block', width: 8, height: 8, borderRadius: '50%', background: c.colour, marginRight: 6, boxShadow: `0 0 0 1px ${HUD.selectEdge}` }} />
                    {c.name}
                  </td>
                  {!voyage && <td style={{ ...cell, textAlign: 'right', color: HUD.hudTextSoft }}>{c.shares} sh</td>}
                  <td style={{ ...cell, textAlign: 'right', color: HUD.hudTextSoft }}>worth {money(assetValue(state, c))}</td>
                  {state.hazards?.teaRace && !voyage && (
                    <td style={{ ...cell, textAlign: 'right', color: HUD.hudAccent, whiteSpace: 'nowrap' }}>
                      <TeaChest size={11} /> {c.teaRaceWins ?? 0}/{c.teaRaceSeconds ?? 0}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            <Button tone="primary" className="tr-seal-btn" onClick={onLobby}>
              Back to the lobby
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------------------------- */
/* The pictures                                                                                   */
/* -------------------------------------------------------------------------------------------- */

const stop = (offset: string, token: string, opacity?: number) => (
  <stop offset={offset} style={{ stopColor: token, stopOpacity: opacity ?? 1 }} />
);

/** A clipper under full sail, side on, bow to the right. Origin at the waterline amidships. */
function Clipper({ x, y, s, flag, pennant, dim }: { x: number; y: number; s: number; flag: string; pennant?: string; dim?: boolean }) {
  const sail = dim ? 'var(--tr-scene-silhouette)' : 'var(--tr-sail)';
  const shade = dim ? 'var(--tr-scene-silhouette)' : 'var(--tr-sail-shade)';
  const hull = dim ? 'var(--tr-scene-silhouette)' : 'var(--tr-wood-dark)';
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <g className={dim ? undefined : 'tr-scene-bob'}>
        {/* Hull with a gold line, and the shadow it throws on the water. */}
        {!dim && <ellipse cx={0} cy={3} rx={46} ry={3.2} style={{ fill: 'var(--tr-scene-shadow)' }} />}
        <path d="M-44 -6 L46 -6 Q42 2 32 4 L-36 4 Q-42 0 -44 -6 Z" style={{ fill: hull }} />
        {!dim && <path d="M-42 -4 L45 -4" style={{ stroke: 'var(--tr-brass)', strokeWidth: 1 }} />}
        <path d="M46 -6 L64 -14" style={{ stroke: hull, strokeWidth: 1.6 }} />
        {/* Masts. */}
        {[-24, 2, 26].map(m => (
          <path key={m} d={`M${m} -6 V${m === 2 ? -86 : -74}`} style={{ stroke: hull, strokeWidth: 1.6 }} />
        ))}
        {/* Square sails, bellied, three to a mast; a shade on each lower course. */}
        {[-24, 2, 26].map(m => {
          const top = m === 2 ? -84 : -72;
          const w = m === 2 ? 15 : 13;
          const h = (-10 - top) / 3;
          return (
            <g key={`s${m}`}>
              {[0, 1, 2].map(k => {
                const y0 = top + k * h;
                const ww = w - (2 - k) * 2.2;
                return (
                  <path
                    key={k}
                    d={`M${m - ww} ${y0 + 1} Q${m} ${y0 - 1.5} ${m + ww} ${y0 + 1} L${m + ww + 1.5} ${y0 + h - 1} Q${m + 2} ${y0 + h + 2.5} ${m - ww - 1.5} ${y0 + h - 1} Z`}
                    style={{ fill: k === 2 ? shade : sail, stroke: dim ? 'none' : 'var(--tr-sail-shade)', strokeWidth: 0.5 }}
                  />
                );
              })}
            </g>
          );
        })}
        {/* Jibs to the bowsprit. */}
        <path d="M30 -64 L62 -14 L34 -12 Z" style={{ fill: sail, stroke: dim ? 'none' : 'var(--tr-sail-shade)', strokeWidth: 0.5 }} />
        {/* House flag at the mizzen, and the winner's long banner at the main. */}
        <path d="M-24 -74 L-14 -71 L-24 -68 Z" style={{ fill: flag }} />
        {pennant && (
          <path className="tr-scene-pennant" d="M2 -86 Q16 -90 30 -86 T58 -84 L52 -80 L58 -77 Q44 -79 30 -81 T2 -80 Z" style={{ fill: pennant, stroke: 'var(--tr-wood-edge)', strokeWidth: 0.6 }} />
        )}
      </g>
    </g>
  );
}

function Sunrise({ winner, fleet }: { winner: string; fleet: string[] }) {
  return (
    <svg viewBox="0 0 640 240" preserveAspectRatio="xMidYMid slice" width="100%" height="100%" role="presentation">
      <defs>
        <linearGradient id="tr-dawn-sky" x1="0" y1="0" x2="0" y2="1">
          {stop('0', 'var(--tr-dawn-top)')}
          {stop('0.55', 'var(--tr-dawn-mid)')}
          {stop('1', 'var(--tr-dawn-low)')}
        </linearGradient>
        <radialGradient id="tr-dawn-glow" cx="0.5" cy="0.66" r="0.55">
          {stop('0', 'var(--tr-sun-glow)')}
          {stop('1', 'var(--tr-sun-glow)', 0)}
        </radialGradient>
        <linearGradient id="tr-dawn-sea" x1="0" y1="0" x2="0" y2="1">
          {stop('0', 'var(--tr-sea-mid)')}
          {stop('1', 'var(--tr-sea-deep)')}
        </linearGradient>
      </defs>
      <rect width="640" height="240" fill="url(#tr-dawn-sky)" />
      <rect width="640" height="240" fill="url(#tr-dawn-glow)" />
      {/* Rays, turning very slowly. */}
      <g className="tr-scene-rays" style={{ transformOrigin: '320px 160px' }}>
        {Array.from({ length: 14 }, (_, i) => (
          <path key={i} d="M320 160 L312 -40 L328 -40 Z" transform={`rotate(${i * (360 / 14)} 320 160)`} style={{ fill: 'var(--tr-sun-glow)' }} />
        ))}
      </g>
      <g className="tr-scene-sun">
        <circle cx="320" cy="160" r="40" style={{ fill: 'var(--tr-sun)' }} />
      </g>
      {/* Soft clouds lit from below. */}
      {[[110, 70, 70], [520, 56, 90], [430, 96, 50], [210, 108, 44]].map(([x, y, w], i) => (
        <g key={i} style={{ fill: 'var(--tr-dawn-cloud)' }}>
          <ellipse cx={x} cy={y} rx={w} ry={7} />
          <ellipse cx={x - w * 0.3} cy={y - 5} rx={w * 0.4} ry={7} />
          <ellipse cx={x + w * 0.25} cy={y - 7} rx={w * 0.35} ry={8} />
        </g>
      ))}
      {/* The sea, with the sun's road glittering on it. */}
      <rect y="160" width="640" height="80" fill="url(#tr-dawn-sea)" />
      <path d="M0 160 H640" style={{ stroke: 'var(--tr-sea-foam)', strokeWidth: 0.8, opacity: 0.6 }} />
      <g className="tr-scene-glitter" style={{ stroke: 'var(--tr-sun)', strokeLinecap: 'round' }}>
        {Array.from({ length: 16 }, (_, i) => {
          const y = 166 + i * 4.6;
          const w = 8 + i * 2.6;
          const dx = ((i * 37) % 23) - 11;
          return <path key={i} d={`M${320 - w / 2 + dx} ${y} h${w * 0.4} M${320 + dx + w * 0.1} ${y} h${w * 0.35}`} style={{ strokeWidth: 1.4, opacity: 0.85 - i * 0.04 }} />;
        })}
      </g>
      {/* The fleet: the rivals astern and smaller, the winner leading with her banner at the main. */}
      {fleet.slice(0, 3).map((c, i) => (
        <Clipper key={i} x={[110, 520, 210][i]} y={[178, 182, 196][i]} s={[0.42, 0.5, 0.6][i]} flag={c} />
      ))}
      <Clipper x={430} y={214} s={0.95} flag={winner} pennant={winner} />
      {/* Gulls. */}
      <g style={{ stroke: 'var(--tr-scene-silhouette)', strokeWidth: 1.4, fill: 'none', strokeLinecap: 'round' }}>
        <path d="M180 40 q5 -5 10 0 q5 -5 10 0" />
        <path d="M214 30 q4 -4 8 0 q4 -4 8 0" />
        <path d="M470 34 q4 -4 8 0 q4 -4 8 0" />
      </g>
    </svg>
  );
}

function Fog() {
  return (
    <svg viewBox="0 0 640 240" preserveAspectRatio="xMidYMid slice" width="100%" height="100%" role="presentation">
      <defs>
        <linearGradient id="tr-fog-sky" x1="0" y1="0" x2="0" y2="1">
          {stop('0', 'var(--tr-fog-top)')}
          {stop('1', 'var(--tr-fog-low)')}
        </linearGradient>
        <linearGradient id="tr-fog-sea" x1="0" y1="0" x2="0" y2="1">
          {stop('0', 'var(--tr-fog-sea-top)')}
          {stop('1', 'var(--tr-fog-sea-low)')}
        </linearGradient>
      </defs>
      <rect width="640" height="240" fill="url(#tr-fog-sky)" />
      {/* A pale disc of sun that cannot get through. */}
      <circle cx="470" cy="80" r="26" style={{ fill: 'var(--tr-fog)', opacity: 0.9 }} />
      <rect y="150" width="640" height="90" fill="url(#tr-fog-sea)" />
      {/* Slow swells. */}
      <g style={{ stroke: 'var(--tr-fog)', strokeWidth: 1, fill: 'none', opacity: 0.55 }}>
        {[168, 186, 206, 226].map((y, i) => (
          <path key={y} d={`M${-20 + i * 13} ${y} q20 -3 40 0 t40 0 t40 0 t40 0 t40 0 t40 0 t40 0 t40 0 t40 0 t40 0 t40 0 t40 0 t40 0 t40 0 t40 0 t40 0 t40 0`} />
        ))}
      </g>
      {/* The lone ship, far off and greyed by the fog, with no banner. */}
      <g opacity={0.8}>
        <Clipper x={210} y={170} s={0.55} flag="var(--tr-scene-silhouette)" dim />
      </g>
      {/* Fog banks drifting across, nearer ones faster. */}
      <g className="tr-scene-fog tr-scene-fog--far" style={{ fill: 'var(--tr-fog)' }}>
        <ellipse cx="120" cy="150" rx="200" ry="20" opacity="0.7" />
        <ellipse cx="520" cy="140" rx="220" ry="18" opacity="0.6" />
      </g>
      <g className="tr-scene-fog tr-scene-fog--near" style={{ fill: 'var(--tr-fog)' }}>
        <ellipse cx="300" cy="182" rx="260" ry="22" opacity="0.75" />
        <ellipse cx="-40" cy="210" rx="200" ry="26" opacity="0.6" />
        <ellipse cx="640" cy="214" rx="220" ry="24" opacity="0.6" />
      </g>
    </svg>
  );
}

function Laurel(): ReactNode {
  return (
    <svg width="18" height="14" viewBox="0 0 18 14" aria-label="First" role="img" style={{ display: 'block' }}>
      <path d="M9 13 C4 12 1.5 8 2 3 M9 13 C14 12 16.5 8 16 3" style={{ fill: 'none', stroke: 'var(--tr-brass)', strokeWidth: 1.3, strokeLinecap: 'round' }} />
      {[[2.6, 5], [3.6, 8.4], [5.8, 11]].map(([x, y], i) => (
        <g key={i} style={{ fill: 'var(--tr-brass)' }}>
          <ellipse cx={x} cy={y} rx={1.6} ry={0.9} transform={`rotate(-40 ${x} ${y})`} />
          <ellipse cx={18 - x} cy={y} rx={1.6} ry={0.9} transform={`rotate(40 ${18 - x} ${y})`} />
        </g>
      ))}
    </svg>
  );
}

const backdrop: CSSProperties = {
  position: 'fixed',
  inset: 0,
  background: UI.cover,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  padding: 'max(0.75rem, env(safe-area-inset-top, 0px)) 0.75rem',
  zIndex: 50,
  overflowY: 'auto',
};

const card: CSSProperties = {
  width: '100%',
  maxWidth: 620,
  maxHeight: '100%',
  overflowY: 'auto',
  display: 'flex',
  flexDirection: 'column',
  padding: 0,
  borderRadius: 16,
  backgroundColor: HUD.cardRaised,
};

const picture: CSSProperties = {
  height: 'clamp(150px, 32vw, 230px)',
  flex: '0 0 auto',
  overflow: 'hidden',
  borderBottom: `1px solid ${HUD.hairline}`,
  borderRadius: '15px 15px 0 0',
};

const body: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: '0.7rem',
  padding: '1.1rem 1.3rem 1.25rem',
};

const cell: CSSProperties = { padding: '0.36rem 0.3rem' };
