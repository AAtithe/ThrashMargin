/**
 * Seeded dice. The simulation never calls Math.random: every roll goes through here against
 * `GameState.rng`, which is saved, so a game replays exactly from its seed (scripts/drive.ts).
 * mulberry32, handed out as whole numbers only.
 */

/** The next whole number from 0 up to (not including) `n`, and the stream after it. */
export function roll(seed: number, n: number): { seed: number; value: number } {
  let t = (seed + 0x6d2b79f5) | 0;
  const s = t;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return { seed: s, value: Math.floor((((t ^ (t >>> 14)) >>> 0) / 4294967296) * n) };
}

/** A stable numeric seed from any text, so a player can type a memorable one. */
export function seedFromString(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h | 0;
}
