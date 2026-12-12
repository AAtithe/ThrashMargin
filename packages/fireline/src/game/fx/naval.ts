/**
 * Naval Command (round 12, src/sim/navalcommand.ts): a sea mine, drawn for its own side and for a side
 * that has found it. A horned sphere bobbing at the surface, its owner's colour round it, and a ring
 * filling while an enemy Minesweeper clears it.
 */
import { SEAMINE_CLEAR_TICKS } from '../../sim/rules';
import type { SeaMine } from '../../sim/types';

type Ctx = CanvasRenderingContext2D;
const TAU = Math.PI * 2;

export function drawSeaMine(ctx: Ctx, m: SeaMine, x: number, y: number, tile: number, colour: string, t: number): void {
  const s = tile / 32;
  const bob = Math.sin(t * 2 + m.id) * 0.6 * s;
  ctx.save();
  ctx.translate(x, y + bob);
  // Ripples round it.
  ctx.strokeStyle = 'rgba(220,240,248,0.35)';
  ctx.lineWidth = 0.8 * s;
  ctx.beginPath();
  ctx.ellipse(0, 1.5 * s, 7 * s, 3 * s, 0, 0, TAU);
  ctx.stroke();
  // The horns, then the sphere.
  ctx.fillStyle = '#1c2024';
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    ctx.beginPath();
    ctx.arc(Math.cos(a) * 4.6 * s, Math.sin(a) * 4.6 * s, 1.1 * s, 0, TAU);
    ctx.fill();
  }
  ctx.fillStyle = '#2d3338';
  ctx.beginPath();
  ctx.arc(0, 0, 4 * s, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = colour;
  ctx.lineWidth = 1.2 * s;
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.25)';
  ctx.beginPath();
  ctx.arc(-1.3 * s, -1.3 * s, 1.2 * s, 0, TAU);
  ctx.fill();
  if (m.clear) {
    ctx.strokeStyle = 'rgba(255,214,120,0.9)';
    ctx.lineWidth = 1.4 * s;
    ctx.beginPath();
    ctx.arc(0, 0, 7 * s, -Math.PI / 2, -Math.PI / 2 + (m.clear / SEAMINE_CLEAR_TICKS) * TAU);
    ctx.stroke();
  }
  ctx.restore();
}
