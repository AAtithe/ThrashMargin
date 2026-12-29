/**
 * Every number the battle runs on, in one place. The simulation reads these and nothing else, so a
 * balance change is an edit here and a run of `npm run drive`.
 *
 * Units of measure: distances in tiles, time in ticks (TICKS_PER_SECOND per second of play at
 * normal speed), money in credits.
 */

export const TICKS_PER_SECOND = 10;
/**
 * The size of every map before map size became a state property, and still the size of every
 * two-sided map. A battle's own size is `s.mapW` by `s.mapH`: read that, never these, in the
 * simulation and the renderer. Generators that know no state (map.ts, maps.ts) still build 64 by 64.
 */
export const MAP_W = 64;
export const MAP_H = 64;

/**
 * A side in the battle. Side 0 is always the human player; sides 1 to 3 are computer commanders.
 * A battle has 2, 3 or 4 sides (`s.players.length`), each on a team (`s.teams`). Ask who is whose
 * enemy through `src/sim/sides.ts` (isEnemy, isAlly, enemiesOf), never with `1 - owner`.
 */
export type Owner = 0 | 1 | 2 | 3;
/** The most sides a battle can have. */
export const MAX_SIDES = 4;

export type Armor = 'infantry' | 'light' | 'heavy' | 'building' | 'aircraft' | 'ship';
/**
 * 'flame' is the Flame Tank's short-range burst; 'missile' is the Strike Command's one huge strike
 * (a support power, never a unit's weapon). Grenadiers lob 'artillery' (it arcs and scatters).
 */
/**
 * 'rail' (round 5, workstream D: the Railgun Tank) is declared ahead of its first user so the
 * exhaustive tables (DAMAGE_VS, FLIGHT_TICKS, the build tip's weapon names) are complete; nothing
 * fires it until workstream D adds a unit that carries it.
 */
export type WeaponKind = 'bullet' | 'shell' | 'rocket' | 'artillery' | 'flame' | 'missile' | 'flak' | 'aamissile' | 'bomb' | 'rail' | 'torpedo' | 'cruise' | /* Armour Command (round 11): the anti-tank mine */ 'mine' | /* Naval Command (round 12): the sea mine */ 'seamine';

/**
 * How hard each weapon hits each armour class. Riflemen shred infantry and scratch a tank. The
 * aircraft column only matters for weapons that can reach the air (hitsAir): bullets at a reduced
 * effect, flak and anti-air missiles in full. The rest never hit an aircraft, whatever it says.
 */
export const DAMAGE_VS: Record<WeaponKind, Record<Armor, number>> = {
  bullet: { infantry: 1, light: 0.6, heavy: 0.22, building: 0.15, aircraft: 0.35, ship: 0.3 },
  shell: { infantry: 0.45, light: 0.9, heavy: 1, building: 0.75, aircraft: 0, ship: 0.9 },
  rocket: { infantry: 0.3, light: 1, heavy: 1.15, building: 0.9, aircraft: 0, ship: 1 },
  artillery: { infantry: 1, light: 0.8, heavy: 0.55, building: 1, aircraft: 0, ship: 0.7 },
  flame: { infantry: 1.25, light: 0.7, heavy: 0.3, building: 1.1, aircraft: 0, ship: 0.4 },
  missile: { infantry: 1, light: 1, heavy: 0.9, building: 1, aircraft: 0, ship: 1 },
  flak: { infantry: 0, light: 0, heavy: 0, building: 0, aircraft: 1, ship: 0 },
  aamissile: { infantry: 0, light: 0, heavy: 0, building: 0, aircraft: 1, ship: 0 },
  bomb: { infantry: 0.9, light: 0.9, heavy: 0.8, building: 1.1, aircraft: 0, ship: 1 },
  // Round 5, workstream D: a hypervelocity slug. Starting numbers; D tunes them and states them.
  rail: { infantry: 0.35, light: 1, heavy: 1.25, building: 0.8, aircraft: 0, ship: 1.1 },
  // The naval war: the Submarine's torpedo reaches ships and nothing else (hitsNaval, hitsGround).
  torpedo: { infantry: 0, light: 0, heavy: 0, building: 0, aircraft: 0, ship: 1 },
  // The cruise missile support power: a precision warhead, hardest on structures and armour.
  cruise: { infantry: 0.8, light: 1, heavy: 1, building: 1.15, aircraft: 0, ship: 1 },
  // Armour Command (round 11; armour.ts): an anti-tank mine, set off only by vehicles. Infantry walk over.
  mine: { infantry: 0, light: 1, heavy: 0.8, building: 0, aircraft: 0, ship: 0 },
  // Naval Command (round 12; navalcommand.ts): a sea mine, set off only by ships.
  seamine: { infantry: 0, light: 0, heavy: 0, building: 0, aircraft: 0, ship: 1 },
};

/** Ticks a projectile of each kind spends in the air before it lands. Bullets are instant. */
export const FLIGHT_TICKS: Record<WeaponKind, number> = {
  bullet: 0,
  shell: 2,
  rocket: 4,
  artillery: 9,
  flame: 0,
  missile: 40,
  flak: 3,
  aamissile: 5,
  bomb: 6,
  rail: 0,
  torpedo: 10,
  cruise: 25,
  // Armour Command (round 11): a mine goes off where it lies.
  mine: 0,
  // Naval Command (round 12): a sea mine goes off where it lies.
  seamine: 0,
};

export interface Weapon {
  kind: WeaponKind;
  damage: number;
  range: number;
  /** Ticks between shots. */
  cooldown: number;
  /** Radius, in tiles, of damage around the point of impact. */
  splash?: number;
  /** Cannot fire at anything closer than this. */
  minRange?: number;
  /** Can fire at aircraft. Read it through hitsAir(): absent means bullets only. */
  canHitAir?: boolean;
  /** Can fire at ground units and structures. Read it through hitsGround(): absent means yes. */
  canHitGround?: boolean;
  /** Can fire at ships. Read it through hitsNaval(): absent means whatever hitsGround says. */
  canHitNaval?: boolean;
}

/** True when this weapon can fire at an aircraft. Every ground weapon but bullets cannot. */
export const hitsAir = (w: Weapon): boolean => w.canHitAir ?? w.kind === 'bullet';
/** True when this weapon can fire at something on the ground (units and structures). */
export const hitsGround = (w: Weapon): boolean => w.canHitGround ?? true;
/** True when this weapon can fire at a ship: anything that hits the ground does, and the torpedo. */
export const hitsNaval = (w: Weapon): boolean => w.canHitNaval ?? hitsGround(w);

/** Named special characters. Campaign-only: never in a build menu, never in a skirmish. */
export type HeroKind = 'spy' | 'commando' | 'engineer' | 'ace';
export const HERO_KINDS: HeroKind[] = ['spy', 'commando', 'engineer', 'ace'];
export type UnitKind =
  | 'rifleman'
  | 'rocketeer'
  | 'hauler'
  | 'buggy'
  | 'tank'
  | 'artillery'
  | 'grenadier'
  | 'medic'
  | 'flametank'
  | 'missilecarrier'
  | 'bastion'
  | 'gunship'
  | 'bomber'
  | 'flaktrack'
  | 'skyhunter'
  // Air war (2026-11-10): the recon plane and the interceptor.
  | 'reconplane'
  | 'interceptor'
  | 'carrier'
  | 'heavybomber'
  // The naval war (2026-11-11): its ships.
  | 'gunboat'
  | 'destroyer'
  | 'submarine'
  | 'battleship'
  | 'landingcraft'
  // round5:C begin. Engineering vehicles (fireline-round5-design.md, workstream C): its unit kinds.
  | 'repairtruck'
  | 'basetruck'
  // round5:C end.
  // round5:D begin. Tier three (fireline-round5-design.md, workstream D): its unit kinds.
  | 'railtank'
  | 'stealthtank'
  // round5:D end.
  // round6:A begin. Two armies (fireline-round6-design.md, workstream A): its unit kinds (signature units, aircraft variants).
  | 'sapper'
  | 'raider'
  | 'kestrel'
  | 'firebrand'
  // round6:A end.
  // round6:C begin. Generals (fireline-round6-design.md, workstream C): its unit kinds (the field General).
  | 'general'
  // round6:C end.
  // Advanced production (2026-11-22, setup.production): the Supply Truck.
  | 'supplytruck'
  // High tiers (2026-11-28, setup.highTiers): tier three's additions, tier four and tier five.
  | 'outrider'
  | 'mechinf'
  | 'scoutdrone'
  | 'rotarygun'
  | 'strikedrone'
  | 'pathfinder'
  | 'atomictank'
  | 'stratos'
  // High tiers, later the same day: the Vanguard, the Sea Commando and the Shadow Bomber.
  | 'vanguard'
  | 'seacommando'
  | 'shadowbomber'
  // Air Command (round 9, setup.airCommand; aircommand.ts): the jets, the attack helicopter and the mobile SAM.
  | 'strikefighter'
  | 'warhawk'
  | 'jammer'
  | 'mobilesam'
  // Infantry Command (round 10, setup.infantryCommand; infantry.ts): the Infantry School's five.
  | 'marksman'
  | 'mgteam'
  | 'mortarteam'
  | 'atteam'
  | 'shocktrooper'
  // Armour Command (round 11, setup.armourCommand; armour.ts): its four vehicles.
  | 'tankdestroyer'
  | 'apc'
  | 'mortar'
  | 'pioneer'
  // Naval Command (round 12, setup.navalCommand; navalcommand.ts): its three ships.
  | 'frigate'
  | 'cruiser'
  | 'minesweeper'
  // Island and Expanse, round two (fireline-maps-island-expanse-2.md): the airlift, the carrier and the sonic jet.
  | 'lifter'
  | 'blackhawk'
  | 'aircraftcarrier'
  | 'sonicjet'
  | HeroKind;
export type BuildingKind =
  | 'hq'
  | 'power'
  | 'refinery'
  | 'barracks'
  | 'factory'
  | 'turret'
  | 'uplink'
  | 'techcentre'
  | 'repairbay'
  | 'wall'
  | 'rocketturret'
  | 'strikecommand'
  | 'helipad'
  | 'flakcannon'
  | 'researchlab'
  // The naval war (2026-11-11): the Naval Yard.
  | 'shipyard'
  // round5:C begin. Engineering vehicles (fireline-round5-design.md, workstream C): its structure kinds.
  | 'fieldyard'
  // round5:C end.
  // round5:D begin. Tier three (fireline-round5-design.md, workstream D): its structure kinds.
  | 'protoworks'
  | 'fortress'
  // round5:D end.
  // round6:A begin. Two armies (fireline-round6-design.md, workstream A): its structure kinds, if any.
  // round6:A end.
  // round6:B begin. Heroes in free play (fireline-round6-design.md, workstream B): its structure kinds (the Command Academy).
  | 'academy'
  // round6:B end.
  // round6:C begin. Generals (fireline-round6-design.md, workstream C): its structure kinds, if any.
  // round6:C end.
  // Industry (2026-11-21, setup.industry): the Fuel Well and the Foundry.
  | 'fuelwell'
  | 'foundry'
  // Supply lines (2026-11-21, setup.supply): the Depot.
  | 'depot'
  // Territory and workforce (2026-11-21, setup.territory): the Watchtower and the Quarters.
  | 'watchtower'
  | 'quarters'
  // round7:fortification begin. The Point Defence emplacement (the Fortification line's Mk III B).
  | 'pointdefence'
  // round7:fortification end.
  // round7:structures begin. Strategic structures (fireline-round7-structures.md, setup.strategicBuildings).
  | 'bunker'
  | 'supplycache'
  | 'intelcentre'
  | 'decoy'
  // round7:structures end.
  // Advanced production (2026-11-22, setup.production): the Farm and the Munitions Works.
  | 'farm'
  | 'munitions'
  | 'trainingcentre'
  // High tiers (2026-11-28, setup.highTiers): Battlefield Command (tier four) and the Reactor Complex (tier five).
  | 'battlecommand'
  | 'reactor'
  // Air Command (round 9, setup.airCommand; aircommand.ts): the Airfield, the Radar Station and the SAM Site.
  | 'airfield'
  | 'radarstation'
  | 'samsite'
  // Infantry Command (round 10, setup.infantryCommand; infantry.ts): the Infantry School.
  | 'infantryschool'
  // Armour Command (round 11, setup.armourCommand; armour.ts): the Armour Works.
  | 'armourworks'
  // Naval Command (round 12, setup.navalCommand; navalcommand.ts): the Dry Dock and the Coastal Gun.
  | 'drydock'
  | 'coastalgun'
  // Production chains (2026-12-18, setup.chains; chains.ts): rubber, rations and parts.
  | 'plantation'
  | 'synthrubber'
  | 'kitchen'
  | 'assembly'
  ;
export type Category = 'building' | 'infantry' | 'vehicle' | 'air' | 'naval';

/** Round 6 groundwork: how an aircraft fights (UnitSpec.airRole). */
export type AirRole = 'strafe' | 'bomb' | 'scout' | 'intercept' | 'transport';

export interface UnitSpec {
  name: string;
  category: 'infantry' | 'vehicle' | 'air' | 'naval';
  cost: number;
  buildTicks: number;
  hp: number;
  armor: Armor;
  /** Tiles per tick. */
  speed: number;
  sight: number;
  weapon?: Weapon;
  requires: BuildingKind[];
  blurb: string;
  /** True for the four named heroes (campaign only). */
  hero?: true;
  /** Heals own infantry nearby (the Medic): see MEDIC_* below. */
  medic?: true;
  /** Hit points regained every SELF_REPAIR_TICKS while not fighting (the Bastion). */
  selfRepair?: number;
  /** Round 5, workstream C: mends its own side's vehicles nearby (the Repair Truck). Absent on the rest. */
  mender?: true;
  /** Round 5, workstream C: deploys into this structure where it stands (the Forward Base truck). */
  deploysTo?: BuildingKind;
  /**
   * Round 5, workstream D: unseen and untargetable by enemies except close up or just after it
   * fires (the Stealth Tank). Absent on the rest; the Spy keeps its own rule in mission.ts.
   */
  stealth?: true;
  /**
   * Round 6 groundwork: how an aircraft fights. 'strafe' (the Gunship) hovers and rockets what it
   * finds; 'bomb' (the Bomber) flies over its mark dropping a line of bombs. The air war (merged after
   * round 6) adds 'scout' (the Recon Plane: unarmed, fuelled, circles), 'intercept' (the Interceptor:
   * air-to-air, scrambles from its pad) and 'transport' (the Troop Carrier). air.ts and aiAir.ts
   * branch on this, never on a kind's name, so a faction's variant aircraft needs no new branch.
   * Absent off aircraft.
   */
  airRole?: AirRole;
  /**
   * Air war: sees Stealth Tanks within DETECTOR_RANGE (the Recon Plane), where any other
   * unit sees them only close up. Absent on the rest.
   */
  detector?: true;
  /** Air war: infantry it can carry (the Troop Carrier). Absent on the rest. */
  carries?: number;
  /** Round two: an aircraft that carries vehicles as well as infantry (the Heavy Lifter). Absent on the rest. */
  carriesVehicles?: true;
  /** Round two: aircraft places on its deck (the Aircraft Carrier), where they refuel, rearm and are mended. Absent on the rest. */
  deck?: number;
  /** Round two: flown only by a support power, never trained (the Sonic Jet). Absent on the rest. */
  powerOnly?: true;
  // High tiers (2026-11-28; hightiers.ts). Each absent on every other kind.
  /** The tier it belongs to (3, 4 or 5), for the build panel and How to play. */
  tier?: 3 | 4 | 5;
  /** Mechanised Infantry: the squad climbs out once the carrier has stood still DISMOUNT_TICKS. */
  dismount?: true;
  /** Rotary Cannon: every shot in a run reloads faster, to SPIN_MAX shots. */
  spinUp?: true;
  /** Atomic Tank: burns no fuel for upkeep, and its reactor breaches when it is destroyed. */
  nuclear?: true;
  /** Strike Drone: dives into its target, so its one shot is its end. */
  expendable?: true;
  /** Stratos: flies above every weapon. Never targeted, never hit, never splashed. */
  untouchable?: true;
  /** Stratos: enemies within DESIGNATE_RADIUS of it take DESIGNATE_DAMAGE from its side. */
  designator?: true;
  /** The rank it is trained at (the Vanguard: 2, Elite). */
  startVet?: 1 | 2;
  // Air Command (round 9; aircommand.ts). Each absent on every other kind.
  /**
   * The upgrade this side must have researched before it may train this (unlocked, state.ts). Read
   * through researchGateOf, which adds Air Command's deeper gates on the older aircraft.
   */
  research?: UpgradeId;
  /** A second weapon, fired instead of the first at what only it can reach (the Strike Fighter's missiles at aircraft). */
  weapon2?: Weapon;
  /** A jet: it is based only on an Airfield, never on a Helipad (the Strike Fighter, the Jammer). */
  jet?: true;
  /** The Jammer: enemy anti-air fired from within JAM_RADIUS of it does JAM_DAMAGE, and enemy radar there sees nothing. */
  jammer?: true;
  // Infantry Command (round 10; infantry.ts). Each absent on every other kind.
  /** A weapon team: its weapon fires only once it has stood still this many ticks (Unit.settled). */
  braced?: number;
  /** Suppression points each of its hits adds to an infantry target (SUPPRESS_HIT otherwise, for bullets and artillery). */
  suppress?: number;
  /** The Marksman: unseen beyond STEALTH_DETECT_RANGE while dug in and STEALTH_REVEAL_TICKS after its last shot. */
  camo?: true;
  /** Never suppressed (the Shock Trooper). */
  steady?: true;
  /** A hit on a garrisoned Bunker also burns its first soldier for half (the Shock Trooper). */
  burnsGarrison?: true;
  // Armour Command (round 11; armour.ts). Each absent on every other kind.
  /** No turret: fires only at what lies within FIXED_GUN_COS of its hull, and turns in place to bring it there (the Tank Destroyer). */
  fixedGun?: true;
  /** Unseen beyond AMBUSH_RANGE once it has stood still AMBUSH_TICKS, until it fires (the Tank Destroyer). */
  ambush?: true;
  /** Lays and clears anti-tank mines and recovers wrecks (the Pioneer). */
  minelayer?: true;
  /** Naval Command (round 12; navalcommand.ts): lays and clears sea mines (the Minesweeper). Absent on every other kind. */
  sweeper?: true;
}

export interface BuildingSpec {
  name: string;
  w: number;
  h: number;
  cost: number;
  buildTicks: number;
  hp: number;
  /** Positive generates, negative draws. */
  power: number;
  sight: number;
  weapon?: Weapon;
  requires: BuildingKind[];
  blurb: string;
  /**
   * A wall: blocks movement and may stand against other walls, but is not a structure for victory,
   * for the build radius, or for the crew that walks out when one falls. Absent on the rest.
   */
  wall?: true;
  /**
   * Round 5, workstream C: structures may be placed within this many tiles of it, instead of
   * BUILD_RADIUS (the Field Yard). Absent: BUILD_RADIUS.
   */
  buildRadius?: number;
  /** Round 5, workstream C: packs up into this unit where it stands (the Field Yard). */
  undeploysTo?: UnitKind;
  // High tiers (2026-11-28; hightiers.ts). Each absent on every other kind.
  /** The tier it opens (4 or 5). */
  tier?: 3 | 4 | 5;
  /** Upgrades this side must have finished researching before it may be built (unlocked, state.ts). */
  researchNeeded?: number;
  /** The Reactor Complex: destroyed, it melts down over everything within MELTDOWN_RADIUS. */
  meltdown?: true;
  /** Air Command (round 9): the upgrade this side must have researched before it may build this (unlocked, state.ts). */
  research?: UpgradeId;
}

export const UNITS: Record<UnitKind, UnitSpec> = {
  rifleman: {
    name: 'Rifleman',
    category: 'infantry',
    cost: 100,
    buildTicks: 50,
    hp: 60,
    armor: 'infantry',
    speed: 0.065,
    sight: 5,
    weapon: { kind: 'bullet', damage: 9, range: 3.5, cooldown: 10 },
    requires: ['barracks'],
    blurb: 'Cheap and quick to train. Cuts down infantry; barely dents armour.',
  },
  rocketeer: {
    name: 'Rocketeer',
    category: 'infantry',
    cost: 300,
    buildTicks: 80,
    hp: 50,
    armor: 'infantry',
    speed: 0.055,
    sight: 6,
    weapon: { kind: 'rocket', damage: 42, range: 5, cooldown: 30 },
    requires: ['barracks'],
    blurb: 'Shoulder-launched rockets. The answer to tanks and turrets, helpless against riflemen.',
  },
  hauler: {
    name: 'Ore Hauler',
    category: 'vehicle',
    cost: 1200,
    buildTicks: 140,
    hp: 700,
    armor: 'heavy',
    speed: 0.075,
    sight: 4,
    requires: ['factory', 'refinery'],
    blurb: 'Gathers ore and carries it to a refinery. Every credit you spend starts here.',
  },
  buggy: {
    name: 'Raider Buggy',
    category: 'vehicle',
    cost: 500,
    buildTicks: 70,
    hp: 180,
    armor: 'light',
    speed: 0.17,
    sight: 7,
    weapon: { kind: 'bullet', damage: 14, range: 4, cooldown: 8 },
    requires: ['factory'],
    blurb: 'Fast scout with a machine gun. Finds the enemy and harasses haulers.',
  },
  tank: {
    name: 'Battle Tank',
    category: 'vehicle',
    cost: 800,
    buildTicks: 110,
    hp: 420,
    armor: 'heavy',
    speed: 0.1,
    sight: 5,
    weapon: { kind: 'shell', damage: 50, range: 4.75, cooldown: 25 },
    requires: ['factory'],
    blurb: 'The backbone of any army. Solid against everything, best against armour.',
  },
  artillery: {
    name: 'Artillery',
    category: 'vehicle',
    cost: 1000,
    buildTicks: 130,
    hp: 150,
    armor: 'light',
    speed: 0.07,
    sight: 6,
    weapon: { kind: 'artillery', damage: 90, range: 9, cooldown: 55, splash: 1.2, minRange: 2 },
    requires: ['factory', 'uplink'],
    blurb: 'Long-range shells that land with splash. Outranges turrets; needs an escort.',
  },
  grenadier: {
    name: 'Grenadier',
    category: 'infantry',
    cost: 250,
    buildTicks: 70,
    hp: 65,
    armor: 'infantry',
    speed: 0.06,
    sight: 6,
    weapon: { kind: 'artillery', damage: 34, range: 4.5, cooldown: 32, splash: 1, minRange: 1.25 },
    requires: ['barracks'],
    blurb: 'Lobs grenades over a short arc. The splash breaks up infantry and cracks structures.',
  },
  medic: {
    name: 'Medic',
    category: 'infantry',
    cost: 300,
    buildTicks: 70,
    hp: 70,
    armor: 'infantry',
    speed: 0.065,
    sight: 6,
    requires: ['barracks'],
    blurb: 'Unarmed. Patches up wounded infantry within two tiles, and goes to them when idle.',
    medic: true,
  },
  flametank: {
    name: 'Flame Tank',
    category: 'vehicle',
    cost: 1100,
    buildTicks: 120,
    hp: 480,
    armor: 'heavy',
    speed: 0.09,
    sight: 5,
    weapon: { kind: 'flame', damage: 26, range: 2.75, cooldown: 7, splash: 0.9 },
    requires: ['factory', 'techcentre'],
    blurb: 'Short-range jets of fire with splash. Deadly to infantry and structures; must get close.',
  },
  missilecarrier: {
    name: 'Missile Carrier',
    category: 'vehicle',
    cost: 1300,
    buildTicks: 130,
    hp: 240,
    armor: 'light',
    speed: 0.08,
    sight: 7,
    weapon: { kind: 'rocket', damage: 75, range: 8, cooldown: 60, minRange: 2.5 },
    requires: ['factory', 'uplink'],
    blurb: 'Long-range anti-armour rockets. Cannot fire at anything closer than two and a half tiles.',
  },
  bastion: {
    name: 'Bastion',
    category: 'vehicle',
    cost: 1800,
    buildTicks: 190,
    hp: 900,
    armor: 'heavy',
    speed: 0.06,
    sight: 6,
    weapon: { kind: 'shell', damage: 85, range: 5.5, cooldown: 32 },
    requires: ['factory', 'techcentre'],
    blurb: 'A slow, heavy siege tank with a great cannon. Mends its own armour out of combat.',
    selfRepair: 3,
  },
  // ---- Heroes (campaign only). Numbers are at level 1; HERO_LEVELS scales them. ----------------
  spy: {
    name: 'The Spy',
    category: 'infantry',
    cost: 0,
    buildTicks: 0,
    hp: 80,
    armor: 'infantry',
    speed: 0.075,
    sight: 7,
    weapon: { kind: 'bullet', damage: 6, range: 2.5, cooldown: 14 },
    requires: [],
    blurb: 'Unseen by anything but an enemy Spy within five tiles or an enemy Intelligence Centre. Right-click an enemy structure to infiltrate it. Firing, or being spotted, blows his cover for 15 seconds.',
    hero: true,
  },
  commando: {
    name: 'The Commando',
    category: 'infantry',
    cost: 0,
    buildTicks: 0,
    hp: 240,
    armor: 'infantry',
    speed: 0.07,
    sight: 7,
    weapon: { kind: 'bullet', damage: 30, range: 5, cooldown: 7 },
    requires: [],
    blurb: 'A one-man army against infantry. Plants hidden remote charges and blows them together.',
    hero: true,
  },
  engineer: {
    name: 'The Engineer',
    category: 'infantry',
    cost: 0,
    buildTicks: 0,
    hp: 90,
    armor: 'infantry',
    speed: 0.065,
    sight: 5,
    requires: [],
    blurb: 'Repairs damaged vehicles beside them, mends your structures, sweeps them for enemy listening posts and charges, and captures enemy structures (not a Command Yard).',
    hero: true,
  },
  ace: {
    name: 'The Ace',
    category: 'vehicle',
    cost: 0,
    buildTicks: 0,
    hp: 650,
    armor: 'heavy',
    speed: 0.11,
    sight: 6,
    weapon: { kind: 'shell', damage: 70, range: 5.25, cooldown: 22 },
    requires: [],
    blurb: 'A veteran tank commander in a prototype tank. Overdrive: faster and firing faster for a while. Keeps a kill mark for every enemy unit: in plain colours she passes for a Tank, painted the enemy near her wavers.',
    hero: true,
  },
  // ---- Air power (round 4, workstream A): advanced tech only --------------------------------
  gunship: {
    name: 'Gunship',
    category: 'air',
    cost: 1400,
    buildTicks: 150,
    hp: 320,
    armor: 'aircraft',
    speed: 0.13,
    sight: 7,
    weapon: { kind: 'rocket', damage: 38, range: 4.5, cooldown: 18, canHitAir: false },
    requires: ['helipad'],
    airRole: 'strafe',
    blurb: 'Attack helicopter. Flies over anything and rockets ground targets, then returns to its Helipad to rearm.',
  },
  bomber: {
    name: 'Bomber',
    category: 'air',
    cost: 2000,
    buildTicks: 200,
    hp: 280,
    armor: 'aircraft',
    speed: 0.22,
    sight: 6,
    weapon: { kind: 'bomb', damage: 110, range: 3.5, cooldown: 4, splash: 1.3, canHitAir: false },
    requires: ['helipad', 'techcentre'],
    airRole: 'bomb',
    blurb: 'Fast. Flies over its target dropping a line of bombs, then returns to its Helipad to rearm.',
  },
  flaktrack: {
    name: 'Flak Track',
    category: 'vehicle',
    cost: 700,
    buildTicks: 90,
    hp: 260,
    armor: 'light',
    speed: 0.1,
    sight: 8,
    weapon: { kind: 'flak', damage: 26, range: 6.5, cooldown: 10, splash: 0.8, canHitAir: true, canHitGround: false },
    requires: ['factory'],
    blurb: 'Mobile anti-air guns. Shreds aircraft; cannot fire at anything on the ground.',
  },
  skyhunter: {
    name: 'Skyhunter',
    category: 'infantry',
    cost: 350,
    buildTicks: 80,
    hp: 55,
    armor: 'infantry',
    speed: 0.06,
    sight: 7,
    weapon: { kind: 'aamissile', damage: 60, range: 6, cooldown: 32, canHitAir: true, canHitGround: false },
    requires: ['barracks'],
    blurb: 'Shoulder-launched anti-air missiles. Brings down aircraft; helpless against anything on the ground.',
  },
  // ---- Air war (2026-11-10): advanced tech only --------------------------------------------
  reconplane: {
    name: 'Recon Plane',
    category: 'air',
    cost: 700,
    buildTicks: 90,
    hp: 170,
    armor: 'aircraft',
    speed: 0.24,
    sight: 11,
    requires: ['helipad'],
    airRole: 'scout',
    blurb: 'Unarmed scout. Sees far, uncovers Stealth Tanks, circles where it is sent until its fuel runs low.',
    detector: true,
  },
  interceptor: {
    name: 'Interceptor',
    category: 'air',
    cost: 1200,
    buildTicks: 130,
    hp: 240,
    armor: 'aircraft',
    speed: 0.27,
    sight: 8,
    weapon: { kind: 'aamissile', damage: 55, range: 5, cooldown: 10, canHitAir: true, canHitGround: false },
    requires: ['helipad', 'researchlab'],
    airRole: 'intercept',
    blurb: 'Air-to-air fighter. Scrambles from its Helipad at enemy aircraft nearby; cannot fire at the ground.',
  },
  carrier: {
    name: 'Troop Carrier',
    category: 'air',
    cost: 1000,
    buildTicks: 120,
    hp: 380,
    armor: 'aircraft',
    speed: 0.17,
    sight: 7,
    requires: ['helipad', 'barracks'],
    airRole: 'transport',
    blurb: 'Unarmed transport for six infantry. Right-click it with infantry to board; Unload sets them down wherever it hovers.',
    carries: 6,
  },
  heavybomber: {
    name: 'Heavy Bomber',
    category: 'air',
    cost: 3000,
    buildTicks: 280,
    hp: 640,
    armor: 'aircraft',
    speed: 0.15,
    sight: 6,
    weapon: { kind: 'bomb', damage: 160, range: 3.5, cooldown: 4, splash: 1.8, canHitAir: false },
    requires: ['helipad', 'techcentre', 'researchlab'],
    airRole: 'bomb',
    blurb: 'Slow and armoured. Ten heavy bombs in one long run. Takes a whole Helipad to itself.',
  },
  // ---- The naval war (2026-11-11): advanced tech only; ships sail open water ------------------
  gunboat: {
    name: 'Patrol Boat',
    category: 'naval',
    cost: 600,
    buildTicks: 80,
    hp: 300,
    armor: 'ship',
    speed: 0.16,
    sight: 8,
    weapon: { kind: 'bullet', damage: 16, range: 5, cooldown: 7 },
    requires: ['shipyard'],
    blurb: 'Fast and cheap. Machine guns that reach aircraft too. Good against boats and infantry on the shore.',
  },
  destroyer: {
    name: 'Destroyer',
    category: 'naval',
    cost: 1400,
    buildTicks: 150,
    hp: 720,
    armor: 'ship',
    speed: 0.11,
    sight: 9,
    weapon: { kind: 'shell', damage: 55, range: 6.5, cooldown: 24 },
    requires: ['shipyard'],
    blurb: 'The line of battle. A deck gun for ships and the shore, and sonar that finds Submarines seven tiles off.',
    detector: true,
  },
  submarine: {
    name: 'Submarine',
    category: 'naval',
    cost: 1200,
    buildTicks: 140,
    hp: 360,
    armor: 'ship',
    speed: 0.09,
    sight: 6,
    weapon: { kind: 'torpedo', damage: 130, range: 5.5, cooldown: 45, canHitGround: false, canHitNaval: true },
    requires: ['shipyard', 'researchlab'],
    blurb: 'Unseen except close up, by a Destroyer or Recon Plane, or just after it fires. Torpedoes hit ships only.',
    stealth: true,
  },
  battleship: {
    name: 'Battleship',
    category: 'naval',
    cost: 3200,
    buildTicks: 300,
    hp: 1500,
    armor: 'ship',
    speed: 0.065,
    sight: 8,
    weapon: { kind: 'artillery', damage: 120, range: 11, minRange: 3, cooldown: 70, splash: 1.3 },
    requires: ['shipyard', 'techcentre'],
    blurb: 'Slow and enormous. Big guns that shell the shore from eleven tiles out; nothing close.',
  },
  landingcraft: {
    name: 'Landing Craft',
    category: 'naval',
    cost: 900,
    buildTicks: 110,
    hp: 480,
    armor: 'ship',
    speed: 0.12,
    sight: 6,
    requires: ['shipyard'],
    blurb: 'Carries six infantry or three vehicles. Right-click it from the shore to board; Unload sets them on the nearest beach.',
    carries: 6,
  },
  // round5:C begin. Engineering vehicles: its units, appended here.
  repairtruck: {
    name: 'Repair Truck',
    category: 'vehicle',
    cost: 900,
    buildTicks: 110,
    hp: 300,
    armor: 'light',
    speed: 0.085,
    sight: 6,
    requires: ['factory', 'repairbay'],
    blurb:
      'Unarmed. Mends your vehicles beside it, free, and drives to damaged ones nearby when idle. Free play\'s engineering units are this and the Forward Base Truck; the Engineer is a hero, recruited only with heroes on.',
    mender: true,
  },
  basetruck: {
    name: 'Forward Base Truck',
    category: 'vehicle',
    cost: 2500,
    buildTicks: 250,
    hp: 900,
    armor: 'heavy',
    speed: 0.055,
    sight: 5,
    requires: ['factory', 'uplink'],
    blurb:
      'Unarmed. Deploys where it stands into a Field Yard: a second base that builds structures. Three at most. Free play\'s engineering units are this and the Repair Truck; the Engineer is a hero, recruited only with heroes on.',
    deploysTo: 'fieldyard',
  },
  // round5:C end.
  // round5:D begin. Tier three: its units, appended here.
  // ---- Tier three (round 5, workstream D): advanced tech only, from the Prototype Works ----------
  railtank: {
    name: 'Railgun Tank',
    category: 'vehicle',
    cost: 1800,
    buildTicks: 200,
    hp: 650,
    armor: 'heavy',
    speed: 0.085,
    sight: 6,
    weapon: { kind: 'rail', damage: 150, range: 6.5, cooldown: 45 },
    requires: ['factory', 'protoworks'],
    blurb: 'A magnetic slug that lands the instant it fires. Breaks heavy armour; poor against infantry.',
  },
  stealthtank: {
    name: 'Stealth Tank',
    category: 'vehicle',
    cost: 1400,
    buildTicks: 160,
    hp: 380,
    armor: 'light',
    speed: 0.11,
    sight: 6,
    weapon: { kind: 'rocket', damage: 45, range: 5, cooldown: 30 },
    requires: ['factory', 'protoworks'],
    blurb: 'Unseen and untargetable unless the enemy is within two and a half tiles, or for three seconds after it fires.',
    stealth: true,
  },
  // round5:D end.
  // round6:A begin. Two armies (fireline-round6-design.md, workstream A): its units (signature units, aircraft variants), appended here.
  // ---- Two armies (round 6, workstream A): advanced tech only, each fielded by one army alone ----
  sapper: {
    name: 'Sapper',
    category: 'infantry',
    cost: 400,
    buildTicks: 90,
    hp: 90,
    armor: 'infantry',
    speed: 0.055,
    sight: 5,
    weapon: { kind: 'shell', damage: 80, range: 1.75, cooldown: 40, splash: 0.5 },
    requires: ['barracks', 'techcentre'],
    blurb: 'Meridian combat engineer with satchel charges. Must get close; wrecks structures and armour, falls fast to rifles.',
  },
  raider: {
    name: 'Raider Bike',
    category: 'vehicle',
    cost: 450,
    buildTicks: 60,
    hp: 140,
    armor: 'light',
    speed: 0.2,
    sight: 7,
    weapon: { kind: 'rocket', damage: 28, range: 4, cooldown: 22 },
    requires: ['factory'],
    blurb: 'Ashen rocket bike, fast and fragile. Hits haulers and armour, then gets away.',
  },
  kestrel: {
    name: 'Kestrel',
    category: 'air',
    cost: 1200,
    buildTicks: 130,
    hp: 260,
    armor: 'aircraft',
    speed: 0.16,
    sight: 7,
    weapon: { kind: 'rocket', damage: 32, range: 4.25, cooldown: 15, canHitAir: false },
    requires: ['helipad'],
    airRole: 'strafe',
    blurb: "Ashen light gunship. Faster and frailer than a Gunship, with more rockets and a quicker rearm.",
  },
  firebrand: {
    name: 'Firebrand',
    category: 'air',
    cost: 1800,
    buildTicks: 180,
    hp: 250,
    armor: 'aircraft',
    speed: 0.24,
    sight: 6,
    weapon: { kind: 'flame', damage: 75, range: 3.5, cooldown: 4, splash: 0.9, canHitAir: false },
    requires: ['helipad', 'techcentre'],
    airRole: 'bomb',
    blurb: 'Ashen bomber. Drops incendiaries in a line: a smaller blast than a Bomber\'s, but the ground keeps burning.',
  },
  // round6:A end.
  // round6:B begin. Heroes in free play: the heroes above keep their campaign specs; anything B adds goes here.
  // round6:B end.
  // round6:C begin. Generals (fireline-round6-design.md, workstream C): the field General, appended here.
  // Advanced production (2026-11-22): refused by techAllowed unless setup.production is on (production.ts).
  supplytruck: {
    name: 'Supply Truck',
    category: 'vehicle',
    cost: 700,
    buildTicks: 90,
    hp: 450,
    armor: 'heavy',
    speed: 0.085,
    sight: 5,
    requires: ['factory', 'depot'],
    blurb:
      'Advanced production on only. Drives to a cut-off Refinery or Fuel Well, loads what it holds and brings it home to the nearest linked yard or Depot. Works on its own when idle; any order takes over. Unarmed.',
  },
  general: {
    name: 'General',
    category: 'infantry',
    cost: 1200,
    buildTicks: 180,
    hp: 320,
    armor: 'infantry',
    speed: 0.06,
    sight: 7,
    weapon: { kind: 'bullet', damage: 12, range: 4, cooldown: 12 },
    requires: ['barracks', 'uplink'],
    blurb: 'Your field commander, one at a time (Generals on). Your units within six tiles hit 10% harder and fire 10% faster. If the General falls, the doctrine weakens until a replacement arrives.',
  },
  // round6:C end.
  // High tiers (2026-11-28, setup.highTiers; hightiers.ts). Tier three's additions come from the
  // Prototype Works, tier four's from Battlefield Command, tier five's from the Reactor Complex.
  outrider: {
    name: 'Outrider',
    category: 'vehicle',
    cost: 450,
    buildTicks: 55,
    hp: 170,
    armor: 'light',
    speed: 0.22,
    sight: 8,
    weapon: { kind: 'bullet', damage: 10, range: 4, cooldown: 6 },
    requires: ['factory', 'protoworks'],
    blurb: 'Tier three. A motorcycle troop: the fastest thing on the ground, a machine gun, and eyes that pick out Stealth Tanks seven tiles off. Paper armour.',
    detector: true,
    tier: 3,
  },
  mechinf: {
    name: 'Mechanised Infantry',
    category: 'vehicle',
    cost: 900,
    buildTicks: 110,
    hp: 420,
    armor: 'light',
    speed: 0.1,
    sight: 7,
    weapon: { kind: 'bullet', damage: 13, range: 4, cooldown: 8 },
    requires: ['factory', 'protoworks'],
    blurb: 'Tier three. A squad in a tracked carrier. On the move it fights with the carrier gun; halted for two seconds the squad climbs out, hits half as hard again, reaches a tile further and takes a quarter less.',
    dismount: true,
    tier: 3,
  },
  scoutdrone: {
    name: 'Scout Drone',
    category: 'air',
    cost: 400,
    buildTicks: 50,
    hp: 90,
    armor: 'aircraft',
    speed: 0.22,
    sight: 9,
    requires: ['helipad', 'protoworks'],
    airRole: 'scout',
    blurb: 'Tier three. A cheap unarmed drone that circles where it is sent for well over a minute and a half. Lose it and you have lost little.',
    tier: 3,
  },
  rotarygun: {
    name: 'Rotary Cannon',
    category: 'vehicle',
    cost: 1500,
    buildTicks: 170,
    hp: 560,
    armor: 'light',
    speed: 0.085,
    sight: 7,
    weapon: { kind: 'bullet', damage: 16, range: 5.5, cooldown: 7 },
    requires: ['factory', 'battlecommand'],
    blurb: 'Tier four. A rapid-fire gun that spins up: every shot in a run comes sooner, to two and a half times the rate. Shreds infantry and light vehicles and reaches aircraft; poor against heavy armour.',
    spinUp: true,
    tier: 4,
  },
  strikedrone: {
    name: 'Strike Drone',
    category: 'air',
    cost: 550,
    buildTicks: 60,
    hp: 110,
    armor: 'aircraft',
    speed: 0.26,
    sight: 7,
    weapon: { kind: 'rocket', damage: 260, range: 1, cooldown: 1, splash: 1.2, canHitAir: false },
    requires: ['helipad', 'battlecommand'],
    airRole: 'strafe',
    blurb: 'Tier four. A loitering munition: it hunts like a gunship, then dives into its target with a warhead that breaks a tank. One use.',
    expendable: true,
    tier: 4,
  },
  pathfinder: {
    name: 'Pathfinder',
    category: 'air',
    cost: 1400,
    buildTicks: 150,
    hp: 300,
    armor: 'aircraft',
    speed: 0.27,
    sight: 13,
    requires: ['helipad', 'battlecommand'],
    airRole: 'scout',
    blurb: 'Tier four. A long-range recon jet: three minutes of fuel, the widest sight of any aircraft but one, and it finds Stealth Tanks. Unarmed.',
    detector: true,
    tier: 4,
  },
  atomictank: {
    name: 'Atomic Tank',
    category: 'vehicle',
    cost: 4200,
    buildTicks: 360,
    hp: 1700,
    armor: 'heavy',
    speed: 0.07,
    sight: 7,
    weapon: { kind: 'shell', damage: 130, range: 6.5, cooldown: 32, splash: 0.7 },
    requires: ['factory', 'reactor'],
    blurb: 'Tier five. A nuclear-powered super-heavy tank: enormous armour that mends itself and burns no fuel. Destroyed, its reactor breaches and scorches every enemy within two and a half tiles.',
    selfRepair: 8,
    nuclear: true,
    tier: 5,
  },
  stratos: {
    name: 'Stratos',
    category: 'air',
    cost: 3800,
    buildTicks: 320,
    hp: 400,
    armor: 'aircraft',
    speed: 0.3,
    sight: 15,
    requires: ['helipad', 'reactor'],
    airRole: 'scout',
    blurb: 'Tier five. An ultra-high-altitude spy plane that nothing can reach: no gun, missile or blast touches it. Sees fifteen tiles, finds anything hidden but a Spy, and marks what lies under it, so your side hits everything within seven tiles a fifth harder. One at a time.',
    detector: true,
    untouchable: true,
    designator: true,
    tier: 5,
  },
  vanguard: {
    name: 'Vanguard',
    category: 'infantry',
    cost: 600,
    buildTicks: 90,
    hp: 200,
    armor: 'infantry',
    speed: 0.065,
    sight: 6,
    weapon: { kind: 'bullet', damage: 18, range: 4.5, cooldown: 8 },
    requires: ['barracks', 'protoworks'],
    blurb: 'Tier three. Elite warriors: trained at Elite rank, so they hit 30% harder, reload a quarter faster and patch themselves up between fights. Three times a rifleman\'s health and a heavier rifle.',
    startVet: 2,
    tier: 3,
  },
  seacommando: {
    name: 'Sea Commando',
    category: 'infantry',
    cost: 800,
    buildTicks: 110,
    hp: 120,
    armor: 'infantry',
    speed: 0.075,
    sight: 6,
    weapon: { kind: 'shell', damage: 110, range: 1.75, cooldown: 40, splash: 0.6 },
    requires: ['barracks', 'battlecommand'],
    blurb: 'Tier four. Special forces in black: unseen and untargetable unless an enemy is within two and a half tiles, or for three seconds after a charge goes off. Limpet and satchel charges wreck structures, armour and ships.',
    stealth: true,
    tier: 4,
  },
  shadowbomber: {
    name: 'Shadow Bomber',
    category: 'air',
    cost: 3600,
    buildTicks: 300,
    hp: 420,
    armor: 'aircraft',
    speed: 0.2,
    sight: 7,
    weapon: { kind: 'bomb', damage: 140, range: 3.5, cooldown: 4, splash: 1.5, canHitAir: false },
    requires: ['helipad', 'reactor'],
    airRole: 'bomb',
    blurb: 'Tier five. A stealth bomber: flak and fighters cannot see it beyond two and a half tiles, except for three seconds after each bomb. Six heavy bombs in one run.',
    stealth: true,
    tier: 5,
  },
  // ---- Air Command (round 9, setup.airCommand; fireline-round9-air.md section 2) ----------------
  strikefighter: {
    name: 'Strike Fighter',
    category: 'air',
    cost: 1600,
    buildTicks: 160,
    hp: 260,
    armor: 'aircraft',
    speed: 0.3,
    sight: 8,
    weapon: { kind: 'rocket', damage: 36, range: 4.5, cooldown: 14, canHitAir: false },
    weapon2: { kind: 'aamissile', damage: 50, range: 5.5, cooldown: 10, canHitAir: true, canHitGround: false },
    requires: ['airfield'],
    research: 'jetengines',
    airRole: 'strafe',
    jet: true,
    blurb: 'Jet multirole. The fastest aircraft: rockets at the ground, missiles at anything that flies. Based only on an Airfield.',
  },
  warhawk: {
    name: 'Warhawk',
    category: 'air',
    cost: 1800,
    buildTicks: 180,
    // 2026-12-13: stronger (the owner: not strong enough). Was 480 hp, speed 0.1, 75 damage every 28 ticks at
    // range 5, six loads rearmed at 18 ticks each: 450 a sortie against a Gunship's 304, for 400 more credits and a
    // research. Now 680 hp, a little faster, 100 every 20 at range 5.5, ten loads at 14: 1000 a sortie.
    hp: 680,
    armor: 'aircraft',
    speed: 0.115,
    sight: 8,
    weapon: { kind: 'rocket', damage: 100, range: 5.5, cooldown: 20, canHitAir: false },
    requires: ['helipad'],
    research: 'radar',
    airRole: 'strafe',
    blurb: 'Heavy attack helicopter. Ten anti-armour missiles that wreck vehicles and structures and barely scratch infantry. Far tougher than a Gunship, and outranges most flak.',
  },
  jammer: {
    name: 'Jammer',
    category: 'air',
    cost: 1500,
    buildTicks: 150,
    hp: 300,
    armor: 'aircraft',
    speed: 0.26,
    sight: 8,
    requires: ['airfield'],
    research: 'ewarfare',
    airRole: 'scout',
    jet: true,
    jammer: true,
    blurb: 'Unarmed electronic warfare jet. Circles where it is sent: enemy anti-air within five tiles hits 40% softer, and enemy radar there sees nothing. Based only on an Airfield.',
  },
  mobilesam: {
    name: 'Mobile SAM',
    category: 'vehicle',
    cost: 1100,
    buildTicks: 120,
    hp: 300,
    armor: 'light',
    speed: 0.09,
    sight: 9,
    weapon: { kind: 'aamissile', damage: 75, range: 9, cooldown: 40, canHitAir: true, canHitGround: false },
    requires: ['factory'],
    research: 'radar',
    blurb: 'Long-range anti-air missiles on a truck that keeps up with the army. Cannot fire at anything on the ground.',
  },
  // ---- Infantry Command (round 10, setup.infantryCommand; fireline-round10-infantry.md section 2.5) ----
  marksman: {
    name: 'Marksman',
    category: 'infantry',
    cost: 450,
    buildTicks: 90,
    hp: 50,
    armor: 'infantry',
    speed: 0.06,
    sight: 8,
    weapon: { kind: 'bullet', damage: 70, range: 7, cooldown: 45 },
    requires: ['infantryschool'],
    research: 'fieldtraining',
    camo: true,
    blurb: 'A long rifle that kills a soldier a shot from seven tiles, slowly. Dug in and quiet, unseen beyond two and a half tiles. Barely scratches armour.',
  },
  mgteam: {
    name: 'Machine Gun Team',
    category: 'infantry',
    cost: 400,
    buildTicks: 80,
    hp: 100,
    armor: 'infantry',
    speed: 0.05,
    sight: 6,
    weapon: { kind: 'bullet', damage: 8, range: 5, cooldown: 4 },
    requires: ['infantryschool'],
    research: 'fieldtraining',
    braced: 15,
    suppress: 12,
    blurb: 'A braced machine gun: fires once set up, a second and a half after it stops. Pins infantry down, so they reload and move slower.',
  },
  mortarteam: {
    name: 'Mortar Team',
    category: 'infantry',
    cost: 500,
    buildTicks: 100,
    hp: 80,
    armor: 'infantry',
    speed: 0.05,
    sight: 7,
    weapon: { kind: 'artillery', damage: 40, range: 8, cooldown: 50, splash: 1.1, minRange: 2.5 },
    requires: ['infantryschool'],
    research: 'entrenching',
    braced: 20,
    suppress: 20,
    blurb: 'A braced mortar that outranges Gun Turrets. Fires once set up, two seconds after it stops; its bursts pin infantry down.',
  },
  atteam: {
    name: 'AT Team',
    category: 'infantry',
    cost: 550,
    buildTicks: 100,
    hp: 110,
    armor: 'infantry',
    speed: 0.045,
    sight: 6,
    weapon: { kind: 'rocket', damage: 95, range: 5.5, cooldown: 45 },
    requires: ['infantryschool'],
    research: 'entrenching',
    braced: 20,
    blurb: "A braced anti-tank rocket, the Rocketeer's heavy answer to armour. Fires once set up, two seconds after it stops; slow on its feet.",
  },
  shocktrooper: {
    name: 'Shock Trooper',
    category: 'infantry',
    cost: 700,
    buildTicks: 110,
    hp: 160,
    armor: 'infantry',
    speed: 0.065,
    sight: 5,
    weapon: { kind: 'flame', damage: 22, range: 2.5, cooldown: 6, splash: 0.6 },
    requires: ['infantryschool'],
    research: 'assault',
    steady: true,
    burnsGarrison: true,
    blurb: 'Armoured assault infantry with flamethrowers. Never pinned down; clears trenches, and a burst on a Bunker burns a soldier inside.',
  },
  // ---- Armour Command (round 11, setup.armourCommand; fireline-round11-vehicles.md section 2.5) ----
  tankdestroyer: {
    name: 'Tank Destroyer',
    category: 'vehicle',
    cost: 1300,
    buildTicks: 150,
    hp: 420,
    armor: 'heavy',
    speed: 0.085,
    sight: 6,
    weapon: { kind: 'shell', damage: 110, range: 6, cooldown: 40 },
    requires: ['factory'],
    research: 'heavyassembly',
    fixedGun: true,
    ambush: true,
    blurb: 'A heavy gun in a low hull with no turret: it turns to fire. Still for three seconds, unseen beyond four tiles until it fires. Breaks armour from six tiles.',
  },
  apc: {
    name: 'APC',
    category: 'vehicle',
    cost: 750,
    buildTicks: 100,
    hp: 450,
    armor: 'light',
    speed: 0.13,
    sight: 6,
    weapon: { kind: 'bullet', damage: 10, range: 4, cooldown: 8 },
    requires: ['factory'],
    carries: 4,
    blurb: 'An armoured carrier for four soldiers, with a machine gun. Destroyed, its passengers bail out hurt rather than dying with it.',
  },
  mortar: {
    name: 'Mortar Carrier',
    category: 'vehicle',
    cost: 800,
    buildTicks: 110,
    hp: 260,
    armor: 'light',
    speed: 0.09,
    sight: 7,
    weapon: { kind: 'artillery', damage: 45, range: 7, cooldown: 30, splash: 1, minRange: 1.5 },
    requires: ['factory'],
    blurb: 'A mortar on a light track: cheap, quick-firing indirect fire that breaks up infantry. Short-ranged for a gun.',
  },
  pioneer: {
    name: 'Pioneer',
    category: 'vehicle',
    cost: 1100,
    buildTicks: 140,
    hp: 600,
    armor: 'heavy',
    speed: 0.08,
    sight: 5,
    requires: ['factory', 'armourworks'],
    research: 'combateng',
    minelayer: true,
    blurb: 'Unarmed combat engineers. Lay anti-tank mines (three a load, restocked at an Armour Works or Repair Bay), clear enemy mines it finds, and recover wrecks for credits.',
  },
  // ---- Naval Command (round 12, setup.navalCommand; fireline-round12-naval.md section 2.5) ------
  frigate: {
    name: 'Frigate',
    category: 'naval',
    cost: 1100,
    buildTicks: 130,
    hp: 560,
    armor: 'ship',
    speed: 0.12,
    sight: 9,
    weapon: { kind: 'aamissile', damage: 60, range: 8, cooldown: 30, canHitAir: true, canHitGround: false },
    requires: ['shipyard'],
    research: 'drydocks',
    blurb: 'The fleet\'s air defence: missiles that reach aircraft eight tiles off. Nothing for ships or the shore.',
  },
  cruiser: {
    name: 'Cruiser',
    category: 'naval',
    cost: 2400,
    buildTicks: 240,
    hp: 1100,
    armor: 'ship',
    speed: 0.085,
    sight: 9,
    weapon: { kind: 'cruise', damage: 95, range: 13, minRange: 4, cooldown: 90 },
    requires: ['shipyard', 'drydock'],
    research: 'navalstrike',
    blurb: 'Cruise missiles from thirteen tiles out, past the Battleship\'s reach and every coastal defence. Slow to reload, and nothing close. Built at a Dry Dock.',
  },
  minesweeper: {
    name: 'Minesweeper',
    category: 'naval',
    cost: 900,
    buildTicks: 110,
    hp: 420,
    armor: 'ship',
    speed: 0.11,
    sight: 7,
    weapon: { kind: 'bullet', damage: 12, range: 4.5, cooldown: 8 },
    requires: ['shipyard'],
    research: 'navalstrike',
    sweeper: true,
    blurb: 'Lays sea mines (four a load, restocked at a Naval Yard or Dry Dock), finds enemy mines three tiles off and clears them.',
  },  // ---- Island and Expanse, round two (fireline-maps-island-expanse-2.md) -----------------------
  lifter: {
    name: 'Heavy Lifter',
    category: 'air',
    cost: 2400,
    buildTicks: 240,
    hp: 760,
    armor: 'aircraft',
    speed: 0.14,
    sight: 7,
    // Only a Helipad and a War Factory: on the Expanse it is the army's only way across, so it comes early.
    requires: ['helipad', 'factory'],
    airRole: 'transport',
    blurb: 'Transport plane for four vehicles or tanks, or eight infantry (a vehicle takes two places). Right-click it with units to board; Unload sets them down wherever it lands. Unarmed; takes a whole Helipad.',
    carries: 8,
    carriesVehicles: true,
  },
  blackhawk: {
    name: 'Black Hawk',
    category: 'air',
    cost: 1500,
    buildTicks: 160,
    hp: 480,
    armor: 'aircraft',
    speed: 0.21,
    sight: 8,
    weapon: { kind: 'bullet', damage: 14, range: 4.5, cooldown: 6, canHitAir: true },
    requires: ['helipad', 'barracks'],
    airRole: 'transport',
    blurb: 'Assault helicopter for eight infantry, with door guns that fire at anything in reach as it flies, ground or air. Right-click it with infantry to board; Unload sets them down where it hovers.',
    carries: 8,
  },
  aircraftcarrier: {
    name: 'Aircraft Carrier',
    category: 'naval',
    cost: 3600,
    buildTicks: 320,
    hp: 1900,
    armor: 'ship',
    speed: 0.07,
    sight: 10,
    weapon: { kind: 'flak', damage: 22, range: 6, cooldown: 8, canHitAir: true, canHitGround: false },
    requires: ['shipyard', 'techcentre'],
    blurb: 'A floating airfield for four aircraft: they refuel, rearm and are mended on deck. Right-click it with aircraft to base them there. Close-in flak only; aircraft on deck go down with it.',
    deck: 4,
  },
  sonicjet: {
    name: 'Sonic Jet',
    category: 'air',
    cost: 0,
    buildTicks: 1,
    hp: 300,
    armor: 'aircraft',
    speed: 1.6,
    sight: 6,
    weapon: { kind: 'bomb', damage: 220, range: 4, cooldown: 2, splash: 1.6, canHitAir: false },
    requires: ['airfield'],
    airRole: 'strafe',
    jet: true,
    powerOnly: true,
    blurb: 'The Air strike: supersonic jets that cross the map in seconds, drop guided bombs on the strike point and are gone.',
  },

};

export const BUILDINGS: Record<BuildingKind, BuildingSpec> = {
  hq: {
    name: 'Command Yard',
    w: 3,
    h: 3,
    cost: 3000,
    buildTicks: 0,
    hp: 1800,
    power: 20,
    sight: 6,
    requires: [],
    blurb: 'Builds every other structure. Lose all your structures and the battle is lost.',
  },
  power: {
    name: 'Generator',
    w: 2,
    h: 2,
    cost: 300,
    buildTicks: 100,
    hp: 500,
    power: 100,
    sight: 3,
    requires: [],
    blurb: 'Supplies 100 power. Run short and production halves, turrets slow and the uplink goes dark.',
  },
  refinery: {
    name: 'Refinery',
    w: 3,
    h: 2,
    cost: 1500,
    buildTicks: 150,
    hp: 900,
    power: -30,
    sight: 4,
    requires: ['power'],
    blurb: 'Turns ore into credits. Arrives with a free hauler, which docks on the pad below it.',
  },
  barracks: {
    name: 'Barracks',
    w: 2,
    h: 2,
    cost: 400,
    buildTicks: 80,
    hp: 500,
    power: -20,
    sight: 4,
    requires: ['power'],
    blurb: 'Trains infantry.',
  },
  factory: {
    name: 'War Factory',
    w: 3,
    h: 3,
    cost: 1800,
    buildTicks: 180,
    hp: 1000,
    power: -40,
    sight: 4,
    requires: ['refinery'],
    blurb: 'Builds vehicles: haulers, buggies, tanks and artillery.',
  },
  turret: {
    name: 'Gun Turret',
    w: 1,
    h: 1,
    cost: 600,
    buildTicks: 90,
    hp: 450,
    power: -25,
    sight: 6,
    weapon: { kind: 'shell', damage: 40, range: 5.5, cooldown: 22 },
    requires: ['barracks'],
    blurb: 'Fixed defence. Fires half as fast when power is short.',
  },
  uplink: {
    name: 'Comms Uplink',
    w: 2,
    h: 2,
    cost: 1000,
    buildTicks: 120,
    hp: 600,
    power: -50,
    sight: 8,
    requires: ['refinery'],
    blurb: 'Brings the minimap online while powered, and unlocks artillery.',
  },
  techcentre: {
    name: 'Tech Centre',
    w: 2,
    h: 2,
    cost: 2000,
    buildTicks: 180,
    hp: 900,
    power: -60,
    sight: 4,
    requires: ['factory', 'uplink'],
    blurb: 'Unlocks the heaviest arms: Flame Tanks, Bastions and the Strike Command. Grants the artillery barrage.',
  },
  repairbay: {
    name: 'Repair Bay',
    w: 2,
    h: 2,
    cost: 800,
    buildTicks: 100,
    hp: 700,
    power: -30,
    sight: 4,
    requires: ['factory'],
    blurb: 'Mends your vehicles parked on or beside it, paid as it goes.',
  },
  wall: {
    name: 'Sandbag Wall',
    w: 1,
    h: 1,
    cost: 50,
    buildTicks: 15,
    hp: 350,
    power: 0,
    sight: 1,
    requires: ['barracks'],
    blurb: 'Blocks the way. Walls may be laid side by side; they do not count as structures.',
    wall: true,
  },
  rocketturret: {
    name: 'Rocket Turret',
    w: 1,
    h: 1,
    cost: 900,
    buildTicks: 110,
    hp: 500,
    power: -40,
    sight: 8,
    weapon: { kind: 'rocket', damage: 60, range: 7.5, cooldown: 40 },
    requires: ['uplink'],
    blurb: 'Long-range anti-armour defence. Weak against infantry; slows when power is short.',
  },
  strikecommand: {
    name: 'Strike Command',
    w: 3,
    h: 3,
    cost: 3500,
    buildTicks: 300,
    hp: 1400,
    power: -150,
    sight: 5,
    requires: ['techcentre'],
    blurb: 'Draws heavy power. Grants the missile strike: one huge blast, every eight minutes.',
  },
  // ---- Air power and research (round 4, workstream A): advanced tech only -------------------
  helipad: {
    name: 'Helipad',
    w: 2,
    h: 2,
    cost: 1500,
    buildTicks: 150,
    hp: 700,
    power: -40,
    sight: 5,
    requires: ['factory', 'uplink'],
    blurb: 'Builds aircraft and rearms them. Each Helipad serves two aircraft.',
  },
  flakcannon: {
    name: 'Flak Cannon',
    w: 1,
    h: 1,
    cost: 700,
    buildTicks: 90,
    hp: 450,
    power: -25,
    sight: 8,
    weapon: { kind: 'flak', damage: 30, range: 7.5, cooldown: 9, splash: 0.8, canHitAir: true, canHitGround: false },
    requires: ['barracks'],
    blurb: 'Anti-air turret. Shreds aircraft; cannot fire at anything on the ground. Slows when power is short.',
  },
  researchlab: {
    name: 'Research Lab',
    w: 2,
    h: 2,
    cost: 1500,
    buildTicks: 150,
    hp: 650,
    power: -50,
    sight: 4,
    requires: ['factory'],
    blurb: 'Researches upgrades that last the rest of the battle, one at a time.',
  },
  // round5:C begin. Engineering vehicles: its structures, appended here.
  fieldyard: {
    name: 'Field Yard',
    w: 2,
    h: 2,
    cost: 2500,
    buildTicks: 250,
    hp: 1000,
    power: 0,
    sight: 5,
    requires: [],
    blurb: 'A deployed Forward Base Truck. Builds structures within six tiles of itself; packs up to move on.',
    buildRadius: 6,
    undeploysTo: 'basetruck',
  },
  // round5:C end.
  // ---- The naval war (2026-11-11): advanced tech only ----------------------------------------
  shipyard: {
    name: 'Naval Yard',
    w: 3,
    h: 3,
    cost: 1500,
    buildTicks: 150,
    hp: 1000,
    power: -40,
    sight: 6,
    requires: ['factory'],
    blurb: 'Builds ships, and must be built on the shore of open sea. Mends ships beside it.',
  },
  // round5:D begin. Tier three: its structures, appended here (neutral sites are not structures).
  protoworks: {
    name: 'Prototype Works',
    w: 3,
    h: 3,
    cost: 2500,
    buildTicks: 240,
    hp: 1200,
    power: -100,
    sight: 4,
    requires: ['researchlab', 'techcentre'],
    blurb: 'Tier three. Unlocks the Railgun Tank, the Stealth Tank and the Fortress (with high tiers on, the Outrider, Mechanised Infantry, Vanguard and Scout Drone too). Draws heavy power.',
  },
  fortress: {
    name: 'Fortress',
    w: 2,
    h: 2,
    cost: 2400,
    buildTicks: 220,
    hp: 2200,
    power: -70,
    sight: 8,
    weapon: { kind: 'shell', damage: 75, range: 7, cooldown: 24, splash: 0.8 },
    requires: ['protoworks'],
    blurb: 'A heavy gun emplacement: long range, splash and a great deal of armour. Slows when power is short.',
  },
  // round5:D end.
  // round6:A begin. Two armies: its structures, if any, appended here.
  // round6:A end.
  // round6:B begin. Heroes in free play: its structures (the Command Academy), appended here.
  academy: {
    name: 'Command Academy',
    w: 2,
    h: 2,
    cost: 1500,
    buildTicks: 160,
    hp: 900,
    power: -40,
    sight: 5,
    requires: ['techcentre'],
    blurb:
      'Heroes on only. Once it stands, the Spy, Commando and Engineer join the Infantry list and the Ace the Vehicles list: one of each at a time, and a fallen hero can be recruited again after 90 seconds at half price. With strategic structures on, the Spy comes from the Intelligence Centre instead.',
  },
  // round6:B end.
  // round6:C begin. Generals: its structures, if any, appended here.
  // round6:C end.
  // Industry (2026-11-21): refused by techAllowed unless setup.industry is on (industry.ts).
  fuelwell: {
    name: 'Fuel Well',
    w: 2,
    h: 2,
    cost: 600,
    buildTicks: 90,
    hp: 600,
    power: -15,
    sight: 4,
    requires: ['refinery'],
    blurb:
      'Industry on only. Built beside an ore field, it draws ore from the ground within three tiles and pumps fuel: one every 1.5 seconds, three ore each. Dry once the ore round it is gone. Half speed when power is short.',
  },
  foundry: {
    name: 'Foundry',
    w: 3,
    h: 2,
    cost: 1200,
    buildTicks: 140,
    hp: 900,
    power: -40,
    sight: 4,
    requires: ['refinery'],
    blurb:
      'Industry on only. Smelts 60 credits of refined ore with 4 fuel into 10 alloys every six seconds, while the alloy store has room, and never your last 200 credits. Vehicles, ships and aircraft are paid partly in alloys. Half speed when power is short.',
  },  // Supply lines (2026-11-21): refused by techAllowed unless setup.supply and setup.industry are on (supply.ts).
  depot: {
    name: 'Depot',
    w: 2,
    h: 2,
    cost: 500,
    buildTicks: 70,
    hp: 700,
    power: -5,
    sight: 6,
    requires: [],
    blurb:
      'Supply lines on only. Relays supply: it links to a Command Yard, Field Yard or Depot within 12 tiles, and supplies every Refinery, Fuel Well and Foundry within 8 tiles. Lose one and everything beyond it is cut off.',
  },  // Territory and workforce (2026-11-21): refused by techAllowed unless setup.territory is on (territory.ts).
  watchtower: {
    name: 'Watchtower',
    w: 1,
    h: 1,
    cost: 450,
    buildTicks: 60,
    hp: 500,
    power: -5,
    sight: 8,
    weapon: { kind: 'bullet', damage: 8, range: 5, cooldown: 12 },
    requires: ['barracks'],
    blurb:
      'Territory on only. Claims the ground within 8 tiles for you, pushing your borders out so you can build further afield. A light machine gun. Lose it and the ground it held may pass to the enemy.',
  },
  quarters: {
    name: 'Quarters',
    w: 2,
    h: 2,
    cost: 350,
    buildTicks: 70,
    hp: 500,
    power: -5,
    sight: 4,
    requires: [],
    blurb:
      'Territory on only. Houses 8 workers. Refineries, Fuel Wells, Foundries, Barracks, War Factories, Helipads and Naval Yards each need a crew to work; without one they stop.',
  },  // Advanced production (2026-11-22): refused by techAllowed unless setup.production is on (production.ts).
  farm: {
    name: 'Farm',
    w: 3,
    h: 3,
    cost: 400,
    buildTicks: 80,
    hp: 500,
    power: 0,
    sight: 4,
    requires: [],
    blurb: 'Advanced production on only. Grows 30 food a minute. Every soldier costs 2 food to train and every Quarters eats 10 a minute; hungry Quarters house half their workers.',
  },
  // round7:structures begin. Strategic structures: refused by techAllowed unless setup.strategicBuildings
  // is on (structures.ts). Each is built round one dilemma (fireline-round7-structures.md).
  bunker: {
    name: 'Fortified Bunker',
    w: 2,
    h: 2,
    cost: 700,
    buildTicks: 110,
    hp: 1600,
    power: 0,
    sight: 6,
    requires: ['barracks'],
    blurb:
      'Strategic structures on only. Up to six infantry garrison it, safe from artillery, bombs and splash while it stands, and fire out at two thirds strength. Inside they cannot be sent anywhere until you unload them; if it falls they stagger out hurt.',
  },
  supplycache: {
    name: 'Supply Cache',
    w: 1,
    h: 1,
    cost: 250,
    buildTicks: 45,
    hp: 350,
    power: 0,
    sight: 5,
    requires: ['barracks'],
    blurb:
      'Strategic structures on only. Mends your infantry and vehicles within five tiles, slowly. Can be set down beside any of your troops, far from your base, but enemy infantry standing beside it with none of yours there take it over.',
  },
  intelcentre: {
    name: 'Intelligence Centre',
    w: 2,
    h: 2,
    cost: 2200,
    buildTicks: 200,
    hp: 900,
    power: -100,
    sight: 5,
    requires: ['uplink'],
    blurb:
      'Strategic structures on only. The home of your Spy: with heroes on, the Spy is recruited at the Barracks once one stands. While powered, it unmasks any enemy Spy within nine tiles and finds their listening posts there, makes every infiltration half as strong again, takes any enemy Spy who falls within its reach (he gives up his side\'s listening posts in your base and their next attack wave), shows every enemy\'s research and production queues, reveals enemy structures within 28 tiles and sees through their decoys there.',
  },
  decoy: {
    name: 'Decoy',
    w: 2,
    h: 2,
    cost: 200,
    buildTicks: 40,
    hp: 250,
    power: 0,
    sight: 2,
    requires: ['power'],
    blurb:
      'Strategic structures on only. An inflatable dummy that the enemy sees as the structure you choose, to draw barrages, missiles, bombers and artillery. Worth nothing, keeps nothing alive, and bursts easily.',
  },
  // round7:structures end.
  munitions: {
    name: 'Munitions Works',
    w: 3,
    h: 2,
    cost: 1000,
    buildTicks: 120,
    hp: 900,
    power: -30,
    sight: 4,
    requires: ['foundry'],
    blurb:
      'Advanced production on only. Makes 10 munitions from 5 alloys and 2 fuel every six seconds. Artillery, Missile Carriers, Battleships and Railgun Tanks spend one a shot, and aircraft one a load.',
  },
  // Production chains (2026-12-18): refused by techAllowed unless setup.chains is on (chains.ts).
  plantation: {
    name: 'Rubber Plantation',
    w: 3,
    h: 3,
    cost: 500,
    buildTicks: 90,
    hp: 500,
    power: 0,
    sight: 4,
    requires: [],
    blurb: 'Production chains on only. Taps 20 rubber a minute from its trees, less in the lean season. It needs ground inside your borders, the same ground your Farms want.',
  },
  synthrubber: {
    name: 'Synthetic Rubber Plant',
    w: 2,
    h: 2,
    cost: 900,
    buildTicks: 110,
    hp: 700,
    power: -25,
    sight: 4,
    requires: ['fuelwell'],
    blurb: 'Production chains on only. Makes a rubber from 3 fuel every three seconds: slower and dearer than a Plantation, but it needs no land.',
  },
  kitchen: {
    name: 'Field Kitchen',
    w: 2,
    h: 2,
    cost: 600,
    buildTicks: 80,
    hp: 600,
    power: -10,
    sight: 4,
    requires: ['farm'],
    blurb: 'Production chains on only. Cooks 4 food and 1 fuel into 6 rations every six seconds. Soldiers eat rations before food, so a Kitchen stretches every Farm by half again.',
  },
  assembly: {
    name: 'Assembly Plant',
    w: 3,
    h: 2,
    cost: 1100,
    buildTicks: 130,
    hp: 900,
    power: -30,
    sight: 4,
    requires: ['foundry'],
    blurb: 'Production chains on only. Makes 6 parts from 4 alloys and 3 rubber every six seconds. Vehicles, ships and aircraft are paid partly in parts: tyres, tracks and seals.',
  },  trainingcentre: {
    name: 'Training Centre',
    w: 2,
    h: 2,
    cost: 900,
    buildTicks: 100,
    hp: 700,
    power: -20,
    sight: 4,
    requires: ['barracks'],
    blurb:
      'Advanced production on only. Trains 6 Technicians, whom the Munitions Works, Helipad and Research Lab need beside their crews, and runs Industry projects, one at a time.',
  },




  // round7:fortification begin. Point Defence: offered only with setup.fortification, built only once
  // the side has researched the Point Defence doctrine (techAllowed and canQueue). Never fires at units.
  pointdefence: {
    name: 'Point Defence',
    w: 1,
    h: 1,
    cost: 1200,
    buildTicks: 120,
    hp: 450,
    power: -60,
    sight: 6,
    requires: ['researchlab'],
    // Round 9 moved this gate from three hard-coded checks to the generic spec field.
    research: 'pointdef',
    blurb: 'Shoots down shells, missiles and bombs falling within four tiles: three in five, one every three seconds. Never fires at units. Draws heavy power.',
  },
  // round7:fortification end.
  // High tiers (2026-11-28, setup.highTiers; hightiers.ts).
  battlecommand: {
    name: 'Battlefield Command',
    w: 3,
    h: 3,
    cost: 4000,
    buildTicks: 300,
    hp: 2400,
    power: -120,
    sight: 12,
    requires: ['protoworks', 'strikecommand', 'helipad', 'researchlab'],
    blurb: 'Tier four. Needs a Prototype Works, Strike Command, Helipad and three finished upgrades. Unlocks the Rotary Cannon, Sea Commando, Strike Drone and Pathfinder, and every unit your producers turn out while it stands arrives a Veteran.',
    tier: 4,
    researchNeeded: 3,
  },
  reactor: {
    name: 'Reactor Complex',
    w: 3,
    h: 3,
    cost: 6000,
    buildTicks: 360,
    hp: 2600,
    power: 250,
    sight: 6,
    requires: ['battlecommand', 'techcentre', 'uplink'],
    blurb: 'Tier five. Needs Battlefield Command, a Tech Centre, a Comms Uplink and five finished upgrades. Unlocks the Atomic Tank, the Stratos and the Shadow Bomber, and makes a great deal of power. Destroyed, it melts down over every enemy within three and a half tiles.',
    tier: 5,
    researchNeeded: 5,
    meltdown: true,
  },
  // Air Command (round 9, setup.airCommand; fireline-round9-air.md section 2).
  airfield: {
    name: 'Airfield',
    w: 3,
    h: 3,
    cost: 2500,
    buildTicks: 220,
    hp: 1400,
    power: -60,
    sight: 6,
    requires: ['factory', 'uplink'],
    research: 'jetengines',
    blurb: "Builds aircraft and bases four: rearms them in 70% of a Helipad's time and mends them twice as fast. Jets base only here. Grants the Air strike.",
  },
  radarstation: {
    name: 'Radar Station',
    w: 2,
    h: 2,
    cost: 1200,
    buildTicks: 120,
    hp: 600,
    power: -50,
    sight: 8,
    requires: ['uplink'],
    research: 'radar',
    blurb: 'Shows enemy aircraft within 18 tiles through the fog, and warns of them. With Air superiority, Interceptors scramble at anything it sees. Needs power.',
  },
  samsite: {
    name: 'SAM Site',
    w: 2,
    h: 2,
    cost: 1400,
    buildTicks: 140,
    hp: 700,
    power: -40,
    sight: 9,
    weapon: { kind: 'aamissile', damage: 120, range: 11, cooldown: 45, canHitAir: true, canHitGround: false },
    requires: ['factory'],
    research: 'radar',
    blurb: 'Long-range anti-air missiles: heavy hits from eleven tiles, slow to reload. Cannot fire at anything on the ground.',
  },
  // Infantry Command (round 10, setup.infantryCommand; fireline-round10-infantry.md section 2.4).
  infantryschool: {
    name: 'Infantry School',
    w: 2,
    h: 2,
    cost: 1500,
    buildTicks: 160,
    hp: 800,
    power: -30,
    sight: 5,
    requires: ['barracks', 'researchlab'],
    research: 'fieldtraining',
    blurb: 'Trains infantry beside the Barracks, and alone trains the Marksman, the weapon teams and the Shock Trooper. Grants the Rangers.',
  },
  // Armour Command (round 11, setup.armourCommand; fireline-round11-vehicles.md section 2.4).
  armourworks: {
    name: 'Armour Works',
    w: 3,
    h: 3,
    cost: 2600,
    buildTicks: 220,
    hp: 1500,
    power: -80,
    sight: 5,
    requires: ['factory', 'techcentre'],
    research: 'heavyassembly',
    blurb: 'A second vehicle line, and the only one for the heaviest armour, which it builds faster. Mends vehicles beside it and restocks Pioneers. Grants the Smoke screen with Combat engineering.',
  },
  // Naval Command (round 12, setup.navalCommand; fireline-round12-naval.md section 2.4).
  drydock: {
    name: 'Dry Dock',
    w: 3,
    h: 3,
    cost: 2400,
    buildTicks: 200,
    hp: 1400,
    power: -60,
    sight: 6,
    requires: ['shipyard'],
    research: 'drydocks',
    blurb: 'A second naval line, and the only one for capital ships, which it builds faster. Built on the shore. Mends ships beside it quickly and restocks Minesweepers. Grants Shore bombardment with Naval strike.',
  },
  coastalgun: {
    name: 'Coastal Gun',
    w: 2,
    h: 2,
    cost: 1300,
    buildTicks: 140,
    hp: 1100,
    power: -30,
    sight: 9,
    weapon: { kind: 'shell', damage: 75, range: 9, cooldown: 40 },
    requires: ['shipyard'],
    research: 'drydocks',
    blurb: 'A heavy gun on the shore that out-ranges Destroyers and Cruisers\' gun lines (not the Battleship). Fires half as fast when power is short.',
  },
};

/** Structures in the order the build menu offers them. */
export const BUILD_MENU: BuildingKind[] = [
  'power',
  'refinery',
  'barracks',
  'factory',
  'turret',
  'uplink',
  'wall',
  'repairbay',
  'rocketturret',
  'techcentre',
  'strikecommand',
  'flakcannon',
  'helipad',
  'researchlab',
  // round5:D begin. Tier three: its structures, appended here (data only; the build window reads them).
  'protoworks',
  'fortress',
  // round5:D end.
  // The naval war (2026-11-11): after tier three, which keeps its places in the list. Ahead of round 6's
  // Academy (merge), so turning Heroes on moves no item already listed.
  'shipyard',
  // round6:B begin. Heroes in free play: its structures, appended here.
  'academy',
  // round6:B end.
  // round6:C begin. Generals: its structures, if any, appended here.
  // round6:C end.
  // Industry (2026-11-21): last, so turning it on moves no item already listed.
  'fuelwell',
  'foundry',
  // Supply lines (2026-11-21): last, so turning it on moves no item already listed.
  'depot',
  // Territory and workforce (2026-11-21): likewise.
  'quarters',
  'watchtower',
  // round7:fortification begin.
  'pointdefence',
  // round7:fortification end.
  // round7:structures begin. Strategic structures: last, so turning them on moves no item already listed.
  'bunker',
  'supplycache',
  'decoy',
  'intelcentre',
  // round7:structures end.
  // Advanced production (2026-11-22): likewise.
  'farm',
  'munitions',
  'trainingcentre',
  // High tiers (2026-11-28): last, so turning them on moves no item already listed.
  'battlecommand',
  'reactor',
  // Air Command (round 9): last, so turning it on moves no item already listed.
  'airfield',
  'radarstation',
  'samsite',
  // Infantry Command (round 10): last, so turning it on moves no item already listed.
  'infantryschool',
  // Armour Command (round 11): likewise.
  'armourworks',
  // Naval Command (round 12): likewise.
  'drydock',
  'coastalgun',
  // Production chains (2026-12-18): last, so turning them on moves no item already listed.
  'plantation',
  'synthrubber',
  'kitchen',
  'assembly',
];
export const INFANTRY_MENU: UnitKind[] = [
  'rifleman',
  'rocketeer',
  'grenadier',
  'medic',
  'skyhunter',
  // round6:B begin. Heroes in free play: the heroes, if B lists them here (techAllowed keeps them out unless setup.heroes).
  'spy',
  'commando',
  'engineer',
  // round6:B end.
  // round6:C begin. Generals: the field General, if C lists it here.
  'general',
  // round6:C end.
  // High tiers: last, so turning them on moves no item already listed.
  'vanguard',
  'seacommando',
  // Infantry Command (round 10): last, so turning it on moves no item already listed.
  'marksman',
  'mgteam',
  'mortarteam',
  'atteam',
  'shocktrooper',
];
export const VEHICLE_MENU: UnitKind[] = [
  'hauler',
  'buggy',
  'tank',
  'artillery',
  'missilecarrier',
  'flametank',
  'bastion',
  'flaktrack',
  // round5:C begin. Engineering vehicles: its units, appended here.
  'repairtruck',
  'basetruck',
  // round5:C end.
  // round5:D begin. Tier three: its units, appended here.
  'railtank',
  'stealthtank',
  // round5:D end.
  // round6:B begin. Heroes in free play: the Ace, if B lists it here.
  'ace',
  // round6:B end.
  // Advanced production (2026-11-22): last, so turning it on moves no item already listed.
  'supplytruck',
  // High tiers (2026-11-28): likewise.
  'outrider',
  'mechinf',
  'rotarygun',
  'atomictank',
  // Air Command (round 9): likewise.
  'mobilesam',
  // Armour Command (round 11): likewise.
  'tankdestroyer',
  'apc',
  'mortar',
  'pioneer',
];
/** Aircraft in the order the Air tab offers them. */
export const AIR_MENU: UnitKind[] = ['reconplane', 'gunship', 'interceptor', 'carrier', 'bomber', 'heavybomber',
  // High tiers (2026-11-28): the drone section and the high-altitude planes, last.
  'scoutdrone', 'strikedrone', 'pathfinder', 'stratos', 'shadowbomber',
  // Air Command (round 9): last, so turning it on moves no item already listed.
  'strikefighter', 'warhawk', 'jammer',
  // Round two (fireline-maps-island-expanse-2.md): the airlift, last.
  'lifter', 'blackhawk'];
/** Ships in the order the Naval tab offers them. */
export const NAVAL_MENU: UnitKind[] = ['gunboat', 'destroyer', 'landingcraft', 'submarine', 'battleship',
  // Naval Command (round 12): last, so turning it on moves no item already listed.
  'frigate', 'minesweeper', 'cruiser',
  // Round two (fireline-maps-island-expanse-2.md): last, so it moves no item already listed.
  'aircraftcarrier'];

/**
 * The original game: six structures (and the Command Yard) and six units. A skirmish set up with
 * 'standard' tech offers these alone, and a mission's enemy is held to them.
 */
export const STANDARD_TECH: readonly (BuildingKind | UnitKind)[] = [
  'power',
  'refinery',
  'barracks',
  'factory',
  'turret',
  'uplink',
  'rifleman',
  'rocketeer',
  'hauler',
  'buggy',
  'tank',
  'artillery',
];

/**
 * Every build list by queue, in menu (and hotkey) order: the one table the build window, How to
 * play and the harness read. A new item joins a list above (BUILD_MENU, INFANTRY_MENU,
 * VEHICLE_MENU, AIR_MENU) and nowhere else; the build window lays out any item from its spec's
 * `requires`, including ones it has never seen (fireline-round5-design.md).
 */
export const MENUS: Record<Category, readonly (BuildingKind | UnitKind)[]> = {
  building: BUILD_MENU,
  infantry: INFANTRY_MENU,
  vehicle: VEHICLE_MENU,
  air: AIR_MENU,
  naval: NAVAL_MENU,
};

/** Which structure each queue needs before it will make progress. */
export const PRODUCER: Record<Category, BuildingKind> = {
  building: 'hq',
  infantry: 'barracks',
  vehicle: 'factory',
  air: 'helipad',
  naval: 'shipyard',
};

/**
 * Structures that also work a queue besides its PRODUCER. Empty before round 5; workstream C adds
 * the Field Yard (Structures) between its markers. Read through producerFor and hasProducer.
 */
export const ALSO_PRODUCES: Partial<Record<BuildingKind, Category>> = {
  // round5:C begin. The Field Yard works the Structures queue.
  fieldyard: 'building',
  // round5:C end.
  // round6:B begin. Heroes in free play: the Command Academy's queue, if it works one.
  // round6:B end.
  // Air Command (round 9): the Airfield builds aircraft beside the Helipads, and alone builds jets.
  airfield: 'air',
  // Infantry Command (round 10): the Infantry School trains infantry beside the Barracks.
  infantryschool: 'infantry',
  // Armour Command (round 11): the Armour Works builds vehicles beside the War Factories, and alone builds the heaviest (HEAVY_WORKS_KINDS).
  armourworks: 'vehicle',
  // Naval Command (round 12): the Dry Dock builds ships beside the Naval Yards, and alone builds capital ships (DOCK_KINDS).
  drydock: 'naval',
};

export const MAX_QUEUE = 5;
export const START_CREDITS = 3000;

/** Ore economy. */
export const HAULER_CAPACITY = 600;
/** A hauler assigned to a field works the ore within this many tiles of the tile it was sent to. */
export const HAULER_FIELD_RADIUS = 6;
export const HARVEST_PER_SCOOP = 30;
export const SCOOP_TICKS = 5;
export const UNLOAD_PER_TICK = 50;
export const ORE_TILE_MAX = 500;
/** Every this many ticks, each ore tile that still holds some grows back a little. */
export const ORE_REGROW_TICKS = 60;
export const ORE_REGROW_AMOUNT = 8;

/** A new structure must sit within this many tiles (Chebyshev) of one you already own. */
export const BUILD_RADIUS = 4;

/** Veterancy. Kills needed for each rank above rookie: veteran, then elite. */
export const VET_KILLS = [3, 7];
export const VET_NAMES = ['Rookie', 'Veteran', 'Elite'];
/** Damage multiplier by rank. */
export const VET_DAMAGE = [1, 1.15, 1.3];
/** Reload time multiplier by rank (lower is faster). */
export const VET_RELOAD = [1, 0.85, 0.75];
/** Elite units out of combat regain this share of full health every VET_REPAIR_TICKS. */
export const VET_REPAIR_SHARE = 0.01;
export const VET_REPAIR_TICKS = 20;

/** The rank a unit with this many kills has earned. */
export function vetFor(kills: number): number {
  let v = 0;
  while (v < VET_KILLS.length && kills >= VET_KILLS[v]) v++;
  return v;
}

/** Most orders a unit may hold in its waypoint queue, after the current one. */
export const ORDER_QUEUE_MAX = 12;

/** Riflemen who walk out of a structure that is destroyed or sold, by footprint area. */
export function survivorsFor(w: number, h: number): number {
  const area = w * h;
  return area >= 9 ? 3 : area >= 6 ? 2 : 1;
}

/** Medic: heals the most hurt own infantry (not itself) within range, this much every so often. */
export const MEDIC_RANGE = 2;
export const MEDIC_HEAL = 4;
export const MEDIC_HEAL_TICKS = 5;
/** How far an idle Medic looks for wounded infantry to walk to. */
export const MEDIC_SEEK = 6;

/** The Bastion: UnitSpec.selfRepair hit points every this many ticks, out of combat. */
export const SELF_REPAIR_TICKS = 10;

/**
 * Repair Bay: own vehicles within this distance of its footprint regain REPAIR_BAY_HP every
 * REPAIR_BAY_TICKS (half as often when power is short), paying REPAIR_COST_SHARE of their cost per
 * hit point, as structure repair does.
 */
export const REPAIR_BAY_RANGE = 1;
export const REPAIR_BAY_HP = 6;
export const REPAIR_BAY_TICKS = 5;

/** Selling returns this share of the cost, scaled by remaining health. */
export const SELL_RETURN = 0.5;
/** Repair costs this share of the cost per hit point restored, relative to cost/hp. */
export const REPAIR_COST_SHARE = 0.4;

/**
 * Brutal (round 9, fireline-round9-air.md 3.4) is the fifth difficulty, above Hard, for skirmishes and
 * Grand War only: never a campaign level (campaign/difficulty.ts CAMPAIGN_LEVELS) and never offered for
 * War for the Planet.
 */
export type Difficulty = 'easy' | 'normal' | 'hard' | 'brutal';

/**
 * 2026-12-12: the commander's memory of a player (aiMemory.ts), each figure 0 to 1, from their last few
 * battles: how early and how heavily they dig in, how fast they grow their economy, how much anti-air
 * they field, and how much of the time their army is out attacking. `battles` is how many it read.
 */
export interface FoeProfile {
  battles: number;
  turtle: number;
  greed: number;
  antiAir: number;
  aggression: number;
}

export interface DifficultySpec {
  label: string;
  blurb: string;
  /** Ticks between AI decisions. */
  period: number;
  firstAttack: number;
  attackInterval: number;
  firstWave: number;
  waveGrowth: number;
  waveCap: number;
  /** Multiplier on the AI's refinery income. */
  income: number;
  refineries: number;
  factories: number;
  turrets: number;
}

export const DIFFICULTIES: Record<Difficulty, DifficultySpec> = {
  easy: {
    label: 'Easy',
    blurb: 'A slow, cautious commander. First attack after about ten minutes, in small numbers.',
    period: 24,
    firstAttack: 6000,
    attackInterval: 3600,
    firstWave: 5,
    waveGrowth: 1,
    waveCap: 10,
    income: 0.8,
    refineries: 1,
    factories: 1,
    turrets: 2,
  },
  normal: {
    label: 'Normal',
    blurb: 'A fair fight. First attack around six minutes in; each wave larger than the last.',
    period: 12,
    firstAttack: 3600,
    attackInterval: 2400,
    firstWave: 7,
    waveGrowth: 2,
    waveCap: 16,
    income: 1,
    refineries: 2,
    factories: 1,
    turrets: 3,
  },
  hard: {
    label: 'Hard',
    blurb:
      'Quick decisions, two factories and early pressure from about four minutes. Its refineries pay a quarter more than yours.',
    period: 6,
    firstAttack: 2400,
    attackInterval: 1800,
    firstWave: 8,
    waveGrowth: 2,
    waveCap: 22,
    income: 1.25,
    refineries: 2,
    factories: 2,
    turrets: 4,
  },
  // Round 9 (fireline-round9-air.md 3.4). Its open advantages are BRUTAL's, below; this row's income is
  // BRUTAL.income so every reader of DIFFICULTIES[d].income agrees with the lobby.
  brutal: {
    label: 'Brutal',
    blurb:
      'Built not to be beaten. The sharpest commander, deciding every tick, with open advantages: income ×2, production and research in three quarters of the time, double the starting credits, and it knows where your base is from the first second.',
    period: 1,
    firstAttack: 2000,
    attackInterval: 1500,
    firstWave: 8,
    waveGrowth: 3,
    waveCap: 30,
    income: 2,
    refineries: 3,
    factories: 2,
    turrets: 3,
  },
};

/**
 * Brutal's open advantages (round 9, 3.4), every one stated in the lobby and nothing beyond them. A side
 * the Brutal commander plays (state.ts brutalSide) takes all four: what its refineries pay, its build
 * speed for structures and units (4/3 is three quarters of the time), its research speed likewise, and
 * its starting credits. Raised from the plan's x1.6, 0.8 and +50% after measuring: with those, level 9
 * crushed Hard more slowly than Marshal (level 8) did, so it was not the hardest setting.
 * Its fifth, knowing where the opponent's base is, is the knowledge every commander
 * already has (it sees the whole map); Brutal's commander uses it from its first decision (ai.ts).
 */
export const BRUTAL = { income: 2, buildRate: 4 / 3, researchRate: 4 / 3, startCredits: 2 } as const;
/** Brutal's advantages as the lobby states them. */
export const BRUTAL_ADVANTAGES: string[] = [
  'Income ×2',
  'Production and research in three quarters of the time',
  'Double the starting credits',
  'Knows where your base is from the start',
];

export const DEFAULT_DIFFICULTY: Difficulty = 'normal';
/** Hard's play or above: every check that gave Hard something more gives Brutal it too (round 9, 3.4). */
export const hardPlay = (d: Difficulty): boolean => d === 'hard' || d === 'brutal';

// ---- Difficulty levels: ranks (2026-11-29) ----------------------------------------------------------------
//
// Eight levels in place of three, as strategy games scale theirs: the commander's play comes from one
// of the three difficulties (how fast it decides, how it builds and fights), and each level adds a
// handicap or a bonus on top. Levels 2, 4 and 6 are Easy, Normal and Hard exactly. Below them the
// computer earns less, starts poorer and attacks later; above them it earns more, starts richer,
// builds faster and attacks sooner. It never cheats on sight or rules: every level sees the map the
// same way and pays for everything it builds. Only computer sides take a level's bonus.

// Round 9 (3.4): a ninth level, Brutal, is the Brutal difficulty with exactly BRUTAL's advantages.
export type Rank = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;
export const RANK_IDS: Rank[] = [1, 2, 3, 4, 5, 6, 7, 8, 9];

export interface RankSpec {
  name: string;
  /** The commander's play: one of the three difficulties. */
  play: Difficulty;
  /** What its refineries pay, as a multiple of the base rate (replaces the difficulty's income). */
  income: number;
  /** Its starting credits, as a multiple of the setup's. */
  startCredits: number;
  /** Its build speed, structures and units alike, as a multiple. */
  buildRate: number;
  /** Its first attack and the time between waves, as a multiple (under 1 is sooner). */
  attackMul: number;
  /** 2026-12-08: ticks between its decisions, in place of its play's (absent: the play's). */
  period?: number;
  blurb: string;
}

export const RANKS: Record<Rank, RankSpec> = {
  1: { name: 'Cadet', play: 'easy', income: 0.6, startCredits: 0.75, buildRate: 1, attackMul: 1.4, blurb: 'A gentle start. The cautious commander, earning a little over half what you do, and slow to attack.' },
  2: { name: 'Private', play: 'easy', income: 0.8, startCredits: 1, buildRate: 1, attackMul: 1, blurb: 'Easy as it has always been: a slow, cautious commander whose refineries pay a fifth less than yours.' },
  3: { name: 'Corporal', play: 'normal', income: 0.9, startCredits: 1, buildRate: 1, attackMul: 1.15, blurb: 'The fair-fight commander with a lighter purse and a little more time before each wave.' },
  4: { name: 'Sergeant', play: 'normal', income: 1, startCredits: 1, buildRate: 1, attackMul: 1, blurb: 'Normal as it has always been: an even fight, waves that grow on a steady clock.' },
  5: { name: 'Captain', play: 'hard', income: 1.1, startCredits: 1, buildRate: 1, attackMul: 1, blurb: 'The quick-thinking commander with two factories, earning a tenth more than you.' },
  6: { name: 'Major', play: 'hard', income: 1.25, startCredits: 1, buildRate: 1, attackMul: 1, blurb: 'Hard as it has always been: quick decisions, early pressure, refineries paying a quarter more.' },
  // 2026-11-30: softened from income 1.5 and starting credits 1.5. Measured, it was the largest step of
  // the eight: a Hard reference never won, and battles ended a third sooner than at Major.
  7: { name: 'Colonel', play: 'hard', income: 1.4, startCredits: 1, buildRate: 1.15, attackMul: 0.9, period: 2, blurb: 'The veteran commander: it thinks three times as fast, sizes each wave to beat your defences, raids your haulers and never stops researching. Earns two fifths more than you, builds faster and comes sooner. For players who win at Major.' },
  8: { name: 'Marshal', play: 'hard', income: 1.8, startCredits: 2, buildRate: 1.3, attackMul: 0.85, period: 2, blurb: 'The veteran commander with the biggest purse: waves sized to beat your defences, hauler raids, research that never stops, nearly double your income, double the starting credits and faster building.' },
  // Round 9 (fireline-round9-air.md 3.4): the Brutal commander, with exactly BRUTAL's advantages.
  9: { name: 'Brutal', play: 'brutal', income: BRUTAL.income, startCredits: BRUTAL.startCredits, buildRate: BRUTAL.buildRate, attackMul: 1, blurb: 'A setting you are not expected to win. The sharpest commander there is, deciding every tick: research never paused, waves sized to beat your defence, fire focused on your weakest exposed units, damaged units pulled back to repair, attacks from several sides on a large map and the whole air war. Its open advantages, and there are no others: income ×2, production and research in three quarters of the time, double the starting credits, and it knows where your base is from the start.' },
};

/** The rank each difficulty is, for a battle set up before levels. */
export const RANK_OF: Record<Difficulty, Rank> = { easy: 2, normal: 4, hard: 6, brutal: 9 };

/** A rank's numbers applied to a difficulty spec's attack timing (the same object when the multiple is 1). */
export function rankTiming(spec: DifficultySpec, rank: Rank | null | undefined): DifficultySpec {
  const mul = rank ? RANKS[rank].attackMul : 1;
  const period = rank ? RANKS[rank].period : undefined;
  if (mul === 1 && period === undefined) return spec;
  return { ...spec, firstAttack: Math.round(spec.firstAttack * mul), attackInterval: Math.round(spec.attackInterval * mul), ...(period ? { period } : {}) };
}

/**
 * Each side's name. Sides 2 and 3 exist for battles of three or four sides; no lobby option creates
 * them yet (see fireline-round4-design.md, workstream B), but every system handles them.
 */
export const SIDE_NAMES: Record<Owner, string> = { 0: 'Meridian Corps', 1: 'Ashen Combine', 2: 'Verdant Front', 3: 'Ochre Legion' };

// ---- Heroes, abilities and support powers (campaign) ------------------------------------------
//
// The contract every campaign workstream codes against; see fireline-campaign-design.md.

export type AbilityTarget = 'none' | 'building';

export interface AbilitySpec {
  name: string;
  blurb: string;
  /** Ticks before it can be used again, at hero level 1. */
  cooldown: number;
  target: AbilityTarget;
  /** Tiles from the hero to the target's footprint. */
  range: number;
}

export const HERO_ABILITY: Record<HeroKind, AbilitySpec> = {
  spy: {
    name: 'Infiltrate',
    blurb:
      'Right-click an enemy structure: the Spy walks there and slips inside (he is not lost). Refinery: steal half their credits, up to 1500. Generator: their power fails for 60s. Comms Uplink: reveal the whole map. War Factory or Barracks: their production stops for 45s; at a War Factory, the next vehicle it finishes after that comes out on your side (forged orders). Research Lab or Tech Centre: steal a technology they have finished, or set back what they are researching; in a campaign mission a Tech Centre gives up the plans of a machine they field that you cannot build, yours to keep if you win. Command Yard: reveal their base and halve their next attack wave; in a Grand War with diplomacy, also turn a rival power\'s commander (a ceasefire at once, and five minutes leaning your way). Right-click an enemy hero or General: he follows him unseen and, once beside him with Infiltrate ready, kills him; Infiltrate then recharges four times as long and his cover is blown. Wherever he goes in he leaves a listening post: you see seven tiles round that structure and read its owner\'s research and production, until their Spy or Intelligence Centre finds it. A structure he has been into is on guard for four minutes (a Generator, their whole grid). A working Intelligence Centre of your own makes each of these half as strong again.',
    cooldown: 450,
    target: 'building',
    range: 1,
  },
  commando: {
    name: 'Detonate',
    blurb:
      'Right-click an enemy structure: the Commando walks there and plants a remote charge, two seconds beside it (a hit stops him). He carries three satchels and gets one back every 30 seconds. Detonate sets off every charge of his within 20 tiles on the next tick: a charge destroys anything but a Command Yard, which loses 60% of its health to each, and three going off together destroy it. Their owner sees a charge only with a unit within 3 tiles of it or a working Intelligence Centre close by; then infantry ordered to it defuse it in 3 seconds, an Engineer at once. Kill him and his charges are dead; drive him more than 20 tiles off and they wait.',
    // Ticks between satchels (SATCHEL_REFILL_TICKS): Detonate itself never waits.
    cooldown: 300,
    target: 'none',
    range: 1,
  },
  engineer: {
    name: 'Capture',
    blurb: 'Right-click an enemy structure: the Engineer walks there and takes it over (not a Command Yard) after 5 seconds beside it, interrupted if he moves or is hurt. Right-click one of your own damaged structures: he walks there and mends it, free. Standing still beside your own structures for 3 seconds he sweeps them: he finds a listening post, voids forged orders and defuses any enemy charge within 3 tiles of him, seen or not. Right-click your own structure where a charge has been spotted: he walks to it and defuses it at once. Right-click one of your own whole structures with Capture ready: he rigs it to blow (at most 3), set off by an enemy capture or Spy, hidden from all but an enemy Engineer within 4 tiles, who defuses it before he captures.',
    cooldown: 200,
    target: 'building',
    range: 1,
  },
  ace: {
    name: 'Overdrive',
    blurb: 'For 10 seconds the Ace moves half again as fast and reloads in two thirds of the time.',
    cooldown: 450,
    target: 'none',
    range: 0,
  },
};

/**
 * The old demolition charge's fuse: a save from before remote charges (C1) keeps its charge, which goes
 * off at the tick it was due (the renderer draws the fuse over this many ticks). Then the ticks from
 * starting a capture to owning the structure.
 */
export const CHARGE_FUSE = 30;
export const CAPTURE_TICKS = 50;
export const OVERDRIVE_TICKS = 100;
/**
 * The Engineer (fireline-heroes-design.md §2). E1: told to his own side's damaged structure (a
 * right-click), he walks there and mends it, free, this many hit points a tick.
 * E2: standing still ENGINEER_SWEEP_TICKS within ENGINEER_SWEEP_REACH tiles of one of his own side's
 * structures, he sweeps it: a listening post in it is found, forged orders in it are voided, and a
 * Commando's charge on any of his side's structures within CHARGE_SPOT_RANGE tiles of him is defused.
 * CHARGE_SPOT_RANGE is also the Commando's remote charges' spotting range (§1, C1).
 */
export const ENGINEER_STRUCT_REPAIR = 1;
export const ENGINEER_SWEEP_TICKS = 30;
export const ENGINEER_SWEEP_REACH = 1;
export const CHARGE_SPOT_RANGE = 3;
/**
 * The Commando's remote charges (commandos.ts, fireline-heroes-design.md §1 C1). Told to attack an enemy
 * structure he walks within his reach of it and plants a charge in CHARGE_PLANT_TICKS standing beside it
 * (any loss of health stops him). He carries COMMANDO_SATCHELS (one more with the Extra satchel talent)
 * and gets one back every SATCHEL_REFILL_TICKS (his ability's cooldown, so his level and the Short fuse
 * talent shorten it). Detonate sets off every charge of his within DETONATE_RANGE on the next tick; one
 * destroys a structure, a Command Yard loses CHARGE_HQ_SHARE of its full health to each, and
 * CHARGE_HQ_CHARGES going off together destroy it (fewer never take its last hit point). A charge is
 * hidden from its structure's side unless one of its team's units stands within CHARGE_SPOT_RANGE of it
 * or a working Intelligence Centre of the team is within INTEL_SWEEP_RADIUS. Seen, infantry ordered to
 * the structure defuse it in DEFUSE_TICKS within DEFUSE_REACH of it; an Engineer defuses it at once.
 * When the Commando dies his charges are dead.
 */
export const CHARGE_PLANT_TICKS = 20;
export const COMMANDO_SATCHELS = 3;
export const SATCHEL_REFILL_TICKS = 300;
export const DETONATE_RANGE = 20;
export const CHARGE_HQ_CHARGES = 3;
export const DEFUSE_TICKS = 30;
export const DEFUSE_REACH = 1.5;
// heroes:E3 begin. The Engineer's booby-trapped structures (engineers.ts, fireline-heroes-design.md §2 E3).
/**
 * Told to one of his own side's whole structures (not a Command Yard) with Capture ready, the Engineer
 * rigs it in RIG_TICKS standing beside it (any wound stops him; Capture's recharge starts when it is
 * done). A side keeps at most RIG_MAX. A rig is hidden from every other team except by an enemy
 * Engineer within RIG_SPOT_RANGE tiles of the structure. An enemy capture completed there, or an enemy
 * Spy going in, sets it off: the structure is destroyed and every unit not of the rigging side within
 * RIG_RADIUS tiles of it takes RIG_BLAST (less toward the edge); the Spy dies and plants no listening
 * post. An enemy Engineer who sees it defuses it in RIG_DEFUSE_TICKS beside it before he captures.
 */
export const RIG_TICKS = 50;
export const RIG_MAX = 3;
export const RIG_SPOT_RANGE = 1.5;
/**
 * A rig is hard to spot (the owner's call, 2026-12-26): an enemy Engineer finds one only standing still
 * within RIG_SPOT_RANGE of the structure for RIG_SEARCH_TICKS, not capturing (`Unit.search`). A capture
 * ordered in a hurry trips it; one who looks first defuses it. The computer looks first on Normal and Hard.
 */
export const RIG_SEARCH_TICKS = 30;
export const RIG_BLAST = 250;
export const RIG_RADIUS = 2.5;
export const RIG_DEFUSE_TICKS = 40;
// heroes:E3 end.
// heroes:E4 begin. The Engineer's field works (engineers.ts, fireline-heroes-design.md §2 E4, the sandbag half).
/**
 * Told to a point of his own ground (where his side may build a Sandbag Wall), the Engineer walks beside
 * it and raises a line of FIELDWORKS_LENGTH Sandbag Walls across his way there, one every FIELDWORKS_TICKS,
 * free, each laid within FIELDWORKS_REACH tiles of where he stands. A tile he cannot build on is skipped.
 */
export const FIELDWORKS_LENGTH = 3;
export const FIELDWORKS_TICKS = 30;
export const FIELDWORKS_REACH = 2;
// heroes:E4 end.
// heroes:E5 begin. The Engineer's reverse engineering (engineers.ts, fireline-heroes-design.md §2 E5).
/**
 * (The design's REVERSE_TICKS: that name is the Armour Command's reverse.) Told to a structure his side captured (`Building.takenFrom`), a War Factory, Barracks, Research Lab or
 * Tech Centre, the Engineer dismantles it in DISMANTLE_TICKS standing beside it (any wound stops him). A War
 * Factory or Barracks adds the other army's best unit of its kind that his side cannot field to his side's
 * build list for the battle; a Research Lab or Tech Centre pays back DISMANTLE_REFUND of its price and gives
 * one technology the other side has finished. With nothing to learn, the structure pays back DISMANTLE_REFUND.
 */
export const DISMANTLE_TICKS = 200;
export const DISMANTLE_REFUND = 0.5;
// heroes:E5 end.
// heroes:E6 begin. Detonating a rig by hand (engineers.ts, fireline-heroes-design.md §2 E6).
/**
 * While the Engineer who rigged a structure lives, his side may set it off by hand (the bait: let the
 * enemy gather to retake it): on the next tick it goes up with DETONATE_BLAST, less toward the edge, on
 * every ground unit not of the side within RIG_DETONATE_RADIUS tiles of it. The computer sets one off
 * when enemy units worth DETONATE_VALUE credits stand in reach and none of its allies' do. In a Grand War
 * with diplomacy, a blast that catches an ally's units costs RIG_FRIENDLY_TRUST of that ally's trust.
 */
export const DETONATE_BLAST = 400;
export const RIG_DETONATE_RADIUS = 3;
export const DETONATE_VALUE = 2000;
export const RIG_FRIENDLY_TRUST = 10;
// heroes:E6 end.
/**
 * heroes:C2. Blowing bridges (bridges.ts, fireline-heroes-design.md §1 C2; vast maps, the only size with
 * bridges). Told to a bridge (the `task` order), the Commando walks onto it and plants a charge in
 * CHARGE_PLANT_TICKS, a satchel spent; Detonate sets it off with his others. The whole span (the bridge
 * tiles joined to it four ways) goes into `s.brokenBridges` and is read as ravine from then on; every
 * ground unit on it dies. E4: an Engineer hero or Pioneers told to a broken span rebuild it in
 * BRIDGE_REPAIR_TICKS standing beside it. The computer's Commando blows a bridge in front of an enemy
 * wave of AI_BRIDGE_WAVE ground units or more within AI_BRIDGE_WATCH tiles of it.
 */
export const BRIDGE_REPAIR_TICKS = 400;
/** How close to a span's tile the rebuilder must stand (and the Commando to plant on it). */
export const BRIDGE_REACH = 1.5;
export const AI_BRIDGE_WAVE = 6;
export const AI_BRIDGE_WATCH = 16;
/**
 * heroes:C3. Painting a target (commandos.ts, §1 C3). The Commando's Paint (key G, the `mark` action): he
 * holds a beam on a point within PAINT_RANGE for PAINT_TICKS, standing still; then PAINT_SHELLS shells of
 * PAINT_SHELL_DAMAGE (splash PAINT_SPLASH) land on it over PAINT_SALVO_TICKS, and every artillery piece of his
 * side with the point in range fires on it once, exactly there. PAINT_COOLDOWN before he paints again. The
 * beam is seen by every enemy who sees either end; moving, any wound, or smoke at either end cancels it.
 */
export const PAINT_RANGE = 8;
export const PAINT_TICKS = 40;
export const PAINT_SHELLS = 5;
export const PAINT_SHELL_DAMAGE = 110;
export const PAINT_SPLASH = 1.5;
export const PAINT_SALVO_TICKS = 20;
export const PAINT_COOLDOWN = 1200;
/**
 * heroes:C4. Hijacking a vehicle (commandos.ts, §1 C4; the design's one vehicle theft). Told to attack an
 * enemy ground vehicle costing up to HIJACK_MAX_COST (no hero, General, aircraft or ship, nobody aboard), the
 * Commando walks within HIJACK_REACH and, once it has stood still HIJACK_STILL_TICKS (Armour Command's own count
 * of stillness where it keeps one, else his watch beside it), takes HIJACK_TICKS to get in: it changes side
 * with him inside (`Unit.crewOf`). He ejects at half health if it is destroyed, or on Unload. Enemy infantry
 * within HIJACK_GUARD_RANGE of it, a wound, or the vehicle moving stops him.
 */
export const HIJACK_MAX_COST = 1600;
export const HIJACK_STILL_TICKS = 20;
export const HIJACK_TICKS = 30;
export const HIJACK_GUARD_RANGE = 3;
export const HIJACK_REACH = 1.2;
/**
 * heroes:C5. Tripwires (commandos.ts, §1 C5). Ctrl + right-click a point: the Commando walks there and lays a
 * hidden satchel in CHARGE_PLANT_TICKS (a satchel spent; any wound stops him), at most TRAP_MAX of his at a time.
 * It goes off on the first enemy ground unit within TRAP_RADIUS for TRAP_DAMAGE, or is gone after TRAP_TICKS.
 * Seen and defused like a charge (chargeSeen, DEFUSE_TICKS, an Engineer at once, the Engineer's sweep); a man
 * defusing it never sets it off.
 */
export const TRAP_RADIUS = 1.5;
export const TRAP_DAMAGE = 180;
export const TRAP_TICKS = 3000;
export const TRAP_MAX = 2;
/**
 * heroes:C6. Snatching a General or a hero (commandos.ts, §1 C6). Told to attack an enemy field General or hero
 * on foot below SNATCH_HP_SHARE of his health, the Commando closes to SNATCH_REACH and takes SNATCH_TICKS to
 * overpower him; then he carries him at SNATCH_SPEED of his pace, and within SNATCH_DELIVER of his own side's
 * Command Yard (a Barracks if he has none) the captive goes into the prisoners module (takePrisoner). Any wound
 * to the Commando and he drops him.
 */
export const SNATCH_HP_SHARE = 0.25;
export const SNATCH_TICKS = 20;
export const SNATCH_SPEED = 0.6;
export const SNATCH_REACH = 1.2;
export const SNATCH_DELIVER = 2;
/**
 * The Ace's kill marks (ace.ts, fireline-heroes-design.md §3 A1). Each enemy unit she destroys adds a
 * mark, up to ACE_MARKS_MAX, carried between campaign missions in her hero record.
 *
 * - Painted, with ACE_DREAD_MARKS or more, enemy ground units within ACE_DREAD_RADIUS that can see her
 *   (within their own sight) waver: reload ACE_DREAD_RELOAD times slower, and with Infantry Command a
 *   soldier is pinned down. The mark is refreshed every ACE_DREAD_SCAN ticks and lasts ACE_DREAD_TICKS.
 *   Elite units, units in their own General's aura, heroes and Generals are immune.
 * - Plain (the default), the enemy sees an ordinary Tank and the computer's Spy leaves her alone, until
 *   ACE_GIVEAWAY_HITS hits within ACE_GIVEAWAY_TICKS give her away for ACE_SHOWN_TICKS. An enemy Spy within SPY_SPOT_RANGE or a working enemy Intelligence Centre within
 *   INTEL_SWEEP_RADIUS sees through plain colours.
 * - Repainting either way takes ACE_REPAINT_TICKS standing still; moving stops it.
 * - The computer's units prefer an enemy Ace wearing her marks painted as if she stood ACE_FOCUS_TILES
 *   nearer, and switch to her within ACE_FOCUS_RANGE.
 */
export const ACE_MARKS_MAX = 20;
export const ACE_DREAD_MARKS = 5;
export const ACE_DREAD_RADIUS = 6;
export const ACE_DREAD_RELOAD = 1.2;
export const ACE_DREAD_SCAN = 5;
export const ACE_DREAD_TICKS = 10;
export const ACE_REPAINT_TICKS = 50;
export const ACE_GIVEAWAY_HITS = 3;
export const ACE_GIVEAWAY_TICKS = 100;
export const ACE_SHOWN_TICKS = 300;
export const ACE_FOCUS_TILES = 2;
export const ACE_FOCUS_RANGE = 8;
/**
 * The Ace bailed out (ace.ts, fireline-heroes-design.md §3 A2). Her tank destroyed, she climbs out on foot
 * (ACE_AFOOT_UNIT: ACE_AFOOT_HP at level 1, her marks halved) instead of falling; on foot no enemy sees her
 * beyond ACE_AFOOT_SPOT tiles (an enemy Spy or Intelligence Centre still does). Standing within
 * ACE_REMOUNT_RANGE of her side's War Factory or Command Yard for ACE_REMOUNT_TICKS, she remounts in a new
 * prototype (ACE_REMOUNT_COST credits in free play, free in a mission). Enemy infantry within
 * ACE_CAPTURE_RANGE of her for ACE_CAPTURE_TICKS take her prisoner (prisoners.ts). Killed on foot, she falls
 * as before.
 */
export const ACE_AFOOT_HP = 60;
export const ACE_AFOOT_SPOT = 3;
export const ACE_REMOUNT_RANGE = 2;
export const ACE_REMOUNT_TICKS = 300;
export const ACE_REMOUNT_COST = 800;
export const ACE_CAPTURE_TICKS = 40;
export const ACE_CAPTURE_RANGE = 1.5;
/** The computer sends at most this many soldiers to take an enemy Ace it has found on foot. */
export const ACE_CAPTURE_SQUAD = 2;
/**
 * The Ace's platoon (ace.ts, fireline-heroes-design.md §3 A3). In her tank, with up to ACE_PLATOON_MAX of her
 * side's tanks (ACE_TANK_KINDS) within ACE_PLATOON_RANGE: members within that range of her reload in
 * ACE_PLATOON_RELOAD of the time, take up her target and share Overdrive's speed. Knocked out, the platoon is
 * broken and its members waver (the dread mark) for ACE_PLATOON_LEADERLESS_TICKS.
 */
export const ACE_PLATOON_MAX = 3;
export const ACE_PLATOON_RANGE = 6;
export const ACE_PLATOON_RELOAD = 0.9;
export const ACE_PLATOON_LEADERLESS_TICKS = 150;
/** The kinds the Ace counts as tanks: a platoon's members (A3) and what she may take the wheel of (A6, less the Atomic Tank). */
export const ACE_TANK_KINDS: readonly UnitKind[] = ['tank', 'flametank', 'bastion', 'railtank', 'atomictank', 'tankdestroyer'];
/**
 * The nemesis (ace.ts, fireline-heroes-design.md §3 A4). Rival Aces sense each other within ACE_SENSE_RANGE (twice
 * that for one holding a grudge): each side is told where, and knows the other for what she is. Both in their
 * tanks within ACE_DUEL_RANGE, they duel: each does ACE_DUEL_MUL damage to the other. Knocking out a rival Ace
 * in her tank is worth ACE_DUEL_MARKS kill marks, and the one knocked out holds a grudge: her shots at that rival
 * do ACE_GRUDGE_MUL at any range. A computer Ace under ACE_DUEL_RETREAT of her health in a duel pulls back.
 */
export const ACE_SENSE_RANGE = 12;
export const ACE_DUEL_RANGE = 7;
export const ACE_DUEL_MUL = 1.3;
export const ACE_DUEL_MARKS = 3;
export const ACE_GRUDGE_MUL = 1.3;
export const ACE_DUEL_RETREAT = 0.4;
/**
 * The campaign's Major Kessel of the Combine (A4): an enemy Ace in the missions that name him (MissionSpec.kessel),
 * at KESSEL_LEVEL with KESSEL_MARKS painted on, each one level and KESSEL_MARKS_PER_RETURN marks more for every
 * mission he has got away from. Beaten in his tank he walks home and escapes; destroyed (or taken) on foot he is
 * gone from the campaign for good.
 */
export const KESSEL_LEVEL = 2;
export const KESSEL_MARKS = 4;
export const KESSEL_MARKS_PER_RETURN = 3;
/**
 * Ram and last stand (ace.ts, fireline-heroes-design.md §3 A5). In Overdrive, once per Overdrive, the Ace rams an
 * enemy ground vehicle within ACE_RAM_RANGE: it loses ACE_RAM_SHARE of its full health and is stunned (neither
 * moves nor fires) for ACE_RAM_STUN_TICKS; she loses ACE_RAM_SELF of hers. The first time in a life (since she last
 * mounted a tank) she drops below ACE_STAND_AT of her health, she makes a last stand for ACE_STAND_TICKS: her shots
 * do ACE_STAND_MUL, and each kill gives back ACE_STAND_HEAL of her health.
 */
export const ACE_RAM_RANGE = 1.6;
export const ACE_RAM_SHARE = 0.3;
export const ACE_RAM_STUN_TICKS = 20;
export const ACE_RAM_SELF = 0.1;
export const ACE_STAND_AT = 0.2;
export const ACE_STAND_TICKS = 150;
export const ACE_STAND_MUL = 1.3;
export const ACE_STAND_HEAL = 0.1;
/**
 * Taking the wheel (ace.ts, fireline-heroes-design.md §3 A6). On foot, the Ace climbs into one of her own side's
 * tanks (ACE_WHEEL_KINDS) within ACE_WHEEL_RANGE and fights it as herself: her level, talents, marks and Overdrive on
 * its numbers. Her prototype comes back only at home (the remount rule, A2), and the tank she borrowed is handed
 * back there. Never an enemy's: the Commando's hijack is the one theft in the design.
 */
export const ACE_WHEEL_RANGE = 1.6;
export const ACE_WHEEL_KINDS: readonly UnitKind[] = ACE_TANK_KINDS.filter(k => k !== 'atomictank');
/** The Ace on foot: a pistol and a rifleman's pace. Read through unitSpecOf (specs.ts), never UNITS. */
export const ACE_AFOOT_UNIT: UnitSpec = {
  name: 'The Ace (on foot)',
  category: 'infantry',
  cost: 0,
  buildTicks: 0,
  hp: ACE_AFOOT_HP,
  armor: 'infantry',
  speed: 0.065,
  sight: 6,
  weapon: { kind: 'bullet', damage: 8, range: 3, cooldown: 12 },
  requires: [],
  blurb: 'The Ace, bailed out of her tank and walking home to remount.',
  hero: true,
};
/**
 * Spies (fireline-spies-design.md). A Spy is unseen by everything but the other side's Spies: an enemy
 * Spy within SPY_SPOT_RANGE tiles unmasks him (and he unmasks it), and so does a working enemy
 * Intelligence Centre within INTEL_SWEEP_RADIUS. Unmasked, or having fired, his cover is blown to
 * every enemy for SPY_BLOWN_TICKS, and their armed troops within SPY_ALERT_RADIUS turn on him.
 */
export const SPY_SPOT_RANGE = 5;
export const SPY_BLOWN_TICKS = 150;
export const SPY_ALERT_RADIUS = 8;
/** A working Intelligence Centre blows the cover of any enemy Spy within this many tiles of its centre. */
export const INTEL_SWEEP_RADIUS = 9;
/**
 * A side with a working Intelligence Centre reads what its Spy brings home: a blackout and a sabotage
 * last this much longer, and a Refinery gives up this much more (cap and share both).
 */
export const INTEL_SPY_BOOST = 1.5;
/**
 * A structure a Spy has been into is on guard for this long and no Spy gets in again meanwhile; a
 * Generator puts every Generator of its side on guard. Without it an unseen Spy cut a base's power
 * for good: 21 blackouts in a row in a scripted Blackout.
 */
export const SPY_WARY_TICKS = 2400;
/**
 * The listening post (fireline-spies-design.md §9): every structure a Spy enters keeps a bug of his
 * side's. While it stays, his side sees this many tiles round the structure (from its edge) and reads its
 * owner's research and production in the Intelligence panel. Found by the owner's Spy within
 * SPY_SPOT_RANGE of the structure or its working Intelligence Centre within INTEL_SWEEP_RADIUS.
 */
export const BUG_SIGHT = 7;
/**
 * Turning a commander (Grand War with diplomacy; grandDiplomacy.ts turnCommander). A Spy who gets into a
 * computer power's Command Yard turns its commander toward his side: its trust in that side rises by
 * TURN_TRUST, a war between them becomes a ceasefire at once, and for TURN_TICKS its interest in war on
 * that side falls by TURN_WAR. The same power can be turned toward the same side again only TURN_COOL
 * after the last time. If the power finds the listening post in its Command Yard while turned, the turn
 * is exposed: it ends, and its trust in the Spy's side falls by TURN_EXPOSED.
 */
export const TURN_TRUST = 20;
export const TURN_TICKS = 3000;
export const TURN_COOL = 6000;
export const TURN_WAR = 40;
export const TURN_EXPOSED = 30;

/**
 * Double agent (fireline-spies-design.md §12): an enemy Spy who falls within reach of a working
 * Intelligence Centre is taken by its garrison and talks. His side's next attack wave is shown to the
 * captor's side for at most DEBRIEF_TICKS (five minutes), or until that wave is spent: each member and
 * DEBRIEF_SIGHT tiles round him, and DEBRIEF_GATHER tiles round the point where it gathers.
 */
export const DEBRIEF_TICKS = 3000;
export const DEBRIEF_SIGHT = 3;
export const DEBRIEF_GATHER = 5;
/**
 * Assassinate (spies.ts, fireline-spies-design.md §11). A Spy ordered at an enemy hero or General walks
 * up unseen and, within ASSASSIN_RANGE tiles with Infiltrate ready, kills him outright. Infiltrate then
 * recharges ASSASSIN_COOLDOWN_MUL times as long, and the Spy's cover is blown at once.
 */
export const ASSASSIN_RANGE = 1.5;
export const ASSASSIN_COOLDOWN_MUL = 4;
/** A Research Lab infiltrated with nothing to steal: the share of the research under way that is lost. */
export const SPY_RESEARCH_SETBACK = 0.5;
/** The Engineer repairs own vehicles within this range by this many hp per tick. */
export const ENGINEER_REPAIR_RANGE = 1.5;
export const ENGINEER_REPAIR_PER_TICK = 2;

/** Hero experience: total xp needed for each level, level 1 at index 0. Kills give xp in battle. */
export const HERO_LEVEL_XP = [0, 100, 250, 500, 900];
export const HERO_MAX_LEVEL = HERO_LEVEL_XP.length;
/** Per level above 1: health and damage up, ability cooldown down. */
export const HERO_HP_PER_LEVEL = 0.08;
export const HERO_DAMAGE_PER_LEVEL = 0.08;
export const HERO_COOLDOWN_PER_LEVEL = 0.06;
/** Xp a hero earns for a kill: a unit is worth its cost / 20 (min 5), a structure 40. */
export const HERO_XP_STRUCTURE = 40;

/**
 * Hero talents (2026-12-10): at level 3 and again at level 5 a campaign hero takes one of two talents,
 * chosen between missions (campaign/progression.ts chooseTalent) and carried in the save. Each talent is
 * one of four plain effects, named for the hero. A hero with no talents plays exactly as before.
 */
/** 'satchel': the Commando's Extra satchel, one more carried (commandos.ts, C7). */
export type TalentEffect = 'hp' | 'cooldown' | 'damage' | 'regen' | 'satchel';
export interface TalentSpec {
  name: string;
  blurb: string;
  effect: TalentEffect;
}
/** The level each tier opens at: tier 0 at level 3, tier 1 at level 5. */
export const TALENT_LEVELS = [3, 5] as const;
export const TALENT_HP_MUL = 1.15;
export const TALENT_DAMAGE_MUL = 1.15;
export const TALENT_COOLDOWN_MUL = 0.8;
/** Field repairs: this share of full health back every second, out of combat or in it. */
export const TALENT_REGEN_PER_SECOND = 0.005;
const T = (name: string, effect: TalentEffect, blurb: string): TalentSpec => ({ name, effect, blurb });
export const HERO_TALENTS: Record<HeroKind, [[TalentSpec, TalentSpec], [TalentSpec, TalentSpec]]> = {
  spy: [
    [T('Iron nerve', 'hp', '15% more health.'), T('Quick study', 'cooldown', 'Infiltrate is ready again 20% sooner.')],
    [T('Sharpshooter', 'damage', '15% more damage.'), T('Field kit', 'regen', 'Recovers 0.5% of full health a second.')],
  ],
  commando: [
    [T('Hardened', 'hp', '15% more health.'), T('Short fuse', 'cooldown', 'A satchel back 20% sooner.')],
    [T('Extra satchel', 'satchel', 'Carries four satchels instead of three.'), T('Second wind', 'regen', 'Recovers 0.5% of full health a second.')],
  ],
  engineer: [
    [T('Plated vest', 'hp', '15% more health.'), T('Efficient', 'cooldown', 'Capture is ready again 20% sooner.')],
    [T('Overcharged tools', 'damage', '15% more damage.'), T('Self-repair', 'regen', 'Recovers 0.5% of full health a second.')],
  ],
  ace: [
    [T('Reinforced hull', 'hp', '15% more health.'), T('Hot engine', 'cooldown', 'Overdrive is ready again 20% sooner.')],
    [T('Gunnery', 'damage', '15% more damage.'), T('Field repairs', 'regen', 'Recovers 0.5% of full health a second.')],
  ],
};
/** The talents a hero holds, as the string carried on its unit ('a', 'b' or '-' per tier). */
export function talentEffects(kind: HeroKind, talents: string | undefined): TalentEffect[] {
  if (!talents) return [];
  const out: TalentEffect[] = [];
  for (let tier = 0; tier < 2; tier++) {
    const c = talents[tier];
    if (c === 'a' || c === 'b') out.push(HERO_TALENTS[kind][tier][c === 'a' ? 0 : 1].effect);
  }
  return out;
}

export function heroLevelFor(xp: number): number {
  let l = 1;
  while (l < HERO_MAX_LEVEL && xp >= HERO_LEVEL_XP[l]) l++;
  return l;
}

export type SupportPower = 'recon' | 'barrage' | 'reinforce' | 'missile' | 'cruise' | 'irondome' | 'paradrop' | /* Air Command (round 9) */ 'airstrike' | /* Infantry Command (round 10) */ 'rangers' | /* Armour Command (round 11) */ 'smoke' | /* Naval Command (round 12) */ 'bombard' | /* Doctrine Generals' signatures (fireline-heroes-design.md §5, D1) */ 'laststand' | 'ironcolumn' | 'feint' | 'jamming' | /* heroes:D6 */ 'airlift' | 'ambush';

export interface PowerSpec {
  name: string;
  blurb: string;
  cooldown: number;
  /** Tiles. For barrage, the blast radius; for recon, how far it reveals. */
  radius: number;
}

export const POWERS: Record<SupportPower, PowerSpec> = {
  recon: { name: 'Recon sweep', blurb: 'Reveal a wide area of the map for 15 seconds.', cooldown: 1200, radius: 9 },
  barrage: { name: 'Artillery barrage', blurb: 'Eight shells land across the target area over four seconds.', cooldown: 1800, radius: 3 },
  reinforce: { name: 'Reinforcements', blurb: 'Four riflemen and a tank arrive at the map edge nearest your base.', cooldown: 2400, radius: 0 },
  missile: {
    name: 'Missile strike',
    blurb: 'One missile, one huge blast. The target is marked for everyone to see four seconds before it lands.',
    cooldown: 4800,
    radius: 4,
  },
  cruise: {
    name: 'Cruise missile',
    blurb: 'A fast, low precision strike on one target: little warning, a tight blast, hard on structures.',
    cooldown: 2400,
    radius: 1.5,
  },
  irondome: {
    name: 'Iron Dome',
    blurb: 'For 20 seconds a defence shield over the area fires at up to 12 incoming shells, missiles and bombs, bringing down three in four.',
    cooldown: 1800,
    radius: 6,
  },
  paradrop: {
    name: 'Paratroopers',
    blurb: 'Five riflemen and two Rocketeers parachute onto ground you have scouted, clear of enemy structures.',
    cooldown: 3000,
    radius: 0,
  },
  // Air Command (round 9): granted by the Airfield (SKIRMISH_POWERS), which only an Air Command battle offers.
  airstrike: {
    name: 'Air strike',
    blurb: 'Three supersonic jets cross the map in seconds from your edge, drop six guided bombs on ground you have scouted and are gone before most anti-air can turn.',
    cooldown: 2400,
    radius: 3,
  },
  // Infantry Command (round 10): granted by the Infantry School (SKIRMISH_POWERS), which only an Infantry Command battle offers.
  rangers: {
    name: 'Rangers',
    blurb: 'Two Machine Gun Teams, two AT Teams and two Marksmen land dug in on ground you have scouted, clear of enemy structures.',
    cooldown: 3600,
    radius: 0,
  },
  // Armour Command (round 11): granted by the Armour Works with Combat engineering (syncSkirmishPowers), which only an Armour Command battle offers.
  smoke: {
    name: 'Smoke screen',
    blurb: 'A bank of smoke on ground you have scouted: for twenty seconds nothing inside it can be seen by the enemy from more than two tiles away.',
    cooldown: 1800,
    radius: 3,
  },
  // Naval Command (round 12): granted by the Dry Dock with Naval strike (syncSkirmishPowers), which only a Naval Command battle offers.
  bombard: {
    name: 'Shore bombardment',
    blurb: 'Your fleet fires eight heavy shells across the area over four seconds, on scouted ground within ten tiles of one of your warships.',
    cooldown: 2400,
    radius: 3,
  },
  // Doctrine Generals' signature powers (fireline-heroes-design.md §5, D1; doctrine.ts): granted with
  // setup.generalCommand to a side fighting under the General (DOCTRINE_POWER), first charged after
  // DOCTRINE_FIRST_CHARGE. The blurbs are written out from the constants below by doctrineBlurb.
  laststand: { name: 'Last Stand', blurb: 'General Hale: on your own ground your units and structures take less damage for a while.', cooldown: 3600, radius: 0 },
  ironcolumn: { name: 'Iron Column', blurb: 'General Voss: your vehicles move faster and repair as they go for a while.', cooldown: 3000, radius: 0 },
  feint: { name: 'Feint', blurb: 'General Kade: phantom tanks march on the point and set off the enemy\'s alert. An enemy Spy or Intelligence Centre sees through them.', cooldown: 3000, radius: 0 },
  jamming: { name: 'Radar Jamming', blurb: 'General Ilse: the target\'s radar and recon go dark and its anti-air near the point reloads slowly.', cooldown: 3000, radius: 8 },
  // heroes:D6.
  airlift: { name: 'Airlift', blurb: 'General Marlow: troops at home are flown to the point you choose, clear of enemy structures.', cooldown: 3600, radius: 0 },
  ambush: { name: 'Ambush', blurb: 'General Reyes: an unseen ambush at the point: your infantry there hit harder and the enemy is slowed.', cooldown: 3000, radius: 8 },
};

// ---- Doctrine Generals' signature powers (fireline-heroes-design.md §5, D1; src/sim/doctrine.ts) --
/** Each doctrine General's signature power. */
export const DOCTRINE_POWER: Record<GeneralId, SupportPower> = { hale: 'laststand', voss: 'ironcolumn', kade: 'feint', ilse: 'jamming', marlow: 'airlift', reyes: 'ambush' };
/** The signature powers, in General order. */
export const DOCTRINE_POWERS: SupportPower[] = ['laststand', 'ironcolumn', 'feint', 'jamming', 'airlift', 'ambush'];
/** A signature power is first ready this many ticks into the battle (five minutes). */
export const DOCTRINE_FIRST_CHARGE = 3000;
/** Signature powers that need no point: they fire at once from the power bar. */
export const DOCTRINE_INSTANT: SupportPower[] = ['laststand', 'ironcolumn'];
/** Last Stand: how long it holds (30 seconds). */
export const LAST_STAND_TICKS = 300;
/** Last Stand: damage taken times this by the side's units and structures on its own ground. */
export const LAST_STAND_TAKEN = 0.6;
/** "Your own ground": within this many tiles of one of the side's structures (walls do not count). */
export const DOCTRINE_GROUND_RANGE = 12;
/** Iron Column: how long it lasts (20 seconds). */
export const IRON_COLUMN_TICKS = 200;
/** Iron Column: the side's vehicles' speed times this. */
export const IRON_COLUMN_SPEED = 1.25;
/** Iron Column: every IRON_COLUMN_REPAIR_TICKS each of the side's vehicles mends this share of its health. */
export const IRON_COLUMN_REPAIR = 0.015;
export const IRON_COLUMN_REPAIR_TICKS = 10;
/** Feint: how many phantom tanks march. */
export const FEINT_PHANTOMS = 8;
/** Feint: they appear this many tiles short of the point (or at the side's own base, if nearer) and march on it. */
export const FEINT_SPAWN_DISTANCE = 24;
/** Feint: a phantom fades after this long (60 seconds), on reaching the point, or on contact. */
export const PHANTOM_TICKS = 600;
/** Feint: an enemy unit or structure within this many tiles of a phantom dispels it. */
export const PHANTOM_FADE_RANGE = 2.5;
/** Feint: phantoms within this many tiles of an enemy structure set off that side's alert (unless it sees through them). */
export const PHANTOM_ALERT_RANGE = 14;
/** Radar Jamming: how long the target's radar and recon stay dark (30 seconds). */
export const JAMMING_TICKS = 300;
/** Radar Jamming: the target's anti-air within POWERS.jamming.radius of the point reloads this many times slower. */
export const JAMMING_RELOAD = 2;
/** Radar Jamming: a target with a working Intelligence Centre suffers this share of it (time and reload alike). */
export const JAMMING_INTEL_SHARE = 0.5;
/** A signature power charges at this rate while its side's field General is down. */
export const DOCTRINE_DOWN_RATE = 0.5;

// ---- Doctrine talents (fireline-heroes-design.md §5, D2; src/sim/doctrineTalents.ts) -------------
/** The first talent is offered at the side's first enemy structure destroyed, or at this tick (ten minutes), whichever comes first. */
export const TALENT_FIRST_TICKS = 6000;
/** The second is offered at TALENT_SECOND_KILLS kills, or at this tick (25 minutes), once the first is taken. */
export const TALENT_SECOND_TICKS = 15000;
export const TALENT_SECOND_KILLS = 30;
/** An offer left unchosen this long (90 seconds) takes its first talent. */
export const TALENT_CHOOSE_TICKS = 900;
/** Hale, Unbroken: Last Stand holds this long (45 seconds) instead of LAST_STAND_TICKS. */
export const HALE_UNBROKEN_TICKS = 450;
/** Hale, Mortar and stone: while Last Stand holds, every MORTAR_MEND_TICKS each of the side's structures mends this share of its health. */
export const MORTAR_MEND = 0.01;
export const MORTAR_MEND_TICKS = 10;
/** Hale, Masons: defences cost this times their price (instead of the doctrine's 0.8). */
export const HALE_MASONS_COST = 0.65;
/** Hale, Staff college: support powers recharge in this times the time (instead of the doctrine's 0.9). */
export const HALE_STAFF_COOLDOWN = 0.8;
/** Voss, Field workshops: Iron Column mends this many times IRON_COLUMN_REPAIR. */
export const VOSS_WORKSHOP_REPAIR_MUL = 2;
/** Voss, Long column: Iron Column lasts this long (30 seconds) instead of IRON_COLUMN_TICKS. */
export const VOSS_LONG_COLUMN_TICKS = 300;
/** Voss, Heavy foundries: the doctrine's armour costs this times its price (instead of 0.85). */
export const VOSS_FOUNDRIES_COST = 0.75;
/** Voss, Supply lines: harvesting at this rate (the doctrine's 0.9 lifted). */
export const VOSS_SUPPLY_HARVEST = 1;
/** Kade, Grand deception: this many phantom tanks march instead of FEINT_PHANTOMS. */
export const KADE_DECEPTION_PHANTOMS = 12;
/** Kade, Long shadows: phantoms last this long (90 seconds) and set off the alert from KADE_SHADOWS_ALERT_RANGE tiles. */
export const KADE_SHADOWS_TICKS = 900;
export const KADE_SHADOWS_ALERT_RANGE = 20;
/** Kade, Lightning: every queue works this much faster (instead of the doctrine's 1.1). */
export const KADE_LIGHTNING_BUILD = 1.2;
/** Kade, Tempo: support powers recharge in this times the time (instead of the doctrine's 0.85). */
export const KADE_TEMPO_COOLDOWN = 0.75;
/** Ilse, Deep jamming: the radar stays dark this long (45 seconds) instead of JAMMING_TICKS. */
export const ILSE_DEEP_JAM_TICKS = 450;
/** Ilse, Wide jamming: the anti-air within this many tiles of the point is slowed, instead of POWERS.jamming.radius. */
export const ILSE_WIDE_JAM_RADIUS = 12;
/** Ilse, Air wing: aircraft cost this times their price (instead of the doctrine's 0.9). */
export const ILSE_AIRWING_COST = 0.8;
/** Ilse, Quick turnaround: aircraft rearm in this times the time (instead of the doctrine's 0.8). */
export const ILSE_TURNAROUND_REARM = 0.65;
/** The computer fights in its General's style (D3, characters.ts): its army weights the doctrine's cheaper kinds by this. */
export const DOCTRINE_MIX_LEAN = 1.5;

// heroes:D4 begin. Rivalries and intercepted orders (fireline-heroes-design.md §5 D4, rivals.ts), behind
// setup.generalCommand.
/** Each doctrine General's rival: killing the rival's field General readies your signature power and sets theirs back. */
export const GENERAL_RIVALS: Record<GeneralId, GeneralId> = { hale: 'kade', kade: 'hale', voss: 'ilse', ilse: 'voss', marlow: 'reyes', reyes: 'marlow' };
/** The rival's signature power is set back this many ticks (a minute) when its field General falls to you. */
export const DOCTRINE_RIVAL_SETBACK = 600;
/** The computer commits an aimed signature power this long (a minute) before it calls it... */
export const DOCTRINE_COMMIT_TICKS = 600;
/** ...these powers (the instant ones answer the moment, and are never committed ahead)... */
export const DOCTRINE_COMMITTED: SupportPower[] = ['feint', 'jamming', /* heroes:D6 */ 'airlift'];
/** ...and a committed plan it has not called this long after its hour is given up. */
export const DOCTRINE_PLAN_GRACE = 600;
// heroes:D4 end.

// heroes:D6 begin. Two more doctrine Generals (fireline-heroes-design.md §5 D6, doctrine.ts).
/** Marlow, Airlift: up to this many of the side's ground troops near its base are flown to the point... */
export const AIRLIFT_UNITS = 6;
/** ...those within this many tiles of its base's middle (never haulers, trucks, the General or a hero)... */
export const AIRLIFT_GATHER = 12;
/** ...landing on open ground no nearer than this to an enemy structure. */
export const AIRLIFT_ENEMY_GAP = 8;
/** Reyes, Ambush: for this long (30 seconds)... */
export const REYES_AMBUSH_TICKS = 300;
/** ...the side's infantry within the power's radius of the point deal this times the damage... */
export const AMBUSH_DAMAGE = 1.3;
/** ...and enemy ground units there move at this share of their speed, unless their Spy or Intelligence Centre has seen the ambush. */
export const AMBUSH_SLOW = 0.7;
/** Marlow, Heavy lift: the Airlift carries this many instead of AIRLIFT_UNITS. */
export const MARLOW_HEAVY_LIFT = 10;
/** Marlow, Hot landing: the Airlift lands this near enemy structures instead of AIRLIFT_ENEMY_GAP. */
export const MARLOW_HOT_GAP = 4;
/** Marlow, Depots: haulers and Supply Trucks this much of their price (40% off instead of 25%). */
export const MARLOW_DEPOTS_COST = 0.6;
/** Marlow, Quartermaster: harvesting this much faster (12% instead of 5%). */
export const MARLOW_QUARTERMASTER_HARVEST = 1.12;
/** Reyes, Killing ground: the Ambush covers this many tiles instead of POWERS.ambush.radius. */
export const REYES_KILLZONE_RADIUS = 12;
/** Reyes, Long wait: the Ambush lasts this long (45 seconds) instead of REYES_AMBUSH_TICKS. */
export const REYES_LONG_WAIT_TICKS = 450;
/** Reyes, Militia: fighting infantry this much of their price (25% off instead of 15%). */
export const REYES_MILITIA_COST = 0.75;
/** Reyes, Networks: support powers recharge this much sooner (20% instead of 10%). */
export const REYES_NETWORKS_COOLDOWN = 0.8;
// heroes:D6 end.

// heroes:D5 begin. Renown in Grand War (fireline-heroes-design.md §5 D5, renown.ts), in a war begun with
// field Generals on.
/** Renown for an enemy structure destroyed... */
export const RENOWN_STRUCTURE = 1;
/** ...for a city destroyed, or a town taken... */
export const RENOWN_CITY = 5;
/** ...and for an enemy field General killed or taken prisoner. */
export const RENOWN_GENERAL = 10;
/** A Spy's assassination costs the assassin's side this much renown, and earns none. */
export const RENOWN_ASSASSIN = 10;
/** Renown runs from 0 to this. */
export const RENOWN_MAX = 100;
/** At this renown weaker powers (by strength) fear the side... */
export const RENOWN_FEAR = 40;
/** ...wanting war on it this much less... */
export const RENOWN_FEAR_WAR = 20;
/** ...and scoring its ceasefires and trade pacts this much higher. */
export const RENOWN_FEAR_TERMS = 15;
// heroes:D5 end.

/** Cruise missile: damage at the centre (half at the edge of POWERS.cruise.radius). Lands FLIGHT_TICKS.cruise after the call. */
export const CRUISE_DAMAGE = 650;
/** Iron Dome: how long the shield stands, and how many projectiles it brings down before it is spent. */
export const IRON_DOME_TICKS = 200;
export const IRON_DOME_SHOTS = 12;
/** Iron Dome: the chance each shot brings its projectile down (drawn from the battle's seed). A miss still spends the shot. */
export const IRON_DOME_CHANCE = 0.75;
/** Iron Dome: it fires at a projectile once, this many ticks before it would land (at launch, for a shorter flight). */
export const IRON_DOME_LEAD = 3;
/** Paratroopers: who drops, and how close to an enemy structure they may not land. */
export const PARADROP: UnitKind[] = ['rifleman', 'rifleman', 'rifleman', 'rifleman', 'rifleman', 'rocketeer', 'rocketeer'];
export const PARADROP_CLEARANCE = 5;
/** Infantry Command (round 10): the Rangers who drop (infantry.ts rangerKinds puts a Rifleman in for a kind not unlocked). */
export const RANGERS: UnitKind[] = ['mgteam', 'mgteam', 'atteam', 'atteam', 'marksman', 'marksman'];

/** Missile strike: damage at the centre (half at the edge of POWERS.missile.radius). Lands FLIGHT_TICKS.missile after the call. */
export const MISSILE_DAMAGE = 800;

/**
 * Skirmish support powers, for both sides, with 'advanced' tech: each is held while a structure of
 * this kind stands, and lost with the last of them. A power is granted on cooldown (it charges
 * first). Missions keep their own powers and ignore this.
 */
export const SKIRMISH_POWERS: Partial<Record<SupportPower, BuildingKind>> = {
  recon: 'uplink',
  barrage: 'techcentre',
  missile: 'strikecommand',
  cruise: 'strikecommand',
  irondome: 'flakcannon',
  paradrop: 'helipad',
  // Air Command (round 9): the Airfield, which only a battle with setup.airCommand offers.
  airstrike: 'airfield',
  // Infantry Command (round 10): the Infantry School, which only a battle with setup.infantryCommand offers.
  rangers: 'infantryschool',
  // Armour Command (round 11): the Armour Works, which only a battle with setup.armourCommand offers; it also needs Combat engineering (SKIRMISH_POWER_RESEARCH).
  smoke: 'armourworks',
  // Naval Command (round 12): the Dry Dock, which only a battle with setup.navalCommand offers; it also needs Naval strike.
  bombard: 'drydock',
};
/** Armour Command (round 11): a skirmish power that needs an upgrade as well as its structure (syncSkirmishPowers). */
export const SKIRMISH_POWER_RESEARCH: Partial<Record<SupportPower, UpgradeId>> = { smoke: 'combateng', /* Naval Command (round 12) */ bombard: 'navalstrike' };

/**
 * The powers a mission with structurePowers grants from its structures: the original three only, so
 * the campaign's missions, balanced and swept with these, play exactly as they did. A mission may
 * still list a newer power in its own `powers`.
 */
export const MISSION_STRUCTURE_POWERS: Partial<Record<SupportPower, BuildingKind>> = {
  recon: 'uplink',
  barrage: 'techcentre',
  missile: 'strikecommand',
};

// ---- Skirmish setup ---------------------------------------------------------------------------

/** A player-made map as stored in a setup (customMap.ts): 64 by 64 tiles, side 1's yard mirrors side 0's. */
export interface CustomMapSpec {
  /** The player's name for it, up to 40 characters. */
  name: string;
  /** One tile code per tile ('g' grass, 'd' dirt, 'w' water, 'r' rock, 't' trees), row by row. */
  tiles: string;
  /** Ore per tile in base 36, '0' none to 'a' (ten fiftieths: 500, ORE_TILE_MAX). */
  ore: string;
  /** Side 0's Command Yard, top-left tile; side 1's is its mirror. */
  start: { x: number; y: number };
}

export type MapType = 'classic' | 'river' | 'highlands' | 'lakes' | 'plains' | 'canyon' | 'coast' | /* fireline-maps-island-expanse.md */ 'island' | 'expanse';
export const MAP_TYPES: MapType[] = ['classic', 'river', 'highlands', 'lakes', 'plains', 'canyon', 'coast', 'island', 'expanse'];
/**
 * The map types a 'random' setup draws from: the original seven, so a random battle resolves exactly
 * as before. Island and Expanse, each with a rule of its own, are chosen by name.
 */
export const RANDOM_MAP_TYPES: MapType[] = ['classic', 'river', 'highlands', 'lakes', 'plains', 'canyon', 'coast'];
export const MAP_TYPE_NAMES: Record<MapType, string> = {
  classic: 'Classic',
  river: 'River',
  highlands: 'Highlands',
  lakes: 'Lakes',
  plains: 'Plains',
  canyon: 'Canyon',
  coast: 'Coast',
  island: 'Island',
  expanse: 'Expanse',
};
export const MAP_TYPE_BLURBS: Record<MapType, string> = {
  classic: 'Mixed ground: woods, ridges and ponds, with tracks between the bases.',
  river: 'A river across the middle, crossed at three fords, with an island of ore midstream.',
  highlands: 'Rock ridges cut the field; armies meet in narrow passes.',
  lakes: 'Lakes all over, with land corridors between them.',
  plains: 'Open country and plenty of ore. Few places to hide.',
  canyon: 'Cliffs split the middle into two or three long corridors.',
  coast: 'A sea between the bases: armies go round it by land, navies fight across it.',
  island: 'A sea from edge to edge: no army walks to the enemy, and aircraft need fuel, so carriers matter. The Arsenal on the island pays, builds Destroyers, and wins for whoever holds it eight minutes.',
  expanse: 'Twice as wide, every base on a walled plateau of its own: armies cross only by air, in Heavy Lifters and Black Hawks. Aircraft fly faster here.',
};

export type TechLevel = 'standard' | 'advanced';
export type OreLevel = 'poor' | 'normal' | 'rich';

export interface SkirmishSetup {
  map: MapType | 'random';
  /** 'standard': the original six structures and six units, no support powers. 'advanced': everything. */
  tech: TechLevel;
  /** Each side's starting credits. */
  credits: number;
  ore: OreLevel;
  /** How many sides fight: side 0 (the player) and one, two or three computer commanders. */
  sides: 2 | 3 | 4;
  /**
   * 'ffa': every side for itself. 'teams': two teams. 'alone' (2026-12-06): every computer on one
   * team against the player. See teamsFor in sides.ts. Always 'ffa' with 2 sides.
   */
  mode: SideMode;
  /**
   * 2026-12-06: how much the computers aim their attacks at the player when they have several enemies
   * (aiSides.ts chooseEnemy; COMPUTER_FOCUS). 'low' is the commander before that date exactly, which
   * spent most of a free-for-all on the other computers. Absent or junk: 'normal'.
   */
  computerFocus: ComputerFocus;
  /** 'classic': the five flat upgrades. 'lines': development lines, doctrines and loadouts. Advanced tech only. */
  research: ResearchMode;
  /**
   * The game's pace (round 6, fireline-round6b-design.md; called "game size" on the cards): the
   * commander's attack timing, and in development lines research cost and time and how the
   * commander researches. 'quick' is the game before round 6 exactly, and a setup saved without a
   * pace reads as 'quick'. Independent of `size`, which is the map's size.
   */
  pace: GamePace;
  /**
   * Round 5, workstream B: how big the map is for the number of sides (MAP_SIZE_TILES). Absent on
   * setups saved before round 5, which normaliseSetup reads as 'standard': the size they always had.
   */
  size?: MapSize;
  /**
   * Round 5, workstream D: neutral sites (Oil Derricks, Field Hospitals, Comms Relays) on the map.
   * Absent on setups saved before round 5, which normaliseSetup reads as false.
   */
  sites?: boolean;
  /**
   * How a skirmish is won (2026-11-27; victory.ts): 'conquest', the last structure standing, as always;
   * or 'hold', which also lets the first team to hold the neutral sites long enough win. Hold needs
   * sites on (normaliseSetup reads it as conquest without). Absent: conquest.
   */
  victory?: 'conquest' | 'hold';
  // round7:fortification begin.
  /**
   * Round 7: the Fortification research line, counter-battery and Point Defence
   * (fireline-round7-fortification.md). Meaningful only with advanced tech and development lines;
   * normaliseSetup turns it off otherwise. Absent on older saves, which read as false (LEGACY_SETUP).
   */
  fortification?: boolean;
  // round7:fortification end.
  /**
   * Round 6, workstream A: each seat's army, one per side (index = Owner). Absent on setups saved
   * before round 6, which normaliseSetup reads as every seat 'meridian': the army every side always had.
   */
  factions?: Faction[];
  /**
   * Round 6, workstream B: the campaign's heroes may be recruited in this skirmish (advanced tech
   * only). Absent on older setups, which normaliseSetup reads as false.
   */
  heroes?: boolean;
  /**
   * Round 6, workstream C: each side fields a General unit with a command aura. Absent on older
   * setups, which normaliseSetup reads as false.
   */
  generals?: boolean;
  /**
   * Round 6, workstream C: each seat's doctrine General (a perks bundle), one per side, or null for
   * none. A pick that does not belong to its seat's army (GENERAL_FACTION) reads as null. Absent on
   * older setups, which normaliseSetup reads as every seat null.
   */
  generalPicks?: (GeneralId | null)[];
  /**
   * Doctrine Generals' command (fireline-heroes-design.md §5): each doctrine General's signature power
   * (D1) and the rounds after it. Advanced tech only, and kept by normaliseSetup only with a doctrine
   * pick or Generals on. Absent on older setups, which read as false.
   */
  generalCommand?: boolean;
  /**
   * The field General's command post (fireline-heroes-design.md §4 F5, commandPost.ts): he may be posted
   * in his Command Yard or a Comms Uplink, with a wider, lighter aura and radio orders round powered
   * Uplinks. Kept by normaliseSetup only with Generals on (advanced tech). Absent on older setups, which
   * read as false.
   */
  commandPost?: boolean;
  /**
   * Industry (2026-11-21, fireline-design.md): fuel and alloys beside credits. Fuel Wells pump fuel
   * from ore fields, Foundries smelt credits and fuel into alloys, and vehicles, ships and aircraft
   * are paid partly in alloys (aircraft partly in fuel too, and each load rearmed burns fuel).
   * Never in a mission or a planet battle. Absent on older setups, which normaliseSetup reads as false.
   */
  industry?: boolean;
  /**
   * Supply lines (2026-11-21, phase 2 of the economy; supply.ts): Refineries, Fuel Wells and
   * Foundries deliver only while linked to a Command Yard or Field Yard, directly or through a chain
   * of Depots. Needs industry on (normaliseSetup turns it off without). Absent: off.
   */
  supply?: boolean;
  /**
   * Territory and workforce (2026-11-21, phase 3 of the economy; territory.ts): structures may be
   * built only inside your borders, which your yards, Depots and Watchtowers claim; and production
   * structures need a crew from your housing to work. Needs supply lines (normaliseSetup turns it off
   * without). Absent: off.
   */
  territory?: boolean;
  // round7:structures begin.
  /**
   * Structure upgrades (round 7, fireline-round7-structures.md): turrets, Generators, Refineries,
   * producers, sensors and the Command Yard may be raised a level (STRUCTURE_LEVELS). Advanced tech
   * only (normaliseSetup turns it off on standard). Absent reads as off, whatever the base.
   */
  structureUpgrades?: boolean;
  /**
   * Strategic structures (round 7): the Fortified Bunker, Supply Cache, Intelligence Centre and
   * Decoy. Advanced tech only. Absent reads as off, whatever the base.
   */
  strategicBuildings?: boolean;
  // round7:structures end.
  // round7:adaptive begin. The adaptive commander (fireline-round7-adaptive.md).
  /**
   * Round 7: the computer reads what it has seen of its enemies and changes its unit mix and its
   * plan of attack to answer it (Normal and Hard; Easy keeps its simple play). Absent on older
   * setups, which normaliseSetup reads as false; DEFAULT_SETUP turns it on for new skirmishes.
   */
  adaptive?: boolean;
  // round7:adaptive end.
  /**
   * Round 9 (fireline-round9-air.md, sections 3.1 and 3.2): the sharper commander. Research no longer
   * waits for the last Helipad, the Lab and Helipads join its structure plan, aircraft count in its
   * army's value, full waves go early and reinforcements stream to them, aircraft strike by kind and
   * fly with the wave, and Hard builds fewer turrets and more refineries. On only when exactly true:
   * absent on older setups, so they play exactly as before; DEFAULT_SETUP turns it on.
   */
  sharpCommander?: boolean;
  /**
   * 2026-12-25: every aircraft but the Air strike's Sonic Jet flies SWIFT_AIR times as fast (air.ts,
   * research.ts airSpeedOf). On only when exactly true, and then only is it written on a normalised
   * setup: absent on older setups, saves, replays and matches, which fly exactly as before. Never in a
   * mission. DEFAULT_SETUP and the Grand War presets turn it on; there is no lobby switch.
   */
  swiftAir?: boolean;
  /**
   * 2026-12-12 (aiPlans.ts): long-game plans. From ten minutes in, each computer seat commits to one of
   * four hidden plans (Siege, Strangle, Skies, Hammer), reviews it every four minutes and changes it
   * when it is failing. On only when exactly true: absent on older setups, so they play exactly as
   * before; DEFAULT_SETUP turns it on.
   */
  longPlans?: boolean;
  /**
   * 2026-12-12 (aiMemory.ts): what the computer remembers of this player from their earlier battles,
   * fixed when the battle is created, so a replay is exact. Weighs which plan each seat draws
   * (aiPlans.ts planWeights). Absent: nothing remembered, every plan equally likely.
   */
  foe?: FoeProfile | null;
  /**
   * Advanced production (2026-11-22, phase 4 of the economy; production.ts): food from Farms feeding
   * Quarters, munitions from a Munitions Works for the heavy guns and aircraft, and the Supply
   * Truck. Needs territory (normaliseSetup turns it off without). Absent: off.
   */
  production?: boolean;
  /**
   * Army upkeep (2026-11-27; upkeep.ts): soldiers eat food and armed machines burn fuel every
   * minute, and an army that goes unfed fires slower and then deserts. Needs advanced production
   * (normaliseSetup turns it off without). Absent: off.
   */
  upkeep?: boolean;
  /**
   * Seasons and spoilage (2026-11-27; seasons.ts): a growing and a lean season for the Farms, food
   * rotting in the lean season and hoarded credits decaying. Needs army upkeep (normaliseSetup turns
   * it off without). Absent: off.
   */
  seasons?: boolean;
  /**
   * Production chains (2026-12-18; chains.ts, fireline-chains-and-hemisphere-design.md): rubber from
   * Plantations or a Synthetic Rubber Plant, rations from a Field Kitchen, and parts from an Assembly
   * Plant (alloys and rubber), which vehicles, ships and aircraft are paid partly in. Needs advanced
   * production (normaliseSetup turns it off without). Absent: off.
   */
  chains?: boolean;
  /**
   * Commander characters (2026-11-28; characters.ts): each computer seat fights in one of five ways
   * (Steady, Striker, Bulwark, Hunter, Builder), drawn from the seed text. Absent reads as off.
   */
  characters?: boolean;
  /**
   * Chosen commanders (2026-12-10; characters.ts): one entry per seat, a character id or null for one
   * drawn from the seed as before. Kept only with characters on, and only when some seat is chosen;
   * absent, every seat draws its character exactly as before. Side 0's entry is ignored (the player).
   */
  commanders?: (import('./characters').CharacterId | null)[];
  /**
   * Survival (2026-12-10; survival.ts): no enemy base, endless growing waves from the map's edges, the
   * score how long the base held. Two sides only, conquest only, never with Grand War. Absent: off.
   */
  survival?: boolean;
  /**
   * A player-made map (2026-12-10; customMap.ts, the map editor): standard size, two sides, point
   * symmetric, and it must pass the generator's own checks (mapProblem) or normaliseSetup drops it and
   * the battle draws its map from the seed as before. Absent: the generated map.
   */
  custom?: CustomMapSpec;
  /**
   * Battlefield events (2026-11-28; events.ts): supply drops, ore strikes and a relief column arrive
   * during the battle at seeded times and places, to be raced for. Absent reads as off.
   */
  events?: boolean;
  /**
   * High tiers (2026-11-28; hightiers.ts): tier three's Outrider, Mechanised Infantry and Scout Drone,
   * tier four (Battlefield Command: Rotary Cannon, Strike Drone, Pathfinder) and tier five (Reactor
   * Complex: Atomic Tank, Stratos). Advanced tech only. Absent reads as off.
   */
  highTiers?: boolean;
  /**
   * Difficulty levels (2026-11-29): one of the eight RANKS, which sets the computer's commander
   * (Easy, Normal or Hard play) and its handicap or bonus (income, starting credits, build speed,
   * attack timing). Null or absent: the battle's difficulty alone, exactly as before levels.
   */
  rank?: Rank | null;
  /**
   * The era tree (2026-11-29; eras.ts): development lines grouped into four eras, an economy tree
   * beside them, and a choice of three exclusive paths at each later era's door. Advanced tech and
   * development lines only. Absent reads as off.
   */
  eras?: boolean;
  /**
   * Air Command (round 9, fireline-round9-air.md section 2; aircommand.ts): the Air Command research
   * line, the Airfield, Radar Station and SAM Site, four new aircraft and vehicles, the Air strike, and
   * the older heavy aircraft gated behind research. Advanced tech and development lines only. Absent
   * reads as off.
   */
  airCommand?: boolean;
  /**
   * Infantry Command (round 10, fireline-round10-infantry.md section 2; infantry.ts): the Infantry
   * Command research line, cover, digging in and suppression, the Infantry School, five new infantry,
   * the Rangers, and the specialist infantry gated behind research. Advanced tech and development
   * lines only. Absent reads as off.
   */
  infantryCommand?: boolean;
  /**
   * Armour Command (round 11, fireline-round11-vehicles.md section 2; armour.ts): the Armour Command
   * research line, facing armour, hull-down, wrecks and mines, the Armour Works, four new vehicles,
   * side skirts, the Smoke screen, and the heavy vehicles gated behind research. Advanced tech and
   * development lines only. Absent reads as off.
   */
  armourCommand?: boolean;
  /**
   * Naval Command (round 12, fireline-round12-naval.md section 2; navalcommand.ts): the Naval Command
   * research line, sea mines, damage control, survivors, the Dry Dock and the Coastal Gun, three new
   * ships, Shore bombardment, and the Submarine and Battleship gated behind research. Advanced tech
   * and development lines only. Absent reads as off.
   */
  navalCommand?: boolean;
  /**
   * Grand War (2026-11-28, fireline-grand-war-design.md; grand.ts): cities that grow, independent
   * towns, dominion victory, and in later phases diplomacy and trade. Needs advanced tech, neutral
   * sites and advanced production (normaliseSetup drops it without). Absent: an ordinary skirmish,
   * which is Grand War's Battle preset exactly.
   */
  grand?: GrandOptions;
}

// ---- Grand War (fireline-grand-war-design.md) --------------------------------------------------

export type GrandPreset = 'frontier' | 'grand' | 'epic';
export const GRAND_PRESET_ORDER: GrandPreset[] = ['frontier', 'grand', 'epic'];

export interface GrandOptions {
  preset: GrandPreset;
  /** Independent towns per side, placed with the map's symmetry. */
  townsPerSide: number;
  /** Multiplier on a town's militia. */
  townStrength: number;
  /** The powers make and break treaties (G2). */
  diplomacy: boolean;
  /** Trade convoys between cities (G3). */
  trade: boolean;
  /** Percentage of all cities a team must hold for dominion. */
  dominionShare: number;
  /** Minutes the share must be held without a break. */
  dominionMinutes: number;
  /** Minutes until the war is decided on cities held; 0 for no limit. */
  timeLimit: number;
  /** Workers build each structure on its site, which shows as it goes up (construction.ts). */
  construction: boolean;
}

/** Every key of GrandOptions, in order. The harness compares each preset's keys with it. */
export const GRAND_OPTION_KEYS: (keyof GrandOptions)[] = ['preset', 'townsPerSide', 'townStrength', 'diplomacy', 'trade', 'dominionShare', 'dominionMinutes', 'timeLimit', 'construction'];

export const GRAND_PRESET_NAMES: Record<GrandPreset, string> = { frontier: 'Frontier', grand: 'Grand War', epic: 'Epic' };
export const GRAND_PRESET_BLURBS: Record<GrandPreset, string> = {
  frontier: 'Three powers on a huge map. Found cities, take the towns between you. An hour, decided on cities held at ninety minutes.',
  grand: 'Four powers on a vast map, with treaties and trade. Two to four hours.',
  epic: 'Four powers on a Continental map. Four hours or more, decided on cities held at eight.',
};

export type SideMode = 'ffa' | 'teams' | 'alone';

export type ComputerFocus = 'low' | 'normal' | 'high';
export const COMPUTER_FOCUS_ORDER: ComputerFocus[] = ['low', 'normal', 'high'];
/**
 * What each setting does in chooseEnemy (aiSides.ts): `pull`, how much nearer the player counts to a
 * computer; `crowd`, how much farther an enemy counts for each other computer already aiming at it.
 * Measured over 16 seeds of each (side 0 under the autopilot), the share of computer waves aimed at
 * the player: low 5% with three sides, 28% with four (fair shares 50% and 33%); normal 49% and 50%;
 * high in the build log (fireline-design.md, 2026-12-06).
 */
export const COMPUTER_FOCUS: Record<ComputerFocus, { pull: number; crowd: number }> = {
  low: { pull: 1, crowd: 1 },
  normal: { pull: 0.7, crowd: 1.35 },
  high: { pull: 0.5, crowd: 1.1 },
};
export const COMPUTER_FOCUS_TEXT: Record<ComputerFocus, { name: string; text: string }> = {
  low: { name: 'Low', text: 'The computers pick whichever enemy is nearest and weakest, so they often fight each other.' },
  normal: { name: 'Normal', text: 'You are the computers\' main target, but they do not all come for you at once.' },
  high: { name: 'High', text: 'The computers come for you first and mostly leave each other alone.' },
};

/** What the lobby offers a new skirmish by default. */
export const DEFAULT_SETUP: SkirmishSetup = {
  map: 'random',
  tech: 'advanced',
  credits: 3000,
  ore: 'normal',
  sides: 2,
  mode: 'ffa',
  computerFocus: 'normal',
  size: 'standard',
  sites: false,
  victory: 'conquest',
  // round7:fortification begin. On for a new advanced development-lines skirmish.
  fortification: true,
  // round7:fortification end.
  research: 'lines',
  pace: 'quick',
  factions: ['meridian', 'meridian'],
  heroes: false,
  generals: false,
  generalPicks: [null, null],
  generalCommand: false,
  commandPost: false,
  industry: false,
  supply: false,
  territory: false,
  production: false,
  upkeep: false,
  seasons: false,
  chains: false,
  // round7:structures begin. On for a new skirmish (advanced tech); absent on an older setup reads as off.
  structureUpgrades: true,
  strategicBuildings: true,
  // round7:structures end.
  // round7:adaptive begin
  adaptive: true,
  // round7:adaptive end
  // Commander characters and battlefield events (2026-11-28): on for a new skirmish.
  characters: true,
  events: true,
  // High tiers (2026-11-28): on for a new skirmish.
  highTiers: true,
  // Difficulty levels (2026-11-29): the lobby sets one; null is the battle's difficulty alone.
  rank: null,
  // The era tree (2026-11-29): Quick's preset, off; the Long and Epic cards turn it on (applyPace).
  eras: false,
  // Air Command (round 9): on for a new skirmish; absent on an older setup reads as off.
  airCommand: true,
  // Infantry Command (round 10): on for a new skirmish; absent on an older setup reads as off.
  infantryCommand: true,
  // Armour Command (round 11): on for a new skirmish; absent on an older setup reads as off.
  armourCommand: true,
  // Naval Command (round 12): on wherever Armour Command is; absent on an older setup reads as off.
  navalCommand: true,
  // Round 9: the sharper commander, on for a new skirmish.
  sharpCommander: true,
  // 2026-12-12: long-game plans, on for a new skirmish (aiPlans.ts).
  longPlans: true,
  foe: null,
  // 2026-12-25: faster aircraft, on for a new skirmish.
  swiftAir: true,
};
/**
 * A battle with no setup recorded: saves from before setups, and createInitialState called without
 * one. The original game exactly: the original map generator, standard tech, no skirmish powers.
 */
export const LEGACY_SETUP: SkirmishSetup = {
  map: 'classic',
  tech: 'standard',
  credits: 3000,
  ore: 'normal',
  sides: 2,
  mode: 'ffa',
  computerFocus: 'normal',
  size: 'standard',
  sites: false,
  victory: 'conquest',
  // round7:fortification begin.
  fortification: false,
  // round7:fortification end.
  research: 'classic',
  pace: 'quick',
  factions: ['meridian', 'meridian'],
  heroes: false,
  generals: false,
  generalPicks: [null, null],
  generalCommand: false,
  commandPost: false,
  industry: false,
  supply: false,
  territory: false,
  production: false,
  upkeep: false,
  seasons: false,
  chains: false,
  // round7:structures begin.
  structureUpgrades: false,
  strategicBuildings: false,
  // round7:structures end.
  // round7:adaptive begin
  adaptive: false,
  // round7:adaptive end
  characters: false,
  events: false,
  highTiers: false,
  rank: null,
  eras: false,
  airCommand: false,
  infantryCommand: false,
  armourCommand: false,
  navalCommand: false,
  sharpCommander: false,
  // 2026-12-12: long-game plans, off (aiPlans.ts).
  longPlans: false,
  foe: null,
  // swiftAir (2026-12-25) is written only when on, so the original game has no such key: off.
};
/**
 * Grand War's presets (fireline-grand-war-design.md, section 4). Each states every key of the setup
 * and of GrandOptions; the harness compares the key sets. The Battle preset is DEFAULT_SETUP: an
 * ordinary skirmish, with no grand block.
 */
const grandSetup = (sides: 2 | 3 | 4, size: MapSize, pace: GamePace, grand: GrandOptions): SkirmishSetup => ({
  map: 'random',
  tech: 'advanced',
  credits: 5000,
  ore: 'normal',
  sides,
  mode: 'ffa',
  computerFocus: 'normal',
  size,
  sites: true,
  victory: 'conquest',
  fortification: true,
  research: 'lines',
  pace,
  factions: Array.from({ length: sides }, () => 'meridian' as Faction),
  heroes: false,
  generals: false,
  generalPicks: Array.from({ length: sides }, () => null),
  generalCommand: false,
  commandPost: false,
  industry: true,
  supply: true,
  territory: true,
  production: true,
  upkeep: true,
  seasons: true,
  // Production chains (2026-12-18) came after Grand War was balanced: off until a ladder run measures them there.
  chains: false,
  structureUpgrades: true,
  strategicBuildings: true,
  adaptive: true,
  // Main's commander characters, battlefield events and high tiers came in after Grand War was balanced
  // (fireline-grand-war-design.md, merge entry): off until a ladder run measures them in a Grand War.
  characters: false,
  events: false,
  highTiers: false,
  rank: null,
  eras: false,
  // Air Command (round 9, fireline-round9-air.md): on in every Grand War preset.
  airCommand: true,
  // Infantry Command (round 10, fireline-round10-infantry.md): on in every Grand War preset.
  infantryCommand: true,
  // Armour Command (round 11, fireline-round11-vehicles.md): on in every Grand War preset.
  armourCommand: true,
  // Naval Command (round 12): on wherever Armour Command is; absent on an older setup reads as off.
  navalCommand: true,
  // Round 9's sharper commander came after Grand War was balanced too: off until a ladder run measures it there.
  sharpCommander: false,
  // 2026-12-12: long-game plans, off (aiPlans.ts).
  longPlans: false,
  foe: null,
  // 2026-12-25: faster aircraft, on in every Grand War preset.
  swiftAir: true,
  grand,
});
export const GRAND_PRESETS: Record<GrandPreset, SkirmishSetup> = {
  frontier: grandSetup(3, 'huge', 'long', { preset: 'frontier', townsPerSide: 1, townStrength: 1, diplomacy: true, trade: true, dominionShare: 60, dominionMinutes: 10, timeLimit: 90, construction: true }),
  grand: grandSetup(4, 'vast', 'long', { preset: 'grand', townsPerSide: 2, townStrength: 1.2, diplomacy: true, trade: true, dominionShare: 65, dominionMinutes: 12, timeLimit: 240, construction: true }),
  epic: grandSetup(4, 'continental', 'epic', { preset: 'epic', townsPerSide: 3, townStrength: 1.4, diplomacy: true, trade: true, dominionShare: 70, dominionMinutes: 15, timeLimit: 480, construction: true }),
};

/** A skirmish map's width and height in tiles, by the number of sides: square, larger for more. */
export const MAP_SIZE_FOR: Record<2 | 3 | 4, number> = { 2: 64, 3: 80, 4: 96 };

// round5:B begin. Larger maps (fireline-round5-design.md, workstream B): the numbers below are the
// contract's starting points; B measures, may lower them (never raise past MAP_TILES_MAX without a
// stated measurement), and adds its constants inside this block.
export type MapSize = 'standard' | 'large' | 'huge' | 'vast' | 'continental';
/** The sizes the lobby offers, smallest first. */
export const MAP_SIZES: MapSize[] = ['standard', 'large', 'huge', 'vast', 'continental'];
export const MAP_SIZE_NAMES: Record<MapSize, string> = { standard: 'Standard', large: 'Large', huge: 'Huge', vast: 'Vast', continental: 'Continental' };
/** A skirmish map's width and height in tiles, by size and number of sides. 'standard' is MAP_SIZE_FOR exactly. */
export const MAP_SIZE_TILES: Record<MapSize, Record<2 | 3 | 4, number>> = {
  standard: MAP_SIZE_FOR,
  large: { 2: 96, 3: 112, 4: 128 },
  huge: { 2: 128, 3: 144, 4: 160 },
  // Vast (2026-11-22): twice as wide as huge, four times the ground, with ravines and ruined
  // cities (VAST_HAZARDS). Its terrain is painted at half resolution (src/game/terrain.ts) and its
  // saves pack the per-tile fields (packState), so neither outgrows what huge already needed.
  vast: { 2: 256, 3: 288, 4: 320 },
  // Continental (2026-11-27): about twice vast's ground, for multi-hour desktop games. Its saves keep
  // the ground as the seed (pack.ts), and long routes go over regions first (regions.ts).
  continental: { 2: 384, 3: 416, 4: 448 },
};
/** No map is wider or taller than this (pathfinding, fog and the terrain prerender are sized for it). */
export const MAP_TILES_MAX = 448;
/** The widest map of the sizes balanced in round 5 (standard, large, huge): huge with four sides. */
export const MAP_TILES_MAX_BALANCED = 160;
/** Whether a size carries ravines and ruined cities (the generators' hazards pass). Vast only: the other sizes stay exactly as balanced. */
export const sizeHasHazards = (size: MapSize | undefined): boolean => size === 'vast' || size === 'continental';
/**
 * Expanse, round two (fireline-maps-island-expanse-2.md): an Expanse map is this many times as wide and
 * tall as other maps of its size, at the sizes that leave room for it under MAP_TILES_MAX (standard,
 * large, huge). Vast and continental already sit at that limit and keep their width.
 */
export const EXPANSE_SCALE = 2;
const EXPANSE_SCALED: readonly MapSize[] = ['standard', 'large', 'huge'];
/** A map's width and height in tiles, by size, side count and map type (the Expanse is wider, EXPANSE_SCALE). */
export const mapTilesOf = (size: MapSize, sides: 2 | 3 | 4, type?: MapType | 'random'): number =>
  MAP_SIZE_TILES[size][sides] * (type === 'expanse' && EXPANSE_SCALED.includes(size) ? EXPANSE_SCALE : 1);
/** Every width a skirmish map of this many sides may have: the sizes', and the Expanse's wider ones. */
export const mapWidthsFor = (sides: 2 | 3 | 4): number[] => MAP_SIZES.flatMap(z => [mapTilesOf(z, sides), mapTilesOf(z, sides, 'expanse')]);
/** A setup's map width and height in tiles. Setups from before round 5 have no size: 'standard'. */
export const mapTilesFor = (setup: Pick<SkirmishSetup, 'sides' | 'size'> & { map?: MapType | 'random' }): number => mapTilesOf(setup.size ?? 'standard', setup.sides, setup.map);
/** What the lobby says about each size: roughly how long a battle against the computer runs (measured, round 5 build log). */
export const MAP_SIZE_BLURBS: Record<MapSize, string> = {
  standard: 'The original size. Battles run about 20 minutes.',
  large: 'Half as wide again, with more ore and room to expand. Battles run about 30 to 40 minutes.',
  huge: 'Twice as wide, with ore all over. Battles run 45 minutes or more.',
  vast: 'Four times the ground of huge, cut by ravines and ruined cities. Battles run 30 to 60 minutes or more.',
  continental: 'Twice the ground of vast, with more ravines, cities and ore. For long games on a desktop.',
};
/**
 * Ore that spreads back (large and huge maps only): every ORE_SPREAD_TICKS, a tile of an ore field
 * that has been worked out, beside a tile that still holds ore and with nothing standing on it,
 * regains ORE_SPREAD_AMOUNT. A field never vanishes while one tile of it is left. Standard maps:
 * none, exactly as before.
 */
export const ORE_SPREAD_TICKS = 300;
export const ORE_SPREAD_AMOUNT = 60;
/**
 * Path searches allowed per tick. Standard maps: 24, as always. On larger maps a walk is longer and
 * each search costs more, so fewer are allowed per tick, but each may expand further
 * (pathExpandLimitFor) so a long walk still finds its way rather than stopping short and searching
 * again.
 */
export const pathBudgetFor = (size: MapSize): number => (size === 'standard' ? 24 : 16);
/** How many tiles one path search may expand: 6000 on standard maps, as always; on larger maps 60% of the map. */
export const pathExpandLimitFor = (size: MapSize, tiles: number): number => (size === 'standard' ? 6000 : Math.max(6000, Math.round(tiles * 0.6)));
/** Ticks between fog updates (the explored map): 5 on standard maps, as always; 10 on larger maps. */
export const exploreTicksFor = (size: MapSize): number => (size === 'standard' ? 5 : 10);
// round5:B end.
/** What each map type looks like with three or four sides, where the two-sided blurb does not fit. */
export const MAP_TYPE_BLURBS_SIDES: Record<MapType, string> = {
  classic: 'Mixed ground: woods, ridges and ponds, with tracks to every neighbour and the centre.',
  river: 'Rivers between neighbours, each crossed at two fords, meeting at an island of ore in the centre.',
  highlands: 'Ridges between neighbours and a ring of them round the centre; armies meet in narrow passes.',
  lakes: 'Lakes all over, with land corridors and causeways between them.',
  plains: 'Open country and plenty of ore. Few places to hide.',
  canyon: 'A ring of cliffs round the centre, cut by wide corridors from every base.',
  coast: 'An inland sea round a central island, crossed by causeways; every shore faces its neighbours.',
  island: 'An inland sea round a central island, with a channel between every pair of neighbours: everything goes by sea or air.',
  expanse: 'Twice as wide, every base on a walled plateau of its own: armies cross only by air. Aircraft fly faster here.',
};
/** The number of sides the lobby offers. */
export const SIDE_COUNTS: (2 | 3 | 4)[] = [2, 3, 4];
/**
 * Three sides played as teams is two against one: side 1, alone, starts with this many times the
 * setup's credits (the rest of the rules are the same for every side). Measured over whole
 * computer battles (fireline-design.md, round 4 build log).
 */
export const LONE_SIDE_CREDITS = 2.25;
export const SETUP_CREDITS_MIN = 1000;
export const SETUP_CREDITS_MAX = 20000;
/** Starting-credit choices for the lobby. */
export const SETUP_CREDIT_CHOICES = [2000, 3000, 5000, 10000];
/** Ore per tile and field size by setting. */
export const ORE_LEVELS: Record<OreLevel, { amount: number; radius: number }> = {
  poor: { amount: 0.55, radius: 0 },
  normal: { amount: 1, radius: 0 },
  rich: { amount: 1.3, radius: 1 },
};
/** How long a recon sweep keeps its area revealed. */
export const RECON_TICKS = 150;

/** Ticks a Spy's sabotage of a Generator, and of a War Factory or Barracks, lasts. */
export const SPY_BLACKOUT_TICKS = 600;
export const SPY_SABOTAGE_TICKS = 450;
/**
 * Forged orders (fireline-spies-design.md §13): after a Spy's sabotage of a War Factory ends, the next
 * vehicle it finishes within FORGED_TICKS (five minutes) comes out on the Spy's side (two with a working
 * Intelligence Centre of his own).
 */
export const FORGED_TICKS = 3000;
/** Most a Spy steals from a Refinery, and the share of the enemy's credits taken. */
export const SPY_STEAL_MAX = 1500;
export const SPY_STEAL_SHARE = 0.5;
/** Share of a Command Yard's full health each demolition charge takes (anything else is destroyed; CHARGE_HQ_CHARGES together destroy it). */
export const CHARGE_HQ_SHARE = 0.6;
/** Overdrive: speed multiplier and reload multiplier while it lasts. */
export const OVERDRIVE_SPEED = 1.5;
export const OVERDRIVE_RELOAD = 2 / 3;
/** Artillery barrage: shells, damage of each, splash radius, and ticks between landings. */
export const BARRAGE_SHELLS = 8;
export const BARRAGE_DAMAGE = 110;
export const BARRAGE_SPLASH = 1.5;
export const BARRAGE_GAP = 5;
/** Reinforcements: who arrives. */
export const REINFORCEMENTS: UnitKind[] = ['rifleman', 'rifleman', 'rifleman', 'rifleman', 'tank'];
/** Xp a hero earns for a successful infiltration or capture (the same as destroying a structure). */
export const HERO_XP_ABILITY = HERO_XP_STRUCTURE;

// ---- Air power and research (round 4, workstream A; fireline-round4-design.md) ------------------
//
// Advanced tech only: on standard tech and in a mission none of this is offered. The simulation is
// in air.ts (aircraft) and research.ts (upgrades); the computer's side of it in aiAir.ts.

/** How many aircraft one Helipad serves: it builds for them and rearms them. */
export const HELIPAD_SLOTS = 2;
/** A Helipad mends the aircraft landed on it, this much every this many ticks, free (as a Naval Yard its ships). */
export const HELIPAD_MEND_HP = 8;
export const HELIPAD_MEND_TICKS = 10;

/** True for an aircraft: any unit whose category is 'air'. */
export const isAirKind = (kind: UnitKind): boolean => UNITS[kind].category === 'air';

/**
 * Loads an aircraft carries. A Gunship fires one rocket per load; a Bomber drops one bomb per load,
 * all of them in one run. With none left it flies back to its Helipad to rearm.
 */
export const AIR_AMMO: Partial<Record<UnitKind, number>> = { gunship: 8, bomber: 6, interceptor: 6, reconplane: 12, heavybomber: 10,
  kestrel: 10,
  firebrand: 6,
  // High tiers: fuel for the scouts (a load every FUEL_TICKS), one warhead for the Strike Drone.
  scoutdrone: 20,
  strikedrone: 1,
  pathfinder: 36,
  stratos: 40,
  shadowbomber: 6,
  // Air Command (round 9): the Strike Fighter's loads (rockets and missiles alike), the Warhawk's
  // missiles, and the Jammer's fuel (a load every FUEL_TICKS, as the Recon Plane's).
  strikefighter: 8,
  warhawk: 10,
  jammer: 16,
};
/** Ticks on its Helipad to put back one load (Air frames shortens it). */
export const REARM_TICKS: Partial<Record<UnitKind, number>> = { gunship: 12, bomber: 25, interceptor: 14, reconplane: 10, heavybomber: 30,
  kestrel: 9,
  firebrand: 22,
  scoutdrone: 6,
  strikedrone: 30,
  pathfinder: 10,
  stratos: 12,
  shadowbomber: 26,
  strikefighter: 12,
  warhawk: 14,
  jammer: 10,
};
/** Ticks between bombs in a run: with the Bomber's speed, a bomb about every 0.9 tiles. */
export const BOMB_GAP = 4;
/** Aircraft keep at least this far from the map's edge. */
export const AIR_EDGE = 0.5;

// ---- Air war (2026-11-10) ------------------------------------------------------------------------
//
// The Recon Plane carries fuel, not ammunition: its AIR_AMMO loads are fuel, one burnt every
// FUEL_TICKS while it is off its pad (12 loads, about a minute aloft), and it heads home with
// FUEL_RESERVE left. Sent somewhere it circles there (an orbit of about two tiles) until then.
// The Interceptor scrambles: parked full on its pad, not on hold, it goes for any enemy aircraft
// within SCRAMBLE_RANGE of the pad, chases no further than SCRAMBLE_LEASH from it, and comes home.

/** Ticks of flight a load of the Recon Plane's fuel lasts. */
export const FUEL_TICKS = 50;
/** Fuel loads at which a Recon Plane turns for home. */
export const FUEL_RESERVE = 2;
/** Tiles within which a detector (the Recon Plane) sees Stealth Tanks (never a Spy: fireline-spies-design.md). */
export const DETECTOR_RANGE = 7;
/** A Recon Plane circling: its heading turns by this angle each tick (cos and sin as constants, so replays never depend on Math.cos). */
export const ORBIT_COS = 0.9928086358538663; // cos(0.12)
export const ORBIT_SIN = 0.11971220728891936; // sin(0.12)
/** Tiles from its Helipad within which a parked Interceptor scrambles at an enemy aircraft. */
export const SCRAMBLE_RANGE = 14;
/** Tiles from its Helipad beyond which a scrambled Interceptor breaks off and goes home. */
export const SCRAMBLE_LEASH = 20;
// ---- The naval war (2026-11-11) -----------------------------------------------------------------
//
// Ships, the Naval Yard and the Coast map. The simulation is in naval.ts (ships, the yard) and
// transport.ts (the Landing Craft); the computer's side in aiNaval.ts.

/** Tiles of open water a Naval Yard's shore must belong to: a pond will not do. */
export const NAVAL_MIN_SEA = 60;
/** A Naval Yard mends its side's ships within this many tiles of it, this much every this many ticks. */
export const SHIPYARD_MEND_RANGE = 2;
export const SHIPYARD_MEND_HP = 8;
export const SHIPYARD_MEND_TICKS = 10;
/** Places aboard a Landing Craft a unit takes: an infantryman one, a vehicle two. */
export const RIDE_SLOTS: Record<'infantry' | 'vehicle', number> = { infantry: 1, vehicle: 2 };

/** Countermeasures (research): what anti-air weapons do to this side's aircraft. */
export const COUNTERMEASURES_DAMAGE = 0.75;
/** Helipad places an aircraft takes (HELIPAD_SLOTS each): one, but the Heavy Bomber takes a whole pad. */
export const AIR_SLOTS: Partial<Record<UnitKind, number>> = { heavybomber: 2, /* round two */ lifter: 2 };
/** Island and Expanse, round two (fireline-maps-island-expanse-2.md): its kinds, appended to the Air and Naval lists. */
export const ROUND_TWO_KINDS: readonly UnitKind[] = ['lifter', 'blackhawk', 'aircraftcarrier', 'sonicjet'];
export const airSlotsOf = (kind: UnitKind): number => AIR_SLOTS[kind] ?? 1;
/** Tiles from a Troop Carrier within which infantry ordered aboard climb in. */
export const BOARD_RANGE = 2.3;

// ---- Air Command (round 9, setup.airCommand; aircommand.ts, fireline-round9-air.md section 2) ----

/** Every kind only a battle with Air Command offers (techAllowed). */
export const AIR_COMMAND_KINDS: readonly (BuildingKind | UnitKind)[] = ['airfield', 'radarstation', 'samsite', 'strikefighter', 'warhawk', 'jammer', 'mobilesam'];
/**
 * The deeper gates on the older aircraft, in a battle with Air Command only (researchGateOf, state.ts):
 * the bombers need Air frames (the Air line's Mk I), the Heavy Bomber Avionics (Mk II), the Interceptor
 * Jet engines. The Gunship, Kestrel, Recon Plane and Troop Carrier stay open at the Helipad.
 */
export const AIR_COMMAND_GATES: Partial<Record<UnitKind, UpgradeId>> = {
  bomber: 'airframes',
  firebrand: 'airframes',
  heavybomber: 'avionics',
  interceptor: 'jetengines',
};
// ---- Infantry Command (round 10, setup.infantryCommand; infantry.ts, fireline-round10-infantry.md section 2) ----

/** Every kind only a battle with Infantry Command offers (techAllowed). */
export const INFANTRY_COMMAND_KINDS: readonly (BuildingKind | UnitKind)[] = ['infantryschool', 'marksman', 'mgteam', 'mortarteam', 'atteam', 'shocktrooper'];
/**
 * The deeper gates on the older specialist infantry, in a battle with Infantry Command only
 * (researchGateOf, state.ts): the Sapper needs Field training, the Vanguard and the Sea Commando
 * Entrenching tools (on top of their tier structures). The Rifleman, Rocketeer, Grenadier, Medic and
 * Skyhunter stay open.
 */
export const INFANTRY_COMMAND_GATES: Partial<Record<UnitKind, UpgradeId>> = {
  sapper: 'fieldtraining',
  vanguard: 'entrenching',
  seacommando: 'entrenching',
};
/** Cover: what infantry beside woods, rock or ruins takes from these direct-fire kinds. */
export const COVER_TAKEN = 0.8;
export const COVER_KINDS: readonly WeaponKind[] = ['bullet', 'shell', 'rocket', 'rail'];
/** The tiles that give cover to infantry on a walkable tile 8-adjacent to one: woods, rock, ruins. */
export const COVER_TILES = 'trx';
/** Digging in (Entrenching tools): ticks standing still, and what it takes from everything but flame. */
export const DIG_TICKS = 50;
export const DIG_TAKEN = 0.7;
/** Hold the line: digging in sooner and deeper. */
export const HOLD_DIG_TICKS = 30;
export const HOLD_DIG_TAKEN = 0.55;
/** Cover and digging in multiply, but never below this. */
export const INFANTRY_TAKEN_FLOOR = 0.5;
/** The most an infantryman counts its stillness (Unit.settled): the longest of DIG_TICKS and every braced team's wait. */
export const SETTLED_MAX = 50;
/** Suppression: points a bullet or artillery hit adds (a weapon's own `suppress` instead), halved while dug in. */
export const SUPPRESS_HIT = 3;
/** Suppression: from this many points a soldier reloads SUPPRESS_RELOAD times slower and moves at SUPPRESS_SPEED. */
export const SUPPRESS_AT = 40;
export const SUPPRESS_RELOAD = 1.5;
export const SUPPRESS_SPEED = 0.6;
export const SUPPRESS_MAX = 100;
/** Suppression wears off this much a tick (Assault doctrine: twice). */
export const SUPPRESS_DECAY = 1;
/** The weapon kinds that suppress infantry. */
export const SUPPRESS_KINDS: readonly WeaponKind[] = ['bullet', 'artillery'];
/** Field training: infantry's full health. */
export const FIELD_TRAINING_HP = 1.15;
/** The Shock Trooper: what a soldier in a Bunker takes of the burst that hits the Bunker. */
export const GARRISON_BURN = 0.5;
/**
 * True for a kind enemies may lose sight of: the Stealth Tank's line (stealth), and Infantry Command's
 * Marksman (camo, hidden only while settled and quiet: infantry.ts camoHidden). The targeting checks
 * ask seenBy only for these (and the Spy).
 */
export const canHide = (kind: UnitKind): boolean => !!UNITS[kind].stealth || !!UNITS[kind].camo || /* Armour Command (round 11): the Tank Destroyer's ambush */ !!UNITS[kind].ambush;

// ---- Armour Command (round 11, setup.armourCommand; armour.ts, fireline-round11-vehicles.md section 2) ----

/** Every kind only a battle with Armour Command offers (techAllowed). */
export const ARMOUR_COMMAND_KINDS: readonly (BuildingKind | UnitKind)[] = ['armourworks', 'tankdestroyer', 'apc', 'mortar', 'pioneer'];
/**
 * The deeper gates on the older heavy vehicles, in a battle with Armour Command only (researchGateOf,
 * state.ts), on top of their structures. The Buggy, Raider Bike, Battle Tank, Artillery, Flak Track,
 * Repair Truck, Outrider and Mechanised Infantry stay open.
 */
export const ARMOUR_COMMAND_GATES: Partial<Record<UnitKind, UpgradeId>> = {
  flametank: 'plating',
  missilecarrier: 'calibration',
  bastion: 'heavyassembly',
  stealthtank: 'engines2',
  railtank: 'plating2',
  rotarygun: 'autoloaders',
  atomictank: 'combateng',
};
/** With Armour Command, the kinds built only at an Armour Works (state.ts unlocked, tick.ts production). Never a flag on their specs. */
export const HEAVY_WORKS_KINDS: readonly UnitKind[] = ['bastion', 'railtank', 'atomictank', 'pioneer'];
/** An Armour Works builds its own kinds in this share of their time. */
export const WORKS_BUILD = 0.85;
/** An Armour Works mends own vehicles within this many tiles of it, by WORKS_MEND_HP every WORKS_MEND_TICKS. */
export const WORKS_MEND_RANGE = 2;
export const WORKS_MEND_HP = 12;
export const WORKS_MEND_TICKS = 10;
/** Facing armour: the direct-fire kinds that read the arc (never splash). */
export const ARC_KINDS: readonly WeaponKind[] = ['bullet', 'shell', 'rocket', 'rail'];
/** What a vehicle takes from a hit into its front arc and its rear arc (the sides take it all). */
export const ARC_FRONT = 0.85;
export const ARC_REAR = 1.3;
/** The arcs' edges: the cosine between hull and shooter at or above which a hit is frontal, at or below which it is from the rear. */
export const ARC_FRONT_COS = 0.5;
export const ARC_REAR_COS = -0.5;
/**
 * The reverse (section 3): a ground vehicle hit by direct fire holds the shooter's place for
 * REVERSE_TICKS; on a move order heading away from it (within the rear arc's angle) and within
 * REVERSE_RANGE of it, the vehicle backs off with its front to the threat at REVERSE_SPEED of its speed.
 */
export const REVERSE_TICKS = 50;
export const REVERSE_RANGE = 8;
export const REVERSE_SPEED = 0.6;
/** Radians a vehicle with a target and no move order turns its hull toward it each tick. */
export const HULL_TURN = 0.1;
/** Hull-down: a vehicle still this many ticks takes HULLDOWN_TAKEN in its front arc, and sees HULLDOWN_SIGHT further. */
export const HULLDOWN_TICKS = 30;
export const HULLDOWN_TAKEN = 0.75;
export const HULLDOWN_SIGHT = 1;
/** Breakthrough: vehicles' hits on side and rear arcs, and vehicles' speed on an attack-move. */
export const BREAKTHROUGH_DAMAGE = 1.2;
export const BREAKTHROUGH_SPEED = 1.1;
/** Side skirts: what side and rear hits do to a vehicle that has them. */
export const SKIRTS_TAKEN = 0.85;
/** The Tank Destroyer's fixed gun fires only within this cosine of its hull (30 degrees). */
export const FIXED_GUN_COS = 0.866;
/** The Tank Destroyer's ambush: still this many ticks, then seen only within AMBUSH_RANGE until it fires. */
export const AMBUSH_TICKS = 30;
export const AMBUSH_RANGE = 4;
/** The most a vehicle counts its stillness (Unit.settled): the longest of HULLDOWN_TICKS and AMBUSH_TICKS. */
export const VEHICLE_STILL_MAX = 30;
/** Mines: a Pioneer's load, a side's most on the ground, the damage, how close a vehicle sets one off. */
export const MINE_LOAD = 3;
export const MINE_CAP = 12;
export const MINE_DAMAGE = 220;
export const MINE_TRIGGER = 0.6;
/** Mines: an enemy Pioneer sees them within this many tiles (detectors within DETECTOR_RANGE). */
export const MINE_SEEN_PIONEER = 2;
/** Mines: a Pioneer within MINE_CLEAR_RANGE of a seen enemy mine clears it in MINE_CLEAR_TICKS. */
export const MINE_CLEAR_RANGE = 1;
export const MINE_CLEAR_TICKS = 40;
/** Mines: a Pioneer within this many tiles of its side's Armour Works or Repair Bay restocks to MINE_LOAD. */
export const MINE_RESTOCK_RANGE = 2;
/** Wrecks: vehicles costing this much or more leave one, for WRECK_TICKS. */
export const WRECK_MIN_COST = 700;
export const WRECK_TICKS = 1200;
/** Wrecks: a Pioneer within WRECK_RANGE for WRECK_RECOVER_TICKS recovers its share of the vehicle's cost. */
export const WRECK_RANGE = 1;
export const WRECK_RECOVER_TICKS = 60;
export const WRECK_OWN_SHARE = 0.35;
export const WRECK_ENEMY_SHARE = 0.2;
/** The Smoke screen: how long it hangs, and how close an enemy must be to see through it. */
export const SMOKE_TICKS = 200;
export const SMOKE_SEEN = 2;
/** The APC: its passengers bail out of a wreck with this share of their health. */
export const APC_BAIL_HP = 0.5;

// ---- Naval Command (round 12, setup.navalCommand; navalcommand.ts, fireline-round12-naval.md section 2) ----

/** Every kind only a battle with Naval Command offers (techAllowed). */
export const NAVAL_COMMAND_KINDS: readonly (BuildingKind | UnitKind)[] = ['drydock', 'coastalgun', 'frigate', 'cruiser', 'minesweeper'];
/** The deeper gates on the older ships, in a battle with Naval Command only (researchGateOf). The rest stay open. */
export const NAVAL_COMMAND_GATES: Partial<Record<UnitKind, UpgradeId>> = {
  submarine: 'calibration',
  battleship: 'drydocks',
};
/** With Naval Command, the kinds built only at a Dry Dock (state.ts unlocked, tick.ts production). Never a flag on their specs. */
export const DOCK_KINDS: readonly UnitKind[] = ['battleship', 'cruiser'];
/** A Dry Dock builds its own kinds in this share of their time. */
export const DOCK_BUILD = 0.85;
/** A Dry Dock mends own ships within this many tiles of it, by DOCK_MEND_HP every DOCK_MEND_TICKS. */
export const DOCK_MEND_RANGE = 3;
export const DOCK_MEND_HP = 20;
export const DOCK_MEND_TICKS = 10;
/** Water tiles round a Coastal Gun's footprint it needs (the Naval Yard and Dry Dock need NAVAL_MIN_SHORE). */
export const COASTAL_MIN_SHORE = 2;
/** Sea mines: a Minesweeper's load, a side's most in the water, the damage, how close a ship sets one off. */
export const SEAMINE_LOAD = 4;
export const SEAMINE_CAP = 10;
export const SEAMINE_DAMAGE = 300;
export const SEAMINE_TRIGGER = 0.6;
/** Sea mines: an enemy Minesweeper sees them within this many tiles (detectors within DETECTOR_RANGE). */
export const SEAMINE_SEEN_SWEEPER = 3;
/** Sea mines: a Minesweeper within SEAMINE_CLEAR_RANGE of a seen enemy mine clears it in SEAMINE_CLEAR_TICKS. */
export const SEAMINE_CLEAR_RANGE = 1;
export const SEAMINE_CLEAR_TICKS = 40;
/** Sea mines: a Minesweeper within this many tiles of its side's Naval Yard or Dry Dock restocks to SEAMINE_LOAD. */
export const SEAMINE_RESTOCK_RANGE = 2;
/** Damage control: a ship unhit this many ticks mends DC_HP every DC_TICKS, up to DC_CAP of its health. */
export const DC_QUIET_TICKS = 150;
export const DC_HP = 3;
export const DC_TICKS = 10;
export const DC_CAP = 0.6;
/** Survivors: a Landing Craft sunk within this many tiles of land sets its riders ashore with SURVIVOR_HP of their health. */
export const SURVIVOR_RANGE = 3;
export const SURVIVOR_HP = 0.5;
/** Wolf packs: Submarines' reload, and how long a shot gives one away (of STEALTH_REVEAL_TICKS). */
export const WOLFPACK_RELOAD = 0.75;
export const WOLFPACK_REVEAL = 0.5;
/** Fleet gunnery: ships' hits on structures and units ashore, and a tile more sight. */
export const GUNNERY_SHORE = 1.2;
export const GUNNERY_SIGHT = 1;
/** Shore bombardment: shells, damage, splash, ticks over which they land, and the reach from a warship. */
export const BOMBARD_SHELLS = 8;
export const BOMBARD_DAMAGE = 90;
export const BOMBARD_SPLASH = 1.2;
export const BOMBARD_TICKS = 40;
export const BOMBARD_REACH = 10;

/** Aircraft places an Airfield serves (a Helipad serves HELIPAD_SLOTS). */
export const AIRFIELD_SLOTS = 4;
/** An Airfield's rearming time as a share of a Helipad's. */
export const AIRFIELD_REARM = 0.7;
/** An Airfield mends a parked aircraft this many times as fast as a Helipad (HELIPAD_MEND_HP a mend). */
export const AIRFIELD_MEND = 2;
/** Tiles round a powered Radar Station within which enemy aircraft are seen through the fog. */
export const RADAR_RANGE = 18;
/** Ticks between two of side 0's radar warnings. */
export const RADAR_WARN_GAP = 300;
/** Tiles round an aloft Jammer within which enemy anti-air is jammed and enemy radar blinded. */
export const JAM_RADIUS = 5;
/** What jammed anti-air does (flak, anti-air missiles and bullets fired at aircraft). */
export const JAM_DAMAGE = 0.6;
/** Air superiority: the damage multiplier on these kinds' weapons. */
export const AIR_SUPERIORITY_DAMAGE = 1.2;
export const AIR_SUPERIORITY_KINDS: readonly UnitKind[] = ['strikefighter', 'interceptor'];
/** The Air strike: the fighters that fly it, and the loads each carries on the pass. */
// Round two (2026-12-13, the owner: slow and pointless): Sonic Jets, not two Strike Fighters. It was two
// fighters at a Strike Fighter's speed (0.3 a tick, so half a minute across a large map) firing five rockets
// each, 36 x 1.5 at most per rocket and a third of that at infantry. Now three jets at 1.6 a tick (a standard map in
// four seconds), each dropping two 220 bombs with splash on the strike point.
export const AIR_STRIKE_KIND: UnitKind = 'sonicjet';
export const AIR_STRIKE_PLANES = 3;
export const AIR_STRIKE_LOADS = 2;
/** The Air strike: ticks between a jet's bombs on its pass, and what each does against its bombs' own damage. */
export const AIR_STRIKE_GAP = 2;
export const AIR_STRIKE_DAMAGE = 1;
/** The Air strike: the jets fly this far apart, side by side. */
export const AIR_STRIKE_SPREAD = 1.4;
// ---- Island and Expanse, round two (fireline-maps-island-expanse-2.md): fuel on the Island ----------------
/**
 * An aircraft's tank on the Island, in tiles flown, as a share of the map's width. Bases there stand about
 * 0.8 of the width apart, so out and back an aircraft reaches a little past the island but never the far
 * shore: striking the enemy base takes a carrier, or a pad, further forward.
 */
export const ISLAND_FUEL_RANGE = 0.95;
/** Hovering burns this share of its speed in fuel every tick (flying burns the distance flown). */
export const FUEL_HOVER_BURN = 0.5;
/** Ticks landed to fill an empty tank. */
export const FUEL_REFUEL_TICKS = 40;
/** Tiles of fuel kept in hand when an aircraft turns for the nearest place to land. */
export const FUEL_TURN_MARGIN = 3;

/** Tiles round a Troop Carrier within which it sets its infantry down; nowhere to stand within it, it cannot unload. */
export const UNLOAD_RADIUS = 3;

export type UpgradeId =
  // Classic, and Mk I of each line (unchanged):
  | 'plating' | 'calibration' | 'engines' | 'refining' | 'airframes'
  // Classic only (the air war, 2026-11-10); a lines battle's counterpart is Armoured cockpits:
  | 'countermeasures'
  // Mk II:
  | 'plating2' | 'engines2' | 'refining2' | 'autoloaders' | 'avionics'
  // Mk III fork branches:
  | 'reactive' | 'composite' // armour
  | 'fieldrepair' | 'motorised' // engines
  | 'assembly' | 'salvage' // logistics
  | 'heat' | 'highexplosive' // weapons
  | 'hardened' | 'munitions' // air
  // round7:fortification begin. The Fortification line (battles with setup.fortification only).
  | 'concrete' | 'shelters' // Mk I, Mk II
  | 'counterbattery' | 'pointdef' // Mk III fork
  // round7:fortification end.
  // Air Command (round 9, setup.airCommand; aircommand.ts). Battles with Air Command only.
  | 'jetengines' | 'radar' // Mk I, Mk II
  | 'airsuperiority' | 'ewarfare' // Mk III fork
  // Infantry Command (round 10, setup.infantryCommand; infantry.ts). Battles with Infantry Command only.
  | 'fieldtraining' | 'entrenching' // Mk I, Mk II
  | 'assault' | 'holdline' // Mk III fork
  // Armour Command (round 11, setup.armourCommand; armour.ts). Battles with Armour Command only.
  | 'heavyassembly' | 'combateng' // Mk I, Mk II
  | 'breakthrough' | 'hulldown' // Mk III fork
  // Naval Command (round 12, setup.navalCommand; navalcommand.ts). Battles with Naval Command only.
  | 'drydocks' | 'navalstrike' // Mk I, Mk II
  | 'wolfpacks' | 'gunnery' // Mk III fork
  // The era tree (2026-11-29, setup.eras; eras.ts). Battles with eras only.
  | EraTechId
  ;

export interface UpgradeSpec {
  name: string;
  blurb: string;
  cost: number;
  ticks: number;
  /** Always includes 'researchlab'. */
  requires: BuildingKind[];
}

export const UPGRADES: Record<UpgradeId, UpgradeSpec> = {
  plating: {
    name: 'Armour plating',
    blurb: 'Vehicles have a fifth more health.',
    cost: 1500,
    ticks: 600,
    requires: ['researchlab'],
  },
  calibration: {
    name: 'Weapon calibration',
    blurb: 'Every weapon you field, units and structures alike, hits 15% harder.',
    cost: 2000,
    ticks: 750,
    requires: ['researchlab', 'techcentre'],
  },
  engines: {
    name: 'Engine tuning',
    blurb: 'Vehicles move 15% faster.',
    cost: 1200,
    ticks: 500,
    requires: ['researchlab'],
  },
  refining: {
    name: 'Refinery efficiency',
    blurb: 'Every load of ore pays 15% more.',
    cost: 2000,
    ticks: 700,
    requires: ['researchlab'],
  },
  airframes: {
    name: 'Air frames',
    blurb: 'Aircraft have a quarter more health and rearm 40% sooner.',
    cost: 1500,
    ticks: 600,
    requires: ['researchlab', 'helipad'],
  },
  countermeasures: {
    name: 'Countermeasures',
    blurb: 'Flares and chaff: flak and anti-air missiles do a quarter less to your aircraft.',
    cost: 1500,
    ticks: 600,
    requires: ['researchlab', 'helipad'],
  },
  // Development lines only (round 5): Mk II and the Mk III doctrine branches.
  refining2: { name: 'Ore processing', blurb: 'Every load of ore pays 25% more, instead of 15%.', cost: 2400, ticks: 800, requires: ['researchlab', 'techcentre'] },
  assembly: { name: 'Assembly lines', blurb: 'Infantry, vehicles, aircraft and ships are built 15% faster.', cost: 2500, ticks: 900, requires: ['researchlab', 'techcentre'] },
  salvage: { name: 'Salvage crews', blurb: 'Every enemy vehicle or aircraft you destroy pays a tenth of its cost.', cost: 2500, ticks: 900, requires: ['researchlab', 'techcentre'] },
  plating2: { name: 'Heavy plating', blurb: 'Vehicles have over a third more health than standard, instead of a fifth.', cost: 2000, ticks: 750, requires: ['researchlab', 'techcentre'] },
  reactive: { name: 'Reactive armour', blurb: 'Vehicles take a fifth less damage from rockets, bombs and missiles.', cost: 2500, ticks: 900, requires: ['researchlab', 'techcentre'] },
  composite: { name: 'Composite armour', blurb: 'Vehicles take a fifth less damage from tank shells and artillery.', cost: 2500, ticks: 900, requires: ['researchlab', 'techcentre'] },
  engines2: { name: 'Turbochargers', blurb: 'Vehicles move 25% faster, instead of 15%.', cost: 1800, ticks: 700, requires: ['researchlab', 'techcentre'] },
  fieldrepair: { name: 'Field workshops', blurb: 'Every vehicle patches itself up out of combat, as elite units do.', cost: 2200, ticks: 800, requires: ['researchlab', 'techcentre'] },
  motorised: { name: 'Motorised infantry', blurb: 'Infantry move 15% faster.', cost: 2200, ticks: 800, requires: ['researchlab', 'techcentre'] },
  autoloaders: { name: 'Autoloaders', blurb: 'Vehicle weapons reload 10% faster.', cost: 2400, ticks: 800, requires: ['researchlab', 'techcentre'] },
  heat: { name: 'HEAT rounds', blurb: 'Your shells and rockets hit 10% harder, on top of calibration.', cost: 2800, ticks: 1000, requires: ['researchlab', 'techcentre'] },
  highexplosive: { name: 'High-explosive fill', blurb: 'Every weapon with a blast hits a quarter wider.', cost: 2800, ticks: 1000, requires: ['researchlab', 'techcentre'] },
  avionics: { name: 'Avionics', blurb: 'Aircraft fly 15% faster.', cost: 2000, ticks: 750, requires: ['researchlab', 'helipad', 'techcentre'] },
  hardened: { name: 'Armoured cockpits', blurb: 'Aircraft take a quarter less damage from flak, anti-air missiles and machine guns.', cost: 2500, ticks: 900, requires: ['researchlab', 'helipad', 'techcentre'] },
  munitions: { name: 'Heavy munitions', blurb: 'Gunship rockets, Interceptor missiles and every bomb hit 15% harder.', cost: 2500, ticks: 900, requires: ['researchlab', 'helipad', 'techcentre'] },
  // round7:fortification begin. The Fortification line (fireline-round7-fortification.md).
  concrete: { name: 'Reinforced concrete', blurb: 'Every structure has a fifth more health.', cost: 1500, ticks: 600, requires: ['researchlab'] },
  shelters: { name: 'Hardened shelters', blurb: 'Structures take a quarter less from the blast of shells, grenades, bombs and missiles.', cost: 2000, ticks: 750, requires: ['researchlab', 'techcentre'] },
  counterbattery: { name: 'Counter-battery', blurb: 'Enemy guns and missiles that fire on what you can see are spotted for 8 seconds, and your artillery on Guard shoots back.', cost: 2500, ticks: 900, requires: ['researchlab', 'techcentre'] },
  pointdef: { name: 'Point Defence', blurb: 'Unlocks the Point Defence emplacement, which shoots down shells, missiles and bombs falling near it.', cost: 2500, ticks: 900, requires: ['researchlab', 'techcentre'] },
  // round7:fortification end.
  // Air Command (round 9, fireline-round9-air.md section 2.1): above the Air line's prices.
  jetengines: { name: 'Jet engines', blurb: 'Unlocks the Airfield and the Strike Fighter. With Air Command, Interceptors need it too.', cost: 2500, ticks: 900, requires: ['researchlab', 'helipad'] },
  radar: { name: 'Radar networks', blurb: 'Unlocks the Radar Station, the SAM Site, the Mobile SAM and the Warhawk.', cost: 3500, ticks: 1100, requires: ['researchlab', 'helipad', 'techcentre'] },
  airsuperiority: { name: 'Air superiority', blurb: 'Strike Fighters and Interceptors hit a fifth harder, and Interceptors scramble at any enemy aircraft your radar sees.', cost: 4500, ticks: 1300, requires: ['researchlab', 'helipad', 'techcentre'] },
  ewarfare: { name: 'Electronic warfare', blurb: 'Unlocks the Jammer: enemy anti-air near it hits softer, and enemy radar there is blinded.', cost: 4500, ticks: 1300, requires: ['researchlab', 'helipad', 'techcentre'] },
  // Infantry Command (round 10, fireline-round10-infantry.md section 2.1).
  fieldtraining: { name: 'Field training', blurb: 'Infantry +15% health. Unlocks the Infantry School, the Marksman and the Machine Gun Team; with Infantry Command, Sappers need it too.', cost: 2000, ticks: 800, requires: ['researchlab', 'barracks'] },
  entrenching: { name: 'Entrenching tools', blurb: 'Infantry that stand still for five seconds dig in and take 30% less from everything but flame. Unlocks the AT Team and the Mortar Team; the Vanguard and Sea Commando need it.', cost: 3000, ticks: 1000, requires: ['researchlab', 'barracks', 'techcentre'] },
  assault: { name: 'Assault doctrine', blurb: 'Unlocks the Shock Trooper, and suppression wears off your infantry twice as fast.', cost: 4000, ticks: 1200, requires: ['researchlab', 'barracks', 'techcentre'] },
  holdline: { name: 'Hold the line', blurb: 'Infantry dig in after three seconds and take 45% less dug in; Bunker garrisons fire at full strength.', cost: 4000, ticks: 1200, requires: ['researchlab', 'barracks', 'techcentre'] },
  // Armour Command (round 11, fireline-round11-vehicles.md section 2.1).
  heavyassembly: { name: 'Heavy assembly', blurb: 'Unlocks the Armour Works, the Tank Destroyer and Side skirts; with Armour Command the Bastion needs it too.', cost: 2500, ticks: 900, requires: ['researchlab', 'factory'] },
  combateng: { name: 'Combat engineering', blurb: 'Unlocks the Pioneer (mines and wreck recovery) and the Smoke screen; the Atomic Tank needs it.', cost: 3500, ticks: 1100, requires: ['researchlab', 'factory', 'techcentre'] },
  breakthrough: { name: 'Breakthrough', blurb: 'Your vehicles hit a fifth harder into side and rear arcs, and move 10% faster on an attack-move.', cost: 4500, ticks: 1300, requires: ['researchlab', 'factory', 'techcentre'] },
  hulldown: { name: 'Hull-down', blurb: 'A vehicle that has stood still for three seconds takes a quarter less into its front arc, and sees a tile further.', cost: 4500, ticks: 1300, requires: ['researchlab', 'factory', 'techcentre'] },
  // Naval Command (round 12, fireline-round12-naval.md section 2.1).
  drydocks: { name: 'Dry docks', blurb: 'Unlocks the Dry Dock, the Frigate and the Coastal Gun; with Naval Command the Battleship needs it too.', cost: 2500, ticks: 900, requires: ['researchlab', 'shipyard'] },
  navalstrike: { name: 'Naval strike', blurb: 'Unlocks the Cruiser, the Minesweeper (sea mines) and Shore bombardment.', cost: 3500, ticks: 1100, requires: ['researchlab', 'shipyard', 'techcentre'] },
  wolfpacks: { name: 'Wolf packs', blurb: 'Submarines reload a quarter faster, and a shot gives one away for half as long.', cost: 4500, ticks: 1300, requires: ['researchlab', 'shipyard', 'techcentre'] },
  gunnery: { name: 'Fleet gunnery', blurb: 'Ships hit structures and units ashore a fifth harder, and see a tile further.', cost: 4500, ticks: 1300, requires: ['researchlab', 'shipyard', 'techcentre'] },
  // The era tree (2026-11-29, setup.eras; eras.ts). Era I: Research Lab; later eras a Tech Centre too.
  survey: { name: 'Geological survey', blurb: 'Every load of ore pays 10% more.', cost: 1200, ticks: 500, requires: ['researchlab'] },
  gridpower: { name: 'Power grid', blurb: 'Generators put out 15% more power.', cost: 1200, ticks: 500, requires: ['researchlab'] },
  drilling: { name: 'Rotary drilling', blurb: 'Fuel Wells pump and Oil Derricks pay 20% more.', cost: 1200, ticks: 500, requires: ['researchlab'] },
  rotation: { name: 'Crop rotation', blurb: 'Farms grow 20% more food.', cost: 1200, ticks: 500, requires: ['researchlab'] },
  deepmining: { name: 'Deep-seam mining', blurb: 'Every load of ore pays a further 10% more.', cost: 1800, ticks: 700, requires: ['researchlab', 'techcentre'] },
  metallurgy: { name: 'Metallurgy', blurb: 'Foundries cast alloys 25% faster.', cost: 1800, ticks: 700, requires: ['researchlab', 'techcentre'] },
  massprod: { name: 'Mass production', blurb: 'Infantry, vehicles, aircraft and ships are built 10% faster.', cost: 1800, ticks: 700, requires: ['researchlab', 'techcentre'] },
  prefab: { name: 'Prefabrication', blurb: 'Structures are built 20% faster.', cost: 1800, ticks: 700, requires: ['researchlab', 'techcentre'] },
  railways: { name: 'Railways', blurb: 'The army eats and burns a fifth less upkeep.', cost: 1800, ticks: 700, requires: ['researchlab', 'techcentre'] },
  automation: { name: 'Automation', blurb: 'Structures and units are built a further 10% faster.', cost: 2400, ticks: 850, requires: ['researchlab', 'techcentre'] },
  synthfuel: { name: 'Synthetic fuel', blurb: 'Fuel Wells pump 25% more, and machines burn a tenth less.', cost: 2400, ticks: 850, requires: ['researchlab', 'techcentre'] },
  combinedcycle: { name: 'Combined-cycle power', blurb: 'Generators put out a further 25% more power.', cost: 2400, ticks: 850, requires: ['researchlab', 'techcentre'] },
  alloyarmour: { name: 'Alloy armour', blurb: 'Vehicles have a tenth more health.', cost: 2400, ticks: 850, requires: ['researchlab', 'techcentre'] },
  robotics: { name: 'Robotics', blurb: 'Units are built 15% faster and cost a tenth less.', cost: 3000, ticks: 1000, requires: ['researchlab', 'techcentre'] },
  smartgrid: { name: 'Smart grid', blurb: 'Generators put out 20% more power, and research runs a fifth faster.', cost: 3000, ticks: 1000, requires: ['researchlab', 'techcentre'] },
  precision: { name: 'Precision guidance', blurb: 'Every weapon you field hits a tenth harder.', cost: 3000, ticks: 1000, requires: ['researchlab', 'techcentre'] },
  nanomaterials: { name: 'Nanomaterials', blurb: 'Vehicles have a tenth more health, structures 15% more.', cost: 3000, ticks: 1000, requires: ['researchlab', 'techcentre'] },
  exchange: { name: 'Commodity exchange', blurb: 'Free Market only. Oil Derricks pay half as much again, and ore 5% more.', cost: 1800, ticks: 700, requires: ['researchlab', 'techcentre'] },
  fiveyear: { name: 'Five-Year Plan', blurb: 'Planned Economy only. Foundries and Fuel Wells work 25% faster.', cost: 1800, ticks: 700, requires: ['researchlab', 'techcentre'] },
  conscription: { name: 'Conscription', blurb: 'War Economy only. Infantry cost a quarter less, and every unit is built 5% faster.', cost: 1800, ticks: 700, requires: ['researchlab', 'techcentre'] },
  combinedarms: { name: 'Combined arms', blurb: 'Manoeuvre Warfare only. Units are built 10% faster and vehicles move 5% faster.', cost: 2400, ticks: 850, requires: ['researchlab', 'techcentre'] },
  batteries: { name: 'Massed batteries', blurb: 'Overwhelming Firepower only. Every weapon hits a further 7% harder.', cost: 2400, ticks: 850, requires: ['researchlab', 'techcentre'] },
  fortressbelts: { name: 'Fortress belts', blurb: 'Defence in Depth only. Structures cost a fifth less and have a tenth more health.', cost: 2400, ticks: 850, requires: ['researchlab', 'techcentre'] },
  supercomputing: { name: 'Supercomputing', blurb: 'Technocracy only. Ore, power, fuel, alloys and food all run a tenth higher.', cost: 3000, ticks: 1000, requires: ['researchlab', 'techcentre'] },
  arsenal: { name: 'Arsenal', blurb: 'Total War only. Units cost 15% less.', cost: 3000, ticks: 1000, requires: ['researchlab', 'techcentre'] },
  selfsufficiency: { name: 'Self-sufficiency', blurb: 'Autarky only. Ore pays and Foundries cast 15% more.', cost: 3000, ticks: 1000, requires: ['researchlab', 'techcentre'] },
};

/** The six upgrades a 'classic' battle offers, in the order the Research block lists them (Countermeasures since the air war). */
export const UPGRADE_ORDER: UpgradeId[] = ['refining', 'plating', 'engines', 'calibration', 'airframes', 'countermeasures'];
/** True for an id a 'classic' battle offers. */
export const isClassicUpgrade = (id: UpgradeId): boolean => UPGRADE_ORDER.includes(id);

/** What each upgrade does to the number it changes. */
export const PLATING_HP = 1.2;
export const CALIBRATION_DAMAGE = 1.15;
export const ENGINES_SPEED = 1.15;
export const REFINING_INCOME = 1.15;
export const AIRFRAMES_HP = 1.25;
export const AIRFRAMES_REARM = 0.6;

// ---- Development lines and loadouts (round 5b; fireline-round5b-design.md) ----

export type ResearchMode = 'classic' | 'lines';
export const RESEARCH_MODES: ResearchMode[] = ['classic', 'lines'];

export type LineId = 'logistics' | 'armour' | 'engines' | 'weapons' | 'air';
/** Lines in the order the Research tree lists them (rows, top to bottom). */
export const LINE_ORDER: LineId[] = ['logistics', 'armour', 'engines', 'weapons', 'air'];

export interface LineSpec {
  name: string;
  /** Mk I, Mk II, then the two Mk III branches [left, right] as drawn. */
  marks: [UpgradeId, UpgradeId];
  fork: [UpgradeId, UpgradeId];
}

export const LINES: Record<LineId, LineSpec> = {
  logistics: { name: 'Logistics', marks: ['refining', 'refining2'], fork: ['assembly', 'salvage'] },
  armour: { name: 'Armour', marks: ['plating', 'plating2'], fork: ['reactive', 'composite'] },
  engines: { name: 'Engines', marks: ['engines', 'engines2'], fork: ['fieldrepair', 'motorised'] },
  weapons: { name: 'Weapons', marks: ['calibration', 'autoloaders'], fork: ['heat', 'highexplosive'] },
  air: { name: 'Air', marks: ['airframes', 'avionics'], fork: ['hardened', 'munitions'] },
};

/**
 * Which line an upgrade belongs to and its mark (1, 2 or 3). Derived from LINES once at load.
 * Countermeasures (classic only, the air war) belongs to no line, so it has no entry.
 */
export const UPGRADE_LINE: Partial<Record<UpgradeId, { line: LineId; mark: 1 | 2 | 3 }>> = (() => {
  const out: Partial<Record<UpgradeId, { line: LineId; mark: 1 | 2 | 3 }>> = {};
  for (const line of LINE_ORDER) {
    const l = LINES[line];
    out[l.marks[0]] = { line, mark: 1 };
    out[l.marks[1]] = { line, mark: 2 };
    out[l.fork[0]] = { line, mark: 3 };
    out[l.fork[1]] = { line, mark: 3 };
  }
  return out;
})();

export const PLATING2_HP = 1.125; // a step on top of PLATING_HP (applied by raiseHealth, as plating is)
export const ENGINES2_SPEED = 1.25; // the total, replacing ENGINES_SPEED
export const REFINING2_INCOME = 1.25; // the total, replacing REFINING_INCOME
export const REACTIVE_TAKEN = 0.8;
export const REACTIVE_KINDS: WeaponKind[] = ['rocket', 'bomb', 'missile', 'cruise'];
export const COMPOSITE_TAKEN = 0.8;
export const COMPOSITE_KINDS: WeaponKind[] = ['shell', 'artillery'];
export const MOTORISED_SPEED = 1.15;
export const ASSEMBLY_RATE = 1.15;
export const SALVAGE_SHARE = 0.1;
export const AUTOLOADER_RELOAD = 0.9;
export const HEAT_DAMAGE = 1.1;
export const HEAT_KINDS: WeaponKind[] = ['shell', 'rocket'];
export const HE_SPLASH = 1.25;
export const AVIONICS_SPEED = 1.15;
export const HARDENED_TAKEN = 0.75;
export const HARDENED_KINDS: WeaponKind[] = ['flak', 'aamissile', 'bullet'];
export const MUNITIONS_DAMAGE = 1.15;

// ---- The era tree (2026-11-29, setup.eras; eras.ts) ----
// Development lines grouped into four eras, with an economy tree beside them and, at the door of each
// later era, a choice of three paths: taking one closes the other two, and their techs, for the rest
// of the battle. A line's Mk I is an Era I tech, Mk II Era II, its doctrine Era III.

export type EraTechId =
  | 'survey' | 'gridpower' | 'drilling' | 'rotation' // Era I
  | 'deepmining' | 'metallurgy' | 'massprod' | 'prefab' | 'railways' // Era II
  | 'automation' | 'synthfuel' | 'combinedcycle' | 'alloyarmour' // Era III
  | 'robotics' | 'smartgrid' | 'precision' | 'nanomaterials' // Era IV
  | 'exchange' | 'fiveyear' | 'conscription' // Era II paths' own techs
  | 'combinedarms' | 'batteries' | 'fortressbelts' // Era III
  | 'supercomputing' | 'arsenal' | 'selfsufficiency'; // Era IV

export type EraId = 1 | 2 | 3 | 4;
export type PathId = 'freemarket' | 'planned' | 'wareconomy' | 'manoeuvre' | 'firepower' | 'depth' | 'technocracy' | 'totalwar' | 'autarky';

/**
 * What a tech or a path changes, as a fraction added to 1 (0.1 is 10% more; -0.1 a tenth less).
 * Fractions of one stat add together across everything a side holds; eraMul clamps the result.
 */
export type EraStat =
  | 'ore' | 'derrick' | 'power' | 'fuel' | 'alloys' | 'food' // production
  | 'build' | 'train' | 'research' // speed of the building queue, the unit queues and research
  | 'researchCost' | 'unitCost' | 'infantryCost' | 'structureCost' | 'upkeep' // prices
  | 'vehicleHp' | 'structureHp' | 'damage' | 'vehicleSpeed'; // the army
export type EraMods = Partial<Record<EraStat, number>>;

export interface EraSpec {
  name: string;
  blurb: string;
  /** The name of the choice made at this era's door (none for Era I, where every side starts). */
  choice?: string;
}
export const ERAS: Record<EraId, EraSpec> = {
  1: { name: 'Foundations', blurb: 'Every side starts here: the first mark of every line and the groundwork of an economy.' },
  2: { name: 'Industrial', blurb: 'Heavy industry and the second marks.', choice: 'Economic policy' },
  3: { name: 'Mechanised', blurb: 'The doctrines, automated industry and a way of war.', choice: 'Way of war' },
  4: { name: 'Information', blurb: 'The last techs and a grand strategy to end the war with.', choice: 'Grand strategy' },
};
export const ERA_ORDER: EraId[] = [1, 2, 3, 4];
/** Techs of an era a side must have researched before it may choose the next era's path. */
export const ERA_ADVANCE = 4;
/** The most any stat may fall to, whatever a side stacks: half. */
export const ERA_FLOOR = 0.5;

export interface EraTechSpec {
  era: EraId;
  /** Techs that must be researched first (Civilization's arrows). */
  after: EraTechId[];
  /** The path that alone opens it. */
  path?: PathId;
  mods: EraMods;
}
export const ERA_TECHS: Record<EraTechId, EraTechSpec> = {
  survey: { era: 1, after: [], mods: { ore: 0.1 } },
  gridpower: { era: 1, after: [], mods: { power: 0.15 } },
  drilling: { era: 1, after: [], mods: { fuel: 0.2, derrick: 0.2 } },
  rotation: { era: 1, after: [], mods: { food: 0.2 } },
  deepmining: { era: 2, after: ['survey'], mods: { ore: 0.1 } },
  metallurgy: { era: 2, after: ['drilling'], mods: { alloys: 0.25 } },
  massprod: { era: 2, after: ['gridpower'], mods: { train: 0.1 } },
  prefab: { era: 2, after: ['gridpower'], mods: { build: 0.2 } },
  railways: { era: 2, after: ['rotation'], mods: { upkeep: -0.2 } },
  automation: { era: 3, after: ['massprod', 'prefab'], mods: { build: 0.1, train: 0.1 } },
  synthfuel: { era: 3, after: ['metallurgy'], mods: { fuel: 0.25, upkeep: -0.1 } },
  combinedcycle: { era: 3, after: ['prefab'], mods: { power: 0.25 } },
  alloyarmour: { era: 3, after: ['metallurgy'], mods: { vehicleHp: 0.1 } },
  robotics: { era: 4, after: ['automation'], mods: { train: 0.15, unitCost: -0.1 } },
  smartgrid: { era: 4, after: ['combinedcycle'], mods: { power: 0.2, research: 0.2 } },
  precision: { era: 4, after: ['alloyarmour'], mods: { damage: 0.1 } },
  nanomaterials: { era: 4, after: ['alloyarmour', 'synthfuel'], mods: { vehicleHp: 0.1, structureHp: 0.15 } },
  exchange: { era: 2, after: [], path: 'freemarket', mods: { derrick: 0.5, ore: 0.05 } },
  fiveyear: { era: 2, after: [], path: 'planned', mods: { alloys: 0.25, fuel: 0.25 } },
  conscription: { era: 2, after: [], path: 'wareconomy', mods: { infantryCost: -0.25, train: 0.05 } },
  combinedarms: { era: 3, after: [], path: 'manoeuvre', mods: { train: 0.1, vehicleSpeed: 0.05 } },
  batteries: { era: 3, after: [], path: 'firepower', mods: { damage: 0.07 } },
  fortressbelts: { era: 3, after: [], path: 'depth', mods: { structureCost: -0.2, structureHp: 0.1 } },
  supercomputing: { era: 4, after: [], path: 'technocracy', mods: { ore: 0.1, power: 0.1, fuel: 0.1, alloys: 0.1, food: 0.1 } },
  arsenal: { era: 4, after: [], path: 'totalwar', mods: { unitCost: -0.15 } },
  selfsufficiency: { era: 4, after: [], path: 'autarky', mods: { ore: 0.15, alloys: 0.15 } },
};
/** Era techs in the order the tree lists them within an era (and the computer's tie-break). */
export const ERA_TECH_ORDER: EraTechId[] = Object.keys(ERA_TECHS) as EraTechId[];

export interface PathSpec {
  era: 2 | 3 | 4;
  name: string;
  blurb: string;
  mods: EraMods;
  /** The tech only this path opens. */
  tech: EraTechId;
}
export const PATHS: Record<PathId, PathSpec> = {
  freemarket: { era: 2, name: 'Free Market', blurb: 'Ore pays 10% more and research costs 15% less.', mods: { ore: 0.1, researchCost: -0.15 }, tech: 'exchange' },
  planned: { era: 2, name: 'Planned Economy', blurb: 'Structures are built a quarter faster and Generators give 10% more.', mods: { build: 0.25, power: 0.1 }, tech: 'fiveyear' },
  wareconomy: { era: 2, name: 'War Economy', blurb: 'Units are built 15% faster and cost 5% less.', mods: { train: 0.15, unitCost: -0.05 }, tech: 'conscription' },
  manoeuvre: { era: 3, name: 'Manoeuvre Warfare', blurb: 'Vehicles move a tenth faster.', mods: { vehicleSpeed: 0.1 }, tech: 'combinedarms' },
  firepower: { era: 3, name: 'Overwhelming Firepower', blurb: 'Every weapon hits 5% harder.', mods: { damage: 0.05 }, tech: 'batteries' },
  depth: { era: 3, name: 'Defence in Depth', blurb: 'Structures have a fifth more health.', mods: { structureHp: 0.2 }, tech: 'fortressbelts' },
  technocracy: { era: 4, name: 'Technocracy', blurb: 'Research runs a quarter faster and costs 15% less.', mods: { research: 0.25, researchCost: -0.15 }, tech: 'supercomputing' },
  totalwar: { era: 4, name: 'Total War', blurb: 'Every weapon hits 5% harder and units are built a tenth faster.', mods: { damage: 0.05, train: 0.1 }, tech: 'arsenal' },
  autarky: { era: 4, name: 'Autarky', blurb: 'Upkeep falls by 30%; Farms and Fuel Wells give a fifth more.', mods: { upkeep: -0.3, food: 0.2, fuel: 0.2 }, tech: 'selfsufficiency' },
};
/** The three paths at each later era's door, in the order the tree draws them. */
export const ERA_PATHS: Record<2 | 3 | 4, [PathId, PathId, PathId]> = {
  2: ['freemarket', 'planned', 'wareconomy'],
  3: ['manoeuvre', 'firepower', 'depth'],
  4: ['technocracy', 'totalwar', 'autarky'],
};

// round7:fortification begin. The Fortification line, counter-battery and Point Defence
// (fireline-round7-fortification.md). A sixth development line, present only in a battle whose setup
// has `fortification` on (development lines, advanced tech). LineId stays the five lines that War for
// the Planet researches; BattleLineId adds the sixth for the battle-side readers (linesFor in fortify.ts).
export type BattleLineId = LineId | 'fortification' | /* Air Command (round 9) */ 'aircommand' | /* Infantry Command (round 10) */ 'infantrycommand' | /* Armour Command (round 11) */ 'armourcommand' | /* Naval Command (round 12) */ 'navalcommand';
export const FORTIFICATION_LINE: LineSpec = { name: 'Fortification', marks: ['concrete', 'shelters'], fork: ['counterbattery', 'pointdef'] };
/** Every line a battle may hold, the five and Fortification. */
/** Air Command (round 9): the line a battle with setup.airCommand adds after the others (linesFor). */
export const AIR_COMMAND_LINE: LineSpec = { name: 'Air Command', marks: ['jetengines', 'radar'], fork: ['airsuperiority', 'ewarfare'] };
/** Infantry Command (round 10): the line a battle with setup.infantryCommand adds after Air Command (linesFor). */
export const INFANTRY_COMMAND_LINE: LineSpec = { name: 'Infantry Command', marks: ['fieldtraining', 'entrenching'], fork: ['assault', 'holdline'] };
/** Armour Command (round 11): the line a battle with setup.armourCommand adds after Infantry Command (linesFor). */
export const ARMOUR_COMMAND_LINE: LineSpec = { name: 'Armour Command', marks: ['heavyassembly', 'combateng'], fork: ['breakthrough', 'hulldown'] };
/** Naval Command (round 12): the line a battle with setup.navalCommand adds after Armour Command (linesFor). */
export const NAVAL_COMMAND_LINE: LineSpec = { name: 'Naval Command', marks: ['drydocks', 'navalstrike'], fork: ['wolfpacks', 'gunnery'] };
export const BATTLE_LINES: Record<BattleLineId, LineSpec> = { ...LINES, fortification: FORTIFICATION_LINE, aircommand: AIR_COMMAND_LINE, infantrycommand: INFANTRY_COMMAND_LINE, armourcommand: ARMOUR_COMMAND_LINE, navalcommand: NAVAL_COMMAND_LINE };
/** The Fortification line's upgrades: line and mark, as UPGRADE_LINE gives them for the five. */
export const FORT_UPGRADE_LINE: Partial<Record<UpgradeId, { line: BattleLineId; mark: 1 | 2 | 3 }>> = {
  concrete: { line: 'fortification', mark: 1 },
  shelters: { line: 'fortification', mark: 2 },
  counterbattery: { line: 'fortification', mark: 3 },
  pointdef: { line: 'fortification', mark: 3 },
  // Air Command (round 9): its line's four, beside the Fortification line's so upgradeLineOf finds both.
  jetengines: { line: 'aircommand', mark: 1 },
  radar: { line: 'aircommand', mark: 2 },
  airsuperiority: { line: 'aircommand', mark: 3 },
  ewarfare: { line: 'aircommand', mark: 3 },
  // Infantry Command (round 10): its line's four.
  fieldtraining: { line: 'infantrycommand', mark: 1 },
  entrenching: { line: 'infantrycommand', mark: 2 },
  assault: { line: 'infantrycommand', mark: 3 },
  holdline: { line: 'infantrycommand', mark: 3 },
  // Armour Command (round 11): its line's four.
  heavyassembly: { line: 'armourcommand', mark: 1 },
  combateng: { line: 'armourcommand', mark: 2 },
  breakthrough: { line: 'armourcommand', mark: 3 },
  hulldown: { line: 'armourcommand', mark: 3 },
  // Naval Command (round 12): its line's four.
  drydocks: { line: 'navalcommand', mark: 1 },
  navalstrike: { line: 'navalcommand', mark: 2 },
  wolfpacks: { line: 'navalcommand', mark: 3 },
  gunnery: { line: 'navalcommand', mark: 3 },
};
/** Line and mark of any line upgrade, the five lines' or Fortification's; undefined for Countermeasures. */
export const upgradeLineOf = (id: UpgradeId): { line: BattleLineId; mark: 1 | 2 | 3 } | undefined => UPGRADE_LINE[id] ?? FORT_UPGRADE_LINE[id];
/** Reinforced concrete (Mk I): structures' full health. */
export const CONCRETE_HP = 1.2;
/** Hardened shelters (Mk II): what a structure takes from the splash of these weapon kinds. */
export const SHELTERS_TAKEN = 0.75;
export const SHELTERS_KINDS: WeaponKind[] = ['artillery', 'bomb', 'missile', 'cruise'];
/** Counter-battery (Mk III A): how long a firing battery stays revealed, and the radius revealed round it. */
export const COUNTER_BATTERY_TICKS = 80;
export const COUNTER_BATTERY_RADIUS = 3;
/** Counter-battery: the kinds whose shots are traced back (besides the barrage and the missile strike). */
export const COUNTER_BATTERY_KINDS: UnitKind[] = ['artillery', 'missilecarrier', 'battleship'];
/** Point Defence (Mk III B): radius round the emplacement in which a projectile's landing point is covered. */
export const POINT_DEFENCE_RADIUS = 4;
/** Ticks between two intercept attempts by one emplacement (twice as long short of power). */
export const POINT_DEFENCE_COOLDOWN = 30;
/** Chance one attempt brings the projectile down, drawn from the battle's seed. */
export const POINT_DEFENCE_CHANCE = 0.6;
// round7:fortification end.

/** Vehicle modules. Vehicles only: infantry, aircraft and heroes never carry them. */
export type ModuleId = 'longbarrel' | 'smoke' | 'fueltank' | 'tracks' | 'orecage' | /* Armour Command (round 11) */ 'skirts';
export const MODULE_ORDER: ModuleId[] = ['longbarrel', 'smoke', 'fueltank', 'tracks', 'orecage', 'skirts'];

export interface ModuleSpec {
  name: string;
  blurb: string;
  /** Added to the unit's price when it is queued with this module. */
  cost: number;
  /** The upgrade that unlocks it. */
  unlock: UpgradeId;
  /** Vehicle kinds it may be fitted to. */
  fits: UnitKind[];
}

/**
 * The vehicles that take modules: the vehicle list as round 5b found it. Main's round 5 vehicles
 * (Repair Truck, Forward Base Truck, Railgun Tank, Stealth Tank) came in at the merge and are played
 * in development lines exactly as main defines them, without modules.
 */
export const MODULE_VEHICLES: UnitKind[] = ['hauler', 'buggy', 'tank', 'artillery', 'missilecarrier', 'flametank', 'bastion', 'flaktrack'];

export const MODULES: Record<ModuleId, ModuleSpec> = {
  longbarrel: { name: 'Long barrel', blurb: 'Reaches three quarters of a tile further.', cost: 150, unlock: 'calibration', fits: ['buggy', 'tank', 'missilecarrier', 'bastion', 'flaktrack'] },
  smoke: { name: 'Smoke launchers', blurb: 'Takes a quarter less damage while on a move order.', cost: 100, unlock: 'plating', fits: [...MODULE_VEHICLES] },
  fueltank: { name: 'Extra fuel tank', blurb: 'Moves 10% faster.', cost: 75, unlock: 'engines', fits: [...MODULE_VEHICLES] },
  tracks: { name: 'Reinforced tracks', blurb: 'A tenth more health.', cost: 100, unlock: 'plating2', fits: [...MODULE_VEHICLES] },
  orecage: { name: 'Ore cage', blurb: 'Carries a quarter more ore each trip.', cost: 150, unlock: 'refining', fits: ['hauler'] },
  // Armour Command (round 11): only Heavy assembly unlocks it, so only a battle with the toggle offers it.
  skirts: { name: 'Side skirts', blurb: 'Hits into the side and rear arcs do 15% less.', cost: 125, unlock: 'heavyassembly', fits: ['tank', 'flametank', 'bastion', 'tankdestroyer', 'apc'] },
};

export const LONG_BARREL_RANGE = 0.75;
export const SMOKE_TAKEN = 0.75;
export const FUEL_TANK_SPEED = 1.1;
export const TRACKS_HP = 1.1;
export const ORE_CAGE_CARGO = 1.25;

/** Module slots per vehicle kind. A kind not listed takes no modules. */
export const MODULE_SLOTS: Partial<Record<UnitKind, 1 | 2>> = {
  hauler: 1, buggy: 1, tank: 2, artillery: 1, missilecarrier: 1, flametank: 2, bastion: 2, flaktrack: 1,
  // Armour Command (round 11).
  tankdestroyer: 2, apc: 1, mortar: 1,
};

/**
 * Each kind's weapon with a long barrel fitted: built once here, so the tick never allocates and a
 * unit's weapon object is stable from tick to tick. Only kinds that `longbarrel` fits.
 */
export const LONG_BARREL_WEAPON: Partial<Record<UnitKind, Weapon>> = (() => {
  const out: Partial<Record<UnitKind, Weapon>> = {};
  for (const k of MODULES.longbarrel.fits) {
    const w = UNITS[k].weapon;
    if (w) out[k] = { ...w, range: w.range + LONG_BARREL_RANGE };
  }
  return out;
})();

// ---- Game pace (round 6; fireline-round6b-design.md) ----
//
// The cards call this "game size". In code it is the pace (SkirmishSetup.pace) because main's
// round 5 had already given SkirmishSetup.size to the map's size (MapSize); a card's preset sets
// the map size too (preset.size).

export type GamePace = 'quick' | 'standard' | 'long' | 'epic';
/** Paces in the order the game size screen shows them, left to right. */
export const GAME_PACE_ORDER: GamePace[] = ['quick', 'standard', 'long', 'epic'];
/** The pace the lobby selects for a player who has never chosen one. */
export const LOBBY_DEFAULT_PACE: GamePace = 'standard';

export interface GamePaceSpec {
  name: string;
  /** One line under the name on the card. */
  tagline: string;
  /** Expected battle length in minutes against a Normal commander, as the card states it. */
  minutes: [number, number];
  /**
   * What picking the card writes into the setup besides the pace: credits, ore, map size and the era
   * tree (on at Long and Epic, where battles last long enough to climb it). Nothing else is touched.
   */
  preset: { credits: number; ore: OreLevel; size: MapSize; eras: boolean };
  /** What a player typically reaches, as the card states it (development lines). */
  reach: string;
  /** Multiplier on the commander's firstAttack and attackInterval (1 = unchanged). */
  attackMul: number;
  /** Development lines only: multipliers on research cost and ticks by mark [Mk I, Mk II, Mk III]. */
  researchCost: [number, number, number];
  researchTicks: [number, number, number];
  /** Development lines only: the commander uses paced research (round 6, section 5). False: round 5's research step. */
  paced: boolean;
}

export const GAME_PACES: Record<GamePace, GamePaceSpec> = {
  quick: {
    name: 'Quick',
    tagline: 'A straight fight: build, mass and strike.',
    minutes: [15, 35],
    preset: { credits: 3000, ore: 'normal', size: 'standard', eras: false },
    reach: 'Research rarely gets past Mk I. Doctrines almost never.',
    attackMul: 1,
    researchCost: [1, 1, 1],
    researchTicks: [1, 1, 1],
    paced: false,
  },
  standard: {
    name: 'Standard',
    tagline: 'Room to tech up before the big waves.',
    minutes: [15, 35],
    preset: { credits: 3000, ore: 'normal', size: 'standard', eras: false },
    reach: 'Mk II in most battles; a doctrine in about half.',
    attackMul: 1.25,
    researchCost: [0.5, 0.5, 0.5],
    researchTicks: [0.6, 0.6, 0.6],
    paced: true,
  },
  long: {
    name: 'Long',
    tagline: 'A larger map, richer fields and a slower enemy: the whole tree is in play.',
    minutes: [20, 45],
    preset: { credits: 5000, ore: 'rich', size: 'large', eras: true },
    reach: 'Mk II in almost every battle; a doctrine in most, sometimes two.',
    attackMul: 2,
    researchCost: [0.5, 0.5, 0.5],
    researchTicks: [0.6, 0.6, 0.6],
    paced: true,
  },
  epic: {
    name: 'Epic',
    tagline: 'The largest map, deep pockets and a patient enemy: the deepest tech.',
    minutes: [45, 85],
    preset: { credits: 10000, ore: 'rich', size: 'huge', eras: true },
    reach: 'Mk II in every battle; a doctrine in almost every battle, more than one in most.',
    attackMul: 3,
    researchCost: [0.5, 0.5, 0.5],
    researchTicks: [0.6, 0.6, 0.6],
    paced: true,
  },
};

/** Paced research (round 6, section 5): ore left on the map below which the commander starts no research. */
export const PACED_ORE_FLOOR = 12000;
/** Paced research: armed units (haulers aside) the commander keeps before it holds unit spending for research. */
export const PACED_HOLD_ARMY = 6;
/** Paced research: an armed enemy unit this close (tiles) to the commander's home ends the hold. */
export const PACED_HOLD_RADIUS = 20;
/** Credits a researched upgrade's price is rounded to, after a pace multiplier. */
export const RESEARCH_COST_STEP = 50;

/** The setup with a pace's preset applied: pace, credits, ore, map size and the era tree. Everything else kept. */
export const applyPace = (setup: SkirmishSetup, pace: GamePace): SkirmishSetup => ({
  ...setup,
  pace,
  credits: GAME_PACES[pace].preset.credits,
  ore: GAME_PACES[pace].preset.ore,
  size: GAME_PACES[pace].preset.size,
  eras: GAME_PACES[pace].preset.eras,
});
/** True when the setup's credits, ore and map size are its pace's preset (the card shows "Customised" otherwise). */
export const isPresetSetup = (setup: SkirmishSetup): boolean => {
  const p = GAME_PACES[setup.pace].preset;
  return setup.credits === p.credits && setup.ore === p.ore && (setup.size ?? 'standard') === p.size && !!setup.eras === p.eras;
};

/**
 * A difficulty's numbers for a pace. 'quick' (and any pace whose attackMul is 1) returns the
 * DIFFICULTIES entry itself, the same object, so nothing downstream can differ by a rounding.
 * Otherwise a copy with firstAttack and attackInterval multiplied by attackMul and rounded.
 */
export function difficultyForPace(diff: Difficulty, pace: GamePace): DifficultySpec {
  const base = DIFFICULTIES[diff];
  const mul = (GAME_PACES[pace] ?? GAME_PACES.quick).attackMul;
  if (mul === 1) return base;
  return { ...base, firstAttack: Math.round(base.firstAttack * mul), attackInterval: Math.round(base.attackInterval * mul) };
}

/** "Research" line on a card: 'Full price and time' for 1, otherwise e.g. '50% price, 60% time'. */
export function researchPaceText(pace: GamePace): string {
  const spec = GAME_PACES[pace];
  if ([...spec.researchCost, ...spec.researchTicks].every(m => m === 1)) return 'Full price and time';
  const pct = (m: number) => `${Math.round(m * 100)}%`;
  return `${pct(spec.researchCost[1])} price, ${pct(spec.researchTicks[1])} time`;
}

// ---- Round 5 (fireline-round5-design.md) --------------------------------------------------------
//
// Each workstream appends its constants inside its own block below and nowhere else in this
// section. Its specs go at the end of UNITS and BUILDINGS, its kinds in the unions and its items in
// the menus, each between its own round5 markers above.

// round5:C begin. Engineering vehicles: the Repair Truck, the Forward Base truck and the Field Yard.
//
// Advanced tech, skirmish only (none of the three is in STANDARD_TECH). The simulation is in
// engineering.ts, the computer's side of it in aiEngineering.ts.

/** Repair Truck: mends the most damaged of its side's vehicles within this many tiles, centre to centre. */
export const REPAIR_TRUCK_RANGE = 2;
/** Hit points each mend gives back. */
export const REPAIR_TRUCK_HP = 8;
/** Ticks between mends: 16 health a second (the Repair Bay gives 12, and is paid for). */
export const REPAIR_TRUCK_TICKS = 5;
/** How far an idle Repair Truck looks for a damaged vehicle to drive to. */
export const REPAIR_TRUCK_SEEK = 8;
/** Field Yards a side may have, counting Forward Base Trucks standing and queued. */
export const MAX_FIELD_YARDS = 3;
// round5:C end.

// round5:D begin. Neutral sites and tier three.
/** A neutral site's kind (Site in types.ts): Oil Derrick, Field Hospital, Comms Relay. D adds SITES, their numbers. */
/** Grand War adds the independent town ('town', grand.ts), which is placed by its own rule and is never in SITE_KINDS. */
/** The Island map adds the Arsenal ('arsenal', fireline-maps-island-expanse.md), likewise placed by its own rule. */
export type SiteKind = 'derrick' | 'hospital' | 'relay' | 'town' | 'arsenal';
/** The neutral sites placed by count per side (SITES_PER_SIDE). */
export type PlacedSiteKind = Exclude<SiteKind, 'town' | 'arsenal'>;
export const SITE_KINDS: PlacedSiteKind[] = ['derrick', 'hospital', 'relay'];

/** A neutral site's look and footprint. Every site is 2 by 2 and blocks the ground under it. */
export interface SiteSpec {
  name: string;
  w: number;
  h: number;
  blurb: string;
}
export const SITES: Record<SiteKind, SiteSpec> = {
  derrick: { name: 'Oil Derrick', w: 2, h: 2, blurb: 'Pays its holder 25 credits every five seconds: 300 a minute.' },
  hospital: { name: 'Field Hospital', w: 2, h: 2, blurb: "Heals its holder's infantry within three tiles." },
  relay: { name: 'Comms Relay', w: 2, h: 2, blurb: 'Shows its holder and allies everything within ten tiles.' },
  town: { name: 'Independent Town', w: 3, h: 3, blurb: 'A militia holds it until its strength is broken; then infantry take it. Pays, houses workers and claims ground for its holder, and counts as a city.' },
  arsenal: {
    name: 'Arsenal',
    w: 4,
    h: 4,
    blurb: 'The island\'s great works. Infantry take it in 30 seconds. Pays its holder 600 a minute, launches a Destroyer every 90 seconds, and wins the battle for a side that holds it eight minutes without a break.',
  },
};
// fireline-maps-island-expanse.md: the Arsenal, on the Island map only.
/** Ticks of infantry beside the Arsenal, alone, to take it: 30 seconds. */
export const ARSENAL_CAPTURE_TICKS = 300;
/** What the Arsenal pays its holder every DERRICK_TICKS: 600 a minute. */
export const ARSENAL_INCOME = 50;
/** The Arsenal launches a Destroyer for its holder this often: 90 seconds. */
export const ARSENAL_SHIP_TICKS = 900;
/** Its holder's own Destroyers from the Arsenal at once; it launches no more while this many sail. */
export const ARSENAL_SHIP_CAP = 4;
/** Holding the Arsenal this long without a break wins the battle: 8 minutes. */
export const ARSENAL_HOLD_TICKS = 4800;
/** The Expanse map: every aircraft flies this much faster (research.ts airSpeedOf); exactly 1 elsewhere. */
export const EXPANSE_AIR_SPEED = 1.6;
/** `setup.swiftAir`: every aircraft but the Sonic Jet flies this much faster. The Expanse keeps its own, larger figure. */
export const SWIFT_AIR = 1.5;
/**
 * With swift aircraft, a bomb falls for this many ticks and the bombs of a run come this many apart, in place
 * of FLIGHT_TICKS.bomb (6) and BOMB_GAP (4): so a bomb lands as far ahead as it always did, and a run stays
 * about as tight (1 tile between a Bomber's bombs, 0.9 before). Without them a run half missed its target.
 */
export const SWIFT_BOMB_FLIGHT = 4;
export const SWIFT_BOMB_GAP = 3;
/** Ticks of one team's infantry beside a site, alone, to take it: 10 seconds. */
export const SITE_CAPTURE_TICKS = 100;
/** How close infantry must stand to capture: tiles from the footprint's edge. */
export const SITE_CAPTURE_RANGE = 1.5;
/** An Oil Derrick pays its holder this much every DERRICK_TICKS: 300 a minute (a Hauler's load is 600). */
export const DERRICK_INCOME = 25;
export const DERRICK_TICKS = 50;
/** A Field Hospital heals each of its holder's infantry within this many tiles of its footprint. */
export const HOSPITAL_RANGE = 3;
export const HOSPITAL_HEAL = 5;
export const HOSPITAL_TICKS = 10;
/** Tiles a Comms Relay reveals round its centre, to its holder and the holder's allies. */
export const RELAY_RADIUS = 10;
/** Sites of each kind in every side's share of the map, by map size. */
export const SITES_PER_SIDE: Record<MapSize, Record<PlacedSiteKind, number>> = {
  standard: { derrick: 1, hospital: 0, relay: 0 },
  large: { derrick: 2, hospital: 1, relay: 1 },
  huge: { derrick: 3, hospital: 1, relay: 2 },
  vast: { derrick: 5, hospital: 2, relay: 3 },
  continental: { derrick: 8, hospital: 3, relay: 4 },
};
/** Placement: a site's centre is at least this far from every start's yard centre, and from every other site's. */
export const SITE_YARD_GAP = 10;
export const SITE_GAP = 6;

/** An enemy unit or structure within this many tiles sees a Stealth Tank (and can then target it). */
export const STEALTH_DETECT_RANGE = 2.5;
/** A Stealth Tank is seen by everyone for this many ticks after it fires. */
export const STEALTH_REVEAL_TICKS = 30;
/** The computer turns to tier three no sooner than this: 25 minutes. */
export const TIER3_AI_TICKS = 15000;
// High tiers (2026-11-28; hightiers.ts, aiTiers.ts). Every kind the setup's highTiers field governs.
export const HIGH_TIER_KINDS: readonly (BuildingKind | UnitKind)[] = ['outrider', 'mechinf', 'scoutdrone', 'battlecommand', 'rotarygun', 'strikedrone', 'pathfinder', 'reactor', 'atomictank', 'stratos', 'vanguard', 'seacommando', 'shadowbomber'];
/** Mechanised Infantry: ticks standing still before the squad is out, and what the squad gives. */
export const DISMOUNT_TICKS = 20;
export const DISMOUNT_DAMAGE = 1.5;
export const DISMOUNT_RANGE = 1;
export const DISMOUNT_TAKEN = 0.75;
/** Rotary Cannon: shots in a run that count, the reload each takes off, and ticks per shot of spin lost when not firing. */
export const SPIN_MAX = 10;
export const SPIN_STEP = 0.06;
export const SPIN_DECAY_TICKS = 5;
/** Atomic Tank's reactor breach, and the Reactor Complex's meltdown: damage at the centre and radius. */
export const BREACH_DAMAGE = 320;
export const BREACH_RADIUS = 2.5;
export const MELTDOWN_DAMAGE = 600;
export const MELTDOWN_RADIUS = 3.5;
/** Stratos: the radius it marks and what its side's weapons do to what is marked. */
export const DESIGNATE_RADIUS = 7;
export const DESIGNATE_DAMAGE = 1.2;
/** Stratos aloft or queued at once, per side. */
export const STRATOS_MAX = 1;
/** Battlefield Command: the rank every unit made while it stands starts at. */
export const FIELD_PROMOTION_VET = 1;
/**
 * The computer, with high tiers on: ticks from the start before it reaches for tier three (its
 * own Prototype Works, ahead of TIER3_AI_TICKS, which battles without high tiers keep), tier four
 * and tier five. Most battles are decided by minute 25, so a later start meant the commander never
 * fielded what the player could.
 */
export const TIER3_HIGH_AI_TICKS = 9000;
export const TIER4_AI_TICKS = 12600;
export const TIER5_AI_TICKS = 16200;
// round5:D end.

// ---- Round 6 (fireline-round6-design.md) --------------------------------------------------------
// The groundwork: armies, per-side specs, generals' ids and formation shapes, declared here and read
// through specs.ts. Each workstream adds its numbers between its own round6 markers below.

/**
 * The two armies. Every side plays 'meridian' unless its setup says otherwise: Meridian Corps is
 * today's army exactly, so every mission, old save and older setup plays as it always did.
 */
export type Faction = 'meridian' | 'ashen';
export const FACTIONS: Faction[] = ['meridian', 'ashen'];
export const FACTION_NAMES: Record<Faction, string> = { meridian: 'Meridian Corps', ashen: 'Ashen Combine' };

/**
 * The spec fields an army may change. A kind's identity (its queue, whether it is a hero, a medic,
 * a mender, a truck that deploys, stealthy, how it fights in the air, a detector, how many it
 * carries; a structure's footprint, and whether it is a wall or packs up) is the same for every army, so code that asks only those
 * questions may keep reading UNITS and BUILDINGS directly. A different role is a different kind.
 */
export type UnitOverlay = Partial<Omit<UnitSpec, 'category' | 'hero' | 'medic' | 'mender' | 'deploysTo' | 'stealth' | 'airRole' | 'detector' | 'carries'>>;
export type BuildingOverlay = Partial<Omit<BuildingSpec, 'w' | 'h' | 'wall' | 'undeploysTo'>>;
export interface FactionOverlay {
  units?: Partial<Record<UnitKind, UnitOverlay>>;
  buildings?: Partial<Record<BuildingKind, BuildingOverlay>>;
}
/**
 * An army's build lists against MENUS: kinds added to a list (its signature items, appended in
 * order) and kinds it never builds. A kind any army adds belongs to the armies that add it alone.
 */
export interface FactionMenu {
  add?: Partial<Record<Category, readonly (BuildingKind | UnitKind)[]>>;
  remove?: readonly (BuildingKind | UnitKind)[];
}

// round6:A begin. Two armies (fireline-round6-design.md, workstream A): FACTION_OVERLAY and
// FACTION_MENUS filled in, the doctrine lines, and its constants. Meridian's overlay stays empty.
//
// The doctrines, on paper first (fireline-round6-design.md, section 3):
//  - Meridian Corps: heavier and slower. Armour and range; strong static defence, the Bastion and
//    the Fortress as its identity. Its signature unit is the Sapper (satchel charges, close in). Air:
//    the Gunship and the Bomber. It is today's army exactly: its overlay is empty, and its lists
//    are MENUS with the Sapper appended to Infantry.
//  - Ashen Combine: lighter, faster, cheaper. About 13% less health and 6% more speed across the
//    army, infantry and light vehicles 5% cheaper, its heavy guns half a tile shorter, its turrets
//    and Fortress cheaper and frailer. Its signature unit is the Raider Bike (fast, fragile,
//    rockets). Air: the Kestrel (a lighter, faster gunship with more rockets and a quicker rearm)
//    and the Firebrand (a bomber whose incendiaries burn on after they land, BOMB_PATCH below).
//    Tuned on the ladder (npm run ladder:fire -- --factions): the plan's first numbers (10% less
//    health, 12% faster, 10% cheaper) won 62% for Ashen over 150 seeds from each seat; these 53%.

/** One line on each army, for the setup screen and How to play. */
export const FACTION_DOCTRINES: Record<Faction, string> = {
  meridian: 'Heavier and slower: armour, range and strong defences. Signature: the Sapper. Air: Gunship and Bomber.',
  ashen: 'Lighter, faster and cheaper, with shorter heavy guns. Signature: the Raider Bike. Air: Kestrel and Firebrand in place of the Gunship and Bomber.',
};

/** Ashen's numbers against the catalogue's (Meridian's), kind by kind. */
const ASHEN_UNITS: Partial<Record<UnitKind, UnitOverlay>> = {
  rifleman: { cost: 95, hp: 52, speed: 0.069 },
  rocketeer: { cost: 285, hp: 44, speed: 0.058 },
  grenadier: { cost: 235, hp: 57, speed: 0.064 },
  medic: { cost: 285, hp: 61, speed: 0.069 },
  skyhunter: { cost: 330, hp: 48, speed: 0.064 },
  // Infantry Command (round 10): the School's five, by the same measure as the basic kinds.
  marksman: { cost: 425, hp: 44, speed: 0.064 },
  mgteam: { cost: 380, hp: 87, speed: 0.053 },
  mortarteam: { cost: 475, hp: 70, speed: 0.053 },
  atteam: { cost: 520, hp: 96, speed: 0.048 },
  shocktrooper: { cost: 665, hp: 139, speed: 0.069 },
  // Armour Command (round 11, fireline-round11-vehicles.md section 2.5): by the same measure as Ashen's other vehicles.
  tankdestroyer: { hp: 365, speed: 0.09, weapon: { ...UNITS.tankdestroyer.weapon!, range: 5.5 } },
  apc: { cost: 710, hp: 390, speed: 0.138 },
  mortar: { cost: 760, hp: 226 },
  pioneer: { hp: 520 },
  buggy: { cost: 475, hp: 157, speed: 0.18 },
  flaktrack: { cost: 665, hp: 226, speed: 0.106 },
  tank: { hp: 360, speed: 0.106, weapon: { ...UNITS.tank.weapon!, range: 4.25 } },
  artillery: { cost: 900, hp: 131, speed: 0.074, weapon: { ...UNITS.artillery.weapon!, range: 8.5 } },
  missilecarrier: { hp: 209, speed: 0.085, weapon: { ...UNITS.missilecarrier.weapon!, range: 7.5 } },
  flametank: { hp: 410, speed: 0.096 },
  bastion: { hp: 770, speed: 0.064, weapon: { ...UNITS.bastion.weapon!, range: 5 } },
  railtank: { hp: 566, speed: 0.09, weapon: { ...UNITS.railtank.weapon!, range: 6 } },
  stealthtank: { cost: 1260, hp: 331, speed: 0.117 },
};
const ASHEN_BUILDINGS: Partial<Record<BuildingKind, BuildingOverlay>> = {
  turret: { cost: 540, hp: 405 },
  rocketturret: { cost: 810, hp: 450 },
  fortress: { cost: 2200, hp: 1980, weapon: { ...BUILDINGS.fortress.weapon!, range: 6.5 } },
};

/** Each army's changes to UNITS and BUILDINGS, merged by unitSpec and buildingSpec (specs.ts). */
export const FACTION_OVERLAY: Record<Faction, FactionOverlay> = {
  meridian: {},
  ashen: { units: ASHEN_UNITS, buildings: ASHEN_BUILDINGS },
};
/** Each army's changes to MENUS, read by menuOf and factionAllows (specs.ts). */
export const FACTION_MENUS: Record<Faction, FactionMenu> = {
  meridian: {
    add: { infantry: ['sapper'] },
  },
  ashen: {
    add: { vehicle: ['raider'], air: ['kestrel', 'firebrand'] },
    remove: ['gunship', 'bomber'],
  },
};
// Meridian's one addition is its signature Sapper, after Infantry's own items (the round's recruits,
// the General and the heroes, close every list: menuOf), so every kind of today keeps its place and
// hotkey and Meridian's specs, prices and lists are otherwise MENUS.

/**
 * The Firebrand's incendiary patch: a bomb of a 'bomb' role aircraft whose weapon is listed here
 * keeps burning where it lands, `pulses` more times, `gap` ticks apart, each at `share` of the
 * bomb's damage over its splash. Keyed by weapon kind, so air.ts names no aircraft.
 */
export const BOMB_PATCH: Partial<Record<WeaponKind, { pulses: number; gap: number; share: number }>> = {
  flame: { pulses: 3, gap: 10, share: 0.3 },
};
// round6:A end.

// round6:B begin. Heroes in free play (fireline-round6-design.md, workstream B): recruit costs,
// limits and the revive cooldown.
//
// A skirmish set up with heroes on (and advanced tech) may recruit the campaign's four heroes once a
// Command Academy stands: the Spy, Commando and Engineer at the Barracks, the Ace at the War Factory,
// through the ordinary queues. The heroes' entries in UNITS keep their campaign numbers (a mission
// never prices or trains a hero), so the skirmish price and training time are these, read by costFor
// and buildTicksFor. One of each per side, standing or queued; a fallen hero may be recruited again
// after HERO_REVIVE_TICKS at HERO_REVIVE_SHARE of the price, and comes back wounded (half health)
// with the experience it had, as a campaign hero does in the next mission.
/** What each hero costs to recruit in a skirmish. */
export const HERO_RECRUIT_COST: Record<HeroKind, number> = { engineer: 1000, spy: 1200, commando: 1800, ace: 2500 };
/** Ticks of training each hero takes in a skirmish (at full power). */
export const HERO_RECRUIT_TICKS: Record<HeroKind, number> = { engineer: 200, spy: 220, commando: 300, ace: 360 };
/** Ticks after a hero falls before it may be recruited again: 90 seconds. */
export const HERO_REVIVE_TICKS = 900;
/** A fallen hero's price to recruit again, as a share of HERO_RECRUIT_COST. */
export const HERO_REVIVE_SHARE = 0.5;
/** The structure that opens hero recruitment. */
export const HERO_ACADEMY = 'academy' as const satisfies BuildingKind;

/** A hero's skirmish price: full, or HERO_REVIVE_SHARE of it for one that has fallen in this battle. */
export function heroRecruitCost(kind: HeroKind, fallen: boolean): number {
  return fallen ? Math.round(HERO_RECRUIT_COST[kind] * HERO_REVIVE_SHARE) : HERO_RECRUIT_COST[kind];
}
// round6:B end.

/** The four doctrine Generals, two to an army. Their perks and powers are workstream C's GENERALS. */
export type GeneralId = 'hale' | 'voss' | 'kade' | 'ilse' | /* heroes:D6 */ 'marlow' | 'reyes';
/** Every doctrine General, three to an army. heroes:D6 appended Marlow and Reyes. */
export const GENERAL_IDS: GeneralId[] = ['hale', 'voss', 'kade', 'ilse', 'marlow', 'reyes'];
/**
 * heroes:D6. The four Generals before D6: the seeded draw for a computer seat left on Any picks among
 * these unless setup.generalCommand is on, so a battle made before D6 draws the same General.
 */
export const ORIGINAL_GENERAL_IDS: GeneralId[] = ['hale', 'voss', 'kade', 'ilse'];
/** Which army each General serves: a seat may pick only its own army's. */
export const GENERAL_FACTION: Record<GeneralId, Faction> = { hale: 'meridian', voss: 'meridian', kade: 'ashen', ilse: 'ashen', marlow: 'meridian', reyes: 'ashen' };

// round6:C begin. Generals (fireline-round6-design.md, workstream C): GENERALS (names, perks, power
// tweaks), the aura's numbers and the replacement cooldown.

/**
 * A doctrine General: a bundle of perks for one side, chosen at setup (setup.generalPicks). The
 * three multipliers become that side's Perks (generals.ts, read through perksFor); `costs` and
 * `rearmMul` are read by generals.ts where a price is set and where aircraft rearm. A multiplier
 * below 1 on a price or a time is a saving; above 1 on a rate is a gain.
 */
export interface GeneralSpec {
  name: string;
  /** The doctrine in a word or two. */
  doctrine: string;
  faction: Faction;
  blurb: string;
  /** The refinery's take (Perks.harvestMul). */
  harvestMul: number;
  /** Production speed in every queue (Perks.buildSpeedMul). */
  buildSpeedMul: number;
  /** The support-power tweak: every power's cooldown (Perks.powerCooldownMul). */
  powerCooldownMul: number;
  /** Price multipliers on some kinds alone. */
  costs: Partial<Record<BuildingKind | UnitKind, number>>;
  /** Price multiplier on every aircraft (any kind with an airRole, whatever its army). */
  airCostMul: number;
  /** Time each load takes to rearm at a Helipad. 1: unchanged. */
  rearmMul: number;
}

export const GENERALS: Record<GeneralId, GeneralSpec> = {
  hale: {
    name: 'General Hale',
    doctrine: 'Fortress',
    faction: 'meridian',
    blurb: 'Defences (Gun and Rocket Turrets, Flak Cannons, the Fortress and walls) 20% cheaper; support powers recharge 10% sooner.',
    harvestMul: 1,
    buildSpeedMul: 1,
    powerCooldownMul: 0.9,
    costs: { turret: 0.8, rocketturret: 0.8, flakcannon: 0.8, fortress: 0.8, wall: 0.8 },
    airCostMul: 1,
    rearmMul: 1,
  },
  voss: {
    name: 'General Voss',
    doctrine: 'Armour',
    faction: 'meridian',
    blurb: 'Tanks, Flame Tanks, Rail Tanks and Bastions 15% cheaper; support powers recharge 5% sooner; but harvesting is 10% slower.',
    harvestMul: 0.9,
    buildSpeedMul: 1,
    powerCooldownMul: 0.95,
    costs: { tank: 0.85, flametank: 0.85, railtank: 0.85, bastion: 0.85 },
    airCostMul: 1,
    rearmMul: 1,
  },
  kade: {
    name: 'General Kade',
    doctrine: 'Blitz',
    faction: 'ashen',
    blurb: 'Every queue works 10% faster; support powers recharge 15% sooner.',
    harvestMul: 1,
    buildSpeedMul: 1.1,
    powerCooldownMul: 0.85,
    costs: {},
    airCostMul: 1,
    rearmMul: 1,
  },
  ilse: {
    name: 'General Ilse',
    doctrine: 'Air',
    faction: 'ashen',
    blurb: 'Helipads 25% cheaper and aircraft 10% cheaper; aircraft rearm 20% faster; support powers recharge 5% sooner.',
    harvestMul: 1,
    buildSpeedMul: 1,
    powerCooldownMul: 0.95,
    costs: { helipad: 0.75 },
    airCostMul: 0.9,
    rearmMul: 0.8,
  },
  // heroes:D6. Two more Generals (fireline-heroes-design.md §5 D6).
  marlow: {
    name: 'General Marlow',
    doctrine: 'Logistics',
    faction: 'meridian',
    blurb: 'Haulers and Supply Trucks 25% cheaper; harvesting 5% faster.',
    harvestMul: 1.05,
    buildSpeedMul: 1,
    powerCooldownMul: 1,
    costs: { hauler: 0.75, supplytruck: 0.75 },
    airCostMul: 1,
    rearmMul: 1,
  },
  reyes: {
    name: 'General Reyes',
    doctrine: 'Partisan',
    faction: 'ashen',
    blurb: 'Fighting infantry (not Medics, heroes or the General) 15% cheaper; support powers recharge 10% sooner.',
    harvestMul: 1,
    buildSpeedMul: 1,
    powerCooldownMul: 0.9,
    costs: { rifleman: 0.85, rocketeer: 0.85, grenadier: 0.85, skyhunter: 0.85, sapper: 0.85, marksman: 0.85, mgteam: 0.85, mortarteam: 0.85, atteam: 0.85, shocktrooper: 0.85 },
    airCostMul: 1,
    rearmMul: 1,
  },
};

/** The field General's command aura: its reach in tiles, and how often it is worked out (ticks). */
export const GENERAL_AURA_RANGE = 6;
export const GENERAL_AURA_TICKS = 10;
/** Inside an aura: damage times this, and the time between shots times GENERAL_AURA_RELOAD. Never stacks. */
export const GENERAL_AURA_DAMAGE = 1.1;
export const GENERAL_AURA_RELOAD = 0.9;
/** After a General falls, a replacement may be queued this many ticks later (two minutes). */
export const GENERAL_REPLACE_TICKS = 1200;
/** The computer pulls its General back home below this share of its health, and sends it out again at GENERAL_RETURN_AT. */
export const GENERAL_RETREAT_BELOW = 0.4;
export const GENERAL_RETURN_AT = 0.75;
// round6:C end.

// heroes:F1 begin. The field General's orders (fireline-heroes-design.md §4 F1, generalOrders.ts),
// behind setup.generals like the rest of the field General.
/** A field order: Hold the line, Charge or Rally. */
export type GeneralOrderKind = 'hold' | 'charge' | 'rally';
export const GENERAL_ORDER_KINDS: GeneralOrderKind[] = ['hold', 'charge', 'rally'];
export const GENERAL_ORDER_NAMES: Record<GeneralOrderKind, string> = { hold: 'Hold the line', charge: 'Charge', rally: 'Rally' };
/** A field order reaches the General's own ground units within this many tiles of him. */
export const GENERAL_ORDER_RANGE = 8;
/** One cooldown shared by the three orders: ticks after one before the next (90 seconds). */
export const GENERAL_ORDER_CD = 900;
/** Hold the line: 20 seconds of damage taken times HOLD_TAKEN, no suppression, and HOLD_SPEED of the speed. */
export const HOLD_TICKS = 200;
export const HOLD_TAKEN = 0.75;
export const HOLD_SPEED = 0.5;
/** Charge: 15 seconds of CHARGE_SPEED times the speed, and CHARGE_DAMAGE times the damage dealt and CHARGE_TAKEN times the damage taken. */
export const CHARGE_TICKS = 150;
export const CHARGE_SPEED = 1.3;
export const CHARGE_DAMAGE = 1.15;
export const CHARGE_TAKEN = 1.15;
/** Rally, at once: suppression cleared, and infantry healed by this share of their full health. */
export const RALLY_HEAL = 0.15;
/** How long the order's ring shows round the General on the battle screen (three seconds). */
export const GENERAL_ORDER_RING_TICKS = 30;
// heroes:F1 end.

// heroes:F2 begin. The field General's rank and choices (fireline-heroes-design.md §4 F2, generalRank.ts).
/** A talent the General picks at a rank: one of two at each. */
export type GeneralTalent = 'wide' | 'iron' | 'staff' | 'dig' | 'inspiring' | 'old';
/** Merit (the price of enemy units killed by his units inside his aura) for ranks one, two and three. */
export const GENERAL_RANK_MERIT = [1500, 4500, 10000];
/** The two talents offered at each rank, rank one first. */
export const GENERAL_TALENT_CHOICES: [GeneralTalent, GeneralTalent][] = [
  ['wide', 'iron'],
  ['staff', 'dig'],
  ['inspiring', 'old'],
];
export const GENERAL_TALENT_NAMES: Record<GeneralTalent, string> = {
  wide: 'Wide command',
  iron: 'Iron will',
  staff: 'Staff officers',
  dig: 'Dig in',
  inspiring: 'Inspiring',
  old: 'Old soldier',
};
/** Wide command: his aura reaches this many tiles (GENERAL_AURA_RANGE without it). */
export const GENERAL_WIDE_RANGE = 9;
/** Iron will: the General himself takes this share of every hit. */
export const GENERAL_IRON_TAKEN = 0.7;
/** Staff officers: ticks between his field orders (GENERAL_ORDER_CD without it; 54 seconds). */
export const GENERAL_STAFF_CD = 540;
/** Dig in: his units inside his aura and not on the move take this share of every hit. */
export const GENERAL_DIG_TAKEN = 0.85;
/** Inspiring: inside his aura, damage times this and the time between shots times GENERAL_INSPIRING_RELOAD (in place of the plain aura's). */
export const GENERAL_INSPIRING_DAMAGE = 1.2;
export const GENERAL_INSPIRING_RELOAD = 0.8;
/** Old soldier: he mends this share of his full health every GENERAL_OLD_HEAL_TICKS, and his units' kills inside his aura count twice toward their veterancy. */
export const GENERAL_OLD_HEAL = 0.02;
export const GENERAL_OLD_HEAL_TICKS = 20;
// heroes:F2 end.

// heroes:F3 begin. Morale (fireline-heroes-design.md §4 F3, generalRank.ts).
/** Steady: inside his aura, suppression wears off this many times as fast. */
export const GENERAL_STEADY_DECAY = 2;
/** When he falls, his ground units within this many tiles of him waver... */
export const GENERAL_WAVER_RANGE = 8;
/** ...for this many ticks (30 seconds)... */
export const GENERAL_WAVER_TICKS = 300;
/** ...with the time between their shots times this, and, with Infantry Command, their infantry pinned down. */
export const GENERAL_WAVER_RELOAD = 1.25;
// heroes:F3 end.

// heroes:F4 begin. The bodyguard (fireline-heroes-design.md §4 F4, bodyguard.ts), behind setup.generals.
/** Members of the General's own squad within this many tiles of him are his guards... */
export const GENERAL_GUARD_RANGE = 1.5;
/** ...and between them take this share of every hit on him, split evenly. */
export const GENERAL_GUARD_SHARE = 0.5;
/** With at least this many guards round him, a Spy's assassination fails and blows the Spy's cover. */
export const GENERAL_GUARDS_FOIL = 2;
/** The computer keeps its General boxed for this long after it last saw an enemy Spy (three minutes)... */
export const GENERAL_AI_BOX_MEMORY = 1800;
/** ...forming the box at most this often (30 seconds)... */
export const GENERAL_AI_BOX_EVERY = 300;
/** ...from at most this many of its armed ground units within GENERAL_AI_BOX_REACH tiles of him. */
export const GENERAL_AI_BOX_GUARDS = 4;
export const GENERAL_AI_BOX_REACH = 10;
// heroes:F4 end.

// heroes:F5 begin. The command post and radio range (fireline-heroes-design.md §4 F5, commandPost.ts),
// behind setup.commandPost (which needs setup.generals).
/** The structures he may be posted in: his Command Yard or a Comms Uplink. */
export const GENERAL_POST_KINDS: readonly BuildingKind[] = ['hq', 'uplink'];
/** He is posted from no further than this many tiles from the structure's footprint. */
export const GENERAL_POST_REACH = 3;
/** Posted, his aura reaches this many tiles from the structure's middle... */
export const GENERAL_POST_AURA_RANGE = 14;
/** ...at a lighter strength: damage times this, and the time between shots times GENERAL_POST_AURA_RELOAD. */
export const GENERAL_POST_AURA_DAMAGE = 1.05;
export const GENERAL_POST_AURA_RELOAD = 0.95;
/** Posted, his field orders also reach every ground unit of his within this many tiles of one of his powered Uplinks. */
export const GENERAL_RADIO_RANGE = 20;
/** A Spy in his Command Yard or an Uplink cuts the post's line for this long (45 seconds): no aura, no orders. */
export const GENERAL_LINE_CUT_TICKS = 450;
/** The post destroyed or taken, he is thrown out at no more than this share of his health. */
export const GENERAL_POST_THROWN_HP = 0.5;
// heroes:F5 end.

// heroes:G0.5 begin. Prisoners (fireline-heroes-design.md G0.5 and F6, prisoners.ts).
/** F6: a field General falling within this many tiles of enemy infantry is taken prisoner instead... */
export const PRISON_TAKE_RANGE = 3;
/** ...provided no unit of his own team (on the ground) stands within this many tiles of him. */
export const PRISON_ALONE_RANGE = 4;
/** A prisoner freed walks out at this share of his full health. */
export const PRISON_FREED_HP = 0.5;
/** The computer's raid on a prison holding its General: at most this many units, never fewer than PRISON_RAID_MIN. */
export const PRISON_RAID_SIZE = 6;
export const PRISON_RAID_MIN = 3;
/** The computer tries a raid again this often while its General is held (three minutes). */
export const PRISON_RAID_EVERY = 1800;
/** The computer waits this long after its General is taken before it trains a replacement and gives him up (six minutes). */
export const PRISON_AI_WAIT = 3600;
// heroes:G0.5 end.

// heroes:ransom begin. The Grand War ransom for a prisoner (fireline-heroes-design.md §1.7, ransom.ts).
/** A General's ransom in credits, the fair price either side may offer or ask. */
export const RANSOM = 2000;
/** A hero's fair price: RANSOM times this, plus RANSOM_HERO_LEVEL for each level above the first (1000 at level 1, 3000 at level 5). */
export const RANSOM_HERO_BASE = 0.5;
export const RANSOM_HERO_LEVEL = 0.25;
/** Prices are whole multiples of this. */
export const RANSOM_ROUND = 50;
/** A ceasefire given as a ransom runs this long (five minutes), in place of a ceasefire's usual TREATY_MINUTES. */
export const RANSOM_CEASEFIRE_TICKS = 3000;
/** An offer to the player stands this long (two minutes), then lapses. */
export const RANSOM_OFFER_TICKS = 1200;
/** The computer's price moves this share for each point its trust stands from 50: low trust asks more and pays less. */
export const RANSOM_TRUST_SHARE = 0.01;
/** A renowned (feared) holder asks this share more; a payer that fears its holder pays this share more. */
export const RANSOM_FEARED = 0.25;
/** A computer side will pay up to this times the fair price for its own General (its command back); a hero at the fair price. */
export const RANSOM_NEED_GENERAL = 1.5;
/** A computer side never pays a ransom that leaves it fewer credits than this. */
export const RANSOM_RESERVE = 500;
/** A ceasefire for a prisoner: the holder wants a ceasefire's score this much above TREATY_ACCEPT.c to give him up for it; the payer takes one this much below. */
export const RANSOM_CEASEFIRE_PULL = 10;
/** A refused offer is met with a counter only when the counter is at least this share of the fair price. */
export const RANSOM_COUNTER_FLOOR = 0.5;
/** The computer bargains over a prisoner first this long after he was taken (two minutes)... */
export const RANSOM_AI_WAIT = 1200;
/** ...and then on every this many diplomatic beats (three minutes), while no offer for him stands. */
export const RANSOM_AI_BEATS = 3;
// heroes:ransom end.

/** Round 6, workstream D: the shapes a group can move in. */
export type FormationShape = 'line' | 'column' | 'wedge' | 'box';
export const FORMATION_SHAPES: FormationShape[] = ['line', 'column', 'wedge', 'box'];

// round6:D begin. Formations and squads (fireline-round6-design.md, workstream D): names, slot
// spacing, the leader's refresh interval and its constants.
export const FORMATION_NAMES: Record<FormationShape, string> = { line: 'Line', column: 'Column', wedge: 'Wedge', box: 'Box' };
export const FORMATION_BLURBS: Record<FormationShape, string> = {
  line: 'Side by side, facing the way you send them: every gun can fire forward.',
  column: 'Two files, one behind the other: narrow, for roads, bridges and gaps.',
  wedge: 'An arrowhead with the armour at its tip: for driving into the enemy.',
  box: 'A tight block, guns all round and the Medics and Repair Trucks inside: for holding or regrouping.',
};
/** Tiles between neighbouring slots facing straight up, down or across. */
export const SLOT_SPACING = 1;
/**
 * Facing a diagonal, slot tables are turned with unnormalised diagonal steps (one tile across and
 * one down), which are 1.41 tiles long; this scale brings them back to about one tile (1.06).
 */
export const SLOT_SPACING_DIAGONAL = 0.75;
/** Ticks between the leader re-aiming its squad's members at their slots beside it. */
export const SQUAD_REFRESH_TICKS = 8;
/** On the march, members aim this many tiles ahead of their slot beside the leader, so they keep walking. */
export const SQUAD_LEAD = 2;
/** Once the leader is this close to its goal, members head for their own final slots. */
export const SQUAD_FINAL = 4;
/** A member further than this from its slot beside the leader may go at its own speed to catch up. */
export const SQUAD_SLACK = 1.5;
/** The largest group the line keeps in one rank; more go in further ranks behind. */
export const LINE_RANK_MAX = 10;
// round6:D end.

// round6:integration. The General leads a formation (fireline-round6-design.md section 7): a squad
// with a field General among its members is led by the General, and keeps tighter.
/** Ticks between a General's re-aiming of its squad (half SQUAD_REFRESH_TICKS). */
export const GENERAL_SQUAD_REFRESH_TICKS = 4;
/** In a General's squad, a member further than this from its slot may catch up at its own speed. */
export const GENERAL_SQUAD_SLACK = 1;
/** A General holds to half the squad's pace while any member is further than this from its slot (and not ahead of it). */
export const GENERAL_SQUAD_HOLD = 1.5;

// ---------------------------------------------------------------------------------------------
// Industry (2026-11-21, setup.industry; fireline-design.md). The logic is in industry.ts.

/** Share of a vehicle's, ship's or aircraft's price paid in alloys rather than credits. */
export const INDUSTRY_ALLOY_SHARE = 0.3;
/** Aircraft only: a further share of the price paid in fuel. */
export const INDUSTRY_AIR_FUEL_SHARE = 0.1;
/** Credits one alloy stands for in a price, and one fuel. */
export const ALLOY_VALUE = 10;
export const FUEL_VALUE = 10;
/** Paid in credits alone whatever the setup: the economy's own vehicles, so a side can never be stuck without alloys to rebuild it. */
export const INDUSTRY_EXEMPT: UnitKind[] = ['hauler', 'basetruck', 'supplytruck'];
/** A Fuel Well pumps one fuel every FUEL_WELL_TICKS (twice that short of power), drawing FUEL_WELL_ORE ore for it. */
export const FUEL_WELL_TICKS = 15;
export const FUEL_WELL_ORE = 3;
/** How far from its footprint a Fuel Well reaches for ore, and the ore it needs in reach to be placed. */
export const FUEL_WELL_REACH = 3;
export const FUEL_WELL_MIN_ORE = 1000;
/** A Foundry's cycle: every FOUNDRY_TICKS (twice that short of power) it turns credits and fuel into alloys. */
export const FOUNDRY_TICKS = 60;
export const FOUNDRY_CREDITS = 60;
export const FOUNDRY_FUEL = 4;
export const FOUNDRY_ALLOYS = 10;
/** A Foundry never smelts a side's last credits: it starts a cycle only with this many left over after it. */
export const FOUNDRY_RESERVE = 200;
/**
 * Storage: a base amount and more per Fuel Well (fuel) or Foundry (alloys). Wells and Foundries idle
 * while the store is full. It limits what is made, not what is held: a side that loses a Foundry keeps its alloys.
 */
export const FUEL_STORE_BASE = 100;
export const FUEL_STORE_PER_WELL = 50;
export const ALLOY_STORE_BASE = 100;
export const ALLOY_STORE_PER_FOUNDRY = 50;
/** What every side starts with, so a first scout can be bought before the chain stands. */
export const INDUSTRY_START_FUEL = 60;
export const INDUSTRY_START_ALLOYS = 60;
/** Fuel burned for each load an aircraft takes on at its Helipad. Short of it, the load takes twice as long and is free. */
export const AIR_LOAD_FUEL = 2;

// ---------------------------------------------------------------------------------------------
// Supply lines (2026-11-21, setup.supply with setup.industry; fireline-design.md). Logic in supply.ts.

/** Two hubs (Command Yard, Field Yard, Depot) link when their centres are this close, in tiles. */
export const SUPPLY_LINK_RANGE = 12;
/** A producer is supplied when its centre is this close to a linked hub's centre, in tiles. */
export const SUPPLY_SERVE_RANGE = 8;
/** Every SUPPLY_TICKS, a supplied producer sends home up to this much of what it holds on site. */
export const SUPPLY_TICKS = 10;
export const SUPPLY_FLOW_CREDITS = 50;
export const SUPPLY_FLOW_GOODS = 5;
/** Most a cut-off Refinery holds in credits (its haulers then wait), and a cut-off Fuel Well in fuel (it then stops). */
export const REFINERY_HOLD = 1500;
export const WELL_HOLD = 50;

// ---------------------------------------------------------------------------------------------
// Territory and workforce (2026-11-21, setup.territory; fireline-design.md). Logic in territory.ts.

/** How far each kind of structure claims ground, in tiles from its centre. Anything else claims none. */
export const CLAIM_RADIUS: Partial<Record<BuildingKind, number>> = { hq: 11, fieldyard: 9, watchtower: 8, depot: 5 };
/** Workers each kind houses. */
export const HOUSING: Partial<Record<BuildingKind, number>> = { hq: 12, fieldyard: 6, quarters: 8 };
/** Workers each kind needs to work, and the order crews are assigned in (economy first). */
export const CREW: Partial<Record<BuildingKind, number>> = { refinery: 3, fuelwell: 2, foundry: 3, barracks: 2, factory: 4, helipad: 2, shipyard: 3, farm: 2, munitions: 3, trainingcentre: 2, /* Infantry Command (round 10) */ infantryschool: 2, /* Armour Command (round 11) */ armourworks: 3, /* Naval Command (round 12) */ drydock: 3, /* Production chains */ plantation: 2, synthrubber: 2, kitchen: 2, assembly: 3 };
export const CREW_ORDER: BuildingKind[] = ['refinery', 'farm', 'fuelwell', 'trainingcentre', 'foundry', 'factory', 'barracks', 'munitions', 'helipad', 'shipyard', /* Infantry Command (round 10) */ 'infantryschool', /* Armour Command (round 11) */ 'armourworks', /* Naval Command (round 12) */ 'drydock', /* Production chains: last, so no older battle's crews move */ 'plantation', 'kitchen', 'synthrubber', 'assembly'];

// round7:structures begin. Structure upgrades and strategic structures (fireline-round7-structures.md).
// ---- Structure upgrades (setup.structureUpgrades) ------------------------------------------------

/**
 * One level above the first. Every multiple and bonus is the total at this level against the
 * structure's level-1 spec (its army's), never stacked on the level below. The price is the work's
 * alone: a structure's worth (selling, repairs) is its own cost plus every level paid for.
 */
export interface LevelSpec {
  /** The level's name, e.g. 'Mk II'. */
  name: string;
  /** Credits for the work. With industry on, UPGRADE_ALLOY_SHARE of it is paid in alloys. */
  cost: number;
  /** Ticks of work: half speed while the side is short of power, as production is. */
  ticks: number;
  /** Full health, as a multiple of the level-1 spec's. */
  hpMul?: number;
  /** Weapon range added, in tiles. */
  range?: number;
  /** Weapon damage, as a multiple. */
  damageMul?: number;
  /** Weapon reload, as a multiple (below 1 fires faster). */
  reloadMul?: number;
  /** Power added: more made by a Generator, or (negative) more drawn. */
  power?: number;
  /** Sight added, in tiles. */
  sight?: number;
  /** Production speed of the queue this structure works, as a multiple. */
  rate?: number;
  /** Refinery: unloading speed and the credits each load is worth, as multiples. */
  unload?: number;
  income?: number;
  /** What the level gives, in a few words, for the button and the card. */
  blurb: string;
}

/**
 * The levels each kind can rise through, level 2 first. A kind not listed has none. Each one was
 * priced against building another copy (the table and the reasoning: fireline-round7-structures.md).
 */
export const STRUCTURE_LEVELS: Partial<Record<BuildingKind, LevelSpec[]>> = {
  turret: [
    { name: 'Mk II', cost: 350, ticks: 90, hpMul: 1.4, range: 0.75, blurb: '+0.75 range, +40% health' },
    { name: 'Mk III', cost: 450, ticks: 120, hpMul: 1.8, range: 0.75, damageMul: 1.35, power: -10, blurb: '+35% damage, +80% health, draws 10 more power' },
  ],
  rocketturret: [{ name: 'Mk II', cost: 550, ticks: 110, hpMul: 1.4, reloadMul: 0.75, blurb: 'fires a third faster, +40% health' }],
  flakcannon: [{ name: 'Mk II', cost: 400, ticks: 90, hpMul: 1.35, range: 1.5, blurb: '+1.5 range, +35% health' }],
  power: [{ name: 'Advanced', cost: 300, ticks: 120, hpMul: 1.3, power: 70, blurb: '+70 power on the same ground' }],
  refinery: [{ name: 'Expanded', cost: 700, ticks: 150, hpMul: 1.25, unload: 1.5, income: 1.1, blurb: 'unloads half as fast again, +10% from every load' }],
  barracks: [
    { name: 'Level 2', cost: 250, ticks: 80, hpMul: 1.25, rate: 1.3, blurb: 'trains 30% faster' },
    { name: 'Level 3', cost: 350, ticks: 100, hpMul: 1.5, rate: 1.6, blurb: 'trains 60% faster' },
  ],
  factory: [
    { name: 'Level 2', cost: 800, ticks: 150, hpMul: 1.2, rate: 1.3, blurb: 'builds 30% faster' },
    { name: 'Level 3', cost: 1000, ticks: 180, hpMul: 1.4, rate: 1.6, blurb: 'builds 60% faster' },
  ],
  uplink: [{ name: 'Level 2', cost: 450, ticks: 100, hpMul: 1.25, sight: 6, blurb: '+6 sight' }],
  watchtower: [{ name: 'Level 2', cost: 250, ticks: 60, hpMul: 1.4, sight: 4, damageMul: 1.5, blurb: '+4 sight, +50% damage' }],
  hq: [
    { name: 'Level 2', cost: 1000, ticks: 240, hpMul: 1.35, rate: 1.25, blurb: 'builds structures 25% faster, +35% health' },
    { name: 'Level 3', cost: 1400, ticks: 300, hpMul: 1.7, rate: 1.5, blurb: 'builds structures 50% faster, +70% health' },
  ],
};
/** The highest level a kind reaches: 1 for a kind without upgrades. */
export const maxLevelOf = (kind: BuildingKind): number => 1 + (STRUCTURE_LEVELS[kind]?.length ?? 0);
/** A structure takes this much more damage while an upgrade is under way: the risk of the work. */
export const UPGRADE_DAMAGE_TAKEN = 1.25;
/** Industry on: the share of an upgrade's price paid in alloys (at ALLOY_VALUE credits each). */
export const UPGRADE_ALLOY_SHARE = 0.25;

// ---- Strategic structures (setup.strategicBuildings) --------------------------------------------

/** Infantry a Fortified Bunker holds. */
export const BUNKER_SLOTS = 6;
/** What each soldier inside fires at, as a share of its own damage. */
export const BUNKER_DAMAGE = 2 / 3;
/** Range added to a soldier's own from inside (the walls stand a tile out from the centre it fires from). */
export const BUNKER_RANGE = 1;
/** How close to the footprint an infantryman must come to go in. */
export const BUNKER_ENTER_RANGE = 1.2;
/** If the Bunker falls, those inside stagger out with this share of the health they had. */
export const BUNKER_BAIL_HP = 0.5;
/** A Supply Cache mends within this many tiles of its footprint, every CACHE_TICKS. */
export const CACHE_RADIUS = 5;
export const CACHE_TICKS = 20;
/** Health each infantryman, and each vehicle, regains per pulse. */
export const CACHE_HEAL = 4;
export const CACHE_REPAIR = 6;
/** Enemy infantry within this range of the footprint, with none of the holder's, take it over in CACHE_CAPTURE_TICKS. */
export const CACHE_CAPTURE_RANGE = 1.5;
export const CACHE_CAPTURE_TICKS = 80;
/** A Supply Cache may also be set down within this many tiles of any of its side's ground units. */
export const CACHE_PLACE_RANGE = 4;
/** Supply Caches a side may hold at once. */
export const CACHE_MAX = 4;
/** An Intelligence Centre reveals enemy structures, and sees through decoys, within this radius of its centre. */
export const INTEL_RADIUS = 28;
/** What a new Decoy looks like until told otherwise. */
export const DECOY_DEFAULT: BuildingKind = 'power';
/** Structures that keep no side in the battle, extend no base and send out no crew when they fall. */
export const OUTPOSTS: BuildingKind[] = ['supplycache', 'decoy'];
// round7:structures end.

// ---------------------------------------------------------------------------------------------
// Advanced production (2026-11-22, setup.production; fireline-design.md). Logic in production.ts.

/** A Farm grows one food every FARM_TICKS. Every FOOD_TICKS each Quarters eats QUARTERS_FOOD; one that cannot is hungry until its next meal and houses half. */
export const FARM_TICKS = 20;
export const FOOD_TICKS = 60;
export const QUARTERS_FOOD = 1;
/** Food store: a base and more per Farm. Every side starts with START_FOOD. */
export const FOOD_STORE_BASE = 60;
export const FOOD_STORE_PER_FARM = 60;
export const START_FOOD = 30;
/** Food a soldier costs to train (every infantry kind bar the heroes and the General). */
export const INFANTRY_FOOD = 2;
/** A Munitions Works' cycle: every MUNITIONS_TICKS, MUNITIONS_ALLOYS and MUNITIONS_FUEL into MUNITIONS_MADE munitions. */
export const MUNITIONS_TICKS = 60;
export const MUNITIONS_ALLOYS = 5;
export const MUNITIONS_FUEL = 2;
export const MUNITIONS_MADE = 10;
/** Munitions store: a base and more per Works. Every side starts with START_MUNITIONS. */
export const MUNITIONS_STORE_BASE = 60;
export const MUNITIONS_STORE_PER_WORKS = 100;
export const START_MUNITIONS = 40;
/** The units that spend one munition a shot (aircraft spend one a load as well). */
export const MUNITION_UNITS: UnitKind[] = ['artillery', 'missilecarrier', 'battleship', 'railtank'];
/** A Supply Truck carries up to this much of what a cut-off site holds, and only bothers with a site holding at least TRUCK_MIN. */
export const TRUCK_CREDITS = 600;
export const TRUCK_FUEL = 50;
export const TRUCK_MIN = 20;
/** How close (tiles, centre to the structure's edge) a truck must be to load or unload. */
export const TRUCK_REACH = 2.5;

/** Advanced production: Technicians each Training Centre trains, and those a structure needs beside its crew. */
export const TECHNICIANS_PER_CENTRE = 6;
export const TECH_CREW: Partial<Record<BuildingKind, number>> = { munitions: 1, helipad: 1, researchlab: 2 };

/** Advanced production: the Industry projects, run at a Training Centre one at a time (production.ts). */
export type ProjectId = 'prefab' | 'deepwells' | 'blastfurnace' | 'mechanised' | 'relays' | 'shellcasting';
export const PROJECT_ORDER: ProjectId[] = ['prefab', 'deepwells', 'blastfurnace', 'mechanised', 'relays', 'shellcasting'];
export const PROJECTS: Record<ProjectId, { name: string; blurb: string; cost: number; ticks: number }> = {
  prefab: { name: 'Prefab housing', blurb: 'Quarters house 12 workers instead of 8.', cost: 1000, ticks: 500 },
  deepwells: { name: 'Deep wells', blurb: 'Fuel Wells pump half as fast again, for the same ore.', cost: 1200, ticks: 600 },
  blastfurnace: { name: 'Blast furnace', blurb: 'A Foundry cycle makes 13 alloys instead of 10.', cost: 1500, ticks: 700 },
  mechanised: { name: 'Mechanised crews', blurb: 'Every crew needs one worker fewer (never fewer than one).', cost: 1800, ticks: 800 },
  relays: { name: 'Long relays', blurb: 'Supply links reach 3 tiles further, and hubs supply 2 tiles further.', cost: 1200, ticks: 600 },
  shellcasting: { name: 'Shell casting', blurb: 'A Munitions Works cycle makes 15 munitions instead of 10.', cost: 1000, ticks: 500 },
};
export const PREFAB_HOUSING = 12;
export const DEEP_WELLS_BEAT = 2 / 3;
export const BLAST_FURNACE_ALLOYS = 13;
export const RELAY_LINK_BONUS = 3;
export const RELAY_SERVE_BONUS = 2;
export const SHELL_CASTING_MADE = 15;

// ---- Grand War: cities and towns (fireline-grand-war-design.md, G1; grand.ts) -------------------

/** A city's beat: its population moves one toward its housing every 30 seconds. */
export const CITY_BEAT = 300;
/** Population a new city starts with: a Command Yard's (its housing), and one founded by a truck (a Field Yard's). */
export const CITY_START_POP = 12;
export const CITY_FOUNDED_POP = 6;
/** Population a city gives up to found another (it keeps its floor, its yard's housing), and a floor for a yard without housing. */
export const CITY_FOUNDING_COST = 6;
export const CITY_MIN_POP = 2;
/** Population at which a city reaches levels 2, 3, 4 and 5. */
export const CITY_LEVEL_POP = [16, 28, 44, 64];
/** Extra claim radius per level above the first. */
export const CITY_CLAIM_PER_LEVEL = 2;
/**
 * District structures a city may hold: this, plus CITY_DISTRICTS_PER_LEVEL a level. A level 1 city holds
 * 8, the whole standard economy (Refinery, Barracks, War Factory, Farm, Fuel Well, Foundry, Training Centre)
 * and one more; the first cap, 5, refused the second Farm of an ordinary opening (2026-11-29).
 */
export const CITY_DISTRICTS_BASE = 6;
export const CITY_DISTRICTS_PER_LEVEL = 2;
/** Closest a new city may stand to another city or a town, centre to centre. */
export const CITY_GAP = 22;

/** An independent town: 3 by 3, its militia's full strength, and how it fights. */
export const TOWN_SIZE = 3;
export const TOWN_GARRISON = 1500;
export const TOWN_RANGE = 7;
export const TOWN_FIRE_TICKS = 10;
export const TOWN_DAMAGE = 24;
/** A held town's militia grows back to this share of full, this much a beat of TOWN_FIRE_TICKS. */
export const TOWN_HELD_SHARE = 0.5;
export const TOWN_REGROW = 4;
/** What a held town pays every DERRICK_TICKS, the workers it houses and the ground it claims. */
export const TOWN_INCOME = 30;
export const TOWN_HOUSING = 8;
export const TOWN_CLAIM = 8;
/** Closest a town stands to a Command Yard, and to another town or site. */
export const TOWN_YARD_GAP = 30;
export const TOWN_GAP = 18;

// ---- Grand War: diplomacy (fireline-grand-war-design.md, G2; grandDiplomacy.ts) -----------------

/** The diplomatic beat: trust drifts, treaties run out, the computer weighs war and peace. */
export const DIPLO_BEAT = 600;
/** Minutes each kind of treaty runs before it must be renewed; a ceasefire that runs out is war again. */
export const TREATY_MINUTES: Record<'c' | 'p' | 'a', number> = { c: 10, p: 15, a: 20 };
export const TREATY_NAME: Record<'c' | 'p' | 'a', string> = { c: 'ceasefire', p: 'trade pact', a: 'alliance' };
/** Score a computer side needs to accept each kind (the planet war's thresholds). */
export const TREATY_ACCEPT: Record<'c' | 'p' | 'a', number> = { c: 0, p: 5, a: 25 };
/** Trust: where it starts, how far a breach costs its victim and everyone else, what a treaty kept to its end gives. */
export const TRUST_START = 50;
export const BREACH_VICTIM = 40;
export const BREACH_OTHERS = 15;
export const TREATY_KEPT = 5;
/** Beat-by-beat drift wears trust toward these bounds, never past them. */
export const TRUST_FLOOR = 10;
export const TRUST_CEILING = 90;
/** Least time between two proposals from one side to another, and how long an offer to the player stands. */
export const PROPOSAL_COOL = 1800;
export const OFFER_TICKS = 1200;

/**
 * A computer side's character (numbers from the planet war's TEMPERAMENTS). attackRatio: the strength
 * it wants over a target before war appeals; the biases push each kind of treaty; allianceTrust: the
 * least trust it allies with; breakAt: war interest at which it breaks a dated treaty (null: never).
 */
export interface GrandTemperSpec {
  name: string;
  attackRatio: number;
  ceasefireBias: number;
  tradeBias: number;
  allianceBias: number;
  allianceTrust: number;
  warBias: number;
  breakAt: number | null;
}
export const GRAND_TEMPERS: Record<'expansionist' | 'mercantile' | 'defensive', GrandTemperSpec> = {
  expansionist: { name: 'Expansionist', attackRatio: 1.2, ceasefireBias: -15, tradeBias: 0, allianceBias: 5, allianceTrust: 65, warBias: 10, breakAt: 30 },
  mercantile: { name: 'Mercantile', attackRatio: 1.6, ceasefireBias: 15, tradeBias: 25, allianceBias: 5, allianceTrust: 60, warBias: -10, breakAt: null },
  defensive: { name: 'Defensive', attackRatio: 2.0, ceasefireBias: 20, tradeBias: 10, allianceBias: 15, allianceTrust: 55, warBias: -5, breakAt: null },
};

// ---- Grand War: trade convoys (fireline-grand-war-design.md, G3; grandTrade.ts) -----------------

/** Opening a route, and each new convoy after one is lost (paid when it sets out). */
export const ROUTE_COST = 600;
export const CONVOY_COST = 300;
/**
 * Credits a convoy brings for each tile between its two cities, on a home route and on a foreign one;
 * the partner earns its share. A trip also earns TRADE_LENGTH_BONUS more for every 100 tiles of its
 * length: paid by the tile alone, a route's income a minute would not depend on its length (the trip
 * takes as long as it pays), so a long route, which a raider has more ground to catch, must pay more.
 */
export const TRADE_HOME_RATE = 6;
export const TRADE_FOREIGN_RATE = 8;
export const TRADE_PARTNER_RATE = 3;
export const TRADE_LENGTH_BONUS = 1;
/** Food a home route brings, one for every this many tiles. */
export const TRADE_FOOD_TILES = 15;
/** Shortest and longest route, in tiles between the cities' centres. */
export const TRADE_MIN = 20;
export const TRADE_MAX = 220;
/** A convoy is at a city within this many tiles of its centre. */
export const TRADE_REACH = 5;
/**
 * Grand War trade with production chains (2026-12-19): a route may carry a cargo of rubber, rations or
 * parts. A trip with cargo pays its owner CARGO_CREDIT_SHARE of its credits and one of the good for
 * every CARGO_TILES of the route (as food is paid on a home route); the partner's share is unchanged.
 * A side short of land, or of an Assembly Plant, can import what its chain lacks.
 */
export type Cargo = 'rubber' | 'rations' | 'parts';
export const CARGOES: Cargo[] = ['rubber', 'rations', 'parts'];
export const CARGO_TILES: Record<Cargo, number> = { rubber: 6, rations: 5, parts: 12 };
export const CARGO_CREDIT_SHARE = 0.5;
/**
 * Production chains in a Grand War (2026-12-20): the four chain structures cost this share of their
 * price. The Grand War ladder built about a quarter fewer vehicles with chains (several cities each
 * wanting the chain), where a skirmish showed no drop. Selling one returns its share of what it cost.
 */
export const GRAND_CHAIN_COST = 0.5;
/** A lost convoy is replaced after this long, if its side can pay. */
export const CONVOY_RESPAWN = 600;

// ---- Grand War: construction by workers (2026-11-29; construction.ts) ---------------------------

/** The share of a structure's build time spent at the Command Yard (materials) when workers build the rest on site. */
export const CONSTRUCTION_PREP_SHARE = 0.25;
/** Work a site needs: the rest of its build time, for a standard crew of this many. */
export const SITE_STANDARD_CREW = 4;
/**
 * Builders every city keeps on top of its free workers: labourers no structure crews. Without them a side
 * whose workers all crew structures could never build the Quarters that would house more: a deadlock.
 */
export const CITY_BUILDERS = 2;
/** Most workers one site takes; more build it faster, up to this. */
export const SITE_MAX_CREW = 4;
/** Work stops while an enemy unit is this close to a site: its workers take cover. */
export const SITE_DANGER = 4;

// ---------------------------------------------------------------------------------------------
// Production chains (2026-12-18, setup.chains; fireline-chains-and-hemisphere-design.md). Logic in chains.ts.

/** A Rubber Plantation taps one rubber every PLANTATION_TICKS (following the season, as a Farm does). */
export const PLANTATION_TICKS = 30;
/** A Synthetic Rubber Plant's cycle: every SYNTH_TICKS, SYNTH_FUEL fuel into one rubber. */
export const SYNTH_TICKS = 30;
export const SYNTH_FUEL = 3;
/** A Field Kitchen's cycle: every KITCHEN_TICKS, KITCHEN_FOOD food and KITCHEN_FUEL fuel into KITCHEN_RATIONS rations. */
export const KITCHEN_TICKS = 60;
export const KITCHEN_FOOD = 4;
export const KITCHEN_FUEL = 1;
export const KITCHEN_RATIONS = 6;
/** An Assembly Plant's cycle: every ASSEMBLY_TICKS, ASSEMBLY_ALLOYS alloys and ASSEMBLY_RUBBER rubber into ASSEMBLY_PARTS parts. */
export const ASSEMBLY_TICKS = 60;
export const ASSEMBLY_ALLOYS = 4;
export const ASSEMBLY_RUBBER = 3;
export const ASSEMBLY_PARTS = 6;
/** Stores: a base and more per producing structure. */
export const RUBBER_STORE_BASE = 60;
export const RUBBER_STORE_PER_SOURCE = 60;
export const RATIONS_STORE_BASE = 60;
export const RATIONS_STORE_PER_KITCHEN = 80;
export const PARTS_STORE_BASE = 80;
export const PARTS_STORE_PER_PLANT = 100;
/** Every side's opening stock with chains on: enough for a first few vehicles before the chain runs. */
export const START_RUBBER = 30;
export const START_RATIONS = 0;
export const START_PARTS = 60;
/**
 * The share of a vehicle's, ship's or aircraft's price paid in parts, at PARTS_VALUE credits a part. It
 * comes out of the alloy share (INDUSTRY_ALLOY_SHARE), so the whole price is the same with chains on.
 */
export const PARTS_SHARE = 0.1;
export const PARTS_VALUE = 10;
/** Below this many parts the player is warned and told what to build (chains.ts partsAdvice): about one vehicle's worth. */
export const PARTS_LOW = 10;
/**
 * Mending a vehicle with chains on (Repair Bay, Repair Truck, Armour Works): a full repair costs this
 * share of the vehicle's parts price, charged as it mends. The fraction builds up in REPAIR_WEAR_SCALE
 * units on the side (PlayerState.repairWear) and a whole part is taken each time it fills, so parts stay
 * whole numbers and saves replay exactly. Nothing mends while the side has no part in store.
 */
export const REPAIR_PARTS_SHARE = 0.5;
export const REPAIR_WEAR_SCALE = 1000;
/**
 * Supply lines with chains (2026-12-19): a cut-off Rubber Plantation taps into its own store, up to
 * PLANTATION_HOLD, then stops (as a Fuel Well does); the other three chain structures stop while cut
 * off (as a Foundry does). A Supply Truck carries up to TRUCK_RUBBER from a cut-off Plantation.
 */
export const PLANTATION_HOLD = 40;
export const TRUCK_RUBBER = 40;
/** What the Supply Truck counts a rubber as worth, in credits, choosing which stranded site to fetch from. */
export const RUBBER_TRUCK_VALUE = 10;
