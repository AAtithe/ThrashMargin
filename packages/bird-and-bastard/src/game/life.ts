/**
 * The life of the place, for show: what people do about their own doors when they are not at work, and the small scenes
 * they make of it. None of it is in the state, nobody here is counted, and nobody here can be chosen. Where and when a
 * scene is set is decided in scene.ts; this says who is in it, what each of them does, and what stands about them.
 *
 * Like people.ts it is a pure function of what is passed in, and with the clock held it makes a picture that is right.
 */
import { SHADE, mix, type Ctx, type P2, type P3, type Season } from './kit';
import { L, WOOD, ball, basket, burst, clamp, ease, frac, hash, key, mid, oval, path, seg, shaft, stance, walking, RAD, type Animal, type Beast, type Guise, type Look, type Person, type Pose, type Put, type Work } from './people';

const TAU = Math.PI * 2;

// ------------------------------------------------------------------------------------------------------- what they do

export type Chore = 'spin' | 'hang' | 'talk' | 'sit' | 'wash' | 'dip' | 'yoke' | 'hoe' | 'feed' | 'rod' | 'crook' | 'bless' | 'heed' | 'hoop' | 'stick' | 'throw' | 'basket' | 'lead';
export const CHORES: ReadonlySet<Chore> = new Set<Chore>(['spin', 'hang', 'talk', 'sit', 'wash', 'dip', 'yoke', 'hoe', 'feed', 'rod', 'crook', 'bless', 'heed', 'hoop', 'stick', 'throw', 'basket', 'lead']);

const LINEN = ['#d8d0bb', '#cfc4a8', '#c3b693', '#b9c0bb', '#a9806a', '#8fa0a6'];

/** One of the small jobs, as people.ts draws any other: how the body is held, and what is in the hands. */
export function chore(o: Person, act: Chore, l: Look, P: Put, phase: number): Work {
  const t = o.t + l.off * 40;
  const at = (p: P3): P2 => P(p[0], p[1], p[2]);
  const going = (o.pace ?? 0) > 0.5;
  const base = (heavy = 0): Pose => (going ? walking(phase, heavy, heavy > 0.3, l.old, o.stretch, 0, l.step, o.slope) : stance({ lean: 0.2 + (l.old ? 0.6 : 0), drop: 0.15, nod: 0.1, fl: [0.6, -1.2, 0], fr: [-0.3, 1.2, 0] }));

  switch (act) {
    case 'spin': {
      // The wool is on the distaff under her arm. The thread grows as the spindle drops, and then she winds it up.
      const u = frac(t / 7.5);
      const drop = u < 0.78 ? ease(u / 0.78) : 1 - ease((u - 0.78) / 0.2);
      const winding = u > 0.8;
      const z = mid(9.4, 1.6, drop);
      const r: P3 = [3.5, 1.5, 12.6 + Math.sin(t * 2.1) * 0.25 + (winding ? Math.sin(t * 9) * 0.35 : 0)];
      const d = shaft(1.9, -2.5, 8.2, 82 * RAD, 0.2);
      return {
        pose: stance({ lean: 0.25, drop: 0.12, l: [2.3, -1.7, 12.2], r, nod: 0.7 + drop * 0.35, look: 0.25, fl: [0.6, -1.1, 0], fr: [-0.2, 1.1, 0], hr: Math.sin(t * 0.5) * 0.35 }),
        tool: g => {
          seg(g, [at(d(-1)), at(d(12))], L(WOOD, 1), 0.5);
          const [x, y] = at(d(11));
          ball(g, x, y, 1.35, 2.2, '#cfc6b0'); seg(g, [[x - 1.2, y + 0.4], [x + 1.2, y - 0.1]], '#8c4a3c', 0.35); seg(g, [[x - 0.9, y - 1.1], [x - 0.2, y - 2.6]], '#e2dac6', 0.35);
        },
        after: g => {
          const h = at(r); const s = P(3.7, 1.5, z);
          seg(g, [h, s], '#e6ddc6', 0.2);
          seg(g, [at([2.3, -1.7, 12.2]), h], '#ddd3ba', 0.22);
          const w = 0.35 + 0.35 * Math.abs(Math.cos(t * 19));
          seg(g, [[s[0], s[1] - 0.4], [s[0], s[1] + 2]], '#8d6c44', 0.38); oval(g, s[0], s[1] + 1.7, 0.6 + w * 0.5, 0.36, '#6d5030'); oval(g, s[0], s[1] + 0.6, w, 0.7, '#ddd3ba');
        },
      };
    }
    case 'hang': {
      // Down to the basket for a piece, and up on her toes to the line with it.
      const u = frac(t / 6.5);
      const [lean, drop, z, f] = key(u, [[0, 0, 0.4, 0.1, 18.6, 2.6], [0.16, 0, 3.6, 2.7, 4.6, 5], [0.28, 0, 3.6, 2.7, 4.2, 5], [0.46, 0, 0.3, 0, 19.2, 3], [0.82, 0, 0.3, 0, 19.5, 3], [1, 0, 0.4, 0.1, 18.6, 2.6]]);
      const wide = u > 0.5 && u < 0.82 ? 1.9 + Math.sin((u - 0.5) * 10) * 0.8 : 1.3;
      const up = u > 0.28 && u < 0.62;
      return {
        pose: stance({ lean, drop, l: [f, -wide, z], r: [f, wide, z + 0.3], nod: lean > 1 ? 1 : -0.7, fl: [0.4, -1.1, lean < 1 ? 0.25 : 0], fr: [0, 1.1, lean < 1 ? 0.25 : 0] }), sleeves: true,
        after: up ? g => { const [a, b] = [P(f, -wide, z), P(f, wide, z)]; const s = Math.sin(t * 5) * 0.5; const c = LINEN[(o.id + Math.floor(t / 6.5)) % 4]; path(g, [a, b, [b[0] + s, b[1] + 6], [(a[0] + b[0]) / 2 + s, (a[1] + b[1]) / 2 + 6.8], [a[0] + s, a[1] + 6]], L(c, 0.95)); } : undefined,
      };
    }
    case 'talk': {
      // One has the word, and then the other. The hands go with it; the one who hears nods.
      const turn = Math.floor(o.t / 4.5) % 2 === (o.id & 1);
      const w = turn ? ease(Math.sin(frac(o.t / 4.5) * Math.PI) * 2) : 0;
      const nod = turn ? 0.1 * Math.sin(t * 6) : 0.55 * Math.max(0, Math.sin(t * 3.4)) ** 6;
      const b = base();
      return { pose: { ...b, hr: Math.sin(t * 0.45) * 0.6, look: -0.12 + Math.sin(t * 0.7) * 0.18, nod: 0.1 + nod, l: l.stand % 2 ? [0.6, -3.1, 10.9] : [2.3, -0.4, 10.8], r: [mid(2.2, 3.6 + Math.sin(t * 4.1) * 0.7, w), mid(0.6, 2.6 + Math.sin(t * 2.9) * 0.8, w), mid(10.6, 13.6 + Math.sin(t * 5.2) * 1.2, w)] } };
    }
    case 'sit': {
      const doze = l.old ? ease(Math.sin(t * 0.21) * 2 - 0.6) : 0;
      const tap = Math.max(0, Math.sin(t * 1.9)) ** 8 * (1 - doze) * 0.7;
      const s: P3 = [4.4, 0.5, 9.4];
      return {
        pose: stance({ hf: -0.4, drop: 5.1, lean: 0.8 + doze * 0.8, l: [s[0], s[1] - 0.6, s[2] - 0.2 + tap], r: [s[0], s[1] + 0.3, s[2] + 0.3 + tap], fl: [4.9, -1.5, 0], fr: [4.2, 1.6, 0], nod: 0.2 + doze * 1.5, look: (1 - doze) * Math.sin(t * 0.33) * 0.7 }),
        after: g => { seg(g, [P(s[0] + 1.6, s[1] + 0.2, 0 + tap), P(s[0], s[1], s[2] + 0.9 + tap)], '#6b4e30', 0.65); seg(g, [P(s[0], s[1] - 0.9, s[2] + 0.9 + tap), P(s[0], s[1] + 0.8, s[2] + 1 + tap)], '#7d5d3b', 0.7); },
      };
    }
    case 'wash': {
      // Kneeling at a flat stone: she beats the cloth, and every few strokes wrings it out.
      const n = Math.floor(t / 1.15);
      const u = frac(t / 1.15);
      const wring = n % 7 > 4;
      const w = wring ? Math.sin(t * 5) : 0;
      const [z, f, lean] = wring ? [8.2 + w * 0.3, 5, 2.4] : key(u, [[0, 0, 6.4, 5.6, 2.6], [0.45, 0, 14.6, 3.8, 1.2], [0.6, 1, 4.6, 6.6, 3.4], [0.72, 0, 4.8, 6.5, 3.3], [1, 0, 6.4, 5.6, 2.6]]);
      return {
        pose: stance({ hf: -1.4, drop: 6.3, lean, l: wring ? [5, -1.5, 8.4 - w * 0.3] : [5.6, -1.7, 3.9], r: [f, 1.4, z], fl: [-4.2, -1.3, 0.2], fr: [-4.4, 1.3, 0.2], nod: 0.9 }), sleeves: true,
        prop: g => { const [x, y] = P(8.6, 0, 1.4); path(g, [[x - 4, y + 0.6], [x - 3, y - 1.4], [x + 2.6, y - 1.7], [x + 4, y + 0.2], [x + 2.8, y + 1.9], [x - 3, y + 2]], '#6e6a62'); path(g, [[x - 4, y + 0.6], [x - 3, y - 1.4], [x + 2.6, y - 1.7], [x + 4, y + 0.2], [x + 1, y + 0.8]], '#a19c90'); if (!wring) { oval(g, x - 0.4, y - 0.4, 2.9, 1.15, L(LINEN[o.id % 6], 0.8)); oval(g, x - 0.7, y - 0.7, 2.3, 0.8, L(LINEN[o.id % 6], 1.05)); seg(g, [[x - 2.4, y - 0.6], [x + 1.4, y - 0.5]], 'rgba(90,80,64,.4)', 0.3); } },
        after: g => {
          if (wring) {
            const [a, b] = [P(5, -1.5, 8.2), P(5, 1.4, z)];
            for (let i = 0; i < 6; i++) { const q = i / 5; oval(g, mid(a[0], b[0], q), mid(a[1], b[1], q) + Math.sin(q * 3.1) * 0.9, 0.85, 0.62, L(LINEN[o.id % 6], i % 2 ? 1.02 : 0.78)); }
            for (let i = 0; i < 4; i++) { const q = frac(t * 2.3 + i / 4); seg(g, [[(a[0] + b[0]) / 2 + (i - 1.5) * 0.5, (a[1] + b[1]) / 2 + 1 + q * 6], [(a[0] + b[0]) / 2 + (i - 1.5) * 0.5, (a[1] + b[1]) / 2 + 1.8 + q * 6]], 'rgba(222,236,240,.8)', 0.25); }
            return;
          }
          const s = shaft(f, 1.4, z, (u < 0.6 ? mid(-10, 40, ease(1 - Math.abs(u - 0.4) * 3)) : -12) * RAD, -0.25);
          seg(g, [at(s(0)), at(s(2.2))], '#8b6b42', 0.6); g.lineCap = 'butt'; seg(g, [at(s(2)), at(s(5.4))], '#a5835a', 1.3); g.lineCap = 'round';
          burst(g, ...P(9, 0.4, 2.6), (u - 0.6) * 1.15, 0.36, 7, n, ['#eaf3f5', '#c5d9de'], { up: 22, side: 22, r: 0.34, floor: 1 });
        },
      };
    }
    case 'dip': {
      const u = frac(t / 9);
      const [lean, drop, z, full] = key(u, [[0, 0, 0.4, 0.2, 6.8, 0], [0.3, 0, 0.4, 0.2, 6.8, 0], [0.42, 0, 4.4, 4.2, 2.4, 0], [0.52, 0, 4.5, 4.3, 1.6, 1], [0.7, 0, 1.2, 0.8, 6.4, 1], [0.97, 0, 0.8, 0.5, 6.7, 1], [1, 0, 0.4, 0.2, 6.8, 0]]);
      const f = mid(1.8, 7, clamp((lean - 0.5) / 3.6));
      return {
        pose: stance({ lean, drop, l: lean > 2.4 ? [f - 1, -1.2, z + 1.6] : [0.8, -2.9, 9.4], r: [f, 1.6, z + 2.6], nod: 0.3 + lean * 0.2, hr: full * -0.5 * (lean < 2 ? 1 : 0) }), sleeves: true,
        after: g => { const [x, y] = P(f + 0.3, 1.8, z - 1.6); pail(g, x, y, full > 0.5, at([f, 1.6, z + 2.6])); if (u > 0.5 && u < 0.72) for (let i = 0; i < 3; i++) { const q = frac(t * 2.6 + i / 3); seg(g, [[x - 1 + i, y + 0.6 + q * 4], [x - 1 + i, y + 1.2 + q * 4]], 'rgba(222,236,240,.75)', 0.25); } },
      };
    }
    case 'yoke': {
      const b = base(0.55);
      const sway = (going ? Math.sin(phase * TAU * 2) * 0.5 : Math.sin(t * 1.1) * 0.15);
      const z = 15.6 - b.drop + b.lag;
      const bar = (g: Ctx) => { const f = b.lean - 0.2; g.beginPath(); g.moveTo(...P(f, -7, z - 0.5)); g.quadraticCurveTo(...P(f, 0, z + 1.3), ...P(f, 7, z - 0.5)); g.strokeStyle = '#6b5033'; g.lineWidth = 1.05; g.stroke(); g.strokeStyle = 'rgba(200,166,116,.6)'; g.lineWidth = 0.3; g.stroke(); };
      const hung = (g: Ctx, side: number) => { const top = P(b.lean - 0.2, side * 6.8, z - 0.5); const [x, y] = P(b.lean + sway * 0.6 - 0.2, side * 7 + sway * 0.35, 3.6); pail(g, x, y, true, top); };
      return { pose: { ...b, l: [b.lean + 0.8, -4.6, 13.2 - b.drop], r: [b.lean + 0.8, 4.6, 13.2 - b.drop], nod: 0.5 }, prop: g => hung(g, P(0, 1, 0)[1] > 0 ? -1 : 1), tool: bar, after: g => hung(g, P(0, 1, 0)[1] > 0 ? 1 : -1) };
    }
    case 'hoe': {
      const u = frac(t / 1.9);
      const [lean, drop, gz, pitch] = key(u, [[0, 0, 2.2, 0.8, 11, -38], [0.38, 0, 0.7, 0.2, 13.4, 4], [0.54, 1, 2.6, 1.1, 9.6, -42], [0.72, 0, 2.1, 0.9, 10, -40], [1, 0, 2.2, 0.8, 11, -38]]);
      const rest = Math.floor(t / 1.9) % 9 > 6;
      const s = rest ? shaft(3.4, 0.6, 13, -86 * RAD, 0) : shaft(3, 0.4, gz, pitch * RAD, 0);
      return {
        pose: rest ? stance({ lean: 1.1, l: s(0), r: s(1.4), nod: -0.2, look: Math.sin(t * 0.8) * 0.6 }) : stance({ lean, drop, l: s(4.4), r: s(-0.4), nod: 0.9 }), sleeves: true,
        tool: g => { const h = s(13); seg(g, [at(s(-1.4)), at(h)], L(WOOD, 1), 0.7); const a = at(h); const b = at([h[0] - 1.2, h[1], h[2] - 1.5]); seg(g, [a, b], '#6d7276', 1.3); seg(g, [[b[0] - 0.7, b[1]], [b[0] + 0.7, b[1]]], '#a8aeb1', 0.5); },
        after: g => { if (!rest) burst(g, ...P(12, 0, 0.8), (u - 0.54) * 1.9, 0.4, 5, Math.floor(t / 1.9), ['#5d4630', '#7a5d40'], { up: 14, side: 10, r: 0.5, floor: 2 }); },
      };
    }
    case 'feed': {
      const u = frac(t / 3.2);
      const [f, r, z] = key(u, [[0, 0, 2.4, -0.7, 11.2], [0.3, 0, 2.2, -0.8, 11.1], [0.42, 0, 0.8, 3, 10.4], [0.54, 1, 5.2, 2.4, 11.8], [0.66, 2, 5, 1.6, 11.4], [0.9, 0, 2.4, -0.7, 11.2], [1, 0, 2.4, -0.7, 11.2]]);
      return {
        pose: stance({ lean: 0.7, drop: 0.3, l: [2.5, -1.7, 10.4], r: [f, r, z], nod: 0.8, twist: (r - 1) * -0.12 }), sleeves: true,
        tool: g => { const [x, y] = P(2.8, -1.4, 9.4); basket(g, x, y + 1.6, 2.3, 2, !!o.near); oval(g, x, y - 0.4, 1.8, 0.6, '#cdb273'); },
        after: g => { const q = (u - 0.54) * 3.2; if (q < 0 || q > 0.42) return; g.fillStyle = '#e2cb8c'; for (let i = 0; i < 9; i++) { const a = mid(0.9, -0.5, i / 8); const d = 5 + q * (12 + hash(i, 4) * 14); const [x, y] = P(Math.cos(a) * d, Math.sin(a) * d, Math.max(0.2, 11.5 + 6 * q - 82 * q * q)); g.fillRect(x, y, 0.5, 0.5); } },
      };
    }
    case 'rod': {
      // Long waiting; then a twitch, a lift to look, and the line laid out again.
      const u = frac(t / 13);
      const [pitch, out, bait] = key(u, [[0, 0, 24, 1, 0], [0.66, 0, 24, 1, 0], [0.7, 1, 62, 0.5, 1], [0.79, 0, 70, 0.32, 1], [0.86, 0, 96, -0.4, 1], [0.92, 1, 22, 1.08, 0.7], [1, 0, 24, 1, 0]]);
      const s = shaft(3.2, 0.3, 9.6, (pitch + Math.sin(t * 1.3) * 0.6) * RAD, 0);
      const tip = s(20);
      return {
        pose: stance({ lean: 0.4, drop: 0.3, l: s(2.8), r: s(-0.6), nod: 0.5, hr: Math.sin(t * 0.3) * 0.5 }),
        after: g => {
          const [a, m, b] = [at(s(-3)), at(s(9)), at(tip)];
          g.beginPath(); g.moveTo(...a); g.lineTo(...m); g.strokeStyle = '#7d6140'; g.lineWidth = 0.55; g.stroke();
          g.beginPath(); g.moveTo(...m); g.quadraticCurveTo(...at(s(15)), b[0], b[1] + 1); g.strokeStyle = '#94774f'; g.lineWidth = 0.32; g.stroke();
          const far = P(8 + 18 * out, 0, bait * 4);
          g.beginPath(); g.moveTo(b[0], b[1] + 1); g.quadraticCurveTo(mid(b[0], far[0], 0.4), mid(b[1], far[1], 0.75), far[0], far[1]); g.strokeStyle = 'rgba(236,232,214,.7)'; g.lineWidth = 0.18; g.stroke();
          if (bait < 0.2) {
            const bite = u > 0.6 && u < 0.67 ? Math.sin(t * 22) * 0.6 : Math.sin(t * 1.7) * 0.2;
            oval(g, far[0], far[1] + bite, 0.5, 0.65, '#b0472f'); oval(g, far[0], far[1] - 0.35 + bite, 0.4, 0.3, '#e9dfc4');
            const q = frac(t / (u > 0.6 ? 0.8 : 2.6)); g.beginPath(); g.ellipse(far[0], far[1] + 0.4, 0.8 + q * 3.4, 0.4 + q * 1.5, 0, 0, TAU); g.strokeStyle = `rgba(228,240,242,${(0.5 * (1 - q)).toFixed(3)})`; g.lineWidth = 0.3; g.stroke();
          }
        },
      };
    }
    case 'crook': case 'stick': {
      const long = act === 'crook';
      const b = base();
      const top = long ? 19.5 : 9.6;
      const h: P3 = going ? [b.lean + 2.4 + Math.cos(phase * TAU) * 1.2, 2.7, long ? 12.4 : 9] : [2.6, 2.6, long ? 12.8 : 9];
      return {
        pose: { ...b, r: h, l: long && !going ? [2.5, 1.6, 11.7] : b.l, look: going ? 0 : Math.sin(t * 0.4) * 0.6 },
        after: g => {
          const f = h[0] + (going ? Math.cos(phase * TAU + 0.6) * 1.4 : 0.6);
          const [a, c] = [P(f, 2.9, going ? 0.4 : 0), P(h[0] - (long ? 0.5 : 0), 2.6, top)];
          seg(g, [a, c], long ? '#8a6c46' : '#6b4e30', 0.55);
          if (long) { g.beginPath(); g.moveTo(...c); g.bezierCurveTo(c[0] - 0.2, c[1] - 2.6, c[0] + 2.6, c[1] - 2.6, c[0] + 1.7, c[1] - 0.2); g.strokeStyle = '#cfc09a'; g.lineWidth = 0.5; g.stroke(); }
        },
      };
    }
    case 'bless': {
      // Hands folded, and now and then one raised over them.
      const w = ease(Math.sin(t * 0.55) * 3 - 1.4);
      const b = base();
      const c = Math.sin(t * 2.2) * w;
      return { pose: { ...b, l: [2.6, -0.5, 11.6], r: [mid(2.7, 3.8, w), mid(0.5, 1.6 + c * 1.1, w), mid(11.8, 16.2 + Math.cos(t * 2.2) * w * 0.8, w)], nod: 0.3 - w * 0.5 }, after: going ? undefined : g => { const [x, y] = P(3.1, -1, 11.4); if (P(1, 0, 0)[1] > -0.2) { path(g, [[x - 1.2, y - 1], [x + 1, y - 1.2], [x + 1.1, y + 0.5], [x - 1.1, y + 0.7]], '#6b2f26'); seg(g, [[x - 1, y + 0.5], [x + 0.9, y + 0.3]], '#e6dcc0', 0.3); } } };
    }
    case 'heed': { const n = ease(Math.sin(t * 0.37) * 3 - 1.2); return { pose: { ...base(), l: [2.4, -0.35, 11], r: [2.5, 0.4, 10.8], nod: 0.2 + n * 0.9, hr: Math.sin(t * 0.4) * 0.4, look: (1 - n) * Math.sin(t * 0.6) * 0.4 } }; }
    case 'hoop': {
      const b = walking(phase, 0, false, false, o.stretch ?? 1.6, 0, l.step);
      const tap = Math.sin(phase * TAU);
      return { pose: { ...b, r: [b.lean + 4.4, 1.4, 11 + tap * 1.4] }, after: g => seg(g, [P(b.lean + 4.2, 1.4, 11 + tap * 1.4), P(b.lean + 8.4, 0.8, 11.6 + tap * 2.4)], '#a5865a', 0.5) };
    }
    case 'throw': {
      const u = frac(o.t / 6);
      const [f, z, lean] = key(u, [[0, 0, 1.6, 9, 0.3], [0.04, 0, -2.4, 14.6, -0.6], [0.075, 1, 4.6, 16.6, 1.2], [0.14, 2, 3, 9, 0.8], [0.7, 0, 2.6, 8.4, 1], [1, 0, 1.6, 9, 0.3]]);
      return { pose: stance({ lean, drop: 0.3, l: [1.2, -2.4, 9.6], r: [f, 1.9, z], fl: [2, -1.2, 0], fr: [-1.6, 1.2, 0], nod: -0.1 }) };
    }
    case 'basket': {
      const b = base(0.15);
      const cloth = LINEN[o.id % 6];
      return { pose: { ...b, l: [1.6 + b.lean, -2.2, 10.8], r: going ? b.r : [2.4, 1.6, 11.6] }, after: g => { const [x, y] = P(b.lean + 1.4, -2.9, 9.6); g.beginPath(); g.ellipse(x, y - 1.4, 1.7, 2, 0, Math.PI, TAU); g.strokeStyle = '#8a6d42'; g.lineWidth = 0.4; g.stroke(); basket(g, x, y + 1.6, 2.1, 2.4, !!o.near); oval(g, x, y - 1, 1.7, 0.7, L(cloth, 1)); } };
    }
    case 'lead': return { pose: { ...base(), r: [3 + base().lean, 2, 11.8], look: Math.sin(t * 0.5) * 0.5 } };
  }
}

function pail(g: Ctx, x: number, y: number, full: boolean, hand: P2): void {
  seg(g, [[x - 1.7, y - 1.9], hand], '#5b4a34', 0.28); seg(g, [[x + 1.7, y - 1.9], hand], '#7c6749', 0.28);
  path(g, [[x - 1.9, y - 2], [x + 1.9, y - 2], [x + 1.5, y + 1.6], [x - 1.5, y + 1.6]], '#5c4329'); path(g, [[x - 1.9, y - 2], [x - 0.1, y - 2], [x - 0.1, y + 1.7], [x - 1.5, y + 1.6]], '#94744a');
  for (const j of [-1, 0.8]) seg(g, [[x - 1.75, y + j], [x + 1.7, y + j]], '#36302a', 0.35);
  oval(g, x, y - 2, 1.9, 0.7, full ? '#7f9ba3' : '#3a2a19'); if (full) seg(g, [[x - 1, y - 2.15], [x + 0.3, y - 2.2]], 'rgba(240,248,250,.75)', 0.25);
}

// ------------------------------------------------------------------------------------------------- the scenes they make

export type SceneKind = 'spin' | 'bench' | 'feed' | 'line' | 'fence' | 'hoop' | 'fetch' | 'hoe' | 'geese' | 'pig' | 'pails' | 'wash' | 'draw' | 'angler' | 'fold' | 'priest' | 'monks' | 'mass' | 'market' | 'packmen';
/** Room each wants on the ground, half across and half deep, and where it may be set: at the door, on the open grass by the house, at the garden behind it, or on the bank of the river. */
export const NEEDS: Record<SceneKind, { w: number; d: number; at: 'door' | 'green' | 'bank' | 'plot' | 'own' }> = {
  spin: { w: 9, d: 5, at: 'door' }, bench: { w: 12, d: 6, at: 'door' }, feed: { w: 14, d: 8, at: 'door' },
  line: { w: 25, d: 9, at: 'green' }, fence: { w: 15, d: 8, at: 'green' }, hoop: { w: 34, d: 21, at: 'green' }, fetch: { w: 32, d: 12, at: 'green' }, hoe: { w: 8, d: 6, at: 'plot' },
  geese: { w: 24, d: 13, at: 'green' }, pig: { w: 13, d: 8, at: 'green' }, pails: { w: 30, d: 8, at: 'green' },
  wash: { w: 12, d: 6, at: 'bank' }, draw: { w: 7, d: 5, at: 'bank' }, angler: { w: 7, d: 5, at: 'bank' },
  fold: { w: 24, d: 11, at: 'own' }, priest: { w: 18, d: 8, at: 'own' }, monks: { w: 18, d: 8, at: 'own' }, mass: { w: 26, d: 12, at: 'own' }, market: { w: 24, d: 10, at: 'own' }, packmen: { w: 33, d: 9, at: 'own' },
};
/** What is done in each season, the commoner things named more than once. Nobody is out in the snow. */
export const DONE: Record<Season, readonly SceneKind[]> = {
  0: ['hoe', 'line', 'fence', 'feed', 'spin', 'hoop', 'fetch', 'draw', 'wash', 'angler', 'geese', 'pails', 'bench', 'pig'],
  1: ['line', 'line', 'bench', 'spin', 'spin', 'fence', 'hoop', 'fetch', 'wash', 'wash', 'angler', 'draw', 'hoe', 'feed', 'geese', 'pails', 'pig'],
  2: ['fence', 'feed', 'feed', 'spin', 'pig', 'pig', 'geese', 'geese', 'pails', 'line', 'hoop', 'fetch', 'draw', 'bench', 'angler'],
  3: [],
};

export interface Extra { person?: Partial<Person> & { as: Guise; x: number; y: number }; beast?: { kind: Beast; x: number; y: number; id: number; roam?: number; flip?: boolean; /** Sitting up on something, so far off the ground. */ up?: number; go?: Animal['go'] }; pony?: { x: number; y: number; dx: number; dy: number; id: number; loads: readonly ('cloth' | 'wool' | 'leather' | 'meal' | null)[] }; /** Things that only stand there: (0, 0) is the middle of the scene. */ prop?: { y: number; draw: (g: Ctx, near: boolean) => void; cast?: (g: Ctx) => void; /** The same at every moment, so one picture of it will do. */ still?: boolean } }

const lie = (g: Ctx, x: number, y: number, w: number, d: number, a = 0.25) => { g.fillStyle = SHADE; g.beginPath(); g.ellipse(x, y, w, d, a, 0, TAU); g.fill(); };
/** The shadow of a pole of this height. */
const pole = (g: Ctx, x: number, y: number, h: number, w = 1) => { g.strokeStyle = SHADE; g.lineWidth = w; g.beginPath(); g.moveTo(x, y); g.lineTo(x + h * 1.04, y + h * 0.34); g.stroke(); };

/**
 * Everybody and everything in a scene, about its middle. `id` settles who they are and how they stand; `t` moves them;
 * `dx, dy` is the way to the water, or to the church door, where the scene has one.
 */
export function extras(kind: SceneKind, id: number, t: number, dx = 0, dy = 1): Extra[] {
  const r = (n: number) => hash(id, n);
  const side = r(1) < 0.5 ? -1 : 1;
  const own = t + r(2) * 60;
  switch (kind) {
    case 'spin': {
      const out: Extra[] = [{ person: { as: 'wife', id, x: 0, y: 0, dx: side * 0.8, dy: 0.6, act: 'spin' } }];
      if (r(3) < 0.4) out.push({ person: { as: 'child', id: id + 7, x: -side * 9, y: 3, dx: side, dy: 0.1, pace: 0 } });
      else out.push({ beast: { kind: 'cat', x: side * 8, y: 3, id, flip: side > 0 } });
      return out;
    }
    case 'bench': {
      const out: Extra[] = [{ prop: { still: true, y: -1, draw: g => bench(g), cast: g => lie(g, 3, 0.6, 11, 2.2, 0.08) } }, { person: { as: 'elder', id, x: -4, y: 0.4, dx: side * 0.72, dy: 0.7, act: 'sit' } }];
      if (r(3) < 0.45) out.push({ person: { as: r(4) < 0.5 ? 'elder' : 'wife', id: id + 11, x: 5, y: 0.6, dx: -0.72, dy: 0.7, act: 'sit' } });
      else out.push({ beast: { kind: 'cat', x: 5.5, y: 0, up: 4.4, id, flip: true } });
      return out;
    }
    case 'feed': return [{ person: { as: r(5) < 0.7 ? 'wife' : 'child', id, x: -side * 7, y: -1, dx: side, dy: 0.35, act: 'feed' } }, ...[0, 1, 2, 3].map((i): Extra => ({ beast: { kind: 'hen', x: side * (4 + i * 3.6), y: 4 - (i % 2) * 5, id: id * 5 + i, roam: 0.6 } }))];
    case 'line': return [
      { prop: { y: -3, draw: (g, near) => washing(g, id, own, near), cast: g => { pole(g, -23, -3, 17); pole(g, 23, -4, 17); g.beginPath(); g.moveTo(-4, 2.4); g.lineTo(21, 1.6); g.lineTo(25, 5); g.lineTo(3, 5.6); g.fill(); } } },
      { prop: { still: true, y: 3.6, draw: (g, near) => { basket(g, side * 5.4, 4, 3.4, 3, near); oval(g, side * 5.4, 0.7, 2.7, 1.1, '#cbc1a6'); oval(g, side * 5.4 - 0.5, 0.3, 1.8, 0.7, '#e2dac4'); }, cast: g => lie(g, side * 5.4 + 2.4, 4.2, 4.4, 1.5) } },
      { person: { as: 'wife', id, x: side * 12, y: 1.5, dx: -side * 0.75, dy: -0.65, act: 'hang' } },
    ];
    case 'fence': return [
      { prop: { still: true, y: 0.4, draw: g => hurdle(g, id), cast: g => { for (const i of [-10, 0, 10]) pole(g, i, 0.4, 8, 1.2); } } },
      { person: { as: r(4) < 0.6 ? 'wife' : 'man', id: id * 2, x: -5, y: -4.5, dx: 0.6, dy: 0.8, act: 'talk' } },
      { person: { as: r(5) < 0.5 ? 'wife' : r(5) < 0.8 ? 'man' : 'elder', id: id * 2 + 1, x: 4.5, y: 6.5, dx: -0.75, dy: -0.35, act: 'talk' } },
      ...(r(6) < 0.4 ? [{ beast: { kind: 'cat' as const, x: 9.5, y: 0.6, up: 9.2, id, flip: true } }] : []),
    ];
    case 'hoop': {
      // Round and round the green after it, one with the stick and one trying to catch up.
      const a = own * 1.5 * side;
      const on = (q: number) => { const e = a - side * q; return { x: Math.cos(e) * 27, y: Math.sin(e) * 15 + Math.sin(e * 2) * 1.6, dx: -Math.sin(e) * 27 * side, dy: Math.cos(e) * 15 * side }; };
      const hoop = on(-0.42);
      const run = (q: number, act: Chore | null, i: number): Extra => ({ person: { as: 'child', id: id + i, ...on(q), walk: (own * 1.5 * 21.5) / 1.75 + i * 7, act, pace: 1, stretch: 1.75 } });
      return [
        { prop: { y: hoop.y, draw: g => { const w = Math.max(0.18, Math.abs(hoop.dx) / Math.hypot(hoop.dx, hoop.dy)); const z = 3.7 + Math.abs(Math.sin(own * 6)) * 0.4; g.beginPath(); g.ellipse(hoop.x, hoop.y - z, 3.5 * w, 3.5, 0, 0, TAU); g.strokeStyle = '#5f4528'; g.lineWidth = 0.95; g.stroke(); g.strokeStyle = '#b8955f'; g.lineWidth = 0.4; g.stroke(); const s = own * 7 * side; seg(g, [[hoop.x + Math.cos(s) * 3.5 * w, hoop.y - z + Math.sin(s) * 3.5], [hoop.x + Math.cos(s) * 2.9 * w, hoop.y - z + Math.sin(s) * 2.9]], '#e6d2a4', 0.5); }, cast: g => pole(g, hoop.x, hoop.y, 7, 0.8) } },
        run(0, 'hoop', 0), run(0.75 + 0.12 * Math.sin(own * 0.7), null, 3),
        ...(r(7) < 0.4 ? [{ person: { as: 'wife' as const, id: id + 9, x: 0, y: -1, dx: 0.2, dy: 1, pace: 0, act: 'heed' as const } }] : []),
      ];
    }
    case 'fetch': {
      // A stick thrown for the dog, who goes out for it and brings it home.
      const u = frac(t / 6);
      const fly = clamp((u - 0.07) / 0.09);
      const back = u > 0.36;
      const px = side * (u < 0.08 ? -14 : !back ? mid(-14, 24, ease((u - 0.08) / 0.24)) : mid(24, -12, ease((u - 0.38) / 0.34)));
      const goes = (u > 0.09 && u < 0.33) || (u > 0.4 && u < 0.7);
      const way = back && u < 0.72 ? -side : side;
      return [
        { person: { as: 'child', id, x: -side * 24, y: 0, dx: side, dy: 0.12, act: 'throw' } },
        { beast: { kind: 'dog', x: px, y: 2 + Math.sin(u * TAU) * 3, id, go: { dx: way, dy: 0.1, walk: (ease((u - 0.08) / 0.24) * 38 + ease((u - 0.38) / 0.34) * 36) / 1.9, pace: goes ? 1 : 0, run: goes } } },
        ...(u > 0.07 && u < 0.38 ? [{ prop: { y: 3, draw: (g: Ctx) => { const x = side * mid(-20, 25, fly); const y = 2 - Math.sin(fly * Math.PI) * 14 - (1 - fly) * 10; const a = fly < 1 ? u * 60 : 0.4; seg(g, [[x - Math.cos(a) * 1.9, y - Math.sin(a) * 1.9], [x + Math.cos(a) * 1.9, y + Math.sin(a) * 1.9]], '#7a5a36', 0.6); } } }] : []),
      ];
    }
    case 'hoe': return [{ person: { as: r(4) < 0.5 ? 'wife' : 'man', id, x: 0, y: 0, dx, dy, act: 'hoe' } }];
    case 'geese': return [
      { person: { as: r(4) < 0.7 ? 'child' : 'wife', id, x: -side * 17, y: 2, dx: side, dy: 0.2, act: 'crook' } },
      ...[0, 1, 2, 3, 4].slice(0, 3 + Math.floor(r(5) * 3)).map((i): Extra => ({ beast: { kind: 'goose', x: side * (-3 + i * 5.6), y: (i % 2 ? 5 : -5) + r(i + 9) * 3, id: id * 7 + i, roam: 0.7 } })),
    ];
    case 'pig': return [{ beast: { kind: 'pig', x: 2, y: 2, id, roam: 0.8 } }, r(4) < 0.6 ? { person: { as: 'child', id, x: -side * 12, y: -3, dx: side, dy: 0.4, act: 'stick' } } : { beast: { kind: 'pig', x: -9, y: -4, id: id + 3, roam: 0.6 } }];
    case 'pails': {
      // To and fro with the yoke, setting down for a rest at either end.
      const T = 15;
      const u = frac(own / T);
      const k = u < 0.4 ? ease(u / 0.4) : u < 0.5 ? 1 : u < 0.9 ? 1 - ease((u - 0.5) / 0.4) : 0;
      const pace = (u > 0.02 && u < 0.38) || (u > 0.52 && u < 0.88) ? 1 : 0;
      const out = u < 0.45;
      return [{ person: { as: r(4) < 0.8 ? 'wife' : 'man', id, x: (k - 0.5) * 46 * side, y: (k - 0.5) * 12, dx: (out ? 1 : -1) * side, dy: (out ? 0.34 : -0.34), walk: (out ? k : 2 - k) * 46, pace, act: 'yoke' } }];
    }
    case 'wash': return [{ person: { as: 'wife', id, x: -5.5, y: 0, dx: dx + 0.1, dy, act: 'wash' } }, { person: { as: 'wife', id: id + 5, x: 7, y: 1, dx: dx - 0.2, dy, act: 'wash' } }, { prop: { still: true, y: -4, draw: (g, near) => { basket(g, 1, -5 * (dy < 0 ? -1 : 1), 3.2, 2.8, near); oval(g, 1, -5 * (dy < 0 ? -1 : 1) - 3, 2.6, 1.1, '#d2c8ae'); }, cast: g => lie(g, 3.4, -4.6 * (dy < 0 ? -1 : 1), 4, 1.4) } }];
    case 'draw': return [{ person: { as: r(4) < 0.7 ? 'wife' : 'child', id, x: 0, y: 0, dx, dy, act: 'dip' } }];
    case 'angler': return [{ person: { as: r(4) < 0.4 ? 'child' : r(4) < 0.7 ? 'elder' : 'man', id, x: 0, y: 0, dx, dy, act: 'rod' } }, { prop: { still: true, y: -3, draw: (g, near) => basket(g, -dy * 6 + 0.1, -dx * 2 - 1, 2.1, 2.4, near) } }];
    case 'fold': return [
      { person: { as: r(4) < 0.4 ? 'elder' : 'man', id, x: -side * 12, y: 0, dx: side, dy: 0.35, act: 'crook' } },
      { beast: { kind: 'dog', x: -side * 3, y: 4, id: id * 3 + 1, roam: 0.7 } },
      ...[0, 1, 2].map((i): Extra => ({ beast: { kind: 'sheep', x: side * (7 + i * 7), y: (i % 2 ? -4 : 4), id: id * 5 + i, roam: 0.7 } })),
    ];
    case 'priest': case 'monks': {
      const n = kind === 'monks' ? 2 : 1;
      const T = 26;
      const u = frac(own / T);
      const k = u < 0.4 ? u / 0.4 : u < 0.5 ? 1 : u < 0.9 ? 1 - (u - 0.5) / 0.4 : 0;
      const goes = u < 0.4 || (u > 0.5 && u < 0.9);
      const way = u < 0.45 || u > 0.95 ? 1 : -1;
      return Array.from({ length: n }, (_, i): Extra => ({ person: { as: kind === 'monks' ? 'monk' : 'priest', id: id + i, x: (k - 0.5) * 22 - i * 7 * way, y: i * 3.4, dx: way, dy: 0.1, walk: (way > 0 ? k : 2 - k) * 30, pace: goes ? 1 : 0, act: 'heed' } }));
    }
    case 'mass': {
      const who: Guise[] = ['wife', 'man', 'elder', 'wife', 'child', 'man', 'wife'];
      return [
        { person: { as: 'priest', id, x: -3, y: -8, dx: 0.1, dy: 1, act: 'bless' } },
        ...who.slice(0, 5 + Math.floor(r(4) * 3)).map((as, i): Extra => { const x = (i % 4 - 1.5) * 8 + (i > 3 ? 4 : 0) + (r(i + 20) - 0.5) * 2; return { person: { as, id: id + i * 3 + 1, x, y: 0.5 + Math.floor(i / 4) * 4.4 + r(i + 30), dx: -x * 0.03, dy: -1, act: 'heed' } }; }),
      ];
    }
    case 'market': return [
      { person: { as: 'wife', id: id * 2, x: -13, y: 2, dx: 0.9, dy: 0.3, act: 'basket' } }, { person: { as: 'man', id: id * 2 + 1, x: -4, y: 3, dx: -0.9, dy: 0.2, act: 'talk' } },
      { person: { as: 'wife', id: id * 2 + 3, x: 12, y: -2, dx: -0.4, dy: 0.9, act: r(3) < 0.5 ? 'basket' : 'talk' } }, { person: { as: 'child', id: id * 2 + 5, x: 18, y: 1, dx: -0.8, dy: 0.5, pace: 0 } },
      ...(r(6) < 0.5 ? [{ beast: { kind: 'dog' as const, x: 3, y: 8, id: id * 3, roam: 0.5 } }] : []),
    ];
    case 'packmen': return [
      // As many ponies as there is room for, which is told in `dx`.
      ...[0, 1, 2].slice(0, dx).map((i): Extra => ({ pony: { x: (i - (dx - 1) / 2) * 23, y: (i % 2) * 4 - 3, dx: 0.96, dy: 0.2, id: id + i * 3, loads: ([['cloth', 'leather'], ['meal', 'wool'], ['leather', 'cloth']] as const)[i] } })),
      { person: { as: 'packman', id, x: dx * 11.5 + 3, y: 2, dx: 0.6, dy: 0.8, act: 'stick' } }, { person: { as: 'packman', id: id + 5, x: -9, y: 10, dx: 0.7, dy: 0.6, act: 'talk' } }, { person: { as: 'man', id: id + 8, x: 3, y: 12, dx: -0.8, dy: 0.1, act: 'talk' } },
    ];
  }
}

// --------------------------------------------------------------------------------------------------- what stands about

function bench(g: Ctx): void {
  for (const x of [-9, 9]) { seg(g, [[x, 0.6], [x + (x < 0 ? -0.6 : 0.6), -4]], '#4b3823', 1.3); seg(g, [[x - 0.4, 0.6], [x - 0.5, -3.8]], '#7a5d3b', 0.4); }
  path(g, [[-11, -3.4], [11, -3.6], [11.3, -5.2], [-10.7, -5]], '#a08057'); path(g, [[-11, -3.4], [11, -3.6], [11, -2.5], [-11, -2.3]], '#654a2c');
  seg(g, [[-9.6, -4.4], [4, -4.6]], 'rgba(88,62,34,.55)', 0.25); seg(g, [[-2, -4], [10, -4.2]], 'rgba(226,198,146,.5)', 0.25);
}
function hurdle(g: Ctx, id: number): void {
  for (let i = -4; i < 5; i++) { const x = i * 3.4; const h = 8.6 + hash(id, i + 9) * 1.6; seg(g, [[x, 1], [x + 0.2, -h]], i % 2 ? '#6f5638' : '#5d472e', 0.9); seg(g, [[x - 0.25, 0.6], [x - 0.1, -h + 0.4]], 'rgba(196,166,116,.55)', 0.28); }
  for (let j = 0; j < 5; j++) for (let i = -4; i < 4; i++) { const x = i * 3.4; const y = -1.2 - j * 1.6; const c = (i + j) % 2 ? '#8b6e48' : '#6d5436'; seg(g, [[x, y], [x + 1.7, y + ((i + j) % 2 ? -0.5 : 0.5)], [x + 3.4, y]], c, 0.7); }
}
/** Linen on a line between two poles, each piece hanging from its top and lifting at its foot. */
function washing(g: Ctx, id: number, t: number, near: boolean): void {
  for (const [x, y] of [[-23, 0], [23, -1]]) { seg(g, [[x, y], [x + 0.4, y - 16.5]], '#59442c', 1.3); seg(g, [[x - 0.35, y], [x, y - 16.3]], '#957548', 0.45); seg(g, [[x - 1, y - 17.4], [x + 0.3, y - 15.6], [x + 1.8, y - 17.6]], '#6e5436', 0.8); }
  const at = (u: number): P2 => [mid(-22.6, 23.4, u), mid(-16, -17, u) + Math.sin(u * Math.PI) * 2.2];
  g.beginPath(); for (let i = 0; i <= 12; i++) { const p = at(i / 12); if (i) g.lineTo(...p); else g.moveTo(...p); } g.strokeStyle = '#cbbd96'; g.lineWidth = 0.35; g.stroke();
  let u = 0.07;
  for (let i = 0; i < 6 && u < 0.88; i++) {
    const w = 0.09 + hash(id, i + 40) * 0.075;
    const long = 5.6 + hash(id, i + 50) * 4;
    const c = LINEN[Math.floor(hash(id, i + 60) * 5.4)];
    const [a, b] = [at(u), at(u + w)];
    const blow = (q: number) => 1 + Math.sin(t * 1.7 - u * 5 + q) * 0.9 + Math.sin(t * 3.3 + i + q * 2) * 0.35;
    const shirt = hash(id, i + 70) < 0.35;
    const foot: P2[] = [0, 0.33, 0.66, 1].map(q => [mid(a[0], b[0], q) + blow(q * 1.6), mid(a[1], b[1], q) + long + Math.sin(t * 1.7 - u * 5 + q * 4) * 0.45]);
    if (shirt) for (const [p, s] of [[a, -1], [b, 1]] as [P2, number][]) path(g, [p, [p[0] + s * 2.2 + blow(0) * 0.4, p[1] + 3.2], [p[0] + s * 0.9 + blow(0) * 0.4, p[1] + 4], [p[0] - s * 0.4, p[1] + 2]], L(c, 0.8));
    path(g, [a, b, ...[...foot].reverse()], L(c, 0.92));
    path(g, [a, [mid(a[0], b[0], 0.4), mid(a[1], b[1], 0.4)], foot[1], foot[0]], L(c, 1.1));
    u += w + 0.02 + hash(id, i + 80) * 0.03;
    if (!near) continue;
    seg(g, [[mid(a[0], b[0], 0.62), a[1] + 0.8], [foot[2][0] - 0.2, foot[2][1] - 0.4]], L(c, 0.68), 0.45);
    seg(g, foot, L(mix(c, '#6b5a40', 0.3), 0.85), 0.25);
    for (const p of [a, b]) seg(g, [[p[0], p[1] - 0.7], [p[0], p[1] + 0.8]], '#7a5c36', 0.4);
  }
}
