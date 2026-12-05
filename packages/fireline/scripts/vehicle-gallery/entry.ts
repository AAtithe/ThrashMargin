/**
 * The vehicle gallery's page (see ../vehicle-gallery.cjs): every ground vehicle drawn by the real
 * art code, in every side's colours, at several facings and states, on a plain field.
 */
import { drawUnit, TILE } from '../../src/game/art';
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
const kinds = (params.get('kinds')?.split(',') as UnitKind[] | undefined) ?? KINDS;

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
