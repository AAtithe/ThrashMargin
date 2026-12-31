/**
 * How a company goes about its order from one tick to the next: where it makes for, at what pace, whether it can loose, and
 * what stops it. `meant` works that out and changes nothing, so the screen may ask it why a company does not do as it was told.
 */
import { SQUARE, groundAt, heightAt, type FieldPlan } from './fields';
import { DX, DY, FILE, GOING, NARROW, bodyAt, dry, faceTo, farFrom, filesFor, gap, inField, next, planOf, turnBy, type Body } from './fieldbody';
import { RANGE, REACH, SHOCK_FOR, against, homeOf, mark, shoots, up } from './fieldfight';
import type { Company, CompanyState, Field } from './types';

/** Paces a tick in 640ths: a walk, and a run. A company never goes at more than its breath allows. */
const WALK = { bill: 128, bow: 134, arms: 116, horse: 196, gun: 40, pike: 108 };
const RUN = { bill: 216, bow: 226, arms: 186, horse: 420, gun: 60, pike: 176 };
/** From here a charge is run. */
const DASH = { bill: 450, bow: 350, arms: 400, horse: 1100, gun: 0, pike: 320 };
/** Ticks for a sixteenth of a turn. */
const WHEEL = { bill: 4, bow: 4, arms: 5, horse: 3, gun: 9, pike: 8 };
export const BLOWN = 22;
/** Far enough from its own edge to stand when it falls back. */
export const BRINK = 300;
export const CLEAR = 8;

export const setState = (f: Field, c: Company, s: CompanyState): void => { if (c.state !== s) { c.state = s; c.since = f.tick; } };
export const foeOf = (f: Field, id: number): Company | undefined => f.companies.find(o => o.id === id);
const nearest = (f: Field, c: Company, within: number): Company | null => {
  let best: Company | null = null;
  let far = within;
  for (const o of f.companies) if (up(o) && against(f, c, o)) { const d = farFrom(c.x, c.y, o.x, o.y); if (d < far || (d === far && best && o.id < best.id)) { far = d; best = o; } }
  return best;
};
export const rangeOf = (f: Field, c: Company, o: Company): number => { const p = planOf(f.id); return shoots(c) ? RANGE[c.arm] + Math.max(-2, Math.min(3, heightAt(p, c.x, c.y) - heightAt(p, o.x, o.y))) * 60 : 0; };
/** How far a shot has to go: from the middle of the line to the nearer edge of whoever it is at, whichever way either faces. */
export const shotTo = (c: Company, O: Body): number => farFrom(c.x, c.y, O.x, O.y) - Math.round(O.d);
/** Why a company cannot shoot at another as they stand, or null. Those it has begun on may draw off a little before it stops. */
export function noShot(f: Field, c: Company, o: Company): string | null {
  if (!shoots(c)) return 'They have nothing to shoot with.';
  if (c.shafts <= 0) return c.arm === 'gun' ? 'The powder is spent.' : 'They have no arrows left.';
  if (o.state === 'rout' || o.state === 'gone') return 'Those are beaten already.';
  if (o.state === 'fight') return 'They would hit friends. It has come to blows there.';
  if (shotTo(c, bodyAt(o)) > rangeOf(f, c, o) + (c.state === 'loose' && c.foe === o.id ? 60 : 0)) return 'It is too far.';
  return null;
}
/**
 * Yours, left to themselves, keep their arrows for men within SURE, or who are coming at them, or who are shooting at them.
 * Farther than that they shoot when they are told to. Everybody else has a captain who says when.
 */
export const SURE = 850;
const worth = (f: Field, c: Company, o: Company, far: number): boolean => c.party > 0 || f.handed || far <= SURE || o.foe === c.id || ((o.state === 'walk' || o.state === 'run') && Math.abs(turnBy(o.face, faceTo(c.x - o.x, c.y - o.y, o.face))) <= 2);
/** Whom a company that shoots would shoot at, left to itself: whom it has begun on, and then the nearest it can. */
export function aimFor(f: Field, c: Company): Company | null {
  if (!shoots(c) || c.shafts <= 0 || c.still) return null;
  const now = foeOf(f, c.foe);
  if (now && against(f, c, now) && !noShot(f, c, now) && worth(f, c, now, shotTo(c, bodyAt(now)) - 80)) return now;
  let best: Company | null = null;
  let far = 1e9;
  for (const o of f.companies) if (against(f, c, o) && up(o)) { const g = shotTo(c, bodyAt(o)); if (g < far && !noShot(f, c, o) && worth(f, c, o, g)) { far = g; best = o; } }
  return best;
}
export interface Meant {
  x: number; y: number; face: number; state: CompanyState; foe: number;
  /** Why it is not doing what it was told, in words, or null. */
  why: string | null;
  /** Which way round it is going, and until when: see Company.round. */
  round?: number;
  /** It is stopped by somebody in the way. */
  blocked?: true;
}
const inTheWay = (f: Field, i: number, bodies: Body[], x: number, y: number): Company | null => {
  const c = f.companies[i];
  const B = bodies[i];
  const T = { ...B, x: B.x + x - c.x, y: B.y + y - c.y };
  for (let k = 0; k < f.companies.length; k++) {
    const o = f.companies[k];
    if (k === i || !up(o)) continue;
    const g = gap(T, bodies[k]);
    if (g < CLEAR && g < gap(B, bodies[k])) return o;
  }
  return null;
};
/** So many 64ths of a tenth of a pace, as whole tenths this tick: over any run of ticks it comes out right. */
const dole = (v: number, t: number): number => Math.floor((v * (t + 1)) / 64) - Math.floor((v * t) / 64);
export const goingAt = (p: FieldPlan, x: number, y: number, tx: number, ty: number): number => {
  const up1 = heightAt(p, tx, ty) - heightAt(p, x, y);
  return (GOING[groundAt(p, x, y)] * (up1 > 0 ? 78 : 100)) / 100;
};

const wheel = (f: Field, c: Company, i: number, out: Meant, to: number): void => { const by = turnBy(c.face, to); if (by && (f.tick + i) % WHEEL[c.arm] === 0) out.face = (c.face + (by > 0 ? 1 : 15)) % 16; };
/** One tick of a company that is on its feet and not at blows. */
export function meant(f: Field, i: number, bodies: Body[]): Meant {
  const c = f.companies[i];
  const B = bodies[i];
  const p = planOf(f.id);
  const o = c.order;
  const out: Meant = { x: c.x, y: c.y, face: c.face, state: 'stand', foe: -1, why: null };
  let to: [number, number] | null = null;
  let run = false;
  let back = false;
  if (o.do === 'go') {
    // At the Esk, where a dozen companies want the same yards of bank, whoever has got there and is jostled out of it by a pace does not set off again for that.
    if (farFrom(c.x, c.y, o.x, o.y) > (f.id === 'esk' && c.state === 'stand' ? 30 : 14)) { to = [o.x, o.y]; if (o.fast) { if (c.wind >= BLOWN) run = true; else out.why = 'They are blown, and go at a walk.'; } }
  } else if (o.do === 'back') {
    const h = homeOf(f, c);
    const off = mark(f, `off${c.id}`);
    const left = h === 8 ? c.x : h === 0 ? p.w * SQUARE - c.x : h === 4 ? p.h * SQUARE - c.y : c.y;
    back = left > BRINK || !!off;
    if (back) to = [c.x + (h === 8 ? -600 : h === 0 ? 600 : 0), c.y + (h === 4 ? 600 : h === 12 ? -600 : 0)];
    else out.why = 'They have fallen back as far as they can without leaving the field. Tell them again and they will go home.';
    if (back && p.wet && !inField(p, to![0], to![1])) to = [Math.max(10, Math.min(p.w * SQUARE - 10, to![0])), to![1]];
  } else if (o.do === 'at' || o.do === 'charge') {
    const foe = foeOf(f, o.foe);
    if (foe && foe.state !== 'gone') {
      const F = bodies[f.companies.indexOf(foe)];
      const g = gap(B, F);
      if (shoots(c) && o.do === 'at') {
        const no = noShot(f, c, foe);
        // Once on the move they come well within reach before they stop.
        if (!no && (c.state !== 'walk' || shotTo(c, F) <= rangeOf(f, c, foe) - 120)) { out.foe = foe.id; }
        else if (c.shafts > 0 && shotTo(c, F) > rangeOf(f, c, foe) - 120 && foe.state !== 'fight') to = [foe.x, foe.y];
        else out.why = no;
      } else {
        to = [Math.round(F.x), Math.round(F.y)];
        if (o.do === 'charge' && g < DASH[c.arm] + (c.state === 'run' ? 250 : 0)) { if (c.wind >= BLOWN) run = true; else out.why = 'They are blown, and go at a walk.'; }
        if (foe.state === 'rout') run = c.wind >= BLOWN;
      }
    }
  }
  if (to && c.held && c.held > f.tick) { out.why = 'Somebody is in the way. They are waiting to go on.'; out.face = c.face; return out; }
  if (to) {
    const way = next(p, c.x, c.y, to[0], to[1]);
    if (!way) { out.why = 'There is no way there on foot.'; to = null; } else {
      const x = way[0] - c.x;
      const y = way[1] - c.y;
      const far = Math.sqrt(x * x + y * y) || 1;
      const head = faceTo(x, y, c.face);
      const see = back ? nearest(f, c, 4000) : null;
      const want = see ? faceTo(see.x - c.x, see.y - c.y, c.face) : back && !mark(f, `off${c.id}`) ? c.face : head;
      wheel(f, c, i, out, want);
      const off = back ? 0 : Math.abs(turnBy(c.face, head));
      const on = groundAt(p, c.x, c.y);
      if (run && on === 'sand' && c.arm === 'horse') out.why = 'The sand is wet, and horse cannot gallop on it.';
      const pace = Math.floor(((run ? RUN : WALK)[c.arm] * (run && on === 'sand' && c.arm === 'horse' ? 0.7 : 1) * goingAt(p, c.x, c.y, c.x + (x * 60) / far, c.y + (y * 60) / far) * (back ? 70 : off > 4 ? 0 : off > 2 ? 50 : 100) * (c.wind < BLOWN ? 78 : 100)) / 1000000);
      out.state = run ? 'run' : 'walk';
      if (on === 'marsh' || on === 'ford') out.why = on === 'ford' ? 'They are in the ford, and go through it a few abreast.' : 'They are in the moss, and it holds their feet.';
      if (pace > 0) {
        const vx = Math.round((x * pace) / far);
        const vy = Math.round((y * pace) / far);
        const sx = Math.abs(dole(vx, f.tick)) > Math.abs(x) ? x : dole(vx, f.tick);
        const sy = Math.abs(dole(vy, f.tick)) > Math.abs(y) ? y : dole(vy, f.tick);
        const block = inTheWay(f, i, bodies, c.x + Math.round((x * 5) / far), c.y + Math.round((y * 5) / far));
        if (!block) { out.x += sx; out.y += sy; } else {
          // Round whoever is in the way, on the side they are least on, and the same way round until they are past.
          const kept = c.round && Math.abs(c.round) > f.tick ? Math.sign(c.round) : 0;
          const right = kept || (x * (block.y - c.y) - y * (block.x - c.x) >= 0 ? -1 : 1);
          const at = faceTo(x, y, head);
          // Bowmen go straight back through the billmen, as they were drilled to.
          const files = shoots(c) && !shoots(block) && (block.state === 'stand' || block.state === 'walk');
          let gone = false;
          if (!files && !against(f, c, block)) for (const k of [2, 3, 4, 5]) {
            const h = (at + k * right + 32) % 16;
            const nx = c.x + dole(Math.round((DX[h] * pace) / 1024), f.tick);
            const ny = c.y + dole(Math.round((DY[h] * pace) / 1024), f.tick);
            if (!dry(p, nx, ny) || inTheWay(f, i, bodies, c.x + Math.round((DX[h] * 5) / 1024), c.y + Math.round((DY[h] * 5) / 1024))) continue;
            out.x = nx; out.y = ny; out.round = right * (f.tick + 40); gone = true; break;
          }
          // Nowhere round: friends who are standing open their files, and let them by at half a pace.
          if (!gone && !against(f, c, block) && (files || block.state === 'stand' || block.state === 'loose')) {
            out.x += dole(Math.round(vx / 2), f.tick);
            out.y += dole(Math.round(vy / 2), f.tick);
            out.why = 'Friends are opening their files to let them by.';
            gone = true;
          }
          if (!gone) { out.state = 'stand'; out.blocked = true; out.why = against(f, c, block) ? 'The enemy is in the way.' : 'Friends are in the way.'; }
        }
        if (!dry(p, out.x, out.y) && !(back && !inField(p, out.x, out.y))) {
          if (dry(p, out.x, c.y)) out.y = c.y; else if (dry(p, c.x, out.y)) out.x = c.x; else { out.x = c.x; out.y = c.y; }
        }
      }
      return out;
    }
  }
  // Standing: shoot if there is anybody to shoot at, and face whoever is nearest.
  if (shoots(c) && o.do !== 'reserve' && o.do !== 'charge') {
    const t = out.foe >= 0 ? foeOf(f, out.foe)! : aimFor(f, c);
    if (t) {
      const want = faceTo(t.x - c.x, t.y - c.y, c.face);
      wheel(f, c, i, out, want);
      if (Math.abs(turnBy(c.face, want)) <= (c.state === 'loose' ? 3 : 2)) { out.state = 'loose'; out.foe = t.id; } else out.foe = -1;
      return shuffle(f, i, bodies, out, p);
    }
    if (c.shafts <= 0) out.why = c.arm === 'gun' ? 'The powder is spent.' : 'They have no arrows left.';
  }
  const see = (f.tick + i) % WHEEL[c.arm] ? null : nearest(f, c, 2200);
  if (see) wheel(f, c, i, out, faceTo(see.x - c.x, see.y - c.y, c.face));
  return shuffle(f, i, bodies, out, p);
}
/** Friends who have come to stand in one another draw apart, a tenth of a pace at a time. */
function shuffle(f: Field, i: number, bodies: Body[], out: Meant, p: FieldPlan): Meant {
  if ((f.tick + i) % 3) return out;
  const B = bodies[i];
  for (let k = 0; k < bodies.length; k++) {
    if (k === i || (f.companies[k].state !== 'stand' && f.companies[k].state !== 'loose')) continue;
    const O = bodies[k];
    if (gap(B, O) >= -2) continue;
    const x = B.x - O.x || i - k;
    const y = B.y - O.y;
    const nx = out.x + (Math.abs(x) * 2 >= Math.abs(y) ? Math.sign(x) : 0);
    const ny = out.y + (Math.abs(y) * 2 >= Math.abs(x) ? Math.sign(y) : 0);
    if (dry(p, nx, ny)) { out.x = nx; out.y = ny; }
    break;
  }
  return out;
}
/** Files a company would stand in where it is: narrow where there is water at either end of its line. */
export function filesWanted(f: Field, c: Company): number {
  const p = planOf(f.id);
  const full = filesFor(c.arm, c.men);
  if (!p.wet) return full;
  const w = (full * FILE[c.arm]) / 2;
  const sx = -DY[c.face] / 1024;
  const sy = DX[c.face] / 1024;
  for (const e of [w, -w]) if (inField(p, c.x + sx * e, c.y + sy * e) && groundAt(p, c.x + sx * e, c.y + sy * e) === 'water') return Math.min(full, NARROW);
  return full;
}
/** Running for its own edge. */
export function runHome(f: Field, c: Company): void {
  const p = planOf(f.id);
  const h = homeOf(f, c);
  const ex = h === 8 ? 0 : h === 0 ? p.w * SQUARE - 1 : c.x;
  const ey = h === 12 ? 0 : h === 4 ? p.h * SQUARE - 1 : c.y;
  const way = next(p, c.x, c.y, ex, dry(p, ex, ey) ? ey : c.y) ?? [ex, ey];
  const x = way[0] - c.x;
  const y = way[1] - c.y;
  const far = Math.sqrt(x * x + y * y) || 1;
  const by = turnBy(c.face, faceTo(x, y, c.face));
  if (by && f.tick % 2 === 0) c.face = (c.face + (by > 0 ? 1 : 15)) % 16;
  const pace = Math.floor((RUN[c.arm] * goingAt(p, c.x, c.y, c.x, c.y) * (c.arm === 'horse' ? 80 : 95)) / 10000);
  const nx = c.x + dole(Math.round((x * pace) / far), f.tick);
  const ny = c.y + dole(Math.round((y * pace) / far), f.tick);
  if (dry(p, nx, ny)) { c.x = nx; c.y = ny; } else if (dry(p, c.x, ny)) c.y = ny; else if (dry(p, nx, c.y)) c.x = nx;
  if (farFrom(c.x, c.y, ex, ey) < 20) { c.state = 'gone'; c.since = f.tick; c.foe = -1; }
}
export const chargesHome = (f: Field, c: Company): void => { if (c.state === 'run' && f.tick - c.since >= 12) c.shock = f.tick + SHOCK_FOR; };
export { REACH };
