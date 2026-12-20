/**
 * Reading a hand: is it complete, how far from complete, what would complete it, and how its tiles
 * group. Everything here works on counts of the 34 playing kinds (tiles.ts) and is pure.
 *
 * "Shanten" is the number of tiles a hand must change before it is one tile from winning:
 *   -1  complete (a winning hand)
 *    0  ready: one tile from winning
 *    1  one useful tile from ready, and so on.
 * The coach reports it in plain words; the computer players choose discards by it.
 */
import { PLAYING_KINDS, THIRTEEN_ORPHANS, isSuited, rankOf, type Kind } from './tiles';

export type SetShape = { type: 'chow' | 'pung'; kind: Kind };
export interface Decomposition {
  pair: Kind;
  sets: SetShape[];
}

const canChowFrom = (k: Kind) => isSuited(k) && rankOf(k) <= 7;

/**
 * Every way the concealed counts split into `setsNeeded` sets and one pair. Empty when they do not.
 * `counts` must hold exactly 3*setsNeeded + 2 tiles.
 */
export function decompositions(counts: readonly number[], setsNeeded: number): Decomposition[] {
  const out: Decomposition[] = [];
  const seen = new Set<string>();
  const c = [...counts];
  for (let p = 0; p < PLAYING_KINDS; p++) {
    if (c[p] < 2) continue;
    c[p] -= 2;
    const sets: SetShape[] = [];
    const walk = (i: number) => {
      while (i < PLAYING_KINDS && c[i] === 0) i++;
      if (i === PLAYING_KINDS) {
        if (sets.length === setsNeeded) {
          const key = p + '|' + sets.map(s => s.type[0] + s.kind).join(',');
          if (!seen.has(key)) {
            seen.add(key);
            out.push({ pair: p, sets: [...sets] });
          }
        }
        return;
      }
      if (sets.length >= setsNeeded) return;
      if (c[i] >= 3) {
        c[i] -= 3;
        sets.push({ type: 'pung', kind: i });
        walk(i);
        sets.pop();
        c[i] += 3;
      }
      if (canChowFrom(i) && c[i + 1] > 0 && c[i + 2] > 0) {
        c[i]--; c[i + 1]--; c[i + 2]--;
        sets.push({ type: 'chow', kind: i });
        walk(i);
        sets.pop();
        c[i]++; c[i + 1]++; c[i + 2]++;
      }
    };
    walk(0);
    c[p] += 2;
  }
  return out;
}

export function isSevenPairs(counts: readonly number[]): boolean {
  let pairs = 0;
  for (const n of counts) {
    if (n === 2) pairs++;
    else if (n !== 0) return false;
  }
  return pairs === 7;
}

export function isThirteenOrphans(counts: readonly number[]): boolean {
  let total = 0;
  let pair = false;
  for (let k = 0; k < PLAYING_KINDS; k++) {
    const n = counts[k];
    total += n;
    if (n === 0) continue;
    if (!THIRTEEN_ORPHANS.includes(k)) return false;
    if (n === 2) {
      if (pair) return false;
      pair = true;
    } else if (n !== 1) return false;
  }
  return total === 14 && pair && THIRTEEN_ORPHANS.every(k => counts[k] >= 1);
}

/** A complete hand: the concealed counts (with the winning tile) plus `melds` declared sets. */
export function isWinningShape(counts: readonly number[], melds: number): boolean {
  if (melds === 0 && (isSevenPairs(counts) || isThirteenOrphans(counts))) return true;
  return decompositions(counts, 4 - melds).length > 0;
}

// ---- Shanten -------------------------------------------------------------------------------

const cache = new Map<string, number>();

/**
 * For one suit (9 counts) or the honours (7 counts, no runs): the most partial sets reachable for
 * each number of complete sets, with and without the pair. best[pair][sets] = partials, or -1.
 * Memoised by pattern; a hand's shanten then combines four small tables instead of searching the
 * whole hand, which made the computer players about thirty times faster.
 */
const groupMemo = new Map<string, number[][]>();
function groupTable(c: number[], runs: boolean): number[][] {
  const key = (runs ? 's' : 'h') + c.join('');
  const hit = groupMemo.get(key);
  if (hit) return hit;
  const best = [
    [-1, -1, -1, -1, -1],
    [-1, -1, -1, -1, -1],
  ];
  const n = c.length;
  const dfs = (i: number, sets: number, partials: number, pair: number) => {
    while (i < n && c[i] === 0) i++;
    if (i === n) {
      if (sets <= 4 && partials > best[pair][sets]) best[pair][sets] = partials;
      return;
    }
    if (c[i] >= 3) {
      c[i] -= 3; dfs(i, sets + 1, partials, pair); c[i] += 3;
    }
    if (runs && i <= 6 && c[i + 1] > 0 && c[i + 2] > 0) {
      c[i]--; c[i + 1]--; c[i + 2]--; dfs(i, sets + 1, partials, pair); c[i]++; c[i + 1]++; c[i + 2]++;
    }
    if (c[i] >= 2) {
      c[i] -= 2;
      if (!pair) dfs(i, sets, partials, 1);
      dfs(i, sets, partials + 1, pair);
      c[i] += 2;
    }
    if (runs) {
      if (i <= 7 && c[i + 1] > 0) {
        c[i]--; c[i + 1]--; dfs(i, sets, partials + 1, pair); c[i]++; c[i + 1]++;
      }
      if (i <= 6 && c[i + 2] > 0) {
        c[i]--; c[i + 2]--; dfs(i, sets, partials + 1, pair); c[i]++; c[i + 2]++;
      }
    }
    c[i]--; dfs(i + 0, sets, partials, pair); c[i]++;
  };
  dfs(0, 0, 0, 0);
  if (groupMemo.size > 100000) groupMemo.clear();
  groupMemo.set(key, best);
  return best;
}

function normalShanten(counts: readonly number[], melds: number): number {
  const tables = [
    groupTable(counts.slice(0, 9), true),
    groupTable(counts.slice(9, 18), true),
    groupTable(counts.slice(18, 27), true),
    groupTable(counts.slice(27, 34), false),
  ];
  // acc[pair][sets] = most partials, combining the four groups in turn.
  let acc = [
    [0, -1, -1, -1, -1],
    [-1, -1, -1, -1, -1],
  ];
  for (const t of tables) {
    const next = [
      [-1, -1, -1, -1, -1],
      [-1, -1, -1, -1, -1],
    ];
    for (let p1 = 0; p1 < 2; p1++)
      for (let m1 = 0; m1 <= 4; m1++) {
        if (acc[p1][m1] < 0) continue;
        for (let p2 = 0; p2 + p1 < 2; p2++)
          for (let m2 = 0; m1 + m2 <= 4; m2++) {
            if (t[p2][m2] < 0) continue;
            const d = acc[p1][m1] + t[p2][m2];
            if (d > next[p1 + p2][m1 + m2]) next[p1 + p2][m1 + m2] = d;
          }
      }
    acc = next;
  }
  let best = 8;
  for (let p = 0; p < 2; p++)
    for (let m = 0; m + melds <= 4; m++) {
      if (acc[p][m] < 0) continue;
      const sets = m + melds;
      const v = 8 - 2 * sets - Math.min(acc[p][m], 4 - sets) - p;
      if (v < best) best = v;
    }
  return best;
}

function sevenPairsShanten(counts: readonly number[]): number {
  let pairs = 0;
  let kinds = 0;
  for (const n of counts) {
    if (n >= 1) kinds++;
    if (n >= 2) pairs++;
  }
  return 6 - pairs + Math.max(0, 7 - kinds);
}

function orphansShanten(counts: readonly number[]): number {
  let distinct = 0;
  let pair = false;
  for (const k of THIRTEEN_ORPHANS) {
    if (counts[k] >= 1) distinct++;
    if (counts[k] >= 2) pair = true;
  }
  return 13 - distinct - (pair ? 1 : 0);
}

/**
 * Shanten of a concealed hand of 13 - 3*melds tiles (or one more, mid-turn) with `melds` declared
 * sets. Seven Pairs and Thirteen Orphans count only for a hand with nothing declared.
 */
export function shanten(counts: readonly number[], melds: number): number {
  const key = counts.join('') + ':' + melds;
  const hit = cache.get(key);
  if (hit !== undefined) return hit;
  let s = normalShanten(counts, melds);
  if (melds === 0) s = Math.min(s, sevenPairsShanten(counts), orphansShanten(counts));
  if (cache.size > 200000) cache.clear();
  cache.set(key, s);
  return s;
}

/**
 * The kinds that would complete a ready hand (13 - 3*melds concealed tiles). A kind the hand
 * already holds all four of is left out: there is no fifth to draw.
 */
export function waitingKinds(counts: readonly number[], melds: number): Kind[] {
  const out: Kind[] = [];
  const c = [...counts];
  for (let k = 0; k < PLAYING_KINDS; k++) {
    if (c[k] >= 4) continue;
    c[k]++;
    if (isWinningShape(c, melds)) out.push(k);
    c[k]--;
  }
  return out;
}

/** Kinds that, drawn, would lower the shanten of a 13 - 3*melds tile hand. */
export function usefulKinds(counts: readonly number[], melds: number): Kind[] {
  const base = shanten(counts, melds);
  const out: Kind[] = [];
  const c = [...counts];
  for (let k = 0; k < PLAYING_KINDS; k++) {
    if (c[k] >= 4) continue;
    c[k]++;
    if (shanten(c, melds) < base) out.push(k);
    c[k]--;
  }
  return out;
}

// ---- Grouping, for the coach ---------------------------------------------------------------

export type GroupRole = 'set' | 'pair' | 'partial' | 'single';
export interface Group {
  role: GroupRole;
  kinds: Kind[];
}

/**
 * One best way to read a hand as sets, a pair, partial sets and loose tiles: the reading that
 * gives its shanten, preferring complete sets. The coach shows a hand arranged like this so a
 * learner can see what they have.
 */
export function groupHand(counts: readonly number[], melds: number): Group[] {
  const c = [...counts];
  let best: { score: number; groups: Group[] } | null = null;
  const groups: Group[] = [];
  const singles: Kind[] = [];
  const dfs = (i: number, sets: number, partials: number, pair: boolean) => {
    while (i < PLAYING_KINDS && c[i] === 0) i++;
    if (i === PLAYING_KINDS) {
      const p = Math.min(partials, 4 - sets);
      const v = 8 - 2 * sets - p - (pair ? 1 : 0);
      // Lower shanten first, then more complete sets, then fewer loose tiles.
      const score = v * 1000 - sets * 10 + singles.length;
      if (!best || score < best.score) {
        best = {
          score,
          groups: [...groups.map(g => ({ role: g.role, kinds: [...g.kinds] })), ...singles.map(k => ({ role: 'single' as const, kinds: [k] }))],
        };
      }
      return;
    }
    const push = (role: GroupRole, kinds: Kind[]) => groups.push({ role, kinds });
    if (c[i] >= 3) {
      c[i] -= 3; push('set', [i, i, i]); dfs(i, sets + 1, partials, pair); groups.pop(); c[i] += 3;
    }
    if (canChowFrom(i) && c[i + 1] > 0 && c[i + 2] > 0) {
      c[i]--; c[i + 1]--; c[i + 2]--;
      push('set', [i, i + 1, i + 2]); dfs(i, sets + 1, partials, pair); groups.pop();
      c[i]++; c[i + 1]++; c[i + 2]++;
    }
    if (c[i] >= 2) {
      c[i] -= 2;
      if (!pair) { push('pair', [i, i]); dfs(i, sets, partials, true); groups.pop(); }
      if (sets + partials < 4) { push('partial', [i, i]); dfs(i, sets, partials + 1, pair); groups.pop(); }
      c[i] += 2;
    }
    if (sets + partials < 4 && isSuited(i)) {
      if (rankOf(i) <= 8 && c[i + 1] > 0) {
        c[i]--; c[i + 1]--; push('partial', [i, i + 1]); dfs(i, sets, partials + 1, pair); groups.pop(); c[i]++; c[i + 1]++;
      }
      if (rankOf(i) <= 7 && c[i + 2] > 0) {
        c[i]--; c[i + 2]--; push('partial', [i, i + 2]); dfs(i, sets, partials + 1, pair); groups.pop(); c[i]++; c[i + 2]++;
      }
    }
    c[i]--; singles.push(i); dfs(i, sets, partials, pair); singles.pop(); c[i]++;
  };
  dfs(0, melds, 0, false);
  const found = (best as { score: number; groups: Group[] } | null)?.groups ?? [];
  const order: Record<GroupRole, number> = { set: 0, pair: 1, partial: 2, single: 3 };
  return found.sort((a, b) => order[a.role] - order[b.role] || a.kinds[0] - b.kinds[0]);
}
