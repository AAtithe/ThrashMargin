/** Whether the dale is heard, and how loud: kept by browser under `bird_sound`. Apart from sound.ts, so that the switch is there before the sounds are. */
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
  if (!players && choice.on) prime();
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

let players = 0;
/** Somebody has come who can play, or has gone. */
export function player(by: 1 | -1): void { players += by; }
let ready: AudioContext | null = null;
/**
 * A context to play in, made now if there is none waiting. A browser lets one sound only if it was made or woken inside a press, and the press that
 * turns the sound on may come before the script that makes it.
 */
export function primed(): AudioContext | null {
  const c = ready;
  ready = null;
  if (c && c.state !== 'closed') return c;
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  return AC ? new AC() : null;
}
/** Kept for whoever comes to play in it. */
export function prime(): void {
  try { ready ??= primed(); ready?.resume().catch(() => {}); } catch { /* no sound, and no harm */ }
}
export const pressedAlready = (): boolean => ready !== null;
