/**
 * The game's few sounds, synthesised with Web Audio: no audio files. Four short cues, each a couple
 * of soft notes, quiet enough to sit under the play:
 *
 *  - `arrival`: a ship's bell, two notes falling, when a ship or train reaches a city;
 *  - `alarm`: two low pulses, when cash runs short or another alert turns urgent;
 *  - `fanfare`: three notes rising, for a condotta fulfilled or a chapter won;
 *  - `scheme`: a minor fall on a reedy tone, for a rival's scheme against the house.
 *
 * Sound is on unless the player turned it off (`hn_sound` in localStorage is "0"), but nothing plays
 * until the page has had a click, a tap or a key: browsers refuse audio before a gesture, and the
 * AudioContext is only made then. Cues are rate-limited, so Very fast speed cannot machine-gun them:
 * each cue at most once every `CUE_GAP_MS`, and any two cues at least `ANY_GAP_MS` apart.
 */
import { useEffect, useState } from 'react';

export type Cue = 'arrival' | 'alarm' | 'fanfare' | 'scheme';

const KEY = 'hn_sound';
export const CUE_GAP_MS: Record<Cue, number> = { arrival: 2500, alarm: 6000, fanfare: 1500, scheme: 4000 };
export const ANY_GAP_MS = 450;

let ctx: AudioContext | null = null;
let unlocked = false;
const lastAt: Partial<Record<Cue, number>> = {};
let lastAny = 0;
const listeners = new Set<(on: boolean) => void>();

export function soundOn(): boolean {
  try {
    return localStorage.getItem(KEY) !== '0';
  } catch {
    return true;
  }
}

export function setSound(on: boolean): void {
  try {
    localStorage.setItem(KEY, on ? '1' : '0');
  } catch {
    /* private mode: the choice lasts the page */
  }
  if (on) unlock();
  listeners.forEach(fn => fn(on));
}

/** The sound setting, kept up to date across toggles. */
export function useSound(): boolean {
  const [on, setOn] = useState(soundOn);
  useEffect(() => {
    listeners.add(setOn);
    return () => { listeners.delete(setOn); };
  }, []);
  return on;
}

/** Make (or wake) the AudioContext. Only ever called from inside a user gesture. */
function unlock(): void {
  unlocked = true;
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    if (!ctx) ctx = new AC();
    if (ctx.state === 'suspended') void ctx.resume();
  } catch {
    ctx = null;
  }
}

/** Listen once for the page's first gesture; after that, cues may play. */
export function armSound(): () => void {
  if (typeof window === 'undefined' || unlocked) return () => {};
  const onGesture = () => {
    if (soundOn()) unlock();
    else unlocked = true;
    off();
  };
  const off = () => {
    window.removeEventListener('pointerdown', onGesture, true);
    window.removeEventListener('keydown', onGesture, true);
  };
  window.addEventListener('pointerdown', onGesture, true);
  window.addEventListener('keydown', onGesture, true);
  return off;
}

/** One note: an oscillator through a short attack and a gentle exponential fall. */
function note(c: AudioContext, at: number, freq: number, dur: number, type: OscillatorType, gain: number, filter?: number): void {
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, at);
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(gain, at + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  let out: AudioNode = osc;
  if (filter) {
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(filter, at);
    osc.connect(f);
    out = f;
  }
  out.connect(g);
  g.connect(c.destination);
  osc.start(at);
  osc.stop(at + dur + 0.05);
}

const CUES: Record<Cue, (c: AudioContext, t: number) => void> = {
  arrival: (c, t) => {
    note(c, t, 1046.5, 0.5, 'sine', 0.07);
    note(c, t, 2093, 0.25, 'sine', 0.015);
    note(c, t + 0.16, 784, 0.6, 'sine', 0.06);
  },
  alarm: (c, t) => {
    note(c, t, 220, 0.18, 'square', 0.035, 900);
    note(c, t + 0.24, 196, 0.26, 'square', 0.035, 900);
  },
  fanfare: (c, t) => {
    note(c, t, 523.25, 0.22, 'triangle', 0.07);
    note(c, t + 0.12, 659.25, 0.22, 'triangle', 0.07);
    note(c, t + 0.24, 783.99, 0.5, 'triangle', 0.08);
  },
  scheme: (c, t) => {
    note(c, t, 311.13, 0.3, 'sawtooth', 0.03, 1200);
    note(c, t + 0.2, 261.63, 0.5, 'sawtooth', 0.03, 1000);
  },
};

/** Play a cue, if sound is on, the page has had a gesture, and the cue is not rate-limited. */
export function play(cue: Cue): boolean {
  if (!unlocked || !ctx || !soundOn()) return false;
  const now = performance.now();
  if (now - lastAny < ANY_GAP_MS) return false;
  if (now - (lastAt[cue] ?? -Infinity) < CUE_GAP_MS[cue]) return false;
  lastAny = now;
  lastAt[cue] = now;
  try {
    if (ctx.state === 'suspended') void ctx.resume();
    CUES[cue](ctx, ctx.currentTime + 0.01);
    return true;
  } catch {
    return false;
  }
}
