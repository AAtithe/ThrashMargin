/**
 * The small map of the whole ground: the same relief, light and projection as the great one, so a place is
 * where the eye expects it. The land is drawn once a season, and the woods, paths and houses over it again
 * only when one of them has changed. The frame round what is in view follows the camera and draws nothing.
 */
import { useEffect, useMemo, useRef, type PointerEvent, type RefObject } from 'react';
import { TOP, TX, TY, groundFor, noise, type Ground } from '../game/ground';
import { HOLDER } from '../game/scene';
import { RADAR } from '../theme';
import { usePace } from '../lib/motion';
import { landOf } from '../sim/growth';
import { manorsOf } from '../sim/land';
import { mapFor } from '../sim/maps';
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
/** How many times as wide as it is tall, worked out without waiting for the ground. */
export function radarShape(s: GameState): number {
  const m = mapFor(s.seed, s.setup.size);
  return Math.min(WIDEST, ((m.w + 0.5) * TX) / (TOP + m.h * TY - 160));
}

type RGB = readonly [number, number, number];
const mix = (a: RGB, b: RGB, t: number): RGB => { const k = Math.max(0, Math.min(1, t)); return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]; };

/** The bare land, from the near edge to the far: each step back shows only what rises over the ground before it. */
function paintLand(G: Ground, season: number, w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  const img = g.createImageData(w, h);
  const px = img.data;
  const P = RADAR.season[season];
  const deep = G.map.h * TY - 1;
  const by = Math.max(4, G.h / h / 1.6);
  for (let i = 0; i < w; i++) {
    const x = ((i + 0.5) / w) * G.w;
    let low = h;
    for (let y = deep; y > 0 && low > 0; y -= by) {
      const up = G.heightAt(x, y);
      const row = Math.max(0, Math.floor(((TOP + y - up) / G.h) * h));
      if (row >= low) continue;
      const wild = noise(x * 0.004, y * 0.005) * 0.65 + noise(x * 0.016 + 9, y * 0.02) * 0.35;
      let col = mix(P.grass, P.meadow, (wild - 0.35) * 1.7);
      col = mix(col, P.fell, (up - 60 + (wild - 0.5) * 110) / 130);
      col = mix(col, P.high, (up - 230 + (wild - 0.5) * 120) / 170);
      col = mix(col, P.moss, G.read(G.moss, x, y) * 0.95);
      col = mix(col, P.crag, G.read(G.crag, x, y) * 1.1);
      const wet = G.shore(x, y);
      let light = 1 + G.read(G.shade, x, y) * 0.95 - G.read(G.cast, x, y) * 0.34 + (noise(x * 0.05, y * 0.06) - 0.5) * 0.14;
      if (wet > -14) { col = mix(P.bank, P.water, (wet + 14) / 16); light = 0.96 + (noise(x * 0.01, y * 0.06) - 0.5) * 0.14; }
      // The far rows stand in the air between.
      const air = Math.max(0, 0.42 - y / 1300);
      for (let j = row; j < low; j++) {
        const k = (j * w + i) * 4;
        const fall = 1 - (j - row) * 0.012; // the foot of a steep face is darker than its brow
        for (let q = 0; q < 3; q++) { const v = col[q] * Math.max(0.35, Math.min(1.22, light)) * fall; px[k + q] = v + (P.air[q] - v) * air; }
        px[k + 3] = 255;
      }
      low = row;
    }
    for (let j = 0; j < low; j++) { const k = (j * w + i) * 4; for (let q = 0; q < 3; q++) px[k + q] = P.air[q] * (0.86 + (0.14 * j) / Math.max(1, low)); px[k + 3] = 255; }
  }
  g.putImageData(img, 0, 0);
  // Becks are narrower than a point of this map, so they are drawn as lines.
  g.strokeStyle = `rgb(${P.water.join()})`;
  g.lineWidth = Math.max(1.1, w / 440);
  g.globalAlpha = 0.8;
  g.lineJoin = 'round';
  for (const b of G.becks) {
    g.beginPath();
    for (let y = b.y0; y <= b.y1; y += 40) { const x = G.beckX(b, y); g.lineTo((x / G.w) * w, ((TOP + y - G.heightAt(x, y)) / G.h) * h); }
    g.stroke();
  }
  return c;
}

/** Every tree of every house, each house keeping count of its own land. */
function woodland(s: GameState): string {
  if (!s.realm) return s.trees;
  const t = s.trees.split('');
  const l = manorsOf(s);
  s.realm.owner.forEach((o, id) => { if (o > 0) { const from = s.realm!.houses[o - 1].dale.trees; for (const n of l.manors[id].nodes) t[n] = from[n]; } });
  return t.join('');
}

function paintLife(g: CanvasRenderingContext2D, s: GameState, G: Ground, land: HTMLCanvasElement, w: number, h: number): void {
  const at = (n: number): [number, number] => { const [x, y] = G.at(n); return [(x / G.w) * w, (y / G.h) * h]; };
  const season = seasonOf(s.tick);
  const step = (TX / G.w) * w;
  const deep = (TY / G.h) * h;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalAlpha = 1;
  g.drawImage(land, 0, 0);
  const owner = s.realm?.owner;
  const l = owner ? manorsOf(s) : null;
  const holder = (n: number) => (l && owner ? owner[l.of[n]] : -1);
  if (l) {
    const m = G.map;
    // Each holding is washed in one go: laid piece by piece, the overlaps showed as a weave on the slopes.
    const plots = new Map<number, Path2D>();
    for (let n = 0; n < l.of.length; n++) {
      const o = holder(n);
      if (o < 0) continue;
      const [x, y] = at(n);
      if (!plots.has(o)) plots.set(o, new Path2D());
      plots.get(o)!.rect(x - step / 2, y - deep / 2, step + 0.5, deep + 0.5);
    }
    g.globalAlpha = 0.17;
    for (const [o, p] of plots) { g.fillStyle = HOLDER[o]; g.fill(p); }
    for (let n = 0; n < l.of.length; n++) {
      const o = holder(n);
      if (o < 0) continue;
      const [x, y] = at(n);
      g.fillStyle = HOLDER[o];
      // The march of each house's land, where the next piece is somebody else's.
      g.globalAlpha = 0.75;
      const col = n % m.w;
      if (col < m.w - 1 && holder(n + 1) !== o) g.fillRect(x + step / 2 - 0.6, y - deep / 2, 1.2, deep + 0.5);
      if (col > 0 && holder(n - 1) !== o) g.fillRect(x - step / 2 - 0.6, y - deep / 2, 1.2, deep + 0.5);
      if (n >= m.w && holder(n - m.w) !== o) g.fillRect(x - step / 2, y - deep / 2 - 0.6, step, 1.2);
      if (n + m.w < l.of.length && holder(n + m.w) !== o) g.fillRect(x - step / 2, y + deep / 2 - 0.6, step, 1.2);
    }
    g.globalAlpha = 1;
  }
  const all = dales(s);
  g.lineJoin = g.lineCap = 'round';
  for (const [edge, wide] of [[RADAR.pathEdge, 2.6], [RADAR.path, 1.3]] as const) {
    g.strokeStyle = edge;
    g.lineWidth = Math.max(wide * 0.8, (wide * step) / 9);
    g.beginPath();
    for (const d of all) for (const r of d.roads) r.path.forEach((n, i) => { const p = at(n); if (i) g.lineTo(...p); else g.moveTo(...p); });
    g.stroke();
  }
  // Back to front, a wood is a crowd of small crowns, each with its own shadow.
  const trees = woodland(s);
  const leaf = RADAR.leaf[season];
  const r = Math.max(1, step * 0.36);
  for (let n = 0; n < trees.length; n++) {
    if (trees[n] !== '1') continue;
    const [cx, cy] = at(n);
    const v = Math.imul(n, 2654435761) >>> 0;
    const x = cx + ((v & 15) / 15 - 0.5) * step * 0.6;
    const y = cy + (((v >> 4) & 15) / 15 - 0.5) * deep * 0.5;
    const k = r * (0.8 + ((v >> 8) & 7) / 14);
    g.fillStyle = RADAR.shadow;
    g.fillRect(x - k * 0.3, y - k * 0.3, k * 1.9, k);
    g.fillStyle = leaf[(v >> 12) % leaf.length];
    g.beginPath();
    g.ellipse(x, y - k * 0.6, k, k * 1.1, 0, 0, 7);
    g.fill();
    if (k > 1.6) { g.fillStyle = RADAR.sunlit; g.beginPath(); g.ellipse(x - k * 0.3, y - k * 0.95, k * 0.5, k * 0.45, 0, 0, 7); g.fill(); }
  }
  all.forEach((d, o) => {
    for (const b of d.buildings) {
      const [x, y] = at(b.node);
      const big = b.kind === 'hall' ? 1.9 : 1;
      const bw = Math.max(2.1, step * 0.36) * big;
      const bh = bw * 0.72;
      g.fillStyle = RADAR.shadow;
      g.fillRect(x - bw * 0.7, y - bh * 0.4, bw * 2.3, bh * 1.3);
      g.fillStyle = s.realm ? HOLDER[o] : b.up ? RADAR.roof : RADAR.site;
      g.globalAlpha = b.up ? 1 : 0.75;
      g.fillRect(x - bw, y - bh * 1.3, bw * 2, bh * 1.2);
      g.globalAlpha = 1;
      g.fillStyle = RADAR.wall;
      g.fillRect(x - bw, y - bh * 0.1, bw * 2, bh * 0.6);
    }
  });
}

/** Bands abroad, over the small map: your own, and whoever a watch has seen. They go smoothly from step to step. */
function Bands({ state: s }: { state: GameState }) {
  const list = useMemo(() => inView(s), [warKey(s)]); // eslint-disable-line react-hooks/exhaustive-deps
  // Your men at home, where they stand.
  const g = s.guard!;
  const post = count(g.men) && !g.shut ? (g.post >= 0 ? g.post : s.buildings[0].node) : -1;
  if (!list.length && post < 0) return null;
  const G = groundFor(s.seed, s.setup.size);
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
  const land = useRef<{ key: string; c: HTMLCanvasElement } | null>(null);
  const drawn = useRef('');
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
      const life = `${key}|${landOf(now).bridge?.size ?? 0}|${dales(now).map(d => `${d.orders}.${d.roads.length}.${d.buildings.length}.${d.buildings.reduce((n, b) => n + Number(b.up), 0)}.${d.trees}`).join('|')}|${now.realm?.owner.join() ?? ''}`;
      if (life === drawn.current) return;
      const G = groundFor(now.seed, now.setup.size);
      if (land.current?.key !== key) land.current = { key, c: paintLand(G, season, w, h) };
      if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
      paintLife(c.getContext('2d')!, now, G, land.current.c, w, h);
      drawn.current = life;
      c.dataset.drawn = '';
    };
    // After the screen itself has been shown: the first drawing builds the ground.
    const t = window.setTimeout(paint, drawn.current ? 0 : 60);
    return () => window.clearTimeout(t);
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
