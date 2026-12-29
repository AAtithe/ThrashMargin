/**
 * What each sound is made of, for sound.ts. Everything is built by the Web Audio API at the moment it plays: struck
 * things are a few tones that die at their own rates with a grain of noise for the blow, moving things are noise through
 * a filter that moves, and throats are a buzz through the shape of a mouth. No recording is used or imitated.
 *
 * Nothing here knows about the game. Each voice is given somewhere to go (`out`), a time, and says when it is over; the
 * same code plays in the page and in an OfflineAudioContext (scripts/look/sound.html), which is how the levels are set.
 */

export type SoundKind =
  // Work, heard where it is done.
  | 'axe' | 'fell' | 'saw' | 'pick' | 'anvil' | 'mallet' | 'spade' | 'scythe' | 'paddle' | 'stocks' | 'loom' | 'bellows' | 'cast'
  // Beasts, and the beasts of the air.
  | 'sheep' | 'cow' | 'hen' | 'dog' | 'pony' | 'songbird' | 'chaffinch' | 'cuckoo' | 'pigeon' | 'curlew' | 'rook'
  // What has happened.
  | 'chapel' | 'built' | 'begun' | 'sold' | 'come' | 'gone' | 'account' | 'refused' | 'order'
  // War.
  | 'horn' | 'alarmbell' | 'feet' | 'hooves' | 'bow' | 'clash' | 'gates'
  // A field of battle: many at once.
  | 'volley' | 'shock' | 'charge' | 'shout' | 'cheer' | 'gun';

/** The noises everything is cut from, made once for a context. */
export interface Noises { white: AudioBuffer; pink: AudioBuffer; crackle: AudioBuffer }

/** Seconds of each, none a multiple of another, so two that run together never come round together. */
export function makeNoises(c: BaseAudioContext): Noises {
  const rate = c.sampleRate;
  const fill = (long: number, put: (d: Float32Array) => void): AudioBuffer => { const b = c.createBuffer(1, Math.floor(long * rate), rate); put(b.getChannelData(0)); return b; };
  const white = fill(2.9, d => { for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; });
  // Less in it the higher it goes, as in water and air (three leaky sums, after Kellet's economy filter).
  const pink = fill(7.3, d => {
    let [a, b, e] = [0, 0, 0];
    const at = () => { const w = Math.random() * 2 - 1; a = 0.99765 * a + w * 0.099046; b = 0.963 * b + w * 0.2965164; e = 0.57 * e + w * 1.0526913; return (a + b + e + w * 0.1848) * 0.16; };
    for (let i = 0; i < 4000; i++) at();
    for (let i = 0; i < d.length; i++) d[i] = at();
    // What would have come after the end is run into the beginning, so there is no click where it comes round.
    const n = Math.floor(rate * 0.06);
    for (let i = 0; i < n; i++) { const k = i / n; d[i] = d[i] * Math.sqrt(k) + at() * Math.sqrt(1 - k); }
  });
  // Small snaps at no regular time: sticks in a fire, and drops off the leaves.
  const crackle = fill(5.3, d => {
    let at = 0;
    while (at < d.length - 900) {
      const k = Math.random() ** 3 * 0.9 + 0.06;
      const die = 0.965 + Math.random() * 0.025;
      for (let i = 0, v = k; i < 800; i++, v *= die) d[at + i] += (Math.random() * 2 - 1) * v;
      at += Math.floor(rate * (0.008 - Math.log(1 - Math.random()) * 0.045));
    }
  });
  return { white, pink, crackle };
}

/** One sounding of one thing. Keeps count of its own sources, so that the last to stop can take the whole of it down. */
export class Voice {
  end: number;
  private left = 0;
  constructor(readonly c: BaseAudioContext, readonly n: Noises, readonly out: GainNode, readonly t: number, /** Of pitch, about 1. */ readonly k: number, private readonly over: () => void) { this.end = t; }

  private run(s: AudioScheduledSourceNode, from: number, to: number, offset?: number): void {
    this.left++;
    s.onended = () => { s.disconnect(); if (!--this.left) this.over(); };
    if (offset === undefined) s.start(from); else (s as AudioBufferSourceNode).start(from, offset);
    s.stop(to);
    this.end = Math.max(this.end, to);
  }
  /** Up to `v` in `up` seconds and away to nothing over `down`. */
  private env(at: number, v: number, up: number, down: number): GainNode {
    const g = this.c.createGain();
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(v, at + up);
    g.gain.setTargetAtTime(0, at + up, down / 4.6);
    g.connect(this.out);
    return g;
  }
  filter(type: BiquadFilterType, f: number, q = 0.7, into: AudioNode = this.out): BiquadFilterNode {
    const b = this.c.createBiquadFilter();
    b.type = type; b.frequency.value = f; b.Q.value = q;
    b.connect(into);
    return b;
  }
  /** Something struck: `[pitch, how loud, how long it rings]` for each of its tones. */
  struck(at: number, v: number, tones: readonly (readonly [number, number, number])[]): void {
    for (const [f, a, d] of tones) {
      const o = this.c.createOscillator();
      o.frequency.value = f * this.k;
      o.connect(this.env(this.t + at, v * a, 0.0015, d));
      this.run(o, this.t + at, this.t + at + 0.004 + d * 1.25);
    }
  }
  /** A tone that goes from one pitch to another. */
  slide(at: number, v: number, type: OscillatorType, f: readonly number[], long: number, up = 0.01, into?: AudioNode, /** How far through it begins to go. */ hold = 0.6): OscillatorNode {
    const o = this.c.createOscillator();
    o.type = type;
    const t = this.t + at;
    o.frequency.setValueAtTime(f[0] * this.k, t);
    f.slice(1).forEach((x, i) => o.frequency.linearRampToValueAtTime(x * this.k, t + (long * (i + 1)) / (f.length - 1)));
    const g = this.c.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(v, t + up);
    g.gain.setValueAtTime(v, t + Math.max(up, long * hold));
    g.gain.linearRampToValueAtTime(0, t + long);
    o.connect(g);
    g.connect(into ?? this.out);
    this.run(o, t, t + long + 0.02);
    return o;
  }
  /** Something heavy brought down: a tone that drops as it dies, and is gone almost as it comes. */
  drop(at: number, v: number, f: number, to: number, long: number, type: OscillatorType = 'sine'): void {
    const o = this.c.createOscillator();
    const t = this.t + at;
    o.type = type;
    o.frequency.setValueAtTime(f * this.k, t);
    o.frequency.exponentialRampToValueAtTime(to * this.k, t + long * 0.5);
    o.connect(this.env(t, v, 0.003, long));
    this.run(o, t, t + long * 1.25);
  }
  /** Noise through a filter that may move, swelling for `up` seconds and dying over `down`. */
  puff(at: number, v: number, type: BiquadFilterType, f: number | readonly [number, number], q: number, up: number, down: number, of: keyof Noises = 'white'): void {
    const t = this.t + at;
    const s = this.c.createBufferSource();
    s.buffer = this.n[of];
    s.loop = true;
    const [a, b] = typeof f === 'number' ? [f, f] : f;
    const w = this.filter(type, a * this.k, q, this.env(t, v, up, down));
    if (b !== a) { w.frequency.setValueAtTime(a * this.k, t); w.frequency.exponentialRampToValueAtTime(b * this.k, t + up + down * 0.7); }
    s.connect(w);
    this.run(s, t, t + up + down * 1.25, Math.random() * (s.buffer!.duration - 0.1));
  }
  /** A wavering, for a throat or a loose tooth: `depth` either way of what it is given. */
  waver(p: AudioParam, rate: number, depth: number, at: number, long: number, type: OscillatorType = 'sine'): void {
    const o = this.c.createOscillator();
    const g = this.c.createGain();
    o.type = type;
    o.frequency.value = rate;
    g.gain.value = depth;
    o.connect(g);
    g.connect(p);
    this.run(o, this.t + at, this.t + at + long);
  }
  /** A throat: a buzz shaped by a mouth, which is two or three places it lets through. Gives the place the buzz goes in. */
  mouth(shape: readonly (readonly [number, number, number])[]): GainNode {
    const g = this.c.createGain();
    for (const [f, q, v] of shape) { const e = this.c.createGain(); e.gain.value = v; e.connect(this.out); g.connect(this.filter('bandpass', f * this.k, q, e)); }
    return g;
  }
}

const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T,>(a: readonly T[]): T => a[Math.floor(Math.random() * a.length)];

/** Things sticking and slipping: a tree going over, a gate on its pins. Quickens or slows from `gap` to `to` seconds a slip. */
function creak(v: Voice, at: number, long: number, gap: number, to: number, f: number, loud: number): void {
  for (let t = 0, i = 0; t < long && i < 26; i++) {
    const k = t / long;
    v.puff(at + t, loud * (0.5 + 0.5 * k) * rnd(0.6, 1), 'bandpass', f * (1 + k * 0.35) * rnd(0.94, 1.06), 7, 0.002, 0.05);
    t += (gap + (to - gap) * k) * rnd(0.75, 1.25);
  }
}
/** A plucked gut string, for what has happened: the reeve's own small harp. */
function string(v: Voice, at: number, f: number, loud: number, long = 1.1): void {
  v.struck(at, loud, [[f, 1, long], [f * 2.003, 0.42, long * 0.55], [f * 3.01, 0.2, long * 0.3], [f * 4.03, 0.08, long * 0.16]]);
  v.puff(at, loud * 0.12, 'bandpass', 1500, 1, 0.001, 0.02);
}
const tap = (v: Voice, at: number, loud: number, f = 420) => { v.struck(at, loud, [[f, 0.7, 0.07], [f * 2.27, 0.4, 0.045], [f * 3.9, 0.14, 0.025]]); v.puff(at, loud * 0.5, 'lowpass', 1900, 0.7, 0.001, 0.025); };
const thud = (v: Voice, at: number, loud: number, f: number, long: number) => { v.drop(at, loud, f * 1.35, f * 0.7, long); v.puff(at, loud * 0.5, 'lowpass', f * 5, 0.7, 0.003, long * 0.5, 'pink'); };
/** A bell of the shape churches have: hum, prime, a minor third over it, fifth, octave and what lies above. */
const bell = (v: Voice, at: number, f: number, loud: number, long: number) => v.struck(at, loud, [[f / 2, 0.5, long], [f, 0.55, long * 0.72], [f * 1.19, 0.42, long * 0.55], [f * 1.5, 0.16, long * 0.4], [f * 2, 0.6, long * 0.42], [f * 2.52, 0.14, long * 0.24], [f * 3.02, 0.16, long * 0.16], [f * 4.1, 0.08, long * 0.09]]);
/** A bird's note: a whistle that bends, with a softened edge. */
const note = (v: Voice, at: number, f: readonly number[], long: number, loud: number) => v.slide(at, loud, 'sine', f, long, Math.min(0.07, long * 0.38), undefined, 0.4);

/** Several men shouting together, no two on one note: each a buzz through an open mouth. `bend` is how the pitch goes, from the first to the last. */
function throats(v: Voice, at: number, long: number, n: number, loud: number, [low, high]: readonly [number, number], [from, to]: readonly [number, number]): void {
  const m = v.mouth([[620, 2.4, 0.8], [1120, 3, 0.5], [2450, 4, 0.12]]);
  for (let i = 0; i < n; i++) {
    const f = rnd(low, high);
    const l = long * rnd(0.7, 1.05);
    const o = v.slide(at + rnd(0, long * 0.22), (loud * 1.7) / Math.sqrt(n * 3), 'sawtooth', [f * from, f * (from + to) * 0.53, f * to], l, l * 0.18, m, 0.55);
    if (i % 3 === 0) v.waver(o.frequency, rnd(19, 31), f * 0.06, at, l);
  }
  v.puff(at, loud * 0.35, 'bandpass', 950, 0.9, long * 0.2, long * 0.8, 'pink');
}

export const VOICES: Record<SoundKind, (v: Voice) => void> = {
  // Edge into green wood: a dull knock with a bite on top.
  axe: v => { v.puff(0, 0.55, 'lowpass', 1700, 0.7, 0.001, 0.045); v.puff(0, 0.2, 'bandpass', 2600, 1.2, 0.001, 0.02); v.struck(0, 0.5, [[176, 1, 0.12], [412, 0.6, 0.08], [705, 0.35, 0.05]]); },
  // It goes slowly, then all at once, and the leaves settle after it.
  fell: v => { creak(v, 0, 1, 0.13, 0.03, 620, 0.5); v.puff(0.75, 0.22, 'bandpass', [900, 2100], 0.6, 0.75, 0.5, 'pink'); thud(v, 1.55, 0.75, 76, 0.5); v.puff(1.55, 0.3, 'lowpass', [1500, 500], 0.6, 0.01, 0.6, 'pink'); v.puff(1.75, 0.07, 'highpass', 2200, 0.5, 0.1, 0.9, 'pink'); },
  // One pull: teeth going by in a long breath.
  saw: v => {
    const long = rnd(0.42, 0.55);
    const teeth = v.c.createGain(); teeth.gain.value = 0.6; teeth.connect(v.out);
    v.waver(teeth.gain, rnd(48, 58), 0.4, 0, long + 0.3, 'triangle');
    const s = new Voice(v.c, v.n, teeth, v.t, v.k, () => teeth.disconnect());
    s.puff(0, 0.32, 'bandpass', [1250, 1750], 1.1, long * 0.45, long * 0.75, 'pink'); s.puff(0, 0.1, 'bandpass', [2700, 3300], 1.4, long * 0.5, long * 0.6);
    v.end = Math.max(v.end, s.end);
  },
  // Iron on stone: short, hard and dry, and some of it falls away.
  pick: v => { v.struck(0, 0.3, [[1720, 0.8, 0.08], [2890, 0.55, 0.055], [4070, 0.25, 0.03]]); v.puff(0, 0.42, 'bandpass', 1500, 0.8, 0.001, 0.035); v.struck(0, 0.4, [[190, 1, 0.07]]); for (let i = 0; i < 3; i++) v.puff(rnd(0.08, 0.32), rnd(0.03, 0.07), 'bandpass', rnd(1300, 2500), 3, 0.001, 0.02); },
  // A hammer on hot iron on an anvil: the blow is dull, the anvil sings a little under it.
  anvil: v => { v.puff(0, 0.3, 'lowpass', 2300, 0.7, 0.001, 0.03); v.struck(0, 0.3, [[742, 0.5, 0.35], [1236, 0.75, 0.5], [2105, 0.6, 0.38], [3180, 0.28, 0.22], [4260, 0.1, 0.12]]); v.struck(0, 0.3, [[165, 1, 0.09]]); },
  mallet: v => tap(v, 0, 0.6, pick([300, 335, 372])),
  spade: v => { v.puff(0, 0.42, 'lowpass', [900, 380], 0.8, 0.012, 0.16, 'pink'); v.struck(0, 0.3, [[104, 1, 0.09]]); v.puff(0.13, 0.12, 'bandpass', [420, 700], 2, 0.05, 0.12, 'pink'); },
  // Through standing grass, from one side to the other.
  scythe: v => { v.puff(0, 0.3, 'bandpass', [2500, 1350], 0.8, 0.26, 0.3); v.puff(0.02, 0.16, 'bandpass', [900, 600], 0.8, 0.28, 0.25, 'pink'); },
  // A float of the wheel comes down into the race, and lifts out running.
  paddle: v => { v.puff(0, 0.5, 'lowpass', [760, 360], 0.8, 0.07, 0.4, 'pink'); v.puff(0.16, 0.12, 'bandpass', [1300, 900], 0.8, 0.14, 0.45, 'pink'); if (Math.random() < 0.3) creak(v, 0.1, 0.22, 0.05, 0.07, 330, 0.16); },
  // Fulling stocks: two wooden feet on wet cloth, one after the other.
  stocks: v => { for (const [at, k] of [[0, 1], [0.52, 0.86]] as const) { thud(v, at, 0.6 * k, 92, 0.2); v.struck(at, 0.16 * k, [[260, 1, 0.06]]); v.puff(at, 0.18 * k, 'bandpass', 640, 0.8, 0.01, 0.1, 'pink'); } },
  // The shuttle goes over, and the beam comes home.
  loom: v => { v.struck(0, 0.22, [[880, 0.8, 0.03], [1490, 0.4, 0.02]]); v.puff(0.02, 0.05, 'bandpass', 1900, 1, 0.05, 0.1); tap(v, 0.26, 0.34, 210); tap(v, 0.4, 0.22, 232); },
  bellows: v => { v.puff(0, 0.3, 'bandpass', [330, 620], 0.9, 0.5, 0.55, 'pink'); v.puff(0.1, 0.08, 'bandpass', [1300, 900], 0.7, 0.5, 0.5, 'pink'); },
  // A net or a line goes in.
  cast: v => { v.puff(0, 0.26, 'bandpass', [1500, 900], 0.8, 0.012, 0.22, 'pink'); for (let i = 0; i < 4; i++) { const f = rnd(380, 720); v.slide(0.05 + i * rnd(0.05, 0.1), 0.16, 'sine', [f, f * 1.7], 0.06, 0.008); } },

  sheep: v => {
    const long = rnd(0.55, 0.95);
    const f = pick([232, 262, 305, 410]);
    const m = v.mouth([[720, 4, 0.8], [1420, 5, 0.6], [2500, 6, 0.22]]);
    const o = v.slide(0, 0.42, 'sawtooth', [f * 0.94, f * 1.04, f * 0.98, f * 0.86], long, 0.06, m);
    v.waver(o.frequency, rnd(8, 10.5), f * 0.055, 0, long);
    v.waver(m.gain, rnd(8, 10.5), 0.4, 0, long);
  },
  cow: v => {
    const long = rnd(1.1, 1.7);
    const f = rnd(88, 112);
    const m = v.mouth([[290, 3, 1], [640, 4, 0.5], [1150, 5, 0.12]]);
    v.slide(0, 0.5, 'sawtooth', [f * 0.8, f * 1.12, f * 1.18, f * 1.06, f * 0.82], long, long * 0.3, m, 0.5);
  },
  hen: v => {
    const m = v.mouth([[950, 3, 0.8], [2100, 4, 0.3]]);
    let at = 0;
    const n = 2 + Math.floor(Math.random() * 4);
    for (let i = 0; i < n; i++) { const f = rnd(330, 410); const long = i === n - 1 && n > 3 ? rnd(0.18, 0.26) : rnd(0.05, 0.08); v.slide(at, 0.4, 'sawtooth', [f, f * 1.5, f * 1.05], long, 0.01, m); at += long + rnd(0.09, 0.24); }
  },
  dog: v => {
    const m = v.mouth([[560, 2.5, 0.9], [1180, 3, 0.5], [2100, 4, 0.12]]);
    let at = 0;
    for (let i = pick([2, 2, 3]); i > 0; i--) { v.slide(at, 0.55, 'sawtooth', [235, 385, 300, 180], 0.13, 0.012, m); v.puff(at, 0.12, 'bandpass', 900, 1, 0.01, 0.08); at += rnd(0.24, 0.42); }
  },
  // Two small bells at the bridle, and a hoof or two under them.
  pony: v => { for (let i = 0; i < 3; i++) { const at = i * 0.27 + rnd(0, 0.05); v.struck(at, rnd(0.07, 0.13), [[2150 * (i % 2 ? 1.12 : 1), 1, 0.16], [3420, 0.35, 0.09]]); v.struck(at + 0.03, 0.2, [[132, 1, 0.05], [310, 0.3, 0.025]]); } },

  // Slow round notes and a hurried end, in the manner of a blackbird; never the same twice.
  songbird: v => {
    let at = 0;
    const n = 3 + Math.floor(Math.random() * 3);
    for (let i = 0; i < n; i++) { const f = rnd(1500, 2450); const long = rnd(0.12, 0.27); note(v, at, [f, f * rnd(0.88, 1.16), f * rnd(0.92, 1.08)], long, 0.3); at += long + rnd(0.02, 0.08); }
    for (let i = 0; i < 4; i++) { const f = rnd(2700, 3700); note(v, at, [f, f * rnd(0.85, 1.15)], 0.045, 0.09); at += rnd(0.05, 0.075); }
  },
  // Falling and quickening, with a flourish to finish.
  chaffinch: v => { let at = 0; for (let i = 0; i < 9; i++) { const f = 3500 - i * 165; note(v, at, [f * 1.08, f * 0.9], 0.06, 0.13); at += 0.125 - i * 0.007; } note(v, at, [2500, 1950], 0.09, 0.16); note(v, at + 0.1, [1900, 2650, 2300], 0.13, 0.16); },
  cuckoo: v => { for (let i = 0, n = pick([2, 3, 3, 4]); i < n; i++) { v.slide(i * 1.28, 0.32, 'sine', [668, 662], 0.17, 0.06, undefined, 0.45); v.slide(i * 1.28 + 0.31, 0.36, 'sine', [540, 528], 0.34, 0.09, undefined, 0.4); } },
  pigeon: v => { const put = (at: number, long: number, a: number) => { v.slide(at, a, 'sine', [418, 452, 430], long, long * 0.4, undefined, 0.45); v.puff(at, a * 0.18, 'bandpass', 450, 5, long * 0.4, long * 0.7, 'pink'); }; for (let i = 0; i < 2; i++) { const at = i * 2.3; put(at, 0.24, 0.26); put(at + 0.32, 0.5, 0.36); put(at + 0.9, 0.42, 0.3); put(at + 1.45, 0.2, 0.22); put(at + 1.72, 0.26, 0.22); } },
  // Two long rising calls, and then the bubbling of it, far off over the heather.
  curlew: v => { note(v, 0, [1150, 1200, 1820], 0.46, 0.26); note(v, 0.72, [1170, 1230, 1950], 0.46, 0.28); let at = 1.36; for (let i = 0; i < 9; i++) { const f = 1500 + Math.sin((i / 8) * Math.PI) * 520; note(v, at, [f, f * 1.2, f * 0.98], 0.105, 0.24 * (1 - i / 13)); at += 0.128; } },
  // Several of them over a wood, none in time with another.
  rook: v => {
    const m = v.mouth([[820, 2.2, 0.7], [1480, 2.6, 0.6], [2400, 4, 0.18]]);
    let at = 0;
    for (let i = 2 + Math.floor(Math.random() * 3); i > 0; i--) {
      const f = rnd(215, 290); const long = rnd(0.2, 0.34); const loud = rnd(0.24, 0.42);
      const o = v.slide(at, loud, 'sawtooth', [f * 0.95, f * 1.05, f * 0.85], long, 0.025, m);
      v.waver(o.frequency, rnd(62, 84), f * 0.2, at, long); // the rasp in it
      v.puff(at, loud * 0.3, 'bandpass', 1300, 1.4, 0.02, long);
      at += long + rnd(0.14, 0.5);
    }
  },

  chapel: v => { for (let i = 0; i < 3; i++) bell(v, i * 1.7, 392, i ? 0.34 : 0.38, 3.4); },
  built: v => { tap(v, 0, 0.45, 330); tap(v, 0.17, 0.5, 372); string(v, 0.36, 293.7, 0.34); string(v, 0.5, 440, 0.34, 1.4); },
  begun: v => { tap(v, 0, 0.42, 262); tap(v, 0.21, 0.52, 278); v.puff(0.21, 0.12, 'lowpass', 700, 0.7, 0.004, 0.12, 'pink'); },
  // A few pennies into a hand, one on another.
  sold: v => { for (let i = 0; i < 5; i++) { const f = rnd(2300, 3100); v.struck(i * 0.085 + rnd(0, 0.03), 0.15 - i * 0.012, [[f, 1, 0.13], [f * 1.53, 0.5, 0.08], [f * 0.52, 0.25, 0.04]]); } tap(v, 0.5, 0.16, 300); },
  come: v => { v.struck(0, 0.2, [[540, 0.6, 0.04], [1240, 0.3, 0.03]]); string(v, 0.12, 293.7, 0.3); string(v, 0.3, 349.2, 0.3); string(v, 0.48, 440, 0.28, 1.4); },
  gone: v => { string(v, 0, 349.2, 0.28); string(v, 0.3, 293.7, 0.27); string(v, 0.62, 220, 0.3, 1.7); },
  // A leaf of the book turned, and four notes under it.
  account: v => { v.puff(0, 0.11, 'bandpass', [1600, 3000], 0.8, 0.16, 0.14); v.puff(0.24, 0.09, 'bandpass', [2600, 1300], 0.8, 0.03, 0.2); [220, 293.7, 329.6, 440].forEach((f, i) => string(v, 0.42 + i * 0.24, f, 0.3, i === 3 ? 2 : 1.1)); },
  // Knuckles on a shut door, twice. Low and soft: it is only a no.
  refused: v => { for (const at of [0, 0.15]) { v.struck(at, 0.5, [[146, 1, 0.1], [231, 0.5, 0.07]]); v.puff(at, 0.16, 'lowpass', 600, 0.7, 0.002, 0.04, 'pink'); } },
  order: v => tap(v, 0, 0.36, 468),

  // Low, and then up a fifth and held, as a cow's horn gives it, with the fell sending it back.
  horn: v => {
    for (const [at, loud, lid] of [[0, 1, 1], [0.62, 0.17, 0.5]] as const) {
      const f = v.filter('lowpass', 420 * lid, 0.9);
      const t = v.t + at;
      f.frequency.setValueAtTime(320 * lid, t); f.frequency.linearRampToValueAtTime(900 * lid, t + 0.3); f.frequency.linearRampToValueAtTime(560 * lid, t + 0.52); f.frequency.linearRampToValueAtTime(1150 * lid, t + 1.1); f.frequency.linearRampToValueAtTime(420 * lid, t + 2);
      v.slide(at, 0.36 * loud, 'sawtooth', [142, 147, 147], 0.5, 0.07, f);
      const o = v.slide(at + 0.52, 0.42 * loud, 'sawtooth', [212, 220, 221, 219, 210], 1.5, 0.09, f);
      v.waver(o.frequency, 5.2, 2.4, at + 1, 1);
      v.puff(at, 0.06 * loud, 'bandpass', 800, 1, 0.05, 0.5, 'pink');
    }
  },
  // The same bell as the quarter day's, but swung by somebody in a hurry.
  alarmbell: v => { for (let i = 0; i < 6; i++) bell(v, i * 0.36 + rnd(0, 0.03), 392, 0.24 - i * 0.012, 1.5); },
  // Men who are not in step, on turf, with their gear about them.
  feet: v => { for (let i = 0; i < 6; i++) { const at = i * 0.12 + rnd(0, 0.09); v.puff(at, rnd(0.25, 0.42), 'lowpass', rnd(300, 520), 0.8, 0.006, 0.09, 'pink'); if (i % 2) v.struck(at, 0.16, [[rnd(74, 96), 1, 0.06]]); } if (Math.random() < 0.7) v.puff(rnd(0.1, 0.5), 0.035, 'bandpass', rnd(3000, 4200), 3, 0.01, 0.08); },
  hooves: v => { for (let r = 0; r < 2; r++) [0, 0.13, 0.27, 0.41].forEach(at => { v.struck(r * 0.58 + at + rnd(0, 0.03), rnd(0.24, 0.4), [[rnd(112, 140), 1, 0.06], [rnd(280, 350), 0.4, 0.03]]); v.puff(r * 0.58 + at, 0.13, 'lowpass', 650, 0.7, 0.003, 0.05, 'pink'); }); },
  // The string, and the shaft going away from it.
  bow: v => { v.drop(0, 0.5, 190, 112, 0.16, 'triangle'); v.puff(0, 0.2, 'bandpass', 1200, 1, 0.001, 0.03); v.puff(0.02, 0.15, 'bandpass', [1900, 750], 1.6, 0.05, 0.34); },
  // Bills and swords: sometimes edge on edge, as often shaft on shaft or a blow on a coat.
  clash: v => {
    const k = Math.random();
    if (k < 0.5) { const f = rnd(980, 1500); v.struck(0, 0.24, [[f, 0.9, 0.2], [f * 1.63, 0.7, 0.15], [f * 2.41, 0.4, 0.09], [f * 3.3, 0.14, 0.05]]); v.puff(0, 0.24, 'bandpass', 1900, 0.8, 0.001, 0.03); }
    else if (k < 0.8) tap(v, 0, 0.5, rnd(330, 520)); else { thud(v, 0, 0.45, 120, 0.12); v.puff(0, 0.2, 'lowpass', 800, 0.7, 0.002, 0.05); }
  },
  // Thirty strings within half a second, and what they have sent going away overhead.
  volley: v => { for (let i = 0; i < 9; i++) { const at = Math.random() * 0.42; v.drop(at, rnd(0.16, 0.3), rnd(170, 215), 112, 0.14, 'triangle'); v.puff(at, 0.08, 'bandpass', 1200, 1, 0.001, 0.03); } v.puff(0.12, 0.34, 'bandpass', [2300, 900], 1.1, 0.3, 0.95); v.puff(0.3, 0.16, 'bandpass', [3300, 1500], 2, 0.25, 0.7); },
  // Two lines meet: weight first, then wood and iron all along it, and the breath knocked out of a great many men.
  shock: v => {
    for (let i = 0; i < 4; i++) thud(v, i * 0.07 + rnd(0, 0.05), rnd(0.4, 0.62), rnd(58, 92), 0.42);
    for (let i = 0; i < 11; i++) { const at = 0.04 + Math.random() * 0.75; if (i % 3) tap(v, at, rnd(0.14, 0.3), rnd(240, 520)); else { const f = rnd(900, 1600); v.struck(at, 0.1, [[f, 0.9, 0.2], [f * 1.63, 0.7, 0.14], [f * 2.41, 0.35, 0.08]]); } }
    throats(v, 0.05, 0.9, 7, 0.2, [118, 172], [1.25, 0.8]);
    v.puff(0, 0.3, 'lowpass', [900, 260], 0.7, 0.03, 0.8, 'pink');
  },
  // Men running at other men, and all of them shouting: it rises as they come on.
  charge: v => { throats(v, 0, 1.7, 9, 0.24, [122, 205], [0.8, 1.35]); for (let i = 0; i < 12; i++) v.puff(i * 0.12 + rnd(0, 0.05), 0.16, 'lowpass', rnd(260, 420), 0.8, 0.006, 0.09, 'pink'); },
  // One voice, giving an order or answering it, with no words in it.
  shout: v => throats(v, 0, rnd(0.3, 0.6), 2, 0.34, [150, 215], pick([[1.1, 0.8], [0.9, 1.25], [1.2, 1]] as const)),
  cheer: v => { throats(v, 0, 1.2, 9, 0.24, [135, 230], [0.85, 1.3]); throats(v, 1.3, 1.5, 9, 0.24, [135, 230], [0.85, 1.35]); },
  // Powder: a crack, the weight of it in the chest, and the country giving it back.
  gun: v => { v.puff(0, 0.9, 'lowpass', [5200, 420], 0.6, 0.001, 0.2); v.drop(0, 0.95, 118, 34, 0.75); v.puff(0.02, 0.7, 'lowpass', [620, 120], 0.8, 0.01, 1.1, 'pink'); for (const [at, k] of [[0.55, 0.2], [0.95, 0.12], [1.5, 0.07]] as const) v.puff(at, k, 'lowpass', [420, 150], 0.7, 0.12, 0.9, 'pink'); },
  // Oak on iron pins, the leaves coming together, and the bar dropped behind them.
  gates: v => { creak(v, 0, 0.85, 0.045, 0.085, 410, 0.42); thud(v, 0.95, 0.8, 72, 0.4); v.struck(0.95, 0.3, [[196, 1, 0.13], [322, 0.5, 0.08]]); tap(v, 1.34, 0.45, 240); v.struck(1.34, 0.08, [[1130, 1, 0.16], [1870, 0.6, 0.1]]); },
};
