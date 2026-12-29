import type { BattleLineId, BuildingKind, Category, Difficulty, Faction, FormationShape, HeroKind, LineId, MapType, ModuleId, Owner, SiteKind, SkirmishSetup, SupportPower, UnitKind, UpgradeId, WeaponKind } from './rules';

/**
 * Positions are in tiles, as floats: the centre of tile (3, 7) is (3.5, 7.5). Tile indices are
 * `y * s.mapW + x` (tileAt in grid.ts). Every list here is replaced, never mutated in place, by the reducer: an action
 * clones the state once and works on the clone, so the state passed in is never touched.
 */

export type Order =
  | { type: 'idle' }
  | { type: 'move'; x: number; y: number }
  | { type: 'attackMove'; x: number; y: number }
  | { type: 'attack'; target: number }
  | {
      type: 'harvest';
      phase: 'seek' | 'gather' | 'return' | 'unload';
      /** The ore tile being worked, or -1. */
      tile: number;
      /** The refinery being returned to, or 0. */
      refinery: number;
      /**
       * The ore tile the player assigned it to: it works only the ore within HAULER_FIELD_RADIUS
       * of it until that field is worked out, then goes back to the nearest ore. Absent: no field.
       */
      field?: number;
    }
  /**
   * Aircraft only: fly to this Helipad, land and take on ammunition. Once full it stays parked on
   * the pad with this order until given another (or runs the next queued one).
   */
  | { type: 'rearm'; pad: number };

/** Orders a unit can hold in its waypoint queue, run one after another. */
export type QueuedOrder = Extract<Order, { type: 'move' } | { type: 'attackMove' } | { type: 'attack' }>;

/**
 * What an idle unit does about enemies. Guard (the default) fires at anything in range and answers
 * fire from close by; aggressive chases anything in sight; hold fires only when ordered to.
 * Explicit orders (attack, attack-move) work the same under every stance.
 */
export type Stance = 'aggressive' | 'guard' | 'hold';

export interface Unit {
  id: number;
  owner: Owner;
  kind: UnitKind;
  x: number;
  y: number;
  hp: number;
  /** Hull facing, a unit vector. */
  fx: number;
  fy: number;
  /** Turret facing, a unit vector. */
  tx: number;
  ty: number;
  order: Order;
  /** Id of what this unit is currently shooting at, or 0. */
  engage: number;
  /** Waypoints still to visit, as tile indices. */
  path: number[];
  /** Tile index the current path leads to, or -1. */
  pathGoal: number;
  /** Tick the path was last computed, for throttled re-pathing. */
  pathTick: number;
  cooldown: number;
  /** Ore carried (haulers only). */
  cargo: number;
  /** Ticks spent unable to make progress, which triggers a re-path. */
  stuck: number;
  kills: number;
  /** Rank from kills: 0 rookie, 1 veteran, 2 elite (thresholds in rules.ts VET_KILLS). */
  vet: number;
  /** Orders to run after the current one, oldest first (shift-click). */
  queue: QueuedOrder[];
  stance: Stance;
  /** Present on the four named heroes only (campaign). */
  hero?: HeroState;
  /**
   * Full health, when it differs from UNITS[kind].hp: Commander perks (Armour) on side 0's units,
   * and hero levels. Absent means UNITS[kind].hp. Read it through maxHpOf() in state.ts.
   */
  maxHp?: number;
  /** Aircraft only: loads left (AIR_AMMO); 0 means it must rearm. */
  ammo?: number;
  /** Aircraft only: the Helipad it belongs to, or 0 for none. */
  pad?: number;
  /** Bombers only: present while a bomb run is under way (it always finishes the run). */
  bombRun?: true;
  /** Vehicles only, lines battles only: the modules it was built with. Absent: none. Never changes. */
  modules?: ModuleId[];
  /** Planet battles: the field army slot this unit stands for. Absent everywhere else. */
  core?: number;
  /** Island map: a Destroyer the Arsenal launched (sites.ts), counted against ARSENAL_SHIP_CAP. */
  fromArsenal?: true;
  /** Interceptors only: present while it is up on a scramble from its pad, so it comes home after. */
  scramble?: true;
  /**
   * Air Command (round 9): a fighter flying the Air strike. [x, y] the point it strafes, then 1 once it
   * has left the map (taken off it that tick, aircommand.ts). It belongs to no pad and takes no orders.
   */
  sortie?: [number, number, 0 | 1];
  /**
   * Troop Carriers only: the infantry aboard, oldest first. Each is the unit as it was when it
   * climbed in (id, health, rank kept), off the map until set down. Replaced, never changed in place.
   */
  carried?: Unit[];
  /** Two-level routes (regions.ts): the path is one leg of a longer route; walked, the unit asks again. */
  pathLeg?: true;
  /** Standing orders (autoOrders.ts): scouting the map or hunting structures, until done or given another order. */
  auto?: 'scout' | 'hunt';
  /** Standing orders: the goal last given, a tile for a scout or a structure id for a hunter. */
  autoGoal?: number;
  /** Army upkeep (upkeep.ts): set on a unit that deserted or was abandoned, so it leaves without an explosion. */
  deserted?: boolean;
  /** Troop Carriers only: set its infantry down as soon as it stops (Unload given while flying). */
  drop?: true;
  /** Infantry only: the Troop Carrier it is walking to, to climb in when it is close. */
  boarding?: number;
  /** Round two (fireline-maps-island-expanse-2.md), aircraft only: the Aircraft Carrier it is based on, by unit id, in place of a pad. */
  deck?: number;
  /** Round two, aircraft only: sitting landed on its deck, or on its pad where fuel counts (the Island). */
  parked?: true;
  /** Round two, aircraft only, on the Island: fuel left, in tiles of flight. */
  fuel?: number;
  // round7:structures begin.
  /** Infantry only: the Fortified Bunker it is walking to, to go in when it is close. */
  entering?: number;
  // round7:structures end.
  // round5:C begin. Engineering vehicles (fireline-round5-design.md): optional Unit fields.
  // round5:C end.
  // round5:D begin. Tier three: optional Unit fields (the Stealth Tank's last shot, for instance).
  /** Stealth Tanks only: the tick it last fired, which shows it to everyone for STEALTH_REVEAL_TICKS. */
  lastShot?: number;
  /** Spies only (spies.ts): the tick until which his cover is blown and every enemy sees him. Absent: covered. */
  blown?: number;
  /** The Ace's dread (ace.ts): this unit wavers until this tick. Absent: steady. */
  dread?: number;
  /** The Ace's platoon (ace.ts, A3): the id of the Ace this tank follows. Absent: none. */
  platoon?: number;
  /** Rammed by the Ace (ace.ts, A5): stunned, neither moving nor firing, until this tick. Absent: not stunned. */
  stun?: number;
  // round5:D end.
  /**
   * Round 6, workstream D: the squad (GameState.squads) this unit moves in, by the squad's id.
   * Absent: none. Read by nothing until workstream D.
   */
  squad?: number;
  // round6:B begin. Heroes in free play: optional Unit fields.
  // round6:B end.
  // round6:C begin. Generals: optional Unit fields (the aura's last scan, for instance).
  /**
   * Inside its own side's General's command aura until this tick (generals.ts, refreshed every
   * GENERAL_AURA_TICKS). Absent: outside every aura. A mark, never a count, so two auras never stack.
   */
  aura?: number;
  // round6:C end.
  // heroes:F1 begin. The field General's orders (generalOrders.ts): the tick each runs to. Absent: none.
  /** Under Hold the line until this tick. Never set with chargeUntil: a new order replaces the old. */
  holdUntil?: number;
  /** Under Charge until this tick. */
  chargeUntil?: number;
  // heroes:F1 end.
  // heroes:F3. Morale (generalRank.ts): wavering until this tick, after his own General fell within
  // GENERAL_WAVER_RANGE. Absent: steady. A Rally clears it.
  waver?: number;
  /** heroes:F5. The field General posted in this structure of his (a Command Yard or a Comms Uplink, commandPost.ts): out of every fight, never targeted. Absent: in the field. */
  posted?: number;
  // round6:D begin. Formations and squads: optional Unit fields (a slot offset, for instance).
  /** In a squad: this unit's slot, in tiles from the squad's anchor (Squad.x, Squad.y). */
  slotX?: number;
  slotY?: number;
  // round6:D end.
  /**
   * Advanced production: a Supply Truck on its own errand. `site` is the structure it is fetching
   * from (0 once loaded), `hub` the one it is taking the load to, `credits` and `fuel` what it carries,
   * `x`, `y` where it was sent (an order to anywhere else means the player took over).
   */
  truck?: { site: number; hub: number; credits: number; fuel: number; x: number; y: number; /** Production chains: rubber from a cut-off Plantation. Absent: none. */ rubber?: number };
  /** Grand War (grandTrade.ts): a Supply Truck running a trade route, and which way it is going (0 out, 1 home). */
  convoy?: { route: number; leg: 0 | 1 };
  /**
   * High tiers, Mechanised Infantry only: ticks it has stood still, to DISMOUNT_TICKS (hightiers.ts).
   * Infantry Command (round 10, infantry.ts): every infantryman's too, to SETTLED_MAX (digging in,
   * braced weapon teams, the Marksman's camouflage).
   * Armour Command (round 11, armour.ts): every ground vehicle's too, to VEHICLE_STILL_MAX (hull-down,
   * the Tank Destroyer's ambush).
   */
  settled?: number;
  /** Infantry Command (round 10, infantry.ts), infantry only: suppression points, 1 to SUPPRESS_MAX; absent at none. */
  suppress?: number;
  /**
   * Armour Command (round 11, armour.ts), ground vehicles only: where the last direct-fire hit came
   * from and the tick that memory lapses ([x, y, until]); a move away from it within reach is a reverse.
   */
  threat?: [number, number, number];
  /** Armour Command (round 11, armour.ts), Pioneers only: anti-tank mines carried, 0 to MINE_LOAD. */
  mines?: number;
  /** Naval Command (round 12, navalcommand.ts), Minesweepers only: sea mines carried, 0 to SEAMINE_LOAD; absent is a full load. */
  seaMines?: number;
  /** Naval Command (round 12, navalcommand.ts), ships only: the tick it was last hit, for damage control. */
  struck?: number;
  /** High tiers, Rotary Cannons only: shots in the current run, to SPIN_MAX (hightiers.ts). */
  spin?: number;
  /**
   * The Engineer hero's sweep (engineers.ts, fireline-heroes-design.md E2): the tick he began standing
   * still beside one of his side's structures. Absent: walking, or nowhere near one.
   */
  sweep?: number;
  /** The Engineer hero only: the tick he began standing still beside an enemy structure, not capturing; after RIG_SEARCH_TICKS he sees a rig on it (engineers.ts). Absent: not searching. */
  search?: number;
  /**
   * Prisoners (prisoners.ts): taken prisoner this tick. Set only by takePrisoner, with hp 0, and read by
   * removeDead in the same tick (no boom, no fallen hero): it never reaches a save.
   */
  taken?: true;
  /**
   * Defusing a Commando's charge (commandos.ts, C1): ticks spent beside it toward DEFUSE_TICKS, on an
   * order to attack his own side's structure. Absent: not defusing.
   */
  defuse?: number;
  /**
   * heroes:C2/E4/C5. A job at a point (bridges.ts, taskStep): the unit's order is a move to (x, y) while it
   * lasts, and any other order drops it. `act` 'blow' plants a charge on a bridge (the Commando), 'rebuild'
   * mends a blown span (an Engineer hero or Pioneers), 'trap' lays a tripwire (the Commando), 'defuse'
   * defuses an enemy charge on a bridge or a tripwire (infantry). `n` ticks of work done, `hp` the health
   * he began at (any loss stops a plant). Replaced whole, never changed in place.
   */
  task?: { act: 'blow' | 'rebuild' | 'trap' | 'defuse'; x: number; y: number; n?: number; hp?: number };
  /**
   * heroes:C4. A hijacked vehicle (commandos.ts): the Commando inside it, as he was when he got in, off the
   * map until he ejects. Replaced whole, never changed in place.
   */
  crewOf?: Unit;
  /** heroes:C6. Carried off by this enemy Commando (by unit id): he neither moves nor fights of his own accord. */
  heldBy?: number;
}

/**
 * A prisoner (prisoners.ts, fireline-heroes-design.md G0.5): a field General or a hero of side `of`,
 * held by side `by` in its structure `prison` (a Barracks or Command Yard), whose middle is (x, y):
 * where he walks out if it is destroyed. Replaced whole, never edited in place.
 */
export interface Prisoner {
  /** A fresh id (s.nextId) of its own. */
  id: number;
  /** 'general', or a hero's kind. */
  kind: UnitKind;
  of: Owner;
  by: Owner;
  prison: number;
  x: number;
  y: number;
  /** The tick he was taken. */
  at: number;
  /** A hero's record, what he takes home (level, xp, talents, the Ace's marks). Absent for a General. */
  hero?: { level: number; xp: number; talents?: string; marks?: number };
}

/** A Commando's remote charge on a structure (commandos.ts, C1). */
export interface Charge {
  id: number;
  /** The structure it is on; 0 for a charge on a bridge (`span`). */
  b: number;
  /** heroes:C2. A charge on a bridge (bridges.ts): one tile of the span it brings down. Absent: on a structure. */
  span?: number;
  /** The side that planted it. */
  side: Owner;
  /** The Commando who planted it (credited with the kill); 0 for an old save's charge with none named. */
  by: number;
  /** Where on the structure's footprint it sits: what a unit must stand near to see it. */
  x: number;
  y: number;
  /** The tick it was planted. */
  at: number;
  /** Goes off at this tick: set by Detonate (the next tick), or an old save's fuse. Absent: waiting. */
  fire?: number;
}

// heroes:E3 begin.
/**
 * A structure booby-trapped by its own side's Engineer (engineers.ts, fireline-heroes-design.md E3). One
 * per structure, so it is keyed by the structure and takes no id. Replaced whole, never edited in place.
 */
export interface Rig {
  /** The structure rigged (its side's own). */
  b: number;
  /** The side that rigged it. */
  side: Owner;
  /** The Engineer who rigged it; 0 for one laid by a mission (no Engineer to set it off by hand). */
  by: number;
  /** The tick it was rigged. */
  at: number;
  /** Set off: it goes at this tick. Absent: waiting. */
  fire?: number;
  /** Set off by hand (E6), the bigger blast. Absent: tripped by a capture or a Spy. */
  big?: true;
}
// heroes:E3 end.
/** heroes:C5. A Commando's tripwire (commandos.ts): side `side`'s, laid by unit `by` at (x, y) on tick `at`. */
export interface Trap {
  id: number;
  side: Owner;
  by: number;
  x: number;
  y: number;
  at: number;
}

/** A hero's progress and ability state. Level and xp carry between campaign missions. */
export interface HeroState {
  level: number;
  xp: number;
  /** Hero talents (rules.ts HERO_TALENTS): 'a', 'b' or '-' per tier. Absent: none, as before. */
  talents?: string;
  /** Ticks until the ability can be used again; 0 means ready. */
  abilityCd: number;
  /**
   * What the hero is doing with the ability right now, if anything. Overdrive lasts until a tick;
   * a capture's progress runs from 0 to 1 (owned at 1).
   */
  active?:
    | { kind: 'overdrive'; until: number }
    | {
        kind: 'capture';
        target: number;
        progress: number;
        /**
         * The Engineer's health when the capture began, raised if he is healed: any loss below it
         * interrupts the capture (fireline-heroes-design.md G0.1). Absent in older saves: not checked.
         */
        hp?: number;
      }
    | {
        /**
         * heroes:C6. The Commando overpowering an enemy General or hero (`progress` ticks toward SNATCH_TICKS),
         * then carrying him (`carry`); his health when he began (a wound makes him drop him).
         */
        kind: 'snatch' | 'carry';
        target: number;
        progress: number;
        hp: number;
      }
    | {
        /**
         * heroes:C4. The Commando getting into an enemy vehicle (commandos.ts): `progress` ticks of `need`,
         * the vehicle's place when he began (it moving stops him), his health then (a wound stops him).
         */
        kind: 'hijack';
        target: number;
        progress: number;
        need: number;
        hp: number;
        x: number;
        y: number;
      }
    | {
        /** The Commando planting a remote charge (commandos.ts, C1): progress 0 to 1, set at 1. */
        kind: 'plant';
        target: number;
        progress: number;
        /** His health when he began, raised if he is healed: any loss below it stops him. */
        hp: number;
      }
    // heroes:E3. The Engineer rigging his own structure, or defusing an enemy's rig before a capture
    // (engineers.ts): progress 0 to 1, done at 1; any loss below `hp` stops him.
    | { kind: 'rig' | 'unrig' | /* heroes:E5, dismantling a captured structure */ 'reverse'; target: number; progress: number; hp: number };
  /**
   * The Commando only (commandos.ts, C1): satchels carried, 0 to his most. Absent: full. While he
   * carries fewer than his most, `abilityCd` counts down to the next one.
   */
  satchels?: number;
  /**
   * heroes:E4. The Engineer only (engineers.ts): a sandbag line he is raising. Its middle tile (x, y), the
   * way it runs (v: 1 down the map, 0 across), the next of its FIELDWORKS_LENGTH tiles (i), ticks spent on
   * that one (n), and where he stands to work (sx, sy). Replaced whole, never edited in place. Absent: none.
   */
  works?: { x: number; y: number; v: 0 | 1; i: number; n: number; sx: number; sy: number };
  /**
   * heroes:C3. The Commando painting a target (commandos.ts): [x, y, the tick he began, his health then].
   * Absent: not painting. Replaced whole, never changed in place.
   */
  paint?: [number, number, number, number];
  /** heroes:C3. Ticks until the Commando may paint again. Absent: ready. */
  paintCd?: number;
  /** The Ace only (ace.ts): kill marks, 1 to ACE_MARKS_MAX. Absent: none. */
  marks?: number;
  /** The Ace only: her kill marks are painted on (dread). Absent: plain colours, the default. */
  painted?: true;
  /** The Ace only: ticks spent repainting, standing still, toward ACE_REPAINT_TICKS. Absent: not repainting. */
  repaint?: number;
  /** The Ace only, plain: the ticks of the last hits taken from an enemy (at most ACE_GIVEAWAY_HITS - 1). Absent: none. */
  hits?: number[];
  /** The Ace only: given away until this tick, so every enemy knows her for the Ace. Absent: not given away. */
  shown?: number;
  /**
   * The Ace only (ace.ts, A2): bailed out of her tank and on foot (unitSpecOf reads ACE_AFOOT_UNIT). Absent:
   * in her tank.
   */
  afoot?: true;
  /** The Ace only, on foot: ticks spent beside her War Factory or Command Yard toward ACE_REMOUNT_TICKS. Absent: none. */
  remount?: number;
  /** The Ace only, on foot: ticks enemy infantry have stood beside her toward ACE_CAPTURE_TICKS. Absent: none. */
  caught?: number;
  /** The Ace only (A4): ids of the rival Aces she senses now, so each is announced once as it comes in range. Absent: none. */
  sensed?: number[];
  /** The Ace only (A4): the id of the rival Ace who knocked her out. Absent: none. */
  grudge?: number;
  /** The Ace only (A4): the campaign's Major Kessel of the Combine. Absent: any other Ace. */
  nemesis?: 'kessel';
  /** The Ace only (A5): the enemy vehicle she is ramming this tick. Absent: none. */
  ram?: number;
  /** The Ace only (A5): she has rammed in this Overdrive. Absent: not yet. */
  rammed?: true;
  /** The Ace only (A5): her last stand is spent for this life (in this tank). Absent: not yet. */
  stood?: true;
  /** The Ace only (A5): her last stand lasts until this tick. Absent: none. */
  stand?: number;
  /** The Ace only (A6): the kind of her own side's tank she has taken the wheel of (unitSpecOf reads it). Absent: her prototype. */
  wheel?: UnitKind;
}

/** Grand War's own state (grand.ts). */
export interface GrandState {
  /** The team holding the dominion share (its lowest side) and since when; null while none does. */
  dominion: { team: Owner; since: number } | null;
  // ---- Diplomacy (G2, grandDiplomacy.ts): absent without setup.grand.diplomacy ----------------
  /** Stance by pair, index a * MAX_SIDES + b, symmetric: 'w' war, 'c' ceasefire, 'p' trade pact, 'a' alliance. */
  stance?: string;
  /** The tick each pair's treaty runs out, by the same index; 0 at war. */
  ends?: number[];
  /** Trust of side a in side b, 0 to 100, by the same index. */
  trust?: number[];
  /** No proposal from side a to side b before this tick, by the same index. */
  cool?: number[];
  /** Each side's temperament; null for the player. */
  temper?: (GrandTemper | null)[];
  /** Proposals from the computer waiting on the player's answer. */
  offers?: GrandOffer[];
  /** First contact by pair, same index, '1' once met. Absent in a war saved before it: everyone has met. */
  met?: string;
  /**
   * Spies (fireline-spies-design.md §10): the tick until which side a's commander is turned toward side
   * b, same index; 0 never. Exposed, it is cut to the tick it was found. Absent until a commander is
   * first turned.
   */
  turned?: number[];
  /** heroes:ransom. Ransom offers standing for the player's answer (ransom.ts). Absent while none stands. */
  ransoms?: RansomOffer[];
  // ---- Trade (G3, grandTrade.ts): absent without setup.grand.trade ----------------------------
  routes?: TradeRoute[];
  // ---- Construction by workers (construction.ts): absent without setup.grand.construction -------
  builds?: import('./construction').ConstructionSite[];
  // ---- Renown (fireline-heroes-design.md §5 D5, renown.ts): absent without field Generals, and in a war begun before it ----
  /** Each side's renown, 0 to RENOWN_MAX, by side. */
  renown?: number[];
}

/** A trade route between two of a side's cities (or towns), or to a trading partner's city. */
export interface TradeRoute {
  id: number;
  owner: Owner;
  /** Ends: a city's structure id, or a town's site id. */
  from: number;
  to: number;
  /** The convoy on it (a unit id), or 0 while none runs. */
  convoy: number;
  /** No new convoy before this tick. */
  wait: number;
  /** Arrivals so far, and credits they paid the owner. */
  trips: number;
  paid: number;
  /** Production chains: the good it carries home each trip, for half the credits. Absent: credits only. */
  cargo?: import('./rules').Cargo;
}

export type GrandTemper = 'expansionist' | 'mercantile' | 'defensive';
export type TreatyKind = 'c' | 'p' | 'a';
/**
 * heroes:ransom (ransom.ts). A standing offer over prisoner `prisoner` (an id in s.prisoners) from side `from`
 * to side `to`, one of them his side and the other his holder: his side pays `price` credits, or, with terms
 * 'ceasefire', the two sign a ceasefire of RANSOM_CEASEFIRE_TICKS (price 0), and he is handed back.
 */
export interface RansomOffer {
  id: number;
  prisoner: number;
  from: Owner;
  to: Owner;
  terms: 'credits' | 'ceasefire';
  price: number;
  /** The offer lapses at this tick. */
  expires: number;
}

export interface GrandOffer {
  id: number;
  from: Owner;
  kind: TreatyKind;
  /** The offer lapses at this tick. */
  expires: number;
}

export interface Building {
  id: number;
  owner: Owner;
  kind: BuildingKind;
  /** Top-left tile. */
  x: number;
  y: number;
  hp: number;
  placedAt: number;
  repairing: boolean;
  /** Where units leaving this building head, if set. */
  rally: { x: number; y: number } | null;
  cooldown: number;
  /** Grand War (cities.ts): a city's population, on a Command Yard or a Field Yard. Absent: not a city. */
  pop?: number;
  engage: number;
  /** Turret facing, for buildings with a weapon. */
  tx: number;
  ty: number;
  /** Production stopped (spy on a factory or barracks) until this tick. */
  sabotagedUntil?: number;
  /** Spies (fireline-spies-design.md): on guard after an infiltration, until this tick; no Spy gets in meanwhile. */
  wary?: number;
  /** Spies: the side whose listening post is inside (spies.ts). Absent: none. */
  bug?: Owner;
  /**
   * Spies, forged orders (spies.ts): [side, until, count]. The next `count` vehicles this War Factory
   * finishes before tick `until` come out on `side`. Replaced, never changed in place. Absent: none.
   */
  forged?: [number, number, number];
  /** heroes:E5. The side it was captured from by an Engineer (engineers.ts reverse engineering). Absent: built, or never captured. */
  takenFrom?: Owner;
  // round5:C begin. Engineering vehicles: optional Building fields.
  // round5:C end.
  // round6:B begin. Heroes in free play: optional Building fields.
  // round6:B end.
  // round6:C begin. Generals: optional Building fields.
  // round6:C end.
  /** Supply lines: what a cut-off Refinery (credits) or Fuel Well (fuel) holds on site. Absent: nothing. */
  held?: number;
  // round7:structures begin. Structure upgrades and strategic structures: optional Building fields.
  /** Structure upgrades: the level reached, 2 or more (STRUCTURE_LEVELS). Absent: level 1. */
  level?: number;
  /**
   * Structure upgrades: the work toward the next level, already paid for (credits, and alloys with
   * industry), refunded in full if cancelled. Ticks of work done. Absent: none under way.
   */
  upgrade?: { progress: number; credits: number; alloys?: number };
  /** A Fortified Bunker: the infantry inside, oldest first, each as it was when it went in. Absent: empty. */
  garrison?: Unit[];
  /** A Decoy: the structure kind enemies see. Absent on every other structure. */
  disguise?: BuildingKind;
  /** A Supply Cache: the side taking it over and its progress from 0 to 1. Absent: nobody is. */
  capture?: { by: Owner; progress: number };
  // round7:structures end.
  /** Advanced production: a Quarters that could not eat at its last meal (houses half). Absent: fed. */
  hungry?: boolean;
}

/**
 * A neutral site (round 5, workstream D): an Oil Derrick, Field Hospital or Comms Relay placed by
 * the map, held by whoever captured it last. Not a Building: never a target, never shoots, never
 * counts for victory, so sides.ts and every enemy test are untouched. It blocks the tiles under it
 * (occupancy) like a structure. Its kinds and numbers are in rules.ts (SiteKind, SITES).
 */
export interface Site {
  /** From s.nextId, like units and structures. */
  id: number;
  kind: SiteKind;
  /** Top-left tile. */
  x: number;
  y: number;
  /** The side holding it, or null while neutral. */
  owner: Owner | null;
  /** The side capturing it now and its progress from 0 to 1 (held at 1); null while nobody is. */
  capture: { by: Owner; progress: number } | null;
  /** Grand War, a town only: its militia's strength. While above nought the town cannot be taken. */
  garrison?: number;
  /** The Arsenal only (Island map): the tick its holder took it, for the eight-minute hold win. */
  heldSince?: number;
}

export interface QueueItem {
  kind: BuildingKind | UnitKind;
  /** Ticks of work done. Halves its rate while power is short. */
  progress: number;
  /** Vehicle queue, lines battles only: the loadout copied when it was queued. Absent: none. */
  modules?: ModuleId[];
  /** Credits paid for those modules on top of the unit's price; refunded with it. Absent: 0. */
  extra?: number;
  /** Industry: alloys and fuel paid for it on top of its credits; refunded with it. Absent: 0. */
  alloys?: number;
  fuel?: number;
  /** Advanced production: food paid for an infantryman; refunded with it. Absent: 0. */
  food?: number;
  /** Production chains: parts paid for a vehicle, ship or aircraft; refunded with it. Absent: 0. */
  parts?: number;
}

export interface PlayerState {
  owner: Owner;
  name: string;
  credits: number;
  /** One queue per category, 'air' included (migrateAir gives older saves an empty one). */
  queues: Record<Category, QueueItem[]>;
  stats: { built: number; trained: number; lost: number; killed: number; harvested: number };
  /** Upgrades researched, in the order they were finished. Absent: none. */
  upgrades?: UpgradeId[];
  /** heroes:E5. Units the side's Engineer has reverse-engineered: on its build list for the battle (engineers.ts). Absent: none. */
  reversed?: UnitKind[];
  /** The upgrade being researched, already paid for; ticks of work done. Absent or null: none. */
  research?: { id: UpgradeId; progress: number; /** The era tree: credits paid, refunded on cancelling. Absent: its price now. */ paid?: number } | null;
  /**
   * The era tree (setup.eras): the path chosen at each later era's door, in order (Era II's first).
   * Its length is the eras passed: none is Era I. Permanent. Absent: none.
   */
  paths?: import('./rules').PathId[];
  /**
   * Round 6, workstream A: this side's army. Absent reads as 'meridian' (every save before round 6,
   * every mission); read it through factionOf in specs.ts. Never changes during a battle.
   */
  faction?: Faction;
  // round6:B begin. Heroes in free play: optional PlayerState fields (fallen heroes and when each may be recruited again).
  /**
   * A skirmish with heroes on: each of this side's heroes that has fallen and not yet come back, with
   * the tick it may be recruited again and the experience it had. Present: the next one costs
   * HERO_REVIVE_SHARE of the price and arrives wounded. Removed once the hero stands again. Absent: none.
   */
  heroFallen?: Partial<Record<HeroKind, { at: number; xp: number; /** The Ace's kill marks, kept for her return (ace.ts). */ marks?: number }>>;
  // round6:B end.
  // round6:C begin. Generals: optional PlayerState fields (the doctrine General, the field General's replacement cooldown).
  /** The doctrine General this side fights under (GENERALS in rules.ts). Absent: none. */
  general?: import('./rules').GeneralId;
  /** Generals on: the id of this side's field General while it stands. */
  generalUnit?: number;
  /**
   * Generals on: the tick this side's field General fell. While set, its doctrine counts at half
   * strength and a replacement may be queued from GENERAL_REPLACE_TICKS later; cleared when one arrives.
   */
  generalLostAt?: number;
  // round6:C end.
  // heroes:F1 begin.
  /**
   * The field General's last order (generalOrders.ts): which, the tick, where he stood, and a bit
   * per side that saw it (the owner's always set). The next may be given GENERAL_ORDER_CD after
   * `tick`. Replaced whole, never edited. Absent: no order yet.
   */
  fieldOrder?: { kind: import('./rules').GeneralOrderKind; tick: number; x: number; y: number; seen: number };
  // heroes:F1 end.
  // heroes:D2 begin. Doctrine talents (doctrineTalents.ts, setup.generalCommand).
  /** The doctrine talents taken, in milestone order (at most two). Replaced whole, never edited. Absent: none. */
  doctrineTalents?: import('./doctrineTalents').DoctrineTalentId[];
  /**
   * heroes:D4. The computer's committed signature power (rivals.ts): which, where, the tick it will be
   * called, and a bit per side whose working Intelligence Centre read it. Absent: none committed.
   */
  sigPlan?: { power: import('./rules').SupportPower; x: number; y: number; at: number; read: number };
  /** The tick the next milestone's offer opened; its first talent is taken TALENT_CHOOSE_TICKS later. Absent: no offer open. */
  doctrineOffer?: number;
  // heroes:D2 end.
  // heroes:F2 begin. The field General's rank (generalRank.ts). Both lost when he falls (generalFalls).
  /** Merit: the price of enemy units killed by this side's units inside its General's aura. Absent: none. */
  generalMerit?: number;
  /** The talent picked at each rank reached, rank one first (GENERAL_TALENT_CHOICES). Absent: none yet. */
  generalTalents?: import('./rules').GeneralTalent[];
  /** heroes:F5. The command post's line is cut until this tick (a Spy in his Command Yard or an Uplink, commandPost.ts). Absent: never cut. */
  lineCut?: number;
  // heroes:F2 end.
  /** Lines battles: the branch each line is committed to. Absent: none chosen. Permanent. */
  doctrines?: Partial<Record</* round7:fortification */ BattleLineId, UpgradeId>>;
  /** Lines battles: the loadout per vehicle kind. Absent or missing kind: no modules. */
  loadouts?: Partial<Record<UnitKind, ModuleId[]>>;
  /** Industry (setup.industry): fuel and alloys in store. Absent on every other battle. */
  fuel?: number;
  alloys?: number;
  /** Advanced production (setup.production): food and munitions in store. Absent on every other battle. */
  food?: number;
  munitions?: number;
  /** Production chains (setup.chains): rubber, rations and parts in store. Absent on every other battle. */
  rubber?: number;
  rations?: number;
  parts?: number;
  /** Production chains: the player has been told parts ran out and has not yet heard they are back. Absent: not short. */
  partsShort?: true;
  /** Production chains: mending's part-in-progress, in REPAIR_WEAR_SCALE units (0 up to the scale). Absent: 0. */
  repairWear?: number;
  /** Army upkeep (upkeep.ts): minutes in a row this side could not feed or fuel its army. Absent: paid in full. */
  upkeepShort?: import('./upkeep').UpkeepShort;
  /** Advanced production: Industry projects finished, and the one under way (paid for). Absent: none. */
  projects?: import('./rules').ProjectId[];
  project?: { id: import('./rules').ProjectId; progress: number } | null;
}

export interface Projectile {
  id: number;
  owner: Owner;
  weapon: WeaponKind;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  firedAt: number;
  hitAt: number;
  target: number;
  damage: number;
  splash: number;
  /** Id of the unit that fired it, or 0 (structures, and saves from before this field). */
  shooter?: number;
  /** Infantry Command (round 10): the suppression a hit on infantry adds, when the shooter's kind sets its own (a weapon team). */
  suppress?: number;
  /** Infantry Command (round 10): a Shock Trooper's burst, which burns a soldier inside a Bunker it hits. */
  burn?: true;
}

/** Things that happened, kept for a few seconds so the renderer can draw them. Never read back. */
export interface Effect {
  id: number;
  kind:
    | 'muzzle'
    | 'boom'
    | 'sold'
    | 'infiltrate'
    | 'captured'
    | 'charge'
    | 'levelup'
    | 'recon'
    | 'barrage'
    | 'reinforce'
    | 'missile'
    /** A cruise missile called at (x, y); size is its blast radius. */
    | 'cruise'
    /** An Iron Dome raised over (x, y); size is its radius. */
    | 'dome'
    /** Paratroopers landing at (x, y); size is how many. */
    | 'paradrop'
    | 'heal'
    | 'repair'
    /** A bomb's impact in a Bomber's line; size is the splash radius. */
    | 'bomb'
    // round5:C begin. Engineering vehicles: its effect kinds (a Repair Truck at work, a deploy).
    // round5:C end.
    // round5:D begin. Neutral sites and tier three: its effect kinds (a capture, a rail shot).
    // round5:D end.
    // round6:A begin. Two armies: its effect kinds (an incendiary patch, for instance).
    // round6:A end.
    // round6:C begin. Generals: its effect kinds (the aura, for instance).
    // round6:C end.
    // round7:fortification begin. A Point Defence shot at a projectile: (x, y) the point in the air,
    // (x2, y2) the emplacement; size 1 brought it down, 0 missed.
    | 'intercept'
    // round7:fortification end.
    /** Air Command (round 9): an Air strike called on (x, y), the fighters entering at (x2, y2); size is the strike's radius. */
    | 'airstrike'
    /** Armour Command (round 11): a Smoke screen laid over (x, y); size is its radius. */
    | 'smoke'
    ;
  x: number;
  y: number;
  at: number;
  /**
   * Explosion size: 0 small hit, 1 vehicle, 2 structure. For 'missile' (the warning marker at the
   * target, from the call until impact FLIGHT_TICKS.missile later), 'recon' and 'barrage': the
   * radius in tiles. 'heal' (a Medic at work) and 'repair' (a Repair Bay at work) sit on the unit
   * being mended, with size 0.
   */
  size: number;
  weapon?: WeaponKind;
  /** For muzzle flashes: where the shot is going. */
  x2?: number;
  y2?: number;
}

export interface LogEntry {
  tick: number;
  text: string;
  tone: 'info' | 'good' | 'bad';
  /** Online battles: the side a person plays that this message is for (tell, state.ts). Absent: side 0's. */
  to?: Owner;
}

/** What the computer side remembers between decisions. Lives in state so replays stay exact. */
export interface AiMemory {
  /**
   * 2026-12-12: structures that finished with no legal spot to stand on, held out of the build plan
   * until the tick given. Absent: none. Replaced, never changed in place.
   */
  noSpot?: Partial<Record<BuildingKind, number>>;
  /**
   * 2026-12-12 (aiPlans.ts): the long-game plan, since when (the last review), the standing then,
   * the plans tried and how many times it has changed. Absent: none yet. Replaced, never changed in place.
   */
  plan?: { id: 'siege' | 'strangle' | 'skies' | 'hammer'; since: number; base: number; tried: ('siege' | 'strangle' | 'skies' | 'hammer')[]; switches: number };
  /** Grand War (aiGrand.ts): the town the wave out now is taking. Absent: none. */
  grandTown?: number;
  nextAttack: number;
  wave: number;
  /** The last time and place one of its structures was hit. */
  hurtTick: number;
  hurtX: number;
  hurtY: number;
  /** The attack wave: its members, and 0 forming, 1 gathering at the staging point, 2 attacking. */
  waveIds: number[];
  wavePhase: number;
  /** Tick the wave entered its current phase, or last regrouped. */
  waveTick: number;
  /** How many set out, so the wave knows when it has been broken. */
  waveSize: number;
  /** The hauler raid: its buggies, the hauler being hunted (0 for none), and when the next may go. */
  raidIds: number[];
  raidTarget: number;
  nextRaid: number;
  /** Aircraft out on a strike (aiAir.ts), and the tick the next strike may go. */
  airIds?: number[];
  nextAirStrike?: number;
  /** Round 9: each kind's own strike timer (Normal and Hard), and strikes and support sorties flown so far. Absent: none yet. */
  nextGunStrike?: number;
  nextBombStrike?: number;
  airStrikes?: number;
  airSorties?: number;
  /** Paced research (round 6): credits the commander is saving for its next research, or absent. */
  researchFor?: number;
  // round7:fortification begin. Indirect fire on its structures (fortify.ts notePressure): blasts from
  // ground guns, and from the air or a support power, counted while the Fortification line is in play;
  // and the tick and place of the last. Absent: none yet, and always absent with the line off.
  shellGround?: number;
  shellAir?: number;
  shellTick?: number;
  shellX?: number;
  shellY?: number;
  // round7:fortification end.
  /** The tick before which no new airlift sets out. */
  nextAirlift?: number;
  /**
   * The naval war (aiNaval.ts): a water tile of the sea its navy uses, worked out at its first
   * naval decision (null: no sea near home that reaches the opponent; absent: not yet looked).
   */
  navalShore?: [number, number] | null;
  /** Building Generators toward the shore, to bring a Naval Yard within reach, and how many so far. */
  navalCreep?: boolean;
  navalCreepSteps?: number;
  /** The tick the next fleet strike may sail. */
  nextNavalStrike?: number;
  /** A landing under way: the Landing Craft, its troops, where they land and what they attack. */
  landing?: { craft: number; ids: number[]; x: number; y: number; target: number; phase: 'board' | 'sail'; since: number } | null;
  /** The tick before which no new landing sets out. */
  nextLanding?: number;
  /**
   * An airlift under way (aiAir.ts): the Troop Carrier, the infantry it is taking, where it sets
   * them down and what they then attack, the step ('board', 'fly') and when that step began.
   */
  airlift?: { carrier: number; ids: number[]; x: number; y: number; target: number; phase: 'board' | 'fly'; since: number } | null;
  /**
   * Island and Expanse, round two (aiFerry.ts): trips under way on a map with no way across on foot. Each
   * transport, the troops it takes, where it sets them down and what they attack, the step and when it began.
   */
  ferries?: { craft: number; ids: number[]; x: number; y: number; target: number; phase: 'meet' | 'board' | 'go'; since: number }[];
  /** Round two: troops a ferry has set down across the water or the walls, still in the fight there. */
  landed?: number[];
  /** Round two: the tick the last lift set out. */
  ferryAt?: number;
  /**
   * A defending mission enemy's garrison: its armed units at its first decision. It trains only to
   * replace losses up to this, never beyond (scripted reinforcements do not raise it).
   */
  garrison?: number;
  // round5:B begin. Larger maps: optional AiMemory fields (wave sizing for distance).
  // round5:B end.
  // round5:C begin. Engineering vehicles: optional AiMemory fields (its trucks, its expansion).
  /**
   * A Forward Base expansion under way (aiEngineering.ts), or null or absent for none. `truck` is the
   * Forward Base Truck's id (0 while it is queued), (x, y) the Field Yard's top-left tile, `since` the
   * tick the current step began; `yard` is the Field Yard's id once deployed.
   */
  expansion?: { truck: number; x: number; y: number; since: number; yard?: number } | null;
  /** The tick before which no new expansion is tried (after a failure, two minutes). */
  expandAfter?: number;
  /**
   * Credits the computer has set aside for its engineering (a Repair Truck, or its expansion: the
   * truck, then the yard's structures), held here so its other spending cannot reach them; handed
   * back when they are spent or it gives up.
   */
  engineeringFund?: number;
  // round5:C end.
  // round5:D begin. Neutral sites and tier three: optional AiMemory fields (its capture parties).
  /** Battlefield events (aiEvents.ts): the party sent for a crate or the relief beacon. Absent or null: none. */
  eventParty?: { item: number; ids: number[] } | null;
  /** Infantry parties sent to take neutral sites (aiSites.ts): the site, the party, and when it set out. */
  siteParties?: { site: number; ids: number[]; since: number }[];
  /** Sites given up on, and the tick each may be tried again. */
  siteRetry?: [number, number][];
  /** Stealth Tanks out hunting haulers, their quarry (0 for none), and when the next hunt may go. */
  stealthIds?: number[];
  stealthTarget?: number;
  nextStealthRaid?: number;
  // round5:D end.
  // round6:A begin. Two armies: optional AiMemory fields.
  // round6:A end.
  // round6:B begin. Heroes in free play: optional AiMemory fields (its heroes' errands).
  /**
   * The computer's heroes on errands of their own (aiHeroes.ts): which hero, the structure or site it
   * is after (by id), and when it set out. Absent: none.
   */
  heroErrands?: { hero: number; target: number; site: boolean; since: number }[];
  /** Units escorting the Commando on its errand. */
  heroEscort?: number[];
  /** Targets given up on, and the tick each may be tried again. */
  heroRetry?: [number, number][];
  /**
   * Credits set aside toward the next hero or the Command Academy, held here so the rest of its
   * spending cannot reach them; handed back when spent, or when the economy needs them.
   */
  heroFund?: number;
  // round6:B end.
  // round6:C begin. Generals: optional AiMemory fields (its General's place in the wave).
  /** True while the computer's General is pulled back home to recover (aiGenerals.ts). */
  generalBack?: boolean;
  /** Credits put by for its next General, out of reach of its other spending (aiGenerals.ts). */
  generalFund?: number;
  /** heroes:F6. No raid on the prison holding its General before this tick (aiPrisoners.ts). */
  rescueAt?: number;
  /** heroes:F4. The last tick it saw an enemy Spy: for GENERAL_AI_BOX_MEMORY after, it keeps its General boxed (aiGenerals.ts). */
  spySeenAt?: number;
  /** heroes:F4. The last tick it formed a box round its General, so it does not re-form one every decision. */
  boxAt?: number;
  // round6:C end.
  // round6:D begin. Formations and squads: optional AiMemory fields (its wave's squad).
  // round6:D end.
  // round7:structures begin. Strategic structures: optional AiMemory fields (aiStructures.ts).
  /** The last tick enemy artillery was seen within reach of home: the Bunker is manned until it has been quiet a while. */
  pressureAt?: number;
  // round7:structures end.
  /** The adaptive commander's counter-punch (aiStrength.ts, 2026-11-27): the enemy's army value, a minute apart, newest last. */
  foeValues?: number[];
  // round7:adaptive begin. The adaptive commander (aiAdapt.ts, fireline-round7-adaptive.md): what it
  // has seen of its enemies and the plan it follows. Absent: the commander has not adapted (the
  // setup's `adaptive` is off, Easy, a mission, or a save from before round 7).
  adapt?: AdaptMemory;
  // round7:adaptive end.
}

// round7:adaptive begin. The adaptive commander's memory (aiAdapt.ts).
/** The strategic plan an adaptive commander follows. */
export type AdaptPlan = 'direct' | 'flank' | 'raid' | 'expand' | 'siege';
/** An enemy unit the commander has seen: id, owner, composition class (ADAPT_CLASSES), worth in credits, tick last seen, where. */
export interface AdaptSighting {
  id: number;
  o: number;
  c: number;
  v: number;
  t: number;
  x: number;
  y: number;
}
/** An enemy structure the commander has seen: id, owner, kind, tick last seen, its centre. */
export interface AdaptSite {
  id: number;
  o: number;
  k: string;
  t: number;
  x: number;
  y: number;
}
export interface AdaptMemory {
  /** Tick of the last look round (every ADAPT_SAMPLE ticks). */
  at: number;
  /** Enemy units seen, newest sighting kept per unit; they fade with age and are forgotten when old. */
  seen: AdaptSighting[];
  /** Enemy structures seen. */
  sites: AdaptSite[];
  /** The composition it is answering, per class (ADAPT_CLASSES), moved gradually toward what it has seen. */
  lean: number[];
  plan: AdaptPlan;
  /** Tick the plan last changed. */
  planAt: number;
  /** The second staging point for a flank (tile centre), worked out when the plan turns to it; null for none. */
  flank: [number, number] | null;
  /** Where its recent waves were broken: x, y, tick; oldest first, at most four. */
  breaks: [number, number, number][];
  /** The wave's phase at the last decision, and where its middle was while it attacked. */
  phase: number;
  waveAt: [number, number];
  /** The last change it let side 0 read in the log, so the same news is never repeated. */
  told: string;
  /**
   * 2026-11-29, approach lanes: the lane chosen for a wave: [wave it serves, lane (-1, 0 or 1), x, y,
   * tick chosen (absent in the first build of lanes)].
   * Absent in older saves (read as none).
   */
  lane?: [number, number, number, number, number?] | null;
  /** The lanes of its recent waves, oldest first, at most four. Absent in older saves. */
  lanes?: number[];
  /** What a flank lane's wave goes for: [x, y, structure id]; null for the direct lane. Absent in older saves. */
  laneAim?: [number, number, number] | null;
}
// round7:adaptive end.

export interface GameState {
  version: 1;
  id: string;
  name: string;
  createdAt: number;
  seedText: string;
  rngSeed: number;
  difficulty: Difficulty;
  tick: number;
  /** One character per tile: g grass, d dirt, r rock, w water, t trees. Never changes. */
  tiles: string;
  /** Ore held by each tile, 0 for none. */
  ore: number[];
  /**
   * Map size in tiles. Every per-tile string and array (tiles, ore, explored) is mapW * mapH long.
   * Saves from before this field are 64 by 64 (migrateState fills it in). Never changes.
   */
  mapW: number;
  mapH: number;
  /**
   * Tiles side 0 (the human) has ever seen, one character each: '1' seen, '0' not. Side 0 sees
   * what its whole team sees. Computer sides see the whole map (a stated rule), so they need none.
   */
  explored: string;
  units: Unit[];
  buildings: Building[];
  /** One per side, indexed by Owner. Its length is the number of sides: 2, 3 or 4. */
  players: PlayerState[];
  /**
   * The team each side is on, indexed by Owner, one entry per side. Sides on the same team are
   * allies: they never target or splash each other and win or lose together. Two sides: [0, 1].
   * Free-for-all: side i on team i. Saves from before this field get the free-for-all default
   * (migrateState). Never changes during a battle. Read it through teamOf/isEnemy in sides.ts.
   */
  teams: number[];
  projectiles: Projectile[];
  effects: Effect[];
  /** One per side, indexed by Owner. Side 0's is used only when the computer plays it (autopilot). */
  ai: AiMemory[];
  /** When true the computer also plays side 0. Used by the test harness only. */
  autopilot: boolean;
  /**
   * Online battles (multiplayer-scope.md §4.5, lockstep): the sides other than 0 that a person plays.
   * The computer gives no orders for them, and each keeps its own explored map in `exploredBy`. Set only
   * at creation (NewGameOptions.humans). Absent: the computer plays every side but 0, as always.
   */
  humans?: Owner[];
  /**
   * The explored map of each side in `humans`, indexed by Owner, kept exactly as `explored` is for side
   * 0 (read both through exploredOf in state.ts). The array is replaced whole, never edited in place.
   */
  exploredBy?: (string | null)[];
  nextId: number;
  /**
   * Who won, once the battle is over. With teams, the lowest-numbered side of the winning team
   * (side 0 whenever the human's team won, even if side 0 itself was wiped out). Ask
   * `wonBy(s, owner)` in sides.ts rather than comparing this to a side.
   */
  winner: Owner | null;
  log: LogEntry[];
  /** Last tick each kind of warning was logged, so alarms do not flood the log. */
  alarms: Record<string, number>;
  /** Difficulty the computer plays side 0 with in the harness; defaults to s.difficulty. */
  autopilotDifficulty?: Difficulty;

  // ---- Skirmish setup (optional: absent on older saves and missions; read it through setupOf) ---
  /** How this skirmish was set up. Absent means LEGACY_SETUP: the original game. */
  setup?: SkirmishSetup;
  /** The map type actually generated (setup.map may say 'random'). Absent: the original map. */
  mapType?: MapType;
  /**
   * Top-left tile of each side's starting Command Yard, one per side. Absent: START_0 and START_1
   * (map.ts), which only a two-sided battle may rely on. Read it through startOf in sides.ts.
   */
  starts?: { x: number; y: number }[];

  // ---- Campaign (all optional: a skirmish has none of these) ------------------------------------
  /** The mission being played, with its objectives; null or absent in a skirmish. */
  mission?: MissionRuntime | null;
  /**
   * Commander perks applied to side 0 for this battle (the campaign's, and from round 6 a skirmish
   * doctrine General's). Sides 1 to 3 keep theirs in `sidePerks`. Read both through perksFor in specs.ts.
   */
  perks?: Perks;
  /**
   * Support powers per side: ticks until each is ready again (absent means not available). A
   * mission sets its own; a skirmish on advanced tech gets them from its structures (SKIRMISH_POWERS,
   * kept in step by syncSkirmishPowers in state.ts).
   */
  powers?: Partial<Record<SupportPower, number>>[];
  /** Kinds side 0 may queue in this battle; null or absent means everything. */
  allowed?: (BuildingKind | UnitKind)[] | null;
  /** Power cut for each side until this tick (spy on a generator), one entry per side. */
  blackoutUntil?: number[];
  /** Tiles revealed by a recon sweep until a tick: [centre x, centre y, radius, until], and in an online battle [..., side] for a side other than 0. */
  recon?: ([number, number, number, number] | [number, number, number, number, number])[];
  /**
   * Iron Domes standing: [centre x, centre y, radius, until, side, shots left]. Each brings down the
   * enemy shells, missiles and bombs falling inside it (support.ts). Absent until one is raised.
   */
  domes?: [number, number, number, number, number, number][];
  /**
   * Armour Command (round 11, armour.ts): anti-tank mines on the ground, and a Pioneer's progress
   * clearing one (`clear` ticks by side `by`). Absent until one is laid.
   */
  mines?: Mine[];
  /**
   * Armour Command (round 11, armour.ts): wrecks of vehicles that cost WRECK_MIN_COST or more, until
   * `until`, and a Pioneer's progress recovering one (`work` ticks by side `by`). Absent until one falls.
   */
  wrecks?: Wreck[];
  /** Armour Command (round 11, armour.ts): Smoke screens hanging: [centre x, centre y, radius, until, side]. */
  smokes?: [number, number, number, number, number][];
  /**
   * Naval Command (round 12, navalcommand.ts): sea mines in the water, and an enemy Minesweeper's
   * progress clearing one (`clear` ticks by side `by`). Absent until one is laid.
   */
  seaMines?: SeaMine[];
  // round7:fortification begin.
  /**
   * Counter-battery: firing positions revealed to a side's team until a tick: [x, y, radius, until,
   * side, shooter] (shooter 0 for a support power). Absent unless the Fortification line is in play.
   */
  reveals?: [number, number, number, number, number, number][];
  // round7:fortification end.
  /**
   * Double agent (spies.ts): what captured Spies gave up. [captor, the Spy's side, the wave he named
   * (AiMemory.wave's count when it forms), until]. Absent until a Spy is taken.
   */
  debriefs?: [number, number, number, number][];
  /** Prisoners held (prisoners.ts). Absent until someone is taken; replaced whole, never edited in place. */
  prisoners?: Prisoner[];
  /**
   * The Commando's remote charges (commandos.ts, fireline-heroes-design.md §1 C1). Absent until one is
   * planted; once there it stays (empty or not), so defusing orders keep their meaning. Each charge is
   * replaced, never changed in place.
   */
  charges?: Charge[];
  /**
   * heroes:E3. Structures booby-trapped by their own side's Engineer (engineers.ts). Absent until one is
   * rigged; each replaced, never changed in place.
   */
  rigs?: Rig[];
  /**
   * heroes:C2. Blown bridges (bridges.ts): the tile index of every bridge tile ('b') blown, ascending.
   * Read as ravine by occupancy and the route maps; the `tiles` string never changes. Absent until a
   * bridge is blown; replaced whole, never edited in place.
   */
  brokenBridges?: number[];
  /**
   * heroes:C5. The Commando's tripwires (commandos.ts). Absent until one is laid; replaced whole, never edited
   * in place.
   */
  traps?: Trap[];
  /**
   * Doctrine Generals' signature powers (doctrine.ts, setup.generalCommand): Last Stand, Iron Column
   * and Radar Jamming in force. Absent until one is called; replaced whole, never edited in place.
   */
  doctrineFx?: import('./doctrine').DoctrineFx[];
  /**
   * The Feint's phantom tanks (doctrine.ts): not units, so nothing counts them or fires at them.
   * Absent until a Feint is called. Copied one object deep by cloneState.
   */
  phantoms?: import('./doctrine').Phantom[];

  // ---- Round 5 (all optional: absent on older saves, missions and setups without them) ----------
  /** Neutral sites on the map (workstream D). Absent: none. Never present in a mission. */
  sites?: Site[];
  /** Hold victory (victory.ts): each side's points from the sites it has held. Absent: none scored. */
  holdScore?: number[];
  /** Grand War (grand.ts): the dominion clock. Absent in every other battle. */
  grand?: GrandState;

  // ---- Round 6 (all optional: absent on older saves, missions and setups without them) ----------
  /**
   * Perks for sides 1 to 3, by Owner (workstream C's doctrine Generals). Side 0's stay in `perks`,
   * so this never holds side 0 (migrateState drops it). Absent: none. Read through perksFor.
   */
  sidePerks?: Partial<Record<Owner, Perks>>;
  /** Squads moving in formation (workstream D). Absent: none. Read by nothing until workstream D. */
  squads?: Squad[];

  // ---- Battlefield events (2026-11-28; events.ts). Absent unless setup.events is on. ----------
  events?: import('./events').BattleEvents;

  // ---- Survival (2026-12-10; survival.ts). Absent unless setup.survival is on. ----------------
  survival?: import('./survival').SurvivalState;
  /** Replays (2026-12-10; replay.ts): the start and the orders. Absent unless the battle was created to record. */
  replay?: import('./replay').ReplayLog;
  /** The daily challenge (daily.ts): the UTC day this battle is the challenge for. Set by the server. */
  daily?: string;

  // ---- War for the Planet (optional: absent on every skirmish and mission) -----------------
  /** A battle generated from the planet war (fireline-planet-design.md, section 14). */
  planet?: PlanetBattle;

  // round7:review begin. The after-action review (fireline-round7-review.md): what the battle recorded.
  /**
   * Samples of every side every HISTORY_SAMPLE_TICKS and the battle's key events (src/sim/history.ts).
   * Created for every new battle; absent on saves from before it, which never start one. Read by
   * nothing in the battle itself: recording never changes play.
   */
  history?: BattleHistory;
  // round7:review end.
}

// round7:review begin. The after-action review: the recorded history, compact (src/sim/history.ts).
/**
 * Each series is a string of small integers (history.ts, encodeInts): income in tens of credits, other money in fifties,
 * counts as they are, ore control in thousandths. Read it through decodeHistory, never directly.
 */
export interface BattleHistory {
  v: 1;
  /** Ticks between samples. */
  every: number;
  /** Samples taken, at every, 2 * every, ... */
  n: number;
  /**
   * Per side, per stored column (history.ts, COLUMNS: credits, income, army, structures, losses and
   * kills packed together, power made, power used, ore): the encoded series.
   */
  s: string[][];
  /** Per side, per field of HISTORY_FIELDS: the last value stored (delta-encoded fields are stored against it). */
  last: number[][];
  /** Events, comma-separated, each "tick in base 36.side code argument" (history.ts, HistoryEvent). */
  ev: string;
  /** The kind names events refer to, by index: a dictionary built as the battle goes. */
  dict: string[];
  /** The tick the first event was left out to keep the record small (history.ts, EVENTS_SOFT). Absent: none was. */
  capped?: number;
  /**
   * Per side, running tallies since the last sample: [harvested at the last sample, other income,
   * lost by category (5), killed by category (5)]. Categories in HISTORY_CATS order.
   */
  acc: number[][];
  /** Per side, the unit kinds lost since the last sample, and what killed them: [victims, killers]. */
  win: [Record<string, number>, Record<string, number>][];
  /**
   * What has been seen, so new things are told apart: upgrades finished per side, each side's power
   * cooldowns, site owners, structure kinds built per side, and the tick of the last structure scan.
   * Absent until the first tick recorded (taken then, so a battle built in steps starts clean).
   */
  seen?: {
    up: number[];
    pw: Record<string, number>[];
    site: (number | null)[];
    kinds: string[][];
    scan: number;
    /** Per site, a bit for each side that has held it: only a side's first capture of a site is an event. */
    held?: number[];
  };
}
// round7:review end.

/** What a planet battle adds to a GameState. Every field is read only when `s.planet` is set. */
export interface PlanetBattle {
  battleId: number;
  /** At this tick, with no winner yet, the defending team wins. */
  timeLimit: number;
  /** The principal defender's seat: when it has no Command Yard left, the attacking team wins. */
  defenderSeat: Owner;
  /** Computer behaviour per seat (read by missionMode). */
  ai: AiMode[];
  /** Structures that stand for city buildings: [building id, city building id]. */
  city: [number, string][];
  /** Side 0's heroes that fell, with their xp. */
  fallen?: Partial<Record<HeroKind, number>>;
  /**
   * Side 0's support powers from Commander perks. Kept even without the structure that grants them
   * in a skirmish (syncSkirmishPowers leaves them be). Absent: none.
   */
  perkPowers?: SupportPower[];
  // round7:planet begin. Battle rules 3 (fireline-round7-planet.md): the war's links into the battle.
  /** Support powers from the war's neighbouring regions, by seat: kept without their structure; `uses` absent: unlimited. */
  support?: { seat: Owner; power: SupportPower; uses?: number }[];
  /** Reinforcement waves still to arrive: the seat, the tick, and the garrison's unit kinds. */
  reinforce?: { seat: Owner; at: number; units: UnitKind[] }[];
  // round7:planet end
}

/**
 * Round 6, workstream D: units moving together in a formation. The leader paths; the members keep
 * to the leader plus their slot. Ids are from s.nextId. migrateState keeps a well-formed one only.
 */
export interface Squad {
  id: number;
  /** The unit that paths for the squad (one of `members`). */
  leader: number;
  shape: FormationShape;
  /** Unit ids, the leader included. */
  members: number[];
  // round6:D begin. Formations and squads: optional Squad fields (facing, slot table, for instance).
  /** Which way the squad faces: 0 north, then clockwise in eighths to 7 north-west. */
  facing?: number;
  /** Where the squad was sent: its anchor, from which each member's slot is measured. */
  x?: number;
  y?: number;
  /** True when it was sent with an attack-move: its armed members fight on the way. */
  attack?: boolean;
  /** Tiles per tick: the slowest member's speed, which every member keeps to. */
  pace?: number;
  // round6:D end.
}

// ---- Missions --------------------------------------------------------------------------------

export type ObjectiveSpec =
  | { kind: 'destroyAll' }
  | { kind: 'destroy'; building: BuildingKind; count: number }
  | { kind: 'survive'; ticks: number }
  | { kind: 'keepAlive'; hero: HeroKind }
  | { kind: 'infiltrate'; building: BuildingKind }
  | { kind: 'capture'; building: BuildingKind }
  | { kind: 'reach'; who: HeroKind | 'any'; x: number; y: number; r: number }
  | {
      kind: 'holdZone';
      x: number;
      y: number;
      r: number;
      ticks: number;
      /** False (the default): progress pauses while the zone is contested. True: it drops to 0 whenever an enemy stands in it with none of ours. */
      reset?: boolean;
    }
  | { kind: 'harvest'; credits: number }
  | { kind: 'build'; building: BuildingKind; count: number }
  /** The mission's convoy (MissionSpec.convoy): done when `count` of its units are within `r` of (x, y); failed when fewer than `count` are left alive. */
  | { kind: 'escort'; x: number; y: number; r: number; count: number }
  /** Like destroy, and failed once the battle passes `ticks` with it not done. */
  | { kind: 'destroyWithin'; building: BuildingKind; count: number; ticks: number };

export interface ObjectiveRuntime {
  spec: ObjectiveSpec;
  /** Words shown to the player, e.g. "Destroy the enemy War Factory". */
  label: string;
  done: boolean;
  failed: boolean;
  /** 0..1 for the progress bar. */
  progress: number;
}

export interface SpawnSpec {
  owner: Owner;
  kind: UnitKind;
  count: number;
  x: number;
  y: number;
  /** What they do on arrival: attack-move to (tx, ty), or stand guard. */
  order: 'attackMove' | 'guard';
  tx?: number;
  ty?: number;
}

export type TriggerSpec =
  | { at: number; spawn: SpawnSpec; say?: string }
  | { afterObjective: number; spawn?: SpawnSpec; say?: string };

/** How the computer behaves in a mission. 'normal' is the skirmish commander. */
export type AiMode = 'normal' | 'defend' | 'raid' | 'passive';

export interface MissionSpec {
  id: string;
  /** 1-based position in the campaign. */
  order: number;
  title: string;
  /** Paragraphs read before the mission. */
  briefing: string[];
  /** One line for the campaign map. */
  summary: string;
  seed: string;
  difficulty: Difficulty;
  /**
   * This mission's own campaign Hard (campaign/difficulty.ts), where the general one is more than
   * it can bear: the commander's tier in place of one step up, and the multiplier on the enemy's
   * credits in place of Hard's. Anything not named is Hard as usual.
   */
  hard?: { tier?: Difficulty; enemyCredits?: number };
  player: {
    credits: number;
    /** Structures besides nothing at all; include 'hq' for a base mission. */
    structures: BuildingKind[];
    units: UnitKind[];
    /** Heroes the player brings, if the campaign has them unlocked. */
    heroes: HeroKind[];
  };
  enemy: {
    credits: number;
    /** 'full': a Command Yard that builds; 'outpost': these structures only, no Command Yard. */
    base: 'full' | 'outpost';
    structures: BuildingKind[];
    units: UnitKind[];
    ai: AiMode;
  };
  /** What side 0 may build or train. */
  tech: (BuildingKind | UnitKind)[];
  /** Research mode for this mission. Always 'classic': missions never use development lines. */
  research: 'classic';
  // round7:fortification: stated off by every campaign mission (the line needs development lines).
  fortification?: false;
  powers: SupportPower[];
  objectives: ObjectiveSpec[];
  /** Optional objectives: each one done earns a star (the mission itself earns the first). */
  bonus: ObjectiveSpec[];
  /** Lose if the primary objectives are not done by this tick. */
  timeLimit?: number;
  /** Major Kessel of the Combine (ace.ts, A4): when and where he arrives in this mission, and what he does. Absent: not here. */
  kessel?: { at: number; x: number; y: number; tx?: number; ty?: number; say: string };
  triggers: TriggerSpec[];
  rewards: { xp: number; unlockHeroes?: HeroKind[]; unlockTech?: (BuildingKind | UnitKind)[] };
  /** Side 0's convoy for an escort objective: placed at (x, y) and sent along `route` (queued moves). */
  convoy?: { kinds: UnitKind[]; x: number; y: number; route: { x: number; y: number }[] };
  /**
   * Structures grant support powers in this mission as they do in an advanced skirmish
   * (SKIRMISH_POWERS), for both sides; the computer side calls its barrage and missile when charged.
   */
  structurePowers?: boolean;
  /** heroes:E3. The enemy has rigged its first structure of this kind to blow (engineers.ts). */
  rigged?: BuildingKind;
}

export interface MissionRuntime {
  id: string;
  ai: AiMode;
  objectives: ObjectiveRuntime[];
  bonus: ObjectiveRuntime[];
  timeLimit: number | null;
  /** Indexes into the spec's triggers that have fired. */
  fired: number[];
  result: 'won' | 'lost' | null;
  /** Why it was lost, for the debrief. */
  lostBecause?: string;
  /** The spec's triggers, copied in so the battle can fire them without the mission list. */
  triggers?: TriggerSpec[];
  /** Heroes that fell in this battle, with the experience they had: out for the rest of it. */
  fallen?: Partial<Record<HeroKind, number>>;
  /** Ids of the convoy's units, set when the mission is built. */
  convoy?: number[];
  /** The convoy's way: where it started, then each point of its route. Escort progress is measured along it. */
  convoyRoute?: { x: number; y: number }[];
  /** Copied from the spec. Per side, the powers its structures currently grant (never one the mission gave at the start). */
  structurePowers?: SupportPower[][];
  /** The campaign difficulty this battle was built at; absent means Normal (and every older save). */
  level?: Difficulty;
  /** Spies (fireline-spies-design.md): kinds whose plans the Spy copied from an enemy Tech Centre. Absent: none. */
  stolen?: UnitKind[];
  /**
   * Major Kessel (ace.ts, A4): where and when he comes, how strong, and what has become of him in this battle.
   * Replaced whole, never edited in place (cloneState copies the mission shallowly). Absent: not in this mission.
   */
  kessel?: KesselRuntime;
}

/** Major Kessel in one mission (ace.ts, A4). */
export interface KesselRuntime {
  /** When he arrives, where, and (absent: he stands guard) where he attack-moves to. */
  at: number;
  x: number;
  y: number;
  tx?: number;
  ty?: number;
  say: string;
  level: number;
  marks: number;
  /** 'waiting' to arrive; on the 'field' as unit `id`; 'escaped' on foot; 'destroyed' on foot (killed or taken). */
  state: 'waiting' | 'field' | 'escaped' | 'destroyed';
  id?: number;
}

/** What the campaign layer is told when a mission ends. */
export interface MissionOutcome {
  missionId: string;
  won: boolean;
  /** 1 for winning, +1 per bonus objective done; 0 when lost. */
  stars: number;
  ticks: number;
  kills: number;
  losses: number;
  /** Experience each hero ended the battle with (level is derived), and whether it survived. */
  heroes: Partial<Record<HeroKind, { xp: number; alive: boolean; /** The Ace's kill marks, when she ended the battle standing with any. */ marks?: number }>>;
  /** Spies: kinds whose plans the Spy copied in this battle; the campaign keeps them on a win. */
  stolen?: UnitKind[];
  /** Major Kessel (A4): never beaten here, beaten in his tank (he got away), or destroyed on foot. Absent: not in this mission. */
  kessel?: 'unbeaten' | 'beaten' | 'destroyed';
}

/** Commander perks turned into numbers the simulation applies to side 0. */
export interface Perks {
  harvestMul: number;
  buildSpeedMul: number;
  costMul: number;
  unitHpMul: number;
  /** Shorter support power cooldowns. */
  powerCooldownMul: number;
  extraStartCredits: number;
}

/** Everything a mission needs from the campaign to set itself up. */
export interface MissionContext {
  id: string;
  name: string;
  createdAt: number;
  perks: Perks;
  /** Heroes brought into this mission and their carried-over xp. Wounded heroes start at half health. */
  heroes: Partial<Record<HeroKind, { xp: number; wounded: boolean; /** Hero talents (rules.ts), 'a'/'b'/'-' per tier. */ talents?: string; /** The Ace's kill marks (ace.ts). */ marks?: number }>>;
  /** Tech the campaign has unlocked so far, added to the mission's own list. */
  extraTech: (BuildingKind | UnitKind)[];
  extraPowers: SupportPower[];
  /** The campaign difficulty the spec was scaled to (campaign/difficulty.ts), kept on the battle. */
  level?: Difficulty;
  /** Major Kessel (A4): the missions he has got away from so far; null once he is destroyed. Absent: none yet. */
  kessel?: number | null;
}

export type GameAction =
  | { type: 'tick'; n?: number }
  /**
   * `formation` (round 6, workstream D): move as a squad in this shape. Absent: today's spread round
   * the point. Until workstream D handles it, a move that carries one is refused (the same state back).
   */
  | { type: 'move'; ids: number[]; x: number; y: number; attackMove?: boolean; queue?: boolean; formation?: FormationShape }
  // Advanced production (2026-11-22): start or cancel an Industry project at a Training Centre.
  | { type: 'project'; id: import('./rules').ProjectId }
  | { type: 'cancelProject' }
  | { type: 'attack'; ids: number[]; target: number; queue?: boolean }
  | { type: 'stance'; ids: number[]; stance: 'aggressive' | 'guard' | 'hold' }
  | { type: 'stop'; ids: number[] }
  /** Grand War diplomacy (grandDiplomacy.ts): propose a treaty to another power, or declare war on it. */
  | { type: 'diplomacy'; to: Owner; act: 'ceasefire' | 'pact' | 'alliance' | 'war' }
  /** Grand War trade (grandTrade.ts): open a route between two cities, or close one. */
  | { type: 'route'; from: number; to: number }
  | { type: 'unroute'; id: number }
  | { type: 'cargo'; id: number; cargo: import('./rules').Cargo | null }
  | { type: 'cancelSite'; id: number }
  /** Grand War diplomacy: answer a computer power's offer. */
  | { type: 'answer'; offer: number; accept: boolean }
  /** heroes:ransom. Grand War: offer (for one of ours) or ask (for one we hold) a ransom for prisoner `prisoner`, in credits or a ceasefire (ransom.ts). */
  | { type: 'ransom'; prisoner: number; terms: 'credits' | 'ceasefire' }
  /** heroes:ransom. Answer a standing ransom offer made to us. */
  | { type: 'ransomAnswer'; offer: number; accept: boolean }
  /** Return to base: aircraft to their Helipad (rearm, repair, stay parked), ships to their Naval Yard. */
  | { type: 'home'; ids: number[] }
  /** Standing orders (autoOrders.ts): recon aircraft scout the whole map, or armed units hunt the structures found. */
  | { type: 'auto'; ids: number[]; mode: 'scout' | 'hunt' }
  /** Dismisses units for good, nothing paid back (heroes, Generals and loaded carriers refused). */
  | { type: 'disband'; ids: number[] }
  | { type: 'harvest'; ids: number[]; tile?: number; refinery?: number }
  | { type: 'queue'; category: Category; kind: BuildingKind | UnitKind }
  | { type: 'cancel'; category: Category; kind: BuildingKind | UnitKind }
  | { type: 'place'; kind: BuildingKind; x: number; y: number }
  | { type: 'sell'; id: number }
  | { type: 'repair'; id: number }
  | { type: 'rally'; id: number; x: number; y: number }
  | { type: 'ability'; id: number; target?: number }
  // heroes:E4. The Engineer raises a sandbag line on his own ground at (x, y) (engineers.ts).
  | { type: 'fieldworks'; id: number; x: number; y: number }
  // heroes:E6. Sets off this side's rig on structure `id` while its Engineer lives (engineers.ts).
  | { type: 'detonateRig'; id: number }
  /** The Ace (ace.ts): start repainting her in the other colours (painted marks or plain), or stop a repaint under way. */
  | { type: 'paint'; id: number }
  /** The Ace's platoon (ace.ts, A3): these tanks (at most ACE_PLATOON_MAX) follow her; none breaks her platoon up. */
  | { type: 'platoon'; id: number; ids: number[] }
  /** The Ace in Overdrive (ace.ts, A5): ram the nearest enemy ground vehicle beside her, once per Overdrive. */
  | { type: 'ram'; id: number }
  /** The Ace on foot (ace.ts, A6): climb into the nearest of her side's tanks beside her. */
  | { type: 'wheel'; id: number }
  | { type: 'power'; power: SupportPower; x: number; y: number }
  | { type: 'research'; upgrade: UpgradeId }
  | { type: 'cancelResearch' }
  | { type: 'doctrine'; line: /* round7:fortification */ BattleLineId; branch: UpgradeId }
  // The era tree (eras.ts): choose the path at the next era's door.
  | { type: 'path'; path: import('./rules').PathId }
  | { type: 'loadout'; kind: UnitKind; modules: ModuleId[] }
  // round5:C begin. Engineering vehicles: deploying a Forward Base truck, packing up a Field Yard.
  | { type: 'deploy'; id: number }
  // Air war: infantry walk to a Troop Carrier and climb in; a Troop Carrier sets its infantry down.
  | { type: 'board'; ids: number[]; carrier: number }
  /** Round two: base these aircraft on an Aircraft Carrier, or back on a Helipad or Airfield, by id. */
  | { type: 'rebase'; ids: number[]; target: number }
  | { type: 'unload'; id: number }
  // Armour Command (round 11, armour.ts): Pioneers lay an anti-tank mine on the tile each stands on.
  | { type: 'layMine'; ids: number[] }
  // Naval Command (round 12, navalcommand.ts): Minesweepers lay a sea mine on the water tile each is on.
  | { type: 'laySeaMine'; ids: number[] }
  /** Online battles: a person gives up. Every structure and unit of their side falls at once (commands.ts). */
  | { type: 'surrender' }
  | { type: 'undeploy'; id: number }
  // round5:C end.
  // round6:D begin. Formations and squads: forming these units up where they stand, as a squad in
  // this shape (refused by the reducer's default until D handles it).
  // 'none' takes the units out of their squads, leaving their orders as they are.
  | { type: 'formation'; ids: number[]; shape: FormationShape | 'none' }
  // round6:D end.
  // round7:structures begin. Structure upgrades and strategic structures (structures.ts).
  /** Starts the work toward a structure's next level, paid at once. */
  | { type: 'upgradeStructure'; id: number }
  /** Stops it, refunded in full. */
  | { type: 'cancelUpgrade'; id: number }
  /** Infantry walk to a Fortified Bunker and go in. */
  | { type: 'garrison'; ids: number[]; bunker: number }
  /** Everyone inside a Bunker comes out. */
  | { type: 'ungarrison'; id: number }
  /** What a Decoy looks like to enemies. */
  | { type: 'disguise'; id: number; as: BuildingKind }
  // round7:structures end.
  /** heroes:F1. The field General's order to his units within GENERAL_ORDER_RANGE (generalOrders.ts). */
  | { type: 'generalOrder'; order: import('./rules').GeneralOrderKind }
  /** heroes:F5. The field General takes his post (in this structure, or his nearest Command Yard or Uplink in reach), or with building 0 leaves it. */
  | { type: 'generalPost'; building?: number }
  /** heroes:D2. Takes one of the two doctrine talents on offer (doctrineTalents.ts). */
  | { type: 'doctrineTalent'; talent: import('./doctrineTalents').DoctrineTalentId }
  /** heroes:F2. The field General's pick at a rank he has reached (generalRank.ts). */
  | { type: 'generalRank'; pick: import('./rules').GeneralTalent }
  /**
   * heroes:C2/E4/C5. A job at a map point (bridges.ts): 'bridge' blows an intact bridge (a Commando),
   * rebuilds a blown span (an Engineer hero or Pioneers) or defuses an enemy charge seen on it (infantry);
   * 'trap' lays a tripwire there (a Commando) or defuses an enemy one seen there (infantry).
   */
  | { type: 'task'; ids: number[]; x: number; y: number; act: 'bridge' | 'trap' }
  /** heroes:C3. The Commando paints a target at a point within PAINT_RANGE (commandos.ts). */
  | { type: 'mark'; id: number; x: number; y: number }
  ;

/** Armour Command (round 11, armour.ts): an anti-tank mine. */
export interface Mine {
  id: number;
  owner: Owner;
  x: number;
  y: number;
  /** Ticks an enemy Pioneer has spent clearing it, and whose. */
  clear?: number;
  by?: Owner;
}

/** Armour Command (round 11, armour.ts): what is left of a destroyed vehicle, for a Pioneer to recover. */
export interface Wreck {
  id: number;
  kind: UnitKind;
  owner: Owner;
  x: number;
  y: number;
  /** The tick it is gone by. */
  until: number;
  /** Ticks a Pioneer has spent recovering it, and whose. */
  work?: number;
  by?: Owner;
}

/** Naval Command (round 12, navalcommand.ts): a sea mine. */
export interface SeaMine {
  id: number;
  owner: Owner;
  x: number;
  y: number;
  /** Ticks an enemy Minesweeper has spent clearing it, and whose. */
  clear?: number;
  by?: Owner;
}
