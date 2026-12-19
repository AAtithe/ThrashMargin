/**
 * Hong Kong scoring, in faan (doubles). A winning hand's faan is the sum of every pattern it shows,
 * capped at the limit of 13. The table and its plain-English reasons are what the coach and the
 * Learn page both read, so a rule is described in exactly one place.
 */
import { decompositions, isSevenPairs, isThirteenOrphans, type Decomposition } from './hand';
import {
  DRAGON_NAMES,
  PLAYING_KINDS,
  WIND_NAMES,
  bonusSeat,
  isDragon,
  isFlower,
  isHonour,
  isSeason,
  isTerminal,
  isWind,
  suitIndex,
  windKind,
  type Kind,
} from './tiles';

export const LIMIT_FAAN = 13;

export interface MeldShape {
  type: 'chow' | 'pung' | 'kong';
  /** Lowest kind of the set. */
  kind: Kind;
  /** A kong declared from four concealed tiles. Still counts as concealed. */
  concealed: boolean;
}

export interface ScoreContext {
  /** Concealed counts including the winning tile. */
  counts: readonly number[];
  melds: readonly MeldShape[];
  /** Kinds of the winner's flowers and seasons. */
  bonus: readonly Kind[];
  seatWind: number;
  roundWind: number;
  selfDrawn: boolean;
  lastTile: boolean;
  kongReplacement: boolean;
  /** Bonus tiles in play this game. */
  flowersInPlay: boolean;
}

export interface ScoreItem {
  name: string;
  faan: number;
  why: string;
}

export interface ScoreResult {
  faan: number;
  /** Faan before the limit, for the record. */
  rawFaan: number;
  limit: boolean;
  items: ScoreItem[];
  /** How the hand was read: "four sets and a pair", "seven pairs", "thirteen orphans". */
  shape: 'standard' | 'sevenPairs' | 'thirteenOrphans';
  decomposition: Decomposition | null;
}

/**
 * The scoring table as the Learn page lists it. Kept beside the rules that award each line, so
 * the two cannot drift: the harness checks every name awarded is listed here.
 */
export const FAAN_TABLE: { name: string; faan: number | string; why: string }[] = [
  { name: 'Self-drawn', faan: 1, why: 'You drew the winning tile from the wall yourself.' },
  { name: 'Concealed hand', faan: 1, why: 'You claimed no discards: every set was built from tiles you drew.' },
  { name: 'All Chows', faan: 1, why: 'All four sets are runs (chows). Also called the Common Hand.' },
  { name: 'Dragon pung', faan: 1, why: 'Each pung or kong of a dragon scores one.' },
  { name: 'Seat wind', faan: 1, why: 'A pung or kong of your own seat wind.' },
  { name: 'Round wind', faan: 1, why: 'A pung or kong of the wind of the round.' },
  { name: 'Own flower', faan: 1, why: 'The flower numbered for your seat (East 1, South 2, West 3, North 4).' },
  { name: 'Own season', faan: 1, why: 'The season numbered for your seat.' },
  { name: 'No bonus tiles', faan: 1, why: 'You won without drawing a single flower or season.' },
  { name: 'All four flowers', faan: 2, why: 'You hold all four flowers.' },
  { name: 'All four seasons', faan: 2, why: 'You hold all four seasons.' },
  { name: 'Last tile', faan: 1, why: 'You won on the very last tile of the wall.' },
  { name: 'Win after a kong', faan: 1, why: 'Your winning tile was the replacement drawn after declaring a kong.' },
  { name: 'All Pungs', faan: 3, why: 'All four sets are pungs or kongs: no runs at all.' },
  { name: 'Mixed One Suit', faan: 3, why: 'One suit only, plus honour tiles.' },
  { name: 'Little Three Dragons', faan: 3, why: 'Pungs of two dragons and a pair of the third (on top of the two dragon pungs).' },
  { name: 'Seven Pairs', faan: 4, why: 'Seven different pairs instead of four sets and a pair. Must be fully concealed.' },
  { name: 'Big Three Dragons', faan: 5, why: 'Pungs of all three dragons (on top of the three dragon pungs).' },
  { name: 'Little Four Winds', faan: 6, why: 'Pungs of three winds and a pair of the fourth.' },
  { name: 'Pure One Suit', faan: 7, why: 'Every tile from one suit, with no honours.' },
  { name: 'All Honours', faan: 10, why: 'Nothing but winds and dragons.' },
  { name: 'All Terminals', faan: 'Limit', why: 'Nothing but 1s and 9s.' },
  { name: 'Big Four Winds', faan: 'Limit', why: 'Pungs of all four winds.' },
  { name: 'Thirteen Orphans', faan: 'Limit', why: 'One of each 1, 9, wind and dragon, plus a pair of any of them. Must be fully concealed.' },
];

/** Payment base for a hand of `faan`. Doubles per faan, then flattens near the limit. */
const BASE = [8, 16, 32, 64, 128, 192, 256, 384, 512, 768, 1024, 1536, 1536, 2048];
export function basePoints(faan: number): number {
  return BASE[Math.max(0, Math.min(LIMIT_FAAN, faan))];
}

/**
 * Who pays what. Self-drawn: each opponent pays the base. Won on a discard: the discarder pays the
 * base and the other two pay half each ("half-spicy", the usual Hong Kong club rule).
 */
export function payments(faan: number, winner: number, discarder: number | null): number[] {
  const base = basePoints(faan);
  const out = [0, 0, 0, 0];
  for (let s = 0; s < 4; s++) {
    if (s === winner) continue;
    const pay = discarder === null ? base : s === discarder ? base : base / 2;
    out[s] -= pay;
    out[winner] += pay;
  }
  return out;
}

function addCounts(ctx: ScoreContext): number[] {
  // All tiles of the hand by kind, melds included, for suit and honour tests.
  const all = [...ctx.counts];
  for (const m of ctx.melds) {
    if (m.type === 'chow') {
      all[m.kind]++; all[m.kind + 1]++; all[m.kind + 2]++;
    } else {
      all[m.kind] += m.type === 'kong' ? 4 : 3;
    }
  }
  return all;
}

function bonusItems(ctx: ScoreContext): ScoreItem[] {
  if (!ctx.flowersInPlay) return [];
  const items: ScoreItem[] = [];
  if (ctx.bonus.length === 0) {
    items.push({ name: 'No bonus tiles', faan: 1, why: 'You won without drawing a single flower or season.' });
    return items;
  }
  const flowers = ctx.bonus.filter(isFlower);
  const seasons = ctx.bonus.filter(isSeason);
  if (flowers.some(k => bonusSeat(k) === ctx.seatWind)) {
    items.push({ name: 'Own flower', faan: 1, why: `Flower ${ctx.seatWind + 1} belongs to the ${WIND_NAMES[ctx.seatWind]} seat, which is yours.` });
  }
  if (seasons.some(k => bonusSeat(k) === ctx.seatWind)) {
    items.push({ name: 'Own season', faan: 1, why: `Season ${ctx.seatWind + 1} belongs to the ${WIND_NAMES[ctx.seatWind]} seat, which is yours.` });
  }
  if (flowers.length === 4) items.push({ name: 'All four flowers', faan: 2, why: 'You hold all four flowers.' });
  if (seasons.length === 4) items.push({ name: 'All four seasons', faan: 2, why: 'You hold all four seasons.' });
  return items;
}

function situationItems(ctx: ScoreContext, concealed: boolean): ScoreItem[] {
  const items: ScoreItem[] = [];
  if (ctx.selfDrawn) items.push({ name: 'Self-drawn', faan: 1, why: 'You drew the winning tile from the wall yourself.' });
  if (concealed) items.push({ name: 'Concealed hand', faan: 1, why: 'You claimed no discards: every set came from tiles you drew.' });
  if (ctx.lastTile) items.push({ name: 'Last tile', faan: 1, why: 'You won on the very last tile of the wall.' });
  if (ctx.kongReplacement) items.push({ name: 'Win after a kong', faan: 1, why: 'Your winning tile was the replacement drawn after a kong.' });
  return items;
}

function suitItems(all: number[]): ScoreItem[] {
  const suits = new Set<number>();
  let honours = false;
  for (let k = 0; k < PLAYING_KINDS; k++) {
    if (!all[k]) continue;
    if (isHonour(k)) honours = true;
    else suits.add(suitIndex(k));
  }
  if (suits.size === 0 && honours) return [{ name: 'All Honours', faan: 10, why: 'Nothing but winds and dragons.' }];
  if (suits.size === 1 && !honours) return [{ name: 'Pure One Suit', faan: 7, why: 'Every tile is from one suit, with no honours.' }];
  if (suits.size === 1 && honours) return [{ name: 'Mixed One Suit', faan: 3, why: 'One suit only, plus honour tiles.' }];
  return [];
}

function isAllTerminals(all: number[]): boolean {
  for (let k = 0; k < PLAYING_KINDS; k++) if (all[k] && !isTerminal(k)) return false;
  return true;
}

interface StdSet {
  type: 'chow' | 'pung';
  kind: Kind;
}

function standardItems(ctx: ScoreContext, d: Decomposition, concealed: boolean): ScoreItem[] {
  const sets: StdSet[] = [
    ...d.sets,
    ...ctx.melds.map(m => ({ type: m.type === 'chow' ? ('chow' as const) : ('pung' as const), kind: m.kind })),
  ];
  const items: ScoreItem[] = [...situationItems(ctx, concealed)];
  const pungKinds = sets.filter(s => s.type === 'pung').map(s => s.kind);
  const all = addCounts(ctx);

  if (pungKinds.length === 4 && isAllTerminals(all)) {
    return [{ name: 'All Terminals', faan: LIMIT_FAAN, why: 'Nothing but 1s and 9s.' }];
  }
  const windPungs = pungKinds.filter(isWind);
  if (windPungs.length === 4) {
    return [{ name: 'Big Four Winds', faan: LIMIT_FAAN, why: 'Pungs of all four winds.' }];
  }

  if (sets.every(s => s.type === 'chow')) {
    items.push({ name: 'All Chows', faan: 1, why: 'All four sets are runs (chows).' });
  }
  if (pungKinds.length === 4) {
    items.push({ name: 'All Pungs', faan: 3, why: 'All four sets are pungs or kongs: no runs at all.' });
  }
  items.push(...suitItems(all));

  const dragonPungs = pungKinds.filter(isDragon);
  for (const k of dragonPungs) {
    items.push({ name: 'Dragon pung', faan: 1, why: `A pung of ${DRAGON_NAMES[k - 31]} Dragons.` });
  }
  if (dragonPungs.length === 3) {
    items.push({ name: 'Big Three Dragons', faan: 5, why: 'Pungs of all three dragons.' });
  } else if (dragonPungs.length === 2 && isDragon(d.pair)) {
    items.push({ name: 'Little Three Dragons', faan: 3, why: 'Pungs of two dragons and a pair of the third.' });
  }
  if (windPungs.length === 3 && isWind(d.pair)) {
    items.push({ name: 'Little Four Winds', faan: 6, why: 'Pungs of three winds and a pair of the fourth.' });
  }
  if (pungKinds.includes(windKind(ctx.seatWind))) {
    items.push({ name: 'Seat wind', faan: 1, why: `A pung of ${WIND_NAMES[ctx.seatWind]}, your seat wind.` });
  }
  if (pungKinds.includes(windKind(ctx.roundWind))) {
    items.push({ name: 'Round wind', faan: 1, why: `A pung of ${WIND_NAMES[ctx.roundWind]}, the wind of the round.` });
  }
  items.push(...bonusItems(ctx));
  return items;
}

function total(items: ScoreItem[]): number {
  return items.reduce((n, i) => n + i.faan, 0);
}

/**
 * Score a winning hand. Returns null when the tiles are not a winning hand. Where the tiles can be
 * read more than one way, the reading worth most is taken, as the rules allow.
 */
export function scoreHand(ctx: ScoreContext): ScoreResult | null {
  const concealed = ctx.melds.every(m => m.concealed);
  const setsNeeded = 4 - ctx.melds.length;
  let best: ScoreResult | null = null;
  const consider = (items: ScoreItem[], shape: ScoreResult['shape'], d: Decomposition | null) => {
    const raw = total(items);
    const faan = Math.min(LIMIT_FAAN, raw);
    const r: ScoreResult = { faan, rawFaan: raw, limit: raw >= LIMIT_FAAN, items, shape, decomposition: d };
    if (!best || r.faan > best.faan || (r.faan === best.faan && r.rawFaan > best.rawFaan)) best = r;
  };

  if (ctx.melds.length === 0 && isThirteenOrphans(ctx.counts)) {
    consider([{ name: 'Thirteen Orphans', faan: LIMIT_FAAN, why: 'One of each 1, 9, wind and dragon, plus a pair.' }], 'thirteenOrphans', null);
  }
  if (ctx.melds.length === 0 && isSevenPairs(ctx.counts)) {
    const all = addCounts(ctx);
    consider(
      [
        { name: 'Seven Pairs', faan: 4, why: 'Seven different pairs.' },
        ...situationItems(ctx, false),
        ...suitItems(all),
        ...bonusItems(ctx),
      ],
      'sevenPairs',
      null,
    );
  }
  for (const d of decompositions(ctx.counts, setsNeeded)) {
    consider(standardItems(ctx, d, concealed), 'standard', d);
  }
  return best;
}
