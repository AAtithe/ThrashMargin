/**
 * Round 6 groundwork (fireline-round6-design.md): what a side's army is, and the specs, menus and
 * perks that follow from it. Every question about a unit's or structure's numbers that knows whose
 * it is asks here, never UNITS or BUILDINGS directly; catalogue code that knows no side (the build
 * window's layout, a kind's queue, a footprint) may still read the tables.
 *
 * Imports rules.ts and types only, so anything in src/sim/ can use it without a cycle.
 */
import {
  ACE_AFOOT_UNIT,
  BUILDINGS,
  FACTION_MENUS,
  FACTION_OVERLAY,
  FACTIONS,
  MENUS,
  UNITS,
  type BuildingKind,
  type BuildingSpec,
  type Category,
  type Faction,
  type Owner,
  type UnitKind,
  type UnitSpec,
  // round7:structures begin.
  STRUCTURE_LEVELS,
  // round7:structures end.
} from './rules';
import type { Building, GameState, Perks, Unit } from './types';

/** True for one of the armies. */
export const isFaction = (v: unknown): v is Faction => FACTIONS.includes(v as Faction);

/** This side's army: its player's `faction`, or 'meridian' when absent (every save before round 6, every mission). */
export function factionOf(s: GameState, owner: Owner): Faction {
  return s.players[owner]?.faction ?? 'meridian';
}

// Merged specs, made once per army and kind on first use. The overlays are constant data, so the
// cache holds no battle state and a replay reads the same numbers.
const unitCache: Record<Faction, Partial<Record<UnitKind, UnitSpec>>> = { meridian: {}, ashen: {} };
const buildingCache: Record<Faction, Partial<Record<BuildingKind, BuildingSpec>>> = { meridian: {}, ashen: {} };

/** A unit kind's spec for an army: UNITS[kind] with the army's overlay merged over it (shallowly). */
export function unitSpecFor(faction: Faction, kind: UnitKind): UnitSpec {
  const over = FACTION_OVERLAY[faction].units?.[kind];
  if (!over) return UNITS[kind];
  return (unitCache[faction][kind] ??= { ...UNITS[kind], ...over });
}

/** A structure kind's spec for an army: BUILDINGS[kind] with the army's overlay merged over it (shallowly). */
export function buildingSpecFor(faction: Faction, kind: BuildingKind): BuildingSpec {
  const over = FACTION_OVERLAY[faction].buildings?.[kind];
  if (!over) return BUILDINGS[kind];
  return (buildingCache[faction][kind] ??= { ...BUILDINGS[kind], ...over });
}

/** This side's spec for a unit kind. */
export const unitSpec = (s: GameState, owner: Owner, kind: UnitKind): UnitSpec => unitSpecFor(factionOf(s, owner), kind);
/** This side's spec for a structure kind. */
export const buildingSpec = (s: GameState, owner: Owner, kind: BuildingKind): BuildingSpec => buildingSpecFor(factionOf(s, owner), kind);
/** A unit's own spec, by its owner's army. */
export const unitSpecOf = (s: GameState, u: Unit): UnitSpec =>
  // The Ace on foot (ace.ts, fireline-heroes-design.md §3 A2) fights as ACE_AFOOT_UNIT; at the wheel of one of
  // her side's tanks (A6), as that tank.
  u.hero !== undefined && u.kind === 'ace' && (u.hero.afoot === true || u.hero.wheel !== undefined)
    ? u.hero.afoot
      ? ACE_AFOOT_UNIT
      : wheelSpec(factionOf(s, u.owner), u.hero.wheel!)
    : unitSpecFor(factionOf(s, u.owner), u.kind);

// The Ace at the wheel (A6): a tank's spec under her name, made once per army and kind from constant data.
const wheelCache: Record<Faction, Partial<Record<UnitKind, UnitSpec>>> = { meridian: {}, ashen: {} };
function wheelSpec(faction: Faction, kind: UnitKind): UnitSpec {
  const hit = wheelCache[faction][kind];
  if (hit) return hit;
  const base = unitSpecFor(faction, kind);
  return (wheelCache[faction][kind] = { ...base, name: `The Ace in a ${base.name}`, cost: 0, buildTicks: 0, requires: [], hero: true });
}
/** A structure's own spec, by its owner's army (and, round 7, its level: levelledSpec). */
export const buildingSpecOf = (s: GameState, b: Building): BuildingSpec =>
  // round7:structures begin. A structure raised a level reads its levelled spec; level 1 exactly as before.
  b.level !== undefined && b.level > 1 ? levelledSpec(factionOf(s, b.owner), b.kind, b.level) :
  // round7:structures end.
  buildingSpecFor(factionOf(s, b.owner), b.kind);

// round7:structures begin. Structure upgrades (fireline-round7-structures.md): a level's spec, made once
// per army, kind and level on first use from constant data, like the merged specs above.
const levelCache: Record<string, BuildingSpec> = {};
/**
 * A structure kind's spec for an army at a level: the level-1 spec with STRUCTURE_LEVELS' totals for
 * that level applied (health, weapon, power, sight), and its cost raised by every level's price so
 * selling and repairs count what was paid. A level the kind does not have reads as level 1.
 */
export function levelledSpec(faction: Faction, kind: BuildingKind, level: number): BuildingSpec {
  const base = buildingSpecFor(faction, kind);
  const levels = STRUCTURE_LEVELS[kind];
  const lv = levels?.[level - 2];
  if (!levels || !lv) return base;
  const key = `${faction}:${kind}:${level}`;
  const hit = levelCache[key];
  if (hit) return hit;
  let paid = 0;
  for (let i = 0; i <= level - 2; i++) paid += levels[i].cost;
  const w = base.weapon;
  const spec: BuildingSpec = {
    ...base,
    cost: base.cost + paid,
    hp: Math.round(base.hp * (lv.hpMul ?? 1)),
    power: base.power + (lv.power ?? 0),
    sight: base.sight + (lv.sight ?? 0),
    ...(w
      ? {
          weapon: {
            ...w,
            range: w.range + (lv.range ?? 0),
            damage: lv.damageMul ? Math.round(w.damage * lv.damageMul) : w.damage,
            cooldown: lv.reloadMul ? Math.max(1, Math.round(w.cooldown * lv.reloadMul)) : w.cooldown,
          },
        }
      : {}),
  };
  levelCache[key] = spec;
  return spec;
}
// round7:structures end.

/** What any kind costs, takes to build and needs, for this side (structure or unit alike). */
export function kindSpec(s: GameState, owner: Owner, kind: BuildingKind | UnitKind): { cost: number; buildTicks: number; requires: BuildingKind[] } {
  return kind in BUILDINGS ? buildingSpec(s, owner, kind as BuildingKind) : unitSpec(s, owner, kind as UnitKind);
}

// Kinds some army adds to its lists: those belong to the armies that add them alone.
const added: Record<Faction, Set<BuildingKind | UnitKind>> = { meridian: new Set(), ashen: new Set() };
const removed: Record<Faction, Set<BuildingKind | UnitKind>> = { meridian: new Set(), ashen: new Set() };
const exclusive = new Set<BuildingKind | UnitKind>();
for (const f of FACTIONS) {
  for (const list of Object.values(FACTION_MENUS[f].add ?? {})) {
    for (const k of list ?? []) {
      added[f].add(k);
      exclusive.add(k);
    }
  }
  for (const k of FACTION_MENUS[f].remove ?? []) removed[f].add(k);
}

/** True when this army may field this kind at all (its menus); tech and requirements are techAllowed's and unlocked's. */
export function factionAllows(faction: Faction, kind: BuildingKind | UnitKind): boolean {
  if (removed[faction].has(kind)) return false;
  return !exclusive.has(kind) || added[faction].has(kind);
}

/**
 * Round 6 integration: the units recruited behind a setup option (the field General, then the
 * heroes) close a list, after the army's own additions. Build keys go by position, so an army's
 * everyday units keep their keys whether or not Heroes and Generals are on, and building an Academy
 * mid-battle never moves a key already in use.
 */
// Advanced production's Supply Truck (2026-11-22) closes the list after the recruits, so every item
// before it, Ashen's Raider Bike and the Ace included, keeps its place and hotkey.
const isRecruit = (k: BuildingKind | UnitKind): boolean => k in UNITS && (k === 'general' || k === 'supplytruck' || !!UNITS[k as UnitKind].hero);
const recruitRank = (k: BuildingKind | UnitKind): number => (k === 'general' ? 0 : k === 'supplytruck' ? 2 : 1);

/**
 * An army's build list for a queue: MENUS[category] less what it never builds and less the recruits,
 * then its own additions, then the recruits (the General first, then the heroes, in MENUS order).
 */
export function menuOf(faction: Faction, category: Category): readonly (BuildingKind | UnitKind)[] {
  return menus[faction][category];
}

const menus = Object.fromEntries(
  FACTIONS.map(f => [
    f,
    Object.fromEntries(
      (Object.keys(MENUS) as Category[]).map(c => {
        const extra = FACTION_MENUS[f].add?.[c] ?? [];
        const base = MENUS[c].filter(k => !removed[f].has(k));
        const recruits = base.filter(isRecruit).sort((a, b) => recruitRank(a) - recruitRank(b));
        if (!extra.length && !removed[f].size && !recruits.length) return [c, MENUS[c]];
        return [c, [...base.filter(k => !isRecruit(k)), ...extra, ...recruits]];
      }),
    ),
  ]),
) as Record<Faction, Record<Category, readonly (BuildingKind | UnitKind)[]>>;

/**
 * The perks this side plays with, or undefined for none. Side 0's are `s.perks` (the campaign's
 * Commander perks, and the field every save before round 6 has); sides 1 to 3 keep theirs in
 * `s.sidePerks` (round 6, workstream C's doctrine Generals), which never holds side 0.
 */
export function perksFor(s: GameState, owner: Owner): Perks | undefined {
  return owner === 0 ? s.perks : s.sidePerks?.[owner];
}
