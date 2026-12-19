/**
 * The game: a match of Hong Kong mahjong between you and three computer players.
 *
 * Pure. No Math.random, no clock: walls are shuffled from the seed and the hand number (rng.ts),
 * and createdAt is passed in. An illegal action returns the same state object, which the computer
 * players' loop and the save hook both rely on.
 *
 * Seats are fixed round the table: 0 is you (bottom), 1 to your right, 2 opposite, 3 to your left.
 * Play passes 0 → 1 → 2 → 3, so the player on your left discards just before you, and only theirs
 * can you chow. Winds move with the deal: the dealer sits East.
 */
import { makeRng, hashString, shuffle, rollDice } from './rng';
import { isWinningShape } from './hand';
import { payments, scoreHand, type MeldShape, type ScoreResult } from './scoring';
import {
  allTileIds,
  countKinds,
  isBonus,
  isSuited,
  kindName,
  kindOf,
  rankOf,
  sortIds,
  WIND_NAMES,
  type Kind,
  type TileId,
} from './tiles';

export type Difficulty = 'easy' | 'normal' | 'hard';
export type GameLength = 'quick' | 'east' | 'south' | 'full';

export interface Settings {
  difficulty: Difficulty;
  length: GameLength;
  /** The fewest faan a hand needs to be allowed to win (Hong Kong clubs play 3; learners 0). */
  minFaan: 0 | 1 | 3;
  /** Flowers and seasons in the wall. */
  flowers: boolean;
}

export const DEFAULT_SETTINGS: Settings = { difficulty: 'normal', length: 'east', minFaan: 0, flowers: true };

/**
 * Presets name every setting explicitly, so a rule added later cannot slip into one by omission
 * (the harness checks it).
 */
export const PRESETS: Record<'learner' | 'club', { label: string; blurb: string; settings: Settings }> = {
  learner: {
    label: 'Learner',
    blurb: 'Any complete hand wins (no faan minimum). Gentle opponents who play fair. Best for your first games.',
    settings: { difficulty: 'easy', length: 'east', minFaan: 0, flowers: true },
  },
  club: {
    label: 'Hong Kong club',
    blurb: 'The way it is played in Hong Kong clubs: a hand needs 3 faan to win, and the opponents defend.',
    settings: { difficulty: 'hard', length: 'east', minFaan: 3, flowers: true },
  },
};

export interface Meld {
  type: 'chow' | 'pung' | 'kong';
  /** Lowest kind of the set. */
  kind: Kind;
  tiles: TileId[];
  /** True only for a kong declared from four concealed tiles. */
  concealed: boolean;
  /** The seat whose discard was claimed for it, if any. */
  from: number | null;
  claimed: TileId | null;
}

export interface Player {
  name: string;
  human: boolean;
  hand: TileId[];
  melds: Meld[];
  bonus: TileId[];
  /** Tiles discarded and still in the pond (a claimed discard leaves it). */
  discards: TileId[];
  score: number;
}

export interface ClaimOptions {
  win: boolean;
  pung: boolean;
  kong: boolean;
  /** Lowest kind of each chow the tile could complete. */
  chows: Kind[];
}

export type Claim =
  | { type: 'pass' }
  | { type: 'win' }
  | { type: 'pung' }
  | { type: 'kong' }
  | { type: 'chow'; kind: Kind };

export interface HandResult {
  outcome: 'win' | 'draw';
  winner: number | null;
  /** The discarder, or null for a self-drawn win. */
  from: number | null;
  tile: TileId | null;
  score: ScoreResult | null;
  /** Each seat's change in points. */
  delta: number[];
  /** The winner's concealed tiles as they won, for the scoring card. */
  hand: TileId[];
}

export interface HandRecord {
  hand: number;
  roundWind: number;
  dealer: number;
  outcome: 'win' | 'draw';
  winner: number | null;
  from: number | null;
  faan: number;
  delta: number[];
}

export type Phase = 'discard' | 'claim' | 'handEnd' | 'gameOver';

export interface GameState {
  schema: 1;
  id: string;
  name: string;
  createdAt: number;
  seed: string;
  settings: Settings;
  players: Player[];
  /** Hands dealt so far, counting the one in play (1 for the first). */
  handNo: number;
  roundWind: number;
  dealer: number;
  /** The live wall: draws come from the front, kong and flower replacements from the back. */
  wall: TileId[];
  dice: [number, number];
  phase: Phase;
  turn: number;
  /** The tile the player whose turn it is just drew, if their turn began with a draw. */
  lastDraw: TileId | null;
  /** May the player whose turn it is declare a self-drawn win? Only straight after a draw. */
  justDrew: boolean;
  /** That draw was a kong replacement. */
  fromKong: boolean;
  lastDiscard: { seat: number; tile: TileId } | null;
  claimOptions: (ClaimOptions | null)[];
  claims: (Claim | null)[];
  result: HandResult | null;
  history: HandRecord[];
  /** This hand's events, newest last. */
  log: string[];
  /** Every accepted action, counted: the computer players' easy-mode dice read it. */
  actions: number;
}

export type GameAction =
  | { type: 'DISCARD'; seat: number; tile: TileId }
  | { type: 'KONG'; seat: number; kind: Kind }
  | { type: 'TSUMO'; seat: number }
  | { type: 'CLAIM'; seat: number; claim: Claim }
  | { type: 'NEXT_HAND' };

export const START_POINTS = 1000;
export const SEAT_NAMES = ['You', 'Mei', 'Arthur', 'Priya'];
const LOG_MAX = 80;

const HAND_CAP: Record<GameLength, number> = { quick: 4, east: 16, south: 32, full: 64 };
const ROUNDS: Record<GameLength, number> = { quick: 1, east: 1, south: 2, full: 4 };

export const seatWind = (s: GameState, seat: number) => (seat - s.dealer + 4) % 4;
export const nextSeat = (seat: number) => (seat + 1) % 4;

export function settingsFrom(raw: Partial<Settings> | undefined): Settings {
  const r = raw ?? {};
  return {
    difficulty: r.difficulty === 'easy' || r.difficulty === 'hard' ? r.difficulty : r.difficulty === 'normal' ? 'normal' : DEFAULT_SETTINGS.difficulty,
    length: r.length === 'quick' || r.length === 'south' || r.length === 'full' || r.length === 'east' ? r.length : DEFAULT_SETTINGS.length,
    minFaan: r.minFaan === 1 || r.minFaan === 3 || r.minFaan === 0 ? r.minFaan : DEFAULT_SETTINGS.minFaan,
    flowers: typeof r.flowers === 'boolean' ? r.flowers : DEFAULT_SETTINGS.flowers,
  };
}

export interface NewGameOptions {
  settings?: Partial<Settings>;
  seed?: string;
  playerName?: string;
  createdAt: number;
}

export function createInitialState(id: string, name: string, opts: NewGameOptions): GameState {
  const settings = settingsFrom(opts.settings);
  const seed = opts.seed && opts.seed.trim() ? opts.seed.trim().slice(0, 64) : id;
  const players: Player[] = SEAT_NAMES.map((n, i) => ({
    name: i === 0 ? (opts.playerName?.trim().slice(0, 24) || n) : n,
    human: i === 0,
    hand: [],
    melds: [],
    bonus: [],
    discards: [],
    score: START_POINTS,
  }));
  const base: GameState = {
    schema: 1,
    id,
    name: name.trim().slice(0, 60) || 'Mahjong',
    createdAt: opts.createdAt,
    seed,
    settings,
    players,
    handNo: 0,
    roundWind: 0,
    dealer: 0,
    wall: [],
    dice: [1, 1],
    phase: 'discard',
    turn: 0,
    lastDraw: null,
    justDrew: false,
    fromKong: false,
    lastDiscard: null,
    claimOptions: [null, null, null, null],
    claims: [null, null, null, null],
    result: null,
    history: [],
    log: [],
    actions: 0,
  };
  return dealHand(base);
}

/** Old or junk saves come back as a playable state, or are rejected by the caller. */
export function migrateState(raw: unknown): GameState {
  const s = raw as GameState;
  return { ...s, settings: settingsFrom(s.settings) };
}

// ---- Internals (all return new objects; the input is never changed) --------------------------

function cloneState(s: GameState): GameState {
  return {
    ...s,
    players: s.players.map(p => ({ ...p, hand: [...p.hand], melds: p.melds.map(m => ({ ...m, tiles: [...m.tiles] })), bonus: [...p.bonus], discards: [...p.discards] })),
    wall: [...s.wall],
    claimOptions: [...s.claimOptions],
    claims: [...s.claims],
    log: [...s.log],
    history: s.history,
  };
}

function log(s: GameState, line: string) {
  s.log.push(line);
  if (s.log.length > LOG_MAX) s.log.splice(0, s.log.length - LOG_MAX);
}

const who = (s: GameState, seat: number) => s.players[seat].name;

function dealHand(prev: GameState): GameState {
  const s = cloneState(prev);
  s.handNo = prev.handNo + 1;
  const rand = makeRng(hashString(`${s.seed}#${s.handNo}`));
  s.dice = rollDice(rand);
  s.wall = shuffle(allTileIds(s.settings.flowers), rand);
  s.players = s.players.map(p => ({ ...p, hand: [], melds: [], bonus: [], discards: [] }));
  s.log = [];
  s.result = null;
  s.lastDiscard = null;
  s.claimOptions = [null, null, null, null];
  s.claims = [null, null, null, null];
  for (let i = 0; i < 4; i++) {
    const seat = (s.dealer + i) % 4;
    const n = i === 0 ? 14 : 13;
    s.players[seat].hand = s.wall.splice(0, n);
  }
  // Bonus tiles are set aside and replaced from the back of the wall, dealer first.
  for (let i = 0; i < 4; i++) {
    const seat = (s.dealer + i) % 4;
    const p = s.players[seat];
    let found = p.hand.filter(t => isBonus(kindOf(t)));
    while (found.length) {
      p.hand = p.hand.filter(t => !isBonus(kindOf(t)));
      p.bonus.push(...found);
      const fresh = s.wall.splice(s.wall.length - found.length, found.length);
      p.hand.push(...fresh);
      found = fresh.filter(t => isBonus(kindOf(t)));
    }
    p.hand = sortIds(p.hand);
  }
  s.phase = 'discard';
  s.turn = s.dealer;
  s.lastDraw = null;
  s.justDrew = true;
  s.fromKong = false;
  log(s, `Hand ${s.handNo}: ${WIND_NAMES[s.roundWind]} round. ${who(s, s.dealer)} deals as East.`);
  return s;
}

/** Draws for `seat` from the front (or back), replacing bonus tiles. False if the wall ran out. */
function drawTile(s: GameState, seat: number, fromBack: boolean): boolean {
  const p = s.players[seat];
  let back = fromBack;
  for (;;) {
    if (s.wall.length === 0) return false;
    const t = back ? s.wall.pop()! : s.wall.shift()!;
    if (isBonus(kindOf(t))) {
      p.bonus.push(t);
      log(s, `${who(s, seat)} drew a bonus tile, ${kindName(kindOf(t))}, and took a replacement.`);
      back = true;
      continue;
    }
    p.hand = sortIds([...p.hand, t]);
    s.lastDraw = t;
    s.justDrew = true;
    return true;
  }
}

function endDrawn(s: GameState): GameState {
  s.phase = 'handEnd';
  s.result = { outcome: 'draw', winner: null, from: null, tile: null, score: null, delta: [0, 0, 0, 0], hand: [] };
  s.claimOptions = [null, null, null, null];
  s.claims = [null, null, null, null];
  log(s, 'The wall is empty: the hand is drawn. Nobody pays, and the dealer deals again.');
  s.history = [...s.history, { hand: s.handNo, roundWind: s.roundWind, dealer: s.dealer, outcome: 'draw', winner: null, from: null, faan: 0, delta: [0, 0, 0, 0] }];
  return s;
}

/** Turn passes to `seat`, who draws. Ends the hand if the wall is empty. */
function beginTurn(s: GameState, seat: number): GameState {
  s.turn = seat;
  s.phase = 'discard';
  s.lastDiscard = null;
  s.claimOptions = [null, null, null, null];
  s.claims = [null, null, null, null];
  s.fromKong = false;
  if (!drawTile(s, seat, false)) return endDrawn(s);
  return s;
}

export function meldShapes(p: Player): MeldShape[] {
  return p.melds.map(m => ({ type: m.type, kind: m.kind, concealed: m.concealed }));
}

/** Score `seat` winning with their concealed tiles plus `extra` (a claimed discard), or null. */
export function scoreFor(s: GameState, seat: number, extra: TileId | null, selfDrawn: boolean): ScoreResult | null {
  const p = s.players[seat];
  const counts = countKinds(extra === null ? p.hand : [...p.hand, extra]);
  if (!isWinningShape(counts, p.melds.length)) return null;
  return scoreHand({
    counts,
    melds: meldShapes(p),
    bonus: p.bonus.map(kindOf),
    seatWind: seatWind(s, seat),
    roundWind: s.roundWind,
    selfDrawn,
    lastTile: s.wall.length === 0,
    kongReplacement: selfDrawn && s.fromKong,
    flowersInPlay: s.settings.flowers,
  });
}

/** Can `seat` declare a self-drawn win right now? Returns the score if so. */
export function canTsumo(s: GameState, seat: number): ScoreResult | null {
  if (s.phase !== 'discard' || s.turn !== seat || !s.justDrew) return null;
  const sc = scoreFor(s, seat, null, true);
  return sc && sc.faan >= s.settings.minFaan ? sc : null;
}

/** Kinds `seat` can declare a kong of on their own turn (concealed, or added to a pung). */
export function selfKongKinds(s: GameState, seat: number): Kind[] {
  if (s.phase !== 'discard' || s.turn !== seat || s.wall.length === 0) return [];
  const p = s.players[seat];
  const counts = countKinds(p.hand);
  const out: Kind[] = [];
  for (let k = 0; k < counts.length; k++) {
    if (counts[k] === 4) out.push(k);
    else if (counts[k] >= 1 && p.melds.some(m => m.type === 'pung' && m.kind === k)) out.push(k);
  }
  return out;
}

function optionsFor(s: GameState, seat: number, discarder: number, tile: TileId): ClaimOptions | null {
  const p = s.players[seat];
  const k = kindOf(tile);
  const counts = countKinds(p.hand);
  const wallLeft = s.wall.length > 0;
  const sc = scoreFor(s, seat, tile, false);
  const win = !!sc && sc.faan >= s.settings.minFaan;
  const pung = wallLeft && counts[k] >= 2;
  const kong = wallLeft && counts[k] >= 3;
  const chows: Kind[] = [];
  if (wallLeft && seat === nextSeat(discarder) && isSuited(k)) {
    const r = rankOf(k);
    for (const start of [k - 2, k - 1, k]) {
      const sr = r - (k - start);
      if (sr < 1 || sr > 7) continue;
      const need = [start, start + 1, start + 2].filter(x => x !== k);
      if (need.every(x => counts[x] > 0)) chows.push(start);
    }
  }
  if (!win && !pung && !kong && chows.length === 0) return null;
  return { win, pung, kong, chows };
}

function takeFromHand(p: Player, kinds: Kind[]): TileId[] | null {
  const hand = [...p.hand];
  const taken: TileId[] = [];
  for (const k of kinds) {
    const i = hand.findIndex(t => kindOf(t) === k);
    if (i < 0) return null;
    taken.push(hand[i]);
    hand.splice(i, 1);
  }
  p.hand = hand;
  return taken;
}

function settleWin(s: GameState, winner: number, from: number | null, tile: TileId, score: ScoreResult): GameState {
  const delta = payments(score.faan, winner, from);
  s.players = s.players.map((p, i) => ({ ...p, score: p.score + delta[i] }));
  const hand = s.players[winner].hand;
  s.result = { outcome: 'win', winner, from, tile, score, delta, hand };
  s.phase = 'handEnd';
  s.claimOptions = [null, null, null, null];
  s.claims = [null, null, null, null];
  log(
    s,
    from === null
      ? `${who(s, winner)} won by self-draw on the ${kindName(kindOf(tile))}: ${score.faan} faan.`
      : `${who(s, winner)} won on ${who(s, from)}'s ${kindName(kindOf(tile))}: ${score.faan} faan.`,
  );
  s.history = [
    ...s.history,
    { hand: s.handNo, roundWind: s.roundWind, dealer: s.dealer, outcome: 'win', winner, from, faan: score.faan, delta },
  ];
  return s;
}

function resolveClaims(s: GameState): GameState {
  const d = s.lastDiscard!;
  const order = [1, 2, 3].map(i => (d.seat + i) % 4);
  const winner = order.find(seat => s.claims[seat]?.type === 'win');
  if (winner !== undefined) {
    const sc = scoreFor(s, winner, d.tile, false)!;
    s.players[d.seat].discards = s.players[d.seat].discards.filter(t => t !== d.tile);
    s.players[winner].hand = sortIds([...s.players[winner].hand, d.tile]);
    return settleWin(s, winner, d.seat, d.tile, sc);
  }
  const k = kindOf(d.tile);
  const taker = order.find(seat => s.claims[seat]?.type === 'pung' || s.claims[seat]?.type === 'kong');
  const chower = order.find(seat => s.claims[seat]?.type === 'chow');
  const seat = taker ?? chower;
  if (seat === undefined) return beginTurn(s, nextSeat(d.seat));

  const claim = s.claims[seat]!;
  const p = s.players[seat];
  s.players[d.seat].discards = s.players[d.seat].discards.filter(t => t !== d.tile);
  let meld: Meld;
  if (claim.type === 'chow') {
    const need = [claim.kind, claim.kind + 1, claim.kind + 2].filter(x => x !== k);
    const taken = takeFromHand(p, need)!;
    meld = { type: 'chow', kind: claim.kind, tiles: sortIds([...taken, d.tile]), concealed: false, from: d.seat, claimed: d.tile };
    log(s, `${who(s, seat)} chowed ${who(s, d.seat)}'s ${kindName(k)}.`);
  } else if (claim.type === 'kong') {
    const taken = takeFromHand(p, [k, k, k])!;
    meld = { type: 'kong', kind: k, tiles: [...taken, d.tile], concealed: false, from: d.seat, claimed: d.tile };
    log(s, `${who(s, seat)} claimed ${who(s, d.seat)}'s ${kindName(k)} for a kong.`);
  } else {
    const taken = takeFromHand(p, [k, k])!;
    meld = { type: 'pung', kind: k, tiles: [...taken, d.tile], concealed: false, from: d.seat, claimed: d.tile };
    log(s, `${who(s, seat)} punged ${who(s, d.seat)}'s ${kindName(k)}.`);
  }
  p.melds = [...p.melds, meld];
  s.turn = seat;
  s.phase = 'discard';
  s.lastDiscard = null;
  s.claimOptions = [null, null, null, null];
  s.claims = [null, null, null, null];
  s.lastDraw = null;
  s.justDrew = false;
  s.fromKong = false;
  if (meld.type === 'kong') {
    s.fromKong = true;
    if (!drawTile(s, seat, true)) return endDrawn(s);
  }
  return s;
}

function nextHand(prev: GameState): GameState {
  const s = cloneState(prev);
  const r = prev.result!;
  const dealerKeeps = r.outcome === 'draw' || r.winner === prev.dealer;
  if (!dealerKeeps) {
    s.dealer = nextSeat(prev.dealer);
    if (s.dealer === 0) s.roundWind = prev.roundWind + 1;
  }
  const over =
    s.handNo >= HAND_CAP[s.settings.length] ||
    s.roundWind >= ROUNDS[s.settings.length];
  if (over) {
    s.phase = 'gameOver';
    s.roundWind = Math.min(s.roundWind, 3);
    log(s, 'The game is over.');
    return s;
  }
  return dealHand(s);
}

// ---- The reducer -----------------------------------------------------------------------------

export function processAction(state: GameState, action: GameAction): GameState {
  const next = apply(state, action);
  if (next === state) return state;
  return { ...next, actions: state.actions + 1 };
}

function apply(state: GameState, a: GameAction): GameState {
  switch (a.type) {
    case 'DISCARD': {
      if (state.phase !== 'discard' || state.turn !== a.seat) return state;
      const p0 = state.players[a.seat];
      if (!p0.hand.includes(a.tile)) return state;
      const s = cloneState(state);
      const p = s.players[a.seat];
      p.hand = p.hand.filter(t => t !== a.tile);
      p.discards = [...p.discards, a.tile];
      s.lastDiscard = { seat: a.seat, tile: a.tile };
      s.lastDraw = null;
      s.justDrew = false;
      s.fromKong = false;
      log(s, `${who(s, a.seat)} discarded ${kindName(kindOf(a.tile))}.`);
      const opts = [0, 1, 2, 3].map(seat => (seat === a.seat ? null : optionsFor(s, seat, a.seat, a.tile)));
      if (opts.every(o => o === null)) {
        if (s.wall.length === 0) return endDrawn(s);
        return beginTurn(s, nextSeat(a.seat));
      }
      s.phase = 'claim';
      s.claimOptions = opts;
      s.claims = opts.map(o => (o === null ? { type: 'pass' } : null));
      return s;
    }

    case 'CLAIM': {
      if (state.phase !== 'claim' || state.claims[a.seat] !== null) return state;
      const o = state.claimOptions[a.seat];
      if (!o) return state;
      const c = a.claim;
      const legal =
        c.type === 'pass' ||
        (c.type === 'win' && o.win) ||
        (c.type === 'pung' && o.pung) ||
        (c.type === 'kong' && o.kong) ||
        (c.type === 'chow' && o.chows.includes(c.kind));
      if (!legal) return state;
      const s = cloneState(state);
      s.claims[a.seat] = c.type === 'chow' ? { type: 'chow', kind: c.kind } : { type: c.type };
      if (s.claims.some(x => x === null)) return s;
      if (s.claims.every(x => x?.type === 'pass') && s.wall.length === 0) return endDrawn(s);
      return resolveClaims(s);
    }

    case 'KONG': {
      if (!selfKongKinds(state, a.seat).includes(a.kind)) return state;
      const s = cloneState(state);
      const p = s.players[a.seat];
      const pungIdx = p.melds.findIndex(m => m.type === 'pung' && m.kind === a.kind);
      const held = p.hand.filter(t => kindOf(t) === a.kind);
      if (held.length === 4) {
        p.hand = p.hand.filter(t => kindOf(t) !== a.kind);
        p.melds = [...p.melds, { type: 'kong', kind: a.kind, tiles: held, concealed: true, from: null, claimed: null }];
        log(s, `${who(s, a.seat)} declared a concealed kong.`);
      } else {
        const t = held[0];
        p.hand = p.hand.filter(x => x !== t);
        const m = p.melds[pungIdx];
        p.melds = p.melds.map((x, i) => (i === pungIdx ? { ...m, type: 'kong', tiles: [...m.tiles, t] } : x));
        log(s, `${who(s, a.seat)} added a fourth ${kindName(a.kind)} to make a kong.`);
      }
      s.fromKong = true;
      if (!drawTile(s, a.seat, true)) return endDrawn(s);
      s.fromKong = true;
      return s;
    }

    case 'TSUMO': {
      const sc = canTsumo(state, a.seat);
      if (!sc) return state;
      const s = cloneState(state);
      return settleWin(s, a.seat, null, s.lastDraw ?? s.players[a.seat].hand[s.players[a.seat].hand.length - 1], sc);
    }

    case 'NEXT_HAND': {
      if (state.phase !== 'handEnd') return state;
      return nextHand(state);
    }
  }
  return state;
}

/** Whose decision the game is waiting for: one seat, or the seats still to answer a discard. */
export function waitingOn(s: GameState): number[] {
  if (s.phase === 'discard') return [s.turn];
  if (s.phase === 'claim') return [0, 1, 2, 3].filter(i => s.claims[i] === null);
  return [];
}

export function gameLengthLabel(l: GameLength): string {
  return { quick: 'Quick: four hands', east: 'East round', south: 'East and South rounds', full: 'Full game: four rounds' }[l];
}
