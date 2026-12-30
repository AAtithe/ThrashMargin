/**
 * What can be heard from where the player is looking, read from the state and never written to it. The picture's rules
 * are kept: work is heard only where scene.ts draws it being done, and of bands only those `inView` lets the screens
 * show. A band nobody has seen makes no sound, and neither does what it is about to do.
 *
 * `listen` is asked four times a second. `Tidings` compares one state with the last, for what has happened between.
 */
import type { Building, Fight, GameState } from '../sim/types';
import { around as beside } from '../sim/lattice';
import { RECIPES, SEASON, seasonOf } from '../sim/rules';
import { cropOf } from '../sim/farm';
import { dales } from '../sim/realm';
import { households } from '../sim/tick';
import { count, inView } from '../sim/war';
import { fires } from './hosted';
import { TX, TY, groundFor, type Ground } from './ground';
import { offOf } from './people';
import { rainAt } from './fx';
import { SILENT, safely, type Bed, type Heard, type Now, type SoundKind, type Stroke } from './sound';

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
/** scene.ts's own chance, by which it decides whose door has hens at it and when a man at a rock began. */
const hash = (a: number, b: number) => { const v = Math.sin(a * 127.1 + b * 311.7 + 3.7) * 43758.5453; return v - Math.floor(v); };

/** Ticks a ruin burns on for (host.ts). */
const BURNS = 260;

/** What the map shows, as Dale's handle gives it: fractions of the ground. */
export interface Sight { x: number; y: number; w: number; h: number }

/** The most pieces of work heard at once; the nearest to the middle of the view are chosen. */
const MOST_WORK = 7;

/** How a trade sounds: the seconds of a round (people.ts, ROUND) and when in it the blow falls. */
type Trade = { round: number; marks: Stroke['marks'] };
const HAND: Record<'chop' | 'pick' | 'dig' | 'hammer' | 'smith' | 'saw' | 'mow' | 'fish', Trade> = {
  chop: { round: 1.75, marks: [[0.6, 'axe', 1]] },
  pick: { round: 2, marks: [[0.59, 'pick', 1]] },
  dig: { round: 3.1, marks: [[0.62, 'spade', 1]] },
  hammer: { round: 1.5, marks: [[0.52, 'mallet', 1], [0.72, 'mallet', 0.45]] },
  smith: { round: 1.5, marks: [[0.52, 'anvil', 1], [0.72, 'anvil', 0.4]] },
  saw: { round: 2, marks: [[0.04, 'saw', 1], [0.54, 'saw', 0.7]] },
  mow: { round: 2.2, marks: [[0.12, 'scythe', 1]] },
  fish: { round: 8.5, marks: [[0.25, 'cast', 1]] },
};
/** Work that goes by itself once it is going, by the building and not by a man's arm. */
const TURNING: Partial<Record<Building['kind'], Trade>> = {
  mill: { round: 0.94, marks: [[0, 'paddle', 1]] },
  fulling: { round: 1.12, marks: [[0, 'stocks', 1]] },
  weaver: { round: 1.36, marks: [[0, 'loom', 1]] },
  bloomery: { round: 2.6, marks: [[0, 'bellows', 1], [0.5, 'bellows', 0.7]] },
};
/** A man's own beat, as people.ts gives it to him: a little quicker or slower than the next, and begun at his own moment. */
function byHand(key: number, t: Trade, id: number, began: number, loud: number, x: number): Stroke {
  const own = offOf(id);
  const round = t.round * (0.94 + own * 0.12);
  return { key, round, off: began + own * round * 7, marks: t.marks, loud, x };
}

interface Place { at: (node: number, /** Heard from outside the picture too, faintly, as far as a view and a half off. */ far?: boolean) => { loud: number; x: number } | null; /** 1 near the ground, towards 0 high above it. */ near: number }
/** How loud a node is from here, and on which side. Nothing out of the picture is heard, but what is just past its edge. */
function from(G: Ground, v: Sight): Place {
  const [cx, cy] = [(v.x + v.w / 2) * G.w, (v.y + v.h / 2) * G.h];
  const [rx, ry] = [(v.w * G.w) / 2, (v.h * G.h) / 2];
  const near = clamp((3300 - Math.sqrt(4 * rx * ry)) / 2300);
  const top = 0.1 + 0.9 * near ** 1.3;
  return {
    near,
    at: (node, far) => {
      if (node < 0) return null;
      const [x, y] = G.at(node);
      const [i, j] = [(x - cx) / (rx + 60), (y - cy) / (ry + 60)];
      const d = Math.max(Math.abs(i), Math.abs(j));
      if (d > 1) return far && d < 3 ? { loud: 0.2 * top * (1 - (d - 1) / 2) + 0.04, x: clamp(i, -1, 1) } : null;
      return { loud: top * (1 - 0.72 * Math.min(1, Math.hypot(i, j)) ** 1.4), x: clamp(i, -1, 1) };
    },
  };
}

// ------------------------------------------------------------------------------------------------------------ the bed

/** The beck's nodes, worked out once for a ground. */
let becks: { of: Ground; at: { x: number; y: number }[] } | null = null;
/** Where there are many rivers and a sea: the edges of them all, one place in three. */
let banks: { of: Ground; at: { x: number; y: number }[] } | null = null;
function banksOf(G: Ground): { x: number; y: number }[] {
  const m = G.map;
  if (banks?.of !== G) banks = { of: G, at: m.ground.flatMap((v, n) => { if (v !== 'w' || (n % m.w + Math.floor(n / m.w)) % 3 || !beside(m, n).some(k => m.ground[k] !== 'w')) return []; const [x, y] = G.at(n); return [{ x, y }]; }) };
  return banks.at;
}
function bed(s: GameState, G: Ground, v: Sight, near: number, picture: number): { bed: Bed; where: Heard['where']; woods: number; fell: number } {
  const m = G.map;
  if (becks?.of !== G) { const at: { x: number; y: number }[] = []; for (let n = 0; n < m.beck.length; n++) if (m.beck[n]) { const [x, y] = G.at(n); at.push({ x, y }); } becks = { of: G, at }; }
  const [cx, cy] = [(v.x + v.w / 2) * G.w, (v.y + v.h / 2) * G.h];
  const reach = Math.max(620, (Math.max(v.w * G.w, v.h * G.h) / 2) * 1.15);
  let far = 1e9;
  let to = 0;
  // The river runs from side to side, a row to each column: its nearest bend.
  const c0 = Math.max(0, Math.floor(((v.x * G.w) / TX)));
  const c1 = Math.min(m.w - 1, Math.ceil(((v.x + v.w) * G.w) / TX));
  if (!m.river.length) for (const q of banksOf(G)) { const d = Math.hypot(q.x - cx, q.y - cy); if (d < far) { far = d; to = q.x - cx; } }
  else for (let c = c0; c <= c1; c += 2) { const [x, y] = G.at(m.river[c] * m.w + c); const d = Math.hypot(x - cx, y - cy); if (d < far) { far = d; to = x - cx; } }
  let little = 1e9;
  let side = 0;
  for (const b of becks.at) { const d = Math.hypot(b.x - cx, b.y - cy); if (d < little) { little = d; side = b.x - cx; } }
  // How high the middle of the view stands, and how much of it is wood.
  const row = clamp(Math.floor((cy + 60 - 500) / TY), 0, m.h - 1);
  const col = clamp(Math.floor(cx / TX), 0, m.w - 1);
  const fell = clamp((m.height[row * m.w + col] - 6) / 30);
  let trees = 0;
  let asked = 0;
  for (let j = -3; j <= 3; j++) for (let i = -4; i <= 4; i++) { const [r, c] = [row + j * 2, col + i * 2]; if (r < 0 || c < 0 || r >= m.h || c >= m.w) continue; asked++; if (s.trees[r * m.w + c] === '1') trees++; }
  const woods = asked ? clamp((trees / asked) * 2.6) : 0;
  const season = seasonOf(s.tick);
  const wet = season === 0 ? rainAt(picture) : season === 2 ? rainAt(picture + 3108) * 0.7 : 0;
  const low = 0.35 + 0.65 * near;
  const b: Bed = {
    // Under ice at its edges in winter, and low in summer.
    river: clamp(1 - far / reach) ** 1.2 * [1, 0.78, 0.95, 0.6][season] * low,
    beck: clamp(1 - little / (reach * 0.6)) ** 1.5 * [1, 0.6, 0.9, 0.35][season] * near,
    wind: clamp(0.24 + fell * 0.5 + (1 - near) * 0.22 + [0.06, 0, 0.16, 0.14][season]) * (0.7 + 0.3 * near),
    thin: season === 3 ? 1 : season === 2 ? 0.3 : 0,
    rain: wet * (0.45 + 0.55 * near), mill: 0, fire: 0,
  };
  return { bed: b, where: { river: to / reach, beck: side / reach }, woods, fell };
}

/** What sings, and how often, by season. Nothing sings in the rain, and little by the middle of autumn. */
function wild(season: number, through: number, woods: number, fell: number, wet: number, near: number, out: Now[]): void {
  const loud = (0.4 + 0.6 * near) * (1 - Math.min(1, wet * 1.6));
  if (loud < 0.05) return;
  const put = (kind: SoundKind, every: number, k: number) => out.push({ kind, every, loud: loud * k, x: Math.sin(kind.length * 9 + through * 40) * 0.9 });
  const wood = 0.35 + 0.65 * woods;
  if (season === 0) { put('songbird', 6.5 / wood, 0.9); put('chaffinch', 15 / wood, 0.8); if (through > 0.25) put('cuckoo', 44, 0.7 * wood); if (fell > 0.2 || through < 0.5) put('curlew', 32 - 14 * fell, 0.75); }
  else if (season === 1) { put('songbird', 9 / wood, 0.75); put('pigeon', 22 / wood, 0.9 * wood); put('chaffinch', 26 / wood, 0.6); if (fell > 0.3) put('curlew', 40, 0.6); }
  else if (season === 2) { put('rook', 9 - 3 * woods, 0.9); if (through < 0.3) put('songbird', 30, 0.5); }
  else put('rook', 48, 0.45);
}

// ----------------------------------------------------------------------------------------------------------- the whole

/** Everything within earshot now. `picture` is the picture's own clock, `clock` the game's with its fraction. */
export const listen = (s: GameState, v: Sight, picture: number): Heard => safely(() => around(s, v, picture), NOTHING);
function around(s: GameState, v: Sight, picture: number): Heard {
  const G = groundFor(s.seed, s.setup.size, s.setup.maker);
  const here = from(G, v);
  const season = seasonOf(s.tick);
  const through = (s.tick % SEASON) / SEASON;
  const b = bed(s, G, v, here.near, picture);
  const now: Now[] = [];
  wild(season, through, b.woods, b.fell, b.bed.rain, here.near, now);
  const work: Stroke[] = [];
  let sheep = 0; let cows = 0; let hens = 0; let dog = 0;
  let [sx, cwx, hx, dx] = [0, 0, 0, 0];
  const best = (kind: 'mill' | 'fire', loud: number, x: number) => { if (loud > b.bed[kind]) { b.bed[kind] = loud; b.where[kind] = x; } };

  dales(s).forEach((d, house) => {
    const shut = !!d.guard?.shut;
    const on = (n: number) => (n * 8 + house) * 4;
    for (const q of d.buildings) {
      const p = here.at(q.node);
      if (!p) continue;
      if (s.war) {
        const raid = q.up ? s.war.bands.find(w => w.stage === 'work' && w.against === house && w.target === q.id && fires(w, q)) : undefined;
        const burning = q.up ? (raid ? clamp(((s.tick - raid.t0) / Math.max(1, raid.t1 - raid.t0) - 0.14) / 0.6) : 0) : !q.mason && q.masonAt > 0 ? clamp(1 - (s.tick - q.masonAt - 20) / BURNS) : 0;
        if (burning > 0) best('fire', burning * p.loud, p.x);
      }
      if (shut) continue;
      if (!q.up || q.mason) { if ((q.mason ? s.tick < q.masonAt : q.sown === 1) && (q.staff > 0 || q.mason)) work.push(byHand(on(q.id), HAND.hammer, q.id * 7 + 1, q.id * 0.37, p.loud, p.x)); if (!q.up) continue; }
      const robbed = q.fire > s.tick;
      if (q.kind === 'sheepfold' && !robbed && p.loud > sheep) { sheep = p.loud; sx = p.x; }
      else if (q.kind === 'vaccary' && !robbed && p.loud > cows) { cows = p.loud; cwx = p.x; }
      else if (season !== 3 && (q.kind === 'farm' || q.kind === 'hall' || (q.kind === 'cottage' && q.homes > 0))) {
        const cot = q.kind === 'cottage';
        if ((!cot || hash(q.id, 11) < 0.4) && p.loud > hens) { hens = p.loud; hx = p.x; }
        if (hash(q.id, 12) < (cot ? 0.14 : 0.9) && p.loud > dog) { dog = p.loud; dx = p.x; }
      }
      if (q.staff < 1) continue;
      if (q.kind === 'farm') { if (season === 2 && q.on && q.reaped < cropOf(q, d.harvest)) { const f = here.at(q.fields[Math.min(q.fields.length - 1, Math.floor((q.reaped * q.sown) / Math.max(1, cropOf(q, d.harvest))))] ?? q.node); if (f) for (let k = 0; k < Math.min(2, q.staff); k++) work.push(byHand(on(q.id) + k, HAND.mow, q.id * 7 + k * 3 + 1, q.id * 0.37 + k * 1.9, f.loud, f.x)); } continue; }
      if (!RECIPES[q.kind] || q.sown !== 1) continue;
      if (q.kind === 'mill') best('mill', p.loud, p.x);
      if (q.kind === 'smithy') work.push(byHand(on(q.id), HAND.smith, q.id * 7 + 1, q.id * 0.37, p.loud, p.x));
      else if (q.kind === 'sawpit') work.push(byHand(on(q.id), HAND.saw, q.id * 7 + 1, q.id * 0.37, p.loud, p.x));
      else { const t = TURNING[q.kind]; if (t) work.push({ key: on(q.id), round: t.round, off: q.id * 1.7, marks: t.marks, loud: p.loud, x: p.x }); }
    }
    if (shut) return;
    for (const w of d.walkers) {
      if (!w.act) continue;
      const p = here.at(w.path[w.path.length - 1]);
      if (!p) continue;
      const kind = d.buildings.find(q => q.id === w.to)?.kind;
      const t = kind === 'woodcutter' ? HAND.chop : kind === 'quarry' || kind === 'slate' || kind === 'ironpit' ? HAND.pick : kind === 'fishery' ? HAND.fish : kind === 'meadow' ? HAND.mow : HAND.dig;
      work.push(byHand(on(w.id) + 2, t, w.id * 5, hash(w.id, 3) * 5, p.loud, p.x));
    }
    // A pony on the road, by its bells: the nearest one only, or a market town would ring all day.
    let bells: { loud: number; x: number } | null = null;
    for (const r of d.roads) if (r.pony && r.c && r.c.i !== r.c.to) { const p = here.at(r.path[r.c.i]); if (p && p.loud > (bells?.loud ?? 0)) bells = p; }
    if (bells) now.push({ kind: 'pony', every: 1.9, ...bells });
  });
  if (sheep) now.push({ kind: 'sheep', every: season === 0 ? 6 : 10, loud: sheep, x: sx });
  if (cows) now.push({ kind: 'cow', every: 21, loud: cows, x: cwx });
  if (hens) now.push({ kind: 'hen', every: 11, loud: hens, x: hx });
  if (dog) now.push({ kind: 'dog', every: 75, loud: dog, x: dx });

  if (s.war) war(s, here, now);
  work.sort((p, q) => q.loud - p.loud);
  return { bed: b.bed, where: b.where, strokes: work.slice(0, MOST_WORK), now };
}

/** The bands that may be seen, and the fights they are in. */
function war(s: GameState, here: Place, now: Now[]): void {
  const w = s.war!;
  const seen = inView(s);
  for (const b of seen) {
    if (b.stage !== 'out' && b.stage !== 'home') continue;
    const p = here.at(b.path[Math.min(b.i, b.path.length - 1)] ?? -1);
    if (!p || b.i >= b.path.length - 1) continue;
    const n = count(b.men);
    const many = clamp(0.5 + n / 24, 0, 1.1);
    if (n > b.men.horse) now.push({ kind: 'feet', every: 0.45, loud: p.loud * many, x: p.x });
    if (b.men.horse) now.push({ kind: 'hooves', every: 0.8, loud: p.loud * many, x: p.x });
    if (b.beasts) now.push({ kind: 'cow', every: 6, loud: p.loud * 0.8, x: p.x });
  }
  for (const f of w.fights) {
    if (!shown(f, seen)) continue;
    // Blows carry: the strip at the head of the screen has told of it by now, wherever it is.
    const p = here.at(f.node, true);
    if (!p) continue;
    // They shoot for the first two rounds, if either side has a bow, and then they are at one another.
    if (f.round < 2) { if (bows(s, f)) now.push({ kind: 'bow', every: 0.34, ...p }); now.push({ kind: 'feet', every: 1, ...p }); }
    else { now.push({ kind: 'clash', every: 0.2, ...p }); now.push({ kind: 'feet', every: 1.1, ...p }); }
  }
}
export const shown = (f: Fight, seen: readonly { id: number }[]): boolean => seen.some(b => b.id === f.a || b.id === f.b);
const bows = (s: GameState, f: Fight): boolean => [[f.sideA, f.a], [f.sideB, f.b]].some(([side, id]) => (id ? s.war!.bands.find(b => b.id === id)?.men.bow : side === 0 ? s.guard?.men.bow : s.realm?.houses[side - 1]?.dale.guard?.men.bow));

// -------------------------------------------------------------------------------------------------------- what is new

interface Was { s: GameState; homes: number; up: Map<number, number>; seen: Set<number> }
/** Something to be told, and where, if it has a place. */
export interface Tiding { kind: SoundKind; node?: number; after?: number; /** Nothing to be told of unless it is in the picture. */ near?: boolean }

export class Tidings {
  private was: Was | null = null;
  /** What has happened in the dale since the last time it was asked. The first time, and in another dale, nothing has. */
  ask(s: GameState): Tiding[] { return safely(() => this.since(s), []); }
  private since(s: GameState): Tiding[] {
    const w = this.was;
    if (w?.s === s) return [];
    const out: Tiding[] = [];
    const now: Was = { s, homes: households(s), up: new Map(), seen: new Set(w?.seen) };
    for (const b of s.buildings) now.up.set(b.id, b.up ? b.level : 0);
    const coming = s.war ? inView(s).filter(b => b.against === 0 && b.side !== 0 && b.stage !== 'home') : [];
    for (const b of coming) now.seen.add(b.id);
    this.was = now;
    if (!w || w.s.id !== s.id || s.tick < w.s.tick || s.tick > w.s.tick + 400) return [];

    // The beacon's horn, once for each band when it is first seen, and the chapel's bell after it where there is one.
    if (coming.some(b => !w.seen.has(b.id))) { out.push({ kind: 'horn' }); if (s.buildings.some(b => b.kind === 'chapel' && b.up)) out.push({ kind: 'alarmbell', after: 1.5 }); }
    if (s.guard && w.s.guard && s.guard.shut !== w.s.guard.shut) out.push({ kind: 'gates', node: s.buildings.find(b => b.kind === 'pele' && b.up)?.node ?? s.buildings[0].node });
    let begun = false;
    for (const b of s.buildings) {
      const old = w.up.get(b.id);
      const level = now.up.get(b.id)!;
      if (old === undefined) { if (!b.up) begun = true; } else if (level > old) out.push({ kind: 'built', node: b.node });
    }
    if (begun) out.push({ kind: 'begun' });
    else if (s.orders > w.s.orders && s.tick - w.s.tick < 40) out.push({ kind: 'order' });
    if (w.s.trees !== s.trees) for (let n = 0; n < s.trees.length; n++) if (w.s.trees[n] === '1' && s.trees[n] !== '1') out.push({ kind: 'fell', node: n, near: true });
    if (now.homes > w.homes) out.push({ kind: 'come' }); else if (now.homes < w.homes) out.push({ kind: 'gone' });
    if (s.accounts.length > w.s.accounts.length) out.push({ kind: 'account', after: 0.4 });
    if (s.purse.sales > w.s.purse.sales) out.push({ kind: 'sold' });
    const chapel = s.buildings.find(b => b.kind === 'chapel' && b.up);
    if (chapel && Math.floor(s.tick / SEASON) > Math.floor(w.s.tick / SEASON)) out.push({ kind: 'chapel', node: chapel.node });
    return out;
  }
}

/** How loud a thing that has happened is, and on which side: full where it is in the picture, and still heard from elsewhere. */
export const whence = (s: GameState, v: Sight | null, t: Tiding): { loud: number; x: number } | null => safely(() => place(s, v, t), null);
function place(s: GameState, v: Sight | null, t: Tiding): { loud: number; x: number } | null {
  if (t.node === undefined || !v) return t.near ? null : { loud: 0.9, x: 0 };
  const G = groundFor(s.seed, s.setup.size, s.setup.maker);
  const p = from(G, v).at(t.node);
  if (p) return t.near ? p : { loud: 0.65 + 0.35 * p.loud, x: p.x * 0.7 };
  if (t.near) return null;
  const [x] = G.at(t.node);
  return { loud: 0.45, x: clamp((x - (v.x + v.w / 2) * G.w) / (v.w * G.w), -1, 1) * 0.8 };
}
export const NOTHING: Heard = { bed: SILENT, where: {}, strokes: [], now: [] };
