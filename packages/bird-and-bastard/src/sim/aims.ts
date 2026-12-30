/**
 * How each aim of the story is come by, for whoever advises (advice.ts): the order or the building that would bring it nearer today, or, where nothing that can be ordered would,
 * a line saying truly what has to come first. Every aim of every chapter has the one or the other (scripts/drive-advice.ts goes through them all).
 */
import { CHAPTERS, endOf, lastAim, promised, promisedPrice, wayTo } from './chapters';
import { homesIn, levelCap, needsFor, raiseCost, tierName } from './growth';
import { inStore, totalHands } from './logistics';
import { billsAhead, meanHeart, priceOf, roadOpen, spentAhead, wageBill } from './manor';
import { lordOf } from './lords';
import { PIEL } from './pielbase';
import { BOND } from './pielrules';
import { money } from './money';
import { objectives } from './objectives';
import { closed, refusal, toolsFor, trackCost } from './orders';
import { manorsOf } from './land';
import { COURTED_MOST, FEAST, MARRY_FAVOUR, SUIT_COST, askingPrice, borders, giftBuys, oddsOf, priceOf as landPrice, the, wallFee } from './realm';
import { FOOD, GOODS, GOOD_NAME, MAX_LEVEL, RECIPES, RULES, SEASON, an, makes, plagueOf, someOf } from './rules';
import { INDENTURE } from './warrules';
import type { GameAction, GameState, Good, Kind } from './types';

export type Way = { build: Kind } | { raise: Kind } | { make: Good } | { order: GameAction; label: string; cost: string } | null;

/** Silver there is over what the next two quarter days want and what the packmen have been told to bring. */
export const toSpare = (s: GameState): number => s.silver - billsAhead(s) - spentAhead(s);

/** Pence for a point of a great man's favour. */
const A_POINT = 480;
const MADE: readonly string[] = ['ale', 'cloth', 'iron', 'wool'];
const kindName = (k: Kind) => RULES[k].name.toLowerCase().replace('austhwaite ', '');
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const list = (x: string[]) => (x.length < 2 ? x.join('') : `${x.slice(0, -1).join(', ')} and ${x[x.length - 1]}`);

/** The first thing missing on the way to making a good, from the ground up. */
export function towards(s: GameState, g: Good, deep = 0): Kind | 'barley' | null {
  if (deep > 5) return null;
  if (g === 'barley') return s.buildings.some(b => b.kind === 'farm' && b.crop === 'barley') ? null : 'barley';
  const maker = (Object.keys(RULES) as Kind[]).find(k => RULES[k].gives === g) ?? (Object.keys(RULES) as Kind[]).find(k => makes(k, g));
  if (!maker) return null;
  const r = RECIPES[maker];
  for (const x of [r?.in, r?.fuel?.good]) if (x) { const t = towards(s, x, deep + 1); if (t) return t; }
  return s.buildings.some(b => b.kind === maker) ? null : maker;
}
/** Everything that has a hand in making a good, from the ground up. */
export function makersOf(g: Good, out: Kind[] = []): Kind[] {
  const maker = g === 'barley' ? 'farm' : (Object.keys(RULES) as Kind[]).find(k => RULES[k].gives === g) ?? (Object.keys(RULES) as Kind[]).find(k => makes(k, g));
  if (!maker || out.includes(maker)) return out;
  const r = RECIPES[maker];
  for (const x of [r?.in, r?.fuel?.good]) if (x) makersOf(x, out);
  out.push(maker);
  return out;
}

/** So many more loads of a good as there is silver to spare for, brought by the packmen up to `most` in store; null when it would be fewer than one. */
function bought(s: GameState, g: Good, most: number, /** Wages of the next quarter day are kept, and not of the two. */ near = false): Way {
  if (!s.setup.manor || !roadOpen(s)) return null;
  const has = inStore(s, g);
  const ask = priceOf(s, g).ask;
  const standing = Math.max(0, s.trade[g].buy - has) * ask;
  const n = Math.min(most - has, Math.floor(((near ? s.silver - wageBill(s) - spentAhead(s) : toSpare(s)) + standing) / ask));
  if (n < 1 || s.trade[g].buy >= has + n) return null;
  const order: GameAction = { type: 'TRADE', good: g, sell: s.trade[g].sell < 0 ? -1 : Math.max(s.trade[g].sell, most), buy: has + n };
  return { order, label: `Buy up to ${someOfLoads(n)}`, cost: `${money(ask)} a load. The strongbox holds ${money(s.silver)}.` };
}
const someOfLoads = (n: number) => `${n} ${n === 1 ? 'load' : 'loads'}`;

/** Whether the road is shut for the pestilence. In winter it is only the packmen who stay away. */
const shutIn = (s: GameState): boolean => { const c = s.chapter; return s.setup.pestilence && (c.stage === 'sick' || (c.stage === 'warned' && c.choice === 'shut') || (c.stage === 'after' && s.tick < plagueOf(s).again)); };
/** Whether two houses are before the court against one another, whichever brought it. */
const atLaw = (s: GameState, i: number) => s.realm!.suits.some(x => (x.by === 0 && x.against === i) || (x.by === i && x.against === 0));
/** The house that would marry soonest, and what is still wanting. Nobody is courted while there is a suit between you. */
function suitor(s: GameState): { house: number; no: string | null; favour: number } | null {
  const r = s.realm;
  if (!r) return null;
  const all = r.houses.map((h, i) => ({ house: i + 1, no: refusal(s, { type: 'MARRY', house: i + 1 }), favour: h.favour, failed: h.failed })).filter(x => !x.failed && x.no !== 'Monks do not marry.');
  return all.sort((p, q) => Number(atLaw(s, p.house)) - Number(atLaw(s, q.house)) || Number(p.no !== null) - Number(q.no !== null) || q.favour - p.favour || p.house - q.house)[0] ?? null;
}
/** The house being courted for a marriage the chapter still asks for, or 0 when that is done, is not asked, or cannot be. */
export function courted(s: GameState): number {
  if (s.saga?.chapter !== 5 || s.chapter.met.includes('kin') || s.realm?.houses.some(h => h.wed)) return 0;
  const x = suitor(s);
  // What only favour, ale or silver stands in the way of can still be.
  return x && !atLaw(s, x.house) && (x.no === null || /think better|A wedding wants|would cost/.test(x.no)) ? x.house : 0;
}
/** What is being made for an aim that is not met, or for the next tier: nobody is told to stop it. */
export function madeFor(s: GameState): ReadonlySet<Kind> {
  const goods: Good[] = [];
  if (s.saga && s.saga.chapter > 1) for (const o of objectives(s)) if (!s.chapter.met.includes(o.id)) {
    if (MADE.includes(o.id)) goods.push(o.id as Good);
    if (o.id === 'kin' && courted(s) && inStore(s, 'ale') < FEAST.ale) goods.push('ale');
    if (o.id === 'ponies') goods.push('hay', 'leather');
  }
  // In the ninth the arms are part of what it is judged on, and whatever feeds the smith is wanted with him.
  if (s.saga?.chapter === PIEL && !s.chapter.met.includes('arms')) goods.push('arms');
  const out = new Set<Kind>(goods.flatMap(g => makersOf(g)));
  if (goods.includes('leather')) out.add('stable');
  // Corn and fuel are for everybody, and are weighed by themselves.
  for (const k of ['farm', 'peat', 'woodcutter'] as const) out.delete(k);
  return out;
}

export function leadTo(s: GameState, aim: string): Way {
  const no = s.saga?.chapter ?? 1;
  if (no < 2 || !s.setup.manor) return null;
  if (MADE.includes(aim)) return { make: aim as Good };
  if (aim === 'stones') {
    // The path with most waiting at either end of it, of those there is stone for.
    const waiting = (r: GameState['roads'][number]) => s.flags.reduce((n, f) => n + (f.id === r.a || f.id === r.b ? f.goods.length : 0), 0);
    const can = s.roads.filter(r => refusal(s, { type: 'TRACK', road: r.id }) === null && inStore(s, 'stone') >= trackCost(r));
    const r = can.sort((p, q) => waiting(q) - waiting(p) || trackCost(p) - trackCost(q) || p.id - q.id)[0];
    return r ? { order: { type: 'TRACK', road: r.id }, label: 'Lay a path with stone', cost: `${someOf(trackCost(r), 'stone')}, of ${inStore(s, 'stone')} in store.` } : bought(s, 'stone', inStore(s, 'stone') + 6);
  }
  if (aim === 'arms') { const o = objectives(s).find(x => x.id === 'arms'); return o ? bought(s, 'arms', o.at(s)[1], no === PIEL) : null; }
  if (aim === 'food' || aim === 'road') {
    const o = objectives(s).find(x => x.id === aim)!;
    const [now, need] = o.at(s);
    if (now >= need) return null;
    // What feeds a house for least, brought in over what is there of it.
    const g = FOOD.slice().sort((p, q) => priceOf(s, p).ask - priceOf(s, q).ask || FOOD.indexOf(p) - FOOD.indexOf(q))[0];
    return bought(s, g, Math.min(99, inStore(s, g) + need - now));
  }
  if (aim === 'heart' && s.terms.wage === 'custom' && !s.terms.unpaid && toSpare(s) > wageBill(s) * 6 + 60) {
    const order: GameAction = { type: 'TERMS', wage: 'good', rent: s.terms.rent };
    return refusal(s, order) === null ? { order, label: 'Pay good wages', cost: `Another ${money(wageBill(s))} every quarter day. The strongbox holds ${money(s.silver)}.` } : null;
  }
  if (aim === 'kin') {
    const x = suitor(s);
    if (!x || atLaw(s, x.house)) return null;
    // The feast wants its ale before anything: what brews it is begun again, all the way up from the barley, and then the packmen are asked.
    if (/A wedding wants/.test(x.no ?? '')) return makersOf('ale').every(k => s.buildings.some(b => b.kind === k && b.up && b.on)) ? bought(s, 'ale', FEAST.ale) : { make: 'ale' };
    if (x.no === null) return toSpare(s) < FEAST.silver ? null : { order: { type: 'MARRY', house: x.house }, label: `Marry into ${the(s, x.house)}`, cost: `${money(FEAST.silver)} and ${someOf(FEAST.ale, 'ale')} for the feast.` };
    if (!/think better/.test(x.no)) return null;
    const pts = Math.min(5, MARRY_FAVOUR - x.favour, COURTED_MOST - s.realm!.houses[x.house - 1].courted, Math.floor(toSpare(s) / 120));
    if (pts < 1 || giftBuys(pts * 120, false) < 1) return null;
    return { order: { type: 'GIFT', house: x.house, good: null, n: pts * 120 }, label: `Send ${money(pts * 120)} to ${the(s, x.house)}`, cost: `${money(pts * 120)}, of the ${money(s.silver)} in the strongbox. They think ${x.favour} of you, and would marry at ${MARRY_FAVOUR}.` };
  }
  if (aim === 'law' && !s.realm?.suits.length && toSpare(s) >= SUIT_COST * 2) {
    const l = manorsOf(s);
    // Never the house that is being courted: ten pounds of gifts are lost in an afternoon at the bar.
    const kind = courted(s);
    const x = l.manors.filter(m => borders(l, s.holds!, m.id) && s.realm!.owner[m.id] !== kind && refusal(s, { type: 'SUE', manor: m.id }) === null).map(m => ({ m, odds: oddsOf(s, { manor: m.id, by: 0, against: s.realm!.owner[m.id], counsel: false }) })).sort((p, q) => q.odds - p.odds || p.m.id - q.m.id)[0];
    if (x && x.odds >= 40) return { order: { type: 'SUE', manor: x.m.id }, label: `Sue for ${x.m.name}`, cost: `${money(SUIT_COST)} each time the court sits, and the goodwill of whoever holds it. The chance is about ${x.odds} in 100.` };
    return null;
  }
  if (aim === 'ponies' && s.buildings.some(b => b.kind === 'stable' && b.up)) {
    // The stable stands: what it is short of comes next, its hay and then leather for the harness.
    if (towards(s, 'hay')) return { make: 'hay' };
    if (inStore(s, 'leather') < 2) return bought(s, 'leather', 8) ?? { make: 'leather' };
    return { make: 'hay' };
  }
  // Nothing goes to the king in the ninth while the arms it is judged on are still to be found the silver for.
  if (no === PIEL && aim === 'crown' && !s.chapter.met.includes('arms')) return null;
  const w = wayTo(s, aim);
  if (w && 'order' in w && w.order.type === 'GIFT' && w.order.house < 0) {
    // Nor with what the packmen are already to be paid; and in the ninth, which has a use for silver later, never more than a fifth of the box at once.
    const n = Math.min(w.order.n, no === PIEL ? Math.max(1, Math.floor(s.silver / 5 / A_POINT)) * A_POINT : Infinity, Math.floor(toSpare(s) / A_POINT) * A_POINT);
    if (n < A_POINT) return null;
    return n === w.order.n ? w : { order: { ...w.order, n }, label: w.label.replace(money(w.order.n), money(n)), cost: `${money(n)}, of the ${money(s.silver)} in the strongbox, and it is worth ${n / A_POINT} more of his good opinion.` };
  }
  if (w && 'order' in w) {
    // Nothing the story asks for is bought with what the next quarter days want. For the manor a chapter is about, the coming one is enough, and in the last season nothing is kept back.
    const pence = spends(s, w.order);
    const keep = w.order.type === 'BUY' ? (late(s) ? 0 : wageBill(s)) : billsAhead(s) + (w.order.type === 'RETAIN' ? w.order.men * INDENTURE : 0);
    if (pence && s.silver - pence < keep) return null;
  }
  return w;
}
/** The last season of the chapter in hand. */
const late = (s: GameState): boolean => s.tick >= endOf(CHAPTERS[(s.saga?.chapter ?? 1) - 1]) - SEASON;
/** Pence an order takes out of the strongbox the moment it is given. */
export function spends(s: GameState, a: GameAction): number {
  if (refusal(s, a) !== null) return 0;
  switch (a.type) {
    case 'GIFT': return a.good === null ? a.n : 0;
    case 'BUY': return s.realm!.owner[a.manor] > 0 ? askingPrice(s, a.manor) : landPrice(s, a.manor);
    case 'WALL': return wallFee(s, a.manor);
    case 'RETAIN': return Math.max(0, a.men - (s.guard?.kept?.men ?? 0)) * INDENTURE;
    case 'PLACE': return toolsFor(s, a.kind);
    case 'MARRY': return FEAST.silver;
    case 'SUE': return SUIT_COST;
    default: return 0;
  }
}

/** What a building waits for before it can be begun or raised, said as far as it is so. */
function stepsFor(s: GameState, k: Kind, level = 1): string {
  const it = level > 1 ? `The ${k === 'chapel' ? 'church' : kindName(k)}` : cap(an(kindName(k)));
  const b = s.buildings.filter(x => x.kind === k).sort((p, q) => q.level - p.level || p.id - q.id)[0];
  if (level < 2 && b) return b.up ? '' : `The ${kindName(k)} is going up.`;
  if (level > 1 && !b) return stepsFor(s, k);
  if (level > 1 && b.pile) return `${it} is being raised.`;
  const shut = level > 1 ? (levelCap(s.tier) < level ? `${it} can be raised so high when the dale is ${an(tierName(level - 1).toLowerCase())}.` : null) : closed(s, k);
  if (shut) return level > 1 ? shut : `${it} ${k === 'butts' ? 'come' : 'comes'} first. ${shut}`;
  const cost = level > 1 ? raiseCost(b, b.level + 1) : RULES[k].cost;
  const short = GOODS.filter(g => (cost[g] ?? 0) > inStore(s, g));
  if (short.length) return `${it} ${k === 'butts' ? 'want' : 'wants'} ${list(GOODS.filter(g => cost[g]).map(g => someOf(cost[g]!, g)))}, and there ${inStore(s, short[0]) > 1 || (!inStore(s, short[0]) && /s$/.test(GOOD_NAME[short[0]])) ? 'are' : 'is'} ${list(short.map(g => (inStore(s, g) ? `${someOf(inStore(s, g), g)}` : `no ${GOOD_NAME[g]}`)))}.`;
  if (level < 2 && toolsFor(s, k) > s.silver) return `${it} costs ${money(toolsFor(s, k))}, and the strongbox holds ${money(s.silver)}.`;
  return `${it} ${k === 'butts' ? 'are' : 'is'} what it wants, as soon as there are hands, goods and good ground for it.`;
}

/** What has to come first for an aim that is not met, in a sentence or two, and never more than is so. */
export function comesFirst(s: GameState, aim: string): string {
  const no = s.saga?.chapter ?? 1;
  const h = homesIn(s);
  const purse = `the strongbox holds ${money(s.silver)}`;
  if (MADE.includes(aim)) {
    const g = aim as Good;
    const k = towards(s, g);
    if (k === 'barley') return 'A farm sown with barley comes first.';
    if (k) return stepsFor(s, k) || `${cap(an(kindName(k)))} comes first.`;
    const chain = makersOf(g);
    const off = chain.find(x => !s.buildings.some(b => b.kind === x && b.up && b.on));
    if (off) return s.buildings.some(b => b.kind === off && !b.up) ? `The ${kindName(off)} is going up.` : `Work is stopped at the ${kindName(off)}.`;
    return `${cap(list(chain.filter(x => x !== 'farm').map(kindName)))}: ${chain.length > 1 ? 'all of it stands' : 'it stands'}, and it is a matter of hands and time.`;
  }
  switch (aim) {
    case 'homes': {
      if (shutIn(s)) return 'Nobody new comes in while the road is shut.';
      const room = s.buildings.reduce((n, b) => n + (b.kind === 'cottage' ? Math.max(0, (b.up ? b.level + (b.pile ? 1 : 0) : 1) - b.homes) : 0), 0);
      return room ? `There is a roof ready or in hand for ${room} more. They come one at a time, while there is food to spare.` : 'Every new cottage brings one, and every floor on an old one another, while there is food to spare.';
    }
    case 'heart': return s.terms.unpaid ? 'Wages that were not paid come first.' : `Hearts go by the season: with wages paid, a full larder and a chapel near, they rise. They stand at ${meanHeart(s)}.`;
    case 'tier': { const left = needsFor(s, s.tier + 1).filter(n => n.now < n.need); return `It still wants ${list(left.map(n => `${/^[A-Z]/.test(n.text) ? n.text.charAt(0).toLowerCase() + n.text.slice(1) : n.text}${n.need > 1 ? `, of which there are ${n.now}` : ''}`))}.`; }
    case 'chapel': return stepsFor(s, 'chapel');
    case 'watch': return stepsFor(s, 'watch');
    case 'pele': return stepsFor(s, 'pele');
    case 'church': return stepsFor(s, 'chapel', 2);
    case 'market': return stepsFor(s, 'market');
    case 'hall': return stepsFor(s, 'hall', Math.min(MAX_LEVEL, s.buildings[0].level + 1));
    case 'half': case 'haven': return owing(s);
    case 'kin': { const x = suitor(s); return !x ? 'There is no house left to marry into.' : atLaw(s, x.house) ? 'Nobody marries into a house he is at law with. The suit must end first.'
      : x.no ?? `A wedding costs ${money(FEAST.silver)}, and ${purse}. Of that ${money(billsAhead(s))} is kept back for the next two quarter days${spentAhead(s) ? `, and ${money(spentAhead(s))} for what the packmen have been told to bring` : ''}.`; }
    case 'law': return s.realm?.suits.some(x => x.by === 0 || x.against === 0) ? 'There is a suit of yours before the court. It sits at its own times.' : `A suit costs ${money(SUIT_COST)} each time the court sits. Bring one when there is silver to spare, or answer one when it is brought.`;
    case 'stones': return `A path wants stone for every step of it, and there ${inStore(s, 'stone') === 1 ? 'is 1 load' : `are ${inStore(s, 'stone') || 'no'} loads`} in store. A quarry cuts it, and the packmen sell it.`;
    case 'arms': return `Arms are ${money(priceOf(s, 'arms').ask)} a load from the packmen, and ${purse}, with ${money(billsAhead(s))} of it wanted by the next two quarter days. ${s.buildings.some(b => b.kind === 'smithy' && b.up) ? 'The smith can make them from iron.' : 'A smithy with iron would make them.'}`;
    case 'bows': return s.buildings.some(b => b.kind === 'butts' && b.up) ? `They shoot at the butts every Sunday, and it goes up a little every season. It stands at ${s.guard?.practice ?? 0}.` : stepsFor(s, 'butts');
    case 'lord': case 'two': return `Favour is bought at ${money(A_POINT)} a point, or earned by an answer. The next two quarter days will want ${money(billsAhead(s))}, and ${purse}.`;
    case 'food': case 'road': return `More must be grown, baked and caught than is eaten. The dale has ${h} households and ${totalHands(s)} hands.`;
    case 'kept': { const n = (6 - (s.guard?.kept?.men ?? 0)) * INDENTURE; return `Six men want ${money(n)} at the sealing, and ${purse}.`; }
    case 'purse': {
      const o = objectives(s).find(x => x.id === 'purse');
      if (no === PIEL && !s.saga!.marks.bound) return `It is counted from Michaelmas 1487. There is ${money(s.silver)} today.${s.saga!.marks.surety ? ` You are bound in ${money(BOND)} for Sir Thomas Broughton, and if he is out against the king it will be had at Michaelmas, or as much of it as there is.` : ''}`;
      return `There is ${money(Math.max(0, (o ? o.at(s)[1] : 2400) - s.silver))} still to find: goods sold, and cottages let at a rent.`;
    }
    case 'crown': return `${s.saga!.marks.told ? 'He has heard, and thinks' : 'It is counted when word of the summer has come to him, in June 1487. Today he thinks'} ${lordOf(s, 'crown')?.favour ?? 0} of you. Favour is bought at ${money(A_POINT)} a point, or earned by an answer, and ${purse}.`;
    case 'men': return 'Men come of households: more cottages, and none away.';
    case 'ponies': return s.buildings.some(b => b.kind === 'stable' && b.up) ? 'The stable breeds them, one at a time, while it has hay and leather.' : stepsFor(s, 'stable');
    case 'last':
      if (no === 2) { const [now, want] = lastAim(s); return now < want ? comesFirst(s, 'homes') : `There are ${h} now, and what counts is how many are there on the day.${!shutIn(s) ? '' : ' Nobody new comes in while the road is shut.'}`; }
      if (no === 3) return owing(s);
      if (no === 4) return 'Goods sold to the packmen and the boats are what counts: whatever there is over, put on sale.';
      if (no === 5) return s.buildings[0].level < MAX_LEVEL ? stepsFor(s, 'hall', s.buildings[0].level + 1) : comesFirst(s, 'homes');
      if (no === 6) return comesFirst(s, 'lord');
      if (no === PIEL) { const [now, need] = objectives(s).find(x => x.id === 'arms')!.at(s); return now < need && !s.chapter.met.includes('arms') ? `There ${now === 1 ? 'is 1 load' : `are ${now || 'no'} loads`} of arms in store, of ${need}. ${comesFirst(s, 'arms')}` : 'What is in store on the day is what counts. The corn of 1487 is cut between Michaelmas and Christmas, by whoever is there to cut it.'; }
      if (no === 7) return 'Men, and something to put in their hands: households, arms in store, and timber for bows.';
      return comesFirst(s, 'homes');
  }
  return '';
}
/** What is still to be found for the manor kept for you. */
function owing(s: GameState): string {
  const id = promised(s);
  if (id < 0) return 'It has not been offered yet.';
  const name = manorsOf(s).manors[id].name;
  const price = s.saga?.chapter === 3 ? promisedPrice(s, id) : landPrice(s, id);
  if (s.silver < price) return `There is ${money(price - s.silver)} still to find for ${name}.`;
  return refusal(s, { type: 'BUY', manor: id }) ?? `There is silver enough for ${name}, but not for the coming quarter’s wages as well.`;
}
