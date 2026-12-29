import { cargoProblem, doCargo, doRoute, doUnroute, routeProblem, unrouteProblem } from './grandTrade';
import { cancelSiteProblem, doCancelSite } from './construction';
import { answerProblem, diplomacyProblem, doAnswer, doDiplomacy } from './grandDiplomacy';
// heroes:ransom.
import { doRansom, doRansomAnswer, ransomAnswerProblem, ransomProblem } from './ransom';
import { boardProblem, doBoard, doUnload, unloadProblem } from './transport';
// Round two: aircraft based on a carrier.
import { doRebase, rebaseProblem } from './air';
// Armour Command (round 11): laying mines.
import { doLayMine, layMineProblem } from './armour';
// Naval Command (round 12): laying sea mines.
import { doLaySeaMine, laySeaMineProblem } from './navalcommand';
import { cancelProject, doProject, projectProblem } from './production';
// The Ace's kill marks: repainting.
import { doPaint, doPlatoon, doRam, doWheel, paintProblem, platoonProblem, ramProblem, wheelProblem } from './ace';
import {
  canAttack,
  canCancel,
  canDisband,
  canHarvest,
  canHome,
  autoProblem,
  canMove,
  canPlace,
  canQueue,
  canRally,
  canRepair,
  canSell,
  canStance,
  canStop,
  doAttack,
  doCancel,
  doDisband,
  doHarvest,
  doHome,
  doAuto,
  doMove,
  doPlace,
  doQueue,
  doRally,
  doRepair,
  doSell,
  doStance,
  doStop,
  doSurrender,
  surrenderProblem,
} from './commands';
import { deployProblem, doDeploy, doUndeploy, undeployProblem } from './engineering';
import { abilityProblem, doAbility, doPower, powerProblem } from './mission';
// heroes:E4.
import { doFieldworks, fieldworksProblem } from './engineers';
// heroes:E6.
import { doDetonateRig, rigDetonateProblem } from './engineers';
import { canCancelResearch, canResearch, doCancelResearch, doDoctrine, doPath, doResearch, doctrineProblem, pathProblem } from './research';
import { doLoadout, loadoutProblem } from './loadout';
import { cloneState, log } from './state';
// round7:structures begin.
import {
  cancelUpgradeProblem,
  disguiseProblem,
  doCancelUpgrade,
  doDisguise,
  doGarrison,
  doUngarrison,
  doUpgrade,
  garrisonProblem,
  ungarrisonProblem,
  upgradeProblem,
} from './structures';
// round7:structures end.
// heroes:F1. The field General's orders.
import { doGeneralOrder, generalOrderProblem } from './generalOrders';
import { doPost, postProblem } from './commandPost';
import { takeTalent, talentProblem } from './doctrineTalents';
import { refreshDoctrinePerks } from './generals';
import { doRankPick, rankPickProblem } from './generalRank';
import { step } from './tick';
import { doTask, taskProblem } from './bridges';
import { doMark, ejectCrew, markProblem } from './commandos';
import { recordOrder } from './replay';
import type { GameAction, GameState } from './types';
import type { Owner } from './rules';
import { playedByPerson } from './sides';

/** Most ticks one action may advance. The client sends one or two at a time. */
export const MAX_TICKS_PER_ACTION = 600;

const ids = (v: unknown): number[] => (Array.isArray(v) ? v.filter(n => Number.isInteger(n)) : []);

// round6:D. Formations and squads: the move-in-formation and 'formation' cases' imports (fireline-round6-design.md).
import { canFormation, canFormationMove, doFormation, doFormationMove } from './commands';

/**
 * The reducer. Orders are side 0's (the player's) unless another side is named: in an online battle
 * (`s.humans`, multiplayer-scope.md §4.5) each other person names their own, and any other side is
 * refused; a tick is never anyone's but side 0's call (lockstep.ts runs the shared clock). The computer
 * gives its orders from inside the tick. An illegal action returns the very same state object, which the client uses to
 * skip a pointless save and the harness uses to assert a rejection. The state passed in is never
 * modified: a legal action clones it once and works on the clone.
 */
/**
 * Applies one action; a legal order of side 0's is also kept in the battle's replay log, when it has one
 * (replay.ts). An online battle (another side naming its order) is never created with a log.
 */
export function processAction(s: GameState, a: GameAction, side: Owner = 0): GameState {
  const next = applyAction(s, a, side);
  return side === 0 ? recordOrder(s, next, a) : next;
}

function applyAction(s: GameState, a: GameAction, side: Owner): GameState {
  if (s.winner !== null) return s;
  // An online battle's other people give orders for their own side; nobody gives the computer's.
  if (side !== 0 && (!playedByPerson(s, side) || a.type === 'tick')) return s;
  switch (a.type) {
    case 'tick': {
      const n = a.n ?? 1;
      if (!Number.isInteger(n) || n < 1 || n > MAX_TICKS_PER_ACTION) return s;
      const c = cloneState(s);
      for (let i = 0; i < n && c.winner === null; i++) step(c);
      return c;
    }
    case 'move': {
      // round6:D begin. Formations and squads: a move carrying a formation is refused until D
      // validates the shape (FORMATION_SHAPES) and passes it to doMove. Without one: exactly as before.
      if (a.formation !== undefined) {
        if (!canFormationMove(s, side, ids(a.ids), a.x, a.y, !!a.queue, a.formation)) return s;
        const c = cloneState(s);
        doFormationMove(c, side, ids(a.ids), a.x, a.y, !!a.attackMove, a.formation, !!a.queue);
        return c;
      }
      // round6:D end.
      if (!canMove(s, side, ids(a.ids), a.x, a.y, !!a.queue)) return s;
      const c = cloneState(s);
      doMove(c, side, ids(a.ids), a.x, a.y, !!a.attackMove, !!a.queue);
      return c;
    }
    case 'attack': {
      if (!canAttack(s, side, ids(a.ids), a.target, !!a.queue)) return s;
      const c = cloneState(s);
      doAttack(c, side, ids(a.ids), a.target, !!a.queue);
      return c;
    }
    case 'stance': {
      if (!canStance(s, side, ids(a.ids), a.stance)) return s;
      const c = cloneState(s);
      doStance(c, side, ids(a.ids), a.stance);
      return c;
    }
    case 'stop': {
      if (!canStop(s, side, ids(a.ids))) return s;
      const c = cloneState(s);
      doStop(c, side, ids(a.ids));
      return c;
    }
    case 'disband': {
      if (!canDisband(s, side, ids(a.ids))) return s;
      const c = cloneState(s);
      doDisband(c, side, ids(a.ids));
      return c;
    }
    case 'home': {
      if (!canHome(s, side, ids(a.ids))) return s;
      const c = cloneState(s);
      doHome(c, side, ids(a.ids));
      return c;
    }
    case 'auto': {
      if (autoProblem(s, side, ids(a.ids), a.mode) !== null) return s;
      const c = cloneState(s);
      doAuto(c, side, ids(a.ids), a.mode);
      return c;
    }
    case 'harvest': {
      if (!canHarvest(s, side, ids(a.ids), a.tile, a.refinery)) return s;
      const c = cloneState(s);
      doHarvest(c, side, ids(a.ids), a.tile, a.refinery);
      return c;
    }
    // Advanced production (2026-11-22): Industry projects at a Training Centre.
    case 'project': {
      if (projectProblem(s, side, a.id) !== null) return s;
      const c = cloneState(s);
      doProject(c, side, a.id);
      return c;
    }
    case 'cancelProject': {
      if (!s.players[side].project) return s;
      const c = cloneState(s);
      cancelProject(c, side);
      return c;
    }
    case 'queue': {
      if (!canQueue(s, side, a.category, a.kind)) return s;
      const c = cloneState(s);
      doQueue(c, side, a.category, a.kind);
      return c;
    }
    case 'cancel': {
      if (!canCancel(s, side, a.category, a.kind)) return s;
      const c = cloneState(s);
      doCancel(c, side, a.category, a.kind);
      return c;
    }
    case 'place': {
      if (!canPlace(s, side, a.kind, a.x, a.y)) return s;
      const c = cloneState(s);
      doPlace(c, side, a.kind, a.x, a.y);
      return c;
    }
    case 'sell': {
      if (!canSell(s, side, a.id)) return s;
      const c = cloneState(s);
      doSell(c, side, a.id);
      return c;
    }
    case 'repair': {
      if (!canRepair(s, side, a.id)) return s;
      const c = cloneState(s);
      doRepair(c, a.id);
      return c;
    }
    case 'rally': {
      if (!canRally(s, side, a.id, a.x, a.y)) return s;
      const c = cloneState(s);
      doRally(c, a.id, a.x, a.y);
      return c;
    }
    case 'ability': {
      const target = a.target === undefined ? undefined : a.target;
      if (!Number.isInteger(a.id) || (target !== undefined && !Number.isInteger(target))) return s;
      if (abilityProblem(s, side, a.id, target) !== null) return s;
      const c = cloneState(s);
      doAbility(c, side, a.id, target);
      return c;
    }
    // heroes:E4. The Engineer's sandbag line (engineers.ts).
    case 'fieldworks': {
      if (fieldworksProblem(s, side, a.id, a.x, a.y) !== null) return s;
      const c = cloneState(s);
      doFieldworks(c, side, a.id, a.x, a.y);
      return c;
    }
    // heroes:E6. A rig set off by hand (engineers.ts).
    case 'detonateRig': {
      if (rigDetonateProblem(s, side, a.id) !== null) return s;
      const c = cloneState(s);
      doDetonateRig(c, side, a.id);
      return c;
    }
    // The Ace (ace.ts): repaint her, painted marks or plain colours.
    case 'paint': {
      if (!Number.isInteger(a.id) || paintProblem(s, side, a.id) !== null) return s;
      const c = cloneState(s);
      doPaint(c, side, a.id);
      return c;
    }
    // The Ace's platoon (ace.ts, A3): up to three tanks follow her, or none breaks it up.
    case 'platoon': {
      if (!Number.isInteger(a.id) || platoonProblem(s, side, a.id, a.ids) !== null) return s;
      const c = cloneState(s);
      doPlatoon(c, side, a.id, a.ids);
      return c;
    }
    // The Ace's ram (ace.ts, A5): in Overdrive, the nearest enemy vehicle beside her.
    case 'ram': {
      if (!Number.isInteger(a.id) || ramProblem(s, side, a.id) !== null) return s;
      const c = cloneState(s);
      doRam(c, side, a.id);
      return c;
    }
    // The Ace on foot takes the wheel of one of her side's tanks (ace.ts, A6).
    case 'wheel': {
      if (!Number.isInteger(a.id) || wheelProblem(s, side, a.id) !== null) return s;
      const c = cloneState(s);
      doWheel(c, side, a.id);
      return c;
    }
    case 'power': {
      if (typeof a.power !== 'string' || powerProblem(s, side, a.power, a.x, a.y) !== null) return s;
      const c = cloneState(s);
      doPower(c, side, a.power, a.x, a.y);
      return c;
    }
    case 'research': {
      if (!canResearch(s, side, a.upgrade)) return s;
      const c = cloneState(s);
      doResearch(c, side, a.upgrade);
      return c;
    }
    case 'cancelResearch': {
      if (!canCancelResearch(s, side)) return s;
      const c = cloneState(s);
      doCancelResearch(c, side);
      return c;
    }
    case 'doctrine': {
      if (typeof a.line !== 'string' || typeof a.branch !== 'string' || doctrineProblem(s, side, a.line, a.branch) !== null) return s;
      const c = cloneState(s);
      doDoctrine(c, side, a.line, a.branch);
      return c;
    }
    case 'path': {
      if (typeof a.path !== 'string' || pathProblem(s, side, a.path) !== null) return s;
      const c = cloneState(s);
      doPath(c, side, a.path);
      return c;
    }
    case 'loadout': {
      if (typeof a.kind !== 'string' || !Array.isArray(a.modules) || loadoutProblem(s, side, a.kind, a.modules) !== null) return s;
      const c = cloneState(s);
      doLoadout(c, side, a.kind, a.modules);
      return c;
    }
    // Grand War diplomacy (grandDiplomacy.ts): a proposal or a declaration, and an answer to an offer.
    case 'diplomacy': {
      if (diplomacyProblem(s, side, a.to, a.act) !== null) return s;
      const c = cloneState(s);
      doDiplomacy(c, side, a.to, a.act, log);
      return c;
    }
    case 'answer': {
      // Grand War's offers are answered by side 0 only (and Grand War is never played online).
      if (side !== 0) return s;
      if (typeof a.accept !== 'boolean' || answerProblem(s, a.offer) !== null) return s;
      const c = cloneState(s);
      doAnswer(c, a.offer, a.accept, log);
      return c;
    }
    // heroes:ransom. A ransom for a prisoner offered or asked, and an answer to a standing ransom offer (ransom.ts).
    case 'ransom': {
      if (ransomProblem(s, side, a.prisoner, a.terms) !== null) return s;
      const c = cloneState(s);
      doRansom(c, side, a.prisoner, a.terms);
      return c;
    }
    case 'ransomAnswer': {
      if (ransomAnswerProblem(s, side, a.offer, a.accept) !== null) return s;
      const c = cloneState(s);
      doRansomAnswer(c, side, a.offer, a.accept);
      return c;
    }
    // Grand War trade (grandTrade.ts): open or close a route.
    case 'route': {
      if (routeProblem(s, side, a.from, a.to) !== null) return s;
      const c = cloneState(s);
      doRoute(c, side, a.from, a.to);
      return c;
    }
    case 'unroute': {
      if (unrouteProblem(s, side, a.id) !== null) return s;
      const c = cloneState(s);
      doUnroute(c, a.id);
      return c;
    }
    // Production chains in a Grand War: what a route carries home.
    case 'cargo': {
      if (cargoProblem(s, 0, a.id, a.cargo) !== null) return s;
      const c = cloneState(s);
      doCargo(c, a.id, a.cargo);
      return c;
    }
    // Grand War construction (construction.ts): call off a building site, refunded in full.
    case 'cancelSite': {
      if (cancelSiteProblem(s, side, a.id) !== null) return s;
      const c = cloneState(s);
      doCancelSite(c, side, a.id);
      return c;
    }
    // round5:C begin. Engineering vehicles: the 'deploy' and 'undeploy' cases (until then both are
    // refused by the default: the same state back).
    case 'deploy': {
      if (!Number.isInteger(a.id) || deployProblem(s, side, a.id) !== null) return s;
      const c = cloneState(s);
      doDeploy(c, side, a.id);
      return c;
    }
    case 'undeploy': {
      if (!Number.isInteger(a.id) || undeployProblem(s, side, a.id) !== null) return s;
      const c = cloneState(s);
      doUndeploy(c, side, a.id);
      return c;
    }
    // round5:C end.
    // round6:B begin. Heroes in free play: any case of its own (recruiting goes through 'queue').
    // round6:B end.
    // round6:C begin. Generals: any case of its own (recruiting goes through 'queue').
    // round6:C end.
    // heroes:F1. The field General's orders (generalOrders.ts).
    case 'generalOrder': {
      if (generalOrderProblem(s, side, a.order) !== null) return s;
      const c = cloneState(s);
      doGeneralOrder(c, side, a.order);
      return c;
    }
    // heroes:F5. The field General's command post (commandPost.ts).
    case 'generalPost': {
      if (postProblem(s, side, a.building) !== null) return s;
      const c = cloneState(s);
      doPost(c, side, a.building);
      return c;
    }
    // heroes:D2. A doctrine talent from the offer open (doctrineTalents.ts).
    case 'doctrineTalent': {
      if (talentProblem(s, side, a.talent) !== null) return s;
      const c = cloneState(s);
      takeTalent(c, side, a.talent, refreshDoctrinePerks);
      return c;
    }
    // heroes:F2. The field General's pick at a rank (generalRank.ts).
    case 'generalRank': {
      if (rankPickProblem(s, side, a.pick) !== null) return s;
      const c = cloneState(s);
      doRankPick(c, side, a.pick);
      return c;
    }
    // round6:D begin. Formations and squads: the 'formation' case (until then refused by the
    // default below: the same state back).
    case 'formation': {
      if (!canFormation(s, side, ids(a.ids), a.shape)) return s;
      const c = cloneState(s);
      doFormation(c, side, ids(a.ids), a.shape);
      return c;
    }
    // round6:D end.
    // The air war: boarding a Troop Carrier and setting its infantry down.
    case 'board': {
      if (!Number.isInteger(a.carrier) || boardProblem(s, side, ids(a.ids), a.carrier) !== null) return s;
      const c = cloneState(s);
      doBoard(c, side, ids(a.ids), a.carrier);
      return c;
    }
    // Round two: basing aircraft on a carrier's deck, or back on a pad.
    case 'rebase': {
      if (!Number.isInteger(a.target) || rebaseProblem(s, 0, ids(a.ids), a.target) !== null) return s;
      const c = cloneState(s);
      doRebase(c, 0, ids(a.ids), a.target);
      return c;
    }
    case 'unload': {
      // heroes:C4. Unload on a hijacked vehicle: the Commando gets out, the vehicle stays ours (commandos.ts).
      if (Number.isInteger(a.id) && s.units.some(u => u.id === a.id && u.owner === side && u.hp > 0 && u.crewOf)) {
        const c = cloneState(s);
        ejectCrew(c, c.units.find(u => u.id === a.id)!, false);
        return c;
      }
      if (!Number.isInteger(a.id) || unloadProblem(s, side, a.id) !== null) return s;
      const c = cloneState(s);
      doUnload(c, side, a.id);
      return c;
    }
    // round7:structures begin. Structure upgrades and strategic structures (structures.ts).
    case 'upgradeStructure': {
      if (!Number.isInteger(a.id) || upgradeProblem(s, side, a.id) !== null) return s;
      const c = cloneState(s);
      doUpgrade(c, side, a.id);
      return c;
    }
    case 'cancelUpgrade': {
      if (!Number.isInteger(a.id) || cancelUpgradeProblem(s, side, a.id) !== null) return s;
      const c = cloneState(s);
      doCancelUpgrade(c, side, a.id);
      return c;
    }
    case 'garrison': {
      if (!Number.isInteger(a.bunker) || garrisonProblem(s, side, ids(a.ids), a.bunker) !== null) return s;
      const c = cloneState(s);
      doGarrison(c, side, ids(a.ids), a.bunker);
      return c;
    }
    case 'ungarrison': {
      if (!Number.isInteger(a.id) || ungarrisonProblem(s, side, a.id) !== null) return s;
      const c = cloneState(s);
      doUngarrison(c, side, a.id);
      return c;
    }
    case 'disguise': {
      if (!Number.isInteger(a.id) || disguiseProblem(s, side, a.id, a.as) !== null) return s;
      const c = cloneState(s);
      doDisguise(c, side, a.id, a.as);
      return c;
    }
    // round7:structures end.
    // Armour Command (round 11): Pioneers lay a mine where they stand.
    case 'layMine': {
      if (layMineProblem(s, side, ids(a.ids)) !== null) return s;
      const c = cloneState(s);
      doLayMine(c, side, ids(a.ids));
      return c;
    }
    // Naval Command (round 12): Minesweepers lay a sea mine where they are.
    case 'laySeaMine': {
      if (laySeaMineProblem(s, side, ids(a.ids)) !== null) return s;
      const c = cloneState(s);
      doLaySeaMine(c, side, ids(a.ids));
      return c;
    }
    // heroes:C2/E4/C5. A job at a map point: a bridge blown, rebuilt or cleared, a tripwire laid or cleared (bridges.ts).
    case 'task': {
      if (taskProblem(s, side, ids(a.ids), a.x, a.y, a.act) !== null) return s;
      const c = cloneState(s);
      doTask(c, side, ids(a.ids), a.x, a.y, a.act);
      return c;
    }
    // heroes:C3. The Commando paints a target (commandos.ts).
    case 'mark': {
      if (!Number.isInteger(a.id) || markProblem(s, side, a.id, a.x, a.y) !== null) return s;
      const c = cloneState(s);
      doMark(c, side, a.id, a.x, a.y);
      return c;
    }
    // Online battles: giving up, applied at one tick in every browser (lockstep), so all agree on it.
    case 'surrender': {
      if (surrenderProblem(s, side) !== null) return s;
      const c = cloneState(s);
      doSurrender(c, side);
      return c;
    }
    default:
      return s;
  }
}
