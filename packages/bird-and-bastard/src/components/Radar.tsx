/**
 * The small map of the whole ground: the same relief, light and projection as the great one, so a place is
 * where the eye expects it. The land is drawn once a season, and the woods, paths and houses over it again
 * only when one of them has changed: both by a worker (game/small.ts). The frame round what is in view follows the camera and draws nothing.
 */
import { useEffect, useMemo, useRef, type PointerEvent, type RefObject } from 'react';
import { TOP, TX, TY, groundFor } from '../game/ground';
import { RANK, hands } from '../game/hands';
import { shut } from '../game/sprites';
import { usePace } from '../lib/motion';
import { landOpen } from '../sim/chapters';
import { landOf } from '../sim/growth';
import { manorsOf } from '../sim/land';
import { mapOf } from '../sim/maps';
import { dales } from '../sim/realm';
import { seasonOf } from '../sim/rules';
import { count, inView } from '../sim/war';
import { SideMark, warKey } from './warwords';
import type { GameState } from '../sim/types';

/** What the map asks of the great view (Dale's handle): what it shows, in fractions of the ground, and going elsewhere. */
export interface RadarView {
  view?(): { x: number; y: number; w: number; h: number } | null;
  centre?(fx: number, fy: number): void;
}

/** Wider than this and the valley would be a ribbon: the ground is drawn taller instead. */
const WIDEST = 1.9;
/** And narrower than this it would push everything else out of the console: drawn a little flat instead. */
const TALLEST = 1.3;
/** How many times as wide as it is tall, worked out without waiting for the ground. */
export function radarShape(s: GameState): number {
  const m = mapOf(s);
  return Math.max(TALLEST, Math.min(WIDEST, ((m.w + 0.5) * TX) / (TOP + m.h * TY - 160)));
}

/** Every tree of every house, each house keeping count of its own land. */
function woodland(s: GameState): string {
  if (!s.realm) return s.trees;
  const t = s.trees.split('');
  const l = manorsOf(s);
  s.realm.owner.forEach((o, id) => { if (o > 0) { const from = s.realm!.houses[o - 1].dale.trees; for (const n of l.manors[id].nodes) t[n] = from[n]; } });
  return t.join('');
}

/** Bands abroad, over the small map: your own, and whoever a watch has seen. They go smoothly from step to step. */
function Bands({ state: s }: { state: GameState }) {
  const list = useMemo(() => inView(s), [warKey(s)]); // eslint-disable-line react-hooks/exhaustive-deps
  // Your men at home, where they stand.
  const g = s.guard!;
  const post = count(g.men) && !g.shut ? (g.post >= 0 ? g.post : s.buildings[0].node) : -1;
  if (!list.length && post < 0) return null;
  const G = groundFor(s.seed, s.setup.size, s.setup.maker);
  const at = post < 0 ? null : G.at(post);
  return (
    <>
      {at && <span className="bb-radar-band" data-testid="radar-post" style={{ left: `${(at[0] / G.w) * 100}%`, top: `${(at[1] / G.h) * 100}%`, /* Beside whoever they are fighting, and not under him. */ transform: s.war!.fights.some(f => f.sideB === 0 && !f.b) ? 'translateX(-11px)' : undefined }}><SideMark side={0} size={15} /></span>}
      {list.map(b => {
        const i = Math.min(b.i, b.path.length - 1);
        if (i < 0) return null;
        const [x0, y0] = G.at(b.path[i]);
        const [x1, y1] = G.at(b.path[Math.min(i + 1, b.path.length - 1)]);
        const k = b.t1 > b.t0 ? Math.max(0, Math.min(1, (s.tick - b.t0) / (b.t1 - b.t0))) : 0;
        return <span key={b.id} className="bb-radar-band" data-testid="radar-band" style={{ left: `${((x0 + (x1 - x0) * k) / G.w) * 100}%`, top: `${((y0 + (y1 - y0) * k) / G.h) * 100}%` }}><SideMark side={b.side} size={15} /></span>;
      })}
    </>
  );
}

export default function Radar({ state: s, dale, onMove }: { state: GameState; dale: RefObject<RadarView | null>; onMove?: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  /** What the picture there is, or is being made, was made from. */
  const asked = useRef('');
  const latest = useRef(s);
  latest.current = s;
  const still = usePace() === 'off';
  const shape = radarShape(s);
  const season = seasonOf(s.tick);

  // Looked at five times in a minute of the game at most: a tree more or less can wait, an order cannot.
  useEffect(() => {
    const paint = () => {
      const c = canvas.current;
      const now = latest.current;
      if (!c || !c.clientWidth) return;
      const w = Math.min(760, Math.round(c.clientWidth * 2));
      const h = Math.round(w / shape);
      const key = `${now.seed}/${now.setup.size}/${season}/${w}`;
      const life = `${key}|${landOf(now).bridge?.size ?? 0}|${dales(now).map(d => `${d.orders}.${d.roads.length}.${d.buildings.length}.${d.buildings.reduce((n, b) => n + Number(b.up), 0)}.${d.trees}`).join('|')}|${now.realm?.owner.join() ?? ''}|${now.saga?.chapter ?? ''}`;
      if (life === asked.current) return;
      const owner = now.realm?.owner ?? null;
      const all = dales(now);
      asked.current = life;
      hands().order('land', RANK.ground, () => ({
        t: 'land', seed: now.seed, size: now.setup.size, maker: now.setup.maker, land: { season, w, h },
        life: {
          season, w, h, owner, of: owner ? manorsOf(now).of : null, trees: woodland(now), shut: owner && now.saga ? manorsOf(now).manors.filter(m => !landOpen(now, m.id)).map(m => m.id) : [],
          paths: all.flatMap(d => d.roads.map(r => r.path)),
          built: all.flatMap((d, house) => d.buildings.map(b => ({ node: b.node, hall: b.kind === 'hall', up: b.up, house }))),
        },
      }), d => {
        // Something newer may have been asked for since.
        if (d.t !== 'square') return;
        if (!canvas.current || asked.current !== life) { shut(d.c); return; }
        const c = canvas.current;
        if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
        c.getContext('2d')!.drawImage(d.c, 0, 0);
        shut(d.c);
        c.dataset.drawn = '';
      });
    };
    // After the screen itself has been shown: the first drawing builds the ground.
    const t = window.setTimeout(paint, asked.current ? 0 : 60);
    // The browser took back what was drawn, and says that it may be drawn again.
    const c = canvas.current;
    const lost = () => { asked.current = ''; paint(); };
    c?.addEventListener('contextrestored', lost);
    return () => { window.clearTimeout(t); c?.removeEventListener('contextrestored', lost); };
  }, [season, shape, s.id, s.orders, Math.floor(s.tick / 120)]);

  useEffect(() => {
    let raf = 0;
    let was = '';
    const follow = () => {
      raf = requestAnimationFrame(follow);
      const f = frame.current;
      const v = dale.current?.view?.();
      if (!f) return;
      const next = v ? [v.x, v.y, v.w, v.h].map(n => (Math.max(0, Math.min(1, n)) * 100).toFixed(2)).join() : '';
      if (next === was) return;
      was = next;
      f.hidden = !v;
      if (!v) return;
      const [x, y, w, h] = next.split(',');
      f.style.left = `${x}%`;
      f.style.top = `${y}%`;
      f.style.width = `${w}%`;
      f.style.height = `${h}%`;
    };
    raf = requestAnimationFrame(follow);
    return () => cancelAnimationFrame(raf);
  }, [dale]);

  // A press goes there with a glide; a drag keeps up with the finger.
  const want = useRef<{ x: number; y: number } | null>(null);
  const gliding = useRef(0);
  useEffect(() => () => cancelAnimationFrame(gliding.current), []);
  const go = (e: PointerEvent, drag: boolean) => {
    const r = canvas.current!.getBoundingClientRect();
    want.current = { x: Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), y: Math.max(0, Math.min(1, (e.clientY - r.top) / r.height)) };
    const d = dale.current;
    const v = d?.view?.();
    cancelAnimationFrame(gliding.current);
    if (!v || drag || still) { d?.centre?.(want.current.x, want.current.y); return; }
    const from = { x: v.x + v.w / 2, y: v.y + v.h / 2 };
    const to = want.current;
    const t0 = performance.now();
    const move = (t: number) => {
      const p = Math.min(1, Math.max(0, (t - t0) / 320));
      const k = 1 - (1 - p) ** 3;
      dale.current?.centre?.(from.x + (to.x - from.x) * k, from.y + (to.y - from.y) * k);
      if (p < 1) gliding.current = requestAnimationFrame(move);
    };
    gliding.current = requestAnimationFrame(move);
  };
  return (
    <div className="bb-radar" data-testid="radar" style={{ aspectRatio: String(shape) }}>
      <canvas
        ref={canvas}
        role="img"
        aria-label="A small map of the whole valley. Press a place to go there."
        onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); go(e, false); }}
        onPointerMove={e => { if (e.buttons) go(e, true); }}
        onPointerUp={() => onMove?.()}
      />
      {s.war && <Bands state={s} />}
      <div ref={frame} className="bb-radar-view" aria-hidden="true" hidden />
    </div>
  );
}
