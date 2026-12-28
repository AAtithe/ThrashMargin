/** The field drawn plainly, as a plan: what the picture falls back on, and the small chart of the brief. */
import { CELL, FIELDS, groundAt, heightAt, type Ground } from '../sim/fields';
import { footprint as covers } from '../sim/battle';
import type { Company, Field, FieldId } from '../sim/types';

/** What the screen has the picture mark. */
export interface FieldShown {
  chosen: readonly number[];
  /** The company under the pointer or the mark. */
  over: number | null;
  /** An order waits for whom it is against. */
  aiming: boolean;
}
export interface FieldPicture {
  /** The size of the ground, in paces. */
  w: number;
  h: number;
  draw(g: CanvasRenderingContext2D, f: Field, cam: { x: number; y: number; z: number }, w: number, h: number, dpr: number, clock: number, seconds: number, shown: FieldShown): void;
  /** The company at a place in tenths of a pace, or near enough to it. */
  pick(f: Field, x: number, y: number, slack: number): Company | null;
  close(): void;
}
const TURF: Record<Ground, string> = { open: '#8a9a5b', marsh: '#5f7d6a', wood: '#3f5a35', hedge: '#4c6238', water: '#5b86a3', ford: '#8fb0bb' };
export const SIDE_INK = (f: Field, c: Company) => (c.party === 0 ? '#2f6fd0' : f.parties[c.party].side === f.parties[0].side ? '#5fa7a0' : f.parties[c.party].side === -1 ? '#d8cfb8' : '#b8392c');
const TURN = Array.from({ length: 16 }, (_, i) => [Math.cos((i * Math.PI) / 8), Math.sin((i * Math.PI) / 8)]);
const footprint = (c: Company) => { const { across, deep } = covers(c); return { wide: across / 10, deep: deep / 10 }; };

let sheets: Partial<Record<FieldId, HTMLCanvasElement>> = {};
/** The ground, a pixel to a pace. */
export function sheetOf(id: FieldId): HTMLCanvasElement {
  const done = sheets[id];
  if (done) return done;
  const p = FIELDS[id];
  const c = document.createElement('canvas');
  c.width = p.w * CELL; c.height = p.h * CELL;
  const g = c.getContext('2d')!;
  for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) {
    const [tx, ty] = [(x * CELL + 5) * 10, (y * CELL + 5) * 10];
    g.fillStyle = TURF[groundAt(p, tx, ty)];
    g.fillRect(x * CELL, y * CELL, CELL, CELL);
    g.fillStyle = `rgba(255,244,200,${heightAt(p, tx, ty) * 0.055})`;
    g.fillRect(x * CELL, y * CELL, CELL, CELL);
  }
  sheets = { [id]: c };
  return c;
}
export function pickPlain(f: Field, x: number, y: number, slack: number): Company | null {
  let best: Company | null = null;
  let far = Infinity;
  for (const c of f.companies) {
    if (c.men <= 0 || c.state === 'gone') continue;
    const { wide, deep } = footprint(c);
    const [fx, fy] = TURN[c.face & 15];
    const [dx, dy] = [x - c.x, y - c.y];
    // Its middle is the middle of its front, and its ranks are behind.
    const along = Math.abs(-dx * fy + dy * fx) - wide * 5;
    const back = Math.abs(dx * fx + dy * fy + deep * 5) - deep * 5;
    const off = Math.max(along, back);
    if (off <= slack && off < far) { far = off; best = c; }
  }
  return best;
}
export class PlainField implements FieldPicture {
  w: number;
  h: number;
  constructor(private id: FieldId) { const p = FIELDS[id]; this.w = p.w * CELL; this.h = p.h * CELL; }
  pick = pickPlain;
  close() {}
  draw(g: CanvasRenderingContext2D, f: Field, cam: { x: number; y: number; z: number }, w: number, h: number, dpr: number, _clock: number, _seconds: number, shown: FieldShown) {
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = '#26301c';
    g.fillRect(0, 0, w, h);
    g.translate(-cam.x * cam.z, -cam.y * cam.z);
    g.scale(cam.z, cam.z);
    g.imageSmoothingEnabled = true;
    g.drawImage(sheetOf(this.id), 0, 0);
    for (const c of f.companies) {
      if (c.men <= 0 || c.state === 'gone') continue;
      const { wide, deep } = footprint(c);
      const [fx, fy] = TURN[c.face & 15];
      if (shown.chosen.includes(c.id)) {
        const o = c.order;
        const to = o.do === 'go' ? o : o.do === 'at' || o.do === 'charge' ? f.companies.find(x => x.id === o.foe) : null;
        if (to) { g.strokeStyle = '#ffd66b'; g.lineWidth = 1.5 / cam.z; g.setLineDash([5 / cam.z, 4 / cam.z]); g.beginPath(); g.moveTo(c.x / 10, c.y / 10); g.lineTo(to.x / 10, to.y / 10); g.stroke(); g.setLineDash([]); }
      }
      g.save();
      g.translate(c.x / 10, c.y / 10);
      g.transform(fx, fy, -fy, fx, 0, 0);
      g.fillStyle = SIDE_INK(f, c);
      g.globalAlpha = c.state === 'rout' ? 0.5 : 1;
      g.fillRect(-deep, -wide / 2, deep, wide);
      g.strokeStyle = shown.chosen.includes(c.id) ? '#ffd66b' : shown.over === c.id ? '#fff' : 'rgba(20,14,6,0.7)';
      g.lineWidth = (shown.chosen.includes(c.id) ? 3 : 1) / cam.z;
      g.strokeRect(-deep, -wide / 2, deep, wide);
      g.restore();
    }
  }
}
