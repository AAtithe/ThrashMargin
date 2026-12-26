import { brokenSet, brokenSig } from './bridges';
import { coverOf, danger, fund, queueStructure } from './aiAir';
import { airRoom, canDeck, deckLoad, doRebase, fuelMaxOf, fuelOn, isAir, parkAircraft } from './air';
import { airSlotsOf } from './rules';
import { canQueue, doAttack, doMove, doQueue } from './commands';
import { buildingCentre, dist, distToBuilding } from './grid';
import { isWalkable } from './map';
import { BUILDINGS, UNITS, hitsGround, type Difficulty, type Owner, type UnitKind } from './rules';
import { canRide, doBoard, doUnload, isStill } from './transport';
import { countBuildings, unlocked } from './state';
import type { Building, GameState, Unit } from './types';
import { airRoleOf } from './air';
import { buildingSpecOf, unitSpec, unitSpecOf } from './specs';

/**
 * Island and Expanse, round two (fireline-maps-island-expanse-2.md, section 6): the commander on a map
 * with no way across on foot. Its army is ferried: every transport it has (Heavy Lifters, Black Hawks,
 * Troop Carriers, Landing Craft) takes idle armed troops from home across to a landing ground near an
 * enemy structure on other ground, sets them down and sends them in, then goes home for the next load.
 * Troops set down stay in the fight there, sent at the nearest enemy structure on their ground whenever
 * they stand idle. It buys the transports it needs.
 *
 * Only the Island and the Expanse (splitMap types), and only while some enemy structure stands on ground
 * the commander's base does not: on every other map this returns before it reads or writes anything, so
 * every other battle plays exactly as before.
 */

/** Ticks a transport may take to reach the troops, then to load them, then to set them down, before the trip is given up. */
const MEET_TICKS = 900;
const BOARD_TICKS = 600;
const GO_TICKS = 2400;
/** Places a load must fill (or the transport's whole room, if smaller) before it sets out. */
const MIN_LOAD = 4;
/** Tiles from the target structure, toward home, where the troops are set down. */
const LZ_OFF = 9;
/** Tiles from the first rider within which the rest of a load is taken. */
const LOAD_SPREAD = 12;
/** Ticks the commander waits for most of its transports to be home before it sends what it has. */
const FERRY_PATIENCE = 1800;

/** Walkable ground labelled by body, four ways (0 off the ground), for the last few maps. */
const lands: { tiles: string; w: number; broken: string; label: Int32Array }[] = [];
export function landLabels(s: Pick<GameState, 'tiles' | 'mapW' | 'mapH' | 'brokenBridges'>): Int32Array {
  // heroes:C2. A blown bridge (bridges.ts) is no way across: its tiles are off the ground.
  const broken = brokenSig(s);
  const gone = brokenSet(s);
  for (const l of lands) if (l.tiles === s.tiles && l.w === s.mapW && l.broken === broken) return l.label;
  const W = s.mapW;
  const N = W * s.mapH;
  const label = new Int32Array(N);
  let next = 0;
  const q: number[] = [];
  for (let k = 0; k < N; k++) {
    if (label[k] || !isWalkable(s.tiles[k]) || gone?.has(k)) continue;
    next++;
    label[k] = next;
    q.push(k);
    while (q.length) {
      const c = q.pop()!;
      const x = c % W;
      for (const n of [x > 0 ? c - 1 : -1, x < W - 1 ? c + 1 : -1, c - W, c + W]) {
        if (n < 0 || n >= N || label[n] || !isWalkable(s.tiles[n]) || gone?.has(n)) continue;
        label[n] = next;
        q.push(n);
      }
    }
  }
  lands.push({ tiles: s.tiles, w: W, broken, label });
  if (lands.length > 3) lands.shift();
  return label;
}

/** The body of ground under (x, y), or under the nearest walkable tile within 3 (a structure's centre may sit on rock at its edge). */
export function landAt(s: GameState, x: number, y: number): number {
  const label = landLabels(s);
  const W = s.mapW;
  const fx = Math.floor(x);
  const fy = Math.floor(y);
  for (let r = 0; r <= 3; r++)
    for (let dy = -r; dy <= r; dy++)
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const tx = fx + dx;
        const ty = fy + dy;
        if (tx < 0 || ty < 0 || tx >= W || ty >= s.mapH) continue;
        const l = label[ty * W + tx];
        if (l) return l;
      }
  return 0;
}
const landOfBuilding = (s: GameState, b: Building): number => {
  const c = buildingCentre(b);
  return landAt(s, c.x, c.y);
};

/** Whether this battle's commander ferries at all: an Island or Expanse skirmish. */
export const ferryMap = (s: GameState): boolean => (s.mapType === 'island' || s.mapType === 'expanse') && !s.mission && !s.planet && !!s.setup;

/** A transport: anything that carries troops, by air or by sea. */
const isTransport = (u: Unit): boolean => (UNITS[u.kind].carries ?? 0) > 0 && (isAir(u) || UNITS[u.kind].category === 'naval');
const room = (u: Unit): number => UNITS[u.kind].carries ?? 0;
const slots = (u: Unit): number => (UNITS[u.kind].category === 'vehicle' ? 2 : 1);

/** Transports to keep, by difficulty: Heavy Lifters and Black Hawks on the Expanse, Black Hawks on the Island (its Landing Craft come from the naval plan). */
const WANT: Record<'island' | 'expanse', Record<Difficulty, [number, number]>> = {
  expanse: { easy: [1, 0], normal: [2, 1], hard: [3, 2], brutal: [4, 2] },
  // The Island keeps a Heavy Lifter from Hard: without one (Landing Craft alone) two Hard battles in three ran past the hour.
  island: { easy: [0, 0], normal: [0, 1], hard: [1, 1], brutal: [1, 2] },
};

/**
 * The commander's ferrying, once a decision. `busy` holds troops other plans have (waves still forming
 * aside: a wave on a split map walks to its own shore and waits, and is taken from there).
 */
export function ferryPlan(s: GameState, owner: Owner, home: { x: number; y: number }, enemy: Building[], foes: Unit[], diff: Difficulty, busy: Set<number>): void {
  if (!ferryMap(s) || !enemy.length) return;
  const mine = landAt(s, home.x, home.y);
  const across = enemy.filter(b => landOfBuilding(s, b) !== mine);
  const mem = s.ai[owner];
  if (!across.length && !mem.ferries?.length && !mem.landed?.length) return;
  buyTransports(s, owner, diff);
  const units = s.units.filter(u => u.owner === owner && u.hp > 0);
  const byId = new Map(units.map(u => [u.id, u]));
  // 1. Trips under way.
  const trips: NonNullable<typeof mem.ferries> = [];
  let landed = (mem.landed ?? []).filter(id => byId.has(id));
  for (const t of mem.ferries ?? []) {
    const c = byId.get(t.craft);
    if (!c) continue;
    const aboard = c.carried?.length ?? 0;
    const age = s.tick - t.since;
    if (t.phase === 'meet') {
      if (isStill(s, c) || (UNITS[c.kind].category === 'naval' && c.order.type === 'idle')) {
        const riders = t.ids.filter(id => byId.has(id) && canRide(byId.get(id)!, c));
        if (!riders.length) {
          home1(s, owner, c, home);
          continue;
        }
        doBoard(s, owner, riders, c.id);
        trips.push({ ...t, ids: riders, phase: 'board', since: s.tick });
      } else if (age > MEET_TICKS) home1(s, owner, c, home);
      else trips.push(t);
      continue;
    }
    if (t.phase === 'board') {
      // Riders whose walk was cut short (another order, or arriving before the craft settled) are sent again.
      const lapsed = t.ids.filter(id => {
        const u = byId.get(id);
        return !!u && u.boarding !== c.id && !u.engage && dist(u.x, u.y, c.x, c.y) < 16 && canRide(u, c);
      });
      if (lapsed.length && age < BOARD_TICKS && isStill(s, c)) doBoard(s, owner, lapsed, c.id);
      const walking = t.ids.filter(id => byId.get(id)?.boarding === c.id).length;
      const late = age > BOARD_TICKS;
      if (aboard > 0 && (walking === 0 || late)) {
        doMove(s, owner, [c.id], t.x, t.y, false);
        doUnload(s, owner, c.id);
        trips.push({ ...t, ids: t.ids.slice(), phase: 'go', since: s.tick });
      } else if (walking === 0 || late) home1(s, owner, c, home);
      else trips.push(t);
      continue;
    }
    // Going: once they are out, they go in, and the transport goes home.
    if (aboard === 0) {
      const out = t.ids.filter(id => byId.has(id));
      const tgt = s.buildings.find(b => b.id === t.target && b.hp > 0);
      if (out.length) {
        if (tgt) doAttack(s, owner, out, tgt.id);
        else doMove(s, owner, out, t.x, t.y, true);
        landed = landed.concat(out.filter(id => !landed.includes(id)));
      }
      home1(s, owner, c, home);
    } else if (age > GO_TICKS) {
      if (!c.drop) doUnload(s, owner, c.id);
      home1(s, owner, c, home);
    } else trips.push(t);
  }
  // 2. Troops already across: idle ones go for the nearest enemy structure on their ground.
  for (const id of landed) {
    const u = byId.get(id)!;
    if (u.order.type !== 'idle' || u.engage) continue;
    const here = landAt(s, u.x, u.y);
    if (here === mine) continue;
    let best: Building | null = null;
    let bestD = Infinity;
    for (const b of enemy) {
      if (landOfBuilding(s, b) !== here) continue;
      const c = buildingCentre(b);
      const d = dist(u.x, u.y, c.x, c.y);
      if (d < bestD) {
        bestD = d;
        best = b;
      }
    }
    if (best) doAttack(s, owner, [u.id], best.id);
  }
  landed = landed.filter(id => landAt(s, byId.get(id)!.x, byId.get(id)!.y) !== mine);
  // 3. A new trip: a free transport, a load of idle troops at home, and a target across.
  const using = new Set<number>([...trips.map(t => t.craft), mem.airlift?.carrier ?? 0, mem.landing?.craft ?? 0]);
  const riding = new Set<number>([...busy, ...trips.flatMap(t => t.ids), ...landed, ...(mem.airlift?.ids ?? []), ...(mem.landing?.ids ?? [])]);
  const free = units.filter(u => isTransport(u) && !using.has(u.id) && !u.carried?.length && (isAir(u) ? isStill(s, u) : u.order.type === 'idle'));
  // The whole lift goes together: every free transport at once, once most of them are home and the
  // troops fill most of them, or after FERRY_PATIENCE with whatever fills one. One at a time, each
  // landing was a handful against a whole base and was lost.
  const all = units.filter(isTransport);
  const freeRoom = free.reduce((a, u) => a + room(u), 0);
  const allRoom = all.reduce((a, u) => a + room(u), 0);
  if (across.length && free.length) {
    const pool = units
      .filter(u => !riding.has(u.id) && !isTransport(u) && canRide(u) && unitSpecOf(s, u).weapon && hitsGround(unitSpecOf(s, u).weapon!))
      // Idle, or as far as they can walk toward an order they cannot reach (a wave sent at the enemy stands at
      // its own shore or wall with its attack-move order still on and nowhere left to walk).
      .filter(u => !u.engage && landAt(s, u.x, u.y) === mine && (u.order.type === 'idle' || stranded(s, u, mine)));
    const poolSlots = pool.reduce((a, u) => a + slots(u), 0);
    const waited = s.tick - (mem.ferryAt ?? 0) > FERRY_PATIENCE;
    const go = (freeRoom >= allRoom * 0.75 && poolSlots >= freeRoom * 0.6) || (waited && poolSlots >= MIN_LOAD);
    if (go) {
      const taken = new Set<number>();
      let launched = 0;
      for (const c of free.sort((a, b) => room(b) - room(a) || a.id - b.id)) {
        const load: Unit[] = [];
        let used = 0;
        // A load that stands together: the rider nearest the craft, and those nearest it, within LOAD_SPREAD.
        const fit = pool.filter(v => !taken.has(v.id) && canRide(v, c));
        if (!fit.length) continue;
        const first = fit.reduce((a, v) => (dist(v.x, v.y, c.x, c.y) < dist(a.x, a.y, c.x, c.y) || (dist(v.x, v.y, c.x, c.y) === dist(a.x, a.y, c.x, c.y) && v.id < a.id) ? v : a));
        for (const u of fit.filter(v => dist(v.x, v.y, first.x, first.y) <= LOAD_SPREAD).sort((a, b) => dist(a.x, a.y, first.x, first.y) - dist(b.x, b.y, first.x, first.y) || a.id - b.id)) {
          if (used + slots(u) > room(c)) continue;
          load.push(u);
          used += slots(u);
        }
        if (used < Math.min(MIN_LOAD, room(c))) continue;
        const aim = pickTarget(s, owner, across, enemy, foes, home, isAir(c));
        if (!aim) continue;
        // Where they meet: on the ground the first rider stands on, so every rider can walk to the craft.
        const cx = Math.floor(first.x) + 0.5;
        const cy = Math.floor(first.y) + 0.5;
        const meet = isAir(c) ? { x: cx, y: cy } : seaBeside(s, cx, cy, mine, 10);
        if (!meet) continue;
        for (const u of load) taken.add(u.id);
        // Spread a little round the landing ground, so the loads come down side by side.
        const off = launched * 1.5;
        doMove(s, owner, [c.id], meet.x, meet.y, false);
        // Gathered round the meeting point meanwhile, so they are close when it arrives.
        doMove(s, owner, load.map(u => u.id), cx, cy, false);
        trips.push({ craft: c.id, ids: load.map(u => u.id), x: aim.x + (launched % 2 ? off : -off), y: aim.y, target: aim.target, phase: 'meet', since: s.tick });
        launched++;
      }
      if (launched) mem.ferryAt = s.tick;
    }
  }
  // Replaced, never changed in place: the memory is copied shallowly between states.
  mem.ferries = trips;
  mem.landed = landed;
  // Troops on a trip or set down across are the ferry's, no longer a wave's: the wave would call them back.
  const ferried = new Set([...trips.flatMap(t => t.ids), ...landed]);
  if (mem.waveIds.some(id => ferried.has(id))) mem.waveIds = mem.waveIds.filter(id => !ferried.has(id));
}

/** A unit sent somewhere its feet cannot take it: a move or attack-move to other ground, or an attack on something there. */
function stranded(s: GameState, u: Unit, mine: number): boolean {
  const o = u.order;
  if (o.type === 'move' || o.type === 'attackMove') return landAt(s, o.x, o.y) !== mine;
  if (o.type === 'attack') {
    const b = s.buildings.find(x => x.id === o.target);
    if (b) return landOfBuilding(s, b) !== mine;
    const t = s.units.find(x => x.id === o.target);
    return !!t && !isAir(t) && UNITS[t.kind].category !== 'naval' && landAt(s, t.x, t.y) !== mine;
  }
  return false;
}

/** The transports this side's ferries are using, for the other plans to leave alone. */
export function ferryCraft(s: GameState, owner: Owner): Set<number> {
  return new Set((s.ai[owner]?.ferries ?? []).map(t => t.craft));
}

/** A transport's trip ends: home to its pad, or (a ship) back toward the base. */
function home1(s: GameState, owner: Owner, c: Unit, home: { x: number; y: number }): void {
  if (c.carried?.length && !c.drop) doUnload(s, owner, c.id);
  if (isAir(c)) parkAircraft(s, c);
  else {
    const land = landAt(s, home.x, home.y);
    const p = seaBeside(s, home.x, home.y, land, 14);
    if (p) doMove(s, owner, [c.id], p.x, p.y, false);
  }
}

/**
 * Where to land and what to attack: the enemy structure on other ground that the fewest anti-air guns
 * cover (refineries and producers first), and a landing ground LZ_OFF tiles short of it toward home on
 * its own ground (by air), or the open water beside its shore nearest it (by sea; the troops are set
 * down on the beach).
 */
function pickTarget(s: GameState, owner: Owner, across: Building[], enemy: Building[], foes: Unit[], home: { x: number; y: number }, air: boolean): { x: number; y: number; target: number } | null {
  const cover = coverOf(s, enemy, foes);
  const weight = (b: Building) => (b.kind === 'refinery' || b.kind === 'factory' || b.kind === 'barracks' ? 0 : b.kind === 'hq' ? 2 : 1);
  let best: { x: number; y: number; target: number } | null = null;
  let bestScore = Infinity;
  for (const b of across) {
    if (!BUILDINGS[b.kind]) continue;
    const land = landOfBuilding(s, b);
    const c = buildingCentre(b);
    const d = dist(home.x, home.y, c.x, c.y) || 1;
    let p: { x: number; y: number } | null;
    if (air) {
      p = groundNear(s, c.x + ((home.x - c.x) / d) * LZ_OFF, c.y + ((home.y - c.y) / d) * LZ_OFF, land, 6);
    } else p = seaBeside(s, c.x, c.y, land, 16);
    if (!p) continue;
    // Guns that would meet the landing: anti-air over the craft, and the defences in reach of the ground.
    let guns = 0;
    for (const e of enemy) {
      const w = buildingSpecOf(s, e).weapon;
      if (w && hitsGround(w) && distToBuilding(p.x, p.y, e) <= w.range + 2) guns++;
    }
    const score = (air ? danger(cover, p.x, p.y) * 10 : 0) + guns * 12 + weight(b) * 4 + dist(p.x, p.y, c.x, c.y) * 0.4 + d * 0.02;
    if (score < bestScore) {
      bestScore = score;
      best = { x: p.x, y: p.y, target: b.id };
    }
  }
  void owner;
  return best;
}

/** The walkable tile of ground `land` nearest (x, y) within r, as its centre. */
function groundNear(s: GameState, x: number, y: number, land: number, r: number): { x: number; y: number } | null {
  const label = landLabels(s);
  const W = s.mapW;
  let best: { x: number; y: number } | null = null;
  let bestD = Infinity;
  for (let ty = Math.floor(y - r); ty <= Math.ceil(y + r); ty++)
    for (let tx = Math.floor(x - r); tx <= Math.ceil(x + r); tx++) {
      if (tx < 1 || ty < 1 || tx >= W - 1 || ty >= s.mapH - 1 || label[ty * W + tx] !== land) continue;
      const d = dist(tx + 0.5, ty + 0.5, x, y);
      if (d < bestD) {
        bestD = d;
        best = { x: tx + 0.5, y: ty + 0.5 };
      }
    }
  return best;
}

/** The open-water tile beside ground `land` (a tile of it within two) nearest (x, y), within r: where a ship loads or lands troops. */
function seaBeside(s: GameState, x: number, y: number, land: number, r: number): { x: number; y: number } | null {
  const label = landLabels(s);
  const W = s.mapW;
  let best: { x: number; y: number } | null = null;
  let bestD = Infinity;
  for (let ty = Math.floor(y - r); ty <= Math.ceil(y + r); ty++)
    for (let tx = Math.floor(x - r); tx <= Math.ceil(x + r); tx++) {
      if (tx < 1 || ty < 1 || tx >= W - 1 || ty >= s.mapH - 1 || s.tiles[ty * W + tx] !== 'w') continue;
      let shore = false;
      for (let dy = -2; dy <= 2 && !shore; dy++) for (let dx = -2; dx <= 2 && !shore; dx++) if (label[(ty + dy) * W + tx + dx] === land) shore = true;
      if (!shore) continue;
      const d = dist(tx + 0.5, ty + 0.5, x, y);
      if (d < bestD) {
        bestD = d;
        best = { x: tx + 0.5, y: ty + 0.5 };
      }
    }
  return best;
}

/** Keeps the transports the map wants (WANT): a Helipad first, then a Heavy Lifter or a Black Hawk at a time. */
function buyTransports(s: GameState, owner: Owner, diff: Difficulty): void {
  const map = s.mapType === 'expanse' ? 'expanse' : 'island';
  const [lifters, hawks] = WANT[map][diff] ?? WANT[map].normal;
  if (!lifters && !hawks) return;
  const p = s.players[owner];
  const have = (k: UnitKind) => s.units.filter(u => u.owner === owner && u.kind === k).length + p.queues.air.filter(q => q.kind === k).length;
  if (countBuildings(s, owner, 'factory') < 1 || countBuildings(s, owner, 'refinery') < 1) return;
  if (countBuildings(s, owner, 'helipad') < 1) {
    queueStructure(s, owner, 'helipad');
    return;
  }
  for (const [kind, want] of [['lifter', lifters], ['blackhawk', hawks]] as [UnitKind, number][]) {
    if (have(kind) >= want || !unlocked(s, owner, kind)) continue;
    const cost = unitSpec(s, owner, kind).cost;
    // No room on the Helipads (a Heavy Lifter takes a whole one): another one, first.
    if (airRoomShort(s, owner, kind)) {
      queueStructure(s, owner, 'helipad');
      return;
    }
    // Saved up for, as the air plan saves (fund takes back units not yet started), then queued.
    if (fund(s, owner, cost) && canQueue(s, owner, 'air', kind)) doQueue(s, owner, 'air', kind);
    return;
  }
}

/**
 * Round two, the Island's carriers (section 6): on Normal and harder, once there is a Naval Yard and a Tech
 * Centre, one Aircraft Carrier; Gunships and Bombers parked at home are based on it, up to its deck, and it
 * keeps station in the open sea a little past half way to the enemy base, so their fuel reaches the far
 * shore. Only where aircraft carry fuel (fuelOn): a no-op on every other map.
 */
export function carrierPlan(s: GameState, owner: Owner, home: { x: number; y: number }, enemyHome: { x: number; y: number }, diff: Difficulty): void {
  if (!fuelOn(s) || diff === 'easy' || s.mission || s.planet) return;
  const p = s.players[owner];
  const ships = s.units.filter(u => u.owner === owner && u.kind === 'aircraftcarrier' && u.hp > 0);
  const queued = p.queues.naval?.some(q => q.kind === 'aircraftcarrier') ?? false;
  if (!ships.length) {
    if (!queued && countBuildings(s, owner, 'shipyard') > 0) {
      if (countBuildings(s, owner, 'techcentre') < 1) queueStructure(s, owner, 'techcentre');
      else if (unlocked(s, owner, 'aircraftcarrier') && fund(s, owner, unitSpec(s, owner, 'aircraftcarrier').cost) && canQueue(s, owner, 'naval', 'aircraftcarrier')) doQueue(s, owner, 'naval', 'aircraftcarrier');
    }
    return;
  }
  const c = ships[0];
  // Station: open water about 55% of the way to the enemy base.
  const sx = home.x + (enemyHome.x - home.x) * 0.55;
  const sy = home.y + (enemyHome.y - home.y) * 0.55;
  if (c.order.type === 'idle' && dist(c.x, c.y, sx, sy) > 6) {
    const spot = openSea(s, sx, sy, 12);
    if (spot) doMove(s, owner, [c.id], spot.x, spot.y, false);
  }
  // Its deck: strike aircraft parked full at home, until it is full.
  const room = (UNITS.aircraftcarrier.deck ?? 0) - deckLoad(s, c.id);
  if (room <= 0) return;
  const parked = s.units.filter(u => u.owner === owner && isAir(u) && canDeck(u.kind) && !u.deck && u.order.type === 'rearm' && u.parked && (airRoleOf(u) === 'strafe' || airRoleOf(u) === 'bomb') && (u.fuel ?? 0) >= fuelMaxOf(s, u));
  const pick = parked.sort((a, b) => a.id - b.id).slice(0, room).map(u => u.id);
  if (pick.length) doRebase(s, owner, pick, c.id);
}

/** The open-water tile nearest (x, y) within r with water all round it (two tiles each way): room for a large ship. */
function openSea(s: GameState, x: number, y: number, r: number): { x: number; y: number } | null {
  const W = s.mapW;
  let best: { x: number; y: number } | null = null;
  let bestD = Infinity;
  for (let ty = Math.floor(y - r); ty <= Math.ceil(y + r); ty++)
    for (let tx = Math.floor(x - r); tx <= Math.ceil(x + r); tx++) {
      if (tx < 2 || ty < 2 || tx >= W - 2 || ty >= s.mapH - 2) continue;
      let open = true;
      for (let dy = -2; dy <= 2 && open; dy++) for (let dx = -2; dx <= 2 && open; dx++) if (s.tiles[(ty + dy) * W + tx + dx] !== 'w') open = false;
      if (!open) continue;
      const d = dist(tx + 0.5, ty + 0.5, x, y);
      if (d < bestD) {
        bestD = d;
        best = { x: tx + 0.5, y: ty + 0.5 };
      }
    }
  return best;
}

/**
 * Round two: whether an aircraft of this side can strike (x, y) and get back, where fuel counts: some
 * place of its side to land (a pad, an Airfield or a carrier) lies within STRIKE_REACH of a full tank's
 * range of it. Always true where it does not (fuelOn false).
 */
export function inFuelReach(s: GameState, owner: Owner, x: number, y: number): boolean {
  if (!fuelOn(s)) return true;
  const reach = STRIKE_REACH * fuelMaxOf(s, { kind: 'gunship', owner } as Unit);
  for (const b of s.buildings) if (b.owner === owner && b.hp > 0 && (b.kind === 'helipad' || b.kind === 'airfield')) {
    const c = buildingCentre(b);
    if (dist(c.x, c.y, x, y) <= reach) return true;
  }
  for (const u of s.units) if (u.owner === owner && u.hp > 0 && UNITS[u.kind].deck && dist(u.x, u.y, x, y) <= reach) return true;
  return false;
}
/** The share of a full tank a strike may fly out: a little under half, so it comes home with fuel in hand. */
const STRIKE_REACH = 0.42;

/** Whether the Helipads lack the room this aircraft needs (and nothing else stops it). */
const airRoomShort = (s: GameState, owner: Owner, kind: UnitKind): boolean => airRoom(s, owner) < airSlotsOf(kind);
