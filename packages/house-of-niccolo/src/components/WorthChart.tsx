/**
 * Net worth over time: the player's house against the four rivals, one line each, from the ledger's
 * monthly points (sim/ledger.ts `series`) plus today.
 *
 * Built to the dataviz method: one axis; 2px lines (the player's a little heavier, as the line the
 * story is about) in the houses' own colours, which are the map's; a legend with every house; the
 * rivals also told apart by dash, so identity never rests on colour alone (red against green fails
 * for colour-blind readers when every pair can cross); a crosshair and tooltip that snap to the
 * nearest month under the pointer or the arrow keys; recessive hairline grid; and a table of the
 * same figures as the text alternative. The chart colours are `--hn-chart-*` (styles.css): the
 * house colours by daylight, and by candlelight steps of the same hues checked with the palette
 * validator against the dark parchment.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { HOUSES, formatDate, shortDate, yearOf } from '../sim/content';
import type { SeriesPoint } from '../sim/ledger';
import type { AiHouseId, HouseId } from '../sim/types';
import { d } from './ui';

export const CHART_COLOUR: Record<HouseId, string> = {
  player: 'var(--hn-chart-player)',
  stpol: 'var(--hn-chart-stpol)',
  doria: 'var(--hn-chart-doria)',
  vatachino: 'var(--hn-chart-vatachino)',
  medici: 'var(--hn-chart-medici)',
};
/** Secondary encoding: each rival's dash. The player's line is solid and heavier. */
const DASH: Record<HouseId, string | undefined> = {
  player: undefined, stpol: '7 3', doria: '2 3', vatachino: '9 3 2 3', medici: undefined,
};

/** A house's line as the chart draws it (colour, weight and dash), for a legend or a key beside a name. */
export function LineSample({ id, width = 22 }: { id: HouseId; width?: number }) {
  return (
    <svg className="hn-line-sample" width={width} height="10" aria-hidden>
      <path d={`M1 5h${width - 2}`} stroke={CHART_COLOUR[id]} strokeWidth={id === 'player' ? 3 : 2} strokeDasharray={DASH[id]} strokeLinecap="round" />
    </svg>
  );
}

export interface WorthPoint { day: number; worth: Record<HouseId, number> }

/** The series as chart points, with today's figures added if the last month is behind. */
export function worthPoints(series: SeriesPoint[], now: { day: number; worth: Record<HouseId, number> }): WorthPoint[] {
  const pts: WorthPoint[] = series.map(p => ({ day: p.day, worth: { player: p.worth, ...p.rivals } }));
  if (!pts.length || pts[pts.length - 1].day < now.day) pts.push({ day: now.day, worth: now.worth });
  return pts;
}

const IDS: HouseId[] = ['player', ...HOUSES.map(h => h.id as AiHouseId)];

/** Compact money for an axis: 0 d, 5,000 d, 50k d, 1.2M d. */
function axisMoney(n: number): string {
  const a = Math.abs(n);
  if (a >= 1_000_000) return `${(n / 1_000_000).toLocaleString('en-GB', { maximumFractionDigits: 1 })}M d`;
  if (a >= 10_000) return `${Math.round(n / 1000).toLocaleString('en-GB')}k d`;
  return d(n);
}

/** Clean steps: 1, 2 or 5 times a power of ten, about `count` of them. */
function niceTicks(lo: number, hi: number, count = 4): number[] {
  const span = Math.max(1, hi - lo);
  const raw = span / count;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map(m => m * pow).find(s => s >= raw) ?? raw;
  const out: number[] = [];
  for (let v = Math.floor(lo / step) * step; v <= hi + step * 0.001; v += step) out.push(v);
  if (out[out.length - 1] < hi) out.push(out[out.length - 1] + step);
  return out;
}

function useWidth<T extends HTMLElement>(): [React.RefObject<T>, number] {
  const ref = useRef<T>(null);
  const [w, setW] = useState(320);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => setW(Math.max(200, Math.floor(el.clientWidth)));
    read();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

export function WorthChart({ points, names, height = 210, legend = true }: {
  points: WorthPoint[];
  names: Record<HouseId, string>;
  height?: number;
  /** Off where a table beside the chart already keys its lines (the final chronicle's houses). */
  legend?: boolean;
}) {
  const [box, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const pad = { l: 52, r: 30, t: 10, b: 24 };
  const iw = width - pad.l - pad.r;
  const ih = height - pad.t - pad.b;

  const geo = useMemo(() => {
    if (points.length === 0) return null;
    const d0 = points[0].day;
    const d1 = Math.max(d0 + 30, points[points.length - 1].day);
    let lo = 0;
    let hi = 1;
    for (const p of points) for (const id of IDS) { lo = Math.min(lo, p.worth[id]); hi = Math.max(hi, p.worth[id]); }
    const ticks = niceTicks(lo, hi);
    const y0 = ticks[0];
    const y1 = ticks[ticks.length - 1];
    const x = (day: number) => pad.l + ((day - d0) / (d1 - d0)) * iw;
    const y = (v: number) => pad.t + ih - ((v - y0) / (y1 - y0)) * ih;
    const years: number[] = [];
    const yStart = yearOf(d0);
    const yEnd = yearOf(d1);
    const every = Math.max(1, Math.ceil((yEnd - yStart + 1) / Math.max(2, Math.floor(iw / 46))));
    for (let yr = yStart; yr <= yEnd; yr++) {
      const day = (yr - 1460) * 365;
      if (day >= d0 && day <= d1 && (yr - yStart) % every === 0) years.push(yr);
    }
    const paths = Object.fromEntries(IDS.map(id => [id, points.map((p, i) => `${i ? 'L' : 'M'}${x(p.day).toFixed(1)} ${y(p.worth[id]).toFixed(1)}`).join('')])) as Record<HouseId, string>;
    return { x, y, ticks, years, paths };
  }, [points, iw, ih, pad.l, pad.t]);

  if (!geo) return <p className="hn-soft">No figures yet: the first month's are taken on the first of the month.</p>;

  const last = points[points.length - 1];
  const first = points[0];
  const ranked = [...IDS].sort((a, b) => last.worth[b] - last.worth[a]);
  const richestRival = ranked.find(id => id !== 'player')!;
  const summary = `Net worth from ${shortDate(first.day)} to ${shortDate(last.day)}. Your house went from ${d(first.worth.player)} to ${d(last.worth.player)}, `
    + `place ${ranked.indexOf('player') + 1} of 5. The richest rival is ${names[richestRival]} at ${d(last.worth[richestRival])}.`;

  const pick = (clientX: number) => {
    const rect = box.current?.getBoundingClientRect();
    if (!rect) return;
    const px = clientX - rect.left;
    let best = 0;
    for (let i = 1; i < points.length; i++) if (Math.abs(geo.x(points[i].day) - px) < Math.abs(geo.x(points[best].day) - px)) best = i;
    setHover(best);
  };
  const hp = hover !== null ? points[Math.min(hover, points.length - 1)] : null;
  const hx = hp ? geo.x(hp.day) : 0;

  return (
    <figure className="hn-chart">
      {legend && (
        <ul className="hn-chart-legend" aria-label="Houses">
          {IDS.map(id => (
            <li key={id}>
              <LineSample id={id} />
              <span>{id === 'player' ? `${names.player} (you)` : names[id]}</span>
              <span className="hn-chart-legend-v">{d(last.worth[id])}</span>
            </li>
          ))}
        </ul>
      )}
      <div
        ref={box}
        className="hn-chart-box"
        tabIndex={0}
        role="img"
        aria-label={summary}
        onPointerMove={e => pick(e.clientX)}
        onPointerDown={e => pick(e.clientX)}
        onPointerLeave={e => { if (e.pointerType === 'mouse') setHover(null); }}
        onBlur={() => setHover(null)}
        onKeyDown={e => {
          if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
            e.preventDefault();
            setHover(h => {
              const cur = h ?? points.length - 1;
              return Math.max(0, Math.min(points.length - 1, cur + (e.key === 'ArrowLeft' ? -1 : 1)));
            });
          } else if (e.key === 'Escape' && hover !== null) {
            e.preventDefault();
            setHover(null);
          }
        }}
      >
        <svg width={width} height={height} aria-hidden>
          {geo.ticks.map(t => (
            <g key={t}>
              <line x1={pad.l} x2={width - pad.r} y1={geo.y(t)} y2={geo.y(t)} className="hn-chart-grid" />
              <text x={pad.l - 6} y={geo.y(t)} dy="0.32em" textAnchor="end" className="hn-chart-tick">{axisMoney(t)}</text>
            </g>
          ))}
          {geo.years.map(yr => {
            const xx = geo.x((yr - 1460) * 365);
            return <text key={yr} x={xx} y={height - 6} textAnchor="middle" className="hn-chart-tick">{yr}</text>;
          })}
          {[...IDS].reverse().map(id => (
            <path key={id} d={geo.paths[id]} fill="none" stroke={CHART_COLOUR[id]} strokeWidth={id === 'player' ? 2.75 : 2}
              strokeDasharray={DASH[id]} strokeLinejoin="round" strokeLinecap="round" />
          ))}
          <circle cx={geo.x(last.day)} cy={geo.y(last.worth.player)} r={4.5} fill={CHART_COLOUR.player} className="hn-chart-ring" />
          <text x={geo.x(last.day) + 7} y={geo.y(last.worth.player)} dy="0.32em" className="hn-chart-end">You</text>
          {hp && (
            <g>
              <line x1={hx} x2={hx} y1={pad.t} y2={pad.t + ih} className="hn-chart-cross" />
              {IDS.map(id => <circle key={id} cx={hx} cy={geo.y(hp.worth[id])} r={4} fill={CHART_COLOUR[id]} className="hn-chart-ring" />)}
            </g>
          )}
        </svg>
        {hp && (
          // In the half of the plot away from the month read, clear of the axis's figures and the crosshair.
          <div className="hn-chart-tip" style={hx > pad.l + iw / 2 ? { left: pad.l + 6 } : { right: pad.r + 6 }}>
            <div className="hn-chart-tip-date">{formatDate(hp.day)}</div>
            {[...IDS].sort((a, b) => hp.worth[b] - hp.worth[a]).map(id => (
              <div key={id} className="hn-chart-tip-row">
                <LineSample id={id} />
                <span>{id === 'player' ? 'You' : names[id]}</span>
                <span className="num">{d(hp.worth[id])}</span>
              </div>
            ))}
          </div>
        )}
      </div>
      <figcaption className="hn-soft">Point or use the arrow keys to read a month.</figcaption>
      <details className="hn-chart-table">
        <summary>The same figures as a table</summary>
        <div className="hn-table-wrap">
          <table className="hn-table">
            <thead>
              <tr><th scope="col">Date</th>{IDS.map(id => <th key={id} scope="col" className="num">{id === 'player' ? 'You' : names[id]}</th>)}</tr>
            </thead>
            <tbody>
              {points.filter((p, i) => i === points.length - 1 || p.day % 365 === 0 || i === 0).map(p => (
                <tr key={p.day}><th scope="row">{shortDate(p.day)}</th>{IDS.map(id => <td key={id} className="num">{d(p.worth[id])}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}
