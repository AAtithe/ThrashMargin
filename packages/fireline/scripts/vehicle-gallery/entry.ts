/**
 * The vehicle gallery's page (see ../vehicle-gallery.cjs): every ground vehicle drawn by the real
 * art code, in every side's colours, at several facings and states, on a plain field.
 */
import { drawBuilding, drawUnit, TILE } from '../../src/game/art';
import { ART, TEAM } from '../../src/theme';
import type { Owner, UnitKind } from '../../src/sim/rules';

const KINDS: UnitKind[] = [
  'buggy', 'raider', 'outrider', 'tank', 'flametank', 'artillery', 'missilecarrier', 'flaktrack', 'ace',
  'bastion', 'railtank', 'stealthtank', 'rotarygun', 'atomictank', 'mechinf',
  'hauler', 'supplytruck', 'repairtruck', 'basetruck',
];
const NAMES: Partial<Record<UnitKind, string>> = {};

type Cell = { owner: Owner; hull: number; turret: number; moving: boolean; firing: boolean; hp: number; t: number; label: string };
const CELLS: Cell[] = [
  { owner: 0, hull: -0.5, turret: -0.5, moving: false, firing: false, hp: 1, t: 0, label: 'side 0' },
  { owner: 1, hull: 2.6, turret: 2.6, moving: false, firing: false, hp: 1, t: 0, label: 'side 1' },
  { owner: 2, hull: 1.57, turret: 0.6, moving: false, firing: false, hp: 1, t: 0, label: 'side 2' },
  { owner: 3, hull: 0, turret: -1.2, moving: false, firing: false, hp: 1, t: 0, label: 'side 3' },
  { owner: 0, hull: 0.3, turret: 0.3, moving: true, firing: true, hp: 1, t: 0.13, label: 'firing' },
  { owner: 1, hull: -2.2, turret: -1.6, moving: true, firing: false, hp: 0.55, t: 0.3, label: 'hp 55%' },
  { owner: 0, hull: 0.9, turret: 0.2, moving: false, firing: false, hp: 0.15, t: 0.7, label: 'hp 15%' },
];
const ZOOM = 2.2;
const CW = 92, RH = 92, LABEL = 120, BIG = 150;

const params = new URLSearchParams(location.search);
if (params.get('tableau')) tableau(Number(params.get('dpr') ?? 2), Number(params.get('zoom') ?? 1));
const kinds = (params.get('kinds')?.split(',') as UnitKind[] | undefined) ?? KINDS;

const W0 = 0; void W0;
function tableau(dpr: number, zoom: number) {
  // Two armies meeting beside their factories, at play scale (zoom 1 is the battle's default).
  const W = 1100, H = 560;
  const c = document.createElement('canvas');
  c.width = W * dpr; c.height = H * dpr; c.style.width = `${W}px`; c.style.height = `${H}px`;
  document.body.appendChild(c);
  const g = c.getContext('2d')!;
  g.scale(dpr * zoom, dpr * zoom);
  const w = W / zoom, h = H / zoom;
  for (let y = 0; y < h; y += TILE) for (let x = 0; x < w; x += TILE) {
    const i = ((x * 7 + y * 13) / TILE) | 0;
    g.fillStyle = (i % 11 === 0 ? ART.dirt : ART.grass)[i % 3];
    g.fillRect(x, y, TILE, TILE);
  }
  const bp = { t: 1, rise: 1, lowPower: false, turret: 0, sinceShot: 9, hp: 1, working: true };
  drawBuilding(g, 'factory', 0, 1 * TILE, 1 * TILE, bp);
  drawBuilding(g, 'hq', 0, 1 * TILE, 6 * TILE, bp);
  drawBuilding(g, 'factory', 1, w - 5 * TILE, h - 5 * TILE, bp);
  drawBuilding(g, 'turret', 1, w - 7 * TILE, 2 * TILE, { ...bp, turret: Math.PI });
  const A: UnitKind[] = ['tank', 'tank', 'artillery', 'flaktrack', 'ace', 'missilecarrier', 'bastion', 'buggy', 'hauler', 'supplytruck', 'flametank', 'railtank'];
  const B: UnitKind[] = ['tank', 'tank', 'rotarygun', 'flaktrack', 'atomictank', 'mechinf', 'stealthtank', 'raider', 'outrider', 'repairtruck', 'basetruck', 'artillery'];
  const mid = w / 2;
  A.forEach((k, i) => { const x = mid - 150 + (i % 4) * -44 + (i % 2) * 10, y = 70 + Math.floor(i / 4) * 44 + (i % 4) * 22; drawUnit(g, k, 0, x, y, { hull: 0.35, turret: 0.15 + i * 0.05, t: i * 0.11, moving: i % 3 === 0, cargo: 0.6, sinceShot: i === 0 ? 0.04 : 9, hp: i === 5 ? 0.4 : 1, firing: i === 0 }); });
  B.forEach((k, i) => { const x = mid + 100 + (i % 4) * 44 - (i % 2) * 10, y = 120 + Math.floor(i / 4) * 44 + (i % 4) * 18; drawUnit(g, k, i % 5 === 4 ? 3 : 1, x, y, { hull: Math.PI + 0.3, turret: Math.PI + 0.2 - i * 0.04, t: i * 0.13, moving: i % 2 === 0, cargo: 0.6, sinceShot: i === 1 ? 0.04 : 9, hp: i === 3 ? 0.2 : 1, firing: i === 1 }); });
  (window as unknown as { __done: number }).__done = 1;
  throw new Error('__tableau_done');
}
const W = LABEL + CELLS.length * CW + BIG;
const H = 40 + kinds.length * RH;
const canvas = document.createElement('canvas');
const dpr = Number(params.get('dpr') ?? 2);
canvas.width = W * dpr;
canvas.height = H * dpr;
canvas.style.width = `${W}px`;
canvas.style.height = `${H}px`;
document.body.appendChild(canvas);
const ctx = canvas.getContext('2d')!;
ctx.scale(dpr, dpr);

// A field like the battle's: grass tiles with a little dirt, so contrast reads as it will in play.
for (let y = 0; y < H; y += TILE) for (let x = 0; x < W; x += TILE) {
  const i = ((x * 7 + y * 13) / TILE) | 0;
  ctx.fillStyle = (i % 9 === 0 ? ART.dirt : ART.grass)[i % 3];
  ctx.fillRect(x, y, TILE, TILE);
}
ctx.fillStyle = 'rgba(10,12,14,0.78)';
ctx.fillRect(0, 0, W, 34);
ctx.fillRect(0, 0, LABEL - 8, H);
ctx.font = '600 12px system-ui, sans-serif';
ctx.fillStyle = '#e8e6e0';
CELLS.forEach((c, i) => ctx.fillText(c.label, LABEL + i * CW + 14, 22));
ctx.fillText(`x${ZOOM} side 0`, LABEL + CELLS.length * CW + 30, 22);

let errors = 0;
kinds.forEach((kind, r) => {
  const cy = 40 + r * RH + RH / 2;
  ctx.fillStyle = '#e8e6e0';
  ctx.fillText(NAMES[kind] ?? kind, 10, cy + 4);
  CELLS.forEach((c, i) => {
    try {
      drawUnit(ctx, kind, c.owner, LABEL + i * CW + CW / 2, cy, {
        hull: c.hull, turret: c.turret, t: c.t, moving: c.moving, cargo: 0.7,
        sinceShot: c.firing ? 0.04 : 9, hp: c.hp, firing: c.firing,
      });
    } catch (e) { errors++; console.error(kind, e); }
  });
  ctx.save();
  ctx.translate(LABEL + CELLS.length * CW + BIG / 2, cy);
  ctx.scale(ZOOM, ZOOM);
  try { drawUnit(ctx, kind, 0, 0, 0, { hull: -0.6, turret: -0.35, t: 0, moving: false, cargo: 0.7, sinceShot: 9, hp: 1 }); }
  catch (e) { errors++; console.error(kind, e); }
  ctx.restore();
});
(window as unknown as { __done: number }).__done = errors + 1;
void TEAM;
