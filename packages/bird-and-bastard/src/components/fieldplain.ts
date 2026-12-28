/** The field drawn plainly, as a plan: the small chart of the brief. The battle itself is drawn by game/field/picture.ts. */
import { CELL, FIELDS, groundAt, heightAt, type Ground } from '../sim/fields';
import { LIVERY, coatOf } from '../game/field/dress';
import type { Company, Field, FieldId } from '../sim/types';

const TURF: Record<Ground, string> = { open: '#8a9a5b', marsh: '#5f7d6a', wood: '#3f5a35', hedge: '#4c6238', water: '#5b86a3', ford: '#8fb0bb', sand: '#c9b88b' };
/** The colour a company goes by, on the picture and beside its name. */
export const SIDE_INK = (f: Field, c: Company) => LIVERY[coatOf(f.parties[c.party], c.party)].mark;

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
