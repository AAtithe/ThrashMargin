/**
 * The cottages. Eight kinds of house, each with three yards, so a hamlet is a row of neighbours and not a row of copies:
 * who keeps bees, who keeps a sow, whose thatch wants doing. Raising one changes what it is built of and not whose it is.
 */
import { K, mix, up, type HouseShape, type P2, type RoofKind, type WallKind } from '../kit';
import { Stage } from '../stage';
import type { Pen } from './pen';
import { bleaching, billets, cat, climber, coop, drying, faggots, fruit, grindstone, hedge, herbs, hooks, midden, pails, prop, settle, skeps, sled, spinning, stool, sty, tools, washing } from './yard';

/** Straw goes from gold to grey to brown over thirty winters. */
const STRAW = ['#a98a50', '#877757', '#b89d62', '#746a50', '#957845', '#857b5a', '#a68f66', '#6b5f49'];
const SLATES = ['#6a7376', '#667270', '#6d7180', '#74756e', '#5f6b70', '#70787a', '#69756c', '#737278'];
const DAUB = ['#c2ad83', '#b39b70', '#cfc4a6', '#a8926a', '#d6d0bd', '#bda57a', '#c9b48e', '#ad9f82'];
const RUBBLE = ['#89847a', '#8d8478', '#827f7c', '#8f8a7d', '#857d70', '#8a8880', '#7f7d74', '#918674'];
const WASH = ['#dcd5c0', '#d8cba8', '#e0dccd', '#d3c4a4', '#d9d3c4', '#dbcab0', '#d5d2c6', '#dccfae'];
const BLOOM = ['#d9b98c', '#c79aa0', '#d8d2b8'];

type Slot = [number, number];
interface Kept {
  x: number; y: number; o: HouseShape;
  /** Smoke from a louvre at this place on the ridge, if there is no stack. */
  louvre?: number;
  /** Where the garden is, and the way a fence goes round it. */
  garden: [number, number, number, number];
  fence: P2[];
  /** Open ground, best first. */
  slots: Slot[];
  /** A stretch of open ground long enough for a line of washing. */
  line: Slot;
}

/** Things to be found in a yard. Each knows how to stand in a space about a dozen across. */
const THINGS: ((p: Pen, x: number, y: number, e: number) => void)[] = [
  (p, x, y) => { p.block(x - 1, y); billets(p, x + 1, y - 6, 10, 5); },
  (p, x, y) => skeps(p, x, y, 2, false),
  (p, x, y) => midden(p, x, y, 6.4),
  (p, x, y) => { p.barrel(x - 3, y - 1, 0.86, { hollow: '#33464b' }); pails(p, x + 2.6, y + 2.6); },
  (p, x, y) => p.turves(x, y, 13, 4, 0.08),
  (p, x, y) => spinning(p, x + 1, y),
  (p, x, y) => herbs(p, x, y, 6.6),
  (p, x, y) => { fruit(p, x - 2, y); p.basket(x + 4.6, y + 2.4, '#a8543a', 0.72); },
  (p, x, y) => { drying(p, x, y - 1, 12); stool(p, x + 6, y + 4.6, 'net'); },
  (p, x, y) => { sled(p, x, y, undefined); },
  (p, x, y) => { faggots(p, x, y - 3, 5); },
  (p, x, y) => { coop(p, x, y); p.basket(x - 7, y + 2.6, '#c9bb8c', 0.7); },
  (p, x, y) => { grindstone(p, x, y); stool(p, x - 7, y + 2, 'none'); },
  (p, x, y) => { stool(p, x, y, 'bowl'); p.basket(x + 5, y + 1, '#7f8f52', 0.8); p.drum(x - 6, y, 2.8, 2.6, '#8c867a', '#9d968a'); },
  (p, x, y) => p.rick(x, y + 1, 5.4),
  (p, x, y) => bleaching(p, x, y, 14),
];

export function cottage(p: Pen, e: number, v: number): void {
  const kind = v % 8;
  const set = Math.floor(v / 8) % 3;
  const n = (v * 5 + set * 3) % 8;
  const turn = p.of(-0.05, 0.05);
  const stone = e > 0;
  const slate = e > 1;
  // What it is made of: clay and straw, then stone, then slate, then a coat of lime.
  const wall = ([(['frame', 'daub', 'daub', 'wattle', 'lime', 'daub', 'frame', 'daub'] as WallKind[])[kind], 'stone', 'stone', 'lime'] as WallKind[])[e];
  const tint = wall === 'wattle' ? undefined : e === 0 ? DAUB[(kind * 3 + set) % 8] : e < 3 ? RUBBLE[n] : WASH[n];
  const crop = (kind * 3 + set * 5) % 8;
  const aged = !slate && (crop === 1 || crop === 3 || crop === 7);
  const roof: RoofKind = slate ? 'slate' : aged ? 'old' : 'thatch';
  const roofTint = slate ? SLATES[crop] : STRAW[crop];
  const base: HouseShape = { l: 34, d: 21, h: [19.5, 20.5, 21, 27.5][e], r: 14.5, wall, roof, tint, roofTint, round: slate, glow: !p.o.empty, look: { brace: ((kind + set) % 4) as 0 | 1 | 2 | 3, pane: e > 2 ? 'lead' : (kind + set) % 3 === 0 ? 'linen' : 'bars', shut: [0.2, 0.5, 0.05][set], worn: [0.2, 0.7, 0.4][(kind + set) % 3], leaf: (['ajar', 'half', 'shut'] as const)[(kind + set) % 3] } };
  const stack = (u: number, tall = 6): [number, number][] => [[u, tall + (e > 2 ? 1 : 0)]];
  const q = ((): Kept => {
    switch (kind) {
      case 0: // two bays under a gable, as plain as bread
        return { x: -2, y: 0, o: { ...base, l: 36, a: 0.17 + turn, door: 0.48, win: [0.16, 0.76], gwin: [0.4], chim: stone ? stack(-0.38) : [], crook: 0.3 }, louvre: stone ? undefined : 0.1, garden: [-34, -25, 17, 14], fence: [[-35, -10], [-35, -26], [-17, -27]], slots: [[25, 21], [-25, 19], [31, 5], [-29, 4]], line: [4, 27] };
      case 1: // the longhouse: people at one end, the cow at the other, one roof
        return { x: 0, y: -2, o: { ...base, l: 50, d: 19, h: base.h! - 2 + (e > 2 ? -4 : 0), r: 12.5, a: -0.09 + turn, hip: [0, 0.5], door: 0.36, win: [0.1, 0.22], gwin: [], chim: stone ? stack(-0.34) : [], crook: -0.4, sag: slate ? 0.8 : 2.6 }, louvre: stone ? undefined : -0.26, garden: [-34, -28, 15, 13], fence: [[-35, -14], [-35, -29], [-18, -29]], slots: [[-24, 19], [30, 22], [-8, 25], [33, 8]], line: [-12, 27] };
      case 2: // gable to the road, on crucks, with a lean-to down one side
        return { x: 7, y: 0, o: { ...base, l: 36, d: 21, r: 16.5, a: 1.24 + turn, door: 0.3, win: [0.3, 0.7], gdoor: 0.36, gwin: [0.74], chim: stone ? stack(-0.3) : [], look: { ...base.look, brace: 2 } }, louvre: stone ? undefined : -0.08, garden: [22, -26, 14, 15], fence: [[21, -28], [37, -28], [37, -10]], slots: [[-24, 21], [30, 17], [-28, 4], [31, 2]], line: [-32, 27] };
      case 3: // low, hipped all round, and thatched almost to the ground
        return { x: 0, y: 0, o: { ...base, l: 36, d: 23, h: base.h! - 3.4, r: 15.5, a: -0.2 + turn, hip: [1, 1], door: 0.5, win: [0.2, 0.78], gwin: [0.4], chim: stone ? stack(0.08) : [], sag: 1.6 }, louvre: stone ? undefined : 0, garden: [17, -27, 18, 14], fence: [[17, -29], [36, -29], [36, -12]], slots: [[25, 21], [-26, 16], [-29, 1], [31, 6]], line: [-10, 28] };
      case 4: // a loft with a window in the thatch, half hipped
        return { x: 1, y: -1, o: { ...base, l: 36, h: base.h! + 1, r: 16, a: 0.3 + turn, hip: [0.45, 0.45], dormer: e > 2 ? [0.5] : [0.32, 0.7], door: 0.42, win: [0.14, 0.72], gwin: [0.4], chim: stack(e > 1 ? 0.36 : 0.3, 5) }, garden: [-34, -28, 16, 15], fence: [[-35, -12], [-35, -29], [-18, -29]], slots: [[-25, 14], [28, 21], [32, 2], [-14, 25]], line: [2, 30] };
      case 5: // old, crooked, and held up by a prop
        return { x: -1, y: 0, o: { ...base, l: 35, h: base.h! - 1, r: 14, a: -0.36 + turn, crook: 0.95, sag: slate ? 2.2 : 5, door: 0.56, win: [0.22, 0.8], gwin: [0.4], hip: [0, 0.35], chim: stone ? stack(-0.34) : [], look: { ...base.look, worn: 1, shut: 0.6 } }, louvre: stone ? undefined : -0.16, garden: [15, -30, 19, 14], fence: [[14, -31], [36, -31], [36, -15]], slots: [[-26, 19], [26, 19], [-30, 4], [10, 26]], line: [-12, 29] };
      case 6: // a cross wing, for the son who married
        return { x: -7, y: -3, o: { ...base, l: 31, d: 20, r: 13.5, a: 0.06 + turn, door: 0.52, win: [0.16, 0.34], gwin: [], chim: stone ? stack(-0.34) : [] }, louvre: stone ? undefined : -0.1, garden: [-35, -29, 13, 14], fence: [[-36, -14], [-36, -30], [-22, -30]], slots: [[-26, 18], [31, 22], [-10, 24], [-31, 5]], line: [-22, 28] };
      default: // an outshut on the end, and a porch before the door
        return { x: -5, y: -2, o: { ...base, l: 33, a: -0.13 + turn, door: 0.36, win: [0.1, 0.74], gwin: [], chim: stone ? stack(0.34) : [] }, louvre: stone ? undefined : 0.14, garden: [-35, -28, 14, 14], fence: [[-36, -13], [-36, -29], [-21, -29]], slots: [[-27, 17], [27, 22], [12, 25], [-31, 3]], line: [-6, 29] };
    }
  })();
  const { x, y, o } = q;
  const R = Stage.frame(x, y, o.a!);
  const steep = o.a! > 1;
  const [l2, d2] = [o.l / 2, o.d / 2];
  // Ground gone bare before the door and along the wall, and a path worn out to the road.
  p.yard(x + 1, y + 8, 27, 16);
  p.yard(1, 21, 10, 8, '112,92,64', 0.55);
  p.plot(...q.garden);
  const [gx, gy, gw] = q.garden;
  const round = (kind + set + (stone ? 1 : 0)) % 4;
  if (stone && round < 2) p.wall(q.fence, 5);
  else if (round === 2) p.rail(q.fence, 6.5);
  else if (round === 3) { hedge(p, q.fence[0], q.fence[1]); hedge(p, q.fence[1], q.fence[2]); }
  else p.hurdle(q.fence, 7);
  if (v % 5 === 3) skeps(p, gx + gw / 2, gy, 2, stone); // the bees face the garden

  p.house(x, y, o, 'home', 1);
  if (q.louvre !== undefined) p.louvre(x, y, o, q.louvre);
  const skin: Partial<HouseShape> = { wall: e === 0 ? 'board' : wall, tint: e === 0 ? undefined : tint, roof, roofTint: mix(roofTint, slate ? '#7b8078' : '#7d7050', 0.35), look: base.look };
  if (kind === 1) { // the byre door, and the gutter that runs from it
    const [a, b] = [R(l2 * 0.36, d2 + 0.6, 0), R(l2 * 0.36 + 8, d2 + 0.6, 0)];
    p.st.at(a[1] + 3, () => { const { st } = p; const [m, n] = [up(a), up(b)]; const H = 11 * K; st.poly([[m[0] - 0.8, m[1]], [m[0] - 0.8, m[1] - H - 1], [n[0] + 0.8, n[1] - H - 1], [n[0] + 0.8, n[1]]], stone ? '#8f887a' : '#4d3a28'); st.poly([m, [m[0], m[1] - H], [n[0], n[1] - H], n], '#120c09'); st.poly([m, [m[0], m[1] - H * 0.5], [n[0], n[1] - H * 0.5], n], '#6d553c'); for (const k of [0.25, 0.5, 0.75]) st.line([m[0] + (n[0] - m[0]) * k, m[1] - H * 0.5], [m[0] + (n[0] - m[0]) * k, m[1]], 'rgba(20,12,8,.5)', 0.4); st.line([m[0] + 0.5, m[1] - 0.8], [n[0] - 0.5, n[1] - H * 0.45], 'rgba(28,18,12,.6)', 0.6);
      // Somebody's breath in the dark of it.
      if (set !== 1 && !p.o.empty) { st.g.fillStyle = '#4a3528'; st.g.beginPath(); st.g.ellipse((m[0] + n[0]) / 2 + 0.6, m[1] - H * 0.62, 2, 1.5, 0.3, 0, 7); st.g.fill(); st.disc((m[0] + n[0]) / 2 - 1, m[1] - H * 0.55, 0.9, '#8d7566'); for (const k of [-1, 1]) st.line([(m[0] + n[0]) / 2 + k * 1.4 + 0.6, m[1] - H * 0.72], [(m[0] + n[0]) / 2 + k * 2.4 + 0.6, m[1] - H * 0.86], '#c7bb9c', 0.5); } });
    p.st.patch((a[0] + b[0]) / 2 + 3, a[1] + 8, 5, 7, p.snow ? '150,144,132' : '58,42,24', 0.6);
  }
  if (kind === 2) p.lean(...lead(R(1, d2 + 5.4, 0)), { l: 24, d: 11, h: 8, r: 6.4, a: o.a! + 0.001, door: null, win: [], ...skin });
  if (kind === 6) p.house(16, 5, { ...o, l: 25, d: 16, h: o.h! - 1.6, r: 12.5, a: 1.5 + turn, gdoor: undefined, gwin: [0.36], win: [], door: null, chim: stone ? [[-0.22, 5]] : [], hip: set === 1 ? [0, 0.4] : [0, 0], crook: 0.2, roofTint: slate ? SLATES[(crop + 3) % 8] : STRAW[(crop + 2) % 8] }, 'home', 0.6);
  if (kind === 7) {
    p.lean(...lead(R(l2 + 5.6, 0.6, 0)), { l: 19, d: 11, h: 7.6, r: 6.4, a: o.a! - Math.PI / 2, door: null, win: [], sort: 3, ...skin });
    const [px, py] = R(-l2 + o.l * 0.36 + 3.2, d2 + 4.4, 0);
    p.house(px, py, { l: 9, d: 10.5, h: 11, r: 6.6, a: 1.571 + o.a!, wall: stone ? wall : 'board', tint: stone ? tint : undefined, roof: slate ? 'slate' : aged ? 'old' : 'thatch', roofTint, gdoor: 0.2, gwin: [], door: null, win: [], look: { leaf: 'ajar' } });
  }
  if (kind === 0 && set !== 0 || kind === 4 && set === 1) p.lean(...lead(R(l2 + 4.6, 1, 0)), { l: 15, d: 9, h: 6.4, r: 5.4, a: o.a! - Math.PI / 2, door: null, win: [], sort: 2, ...skin });
  if (kind === 5) { // a pole under the sag, and the ladder left where he was mending
    const f = R(l2 * 0.72, d2 + 8, 0); const h = R(l2 * 0.66, d2 + 0.4, o.h! * 0.82);
    prop(p, f, h);
    const [a, b] = [R(-l2 * 0.5, d2 + 8.6, 0), R(-l2 * 0.46, d2 - 3.6, o.h! + 5.6)];
    p.ladder(a, b, 3.8, 9);
    if (!slate) p.st.at(a[1] + 12, () => { const c = up(R(-l2 * 0.3, d2 - 4.5, o.h! + 6)); for (let i = 0; i < 14; i++) p.st.line([c[0] - 2.4 + i * 0.4, c[1] - 1.6 - (i % 3) * 0.3], [c[0] - 2 + i * 0.42, c[1] + 2 + (i % 2) * 0.6], i % 2 ? '#c9ab69' : '#a98a4e', 0.6); });
  }

  // Along the front wall: whatever hangs or leans there.
  const front = (t: number, out: number): [number, number, number] => (steep ? R(l2 + out, d2 - t * o.d, 0) : R(-l2 + t * o.l, d2 + out, 0));
  const face = (t: number) => (u: number, z: number): P2 => { const [i, j] = front(t, 0.4); return [i + u, j - z * K]; };
  const depth = front(0.5, 0)[1] + 8;
  const [ex, ey] = front(steep ? o.gdoor! : o.door!, kind === 7 ? 12 : 4);
  p.anchors.door = [ex, ey];
  // Clear of the end of the house.
  p.anchors.bed = [gx + gw * (gx < 0 ? 0.28 : 0.72), gy + q.garden[3] + 9];
  const spot = steep ? 0.06 : kind === 0 ? 0.33 : kind === 4 ? 0.3 : kind === 5 ? 0.38 : 0.88;
  if (!steep && kind !== 1 && kind !== 6 && kind !== 7) hooks(p, face(0), [o.l * (spot + 0.03)], 13, depth);
  if ((v + set) % 3 === 0 && kind !== 7 && !steep) climber(p, face((o.door ?? 0.4) + 0.24), 15, depth + 0.4, BLOOM[n % 3]);
  else if (kind !== 6 && !steep) { const [i, j] = front(0.9, 2.2); tools(p, i - 6, j, 2 + (v % 2)); }
  if (set === 2 && !steep && kind !== 7) { const [i, j] = front(0.12, 3); settle(p, i + 2, j, 8, o.a!); cat(p, i + 1, j + 0.6, 4.4); }
  if (set === 0 && kind !== 7 && kind !== 6) { const [i, j] = steep ? R(0, -d2 - 2.4, 0) : front(0.06, 2.4); if (steep) billets(p, i, j, 15, 6.6, o.a!); else billets(p, i + 3, j, 8, 6.6, o.a!); }
  if (set === 1 && kind !== 6 && kind !== 2) { const [i, j] = front(0.02, 3.4); p.barrel(i, j, 0.8, { hollow: '#33464b' }); }

  // The yard: three or four things out of sixteen, and never the same few next door.
  const first = (v * 3 + set * 5) % 16;
  const wash = (v + kind) % 3 === 0;
  const pig = [0, 6, 11, 13, 17, 23].includes(v);
  const slots = wash ? q.slots.filter(([X, Y]) => Y < 15 || X < q.line[0] - 8 || X > q.line[0] + 29) : q.slots;
  let i = 0;
  if (pig) sty(p, ...slots[i++]);
  for (let k = 0; i < Math.min(slots.length, e > 1 ? 4 : 3); i++, k++) { const [X, Y] = slots[i]; THINGS[(first + k * 5) % 16](p, X + p.of(-1.4, 1.4), Y + p.of(-1.2, 1.2), e); }
  if (wash) washing(p, ...q.line, 21, v);
  if (e > 1 && kind !== 3) p.bush(gx + (gx < 0 ? 1 : gw - 1), gy + 17, 3.8, '#5e7340', n % 2 ? '#b8787c' : '#cfc6a4');
  p.tuft(-30, 11); p.tuft(33, 14); p.tuft(gx + gw / 2, gy - 1, 0.9); p.tuft(12, -15); p.tuft(-14, 27, 0.8);
}
const lead = ([x, y]: [number, number, number]): [number, number] => [x, y];
