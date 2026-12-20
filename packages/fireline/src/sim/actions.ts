import { cargoProblem, doCargo, doRoute, doUnroute, routeProblem, unrouteProblem } from './grandTrade';
import { cancelSiteProblem, doCancelSite } from './construction';
import { answerProblem, diplomacyProblem, doAnswer, doDiplomacy } from './grandDiplomacy';
import { boardProblem, doBoard, doUnload, unloadProblem } from './transport';
// Round two: aircraft based on a carrier.
import { doRebase, rebaseProblem } from './air';
// Armour Command (round 11): laying mines.
import { doLayMine, layMineProblem } from './armour';
// Naval Command (round 12): laying sea mines.
import { doLaySeaMine, laySeaMineProblem } from './navalcommand';
import { cancelProject, doProject, projectProblem } from './production';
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
} from './commands';
import { deployProblem, doDeploy, doUndeploy, undeployProblem } from './engineering';
import { abilityProblem, doAbility, doPower, powerProblem } from './mission';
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
import { step } from './tick';
import { recordOrder } from './replay';
import type { GameAction, GameState } from './types';

/** Most ticks one action may advance. The client sends one or two at a time. */
export const MAX_TICKS_PER_ACTION = 600;

const ids = (v: unknown): number[] => (Array.isArray(v) ? v.filter(n => Number.isInteger(n)) : []);

// round6:D. Formations and squads: the move-in-formation and 'formation' cases' imports (fireline-round6-design.md).
import { canFormation, canFormationMove, doFormation, doFormationMove } from './commands';

/**
 * The reducer. Orders are always side 0's (the player's); the computer gives its orders from
 * inside the tick. An illegal action returns the very same state object, which the client uses to
 * skip a pointless save and the harness uses to assert a rejection. The state passed in is never
 * modified: a legal action clones it once and works on the clone.
 */
/** Applies one action; a legal order is also kept in the battle's replay log, when it has one (replay.ts). */
export function processAction(s: GameState, a: GameAction): GameState {
  return recordOrder(s, applyAction(s, a), a);
}

function applyAction(s: GameState, a: GameAction): GameState {
  if (s.winner !== null) return s;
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
        if (!canFormationMove(s, 0, ids(a.ids), a.x, a.y, !!a.queue, a.formation)) return s;
        const c = cloneState(s);
        doFormationMove(c, 0, ids(a.ids), a.x, a.y, !!a.attackMove, a.formation, !!a.queue);
        return c;
      }
      // round6:D end.
      if (!canMove(s, 0, ids(a.ids), a.x, a.y, !!a.queue)) return s;
      const c = cloneState(s);
      doMove(c, 0, ids(a.ids), a.x, a.y, !!a.attackMove, !!a.queue);
      return c;
    }
    case 'attack': {
      if (!canAttack(s, 0, ids(a.ids), a.target, !!a.queue)) return s;
      const c = cloneState(s);
      doAttack(c, 0, ids(a.ids), a.target, !!a.queue);
      return c;
    }
    case 'stance': {
      if (!canStance(s, 0, ids(a.ids), a.stance)) return s;
      const c = cloneState(s);
      doStance(c, 0, ids(a.ids), a.stance);
      return c;
    }
    case 'stop': {
      if (!canStop(s, 0, ids(a.ids))) return s;
      const c = cloneState(s);
      doStop(c, 0, ids(a.ids));
      return c;
    }
    case 'disband': {
      if (!canDisband(s, 0, ids(a.ids))) return s;
      const c = cloneState(s);
      doDisband(c, 0, ids(a.ids));
      return c;
    }
    case 'home': {
      if (!canHome(s, 0, ids(a.ids))) return s;
      const c = cloneState(s);
      doHome(c, 0, ids(a.ids));
      return c;
    }
    case 'auto': {
      if (autoProblem(s, 0, ids(a.ids), a.mode) !== null) return s;
      const c = cloneState(s);
      doAuto(c, 0, ids(a.ids), a.mode);
      return c;
    }
    case 'harvest': {
      if (!canHarvest(s, 0, ids(a.ids), a.tile, a.refinery)) return s;
      const c = cloneState(s);
      doHarvest(c, 0, ids(a.ids), a.tile, a.refinery);
      return c;
    }
    // Advanced production (2026-11-22): Industry projects at a Training Centre.
    case 'project': {
      if (projectProblem(s, 0, a.id) !== null) return s;
      const c = cloneState(s);
      doProject(c, 0, a.id);
      return c;
    }
    case 'cancelProject': {
      if (!s.players[0].project) return s;
      const c = cloneState(s);
      cancelProject(c, 0);
      return c;
    }
    case 'queue': {
      if (!canQueue(s, 0, a.category, a.kind)) return s;
      const c = cloneState(s);
      doQueue(c, 0, a.category, a.kind);
      return c;
    }
    case 'cancel': {
      if (!canCancel(s, 0, a.category, a.kind)) return s;
      const c = cloneState(s);
      doCancel(c, 0, a.category, a.kind);
      return c;
    }
    case 'place': {
      if (!canPlace(s, 0, a.kind, a.x, a.y)) return s;
      const c = cloneState(s);
      doPlace(c, 0, a.kind, a.x, a.y);
      return c;
    }
    case 'sell': {
      if (!canSell(s, 0, a.id)) return s;
      const c = cloneState(s);
      doSell(c, 0, a.id);
      return c;
    }
    case 'repair': {
      if (!canRepair(s, 0, a.id)) return s;
      const c = cloneState(s);
      doRepair(c, a.id);
      return c;
    }
    case 'rally': {
      if (!canRally(s, 0, a.id, a.x, a.y)) return s;
      const c = cloneState(s);
      doRally(c, a.id, a.x, a.y);
      return c;
    }
    case 'ability': {
      const target = a.target === undefined ? undefined : a.target;
      if (!Number.isInteger(a.id) || (target !== undefined && !Number.isInteger(target))) return s;
      if (abilityProblem(s, 0, a.id, target) !== null) return s;
      const c = cloneState(s);
      doAbility(c, 0, a.id, target);
      return c;
    }
    case 'power': {
      if (typeof a.power !== 'string' || powerProblem(s, 0, a.power, a.x, a.y) !== null) return s;
      const c = cloneState(s);
      doPower(c, 0, a.power, a.x, a.y);
      return c;
    }
    case 'research': {
      if (!canResearch(s, 0, a.upgrade)) return s;
      const c = cloneState(s);
      doResearch(c, 0, a.upgrade);
      return c;
    }
    case 'cancelResearch': {
      if (!canCancelResearch(s, 0)) return s;
      const c = cloneState(s);
      doCancelResearch(c, 0);
      return c;
    }
    case 'doctrine': {
      if (typeof a.line !== 'string' || typeof a.branch !== 'string' || doctrineProblem(s, 0, a.line, a.branch) !== null) return s;
      const c = cloneState(s);
      doDoctrine(c, 0, a.line, a.branch);
      return c;
    }
    case 'path': {
      if (typeof a.path !== 'string' || pathProblem(s, 0, a.path) !== null) return s;
      const c = cloneState(s);
      doPath(c, 0, a.path);
      return c;
    }
    case 'loadout': {
      if (typeof a.kind !== 'string' || !Array.isArray(a.modules) || loadoutProblem(s, 0, a.kind, a.modules) !== null) return s;
      const c = cloneState(s);
      doLoadout(c, 0, a.kind, a.modules);
      return c;
    }
    // Grand War diplomacy (grandDiplomacy.ts): a proposal or a declaration, and an answer to an offer.
    case 'diplomacy': {
      if (diplomacyProblem(s, 0, a.to, a.act) !== null) return s;
      const c = cloneState(s);
      doDiplomacy(c, 0, a.to, a.act, log);
      return c;
    }
    case 'answer': {
      if (typeof a.accept !== 'boolean' || answerProblem(s, a.offer) !== null) return s;
      const c = cloneState(s);
      doAnswer(c, a.offer, a.accept, log);
      return c;
    }
    // Grand War trade (grandTrade.ts): open or close a route.
    case 'route': {
      if (routeProblem(s, 0, a.from, a.to) !== null) return s;
      const c = cloneState(s);
      doRoute(c, 0, a.from, a.to);
      return c;
    }
    case 'unroute': {
      if (unrouteProblem(s, 0, a.id) !== null) return s;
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
      if (cancelSiteProblem(s, 0, a.id) !== null) return s;
      const c = cloneState(s);
      doCancelSite(c, 0, a.id);
      return c;
    }
    // round5:C begin. Engineering vehicles: the 'deploy' and 'undeploy' cases (until then both are
    // refused by the default: the same state back).
    case 'deploy': {
      if (!Number.isInteger(a.id) || deployProblem(s, 0, a.id) !== null) return s;
      const c = cloneState(s);
      doDeploy(c, 0, a.id);
      return c;
    }
    case 'undeploy': {
      if (!Number.isInteger(a.id) || undeployProblem(s, 0, a.id) !== null) return s;
      const c = cloneState(s);
      doUndeploy(c, 0, a.id);
      return c;
    }
    // round5:C end.
    // round6:B begin. Heroes in free play: any case of its own (recruiting goes through 'queue').
    // round6:B end.
    // round6:C begin. Generals: any case of its own (recruiting goes through 'queue').
    // round6:C end.
    // round6:D begin. Formations and squads: the 'formation' case (until then refused by the
    // default below: the same state back).
    case 'formation': {
      if (!canFormation(s, 0, ids(a.ids), a.shape)) return s;
      const c = cloneState(s);
      doFormation(c, 0, ids(a.ids), a.shape);
      return c;
    }
    // round6:D end.
    // The air war: boarding a Troop Carrier and setting its infantry down.
    case 'board': {
      if (!Number.isInteger(a.carrier) || boardProblem(s, 0, ids(a.ids), a.carrier) !== null) return s;
      const c = cloneState(s);
      doBoard(c, 0, ids(a.ids), a.carrier);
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
      if (!Number.isInteger(a.id) || unloadProblem(s, 0, a.id) !== null) return s;
      const c = cloneState(s);
      doUnload(c, 0, a.id);
      return c;
    }
    // round7:structures begin. Structure upgrades and strategic structures (structures.ts).
    case 'upgradeStructure': {
      if (!Number.isInteger(a.id) || upgradeProblem(s, 0, a.id) !== null) return s;
      const c = cloneState(s);
      doUpgrade(c, 0, a.id);
      return c;
    }
    case 'cancelUpgrade': {
      if (!Number.isInteger(a.id) || cancelUpgradeProblem(s, 0, a.id) !== null) return s;
      const c = cloneState(s);
      doCancelUpgrade(c, 0, a.id);
      return c;
    }
    case 'garrison': {
      if (!Number.isInteger(a.bunker) || garrisonProblem(s, 0, ids(a.ids), a.bunker) !== null) return s;
      const c = cloneState(s);
      doGarrison(c, 0, ids(a.ids), a.bunker);
      return c;
    }
    case 'ungarrison': {
      if (!Number.isInteger(a.id) || ungarrisonProblem(s, 0, a.id) !== null) return s;
      const c = cloneState(s);
      doUngarrison(c, 0, a.id);
      return c;
    }
    case 'disguise': {
      if (!Number.isInteger(a.id) || disguiseProblem(s, 0, a.id, a.as) !== null) return s;
      const c = cloneState(s);
      doDisguise(c, 0, a.id, a.as);
      return c;
    }
    // round7:structures end.
    // Armour Command (round 11): Pioneers lay a mine where they stand.
    case 'layMine': {
      if (layMineProblem(s, 0, ids(a.ids)) !== null) return s;
      const c = cloneState(s);
      doLayMine(c, 0, ids(a.ids));
      return c;
    }
    // Naval Command (round 12): Minesweepers lay a sea mine where they are.
    case 'laySeaMine': {
      if (laySeaMineProblem(s, 0, ids(a.ids)) !== null) return s;
      const c = cloneState(s);
      doLaySeaMine(c, 0, ids(a.ids));
      return c;
    }
    default:
      return s;
  }
}
