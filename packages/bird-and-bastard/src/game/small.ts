/**
 * The small map's picture: the bare land, drawn once a season, and the woods, paths and houses over it. Painted by a
 * worker (work.ts) for components/Radar.tsx, from no more of the game than it needs to be told.
 */
import { RADAR } from '../theme';
import { TOP, TX, TY, noise, type Ground } from './ground';
import { pad, type Pad } from './picture';

/** The colour each holder's land is drawn in, on this map and the great one: yours, Pennington, Hudleston, the abbey. */
export const HOLDER: Record<number, string> = { 0: '#86b6ff', 1: '#c8553d', 2: '#e0b13c', 3: '#efe9da' };

export interface LandAsk { season: number; w: number; h: number }
export interface LifeAsk extends LandAsk {
  /** Who holds each manor, and which manor each node is in, where land is held by manors. */
  owner: readonly number[] | null;
  of: ArrayLike<number> | null;
  /** Manors that no chapter has opened yet. */
  shut?: readonly number[];
  trees: string;
  paths: (readonly number[])[];
  built: { node: number; hall: boolean; up: boolean; house: number }[];
}

type RGB = readonly [number, number, number];
const mix = (a: RGB, b: RGB, t: number): RGB => { const k = Math.max(0, Math.min(1, t)); return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]; };

/** The bare land, from the near edge to the far: each step back shows only what rises over the ground before it. */
export function paintLand(G: Ground, { season, w, h }: LandAsk): Pad {
  const c = pad(w, h);
  const g = c.getContext('2d') as CanvasRenderingContext2D;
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
      const sand = G.sand ? Math.min(1, G.read(G.sand, x, y) * 1.8) : 0;
      if (sand > 0.1) { col = mix(col, P.bank, sand * 1.4); col = mix(col, [208, 190, 148], sand * 0.75); light += (1 - light) * sand * 0.7; }
      if (wet > -14 && G.sand && G.read(G.salt!, x, y) > 0.2) { col = mix(col, mix(P.water, [P.water[0] * 0.72, P.water[1] * 0.8, P.water[2] * 0.86], G.read(G.deep!, x, y) * 1.6), (wet + 4) / 8); light = 1; }
      else if (wet > -14 && sand < 0.4) { col = mix(P.bank, P.water, (wet + 14) / 16); light = 0.96 + (noise(x * 0.01, y * 0.06) - 0.5) * 0.14; }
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

export function paintLife(G: Ground, land: Pad, s: LifeAsk): Pad {
  const { w, h, season, owner, of } = s;
  const c = pad(w, h);
  const g = c.getContext('2d') as CanvasRenderingContext2D;
  const at = (n: number): [number, number] => { const [x, y] = G.at(n); return [(x / G.w) * w, (y / G.h) * h]; };
  const step = (TX / G.w) * w;
  const deep = (TY / G.h) * h;
  g.drawImage(land, 0, 0);
  const holder = (n: number) => (of && owner ? owner[of[n]] ?? -1 : -1);
  if (of) {
    const m = G.map;
    // Each holding is washed in one go: laid piece by piece, the overlaps showed as a weave on the slopes.
    const plots = new Map<number, Path2D>();
    for (let n = 0; n < of.length; n++) {
      const o = holder(n);
      if (o < 0) continue;
      const [x, y] = at(n);
      if (!plots.has(o)) plots.set(o, new Path2D());
      plots.get(o)!.rect(x - step / 2, y - deep / 2, step + 0.5, deep + 0.5);
    }
    if (s.shut?.length) {
      const p = new Path2D();
      for (let n = 0; n < of.length; n++) if (s.shut.includes(of[n])) { const [x, y] = at(n); p.rect(x - step / 2, y - deep / 2, step + 0.5, deep + 0.5); }
      g.globalAlpha = 0.34;
      g.fillStyle = `rgb(${RADAR.season[season].air.join()})`;
      g.fill(p);
    }
    g.globalAlpha = 0.17;
    for (const [o, p] of plots) { g.fillStyle = HOLDER[o]; g.fill(p); }
    for (let n = 0; n < of.length; n++) {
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
      if (n + m.w < of.length && holder(n + m.w) !== o) g.fillRect(x - step / 2, y + deep / 2 - 0.6, step, 1.2);
    }
    g.globalAlpha = 1;
  }
  g.lineJoin = g.lineCap = 'round';
  for (const [edge, wide] of [[RADAR.pathEdge, 2.6], [RADAR.path, 1.3]] as const) {
    g.strokeStyle = edge;
    g.lineWidth = Math.max(wide * 0.8, (wide * step) / 9);
    g.beginPath();
    for (const path of s.paths) path.forEach((n, i) => { const p = at(n); if (i) g.lineTo(...p); else g.moveTo(...p); });
    g.stroke();
  }
  // Back to front, a wood is a crowd of small crowns, each with its own shadow.
  const { trees } = s;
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
  for (const b of s.built) {
    const [x, y] = at(b.node);
    const big = b.hall ? 1.9 : 1;
    const bw = Math.max(2.1, step * 0.36) * big;
    const bh = bw * 0.72;
    g.fillStyle = RADAR.shadow;
    g.fillRect(x - bw * 0.7, y - bh * 0.4, bw * 2.3, bh * 1.3);
    g.fillStyle = owner ? HOLDER[b.house] : b.up ? RADAR.roof : RADAR.site;
    g.globalAlpha = b.up ? 1 : 0.75;
    g.fillRect(x - bw, y - bh * 1.3, bw * 2, bh * 1.2);
    g.globalAlpha = 1;
    g.fillStyle = RADAR.wall;
    g.fillRect(x - bw, y - bh * 0.1, bw * 2, bh * 0.6);
  }
  return c;
}
