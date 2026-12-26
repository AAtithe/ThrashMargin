import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { upkeepDue, upkeepOn } from '../sim/upkeep';
import { seasonAt, seasonLeft, seasonsOn } from '../sim/seasons';
import { buggedSides } from '../sim/spies';
import { fieldGenerals } from '../sim/generals';
import { holdOn, holdTarget, teamScore, teamSites } from '../sim/victory';
import { survivalTime } from '../sim/survival';
import { citiesFullProblem, cityCounts, cityLevel, citiesOf, districtCap, districtsOf, grandOn, sitesFor } from '../sim/cities';
import { constructionOn, sitesOf } from '../sim/construction';
import { SIDE_NAMES as POWER_NAMES } from '../sim/rules';
import { enemiesOf, isAlly } from '../sim/sides';
import { arsenalHeld, arsenalOf } from '../sim/sites';
import { ARSENAL_CAPTURE_TICKS, ARSENAL_HOLD_TICKS } from '../sim/rules';
// The Ace's kill marks (ace.ts).
import { ACE_STAND_MUL, ACE_DUEL_MUL, ACE_PLATOON_RANGE, ACE_AFOOT_SPOT, ACE_CAPTURE_TICKS, ACE_DREAD_MARKS, ACE_DREAD_RADIUS, ACE_REMOUNT_RANGE, ACE_REMOUNT_TICKS, ACE_REPAINT_TICKS } from '../sim/rules';
import { aceShown, asSeen, duelRival, platoonOf, remountCost, standing } from '../sim/ace';
import { abilityProblem } from '../sim/mission';
import { Button } from '../lib/Kit';
import { chargesSeenBy, liveCharges, satchelsMax, satchelsOf, trapsOf } from '../sim/commandos';
import { taskLine } from '../sim/bridges';
import { cutOff, isProducer, supplied, supplyOn } from '../sim/supply';
import { crewNeed, crewWanted, housed, staffed, techNeed, technicians, territoryOn, unstaffed } from '../sim/territory';
import { foodStore, munitionsStore, productionOn, projectProblem } from '../sim/production';
import { chainsOn, partsAdvice, partsStore, rationsStore, rubberStore } from '../sim/chains';
import { goodsFor } from '../sim/commands';
import { alloyStore, fuelStore, hasGoods, industryOn } from '../sim/industry';
import {
  AIR_AMMO,
  HELIPAD_SLOTS,
  REARM_TICKS,
  LINES,
  LINE_ORDER,
  MODULES,
  MODULE_ORDER,
  MODULE_SLOTS,
  UPGRADES,
  UPGRADE_LINE,
  UPGRADE_ORDER,
  hitsAir,
  hitsGround,
  BUILDINGS,
  DAMAGE_VS,
  MAX_QUEUE,
  MEDIC_HEAL,
  MEDIC_HEAL_TICKS,
  MEDIC_RANGE,
  POWERS,
  REPAIR_BAY_HP,
  REPAIR_BAY_RANGE,
  REPAIR_BAY_TICKS,
  SELF_REPAIR_TICKS,
  SKIRMISH_POWERS,
  PRODUCER,
  BOMB_PATCH,
  HERO_RECRUIT_COST,
  HERO_RECRUIT_TICKS,
  STANDARD_TECH,
  UNITS,
  SUPPLY_SERVE_RANGE,
  CREW,
  PROJECTS,
  PROJECT_ORDER,
  TICKS_PER_SECOND,
  DETONATE_RANGE,
  PAINT_RANGE,
  PAINT_TICKS,
  SNATCH_TICKS,
  DEFUSE_TICKS,
  type Armor,
  type BuildingKind,
  type Category,
  type Faction,
  type HeroKind,
  type LineId,
  type ModuleId,
  type Owner,
  type ResearchMode,
  type SupportPower,
  type UnitKind,
  type UpgradeId,
  type WeaponKind,
  BOARD_RANGE,
  DETECTOR_RANGE,
  NAVAL_MIN_SEA,
  SHIPYARD_MEND_HP,
  SHIPYARD_MEND_RANGE,
  SHIPYARD_MEND_TICKS,
  FUEL_RESERVE,
  UNLOAD_RADIUS,
  airSlotsOf,
  FUEL_TICKS,
  SCRAMBLE_LEASH,
  SCRAMBLE_RANGE,
  AIR_COMMAND_GATES,
  DIG_TICKS,
  // Naval Command (round 12).
  DC_CAP,
  DC_HP,
  DC_QUIET_TICKS,
  DC_TICKS,
  DOCK_BUILD,
  DOCK_KINDS,
  DOCK_MEND_HP,
  DOCK_MEND_RANGE,
  DOCK_MEND_TICKS,
  NAVAL_COMMAND_GATES,
  SEAMINE_CAP,
  SEAMINE_DAMAGE,
  SEAMINE_LOAD,
  SEAMINE_SEEN_SWEEPER,
  // Armour Command (round 11).
  AMBUSH_RANGE,
  AMBUSH_TICKS,
  ARC_FRONT,
  ARC_REAR,
  ARMOUR_COMMAND_GATES,
  HEAVY_WORKS_KINDS,
  MINE_CAP,
  MINE_DAMAGE,
  MINE_LOAD,
  WORKS_BUILD,
  WORKS_MEND_HP,
  WORKS_MEND_RANGE,
  WORKS_MEND_TICKS,
  WRECK_ENEMY_SHARE,
  WRECK_OWN_SHARE,
  GARRISON_BURN,
  INFANTRY_COMMAND_GATES,
  STEALTH_DETECT_RANGE,
  STEALTH_REVEAL_TICKS,
  SUPPRESS_AT,
  SUPPRESS_RELOAD,
  SUPPRESS_SPEED,
  AIRFIELD_MEND,
  AIRFIELD_REARM,
  AIRFIELD_SLOTS,
  JAM_DAMAGE,
  JAM_RADIUS,
  RADAR_RANGE,
  isAirKind,
} from '../sim/rules';
import { buildTicksFor, costFor, hasBuilding, hasProducer, lineCount, maxHpOf, powerOf, queueCap, readyStructure, researchMissing, researchModeOf, researchShort, techAllowed, unlocked } from '../sim/state';
import { airCount, airRoom, padSpot } from '../sim/air';
import { buildingSpecFor, buildingSpecOf, factionOf, menuOf, unitSpecFor } from '../sim/specs';
import { airSpeedOf, doctrineOf, doctrineProblem, hasUpgrade, researchCostOf, researchProblem, researchTicksOf } from '../sim/research';
import { cargoMaxOf, inModuleOrder, loadoutCost, loadoutOf, queueCostFor } from '../sim/loadout';
import type { Building, GameAction, GameState, Unit } from '../sim/types';
import { FONT, UI, money } from '../theme';
import { iconFor } from './icons';
import { disbandQuestion, isSupport, selectionActions, type Selection } from './selectionActions';
import { useConfirm } from './Confirm';
import { canDisband } from '../sim/commands';
// round6:C. Generals (fireline-round6-design.md, workstream C).
import { GeneralNote, OrderButtons } from '../components/Generals';
// round7:fortification. The Fortification line: the sixth line, structures' full health, Point Defence.
import { ARMOR_WORDS, ROLE_LABEL, affordWords, counters, groupLabel, rolesOf, scoutedArmor, type Group } from './buildPlan';
import { FRESH_MS, fresh, incomePerSecond, pins, preview, scouted, togglePin, useStore } from './buildStores';
import { BATTLE_LINES, POINT_DEFENCE_CHANCE, POINT_DEFENCE_COOLDOWN, POINT_DEFENCE_RADIUS, upgradeLineOf, type BattleLineId } from '../sim/rules';
import { armourCommandOn, linesFor, structureMaxHp } from '../sim/fortify';
import { erasOn } from '../sim/eras';
import { EraPanel } from './EraPanel';
// round7:structures begin.
import { IntelPanel, PrisonNote, StructureNotes } from './StructurePanel';
// heroes:E3.
import { EngineerHeroNote, EngineerNotes } from './EngineerNotes';
import { structureStatRows } from './structureStats';
import { apparentHp, apparentKind, apparentSpecOf, intelActive, upgradesOn } from '../sim/structures';
// round7:structures end.

/**
 * A tab of the build window: a build list, Research once a Research Lab stands, or (with structure
 * upgrades on, 2026-11-28) Upgrades, every structure of yours that can be raised a level.
 */
export type Tab = Category | 'research' | 'upgrades';

export const TABS: { key: Tab; label: string }[] = [
  { key: 'building', label: 'Structures' },
  { key: 'infantry', label: 'Infantry' },
  { key: 'vehicle', label: 'Vehicles' },
  { key: 'air', label: 'Air' },
  { key: 'naval', label: 'Naval' },
  { key: 'research', label: 'Research' },
  { key: 'upgrades', label: 'Upgrades' },
];

/** A tab that is a panel of its own rather than a build list: no queue, no hotkeys, no producer. */
export const isPanelTab = (t: Tab): t is 'research' | 'upgrades' => t === 'research' || t === 'upgrades';

export const tabLabel = (t: Tab): string => TABS.find(x => x.key === t)?.label ?? t;

/** Whether this battle has a Research tab: a Research Lab stands, and the battle allows one. */
export const researchOpen = (state: GameState): boolean => hasBuilding(state, 0, 'researchlab') && techAllowed(state, 0, 'researchlab');

/**
 * The tabs this battle offers: the Air tab only with advanced tech (never in a mission or on
 * standard tech), the Naval tab likewise and only on a map with open sea, and Research after the
 * others once a Research Lab stands.
 */
export const tabsFor = (state?: GameState): Tab[] =>
  TABS.map(t => t.key).filter(k =>
    k === 'upgrades'
      ? !!state && upgradesOn(state)
      : k === 'research'
      ? !!state && researchOpen(state)
      : k === 'air'
        ? !state || techAllowed(state, 0, 'helipad') || /* Air Command */ techAllowed(state, 0, 'airfield')
        : k === 'naval'
          ? !state || (techAllowed(state, 0, 'shipyard') && hasSea(state))
          : true,
  );

/** Whether this battle's map has open sea a Naval Yard could use (cached per map). */
const seaCache = new Map<string, boolean>();
export function hasSea(state: GameState): boolean {
  const key = `${state.mapW}:${state.seedText}:${state.mapType ?? ''}`;
  let v = seaCache.get(key);
  if (v === undefined) {
    let water = 0;
    for (let k = 0; k < state.tiles.length; k++) if (state.tiles.charCodeAt(k) === 119) water++;
    v = water >= NAVAL_MIN_SEA * 2;
    seaCache.set(key, v);
  }
  return v;
}


/** A kind's spec as an army fields it (round 6): Meridian's is the catalogue's own. */
const specFor = (k: BuildingKind | UnitKind, f: Faction = 'meridian') =>
  k in BUILDINGS ? buildingSpecFor(f, k as BuildingKind) : unitSpecFor(f, k as UnitKind);
const nameOf = (k: BuildingKind | UnitKind, f?: Faction) => specFor(k, f).name;
const blurbOf = (k: BuildingKind | UnitKind, f?: Faction) => specFor(k, f).blurb;
const needsOf = (k: BuildingKind | UnitKind, f?: Faction) => specFor(k, f).requires;

/**
 * The build hotkeys, in menu order: the first item on the open tab is Q, the second W, and so on.
 * Q to Y are the original six; U and I continue the top row, and J K L the row below, because O
 * (objectives), P (pause), A, S, G, H, M, F and Z to V already have jobs. B, N and D carry the
 * Structures list on to its last three (Flak Cannon, Helipad and Research Lab on advanced tech).
 * ; (semicolon, beside L) is the fifteenth (2026-11-27): every letter already has a job, and the
 * Vehicles list with every option on is fifteen long, its last (the Supply Truck) keyless before.
 */
export const BUILD_KEYS = ['q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'j', 'k', 'l', 'b', 'n', 'd', ';'] as const;

/**
 * Items for a tab, in menu (and hotkey) order. Given the battle, only what can be built in it: a
 * skirmish on standard tech, or a mission, shows the original items alone (still greyed until
 * their requirements stand, as ever), and advanced tech adds the rest. A mission's own tech list
 * keeps greying the original items it leaves out, so the campaign looks as it always has. The
 * lists are the player's army's (round 6, menuOf): Meridian's are MENUS with its Sapper after the
 * infantry; Ashen's add the Raider Bike and fly the Kestrel and Firebrand.
 */
export const menuFor = (tab: Tab, state?: GameState): (BuildingKind | UnitKind)[] =>
  tab === 'research' || tab === 'upgrades'
    ? []
    : state
      ? withReversed(state, tab, menuOf(factionOf(state, 0), tab).filter(k => STANDARD_TECH.includes(k) || techAllowed(state, 0, k)))
      : menuOf('meridian', tab).slice();

/** heroes:E5. Units our Engineer reverse-engineered from the other army, after the tab's own (engineers.ts). */
const withReversed = (state: GameState, tab: Tab, list: (BuildingKind | UnitKind)[]): (BuildingKind | UnitKind)[] => {
  const extra = (state.players[0]?.reversed ?? []).filter(k => UNITS[k].category === tab && !list.includes(k));
  return extra.length ? [...list, ...extra] : list;
};

/** How many units a shift-click or shift+hotkey queues. */
export const BATCH = 5;

/**
 * What a press on a build button does, shared by the button and its hotkey. A ready structure
 * toggles placement; a structure under construction ignores the press; anything else queues one,
 * or with `batch` (units only) up to five, stopping at the first refusal.
 */
export function pressBuild(
  state: GameState,
  tab: Tab,
  kind: BuildingKind | UnitKind,
  placing: BuildingKind | null,
  dispatch: (a: GameAction) => boolean,
  setPlacing: (k: BuildingKind | null) => void,
  batch: boolean,
): void {
  if (isPanelTab(tab)) return;
  const head = state.players[0].queues[tab][0];
  if (tab === 'building' && readyStructure(state, 0) === kind) {
    setPlacing(placing === kind ? null : (kind as BuildingKind));
    return;
  }
  if (tab === 'building' && head && head.kind === kind) return;
  const n = batch && tab !== 'building' ? BATCH : 1;
  for (let i = 0; i < n; i++) if (!dispatch({ type: 'queue', category: tab, kind })) break;
}

const ARMOR_NAME: Record<Armor, string> = { infantry: 'Infantry', light: 'Light', heavy: 'Heavy', building: 'Structure', aircraft: 'Aircraft', ship: 'Ship' };
const WEAPON_NAME: Record<WeaponKind, string> = {
  bullet: 'Machine gun',
  shell: 'Cannon',
  rocket: 'Rockets',
  artillery: 'Artillery shell',
  flame: 'Flamethrower',
  missile: 'Missile',
  flak: 'Flak',
  aamissile: 'Anti-air missiles',
  bomb: 'Bombs',
  rail: 'Railgun',
  torpedo: 'Torpedo',
  cruise: 'Cruise missile',
  mine: 'Anti-tank mine',
  seamine: 'Sea mine',
};
const secs = (ticks: number) => {
  const v = ticks / TICKS_PER_SECOND;
  return `${Number.isInteger(v) ? v : v.toFixed(1)}s`;
};

export interface StatRow {
  label: string;
  value: string;
}

/**
 * The price and build time a list shows for a kind, as this army fields it (round 6 integration).
 * Given the battle, what this side pays there (costFor and buildTicksFor: its army, its doctrine,
 * a hero's recruit price); without one, the army's own numbers, and a hero's recruit price and
 * training time in place of the campaign's 0, which no list ever charges.
 */
export function listedCost(kind: BuildingKind | UnitKind, faction: Faction = 'meridian', state?: GameState, owner: Owner = 0): { cost: number; ticks: number } {
  if (state) return { cost: costFor(state, owner, kind), ticks: buildTicksFor(state, owner, kind) };
  if (kind in UNITS && UNITS[kind as UnitKind].hero) return { cost: HERO_RECRUIT_COST[kind as HeroKind], ticks: HERO_RECRUIT_TICKS[kind as HeroKind] };
  const spec = kind in BUILDINGS ? buildingSpecFor(faction, kind as BuildingKind) : unitSpecFor(faction, kind as UnitKind);
  return { cost: spec.cost, ticks: spec.buildTicks };
}

/**
 * Every number worth knowing about a unit or structure, straight from rules.ts, as this army fields
 * it. Given the battle, the price and build time are what that side pays (listedCost). The research
 * mode (development lines or classic) is the battle's when given, else `research`: only the
 * Research Lab's card reads it.
 */
export function statsOf(
  kind: BuildingKind | UnitKind,
  faction: Faction = 'meridian',
  state?: GameState,
  owner: Owner = 0,
  research: ResearchMode = state ? researchModeOf(state) : 'classic',
): StatRow[] {
  const isB = kind in BUILDINGS;
  const b = isB ? buildingSpecFor(faction, kind as BuildingKind) : null;
  const u = isB ? null : unitSpecFor(faction, kind as UnitKind);
  const spec = (b ?? u)!;
  const rows: StatRow[] = [];
  if (kind !== 'hq') {
    const listed = listedCost(kind, faction, state, owner);
    rows.push({ label: 'Cost', value: `${listed.cost.toLocaleString('en-GB')} credits${state ? goodsWords(goodsFor(state, owner, kind)) : ''}` });
    rows.push({ label: 'Build time', value: secs(listed.ticks) });
  }
  rows.push({ label: 'Health', value: `${spec.hp}` });
  rows.push({ label: 'Armour', value: ARMOR_NAME[u ? u.armor : 'building'] });
  if (b) {
    rows.push({ label: 'Power', value: b.power > 0 ? `+${b.power}` : `${b.power}` });
    rows.push({ label: 'Size', value: `${b.w}×${b.h} tiles` });
  }
  // An aircraft's real speed in this battle: swift aircraft, Avionics and the Expanse (airSpeedOf).
  if (u) rows.push({ label: 'Speed', value: `${(u.speed * (state && isAirKind(kind as UnitKind) ? airSpeedOf(state, owner, kind as UnitKind) : 1) * TICKS_PER_SECOND).toFixed(1)} tiles/s` });
  rows.push({ label: 'Sight', value: `${spec.sight} tiles` });
  const w = spec.weapon;
  if (w) {
    rows.push({ label: 'Weapon', value: `${WEAPON_NAME[w.kind]}, ${w.damage} damage` });
    rows.push({ label: 'Range', value: `${w.range} tiles${w.minRange ? ` (not under ${w.minRange})` : ''}` });
    rows.push({ label: 'Reload', value: secs(w.cooldown) });
    if (w.splash) rows.push({ label: 'Splash', value: `${w.splash} tiles` });
    const vs = DAMAGE_VS[w.kind];
    const against: Armor[] = [...(hitsGround(w) ? (['infantry', 'light', 'heavy', 'building'] as Armor[]) : []), ...(hitsAir(w) ? (['aircraft'] as Armor[]) : [])];
    rows.push({
      label: 'Damage vs',
      value: against.map(a => `${ARMOR_NAME[a].toLowerCase()} ${Math.round(vs[a] * 100)}%`).join(' · '),
    });
    rows.push({ label: 'Targets', value: hitsGround(w) && hitsAir(w) ? 'Ground and air' : hitsAir(w) ? 'Aircraft only' : 'Ground only' });
  }
  const ammo = AIR_AMMO[kind as UnitKind];
  if (u && ammo && u.airRole === 'scout')
    rows.push({
      label: 'Fuel',
      value: `About ${secs(ammo * FUEL_TICKS)} aloft; turns for home with ${FUEL_RESERVE} loads left; refuels at its ${u.jet ? 'Airfield' : 'Helipad'}, a load every ${secs(REARM_TICKS[kind as UnitKind] ?? 0)}`,
    });
  else if (u && ammo)
    rows.push({
      label: 'Ammunition',
      value: `${ammo} ${u.airRole === 'bomb' ? 'bombs, dropped in one run' : u.airRole === 'intercept' ? 'air-to-air missiles' : 'rockets'}; rearms at its ${u.jet ? 'Airfield' : 'Helipad'}, a load every ${secs(REARM_TICKS[kind as UnitKind] ?? 0)}`,
    });
  const patch = u?.airRole === 'bomb' && w ? BOMB_PATCH[w.kind] : undefined;
  if (patch && w)
    rows.push({
      label: 'Burns',
      value: `Each bomb's ground burns ${patch.pulses} more times, every ${secs(patch.gap)}, at ${Math.round(patch.share * 100)}% of its damage`,
    });
  if (u?.carries)
    rows.push({
      label: 'Carries',
      value:
        u.category === 'naval'
          ? `${u.carries} places: an infantryman takes one, a vehicle two; they board from the shore within ${BOARD_RANGE} tiles while it is still, and land within ${UNLOAD_RADIUS}`
          : `${u.carries} infantry; they climb in within ${BOARD_RANGE} tiles while it is still, and get out within ${UNLOAD_RADIUS}`,
    });
  if (u && airSlotsOf(kind as UnitKind) > 1) rows.push({ label: 'Helipad', value: 'Takes a whole Helipad to itself' });
  if (u?.detector) rows.push({ label: 'Detects', value: `Stealth Tanks within ${DETECTOR_RANGE} tiles, for its whole side` });
  if (u?.airRole === 'intercept') rows.push({ label: 'Scrambles', value: `Parked, at enemy aircraft within ${SCRAMBLE_RANGE} tiles of its Helipad; breaks off ${SCRAMBLE_LEASH} tiles out` });
  if (u?.category === 'air') rows.push({ label: 'Flies', value: 'Over water, rock and structures; only anti-air and bullets reach it' });
  if (u?.category === 'naval') rows.push({ label: 'Sails', value: 'Open water only; anything that hits the ground hits a ship, and torpedoes hit nothing else' });
  if (kind === 'shipyard')
    rows.push({ label: 'Shore', value: `Must stand beside open sea (${NAVAL_MIN_SEA}+ tiles of water); mends ships within ${SHIPYARD_MEND_RANGE} tiles, ${SHIPYARD_MEND_HP} hp every ${secs(SHIPYARD_MEND_TICKS)}` });
  if (kind === 'helipad') rows.push({ label: 'Serves', value: `${HELIPAD_SLOTS} aircraft: builds them and rearms them` });
  // Air Command (round 9): its structures, aircraft and the research gate.
  rows.push(...airCommandStatRows(kind));
  // Infantry Command (round 10): its weapon teams, the Marksman, the Shock Trooper and the deeper gates.
  rows.push(...infantryCommandStatRows(kind));
  // Armour Command (round 11): its vehicles, the Works and the deeper gates.
  rows.push(...armourCommandStatRows(kind));
  // Naval Command (round 12): its ships, the Dry Dock and Coastal Gun, and the deeper gates.
  rows.push(...navalCommandStatRows(kind));
  // round7:fortification begin.
  if (kind === 'pointdefence') {
    rows.push({
      label: 'Intercepts',
      value: `Shells, Missile Carrier missiles, bombs and the missile strike landing within ${POINT_DEFENCE_RADIUS} tiles: one shot every ${secs(POINT_DEFENCE_COOLDOWN)}, ${Math.round(POINT_DEFENCE_CHANCE * 100)}% to bring it down`,
    });
    rows.push({ label: 'Note', value: 'Never fires at units. Needs the Point Defence doctrine researched (Fortification line).' });
  }
  // round7:fortification end.
  if (kind === 'barracks' || kind === 'factory' || kind === 'helipad' || kind === 'shipyard' || kind === 'airfield' || kind === 'infantryschool' || kind === 'armourworks' || kind === 'drydock')
    rows.push({ label: 'Each one', value: `adds a production line, building alongside the others, and ${MAX_QUEUE} queue places` });
  if (kind === 'researchlab')
    rows.push({
      label: 'Research',
      value: research === 'lines' ? 'Development lines on the Research tab of the build window once it stands' : 'Upgrades listed on the Research tab of the build window once it stands',
    });
  if (u?.medic) rows.push({ label: 'Heals', value: `${MEDIC_HEAL} hp to the most hurt infantry within ${MEDIC_RANGE} tiles every ${secs(MEDIC_HEAL_TICKS)}` });
  if (u?.selfRepair)
    rows.push({ label: 'Self-repair', value: `${u.selfRepair} hp every ${secs(SELF_REPAIR_TICKS)} when out of combat` });
  if (kind === 'repairbay')
    rows.push({ label: 'Repairs', value: `Vehicles within ${REPAIR_BAY_RANGE} tile: ${REPAIR_BAY_HP} hp every ${secs(REPAIR_BAY_TICKS)}, paid as it goes` });
  if (b?.wall) rows.push({ label: 'Note', value: 'Blocks movement. Does not extend the build area or count as a structure.' });
  // round7:structures begin. The four strategic structures, and the levels a structure can rise to.
  rows.push(...structureStatRows(kind, state));
  // round7:structures end.
  const grants = (Object.entries(SKIRMISH_POWERS) as [SupportPower, BuildingKind][]).filter(([, k]) => k === kind).map(([p]) => POWERS[p].name);
  if (grants.length) rows.push({ label: 'Grants', value: `${grants.join(' and ')} (skirmish, advanced tech)` });
  if (spec.requires.length) rows.push({ label: 'Needs', value: spec.requires.map(r => BUILDINGS[r].name).join(', ') });
  return rows;
}

/** Air Command (round 9, fireline-round9-air.md): the stat rows its structures and aircraft add. */
function airCommandStatRows(kind: BuildingKind | UnitKind): StatRow[] {
  const rows: StatRow[] = [];
  const u = kind in UNITS ? UNITS[kind as UnitKind] : null;
  if (u?.weapon2) {
    const w2 = u.weapon2;
    rows.push({ label: 'Second weapon', value: `${WEAPON_NAME[w2.kind]}, ${w2.damage} damage, range ${w2.range} tiles, ${hitsAir(w2) && !hitsGround(w2) ? 'aircraft only' : 'ground'}; aircraft first, the same ammunition` });
  }
  if (u?.jet) rows.push({ label: 'Jet', value: 'Built at, and rearms only at, an Airfield' });
  if (u?.jammer)
    rows.push({ label: 'Jams', value: `Enemy anti-air within ${JAM_RADIUS} tiles hits for ${Math.round(JAM_DAMAGE * 100)}%; enemy radar there sees nothing. Unarmed.` });
  if (kind === 'warhawk') rows.push({ label: 'Role', value: 'Heavy anti-armour rockets; weak against infantry' });
  if (kind === 'airfield')
    rows.push({
      label: 'Serves',
      value: `${AIRFIELD_SLOTS} aircraft, jets included; rearms in ${Math.round(AIRFIELD_REARM * 100)}% of the time and mends ${AIRFIELD_MEND}× as fast as a Helipad`,
    });
  if (kind === 'radarstation')
    rows.push({ label: 'Radar', value: `Shows enemy aircraft (not ground units, not stealth) within ${RADAR_RANGE} tiles through the fog, and warns of them. Needs power; blinded by a Jammer.` });
  if (kind === 'samsite' || kind === 'mobilesam') rows.push({ label: 'Note', value: 'Never fires at ground targets' });
  const own = kind === 'pointdefence' ? undefined : (BUILDINGS[kind as BuildingKind]?.research ?? u?.research);
  // The line named from the upgrade (Air Command's, or Infantry Command's for round 10's kinds).
  const line = own ? upgradeLineOf(own) : undefined;
  if (own) rows.push({ label: 'Research', value: `Needs ${UPGRADES[own].name}${line ? ` (${BATTLE_LINES[line.line].name} line)` : ''}` });
  const older = AIR_COMMAND_GATES[kind as UnitKind];
  if (older) rows.push({ label: 'Research', value: `With Air Command on, needs ${UPGRADES[older].name} first` });
  return rows;
}

/** Armour Command (round 11, fireline-round11-vehicles.md): the stat rows its kinds add. */
function armourCommandStatRows(kind: BuildingKind | UnitKind): StatRow[] {
  const rows: StatRow[] = [];
  const u = kind in UNITS ? UNITS[kind as UnitKind] : null;
  if (u?.fixedGun) rows.push({ label: 'Fixed gun', value: 'No turret: turns its hull to fire, and fires only at what lies within 30 degrees of it' });
  if (u?.ambush) rows.push({ label: 'Ambush', value: `Still for ${secs(AMBUSH_TICKS)}: unseen beyond ${AMBUSH_RANGE} tiles until it fires` });
  if (u?.minelayer) rows.push({ label: 'Mines', value: `Lays ${MINE_LOAD} anti-tank mines a load (${MINE_CAP} a side on the ground), ${MINE_DAMAGE} to a vehicle that drives over one; clears enemy mines it finds; recovers wrecks for ${Math.round(WRECK_OWN_SHARE * 100)}% (an enemy's ${Math.round(WRECK_ENEMY_SHARE * 100)}%)` });
  if (kind === 'apc') rows.push({ label: 'Carries', value: `${u?.carries} infantry; destroyed, they bail out with half their health` });
  if (kind === 'armourworks')
    rows.push({ label: 'Builds', value: `Vehicles, beside the War Factory; alone builds the Bastion, Railgun Tank, Atomic Tank and Pioneer, in ${Math.round(WORKS_BUILD * 100)}% of the time. Mends vehicles within ${WORKS_MEND_RANGE} tiles, ${WORKS_MEND_HP} hp every ${secs(WORKS_MEND_TICKS)}` });
  if (u?.category === 'vehicle' && kind !== 'hauler') rows.push({ label: 'Armour', value: `With Armour Command on, takes ${Math.round(ARC_FRONT * 100)}% from the front and ${Math.round(ARC_REAR * 100)}% from the rear` });
  const older = ARMOUR_COMMAND_GATES[kind as UnitKind];
  if (older) rows.push({ label: 'Research', value: `With Armour Command on, needs ${UPGRADES[older].name} first${HEAVY_WORKS_KINDS.includes(kind as UnitKind) ? ', and an Armour Works to build it' : ''}` });
  return rows;
}

/** Naval Command (round 12, fireline-round12-naval.md): the stat rows its kinds add. */
function navalCommandStatRows(kind: BuildingKind | UnitKind): StatRow[] {
  const rows: StatRow[] = [];
  const u = kind in UNITS ? UNITS[kind as UnitKind] : null;
  if (u?.sweeper) rows.push({ label: 'Sea mines', value: `Lays ${SEAMINE_LOAD} a load (${SEAMINE_CAP} a side in the water), ${SEAMINE_DAMAGE} to an enemy ship that sails over one; finds enemy mines ${SEAMINE_SEEN_SWEEPER} tiles off and clears them` });
  if (kind === 'drydock')
    rows.push({ label: 'Builds', value: `Ships, beside the Naval Yard; alone builds the Battleship and the Cruiser, in ${Math.round(DOCK_BUILD * 100)}% of the time. Mends ships within ${DOCK_MEND_RANGE} tiles, ${DOCK_MEND_HP} hp every ${secs(DOCK_MEND_TICKS)}` });
  if (kind === 'drydock' || kind === 'coastalgun') rows.push({ label: 'Shore', value: 'Must be built on the shore of open sea' });
  if (u?.category === 'naval') rows.push({ label: 'Damage control', value: `With Naval Command on, unhit for ${secs(DC_QUIET_TICKS)} it mends ${DC_HP} hp every ${secs(DC_TICKS)}, up to ${Math.round(DC_CAP * 100)}% of its health` });
  const older = NAVAL_COMMAND_GATES[kind as UnitKind];
  if (older) rows.push({ label: 'Research', value: `With Naval Command on, needs ${UPGRADES[older].name} first${DOCK_KINDS.includes(kind as UnitKind) ? ', and a Dry Dock to build it' : ''}` });
  return rows;
}

/** Infantry Command (round 10, fireline-round10-infantry.md): the stat rows its kinds add. */
function infantryCommandStatRows(kind: BuildingKind | UnitKind): StatRow[] {
  const rows: StatRow[] = [];
  const u = kind in UNITS ? UNITS[kind as UnitKind] : null;
  if (u?.braced) rows.push({ label: 'Braced', value: `Fires only once it has stood still ${secs(u.braced)}` });
  if (u?.suppress) rows.push({ label: 'Suppresses', value: `Each hit adds ${u.suppress} to an infantryman's suppression; at ${SUPPRESS_AT} he reloads ${SUPPRESS_RELOAD}× slower and moves at ${Math.round(SUPPRESS_SPEED * 100)}%` });
  if (u?.camo) rows.push({ label: 'Camouflage', value: `Still for ${secs(DIG_TICKS)} and quiet for ${secs(STEALTH_REVEAL_TICKS)}: unseen beyond ${STEALTH_DETECT_RANGE} tiles` });
  if (u?.steady) rows.push({ label: 'Steady', value: 'Never suppressed' });
  if (u?.burnsGarrison) rows.push({ label: 'Clears Bunkers', value: `A burst on a Bunker burns the first soldier inside for ${Math.round(GARRISON_BURN * 100)}%` });
  if (kind === 'infantryschool') rows.push({ label: 'Trains', value: 'Infantry, beside the Barracks; alone trains the Marksman, the weapon teams and the Shock Trooper' });
  const older = INFANTRY_COMMAND_GATES[kind as UnitKind];
  if (older) rows.push({ label: 'Research', value: `With Infantry Command on, needs ${UPGRADES[older].name} first` });
  return rows;
}

/**
 * A stat card that floats to the left of the sidebar, level with the control it describes. It
 * never takes the pointer, so it cannot cover anything a click is aimed at, and it sits under
 * the guided tour's card.
 */
export function StatTip({
  kind,
  anchor,
  extra,
  faction,
  state,
  owner = 0,
  research = 'classic',
}: {
  kind: BuildingKind | UnitKind;
  anchor: HTMLElement;
  extra?: ReactNode;
  faction?: Faction;
  /** The battle, so the price and build time are what this side pays there. */
  state?: GameState;
  owner?: Owner;
  /** The battle's research mode: only the Research Lab's card reads it. */
  research?: ResearchMode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !anchor.isConnected) return;
    const a = anchor.getBoundingClientRect();
    const w = el.offsetWidth;
    // Clear of the whole sidebar, or of the whole build window, so the card never hides the
    // neighbouring buttons: to the left of the sidebar; beside the window, on whichever side has room.
    const side = anchor.closest('aside');
    const win = side ? null : anchor.closest('[data-tip-host]');
    let left: number;
    // Round 8: the build window's card stays on the battlefield (the window's parent), never over
    // the sidebar: beside the window where the field has room, else over the window itself, on
    // whichever side of the item has room.
    let lo = 8;
    let hi = window.innerWidth - 8;
    if (win) {
      const r = win.getBoundingClientRect();
      const field = (win as HTMLElement).dataset.sheet === '1' ? null : win.parentElement?.getBoundingClientRect();
      if (field) {
        lo = Math.max(lo, field.left + 4);
        hi = Math.min(hi, field.right - 4);
      }
      if (r.right + w + 8 <= hi) left = r.right + 8;
      else if (r.left - w - 8 >= lo) left = r.left - w - 8;
      else left = a.right + w + 8 <= hi ? a.right + 8 : a.left - w - 8;
    } else left = (side ?? anchor).getBoundingClientRect().left - w - 8;
    el.style.left = `${Math.max(lo, Math.min(hi - w, left))}px`;
    el.style.top = `${Math.max(8, Math.min(window.innerHeight - el.offsetHeight - 8, a.top))}px`;
  });
  return (
    <div ref={ref} className="fl-tip" role="tooltip" data-testid="stat-tip">
      <strong className="fl-tip-title">{nameOf(kind, faction)}</strong>
      <span className="fl-tip-blurb">{blurbOf(kind, faction)}</span>
      <dl>
        {statsOf(kind, faction, state, owner, research).map(r => (
          <div key={r.label}>
            <dt>{r.label}</dt>
            <dd>{r.value}</dd>
          </div>
        ))}
      </dl>
      {extra}
    </div>
  );
}

/** Hover-or-focus state for a StatTip. */
export function useTip<K>() {
  const [tip, setTip] = useState<{ key: K; el: HTMLElement } | null>(null);
  const bind = (key: K) => ({
    onMouseEnter: (e: React.MouseEvent<HTMLElement>) => setTip({ key, el: e.currentTarget }),
    onMouseLeave: () => setTip(null),
    onFocus: (e: React.FocusEvent<HTMLElement>) => setTip({ key, el: e.currentTarget }),
    onBlur: () => setTip(null),
  });
  return { tip: tip && tip.el.isConnected ? tip : null, bind, clear: () => setTip(null), show: (key: K, el: HTMLElement) => setTip({ key, el }) };
}

/**
 * The credits figure, counting toward the real value rather than jumping, so a hauler's delivery
 * reads as money arriving. Written straight to the DOM each frame: no React render per frame.
 * `data-value` always carries the real figure.
 */
function Credits({ value }: { value: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const shown = useRef(value);
  const target = useRef(value);
  const raf = useRef(0);
  target.current = value;
  useEffect(() => {
    const el = ref.current;
    if (!el || Math.floor(shown.current) === Math.floor(value)) return;
    let still = false;
    try {
      still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    } catch {
      still = false;
    }
    cancelAnimationFrame(raf.current);
    if (still) {
      shown.current = value;
      el.textContent = money(value);
      return;
    }
    el.dataset.trend = value > shown.current ? 'up' : 'down';
    let last = performance.now();
    const step = (now: number) => {
      const dt = Math.min(100, Math.max(0, now - last));
      last = now;
      const diff = target.current - shown.current;
      if (Math.abs(diff) < 1) {
        shown.current = target.current;
        el.textContent = money(shown.current);
        delete el.dataset.trend;
        return;
      }
      let move = diff * (1 - Math.exp(-dt / 140));
      if (Math.abs(move) < 1) move = Math.sign(diff) * Math.min(1, Math.abs(diff));
      shown.current += move;
      el.textContent = money(shown.current);
      raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
  }, [value]);
  useEffect(() => () => cancelAnimationFrame(raf.current), []);
  return (
    <span ref={ref} className="fl-credits-value" data-value={Math.floor(value)}>
      {money(shown.current)}
    </span>
  );
}

/**
 * Credits and power in one compact row (fireline-heroes-design.md, U1.2): 48 pixels, the power's
 * used and made figures in its tooltip and a small line under the lamps. `stack` sets them one above
 * the other (a phone on its side, where they sit beside the radar). Everything reads the live state
 * handed in on each HUD refresh.
 */
export function CashGauges({ state, stack = false }: { state: GameState; stack?: boolean }) {
  const p = state.players[0];
  const pw = powerOf(state, 0);
  const max = Math.max(pw.made, pw.used, 100);

  // The power meter: twelve lamps across the scale. Amber is drawn, green is spare, red is the
  // shortfall when more is drawn than made.
  const LAMPS = 12;
  // Round 8: a structure pointed at in the build window previews its power on the meter.
  const pointed = useStore(preview);
  const delta = pointed && pointed in BUILDINGS ? buildingSpecFor(factionOf(state, 0), pointed as BuildingKind).power : 0;
  const after = { made: pw.made + Math.max(0, delta), used: pw.used + Math.max(0, -delta) };
  const scale = delta ? Math.max(max, after.made, after.used) : max;
  const lampOf = (i: number, v: { made: number; used: number }): 'used' | 'spare' | 'short' | 'off' => {
    const at = ((i + 0.5) / LAMPS) * scale;
    if (at < Math.min(v.used, v.made)) return 'used';
    if (at < v.made) return 'spare';
    if (at < v.used) return 'short';
    return 'off';
  };
  const lamp = (i: number) => lampOf(i, delta ? after : pw);
  const changed = (i: number) => !!delta && lampOf(i, after) !== lampOf(i, pw);

  return (
    <div className="fl-d-cash" data-stack={stack ? '1' : '0'}>
      <div className="fl-d-gauge fl-d-credits" id="fl-credits" data-testid="credits" title="Credits. Haulers bring ore to a refinery to earn more.">
        <span className="fl-d-gauge-label">Credits</span>
        <Credits value={p.credits} />
      </div>
      <div
        id="fl-power"
        className="fl-d-gauge fl-d-power"
        data-low={pw.low ? '1' : '0'}
        title={`Power: ${delta ? after.made : pw.made} made, ${delta ? after.used : pw.used} used${pw.low ? '. Short: production halves.' : ''}`}
      >
        <span className="fl-d-gauge-label">
          Power
          <span className="fl-d-gauge-state">{pw.low ? 'Low' : 'OK'}</span>
        </span>
        <span className="fl-d-meter" aria-hidden="true">
          {Array.from({ length: LAMPS }, (_, i) => (
            <span key={i} data-s={lamp(i)} data-preview={changed(i) ? '1' : '0'} />
          ))}
        </span>
        <span className="fl-d-gauge-sub" data-preview={delta ? '1' : '0'} data-testid="power-sub">
          {delta ? after.used : pw.used}/{delta ? after.made : pw.made}
        </span>
      </div>
    </div>
  );
}

/** The Build button, naming the build window's list (and the structure group with Structures). */
export function BuildOpenButton({
  tab,
  group,
  buildOpen,
  onToggleBuild,
  touch = false,
}: {
  tab: Tab;
  group?: Group;
  /** The build window is open on the left (the Tech tree button's window, on the right, does not count). */
  buildOpen: boolean;
  onToggleBuild: () => void;
  touch?: boolean;
}) {
  return (
    <button
      type="button"
      id="fl-build-open"
      data-testid="build-open"
      className="fl-build-open"
      aria-expanded={buildOpen}
      aria-controls="fl-build-window"
      aria-keyshortcuts={touch ? undefined : 'Backquote'}
      title={buildOpen ? 'Close the build window' : 'Open the build window: every structure, unit and upgrade, laid out by what each needs'}
      onClick={onToggleBuild}
      data-open={buildOpen ? '1' : '0'}
    >
      <span className="fl-build-open-label">
        <span className="fl-d-build-word">Build</span> <strong>{tabLabel(tab)}</strong>
        {tab === 'building' && group && <span className="fl-d-build-group">: {groupLabel(group)}</span>}
      </span>
      {!touch && <kbd>`</kbd>}
    </button>
  );
}

/** The mode gauges this battle shows, in the order the status strip lists them. */
export type StatusId = 'grand' | 'industry' | 'hold' | 'survival' | 'arsenal' | 'intel';
export function statusOf(state: GameState): StatusId[] {
  const out: StatusId[] = [];
  if (grandOn(state)) out.push('grand');
  if (industryOn(state)) out.push('industry');
  if (holdOn(state)) out.push('hold');
  if (state.survival) out.push('survival');
  if (arsenalOf(state)) out.push('arsenal');
  if (intelActive(state, 0) || buggedSides(state, 0).length) out.push('intel');
  return out;
}

/**
 * The status strip (U1.2): one 24 pixel line per mode gauge, at most `rows` of them; the rest, and
 * every gauge in full, are on the deck's Status tab (`onMore`). Grand War's line keeps the ids the
 * guided run points at (`fl-grand-gauge`, `fl-grand-sites`, `fl-grand-open`).
 */
export function StatusStrip({ state, rows, onMore, onOpenGrand }: { state: GameState; rows: number; onMore: () => void; onOpenGrand?: () => void }) {
  const ids = statusOf(state);
  if (!ids.length) return null;
  const shown = ids.slice(0, rows);
  const more = ids.length - shown.length;
  return (
    <div className="fl-d-status" data-testid="status-strip">
      {shown.map((id, i) => (
        <div key={id} className="fl-d-status-line" data-status={id}>
          <StatusLine state={state} id={id} onOpenGrand={onOpenGrand} />
          {i === shown.length - 1 && (
            <button type="button" className="fl-d-status-more" data-testid="status-more" onClick={onMore} title="Every gauge in full, on the Status tab">
              {more > 0 ? `+${more}` : 'More'}
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

function StatusLine({ state, id, onOpenGrand }: { state: GameState; id: StatusId; onOpenGrand?: () => void }) {
  if (id === 'grand') {
    const g = state.setup!.grand!;
    const { total, byTeam } = cityCounts(state);
    const sites = sitesOf(state, 0);
    const crew = sites.reduce((n, b) => n + b.crew, 0);
    const dom = state.grand?.dominion;
    const offers = state.grand?.offers?.length ?? 0;
    return (
      <span className="fl-d-status-body" id="fl-grand-gauge" data-testid="grand-gauge" title={`Grand War. Dominion: hold ${g.dominionShare}% of the cities and towns for ${g.dominionMinutes} minutes.`}>
        <span className="fl-d-status-name">War</span>
        <span>
          Cities <b>{byTeam.get(0) ?? 0}</b>/{total}
        </span>
        {dom && <span data-cut={isAlly(state, 0, dom.team) ? '0' : '1'}>{isAlly(state, 0, dom.team) ? 'dominion' : 'enemy dominion'}</span>}
        {offers > 0 && <span>{offers} {offers === 1 ? 'offer' : 'offers'}</span>}
        {constructionOn(state) && sites.length > 0 && (
          <span id="fl-grand-sites" data-testid="grand-sites" title="Free workers from your cities build each site, up to four a site, oldest site first.">
            {crew ? `${crew} on site` : 'no workers'}
          </span>
        )}
        {onOpenGrand && (
          <button type="button" className="fl-d-status-btn" id="fl-grand-open" data-testid="grand-open" onClick={onOpenGrand} title="Cities, diplomacy, trade" aria-label="War: cities, diplomacy, trade">
            War
          </button>
        )}
      </span>
    );
  }
  if (id === 'industry') {
    const p = state.players[0];
    const cut = cutOff(state, 0).length;
    return (
      <span className="fl-d-status-body" title="Industry: fuel and alloys in store, against what you may hold. In full on the Status tab.">
        <span className="fl-d-status-name">Industry</span>
        <span>
          Fuel <b>{Math.floor(p.fuel ?? 0)}</b>/{fuelStore(state, 0)}
        </span>
        <span>
          Alloys <b>{Math.floor(p.alloys ?? 0)}</b>/{alloyStore(state, 0)}
        </span>
        {cut > 0 && <span data-cut="1">{cut} cut off</span>}
      </span>
    );
  }
  if (id === 'hold') {
    const target = holdTarget(state);
    const enemies = enemiesOf(state, 0);
    const best = enemies.reduce<number>((b, o) => Math.max(b, teamScore(state, o)), 0);
    return (
      <span className="fl-d-status-body" title={`Hold ground: the first side to ${target} points wins.`}>
        <span className="fl-d-status-name">Hold</span>
        <span>
          Us <b>{teamScore(state, 0)}</b>/{target}
        </span>
        <span>
          Enemy <b>{best}</b>/{target}
        </span>
      </span>
    );
  }
  if (id === 'survival') {
    const sv = state.survival!;
    return (
      <span className="fl-d-status-body" title="Survival: waves come until the base falls.">
        <span className="fl-d-status-name">Survival</span>
        <span>
          Wave <b>{sv.wave}</b>, next {survivalTime(Math.max(0, sv.nextAt - state.tick))}
        </span>
      </span>
    );
  }
  if (id === 'arsenal') {
    const a = arsenalOf(state)!;
    const ours = a.owner !== null && isAlly(state, 0, a.owner);
    return (
      <span className="fl-d-status-body" title="The Arsenal on the island. In full on the Status tab.">
        <span className="fl-d-status-name">Arsenal</span>
        <span data-cut={a.owner !== null && !ours ? '1' : '0'}>{a.owner === null ? 'nobody holds it' : ours ? 'ours' : 'the enemy holds it'}</span>
        {a.capture && <span data-cut="1">being taken</span>}
      </span>
    );
  }
  const watched = enemiesOf(state, 0).filter(o => state.buildings.some(b => b.owner === o) && (intelActive(state, 0) || buggedSides(state, 0).includes(o))).length;
  return (
    <span className="fl-d-status-body" title="Intelligence: every enemy's research and production. In full on the Status tab.">
      <span className="fl-d-status-name">Intel</span>
      <span>
        {watched} {watched === 1 ? 'side' : 'sides'} watched
      </span>
    </span>
  );
}

/** The deck's Status tab: every mode gauge in full. */
export function StatusPanel({ state }: { state: GameState }) {
  return (
    <div className="fl-d-status-panel" data-testid="status-panel">
      {/* Industry (2026-11-21): fuel and alloys in store, against what this side may hold. */}
      {industryOn(state) && <IndustryGauge state={state} />}
      {/* Hold victory (2026-11-27): the race to hold the neutral sites. */}
      {holdOn(state) && <HoldGauge state={state} />}
      {state.survival && <SurvivalGauge state={state} />}
      {arsenalOf(state) && <ArsenalGauge state={state} />}
      {/* round7:structures: every enemy's research and production, while an Intelligence Centre of yours works. */}
      <IntelPanel state={state} />
      {/* Grand War (fireline-grand-war-design.md): cities and the dominion race, offers waiting. */}
      {grandOn(state) && <GrandGauge state={state} />}
    </div>
  );
}

/**
 * One small icon per queue with anything in it (the four build queues, and the research under
 * way): the item at its head with its progress bar and the queue's count. A click cancels the last
 * one queued (touch: the ×); a ready structure pulses, and a click on it picks it up to place.
 */
export function ProductionStrip({
  state,
  dispatch,
  placing,
  setPlacing,
  touch,
  onOpenTab,
}: {
  state: GameState;
  dispatch: (a: GameAction) => boolean;
  placing: BuildingKind | null;
  setPlacing: (k: BuildingKind | null) => void;
  touch: boolean;
  onOpenTab: (t: Tab) => void;
}) {
  const p = state.players[0];
  const ready = readyStructure(state, 0);
  const cats = (['building', 'infantry', 'vehicle', 'air', 'naval'] as Category[]).filter(c => (p.queues[c] ?? []).length > 0);
  const research = p.research ?? null;
  if (!cats.length && !research) {
    return (
      <div id="fl-queue-strip" data-testid="queue-strip" className="fl-strip" data-empty="1">
        <span className="fl-strip-empty">Nothing in production.</span>
      </div>
    );
  }
  return (
    <div id="fl-queue-strip" data-testid="queue-strip" className="fl-strip" role="group" aria-label="In production">
      {cats.map(c => {
        const q = p.queues[c];
        const head = q[0];
        const last = q[q.length - 1];
        const isReady = c === 'building' && ready === head.kind;
        const progress = Math.min(1, head.progress / buildTicksFor(state, 0, head.kind));
        const name = nameOf(head.kind);
        const cancelLast = () => {
          dispatch({ type: 'cancel', category: c, kind: last.kind });
          if (placing === last.kind) setPlacing(null);
        };
        const atOnce = Math.min(q.length, lineCount(state, 0, c));
        const label = isReady
          ? `${name} ready: ${touch ? 'tap' : 'click'} to place it`
          : `${tabLabel(c)}: ${name}${q.length > 1 ? `, ${q.length} queued` : ''}${atOnce > 1 ? `, ${atOnce} building at once` : ''}, ${Math.round(progress * 100)}%. ${touch ? 'Tap to open the list; × cancels' : 'Click to cancel'} the last one queued (${nameOf(last.kind)}) for a full refund`;
        return (
          <div key={c} className="fl-strip-cell">
            <button
              type="button"
              className={`fl-strip-item${isReady ? ' ready' : ''}`}
              data-testid={`strip-${c}`}
              data-state={isReady ? (placing === head.kind ? 'placing' : 'ready') : 'building'}
              aria-label={label}
              title={label}
              onClick={() => {
                if (isReady) setPlacing(placing === head.kind ? null : (head.kind as BuildingKind));
                else if (touch) onOpenTab(c);
                else cancelLast();
              }}
              onContextMenu={e => {
                e.preventDefault();
                if (!touch) cancelLast();
              }}
            >
              <img src={iconFor(head.kind)} alt="" width={48} height={32} />
              {!isReady && (
                <span className="fl-strip-bar" aria-hidden="true">
                  <span style={{ width: `${Math.round(progress * 100)}%` }} />
                </span>
              )}
              {q.length > 1 && <span className="fl-strip-count">{q.length}</span>}
              {isReady && <span className="fl-strip-ready">{placing === head.kind ? 'Placing' : 'Ready'}</span>}
            </button>
            {touch && !isReady && (
              <button type="button" className="fl-strip-x" data-testid={`strip-cancel-${c}`} aria-label={`Cancel the last ${nameOf(last.kind)}`} onClick={cancelLast}>
                ×
              </button>
            )}
          </div>
        );
      })}
      {research && (
        <div className="fl-strip-cell">
          <button
            type="button"
            className="fl-strip-item"
            data-testid="strip-research"
            data-state="building"
            aria-label={`Research: ${UPGRADES[research.id].name}, ${Math.round(Math.min(1, research.progress / researchTicksOf(state, research.id)) * 100)}%. ${touch ? 'Tap to open Research; × cancels it' : 'Click to cancel it'} for a full refund`}
            title={`Research: ${UPGRADES[research.id].name}. ${touch ? 'Tap to open Research; × cancels it' : 'Click to cancel it'} for a full refund`}
            onClick={() => (touch ? onOpenTab('research') : dispatch({ type: 'cancelResearch' }))}
            onContextMenu={e => {
              e.preventDefault();
              if (!touch) dispatch({ type: 'cancelResearch' });
            }}
          >
            <img src={iconFor('researchlab')} alt="" width={48} height={32} />
            <span className="fl-strip-bar research" aria-hidden="true">
              <span style={{ width: `${Math.round(Math.min(1, research.progress / researchTicksOf(state, research.id)) * 100)}%` }} />
            </span>
          </button>
          {touch && (
            <button type="button" className="fl-strip-x" data-testid="strip-cancel-research" aria-label="Cancel the research" onClick={() => dispatch({ type: 'cancelResearch' })}>
              ×
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * One build button, as the build window lays it out (fireline-round8-build-window.md): icon, name,
 * cost (or how long until it is affordable), hotkey letter, queue count and progress, the Shift
 * batch, the ready-to-place pulse, cancel by right-click (or the ×), role marks and the counter badge
 * on units, the advisor's ring, the new-unlock glow and the quick bar pin. `variant` is the size:
 * a full card (buildable now), a mini card (Coming next) or a chip (Later). The stat card shows on
 * hover, focus or a long press.
 */
export function BuildButton({
  state,
  tab,
  kind,
  hotkey,
  placing,
  setPlacing,
  dispatch,
  touch,
  tipBind,
  onLongPress,
  variant = 'card',
  advice = false,
}: {
  state: GameState;
  tab: Category;
  kind: BuildingKind | UnitKind;
  hotkey?: string;
  placing: BuildingKind | null;
  setPlacing: (k: BuildingKind | null) => void;
  dispatch: (a: GameAction) => boolean;
  touch: boolean;
  tipBind: Record<string, unknown>;
  onLongPress: (el: HTMLElement | null) => void;
  variant?: 'card' | 'mini' | 'chip';
  advice?: boolean;
}) {
  const p = state.players[0];
  const q = p.queues[tab];
  const inQueue = q.filter(i => i.kind === kind).length;
  // Units: the item of this kind furthest along on any production line (one line per producer).
  const head = tab === 'building' ? q[0] : q.slice(0, lineCount(state, 0, tab)).filter(i => i.kind === kind).sort((a, b) => b.progress - a.progress)[0];
  const isHead = !!head && head.kind === kind;
  const progress = isHead ? head.progress / buildTicksFor(state, 0, kind) : 0;
  // round7:fortification: Point Defence waits for its doctrine as well as its structures. Air Command
  // (round 9) made this the general research gate (researchMissing): its kinds and the older bombers.
  const gate = researchMissing(state, 0, kind);
  const doctrineLocked = !!gate;
  const open = unlocked(state, 0, kind) && !doctrineLocked;
  // Vehicles carry the loadout's modules in their price (development lines only).
  const cost = tab === 'vehicle' ? queueCostFor(state, 0, kind as UnitKind) : costFor(state, 0, kind);
  const isReady = tab === 'building' && readyStructure(state, 0) === kind;
  const blockedByOther = tab === 'building' && q.length > 0 && !isHead;
  const full = tab !== 'building' && q.length >= queueCap(state, 0, tab);
  const goods = goodsFor(state, 0, kind);
  const affordable = p.credits >= cost && hasGoods(p, goods);
  // Unaffordable stays clickable: the click is refused with a toast that says why.
  const disabled = !open || blockedByOther || (!isHead && !isReady && full);
  // A hotkey letter means nothing without a keyboard.
  const key = touch ? undefined : hotkey?.toUpperCase();
  const missing = needsOf(kind, factionOf(state, 0)).filter(r => r !== 'hq' && !hasBuilding(state, 0, r));
  const isUnit = !(kind in BUILDINGS);
  // Round 8: planning numbers, roles, counters, the glow for a new unlock and the pin.
  // "no income" only when nothing is out gathering: a hauler on its first trip will bring some.
  const rate = incomePerSecond(state);
  const gathering = rate === 0 && state.units.some(u => u.owner === 0 && u.kind === 'hauler');
  const wait = open && !affordable && !inQueue && !gathering ? affordWords(cost - p.credits, rate) : null;
  const cityFull = tab === 'building' && !inQueue ? citiesFullProblem(state, 0, kind as BuildingKind) : null;
  const roles = isUnit && variant === 'card' ? rolesOf(state, kind as UnitKind) : [];
  const armor = isUnit && variant === 'card' ? scoutedArmor(scouted(state)) : null;
  const counter = isUnit && variant === 'card' && counters(state, kind as UnitKind, armor);
  const freshAt = useStore(fresh).kinds.get(kind);
  const isFresh = open && freshAt !== undefined && performance.now() - freshAt < FRESH_MS;
  const pinned = useStore(pins).includes(kind);
  const cancel = () => {
    dispatch({ type: 'cancel', category: tab, kind });
    if (placing === kind) setPlacing(null);
  };
  // A long press (touch) shows the stat card and swallows the tap that follows it.
  const press = useRef<{ timer: number; fired: boolean; touch: boolean }>({ timer: 0, fired: false, touch: false });
  const endPress = () => {
    window.clearTimeout(press.current.timer);
    if (press.current.fired) onLongPress(null);
  };
  useEffect(() => () => window.clearTimeout(press.current.timer), []);
  // The power meter's preview: a structure under the pointer or focus.
  const point = (on: boolean) => {
    if (isUnit) return;
    if (on) preview.set(kind);
    else if (preview.get() === kind) preview.set(null);
  };
  useEffect(() => () => {
    if (preview.get() === kind) preview.set(null);
  }, [kind]);
  // High tiers: Battlefield Command and the Reactor Complex wait for finished research too.
  const short = kind in BUILDINGS ? researchShort(state, 0, kind as BuildingKind) : 0;
  const researchWords = short > 0 ? `${short} more upgrade${short === 1 ? '' : 's'} researched` : null;
  const needsWords = missing.length
    ? `Needs ${missing.map(r => BUILDINGS[r].name).join(', ')}${researchWords ? ` and ${researchWords}` : ''}`
    : gate
      ? `Needs ${UPGRADES[gate].name} research`
      : researchWords
        ? `Needs ${researchWords}`
        : null;
  return (
    <div
      className="fl-tree-cell"
      data-node={kind}
      data-tier-item="1"
      data-variant={variant}
      data-fresh={isFresh ? '1' : '0'}
      data-advice={advice ? '1' : '0'}
      onPointerEnter={() => point(true)}
      onPointerLeave={() => point(false)}
      onFocus={() => point(true)}
      onBlur={() => point(false)}
    >
      <div className="fl-build-wrap">
        <button
          id={`fl-build-${kind}`}
          className={`fl-build${isReady ? ' ready' : ''}`}
          data-testid={`build-${kind}`}
          data-state={!open ? 'locked' : isReady ? 'ready' : isHead ? 'building' : 'idle'}
          data-afford={affordable ? '1' : '0'}
          data-counter={counter ? '1' : '0'}
          disabled={disabled}
          aria-label={`${nameOf(kind)}, ${cost} credits${goodsWords(goods)}${key ? `, hotkey ${key}` : ''}${needsWords ? `, ${needsWords.toLowerCase()}` : ''}${wait ? `, affordable ${wait}` : ''}${cityFull ? `, ${cityFull}` : ''}${counter && armor ? `, strong against the ${ARMOR_WORDS[armor]} you have scouted` : ''}${advice ? ', suggested next' : ''}`}
          aria-keyshortcuts={key}
          aria-pressed={placing === kind}
          {...tipBind}
          onPointerDown={e => {
            press.current.fired = false;
            press.current.touch = e.pointerType === 'touch';
            if (e.pointerType !== 'touch') return;
            const el = e.currentTarget;
            window.clearTimeout(press.current.timer);
            press.current.timer = window.setTimeout(() => {
              press.current.fired = true;
              onLongPress(el);
            }, 450);
          }}
          onPointerUp={endPress}
          onPointerCancel={endPress}
          onPointerLeave={endPress}
          onClick={e => {
            if (press.current.fired) {
              press.current.fired = false;
              return;
            }
            pressBuild(state, tab, kind, placing, dispatch, setPlacing, e.shiftKey);
          }}
          onContextMenu={e => {
            e.preventDefault();
            // A finger's long press raises contextmenu too; on touch only the × cancels.
            if (inQueue && !press.current.touch) cancel();
          }}
        >
          {variant !== 'chip' && (
            <span className="fl-build-pic">
              <img src={iconFor(kind)} alt="" width={96} height={64} draggable={false} />
              {isHead && !isReady && (
                <>
                  <span className="fl-build-sweep" aria-hidden="true" style={{ width: `${Math.round((1 - progress) * 100)}%` }} />
                  <span className="fl-build-pct" aria-hidden="true">
                    {Math.floor(progress * 100)}%
                  </span>
                </>
              )}
              {counter && (
                <span className="fl-build-counter" aria-hidden="true" title={armor ? `Strong against the ${ARMOR_WORDS[armor]} you have scouted` : undefined}>
                  Counters scouted
                </span>
              )}
            </span>
          )}
          <span className="fl-build-name">
            {key && <kbd className="fl-key">{key}</kbd>} {nameOf(kind)}
          </span>
          {variant !== 'chip' && (
            <span className="fl-build-cost" data-short={affordable ? '0' : '1'}>
              {cost}
              {goods.alloys > 0 && <span className="fl-build-goods" data-good="alloys" title="Alloys">{` ${goods.alloys}A`}</span>}
              {goods.fuel > 0 && <span className="fl-build-goods" data-good="fuel" title="Fuel">{` ${goods.fuel}F`}</span>}
              {(goods.food ?? 0) > 0 && <span className="fl-build-goods" data-good="food" title="Food">{` ${goods.food} food`}</span>}
              {(goods.parts ?? 0) > 0 && <span className="fl-build-goods" data-good="parts" title="Parts">{` ${goods.parts}P`}</span>}
              {wait && (
                <span className="fl-build-wait" data-testid={`wait-${kind}`}>
                  {' '}
                  {wait}
                </span>
              )}
              {/* Grand War: every city full, so this would be refused (cities.ts citiesFullProblem). */}
              {cityFull && (
                <span className="fl-build-wait" data-testid={`full-${kind}`} title={cityFull}>
                  {' '}
                  cities full
                </span>
              )}
            </span>
          )}
          {roles.length > 0 && (
            <span className="fl-build-roles" aria-hidden="true">
              {roles.map(r => (
                <span key={r} className="fl-build-role" data-role={r}>
                  {ROLE_LABEL[r]}
                </span>
              ))}
            </span>
          )}
          {variant === 'chip' && needsWords && <span className="fl-build-chipneeds">{needsWords}</span>}
          {isHead && !isReady && (
            <span className="fl-build-prog" aria-hidden="true">
              <span style={{ width: `${Math.round(progress * 100)}%` }} />
            </span>
          )}
          {isReady && <span className="fl-build-badge" data-kind="ready">{placing === kind ? 'Placing' : 'Ready'}</span>}
          {inQueue > 1 && (
            <span className="fl-build-badge" data-kind="count">
              ×{inQueue}
            </span>
          )}
        </button>
        {inQueue > 0 && (
          <button
            type="button"
            className="fl-cancel"
            data-testid={`cancel-${kind}`}
            aria-label={`Cancel ${nameOf(kind)}`}
            title="Cancel for a full refund"
            onClick={cancel}
          >
            ×
          </button>
        )}
        {!touch && variant !== 'chip' && (
          <button
            type="button"
            className="fl-pin"
            data-testid={`pin-${kind}`}
            data-on={pinned ? '1' : '0'}
            aria-pressed={pinned}
            aria-label={pinned ? `Unpin ${nameOf(kind)} from the quick bar` : `Pin ${nameOf(kind)} to the quick bar`}
            title={pinned ? 'Unpin from the quick bar' : 'Pin to the quick bar (F1 to F7)'}
            onClick={() => togglePin(kind)}
          >
            <span className="fl-pin-mark" aria-hidden="true" />
          </button>
        )}
      </div>
      {variant === 'card' && needsWords && (
        <span className="fl-tree-needs" data-testid={`needs-${kind}`}>
          {needsWords}
        </span>
      )}
      {variant === 'mini' && (doctrineLocked || short > 0) && !missing.length && (
        <span className="fl-tree-needs" data-testid={`needs-${kind}`}>
          {needsWords}
        </span>
      )}
    </div>
  );
}

/**
 * Research, on the build window's Research tab once a Research Lab stands: every upgrade with its
 * cost, time and effect; the one under way with its progress and a cancel; those done ticked off.
 * Starting one pays for it in full; cancelling refunds it in full.
 */
export function ResearchBlock({ state, dispatch, lowPower }: { state: GameState; dispatch: (a: GameAction) => boolean; lowPower: boolean }) {
  const p = state.players[0];
  const busy = p.research ?? null;
  const lines = researchModeOf(state) === 'lines';
  return (
    <section className="fl-research" data-testid="research" data-mode={lines ? 'lines' : 'classic'} aria-label="Research">
      <h3 className="fl-research-head">
        Research
        {busy && lowPower && <span className="fl-research-slow">half speed: power low</span>}
      </h3>
      {lines && erasOn(state) && <EraPanel state={state} dispatch={dispatch} />}
      {lines
        ? /* round7:fortification */ linesFor(state).map(line => <LineRow key={line} state={state} line={line} dispatch={dispatch} />)
        : UPGRADE_ORDER.map(id => {
        const spec = UPGRADES[id];
        const done = hasUpgrade(state, 0, id);
        const running = busy?.id === id;
        const problem = researchProblem(state, 0, id);
        const state0 = done ? 'done' : running ? 'running' : problem ? 'blocked' : 'ready';
        return (
          <div key={id} className="fl-research-row" data-testid={`research-${id}`} data-state={state0}>
            <div className="fl-research-top">
              <strong>{spec.name}</strong>
              {done ? (
                <span className="fl-research-done">Done</span>
              ) : running ? (
                <button type="button" className="fl-research-btn" data-kind="cancel" onClick={() => dispatch({ type: 'cancelResearch' })}>
                  Cancel
                </button>
              ) : (
                <button
                  type="button"
                  className="fl-research-btn"
                  disabled={!!problem && problem !== 'Not enough credits'}
                  title={problem ?? `Research for ${researchCostOf(state, id, 0)} credits`}
                  onClick={() => dispatch({ type: 'research', upgrade: id })}
                >
                  {researchCostOf(state, id, 0)}
                </button>
              )}
            </div>
            <span className="fl-research-blurb">
              {spec.blurb} {!done && <span className="fl-research-time">{secs(researchTicksOf(state, id))}</span>}
              {!done && !running && problem && problem !== 'Not enough credits' && problem !== 'Already researching' && (
                <span className="fl-research-why"> {problemText(problem)}</span>
              )}
            </span>
            {running && (
              <div className="fl-research-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round((busy!.progress / researchTicksOf(state, id)) * 100)}>
                <span style={{ width: `${Math.round((busy!.progress / researchTicksOf(state, id)) * 100)}%` }} />
              </div>
            )}
          </div>
        );
      })}
    </section>
  );
}

type NodeState = 'done' | 'running' | 'ready' | 'blocked' | 'closed' | 'choose';
const MARK_NAME = ['', 'Mk I', 'Mk II', 'Mk III'] as const;

/** Where one node of a development line stands for the player. */
function nodeState(state: GameState, id: UpgradeId): NodeState {
  const p = state.players[0];
  if (hasUpgrade(state, 0, id)) return 'done';
  if (p.research?.id === id) return 'running';
  const { line, mark } = /* round7:fortification */ upgradeLineOf(id)!;
  if (mark === 3) {
    const chosen = doctrineOf(state, 0, line);
    if (!chosen) return hasUpgrade(state, 0, BATTLE_LINES[line].marks[1]) ? 'choose' : 'blocked';
    if (chosen !== id) return 'closed';
  }
  return researchProblem(state, 0, id) ? 'blocked' : 'ready';
}

/** What the caption line says about one node: its effect, price and time, and what stands in the way. */
function nodeCaption(state: GameState, id: UpgradeId): string {
  const spec = UPGRADES[id];
  const { line, mark } = /* round7:fortification */ upgradeLineOf(id)!;
  const head = `${spec.name}, ${MARK_NAME[mark]}: ${spec.blurb}`;
  const st = nodeState(state, id);
  if (st === 'done') return `${head} Done.`;
  if (st === 'closed') return `Closed: you adopted ${UPGRADES[doctrineOf(state, 0, line)!].name}.`;
  const price = `${researchCostOf(state, id, 0)} credits, ${secs(researchTicksOf(state, id))}.`;
  if (st === 'running') return `${head} Researching.`;
  if (st === 'choose') return `${head} Adopt this doctrine to research it for ${price} The other one closes for the rest of the battle.`;
  const problem = researchProblem(state, 0, id);
  const why = problem && problem !== 'Already researching' ? ` ${problemText(problem)}` : '';
  return `${head} ${price}${why}`;
}

/** The node the caption describes when nothing is pointed at: the one under way, or the next step. */
function defaultNode(state: GameState, line: /* round7:fortification */ BattleLineId): UpgradeId | null {
  const l = BATTLE_LINES[line];
  const ids = [...l.marks, ...l.fork];
  const running = ids.find(id => state.players[0].research?.id === id);
  if (running) return running;
  return ids.find(id => {
    const st = nodeState(state, id);
    return st !== 'done' && st !== 'closed';
  }) ?? null;
}

/**
 * One development line: Mk I, Mk II, then the doctrine fork. The caption under the nodes describes
 * whichever node is pointed at or focused, and otherwise the next step.
 */
export function LineRow({ state, line, dispatch }: { state: GameState; line: /* round7:fortification */ BattleLineId; dispatch: (a: GameAction) => boolean }) {
  const [hover, setHover] = useState<UpgradeId | null>(null);
  const l = BATTLE_LINES[line];
  const chosen = doctrineOf(state, 0, line);
  const shown = hover ?? defaultNode(state, line);
  const node = (id: UpgradeId) => (
    <LineNode key={id} state={state} id={id} chosen={chosen === id} dispatch={dispatch} onPoint={setHover} />
  );
  const choosing = !chosen && hasUpgrade(state, 0, l.marks[1]);
  return (
    <div className="fl-line-row" data-testid={`line-${line}`} onMouseLeave={() => setHover(null)}>
      <span className="fl-line-label">{l.name}</span>
      <div className="fl-line-nodes">
        {node(l.marks[0])}
        <span className="fl-line-link" aria-hidden="true" />
        {node(l.marks[1])}
        <span className="fl-line-link" aria-hidden="true" />
        <div className="fl-line-fork" role="group" aria-label={`${l.name} doctrine`}>
          {node(l.fork[0])}
          {node(l.fork[1])}
        </div>
      </div>
      <span className="fl-line-caption" aria-live="polite">
        {shown ? nodeCaption(state, shown) : 'Line complete.'}
        {!hover && choosing && ' Adopt one of the two doctrines.'}
      </span>
    </div>
  );
}

function LineNode({
  state,
  id,
  chosen,
  dispatch,
  onPoint,
}: {
  state: GameState;
  id: UpgradeId;
  chosen: boolean;
  dispatch: (a: GameAction) => boolean;
  onPoint: (id: UpgradeId | null) => void;
}) {
  const spec = UPGRADES[id];
  const { line, mark } = /* round7:fortification */ upgradeLineOf(id)!;
  const st = nodeState(state, id);
  const busy = state.players[0].research;
  const problem = st === 'ready' || st === 'blocked' ? researchProblem(state, 0, id) : null;
  const doctrineWhy = st === 'choose' ? doctrineProblem(state, 0, line, id) : null;
  // Nodes without a button still take focus, so the caption can be read from the keyboard.
  const focusable = st === 'done' || st === 'closed';
  return (
    <div
      className="fl-line-node"
      data-testid={`research-${id}`}
      data-state={st}
      data-doctrine={chosen ? '1' : undefined}
      tabIndex={focusable ? 0 : undefined}
      aria-label={focusable ? `${spec.name}, ${MARK_NAME[mark]}, ${st === 'done' ? 'done' : 'closed'}` : undefined}
      onMouseEnter={() => onPoint(id)}
      onFocus={() => onPoint(id)}
      onBlur={() => onPoint(null)}
    >
      <span className="fl-line-mark">{MARK_NAME[mark]}</span>
      <span className="fl-line-name">{spec.name}</span>
      {st === 'done' ? (
        <span className="fl-research-done">Done</span>
      ) : st === 'running' ? (
        <>
          <div className="fl-research-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round((busy!.progress / researchTicksOf(state, id)) * 100)}>
            <span style={{ width: `${Math.round((busy!.progress / researchTicksOf(state, id)) * 100)}%` }} />
          </div>
          <button type="button" className="fl-research-btn" data-kind="cancel" onClick={() => dispatch({ type: 'cancelResearch' })}>
            Cancel
          </button>
        </>
      ) : st === 'choose' ? (
        <button
          type="button"
          className="fl-research-btn fl-line-adopt"
          data-testid={`doctrine-${line}-${id}`}
          disabled={!!doctrineWhy}
          title="Adopt this doctrine. The other one closes for the rest of the battle."
          onClick={() => dispatch({ type: 'doctrine', line, branch: id })}
        >
          Adopt
        </button>
      ) : st === 'closed' ? null : (
        <button
          type="button"
          className="fl-research-btn"
          disabled={!!problem && problem !== 'Not enough credits'}
          title={problem ? problemText(problem) : `Research for ${researchCostOf(state, id, 0)} credits`}
          aria-label={`Research ${spec.name} for ${researchCostOf(state, id, 0)} credits`}
          onClick={() => dispatch({ type: 'research', upgrade: id })}
        >
          {researchCostOf(state, id, 0)}
        </button>
      )}
    </div>
  );
}

/**
 * Loadouts, on the Vehicles tab of a development-lines battle once a module is unlocked: per vehicle
 * kind, the modules every new one is built with. A chip toggles a module; the price shows after.
 */
export function LoadoutPanel({ state, dispatch }: { state: GameState; dispatch: (a: GameAction) => boolean }) {
  if (researchModeOf(state) !== 'lines') return null;
  const ups = state.players[0].upgrades ?? [];
  if (!MODULE_ORDER.some(m => ups.includes(MODULES[m].unlock))) return null;
  const kinds = (menuFor('vehicle', state) as UnitKind[]).filter(k => MODULE_SLOTS[k] && !UNITS[k].hero);
  return (
    <section className="fl-loadout" data-testid="loadout" aria-label="Loadouts">
      <h3 className="fl-research-head">Loadouts</h3>
      <p className="fl-loadout-note">New vehicles are built with these. Units already built keep theirs.</p>
      {kinds.map(kind => {
        const slots = MODULE_SLOTS[kind]!;
        const current = loadoutOf(state, 0, kind);
        const extra = loadoutCost(current);
        // Armour Command (round 11): Side skirts only in a battle with it.
        const fits = MODULE_ORDER.filter(m => MODULES[m].fits.includes(kind) && (m !== 'skirts' || armourCommandOn(state)));
        const toggle = (m: ModuleId) => {
          const next = current.includes(m) ? current.filter(x => x !== m) : inModuleOrder([...current, m]);
          dispatch({ type: 'loadout', kind, modules: next });
        };
        return (
          <div key={kind} className="fl-loadout-row" data-testid={`loadout-${kind}`}>
            <span className="fl-loadout-kind">
              {unitSpecFor(factionOf(state, 0), kind).name}
              <span className="fl-loadout-slots">
                {current.length}/{slots}
              </span>
            </span>
            <div className="fl-loadout-chips" role="group" aria-label={`${unitSpecFor(factionOf(state, 0), kind).name} modules`}>
              {fits.map(m => {
                const spec = MODULES[m];
                const on = current.includes(m);
                const researched = ups.includes(spec.unlock);
                const full = !on && current.length >= slots;
                const title = !researched
                  ? `Unlocked by ${UPGRADES[spec.unlock].name}.`
                  : full
                    ? `${spec.name}: ${spec.blurb} ${slots === 1 ? 'The slot is' : 'Both slots are'} full: take a module off first.`
                    : `${spec.name}, +${spec.cost}: ${spec.blurb}`;
                return (
                  <button
                    key={m}
                    type="button"
                    className="fl-loadout-chip"
                    data-testid={`module-${kind}-${m}`}
                    aria-pressed={on}
                    disabled={!researched || full}
                    title={title}
                    onClick={() => toggle(m)}
                  >
                    {spec.name}
                  </button>
                );
              })}
              {extra > 0 && <span className="fl-loadout-cost">+{extra}</span>}
            </div>
          </div>
        );
      })}
    </section>
  );
}

/** A research refusal in the player's words: requirements named as structures. */
function problemText(problem: string): string {
  if (problem === 'Needs Mk I') return 'Research Mk I first.';
  if (problem === 'Needs Mk II') return 'Research Mk II first.';
  if (problem === 'Choose a doctrine first') return 'Adopt a doctrine first.';
  if (!problem.startsWith('Needs: ')) return `${problem}.`;
  const kind = problem.slice(7) as BuildingKind;
  return `Needs a ${BUILDINGS[kind]?.name ?? kind}.`;
}

/** The live part of a build button's card: what stands in the way right now, and the keys. */
export function BuildTipFooter({
  state,
  tab,
  kind,
  hotkey,
  lowPower,
  advice,
}: {
  state: GameState;
  tab: Category;
  kind: BuildingKind | UnitKind;
  hotkey?: string;
  lowPower: boolean;
  /** Round 8: the advisor's reason, when this is the item it suggests. */
  advice?: string;
}) {
  const p = state.players[0];
  const missing = needsOf(kind, factionOf(state, 0)).filter(r => !hasBuilding(state, 0, r));
  const price = tab === 'vehicle' ? queueCostFor(state, 0, kind as UnitKind) : costFor(state, 0, kind);
  const modules = price - costFor(state, 0, kind);
  const short = price - p.credits;
  const notes: string[] = [];
  if (state.allowed && !state.allowed.includes(kind)) notes.push('Not available in this mission.');
  else if (missing.length) notes.push(`Locked: build a ${missing.map(r => BUILDINGS[r].name).join(' and a ')} first.`);
  else if (short > 0 && !p.queues[tab].some(q => q.kind === kind)) notes.push(`Need ${money(short)} more credits.`);
  const goods = goodsFor(state, 0, kind);
  if (!missing.length && !p.queues[tab].some(q => q.kind === kind)) {
    if (goods.alloys > (p.alloys ?? 0)) notes.push(`Need ${goods.alloys - (p.alloys ?? 0)} more alloys: a Foundry smelts them.`);
    if (goods.fuel > (p.fuel ?? 0)) notes.push(`Need ${goods.fuel - (p.fuel ?? 0)} more fuel: a Fuel Well pumps it.`);
    if ((goods.food ?? 0) > (p.food ?? 0)) notes.push(`Need ${(goods.food ?? 0) - (p.food ?? 0)} more food: a Farm grows it.`);
    if ((goods.parts ?? 0) > (p.parts ?? 0)) {
      // Production chains: what to build, when the chain is what is missing (chains.ts partsAdvice).
      const advice = partsAdvice(state, 0)?.replace(/^Out of parts: [^.]*\. /, '');
      notes.push(`Need ${(goods.parts ?? 0) - (p.parts ?? 0)} more parts. ${advice ?? 'An Assembly Plant makes them from alloys and rubber.'}`);
    }
  }
  if (lowPower) notes.push('Power is low: everything builds at half speed.');
  // Round 8: what buying it leaves, credits and (for a structure) power.
  let after: string | null = null;
  if (!missing.length && short <= 0) {
    after = `After buying: ${money(p.credits - price)} credits`;
    if (kind in BUILDINGS) {
      const pw = powerOf(state, 0);
      const d = buildingSpecFor(factionOf(state, 0), kind as BuildingKind).power;
      if (d !== 0) {
        const made = pw.made + Math.max(0, d);
        const used = pw.used + Math.max(0, -d);
        after += `, power ${used} used of ${made} made${used > made ? ' (short)' : ''}`;
      }
    }
    after += '.';
  }
  const k = hotkey?.toUpperCase();
  const how =
    tab === 'building'
      ? `${k ? `${k} or click` : 'Click'} to build, again to place it when ready. Right-click cancels.`
      : `${k ? `${k} or click` : 'Click'} to train one; with Shift, ${BATCH}. Right-click cancels one.`;
  return (
    <div className="fl-tip-foot">
      {advice && (
        <span className="fl-tip-advice" data-testid="tip-advice">
          Advisor: {advice}
        </span>
      )}
      {modules > 0 && <span>Includes {modules} for modules.</span>}
      {after && <span data-testid="tip-after">{after}</span>}
      {notes.map(n => (
        <span key={n} className="fl-tip-warn">
          {n}
        </span>
      ))}
      <span>{how}</span>
    </div>
  );
}

/**
 * The deck's Selection tab with nothing selected (U1.5). The key bindings that once sat here, open
 * for the first minutes of a battle, are in the Controls dialog (the ? key) and nowhere else.
 */
function NothingSelected() {
  return <p className="fl-d-legend-prompt">Nothing selected: click a unit or drag a box. Press ? for keys.</p>;
}

// round6:D. Formations and squads: the formation row and the touch group chips (fireline-round6-design.md).
import { FormationControls } from './Formations';

/** The Commando's satchels and charges, and his Detonate button (commandos.ts, C1). */
function CommandoNote({ state, u, dispatch }: { state: GameState; u: Unit; dispatch: (a: GameAction) => boolean }) {
  const n = satchelsOf(u);
  const set = liveCharges(state, u);
  const why = abilityProblem(state, 0, u.id);
  const act = u.hero!.active;
  const plant = act?.kind === 'plant' ? act.progress : null;
  // heroes:C4. Getting into a vehicle.
  const hijack =
    act?.kind === 'hijack'
      ? `Getting into the vehicle: ${Math.floor((act.progress / act.need) * 100)}%. `
      : // heroes:C6. Snatching, then carrying his captive home.
        act?.kind === 'snatch'
        ? `Overpowering him: ${Math.floor((act.progress / SNATCH_TICKS) * 100)}%. `
        : act?.kind === 'carry'
          ? 'Carrying his prisoner to our Command Yard: a wound and he drops him. '
          : '';
  const refill = n < satchelsMax(u) && u.hero!.abilityCd > 0 ? ` Next in ${Math.ceil(u.hero!.abilityCd / TICKS_PER_SECOND)}s.` : '';
  return (
    <span style={{ fontSize: '0.72rem', color: UI.textSoft, display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }} data-testid="commando-note">
      <span>
        {n} of {satchelsMax(u)} satchels.{refill} {plant !== null ? `Planting: ${Math.round(plant * 100)}%. ` : ''}
        {hijack}
        {trapsOf(state, u).length ? `${trapsOf(state, u).length} tripwire${trapsOf(state, u).length === 1 ? '' : 's'} laid. ` : 'Ctrl + right-click to lay a tripwire. '}
        {set.length ? `${set.length} charge${set.length === 1 ? '' : 's'} set; they die if he goes more than ${DETONATE_RANGE} tiles away.` : 'Right-click an enemy structure to plant a charge.'}
      </span>
      <Button size="small" data-testid="commando-detonate" disabled={why !== null} disabledReason={why ?? undefined} onClick={() => dispatch({ type: 'ability', id: u.id })}>
        Detonate <kbd>F</kbd>
      </Button>
      {/* heroes:C3. Paint: the key G, then a click on the point. */}
      <span data-testid="commando-paint">
        {u.hero!.paint
          ? `Painting: shells in ${Math.max(0, Math.ceil((PAINT_TICKS - (state.tick - u.hero!.paint[2])) / TICKS_PER_SECOND))}s. Hold still.`
          : u.hero!.paintCd
            ? `Paint ready in ${Math.ceil(u.hero!.paintCd / TICKS_PER_SECOND)}s.`
            : `Paint ready: press G, then click a point within ${PAINT_RANGE} tiles.`}
      </span>
    </span>
  );
}

/** The Ace's kill marks and colours, in a line (ace.ts); `mine` for our own Ace, else an enemy Ace we know. */
function aceLine(state: GameState, u: Unit, mine: boolean): string {
  const h = u.hero!;
  // A4: Major Kessel by name; the duel and the grudge.
  const name = h.nemesis === 'kessel' ? 'Major Kessel of the Combine. ' : '';
  const rival = duelRival(state, u);
  const grudge = h.grudge !== undefined && state.units.some(v => v.id === h.grudge && v.hp > 0) ? ' Holds a grudge against the Ace who knocked her out.' : '';
  const duel = rival ? ` Duelling the enemy Ace: each does ${Math.round((ACE_DUEL_MUL - 1) * 100)}% more to the other.` : '';
  // A5: her last stand.
  const stand = standing(state, u) ? ` Last stand: ${Math.round((ACE_STAND_MUL - 1) * 100)}% harder hitting for ${Math.ceil((h.stand! - state.tick) / 10)}s, each kill patching her up.` : '';
  // A6: at the wheel of one of her side's tanks.
  const wheel = h.wheel && mine ? ` At the wheel of a ${UNITS[h.wheel].name}: her prototype comes back only at home${h.remount ? ` (remounting: ${Math.round((h.remount / ACE_REMOUNT_TICKS) * 100)}%)` : ''}.` : '';
  return name + aceLineBody(state, u, mine) + wheel + duel + grudge + stand;
}

function aceLineBody(state: GameState, u: Unit, mine: boolean): string {
  const h = u.hero!;
  const n = h.marks ?? 0;
  const marks = `${n} kill mark${n === 1 ? '' : 's'}`;
  // A2: on foot, walking home (ace.ts).
  if (h.afoot) {
    if (!mine) return `${marks}. On foot: infantry beside her for ${ACE_CAPTURE_TICKS / 10} seconds take her prisoner.`;
    const cost = remountCost(state);
    const caught = h.caught ? ` Enemy infantry are on her: taken in ${Math.ceil((ACE_CAPTURE_TICKS - h.caught) / 10)}s unless she gets away.` : '';
    const home = h.remount ? ` Remounting: ${Math.round((h.remount / ACE_REMOUNT_TICKS) * 100)}%.` : ` Walk her within ${ACE_REMOUNT_RANGE} tiles of a War Factory or Command Yard to remount (${ACE_REMOUNT_TICKS / 10}s${cost ? `, ${cost} credits` : ''}).`;
    return `${marks}. Bailed out and on foot: the enemy sees her only within ${ACE_AFOOT_SPOT} tiles.${home}${caught}`;
  }
  // A3: her platoon.
  const n2 = platoonOf(state, u).length;
  const platoon = n2 ? ` Leads a platoon of ${n2}.` : '';
  if (!mine) return (h.painted ? `${marks}, painted on${n >= ACE_DREAD_MARKS ? ': our troops near her waver' : ''}.` : `${marks}. Plain colours, but we know her.`) + platoon;
  const repaint = h.repaint !== undefined ? ` Repainting: ${Math.round((h.repaint / ACE_REPAINT_TICKS) * 100)}%, standing still.` : '';
  if (h.painted) return `${marks}, painted on.${n >= ACE_DREAD_MARKS ? ` Enemy troops within ${ACE_DREAD_RADIUS} tiles who see her waver.` : ` At ${ACE_DREAD_MARKS} the enemy near her wavers.`} The enemy knows her and goes for her.${platoon}${repaint}`;
  const shown = aceShown(state, u) ? ' Given away: the enemy knows her for now.' : ' The enemy takes her for an ordinary Tank.';
  return `${marks}. Plain colours.${shown}${platoon}${repaint}`;
}
/**
 * Which part of the selection to show: all of it, or (the deck's tightest fit, U1.4) the units
 * themselves, their orders, or the notes about them.
 */
export type SelectionPart = 'all' | 'units' | 'orders' | 'info';

export function SelectionPanel({
  state,
  selected,
  dispatch,
  touch = false,
  onSelect,
  part = 'all',
}: {
  state: GameState;
  selected: Set<number>;
  dispatch: (a: GameAction) => boolean;
  touch?: boolean;
  /** Replaces the selection with these ids (the chips use it to take a kind out). */
  onSelect?: (ids: number[]) => void;
  part?: SelectionPart;
}) {
  const show = (p: SelectionPart) => part === 'all' || part === p;
  // The Ace in plain colours (ace.ts): an enemy Ace we do not know reads as an ordinary Tank here too.
  const units = state.units.filter(u => selected.has(u.id)).map(u => (u.kind === 'ace' && u.owner !== 0 ? asSeen(state, u, 0) : u));
  const building = state.buildings.find(b => selected.has(b.id));
  const { tip, bind } = useTip<BuildingKind | UnitKind>();
  // Sell and Disband ask inside the page: window.confirm would throw the player out of fullscreen.
  const confirm = useConfirm();
  const tipOwner = ((units[0] ?? building)?.owner ?? 0) as Owner;
  const tipCard = tip && <StatTip kind={tip.key} anchor={tip.el} faction={factionOf(state, tipOwner)} state={state} owner={tipOwner} research={researchModeOf(state)} />;
  if (!units.length && !building) {
    if (touch) {
      return (
        <p style={{ margin: 0, fontSize: '0.74rem', color: UI.textFaint, lineHeight: 1.45 }}>
          Tap a unit to select it, or use Army or Box on the map. With units selected, tap the ground to move and an enemy to attack.
        </p>
      );
    }
    return <NothingSelected />;
  }
  if (building) {
    // round7:structures: an enemy Decoy shows as what it passes for (apparentSpecOf; the spec itself otherwise).
    const spec = building.owner === 0 ? buildingSpecOf(state, building) : apparentSpecOf(state, building, 0);
    const mine = building.owner === 0;
    // round7:fortification: full health is Reinforced concrete's where the side has it.
    const fullHp = structureMaxHp(state, building);
    const refund = Math.floor((spec.cost * 0.5 * (building.hp / fullHp)) / 10) * 10;
    return (
      <div className="fl-sel" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {part === 'all' && <Portrait kind={building.kind} enemy={!mine} repairing={building.repairing} />}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
          <strong tabIndex={0} className="fl-has-tip" style={{ fontSize: '0.85rem', color: mine ? UI.text : UI.enemy }} {...bind(mine ? building.kind : apparentKind(state, building, 0))}>
            {mine ? '' : 'Enemy '}
            {spec.name}
          </strong>
          <span style={{ fontFamily: FONT.mono, fontSize: '0.72rem', color: UI.textSoft }}>
            {/* round7:structures + fortification: an enemy Decoy shows its disguise's health; full health is concrete's and the level's. */}
            {Math.ceil(mine ? building.hp : apparentHp(state, building, 0))}/{mine || building.kind !== 'decoy' ? fullHp : spec.hp}
          </span>
        </div>
        <Bar frac={(mine ? building.hp : apparentHp(state, building, 0)) / (mine || building.kind !== 'decoy' ? fullHp : spec.hp)} />
        {tipCard}
        {mine && (
          <>
            {show('info') && (
            <>
            <p className="fl-sel-blurb" style={{ margin: 0, fontSize: '0.72rem', color: UI.textSoft, lineHeight: 1.4 }}>
              {spec.blurb}
              {(building.kind === 'barracks' || building.kind === 'factory') && (touch ? ' Tap the map to set where new units gather.' : ' Right-click the map to set where new units gather.')}
            </p>
            {/* A Commando's charge spotted on it (commandos.ts, C1): how to defuse it. */}
            {chargesSeenBy(state, 0).some(c => c.b === building.id && c.side !== 0) && (
              <p style={{ margin: 0, fontSize: '0.72rem', color: UI.bad, lineHeight: 1.4 }} data-testid="charge-spotted">
                An enemy charge is on it. {touch ? 'Tap it' : 'Right-click it'} with infantry selected: they defuse it in {Math.round(DEFUSE_TICKS / TICKS_PER_SECOND)} seconds, an Engineer at once.
              </p>
            )}
            {supplyOn(state) && isProducer(building.kind) && <SupplyNote state={state} building={building} />}
            {territoryOn(state) && CREW[building.kind] !== undefined && <CrewNote state={state} building={building} />}
            {/* round7:structures: its level and the next, a Bunker's garrison, a Cache being taken, a Decoy's look. */}
            <StructureNotes state={state} building={building} dispatch={dispatch} touch={touch} />
            {territoryOn(state) && (CREW[building.kind] !== undefined || techNeed(state, building.kind) > 0) && <CrewNote state={state} building={building} />}
            {productionOn(state) && building.kind === 'trainingcentre' && <ProjectsPanel state={state} dispatch={dispatch} />}
            </>
            )}
            {show('orders') && (
            <>
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                className="fl-d-sbtn"
                aria-pressed={building.repairing}
                disabled={building.hp >= fullHp && !building.repairing}
                onClick={() => dispatch({ type: 'repair', id: building.id })}
                title="Repair (G), paid for as the work is done"
              >
                {building.repairing ? 'Repairing…' : 'Repair'}
              </button>
              <button
                className="fl-d-sbtn"
                data-tone="bad"
                onClick={() => {
                  confirm({ text: `Sell the ${spec.name} for ${refund} credits?`, yes: 'Sell', onYes: () => dispatch({ type: 'sell', id: building.id }) });
                }}
              >
                Sell ({refund})
              </button>
            </div>
            <ActionButtons state={state} sel={{ units: [], building }} dispatch={dispatch} touch={touch} />
            </>
            )}
          </>
        )}
        {/* Prisoners (prisoners.ts): an enemy structure holding one of ours, or one of theirs. */}
        {!mine && <PrisonNote state={state} building={building} />}
        {/* heroes:E3. The Engineer's rig on it, ours or theirs once seen (EngineerNotes.tsx). */}
        <EngineerNotes state={state} building={building} dispatch={dispatch} touch={touch} />
      </div>
    );
  }
  const counts = new Map<UnitKind, number>();
  for (const u of units) counts.set(u.kind, (counts.get(u.kind) ?? 0) + 1);
  const hp = units.reduce((a, u) => a + u.hp, 0);
  const max = units.reduce((a, u) => a + maxHpOf(u), 0);
  const mine = units[0].owner === 0;
  const one = units.length === 1 ? units[0] : null;
  return (
    <div className="fl-sel" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      {show('units') && (
      <>
      {one && part === 'all' && <Portrait kind={one.kind} enemy={!mine} rank={one.hero ? 'hero' : one.vet > 0 ? one.vet : 0} />}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
        {[...counts].map(([kind, n]) =>
          mine && onSelect && counts.size > 1 ? (
            // Several kinds selected: a chip takes its kind out of the selection (Ctrl or Cmd: keeps only that kind),
            // so the order that follows goes to the forces you want and the rest stay where they are.
            <button
              key={kind}
              type="button"
              {...bind(kind)}
              className="fl-has-tip fl-d-chip fl-d-chip-btn"
              data-enemy="0"
              data-kind={kind}
              aria-label={`Take the ${UNITS[kind].name} out of the selection`}
              onClick={e =>
                onSelect(units.filter(u => (e.ctrlKey || e.metaKey ? u.kind === kind : u.kind !== kind)).map(u => u.id))
              }
            >
              {n > 1 ? `${n}× ` : ''}
              {UNITS[kind].name}
              <span aria-hidden="true" className="fl-d-chip-x">
                ×
              </span>
            </button>
          ) : (
            <span
              key={kind}
              tabIndex={0}
              {...bind(kind)}
              className="fl-has-tip fl-d-chip"
              data-enemy={mine ? '0' : '1'}
            >
              {n > 1 ? `${n}× ` : ''}
              {mine ? '' : 'Enemy '}
              {UNITS[kind].name}
            </span>
          ),
        )}
      </div>
      <Bar frac={hp / Math.max(1, max)} />
      {mine && onSelect && units.length >= 2 && units.length <= GRID_MAX && <UnitGrid units={units} counts={counts} onSelect={onSelect} touch={touch} paged={part === 'units'} />}
      {mine && onSelect && counts.size > 1 && (
        <span className="fl-sel-note" style={{ fontSize: '0.68rem', color: UI.textFaint }}>
          {touch ? 'Tap a kind to take it out of the selection.' : 'Click a kind to take it out of the selection; Ctrl+click to keep only that kind.'}
          {units.some(isSupport) && units.some(u => !isSupport(u)) ? ' On an attack, Medics and Repair Trucks hold back behind the fighting.' : ''}
        </span>
      )}
      </>
      )}
      {tipCard}
      {show('info') && (
      <>
      {one && one.kind === 'hauler' && mine && (
        <span style={{ fontSize: '0.72rem', color: UI.textSoft }}>
          Carrying {one.cargo} of {cargoMaxOf(one)} ore.{' '}
          {one.order.type === 'harvest'
            ? one.order.field !== undefined
              ? 'Assigned to a field: it works that field until it runs dry.'
              : touch
                ? 'Harvesting the nearest ore. Tap ore to assign it to that field.'
                : 'Harvesting the nearest ore. Right-click ore to assign it to that field.'
            : touch
              ? 'Idle: tap ore to assign a field, or a refinery.'
              : 'Idle: right-click ore to assign a field, or a refinery.'}
        </span>
      )}
      {mine && units.some(u => u.auto) && (
        <span style={{ fontSize: '0.72rem', color: UI.textSoft }} data-testid="standing-order">
          {units.some(u => u.auto === 'scout') && 'Scouting the map. '}
          {units.some(u => u.auto === 'hunt') &&
            (units.some(u => u.auto === 'hunt' && u.autoGoal !== undefined) ? 'Hunting enemy structures. ' : 'Hunting: no enemy structures found yet, waiting. ')}
          Any other order, or Stop, ends it.
        </span>
      )}
      {/* heroes:C4. A hijacked vehicle carries the Commando: Unload gets him out (commandos.ts). */}
      {one && mine && one.crewOf && (
        <span style={{ fontSize: '0.72rem', color: UI.textSoft, display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }} data-testid="vehicle-crew">
          <span>Taken by the Commando, who is inside. If it is destroyed he gets out at half health.</span>
          <Button size="small" data-testid="crew-eject" onClick={() => dispatch({ type: 'unload', id: one.id })}>
            Get him out
          </Button>
        </span>
      )}
      {/* heroes:C2/E4/C5. A job at a point: a bridge blown or rebuilt, a tripwire laid, a defusal (bridges.ts). */}
      {one && mine && one.task && (
        <span style={{ fontSize: '0.72rem', color: UI.textSoft }} data-testid="unit-task">
          {taskLine(one)}. Any other order stops it.
        </span>
      )}
      {/* The Commando's satchels, charges and Detonate (commandos.ts, C1). */}
      {one && mine && one.kind === 'commando' && one.hero && <CommandoNote state={state} u={one} dispatch={dispatch} />}
      {/* heroes:E4 to E6. The Engineer's own lines (EngineerNotes.tsx). */}
      {one && mine && one.kind === 'engineer' && one.hero && <EngineerHeroNote state={state} u={one} touch={touch} />}
      {one && mine && one.platoon !== undefined && (
        <span style={{ fontSize: '0.72rem', color: UI.textSoft }} data-testid="ace-platoon">
          In the Ace's platoon: within {ACE_PLATOON_RANGE} tiles of her it reloads faster, takes up her target and keeps up with her Overdrive.
        </span>
      )}
      {one && one.kind === 'ace' && one.hero && (
        <span style={{ fontSize: '0.72rem', color: UI.textSoft }} data-testid="ace-marks">
          {aceLine(state, one, mine)}
        </span>
      )}
      {one && one.modules && one.modules.length > 0 && (
        <span style={{ fontSize: '0.72rem', color: UI.textSoft }} data-testid="unit-modules">
          Modules: {one.modules.map(m => MODULES[m]?.name ?? m).join(', ')}.
        </span>
      )}
      {one && mine && AIR_AMMO[one.kind] && (
        <span style={{ fontSize: '0.72rem', color: UI.textSoft }} data-testid="air-ammo">
          {{ bomb: 'Bombs', scout: 'Fuel', intercept: 'Missiles', strafe: 'Rockets', transport: 'Rockets' }[UNITS[one.kind].airRole ?? 'strafe']} {one.ammo ?? 0} of {AIR_AMMO[one.kind]}.{' '}
          {one.order.type === 'rearm' && !landed(state, one)
            ? one.order.pad
              ? 'Returning to its Helipad.'
              : 'No Helipad with room: waiting.'
            : one.order.type === 'rearm' && one.hp < maxHpOf(one)
              ? (one.ammo ?? 0) < (AIR_AMMO[one.kind] ?? 0)
                ? 'Rearming and under repair on its Helipad.'
                : 'Under repair on its Helipad.'
            : one.order.type === 'rearm'
            ? (one.ammo ?? 0) < (AIR_AMMO[one.kind] ?? 0)
              ? one.order.pad
                ? UNITS[one.kind].airRole === 'scout'
                  ? (one.ammo ?? 0) <= FUEL_RESERVE
                    ? 'Low on fuel: home to refuel.'
                    : 'Refuelling at its Helipad.'
                  : 'Rearming at its Helipad.'
                : 'No Helipad with room: waiting.'
              : UNITS[one.kind].airRole === 'intercept'
                ? 'Parked on its Helipad, ready to scramble.'
                : 'Parked on its Helipad.'
            : one.bombRun
              ? 'On its bomb run.'
              : one.scramble
                ? 'Scrambled after an intruder.'
                : UNITS[one.kind].airRole === 'scout' && one.order.type === 'idle'
                  ? 'Circling.'
                  : 'In the air.'}
        </span>
      )}
      {one && mine && UNITS[one.kind].carries && (
        <span style={{ fontSize: '0.72rem', color: UI.textSoft }} data-testid="carrier-load">
          {UNITS[one.kind].category === 'naval' ? `${(one.carried ?? []).reduce((n, r) => n + (UNITS[r.kind].category === 'vehicle' ? 2 : 1), 0)} of ${UNITS[one.kind].carries} places taken.` : `Carrying ${one.carried?.length ?? 0} of ${UNITS[one.kind].carries}.`}{' '}
          {one.drop
            ? 'Setting them down where it stops.'
            : one.order.type === 'rearm'
              ? !landed(state, one)
                ? 'Returning to its Helipad.'
                : one.hp < maxHpOf(one)
                  ? 'Under repair on its Helipad.'
                  : 'Parked on its Helipad.'
              : one.order.type === 'idle'
                ? 'Hovering.'
                : 'In the air.'}{' '}
          {(one.carried?.length ?? 0) < (UNITS[one.kind].carries ?? 0) &&
            `${UNITS[one.kind].category === 'naval' ? 'Infantry and vehicles' : 'Infantry'}: ${touch ? 'tap' : 'right-click'} it to board.`}
        </span>
      )}
      {one && (one.kills > 0 || one.vet > 0 || one.queue.length > 0) && (
        <span style={{ fontSize: '0.72rem', color: UI.textSoft }}>
          {[
            one.vet > 0 ? RANK_NAMES[one.vet] ?? '' : '',
            one.kills > 0 ? `${one.kills} ${one.kills === 1 ? 'kill' : 'kills'}` : '',
            one.queue.length > 0 ? `${one.queue.length} more ${one.queue.length === 1 ? 'order' : 'orders'} queued` : '',
          ]
            .filter(Boolean)
            .join(' · ')}
        </span>
      )}
      {/* round6:C begin. Generals: anything of C's in the selection panel. */}
      {mine && <GeneralNote units={units} state={part === 'all' ? state : undefined} dispatch={part === 'all' ? dispatch : undefined} />}
      {/* round6:C end. */}
      {mine && (
        <span className="fl-sel-note" style={{ fontSize: '0.68rem', color: UI.textFaint }}>
          <kbd>Shift</kbd>+right-click queues waypoints.
        </span>
      )}
      </>
      )}
      {show('orders') && mine && (
        <div style={{ display: 'flex', gap: 6 }}>
          <button className="fl-d-sbtn" onClick={() => dispatch({ type: 'stop', ids: units.map(u => u.id) })}>
            {touch ? 'Stop' : 'Stop (S)'}
          </button>
          <button
            className="fl-d-sbtn"
            data-action="disband"
            disabled={!canDisband(state, 0, units.map(u => u.id))}
            title="Take the selected units off the map for good, nothing paid back: for units stuck where no order can free them. Heroes, Generals and loaded carriers stay."
            onClick={() => {
              const ids = units.map(u => u.id);
              confirm({ text: disbandQuestion(units), yes: 'Disband', onYes: () => dispatch({ type: 'disband', ids }) });
            }}
          >
            {touch ? 'Disband' : 'Disband (Del)'}
          </button>
        </div>
      )}
      {show('orders') && mine && <ActionButtons state={state} sel={{ units, building: null }} dispatch={dispatch} touch={touch} />}
      {show('orders') && mine && units.some(u => UNITS[u.kind].weapon) && (
        <div className="fl-d-seg fl-d-stance" role="group" aria-label="Stance">
          {STANCE_BUTTONS.map(([stance, label, title]) => {
            const armed = units.filter(u => UNITS[u.kind].weapon);
            const on = armed.every(u => u.stance === stance);
            return (
              <button
                key={stance}
                data-stance={stance}
                aria-pressed={on}
                className="fl-d-sbtn"
                title={title}
                onClick={() => dispatch({ type: 'stance', ids: armed.map(u => u.id), stance })}
              >
                {label}
              </button>
            );
          })}
        </div>
      )}
      {/* round6:D begin. Formations and squads (fireline-round6-design.md): the formation button row, beside Stance. */}
      {show('orders') && mine && <FormationControls state={state} units={units} dispatch={dispatch} touch={touch} />}
      {/* heroes:F1. Split, the field General's orders go with the other orders (his note stays in Info). */}
      {part === 'orders' && mine && fieldGenerals(state) && units.some(u => u.kind === 'general' && u.owner === 0) && (
        <OrderButtons s={state} onOrder={order => dispatch({ type: 'generalOrder', order })} panel />
      )}
      {/* round6:D end. */}
      {/* round6:B begin. Heroes in free play: anything of B's in the selection panel. */}
      {/* round6:B end. */}
    </div>
  );
}

/**
 * The selection's own commands (selectionActions.ts), one button each; nothing when none applies.
 * The first one that can go is also the F key in a skirmish.
 */
function ActionButtons({ state, sel, dispatch, touch }: { state: GameState; sel: Selection; dispatch: (a: GameAction) => boolean; touch: boolean }) {
  const list = selectionActions(state, sel);
  if (!list.length) return null;
  const first = list.findIndex(x => !x.problem && !x.spec.noKey);
  // Why a command is closed, as visible text too: phones never show a tooltip (2026-11-29 audit).
  const closed = list.filter(x => x.problem);
  return (
    <>
    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
      {list.map(({ spec, action, problem }, i) => (
        <button
          key={spec.id}
          data-action={spec.id}
          className="fl-d-sbtn"
          disabled={!!problem}
          title={problem ?? spec.title}
          onClick={() => dispatch(action)}
        >
          {spec.label}
          {!touch && !state.mission && i === first ? ' (F)' : ''}
        </button>
      ))}
    </div>
    {closed.map(({ spec, problem }) => (
      <p key={spec.id} className="fl-grand-note" data-testid={`action-why-${spec.id}`} style={{ margin: '4px 0 0' }}>
        {spec.label}: {problem}
      </p>
    ))}
    </>
  );
}

/** The roster's order: aircraft first (the hardest to find mid-battle), then ships, vehicles, infantry; haulers last. */
const ROSTER_ORDER: Record<string, number> = { air: 0, naval: 1, vehicle: 2, infantry: 3 };

/**
 * Forces: every kind of unit you have, wherever it is on the map, as a button. Click selects all of
 * that kind (Shift adds them to the selection); clicking a kind that is already the whole selection
 * brings the camera to them. With aircraft of more than one kind, All aircraft selects the lot, so air
 * cover can be called into a fight without hunting for the Helipads.
 */
export function ForcesPanel({
  state,
  selected,
  onSelect,
  onCentre,
}: {
  state: GameState;
  selected: Set<number>;
  onSelect: (ids: number[]) => void;
  onCentre: (x: number, y: number) => void;
}) {
  const groups = new Map<UnitKind, Unit[]>();
  for (const u of state.units) {
    if (u.owner !== 0 || u.hp <= 0) continue;
    const g = groups.get(u.kind);
    if (g) g.push(u);
    else groups.set(u.kind, [u]);
  }
  if (!groups.size) return null;
  const rank = (k: UnitKind) => (k === 'hauler' ? 9 : ROSTER_ORDER[UNITS[k].category] ?? 5);
  const kinds = [...groups.keys()].sort((a, b) => rank(a) - rank(b) || UNITS[a].name.localeCompare(UNITS[b].name));
  const air = kinds.filter(k => UNITS[k].category === 'air').flatMap(k => groups.get(k)!);
  const pick = (units: Unit[], add: boolean) => {
    const ids = units.map(u => u.id);
    const already = ids.length === selected.size && ids.every(id => selected.has(id));
    if (already) {
      // A second click: go to them.
      onCentre(units.reduce((a, u) => a + u.x, 0) / units.length, units.reduce((a, u) => a + u.y, 0) / units.length);
      return;
    }
    onSelect(add ? [...new Set([...[...selected].filter(id => state.units.some(u => u.id === id && u.owner === 0)), ...ids])] : ids);
  };
  const isSel = (units: Unit[]) => units.every(u => selected.has(u.id));
  return (
    <div className="fl-d-forces" data-testid="forces">
      {air.length > 0 && kinds.filter(k => UNITS[k].category === 'air').length > 1 && (
        <button
          type="button"
          className="fl-d-chip fl-d-chip-btn"
          data-enemy="0"
          data-kind="all-air"
          aria-pressed={isSel(air)}
          title="Select every aircraft you have. Click again to go to them."
          onClick={e => pick(air, e.shiftKey)}
        >
          All air {air.length}
        </button>
      )}
      {kinds.map(k => {
        const units = groups.get(k)!;
        return (
          <button
            key={k}
            type="button"
            className="fl-d-chip fl-d-chip-btn"
            data-enemy="0"
            data-kind={k}
            aria-pressed={isSel(units)}
            aria-label={`${units.length} ${UNITS[k].name}`}
            title={`${UNITS[k].name}: select all ${units.length} on the map (Shift adds them). Click again to go to them.`}
            onClick={e => pick(units, e.shiftKey)}
          >
            <img className="fl-d-chip-pic" src={iconFor(k)} alt="" width={24} height={16} draggable={false} />
            <span className="fl-d-chip-n">{units.length}</span>
          </button>
        );
      })}
    </div>
  );
}

/** True once an aircraft sits on its Helipad's spot (on its way home it is not). */
function landed(state: GameState, u: Unit): boolean {
  const pad = u.order.type === 'rearm' ? state.buildings.find(b => b.id === u.pad && b.hp > 0) : undefined;
  if (!pad) return false;
  const spot = padSpot(state, pad, u);
  return Math.abs(u.x - spot.x) < 0.01 && Math.abs(u.y - spot.y) < 0.01;
}

// Kept here rather than imported so this panel's additions stay in one place (rules.ts VET_NAMES).
const RANK_NAMES = ['', 'Veteran', 'Elite'];
const STANCE_BUTTONS: ['aggressive' | 'guard' | 'hold', string, string][] = [
  ['aggressive', 'Aggressive', 'Chase and attack any enemy in sight'],
  ['guard', 'Guard', 'Fire at enemies in range and answer fire from close by (default)'],
  ['hold', 'Hold fire', 'Never fire or chase unless ordered to attack'],
];

/** The most units the selection shows one by one; a bigger selection keeps to the kind chips. */
const GRID_MAX = 24;
/** Units on one page of the grid at the deck's tightest fit. */
const GRID_PAGE = 12;

/** good, warn or bad, by the same thresholds as Bar. */
function hpTone(f: number): 'good' | 'warn' | 'bad' {
  return f > 0.6 ? 'good' : f > 0.3 ? 'warn' : 'bad';
}

/**
 * A picture of the one thing selected (the build menu's own cached art), with a rank badge for a
 * hero or a veteran, and a sweep across it while a building is under repair.
 */
function Portrait({ kind, enemy, rank = 0, repairing = false }: { kind: BuildingKind | UnitKind; enemy: boolean; rank?: number | 'hero'; repairing?: boolean }) {
  return (
    <div className="fl-sel-hero" data-enemy={enemy ? '1' : '0'} data-repairing={repairing ? '1' : undefined} aria-hidden="true">
      <img src={iconFor(kind)} alt="" width={96} height={64} draggable={false} />
      {rank !== 0 && <span className="fl-sel-rank">{rank === 'hero' ? '★' : '›'.repeat(rank)}</span>}
    </div>
  );
}

/**
 * Every unit of a mixed selection as a small picture with its own health bar, grouped by kind, so a
 * wounded tank stands out from a healthy one. Click: that unit alone. Ctrl or Cmd: that kind alone.
 * Shift: take that one unit out.
 */
function UnitGrid({ units, counts, onSelect, touch, paged = false }: { units: Unit[]; counts: Map<UnitKind, number>; onSelect: (ids: number[]) => void; touch: boolean; paged?: boolean }) {
  const order = [...counts.keys()];
  const sorted = [...units].sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind) || a.id - b.id);
  // The deck's tightest fit (U1.4): GRID_PAGE at a time, "1-12 of 24", never a scroll.
  const [page, setPage] = useState(0);
  const pages = paged ? Math.ceil(sorted.length / GRID_PAGE) : 1;
  const at = Math.min(page, pages - 1);
  const shown = paged ? sorted.slice(at * GRID_PAGE, (at + 1) * GRID_PAGE) : sorted;
  return (
    <>
    {pages > 1 && (
      <div className="fl-sel-pager" data-testid="selection-pager">
        <button type="button" className="fl-d-sbtn" aria-label="Earlier units" disabled={at === 0} onClick={() => setPage(at - 1)}>
          ‹
        </button>
        <span>
          {at * GRID_PAGE + 1}-{Math.min(sorted.length, (at + 1) * GRID_PAGE)} of {sorted.length}
        </span>
        <button type="button" className="fl-d-sbtn" aria-label="Later units" disabled={at >= pages - 1} onClick={() => setPage(at + 1)}>
          ›
        </button>
      </div>
    )}
    <div className="fl-sel-grid" role="group" aria-label="Selected units" data-testid="selection-grid">
      {shown.map(u => {
        const f = Math.max(0, Math.min(1, u.hp / Math.max(1, maxHpOf(u))));
        const name = UNITS[u.kind].name;
        const rank = u.hero ? '★' : u.vet > 0 ? '›'.repeat(u.vet) : '';
        return (
          <button
            key={u.id}
            type="button"
            className="fl-sel-cell"
            data-tone={hpTone(f)}
            data-kind={u.kind}
            title={`${name}, ${Math.ceil(u.hp)} of ${maxHpOf(u)} health${touch ? '' : '. Click: this one alone. Ctrl+click: every ' + name + '. Shift+click: take it out.'}`}
            aria-label={`${name}, ${Math.round(f * 100)}% health`}
            onClick={e =>
              onSelect(
                e.ctrlKey || e.metaKey
                  ? units.filter(x => x.kind === u.kind).map(x => x.id)
                  : e.shiftKey
                    ? units.filter(x => x.id !== u.id).map(x => x.id)
                    : [u.id],
              )
            }
          >
            <img src={iconFor(u.kind)} alt="" width={48} height={32} draggable={false} />
            {rank && <span className="fl-sel-rank">{rank}</span>}
            <span className="fl-sel-hp" aria-hidden="true">
              <span style={{ width: `${Math.round(f * 100)}%` }} />
            </span>
          </button>
        );
      })}
    </div>
    </>
  );
}

/** Health, as a segmented gauge: green, amber under 60%, red under 30%. */
function Bar({ frac }: { frac: number }) {
  const f = Math.max(0, Math.min(1, frac));
  return (
    <div className="fl-d-hp" data-tone={f > 0.6 ? 'good' : f > 0.3 ? 'warn' : 'bad'} aria-hidden="true">
      <div style={{ width: `${f * 100}%` }} />
    </div>
  );
}


/** ", and 24 alloys and 14 fuel" for a price paid partly in goods; empty otherwise. */
function goodsWords(g: { alloys: number; fuel: number; food?: number; parts?: number }): string {
  const parts = [g.alloys ? `${g.alloys} alloys` : '', g.fuel ? `${g.fuel} fuel` : '', g.food ? `${g.food} food` : '', g.parts ? `${g.parts} parts` : ''].filter(Boolean);
  return parts.length ? ` and ${parts.join(' and ')}` : '';
}

/**
 * Grand War in full, on the deck's Status tab: the cities we hold against the dominion share, offers
 * waiting, districts, sites. The ids the guided run points at are on the status strip's line instead.
 */
function GrandGauge({ state, onOpen }: { state: GameState; onOpen?: () => void }) {
  const g = state.setup!.grand!;
  const { total, byTeam } = cityCounts(state);
  const ours = byTeam.get(0) ?? 0;
  const offers = state.grand?.offers?.length ?? 0;
  const dom = state.grand?.dominion;
  const sites = sitesOf(state, 0);
  const crew = sites.reduce((n, b) => n + b.crew, 0);
  const districts = citiesOf(state, 0).reduce((a, c) => ({ used: a.used + districtsOf(state, c).length + sitesFor(state, c), cap: a.cap + districtCap(cityLevel(c.pop!)) }), { used: 0, cap: 0 });
  return (
    <div className="fl-d-gauge" data-testid="grand-gauge-full" title={`Dominion: hold ${g.dominionShare}% of the cities and towns for ${g.dominionMinutes} minutes.`}>
      <span className="fl-d-gauge-label">
        Grand War
        {dom && (
          <span className="fl-d-gauge-state" data-cut={isAlly(state, 0, dom.team) ? '0' : '1'} data-testid="grand-dominion-chip">
            {isAlly(state, 0, dom.team) ? 'dominion' : `${POWER_NAMES[dom.team]} dominion`} {Math.max(0, Math.ceil((dom.since + g.dominionMinutes * 600 - state.tick) / 600))}m
          </span>
        )}
        {offers > 0 && (
          <span className="fl-d-gauge-state" data-cut="0" data-testid="grand-offers">
            {offers} {offers === 1 ? 'offer' : 'offers'}
          </span>
        )}
      </span>
      <span className="fl-d-goods">
        <span>
          Cities <span className="fl-d-goods-n">{ours}</span>/{total}
        </span>
        <span>Need {Math.ceil((g.dominionShare * total) / 100)}</span>
      </span>
      {/* Buildings that need workers, against what the cities may hold (cities.ts districtCap). */}
      <span className="fl-d-goods" data-testid="grand-districts" title="Each city holds only so many buildings that need workers; Quarters grow it to the next level, which holds two more.">
        <span>
          Districts <span className="fl-d-goods-n">{districts.used}</span>/{districts.cap}
        </span>
        <span>{districts.used >= districts.cap ? 'cities full' : `${districts.cap - districts.used} free`}</span>
      </span>
      {/* Construction by workers (construction.ts): sites going up and the workers on them. */}
      {constructionOn(state) && sites.length > 0 && (
        <span className="fl-d-goods" data-testid="grand-sites-full" title="Free workers from your cities build each site, up to four a site, oldest site first. Quarters house more workers.">
          <span>
            Building <span className="fl-d-goods-n">{sites.length}</span>
          </span>
          <span>{crew ? `${crew} workers on site` : 'no free workers'}</span>
        </span>
      )}
      {onOpen && (
        <button type="button" className="fl-d-btn" data-testid="grand-open-full" onClick={onOpen}>
          Cities, diplomacy, trade
        </button>
      )}
    </div>
  );
}

/** Survival (survival.ts): the wave, the next one's countdown, waves broken and the time held. */
function SurvivalGauge({ state }: { state: GameState }) {
  const sv = state.survival!;
  const due = Math.max(0, sv.nextAt - state.tick);
  return (
    <div className="fl-d-gauge" data-testid="survival" title="Survival: waves come until the base falls. Each broken wave pays a reward; your score is the time held plus a minute per wave broken.">
      <span className="fl-d-gauge-label">Survival</span>
      <span className="fl-d-goods">
        <span>
          Wave <span className="fl-d-goods-n" data-testid="survival-wave">{sv.wave}</span>, next in {survivalTime(due)}
        </span>
        <span>
          Broken <span className="fl-d-goods-n" data-testid="survival-held">{sv.held}</span>, held {survivalTime(state.tick)}
        </span>
      </span>
    </div>
  );
}

/** Hold victory: our team's points and the best enemy team's, against the target, and the sites each holds. */
function HoldGauge({ state }: { state: GameState }) {
  const target = holdTarget(state);
  const ours = teamScore(state, 0);
  const enemies = enemiesOf(state, 0);
  const lead = enemies.reduce<Owner | null>((b, o) => (b === null || teamScore(state, o) > teamScore(state, b) ? o : b), null);
  const theirs = lead === null ? 0 : teamScore(state, lead);
  return (
    <div className="fl-d-gauge" data-testid="hold" title={`Hold ground: every site held scores a point a minute; the first side to ${target} points wins.`}>
      <span className="fl-d-gauge-label">Hold ground</span>
      <span className="fl-d-goods">
        <span>
          Us <span className="fl-d-goods-n" data-testid="hold-ours">{ours}</span>/{target} ({teamSites(state, 0)} sites)
        </span>
        <span>
          Enemy <span className="fl-d-goods-n" data-testid="hold-theirs">{theirs}</span>/{target} ({lead === null ? 0 : teamSites(state, lead)} sites)
        </span>
      </span>
    </div>
  );
}

/** The Island map's Arsenal (fireline-maps-island-expanse.md): who holds it, how long, and any capture under way. */
function ArsenalGauge({ state }: { state: GameState }) {
  const a = arsenalOf(state)!;
  const clock = (ticks: number) => {
    const sec = Math.max(0, Math.ceil(ticks / 10));
    return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
  };
  const ours = a.owner !== null && isAlly(state, 0, a.owner);
  const holder = a.owner === null ? 'Nobody holds it' : ours ? 'We hold it' : 'The enemy holds it';
  const left = a.owner === null ? null : clock(ARSENAL_HOLD_TICKS - arsenalHeld(state));
  const taking = a.capture ? `${isAlly(state, 0, a.capture.by) ? 'We are' : 'The enemy is'} taking it: ${clock(ARSENAL_CAPTURE_TICKS * (1 - a.capture.progress))} left` : null;
  return (
    <div
      className="fl-d-gauge"
      data-testid="arsenal"
      title="The Arsenal stands on the island in the middle of the sea. Infantry beside it take it in thirty seconds; it pays its holder 600 a minute, launches a Destroyer every ninety seconds, and wins the battle for a side that holds it eight minutes without a break."
    >
      <span className="fl-d-gauge-label">Arsenal</span>
      <span className="fl-d-goods">
        <span>
          {holder}
          {left !== null && (
            <>
              {': '}
              <span className="fl-d-goods-n" data-testid="arsenal-left">
                {left}
              </span>
              {ours ? ' to victory' : ' to defeat'}
            </>
          )}
        </span>
        {taking && <span data-testid="arsenal-taking">{taking}</span>}
      </span>
    </div>
  );
}

/** Industry: fuel and alloys in store, each against what this side may hold. */
function IndustryGauge({ state }: { state: GameState }) {
  const p = state.players[0];
  const fuel = Math.floor(p.fuel ?? 0);
  const alloys = Math.floor(p.alloys ?? 0);
  const fCap = fuelStore(state, 0);
  const aCap = alloyStore(state, 0);
  const cut = cutOff(state, 0).length;
  const terr = territoryOn(state);
  const idle = terr ? unstaffed(state, 0).length : 0;
  const hungry = state.buildings.filter(b => b.owner === 0 && b.hungry).length;
  // Army upkeep (2026-11-27): what the army eats and burns a minute, and whether it is going short.
  const upkeep = upkeepOn(state) ? upkeepDue(state, 0) : null;
  const short = upkeep ? p.upkeepShort : undefined;
  return (
    <div
      className="fl-d-gauge fl-d-industry"
      id="fl-industry"
      data-testid="industry"
      title="Industry. Fuel Wells pump fuel from ore fields; Foundries smelt credits and fuel into alloys. Each stops when its store is full."
    >
      <span className="fl-d-gauge-label">
        Industry
        {cut > 0 && (
          <span className="fl-d-gauge-state" data-cut="1" data-testid="supply-cut">
            {cut} cut off
          </span>
        )}
        {hungry > 0 && (
          <span className="fl-d-gauge-state" data-cut="1" data-testid="hungry">
            {hungry} hungry
          </span>
        )}
        {!!short?.food && (
          <span className="fl-d-gauge-state" data-cut="1" data-testid="upkeep-unfed">
            army unfed
          </span>
        )}
        {seasonsOn(state) && (
          <span className="fl-d-gauge-state" data-cut={seasonAt(state.tick) === 'lean' ? '1' : '0'} data-testid="season" title="Seasons: Farms yield half as much again in the growing season and a quarter in the lean one, when food above half the store rots.">
            {seasonAt(state.tick)} {Math.ceil(seasonLeft(state.tick) / 600)}m
          </span>
        )}
        {chainsOn(state) && partsAdvice(state, 0) && (
          <span className="fl-d-gauge-state" data-cut="1" data-testid="parts-short" title={partsAdvice(state, 0) ?? ''}>
            out of parts
          </span>
        )}
        {!!short?.fuel && (
          <span className="fl-d-gauge-state" data-cut="1" data-testid="upkeep-dry">
            army out of fuel
          </span>
        )}
        {idle > 0 && (
          <span className="fl-d-gauge-state" data-cut="1" data-testid="crew-short">
            {idle} no crew
          </span>
        )}
      </span>
      <span className="fl-d-goods">
        <span data-full={fuel >= fCap ? '1' : '0'}>
          Fuel <span className="fl-d-goods-n" data-testid="fuel">{fuel}</span>/{fCap}
        </span>
        <span data-full={alloys >= aCap ? '1' : '0'}>
          Alloys <span className="fl-d-goods-n" data-testid="alloys">{alloys}</span>/{aCap}
        </span>
        {productionOn(state) && (
          <>
            <span title={upkeep ? `Food: Farms grow it, every Quarters eats 10 a minute, and your ${upkeep.soldiers} soldiers eat ${upkeep.food} a minute. Fuel: your ${upkeep.machines} armed machines burn ${upkeep.fuel} a minute.` : 'Food: Farms grow it, every Quarters eats 10 a minute.'}>
              Food <span className="fl-d-goods-n" data-testid="food">{Math.floor(p.food ?? 0)}</span>/{foodStore(state, 0)}
            </span>
            <span title="Munitions: the heavy guns spend one a shot, aircraft one a load.">
              Munitions <span className="fl-d-goods-n" data-testid="munitions">{Math.floor(p.munitions ?? 0)}</span>/{munitionsStore(state, 0)}
            </span>
          </>
        )}
        {chainsOn(state) && (
          <>
            <span title="Rubber: Plantations tap it, a Synthetic Rubber Plant makes it from fuel. Assembly Plants turn it into parts.">
              Rubber <span className="fl-d-goods-n" data-testid="rubber">{Math.floor(p.rubber ?? 0)}</span>/{rubberStore(state, 0)}
            </span>
            <span title="Rations: a Field Kitchen cooks them from food. Soldiers eat rations before food.">
              Rations <span className="fl-d-goods-n" data-testid="rations">{Math.floor(p.rations ?? 0)}</span>/{rationsStore(state, 0)}
            </span>
            <span title="Parts: an Assembly Plant makes them from alloys and rubber. Vehicles, ships and aircraft are paid partly in parts.">
              Parts <span className="fl-d-goods-n" data-testid="parts">{Math.floor(p.parts ?? 0)}</span>/{partsStore(state, 0)}
            </span>
          </>
        )}
        {productionOn(state) && (
          <span title="Technicians: wanted by your Foundries, Munitions Works, Helipads and Research Labs, against those your Training Centres train.">
            Technicians <span className="fl-d-goods-n" data-testid="technicians">{technicians(state, 0).wanted}</span>/{technicians(state, 0).have}
          </span>
        )}
        {terr && (
          <span title="Workers: crews wanted by your structures, against the workers your yards and Quarters house.">
            Workers <span className="fl-d-goods-n" data-testid="workers">{crewWanted(state, 0)}</span>/{housed(state, 0)}
          </span>
        )}
      </span>
    </div>
  );
}

/** Supply lines: whether a producer of yours is supplied, and what it holds on site if not. */
function SupplyNote({ state, building }: { state: GameState; building: Building }) {
  const ok = supplied(state, building);
  const held = Math.floor(building.held ?? 0);
  const what = building.kind === 'refinery' ? 'credits' : building.kind === 'fuelwell' ? 'fuel' : building.kind === 'plantation' ? 'rubber' : '';
  const text = ok
    ? held > 0
      ? `Supplied. Sending home the ${held} ${what} it held.`
      : 'Supplied: linked to your yards.'
    : building.kind === 'foundry' || building.kind === 'synthrubber' || building.kind === 'kitchen' || building.kind === 'assembly'
      ? 'Cut off: idle until a Depot links it to a yard.'
      : `Cut off: holding ${held} ${what} on site. A Depot within ${SUPPLY_SERVE_RANGE} tiles, linked to a yard, brings it home; lose this structure and it is lost.`;
  return (
    <p data-testid="supply-note" data-cut={ok ? '0' : '1'} style={{ margin: 0, fontSize: '0.72rem', lineHeight: 1.4, color: ok ? UI.textSoft : UI.warn }}>
      {text}
    </p>
  );
}

/** Territory and workforce: whether a structure of yours has its crew. */
function CrewNote({ state, building }: { state: GameState; building: Building }) {
  const ok = staffed(state, building);
  const need = crewNeed(state, building.owner, building.kind);
  const tech = techNeed(state, building.kind);
  const who = [need ? `${need} workers` : '', tech ? `${tech} Technician${tech === 1 ? '' : 's'}` : ''].filter(Boolean).join(' and ');
  const text = ok
    ? `Crewed: ${who} at work here.`
    : `No crew: it needs ${who}${tech ? ' (a Training Centre trains Technicians)' : ''}. House more and it starts again.`;
  return (
    <p data-testid="crew-note" data-cut={ok ? '0' : '1'} style={{ margin: 0, fontSize: '0.72rem', lineHeight: 1.4, color: ok ? UI.textSoft : UI.warn }}>
      {text}
    </p>
  );
}

/** Advanced production: the Industry projects, run at a Training Centre one at a time. */
function ProjectsPanel({ state, dispatch }: { state: GameState; dispatch: (a: GameAction) => boolean }) {
  const p = state.players[0];
  return (
    <div data-testid="projects" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <span className="fl-d-sect" style={{ fontSize: '0.62rem' }}>
        Industry projects
      </span>
      {PROJECT_ORDER.map(id => {
        const spec = PROJECTS[id];
        const done = !!p.projects?.includes(id);
        const running = p.project?.id === id;
        const problem = projectProblem(state, 0, id);
        return (
          <div key={id} style={{ display: 'flex', alignItems: 'center', gap: 6, justifyContent: 'space-between' }}>
            <span style={{ fontSize: '0.72rem', color: done ? UI.good : UI.text }} title={spec.blurb}>
              {spec.name}
              {running ? ` (${Math.floor((100 * p.project!.progress) / spec.ticks)}%)` : ''}
            </span>
            {done ? (
              <span style={{ fontSize: '0.68rem', color: UI.good }}>Done</span>
            ) : running ? (
              <button className="fl-d-sbtn" data-testid={`project-cancel`} onClick={() => dispatch({ type: 'cancelProject' })}>
                Cancel
              </button>
            ) : (
              <button
                className="fl-d-sbtn"
                data-testid={`project-${id}`}
                disabled={!!problem && problem !== 'Not enough credits'}
                title={problem ?? `${spec.blurb} ${spec.cost} credits.`}
                onClick={() => dispatch({ type: 'project', id })}
              >
                {spec.cost}
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}
