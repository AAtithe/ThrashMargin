/**
 * heroes:ransom (fireline-heroes-design.md §1.7): the Grand War ransom for a prisoner (prisoners.ts).
 *
 * In a Grand War with diplomacy, the side holding another power's General or hero (`s.prisoners`) and the
 * prisoner's own side may bargain over him, either one offering: his side pays credits (the fair price is
 * `ransomPrice`: RANSOM for a General, a hero's by his level), or the two sign a ceasefire of
 * RANSOM_CEASEFIRE_TICKS (five minutes), and he is handed back through the prisoners module's one way out
 * (`ransomRelease`, which calls its `release`), beside his own side's Command Yard rather than at the
 * prison door. Credits move from the payer's purse to the holder's and nowhere else, so nothing is made
 * or lost.
 *
 * - The player offers or asks at the fair price; a computer side answers at once (`ransomVerdict`) and,
 *   refusing credits, counters with its own price as a standing offer (`counter`). The computer's offers
 *   to the player stand RANSOM_OFFER_TICKS on the Diplomacy panel (`s.grand.ransoms`) and are answered with
 *   the `ransomAnswer` action.
 * - The computer's price (`askPrice`, `bidMax`): the fair price moved RANSOM_TRUST_SHARE for each point of
 *   trust from 50, RANSOM_FEARED more for a feared holder (renown) or from a payer that fears it,
 *   RANSOM_NEED_GENERAL for its own General, and never below RANSOM_RESERVE credits left in its purse. A
 *   ceasefire for him: the holder wants a ceasefire's score RANSOM_CEASEFIRE_PULL above the usual bar, the
 *   payer takes one that much below it.
 * - The computer bargains on the diplomatic beat (`ransomStep`), RANSOM_AI_WAIT after the capture and then
 *   every RANSOM_AI_BEATS beats while no offer for him stands; between two computer sides it is settled at
 *   once.
 * - An offer is void the moment its prisoner is no longer held (freed, rescued, given up for a
 *   replacement) or either power is out of the war, and lapses at its time.
 *
 * Pure, like the rest of src/sim/. Nothing here runs outside a Grand War with diplomacy, and nothing runs
 * there until somebody is taken prisoner: every other battle and war plays exactly as before.
 */
import { diplomacyOn, fears, proposalScore, SIDE_NAMES_GRAND, setPair } from './grandDiplomacy';
import { trustOf } from './grandDiplomacy';
import { feared } from './renown';
import { handBackAt, nameOf, ransomRelease } from './prisoners';
import {
  DIPLO_BEAT,
  RANSOM,
  RANSOM_AI_BEATS,
  RANSOM_AI_WAIT,
  RANSOM_CEASEFIRE_PULL,
  RANSOM_CEASEFIRE_TICKS,
  RANSOM_COUNTER_FLOOR,
  RANSOM_FEARED,
  RANSOM_HERO_BASE,
  RANSOM_HERO_LEVEL,
  RANSOM_NEED_GENERAL,
  RANSOM_OFFER_TICKS,
  RANSOM_RESERVE,
  RANSOM_ROUND,
  RANSOM_TRUST_SHARE,
  TREATY_ACCEPT,
  type Owner,
} from './rules';
import { stanceOf } from './sides';
import { tell } from './state';
import type { GameState, Prisoner, RansomOffer } from './types';

export type RansomTerms = 'credits' | 'ceasefire';

const alive = (s: GameState, o: Owner): boolean => s.buildings.some(b => b.owner === o && b.hp > 0);
/** A side a person plays (side 0 unless the harness's autopilot has it, or a person's seat): it answers offers on the panel. */
const person = (s: GameState, o: Owner): boolean => (o === 0 && !s.autopilot) || !!s.humans?.includes(o);
const name = (o: Owner): string => SIDE_NAMES_GRAND[o];
const Name = (o: Owner): string => name(o).charAt(0).toUpperCase() + name(o).slice(1);
const round = (v: number): number => Math.max(RANSOM_ROUND, Math.round(v / RANSOM_ROUND) * RANSOM_ROUND);
const minutes = Math.round(RANSOM_CEASEFIRE_TICKS / 600);

/** "General", or the hero's name (prisoners.ts). */
export const prisonerName = nameOf;

/** The fair price for this prisoner, in credits: RANSOM for a General, a hero's by his level. */
export function ransomPrice(p: Prisoner): number {
  if (p.kind === 'general') return round(RANSOM);
  return round(RANSOM * (RANSOM_HERO_BASE + RANSOM_HERO_LEVEL * ((p.hero?.level ?? 1) - 1)));
}

/** What the holder, a computer side, asks for him: the fair price by its trust in his side, more when it is feared. */
export function askPrice(s: GameState, p: Prisoner): number {
  let m = 1 + (50 - trustOf(s, p.by, p.of)) * RANSOM_TRUST_SHARE;
  if (feared(s, p.by)) m += RANSOM_FEARED;
  return round(ransomPrice(p) * m);
}

/**
 * The most his side, a computer side, pays for him: the fair price by how much it needs him (its General,
 * RANSOM_NEED_GENERAL), its trust in the holder and its fear of it, never leaving it under RANSOM_RESERVE.
 * 0: it will not pay.
 */
export function bidMax(s: GameState, p: Prisoner): number {
  let m = (p.kind === 'general' ? RANSOM_NEED_GENERAL : 1) * (1 + (trustOf(s, p.of, p.by) - 50) * RANSOM_TRUST_SHARE);
  if (fears(s, p.of, p.by)) m += RANSOM_FEARED;
  const want = Math.floor(Math.round(ransomPrice(p) * m) / RANSOM_ROUND) * RANSOM_ROUND;
  const can = Math.floor((s.players[p.of].credits - RANSOM_RESERVE) / RANSOM_ROUND) * RANSOM_ROUND;
  return Math.max(0, Math.min(want, can));
}

/** The bar a ceasefire for him must clear in `judge`'s proposalScore: higher for the holder, who gives him up. */
const ceasefireBar = (s: GameState, judge: Owner, p: Prisoner): number => TREATY_ACCEPT.c + (judge === p.by ? RANSOM_CEASEFIRE_PULL : -RANSOM_CEASEFIRE_PULL);

/** How computer side `judge` (his holder or his side) answers these terms, and why when it refuses. */
export function ransomVerdict(s: GameState, judge: Owner, p: Prisoner, terms: RansomTerms, price: number): { accept: boolean; why: string } {
  const holder = judge === p.by;
  const other = holder ? p.of : p.by;
  if (terms === 'ceasefire') {
    if (stanceOf(s, judge, other) !== 'w') return { accept: false, why: 'They are not at war with you.' };
    const sc = proposalScore(s, judge, other, 'c');
    if (sc.score >= ceasefireBar(s, judge, p)) return { accept: true, why: '' };
    return { accept: false, why: sc.against[0] ?? (holder ? 'They would rather keep him than make peace.' : 'They would rather fight on.') };
  }
  if (holder) {
    const ask = askPrice(s, p);
    return price >= ask ? { accept: true, why: '' } : { accept: false, why: `They want ${ask} credits.` };
  }
  const max = bidMax(s, p);
  return price <= max ? { accept: true, why: '' } : { accept: false, why: max ? `They will pay no more than ${max} credits.` : 'They will not pay for him.' };
}

/** The counter-offer in credits a computer `judge` makes after refusing, or null: the holder its asking price, his side its most. */
export function counter(s: GameState, judge: Owner, p: Prisoner, terms: RansomTerms, price: number): number | null {
  if (judge === p.by) {
    const ask = askPrice(s, p);
    return s.players[p.of].credits >= ask && (terms === 'ceasefire' || ask > price) ? ask : null;
  }
  const max = bidMax(s, p);
  return max >= ransomPrice(p) * RANSOM_COUNTER_FLOOR && (terms === 'ceasefire' || max < price) ? max : null;
}

/** The offer standing for this prisoner, if any. */
export const ransomFor = (s: GameState, id: number): RansomOffer | undefined => s.grand?.ransoms?.find(r => r.prisoner === id);

/** "500 credits" or "a five-minute ceasefire". */
const termsText = (terms: RansomTerms, price: number): string => (terms === 'credits' ? `${price} credits` : `a ${minutes}-minute ceasefire`);

// ---------------------------------------------------------------------------------------------
// Offering and asking

/** Why `side` may not offer or ask a ransom in these terms for prisoner `id` now, or null. */
export function ransomProblem(s: GameState, side: Owner, id: unknown, terms: unknown): string | null {
  if (!diplomacyOn(s)) return 'No diplomacy in this battle';
  const p = s.prisoners?.find(x => x.id === id);
  if (!p) return 'He is no longer held';
  if (side !== p.of && side !== p.by) return 'Not a prisoner of yours to bargain over';
  if (terms !== 'credits' && terms !== 'ceasefire') return 'Not a ransom';
  if (!alive(s, p.of) || !alive(s, p.by)) return 'That power is out of the war';
  if (ransomFor(s, p.id)) return 'An offer for him already stands: answer it first';
  if (terms === 'ceasefire' && stanceOf(s, p.of, p.by) !== 'w') return 'Not at war: a ceasefire would change nothing';
  if (terms === 'credits') {
    const price = ransomPrice(p);
    if (s.players[p.of].credits < price) return side === p.of ? `You cannot pay ${price} credits` : `They cannot pay ${price} credits`;
  }
  if (!handBackAt(s, p)) return 'Nowhere to hand him back';
  return null;
}

/** An offer left standing for side `to` to answer, and `to` told. */
function stand(s: GameState, p: Prisoner, from: Owner, to: Owner, terms: RansomTerms, price: number): void {
  const offer: RansomOffer = { id: s.nextId++, prisoner: p.id, from, to, terms, price, expires: s.tick + RANSOM_OFFER_TICKS };
  s.grand = { ...s.grand!, ransoms: [...(s.grand!.ransoms ?? []), offer] };
  const who = prisonerName(p);
  const text =
    from === p.by
      ? terms === 'credits'
        ? `${Name(from)} asks ${price} credits for our ${who}. Answer on the Diplomacy panel.`
        : `${Name(from)} will hand back our ${who} for ${termsText(terms, price)}. Answer on the Diplomacy panel.`
      : `${Name(from)} offers ${termsText(terms, price)} for its ${who} we hold. Answer on the Diplomacy panel.`;
  tell(s, to, text, 'info');
}

/**
 * The ransom paid (both sides agreed, the terms checked): he walks free beside his own side's structure,
 * then the credits move from his side's purse to the holder's, or the two sign the short ceasefire, and any
 * offer for him goes. False, nothing changed, when he cannot be handed back.
 */
function settle(s: GameState, p: Prisoner, terms: RansomTerms, price: number): boolean {
  const payer = p.of;
  const holder = p.by;
  const who = prisonerName(p);
  const how = terms === 'credits' ? `we paid ${price} credits for him` : `we signed ${termsText(terms, price)} for him`;
  const theirs = `${Name(payer)} ${terms === 'credits' ? `paid ${price} credits` : `signed ${termsText(terms, price)}`} for its ${who}: we have handed him back.`;
  if (!ransomRelease(s, p.id, how, theirs)) return false;
  if (terms === 'credits') {
    s.players[payer].credits -= price;
    s.players[holder].credits += price;
  } else {
    setPair(s, payer, holder, 'c', s.tick + RANSOM_CEASEFIRE_TICKS);
    // As a treaty signed: a treaty offer between the two to the player is spent.
    const offers = s.grand!.offers?.filter(o => !(o.from === payer && holder === 0) && !(o.from === holder && payer === 0));
    if (offers && offers.length !== s.grand!.offers!.length) s.grand = { ...s.grand!, offers };
  }
  dropOffers(s, r => r.prisoner === p.id);
  return true;
}

function dropOffers(s: GameState, gone: (r: RansomOffer) => boolean): void {
  const list = s.grand?.ransoms;
  if (!list || !list.some(gone)) return;
  const kept = list.filter(r => !gone(r));
  if (kept.length) s.grand = { ...s.grand!, ransoms: kept };
  else {
    const { ransoms: _r, ...rest } = s.grand!;
    s.grand = rest;
  }
}

/** The offer or ask made (ransomProblem was null), on a cloned state. A computer side answers at once. */
export function doRansom(s: GameState, side: Owner, id: number, terms: RansomTerms): void {
  const p = s.prisoners!.find(x => x.id === id)!;
  const other = side === p.of ? p.by : p.of;
  const price = terms === 'credits' ? ransomPrice(p) : 0;
  if (person(s, other)) {
    stand(s, p, side, other, terms, price);
    tell(s, side, `We have put our terms to ${name(other)}: ${termsText(terms, price)}.`, 'info');
    return;
  }
  const v = ransomVerdict(s, other, p, terms, price);
  if (v.accept && settle(s, p, terms, price)) return;
  const who = side === p.of ? `our ${prisonerName(p)}` : `its ${prisonerName(p)}`;
  const c = counter(s, other, p, terms, price);
  if (c !== null) {
    tell(s, side, `${Name(other)} refuses ${termsText(terms, price)} for ${who}.`, 'bad');
    stand(s, p, other, side, 'credits', c);
  } else tell(s, side, `${Name(other)} refuses ${termsText(terms, price)} for ${who}. ${v.why}`, 'bad');
}

// ---------------------------------------------------------------------------------------------
// Answering

/** Why `side` may not give this answer to ransom offer `offer` now, or null. Declining needs only the offer. */
export function ransomAnswerProblem(s: GameState, side: Owner, offer: unknown, accept: unknown): string | null {
  if (!diplomacyOn(s)) return 'No diplomacy in this battle';
  const r = s.grand!.ransoms?.find(x => x.id === offer);
  if (!r) return 'No such offer';
  if (r.to !== side) return 'Not an offer to you';
  if (typeof accept !== 'boolean') return 'Not an answer';
  if (r.expires <= s.tick) return 'The offer has lapsed';
  const p = s.prisoners?.find(x => x.id === r.prisoner);
  if (!p) return 'He is no longer held';
  if (!accept) return null;
  if (!alive(s, p.of) || !alive(s, p.by)) return 'That power is out of the war';
  if (r.terms === 'ceasefire' && stanceOf(s, p.of, p.by) !== 'w') return 'No longer at war';
  if (r.terms === 'credits' && s.players[p.of].credits < r.price) return side === p.of ? `You cannot pay ${r.price} credits` : `They cannot pay ${r.price} credits`;
  if (!handBackAt(s, p)) return 'Nowhere to hand him back';
  return null;
}

/** The answer given (ransomAnswerProblem was null), on a cloned state. */
export function doRansomAnswer(s: GameState, side: Owner, offer: number, accept: boolean): void {
  const r = s.grand!.ransoms!.find(x => x.id === offer)!;
  const p = s.prisoners!.find(x => x.id === r.prisoner)!;
  dropOffers(s, x => x.id === offer);
  if (accept && settle(s, p, r.terms, r.price)) return;
  const who = prisonerName(p);
  tell(s, side, `We refuse ${name(r.from)}'s terms for ${side === p.of ? 'our' : 'its'} ${who}.`, 'info');
  tell(s, r.from, `${Name(side)} refuses our terms for ${r.from === p.of ? 'our' : 'its'} ${who}.`, 'bad');
}

// ---------------------------------------------------------------------------------------------
// The beat

/**
 * After the diplomatic step, every second: an offer whose prisoner is no longer held, or whose powers are
 * not both in the war, is void (both told); one past its time lapses. On the beat, each computer side
 * bargains over the prisoners it holds or has lost. A no-op without prisoners or offers, and outside a
 * Grand War with diplomacy.
 */
export function ransomStep(s: GameState): void {
  if (!s.prisoners && !s.grand?.ransoms) return;
  if (!diplomacyOn(s) || s.winner !== null || s.tick === 0 || s.tick % 10 !== 0) return;
  if (s.grand!.ransoms) {
    const held = (r: RansomOffer) => s.prisoners?.find(p => p.id === r.prisoner);
    for (const r of s.grand!.ransoms) {
      if (held(r) && alive(s, r.from) && alive(s, r.to)) continue;
      const text = `The offer over a prisoner is void: ${held(r) ? 'a power is out of the war' : 'he is no longer held'}.`;
      tell(s, r.to, text, 'info');
      tell(s, r.from, text, 'info');
    }
    dropOffers(s, r => !held(r) || !alive(s, r.from) || !alive(s, r.to) || r.expires <= s.tick);
  }
  if (!s.prisoners || s.tick % DIPLO_BEAT !== 0) return;
  const beat = s.tick / DIPLO_BEAT;
  for (const p of s.prisoners.slice()) {
    if (s.tick - p.at < RANSOM_AI_WAIT || (beat + p.id) % RANSOM_AI_BEATS !== 0) continue;
    if (!s.prisoners?.includes(p) || ransomFor(s, p.id) || !alive(s, p.of) || !alive(s, p.by)) continue;
    computerRansom(s, p);
  }
}

/** A computer side's move over prisoner `p`: an offer to a person, or a bargain struck at once with another computer side. */
function computerRansom(s: GameState, p: Prisoner): void {
  const holderBot = !person(s, p.by);
  const payerBot = !person(s, p.of);
  if (!holderBot && !payerBot) return;
  const war = stanceOf(s, p.of, p.by) === 'w';
  const fair = ransomPrice(p);
  const peace = (judge: Owner) => war && proposalScore(s, judge, judge === p.by ? p.of : p.by, 'c').score >= ceasefireBar(s, judge, p);
  if (holderBot && payerBot) {
    if (peace(p.by) && peace(p.of)) {
      settle(s, p, 'ceasefire', 0);
      return;
    }
    const ask = askPrice(s, p);
    if (ask <= bidMax(s, p)) settle(s, p, 'credits', ask);
    return;
  }
  if (holderBot) {
    // The holder asks: peace for him if it wants peace, else its price if the player can pay it.
    if (peace(p.by)) stand(s, p, p.by, p.of, 'ceasefire', 0);
    else {
      const ask = askPrice(s, p);
      if (s.players[p.of].credits >= ask) stand(s, p, p.by, p.of, 'credits', ask);
    }
    return;
  }
  // His side offers: peace if it would take it, else what it will pay, up to the fair price.
  if (peace(p.of)) stand(s, p, p.of, p.by, 'ceasefire', 0);
  else {
    const bid = Math.min(bidMax(s, p), fair);
    if (bid >= fair * RANSOM_COUNTER_FLOOR) stand(s, p, p.of, p.by, 'credits', bid);
  }
}

// ---------------------------------------------------------------------------------------------
// Saves

/**
 * migrateState's part, after migratePrisoners: offers kept only when sound (whole ids and ticks, two
 * different sides that are the prisoner's side and his holder, a prisoner still held, a price that fits the
 * terms, one offer per prisoner), and only in a Grand War with diplomacy; none left, the field goes.
 */
export function migrateRansoms(out: GameState): void {
  const g = out.grand;
  if (!g || g.ransoms === undefined) return;
  const kept: RansomOffer[] = [];
  const int = (v: unknown, min: number) => Number.isInteger(v) && (v as number) >= min;
  if (diplomacyOn(out) && Array.isArray(g.ransoms))
    for (const raw of g.ransoms as unknown[]) {
      if (!raw || typeof raw !== 'object') continue;
      const r = raw as Partial<RansomOffer>;
      const p = out.prisoners?.find(x => x.id === r.prisoner);
      if (!p || !int(r.id, 1) || !int(r.expires, 0) || (r.terms !== 'credits' && r.terms !== 'ceasefire')) continue;
      if (!((r.from === p.of && r.to === p.by) || (r.from === p.by && r.to === p.of))) continue;
      if (r.terms === 'credits' ? !int(r.price, 1) || r.price! > 1e6 : r.price !== 0) continue;
      if (kept.some(k => k.id === r.id || k.prisoner === r.prisoner)) continue;
      kept.push({ id: r.id!, prisoner: r.prisoner!, from: r.from!, to: r.to!, terms: r.terms, price: r.price!, expires: r.expires! });
    }
  if (kept.length) out.grand = { ...g, ransoms: kept };
  else {
    const { ransoms: _r, ...rest } = g;
    out.grand = rest;
  }
}
