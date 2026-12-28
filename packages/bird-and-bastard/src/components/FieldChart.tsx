/** The whole of a field, small: the ground, and a mark for each company. In the brief it is looked at; in the battle it also shows what part is in view, and a press goes there. */
import { useEffect, useRef, type RefObject } from 'react';
import type { FieldMapHandle } from './FieldMap';
import { sheetOf, SIDE_INK } from './fieldplain';
import { foeOf, standing } from './fieldwords';
import { FIELDS } from '../sim/fields';
import type { Field } from '../sim/types';

function paint(c: HTMLCanvasElement, f: Field, view: { x: number; y: number; w: number; h: number } | null): void {
  const p = FIELDS[f.id];
  const g = c.getContext('2d')!;
  const k = c.width / (p.w * 100);
  g.drawImage(sheetOf(f.id), 0, 0, c.width, c.height);
  const small = c.width < 420;
  for (const x of f.companies) {
    if (!standing(x)) continue;
    const r = (small ? 3 : 4.5) + Math.sqrt(x.men) * (small ? 0.35 : 0.9);
    g.globalAlpha = x.state === 'rout' ? 0.45 : 1;
    g.fillStyle = SIDE_INK(f, x);
    // Yours are round, so that they are told from the rest by more than their colour.
    const foe = foeOf(f, x);
    g.strokeStyle = !x.party ? '#fff' : foe ? '#8c1a0e' : '#1d1712';
    g.lineWidth = (small ? 1.2 : 2) * (foe ? 1.6 : 1);
    g.beginPath();
    if (x.party) g.rect(x.x * k - r, x.y * k - r, r * 2, r * 2); else g.arc(x.x * k, x.y * k, r + 0.8, 0, 7);
    g.fill(); g.stroke();
  }
  g.globalAlpha = 1;
  if (view) { g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.strokeRect(view.x * k * 10, view.y * k * 10, view.w * k * 10, view.h * k * 10); }
}
export function FieldChart({ f }: { f: Field }) {
  const at = useRef<HTMLCanvasElement>(null);
  const p = FIELDS[f.id];
  useEffect(() => { paint(at.current!, f, null); }, [f]);
  return <canvas ref={at} className="bb-field-chart" width={p.w * 10} height={p.h * 10} role="img" aria-label={`The ground at ${p.title}. What matters of it is told in words.`} />;
}
export function FieldRadar({ f, map }: { f: Field; map: RefObject<FieldMapHandle | null> }) {
  const at = useRef<HTMLCanvasElement>(null);
  const p = FIELDS[f.id];
  const live = useRef(f);
  live.current = f;
  // The view moves while the battle stands still, so it is looked at by the clock and not at each new state.
  useEffect(() => {
    let was = '';
    const look = () => {
      const v = map.current?.view() ?? null;
      const now = `${live.current.tick >> 1}/${live.current.companies.length}/${v ? [v.x, v.y, v.w].map(n => n.toFixed(1)) : ''}`;
      if (now === was || !at.current) return;
      was = now;
      paint(at.current, live.current, v);
    };
    look();
    const t = window.setInterval(look, 120);
    return () => window.clearInterval(t);
  }, [map]);
  const go = (e: React.PointerEvent) => { const r = e.currentTarget.getBoundingClientRect(); map.current?.look(((e.clientX - r.left) / r.width) * p.w * 100, ((e.clientY - r.top) / r.height) * p.h * 100); };
  return <canvas ref={at} className="bb-field-radar" width={p.w * 4} height={p.h * 4} data-testid="field-radar" aria-hidden="true" onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); go(e); }} onPointerMove={e => { if (e.buttons) go(e); }} />;
}
