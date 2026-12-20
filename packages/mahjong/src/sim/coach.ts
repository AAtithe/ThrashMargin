/**
 * The coach: what to do now, and why, in plain English. Reads the same evaluation the computer
 * players use (ai.ts), so its advice is exactly what a Normal player would do, explained.
 */
import { chooseClaim, evaluateDiscards, isValueHonour, visibleCounts, type DiscardEval } from './ai';
import { shanten } from './hand';
import { canTsumo, nextSeat, selfKongKinds, type GameState } from './state';
import { countKinds, isHonour, isSuited, isTerminal, kindName, kindOf, rankOf, type Kind } from './tiles';

/** "5 Dots tiles", "Red Dragons": a kind's name in the plural. */
export function plural(k: Kind): string {
  return isSuited(k) ? `${kindName(k)} tiles` : `${kindName(k)}s`;
}

export function shantenWords(sh: number): string {
  if (sh < 0) return 'Complete: a winning hand.';
  if (sh === 0) return 'Ready: one tile from winning.';
  if (sh === 1) return 'One useful tile from ready.';
  return `${sh} useful tiles from ready.`;
}

export function listKinds(kinds: Kind[]): string {
  const names = kinds.map(kindName);
  if (names.length <= 1) return names.join('');
  return names.slice(0, -1).join(', ') + ' or ' + names[names.length - 1];
}

function whyThisTile(s: GameState, seat: number, e: DiscardEval): string {
  const counts = countKinds(s.players[seat].hand);
  const k = e.kind;
  const name = kindName(k);
  const unseen = 4 - visibleCounts(s, seat)[k];
  if (e.danger === 0 && isHonour(k) && counts[k] === 1) {
    if (!isValueHonour(s, seat, k)) {
      return `The lone ${name} is the weakest tile you hold. Honours cannot make runs, only pungs, and a pung of this wind would score you nothing.`;
    }
    if (unseen <= 1) {
      return `Only ${unseen === 0 ? 'none' : 'one'} of the other ${plural(k)} ${unseen === 1 ? 'is' : 'are'} still unseen, so it can no longer become a pung.`;
    }
    return `A single ${name} would score if it became a pung, but you need two more and nothing else in your hand works with it.`;
  }
  if (isSuited(k) && counts[k] === 1) {
    const r = rankOf(k);
    const near = [-2, -1, 1, 2].some(d => r + d >= 1 && r + d <= 9 && counts[k + d] > 0);
    if (!near) {
      return isTerminal(k)
        ? `The ${name} stands alone. A 1 or a 9 can only join a run one way (1-2-3 or 7-8-9), which makes it the least flexible kind of suit tile.`
        : `The ${name} has no neighbour within two in its suit and no pair, so nothing in your hand is building towards it.`;
    }
  }
  if (e.danger > 0) return `Someone looks close to winning, and the ${name} is one of the safer tiles to let go.`;
  if (isSuited(k)) {
    const r = rankOf(k);
    const links = [-2, -1, 1, 2].filter(d => r + d >= 1 && r + d <= 9 && counts[k + d] > 0).map(d => k + d);
    if (counts[k] === 1 && links.length === 1) {
      const other = links[0];
      const gap = Math.abs(other - k) === 2;
      const shared = counts[other] >= 2 ? ` Your pair of ${kindName(other)} is better kept as the pair.` : '';
      return `The ${name} only links to the ${kindName(other)}, ${gap ? `and needs exactly the ${kindName((k + other) / 2)} between them to make a run` : 'a shape your other tiles already cover'}.${shared} Every other tile is doing more work.`;
    }
    if (counts[k] >= 2) {
      return `You hold more copies of the ${name} than your hand can use: your other shapes already need the rest, so one can go.`;
    }
  }
  return `Letting go of the ${name} costs you least: the tiles you keep leave the most ways to improve.`;
}

export interface Advice {
  headline: string;
  lines: string[];
  /** The tile the coach would discard, to highlight. */
  tile: number | null;
  /** A claim or a win to press. */
  action: 'win' | 'kong' | 'pung' | 'chow' | 'pass' | 'discard' | null;
}

export function adviceFor(s: GameState, seat = 0): Advice | null {
  const p = s.players[seat];
  if (s.phase === 'discard' && s.turn === seat) {
    const win = canTsumo(s, seat);
    if (win) {
      return {
        headline: 'You can win. Declare Mahjong.',
        lines: [
          `Your hand is complete: four sets and a pair (or a special hand), worth ${win.faan} faan.`,
          'Because you drew the winning tile yourself, all three opponents pay you.',
        ],
        tile: null,
        action: 'win',
      };
    }
    const evals = evaluateDiscards(s, seat, s.settings.difficulty === 'hard');
    const best = evals[0];
    const lines: string[] = [];
    if (s.lastDraw !== null && s.justDrew) lines.push(`You drew the ${kindName(kindOf(s.lastDraw))}.`);
    lines.push(whyThisTile(s, seat, best));
    if (best.shanten === 0) {
      lines.push(
        `After it you are ready, waiting on ${listKinds(best.waits)}. Win on anyone's discard of ${best.waits.length > 1 ? 'one of those' : 'it'}, or draw it yourself.`,
      );
      if (best.effShanten > 0) lines.push(`Careful: none of those waits reaches the ${s.settings.minFaan} faan this game needs, so keep building.`);
    } else {
      lines.push(`${shantenWords(best.shanten)} ${best.usefulTiles} unseen tiles would improve the hand (${best.usefulKinds.length} kinds).`);
    }
    const kongs = selfKongKinds(s, seat);
    if (kongs.length) {
      lines.push(`You can also declare a kong of ${listKinds(kongs)}. A kong is a set of four: you draw a replacement tile, so it costs you nothing in speed.`);
    }
    return {
      headline: `Suggested discard: ${kindName(best.kind)}`,
      lines,
      tile: best.tile,
      action: 'discard',
    };
  }
  if (s.phase === 'claim' && s.claims[seat] === null && s.claimOptions[seat] && s.lastDiscard) {
    const o = s.claimOptions[seat]!;
    const d = s.lastDiscard;
    const name = kindName(kindOf(d.tile));
    const from = s.players[d.seat].name;
    const pick = chooseClaim({ ...s, settings: { ...s.settings, difficulty: 'normal' } }, seat);
    const lines: string[] = [];
    if (o.win) {
      return {
        headline: `Mahjong! ${from}'s ${name} completes your hand.`,
        lines: [`Claim it to win. ${from} pays the most because they discarded it.`],
        tile: null,
        action: 'win',
      };
    }
    if (o.kong) lines.push(`Kong: you hold three ${plural(kindOf(d.tile))}, so this makes four. You draw a replacement tile at once.`);
    if (o.pung) lines.push(`Pung: you hold two ${plural(kindOf(d.tile))}, so this makes three of a kind. The set goes face up and you discard straight away.`);
    if (o.chows.length) {
      lines.push(
        `Chow: ${from} sits on your left, so you may take their ${name} to finish a run (${o.chows
          .map(k => `${rankOf(k)}-${rankOf(k) + 1}-${rankOf(k) + 2}`)
          .join(' or ')}). Only the player on your left can be chowed.`,
      );
    }
    let verdict: string;
    if (pick.type === 'pass') {
      verdict =
        s.settings.minFaan > 0
          ? `I would pass. Claiming would open your hand (losing the Concealed bonus) without bringing you closer, and this game needs ${s.settings.minFaan} faan.`
          : 'I would pass: claiming would not bring your hand closer to ready, and it shows the table what you are collecting.';
    } else if (pick.type === 'chow') {
      verdict = `I would chow ${rankOf(pick.kind)}-${rankOf(pick.kind) + 1}-${rankOf(pick.kind) + 2}: it takes you a step closer to ready.`;
    } else {
      verdict = isValueHonour(s, seat, kindOf(d.tile))
        ? `I would ${pick.type}: it is a scoring set worth a faan on its own, and it brings you closer.`
        : `I would ${pick.type}: it brings your hand a step closer to ready.`;
    }
    return { headline: `${from} discarded the ${name}. You can claim it.`, lines: [...lines, verdict], tile: null, action: pick.type };
  }
  if (s.phase === 'claim' || (s.phase === 'discard' && s.turn !== seat)) {
    const now = shanten(countKinds(p.hand), p.melds.length);
    const turn = s.phase === 'discard' ? s.players[s.turn].name : null;
    return {
      headline: turn ? `${turn} is thinking.` : 'Waiting for the others to decide.',
      lines: [
        `Your hand: ${shantenWords(now)}`,
        nextSeat(s.turn) === seat && s.phase === 'discard'
          ? `${turn} sits on your left: their discard is the one tile you may chow.`
          : 'Watch what they discard. A tile someone threw away is one they are not collecting.',
      ],
      tile: null,
      action: null,
    };
  }
  return null;
}
