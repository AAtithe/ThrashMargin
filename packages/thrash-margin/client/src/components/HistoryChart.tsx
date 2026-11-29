/**
 * Territories held per faction, turn by turn. One axis, 2px lines in each faction's validated
 * series colour, a legend plus end-of-line labels, and a crosshair tooltip on hover.
 */
import { useMemo, useState } from 'react';
import { factionName, troopsOf, type GameState, type HistoryEntry } from 'shared/sim';
import { FONT, UI } from '../theme';

/** Series colours, checked with the dataviz validator against the panel surface (dark). */
export const SERIES: Record<number, string> = { 1: '#4f8fd6', 2: '#d9605a', 3: '#9a7ad6', 4: '#3f9e70' };

type Metric = 'territories' | 'troops' | 'gold';

/**
 * The engine records a row as each faction ends its turn, so a game won or lost mid-turn (the last
 * capital taken by the player's own attack) has no row for its final turn. Once the game is over,
 * the board as it stands is added as the closing point, measured as the engine measures a row.
 * Display only: the saved history is untouched.
 */
function withFinalRow(state: GameState): HistoryEntry[] {
  if (state.status === 'active') return state.history;
  const ids = Object.keys(state.factions).map(Number);
  const now: HistoryEntry['factions'] = {};
  for (const id of ids) {
    now[id] = { territories: state.nodes.filter(n => n.owner === id).length, troops: troopsOf(state, id), gold: state.factions[id].resources.gold };
  }
  const rows = state.history.slice();
  const last = rows[rows.length - 1];
  if (last && last.turn === state.turn) rows[rows.length - 1] = { turn: last.turn, factions: { ...last.factions, ...now } };
  else rows.push({ turn: state.turn, factions: now });
  return rows;
}

/** Spread end labels so none sits closer than `gap` to the next, keeping them inside [lo, hi]. */
function spreadLabels(want: Array<{ id: number; y: number }>, gap: number, lo: number, hi: number): Map<number, number> {
  const sorted = want.slice().sort((a, b) => a.y - b.y || a.id - b.id);
  const ys = sorted.map(w => w.y);
  for (let i = 1; i < ys.length; i++) ys[i] = Math.max(ys[i], ys[i - 1] + gap);
  const over = ys.length ? ys[ys.length - 1] - hi : 0;
  if (over > 0) for (let i = 0; i < ys.length; i++) ys[i] -= over;
  for (let i = 0; i < ys.length; i++) ys[i] = Math.max(ys[i], i === 0 ? lo : ys[i - 1] + gap);
  return new Map(sorted.map((w, i) => [w.id, ys[i]]));
}
const METRIC_LABEL: Record<Metric, string> = { territories: 'Territories', troops: 'Troops', gold: 'Gold' };

export default function HistoryChart({ state, height = 180 }: { state: GameState; height?: number }) {
  const [metric, setMetric] = useState<Metric>('territories');
  const [hover, setHover] = useState<number | null>(null);
  const ids = Object.keys(state.factions).map(Number).sort((a, b) => a - b);
  const rows = useMemo(() => withFinalRow(state), [state]);
  const W = 420, H = height, L = 30, R = 64, T = 10, B = 22;

  const max = useMemo(() => Math.max(1, ...rows.flatMap(r => ids.map(id => r.factions[id]?.[metric] ?? 0))), [rows, ids, metric]);
  if (rows.length < 2) return <div style={{ fontSize: 12, color: UI.textFaint }}>The chart fills in after a couple of turns.</div>;

  const x = (i: number) => L + (i / (rows.length - 1)) * (W - L - R);
  const y = (v: number) => T + (1 - v / max) * (H - T - B);
  const ticks = [0, Math.round(max / 2), max];

  return (
    <div>
      <div style={{ display: 'flex', gap: 6, marginBottom: 8, flexWrap: 'wrap' }}>
        {(Object.keys(METRIC_LABEL) as Metric[]).map(m => (
          <button key={m} type="button" onClick={() => setMetric(m)} className="tm-btn"
            style={{ padding: '3px 9px', borderRadius: 12, fontSize: 11.5, cursor: 'pointer', background: metric === m ? UI.accent : 'transparent', color: metric === m ? UI.accentInk : UI.textSoft, border: `1px solid ${metric === m ? UI.accent : UI.rule}` }}>
            {METRIC_LABEL[m]}
          </button>
        ))}
        <span style={{ flex: 1 }} />
        {ids.map(id => (
          <span key={id} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11, color: UI.textSoft }}>
            <span style={{ width: 10, height: 2, background: SERIES[id] }} />{factionName(state, id)}
          </span>
        ))}
      </div>
      <div style={{ position: 'relative' }}>
        <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', display: 'block' }}
          onMouseLeave={() => setHover(null)}
          onMouseMove={e => {
            const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
            const px = ((e.clientX - r.left) / r.width) * W;
            const i = Math.round(((px - L) / (W - L - R)) * (rows.length - 1));
            setHover(Math.max(0, Math.min(rows.length - 1, i)));
          }}>
          {ticks.map(t => (
            <g key={t}>
              <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke={UI.rule} strokeWidth={1} />
              <text x={L - 5} y={y(t) + 3} textAnchor="end" fontSize={9} fill={UI.textFaint} fontFamily={FONT.data}>{t}</text>
            </g>
          ))}
          <text x={L} y={H - 6} fontSize={9} fill={UI.textFaint}>Turn {rows[0].turn}</text>
          <text x={W - R} y={H - 6} fontSize={9} fill={UI.textFaint} textAnchor="end">Turn {rows[rows.length - 1].turn}</text>
          {(() => {
            const val = (r: HistoryEntry, id: number) => r.factions[id]?.[metric] ?? 0;
            // Where two lines share a value, the later one sits 2px lower so both stay visible.
            const nudge = (r: HistoryEntry, id: number) => ids.filter(o => o < id && val(r, o) === val(r, id)).length * 2;
            const last = rows[rows.length - 1];
            const labelY = spreadLabels(ids.map(id => ({ id, y: y(val(last, id)) + 3 })), 11, T + 4, H - B + 3);
            return ids.map(id => {
              const pts = rows.map((r, i) => [x(i), y(val(r, id)) + nudge(r, id)] as const);
              const lastV = val(last, id);
              return (
                <g key={id}>
                  <polyline points={pts.map(p => p.join(',')).join(' ')} fill="none" stroke={SERIES[id]} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
                  <text x={W - R + 6} y={labelY.get(id)} fontSize={9.5} fill={UI.textSoft}>{factionName(state, id).split(' ')[0]} {lastV}</text>
                </g>
              );
            });
          })()}
          {hover !== null && (
            <g>
              <line x1={x(hover)} x2={x(hover)} y1={T} y2={H - B} stroke={UI.textFaint} strokeWidth={1} />
              {ids.map(id => <circle key={id} cx={x(hover)} cy={y(rows[hover].factions[id]?.[metric] ?? 0)} r={4} fill={SERIES[id]} stroke={UI.panelRaised} strokeWidth={2} />)}
            </g>
          )}
        </svg>
        {hover !== null && (
          <div style={{ position: 'absolute', top: 0, left: `${(x(hover) / W) * 100}%`, transform: `translateX(${x(hover) > W / 2 ? '-105%' : '5%'})`, background: UI.panel, border: `1px solid ${UI.ruleStrong}`, borderRadius: 6, padding: '6px 8px', fontSize: 11, pointerEvents: 'none', whiteSpace: 'nowrap' }}>
            <div style={{ color: UI.textFaint, marginBottom: 2 }}>Turn {rows[hover].turn}</div>
            {ids.map(id => (
              <div key={id} style={{ display: 'flex', alignItems: 'center', gap: 5, color: UI.text }}>
                <span style={{ width: 8, height: 2, background: SERIES[id] }} />{factionName(state, id)}: <b>{rows[hover].factions[id]?.[metric] ?? 0}</b>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
