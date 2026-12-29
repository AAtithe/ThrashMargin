/**
 * The dale's sound, synthesised with the Web Audio API: no files, for the reason the picture is drawn in code.
 *
 * - `Mix` is the desk: a bed of water, wind, rain, mill and fire that is always there and only ever turned up and down,
 *   and the single voices (voices.ts) laid over it. It plays into the page or into a rendering, alike.
 * - `Ear` decides what is played when, from what hearing.ts says is within earshot. Work strikes when the figure on the
 *   map strikes, in the picture's own seconds, so it is no faster when the game is.
 * - `Sounds`, at the foot, is the one the page has: made at the first press and never before, asleep while time stands
 *   still or nobody is looking, and closed when the dale is left. The choice is kept by browser under `bird_sound`.
 *
 * It is off until somebody turns it on, as dalegarth-design.md §15 has it and as The Tea Race does.
 * Nothing here is read by the rules, so chance is Math.random.
 */
import { VOICES, Voice, makeNoises, type Noises, type SoundKind } from './voices';

export type { SoundKind } from './voices';

// -------------------------------------------------------------------------------------------------------- the choice

const KEY = 'bird_sound';
export interface SoundChoice { on: boolean; volume: number }
/** Off, and quiet when it is not. */
const FIRST: SoundChoice = { on: false, volume: 0.6 };

let choice: SoundChoice | null = null;
const hearers = new Set<(pressed: boolean) => void>();
export function soundChoice(): SoundChoice {
  if (choice) return choice;
  choice = FIRST;
  try {
    const p = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<SoundChoice> | null;
    if (p) choice = { on: p.on === true, volume: typeof p.volume === 'number' && p.volume >= 0 && p.volume <= 1 ? p.volume : FIRST.volume };
  } catch { /* closed storage, or not ours: as it is at first */ }
  return choice;
}
export function chooseSound(p: Partial<SoundChoice>): void {
  choice = { ...soundChoice(), ...p };
  try { localStorage.setItem(KEY, JSON.stringify(choice)); } catch { /* it lasts as long as the page */ }
  hearers.forEach(f => f(true));
}
/** `pressed` is false when it was changed elsewhere, and nobody has touched this page. */
export function onSoundChoice(f: (pressed: boolean) => void): () => void {
  // Changed in another window of the same browser.
  const other = (e: StorageEvent) => { if (e.key === KEY) { choice = null; f(false); } };
  hearers.add(f);
  window.addEventListener('storage', other);
  return () => { hearers.delete(f); window.removeEventListener('storage', other); };
}

// ---------------------------------------------------------------------------------------------------------- the desk

/** What is always there, each from 0 to 1: a level is set, and it goes there in its own time. */
export interface Bed { river: number; beck: number; wind: number; /** 0 a warm wind low in the trees, 1 a thin one off snow. */ thin: number; rain: number; mill: number; fire: number }
export const SILENT: Bed = { river: 0, beck: 0, wind: 0, thin: 0, rain: 0, mill: 0, fire: 0 };
type Layer = Exclude<keyof Bed, 'thin'>;

/** How loud each voice is, so that all of them sit where they should beside one another. Set by measuring (scripts/look/sound.html), not by ear. */
const LEVEL: Record<SoundKind, number> = {
  axe: 0.29, fell: 0.29, saw: 0.89, pick: 0.3, anvil: 0.19, mallet: 0.37, spade: 0.4, scythe: 0.34, paddle: 0.4, stocks: 0.18, loom: 0.48, bellows: 0.5, cast: 0.22,
  sheep: 0.3, cow: 0.21, hen: 0.28, dog: 0.17, pony: 0.34, songbird: 0.09, chaffinch: 0.16, cuckoo: 0.10, pigeon: 0.09, curlew: 0.09, rook: 0.37,
  chapel: 0.27, built: 0.27, begun: 0.57, sold: 0.71, come: 0.30, gone: 0.35, account: 0.30, refused: 0.40, order: 0.64,
  horn: 0.44, alarmbell: 0.53, feet: 0.50, hooves: 0.36, bow: 0.33, clash: 0.36, gates: 0.34,
  volley: 0.34, shock: 0.36, charge: 1.1, shout: 0.55, cheer: 1.05, gun: 0.46,
};
/** The least time between two of the same, in seconds. What happens only now and then may not come in a crowd at Faster either. */
const GAP: Record<SoundKind, number> = {
  axe: 0.12, fell: 0.7, saw: 0.1, pick: 0.12, anvil: 0.09, mallet: 0.09, spade: 0.2, scythe: 0.25, paddle: 0.3, stocks: 0.4, loom: 0.35, bellows: 0.6, cast: 0.5,
  sheep: 0.9, cow: 4, hen: 1.4, dog: 9, pony: 0.4, songbird: 1.6, chaffinch: 4, cuckoo: 9, pigeon: 7, curlew: 9, rook: 1.6,
  chapel: 20, built: 2, begun: 0.3, sold: 6, come: 2.5, gone: 3, account: 8, refused: 0.35, order: 0.12,
  horn: 12, alarmbell: 12, feet: 0.28, hooves: 0.4, bow: 0.09, clash: 0.09, gates: 2.5,
  volley: 0.35, shock: 0.8, charge: 2.2, shout: 0.7, cheer: 5, gun: 0.18,
};
/** Heard whether time runs or not: what answers a press, and the alarm and the account, which stop the clock themselves. */
const PLAIN: ReadonlySet<SoundKind> = new Set<SoundKind>(['refused', 'order', 'begun', 'horn', 'alarmbell', 'gates', 'account']);
/** Musical, and so never out of tune with themselves. */
const TRUE: ReadonlySet<SoundKind> = new Set<SoundKind>(['chapel', 'alarmbell', 'horn', 'built', 'come', 'gone', 'account', 'order', 'refused', 'cuckoo']);

/** The most at once: what happens in the dale keeps to WORLD, and leaves room for what the player must hear. */
export const MOST = 20;
const WORLD = 15;

export class Mix {
  readonly master: GainNode;
  private readonly place: GainNode;
  private readonly plain: GainNode;
  private readonly noise: Noises;
  private readonly layers: Record<Layer, { g: GainNode; pan: StereoPannerNode; v: number; x: number }>;
  private readonly windy: BiquadFilterNode[] = [];
  /** What wanders of itself: how far, how quickly, and when it next turns. */
  private readonly drift: { p: AudioParam; far: number; slow: number; at: number }[] = [];
  private readonly beds: AudioBufferSourceNode[] = [];
  /** When each voice now sounding will be done. */
  private ends: number[] = [];
  private readonly last = new Map<SoundKind, number>();
  private gust = 0;
  /** Voices begun and voices taken down, for whoever is counting (scripts/look/sound.html). */
  begun = 0;
  over = 0;
  most = 0;

  constructor(readonly c: BaseAudioContext, /** No limit to how many, for a page of buttons. */ private readonly free = false) {
    const lid = c.createDynamicsCompressor();
    lid.threshold.value = -16; lid.knee.value = 10; lid.ratio.value = 6; lid.attack.value = 0.004; lid.release.value = 0.22;
    this.master = c.createGain();
    this.place = c.createGain();
    this.plain = c.createGain();
    this.place.connect(this.master);
    this.plain.connect(this.master);
    this.master.connect(lid);
    lid.connect(c.destination);
    this.noise = makeNoises(c);

    // Each layer: noise, through what shapes it, to a level that wanders a little, to its own level and its own place.
    const layer = (parts: readonly { of: keyof Noises; at: number; type: BiquadFilterType; f: number; q: number; v: number; wander?: number; wind?: boolean }[]) => {
      const pan = c.createStereoPanner();
      const g = c.createGain();
      g.gain.value = 0;
      g.connect(pan); pan.connect(this.place);
      for (const p of parts) {
        const s = c.createBufferSource();
        s.buffer = this.noise[p.of]; s.loop = true; s.playbackRate.value = p.at;
        const f = c.createBiquadFilter();
        f.type = p.type; f.frequency.value = p.f; f.Q.value = p.q;
        const v = c.createGain();
        v.gain.value = p.v;
        s.connect(f); f.connect(v); v.connect(g);
        if (p.wander) { const w = c.createGain(); f.disconnect(); f.connect(w); w.connect(v); this.drift.push({ p: w.gain, far: p.wander, slow: p.wind ? 1.6 : 0.34, at: 0 }); }
        if (p.wind) this.windy.push(f);
        s.start(0, Math.random() * 2);
        this.beds.push(s);
      }
      return { g, pan, v: 0, x: 0 };
    };
    this.layers = {
      // Deep water going by, and the chatter of it over stones.
      river: layer([{ of: 'pink', at: 0.83, type: 'bandpass', f: 400, q: 0.5, v: 0.62, wander: 0.22 }, { of: 'pink', at: 1.07, type: 'bandpass', f: 1250, q: 0.7, v: 0.36, wander: 0.5 }]),
      // A small beck: higher, thinner, and broken up.
      beck: layer([{ of: 'pink', at: 1.31, type: 'bandpass', f: 1850, q: 1.4, v: 0.5, wander: 0.55 }, { of: 'crackle', at: 0.31, type: 'bandpass', f: 900, q: 5, v: 1.3, wander: 0.6 }]),
      wind: layer([{ of: 'pink', at: 0.71, type: 'bandpass', f: 330, q: 0.8, v: 0.9, wander: 0.55, wind: true }, { of: 'pink', at: 0.93, type: 'bandpass', f: 720, q: 3.2, v: 0.3, wander: 0.8, wind: true }]),
      rain: layer([{ of: 'white', at: 1, type: 'highpass', f: 2600, q: 0.4, v: 0.055 }, { of: 'pink', at: 1.17, type: 'bandpass', f: 1500, q: 0.4, v: 0.22, wander: 0.3 }, { of: 'crackle', at: 0.87, type: 'highpass', f: 1800, q: 0.5, v: 0.2 }]),
      // The stones going round, under everything.
      mill: layer([{ of: 'pink', at: 0.41, type: 'lowpass', f: 210, q: 0.9, v: 0.9, wander: 0.35 }, { of: 'pink', at: 0.59, type: 'bandpass', f: 520, q: 2, v: 0.3, wander: 0.5 }]),
      fire: layer([{ of: 'pink', at: 0.57, type: 'lowpass', f: 420, q: 0.6, v: 0.42, wander: 0.55 }, { of: 'crackle', at: 1, type: 'bandpass', f: 1500, q: 0.6, v: 1.1 }]),
    };
  }

  /** Turn the bed to this from `at`, and let each part of it wander as such things do. `x` is where the nearest of a layer lies, -1 to 1. */
  bed(b: Bed, at: number, x: Partial<Record<Layer, number>> = {}): void {
    const full: Record<Layer, number> = { river: 0.17, beck: 0.12, wind: 0.16, rain: 0.3, mill: 0.2, fire: 0.24 };
    for (const k of Object.keys(this.layers) as Layer[]) {
      const l = this.layers[k];
      const v = b[k] * full[k];
      if (Math.abs(v - l.v) > 0.0015 || (v === 0) !== (l.v === 0)) { l.v = v; l.g.gain.setTargetAtTime(v, at, k === 'fire' ? 0.5 : 0.9); }
      const p = Math.max(-1, Math.min(1, x[k] ?? 0)) * 0.6;
      if (Math.abs(p - l.x) > 0.03) { l.x = p; l.pan.pan.setTargetAtTime(p, at, 0.4); }
    }
    // Water breaks and gathers from moment to moment; wind takes its time.
    for (const d of this.drift) if (at >= d.at) { d.at = at + d.slow * (0.6 + Math.random()); d.p.setTargetAtTime(1 + (Math.random() * 2 - 1) * d.far, at, d.slow * 0.55); }
    // Gusts: the wind rises in pitch as it rises, and a winter one whistles a little.
    if (at < this.gust) return;
    this.gust = at + 1.3 + Math.random() * 2.2;
    this.windy.forEach((f, i) => f.frequency.setTargetAtTime((i ? 560 + b.thin * 420 : 300 + b.thin * 190) * (0.7 + Math.random() * 0.7), at, 1.1 + Math.random()));
  }

  /** Silence in the dale, or not, over a quarter of a second. What answers the player's own hand is not in it. */
  hush(still: boolean): void { this.place.gain.setTargetAtTime(still ? 0 : 1, this.c.currentTime, 0.07); }

  /** How many are sounding at a moment. */
  sounding(at: number): number { this.ends = this.ends.filter(e => e > at); return this.ends.length; }

  /** Play one, `loud` times its own level, at `x` from -1 to 1. Says whether it was played: too many at once, or too soon after the last, and it is not. */
  play(kind: SoundKind, loud = 1, x = 0, at = this.c.currentTime + 0.01): boolean {
    if (at - (this.last.get(kind) ?? -99) < GAP[kind]) return false;
    if (!this.free) {
      if (this.sounding(this.c.currentTime) >= (PLAIN.has(kind) ? MOST : WORLD) || loud < 0.02) return false;
    }
    this.last.set(kind, at);
    const c = this.c;
    const out = c.createGain();
    const v = LEVEL[kind] * Math.min(1.2, loud);
    out.gain.value = v;
    const pan = c.createStereoPanner();
    pan.pan.value = Math.max(-1, Math.min(1, x)) * 0.7;
    // What is far off has lost its edge.
    const air = loud < 0.55 && !PLAIN.has(kind) ? c.createBiquadFilter() : null;
    if (air) { air.type = 'lowpass'; air.frequency.value = 1400 + loud * 9000; air.Q.value = 0.3; out.connect(air); air.connect(pan); } else out.connect(pan);
    pan.connect(PLAIN.has(kind) ? this.plain : this.place);
    this.begun++;
    const voice = new Voice(c, this.noise, out, at, TRUE.has(kind) ? 1 : 0.94 + Math.random() * 0.12, () => { out.disconnect(); air?.disconnect(); pan.disconnect(); this.over++; });
    VOICES[kind](voice);
    this.ends.push(voice.end);
    this.most = Math.max(this.most, this.sounding(c.currentTime));
    return true;
  }
  /** As if nothing had been played. */
  forget(): void { this.last.clear(); }
  stop(): void { for (const s of this.beds) { try { s.stop(); s.disconnect(); } catch { /* it was never begun */ } } this.master.disconnect(); }
}

// ----------------------------------------------------------------------------------------------------------- the ear

/** Somebody at a piece of work that has a beat to it: he strikes at each `marks` of a round of `round` seconds, begun `off` seconds ago by the picture's clock. */
export interface Stroke { key: number; round: number; off: number; marks: readonly (readonly [number, SoundKind, number])[]; loud: number; x: number }
/** Something that is heard now and again: about once in `every` seconds while it is there. */
export interface Now { kind: SoundKind; every: number; loud: number; x: number }
/** What is within earshot. */
export interface Heard {
  bed: Bed;
  where: Partial<Record<Layer, number>>;
  strokes: readonly Stroke[];
  now: readonly Now[];
}

/** So much is laid out ahead, in seconds: more than the wait between two looks, and more again on a machine that is late to them. */
const AHEAD = 0.36;

export class Ear {
  /** How far each piece of work has been laid out, in the picture's seconds. */
  private readonly laid = new Map<number, number>();
  private wasAt = -1;
  constructor(private readonly mix: Mix) {}

  /** Lay out what is to be heard from `at`, given `dt` seconds since the last time and the picture's clock at that moment. */
  tick(h: Heard, at: number, dt: number, picture: number): void {
    this.mix.bed(h.bed, at, h.where);
    // A picture that has jumped, or begun again: what was laid out is forgotten.
    if (picture < this.wasAt || picture > this.wasAt + 1.5) this.laid.clear();
    this.wasAt = picture;
    const live = new Set<number>();
    const ahead = Math.max(AHEAD, Math.min(0.9, dt * 1.8));
    for (const s of h.strokes) {
      live.add(s.key);
      const from = Math.max(picture + 0.004, this.laid.get(s.key) ?? 0);
      const to = picture + ahead;
      for (const [mark, kind, k] of s.marks) {
        for (let n = Math.ceil((from + s.off) / s.round - mark); ; n++) {
          const t = (n + mark) * s.round - s.off;
          if (t >= to) break;
          if (t >= from) this.mix.play(kind, s.loud * k * (0.8 + Math.random() * 0.35), s.x, at + (t - picture));
        }
      }
      this.laid.set(s.key, to);
    }
    if (this.laid.size > live.size) for (const k of this.laid.keys()) if (!live.has(k)) this.laid.delete(k);
    for (const n of h.now) if (Math.random() < dt / n.every) this.mix.play(n.kind, n.loud * (0.7 + Math.random() * 0.4), n.x + (Math.random() - 0.5) * 0.2, at + 0.01 + Math.random() * 0.2);
  }
}

// ---------------------------------------------------------------------------------------------------------- the page's

let told = false;
/** Sound is never worth stopping a game for: what goes wrong in it is said once to the console, and `or` is taken instead. */
export function safely<T>(what: () => T, or: T): T {
  try { return what(); } catch (e) { if (!told) { told = true; console.error(e); } return or; }
}

/** A context closed between the asking and the doing says so by failing, and nothing is the worse for it. */
const sleep = (c: AudioContext): void => { c.suspend().catch(() => {}); };
const rouse = (c: AudioContext): void => { c.resume().catch(() => {}); };

export class Sounds {
  private c: AudioContext | null = null;
  mix: Mix | null = null;
  private ear: Ear | null = null;
  private still = true;
  private hidden = document.visibilityState === 'hidden';
  /** When it may go to sleep: nothing will be sounding after this. */
  private restAt = 0;
  /** The same, of what is heard while time stands still. */
  private plainTo = 0;
  private last = 0;
  /** Times it could not be made. Every press would try again, and each try may cost the page one of the few it is allowed. */
  private failed = 0;
  private readonly undo: (() => void)[] = [];

  constructor() {
    // Browsers let nothing sound until the page has been pressed, and nothing is made here until then either.
    const press = () => { if (soundChoice().on) safely(() => this.wake(), undefined); };
    for (const e of ['pointerdown', 'pointerup', 'keydown'] as const) { window.addEventListener(e, press, true); this.undo.push(() => window.removeEventListener(e, press, true)); }
    const seen = () => { this.hidden = document.visibilityState === 'hidden'; this.last = 0; if (!this.c) return; if (this.hidden) sleep(this.c); else if (soundChoice().on && !this.still) rouse(this.c); };
    document.addEventListener('visibilitychange', seen);
    this.undo.push(() => document.removeEventListener('visibilitychange', seen));
    this.undo.push(onSoundChoice(pressed => safely(() => this.turned(pressed), undefined)));
  }

  /** Only ever from inside a press. */
  private wake(): void {
    if (!this.c) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC || this.failed > 1) return;
      try { this.c = new AC(); this.mix = new Mix(this.c); } catch { this.failed++; this.c?.close().catch(() => {}); this.c = null; this.mix = null; return; }
      this.ear = new Ear(this.mix);
      this.mix.master.gain.value = loudness(soundChoice().volume);
      this.mix.hush(this.still);
      this.restAt = this.c.currentTime + 1;
    }
    if (this.c.state !== 'running' && !this.hidden) { this.restAt = this.c.currentTime + 1; rouse(this.c); }
  }
  private wasOn = soundChoice().on;
  private turned(pressed: boolean): void {
    const q = soundChoice();
    const newly = q.on && !this.wasOn;
    this.wasOn = q.on;
    if (q.on && pressed) this.wake();
    if (!this.c || !this.mix) return;
    this.mix.master.gain.setTargetAtTime(q.on ? loudness(q.volume) : 0, this.c.currentTime, 0.03);
    if (!q.on) { const c = this.c; window.setTimeout(() => { if (!soundChoice().on && c.state === 'running') sleep(c); }, 160); }
    else if (newly && pressed) this.tell('order');
  }

  /** Whether anything could be heard, so that nobody need look round for it when it could not. */
  get awake(): boolean { return !!this.c && soundChoice().on && !this.hidden; }

  setStill(still: boolean): void { safely(() => this.stillness(still), undefined); }
  private stillness(still: boolean): void {
    if (still === this.still) return;
    this.still = still;
    if (!this.c || !this.mix) return;
    this.mix.hush(still);
    if (still) this.restAt = Math.max(this.plainTo, this.c.currentTime + 0.6);
    else if (this.awake) rouse(this.c);
  }

  /** What has happened, or an answer to a press. */
  tell(kind: SoundKind, loud = 1, x = 0, after = 0): void { safely(() => this.say(kind, loud, x, after), undefined); }
  private say(kind: SoundKind, loud: number, x: number, after: number): void {
    if (!this.awake || !this.mix || !this.c) return;
    if (this.still && !PLAIN.has(kind)) return;
    if (this.mix.play(kind, loud, x, this.c.currentTime + 0.015 + after) && PLAIN.has(kind)) { this.plainTo = this.c.currentTime + 4 + after; this.restAt = Math.max(this.restAt, this.plainTo); }
    if (this.c.state === 'suspended') rouse(this.c);
  }

  /** Called a few times a second while the dale is open. `look` is asked only when it can be heard. */
  tick(look: () => Heard | null, picture: number): void { safely(() => this.go(look, picture), undefined); }
  private go(look: () => Heard | null, picture: number): void {
    const c = this.c;
    if (!c || !this.mix || !this.ear || !this.awake) return;
    if (this.still) {
      // Nothing left to sound: the whole of it sleeps until it is wanted.
      if (c.state === 'running' && c.currentTime > this.restAt) sleep(c);
      this.last = 0;
      return;
    }
    if (c.state !== 'running') return;
    const dt = this.last ? Math.min(0.5, c.currentTime - this.last) : 0.12;
    this.last = c.currentTime;
    const h = look();
    if (h) this.ear.tick(h, c.currentTime + 0.012, dt, picture);
  }

  /** For the checks: what the desk is doing now. */
  report() { return { state: this.c?.state ?? 'none', at: this.c?.currentTime ?? 0, sounding: this.mix && this.c ? this.mix.sounding(this.c.currentTime) : 0, begun: this.mix?.begun ?? 0, over: this.mix?.over ?? 0, most: this.mix?.most ?? 0 }; }

  close(): void {
    this.undo.forEach(f => f());
    safely(() => this.mix?.stop(), undefined);
    if (this.c && this.c.state !== 'closed') this.c.close().catch(() => {});
    this.c = null; this.mix = null; this.ear = null;
  }
}
/** The slider is by ear, which hears by ratios: half way is about a quarter of the strength. */
export const loudness = (volume: number): number => volume * volume * 1.9;
