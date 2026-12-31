/**
 * Men under arms, as people.ts draws any other man: how each holds himself, and what is in his hands. Billmen in quilted
 * jacks with a hook on a pole, archers with a bow as tall as themselves, and border horse with a lance and a steel cap
 * on a fell pony: what a Cumbrian dale could put out in the years after 1350, and no more.
 *
 * Whose they are is told three ways: the dye of the jack, the band across it, and the banner in front. A carrier wears
 * undyed linen and no hat of iron, so nobody is mistaken for one.
 *
 * Like people.ts it is a pure function of what is passed in, and with the clock held it makes a picture that is right.
 */
import { mix, stream, type Ctx, type P2, type P3 } from './kit';
import type { Arm } from '../sim/types';
import { L, RAD, WOOD, burst, clamp, ease, frac, hash, key, mid, oval, path, puff, seg, shaft, stance, walking, type Look, type Person, type Pose, type Put, type Work } from './people';

export type Drill = 'guard' | 'brace' | 'loose' | 'hold' | 'strike' | 'reel' | 'fall' | 'lie' | 'kneel' | 'cheer' | 'flee' | 'torch' | 'bucket' | 'ram' | 'warm' | 'shade' | 'charge';
export const DRILLS: ReadonlySet<string> = new Set<Drill>(['guard', 'brace', 'loose', 'hold', 'strike', 'reel', 'fall', 'lie', 'kneel', 'cheer', 'flee', 'torch', 'bucket', 'ram', 'warm', 'shade', 'charge']);
/** `house` is 0 for yours, 1 to 3 for a neighbour's, 4 for the border clans, and past that the companies of a field battle (field/dress.ts). */
export interface Armed {
  /** `pike` is a hired man with one, `arms` a man at arms in his harness, and `gun` one of a gun's crew, who has only a rammer or a match. */
  arm: Arm | 'arms' | 'gun' | 'pike';
  house: number;
  /** He carries the banner, and nothing else. The cloth is drawn by whoever knows the wind. */
  lead?: boolean;
  /** A horseman who has got down. */
  foot?: boolean;
  /** A horseman in full harness on a great horse, and not a dalesman on his pony. */
  plate?: boolean;
  /** A footman of the wars of the roses, in a sallet and not the broad iron hat of a hundred years before. */
  late?: boolean;
  /** A dalesman shooting on a holy day, in his own clothes. */
  plain?: boolean;
}

/** The dye of each house's jacks, the band across them, and the border clans' own leather. field/dress.ts puts others after them. */
export const COAT = ['#3d6fc0', '#a83c2b', '#c99527', '#d8cfb4', '#6a5138'];
export const SASH = ['#f0e8d2', '#ecd9a6', '#2e2a26', '#8f2f2c', ''];
/** Plate, as it is worn and not as it hangs in a hall: oiled, scoured with sand, and grey. */
const PLATE = '#97a2a8';
/** Where the top of a banner's pole is above its bearer's feet. */
export const POLE = 33;

/** How a man under arms is dressed, over what he would have worn anyway. */
export function harness(l: Look, id: number, a: Armed): Look {
  if (a.plain) return { ...l, bag: true };
  const q = stream(id * 5309 + a.house * 17 + a.arm.length);
  const wild = a.house === 4;
  const steel = q();
  const iron = a.arm === 'arms' || !!a.plate;
  return {
    ...l, woman: false, gown: false, apron: false, scapular: false, wimple: false, old: false,
    // A year in the rain takes something out of any dye.
    coat: mix(COAT[a.house], wild ? '#4a3a2c' : '#8b7f6c', q() * (wild ? 0.7 : 0.16)), hood: wild ? mix('#7a6a4e', '#54483c', q()) : mix(COAT[a.house], '#3c352c', 0.42),
    hose: iron ? PLATE : wild || a.arm === 'horse' ? '#4b3726' : l.hose, jack: true, sash: SASH[a.house] || undefined, bag: a.arm === 'bow', plate: iron,
    cap: iron || (a.late && steel < (a.arm === 'bill' || a.arm === 'pike' ? 0.8 : a.arm === 'horse' ? 1 : 0.5)) ? 'sallet' : a.arm === 'horse' ? 'steel' : a.lead ? 'kettle' : a.arm === 'bill' ? (steel < 0.72 ? 'kettle' : steel < 0.86 ? 'hood' : 'hair') : steel < 0.3 ? 'kettle' : steel < 0.8 ? 'hood' : 'hair',
    beard: q() < (wild ? 0.9 : 0.5), stout: l.stout * 1.07, size: 0.99 + q() * 0.06, off: l.off,
  };
}

// ------------------------------------------------------------------------------------------------- what is in the hand

type At = (n: number) => P3;
const to2 = (P: Put) => (p: P3): P2 => P(p[0], p[1], p[2]);
/** A bill: ash pole, a hooked blade the length of a forearm, a spike above it and another behind. */
function bill(g: Ctx, P: Put, s: At, butt: number, head: number, side: P3): void {
  const at = to2(P);
  const e = (n: number, w: number): P2 => { const p = s(n); return at([p[0] + side[0] * w, p[1] + side[1] * w, p[2] + side[2] * w]); };
  seg(g, [e(butt, 0), e(head, 0)], '#4e3a26', 1.05);
  seg(g, [e(butt, 0), e(head, 0)], L(WOOD, 1.12), 0.6);
  path(g, [e(head - 1, -0.35), e(head - 0.4, 0.9), e(head + 2.2, 1.5), e(head + 3.4, 2.7), e(head + 3.7, 0.9), e(head + 3, -0.5)], '#4f565b');
  path(g, [e(head - 0.2, 0.5), e(head + 2.3, 0.9), e(head + 3.5, 2.4), e(head + 2.6, 1.6), e(head - 0.4, 1)], '#c9d0d3');
  seg(g, [e(head + 3, 0.1), e(head + 6.3, 0.2)], '#8d979c', 0.65);
  seg(g, [e(head + 0.8, -0.2), e(head + 1.4, -2)], '#8d979c', 0.55);
}
/** A poleaxe: shorter than a bill and heavier, a blade before, a hammer behind and a spike above. */
function poleaxe(g: Ctx, P: Put, s: At, butt: number, head: number, side: P3): void {
  const at = to2(P);
  const e = (n: number, w: number): P2 => { const p = s(n); return at([p[0] + side[0] * w, p[1] + side[1] * w, p[2] + side[2] * w]); };
  const h = head - 2.4;
  seg(g, [e(butt, 0), e(h, 0)], '#33281e', 1.2);
  seg(g, [e(butt, 0), e(h, 0)], L(WOOD, 0.9), 0.55);
  seg(g, [e(h - 3.6, 0), e(h, 0)], '#aab4b9', 0.7);
  path(g, [e(h - 0.3, 0), e(h - 1.1, 2.7), e(h + 1.7, 2.7), e(h + 0.9, 0)], '#59636a');
  path(g, [e(h, 0.4), e(h - 0.7, 2.6), e(h + 1.6, 2.6), e(h + 0.7, 0.4)], '#dfe5e8');
  seg(g, [e(h + 0.3, -0.2), e(h + 0.3, -1.9)], '#6c777d', 1.25);
  seg(g, [e(h + 0.8, 0), e(h + 4.4, 0)], '#c5cdd1', 0.65);
}
/** Whatever a man on foot holds in both hands: a bill, a poleaxe, or the sponge of a gun. */
function pole(a: Armed): typeof bill { return a.arm === 'arms' || (a.plate && a.foot) ? poleaxe : a.arm === 'gun' ? sponge : a.arm === 'pike' ? pike : bill; }
/** A pike: three times as long as the man, and drawn at less, or nobody could see past it. */
function pike(g: Ctx, P: Put, s: At, butt: number, head: number): void {
  const at = to2(P);
  const n = head + 13;
  seg(g, [at(s(butt - 1)), at(s(n))], '#3f3122', 1); seg(g, [at(s(butt - 1)), at(s(n))], L(WOOD, 1.22), 0.55);
  seg(g, [at(s(n)), at(s(n + 2.6))], '#5b646a', 1); seg(g, [at(s(n + 0.4)), at(s(n + 2.6))], '#dfe5e7', 0.5);
}
/** A rammer: a staff with a head of wet sheepskin. */
function sponge(g: Ctx, P: Put, s: At, butt: number, head: number): void {
  const at = to2(P);
  seg(g, [at(s(butt)), at(s(head))], '#4e3a26', 1.05); seg(g, [at(s(butt)), at(s(head))], L(WOOD, 1.1), 0.6);
  seg(g, [at(s(head - 0.4)), at(s(head + 2.6))], '#8d8474', 2); seg(g, [at(s(head)), at(s(head + 2.2))], '#c6bda9', 1);
}
/** A lance: eleven feet of ash with a leaf of steel on it. */
function lance(g: Ctx, P: Put, s: At, butt: number, head: number): void {
  const at = to2(P);
  seg(g, [at(s(butt)), at(s(head))], '#4e3a26', 1); seg(g, [at(s(butt)), at(s(head))], L(WOOD, 1.18), 0.55);
  const [a, b, c] = [at(s(head)), at(s(head + 3.4)), at(s(head + 1.2))];
  seg(g, [a, b], '#5b646a', 0.9); seg(g, [a, c], '#c5cdd1', 1.15); seg(g, [c, b], '#dfe5e7', 0.4);
}
/** A bow bent by so much, `up` along the stave and `on` toward the mark; the string meets the hand when it is drawn. */
function bow(g: Ctx, P: Put, grip: P3, up: P3, on: P3, bend: number, hand: P3 | null): void {
  const p = (u: number, f: number): P2 => P(grip[0] + up[0] * u + on[0] * f, grip[1] + up[1] * u + on[1] * f, grip[2] + up[2] * u + on[2] * f);
  const n = 9.4 - bend * 1.1;
  const back = -1.3 - bend * 3;
  const [a, z] = [p(n, back), p(-n, back)];
  for (const [c, w] of [['#4a2f18', 1.15], ['#c08a4a', 0.65]] as const) { g.beginPath(); g.moveTo(...a); g.quadraticCurveTo(...p(n * 0.62, 0.6 + bend * 0.4), ...p(0, 0.3)); g.quadraticCurveTo(...p(-n * 0.62, 0.6 + bend * 0.4), ...z); g.strokeStyle = c; g.lineWidth = w; g.stroke(); }
  seg(g, hand ? [a, P(hand[0], hand[1], hand[2]), z] : [a, z], 'rgba(238,230,206,.85)', 0.28);
}
/** An arrow by its point: a bodkin of iron at one end and a grey goose at the other. */
export function shaftOf(g: Ctx, tip: P2, dx: number, dy: number, k = 1): void {
  const n = Math.hypot(dx, dy) || 1;
  const [ux, uy] = [(dx / n) * k, (dy / n) * k];
  const end: P2 = [tip[0] - ux * 8, tip[1] - uy * 8];
  seg(g, [tip, end], '#5a4326', 0.75 * k); seg(g, [tip, end], '#e0cb9c', 0.42 * k);
  seg(g, [[tip[0] - ux * 6, tip[1] - uy * 6], end], '#f1ede2', 1.15 * k);
}

// ------------------------------------------------------------------------------------------------ marching and standing

/** Walking or standing with no work in hand: the weapon goes where it is least trouble. `pose` is how he would stand without it. */
export function bear(o: Person, l: Look, P: Put, pose: Pose): Work {
  const a = o.arms!;
  const at = to2(P);
  if (a.lead) {
    // Both hands to the pole, and the foot of it in a socket at his belt.
    const s = shaft(2.6 + pose.lean * 0.5, 0.4, 9 - pose.drop, 87 * RAD, 0);
    return { pose: { ...pose, l: s(5.4), r: s(1.4) }, tool: g => { seg(g, [at(s(-1.5)), at(s(POLE - 9))], '#4a3825', 1.2); seg(g, [at(s(-1.5)), at(s(POLE - 9))], '#b59a6c', 0.7); } };
  }
  if (a.arm === 'bow' || a.plain) {
    const g0: P3 = [pose.l[0] * 0.7 + 0.8, -2.9, 10.4 - pose.drop];
    return { pose: { ...pose, l: g0 }, tool: g => bow(g, P, g0, [0.34, 0, 0.94], [0.94, 0, -0.34], 0, null) };
  }
  const slope = clamp(o.slope ?? 0, -1, 1);
  const s = shaft(2.9 + pose.lean, 2.3, 13.2 - pose.drop, (128 + slope * 6) * RAD, 0.12);
  return { pose: { ...pose, r: s(0) }, tool: g => pole(a)(g, P, s, -4.6, 10.6, [0.62, 0, 0.78]) };
}

/** Every seventh man or so does a thing a little otherwise; each time he does it is told apart by its number. */
const PACE: Partial<Record<Drill, number>> = { strike: 1.55, loose: 3.4, cheer: 1.9, torch: 3.2, bucket: 2.4, ram: 2.6 };
/** Seconds from the start of a shot until the string is let go, and how long a whole one takes, for whoever draws the arrow. */
export const LOOSED = 0.6;
export const shotTime = (off: number): number => PACE.loose! * (0.94 + off * 0.12);
/** The moment at which a man is just so far through this, the `n`th time he does it: for whoever keeps pictures of it. */
export const momentOf = (act: Drill, off: number, n: number, u: number, riding = false): number => (n + u - off * 7) * (riding && act !== 'loose' ? 1.9 : PACE[act] ?? 1) * (0.94 + off * 0.12);
/** Which shot an archer is at, and how far through it. */
export function shot(o: Person, off: number): { n: number; u: number; T: number } { const T = shotTime(off); const q = o.t / T + off * 7; return { n: Math.floor(q), u: frac(q), T }; }

export function drill(o: Person, act: Drill, l: Look, P: Put, phase: number): Work {
  const at = to2(P);
  const a = o.arms ?? { arm: 'bill' as Arm, house: 0, plain: true };
  const breath = Math.sin(o.t * 1.6 + l.off * 9);
  const going = (o.pace ?? 0) > 0.5;
  const T = (PACE[act] ?? 1) * (0.94 + l.off * 0.12);
  const q = o.t / T + l.off * 7;
  const u = frac(q);
  const n = Math.floor(q);
  const luck = hash(n, o.id);
  const archer = a.arm === 'bow';

  switch (act) {
    case 'guard': {
      // At ease with the pole planted, and his eye on the ground before him; some lean on it.
      const w = Math.floor(o.t / 4.1 + l.off * 11);
      const look = mid((hash(w, o.id) - 0.5) * 1.5, (hash(w + 1, o.id) - 0.5) * 1.5, ease((frac(o.t / 4.1 + l.off * 11) - 0.75) / 0.2));
      const over = l.stand % 2 ? 0.7 : -0.5;
      const base = stance({ lean: 0.2 + breath * 0.05, drop: 0.15, hr: over, look, nod: 0, fl: [1, -1.6, 0], fr: [-0.7, 1.7, 0] });
      if (a.lead) return bear(o, l, P, base);
      if (archer) { const s: P3 = [2.2, -2.8, 9.6]; return { pose: { ...base, l: s, r: [0.7, 2.5, 10.6 + breath * 0.1] }, tool: g => bow(g, P, s, [0.06, 0, 1], [1, 0, -0.06], 0, null) }; }
      const lean = l.stand === 2 ? 82 : 88;
      const s = shaft(2.6, 2.7, 0, lean * RAD, 0);
      return { pose: { ...base, r: s(12.2 + breath * 0.1), l: l.stand === 2 ? s(10) : [0.8, -2.6, 9.6] }, tool: g => pole(a)(g, P, s, 0, 16.6, [1, 0, 0]) };
    }
    case 'brace': {
      // Feet apart, knees bent, the point low and forward. An archer behind the line keeps an arrow on the string.
      if (archer) return shoot(o, l, P, 0.12 + 0.02 * breath, false);
      const s = shaft(3.6, 0.6, 9.4 - breath * 0.12, (20 + hash(o.id, 3) * 12 + breath) * RAD, -0.05);
      return { pose: stance({ hf: 0.5, drop: 1.9, lean: 1.7 + breath * 0.08, twist: 0.7, l: s(4.4), r: s(-1.4), fl: [3.6, -1.7, 0], fr: [-3.3, 1.9, 0], nod: 0.3 }), tool: a.lead ? undefined : g => pole(a)(g, P, s, -5, 11.4, [0.3, 0, 0.95]) };
    }
    case 'charge': {
      // At a run with the point down. Nobody runs far so: it is heavy work.
      const pose = walking(phase, 0.15, false, false, o.stretch ?? 1.8, 0, l.step, o.slope);
      if (a.lead || archer) return bear(o, l, P, { ...pose, lean: pose.lean + 0.8 });
      const s = shaft(3 + pose.lean, 1, 10.4 - pose.drop, (12 + hash(o.id, 3) * 16) * RAD, -0.08);
      return { pose: { ...pose, lean: pose.lean + 0.8, l: s(4.4), r: s(-1.6), nod: 0.2 }, tool: g => pole(a)(g, P, s, -5, 11.4, [0.3, 0, 0.95]) };
    }
    case 'loose': { const { u: v } = shot(o, l.off); return shoot(o, l, P, v, true); }
    case 'hold': return shoot(o, l, P, 0.46, false);
    case 'strike': {
      if (archer) { // His bow slung, he goes in with a short sword and a buckler.
        const [lean, gf, gz, pitch, drop] = key(u, [[0, 0, 0.8, 1.2, 13, 100, 0.6], [0.3, 0, 0, 0, 17, 128, 0.2], [0.46, 1, 2.2, 5, 10.6, 6, 1.4], [0.6, 0, 2, 4.8, 10, 0, 1.4], [1, 0, 0.8, 1.2, 13, 100, 0.6]]);
        const s = shaft(gf, 1.4, gz, pitch * RAD, -0.1);
        return { pose: stance({ lean, drop, l: [3.6, -2, 12.4], r: s(0), fl: [2.8, -1.6, 0], fr: [-2.5, 1.7, 0], twist: lean * 0.4 }), tool: g => { const b = P(4.4, -2.1, 12.4); oval(g, b[0], b[1], 1.7, 1.9, '#4f565b'); oval(g, b[0] - 0.2, b[1] - 0.2, 1.2, 1.4, '#8d979c'); oval(g, b[0] - 0.3, b[1] - 0.3, 0.5, 0.55, '#d3dadc'); seg(g, [at(s(0.6)), at(s(7.8))], '#59626a', 0.95); seg(g, [at(s(0.8)), at(s(7.6))], '#d8dfe1', 0.42); seg(g, [at([s(0.5)[0], 0.4, s(0.5)[2]]), at([s(0.5)[0], 2.4, s(0.5)[2]])], '#6b5030', 0.6); } };
      }
      // He hews, or thrusts, or takes a blow on the staff, and no telling which.
      const kind = luck < 0.46 ? 0 : luck < 0.8 ? 1 : 2;
      const k = kind === 0
        ? key(u, [[0, 0, 0.3, 1.4, 1.3, 2.6, 10, 40], [0.34, 0, -0.3, 0.6, -0.4, 1, 15.6, 112], [0.4, 0, -0.4, 0.5, -0.6, 0.8, 15.8, 116], [0.54, 1, 1.4, 2.2, 3, 4.6, 9.4, -6], [0.66, 0, 1.4, 2.1, 2.9, 4.5, 9.2, -8], [1, 0, 0.3, 1.4, 1.3, 2.6, 10, 40]])
        : kind === 1
          ? key(u, [[0, 0, 0.3, 1.6, 1.4, 3, 10, 22], [0.36, 0, -0.9, 1.8, 0.4, 0, 10.4, 14], [0.5, 1, 2.3, 2.4, 3.4, 6.4, 11.6, 10], [0.6, 0, 2.2, 2.3, 3.2, 6, 11.4, 11], [1, 0, 0.3, 1.6, 1.4, 3, 10, 22]])
          : key(u, [[0, 0, 0.3, 1.4, 1.3, 2.6, 10, 40], [0.3, 0, -0.6, 1.6, -0.4, 2.4, 14.4, 74], [0.42, 2, -1.8, 2.4, -1.2, 1.4, 13.6, 82], [0.7, 0, -1.3, 1.6, 0, 2, 12, 66], [1, 0, 0.3, 1.4, 1.3, 2.6, 10, 40]]);
      const [hf, drop, lean, gf, gz, pitch] = k;
      const s = shaft(gf, 0.4, gz, pitch * RAD, 0);
      const since = (u - (kind === 2 ? 0.4 : kind ? 0.5 : 0.54)) * T;
      return {
        pose: stance({ hf, drop, lean, twist: lean * 0.2, l: s(4.6), r: s(-1), fl: [3 + hf * 0.4, -1.6, 0], fr: [-2.9 + hf * 0.5, 1.8, 0], nod: 0.3 }),
        tool: a.lead ? undefined : g => pole(a)(g, P, s, -5, 11.4, [Math.sin(pitch * RAD) * 0.94, 0, -Math.cos(pitch * RAD) * 0.94]),
        // Iron on iron: a few sparks, gone at once, and dust from the heels.
        after: g => { const h = at(s(13)); burst(g, h[0], h[1], since, 0.26, 4, o.id * 31 + n, ['#ffe9a8', '#fff6da', '#f0b45a'], { up: 20, side: 26, r: 0.34, fall: 60 }); if (since > 0 && since < 0.7 && luck > 0.5) puff(g, -2 - since * 3, -0.6 - since * 3, 1.4 + since * 5, '176,156,120', 0.34 - since * 0.45); },
      };
    }
    case 'reel': {
      // Knocked back on his heels, an arm flung out, and a hand to where it hurts.
      const v = clamp((o.since ?? 0.5) / 0.9);
      const [hf, lean, drop, arm] = key(v, [[0, 0, 0, 0.6, 0.4, 0], [0.3, 2, -2.2, -2, 1.4, 1], [0.62, 0, -2.6, -0.4, 2.4, 0.7], [1, 0, -2, 1.4, 1.8, 0.2]]);
      return { pose: stance({ hf, lean, drop, l: [mid(1.6, -1, arm) + hf, mid(-2.6, -6, arm), mid(10, 15.6, arm)], r: [1.8 + hf + lean * 0.6, 0.6, 12 - drop], fl: [0.6, -1.7, 0], fr: [-3.9, 1.6, 0], nod: -lean * 0.3 }) };
    }
    case 'fall': case 'lie': {
      const v = act === 'lie' ? 1 : clamp((o.since ?? 1) / 1.05);
      // The knees go first. How he comes down is settled by who he is, and draw() lays him over.
      const [hf, lean, drop, arm] = key(v, [[0, 0, 0, 0.4, 0.4, 0], [0.24, 0, -0.7, -1.2, 1.8, 1], [0.55, 1, 0.3, 0.6, 3.6, 0.8], [1, 2, 0, 0.3, 1.2, 0.5]]);
      const bent = hash(o.id, 9);
      return { pose: stance({ hf, lean, drop, l: [mid(1.4, -1.6 + bent * 5, v), mid(-2.6, -4.6 + arm, arm), mid(10, 13 + bent * 4, arm)], r: [mid(1.4, 2.6 - bent * 4, v), mid(2.6, 3.8, arm), mid(10, 9 + bent * 5, arm)], fl: [mid(1.6, 0.6 + bent * 2.4, v), -1.5, v * bent * 2], fr: [mid(-1.6, -0.6, v), 1.9, v * (1 - bent) * 1.6], nod: v * 0.6, look: (bent - 0.5) * 1.6 }) };
    }
    case 'kneel': {
      // On one knee by a man who is down, with a hand under his head.
      const s = Math.sin(o.t * 1.1 + l.off * 8);
      return { pose: stance({ hf: -0.4, drop: 5.4, lean: 3.1 + s * 0.2, l: [6.4, -1.8, 3.4 + s * 0.3], r: [6.8, 1.6, 2.6], fl: [3.6, -1.6, 0], fr: [-3.6, 1.7, 0.4], nod: 1.5, look: s * 0.2 }) };
    }
    case 'cheer': {
      const up = Math.sin(Math.PI * clamp(u * 1.5)) ** 0.7;
      const s = shaft(1.6, 2.6, 13.4 + up * 5, (84 + Math.sin(q * 6.28) * 5) * RAD, 0.1);
      const pose = stance({ drop: 0.7 - up * 0.9, lean: -0.2 - up * 0.4, l: [1.4, -3.4 - up, 11 + up * 7.4 * (luck < 0.6 ? 1 : 0.2)], r: s(0), fl: [0.8, -1.8, 0], fr: [-0.7, 1.8, 0], nod: -0.6 * up });
      if (!o.arms) return { pose };
      if (a.lead) return bear(o, l, P, pose);
      if (archer) return { pose, tool: g => bow(g, P, s(0), [0.1, 0, 0.99], [0.99, 0, -0.1], 0, null) };
      return { pose, tool: g => pole(a)(g, P, s, -7, 9.4, [1, 0, 0]) };
    }
    case 'flee': {
      // All he thinks of is his legs; now and then he looks behind him. The banner is thrown down with the rest.
      const pose = walking(phase, 0, false, false, Math.max(1.7, o.stretch ?? 1.7), o.rush ?? 0, l.step, o.slope);
      const back = Math.max(0, Math.sin(o.t * 1.3 + l.off * 20)) ** 3;
      pose.lean += 1.2; pose.look = back * 1.9; pose.nod = 0.4;
      return { pose };
    }
    case 'torch': {
      // Round his head once to bring it to a flame, and away up into the thatch.
      const [lean, f, r, z] = key(u, [[0, 0, 0, 1.6, 2.6, 14.6], [0.22, 0, -0.4, -1.4, 3.6, 18], [0.36, 0, -0.9, -2.6, 2.8, 17], [0.47, 1, 1.9, 4.6, 1, 18.2], [0.6, 0, 1.4, 3, 1.6, 11], [0.8, 0, 0.2, 1, 2.4, 9], [1, 0, 0, 1.6, 2.6, 14.6]]);
      const held = u < 0.46 || u > 0.86;
      return {
        pose: stance({ lean, drop: 0.7, l: [2, -2.8, 11], r: [f, r, z], fl: [2.6, -1.5, 0], fr: [-2.3, 1.6, 0], nod: -0.4 }),
        after: held ? g => { const h = P(f, r, z); const e = P(f + 1, r + 0.4, z + 4.6); seg(g, [h, e], '#5a4028', 0.9); const w = Math.sin(o.t * 13 + l.off * 9) * 0.5; for (const [k, c] of [[1, 'rgba(214,92,26,.75)'], [0.6, '#ffce6a']] as const) { g.fillStyle = c; g.beginPath(); g.moveTo(e[0] - 1.5 * k, e[1] + 0.4); g.quadraticCurveTo(e[0] - 1.7 * k, e[1] - 2.4 * k, e[0] + w + 0.9 * k, e[1] - 5.2 * k); g.quadraticCurveTo(e[0] + 2 * k, e[1] - 2 * k, e[0] + 1.5 * k, e[1] + 0.4); g.fill(); } } : undefined,
      };
    }
    case 'bucket': {
      if (going) { const pose = walking(phase, 0.5, false, l.old, o.stretch, o.rush, l.step, o.slope); pose.r = [0.6, 3.1, 8]; return { pose, tool: g => pail(g, P(0.7, 3.2, 7.4), true) }; }
      const [lean, f, z, tip] = key(u, [[0, 0, 0.6, 1.6, 8, 0], [0.26, 0, -0.4, -2.6, 9.6, 0.1], [0.42, 1, 1.9, 5.6, 14.4, 1], [0.58, 0, 1.4, 4.6, 11, 0.9], [1, 0, 0.6, 1.6, 8, 0]]);
      return {
        pose: stance({ lean, drop: 0.8, l: [f + 0.6, -0.9, z - 1], r: [f, 1.2, z + 0.6], fl: [2.7, -1.5, 0], fr: [-2.4, 1.6, 0], nod: -0.2, twist: -lean * 0.3 }), sleeves: true,
        tool: g => pail(g, P(f + 0.8, 0.4, z - 0.6), u < 0.4 || u > 0.8, tip),
        after: g => { const w = (u - 0.4) * T; if (w > 0 && w < 0.75) { const [x, y] = P(8, 0, 15); for (let i = 0; i < 9; i++) { const v = 0.6 + hash(i, o.id) * 0.6; const [px, py] = P(8 + w * 32 * v, (hash(i, 7) - 0.5) * 6 * w * 2, 15 + w * 26 * v - w * w * 34); void x; void y; oval(g, px, py, 1.1 - w * 0.6, 0.9 - w * 0.5, i % 3 ? 'rgba(178,206,216,.8)' : 'rgba(236,246,248,.9)'); } } },
      };
    }
    case 'ram': {
      // Four or six to the beam: back together, and in.
      const b = ramAt(o.t);
      return { pose: stance({ hf: b * 1.6, lean: 1.4 + b * 1.7, drop: 1.4, l: [3 + b * 2, -2, 8.6], r: [3 + b * 2, 2, 8.6], fl: [3.2, -1.5, 0], fr: [-3, 1.6, 0], nod: 0.5 }) };
    }
    case 'warm': {
      // Down on his hams at the fire, hands out to it.
      const s = Math.sin(o.t * 0.7 + l.off * 9);
      return { pose: stance({ hf: -0.6, drop: 6, lean: 1.9 + s * 0.15, l: [4.4, -1.5, 8 + s * 0.4], r: [4.6, 1.5, 7.8 - s * 0.3], fl: [2.6, -1.8, 0], fr: [1.4, 1.9, 0], nod: 0.6, look: s * 0.6 }) };
    }
    case 'shade': {
      // The watchman, with a hand over his eyes, turning slowly from one end of the dale to the other.
      const s = Math.sin(o.t * 0.35 + l.off * 9);
      const up = ease(Math.sin(o.t * 0.23 + l.off * 5) * 3 + 1.2);
      return { pose: stance({ lean: 0.1, drop: 0.1, look: s * 1.1, nod: -0.3, l: [0.8, -2.6, 9.2], r: [mid(0.8, 2.7, up), mid(2.6, 0.9, up), mid(9, 17.9, up)], fl: [0.7, -1.4, 0], fr: [-0.4, 1.4, 0] }) };
    }
  }
}
function pail(g: Ctx, [x, y]: P2, full: boolean, tip = 0): void {
  g.save(); g.translate(x, y); g.rotate(tip * 1.1);
  path(g, [[-1.6, -0.4], [1.6, -0.4], [1.2, 2.7], [-1.2, 2.7]], '#5c4329'); path(g, [[-1.6, -0.4], [-0.1, -0.4], [-0.1, 2.7], [-1.2, 2.7]], '#94744a');
  oval(g, 0, -0.4, 1.6, 0.6, full ? '#8fb0ba' : '#33241a');
  g.restore();
}
/** How far forward a ram is, -1 drawn back to 1 at the door. Everybody at it keeps one time. */
export const ramAt = (t: number): number => { const u = frac(t / 2.6); return key(u, [[0, 0, 0], [0.45, 0, -1], [0.6, 1, 1], [0.68, 2, 0.6], [1, 0, 0]])[0]; };

/** Nock, raise, draw to the ear, loose; then another out of the bag. `live` false holds him where he is. */
function shoot(o: Person, l: Look, P: Put, u: number, live: boolean): Work {
  // Toward a line of men he aims high, toward a mark close by nearly level.
  const aim = (o.aim ?? 0.42) * ease((u - 0.2) / 0.2) * (1 - ease((u - 0.8) / 0.18));
  const draw = u < LOOSED ? ease((u - 0.32) / 0.2) : 0;
  const up = ease((u - 0.14) / 0.2) * (1 - ease((u - 0.8) / 0.18));
  const [c, s] = [Math.cos(aim), Math.sin(aim)];
  const grip: P3 = [mid(3.4, 6 * c + 0.2, up), -0.9, mid(9.2, 14.6 + 5.4 * s, up)];
  const hand: P3 = [mid(mid(2.6, grip[0] - 1, clamp(u / 0.14)), grip[0] - c * mid(1.6, 7.4, draw), up), mid(1.4, 0.4, up), mid(mid(8.4, 9.4, clamp(u / 0.14)), grip[2] - s * mid(1.6, 7.4, draw) + 0.2, up)];
  // After it, the hand flies back past the ear.
  const past = live && u >= LOOSED ? ease((u - LOOSED) / 0.04) * (1 - ease((u - 0.7) / 0.14)) : 0;
  const h: P3 = [mid(hand[0], -2.4, past), mid(hand[1], 2.4, past), mid(hand[2], 15.4, past)];
  const on: P3 = [mid(0.8, c, up), 0, mid(-0.6, s, up)];
  const stave: P3 = [mid(0.6, -s, up), 0, mid(0.8, c, up)];
  return {
    pose: stance({ lean: mid(0.5, -0.5 - s * 1.2, up), drop: 0.3, hf: -0.2, twist: 0.7 * up, l: grip, r: h, fl: [2.9, -1.4, 0], fr: [-2.5, 1.7, 0], nod: -s * 0.5, look: -0.15 * up }),
    tool: g => {
      bow(g, P, grip, stave, on, draw, past > 0 || u > LOOSED ? null : u > 0.1 ? hand : null);
      if (u > 0.08 && u < LOOSED) { const [a, b] = [P(hand[0], hand[1], hand[2]), P(hand[0] + on[0] * 8.6, hand[1] * 0.4 - 0.7, hand[2] + on[2] * 8.6)]; shaftOf(g, b, b[0] - a[0], b[1] - a[1], 0.95); }
    },
  };
}

// ----------------------------------------------------------------------------------------------------------- the horse

/** A rider's body and lance, in his own space: his seat is where a man's hips would be. */
export function seated(o: Person, act: Drill | null, l: Look, P: Put, phase: number, pace: number): Work {
  const a = o.arms!;
  const at = to2(P);
  const bob = Math.sin(phase * Math.PI * 4) * 0.4 * pace;
  const T = 1.9 * (0.94 + l.off * 0.12);
  const u = frac(o.t / T + l.off * 7);
  const pose = stance({ lean: 0.6 + pace * 0.4 + ((o.stretch ?? 1) - 1) * 1.2 + bob * 0.4, drop: 0.2 - bob, l: [3.2, -0.8, 11 - bob], r: [2.4, 2.7, 11.4], fl: [1.6, -3.7, 3.4], fr: [1.6, 3.7, 3.4], nod: 0.1, look: act === 'guard' || !act ? Math.sin(o.t * 0.5 + l.off * 9) * 0.6 : 0 });
  if (act === 'flee') { pose.lean += 1.8; pose.look = Math.max(0, Math.sin(o.t * 1.3 + l.off * 20)) ** 3 * 2; return { pose }; }
  if (act === 'strike' || act === 'brace' || act === 'charge') {
    // The lance comes down under his arm, and goes in with the weight of the horse.
    const push = act === 'strike' ? key(u, [[0, 0, 0, 0], [0.36, 0, -1.4, 0], [0.5, 1, 3.4, 1], [0.62, 0, 2.6, 1], [1, 0, 0, 0]]) : [0, 0];
    const s = shaft(2 + push[0], 2.4, 11.6, (4 - push[1] * 7) * RAD, -0.08);
    pose.lean += 0.8 + push[0] * 0.4; pose.r = s(0);
    return { pose, tool: g => lance(g, P, s, -7, 16) };
  }
  if (act === 'cheer') { const up = Math.sin(Math.PI * clamp(u * 1.5)) ** 0.7; const s = shaft(1.4, 3, 13 + up * 4.6, 82 * RAD, 0.1); pose.r = s(0); return { pose, tool: g => lance(g, P, s, -7, 15) }; }
  if (a.lead) { const s = shaft(2, 2.4, 9, 86 * RAD, 0); pose.r = s(4); return { pose, tool: g => { seg(g, [at(s(-3)), at(s(POLE - 10))], '#4a3825', 1.2); seg(g, [at(s(-3)), at(s(POLE - 10))], '#b59a6c', 0.7); } }; }
  // At rest the butt is in the stirrup and the point sways above them all.
  const s = shaft(1.8, 3.3, 4.6, (84 + bob * 3) * RAD, 0.06);
  pose.r = s(7);
  return { pose, tool: g => lance(g, P, s, -1.6, 21) };
}
