/**
 * The Tea Race's sound pack: five short cues synthesised with WebAudio at the moment they play. No
 * audio files and no network: every sound is a few oscillators and a burst of noise through a filter.
 *
 *   bell    the ship's bell, at the start of your turn
 *   creak   rigging under load, when one of your ships casts off
 *   coin    a clink of coins, when money comes in
 *   rumble  low thunder, for a storm
 *   cannon  a distant gun, for pirates
 *
 * Off by default, and its own setting (localStorage `tea_race_sound`, 'on' or absent), separate from
 * the Motion pace. Nothing is ever created or played before a user gesture: the AudioContext is made
 * by the first click or key press after sound is switched on (browsers refuse to start one sooner),
 * and `play` is silent until then. The volume is modest (MASTER).
 *
 * Presentation only, like everything outside sim/: nothing here touches the game state.
 */
import { useEffect, useState } from 'react';

export type Cue = 'bell' | 'creak' | 'coin' | 'rumble' | 'cannon';

const KEY = 'tea_race_sound';
const EVENT = 'tea-race-sound-change';
const MASTER = 0.16;

export function soundOn(): boolean {
  try {
    return localStorage.getItem(KEY) === 'on';
  } catch {
    return false;
  }
}

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let noise: AudioBuffer | null = null;

/** Make (or wake) the context. Only ever called from inside a user gesture. */
function wake(): void {
  if (!soundOn()) return;
  try {
    if (!ctx) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = MASTER;
      master.connect(ctx.destination);
      // One second of white noise, shared by every cue that needs air or surf in it. Drawn from a
      // tiny seeded generator rather than Math.random: it is only sound, but there is no reason for
      // it to differ between plays.
      noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = noise.getChannelData(0);
      let x = 0x2545f491;
      for (let i = 0; i < d.length; i++) {
        x ^= x << 13;
        x ^= x >>> 17;
        x ^= x << 5;
        d[i] = ((x >>> 0) / 0xffffffff) * 2 - 1;
      }
    }
    if (ctx.state === 'suspended') void ctx.resume();
  } catch {
    ctx = null;
  }
}

// The first gesture after sound is on wakes the context; nothing plays before one.
let armed = false;
function armGesture(): void {
  if (armed || typeof window === 'undefined') return;
  armed = true;
  const onGesture = () => wake();
  window.addEventListener('pointerdown', onGesture, { capture: true });
  window.addEventListener('keydown', onGesture, { capture: true });
}

export function setSoundOn(on: boolean): void {
  try {
    if (on) localStorage.setItem(KEY, 'on');
    else localStorage.removeItem(KEY);
  } catch {
    // Blocked storage: still switch for this page.
  }
  if (on) {
    armGesture();
    wake(); // the toggle's own click is a gesture
  } else if (ctx && ctx.state === 'running') {
    void ctx.suspend();
  }
  window.dispatchEvent(new CustomEvent(EVENT, { detail: on }));
}

export function useSoundOn(): boolean {
  const [on, setOn] = useState(soundOn);
  useEffect(() => {
    if (on) armGesture();
    const local = (e: Event) => setOn(!!(e as CustomEvent<boolean>).detail);
    const other = (e: StorageEvent) => e.key === KEY && setOn(soundOn());
    window.addEventListener(EVENT, local);
    window.addEventListener('storage', other);
    return () => {
      window.removeEventListener(EVENT, local);
      window.removeEventListener('storage', other);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return on;
}

/** Cues closer together than this are dropped, so a skipped replay does not fire a volley. */
const SPACING_MS = 140;
let lastAt = 0;

export function play(cue: Cue): void {
  if (!soundOn() || !ctx || !master || ctx.state !== 'running') return;
  const nowMs = performance.now();
  if (nowMs - lastAt < SPACING_MS) return;
  lastAt = nowMs;
  try {
    VOICES[cue](ctx, master, ctx.currentTime + 0.01);
  } catch {
    // A sound that cannot be made is simply not heard.
  }
}

type Voice = (c: AudioContext, out: AudioNode, t: number) => void;

function env(c: AudioContext, out: AudioNode, t: number, peak: number, attack: number, decay: number): GainNode {
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  g.connect(out);
  return g;
}

function tone(c: AudioContext, out: AudioNode, t: number, type: OscillatorType, freq: number, peak: number, attack: number, decay: number, endFreq?: number) {
  const o = c.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (endFreq) o.frequency.exponentialRampToValueAtTime(endFreq, t + attack + decay);
  o.connect(env(c, out, t, peak, attack, decay));
  o.start(t);
  o.stop(t + attack + decay + 0.05);
}

function hiss(c: AudioContext, out: AudioNode, t: number, filter: BiquadFilterType, freq: number, q: number, peak: number, attack: number, decay: number, endFreq?: number) {
  if (!noise) return;
  const s = c.createBufferSource();
  s.buffer = noise;
  s.loop = true;
  const f = c.createBiquadFilter();
  f.type = filter;
  f.frequency.setValueAtTime(freq, t);
  if (endFreq) f.frequency.exponentialRampToValueAtTime(endFreq, t + attack + decay);
  f.Q.value = q;
  s.connect(f);
  f.connect(env(c, out, t, peak, attack, decay));
  s.start(t);
  s.stop(t + attack + decay + 0.05);
}

const VOICES: Record<Cue, Voice> = {
  // A bronze bell: a fundamental and its inharmonic partials, struck twice (two bells, a watch).
  bell: (c, out, t) => {
    for (const strike of [0, 0.42]) {
      const s = t + strike;
      tone(c, out, s, 'sine', 587, 0.5, 0.004, 2.4);
      tone(c, out, s, 'sine', 587 * 2.0, 0.22, 0.003, 1.6);
      tone(c, out, s, 'sine', 587 * 2.76, 0.14, 0.002, 1.1);
      tone(c, out, s, 'sine', 587 * 5.4, 0.06, 0.002, 0.5);
    }
  },
  // Hemp under load: a low, wavering rasp through a narrow band, then a shorter second groan.
  creak: (c, out, t) => {
    for (const [at, f0, f1, len] of [[0, 120, 170, 0.42], [0.36, 150, 105, 0.3]] as const) {
      const o = c.createOscillator();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(f0, t + at);
      o.frequency.linearRampToValueAtTime(f1, t + at + len);
      const lfo = c.createOscillator();
      const depth = c.createGain();
      lfo.frequency.value = 23;
      depth.gain.value = 14;
      lfo.connect(depth);
      depth.connect(o.frequency);
      const bp = c.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 900;
      bp.Q.value = 6;
      o.connect(bp);
      bp.connect(env(c, out, t + at, 0.35, 0.05, len));
      o.start(t + at);
      lfo.start(t + at);
      o.stop(t + at + len + 0.1);
      lfo.stop(t + at + len + 0.1);
    }
    hiss(c, out, t, 'bandpass', 2400, 2, 0.05, 0.1, 0.5);
  },
  // Two coins meeting, then a third: bright, short, slightly detuned partials.
  coin: (c, out, t) => {
    for (const [at, f] of [[0, 2093], [0.07, 2637], [0.16, 3136]] as const) {
      tone(c, out, t + at, 'triangle', f, 0.28, 0.002, 0.22);
      tone(c, out, t + at, 'sine', f * 2.41, 0.1, 0.002, 0.12);
    }
  },
  // Distant thunder: brown-ish noise, slow to swell, long to fade, the filter closing as it goes.
  rumble: (c, out, t) => {
    hiss(c, out, t, 'lowpass', 220, 0.7, 0.9, 0.35, 2.2, 70);
    tone(c, out, t + 0.1, 'sine', 48, 0.35, 0.3, 1.8, 36);
  },
  // A gun across the water: a sharp thump, a falling boom and the crack's air.
  cannon: (c, out, t) => {
    tone(c, out, t, 'sine', 110, 0.9, 0.005, 0.7, 38);
    hiss(c, out, t, 'lowpass', 1600, 0.8, 0.8, 0.004, 0.9, 90);
    hiss(c, out, t + 0.05, 'bandpass', 400, 1.5, 0.2, 0.2, 1.4, 120);
  },
};
