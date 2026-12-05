import type { Mine, Wreck } from '../../sim/types';

/**
 * Armour Command (round 11, armour.ts): what it leaves on the ground, drawn in world pixels by the
 * renderer. Wrecks and mines under the units; smoke over them, below the fog. Like the rest of the
 * renderer these may use real time; the simulation never reads them.
 */

type Ctx = CanvasRenderingContext2D;
const TAU = Math.PI * 2;

function hash(n: number): number {
  const x = Math.sin(n * 127.1) * 43758.5453;
  return x - Math.floor(x);
}

/** A burnt-out hull: a dark scorched box askew, a buckled track, and a last wisp of smoke. */
export function drawWreck(ctx: Ctx, w: Wreck, x: number, y: number, tile: number, t: number, fade: number): void {
  const a = hash(w.id) * TAU;
  const s = tile / 32;
  ctx.save();
  ctx.translate(x, y);
  ctx.globalAlpha *= 0.85 * fade;
  ctx.fillStyle = 'rgba(20,16,12,0.45)';
  ctx.beginPath();
  ctx.ellipse(1.5 * s, 2 * s, 14 * s, 10 * s, a, 0, TAU);
  ctx.fill();
  ctx.rotate(a);
  ctx.fillStyle = '#2b2622';
  ctx.fillRect(-11 * s, -6 * s, 22 * s, 12 * s);
  ctx.fillStyle = '#3d3630';
  ctx.fillRect(-11 * s, -8 * s, 18 * s, 2.6 * s);
  ctx.fillStyle = '#1a1614';
  ctx.fillRect(-7 * s, -3.5 * s, 9 * s, 7 * s);
  ctx.fillStyle = '#6a4a2a';
  ctx.fillRect(3 * s, 5 * s, 6 * s, 2 * s);
  ctx.restore();
  // A wisp of smoke, rising and fading.
  const k = (t * 0.35 + hash(w.id + 7)) % 1;
  ctx.save();
  ctx.globalAlpha *= (1 - k) * 0.35 * fade;
  ctx.fillStyle = '#7a7670';
  ctx.beginPath();
  ctx.arc(x + Math.sin(t + w.id) * 3 * s, y - k * 18 * s, (3 + k * 6) * s, 0, TAU);
  ctx.fill();
  ctx.restore();
}

/** An anti-tank mine: a squat disc with a pressure plate, in its side's colour, half buried. */
export function drawMine(ctx: Ctx, m: Mine, x: number, y: number, tile: number, colour: string, t: number): void {
  const s = tile / 32;
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = 'rgba(60,46,30,0.55)';
  ctx.beginPath();
  ctx.ellipse(0, 0.8 * s, 6.5 * s, 5 * s, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#4b5034';
  ctx.beginPath();
  ctx.arc(0, 0, 4.4 * s, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = colour;
  ctx.lineWidth = 1.2 * s;
  ctx.stroke();
  ctx.fillStyle = '#2c2f20';
  ctx.beginPath();
  ctx.arc(0, 0, 1.8 * s, 0, TAU);
  ctx.fill();
  // Being cleared: a ring filling as the Pioneer works.
  if (m.clear) {
    ctx.strokeStyle = 'rgba(255,214,120,0.9)';
    ctx.lineWidth = 1.4 * s;
    ctx.beginPath();
    ctx.arc(0, 0, 6.5 * s, -Math.PI / 2, -Math.PI / 2 + (m.clear / 40) * TAU);
    ctx.stroke();
  }
  void t;
  ctx.restore();
}

/** A Smoke screen: soft grey billows drifting inside its radius, thinning as it runs out. */
export function drawSmoke(ctx: Ctx, cx: number, cy: number, r: number, t: number, secondsLeft: number, seed: number): void {
  const fade = Math.max(0, Math.min(1, secondsLeft / 3));
  ctx.save();
  const g = ctx.createRadialGradient(cx, cy, r * 0.2, cx, cy, r);
  g.addColorStop(0, `rgba(190,188,182,${0.55 * fade})`);
  g.addColorStop(1, 'rgba(190,188,182,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, TAU);
  ctx.fill();
  for (let i = 0; i < 14; i++) {
    const a = hash(seed + i) * TAU + t * 0.08 * (i % 2 ? 1 : -1);
    const d = Math.sqrt(hash(seed + i * 3 + 1)) * r * 0.8;
    const pr = r * (0.22 + 0.12 * hash(seed + i * 5 + 2));
    ctx.fillStyle = `rgba(${170 + (i % 3) * 12},${168 + (i % 3) * 12},${162 + (i % 3) * 12},${0.32 * fade})`;
    ctx.beginPath();
    ctx.arc(cx + Math.cos(a) * d, cy + Math.sin(a) * d, pr, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}
