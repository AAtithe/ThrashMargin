import { deployProblem, undeployProblem } from '../sim/engineering';
import { unloadProblem } from '../sim/transport';
// Armour Command (round 11): Pioneers laying mines.
import { layMineProblem } from '../sim/armour';
// Naval Command (round 12): Minesweepers laying sea mines.
import { laySeaMineProblem } from '../sim/navalcommand';
import { autoProblem, canHome } from '../sim/commands';
import { canHunt, canScout } from '../sim/autoOrders';
import { isAir } from '../sim/air';
import { ACE_WHEEL_RANGE, ACE_RAM_RANGE, ACE_RAM_SELF, ACE_RAM_SHARE, ACE_RAM_STUN_TICKS, ACE_DREAD_MARKS, ACE_PLATOON_LEADERLESS_TICKS, ACE_PLATOON_MAX, ACE_PLATOON_RANGE, ACE_PLATOON_RELOAD, ACE_REPAINT_TICKS, BUILDINGS, UNITS } from '../sim/rules';
import { isAce, isTankKind, leads, paintProblem, platoonProblem, ramProblem, wheelProblem } from '../sim/ace';
import type { Building, GameAction, GameState, Unit } from '../sim/types';
// round7:structures begin.
import { STRUCTURE_LEVELS } from '../sim/rules';
import { nextLevelOf, ungarrisonProblem, upgradeProblem, upgradesOn } from '../sim/structures';
// round7:structures end.

/**
 * Round 5, workstream C: the Forward Base Truck a Deploy acts on: the first selected that can deploy
 * now, else the first selected at all (so its button shows, greyed with the reason).
 */
function deployingTruck(state: GameState, sel: Selection): Unit | null {
  const trucks = sel.units.filter(u => UNITS[u.kind].deploysTo);
  return trucks.find(u => deployProblem(state, 0, u.id) === null) ?? trucks[0] ?? null;
}

/**
 * Commands a selection offers besides Stop and the stances: a button in the selection panel, and
 * the F key in a skirmish (in a campaign battle F stays the selected hero's ability). The panel and
 * the key read this list and nothing else, so a workstream adds a command here, as data, without
 * touching the panel (fireline-round5-design.md). Empty until round 5's workstream C adds Deploy
 * and Pack up.
 */
/**
 * Support: the unarmed ground units that keep an army going rather than fight (Medics, Repair Trucks,
 * the Forward Base Truck, the Engineer). Haulers have their own handling. Given an attack or
 * attack-move alongside fighting units, these hold back behind the fighting (GameScreen's command).
 */
export const isSupport = (u: Unit): boolean => {
  const spec = UNITS[u.kind];
  return !spec.weapon && (spec.category === 'infantry' || spec.category === 'vehicle') && u.kind !== 'hauler';
};

/** The confirmation Disband asks before dismissing units for good. */
export function disbandQuestion(units: Unit[]): string {
  const what = units.length === 1 ? `the ${UNITS[units[0].kind].name}` : `these ${units.length} units`;
  return `Disband ${what}? They leave the battle for good and nothing is paid back. Heroes, Generals and loaded carriers stay.`;
}

export interface Selection {
  /** Side 0's own selected units (empty when a structure is selected). */
  units: Unit[];
  /** Side 0's own selected structure, or null. */
  building: Building | null;
}

export interface SelectionAction {
  /** Stable id, also the button's data-action attribute (for the tours and tests). */
  id: string;
  /** Button text, e.g. 'Deploy'. */
  label: string;
  /** Tooltip: what it does. */
  title: string;
  /** The action for this selection, or null when the command does not apply to it at all (no button). */
  action: (state: GameState, sel: Selection) => GameAction | null;
  /** Why it cannot go just now (the button shows greyed, with this as its tooltip), or null. */
  problem?: (state: GameState, sel: Selection) => string | null;
  /** Never the F key: a standing order is a big step to take by a stray key press. */
  noKey?: true;
}

export const SELECTION_ACTIONS: SelectionAction[] = [
  // round5:C begin. Engineering vehicles: Deploy (a Forward Base truck) and Pack up (a Field Yard).
  {
    id: 'deploy',
    label: 'Deploy',
    title: 'Deploy the Forward Base Truck where it stands into a Field Yard, which builds structures near itself. In a Grand War it founds a new city, away from every other city and town, taking six people from your largest.',
    action: (state, sel) => {
      const truck = deployingTruck(state, sel);
      return truck ? { type: 'deploy', id: truck.id } : null;
    },
    problem: (state, sel) => {
      const truck = deployingTruck(state, sel);
      return truck ? deployProblem(state, 0, truck.id) : null;
    },
  },
  {
    id: 'undeploy',
    label: 'Pack up',
    title: 'Pack the Field Yard up into a Forward Base Truck, to move it somewhere else.',
    action: (_state, sel) => (sel.building && BUILDINGS[sel.building.kind].undeploysTo ? { type: 'undeploy', id: sel.building.id } : null),
    problem: (state, sel) => (sel.building ? undeployProblem(state, 0, sel.building.id) : null),
  },
  // Repair Trucks have no weapon, so the stance buttons leave them out: these two set Hold (stay
  // where it is put) or Guard (drive to damaged vehicles nearby) on the selection's trucks.
  {
    id: 'mender-hold',
    label: 'Stay put',
    title: 'The selected Repair Trucks stay where they are put, mending what comes beside them.',
    action: (_state, sel) => {
      const trucks = sel.units.filter(u => UNITS[u.kind].mender);
      return trucks.some(u => u.stance !== 'hold') ? { type: 'stance', ids: trucks.map(u => u.id), stance: 'hold' } : null;
    },
  },
  {
    id: 'mender-roam',
    label: 'Roam',
    title: 'The selected Repair Trucks drive to damaged vehicles nearby when idle.',
    action: (_state, sel) => {
      const trucks = sel.units.filter(u => UNITS[u.kind].mender);
      return trucks.length && trucks.every(u => u.stance === 'hold') ? { type: 'stance', ids: trucks.map(u => u.id), stance: 'guard' } : null;
    },
  },
  // round5:C end.
  // The air war: a Troop Carrier sets its infantry down (now if it is still, else where it stops).
  {
    id: 'unload',
    label: 'Unload',
    title: 'Set the infantry aboard down: here if the Troop Carrier is hovering or parked, otherwise where it next stops.',
    action: (_state, sel) => {
      const c = sel.units.find(u => UNITS[u.kind].carries && (u.carried?.length ?? 0) > 0);
      return c ? { type: 'unload', id: c.id } : null;
    },
    problem: (state, sel) => {
      const c = sel.units.find(u => UNITS[u.kind].carries && (u.carried?.length ?? 0) > 0);
      return c ? unloadProblem(state, 0, c.id) : null;
    },
  },
  // Armour Command (round 11): the selected Pioneers lay a mine each where they stand.
  {
    id: 'laymine',
    label: 'Lay mine',
    title: 'Each selected Pioneer with a mine left lays one on the tile it stands on. Enemy vehicles that drive over it set it off; infantry walk over.',
    action: (_state, sel) => {
      const ids = sel.units.filter(u => UNITS[u.kind].minelayer).map(u => u.id);
      return ids.length ? { type: 'layMine', ids } : null;
    },
    problem: (state, sel) => {
      const ids = sel.units.filter(u => UNITS[u.kind].minelayer).map(u => u.id);
      return ids.length ? layMineProblem(state, 0, ids) : null;
    },
  },
  // Naval Command (round 12): the selected Minesweepers lay a sea mine each where they are.
  {
    id: 'layseamine',
    label: 'Lay sea mine',
    title: 'Each selected Minesweeper with a mine left lays one on the water it is on. Enemy ships that sail over it set it off.',
    action: (_state, sel) => {
      const ids = sel.units.filter(u => UNITS[u.kind].sweeper).map(u => u.id);
      return ids.length ? { type: 'laySeaMine', ids } : null;
    },
    problem: (state, sel) => {
      const ids = sel.units.filter(u => UNITS[u.kind].sweeper).map(u => u.id);
      return ids.length ? laySeaMineProblem(state, 0, ids) : null;
    },
  },
  // The Ace's kill marks (ace.ts): repaint her, marks painted on or plain colours. Never the F key (Overdrive's in a mission).
  {
    id: 'paint',
    label: 'Repaint',
    title: `Repaint the Ace in her other colours, standing still for ${ACE_REPAINT_TICKS / 10} seconds. Painted, her kill marks show: with ${ACE_DREAD_MARKS} or more, enemy troops near her who see her waver, but the enemy knows her and goes for her. Plain, the enemy takes her for an ordinary Tank until three hits in ten seconds give her away. Press again to stop a repaint.`,
    action: (_state, sel) => {
      const ace = sel.units.find(isAce);
      return ace ? { type: 'paint', id: ace.id } : null;
    },
    problem: (state, sel) => {
      const ace = sel.units.find(isAce);
      return ace ? paintProblem(state, 0, ace.id) : null;
    },
    noKey: true,
  },
  // The Ace's platoon (ace.ts, A3): the selected tanks (up to three) follow her; with none selected, break it up.
  {
    id: 'platoon',
    label: 'Form platoon',
    title: `The selected tanks (up to ${ACE_PLATOON_MAX}, within ${ACE_PLATOON_RANGE} tiles of her) follow the Ace: near her they reload ${Math.round((1 - ACE_PLATOON_RELOAD) * 100)}% faster, take up her target and keep up with her Overdrive. If she is knocked out they waver for ${ACE_PLATOON_LEADERLESS_TICKS / 10} seconds.`,
    action: (_state, sel) => {
      const ace = sel.units.find(isAce);
      const ids = sel.units.filter(u => u.owner === 0 && isTankKind(u)).map(u => u.id).slice(0, ACE_PLATOON_MAX);
      return ace && ids.length ? { type: 'platoon', id: ace.id, ids } : null;
    },
    problem: (state, sel) => {
      const ace = sel.units.find(isAce);
      const ids = sel.units.filter(u => u.owner === 0 && isTankKind(u)).map(u => u.id);
      return ace ? platoonProblem(state, 0, ace.id, ids) : null;
    },
    noKey: true,
  },
  {
    id: 'unplatoon',
    label: 'Break platoon',
    title: 'Her tanks stop following the Ace.',
    action: (state, sel) => {
      const ace = sel.units.find(isAce);
      return ace && !sel.units.some(isTankKind) && leads(state, ace) ? { type: 'platoon', id: ace.id, ids: [] } : null;
    },
    noKey: true,
  },
  // The Ace's ram (ace.ts, A5): in Overdrive, once, the nearest enemy vehicle beside her.
  {
    id: 'ram',
    label: 'Ram',
    title: `In Overdrive, once per Overdrive: the Ace rams the nearest enemy vehicle within ${ACE_RAM_RANGE} tiles. It loses ${Math.round(ACE_RAM_SHARE * 100)}% of its health and is stunned for ${ACE_RAM_STUN_TICKS / 10} seconds; she loses ${Math.round(ACE_RAM_SELF * 100)}% of hers.`,
    action: (_state, sel) => {
      const ace = sel.units.find(isAce);
      return ace && !ace.hero!.afoot ? { type: 'ram', id: ace.id } : null;
    },
    problem: (state, sel) => {
      const ace = sel.units.find(isAce);
      return ace ? ramProblem(state, 0, ace.id) : null;
    },
    noKey: true,
  },
  // The Ace on foot takes the wheel of one of your tanks beside her (ace.ts, A6).
  {
    id: 'wheel',
    label: 'Take the wheel',
    title: `On foot, the Ace climbs into the nearest of your tanks within ${ACE_WHEEL_RANGE} tiles and fights it as herself: her level, talents, marks and Overdrive on its numbers. Her prototype comes back only at home, where the tank is handed back.`,
    action: (_state, sel) => {
      const ace = sel.units.find(isAce);
      return ace && ace.hero!.afoot ? { type: 'wheel', id: ace.id } : null;
    },
    problem: (state, sel) => {
      const ace = sel.units.find(isAce);
      return ace ? wheelProblem(state, 0, ace.id) : null;
    },
    noKey: true,
  },
  // Return to base: aircraft to their Helipad (rearm, repair, park), ships to their Naval Yard (mended there).
  {
    id: 'home',
    label: 'Return to base',
    title: 'Aircraft fly home to their Helipad, land, rearm and are repaired, then stay parked. Ships sail back beside their Naval Yard, which mends them.',
    action: (state, sel) => {
      const ids = sel.units.filter(u => isAir(u) || UNITS[u.kind].category === 'naval').map(u => u.id);
      return ids.length && canHome(state, 0, ids) ? { type: 'home', ids } : null;
    },
  },
  // Standing orders (autoOrders.ts): recon aircraft scout the whole map; armed units hunt the structures found.
  {
    id: 'scout',
    label: 'Scout the map',
    title: 'Recon aircraft fly to unseen ground, one patch after another, refuelling on their Helipad as they need, until the whole map is seen. Any other order stops it.',
    action: (_state, sel) => {
      const ids = sel.units.filter(canScout).map(u => u.id);
      return ids.length ? { type: 'auto', ids, mode: 'scout' } : null;
    },
    problem: (state, sel) => autoProblem(state, 0, sel.units.map(u => u.id), 'scout'),
    noKey: true,
  },
  {
    id: 'hunt',
    label: 'Hunt structures',
    title: 'Attack the nearest enemy structure you have found, then the next, walls aside. With none found yet they wait and go as soon as one is. Any other order stops it.',
    action: (state, sel) => {
      const ids = sel.units.filter(u => canHunt(state, u)).map(u => u.id);
      return ids.length ? { type: 'auto', ids, mode: 'hunt' } : null;
    },
    problem: (state, sel) => autoProblem(state, 0, sel.units.map(u => u.id), 'hunt'),
    noKey: true,
  },
  // round7:structures begin. Structure upgrades: raise a structure a level, or stop the work for a full
  // refund. Strategic structures: everyone out of a Bunker.
  {
    id: 'upgrade',
    label: 'Upgrade',
    title: 'Raise this structure a level. Paid now, refunded in full if you cancel; it keeps working meanwhile but takes a quarter more damage until the work is done.',
    action: (state, sel) => {
      const b = sel.building;
      return b && upgradesOn(state) && STRUCTURE_LEVELS[b.kind] && !b.upgrade && nextLevelOf(b) ? { type: 'upgradeStructure', id: b.id } : null;
    },
    problem: (state, sel) => (sel.building ? upgradeProblem(state, 0, sel.building.id) : null),
  },
  {
    id: 'cancel-upgrade',
    label: 'Cancel upgrade',
    title: 'Stop the upgrade under way. Everything it cost is paid back.',
    action: (_state, sel) => (sel.building?.upgrade ? { type: 'cancelUpgrade', id: sel.building.id } : null),
  },
  {
    id: 'ungarrison',
    label: 'Unload',
    title: 'Everyone inside the Bunker comes out onto the ground round it.',
    action: (_state, sel) => (sel.building?.kind === 'bunker' && sel.building.garrison?.length ? { type: 'ungarrison', id: sel.building.id } : null),
    problem: (state, sel) => (sel.building ? ungarrisonProblem(state, 0, sel.building.id) : null),
  },
  // round7:structures end.
];

/** The commands that apply to this selection, in list order, each with its action and any problem. */
export function selectionActions(state: GameState, sel: Selection): { spec: SelectionAction; action: GameAction; problem: string | null }[] {
  const out: { spec: SelectionAction; action: GameAction; problem: string | null }[] = [];
  if (!sel.units.length && !sel.building) return out;
  for (const spec of SELECTION_ACTIONS) {
    const action = spec.action(state, sel);
    if (action) out.push({ spec, action, problem: spec.problem ? spec.problem(state, sel) : null });
  }
  return out;
}
