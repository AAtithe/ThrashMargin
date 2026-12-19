/**
 * The computer players, and the evaluation the coach shares with them.
 *
 * Pure: a decision is a function of the state and the seat. Easy players' occasional loose discard
 * comes from dice seeded by the game's seed and its action count, never Math.random, so a game
 * replays exactly.
 *
 *   easy    builds towards a complete hand, but often lets go of a useful tile and claims anything
 *   normal  the best discard by shanten and the number of tiles that would help; claims with care
 *   hard    normal, plus defence late in a hand and an eye on reaching the faan minimum
 */
import { groupHand, shanten, waitingKinds } from './hand';
import { makeRng, hashString } from './rng';
import { scoreHand } from './scoring';
import {
  canTsumo,
  meldShapes,
  seatWind,
  selfKongKinds,
  type Claim,
  type GameAction,
  type GameState,
} from './state';
import {
  PLAYING_KINDS,
  countKinds,
  isDragon,
  isHonour,
  isSuited,
  isTerminal,
  kindOf,
  rankOf,
  suitIndex,
  windKind,
  type Kind,
  type TileId,
} from './tiles';

export interface DiscardEval {
  tile: TileId;
  kind: Kind;
  /** Shanten after this discard. */
  shanten: number;
  /** Shanten as the player judges it: a ready hand that cannot reach the faan minimum counts as one away. */
  effShanten: number;
  /** Kinds that would then improve the hand, and how many such tiles are still unseen. */
  usefulKinds: Kind[];
  usefulTiles: number;
  /** Ready after this discard: the kinds that would win. */
  waits: Kind[];
  /** Higher means more worth keeping, when shanten and useful tiles tie. */
  keep: number;
  /** How likely the tile is to hand an opponent the win (0 safe .. 10 dangerous). */
  danger: number;
}

/** Tiles each player can see: every pond, every declared set, plus their own hand. */
export function visibleCounts(s: GameState, seat: number): number[] {
  const c = new Array(PLAYING_KINDS).fill(0);
  const add = (t: TileId) => {
    const k = kindOf(t);
    if (k < PLAYING_KINDS) c[k]++;
  };
  for (const p of s.players) {
    p.discards.forEach(add);
    for (const m of p.melds) m.tiles.forEach(add);
  }
  s.players[seat].hand.forEach(add);
  return c;
}

export function isValueHonour(s: GameState, seat: number, k: Kind): boolean {
  return isDragon(k) || k === windKind(seatWind(s, seat)) || k === windKind(s.roundWind);
}

function keepValue(s: GameState, seat: number, counts: number[], k: Kind, unseen: number[]): number {
  const n = counts[k];
  if (isHonour(k)) {
    const value = isValueHonour(s, seat, k);
    if (n >= 2) return value ? 9 : 6;
    if (unseen[k] <= 1) return 0; // cannot become a pung
    return value ? 3 : 0.5;
  }
  let v = isTerminal(k) ? 1 : rankOf(k) === 2 || rankOf(k) === 8 ? 1.6 : 2.2;
  if (n >= 2) v += 3;
  const r = rankOf(k);
  for (const d of [-2, -1, 1, 2]) {
    const r2 = r + d;
    if (r2 < 1 || r2 > 9) continue;
    if (counts[k + d] > 0) v += Math.abs(d) === 1 ? 2 : 1.2;
  }
  return v;
}

/** Opponents who look close to winning: three sets declared, or two late in the hand. */
function threats(s: GameState, seat: number): number[] {
  return [0, 1, 2, 3].filter(o => {
    if (o === seat) return false;
    const m = s.players[o].melds.length;
    return m >= 3 || (m >= 2 && s.wall.length < 50) || (s.wall.length < 24 && s.players[o].discards.length >= 8);
  });
}

function dangerOf(s: GameState, seat: number, k: Kind, unseen: number[], against: number[]): number {
  if (against.length === 0) return 0;
  let worst = 0;
  for (const o of against) {
    const theirs = s.players[o].discards.map(kindOf);
    let d: number;
    if (theirs.includes(k)) d = 1;
    else if (isHonour(k)) d = unseen[k] === 0 ? 0 : unseen[k] === 1 ? 1.5 : 5;
    else if (isTerminal(k)) d = 4;
    else d = rankOf(k) >= 3 && rankOf(k) <= 7 ? 8 : 6;
    worst = Math.max(worst, d);
  }
  return worst;
}

/** Best faan a ready hand could reach on any of its waits (assuming a self-draw, which helps). */
function bestWaitFaan(s: GameState, seat: number, counts: number[], waits: Kind[]): number {
  const p = s.players[seat];
  let best = -1;
  for (const w of waits) {
    const c = [...counts];
    c[w]++;
    const sc = scoreHand({
      counts: c,
      melds: meldShapes(p),
      bonus: p.bonus.map(kindOf),
      seatWind: seatWind(s, seat),
      roundWind: s.roundWind,
      selfDrawn: true,
      lastTile: false,
      kongReplacement: false,
      flowersInPlay: s.settings.flowers,
    });
    if (sc && sc.faan > best) best = sc.faan;
  }
  return best;
}

/** Every distinct discard from `seat`'s hand, best first. */
export function evaluateDiscards(s: GameState, seat: number, defend = false): DiscardEval[] {
  const p = s.players[seat];
  const counts = countKinds(p.hand);
  const melds = p.melds.length;
  const visible = visibleCounts(s, seat);
  const unseen = visible.map(v => Math.max(0, 4 - v));
  const against = defend ? threats(s, seat) : [];
  const seen = new Set<Kind>();
  const out: DiscardEval[] = [];
  for (const tile of p.hand) {
    const k = kindOf(tile);
    if (seen.has(k)) continue;
    seen.add(k);
    const c = [...counts];
    c[k]--;
    const sh = shanten(c, melds);
    const useful: Kind[] = [];
    let tiles = 0;
    for (let x = 0; x < PLAYING_KINDS; x++) {
      if (c[x] >= 4 || unseen[x] === 0) continue;
      c[x]++;
      if (shanten(c, melds) < sh) {
        useful.push(x);
        tiles += unseen[x];
      }
      c[x]--;
    }
    const waits = sh === 0 ? waitingKinds(c, melds) : [];
    let eff = sh;
    if (sh === 0 && s.settings.minFaan > 0 && bestWaitFaan(s, seat, c, waits) < s.settings.minFaan) eff = 1;
    out.push({
      tile,
      kind: k,
      shanten: sh,
      effShanten: eff,
      usefulKinds: useful,
      usefulTiles: tiles,
      waits,
      keep: keepValue(s, seat, counts, k, unseen),
      danger: dangerOf(s, seat, k, unseen, against),
    });
  }
  out.sort((a, b) => a.effShanten - b.effShanten || b.usefulTiles - a.usefulTiles || a.keep - b.keep || a.kind - b.kind);
  if (defend && against.length) {
    const best = out[0];
    // Far from winning and someone else close: give up a little speed for safety.
    if (best.effShanten >= 2 || (best.effShanten >= 1 && best.danger >= 6 && s.wall.length < 30)) {
      const safe = out
        .filter(e => e.effShanten <= best.effShanten + 1)
        .sort((a, b) => a.danger - b.danger || a.effShanten - b.effShanten || b.usefulTiles - a.usefulTiles);
      if (safe[0] && safe[0].danger + 2 < best.danger) {
        return [safe[0], ...out.filter(e => e !== safe[0])];
      }
    }
  }
  return out;
}

function dice(s: GameState, seat: number): () => number {
  return makeRng(hashString(`${s.seed}|ai|${s.handNo}|${s.actions}|${seat}`));
}

/** Can this player still plausibly reach the faan minimum after opening their hand with `kind`? */
function hasFaanPath(s: GameState, seat: number, claimKind: Kind | null, chow: boolean): boolean {
  const min = s.settings.minFaan;
  if (min === 0) return true;
  const p = s.players[seat];
  const counts = countKinds(p.hand);
  let value = 0;
  for (const m of p.melds) if (m.type !== 'chow' && isValueHonour(s, seat, m.kind)) value++;
  if (claimKind !== null && !chow && isValueHonour(s, seat, claimKind)) value++;
  for (let k = 27; k < 34; k++) if (counts[k] >= 2 && isValueHonour(s, seat, k) && k !== claimKind) value += 0.6;
  // One suit (with or without honours) is worth 3 or 7 on its own.
  const bySuit = [0, 0, 0];
  let honours = 0;
  const all = [...p.hand.map(kindOf), ...p.melds.flatMap(m => m.tiles.map(kindOf))];
  if (claimKind !== null) all.push(claimKind);
  for (const k of all) {
    if (isSuited(k)) bySuit[suitIndex(k)]++;
    else if (!isHonour(k)) continue;
    else honours++;
  }
  const top = Math.max(...bySuit);
  const oneSuit = top + honours >= all.length - 1 && top >= 6;
  if (oneSuit) return true;
  // All pungs: no chows declared, mostly pairs and pungs in hand.
  const pairs = counts.filter(n => n >= 2).length;
  const allPungs = !chow && p.melds.every(m => m.type !== 'chow') && pairs + p.melds.length >= 4;
  if (allPungs && min <= 3) return true;
  return min === 1 ? value >= 0.6 : value >= 2.6;
}

function chooseDiscard(s: GameState, seat: number): GameAction {
  const d = s.settings.difficulty;
  const evals = evaluateDiscards(s, seat, d === 'hard');
  let pick = evals[0];
  if (d === 'easy' && evals.length > 1) {
    const r = dice(s, seat);
    if (r() < 0.3 && pick.effShanten > 0) pick = evals[Math.min(evals.length - 1, 1 + Math.floor(r() * 3))];
  }
  return { type: 'DISCARD', seat, tile: pick.tile };
}

function bestShantenAfter(s: GameState, seat: number, counts: number[], melds: number): number {
  let best = 99;
  for (let k = 0; k < PLAYING_KINDS; k++) {
    if (!counts[k]) continue;
    counts[k]--;
    best = Math.min(best, shanten(counts, melds));
    counts[k]++;
  }
  return best;
}

/** What the player would claim, or pass. Exported so the coach can recommend the same. */
export function chooseClaim(s: GameState, seat: number): Claim {
  const o = s.claimOptions[seat];
  const d = s.lastDiscard;
  if (!o || !d) return { type: 'pass' };
  if (o.win) return { type: 'win' };
  const p = s.players[seat];
  const k = kindOf(d.tile);
  const counts = countKinds(p.hand);
  const melds = p.melds.length;
  const now = shanten(counts, melds);
  const easy = s.settings.difficulty === 'easy';

  if (o.kong) {
    const c = [...counts];
    c[k] -= 3;
    if (shanten(c, melds + 1) <= now && (easy || hasFaanPath(s, seat, k, false))) return { type: 'kong' };
  }
  if (o.pung) {
    const c = [...counts];
    c[k] -= 2;
    const after = bestShantenAfter(s, seat, c, melds + 1);
    const value = isValueHonour(s, seat, k);
    if ((after < now || (after === now && value)) && (easy || hasFaanPath(s, seat, k, false))) return { type: 'pung' };
  }
  if (o.chows.length) {
    let best: { kind: Kind; after: number } | null = null;
    for (const start of o.chows) {
      const c = [...counts];
      for (const x of [start, start + 1, start + 2]) if (x !== k) c[x]--;
      const after = bestShantenAfter(s, seat, c, melds + 1);
      if (!best || after < best.after) best = { kind: start, after };
    }
    // Chowing opens the hand for the sake of speed: worth it once the hand is close.
    if (best && best.after < now && (easy || now <= 2) && (easy || hasFaanPath(s, seat, null, true))) {
      return { type: 'chow', kind: best.kind };
    }
  }
  return { type: 'pass' };
}

function chooseSelfKong(s: GameState, seat: number): GameAction | null {
  const kinds = selfKongKinds(s, seat);
  if (!kinds.length) return null;
  const p = s.players[seat];
  const counts = countKinds(p.hand);
  const melds = p.melds.length;
  const best = bestShantenAfter(s, seat, [...counts], melds);
  for (const k of kinds) {
    const c = [...counts];
    if (c[k] === 4) {
      c[k] = 0;
      if (shanten(c, melds + 1) <= best) return { type: 'KONG', seat, kind: k };
    } else {
      c[k]--;
      if (shanten(c, melds) <= best) return { type: 'KONG', seat, kind: k };
    }
  }
  return null;
}

/** The computer player's next action for `seat`, or null if the game is not waiting on it. */
export function chooseAction(s: GameState, seat: number): GameAction | null {
  if (s.phase === 'discard' && s.turn === seat) {
    if (canTsumo(s, seat)) return { type: 'TSUMO', seat };
    const kong = chooseSelfKong(s, seat);
    if (kong) return kong;
    return chooseDiscard(s, seat);
  }
  if (s.phase === 'claim' && s.claims[seat] === null) {
    return { type: 'CLAIM', seat, claim: chooseClaim(s, seat) };
  }
  return null;
}

/** The hand read as groups (for the coach's "show groups" view). */
export function handGroups(s: GameState, seat: number) {
  const p = s.players[seat];
  return groupHand(countKinds(p.hand), p.melds.length);
}

