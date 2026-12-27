/** How a house answers trouble in sight when nobody is telling it: the neighbours always, and yours by its posture. */
import { distance } from './lattice';
import { mapFor } from './maps';
import { inStore } from './logistics';
import { tell } from './tick';
import { allOut, callUp, canCall, mostMen, sendHome, sheltered, shutUp, towers } from './warmen';
import { nodeOf, paceOf, penned, postOf, sendBand, strengthOf, type Turn } from './warfare';
import { doorAt, ticksOf } from './warroad';
import { ALL_QUIET, DRIVEN_IN, MEN_A_LOAD, PLENTY, count, STAND_AT, TURN_OUT, noMen } from './warrules';
import type { Band, GameState, Men, Side } from './types';

/** People come in when raiders are this near, and no sooner: every tick within is work not done. */
export const GATES = 90;
/** Ticks in hand when men are called to stand somewhere. */
export const IN_HAND = 80;

/** Raiders nearer than this to what they came for are too near for anybody to be called against them. */
export const LATE = 40;

/** So many men, armed as well as the stores allow: horse, then bills, then bows. */
export function pickMen(d: GameState, n: number): Men {
  const most = mostMen(d);
  const o = allOut(d.guard!);
  let left = Math.min(n, canCall(d));
  const armed = inStore(d, 'arms') * MEN_A_LOAD + ((o.bill + o.horse) % MEN_A_LOAD);
  const men = noMen();
  men.horse = Math.min(left, most.horse, Math.floor(n / 3)); left -= men.horse;
  men.bill = Math.min(left, most.bill, armed - men.horse); left -= men.bill;
  men.bow = Math.min(left, most.bow);
  return men;
}
/** Enough men to match a strength at a node, or as many as there are. A house does not empty itself to do it. */
export function enough(s: GameState, side: Side, d: GameState, need: number, node: number): Men {
  let men = noMen();
  const most = side === 0 ? canCall(d) : Math.ceil(canCall(d) / 2);
  for (let n = 2; n <= most; n += 2) { men = pickMen(d, n); if (strengthOf(s, side, men, node) >= need) break; }
  return men;
}

/**
 * Whom a house calls against raiders: half as strong again as they are. With a beacon's warning there is time to call a few
 * more, so that they are too many to come at and nobody need die of it; but only where that many are to be had.
 */
export function against(s: GameState, side: Side, d: GameState, foe: number, out: number, post: number, warned: boolean): Men {
  if (warned) {
    const need = Math.ceil((foe * PLENTY) / 100) - out;
    const men = enough(s, side, d, need, post);
    if (strengthOf(s, side, men, post) >= need) return men;
  }
  return enough(s, side, d, Math.floor((foe * 15) / 10) - out, post);
}

/** Ticks until a band is where it is going. */
export const ticksLeft = (s: GameState, b: Band): number =>
  b.stage === 'gather' ? b.t1 - s.tick : b.i >= b.path.length - 1 ? 0 : Math.max(0, b.t1 - s.tick) + ticksOf(s, b.path, b.i + 1, paceOf(b));

export function mind(t: Turn): void {
  const { s, w } = t;
  for (const i of [0, 1, 2, 3]) {
    // Shutting up is for you to say: a neighbour stands when he can. (Until 2026-12-28 a first tower set it for him too.)
    if (i > 0 && t.peek(i).guard?.posture === 'hide') t.dale(i).guard!.posture = 'stand';
    // A tower pulled down, or gone with its manor, is nowhere to go to.
    if (t.peek(i).guard && !towers(t.peek(i)).length && (t.peek(i).guard!.shut || t.peek(i).guard!.posture === 'hide')) {
      const g = t.dale(i).guard!;
      if (i === 0 && g.shut) tell(s, 'There is no tower to be shut up in any more. Everybody is out of doors, and at work.', 'bad');
      g.shut = false;
      if (g.posture === 'hide') g.posture = 'stand';
    }
    watchGates(t, i);
    const seen = w.bands.filter(b => b.against === i && b.seen > 0 && b.stage !== 'gather');
    const siege = w.sieges.find(x => x.against === i);
    if (!seen.length && !siege) {
      // A neighbour does not keep men standing about for nobody.
      if (i > 0 && count(t.peek(i).guard?.men ?? noMen()) && !w.bands.some(b => b.side === i)) sendHome(t.dale(i));
      continue;
    }
    const peek = t.peek(i);
    const g = peek.guard;
    if (!g || peek.status !== 'active' || (i === 0 && g.posture === 'none') || peek.tier < 1) continue;
    const coming = seen.filter(b => b.stage === 'out' || b.stage === 'work');
    if (coming.length) { answer(t, i, coming[0]); continue; }
    // They have been seen off with nothing: whoever was called for them goes back to his work, and does not stand to watch them out of sight.
    if (count(g.men) && !siege && !g.shut && !w.fights.some(f => f.sideB === i && !f.b) && seen.every(b => b.stage === 'home' && !b.beasts && !b.loot.length)) {
      sendHome(t.dale(i));
      if (i === 0) tell(s, seen.some(b => b.been?.length) ? 'They have gone. The men are back at their work.' : 'They have gone with nothing. The men are back at their work.', 'good');
      continue;
    }
    if (i === 0) continue;
    // The neighbours do not leave it there: they ride after what is being driven off, and march to a tower of theirs.
    const men = g.men;
    const home = seen.find(b => b.stage === 'home' && (b.beasts > 0 || b.loot.length > 0));
    if (home && count(men) && g.ready <= s.tick && !g.shut && !w.bands.some(b => b.side === i) && strengthOf(s, i, men, nodeOf(home)) * 10 >= strengthOf(s, home.side, home.men, nodeOf(home)) * 9) {
      sendBand(t, i, home.side, 'chase', { ...men }, home.id);
    } else if (siege && !w.bands.some(b => b.side === i)) {
      const foe = w.bands.find(b => b.id === siege.band)!;
      if (foe.stage !== 'sit') continue;
      const need = Math.floor((strengthOf(s, foe.side, foe.men, nodeOf(foe)) * 12) / 10);
      const all = enough(s, i, peek, need, nodeOf(foe));
      if (strengthOf(s, i, all, nodeOf(foe)) < need) continue;
      const d = t.dale(i);
      callUp(d, all, null);
      sendBand(t, i, foe.side, 'relieve', { ...d.guard!.men }, siege.building);
    }
  }
}

/** Gates once shut do not stay so for want of a word: they open when there has been nobody to keep out for a while. */
function watchGates(t: Turn, i: Side): void {
  const { s, w } = t;
  if (!t.peek(i).guard?.shut) return;
  const g = t.dale(i).guard!;
  const danger = w.bands.some(b => b.against === i && b.seen > 0 && b.stage !== 'home') || w.sieges.some(x => x.against === i);
  if (danger) { g.alert = Math.max(g.alert, s.tick); return; }
  if (s.tick - g.alert < ALL_QUIET) return;
  g.shut = false;
  if (i === 0) tell(s, 'Nobody is in sight. The gates are opened, and everybody goes back to work.', 'good');
}

function answer(t: Turn, i: Side, b: Band): void {
  const { s } = t;
  const d = t.peek(i);
  const g = d.guard!;
  const x = d.buildings.find(k => k.id === b.target);
  const post = x ? doorAt(s, x) : postOf(d);
  const foe = strengthOf(s, b.side, b.men, post);
  const m = mapFor(s.seed, s.setup.size);
  const shut = () => {
    if (g.shut || !towers(d).length) return;
    if (ticksLeft(s, b) > GATES && b.stage !== 'work' && distance(m, nodeOf(b), post) > 9) return;
    shutUp(t.dale(i), true);
    if (i === 0) tell(s, `${sheltered(t.peek(0)).says}${penned(t.peek(0)) ? ' The beasts are in the yard, and whatever could be carried is under the roof.' : ''}`);
  };
  if (i === 0 && g.posture === 'hide' && towers(d).length) return shut();
  // Men of yours already under arms stand where you put them, the hall if you have not said.
  if (count(g.men)) { if (i > 0 && g.post < 0 && !g.shut) { const y = t.dale(i).guard!; y.post = post; y.ready = Math.max(y.ready, s.tick + muster(s, d, post)); } return; }
  if (g.shut) return;
  // Those out after them already are counted: nobody is called to do again what is being done.
  const out = s.war!.bands.filter(x => x.side === i && x.aim === 'chase' && x.target === b.id && x.stage !== 'home').reduce((n, x) => n + strengthOf(s, i, x.men, post), 0);
  if (out >= foe) return;
  const men = against(s, i, d, foe, out, post, s.tick - b.seen + ticksLeft(s, b) >= DRIVEN_IN);
  const have = strengthOf(s, i, men, post) + out;
  const late = b.stage === 'work' || ticksLeft(s, b) < LATE;
  // Men are not called from their work to stand about: when they are wanted, and a little over, and not the moment a beacon is lit.
  const wanted = 30 + muster(s, d, post) + IN_HAND;
  if (b.stage === 'out' && ticksLeft(s, b) > wanted) return;
  const stand = have * 100 >= foe * (towers(d).length ? STAND_AT : i > 0 ? TURN_OUT : 100) && count(men) >= 2 && !late;
  if (!stand) { if (i > 0 || towers(d).length) shut(); return; }
  const y = t.dale(i);
  callUp(y, men, null);
  y.guard!.post = post;
  y.guard!.ready = s.tick + 30 + muster(s, d, post);
  if (i === 0) tell(s, `${count(men)} men are called up, to stand where they are making for.`);
}
/** Ticks from the hall to where they are to stand. */
export const muster = (s: GameState, d: GameState, post: number): number => Math.min(300, distance(mapFor(s.seed, s.setup.size), doorAt(d, d.buildings[0]), post) * 6);
