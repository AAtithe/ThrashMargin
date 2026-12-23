/**
 * Seeded randomness for Banco di Niccolò. The simulation never calls Math.random: every roll comes
 * from a stream opened on `GameState.rngSeed` (persisted with the save), so a game replays exactly
 * from its seed, a test can assert on exact outcomes, and a server can run the same week a browser
 * ran and get the same result (online play needs that, see multiplayer-scope.md §4.3).
 *
 * `processAction` opens one stream per action and writes its end position back to the state, only if
 * the action changed anything. The rolling functions take the stream's `rand` as a parameter; none
 * of them keeps randomness of its own.
 *
 * mulberry32, the same generator as The Tea Race and Steady Eddie. Not cryptographic, and nothing
 * here needs it to be.
 */

/** Advances the seed and returns the next float in [0, 1) alongside it. Pure. */
export function next(seed: number): { seed: number; value: number } {
  let t = (seed + 0x6d2b79f5) | 0;
  const s = t;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return { seed: s, value: ((t ^ (t >>> 14)) >>> 0) / 4294967296 };
}

/** A function returning floats in [0, 1), like Math.random, but from a seed. */
export type Rand = () => number;

export interface Stream {
  rand: Rand;
  /** Where the stream has got to: the seed the next action should start from. */
  seed: () => number;
  /** How many numbers have been drawn. */
  drawn: () => number;
}

/** Opens a stream at `seed`. The stream is local to one call of the reducer; nothing escapes it. */
export function openStream(seed: number): Stream {
  let s = seed | 0;
  let n = 0;
  return {
    rand: () => {
      const r = next(s);
      s = r.seed;
      n += 1;
      return r.value;
    },
    seed: () => s,
    drawn: () => n,
  };
}

/** A stable numeric seed from a string: a game id, or a seed a player types. */
export function seedFromString(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h | 0;
}

/** A short id drawn from the stream ("ob_k3j9x2"), unique within any one game in practice. */
export function randomId(rand: Rand, prefix: string): string {
  let out = '';
  for (let i = 0; i < 8; i++) out += Math.floor(rand() * 36).toString(36);
  return `${prefix}_${out}`;
}
