import { arsenalSpot, siteSpots, type SiteSpot } from '../sim/sites';
import { HOLD_POINTS_PER_SITE } from '../sim/victory';
import { SITE_ART } from '../game/art';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { generateSkirmishMap, randomMapType } from '../sim/maps';
import type { GeneratedMap } from '../sim/map';
import { seedFromString } from '../sim/rng';
import {
  BUILD_MENU,
  BUILDINGS,
  DEFAULT_SETUP,
  GAME_PACE_ORDER,
  GAME_PACES,
  INFANTRY_MENU,
  LOBBY_DEFAULT_PACE,
  MAP_TYPE_BLURBS,
  MAP_TYPE_BLURBS_SIDES,
  MAP_TYPE_NAMES,
  MAP_TYPES,
  RANDOM_MAP_TYPES,
  POWERS,
  LONE_SIDE_CREDITS,
  MAP_SIZE_BLURBS,
  MAP_SIZE_NAMES,
  mapTilesOf,
  MAP_SIZES,
  SETUP_CREDIT_CHOICES,
  SIDE_COUNTS,
  SIDE_NAMES,
  SKIRMISH_POWERS,
  STANDARD_TECH,
  UNITS,
  VEHICLE_MENU,
  // round6:B. Heroes in free play.
  HERO_ACADEMY,
  HERO_RECRUIT_COST,
  HERO_REVIVE_TICKS,
  TICKS_PER_SECOND,
  type HeroKind,
  applyPace,
  researchPaceText,
  type BuildingKind,
  type GamePace,
  type MapSize,
  type MapType,
  type OreLevel,
  type Owner,
  type ResearchMode,
  type SideMode,
  type SkirmishSetup,
  type ComputerFocus,
  COMPUTER_FOCUS_ORDER,
  COMPUTER_FOCUS_TEXT,
  type SupportPower,
  type TechLevel,
  type UnitKind,
} from '../sim/rules';
import { paintMiniTerrain } from '../game/terrain';
import { teamsFor } from '../sim/sides';
import { normaliseSetup } from '../sim/state';
import CommanderField from './CommanderField';
import { toGenerated, validCustom } from '../sim/customMap';
import { asSpec, readMaps } from '../lib/customMaps';
import { Link } from 'react-router-dom';
import { SelectField } from '../lib/Kit';
import { TEAM, UI } from '../theme';
import { Label } from './ui';
// round5:D. Neutral sites (fireline-round5-design.md, workstream D).
import { SUPPLY_LINK_RANGE, SUPPLY_SERVE_RANGE, INDUSTRY_AIR_FUEL_SHARE, INDUSTRY_ALLOY_SHARE, INDUSTRY_START_ALLOYS, INDUSTRY_START_FUEL, SITE_KINDS, SITES, SITES_PER_SIDE } from '../sim/rules';
// round6:A. Two armies (fireline-round6-design.md, workstream A): the Army row.
import ArmyField from './ArmyField';
// round6:C. Generals (fireline-round6-design.md, workstream C).
import { GeneralsSetup } from './Generals';
// round7:structures.
import { StructuresSetup } from './StructuresSetup';

/** For the Random card's line: the map types counted in words. */
const COUNT_WORDS: Record<number, string> = { 6: 'six', 7: 'seven', 8: 'eight', 9: 'nine', 10: 'ten' };

/** What the Advanced production field says. */
function productionNote(setup: SkirmishSetup): string {
  if (!setup.industry || !setup.supply || !setup.territory) return 'Needs Industry, Supply lines and Territory on.';
  if (!setup.production) return 'Off: Quarters need no food and every gun fires freely.';
  return 'On: Farms grow food and every Quarters eats; hungry Quarters house half. A Munitions Works makes munitions from alloys and fuel; artillery, Missile Carriers, Battleships and Railgun Tanks spend one a shot, aircraft one a load. A Supply Truck fetches goods stranded at cut-off sites.';
}

/** What the Seasons and spoilage field says. */
function seasonsNote(setup: SkirmishSetup): string {
  if (!setup.industry || !setup.supply || !setup.territory || !setup.production || !setup.upkeep) return 'Needs Army upkeep on.';
  if (!setup.seasons) return 'Off: Farms yield the same all battle, and stores keep.';
  return 'On: a 20-minute year. Twelve growing minutes, when Farms yield half as much again, then eight lean ones at a quarter, when food above half the store rots. All year, credits above 5,000 lose 2% of the excess a minute. Fill the stores in the growing season.';
}

/** What the Production chains field says. */
function chainsNote(setup: SkirmishSetup): string {
  if (!setup.industry || !setup.supply || !setup.territory || !setup.production) return 'Needs Advanced production on.';
  if (!setup.chains) return 'Off: vehicles are paid in credits and alloys, and soldiers eat food.';
  return 'On: Rubber Plantations tap rubber on land your Farms also want, or a Synthetic Rubber Plant makes it from fuel. An Assembly Plant turns alloys and rubber into parts, and every vehicle, ship and aircraft is paid partly in parts. A Field Kitchen cooks food into half as many rations again, which soldiers eat first. Repairs cost parts too, at the Repair Bay, from a Repair Truck and at the Armour Works.';
}

/** What the Army upkeep field says. */
function upkeepNote(setup: SkirmishSetup): string {
  if (!setup.industry || !setup.supply || !setup.territory || !setup.production) return 'Needs Advanced production on.';
  if (!setup.upkeep) return 'Off: an army costs nothing to keep once trained.';
  return 'On: every minute each soldier eats 2 food and each armed machine burns 2 fuel. Go short and they fire slower; two more minutes short and they start to desert. Your army is as big as your Farms and Fuel Wells can feed. For long games.';
}

/** What the Territory and workforce field says. */
function territoryNote(setup: SkirmishSetup): string {
  if (!setup.industry || !setup.supply) return 'Needs Industry and Supply lines on.';
  if (!setup.territory) return 'Off: build anywhere near your structures; every structure works.';
  return 'On: you build only inside your borders, which your yards, Depots and Watchtowers claim, and the nearer claim wins where borders meet. Refineries, Fuel Wells, Foundries, Barracks, War Factories, Helipads and Naval Yards need workers from your yards and Quarters; without a crew they stop.';
}

/** What the Supply lines field says. */
function supplyNote(setup: SkirmishSetup): string {
  if (!setup.industry) return 'Needs Industry on.';
  if (!setup.supply) return 'Off: every Refinery, Fuel Well and Foundry delivers wherever it stands.';
  return `On: Refineries, Fuel Wells and Foundries deliver only within ${SUPPLY_SERVE_RANGE} tiles of a Command Yard, Field Yard or Depot, and a Depot must stand within ${SUPPLY_LINK_RANGE} tiles of another linked to a yard. Cut off, a Refinery or Fuel Well holds its output on site and a Foundry stops. Lose a Depot and everything beyond it is cut.`;
}

/** What the Industry field says. */
function industryNote(setup: SkirmishSetup): string {
  if (!setup.industry) return 'Off: credits buy everything, as in the original game.';
  return `On: Fuel Wells pump fuel out of ore fields and Foundries smelt credits and fuel into alloys. Vehicles and ships cost ${Math.round(INDUSTRY_ALLOY_SHARE * 100)}% of their price in alloys, aircraft ${Math.round(INDUSTRY_ALLOY_SHARE * 100)}% in alloys and ${Math.round(INDUSTRY_AIR_FUEL_SHARE * 100)}% in fuel. Ore Haulers and infantry stay credits only. Every side starts with ${INDUSTRY_START_ALLOYS} alloys and ${INDUSTRY_START_FUEL} fuel.`;
}

/** What the Neutral sites field says each side gets at this map size. */
// round6:B begin. Heroes in free play: the Heroes field's note.
// round7:adaptive begin
/** What the Adaptive commander field does, for the note under it. */
function adaptiveNote(setup: SkirmishSetup): string {
  if (setup.adaptive === false) return 'The computer keeps to its usual play, whatever you field.';
  return 'On Normal and Hard the computer remembers what its scouts have seen of your forces, shifts its army toward what beats them, and changes its line of attack when you keep stopping it in the same place. Easy keeps to its usual play.';
}
// round7:adaptive end

/** What the Commander character field does (2026-11-28; src/sim/characters.ts). */
function charactersNote(setup: SkirmishSetup): string {
  if (setup.characters === false) return 'Off: every computer commander at a difficulty fights the same way, every battle.';
  return 'Each computer commander fights in one of five ways, drawn from the seed: Steady, Striker (early, light waves), Bulwark (dug in, late heavy sieges), Hunter (raids your haulers) or Builder (economy first, then large waves). Choose each commander below, or leave it drawn from the seed: then scout to find out which; you are told once it first attacks.';
}

/** What the Battlefield events field does (2026-11-28; src/sim/events.ts). */
function eventsNote(setup: SkirmishSetup): string {
  if (setup.events === false) return 'Off: nothing on the map changes during the battle.';
  return 'Every six to eight minutes from about the fifth: a supply drop near the middle (credits to the first unit there), an ore strike in each side\'s forward ground, or a relief column for whoever holds the central beacon for thirty seconds. Times and places come from the seed, and the computer races for them too.';
}

function heroesNote(setup: SkirmishSetup): string {
  if (setup.tech !== 'advanced') return 'Advanced tech only.';
  if (!setup.heroes) return 'The Spy, Commando, Engineer and Ace stay in the campaign.';
  const price = (['engineer', 'spy', 'commando', 'ace'] as HeroKind[]).map(k => `${UNITS[k].name.replace(/^The /, '')} ${HERO_RECRUIT_COST[k].toLocaleString('en-GB')}`);
  return `A ${BUILDINGS[HERO_ACADEMY].name} (after a Tech Centre) recruits the campaign's heroes, one of each: ${price.join(', ')} credits. A fallen hero can come back after ${HERO_REVIVE_TICKS / TICKS_PER_SECOND} seconds at half price. The computer recruits them too.`;
}
// round6:B end.

// round7:fortification begin. The Fortification field's note.
function fortificationNote(setup: SkirmishSetup, lines: boolean): string {
  if (!lines) return 'Development lines only.';
  if (!setup.fortification) return 'Five research lines. Structures stand as built.';
  return 'A sixth research line: tougher structures, shelters against blasts, then a choice between Counter-battery (enemy guns that fire on you are marked for your artillery) and Point Defence emplacements that shoot down shells, missiles and bombs.';
}
// round7:fortification end.

/** The Eras field's note (2026-11-29; src/sim/eras.ts). */
function erasNote(setup: SkirmishSetup, lines: boolean): string {
  if (!lines) return 'Development lines only.';
  if (!setup.eras) return 'Off: every line is open from the start.';
  return 'Research climbs four eras, Foundations to Information. Beside the lines runs an economy tree (ore, power, fuel, alloys, food, build speed, prices and upkeep), and at the door of each era you choose one of three paths, such as Free Market, Planned Economy or War Economy. A path closes the other two, and their techs, for the rest of the battle. The computer climbs the eras too.';
}

function sitesNote(setup: SkirmishSetup): string {
  if (!setup.sites) return 'No sites: ore is the only income.';
  const per = SITES_PER_SIDE[setup.size ?? 'standard'];
  const parts = SITE_KINDS.filter(k => per[k] > 0).map(k => `${per[k] === 1 ? 'an' : per[k]} ${SITES[k].name}${per[k] === 1 ? '' : 's'}`.replace(/^an (?=[^AEIOU])/, 'a '));
  const each = parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
  return `${each.charAt(0).toUpperCase()}${each.slice(1)} in every side's share of the map, neutral at the start. Infantry beside one for ten seconds take it.`;
}

/**
 * The skirmish's setup: map type (with a preview of each, drawn from the real generator and the
 * seed the battle will use), tech level, starting credits and ore. The lobby owns the values; the
 * battle is created from exactly what is shown here. It renders steps 2 to 4 of the lobby's
 * numbered skirmish orders (SetupStep); the lobby owns steps 1 and 5 around it.
 */

const STORE_KEY = 'fireline_setup';

/** What the lobby offers a player who has never chosen: the default setup at the lobby's default pace, sites on. */
const FIRST_SETUP: SkirmishSetup = { ...applyPace(DEFAULT_SETUP, LOBBY_DEFAULT_PACE), sites: true };

/**
 * The player's last setup, so the next battle starts from it. Per browser, and only a convenience.
 * A setup stored before game paces existed keeps its credits and ore and gets the lobby's default pace.
 */
export function readStoredSetup(): SkirmishSetup {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    // A new lobby: the default setup at the lobby's default pace, with sites on (the player asked for
    // bases to fight over); DEFAULT_SETUP keeps them off, because it also fills in setups saved
    // before sites existed.
    if (!raw) return FIRST_SETUP;
    const r = JSON.parse(raw) as Partial<SkirmishSetup>;
    const sides = r.sides === 3 || r.sides === 4 ? r.sides : 2;
    // Round 6: each seat's army and doctrine General, heroes and Generals, repaired exactly as the
    // server will (normaliseSetup), so the setup screens of workstreams A, B and C need not touch this.
    const r6 = normaliseSetup({ sides, factions: r.factions, heroes: r.heroes, generals: r.generals, generalPicks: r.generalPicks });
    return {
      map: r.map === 'random' || MAP_TYPES.includes(r.map as MapType) ? (r.map as SkirmishSetup['map']) : DEFAULT_SETUP.map,
      tech: r.tech === 'standard' || r.tech === 'advanced' ? r.tech : DEFAULT_SETUP.tech,
      credits: SETUP_CREDIT_CHOICES.includes(r.credits as number) ? (r.credits as number) : DEFAULT_SETUP.credits,
      ore: r.ore === 'poor' || r.ore === 'normal' || r.ore === 'rich' ? r.ore : DEFAULT_SETUP.ore,
      sides,
      mode: (r.sides === 3 || r.sides === 4) && (r.mode === 'teams' || r.mode === 'alone') ? r.mode : 'ffa',
      computerFocus: COMPUTER_FOCUS_ORDER.includes(r.computerFocus as ComputerFocus) ? (r.computerFocus as ComputerFocus) : 'normal',
      victory: r.victory === 'hold' ? 'hold' : 'conquest',
      // Survival (2026-12-10): kept as the player left it; normaliseSetup drops it off two sides.
      survival: r.survival === true,
      // The map editor's map (customMap.ts): kept only if it still passes every rule.
      ...(validCustom(r.custom) ? { custom: validCustom(r.custom)! } : {}),
      research: r.research === 'classic' || r.research === 'lines' ? r.research : DEFAULT_SETUP.research,
      // A setup stored before the merge with main kept the pace as `size` ('quick', 'long', 'epic'
      // read as the pace; 'standard' is ambiguous and reads as the map size, with the default pace).
      pace: GAME_PACE_ORDER.includes(r.pace as GamePace)
        ? (r.pace as GamePace)
        : GAME_PACE_ORDER.includes(r.size as unknown as GamePace) && !MAP_SIZES.includes(r.size as MapSize)
          ? (r.size as unknown as GamePace)
          : LOBBY_DEFAULT_PACE,
      size: MAP_SIZES.includes(r.size as MapSize) ? (r.size as MapSize) : 'standard',
      sites: r.sites !== false,
      // round7:fortification: on unless the player turned it off (a setup stored before round 7 gets it on).
      fortification: r.fortification !== false,
      factions: r6.factions,
      heroes: r6.heroes,
      generals: r6.generals,
      generalPicks: r6.generalPicks,
      // Doctrine Generals' command (fireline-heroes-design.md §5): kept as the player left it; normaliseSetup drops it without a doctrine.
      generalCommand: r.generalCommand === true,
      // heroes:F5. The command post: kept as the player left it; normaliseSetup drops it without Generals.
      commandPost: r.commandPost === true,
      industry: r.industry === true,
      supply: r.industry === true && r.supply === true,
      territory: r.industry === true && r.supply === true && r.territory === true,
      // round7:structures: on unless the player turned them off (a setup stored before them reads as on, the lobby's default).
      structureUpgrades: r.structureUpgrades !== false,
      strategicBuildings: r.strategicBuildings !== false,
      // round7:adaptive begin. On unless the player turned it off.
      adaptive: r.adaptive !== false,
      // round7:adaptive end.
      // Round 9: the sharper commander. No lobby field; on for every new skirmish.
      sharpCommander: true,
      // Faster aircraft (2026-12-25): no lobby field, on for every new skirmish.
      swiftAir: true,
      // Long-game plans (2026-12-12): no lobby field, on for every new skirmish. The remembered foe is
      // filled in by the lobby when the battle is created, from the player's past battles.
      longPlans: true,
      foe: null,
      // Commander characters and battlefield events (2026-11-28): on unless the player turned them off.
      characters: r.characters !== false,
      // Chosen commanders (2026-12-10): each seat's pick, repaired as the server will.
      commanders: normaliseSetup({ sides, characters: true, commanders: r.commanders }).commanders,
      events: r.events !== false,
      // High tiers (2026-11-28): on unless the player turned them off.
      highTiers: r.highTiers !== false,
      // Air Command (round 9): on unless the player turned it off.
      airCommand: r.airCommand !== false,
      // Infantry Command (round 10): on unless the player turned it off.
      infantryCommand: r.infantryCommand !== false,
      // Armour Command (round 11): on unless the player turned it off.
      armourCommand: r.armourCommand !== false,
      // Naval Command (round 12): likewise.
      navalCommand: r.navalCommand !== false,
      // The era tree (2026-11-29): the player's choice when stored, else its pace card's (on at Long and Epic).
      eras: typeof r.eras === 'boolean' ? r.eras : GAME_PACES[GAME_PACE_ORDER.includes(r.pace as GamePace) ? (r.pace as GamePace) : LOBBY_DEFAULT_PACE].preset.eras,
      production: r.industry === true && r.supply === true && r.territory === true && r.production === true,
      upkeep: r.industry === true && r.supply === true && r.territory === true && r.production === true && r.upkeep === true,
      seasons: r.industry === true && r.supply === true && r.territory === true && r.production === true && r.upkeep === true && r.seasons === true,
      chains: r.industry === true && r.supply === true && r.territory === true && r.production === true && r.chains === true,
    };
  } catch {
    return FIRST_SETUP;
  }
}

export function storeSetup(s: SkirmishSetup): void {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(s));
  } catch {
    /* Blocked storage: the next battle starts from the defaults. */
  }
}

const SEED_WORDS = ['ridge', 'ford', 'ember', 'quarry', 'harrow', 'cinder', 'basalt', 'marsh', 'outpost', 'flint', 'causeway', 'gorge'];

/** A fresh seed for a battle the player has not named one for. Shown, so the map can be drawn again. */
export function freshSeed(): string {
  return `${SEED_WORDS[Math.floor(Math.random() * SEED_WORDS.length)]}-${1000 + Math.floor(Math.random() * 9000)}`;
}

/** The seed text exactly as createInitialState will read it. */
const seedNumber = (text: string) => seedFromString(text.trim().slice(0, 64));

export const ORE_TEXT: Record<OreLevel, { name: string; text: string }> = {
  poor: { name: 'Poor', text: 'Thin fields: every hauler trip counts, and expansions matter early.' },
  normal: { name: 'Normal', text: 'The standard amount.' },
  rich: { name: 'Rich', text: 'Denser, wider fields: bigger armies, sooner.' },
};

const nameOf = (k: BuildingKind | UnitKind) => (k in BUILDINGS ? BUILDINGS[k as BuildingKind].name : UNITS[k as UnitKind].name);
/** What advanced tech adds, from the menus, so the list cannot drift from the rules. */
// The recruits behind their own options (the Academy and its heroes, the field General) are named
// only when those options are on (techText), never as part of advanced tech itself.
const ADVANCED_STRUCTURES = BUILD_MENU.filter(k => !STANDARD_TECH.includes(k) && k !== HERO_ACADEMY).map(nameOf);
const ADVANCED_UNITS = [...INFANTRY_MENU, ...VEHICLE_MENU].filter(k => !STANDARD_TECH.includes(k) && !UNITS[k].hero && k !== 'general').map(nameOf);
const ADVANCED_POWERS = (Object.entries(SKIRMISH_POWERS) as [SupportPower, BuildingKind][]).map(
  ([p, b]) => `${POWERS[p].name} (${BUILDINGS[b].name})`,
);

const list = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);

export const TECH_TEXT: Record<TechLevel, { name: string; text: string }> = {
  standard: { name: 'Standard', text: 'The original six structures and six units. No support powers.' },
  advanced: {
    name: 'Advanced',
    text: `Adds the ${list(ADVANCED_UNITS)}; the ${list(ADVANCED_STRUCTURES)}; and support powers that come with structures: ${list(ADVANCED_POWERS)}. The enemy has them too.`,
  },
};

/**
 * A tech level's description for this setup (round 6 integration): advanced tech names the Command
 * Academy and its heroes only with Heroes on, and the field General only with Generals on. Without a
 * setup (How to play), it says what each option adds.
 */
export function techText(t: TechLevel, setup?: Pick<SkirmishSetup, 'heroes' | 'generals'>): string {
  const base = TECH_TEXT[t].text;
  if (t !== 'advanced') return base;
  const academy = BUILDINGS[HERO_ACADEMY].name;
  const general = UNITS.general.name;
  if (!setup) return `${base} With Heroes on, a ${academy} recruits the campaign's heroes; with Generals on, each side may field a ${general}.`;
  const more = [setup.heroes ? `a ${academy} to recruit the campaign's heroes` : '', setup.generals ? `a field ${general}` : ''].filter(Boolean);
  return more.length ? `${base} This battle also has ${list(more)}.` : base;
}
export const RESEARCH_TEXT: Record<ResearchMode, { name: string; text: string }> = {
  classic: { name: 'Classic', text: 'Five upgrades from the Research Lab, one at a time.' },
  lines: {
    name: 'Development lines',
    text: 'Five lines of three marks each, a doctrine to choose at the top of every line, and modules for your vehicles. The enemy researches them too.',
  },
};

export default function SkirmishSetupPanel({
  value,
  onChange,
  seedText,
  seedSlot,
}: {
  value: SkirmishSetup;
  onChange: (v: SkirmishSetup) => void;
  /** The seed the battle will be created with (typed, or the lobby's fresh one). */
  seedText: string;
  /** The lobby's seed field, shown at the head of the Battlefield step since the seed draws the maps. */
  seedSlot?: ReactNode;
}) {
  // Six maps take a few tens of milliseconds: wait for the typing to settle before drawing them.
  const [settled, setSettled] = useState(seedText);
  useEffect(() => {
    const t = window.setTimeout(() => setSettled(seedText), 250);
    return () => window.clearTimeout(t);
  }, [seedText]);
  const seed = seedNumber(settled);
  const maps = useMemo(() => {
    const out = {} as Record<MapType, GeneratedMap>;
    for (const t of MAP_TYPES) out[t] = generateSkirmishMap(seed, t, value.ore, value.sides, value.size ?? 'standard');
    return out;
  }, [seed, value.ore, value.sides, value.size]);
  // The battle places sites from its own seed (rngSeed), which is this same number.
  const siteMarks = useMemo(() => {
    const out = {} as Record<MapType, SiteSpot[]>;
    for (const t of MAP_TYPES) {
      out[t] = value.sites ? siteSpots(maps[t], { size: value.size ?? 'standard' }, seed) : [];
      // The Island map's Arsenal stands whether or not sites are on.
      const a = arsenalSpot(maps[t], t);
      if (a) out[t] = [...out[t], { kind: 'arsenal', ...a }];
    }
    return out;
  }, [maps, seed, value.sites, value.size]);
  const drawn = randomMapType(seed);
  const set = (patch: Partial<SkirmishSetup>) => onChange({ ...value, ...patch });

  const lines = value.tech === 'advanced' && value.research === 'lines';

  return (
    <>
      <SetupStep n={2} title="Battlefield" hint="The seed draws the ground; pick the kind of country to fight over.">
        {seedSlot}
        <div className="fl-maps" role="radiogroup" aria-label="Battlefield">
          {(['random', ...MAP_TYPES] as SkirmishSetup['map'][]).map((t, i) => {
            const type = t === 'random' ? drawn : t;
            return (
              <button
                key={t}
                type="button"
                role="radio"
                className="fl-map"
                aria-checked={value.map === t}
                data-testid={`map-${t}`}
                onClick={() => set({ map: t })}
              >
                <span className="fl-map-sheet">
                  <span className="fl-map-sheet-id" aria-hidden="true">
                    Sheet {String(i + 1).padStart(2, '0')}
                  </span>
                  <MapThumb map={maps[type]} sites={siteMarks[type]} label={`${t === 'random' ? 'Random: ' : ''}${MAP_TYPE_NAMES[type]} map preview`} />
                  <span className="fl-map-north" aria-hidden="true">N</span>
                </span>
                <span className="fl-map-name">{t === 'random' ? 'Random' : MAP_TYPE_NAMES[t]}</span>
                <span className="fl-map-blurb">
                  {t === 'random' ? `Any of the first ${COUNT_WORDS[RANDOM_MAP_TYPES.length] ?? RANDOM_MAP_TYPES.length}, chosen by the seed. This one draws ${MAP_TYPE_NAMES[drawn]}.` : value.sides > 2 ? MAP_TYPE_BLURBS_SIDES[t] : MAP_TYPE_BLURBS[t]}
                </span>
              </button>
            );
          })}
        </div>
        <p className="fl-setup-note">
          {value.sides === 2
            ? "Previews show the real map for this seed: your base is blue, the enemy's red, ore gold. Every map is mirrored, so both sides start with the same ground and the same ore."
            : `Previews show the real map for this seed: each base in its side's colour, yours blue, ore gold. Every base's share of the map is the same share turned round the centre, so every side starts with ${value.sides === 4 ? 'the same' : 'close to the same'} ground and ore.`}
          {value.sites ? ' Grey diamonds are the neutral sites any side can capture.' : ''}
        </p>
        <CustomMapField value={value} onPick={custom => set({ custom })} />
      </SetupStep>

      <SetupStep n={3} title="Forces" hint="Who takes the field, and with what.">
        <div className="fl-setup-row">
          <div className="fl-setup-field">
            <Label>Sides</Label>
            <div className="fl-seg" role="radiogroup" aria-label="Sides">
              {SIDE_COUNTS.map(n => (
                <button key={n} type="button" role="radio" aria-checked={value.sides === n} data-testid={`sides-${n}`} onClick={() => set({ sides: n, mode: n === 2 ? 'ffa' : value.mode })}>
                  {n}
                </button>
              ))}
            </div>
            <p className="fl-setup-note">{value.sides === 2 ? 'You against one computer commander.' : `You and ${value.sides - 1} computer commanders, on a larger map.`}</p>
          </div>
          {value.sides > 2 && (
            <div className="fl-setup-field">
              <Label>Mode</Label>
              <div className="fl-seg" role="radiogroup" aria-label="Mode">
                {(['ffa', 'teams', 'alone'] as SideMode[]).map(m => (
                  <button key={m} type="button" role="radio" aria-checked={value.mode === m} data-testid={`mode-${m}`} onClick={() => set({ mode: m })}>
                    {MODE_NAMES[m]}
                  </button>
                ))}
              </div>
              <p className="fl-setup-note">{MODE_TEXT[value.sides === 4 ? 4 : 3][value.mode]}</p>
            </div>
          )}
          {value.sides > 2 && value.mode === 'ffa' && (
            <div className="fl-setup-field">
              <Label>Computer focus</Label>
              <div className="fl-seg" role="radiogroup" aria-label="Computer focus">
                {COMPUTER_FOCUS_ORDER.map(f => (
                  <button key={f} type="button" role="radio" aria-checked={value.computerFocus === f} data-testid={`focus-${f}`} onClick={() => set({ computerFocus: f })}>
                    {COMPUTER_FOCUS_TEXT[f].name}
                  </button>
                ))}
              </div>
              <p className="fl-setup-note">{COMPUTER_FOCUS_TEXT[value.computerFocus].text}</p>
            </div>
          )}
        </div>
        <SideLine setup={value} />

        <div className="fl-setup-field">
          <Label>Tech level</Label>
          <div className="fl-levels" role="radiogroup" aria-label="Tech level">
            {(['standard', 'advanced'] as TechLevel[]).map(t => (
              <button key={t} type="button" role="radio" className="fl-level" aria-checked={value.tech === t} data-testid={`tech-${t}`} onClick={() => set({ tech: t })}>
                <span className="fl-level-name">{TECH_TEXT[t].name}</span>
                <span className="fl-level-facts">{techText(t, value)}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="fl-setup-field" data-testid="setup-research">
          <Label>Research</Label>
          {/* Standard tech keeps the stored choice, so switching back to advanced restores it. */}
          <div className="fl-levels" role="radiogroup" aria-label="Research" aria-disabled={value.tech === 'standard' || undefined}>
            {(['classic', 'lines'] as ResearchMode[]).map(r => (
              <button
                key={r}
                type="button"
                role="radio"
                className="fl-level"
                aria-checked={value.tech === 'advanced' && value.research === r}
                disabled={value.tech === 'standard'}
                data-testid={`setup-research-${r}`}
                onClick={() => set({ research: r })}
              >
                <span className="fl-level-name">{RESEARCH_TEXT[r].name}</span>
                <span className="fl-level-facts">{RESEARCH_TEXT[r].text}</span>
              </button>
            ))}
          </div>
          {value.tech === 'standard' && <p className="fl-setup-note">Advanced tech only.</p>}
        </div>
        {/* round7:fortification begin. The Fortification line (Off, On; greyed without development lines). */}
        <div className="fl-setup-field" data-testid="setup-fortification" data-disabled={lines ? '0' : '1'}>
          <Label>Fortification</Label>
          <div className="fl-seg" role="radiogroup" aria-label="Fortification">
            {[false, true].map(on => (
              <button
                key={on ? 'on' : 'off'}
                type="button"
                role="radio"
                aria-checked={lines && !!value.fortification === on}
                disabled={!lines}
                data-testid={`fortification-${on ? 'on' : 'off'}`}
                onClick={() => set({ fortification: on })}
              >
                {on ? 'On' : 'Off'}
              </button>
            ))}
          </div>
          <p className="fl-setup-note">{fortificationNote(value, lines)}</p>
        </div>
        {/* round7:fortification end. */}
        {/* The era tree (2026-11-29; src/sim/eras.ts): Off, On; greyed without development lines. */}
        <div className="fl-setup-field" data-testid="setup-eras" data-disabled={lines ? '0' : '1'}>
          <Label>Eras</Label>
          <div className="fl-seg" role="radiogroup" aria-label="Eras">
            {[false, true].map(on => (
              <button
                key={on ? 'on' : 'off'}
                type="button"
                role="radio"
                aria-checked={lines && !!value.eras === on}
                disabled={!lines}
                data-testid={`eras-${on ? 'on' : 'off'}`}
                onClick={() => set({ eras: on })}
              >
                {on ? 'On' : 'Off'}
              </button>
            ))}
          </div>
          <p className="fl-setup-note">{erasNote(value, lines)}</p>
        </div>
        {/* round6:A begin. Two armies (fireline-round6-design.md): the Army row, one choice per seat, goes below. */}
        <ArmyField value={value} onPick={factions => set({ factions })} />
        {/* round6:A end. */}
        {/* round6:B begin. Heroes in free play: the Heroes field (Off, On; greyed on standard tech) goes below. */}
        <div className="fl-setup-field" data-disabled={value.tech === 'advanced' ? '0' : '1'}>
          <Label>Heroes</Label>
          <div className="fl-seg" role="radiogroup" aria-label="Heroes">
            {[false, true].map(on => (
              <button
                key={on ? 'on' : 'off'}
                type="button"
                role="radio"
                aria-checked={!!value.heroes === on}
                disabled={value.tech !== 'advanced'}
                data-testid={`heroes-${on ? 'on' : 'off'}`}
                onClick={() => set({ heroes: on })}
              >
                {on ? 'On' : 'Off'}
              </button>
            ))}
          </div>
          <p className="fl-setup-note">{heroesNote(value)}</p>
        </div>
        {/* round6:B end. */}
        {/* round6:C begin. Generals: the doctrine General per seat and the Generals field (Off, On) go below. */}
        <GeneralsSetup value={value} set={set} />
        {/* round6:C end. */}
        {/* round7:structures begin. Structure upgrades and strategic structures (greyed on standard tech). */}
        <StructuresSetup value={value} set={set} />
        {/* round7:structures end. */}
        {/* round7:adaptive begin. The adaptive commander (fireline-round7-adaptive.md): Off, On. */}
        <div className="fl-setup-field">
          <Label>Adaptive commander</Label>
          <div className="fl-seg" role="radiogroup" aria-label="Adaptive commander">
            {[false, true].map(on => (
              <button
                key={on ? 'on' : 'off'}
                type="button"
                role="radio"
                aria-checked={(value.adaptive !== false) === on}
                data-testid={`adaptive-${on ? 'on' : 'off'}`}
                onClick={() => set({ adaptive: on })}
              >
                {on ? 'On' : 'Off'}
              </button>
            ))}
          </div>
          <p className="fl-setup-note">{adaptiveNote(value)}</p>
        </div>
        {/* round7:adaptive end. */}
        {/* Commander character (2026-11-28; src/sim/characters.ts): Fixed, Varied. */}
        <div className="fl-setup-field" data-testid="characters-field">
          <Label>Commander character</Label>
          <div className="fl-seg" role="radiogroup" aria-label="Commander character">
            {[false, true].map(on => (
              <button
                key={on ? 'on' : 'off'}
                type="button"
                role="radio"
                aria-checked={(value.characters !== false) === on}
                data-testid={`characters-${on ? 'on' : 'off'}`}
                onClick={() => set({ characters: on })}
              >
                {on ? 'Varied' : 'Fixed'}
              </button>
            ))}
          </div>
          <p className="fl-setup-note">{charactersNote(value)}</p>
        </div>
        {value.characters !== false && <CommanderField value={value} onPick={commanders => set({ commanders })} />}
      </SetupStep>

      <SetupStep n={4} title="Terms of engagement" hint="How long a battle runs, money, ore, room to manoeuvre and ground worth taking.">
        <div className="fl-setup-field">
          <Label>Game size</Label>
          {/* Customise sets the pace alone: credits, ore and map size stay as the player set them. */}
          <div className="fl-seg" role="radiogroup" aria-label="Game size">
            {GAME_PACE_ORDER.map(k => (
              <button key={k} type="button" role="radio" aria-checked={value.pace === k} data-testid={`setup-size-${k}`} onClick={() => set({ pace: k })}>
                {GAME_PACES[k].name}
              </button>
            ))}
          </div>
          <p className="fl-setup-note" data-testid="setup-size-note">
            {GAME_PACES[value.pace].tagline}
            {lines ? ` Research: ${researchPaceText(value.pace).toLowerCase()}.` : ''}
          </p>
        </div>
        <div className="fl-setup-row fl-setup-terms">
          <div className="fl-setup-field">
            <Label>Starting credits</Label>
            <div className="fl-seg" role="radiogroup" aria-label="Starting credits">
              {SETUP_CREDIT_CHOICES.map(c => (
                <button key={c} type="button" role="radio" aria-checked={value.credits === c} data-testid={`credits-${c}`} onClick={() => set({ credits: c })}>
                  {c.toLocaleString('en-GB')}
                </button>
              ))}
            </div>
            <p className="fl-setup-note">
              {value.sides === 3 && value.mode === 'teams'
                ? `Every side starts with the same, except the ${SIDE_NAMES[1]}, alone against two, which starts with ${LONE_SIDE_CREDITS} times as much.`
                : value.sides > 2 && value.mode === 'alone'
                ? `Every computer starts with the same. You, alone against ${value.sides - 1}, start with ${LONE_SIDE_CREDITS} times as much.`
                : value.sides === 2
                  ? 'Both sides start with the same.'
                  : 'Every side starts with the same.'}
            </p>
          </div>
          <div className="fl-setup-field">
            <Label>Ore</Label>
            <div className="fl-seg" role="radiogroup" aria-label="Ore">
              {(['poor', 'normal', 'rich'] as OreLevel[]).map(o => (
                <button key={o} type="button" role="radio" aria-checked={value.ore === o} data-testid={`ore-${o}`} onClick={() => set({ ore: o })}>
                  {ORE_TEXT[o].name}
                </button>
              ))}
            </div>
            <p className="fl-setup-note">{ORE_TEXT[value.ore].text}</p>
          </div>
          {/* round5:B. Larger maps (fireline-round5-design.md): the Map size field goes on the line below. */}
          <MapSizeField value={value} onPick={size => set({ size })} />
          {/* round5:D. Neutral sites (fireline-round5-design.md): the Neutral sites field goes on the line below. */}
          <div className="fl-setup-field">
            <Label>Neutral sites</Label>
            <div className="fl-seg" role="radiogroup" aria-label="Neutral sites">
              {[false, true].map(on => (
                <button key={on ? 'on' : 'off'} type="button" role="radio" aria-checked={!!value.sites === on} data-testid={`sites-${on ? 'on' : 'off'}`} onClick={() => set({ sites: on })}>
                  {on ? 'On' : 'Off'}
                </button>
              ))}
            </div>
            <p className="fl-setup-note">{sitesNote(value)}</p>
          </div>
          {/* Victory (2026-11-27): conquest, or holding the neutral sites (src/sim/victory.ts). */}
          <div className="fl-setup-field" data-testid="victory-field">
            <Label>Victory</Label>
            <div className="fl-seg" role="radiogroup" aria-label="Victory">
              {(['conquest', 'hold', 'survival'] as const).map(v => {
                const current = value.survival && value.sides === 2 ? 'survival' : value.sites && value.victory === 'hold' ? 'hold' : 'conquest';
                return (
                  <button
                    key={v}
                    type="button"
                    role="radio"
                    aria-checked={current === v}
                    disabled={(v === 'hold' && !value.sites) || (v === 'survival' && value.sides !== 2)}
                    data-testid={`victory-${v}`}
                    onClick={() => set(v === 'survival' ? { survival: true, victory: 'conquest' } : { survival: false, victory: v })}
                  >
                    {v === 'conquest' ? 'Conquest' : v === 'hold' ? 'Hold ground' : 'Survival'}
                  </button>
                );
              })}
            </div>
            <p className="fl-setup-note">
              {value.survival && value.sides === 2
                ? 'Survival: no enemy base. Waves come from the edges of the map from the third minute, larger and heavier each time and from more directions as they go on, until your base falls. Your score is the time you held, plus a minute for every wave broken, and each broken wave pays a reward.'
                : !value.sites
                  ? 'Conquest: destroy every enemy structure. Hold ground needs Neutral sites on; Survival needs two sides.'
                  : value.victory === 'hold'
                    ? `Hold ground: every site you hold scores a point a minute; the first side to ${HOLD_POINTS_PER_SITE} points for every site on the map wins. Destroying every enemy structure still wins outright.`
                    : 'Conquest: destroy every enemy structure.'}
            </p>
          </div>
          {/* Battlefield events (2026-11-28; src/sim/events.ts): Off, On. */}
          <div className="fl-setup-field" data-testid="events-field">
            <Label>Battlefield events</Label>
            <div className="fl-seg" role="radiogroup" aria-label="Battlefield events">
              {[false, true].map(on => (
                <button
                  key={on ? 'on' : 'off'}
                  type="button"
                  role="radio"
                  aria-checked={(value.events !== false) === on}
                  data-testid={`events-${on ? 'on' : 'off'}`}
                  onClick={() => set({ events: on })}
                >
                  {on ? 'On' : 'Off'}
                </button>
              ))}
            </div>
            <p className="fl-setup-note">{eventsNote(value)}</p>
          </div>
          {/* Industry (2026-11-21): fuel and alloys beside credits (src/sim/industry.ts). */}
          <div className="fl-setup-field" data-testid="industry-field">
            <Label>Industry</Label>
            <div className="fl-seg" role="radiogroup" aria-label="Industry">
              {[false, true].map(on => (
                <button key={on ? 'on' : 'off'} type="button" role="radio" aria-checked={!!value.industry === on} data-testid={`industry-${on ? 'on' : 'off'}`} onClick={() => set({ industry: on })}>
                  {on ? 'On' : 'Off'}
                </button>
              ))}
            </div>
            <p className="fl-setup-note">{industryNote(value)}</p>
          </div>
          {/* Supply lines (2026-11-21): phase 2, needs industry (src/sim/supply.ts). */}
          <div className="fl-setup-field" data-testid="supply-field">
            <Label>Supply lines</Label>
            <div className="fl-seg" role="radiogroup" aria-label="Supply lines">
              {[false, true].map(on => (
                <button
                  key={on ? 'on' : 'off'}
                  type="button"
                  role="radio"
                  aria-checked={!!value.industry && !!value.supply === on}
                  disabled={!value.industry && on}
                  data-testid={`supply-${on ? 'on' : 'off'}`}
                  onClick={() => set({ supply: on })}
                >
                  {on ? 'On' : 'Off'}
                </button>
              ))}
            </div>
            <p className="fl-setup-note">{supplyNote(value)}</p>
          </div>
          {/* Territory and workforce (2026-11-21): phase 3, needs supply lines (src/sim/territory.ts). */}
          <div className="fl-setup-field" data-testid="territory-field">
            <Label>Territory and workforce</Label>
            <div className="fl-seg" role="radiogroup" aria-label="Territory and workforce">
              {[false, true].map(on => (
                <button
                  key={on ? 'on' : 'off'}
                  type="button"
                  role="radio"
                  aria-checked={!!value.industry && !!value.supply && !!value.territory === on}
                  disabled={!(value.industry && value.supply) && on}
                  data-testid={`territory-${on ? 'on' : 'off'}`}
                  onClick={() => set({ territory: on })}
                >
                  {on ? 'On' : 'Off'}
                </button>
              ))}
            </div>
            <p className="fl-setup-note">{territoryNote(value)}</p>
          </div>
          {/* Advanced production (2026-11-22): phase 4, needs territory (src/sim/production.ts). */}
          <div className="fl-setup-field" data-testid="production-field">
            <Label>Advanced production</Label>
            <div className="fl-seg" role="radiogroup" aria-label="Advanced production">
              {[false, true].map(on => (
                <button
                  key={on ? 'on' : 'off'}
                  type="button"
                  role="radio"
                  aria-checked={!!(value.industry && value.supply && value.territory) && !!value.production === on}
                  disabled={!(value.industry && value.supply && value.territory) && on}
                  data-testid={`production-${on ? 'on' : 'off'}`}
                  onClick={() => set({ production: on })}
                >
                  {on ? 'On' : 'Off'}
                </button>
              ))}
            </div>
            <p className="fl-setup-note">{productionNote(value)}</p>
          </div>
          {/* Production chains (2026-12-18): needs advanced production (src/sim/chains.ts). */}
          <div className="fl-setup-field" data-testid="chains-field">
            <Label>Production chains</Label>
            <div className="fl-seg" role="radiogroup" aria-label="Production chains">
              {[false, true].map(on => (
                <button
                  key={on ? 'on' : 'off'}
                  type="button"
                  role="radio"
                  aria-checked={!!(value.industry && value.supply && value.territory && value.production) && !!value.chains === on}
                  disabled={!(value.industry && value.supply && value.territory && value.production) && on}
                  data-testid={`chains-${on ? 'on' : 'off'}`}
                  onClick={() => set({ chains: on })}
                >
                  {on ? 'On' : 'Off'}
                </button>
              ))}
            </div>
            <p className="fl-setup-note">{chainsNote(value)}</p>
          </div>
          {/* Army upkeep (2026-11-27): needs advanced production (src/sim/upkeep.ts). */}
          <div className="fl-setup-field" data-testid="upkeep-field">
            <Label>Army upkeep</Label>
            <div className="fl-seg" role="radiogroup" aria-label="Army upkeep">
              {[false, true].map(on => (
                <button
                  key={on ? 'on' : 'off'}
                  type="button"
                  role="radio"
                  aria-checked={!!(value.industry && value.supply && value.territory && value.production) && !!value.upkeep === on}
                  disabled={!(value.industry && value.supply && value.territory && value.production) && on}
                  data-testid={`upkeep-${on ? 'on' : 'off'}`}
                  onClick={() => set({ upkeep: on })}
                >
                  {on ? 'On' : 'Off'}
                </button>
              ))}
            </div>
            <p className="fl-setup-note">{upkeepNote(value)}</p>
          </div>
          {/* Seasons and spoilage (2026-11-27): needs army upkeep (src/sim/seasons.ts). */}
          <div className="fl-setup-field" data-testid="seasons-field">
            <Label>Seasons and spoilage</Label>
            <div className="fl-seg" role="radiogroup" aria-label="Seasons and spoilage">
              {[false, true].map(on => (
                <button
                  key={on ? 'on' : 'off'}
                  type="button"
                  role="radio"
                  aria-checked={!!(value.industry && value.supply && value.territory && value.production && value.upkeep) && !!value.seasons === on}
                  disabled={!(value.industry && value.supply && value.territory && value.production && value.upkeep) && on}
                  data-testid={`seasons-${on ? 'on' : 'off'}`}
                  onClick={() => set({ seasons: on })}
                >
                  {on ? 'On' : 'Off'}
                </button>
              ))}
            </div>
            <p className="fl-setup-note">{seasonsNote(value)}</p>
          </div>
        </div>
      </SetupStep>
    </>
  );
}

/**
 * One numbered step of the skirmish orders. The lobby lists them in an <ol>, so each is an <li>:
 * a numbered marker on a rail down the left, then the step's title, a line of guidance and its fields.
 */
export function SetupStep({ n, title, hint, children }: { n: number; title: string; hint?: string; children: ReactNode }) {
  return (
    <li className="fl-step">
      <span className="fl-step-mark" aria-hidden="true">
        {n}
      </span>
      <div className="fl-step-body">
        <div className="fl-step-head">
          <h3 className="fl-step-title">{title}</h3>
          {hint && <p className="fl-step-hint">{hint}</p>}
        </div>
        {children}
      </div>
    </li>
  );
}

/** Round 5: the map's size, each with its tiles for this many sides and how long a battle runs. */
function MapSizeField({ value, onPick }: { value: SkirmishSetup; onPick: (size: MapSize) => void }) {
  const size = value.size ?? 'standard';
  // Round two: the Expanse is drawn wider than other maps of its size (EXPANSE_SCALE).
  const tiles = mapTilesOf(size, value.sides, value.map);
  return (
    <div className="fl-setup-field">
      <Label>Map size</Label>
      <div className="fl-seg" role="radiogroup" aria-label="Map size">
        {MAP_SIZES.map(z => (
          <button key={z} type="button" role="radio" aria-checked={size === z} data-testid={`size-${z}`} onClick={() => onPick(z)}>
            {MAP_SIZE_NAMES[z]}
          </button>
        ))}
      </div>
      <p className="fl-setup-note" data-testid="size-note">
        {tiles} by {tiles} tiles for {value.sides} sides. {MAP_SIZE_BLURBS[size]}
      </p>
    </div>
  );
}

const MODE_NAMES: Record<SideMode, string> = { ffa: 'Free for all', teams: 'Teams', alone: 'All against you' };

const MODE_TEXT: Record<3 | 4, Record<SideMode, string>> = {
  3: {
    ffa: 'Every side for itself. You win when every other side is out.',
    teams: 'Two against one: you and an ally against a commander with more starting credits.',
    alone: 'Both computers on one team against you. They never fight each other and they help each other when you attack.',
  },
  4: {
    ffa: 'Every side for itself. You win when every other side is out.',
    teams: 'Two against two: you and the ally beside you against the two across the map.',
    alone: 'All three computers on one team against you. They never fight each other and they help each other when you attack.',
  },
};

/** Who is in the battle and whose team each is on, every side named in its colour. */
function SideLine({ setup }: { setup: SkirmishSetup }) {
  if (setup.sides === 2) return null;
  const teams = teamsFor(setup.sides, setup.mode);
  const name = (o: Owner) => (
    <strong key={o} style={{ color: UI.side[o] }}>
      {SIDE_NAMES[o]}
      {o === 0 ? ' (you)' : ''}
    </strong>
  );
  const sidesList = (Array.from({ length: setup.sides }, (_, i) => i) as Owner[]);
  const join = (os: Owner[]) =>
    os.flatMap((o, i) => [i === 0 ? '' : i === os.length - 1 ? ' and ' : ', ', name(o)]);
  if (setup.mode === 'ffa')
    return (
      <p className="fl-setup-note fl-side-line" data-testid="side-line">
        Every side for itself: {join(sidesList)}.
      </p>
    );
  if (setup.mode === 'alone')
    return (
      <p className="fl-setup-note fl-side-line" data-testid="side-line">
        You alone against {join(sidesList.slice(1))}.
      </p>
    );
  const ours = sidesList.filter(o => teams[o] === teams[0]);
  const theirs = sidesList.filter(o => teams[o] !== teams[0]);
  return (
    <p className="fl-setup-note fl-side-line" data-testid="side-line">
      Your team: {join(ours)}. Against you: {join(theirs)}.
    </p>
  );
}

/**
 * Pixels per tile in a map preview: 2 for the 64-tile map, 1.5 for 80 and 96, and on the larger
 * maps of round 5 whatever keeps the preview about 144 pixels across.
 */
/**
 * The map editor's maps (2026-12-10): a two-sided standard battle can be fought on one of the
 * player's own maps instead of the seed's. The battlefield chosen above then sets only the look.
 */
function CustomMapField({ value, onPick }: { value: SkirmishSetup; onPick: (m: SkirmishSetup['custom']) => void }) {
  const saved = useMemo(() => readMaps(), []);
  const eligible = value.sides === 2 && (value.size ?? 'standard') === 'standard' && !value.grand;
  const current = value.custom;
  const preview = useMemo(() => (current ? toGenerated(current) : null), [current]);
  const known = current ? saved.find(m => m.tiles === current.tiles && m.ore === current.ore && m.start.x === current.start.x && m.start.y === current.start.y) : undefined;
  if (!eligible) {
    return current ? (
      <p className="fl-setup-note" data-testid="custom-map-off">
        Your map "{current.name}" is set aside: it plays only with two sides at standard size.
      </p>
    ) : null;
  }
  return (
    <div className="fl-custom-map" data-testid="custom-map">
      <SelectField
        label="Your own map"
        value={current ? known?.id ?? 'current' : ''}
        onChange={e => {
          const v = e.target.value;
          if (!v) onPick(undefined);
          else if (v !== 'current') {
            const m = saved.find(x => x.id === v);
            if (m) onPick(asSpec(m));
          }
        }}
        data-testid="custom-map-pick"
      >
        <option value="">None: the battlefield above</option>
        {current && !known && <option value="current">{current.name}</option>}
        {saved.map(m => (
          <option key={m.id} value={m.id}>
            {m.name}
          </option>
        ))}
      </SelectField>
      {preview && current && <MapThumb map={preview} sites={[]} label={`${current.name}: your map, preview`} />}
      <p className="fl-setup-note">
        {current
          ? `This battle is fought on "${current.name}". The battlefield type above sets only the look of the ground, and the ore setting does not apply.`
          : saved.length
            ? 'Pick one of the maps you made in the editor, or keep the seed\'s.'
            : 'Paint your own battlefield in the map editor; it appears here once saved.'}{' '}
        <Link to={known ? `/editor/${known.id}` : '/editor'} data-testid="open-editor">
          Open the map editor
        </Link>
      </p>
    </div>
  );
}

const thumbScale = (w: number): number => (w <= 64 ? 2 : Math.min(1.5, 144 / w));

/** A map drawn small: the terrain, the ore and both Command Yards. Canvas paint, so hex is fine here. */
function MapThumb({ map, label, sites }: { map: GeneratedMap; label: string; sites: SiteSpot[] }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const S = thumbScale(map.w);
    const ctx = c.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(paintMiniTerrain(map.tiles, map.w, map.h), 0, 0, map.w * S, map.h * S);
    ctx.fillStyle = '#d9b23a';
    for (let k = 0; k < map.ore.length; k++) {
      if (map.ore[k] > 0) ctx.fillRect((k % map.w) * S, ((k / map.w) | 0) * S, S, S);
    }
    map.starts.forEach((st, owner) => {
      const team = TEAM[owner as Owner];
      ctx.fillStyle = team.main;
      ctx.fillRect(st.x * S - 2, st.y * S - 2, 3 * S + 4, 3 * S + 4);
      ctx.strokeStyle = team.light;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(st.x * S - 2.5, st.y * S - 2.5, 3 * S + 5, 3 * S + 5);
    });
    // Neutral sites: a grey diamond with a light rim, each at the centre of its footprint.
    for (const p of sites) {
      const cx = (p.x + SITES[p.kind].w / 2) * S;
      const cy = (p.y + SITES[p.kind].h / 2) * S;
      const r = Math.max(2.5, S * 1.4) * (p.kind === 'arsenal' ? 1.8 : 1);
      ctx.beginPath();
      ctx.moveTo(cx, cy - r);
      ctx.lineTo(cx + r, cy);
      ctx.lineTo(cx, cy + r);
      ctx.lineTo(cx - r, cy);
      ctx.closePath();
      ctx.fillStyle = SITE_ART.neutral;
      ctx.fill();
      ctx.strokeStyle = SITE_ART.neutralLight;
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }, [map, sites]);
  const S = thumbScale(map.w);
  return <canvas ref={ref} width={map.w * S} height={map.h * S} className="fl-map-thumb" role="img" aria-label={label} />;
}
