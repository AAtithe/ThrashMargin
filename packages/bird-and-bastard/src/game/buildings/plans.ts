/**
 * The plan of every building: what stands where, at each of its four levels. (0, 0) is the middle of the plot, on the
 * node. Levels go from daub and thatch, to stone under thatch, to stone under slate, to limewash and slate.
 */
import type { Kind } from '../../sim/types';
import { SNOW, Stage, WALL, lit, mix, up, type HouseShape, type P2, type WallKind } from '../kit';
import { hall } from './hall';
import { cottage } from './homes';
import { Pen, LOG, PLANK } from './pen';
import { chest, coil, dairy, gull, hurdles, loom, lych, peel, picks, pitsaw, plough, rack, sawhorse, scales, stocks, sundial, threshing, traps, wedges } from './trades';
import { billets, cat, coop, faggots, fruit, herbs, hooks, kennel, midden, pails, settle, skeps, sled, spinning, stool, tools } from './yard';

type Cloth = Pick<HouseShape, 'wall' | 'roof' | 'round'>;
const HOME: Cloth[] = [{ wall: 'daub', roof: 'thatch' }, { wall: 'stone', roof: 'thatch' }, { wall: 'stone', roof: 'slate', round: true }, { wall: 'lime', roof: 'slate', round: true }];
const SHED: Cloth[] = [{ wall: 'board', roof: 'old' }, { wall: 'stone', roof: 'thatch' }, { wall: 'stone', roof: 'slate', round: true }, { wall: 'lime', roof: 'slate', round: true }];
const wallOf = (e: number): WallKind => (['board', 'stone', 'stone', 'lime'] as const)[e];
const CLOTHS = ['#7d4a3c', '#4c6474', '#8a7a4c', '#5f6b4a', '#a59a80', '#74505c'];

/** No two sheds were built in one year or by one man: the straw, the stone and the end of the roof all differ. */
const STRAW = ['#a78a54', '#8c7853', '#b39860', '#786c51', '#987d49', '#8a7e58'];
const SLATE = ['#6a7376', '#687270', '#6e7280', '#73746c', '#606c72', '#6d777a'];
const STONE = ['#89847a', '#8e8578', '#83817e', '#8f8a7e', '#867e72'];
function garb(c: Cloth, v: number, i: number): Partial<HouseShape> {
  const k = v * 5 + i * 7;
  const straw = c.roof === 'thatch' || c.roof === 'old';
  return { ...c, roofTint: straw ? STRAW[k % 6] : c.roof === 'slate' ? SLATE[k % 6] : undefined, tint: c.wall === 'stone' ? STONE[k % 5] : undefined, hip: straw && k % 3 === 0 ? [0.42, 0.42] : straw && k % 3 === 1 ? [0.5, 0] : undefined, crook: ((k % 5) - 2) * 0.28, look: { brace: (k % 4) as 0 | 1 | 2 | 3, leaf: (['ajar', 'shut', 'half'] as const)[k % 3], worn: (k % 4) * 0.25, shut: (k % 3) * 0.2 } };
}
const home = (e: number, v: number) => garb(HOME[e], v, 1);
const shed = (e: number, v: number) => garb(SHED[e], v, 2);

type Plan = (p: Pen, e: number, v: number) => void;

export const PLANS: Record<Kind, Plan> = {
  cottage,

  hall,

  woodcutter(p, e, v) {
    p.yard(2, 4, 29, 20, '98,80,54');
    p.house(-9, -5, { l: 28 + e, d: 18, h: 14 + e * 1.4, r: 12, a: 0.28 + (v % 3) * 0.05, ...shed(e, v), roof: e ? shed(e, v).roof : 'turf', chim: e ? [[0.3, 6]] : [], win: [0.7] }, 'work', 0.7);
    p.logs(21, 9, 6, 22, 2.7, 0.35);
    if (e > 0) p.logs(21, -13, 5, 20, 2.2, 0.32);
    // Trees brought down and not yet cut up.
    p.st.rod([-30, 22, 3], [4, 26, 2.4], 2.8, LOG, 1, '#c2a67a');
    p.block(12, 23);
    p.st.rod([-24, -2, 0], [-16, -10, 21], 0.8, '#7a6448', 9); p.st.rod([-22, 0, 0], [-15, -9, 22], 0.7, '#8a7356', 9);
    if (e > 1) p.boards(-24, 14, 3, 14, 0.2, 6);
    // Cut to length on the horse, split at the block, bundled for the bakehouse.
    sawhorse(p, -13, 14);
    faggots(p, 29, -2 + e, 3);
    if (v % 2) billets(p, -23, 7, 10, 6, 0.3); else tools(p, -26, 9, 2);
    hooks(p, (u, z) => [-16 + u, 5 + u * 0.3 - z * 0.88], [0, 17], 12, 16);
    p.work(17, 27, 'chop');
    p.tuft(-30, 8); p.tuft(28, 21);
  },

  coppice(p, e, v) {
    p.yard(0, 2, 34, 24, '96,86,54', 0.5);
    // Stools cut to the ground and springing again, some older than others.
    const spots: P2[] = [[-26, -14], [-6, -20], [15, -16], [29, -7], [-29, 5], [20, 8], [-24, 23], [31, 20]];
    spots.forEach(([x, y], i) => {
      if (e > 0 && i === 2) return;
      springing(p, x + p.of(-3, 3), y + p.of(-2, 2), [7, 13, 21][(i + v) % 3]);
    });
    if (e > 0) p.house(13, -14, { l: 22, d: 14, h: 11 + e, r: 9, a: 0.2, ...shed(e, v), win: [], chim: e > 1 ? [[0.3, 5]] : [] }, 'work', 0.6);
    // Seedlings in rows behind a hurdle, against the deer.
    for (let j = 0; j < 3; j++) for (let i = 0; i < 6; i++) sapling(p, -12 + i * 5.4 + p.of(-0.6, 0.6), 21 + j * 5.4, 2.4 + p.r() * 2);
    p.hurdle([[-16, 36], [-17, 16], [20, 15]], 6);
    p.logs(6, 7, 6, 15, 1, 0.2, '#8c7758');
    hurdles(p, -9, 9, 2 + (v % 2)); faggots(p, 26, 3, 4);
    p.block(-3, 14, false); stool(p, 4, 15, 'none');
    if (e > 1) skeps(p, -30, -22, 2);
    p.work(22, 28, 'dig');
  },

  sawpit(p, e, v) {
    p.yard(-2, 5, 34, 23, '132,108,72', 0.8);
    // Sawdust, deep and pale under the saw.
    p.yard(-6, 20, 22, 7, '178,150,104', 0.75);
    p.pit([[-25, 10], [14, 9], [15, 18], [-24, 19]], 9, '#6d5338', '#a88a5c');
    p.shelter(-4, -5, { l: 43, d: 21, r: 11, a: -0.03, base: 17 + e, roof: (['shingle', 'thatch', 'slate', 'slate'] as const)[e] });
    if (e > 2) p.house(23, -14, { l: 20, d: 17, h: 17, r: 10, a: 1.4, ...shed(3, v), gdoor: 0.3, gwin: [] });
    // The log lies over the pit on bearers, half ripped.
    for (const x of [-20, 9]) p.st.rod([x, 8, 1.2], [x + 0.6, 21, 1.2], 1.2, '#6d5842', -4);
    p.st.rod([-27, 14, 5], [17, 13, 5], 3, LOG, 6, '#c2a67a');
    p.st.at(24, () => { p.st.line([-27, 7.6], [-2, 7], '#c9ac7c', 1.6); p.st.line([-2, 7.4], [15, 7], 'rgba(40,24,12,.6)', 0.6); });
    p.logs(27, 14, 6 + e, 19, 2.6, 0.5);
    p.boards(-24, 28, 3 + e, 24, 0.06, 7);
    if (e > 0) p.boards(3, 30, 3 + e, 22, -0.05, 7);
    pitsaw(p, -3, 26);
    p.heap(30, 26, 7, 3.6, '#c6a873', { size: 0.8, tints: ['#c6a873', '#b39560', '#d6bb88'] });
    p.st.at(31, () => { for (let i = 0; i < 9; i++) { const [x, y] = [22 + i * 1.5, 30 + (i % 3)]; p.st.line([x, y], [x + 5, y - 1.4 + (i % 2)], i % 2 ? '#a68a63' : '#7a6046', 1.1); } });
    tools(p, 16, 5, 2); coil(p, -30, 6);
    if (e > 1) sawhorse(p, -33, -8);
    p.work(-4, 12, 'saw'); p.work(14, 26, 'carry');
  },

  quarry(p, e, v) {
    dig(p, '#8f8a7e', '#6f6a5e', v);
    // Broken stone, and the squared blocks waiting.
    for (let i = 0; i < 9; i++) p.rock(p.of(-18, 18), p.of(6, 15), p.of(1.6, 3.8), '#959083');
    p.blocks(-16, 25, 5 + e * 2, '#a19a8a', 4);
    p.crane(22, 4, 33, 17);
    if (e > 0) p.house(-31, 16, { l: 17, d: 13, h: 10 + e, r: 8, a: 0.3, ...shed(e, v), win: [] });
    p.barrow(18, 25, e > 1 ? '#8f897c' : undefined);
    p.ladder([-14, 14, 0], [-17, -6, 11], 3.6, 1);
    picks(p, 0, 20); wedges(p, [-7, -2], [5, -3]);
    p.heap(33, 17, 8, 5, '#8a857a', { size: 1.5, tints: ['#8a857a', '#9d978a', '#6f6a60', '#8d8069'] });
    if (e < 2) sled(p, -3, 32, '#918c7f'); else { p.cart(-4, 34, '#918c7f'); peel(p, -36, 24, 1, 'rake'); }
    p.pool([[-22, 9], [-15, 7.6], [-9, 9.6], [-14, 12.4], [-21, 12]], '#4a5a5e');
    p.work(-6, 13, 'pick'); p.work(8, 24, 'hammer');
  },

  slate(p, e, v) {
    dig(p, '#66727a', '#535b60', v + 3, true);
    p.heap(27, 11, 12, 8, '#5f6a70', { size: 1.7, tints: ['#5d686e', '#727d83', '#505a60'] });
    // Split slates stood on edge in rows, as they are to this day.
    for (let r = 0; r < 2 + (e > 1 ? 1 : 0); r++) slates(p, -25 + r * 4, 22 + r * 7, 28 + e * 2);
    p.shelter(16, 26, { l: 17, d: 12, r: 7, a: 0.12, base: 11 + e, roof: e ? 'slate' : 'turf' });
    if (e > 1) p.house(-31, 9, { l: 17, d: 13, h: 12, r: 8, a: 1.3, ...shed(e, v), gdoor: 0.3, gwin: [] });
    p.ladder([-17, 14, 0], [-20, -5, 11], 3.6, 1);
    stool(p, 8, 30, 'none'); picks(p, -2, 17); sled(p, 30, 32, '#66727a');
    p.st.at(33, () => { for (let i = 0; i < 9; i++) p.st.poly([[8 + i * 0.5, 34 - i * 0.7], [12.4 + i * 0.5, 34.2 - i * 0.7], [12.6 + i * 0.5, 35.2 - i * 0.7], [8 + i * 0.5, 35 - i * 0.7]], lit(i % 2 ? '#5d6a70' : '#7b868b', 1)); });
    p.work(-8, 12, 'pick'); p.work(3, 31, 'hammer');
  },

  ironpit(p, e, v) {
    p.yard(0, 4, 34, 24, '122,70,46', 0.75);
    // The first diggings, fallen in, and red water in them.
    p.pit([[-34, -7], [-31, -11], [-25, -12.6], [-19, -13.4], [-13, -11], [-10, -7.4], [-12, -3], [-17, -0.6], [-23, -0.4], [-30, -2]], 6, '#7d4b34', '#6b3325', true);
    p.pit([[-10, 6], [-6, 3.4], [2, 2.4], [9, 3.2], [13, 7], [12, 13], [6, 16], [-2, 16.4], [-8, 14]], 13, '#734631', '#150d0b');
    // A windlass over the shaft, under its own little roof.
    for (const x of [-8, 11]) { p.st.rod([x, 16, 0], [x + 1, 10, 14], 1.1, '#6f583f', 1); p.st.rod([x + 2, 4, 0], [x + 1, 10, 14], 1.1, '#6f583f', 6); }
    p.st.rod([-11, 10, 13], [15, 10, 13], 1.8, '#8a7050', 8);
    p.st.at(20, () => { p.st.line([2, -1.4], [2.4, 10], '#b7a684', 0.8); for (const t of [0, 1, 2, 3]) p.st.line([0.4 + t, -4], [1 + t, 0.6], 'rgba(196,180,140,.8)', 0.7); });
    if (e > 0) p.house(2, 10, { l: 26, d: 16, h: 1, r: 8, base: 17, a: 0.04, wall: 'board', roof: e > 1 ? 'slate' : 'shingle', door: null, win: [], sort: 9 });
    p.heap(26, 12, 13, 11, '#7e4434', { size: 1.7, tints: ['#8a4a38', '#6d3a2c', '#9a5a44', '#5a3a30'] });
    p.heap(-23, 17, 12, 7, '#75604c', { size: 1.8, tints: ['#7d6652', '#67503e', '#8b6a55'] });
    if (e > 1) p.house(23, -11, { l: 22, d: 15, h: 13, r: 9, a: 0.15, ...shed(e, v), chim: [[0.3, 6]] }, 'work', 0.6);
    p.barrow(12, 25, '#8a4a38');
    p.st.rod([-4, 27, 0.8], [14, 22, 0.8], 1.6, PLANK, -6);
    p.ladder([-3, 15.4, -5], [-5, 4, 6], 3.4, 1);
    picks(p, -9, 26); p.basket(29, 23, '#8a4a38', 1); p.basket(23, 26, '#7e4434', 0.9);
    // Ore is washed in a trough before anyone carries it down.
    p.trough(-26, 28, 15, -0.12, 'board', '#7a4636'); coil(p, 16, 17);
    p.work(-12, 14, 'pick'); p.work(20, 24, 'dig');
  },

  farm(p, e, v) {
    p.yard(0, 6, 44, 31);
    p.house(-11, -10, { l: 47, d: 23, h: 18 + e * 2, a: -0.12, ...home(e, v), win: [0.14, 0.28, 0.74], door: 0.48, chim: e > 2 ? [[-0.38, 8], [0.38, 8]] : [[-0.3, 5 + e]] }, 'home');
    // The barn: great doors in the gable, and slits to let the straw breathe.
    p.house(27, 6, { l: 36 + e * 2, d: 23, h: 20 + e * 1.5, r: 15, a: 1.42, ...shed(e, v), round: false, gdoor: 0.36, gwin: [], win: [] });
    p.rick(-28, 23, 8.6); p.rick(-11, 28, 7.2);
    if (e > 0) p.rick(-38, 10, 6.6);
    if (e < 2) p.hurdle([[-43, 14], [-43, 37], [-14, 40], [8, 39]]); else p.wall([[-46, 12], [-46, 37], [-14, 41], [8, 40]], 5.4);
    p.cart(9, 27, '#a98f58');
    if (e > 1) p.house(2, 14, { l: 14, d: 11, h: 9, r: 6, a: 0.05, wall: wallOf(e), roof: 'slate', win: [] });
    else p.trough(4, 13, 13, 0.1);
    p.sack(40, 28); p.sack(34, 31);
    hooks(p, (u, z) => [-30 + u, 3.6 - u * 0.12 - z * 0.88], [2, 36], 15, 12);
    if (v % 3 === 0) plough(p, -24, 35); else if (v % 3 === 1) threshing(p, -20, 35); else { coop(p, -34, 30); p.basket(-24, 35, '#c9bb8c', 0.7); }
    tools(p, 37, 22, 3); pails(p, -6, 8); peel(p, 15, 22, -2, 'rake');
    if (v % 2) cat(p, -36, 22); else kennel(p, 44, 12);
    midden(p, 44, -8, 5.6);
    p.work(-19, 34, 'rake'); p.work(18, 36, 'carry');
  },

  mill(p, e, v) {
    const a = -0.52;
    p.yard(4, 8, 36, 22);
    const [mx, my] = [6, 0];
    const L = 40 + e * 1.4;
    // The leat comes along the slope on trestles, and the tail-race runs away below.
    const R = Stage.frame(mx, my, a);
    const w = R(-L / 2 - 5.4, 1, 0);
    p.pool([[w[0] - 9, w[1] + 3], [w[0] + 1, w[1] + 1], [w[0] + 7, w[1] + 10], [w[0] + 5, w[1] + 24], [w[0] - 5, w[1] + 26], [w[0] - 9, w[1] + 13]], '#3d565c');
    p.house(mx, my, { l: L, d: 25, h: 28 + e * 1.6, r: 16, a, wall: e > 2 ? 'lime' : 'stone', roof: (['thatch', 'shingle', 'slate', 'slate'] as const)[e], door: 0.62, win: [0.22, 0.42, 0.84], gwin: [], round: true, chim: e > 1 ? [[0.36, 7]] : [] }, 'work', 0.7);
    const r = 16.5;
    const top = 33;
    for (const v of [-9, -17]) for (const k of [-2.6, 2.6]) { const q = R(-L / 2 - 6 + k, v, 0); const h = R(-L / 2 - 6 + k * 0.4, v, top + 1); p.st.rod(q, h, 1, '#66523d', -2); }
    // It leaves the race at a stone pier, where the sluice is.
    const pier = R(-L / 2 - 6, -28, 0);
    p.st.block(pier[0], pier[1], 9, 9, top - 1, { a, wall: 'stone', sort: -3 });
    p.st.block(pier[0], pier[1], 7.6, 8.6, 5, { a, wall: 'board', base: top - 1, sort: -2, top: '#4c6a72' });
    const from = R(-L / 2 - 6, -25, top + 3.4);
    const to = R(-L / 2 - 6, -3, top + 1.4);
    p.st.at(from[1] + 14, () => { const [f, t] = [up(from), up(to)]; p.st.pole(f, t, 2.8, '#7b6348'); p.st.line([f[0] - 0.4, f[1] - 1], [t[0] - 0.4, t[1] - 1], '#5e8088', 2.6); p.st.line([f[0] - 1, f[1] - 1.2], [t[0] - 1, t[1] - 1.2], 'rgba(214,232,234,.45)', 0.7); });
    p.live.push({ t: 'wheel', x: w[0], y: w[1], z: 17, r, w: 6.4, a: a - 0.14, feed: top });
    if (e > 1) p.house(27, 13, { l: 17, d: 14, h: 12, r: 8, a: a + 0.05, ...shed(e, v), round: false, win: [], door: 0.4 });
    p.drum(21, 27, 7, 2.6, '#8d887b', '#9a9487', { hollow: undefined });
    p.st.at(33, () => { for (let i = 0; i < 8; i++) { const t = i * 0.785; p.st.line([21, 24.7], [21 + Math.cos(t) * 5.8, 24.7 + Math.sin(t) * 4], 'rgba(40,36,30,.4)', 0.6); } p.st.disc(21, 24.7, 1.2, '#2a251f'); });
    p.sack(33, 25, '#c2b592'); p.sack(38, 22, '#b8a57c'); p.sack(35, 29, '#c2b592');
    // Flour gets into everything: on the sill, on the step, down the wall.
    p.st.patch(17, 13, 6, 3, '214,204,176', 0.3);
    p.st.at(34, () => { p.st.g.strokeStyle = '#5e594e'; p.st.g.lineWidth = 2.4; p.st.g.beginPath(); p.st.g.ellipse(12, 24, 5.2, 5, 0.1, 0, 7); p.st.g.stroke(); p.st.g.fillStyle = '#a49d8d'; p.st.g.beginPath(); p.st.g.ellipse(12, 24, 5.4, 5.1, 0.1, 0, 7); p.st.g.fill(); for (let i = 0; i < 12; i++) p.st.line([12 + Math.cos(i * 0.52) * 1.6, 24 + Math.sin(i * 0.52) * 1.5], [12 + Math.cos(i * 0.52 + 0.3) * 4.8, 24 + Math.sin(i * 0.52 + 0.3) * 4.6], 'rgba(60,54,44,.4)', 0.45); p.st.disc(12, 24, 1.3, '#241f1a'); });
    p.sack(39, 27, '#c2b592', 0.9); p.st.at(28, () => { const [x, y] = [33.6, 25]; p.st.disc(x - 0.4, y - 8, 0.9, '#d9cfb0'); });
    cat(p, 25, 32); tools(p, 28, 12 + e, 2);
    if (e > 1) scales(p, 41, 14);
    p.work(30, 32, 'carry');
  },

  bakehouse(p, e, v) {
    p.yard(2, 7, 33, 22, '108,88,62');
    p.house(-9, -4, { l: 35 + e * 2, d: 22, h: 17 + e * 1.6, a: 0.18, ...home(e, v), win: [0.14, 0.74], chim: [[0.3, 9]] }, 'work', 1.1);
    // The oven: a dome of clay and stone, black at the mouth.
    oven(p, 23, 14);
    p.live.push({ t: 'fire', x: 21.6, y: 16, s: 0.62 });
    p.glow(21, 15, 13); p.smoke(26, -2, 0.6);
    if (e > 0) p.shelter(23, 12, { l: 26, d: 22, r: 9, a: 0.1, base: 17, roof: e > 1 ? 'slate' : 'shingle', sort: -14 });
    p.bench(-2, 23, 17, 6, 6, 0.08);
    p.st.at(29, () => { for (let i = 0; i < 5; i++) { const x = -8 + i * 3; p.st.g.fillStyle = 'rgba(30,18,8,.4)'; p.st.g.beginPath(); p.st.g.ellipse(x + 0.6, 17.3, 1.9, 1.2, 0, 0, 7); p.st.g.fill(); p.st.g.fillStyle = ['#a8713c', '#b9854c', '#99642f'][i % 3]; p.st.g.beginPath(); p.st.g.ellipse(x, 16.4, 1.8, 1.3, 0, 0, 7); p.st.g.fill(); p.st.line([x - 0.8, 16], [x + 0.4, 15.7], 'rgba(240,210,150,.6)', 0.6); } });
    p.turves(-26, 17, 14, 4, 0.1);
    p.sack(-29, 26, '#c2b592');
    if (e > 1) { p.sack(-21, 27, '#c2b592'); p.barrel(12, 29, 0.8); }
    peel(p, 12, 22, 3); peel(p, 34, 20, -2, 'rake');
    faggots(p, 33, 24, 4); billets(p, -26, 8, 10, 6.4, 0.18);
    p.trough(-17, 30, 14, 0.06, 'board', '#d3c7a6'); cat(p, 9, 13);
    hooks(p, (u, z) => [-22 + u, 6 + u * 0.18 - z * 0.88], [4, 18], 14, 16);
    p.work(3, 28, 'knead'); p.work(15, 24, 'carry');
  },

  peat(p, e, v) {
    const st = p.st;
    // Black ground, and the moss it was cut from.
    p.yard(-2, 0, 38, 25, '52,42,30', 0.8);
    const T = (x: number, y: number, l: number, d: number, wet: boolean) => {
      const j = () => p.of(-1.6, 1.6);
      const n = 7;
      const far: P2[] = Array.from({ length: n + 1 }, (_, i) => [x + (l * i) / n + j() * 0.6, y - (l * i) / n * 0.12 + j()]);
      const near: P2[] = Array.from({ length: n + 1 }, (_, i) => [x + 3 + (l * (n - i)) / n + j() * 0.6, y + d - (l * (n - i)) / n * 0.12 + j()]);
      p.pit([...far, ...near], 6.5, '#4c3726', wet ? '#232a2b' : '#2a1f17', true);
      // The slane leaves a step for every spit it takes.
      st.g.save(); st.poly([...far, ...near]); st.g.clip();
      for (let i = 0; i < l / 3.6; i++) { const X = x + i * 3.6 + p.of(-0.3, 0.3); const Y = y - (X - x) * 0.12; st.line([X, Y + 1.4], [X + 0.3, Y + 5.6], 'rgba(12,8,5,.5)', 0.5); if (p.r() < 0.4) st.line([X + 0.8, Y + 2], [X + 1, Y + 4.4], 'rgba(150,112,76,.35)', 0.9); }
      const cut = l * p.of(0.3, 0.6);
      st.poly([[x + cut, y + d - 4.6 - cut * 0.12], [x + l + 4, y + d - 4.6 - l * 0.12], [x + l + 4, y + d + 4], [x + cut + 1, y + d + 3]], '#3a2a1d');
      st.line([x + cut, y + d - 4.8 - cut * 0.12], [x + l + 2, y + d - 4.8 - l * 0.12], 'rgba(136,104,72,.55)', 0.8);
      if (wet) { st.line([x + 5, y + d - 3], [x + cut * 0.8, y + d - 3.4], 'rgba(170,194,198,.4)', 0.7); st.line([x + 7, y + d - 1.6], [x + cut * 0.6, y + d - 1.8], 'rgba(170,194,198,.25)', 0.6); }
      st.g.restore();
      for (let i = 0; i < l / 4; i++) p.tuft(x + p.of(0, l), y - 1 - p.of(0, 2), 0.7);
    };
    T(-37, -15, 44, 11, true); T(-33, 1, 40, 10, v % 2 === 0);
    if (e > 1) T(-34, 15, 28, 8, true);
    // Turves footed up in fours to dry, then built into a stack.
    for (let i = 0; i < 11; i++) foot(p, 8 + (i % 4) * 7.6 + p.of(-1, 1), -14 + Math.floor(i / 4) * 7 + p.of(-0.8, 0.8));
    p.turves(20, 20, 26, 4 + Math.min(2, e), -0.06);
    if (e > 0) p.house(-19, 24, { l: 18, d: 13, h: 9 + e, r: 8, a: 0.2, ...shed(e, v), roof: e === 1 ? 'turf' : shed(e, v).roof, win: [] });
    st.rod([-6, 16, 0.6], [22, 9, 0.6], 1.7, '#7d684e', -4);
    p.barrow(1, 24, '#4b392a');
    // The slane: a spade with a wing, so that each cut is a brick.
    p.st.at(23, () => { for (const [x, y] of [[-3, 21], [4, 14]] as P2[]) { p.st.line([x + 0.4, y + 0.3], [x + 2.4, y - 12], '#3e2f20', 1.2); p.st.line([x, y], [x + 2, y - 12.2], '#a58a66', 0.6); p.st.poly([[x - 1.2, y - 3], [x + 1.4, y - 3], [x + 1, y + 1], [x - 0.8, y + 1]], '#858c8f'); p.st.line([x + 1.4, y - 2.8], [x + 2.6, y - 1.6], '#9aa1a4', 0.6); } });
    sled(p, 33, 30, '#4b392a'); stool(p, -30, 30, 'bowl');
    p.work(-8, 14, 'dig'); p.work(28, 9, 'carry');
    p.tuft(-38, 6); p.tuft(38, 4); p.tuft(-3, 31);
  },

  fishery(p, e, v) {
    const st = p.st;
    // Which way the water is, and how far to it. Without any, a pool with reeds about it, dug out of the bank.
    const a = v ? (Math.floor((v - 1) / 5) / 16) * Math.PI * 2 : -0.05;
    const far = v ? 14 + ((v - 1) % 5) * 12 : 6;
    const [dx, dy] = [Math.cos(a), Math.sin(a)];
    // The hut and everything about it keep off the water.
    const back = (x: number, y: number, clear = 9): P2 => { const o = v ? Math.max(0, x * dx + y * dy - far + clear) : 0; return [x - dx * o, y - dy * o]; };
    const [hx, hy] = back(-15, -10, 19);
    p.yard(hx + 3, hy + 8, 25, 17);
    if (!v) {
      p.pool([[9, 4], [20, -3], [35, 1], [41, 14], [36, 32], [22, 38], [10, 29], [5, 15]], '#3f4f4c');
      p.live.push({ t: 'ripple', x: 24, y: 19, rx: 12, ry: 12 });
      // Rushes and wet earth break its edge all round.
      for (let i = 0; i < 30; i++) { const t = (i / 30) * 6.28 + p.of(-0.1, 0.1); const [x, y] = [23 + Math.cos(t) * 18 * p.of(0.88, 1.1), 17 + Math.sin(t) * 19 * p.of(0.88, 1.08)]; if (x < 12 && y > 8 && y < 24) continue; st.patch(x, y, 5, 2.6, p.snow ? '150,156,158' : '58,50,34', 0.55); if (p.r() < 0.72) p.tuft(x, y + 1, p.of(0.8, 1.35)); }
    }
    p.house(hx, hy, { l: 28 + e * 2, d: 18, h: 14 + e * 1.6, r: 11, a: -0.2, ...shed(e, v), chim: e ? [[-0.3, 6]] : [], win: [0.74] }, 'work', 0.7);
    // The jetty runs straight out from the bank, green with weed below.
    const [ox, oy] = v ? [dx * (far - 9), dy * (far - 9)] : [4, 18];
    const on = (n: number, k: number): P2 => [ox + dx * n - dy * k, oy + dy * n + dx * k];
    const long = v ? 32 : 23;
    for (const n of [v ? 13 : 5, long - 2]) for (const k of [-5, 5]) { const [x, y] = on(n, k); st.rod([x, y, -4], [x, y, 8], 1.3, '#5c4a37', 0.5); }
    for (let n = 0; n < long; n += 2.6) {
      const w = 5.6 + p.of(-0.4, 0.5);
      const c = lit(['#8b7355', '#7a654b', '#978064'][Math.round(n / 2.6) % 3], p.of(0.92, 1.08));
      const q = [on(n, -w), on(n, w), on(n + 2.35, w), on(n + 2.35, -w)].map(([x, y]) => up([x, y, 4]));
      st.at(Math.min(on(n, -w)[1], on(n, w)[1]) - 3, () => { st.poly(q.map(([x, y]): P2 => [x + 0.4, y + 1.5]), 'rgba(24,18,12,.75)'); st.poly(q, p.snow ? mix(c, SNOW, 0.6) : c); });
    }
    st.cast([[...on(0, -5), 3], [...on(0, 5), 3], [...on(long, 5), 3], [...on(long, -5), 3]]);
    const [bx, by] = v ? on(long - 7, dy < -0.3 || dx < 0 ? -13 : 13) : [27, 30];
    p.live.push({ t: 'boat', x: bx, y: by, l: 24, a: v ? a : 1.25, seed: 1 });
    // Nets hung to dry, and fish split on a rack.
    const [nx, ny] = back(-31, 17, 13);
    net(p, nx, ny, 20);
    const [rx, ry] = back(-2, 28, 13);
    st.rod([rx - 6, ry - 1, 0], [rx - 6, ry - 1, 12], 0.9, '#6f5a42'); st.rod([rx + 7, ry + 1, 0], [rx + 7, ry + 1, 12], 0.9, '#6f5a42'); st.rod([rx - 8, ry - 1, 11.6], [rx + 9, ry + 1, 11.6], 0.7, '#8d7556', 1);
    st.at(ry + 3, () => { for (let i = 0; i < 7; i++) { const x = rx - 5 + i * 1.8; const y = ry - 10.8 + i * 0.2; st.poly([[x, y], [x + 1.1, y + 2.4], [x + 0.6, y + 5], [x + 1.2, y + 6.4], [x - 0.6, y + 6.4], [x - 0.2, y + 5], [x - 0.8, y + 2.4]], i % 3 ? '#a9b1ae' : '#8a9594'); st.line([x - 0.3, y + 1], [x - 0.3, y + 4.4], 'rgba(255,255,250,.4)', 0.4); } });
    const [qx, qy] = back(-17, 24, 8);
    p.basket(qx, qy, '#8d9896'); p.basket(qx - 6, qy + 3, '#7d7355');
    if (e > 1) { const [x, y] = back(-32, 2, 10); p.barrel(x, y); p.barrel(x - 2, y + 5, 0.9); }
    const [wx, wy] = on(long * 0.6, 0);
    const [tx, ty] = back(9, -9, 14); traps(p, tx, ty);
    const [ax, ay] = back(-30, -2, 12); peel(p, ax, ay, 3, 'oar'); peel(p, ax + 3, ay + 0.6, 2.4, 'oar');
    const [cx, cy] = back(-8, 14, 9); coil(p, cx, cy); const [sx, sy] = back(-23, 9, 12); stool(p, sx, sy, 'net');
    const [gx, gy] = on(long - 1.6, 5); gull(p, gx, gy, 8.2, dx < 0 ? -1 : 1);
    if (v % 2) cat(p, hx + 8, hy + 14);
    p.work(wx, wy - 3.5, 'fish'); p.work(hx + 1, hy + 26, 'carry');
  },

  pele(p, e, v) { PLANS.store(p, e, v); },
  watch(p, e, v) { PLANS.woodcutter(p, e, v); },
  butts(p, e, v) { PLANS.woodcutter(p, e, v); },
  store(p, e, v) {
    p.yard(0, 6, 40, 27);
    p.house(-3, -6, { l: 53 + e * 1.5, d: 30, h: 25 + e * 1.5, r: 19, a: -0.05, wall: wallOf(e), roof: (['shingle', 'thatch', 'slate', 'slate'] as const)[e], door: null, win: e ? [0.14, 0.8] : [] });
    // Great doors, one leaf open, and a hoist above them.
    p.st.at(12, () => {
      const [x, y] = [-3, 9.8];
      const st = p.st;
      st.poly([[x - 8.6, y], [x - 8.6, y - 17], [x + 8.6, y - 17.8], [x + 8.6, y - 0.8]], e ? '#8f887a' : '#4a3827');
      st.poly([[x - 7.4, y], [x - 7.4, y - 15.8], [x + 7.4, y - 16.6], [x + 7.4, y - 0.8]], '#120d0a');
      for (let i = 0; i < 3; i++) { st.poly([[x - 7.4 + i * 2.4, y], [x - 7.4 + i * 2.4, y - 15.8], [x - 5.2 + i * 2.4, y - 15.9], [x - 5.2 + i * 2.4, y - 0.1]], lit('#6c543c', 0.8 + i * 0.07)); }
      st.poly([[x + 7.4, y - 0.8], [x + 7.4, y - 16.6], [x + 13, y - 14], [x + 13, y + 2.4]], lit('#6c543c', 0.62));
      st.line([x + 7.6, y - 12.4], [x + 13, y - 9.8], 'rgba(20,14,10,.6)', 0.8);
      const gr = st.g.createLinearGradient(x, y - 2, x, y + 5); gr.addColorStop(0, 'rgba(12,9,7,.4)'); gr.addColorStop(1, 'rgba(12,9,7,0)'); st.poly([[x - 7, y], [x + 7, y - 0.6], [x + 9, y + 5], [x - 6, y + 5]], gr);
    });
    p.st.rod([-3, 9, 31], [-3, 17, 31], 1.1, '#6f583f', 6);
    p.st.at(24, () => { p.st.line([-3, 17 - 27.4], [-3, 4], '#b3a481', 0.7); });
    p.barrel(-29, 21); p.barrel(-21, 23); p.barrel(-26, 27, 0.9);
    p.st.block(24, 19, 9, 8, 7.4, { a: 0.1, wall: 'board' }); p.st.block(25, 19, 7, 6.4, 5.6, { a: -0.12, wall: 'board', base: 7.4, sort: 1 });
    p.sack(33, 24); p.sack(38, 21); p.sack(35, 29);
    if (e > 0) { p.logs(-37, 4, 5, 16, 1.9, 1); p.boards(9, 31, 3, 18, 0.05, 6); }
    if (e > 1) p.house(30, -8, { l: 20, d: 18, h: 15, r: 10, a: 1.5, wall: wallOf(e), roof: 'slate', gdoor: 0.32, gwin: [] });
    if (e > 2) p.st.house(-3, -6, { l: 7, d: 7, h: 4, r: 6, base: 44, wall: 'board', roof: 'slate', door: null, win: [], sort: 8 });
    scales(p, -10, 26); chest(p, 17, 26); 
    if (v % 2) sled(p, -8, 33); else { fruit(p, 28, 31, '#b08a44'); cat(p, -14, 13); }
    tools(p, -26, 12, 2); coil(p, 4, 21);
    hooks(p, (u, z) => [-28 + u, 10.4 - u * 0.05 - z * 0.88], [3, 46], 19, 22);
    p.work(-10, 23, 'carry'); p.work(18, 28, 'none');
  },

  chapel(p, e, v) {
    const st = p.st;
    // God's acre, green inside its wall.
    st.patch(0, 5, 42, 33, p.snow ? '214,221,226' : '92,108,58', 0.75);
    const ring: P2[] = Array.from({ length: 22 }, (_, i) => { const t = 1.9 + i * 0.284; return [Math.cos(t) * (45 + p.of(-1, 1)), 5 + Math.sin(t) * (36 + p.of(-1, 1))]; });
    p.wall(ring, 6);
    p.yard(-8, 32, 7, 12, '118,100,72', 0.6);
    const tower = e > 0;
    const nx = tower ? 12 : 0;
    p.house(nx, -3, { l: [40, 43, 44, 46][e], d: 22, h: [20, 23, 25, 28][e], r: 16, a: 0.04, wall: e > 2 ? 'ashlar' : 'stone', roof: 'slate', door: e > 1 ? null : 0.1, win: [0.34, 0.56, 0.78], gwin: [0.4], arch: true });
    if (!tower) { // a bellcote on the west gable
      st.block(-17, -4, 4, 9, 9, { a: 0.04, wall: 'ashlar', base: 33, sort: 14 });
      st.at(18, () => { const [x, y] = up([-17, 1, 34]); st.g.fillStyle = '#17181a'; st.g.fillRect(x - 1.2, y - 5.6, 2.6, 5); st.disc(x, y - 2.6, 1.3, '#9a7a40'); });
      p.pyramid(-17, -4, 8, 5, 0.04, 42, 16);
      cross(p, -17, -4, 47, 26);
    } else {
      const H = [0, 48, 54, 64][e];
      p.tower(-21, -3, 23, H, 0.04, { teeth: true, bell: true, spire: 'slate', sort: 4, turret: e > 2 });
      cross(p, -21, -3, H + 20, 40);
    }
    if (e > 1) { p.house(10, 13, { l: 14, d: 12, h: 12, r: 8, a: 1.571, wall: 'stone', roof: 'slate', gdoor: 0.24, gwin: [], win: [] }); }
    if (e > 1) p.house(38, -4, { l: 15, d: 17, h: 19, r: 12, a: 0.04, wall: e > 2 ? 'ashlar' : 'stone', roof: 'slate', door: null, win: [0.3], arch: true });
    if (e > 2) p.house(25, 11, { l: 20, d: 11, h: 13, r: 7, a: 0.04, wall: 'ashlar', roof: 'slate', door: null, win: [0.1, 0.4, 0.7], arch: true });
    for (const [i, j] of [[-26, 24], [-17, 31], [3, 29], [15, 32], [27, 27], [34, 19]]) grave(p, i + p.of(-2, 2), j + p.of(-1, 1));
    p.bush(-36, 12, 5.4, '#3d5236'); p.bush(-35, 7, 4.6, '#435a3a');
    lych(p, -8, 39);
    if (tower) { settle(p, 26, 13.4, 9, 0.04); sundial(p, -4, 8.4, 17, 18); } else sundial(p, -9, 8.2, 14, 18);
    // The priest's own row of beans, and somebody's flowers.
    if (e < 2) p.plot(27, -19, 11, 10);
    herbs(p, 35, 8, 4);
    p.st.at(33, () => { for (const [x, y] of [[-15, 33], [17, 35]] as P2[]) for (let i = 0; i < 6; i++) p.st.disc(x + p.st.rand() * 3 - 1.5, y + p.st.rand() * 1.4, 0.5, p.snow ? '#6e5f4b' : ['#c9b9c0', '#c79a4e', '#d9d5c6'][i % 3]); });
    p.work(-25, 20, 'none');
    p.anchors.door = e > 1 ? [10, 20] : [tower ? -5 : -16, 11];
    p.anchors.green = [15, 25]; // clear of the roof of the lych gate
  },

  meadow(p, e, v) {
    p.yard(4, 5, 34, 23, p.season === 1 ? '150,148,84' : '122,122,68', 0.55);
    // The mown swathes.
    if (!p.snow) for (let j = 0; j < 6; j++) for (let i = 0; i < 90; i++) { const u = p.r(); const x = -12 + u * 50; const y = -19 + j * 9 - u * 4 + Math.sin(u * 7 + j) * 1.2 + (p.r() - 0.5) * (p.r() < 0.7 ? 2.4 : 6); if (Math.hypot((x - 5) / 42, (y - 4) / 29) > 0.95) continue; p.st.line([x, y], [x + p.of(-2.4, 2.4), y + p.of(-0.9, 0.9)], p.r() < 0.55 ? 'rgba(196,184,120,.42)' : 'rgba(74,72,34,.34)', 0.6); }
    p.house(-19, -8, { l: 25 + e * 2, d: 17, h: 14 + e * 1.4, r: 12, a: 0.22 + (v % 2) * 0.1, ...shed(e, v), round: false, door: 0.3, win: [] });
    // The hay loft, full to the door.
    const at: P2[] = [[14, -13], [28, -2], [9, 8], [-14, 18], [26, 17], [6, 27]];
    const n = p.season === 0 ? 3 : p.season === 1 ? 5 : 6;
    at.slice(0, n).forEach(([x, y]) => p.rick(x, y, p.of(5.2, 7), p.season === 0 || p.snow ? '#9b8557' : '#a99a5a'));
    if (e > 0) p.cart(-24, 29, '#a99a5a');
    p.st.rod([-7, 5, 0], [-9, 1, 17], 0.6, '#8b7455', 9); p.st.at(15, () => { const q = up([-9, 1, 17]); p.st.line([q[0] - 3.4, q[1] + 0.8], [q[0] + 3.4, q[1] - 0.8], '#8b7455', 1); for (let i = -3; i < 4; i++) p.st.line([q[0] + i, q[1] - i * 0.2], [q[0] + i + 0.3, q[1] - 2 - i * 0.2], '#8b7455', 0.5); });
    // Scythes and rakes by the wall, a stone in its horn, and the poles for the cocks.
    tools(p, -26, 6, 3); peel(p, -14, 10, 2, 'rake'); p.barrel(-34, 6, 0.75, { hollow: '#33464b' });
    if (e < 1) sled(p, -25, 29, '#a99a5a'); settle(p, -28, 13, 8, 0.2);
    if (v % 3 === 1) coop(p, 37, 12);
    p.work(18, 6, 'rake'); p.work(-3, 23, 'rake');
  },

  sheepfold(p) {
    p.yard(0, 4, 34, 24, '104,96,62', 0.6);
    // One old round fold with a gate, and a pen built against it.
    const ring: P2[] = Array.from({ length: 21 }, (_, i) => { const t = 2 + i * 0.274; return [4 + Math.cos(t) * (28 + p.of(-1, 1)), 3 + Math.sin(t) * (21 + p.of(-0.8, 0.8))]; });
    p.wall(ring, 7);
    p.wall([[4, -18], [6, -6], [3, 4]], 6);
    p.house(-24, -14, { l: 20, d: 14, h: 11, r: 8, a: 0.24, wall: 'stone', roof: 'turf', win: [], chim: [[0.3, 4]] }, 'home', 0.5);
    p.rail([[-10, 24], [-1, 26]], 7);
    // Fleeces over the wall.
    p.st.at(30, () => { for (const [x, y] of [[22, 16], [28, 10]] as P2[]) for (let i = 0; i < 22; i++) p.st.disc(x - 3 + p.st.rand() * 7, y - 7 + p.st.rand() * 6, 1.3, lit('#c4bba4', 0.7 + p.st.rand() * 0.45)); });
    p.trough(17, 6, 12, 0.1, 'stone');
    [[-8, 8], [-1, 13], [-13, 1], [8, 13], [15, -5], [22, 0], [-6, -6], [-24, 27], [36, 22]].forEach(([x, y], i) => p.live.push({ t: 'beast', kind: 'sheep', x, y, dir: i % 2 ? 1 : -1, seed: i }));
    p.sack(-27, 5, '#c4bba4'); p.sack(-33, 3, '#c4bba4');
    hurdles(p, -31, 20, 3); peel(p, -13, -3, 1.6, 'rake', 1); stool(p, -16, 29, 'bowl');
    p.drum(-20, 7, 2, 3.2, '#3c3733', '#2a2624', { hollow: '#16130f' });
    p.work(6, 17, 'none');
    p.tuft(-34, 14); p.tuft(35, 4);
  },

  vaccary(p, e, v) {
    p.yard(2, 10, 40, 24, '86,68,44', 0.85);
    // One long low house: people at one end, cattle at the other.
    p.house(-5, -12, { l: 60, d: 21, h: 17 + e * 1.2, r: 12, a: -0.04, ...home(e, v), wall: e ? HOME[e].wall : 'wattle', win: [0.08, 0.2], door: 0.32, chim: [[-0.36, 5 + e]] }, 'home');
    p.st.at(3, () => { const st = p.st; for (const u of [6, 16]) { const y = -1.4 - u * 0.04; st.poly([[u, y], [u, y - 8.8], [u + 6, y - 9], [u + 6, y - 0.2]], '#120d0a'); st.poly([[u + 0.6, y], [u + 0.6, y - 4.6], [u + 5.6, y - 4.8], [u + 5.6, y - 0.2]], '#6b543c'); st.line([u + 0.8, y - 1], [u + 5.4, y - 4.2], 'rgba(20,12,8,.5)', 0.6); } });
    if (e > 1) p.house(31, 4, { l: 26, d: 17, h: 14, r: 10, a: 1.45, ...shed(e, v), round: false, gdoor: 0.36, gwin: [] });
    const yard: P2[] = [[-37, 6], [-37, 35], [-6, 38], [21, 37]];
    if (e < 1) p.rail([...yard, [e > 1 ? 21 : 34, 30], [34, 4]], 8); else p.wall(yard, 6);
    // The midden steams by the wall; hay in a rack.
    p.heap(-27, 26, 9, 6.4, '#5a4630', { size: 1.4, tints: ['#4b3a26', '#6b5538', '#8a7348'] });
    p.live.push({ t: 'steam', x: -27, y: 19, s: 0.7 });
    p.rick(27, 27, 6.6, '#a3935a');
    p.trough(-1, 9, 17, 0.02);
    [[-19, 15], [10, 19], [-5, 31]].forEach(([x, y], i) => p.live.push({ t: 'beast', kind: 'cow', x, y, dir: i % 2 ? 1 : -1, seed: i + 3 }));
    // Pails and the cheeses set out.
    for (const [x, y] of [[-35, 1], [-30, 3]]) p.drum(x, y, 2.4, 4, '#94795a', '#94795a', { hollow: '#d8d0b8', hoops: 2, waist: 1.1 });
    dairy(p, 4, 0.6); stool(p, -11, 5, 'none'); midden(p, -30, 31, 5);
    tools(p, -31, 0, 2); if (v % 2) cat(p, -8, 3);
    hooks(p, (u, z) => [-33 + u, 0 - u * 0.04 - z * 0.88], [2, 14], 12, 10);
    p.work(18, 28, 'rake'); p.work(-21, 8, 'carry');
  },

  malthouse(p, e, v) {
    p.yard(0, 7, 38, 24);
    p.house(-7, -7, { l: 46, d: 22, h: 15 + e * 1.6, r: 13, a: 0.05, ...home(e, v), round: false, win: [0.1, 0.26, 0.6, 0.78], door: 0.42 });
    // The kiln: a square tower of a roof with a cowl, reeking of warm malt.
    const kh = 20 + e * 1.5;
    p.st.block(26, -4, 23, 22, kh, { a: 0.05, wall: e > 2 ? 'lime' : 'stone', sort: 1 });
    p.parts.push({ x: 26, y: -4, o: { l: 23, d: 22, h: kh, r: 16, a: 0.05 } });
    p.pyramid(26, -4, 27, 21, 0.05, kh, 3, e > 1 ? 'slate' : e ? 'thatch' : 'shingle', 6);
    p.drum(26, -4, 3.4, 5, '#7a6248', '#5a4632', { base: kh + 20, waist: 0.6, sort: 22 });
    p.smoke(26, -4 - (kh + 27) * 0.88, 1.3);
    p.st.at(13, () => { p.st.g.fillStyle = '#130c08'; p.st.g.beginPath(); p.st.g.ellipse(27, 7.6, 3.6, 5.4, 0, Math.PI, 0); p.st.g.fill(); });
    p.live.push({ t: 'fire', x: 27, y: 7.4, s: 0.5 }); p.glow(27, 6, 9);
    // Barley steeping, and spread to sprout.
    p.st.at(17, () => { const st = p.st; const q: P2[] = [[-28, 13], [2, 14.4], [3, 25], [-29, 24]]; st.poly(q.map(([x, y]): P2 => [x + 0.8, y + 1.4]), 'rgba(20,14,8,.4)'); st.poly(q, p.snow ? '#cdd2d2' : '#a98f5a'); for (let i = 0; i < 260; i++) { const x = -27 + st.rand() * 29; const y = 14.6 + st.rand() * 9; st.line([x, y], [x + 1, y - 0.4], st.rand() < 0.5 ? 'rgba(222,200,142,.6)' : 'rgba(90,66,30,.45)', 0.6); } for (let i = 0; i < 6; i++) st.line([-27 + i * 5.4, 14.6], [-27.6 + i * 5.4, 24], 'rgba(80,58,26,.4)', 1.2); });
    p.drum(13, 25, 6, 6, '#7d6248', '#7d6248', { hollow: '#4b5046', hoops: 2, waist: 1.04 });
    p.sack(27, 21, '#ae9a66'); p.sack(32, 24, '#ae9a66'); p.sack(34, 19, '#ae9a66');
    p.st.at(30, () => { const { st } = p; st.line([-20, 27], [-6, 18], '#4e3b28', 1.2); st.line([-20, 26.7], [-6, 17.7], '#b59b74', 0.6); st.poly([[-7, 16.6], [-2.6, 15], [-1.4, 17.6], [-5.6, 19.4]], '#a08561'); });
    peel(p, -30, 9, 1.6, 'rake'); p.sack(39, 24, '#ae9a66', 0.9); p.basket(6, 30, '#b69a5a', 1); p.barrel(19, 14, 0.8);
    billets(p, 37, 8, 8, 5); cat(p, -20, 7);
    p.work(-12, 29, 'rake'); p.work(20, 30, 'stir');
  },

  brewhouse(p, e, v) {
    p.yard(0, 8, 36, 24);
    p.house(-6, -7, { l: 42, d: 23, h: 18 + e * 1.8, r: 14, a: 0.12, ...home(e, v), win: [0.14, 0.76], door: 0.46, chim: [[-0.3, 9]] }, 'work', 1.2);
    // A louvre lets the steam out of the roof.
    p.st.house(3, -6.4, { l: 9, d: 5, h: 4, r: 3.4, a: 0.12, base: 29 + e * 1.8, wall: 'board', roof: e > 1 ? 'slate' : 'shingle', door: null, win: [], sort: 6 });
    p.live.push({ t: 'steam', x: 3, y: -6 - (41 + e * 1.8) * 0.88, s: 1 });
    // The copper over its fire.
    p.drum(25, 13, 8, 6, '#8b857a', '#8b857a', { sort: -1 });
    p.drum(25, 13, 7, 6, '#8a5c40', '#a87050', { base: 6, hollow: '#8a6a3a', waist: 1.08, hoops: 2 });
    p.st.at(20, () => { p.st.g.fillStyle = '#140c08'; p.st.g.beginPath(); p.st.g.ellipse(24, 18, 2.8, 4, 0, Math.PI, 0); p.st.g.fill(); });
    p.live.push({ t: 'fire', x: 24, y: 18, s: 0.45 }, { t: 'steam', x: 25, y: 2, s: 1.1 }); p.glow(24, 17, 10);
    // Casks everywhere.
    p.cask(-26, 19, 0.45); p.cask(-17, 21, 0.45); p.cask(-22, 20, 0.45, 6.6);
    p.barrel(-34, 11); p.barrel(-4, 27); p.barrel(3, 29); p.barrel(1, 23);
    if (e > 0) { p.barrel(-34, 23); p.barrel(-28, 28); }
    if (e > 1) p.house(30, -10, { l: 20, d: 16, h: 14, r: 9, a: 1.5, ...shed(e, v), round: false, gdoor: 0.3, gwin: [] });
    // The bush on a pole that says there is ale.
    p.st.rod([12, 11, 13], [18, 20, 27], 0.7, '#7d664a', 6);
    p.st.at(28, () => { const [x, y] = up([18, 20, 27]); for (let i = 0; i < 60; i++) { const t = p.st.rand() * 6.28; const k = Math.sqrt(p.st.rand()); const X = x + Math.cos(t) * k * 4.6; const Y = y + 1 + Math.sin(t) * k * 4.4; p.st.line([X, Y], [X + Math.cos(t) * 1.4, Y + 1.2], lit(p.season === 2 ? '#8f7c42' : '#5f6e40', 0.86 - Math.cos(t) * k * 0.3 + p.st.rand() * 0.3), 1); } });
    peel(p, 17, 18, -1.6, 'oar'); p.trough(12, 33, 12, 0.08, 'board', '#6a5230');
    faggots(p, 36, 14, 4); if (e < 2) herbs(p, -30, -2, 4.6);
    hooks(p, (u, z) => [-24 + u, 4 + u * 0.12 - z * 0.88], [3, 35], 15, 16);
    if (v % 2) cat(p, -10, 26); else settle(p, -12, 8.6, 9, 0.12);
    p.work(33, 22, 'stir'); p.work(8, 33, 'carry');
  },

  weaver(p, e, v) {
    p.yard(0, 7, 34, 23);
    // Long windows under the eaves, for the light on the loom.
    p.house(-6, -7, { l: 40, d: 21, h: 26 + e * 1.4, r: 13, a: -0.1, ...home(e, v), door: 0.44, win: [0.06, 0.2, 0.62, 0.76, 0.88], chim: [[0.36, 6 + e]] }, 'home');
    if (e > 1) p.house(24, 0, { l: 22, d: 16, h: 15, r: 9, a: 1.42, ...shed(e, v), round: false, gdoor: 0.3, gwin: [] });
    // Hanks of dyed wool, and web on the line.
    const post = (x: number, y: number, h: number) => p.st.rod([x, y, 0], [x, y, h], 0.9, '#6f5a42');
    post(-32, 18, 17); post(-4, 21, 17);
    p.live.push({ t: 'hung', p: [-32, 18 - 15], q: [-4, 21 - 15], drop: 11, c: [CLOTHS[v % 6], CLOTHS[(v + 1) % 6], CLOTHS[(v + 4) % 6], CLOTHS[(v + 2) % 6]], seed: v });
    if (e > 0) { post(6, 30, 16); post(33, 26, 16); p.live.push({ t: 'hung', p: [6, 30 - 14], q: [33, 26 - 14], drop: 10, c: [CLOTHS[(v + 3) % 6], CLOTHS[(v + 4) % 6], CLOTHS[v % 6]], seed: v + 5 }); }
    // The dye vats.
    [['#3f5a6b', 13, 15], ['#7a4436', 23, 17]].slice(0, e > 0 ? 2 : 1).forEach(([c, x, y]) => p.drum(x as number, y as number, 4.8, 6, '#7d6248', '#7d6248', { hollow: c as string, hoops: 2, waist: 1.05 }));
    p.sack(-25, 27, '#c4bba4', 1.1); p.sack(-18, 29, '#c4bba4'); p.basket(-10, 29, '#c8c0aa', 1.1);
    if (e < 2 || v % 2) loom(p, 26, 6 - (e > 1 ? 14 : 0), CLOTHS[(v + 3) % 6]); spinning(p, 1, 26);
    p.basket(-28, 6, '#7d4a3c', 0.8); p.basket(-22, 8, '#4c6474', 0.8); stool(p, 30, 14, 'none');
    p.st.line([10, 22], [27, 24], 'rgba(63,90,107,.35)', 2.2);
    p.work(17, 23, 'stir'); p.work(-14, 24, 'none');
  },

  fulling(p, e, v) {
    const a = 0.1;
    const st = p.st;
    p.yard(0, 6, 40, 27, '112,104,66', 0.55);
    p.house(-4, -14, { l: 42 + e, d: 20, h: 18 + e * 1.8, r: 13, a, wall: e > 2 ? 'lime' : e ? 'stone' : 'board', roof: (['shingle', 'thatch', 'slate', 'slate'] as const)[e], win: [0.5], door: 0.3, round: true, chim: e > 0 ? [[-0.34, 7]] : [] }, 'work', 0.7);
    // The wheel turns against the long wall here, fed by a trough along the eaves.
    const R = Stage.frame(-4, -14, a);
    const w = R(13, 13.5, 0);
    p.pool([[w[0] - 13, w[1] - 1], [w[0] + 14, w[1]], [w[0] + 33, w[1] + 2], [w[0] + 33, w[1] + 8], [w[0] + 12, w[1] + 8], [w[0] - 12, w[1] + 6]], '#3d565c');
    const [f, t] = [R(44, 12, 32), R(14, 12, 29)];
    st.rod([f[0] - 4, f[1], 0], [f[0] - 4, f[1], 30], 1, '#66523d', -1); st.rod([f[0] - 14, f[1], 0], [f[0] - 14, f[1], 29], 1, '#66523d', -1);
    st.at(w[1] + 1, () => { st.pole(up(f), up(t), 2.6, '#7b6348'); const [m, n] = [up(f), up(t)]; st.line([m[0], m[1] - 1.2], [n[0], n[1] - 1.2], '#5e8088', 2); });
    p.live.push({ t: 'wheel', x: w[0], y: w[1], z: 14, r: 14, w: 6, a: a + 1.571, feed: 28 });
    // The tenter field: cloth on its hooks, drying square.
    for (let i = 0; i < 2 + (e > 1 ? 1 : 0); i++) {
      const y = 16 + i * 11;
      const [x, l] = [-37 + i * 3, 46];
      for (let k = 0; k <= 4; k++) { const X = x + (l * k) / 4; const Y = y - k * 0.6; st.rod([X, Y, 0], [X + 0.3, Y, 12], 0.9, '#7a644a', -0.4); }
      st.rod([x - 1, y, 11], [x + l + 1, y - 2.4, 11], 0.7, '#8d7556', -0.2);
      st.cast([[x, y, 1], [x + l, y - 2.4, 1], [x + l, y - 2.4, 11], [x, y, 11]]);
      p.live.push({ t: 'tenter', x, y, l, a: -0.052, c: ['#7d4a3c', '#4c6474', '#8a7a4c'][i], seed: i });
    }
    p.basket(22, 27, '#8a7a4c'); p.sack(30, 24, '#a59a80'); 
    // Teasels set in a frame to raise the nap, and the long shears to level it.
    p.st.at(8, () => { const { st } = p; for (const [x, y] of [[-32, 2], [-27, 3]] as P2[]) { st.poly([[x, y], [x + 1, y - 9], [x + 4.6, y - 9], [x + 3.6, y]], '#5e4a34'); for (let i = 0; i < 12; i++) st.disc(x + 1 + (i % 3) * 1.1 + i * 0.05, y - 1.4 - Math.floor(i / 3) * 1.9, 0.6, i % 2 ? '#a4855a' : '#86693f'); } });
    p.barrel(-20, 6, 0.8, { hollow: '#a59c86' }); stool(p, 12, 33, 'none'); p.basket(16, 31, '#a4855a', 0.8);
    p.work(14, 20, 'carry'); p.work(-10, 38, 'none');
  },

  tannery(p, e, v) {
    p.yard(0, 6, 40, 27, '88,68,48', 0.85);
    p.house(-10, -15, { l: 42, d: 19, h: 19 + e * 1.6, r: 12, a: 0.03, ...shed(e, v), win: [0.1, 0.3, 0.7, 0.88], door: 0.48, chim: e ? [[0.36, 6]] : [] }, 'work', 0.8);
    // Pits in rows, each liquor stronger than the last.
    const liquor = ['#6b5a3c', '#5b4128', '#4a2f1d', '#38241a', '#7a6c4e', '#4d3a22', '#3c2a1c', '#6a4a2c'];
    for (let j = 0; j < 2; j++) for (let i = 0; i < 4; i++) { const x = -34 + i * 13.4 + j * 1.2; const y = 5 + j * 12; vat(p, x, y, 11, 9, liquor[j * 4 + i], (i + j) % 3 === 0); }
    // Hides laced in frames, and oak bark under a lean roof.
    p.hide(27, 6, '#a07a52'); p.hide(33, 22, '#8d6a48', 0.95); 
    if (e > 0) p.hide(20, 27, '#b08e66', 0.9);
    p.heap(27, -13, 10, 8, '#6d503a', { size: 1.6, tints: ['#6d503a', '#7f6048', '#563e2c'] });
    if (e > 1) p.shelter(27, -13, { l: 24, d: 17, r: 8, a: 0.05, base: 14, roof: 'slate' });
    // The beam a hide is scraped over.
    p.st.rod([-32, 31, 0], [-21, 33, 7], 2.6, '#7d654a', 1, '#a58a66');
    p.st.at(36, () => { const g = p.st.g; const q = g.createLinearGradient(-31, 24, -20, 34); q.addColorStop(0, '#b3926c'); q.addColorStop(1, '#6a4c34'); g.fillStyle = q; g.beginPath(); g.moveTo(-29.6, 25.6); g.quadraticCurveTo(-25, 22, -21.4, 25); g.quadraticCurveTo(-21.6, 28, -20, 30.6); g.quadraticCurveTo(-22, 30.4, -23, 33.6); g.quadraticCurveTo(-25.6, 31.4, -29.4, 34); g.quadraticCurveTo(-29, 30, -31, 28.4); g.closePath(); g.fill(); });
    p.live.push({ t: 'steam', x: -20, y: 6, s: 0.35 });
    p.st.at(37, () => { const { st } = p; st.line([-20, 33], [-9, 34.6], '#c5cdd0', 0.9); st.line([-20, 33.3], [-9, 34.9], 'rgba(20,16,14,.6)', 0.4); for (const [x, y] of [[-22, 32.7], [-9, 34.6]]) st.line([x, y], [x + 2.2, y + 0.3], '#7a5f41', 1.2); });
    peel(p, 14, 3, 1.4, 'oar'); peel(p, -33, -2, 1.6, 'rake');
    // Horns and hooves, sold by the bushel to the horner.
    p.st.at(34, () => { const { st } = p; for (let i = 0; i < 9; i++) { const [x, y] = [1 + st.rand() * 9, 33 + st.rand() * 2.6]; st.g.strokeStyle = i % 2 ? '#c7bb9c' : '#7d7260'; st.g.lineWidth = 0.9; st.g.beginPath(); st.g.arc(x, y - 1, 1.6, i, i + 2); st.g.stroke(); } });
    kennel(p, 40, 32); p.barrel(-37, -2, 0.85, { hollow: '#5a4632' });
    p.work(-4, 14, 'stir'); p.work(-16, 34, 'none'); p.work(18, 16, 'stir');
  },

  charcoal(p, e, v) {
    p.yard(0, 5, 38, 26, '44,38,34', 0.85);
    clamp(p, -13, 4, 19, 17);
    p.smoke(-14, -13, 1.2, true); p.smoke(-22, -6, 0.6, true); p.smoke(-5, -7, 0.6);
    p.glow(-22, 6, 5);
    p.live.push({ t: 'fire', x: -23, y: 7, s: 0.2, always: true });
    // The next one, half stacked: cordwood stood on end round a stake.
    stacked(p, 22, 14, 12);
    // The collier must watch it night and day, so he lives here.
    if (e < 1) cabin(p, 23, -13, 10, 17);
    else p.house(24, -13, { l: 21, d: 14, h: 10 + e * 1.3, r: 9, a: 0.2 + (v % 2) * 0.1, ...shed(e, v), roof: e === 1 ? 'turf' : shed(e, v).roof, chim: [[0.3, 5]], win: [] }, 'home', 0.5);
    p.sack(3, 27, '#5a5248'); p.sack(9, 30, '#5a5248'); p.sack(-4, 29, '#5a5248');
    p.logs(-30, 24, 6, 13, 1.4, 0.2);
    p.ladder([-1, 15, 0], [-9, 7, 14], 3.6, 12);
    // Screens of wattle go round on the windy side, or the clamp burns through.
    p.hurdle([[-35, 10], [-36, -4], [-27, -13]], 9);
    p.barrel(6, 2, 0.8, { hollow: '#33464b' }); peel(p, 4, 12, 2, 'rake', 1); stool(p, 12, 22, 'none'); p.basket(-10, 24, '#26231f', 1);
    p.work(6, 18, 'rake'); p.work(-30, 14, 'dig');
  },

  bloomery(p, e, v) {
    p.yard(0, 6, 40, 27, '66,54,46', 0.85);
    // The furnace: a shaft of clay as tall as a man, bound with withies, its bellows behind it.
    const [fx, fy] = [-7, 9];
    p.drum(fx, fy, 10.5, 6, '#7b7468', '#6d665b', { sort: -2 });
    p.drum(fx, fy, 8.6, 24, '#97714f', '#5c4433', { base: 5, waist: 0.66, hoops: 4, hollow: '#e08a3c' });
    p.st.at(fy + 9, () => { const g = p.st.g; for (let i = 0; i < 26; i++) p.st.disc(fx - 5 + p.st.rand() * 9, fy - 20 + p.st.rand() * 19, 0.6 + p.st.rand() * 1.4, p.st.rand() < 0.6 ? 'rgba(34,22,16,.28)' : 'rgba(206,150,104,.25)'); g.fillStyle = '#160c08'; g.beginPath(); g.ellipse(fx - 1, fy + 1.4, 3.6, 6, 0, Math.PI, 0); g.fill(); const q = g.createRadialGradient(fx - 1, fy, 0, fx - 1, fy, 3.6); q.addColorStop(0, '#d8692a'); q.addColorStop(1, 'rgba(120,40,12,0)'); g.fillStyle = q; g.fillRect(fx - 5, fy - 4, 8, 5.4); });
    p.live.push({ t: 'fire', x: fx - 1, y: fy + 1, s: 0.6 }, { t: 'fire', x: fx, y: fy - 25, s: 0.75 });
    p.glow(fx, fy - 24, 15); p.glow(fx - 1, fy, 17); p.smoke(fx, fy - 32, 1.5);
    // Slag run out in ropes, and the black glassy tip of years.
    p.st.at(fy + 10, () => { for (let i = 0; i < 5; i++) { p.st.line([fx - 2 + i * 0.8, fy + 3], [fx - 8 + i * 3, fy + 11 + (i % 2) * 2], '#26262a', 2.2); p.st.line([fx - 2.6 + i * 0.8, fy + 2.6], [fx - 8.6 + i * 3, fy + 10.4 + (i % 2) * 2], 'rgba(150,160,170,.45)', 0.5); } });
    p.heap(-31, 20, 13, 9, '#34343a', { size: 1.7, tints: ['#2a2a30', '#42444c', '#383236', '#565a62'] });
    p.heap(21, 26, 8, 6, '#7e4434', { size: 1.4, tints: ['#8a4a38', '#6d3a2c', '#9a5a44'] });
    p.heap(35, 20, 8, 6.4, '#1f1d1e', { size: 1.4, tints: ['#19181a', '#2c2a2c', '#3a383a'] });
    p.shelter(18, -10, { l: 32, d: 19, r: 11, a: -0.05, base: 16 + e, roof: (['old', 'shingle', 'slate', 'slate'] as const)[e] });
    if (e > 0) p.house(-27, -12, { l: 25, d: 17, h: 15 + e, r: 10, a: 0.1, ...shed(e, v), chim: [[-0.3, 7]], win: [0.7] }, 'work', 0.6);
    // Bellows.
    p.bench(7, 6, 11, 5, 5, 0.2, '#6e5640');
    p.st.at(12, () => { p.st.poly([[3, 1], [11, -3.6], [15, -0.6], [13, 3.6]], '#5c4432'); p.st.poly([[3, 0.4], [11, -4.6], [15, -2], [12.6, 1.4]], '#8c6c4c'); p.st.line([3, 1], [-0.5, 3.4], '#4a4644', 1.6); });
    // An iron bloom on its block.
    p.block(6, 24, false); p.st.at(29, () => { p.st.disc(6, 18.6, 2.7, '#4a4240'); p.st.disc(5.4, 18, 1.6, '#75686250'); });
    rack(p, 24, 4, 11); p.barrel(-19, 3, 0.85, { hollow: '#33464b' });
    p.basket(30, 28, '#1f1d1e', 1); p.basket(13, 31, '#7e4434', 0.9); picks(p, -18, 30);
    billets(p, 36, 4, 9, 6);
    p.work(16, 10, 'stir'); p.work(-1, 26, 'hammer');
  },

  smithy(p, e, v) {
    const st = p.st;
    p.yard(0, 6, 36, 25, '72,62,52', 0.85);
    // The shop is open in front so the smith can see the colour of the iron.
    p.house(-20, -10, { l: 24, d: 21, h: 18 + e * 1.5, r: 13, a: 0.04, ...shed(e, v), win: [0.3], door: null, chim: [] });
    p.shelter(9, -7, { l: 36, d: 23, r: 13, a: 0.04, base: 19 + e * 1.5, roof: (['old', 'thatch', 'slate', 'slate'] as const)[e], roofTint: shed(e, v + 1).roofTint, chim: [[0.14, 13]] });
    const top = 19 + e * 1.5 + 13;
    const cx = 14;
    p.smoke(cx, -7 - (top + 14) * 0.88, 1.4); p.glow(6, 4, 20);
    // Hearth, just inside the eaves.
    st.block(7, 5, 14, 7, 7, { a: 0.04, wall: 'stone', sort: 9, top: '#2a201c' });
    p.live.push({ t: 'fire', x: 7, y: -2.4, s: 0.85 });
    // Anvil on its elm block, trough and grindstone.
    p.drum(-6, 20, 4, 5, LOG, '#9a8058');
    st.at(24, () => { st.poly([[-11, 12], [-9, 10.4], [0, 10.4], [0.6, 11.6], [-2.4, 13.4], [-3.4, 15.4], [-7.6, 15.4], [-8.4, 13.6]], '#35393d'); st.poly([[-11, 12], [-9, 10.4], [0, 10.4], [0.4, 11.4], [-9, 11.8]], '#8f999f'); });
    p.trough(12, 21, 13, 0.06);
    p.drum(-29, 17, 2.4, 6, '#6d563f', '#6d563f');
    st.at(22, () => { for (const [r, c] of [[6, '#5e594f'], [5.2, '#a19a8a'], [1.2, '#3a2c20']] as [number, string][]) { st.g.fillStyle = c; st.g.beginPath(); st.g.ellipse(-29, 9.6, r, r * 0.92, 0, 0, 7); st.g.fill(); } st.line([-29, 9.6], [-23.4, 12], '#4a4644', 1.2); });
    // Wheels waiting for their tyres.
    for (const [x, y] of [[27, 18], [31, 22]] as P2[]) spokes(p, x, y, 7);
    p.heap(-20, 27, 7, 5, '#211f20', { size: 1.3, tints: ['#19181a', '#2f2c2e', '#3c393b'] });
    st.at(17, () => { for (let i = 0; i < 4; i++) { const x = -29 + i * 3.6; st.line([x, 2 + i * 0.1], [x + 0.2, -6], '#6b7074', 1); st.line([x - 1.2, -6], [x + 1.4, -6.2], '#8b9195', 1.3); } });
    if (e > 1) p.house(30, -6, { l: 22, d: 15, h: 15, r: 9, a: 1.5, ...shed(e, v), round: false, gdoor: 0.3, gwin: [] });
    rack(p, 24, 7, 8); p.basket(-12, 29, '#26231f', 1);
    // Shoes nailed up along the plate, and a plough in for a new nose.
    st.at(12, () => { for (let i = 0; i < 5; i++) { const [x, y] = [-29 + i * 3.9, -8.6]; st.g.strokeStyle = '#575d61'; st.g.lineWidth = 0.7; st.g.beginPath(); st.g.arc(x, y, 1.1, 2.6, 6.8); st.g.stroke(); } });
    if (v % 2) plough(p, 6, 30); else { p.rail([[-2, 33], [12, 33]], 8); p.live.push({ t: 'beast', kind: 'pony', x: 5, y: 30, dir: 1, seed: v + 4 }); }
    p.work(-14, 24, 'hammer'); p.work(19, 14, 'stir');
  },

  stable(p, e, v) {
    const st = p.st;
    p.yard(2, 9, 39, 25, '100,82,56', 0.8);
    p.house(-6, -11, { l: 56, d: 21, h: 18 + e * 1.4, r: 13, a: 0.03, ...shed(e, v), door: null, win: [], round: false });
    // Half-doors, some with the top leaf back.
    st.at(4, () => { for (let i = 0; i < 4; i++) { const x = -29 + i * 12.6; const y = -0.4 + i * 0.36; st.poly([[x - 0.8, y], [x - 0.8, y - 11], [x + 7.4, y - 10.8], [x + 7.4, y + 0.2]], e ? '#9c9484' : '#463524'); st.poly([[x, y], [x, y - 10.2], [x + 6.6, y - 10], [x + 6.6, y + 0.2]], '#130d0a'); st.poly([[x, y], [x, y - 5.4], [x + 6.6, y - 5.2], [x + 6.6, y + 0.2]], lit('#75593e', 0.95 - i * 0.05)); if (i % 2) st.poly([[x, y - 5.9], [x, y - 10.2], [x + 6.6, y - 10], [x + 6.6, y - 5.7]], lit('#75593e', 0.85)); st.line([x + 0.4, y - 1], [x + 6.2, y - 4.8], 'rgba(20,12,8,.5)', 0.6); } });
    if (e > 1) p.house(33, 2, { l: 24, d: 16, h: 15, r: 9, a: 1.5, ...shed(e, v), round: false, gdoor: 0.36, gwin: [] });
    if (e > 2) { st.block(-6, -11, 7, 7, 5, { wall: 'board', base: 33, sort: 9 }); p.pyramid(-6, -11, 10, 8, 0.03, 38, 10); }
    p.rail([[-38, 6], [-38, 34], [-12, 37], [14, 36], [36, 31], [38, 14]], 9);
    p.trough(-20, 11, 15, 0.03, e > 1 ? 'stone' : 'board');
    p.rick(29, 21, 6.6, '#a3935a');
    [[-24, 25], [9, 19], [6, 31]].slice(0, 2 + (e > 0 ? 1 : 0)).forEach(([x, y], i) => p.live.push({ t: 'beast', kind: 'pony', x, y, dir: i % 2 ? -1 : 1, seed: i + 7 }));
    p.st.rod([20, 8, 0], [20, 8, 10], 1, '#6f5a42'); p.st.rod([30, 9, 0], [30, 9, 10], 1, '#6f5a42'); p.st.rod([18, 8, 9.6], [32, 9.2, 9.6], 0.8, '#8d7556', 0.4);
    st.at(12, () => { for (const x of [22, 26]) { st.poly([[x - 1.6, -1.6], [x + 1.8, -1.6], [x + 2.6, 3], [x - 2.4, 3]], '#6a4a34'); st.line([x - 1.4, -1.2], [x + 1.4, -1.2], '#a98a66', 0.7); } });
    // Saddles over a rail, and somebody's boots.
    midden(p, -32, 33, 5); tools(p, -36, 3, 3); pails(p, -3, 9);
    hooks(p, (u, z) => [-34 + u, -0.2 + u * 0.03 - z * 0.88], [11.4, 24, 36.6, 52], 14, 9);
    if (v % 2) cat(p, 33, 12); else p.basket(-10, 12, '#a99a5a', 1);
    p.work(-30, 20, 'rake'); p.work(20, 25, 'carry');
  },

  market(p) {
    const st = p.st;
    // Cobbles, worn smooth round the cross.
    p.yard(0, 4, 40, 28, '116,106,90', 0.85);
    for (let i = 0; i < 330; i++) { const t = p.of(0, 6.28); const e = Math.sqrt(p.r()); const [x, y] = [Math.cos(t) * e * 36, 4 + Math.sin(t) * e * 25]; const c = p.snow ? '#b9bfc2' : p.pick(['#8d8577', '#7c7568', '#9a9283', '#6f695e']); st.g.fillStyle = 'rgba(20,16,12,.3)'; st.g.fillRect(x - 0.9, y - 0.2, 2.6, 1.7); st.g.fillStyle = c; st.g.beginPath(); st.g.ellipse(x, y, 1.3, 0.8, 0, 0, 7); st.g.fill(); }
    // The cross on its steps.
    for (const [r, z] of [[11, 0], [8, 3], [5, 6]]) p.drum(0, 3, r, 3, '#928b7d', '#a59d8d', { base: z, sort: (11 - r) * 0.7 + z * 0.1 - 2 });
    st.block(0, 3, 3, 3, 20, { base: 9, wall: 'ashlar', a: 0.1, sort: 6 });
    st.at(16, () => { const [x, y] = up([0, 3, 30]); for (const [d, v] of [[0.6, 0.6], [0, 1.06]]) { const c = lit(WALL.ashlar, v); st.line([x + d, y + 3], [x + d, y - 7], c, 2.2); st.line([x - 4 + d, y - 2.6], [x + 4 + d, y - 2.6], c, 2.2); } st.disc(x, y - 2.6, 1.6, lit(WALL.ashlar, 1.1)); });
    const stalls: [number, number, string, string][] = [[-27, -13, '#8a5a48', '#9a8d58'], [0, -22, '#a89b7c', '#a8713c'], [27, -12, '#56697a', '#93a09e'], [-29, 18, '#7f7a52', '#7a5a78'], [28, 19, '#94584a', '#c3b592']];
    stalls.forEach(([x, y, c, goods], i) => {
      p.bench(x, y + 7, 18, 7, 6, 0);
      for (const k of [-9, 9]) { st.rod([x + k, y + 2, 0], [x + k, y + 2, 15], 0.7, '#6d5740', 2); st.rod([x + k, y - 6, 0], [x + k, y - 6, 18], 0.7, '#6d5740', -2); }
      st.cast([[x - 10, y - 7, 18], [x + 10, y - 7, 18], [x + 10, y + 2, 15], [x - 10, y + 2, 15]]);
      const q = Array.from({ length: 26 }, () => [p.of(-7.6, 7.6), p.of(-2.4, 2), p.of(0.75, 1.2)]);
      st.at(y + 12, () => {
        const g = st.g;
        const Y = y + 0.8;
        const egg = (X: number, Z: number, a: number, b: number, c: string) => { g.fillStyle = 'rgba(20,12,6,.42)'; g.beginPath(); g.ellipse(X + 0.35, Z + 0.45, a, b, 0, 0, 7); g.fill(); g.fillStyle = c; g.beginPath(); g.ellipse(X, Z, a, b, 0, 0, 7); g.fill(); g.fillStyle = 'rgba(255,244,214,.28)'; g.beginPath(); g.ellipse(X - a * 0.3, Z - b * 0.35, a * 0.45, b * 0.35, 0, 0, 7); g.fill(); };
        if (i === 0) for (const [k, c] of [[-5.6, '#7f8f4e'], [0, '#a8543a'], [5.6, '#b08a44']] as [number, string][]) { egg(x + k, Y, 2.6, 2, '#6b5236'); egg(x + k, Y - 0.3, 2.2, 1.6, '#2c2016'); q.slice(0, 11).forEach(([a, b, v]) => st.disc(x + k + a * 0.22, Y - 0.6 + b * 0.5, 0.62, lit(c, v))); }
        if (i === 1) q.slice(0, 9).forEach(([, b, v], n) => { egg(x - 7 + n * 1.75, Y + b * 0.5, 1.5, 1.1, lit(goods, v)); st.line([x - 7.6 + n * 1.75, Y + b * 0.5 - 0.4], [x - 6.5 + n * 1.75, Y + b * 0.5 - 0.6], 'rgba(244,214,156,.7)', 0.35); });
        if (i === 2) q.slice(0, 7).forEach(([, b, v], n) => { const [X, Z] = [x - 6.6 + n * 2.2, Y + b * 0.4]; const c = ['#8c5a3c', '#75806a', '#9b7850'][n % 3]; egg(X, Z, 1.2, 0.8, lit(c, v)); g.fillStyle = lit(c, v * 0.95); g.fillRect(X - 0.7, Z - 2.2, 1.4, 1.8); g.fillStyle = '#1b120c'; g.beginPath(); g.ellipse(X, Z - 2.2, 0.8, 0.4, 0, 0, 7); g.fill(); g.strokeStyle = lit(c, 0.7); g.lineWidth = 0.35; g.beginPath(); g.arc(X + 1, Z - 1.2, 0.6, -1.4, 1.4); g.stroke(); });
        if (i === 3) CLOTHS.forEach((c, n) => { const X = x - 7 + n * 2.7; st.poly([[X, Y - 2.4], [X + 2.3, Y - 2.5], [X + 2.4, Y + 2], [X + 0.1, Y + 2.1]], lit(c, 0.95)); for (const k of [0.6, 1.5]) st.line([X + k, Y - 2.3], [X + k + 0.1, Y + 2], 'rgba(20,12,8,.3)', 0.35); st.line([X, Y + 2.1], [X + 2.4, Y + 2], lit(c, 1.3), 0.6); });
        if (i === 4) for (let n = 0; n < 5; n++) { const X = x - 6.2 + n * 3.1; for (const k of n % 2 ? [0] : [0, 1]) { egg(X, Y - k * 1.3 + 0.4, 1.5, 0.95, '#9d8a56'); egg(X, Y - k * 1.3 - 0.3, 1.45, 0.9, lit(goods, 1.05)); } if (n === 1) st.poly([[X, Y - 0.3], [X + 1.4, Y - 0.5], [X + 1, Y + 0.4]], '#f0e4bc'); }
      });
      p.live.push({ t: 'awning', x, y: y - 3, w: 21, d: 9, h: 18, c, seed: i });
    });
    p.basket(-13, 27, '#7f8c4c'); p.basket(-6, 30, '#a5583c'); p.barrel(13, 27); p.sack(9, 31); p.basket(-15, -6, '#c3b592');
    stocks(p, -14, 14); scales(p, 14, -4);
    p.basket(-1, 32, '#c9bb8c', 0.9); coop(p, 20, 31); fruit(p, -36, 3); chest(p, 34, 4); coil(p, 11, 14);
    p.work(-25, 0, 'none'); p.work(15, 7, 'none'); p.work(-18, 30, 'carry'); p.work(3, 23, 'none');
  },

  quay(p, e, v) {
    const st = p.st;
    p.yard(-10, -4, 34, 22, '116,106,88', 0.8);
    // A basin cut into the bank, faced with stone.
    p.pool([[-37, 11], [-10, 9], [20, 8], [40, 5], [44, 24], [34, 40], [2, 44], [-32, 40], [-42, 28]], '#38525c');
    p.live.push({ t: 'ripple', x: 2, y: 30, rx: 34, ry: 9 });
    st.block(-4, 8, 72, 12, 5, { a: -0.03, wall: 'stone', top: '#857e70' });
    st.at(14.5, () => { for (let i = 0; i < 260; i++) { const [x, y] = [-39 + st.rand() * 70, -1 + st.rand() * 10]; st.line([x, y - (x + 39) * 0.03 + 0.6], [x + 1 + st.rand() * 3, y - (x + 39) * 0.03 + 0.5], st.rand() < 0.5 ? 'rgba(228,220,198,.16)' : 'rgba(30,26,20,.2)', 0.8); } for (let i = 0; i < 12; i++) st.line([-38 + i * 6.2, 0.4 - i * 0.18], [-39 + i * 6.2, 9.6 - i * 0.18], 'rgba(40,36,30,.4)', 0.6); st.line([-39, 4.8], [31, 2.8], 'rgba(40,36,30,.35)', 0.6); });
    for (const x of [-30, -8, 14, 29]) p.drum(x, 11.4, 1.5, 5, '#5f4c39', '#7d674d', { base: 5 });
    p.house(-17, -13, { l: 43, d: 21, h: 23 + e * 1.8, r: 14, a: 0.02, ...shed(e, v), win: [0.14, 0.8], door: 0.44, round: false });
    // The crane that swings goods out over the boats.
    st.rod([19, 3, 5], [19, 3, 37], 1.7, '#6b563f', 12); st.rod([19, 3, 33], [34, 18, 41], 1.4, '#7f694e', 12); st.rod([19, 3, 15], [28, 12, 38], 1, '#7f694e', 12);
    st.at(30, () => { const q = up([34, 18, 41]); st.line(q, [q[0], q[1] + 23], '#b3a481', 0.7); st.disc(q[0], q[1] + 26, 3.4, '#6c5a40'); st.disc(q[0] - 0.7, q[1] + 25, 2.7, '#b09c72'); st.line([q[0] - 3, q[1] + 25.6], [q[0] + 3, q[1] + 26.6], 'rgba(60,44,24,.6)', 0.7); });
    p.barrel(-1, 6); p.barrel(5, 4); p.sack(-24, 7, '#a59a80', 1.1); p.sack(-18, 8, '#a59a80', 1.1); p.sack(-21, 5, '#a59a80');
    p.cask(9, 9, 0.2);
    if (e > 1) p.house(27, -14, { l: 24, d: 17, h: 16, r: 10, a: 1.5, ...shed(e, v), round: false, gdoor: 0.3, gwin: [] });
    p.live.push({ t: 'boat', x: -10, y: 28, l: 42 + e * 2, a: 0.1, mast: 40 + e * 2, seed: 2 }, { t: 'boat', x: 31, y: 31, l: 20, a: 0.9, seed: 5 });
    coil(p, -34, 6, 2.6, 5); coil(p, 12, 6, 2.2, 5); gull(p, 29, 11.4, 10); gull(p, -8, 11.4, 10, -1); gull(p, 21, 3, 37);
    chest(p, 18, -1); scales(p, 34, 0); tools(p, -36, -1, 2); if (v % 2) cat(p, 1, 0);
    // Iron rings and weed along the face of the wall, and a ladder down to the boats.
    st.at(16, () => { for (let i = 0; i < 30; i++) { const x = -39 + st.rand() * 70; const y = 14.6 - (x + 39) * 0.03; st.line([x, y - 0.6], [x + st.rand() - 0.5, y + 1 + st.rand() * 1.4], st.rand() < 0.5 ? 'rgba(74,88,48,.7)' : 'rgba(50,64,40,.7)', 0.8); } for (const x of [-22, 4, 22]) { st.g.strokeStyle = '#2c2724'; st.g.lineWidth = 0.6; st.g.beginPath(); st.g.arc(x, 11.8 - (x + 39) * 0.03, 1.2, 0, 7); st.g.stroke(); } for (const k of [0, 3.4]) st.line([-15 + k, 8], [-15 + k, 16], '#75604a', 0.8); for (let i = 0; i < 4; i++) st.line([-15, 9.4 + i * 1.9], [-11.6, 9.4 + i * 1.9], '#8d7556', 0.6); });
    p.work(-12, 10, 'carry'); p.work(25, 9, 'carry');
  },

  /** Only the landing: the deck itself runs from bank to bank (bridge.ts). */
  bridge(p) {
    p.yard(0, 3, 24, 14, '124,106,78', 0.7);
    for (let i = 0; i < 7; i++) p.rock(p.of(-19, 19), p.of(-4, 9), p.of(1.4, 3));
    for (const x of [-12, 12]) { p.st.block(x, 0, 6, 6, 10, { a: 0.1, wall: 'stone' }); p.st.block(x, 0, 7.4, 7.4, 1.6, { a: 0.1, wall: 'ashlar', base: 10, sort: 0.5 }); }
    p.boards(19, 11, 2, 12, 0.2, 5);
  },
};

// ---- Things only one trade has ---------------------------------------------------------------------------------------

/** A stool of hazel or ash, cut over and grown again: many thin stems from one foot. */
function springing(p: Pen, x: number, y: number, h: number): void {
  const st = p.st;
  const n = 11 + Math.round(h / 2.4);
  const stems = Array.from({ length: n }, () => ({ u: p.of(-1, 1), w: p.of(0.75, 1.1), k: p.of(-0.16, 0.16), leaf: Array.from({ length: Math.round(h * 0.7) }, () => [p.r(), p.of(-1, 1), p.of(-1, 1), p.r()]) }));
  st.cast([[x - 3, y, 0], [x + 3, y, 0], [x + h * 0.42, y, h * 0.9], [x - h * 0.4, y, h * 0.9]]);
  p.heap(x, y, 4.2, 2.2, '#5d5440', { size: 0.9, tints: ['#5d5440', '#6b6a48', '#75624a'] });
  st.at(y + 3, () => {
    for (const s of stems) {
      const X = (t: number) => x + s.u * 2.4 + s.u * h * 0.34 * t * (0.4 + t * 0.6);
      const Y = (t: number) => y - 1.6 - h * s.w * t * 0.92 + s.k * h * t;
      for (let i = 0; i < 4; i++) st.line([X(i / 4), Y(i / 4)], [X((i + 1) / 4), Y((i + 1) / 4)], i % 2 ? '#7d6c50' : '#64543d', 1 - i * 0.16);
      if (p.season !== 3) for (const [t, a, b, z] of s.leaf) { const q = 0.35 + t * 0.7; const v = 0.62 + 0.5 * z - a * 0.16; const c = p.season === 2 ? (z < 0.5 ? '#a08a45' : '#8d7a3e') : p.season === 0 ? '#8a9a58' : '#657a44'; st.g.fillStyle = lit(c, v); st.g.beginPath(); st.g.ellipse(X(q) + a * 2.6, Y(q) + b * 1.6, 0.7 + z * 0.9, 0.5 + z * 0.4, a * 2, 0, 7); st.g.fill(); }
    }
  });
}
function sapling(p: Pen, x: number, y: number, s: number): void {
  p.st.at(y, () => {
    p.st.line([x + 0.6, y + 0.4], [x + 3, y + 1.2], 'rgba(16,14,10,.35)', 1.2);
    p.st.line([x, y], [x + 0.3, y - s * 2], '#6b583f', 0.7);
    if (p.season === 3) return;
    for (let i = 0; i < 7; i++) p.st.disc(x - 1.5 + p.st.rand() * 3.4, y - s * (0.9 + p.st.rand() * 1.4), 0.6 + p.st.rand() * 0.5, lit(p.season === 2 ? '#98853f' : '#6d8549', 0.7 + p.st.rand() * 0.5));
  });
}

/** An open working: ledges cut back into the hill, and a floor below them. */
function dig(p: Pen, face: string, floor: string, v: number, layered = false): void {
  const st = p.st;
  p.yard(2, 6, 38, 26, layered ? '88,92,92' : '112,106,92', 0.75);
  const lip = (k: number, dy: number): P2[] => Array.from({ length: 13 }, (_, i) => { const t = Math.PI + (i / 12) * Math.PI; return [Math.cos(t) * 31 * k + p.of(-1.6, 1.6), -4 + Math.sin(t) * 19 * k + dy + p.of(-1, 1)]; });
  for (let s = 0; s < 3; s++) {
    const k = 1 - s * 0.19;
    const a = lip(k, s * 5);
    const D = 8.5;
    const b = a.map(([x, y]): P2 => [x, y + D]);
    if (s === 0) st.poly([...a.map(([x, y]): P2 => [x * 1.03, y - 2.4]), [32, 8], [-32, 8]], p.snow ? '#d5dcdf' : '#6c7245');
    for (let i = 0; i < 12; i++) {
      // The left side of the working faces away from the sun.
      const n = Math.cos(Math.PI + ((i + 0.5) / 12) * Math.PI);
      const light = 0.78 + n * 0.26;
      const g = st.g.createLinearGradient(0, a[i][1], 0, b[i][1]);
      g.addColorStop(0, lit(face, light * 1.14)); g.addColorStop(1, lit(face, light * 0.56));
      st.poly([a[i], a[i + 1], [b[i + 1][0] + 0.4, b[i + 1][1]], [b[i][0] - 0.4, b[i][1]]], g);
      for (let j = 0; j < 5; j++) {
        const u = p.r(); const y = p.r();
        const P: P2 = [a[i][0] + (a[i + 1][0] - a[i][0]) * u, a[i][1] + (a[i + 1][1] - a[i][1]) * u + D * y];
        if (layered) { const w = Math.min(p.of(2, 6), (31 - Math.abs(P[0])) * 0.6 + 0.5); st.line(P, [P[0] + w, P[1] - w * 0.32], p.r() < 0.5 ? 'rgba(16,20,24,.45)' : 'rgba(196,208,214,.28)', 0.6); }
        else { const w = p.of(1.4, 3.4); st.poly([P, [P[0] + w, P[1] - 0.4], [P[0] + w * 0.9, P[1] + 2], [P[0] + 0.2, P[1] + 2.2]], lit(face, light * p.of(0.6, 1.24))); }
      }
    }
    const fl = st.g.createLinearGradient(0, -14, 0, 20);
    fl.addColorStop(0, lit(floor, 0.72)); fl.addColorStop(1, lit(floor, 1.04));
    st.poly([...b, [30 * k, 13], [16 * k, 18], [-16 * k, 18], [-30 * k, 13]], fl);
    // The lip catches the sun; under it the rock is wet and dark, and beds run right across.
    for (let i = 0; i < 12; i++) {
      st.line([a[i][0], a[i][1] + 0.2], [a[i + 1][0], a[i + 1][1] + 0.2], `rgba(236,230,212,${layered ? 0.16 : 0.26})`, 0.6);
      st.line([b[i][0], b[i][1] - 0.5], [b[i + 1][0], b[i + 1][1] - 0.5], 'rgba(10,10,12,.34)', 1.6);
      for (const t of [0.34, 0.68]) st.line([a[i][0], a[i][1] + D * t + p.of(-0.4, 0.4)], [a[i + 1][0], a[i + 1][1] + D * t + p.of(-0.4, 0.4)], 'rgba(14,14,16,.3)', 0.45);
      if (p.r() < 0.5) { const u = p.r(); const [X, Y] = [a[i][0] + (a[i + 1][0] - a[i][0]) * u, a[i][1] + (a[i + 1][1] - a[i][1]) * u]; st.line([X, Y + 0.6], [X + 0.3, Y + D * p.of(0.5, 0.95)], p.r() < 0.5 ? 'rgba(20,22,24,.3)' : 'rgba(122,92,58,.34)', 1.1); }
    }
    if (s === 0 && !p.snow) for (let i = 0; i < 13; i++) { const [X, Y] = a[i]; for (let k = 0; k < 7; k++) { const u = X + p.of(-2.6, 2.6); st.line([u, Y + 0.4], [u + p.of(-0.8, 0.8), Y + (p.r() < 0.35 ? 2.4 : -2)], p.r() < 0.5 ? '#6f7d44' : '#566635', 0.5); } }
    if (p.snow) for (let i = 0; i < 12; i++) st.line([a[i][0], a[i][1] - 0.6], [a[i + 1][0], a[i + 1][1] - 0.6], '#dfe7eb', 1.8);
  }
  for (let i = 0; i < 70; i++) { const [x, y] = [p.of(-22, 22), p.of(3, 17)]; const q = p.of(0.5, 1.5); st.disc(x + 0.5, y + 0.5, q, 'rgba(16,14,12,.35)'); st.poly([[x - q, y], [x, y - q * 0.7], [x + q, y], [x, y + q * 0.6]], lit(face, p.of(0.75, 1.2))); }
  if (v % 2) p.bush(-29, -17, 3.6); else p.bush(28, -16, 3.4);
}
/** A row of split slates leaning on each other. */
function slates(p: Pen, x: number, y: number, l: number): void {
  const st = p.st;
  st.cast([[x, y, 0], [x + l, y, 0], [x + l, y, 7], [x, y, 7]]);
  const q = Array.from({ length: Math.round(l / 1.5) }, () => [p.of(5.4, 8), p.r(), p.of(0.7, 1.2)]);
  st.at(y + 1, () => q.forEach(([h, z, v], i) => { const X = x + i * 1.5; const c = lit(['#5f6d72', '#737e85', '#5a666f', '#6a736c'][Math.floor(z * 4)], v); st.poly([[X, y], [X + 2.2, y - h * 0.88], [X + 4, y - h * 0.82], [X + 1.8, y + 0.6]], c); st.line([X + 2.2, y - h * 0.88], [X + 4, y - h * 0.82], p.snow ? '#e4ebef' : 'rgba(214,224,228,.5)', 0.6); st.line([X, y], [X + 2.2, y - h * 0.88], 'rgba(10,14,18,.5)', 0.5); }));
}
/** Four turves leaning together. */
function foot(p: Pen, x: number, y: number): void {
  const st = p.st;
  st.cast([[x - 2.2, y, 0], [x + 2.2, y, 0], [x, y, 5]]);
  const c = lit('#5a4532', p.of(0.8, 1.15));
  st.at(y, () => { st.poly([[x - 2.8, y + 0.4], [x - 0.6, y - 4.6], [x + 0.6, y - 4.2], [x - 1, y + 1]], lit(c, 1.1)); st.poly([[x + 2.8, y + 0.2], [x + 0.6, y - 4.8], [x - 0.4, y - 4.4], [x + 1, y + 1]], lit(c, 0.6)); st.poly([[x - 0.9, y + 1.2], [x - 0.5, y - 3.8], [x + 0.8, y - 3.8], [x + 1, y + 1.3]], lit(c, 0.86)); if (p.snow) st.line([x - 0.8, y - 4.6], [x + 0.8, y - 4.8], '#e4ebef', 1.2); });
}
/** A bread oven: a clay dome on a stone foot. */
function oven(p: Pen, x: number, y: number): void {
  const st = p.st;
  const g = st.g;
  st.cast([[x - 11, y + 2, 0], [x + 11, y + 2, 0], [x - 8, y, 12], [x + 8, y, 12], [x, y, 16], [x, y + 7, 0]]);
  st.at(y + 7, () => {
    const q = g.createLinearGradient(x - 12, y - 12, x + 12, y + 6);
    q.addColorStop(0, '#c5ae88'); q.addColorStop(0.4, '#a58c69'); q.addColorStop(1, '#54442f');
    g.fillStyle = 'rgba(14,10,8,.3)'; g.beginPath(); g.ellipse(x + 0.8, y + 3, 13, 7.6, 0, 0, 7); g.fill();
    g.fillStyle = q;
    g.beginPath(); g.moveTo(x - 11.4, y + 2); g.bezierCurveTo(x - 11.6, y - 8, x - 6, y - 14.4, x, y - 14.4); g.bezierCurveTo(x + 6.6, y - 14.4, x + 11.6, y - 8, x + 11.4, y + 2); g.bezierCurveTo(x + 8, y + 9.6, x - 8, y + 9.6, x - 11.4, y + 2); g.fill();
    for (let i = 0; i < 60; i++) { const t = st.rand() * 6.28; const e = Math.sqrt(st.rand()); const [X, Y] = [x + Math.cos(t) * 10 * e, y - 3 + Math.sin(t) * 9.4 * e]; st.disc(X, Y, 0.5 + st.rand() * 1.3, st.rand() < 0.55 ? 'rgba(50,36,22,.2)' : 'rgba(240,222,184,.15)'); }
    for (const [a, b, c, d] of [[-5, -9, -2, -5], [4, -11, 6, -6], [-8, -3, -6, 1]]) st.line([x + a, y + b], [x + c, y + d], 'rgba(40,26,16,.4)', 0.6);
    for (let i = 0; i < 13; i++) { const t = 0.15 + (i / 12) * 2.84; const [X, Y] = [x + Math.cos(t) * 11.6, y + 1.6 + Math.sin(t) * 6.4]; g.fillStyle = lit(['#8b857a', '#7a756a', '#979082'][i % 3], X < x ? 1 : 0.62); g.beginPath(); g.ellipse(X, Y, 2.2, 1.6, 0, 0, 7); g.fill(); }
    // The mouth, and the soot over it.
    const s = g.createRadialGradient(x - 1.5, y - 2, 1, x - 1.5, y - 2, 8); s.addColorStop(0, 'rgba(16,10,8,.75)'); s.addColorStop(1, 'rgba(16,10,8,0)'); g.fillStyle = s; g.fillRect(x - 10, y - 10, 17, 14);
    for (const [w, c] of [[4.8, '#8d8475'], [3.7, '#120a07']] as [number, string][]) { g.fillStyle = c; g.beginPath(); g.ellipse(x - 1.4, y + 3.6, w, w * 1.6, 0, Math.PI, 0); g.fill(); }
    if (p.snow) { g.fillStyle = 'rgba(226,234,238,.6)'; g.beginPath(); g.ellipse(x + 5, y - 10, 3, 1.4, 0.7, 0, 7); g.fill(); }
  });
}
/** A sunken tub of tan, boarded round. Some have hides steeping. */
function vat(p: Pen, x: number, y: number, w: number, d: number, c: string, full: boolean): void {
  const st = p.st;
  const j = p.of(-0.6, 0.6);
  p.st.block(x + w / 2, y + d / 2, w + 2.4, d + 2.4, 2, { a: j * 0.05, wall: 'board', top: lit('#806a4e', p.of(0.9, 1.1)) });
  const k = p.of(0, 6);
  st.at(y + d + 2.6, () => {
    const q: P2[] = [[x + 0.6, y - 1.2], [x + w - 0.6, y - 1 + j * 0.4], [x + w - 0.6, y + d - 2.6], [x + 0.6, y + d - 2.6 - j * 0.4]];
    const g = st.g.createLinearGradient(0, y - 1, 0, y + d - 2);
    g.addColorStop(0, lit(c, 0.42)); g.addColorStop(0.3, lit(c, 0.85)); g.addColorStop(1, lit(c, 1.12));
    st.poly(q, g);
    st.line([x + 2, y + 2.4], [x + 5.4, y + 2.1], 'rgba(216,206,170,.35)', 0.6); st.line([x + 4 + k * 0.4, y + 4.6], [x + 7 + k * 0.3, y + 4.4], 'rgba(216,206,170,.25)', 0.6);
    if (full) { st.poly([[x + 2, y + 1], [x + 5, y - 0.2], [x + 8.4, y + 0.8], [x + 8.8, y + 3.8], [x + 5.4, y + 5], [x + 2.6, y + 3.8]], lit('#93704c', 0.72)); st.poly([[x + 2.6, y + 1.2], [x + 5, y + 0.3], [x + 7.6, y + 1.2], [x + 5, y + 2.6]], lit('#a5835c', 0.92)); }
  });
}
/** A charcoal clamp: wood under turf and earth, fired from within and let to smoulder. */
function clamp(p: Pen, x: number, y: number, r: number, h: number): void {
  const st = p.st;
  const g = st.g;
  st.cast([...Array.from({ length: 10 }, (_, i): [number, number, number] => [x + Math.cos(i * 0.628) * r, y + Math.sin(i * 0.628) * r * 0.62, 0]), [x - 4, y, h], [x + 4, y, h]]);
  st.at(y + r * 0.55, () => {
    const T = y - h * 0.88;
    const shape = () => { g.beginPath(); g.moveTo(x - r, y); g.bezierCurveTo(x - r * 0.92, y - h * 0.52, x - r * 0.48, T, x, T); g.bezierCurveTo(x + r * 0.5, T, x + r * 0.92, y - h * 0.52, x + r, y); g.bezierCurveTo(x + r * 0.84, y + r * 0.62, x - r * 0.84, y + r * 0.62, x - r, y); g.closePath(); };
    g.fillStyle = 'rgba(8,7,7,.4)'; g.beginPath(); g.ellipse(x + 1, y + 1.4, r + 2, r * 0.6, 0, 0, 7); g.fill();
    const q = g.createLinearGradient(x - r, T, x + r, y);
    q.addColorStop(0, '#6e6249'); q.addColorStop(0.4, '#574a37'); q.addColorStop(1, '#231e19');
    g.fillStyle = q; shape(); g.fill();
    g.save(); shape(); g.clip();
    // Sods laid like slates, singed black where the heat comes through.
    for (let j = 0; j < 9; j++) for (let i = 0; i < 14; i++) {
      const v = (j + 0.5) / 9;
      const u = ((i + (j % 2) / 2) / 13) * 2 - 1;
      const w = r * Math.sqrt(1 - Math.pow(1 - v, 2.1));
      const X = x + u * w; const Y = T + (y - T) * v + (1 - u * u) * r * 0.5 * v;
      const z = st.rand();
      const c = z < 0.3 ? '#5f5b42' : z < 0.8 ? '#564a38' : '#463b30';
      g.fillStyle = lit(c, (0.98 - u * 0.4) * (0.8 + st.rand() * 0.34)); g.beginPath(); g.ellipse(X, Y, 2.3 + st.rand(), 1.5, u * 0.6, 0, 7); g.fill();
      st.line([X - 2, Y + 1.3], [X + 2, Y + 1.4], 'rgba(10,8,8,.45)', 0.6);
    }
    for (const [i, j, s] of [[0, T + 2, 6], [-r * 0.5, y - h * 0.4, 4.6], [r * 0.42, y - h * 0.34, 4], [-r * 0.55, y + 3, 4.4]]) { const k = g.createRadialGradient(x + i, j, 0.4, x + i, j, s); k.addColorStop(0, 'rgba(10,8,8,.95)'); k.addColorStop(0.4, 'rgba(18,14,12,.6)'); k.addColorStop(1, 'rgba(18,14,12,0)'); g.fillStyle = k; g.fillRect(x + i - s, j - s, s * 2, s * 2); }
    g.restore();
  });
}
function stacked(p: Pen, x: number, y: number, r: number): void {
  const st = p.st;
  st.cast([[x - r, y, 0], [x + r, y, 0], [x, y + r * 0.6, 0], [x + r * 0.7, y, 12], [x - r * 0.7, y, 12]]);
  const q = Array.from({ length: 84 }, () => [p.r(), p.r(), p.r()]);
  st.at(y + r * 0.5, () => {
    const n = 42;
    for (let ring = 0; ring < 2; ring++) for (let i = 0; i < n; i++) {
      const t = Math.PI * 1.02 + ((i + ring * 0.5) / n) * Math.PI * 2;
      const far = Math.sin(t) < 0;
      if (far !== (ring === 0)) continue;
      const [a, b, z] = q[i + ring * n];
      const [x0, y0] = [x + Math.cos(t) * r, y + Math.sin(t) * r * 0.62];
      const [x1, y1] = [x + Math.cos(t) * r * 0.52 + a - 0.5, y + Math.sin(t) * r * 0.36 - 10 - b * 2];
      const light = 0.84 - Math.cos(t) * 0.26;
      st.line([x0, y0], [x1, y1], lit('#4a3a2a', light), 2.1);
      st.line([x0 - 0.4, y0], [x1 - 0.4, y1], lit(z < 0.3 ? '#a39a86' : '#80694e', light), 1.2);
    }
    for (let i = 0; i < 24; i++) { const [a, b, z] = q[i]; const t = a * 6.28; const e = Math.sqrt(b) * r * 0.5; st.disc(x + Math.cos(t) * e, y - 11 + Math.sin(t) * e * 0.6, 1.3, '#4a3828'); st.disc(x + Math.cos(t) * e, y - 11.3 + Math.sin(t) * e * 0.6, 1, z < 0.5 ? '#b89c70' : '#a58a60'); }
    st.line([x, y - 9], [x + 0.4, y - 21], '#5a4632', 1.6); st.line([x - 0.4, y - 9], [x, y - 21], '#9a8160', 0.6);
  });
}
/** A collier's cabin: poles leaned together and turfed. */
function cabin(p: Pen, x: number, y: number, r: number, h: number): void {
  const st = p.st;
  const g = st.g;
  st.cast([[x - r, y, 0], [x + r, y, 0], [x, y + r * 0.6, 0], [x, y, h]]);
  st.at(y + r * 0.6, () => {
    const T = y - h * 0.88;
    g.save();
    g.beginPath(); g.moveTo(x - r, y); g.quadraticCurveTo(x - r * 0.4, y - h * 0.5, x, T); g.quadraticCurveTo(x + r * 0.45, y - h * 0.5, x + r, y); g.bezierCurveTo(x + r * 0.7, y + r * 0.64, x - r * 0.7, y + r * 0.64, x - r, y);
    const q = g.createLinearGradient(x - r, 0, x + r, 0); q.addColorStop(0, '#77784c'); q.addColorStop(0.5, '#5b5a3a'); q.addColorStop(1, '#2c2b20'); g.fillStyle = p.snow ? '#ccd6dc' : q; g.fill(); g.clip();
    for (let i = 0; i < 150; i++) { const v = st.rand(); const u = st.rand() * 2 - 1; const X = x + u * r * v; const Y = T + (y - T) * v + (1 - u * u) * r * 0.45 * v; st.line([X, Y], [X + u, Y - 1.8], st.rand() < 0.5 ? 'rgba(150,152,92,.4)' : 'rgba(24,24,12,.35)', 0.6); }
    st.poly([[x - 3.4, y + 6], [x - 0.6, y - 6], [x + 2.6, y + 6]], '#100c0a');
    g.restore();
    for (const [a, b] of [[-2, -3.4], [1.6, -4], [0.2, -4.6]]) st.line([x, T + 2], [x + a, T + b], '#6b563f', 0.9);
  });
  p.smoke(x, y - h * 0.88 - 2, 0.4, true);
}
function net(p: Pen, x: number, y: number, l: number): void {
  const st = p.st;
  for (const k of [0, l / 2, l]) st.rod([x + k, y, 0], [x + k, y, 14 + p.of(-0.6, 0.8)], 0.9, '#6f5a42');
  st.at(y + 0.4, () => {
    const at = (u: number, t: number): P2 => { const sag = Math.abs(Math.sin(u * 6.283)) * 2.4; return [x + u * l, y - 12 + sag + t * (9.6 - sag * 0.4)]; };
    for (let i = 0; i <= 20; i++) { st.line(at(Math.min(1, i / 20), 0), at(Math.max(0, Math.min(1, i / 20 + 0.09)), 1), 'rgba(196,182,146,.5)', 0.4); st.line(at(i / 20, 0), at(Math.max(0, i / 20 - 0.09), 1), 'rgba(170,154,118,.5)', 0.4); }
    for (let i = 0; i < 20; i++) { st.line(at(i / 20, 0), at((i + 1) / 20, 0), '#9c8a66', 0.9); if (i % 3 === 0) st.disc(...at(i / 20, 0), 0.9, '#8a6c48'); }
  });
}
function grave(p: Pen, x: number, y: number): void {
  const st = p.st;
  const [w, h, t] = [p.of(2.8, 4), p.of(5, 7.6), p.of(-0.12, 0.12)];
  const kind = p.r();
  st.cast([[x - w / 2, y, 0], [x + w / 2, y, 0], [x + w / 2, y, h], [x - w / 2, y, h]]);
  st.patch(x + 0.4, y + 3.4, 3, 2.6, p.snow ? '200,208,214' : '84,92,52', 0.6);
  st.at(y, () => {
    const g = st.g;
    const T = y - h * 0.88;
    const shape = (dx: number, c: string) => { g.fillStyle = c; g.beginPath(); g.moveTo(x - w / 2 + dx, y + 0.5); g.lineTo(x - w / 2 + dx + t * h, T + 1.6); g.quadraticCurveTo(x + dx + t * h, T - (kind < 0.5 ? 1.8 : 0.2), x + w / 2 + dx + t * h, T + 1.6); g.lineTo(x + w / 2 + dx, y + 0.5); g.fill(); };
    shape(0.9, lit('#8a857a', 0.45)); shape(0, lit(kind < 0.4 ? '#979184' : '#858478', 0.92));
    st.disc(x + t * h, T + 3, 0.8, 'rgba(126,134,90,.6)');
    if (p.snow) st.line([x - w / 2 + t * h, T + 1.2], [x + w / 2 + t * h, T + 1.2], '#e4ebef', 1.4);
  });
}
function cross(p: Pen, x: number, y: number, z: number, sort: number): void {
  p.st.at(y + sort, () => { const [X, Y] = up([x, y, z]); for (const [d, c] of [[0.5, '#5c4824'], [0, '#c09a52']] as [number, string][]) { p.st.line([X + d, Y + 1], [X + d, Y - 8], c, 1.1); p.st.line([X - 2.8 + d, Y - 5.2], [X + 2.8 + d, Y - 5.2], c, 1.1); } });
}
function spokes(p: Pen, x: number, y: number, r: number): void {
  const st = p.st;
  st.cast([[x - r, y, 0], [x + r, y, 0], [x + r, y, r * 1.6], [x - r, y, r * 1.6]]);
  st.at(y, () => {
    const g = st.g;
    const Y = y - r * 0.88;
    for (const [w, c, d] of [[2.4, '#33271c', 0.7], [1.6, '#8a7050', 0], [0.5, '#b3986f', -0.5]] as [number, string, number][]) {
      g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.ellipse(x + d, Y + d * 0.4, r * 0.9, r * 0.86, 0.1, 0, 7); g.stroke();
      if (d >= 0) for (let i = 0; i < 8; i++) st.line([x + d, Y], [x + d + Math.cos(i * 0.785) * r * 0.86, Y + Math.sin(i * 0.785) * r * 0.82], c, w * 0.62);
    }
    st.disc(x, Y, 1.7, '#55412d'); st.disc(x - 0.3, Y - 0.3, 0.9, '#9a8058');
  });
}
