/** What tells a player of a field what he is not looking at: the line of news over it, the list behind that, and the marks at its edge. */
import { useEffect, useRef, useState, type RefObject } from 'react';
import type { FieldMapHandle } from './FieldMap';
import { foeOf, standing } from './fieldwords';
import { Button } from '../lib/Kit';
import { calledOf, clockOf } from '../sim/battle';
import type { Company, Field } from '../sim/types';

/** The hours of Bosworth by their marks: what is said on the button that shows one, how it is put down afterwards, and whose companies are in it. */
const HOURS: [string, string, string, string[]][] = [
  ['cause', '', 'You declared', []], ['vans', 'The vans have met', 'The vans met', ['oxford', 'norfolk']], ['drove', '', 'The watch was beaten off', []], ['norfolk', 'Norfolk is down', 'Norfolk fell', ['norfolk', 'oxford']], ['charge', 'The king rides', 'The king rode', ['king', 'henry']],
  ['joined', 'Sir William comes in', 'Sir William came in', ['william', 'king']], ['gone', 'Sir William is leaving', 'Sir William left', ['william']], ['turn', 'It is decided', 'It was decided', ['king', 'henry']],
];
/** How long an hour that has struck is offered to be looked at, in ticks. */
const OFFERED = 260;
/** Real milliseconds a piece of news is bright. */
const FRESH = 9000;

export function NewsBar({ f, map, open }: { f: Field; map: RefObject<FieldMapHandle | null>; open: () => void }) {
  const last = f.said[f.said.length - 1];
  const [bright, setBright] = useState(true);
  useEffect(() => {
    setBright(true);
    const t = window.setTimeout(() => setBright(false), FRESH);
    return () => window.clearTimeout(t);
  }, [f.said.length]);
  const hour = f.id === 'bosworth' ? HOURS.filter(h => h[1] && f.marks[h[0]] && f.tick - f.marks[h[0]] < OFFERED).sort((a, b) => f.marks[b[0]] - f.marks[a[0]])[0] : undefined;
  const look = () => map.current?.fit(f.companies.filter(c => standing(c) && hour![3].includes(f.parties[c.party].key)));
  return (
    <div className="bb-field-news bb-oak" data-testid="field-news">
      <p data-tone={last?.tone} data-old={bright ? undefined : ''} data-testid="field-said">{last ? <><b>{clockOf({ ...f, tick: last.t })}</b> {last.text}</> : 'No word has been called out yet.'}</p>
      {hour && <Button size="small" tone="primary" onClick={look} data-testid="field-hour">{hour[1]}: look</Button>}
      <Button size="small" onClick={open} disabled={!f.said.length} data-testid="field-log" aria-haspopup="dialog">News</Button>
    </div>
  );
}
/** All that has been called out, newest first, and the hours that have struck. */
export function NewsList({ f }: { f: Field }) {
  const hours = f.id === 'bosworth' ? HOURS.filter(h => f.marks[h[0]]).sort((a, b) => f.marks[a[0]] - f.marks[b[0]]) : [];
  return (
    <>
      {hours.length > 0 && <ol className="bb-field-hours" aria-label="The hours that have struck" data-testid="field-hours">{hours.map(h => <li key={h[0]}><b>{clockOf({ ...f, tick: f.marks[h[0]] })}</b> {h[2]}</li>)}</ol>}
      <ol className="bb-field-all" aria-label="All that has happened, the newest first">{f.said.slice().reverse().map((x, i) => <li key={f.said.length - i} data-tone={x.tone}><b>{clockOf({ ...f, tick: x.t })}</b><span>{x.text}</span></li>)}</ol>
    </>
  );
}

interface Pointer { key: string; x: number; y: number; /** Degrees, 0 to the right. */ way: number; at: { x: number; y: number }; label: string; mine: boolean; fight: boolean }
const SIDES = ['east', 'south east', 'south', 'south west', 'west', 'north west', 'north', 'north east'];
const EDGE = 27;
/** The same place, or the nearest to it up or down that no button, chart or other mark has. */
function beside(x: number, y: number, middle: number): [number, number] {
  const ground = document.querySelector('.bb-field-ground')?.getBoundingClientRect();
  if (!ground) return [x, y];
  for (const q of ['.bb-field-radar', '.bb-field-side', '.bb-field-zoom']) {
    const r = document.querySelector(q)?.getBoundingClientRect();
    if (!r) continue;
    const [l, t, e, b] = [r.left - ground.left - 24, r.top - ground.top - 24, r.right - ground.left + 24, r.bottom - ground.top + 24];
    if (x > l && x < e && y > t && y < b) y = y > middle ? t : b;
  }
  return [x, y];
}
/** At the edge of what can be seen: a fight that is out of sight, and men of yours who are. A press goes there; nothing goes there by itself. */
export function Pointers({ f, map }: { f: Field; map: RefObject<FieldMapHandle | null> }) {
  const [list, setList] = useState<Pointer[]>([]);
  const live = useRef(f);
  live.current = f;
  useEffect(() => {
    let was = '';
    const look = () => {
      const now = live.current;
      const m = map.current;
      if (!m) return;
      const groups: Company[][] = [];
      for (const c of now.companies) {
        if (c.state !== 'fight') continue;
        const g = groups.find(l => l.some(o => o.foe === c.id || c.foe === o.id || Math.hypot(o.x - c.x, o.y - c.y) < 600));
        if (g) g.push(c); else groups.push([c]);
      }
      const inFight = new Set(groups.flat().map(c => c.id));
      const lone = now.companies.filter(c => c.party === 0 && standing(c) && !inFight.has(c.id));
      const out: Pointer[] = [];
      const point = (l: Company[], fight: boolean) => {
        const at = { x: l.reduce((n, c) => n + c.x, 0) / l.length, y: l.reduce((n, c) => n + c.y, 0) / l.length };
        const w = m.where(at.x, at.y);
        if (!w) return;
        const [[x, y], [x0, y0, x1, y1]] = [w.at, w.clear];
        if (x > x0 + 8 && x < x1 - 8 && y > y0 + 8 && y < y1 - 8) return;
        const way = Math.atan2(y - (y0 + y1) / 2, x - (x0 + x1) / 2);
        const mine = l.some(c => c.party === 0);
        const who = l.find(c => c.party === 0) ?? l.find(c => !foeOf(now, c)) ?? l[0];
        const [px, py] = beside(Math.max(x0 + EDGE, Math.min(x1 - EDGE, x)), Math.max(y0 + EDGE, Math.min(y1 - EDGE, y)), (y0 + y1) / 2);
        out.push({ key: `${fight ? 'f' : 'm'}${l[0].id}`, x: Math.round(px), y: Math.round(py), way: Math.round((way * 180) / Math.PI), at, mine, fight, label: `${fight ? `A fight out of sight, with ${calledOf(who).replace(/^The /, 'the ')} in it` : `${l.length === 1 ? l[0].name : `${l.length} of your companies`} out of sight`}, to the ${SIDES[Math.round(way / (Math.PI / 4)) & 7]}. Look there` });
      };
      for (const g of groups.sort((a, b) => Number(b.some(c => !c.party)) - Number(a.some(c => !c.party)) || b.length - a.length).slice(0, 3)) point(g, true);
      // Those who are out of sight together have one mark between them.
      const away = lone.filter(c => { const w = m.where(c.x, c.y); return w && (w.at[0] < w.clear[0] || w.at[0] > w.clear[2] || w.at[1] < w.clear[1] || w.at[1] > w.clear[3]); });
      if (away.length) point(away, false);
      const sum = JSON.stringify(out.map(p => [p.key, p.x >> 2, p.y >> 2, p.way >> 3]));
      if (sum === was) return;
      was = sum;
      setList(out);
    };
    look();
    const t = window.setInterval(look, 200);
    return () => window.clearInterval(t);
  }, [map]);
  return (
    <>
      {list.map(p => (
        <button key={p.key} type="button" className="bb-field-pointer" data-mine={p.mine ? '' : undefined} data-fight={p.fight ? '' : undefined} style={{ left: p.x - 20, top: p.y - 20 }} aria-label={p.label} title={p.label} data-testid="field-pointer" onClick={() => map.current?.look(p.at.x, p.at.y)}>
          <svg viewBox="-20 -20 40 40" width="40" height="40" aria-hidden="true"><path d="M18 0 10-7v14z" transform={`rotate(${p.way})`} fill="currentColor" />{p.fight ? <path d="M-6 6 6-6M-6-6 6 6M-7 3l4 4M3 7l4-4" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" fill="none" /> : <path d="M-5-6H5v5c0 4-2.500 6-5 7.500C-2.500 5-5 3-5-1z" fill="currentColor" />}</svg>
        </button>
      ))}
    </>
  );
}
