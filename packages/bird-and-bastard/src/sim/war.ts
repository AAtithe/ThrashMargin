/**
 * Raids, feuds and sieges (dalegarth-design.md §10, "D7 as it is to be built"). This is the door: the screens, the picture
 * and the rest of the rules take everything of war from here. The rules themselves are in `warrules.ts` (the numbers),
 * `warmen.ts` (levies and arms), `warroad.ts` (the ways and the watch), `warfare.ts` (bands, fights and sieges),
 * `warpeace.ts` (feuds and where trouble comes from), `warmind.ts` (how a house answers) and `warread.ts` (what the screens ask).
 */
import { distance } from './lattice';
import { tierName } from './growth';
import { mapOf, passable } from './maps';
import { manorsOf } from './land';
import { inStore } from './logistics';
import { pay } from './manor';
import { money } from './money';
import { The, the } from './realm';
import { an, yearOf } from './rules';
import { tell } from './tick';
import { wing } from './wings';
import { bowmen, callUp, callable, canCall, sendHome, sheltered, shutUp, towers, wouldDraw } from './warmen';
import { afield, callOff, goHome, postOf, sendBand, takings, turnOf } from './warfare';
import { judgedAt, settleUp, shake } from './warpeace';
import { anyone, termsOf } from './warread';
import { doorAt, wayFor } from './warroad';
import { INDENTURE, KEEP_MOST, MUSTER, NEVER_BURNT, PERCY_FEE, STOWED, WAR_FROM, WAR_TIER, count, isTower } from './warrules';
import type { Feud, GameAction, GameState, Men, Siege } from './types';

export { ARMS_KINDS, ARM_NAME, FIGHT_ROUND, INDENTURE, RIDERS, WAR_LOOK, count, isTower, noMen, roomIn } from './warrules';
export { alarms, inView, levyForecast, raidForecast, raidTargets, sight, termsOf } from './warread';
export type { Alarm, LevyForecast, RaidForecast, Terms } from './warread';
export { bandName, larderOf, nodeOf, strengthOf, warTurn } from './warfare';
/** What war has taken, burnt and brought in: `s.guard.raid`, a good at a time. The Michaelmas account has the year's in each stock line and in `raids`. */
export { loadsOf } from './warrules';
export { bowmen, canCall, grown, menOut, mostMen, room, sheltered, underArms } from './warmen';
export { beaconSees, wouldSee } from './warroad';

export type WarOrder = Extract<GameAction, { type: 'RETAIN' | 'LEVY' | 'STAND_DOWN' | 'POST' | 'POSTURE' | 'SHUT' | 'RAID' | 'CHASE' | 'RELIEVE' | 'RECALL' | 'SETTLE' | 'ARBITRATE' }>;
const WAR_ORDERS: readonly string[] = ['RETAIN', 'LEVY', 'STAND_DOWN', 'POST', 'POSTURE', 'SHUT', 'RAID', 'CHASE', 'RELIEVE', 'RECALL', 'SETTLE', 'ARBITRATE'];
export const isWarOrder = (a: GameAction): a is WarOrder => WAR_ORDERS.includes(a.type);
export const feudWith = (s: GameState, house: number): Feud | undefined => s.war?.feuds.find(f => f.house === house);
export const siegeOf = (s: GameState, building: number): Siege | undefined => s.war?.sieges.find(x => x.building === building && x.against === 0);

const loads = (n: number) => `${n} ${n === 1 ? 'load' : 'loads'}`;
/** The most men a house may keep by indenture, by its tier. */
export const keepMost = (s: GameState): number => (s.tier + 1) * KEEP_MOST;
/** Whether anybody is in sight and coming. */
const w0 = (s: GameState): boolean => s.war!.bands.some(b => b.against === 0 && b.seen > 0 && b.stage !== 'home');
/** Your men at home are at grips with somebody. */
const engaged = (s: GameState): boolean => s.war!.fights.some(f => f.sideB === 0 && !f.b);
/** Why these men could not go out of those at home, or null. */
function cannotGo(s: GameState, men: Men): string | null {
  const g = s.guard!;
  if (!anyone(men)) return 'Somebody has to go.';
  if (g.shut) return 'The gates are shut on them. Open the gates first.';
  if (engaged(s)) return 'Your men at home are fighting.';
  if (men.bill > g.men.bill || men.bow > g.men.bow || men.horse > g.men.horse) return count(g.men) ? `You have not so many under arms at home: ${count(g.men)} in all.` : 'Nobody is under arms at home. Call men up first.';
  return null;
}

/** Why an order cannot be given, in a sentence for the screen, or null. */
export function warRefusal(s: GameState, a: WarOrder): string | null {
  const g = s.guard;
  const w = s.war;
  const r = s.realm;
  if (!g || !w || !r) return 'There is no war in this dale.';
  switch (a.type) {
    case 'RETAIN': {
      const now = g.kept?.men ?? 0;
      if (!s.saga || s.saga.chapter < 7) return 'Nobody serves by indenture in this dale.';
      if (!Number.isInteger(a.men) || a.men < 0) return 'Not a number of men.';
      if (a.men === now) return now ? `You keep ${now} already.` : 'You keep none.';
      if (engaged(s)) return 'They are fighting.';
      const most = keepMost(s);
      if (a.men > most) return `${an(tierName(s.tier).toLowerCase()).replace(/^a/, 'A')} can find beds for ${most} and no more.`;
      const fee = (a.men - now) * INDENTURE;
      return fee > s.silver ? `They want ${money(INDENTURE)} each to seal, ${money(fee)} in all, and the strongbox holds ${money(s.silver)}.` : null;
    }
    case 'LEVY': {
      if (s.tier < WAR_TIER) return 'A hamlet has no levy to call. It comes with a township.';
      if (!anyone(a.men)) return 'Say how many are to come, and how they are to be armed.';
      if (a.manors !== null && !(Array.isArray(a.manors) && a.manors.length > 0 && a.manors.every(id => s.holds!.includes(id)))) return 'Those are not manors of yours.';
      if (g.shut) return 'The gates are shut, and nobody can come in to arms. Open them first.';
      if (engaged(s)) return 'Your men are fighting. Nobody can be armed until it is over.';
      const n = count(a.men);
      if (n > canCall(s)) return canCall(s) ? `No more than ${canCall(s)} more would come: two hands in three is all a dale will give.` : 'Nobody more would come: two hands in three is all a dale will give.';
      const there = callable(s, a.manors).reduce((k, x) => k + x[1], 0);
      if (n > there) return `There ${there === 1 ? 'is only one hand' : `are only ${there} hands`} to be had in those manors.`;
      if (a.men.horse > s.ponies) return s.ponies ? `There ${s.ponies === 1 ? 'is one pony' : `are ${s.ponies} ponies`} in the dale.` : 'There is not a pony in the dale to put a man on.';
      if (a.men.bow > bowmen(s)) return bowmen(s) ? `No more than ${bowmen(s)} more in the dale can draw a bow to any purpose. It comes with years at the butts, and not before.` : 'Nobody more in the dale can draw a bow to any purpose. It comes with years at the butts, and not before.';
      const need = wouldDraw(s, a.men);
      if (need.arms > inStore(s, 'arms')) return `They would need ${loads(need.arms)} of arms, and the stores hold ${inStore(s, 'arms')}. A smith makes them, and the packmen sell them.`;
      if (need.timber > inStore(s, 'timber')) return `Bows and shafts would take ${loads(need.timber)} of timber, and the stores hold ${inStore(s, 'timber')}.`;
      return null;
    }
    case 'STAND_DOWN':
      if (!count(g.men)) return 'Nobody is under arms at home.';
      return engaged(s) ? 'They are fighting.' : null;
    case 'POST': {
      if (!count(g.men)) return 'Nobody is under arms at home.';
      if (engaged(s)) return 'They are fighting where they stand.';
      if (g.shut) return 'They are in the tower, and the gates are shut.';
      const m = mapOf(s);
      if (a.node === -1) return g.post < 0 ? 'They stand at the hall already.' : null;
      if (!Number.isInteger(a.node) || a.node < 0 || a.node >= m.w * m.h) return 'Off the edge of the dale.';
      if (!passable(m, a.node)) return m.ground[a.node] === 'c' ? 'Nobody can stand on the crag.' : 'The river is too deep to stand in.';
      if (!s.holds!.includes(manorsOf(s).of[a.node])) return 'That is not your land.';
      return g.post === a.node ? 'They stand there already.' : null;
    }
    case 'POSTURE':
      if (a.posture !== 'hide' && a.posture !== 'stand' && a.posture !== 'none') return 'That is not an answer to raiders.';
      if (a.posture === g.posture) return 'That is what they will do already.';
      return a.posture === 'hide' && !towers(s).length ? 'There is no tower to shut up in.' : null;
    case 'SHUT':
      if (typeof a.shut !== 'boolean') return 'Open or shut?';
      if (a.shut === g.shut) return g.shut ? 'The gates are shut already.' : 'The gates are open already.';
      if (!a.shut) return null;
      if (!towers(s).length) return 'There is no tower to shut up in. Build a pele, or raise the hall to stone and slate.';
      return engaged(s) ? 'Your men are fighting. The gates cannot be shut on them.' : null;
    case 'RAID': {
      if (!Number.isInteger(a.house) || a.house < 1 || a.house > r.houses.length) return 'There is no such house.';
      const h = r.houses[a.house - 1];
      if (s.rivals) { const no = wing('rivals').strikeRefusal(s, a.house); if (no) return no; }
      else if (s.tick < WAR_FROM) return `Nobody rides out against a neighbour before Lady Day ${yearOf(WAR_FROM)}. The dead of the pestilence are hardly in the ground.`;
      if (s.tier < WAR_TIER) return 'A hamlet does not ride against anybody. Be a township first.';
      if (h.failed) return 'There is nobody left of that house.';
      if (h.dale.tier < WAR_TIER) return `${The(s, a.house)} has a hamlet and nothing in it. Nobody would follow you.`;
      if (h.wed) return 'They are your kin by marriage.';
      const f = feudWith(s, a.house);
      if (f && f.judged > s.tick) return 'It is before Percy. Nobody strikes a blow until he has spoken.';
      if (f && f.truce > s.tick) return `You shook hands on it. There is peace between you until ${yearOf(f.truce)}.`;
      if (a.aim !== 'lift' && a.aim !== 'burn' && a.aim !== 'siege') return 'To do what?';
      const no = cannotGo(s, a.men);
      if (no) return no;
      if (w.bands.some(b => b.side === 0 && (b.aim === 'lift' || b.aim === 'burn' || b.aim === 'siege') && b.stage !== 'home')) return 'Your men are out on one raid already.';
      const b = h.dale.buildings.find(x => x.id === a.target);
      if (!b || (!b.up && a.aim !== 'siege')) return 'There is nothing standing there to go against.';
      if (a.aim === 'siege') {
        if (!isTower(b)) return 'Only a tower or a strong hall is worth sitting down round.';
        if (w.sieges.some(x => x.building === b.id && x.against === a.house)) return 'It is besieged already.';
        if (count(a.men) < 8) return 'It takes eight men at the least to shut up a tower.';
      }
      if (a.aim === 'burn' && NEVER_BURNT.includes(b.kind)) return b.kind === 'store' ? 'Nobody burns what he might carry off.' : 'That would not burn.';
      if (a.aim === 'lift') { const k = takings(h.dale, b, a.men); if (!k.beasts && !k.loot.length) return 'There is nothing there worth the carrying.'; }
      return wayFor(s, doorAt(s, s.buildings[0]), doorAt(s, b), 'foot') ? null : 'There is no way there on foot.';
    }
    case 'CHASE': {
      const b = w.bands.find(x => x.id === a.band);
      if (!b || !b.seen || b.against !== 0 || b.stage === 'gather') return 'There is nobody there to ride after.';
      if (b.stage === 'sit') return 'They are sitting round your tower, not running from it.';
      const no = cannotGo(s, a.men);
      if (no) return no;
      return w.bands.some(x => x.side === 0 && x.aim === 'chase' && x.target === b.id) ? 'Your men are after them already.' : null;
    }
    case 'RELIEVE': {
      const x = Number.isInteger(a.siege) ? w.sieges[a.siege] : undefined;
      if (!x || x.against !== 0) return 'No tower of yours is besieged.';
      const no = cannotGo(s, a.men);
      if (no) return no;
      return w.bands.some(b => b.side === 0 && b.aim === 'relieve') ? 'Your men are on their way there already.' : null;
    }
    case 'RECALL': {
      const b = w.bands.find(x => x.id === a.band && x.side === 0);
      if (!b) return 'You have no such band abroad.';
      if (b.stage === 'home') return 'They are on their way home already.';
      return b.stage === 'fight' ? 'They are hand to hand. Nobody can be called off until it is settled.' : null;
    }
    case 'SETTLE': {
      if (s.rivals) return 'Peace is made by a bargain here. Offer them a truce.';
      const t = Number.isInteger(a.house) ? termsOf(s, a.house) : null;
      if (!t) return 'There is no feud with them to settle.';
      if (feudWith(s, a.house)!.judged > s.tick) return 'It is before Percy, and he will say what is to be paid.';
      if (!t.willing) return t.says;
      return t.youPay && s.silver < t.pence ? `It would cost ${money(t.pence)}, and the strongbox holds ${money(s.silver)}.` : null;
    }
    case 'ARBITRATE': {
      const f = Number.isInteger(a.house) ? feudWith(s, a.house) : undefined;
      if (!f) return 'There is no feud with them to judge.';
      if (f.judged > s.tick) return 'Percy has it before him already.';
      if (f.truce > s.tick) return 'It has been settled, and the peace holds.';
      if (w.sieges.some(x => (x.side === a.house && x.against === 0) || (x.side === 0 && x.against === a.house)) || afield(s, a.house)) return 'Percy hears nobody while there are men in the field. Call yours home, or see theirs off.';
      if (r.standing < 15) return `Percy would not hear you: your standing is ${r.standing} of the 15 it takes.`;
      return s.silver < PERCY_FEE ? `His clerks want ${money(PERCY_FEE)}, and the strongbox holds ${money(s.silver)}.` : null;
    }
  }
}

/** An order that has not been refused, on a draft. */
export function warOrder(s: GameState, a: WarOrder): void {
  const t = turnOf(s);
  const g = s.guard!;
  switch (a.type) {
    case 'RETAIN': {
      const now = g.kept?.men ?? 0;
      if (a.men > now) pay(s, 'war', (a.men - now) * INDENTURE);
      if (a.men) g.kept = { men: a.men, ready: g.kept?.ready ?? s.tick + MUSTER }; else delete g.kept;
      tell(s, a.men > now ? `${a.men - now} ${a.men - now === 1 ? 'man has' : 'men have'} sealed an indenture with you. You keep ${a.men}, at ${money(a.men * INDENTURE)} each Michaelmas.` : a.men ? `You keep ${a.men} indentured ${a.men === 1 ? 'man' : 'men'} now.` : 'You have let your indentured men go.');
      return;
    }
    case 'LEVY': callUp(s, a.men, a.manors); tell(s, `${count(a.men)} ${count(a.men) === 1 ? 'man is' : 'men are'} called up. Their work stands open until they are home.`); return;
    case 'STAND_DOWN': sendHome(s); tell(s, 'The men are sent home to their work.'); return;
    case 'POST': {
      const from = postOf(s);
      g.post = a.node;
      const to = postOf(s);
      g.ready = Math.max(g.ready, s.tick + Math.min(400, distance(mapOf(s), from, to) * 8));
      return;
    }
    case 'POSTURE': g.posture = a.posture; return;
    case 'SHUT':
      if (a.shut) { const stow = !s.war!.bands.some(b => b.against === 0 && b.stage === 'work'); shutUp(s, w0(s), stow); tell(s, `${sheltered(s).says}${stow ? STOWED : ''} Nothing is worked until they open.`); } else { g.shut = false; tell(s, 'The gates are opened, and everybody goes back to work.'); }
      return;
    case 'RAID': sendBand(t, 0, a.house, a.aim, a.men, a.target); tell(s, `${count(a.men) === 1 ? 'One man gathers' : `${count(a.men)} men gather`} at the hall, to go against ${the(s, a.house)}.`); return;
    case 'CHASE': { const b = t.w.bands.find(x => x.id === a.band)!; sendBand(t, 0, b.side, 'chase', a.men, b.id); tell(s, `${count(a.men) === 1 ? 'One man goes' : `${count(a.men)} men go`} after them.`); return; }
    case 'RELIEVE': { const x = t.w.sieges[a.siege]; sendBand(t, 0, x.side, 'relieve', a.men, x.building); tell(s, `${count(a.men) === 1 ? 'One man marches' : `${count(a.men)} men march`} to break the siege.`); return; }
    case 'RECALL': goHome(t, t.w.bands.find(x => x.id === a.band)!); return;
    case 'SETTLE': {
      const f = t.w.feuds.find(x => x.house === a.house)!;
      const x = termsOf(s, a.house)!;
      if (x.pence) settleUp(t, a.house, x.youPay ? x.pence : -x.pence);
      shake(s, f, 10, x.pence === 0 ? 'You shook hands and called it even' : x.youPay ? `You paid ${money(x.pence)} for peace` : `They paid you ${money(x.pence)} for peace`);
      tell(s, `You have shaken hands with ${the(s, a.house)}${x.pence ? `. ${x.youPay ? 'You have paid' : 'They have paid'} ${money(x.pence)}` : ''}. There is peace until ${yearOf(f.truce)}.`, 'good');
      return;
    }
    case 'ARBITRATE': {
      const f = t.w.feuds.find(x => x.house === a.house)!;
      pay(s, 'law', PERCY_FEE);
      f.judged = judgedAt(s.tick);
      if (s.rivals) wing('rivals').broughtToPercy(s, f);
      // He will have no blows struck while he thinks about it.
      f.truce = Math.max(f.truce, f.judged);
      callOff(s, a.house);
      tell(s, 'It is put to Percy. He will give his word at the next quarter day but one, and there is to be peace until then.');
      return;
    }
  }
}
