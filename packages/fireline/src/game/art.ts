import type { BuildingKind, Owner, UnitKind } from '../sim/rules';
// round5:D. Neutral sites and tier three (fireline-round5-design.md, workstream D).
import type { SiteKind } from '../sim/rules';
import type { Building, GameState } from '../sim/types';
import { BUILDINGS, SITES as SITE_SPECS, SUPPLY_LINK_RANGE } from '../sim/rules';
import { townGarrisonMax } from '../sim/grand';
import { ART, TEAM } from '../theme';

/**
 * Every unit and structure, drawn with canvas paths. No image files: the same functions draw the
 * battlefield and the build menu's icons, at any scale and in either team's colours.
 *
 * Conventions: (x, y) is the centre of a unit, or the top-left of a structure, in pixels at
 * scale 1 where a tile is TILE pixels. Angles are radians, 0 pointing east.
 *
 * Light always comes from the top left of the screen, whatever way a vehicle faces: shading on a
 * rotated hull or turret is computed against the world light direction (litGrad), and shadows
 * fall down and to the right. Damage (pose.hp) is drawn onto the art itself: scorching from 70%,
 * broken panels and sparks below 50%, heavy damage and embers below 25%.
 *
 * Animation is a pure function of pose.t, so nothing here keeps state between frames.
 */

export const TILE = 32;
/** How high aircraft are drawn above their shadow, in tiles. Picking aims at the drawn body. */
export const AIR_LIFT = 0.55;

type Ctx = CanvasRenderingContext2D;
type Team = (typeof TEAM)[Owner];

const TAU = Math.PI * 2;

/** The globalAlpha the caller drew with (the placement ghost draws at 0.55); every fade multiplies it. */
let baseAlpha = 1;
function alpha(ctx: Ctx, a: number) {
  ctx.globalAlpha = baseAlpha * a;
}

const frac = (v: number) => v - Math.floor(v);
const clamp01 = (v: number | undefined, d: number) => (v === undefined || Number.isNaN(v) ? d : Math.max(0, Math.min(1, v)));

function hash(n: number): number {
  let h = (n * 374761393) ^ 0x5bd1e995;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function rrect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function circle(ctx: Ctx, x: number, y: number, r: number) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
}

/**
 * A gradient lit from the world's top left, for a frame rotated by `ang`: the world direction
 * (1, 1) seen from inside the rotated frame is that vector rotated by -ang.
 */
function litGrad(ctx: Ctx, ang: number, r: number, light: string, dark: string) {
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  const dx = (c + s) * 0.7071 * r;
  const dy = (c - s) * 0.7071 * r;
  const g = ctx.createLinearGradient(-dx, -dy, dx, dy);
  g.addColorStop(0, light);
  g.addColorStop(1, dark);
  return g;
}

/**
 * A small team mark with a bar across it: Meridian's a diamond, the Combine's an inverted triangle,
 * the Verdant Front's a disc and the Ochre Legion's a square (TEAM[owner].mark).
 */
function emblem(ctx: Ctx, team: Team, x: number, y: number, s: number) {
  ctx.fillStyle = team.light;
  ctx.beginPath();
  if (team.mark === 'diamond') {
    ctx.moveTo(x, y - s);
    ctx.lineTo(x + s * 0.8, y);
    ctx.lineTo(x, y + s);
    ctx.lineTo(x - s * 0.8, y);
  } else if (team.mark === 'circle') {
    ctx.arc(x, y, s * 0.85, 0, TAU);
  } else if (team.mark === 'square') {
    ctx.rect(x - s * 0.75, y - s * 0.75, s * 1.5, s * 1.5);
  } else {
    ctx.moveTo(x - s, y - s * 0.7);
    ctx.lineTo(x + s, y - s * 0.7);
    ctx.lineTo(x, y + s * 0.9);
  }
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = team.dark;
  ctx.fillRect(x - s * 0.35, y - s * 0.12, s * 0.7, s * 0.24);
}

/** Sparks spitting from a point, flickering on pose.t. */
function sparks(ctx: Ctx, x: number, y: number, t: number, n: number, seed: number) {
  for (let i = 0; i < n; i++) {
    const ph = frac(t * 2.1 + i * 0.37 + seed * 0.61);
    if (ph > 0.5) continue;
    const a = i * 2.4 + seed;
    const d = ph * 8;
    alpha(ctx, 1 - ph * 1.8);
    ctx.fillStyle = ph < 0.18 ? '#fff4c2' : '#ffae3c';
    ctx.fillRect(x + Math.cos(a) * d - 0.6, y + Math.sin(a) * d * 0.6 - ph * 4 - 0.6, 1.3, 1.3);
  }
  alpha(ctx, 1);
}

function scorch(ctx: Ctx, x: number, y: number, r: number, a = 0.6) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, `rgba(18,13,9,${a})`);
  g.addColorStop(0.6, `rgba(30,22,14,${a * 0.5})`);
  g.addColorStop(1, 'rgba(30,22,14,0)');
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
}

/**
 * A hole broken through a roof: shards of tile thrown round it, the dark loft, the rafters and
 * battens showing through (one of them snapped and charred), the broken edge catching the light.
 */
function brokenRoof(ctx: Ctx, x: number, y: number, r: number, seed: number) {
  scorch(ctx, x + r * 0.3, y + r * 0.3, r * 2.2, 0.5);
  // Shards scattered round the hole.
  ctx.fillStyle = 'rgba(110,50,28,0.85)';
  ctx.beginPath();
  for (let k = 0; k < 9; k++) {
    const a = hash(seed * 5 + k) * TAU;
    const d = r * (1.1 + hash(seed * 7 + k) * 0.9);
    ctx.rect(x + Math.cos(a) * d - 0.7, y + Math.sin(a) * d - 0.5, 1.4, 1);
  }
  ctx.fill();
  const outline = () => {
    ctx.beginPath();
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * TAU + hash(seed + k) * 0.5;
      const d = r * (0.6 + hash(seed * 3 + k) * 0.45);
      const px = x + Math.cos(a) * d;
      const py = y + Math.sin(a) * d;
      if (k) ctx.lineTo(px, py);
      else ctx.moveTo(px, py);
    }
    ctx.closePath();
  };
  outline();
  ctx.fillStyle = '#1c1612';
  ctx.fill();
  // Rafters and battens inside it.
  ctx.save();
  outline();
  ctx.clip();
  const across = hash(seed * 11) > 0.5;
  ctx.strokeStyle = BS.timber.light;
  ctx.lineWidth = Math.max(0.8, r * 0.22);
  ctx.beginPath();
  for (let k = -1; k <= 1; k++) {
    const o = k * r * 0.7;
    if (across) {
      ctx.moveTo(x + o, y - r);
      ctx.lineTo(x + o, k === 1 ? y - r * 0.1 : y + r);
    } else {
      ctx.moveTo(x - r, y + o);
      ctx.lineTo(k === 1 ? x + r * 0.1 : x + r, y + o);
    }
  }
  ctx.stroke();
  ctx.strokeStyle = BS.timber.dark;
  ctx.lineWidth = Math.max(0.4, r * 0.09);
  ctx.beginPath();
  for (let k = -2; k <= 2; k++) {
    const o = k * r * 0.42;
    if (across) {
      ctx.moveTo(x - r, y + o);
      ctx.lineTo(x + r * 0.5, y + o);
    } else {
      ctx.moveTo(x + o, y - r);
      ctx.lineTo(x + o, y + r * 0.5);
    }
  }
  ctx.stroke();
  ctx.restore();
  outline();
  ctx.strokeStyle = 'rgba(0,0,0,0.6)';
  ctx.lineWidth = 0.8;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(240,210,180,0.35)';
  ctx.lineWidth = 0.5;
  ctx.beginPath();
  ctx.arc(x, y, r * 0.75, Math.PI * 0.9, Math.PI * 1.6);
  ctx.stroke();
}

/** Fallen ashlar: a few dressed blocks tumbled at the foot of a wall. */
function rubble(ctx: Ctx, x: number, y: number, n: number, seed: number) {
  for (let k = 0; k < n; k++) {
    const bx = x + (hash(seed + k * 3) - 0.5) * 9;
    const by = y + (hash(seed + k * 5 + 1) - 0.5) * 6;
    const s = 1.6 + hash(seed + k * 7) * 1.6;
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.fillRect(bx + 0.6, by + 0.8, s, s * 0.8);
    ctx.fillStyle = k % 2 ? BS.stone.main : BS.stone.light;
    ctx.fillRect(bx, by, s, s * 0.8);
  }
}

/** Flickering embers in a hole. */
function embers(ctx: Ctx, x: number, y: number, r: number, t: number, seed: number) {
  const f = 0.55 + 0.45 * Math.sin(t * 11 + seed) * Math.sin(t * 7.3 + seed * 2);
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, `rgba(255,190,80,${0.75 * f + 0.2})`);
  g.addColorStop(0.5, `rgba(230,90,30,${0.5 * f + 0.1})`);
  g.addColorStop(1, 'rgba(160,40,10,0)');
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
}

/** Damage drawn on a vehicle hull, inside the hull's rotated frame. */
function hullDamage(ctx: Ctx, hp: number, t: number, len: number, wid: number, part: 'static' | 'live' | 'both') {
  if (hp >= 0.7) return;
  if (part !== 'live') {
    ctx.fillStyle = 'rgba(15,12,10,0.5)';
    circle(ctx, -len * 0.22, -wid * 0.18, wid * 0.22);
    ctx.fill();
    if (hp < 0.5) {
      circle(ctx, len * 0.18, wid * 0.22, wid * 0.18);
      ctx.fill();
      ctx.fillStyle = '#1a1917';
      ctx.beginPath();
      ctx.moveTo(len * 0.05, -wid * 0.42);
      ctx.lineTo(len * 0.2, -wid * 0.2);
      ctx.lineTo(len * 0.1, -wid * 0.05);
      ctx.lineTo(-len * 0.04, -wid * 0.25);
      ctx.closePath();
      ctx.fill();
    }
  }
  if (part === 'static') return;
  if (hp < 0.5) sparks(ctx, len * 0.1, -wid * 0.22, t, 3, len);
  if (hp < 0.25) {
    const f = 0.5 + 0.5 * Math.sin(t * 13) * Math.sin(t * 5.1);
    ctx.fillStyle = `rgba(255,120,40,${0.35 + 0.4 * f})`;
    circle(ctx, -len * 0.3, wid * 0.15, wid * 0.16);
    ctx.fill();
    ctx.fillStyle = `rgba(255,220,120,${0.3 + 0.5 * f})`;
    circle(ctx, -len * 0.3, wid * 0.15, wid * 0.07);
    ctx.fill();
    sparks(ctx, -len * 0.3, wid * 0.1, t + 0.4, 4, len * 2);
  }
}

// ---------------------------------------------------------------------------------------------
// Units

export interface UnitPose {
  hull: number;
  turret: number;
  /** Seconds, for animation. */
  t: number;
  moving: boolean;
  /** 0..1, haulers only. */
  cargo: number;
  /** Seconds since this unit last fired, for recoil. */
  sinceShot: number;
  /** Health fraction 0..1, for drawn damage. Missing means unhurt. */
  hp?: number;
  /** Fired within the last ~0.15s. Missing means "work it out from sinceShot". */
  firing?: boolean;
  /** Heroes: the Spy's cloak shimmer (drawn live over the stamp). */
  shimmer?: boolean;
  /**
   * Heroes: the Engineer is welding something right now (a live spark at his torch). The Medic:
   * treating someone right now (a live green glow at his hands).
   */
  repairing?: boolean;
  /** Infantry Command (round 10): a soldier dug in (a scrape of earth and sandbags under him). */
  dug?: boolean;
  /** Infantry Command (round 10): a soldier pinned down by fire (a ring of dust kicked up round him). */
  pinned?: boolean;
}

export function drawUnit(ctx: Ctx, kind: UnitKind, owner: Owner, x: number, y: number, pose: UnitPose): void {
  const team = TEAM[owner];
  baseAlpha = ctx.globalAlpha;
  ctx.save();
  ctx.translate(x, y);
  switch (kind) {
    case 'rifleman':
    case 'rocketeer':
    case 'grenadier':
    case 'medic':
    case 'spy':
    case 'commando':
    case 'engineer':
    case 'skyhunter':
    // Infantry Command (round 10): the School's five (drawTrooper's schoolBack, schoolKit and schoolHead).
    case 'marksman':
    case 'mgteam':
    case 'mortarteam':
    case 'atteam':
    case 'shocktrooper':
      drawTrooperCached(ctx, kind, owner, team, pose);
      break;
    case 'ace':
      drawVehicleCached(ctx, kind, owner, team, pose, drawAce);
      break;
    case 'tank':
      drawVehicleCached(ctx, kind, owner, team, pose, drawTank);
      break;
    case 'buggy':
      drawVehicleCached(ctx, kind, owner, team, pose, drawBuggy);
      break;
    case 'hauler':
      drawVehicleCached(ctx, kind, owner, team, pose, drawHauler);
      break;
    // Advanced production (2026-11-22): the Supply Truck.
    case 'supplytruck':
      drawVehicleCached(ctx, kind, owner, team, pose, drawSupplyTruck);
      break;
    case 'artillery':
      drawVehicleCached(ctx, kind, owner, team, pose, drawArtillery);
      break;
    case 'flametank':
      drawVehicleCached(ctx, kind, owner, team, pose, drawFlameTank);
      break;
    case 'missilecarrier':
      drawVehicleCached(ctx, kind, owner, team, pose, drawMissileCarrier);
      break;
    case 'bastion':
      drawVehicleCached(ctx, kind, owner, team, pose, drawBastion);
      break;
    case 'flaktrack':
      drawVehicleCached(ctx, kind, owner, team, pose, drawFlakTrack);
      break;
    case 'gunship':
      drawGunship(ctx, team, pose);
      break;
    case 'bomber':
      drawBomber(ctx, team, pose);
      break;
    case 'reconplane':
      drawReconPlane(ctx, team, pose);
      break;
    case 'interceptor':
      drawInterceptor(ctx, team, pose);
      break;
    case 'carrier':
      drawCarrier(ctx, team, pose);
      break;
    case 'heavybomber':
      drawHeavyBomber(ctx, team, pose);
      break;
    // Island and Expanse, round two.
    case 'blackhawk':
    case 'lifter':
    case 'sonicjet':
      drawAircraft(ctx, kind, team, pose);
      break;
    case 'gunboat':
    case 'destroyer':
    case 'submarine':
    case 'battleship':
    case 'landingcraft':
    // Naval Command (round 12).
    case 'frigate':
    case 'cruiser':
    case 'minesweeper':
    // Round two.
    case 'aircraftcarrier':
      drawShip(ctx, kind, team, pose);
      break;
    // round5:C begin. Engineering vehicles (fireline-round5-design.md): its units' cases, appended here.
    case 'repairtruck':
      drawEngineeringCached(ctx, kind, owner, team, pose, 22, [24, 13]);
      break;
    case 'basetruck':
      drawEngineeringCached(ctx, kind, owner, team, pose, 30, [32, 16]);
      break;
    // round5:C end.
    // round5:D begin. Tier three (fireline-round5-design.md): its units' cases, appended here.
    case 'railtank':
    case 'stealthtank':
      drawTierThreeCached(ctx, kind, owner, team, pose);
      break;
    // round5:D end.
    // round6:A begin. Two armies (fireline-round6-design.md): its units' cases, appended here.
    case 'sapper':
      drawSapper(ctx, owner, team, pose);
      break;
    case 'raider':
      drawRaiderBike(ctx, team, pose);
      break;
    case 'kestrel':
      drawKestrel(ctx, team, pose);
      break;
    case 'firebrand':
      drawFirebrand(ctx, team, pose);
      break;
    // round6:A end.
    // round6:C begin. Generals (fireline-round6-design.md): the field General's case, appended here.
    case 'general':
      drawGeneral(ctx, team, pose);
      break;
    // round6:C end.
    // High tiers (2026-11-28).
    case 'mechinf':
    case 'rotarygun':
    case 'atomictank':
      drawHighTierCached(ctx, kind, owner, team, pose);
      break;
    case 'outrider':
      drawOutrider(ctx, team, pose);
      break;
    case 'scoutdrone':
      drawScoutDrone(ctx, team, pose);
      break;
    case 'strikedrone':
      drawStrikeDrone(ctx, team, pose);
      break;
    case 'pathfinder':
      drawPathfinder(ctx, team, pose);
      break;
    case 'stratos':
      drawStratos(ctx, team, pose);
      break;
    case 'vanguard':
      drawVanguard(ctx, owner, team, pose);
      break;
    case 'seacommando':
      drawSeaCommando(ctx, owner, team, pose);
      break;
    case 'shadowbomber':
      drawShadowBomber(ctx, team, pose);
      break;
    // Air Command (round 9): the end of this file.
    case 'strikefighter':
      drawStrikeFighter(ctx, team, pose);
      break;
    case 'warhawk':
      drawWarhawk(ctx, team, pose);
      break;
    case 'jammer':
      drawJammer(ctx, team, pose);
      break;
    case 'mobilesam':
      drawVehicleCached(ctx, kind, owner, team, pose, drawMobileSam);
      break;
    // Armour Command (round 11): the end of this file.
    case 'tankdestroyer':
      drawVehicleCached(ctx, kind, owner, team, pose, drawTankDestroyer);
      break;
    case 'apc':
      drawVehicleCached(ctx, kind, owner, team, pose, drawApc);
      break;
    case 'mortar':
      drawVehicleCached(ctx, kind, owner, team, pose, drawMortarCarrier);
      break;
    case 'pioneer':
      drawVehicleCached(ctx, kind, owner, team, pose, drawPioneer);
      break;
  }
  ctx.restore();
  ctx.globalAlpha = baseAlpha;
}

// ---------------------------------------------------------------------------------------------
// Sprite cache. A large battle puts a couple of hundred units on screen, so each distinct look is
// drawn once into a small canvas at the resolution the screen is using and stamped from then on:
// infantry by kind, side, facing, stride, firing and hurt; vehicles as two layers, the hull (by
// facing, track frame, damage, load) and the turret (by facing, recoil, firing). Lighting stays
// right because it is baked per facing. Only sparks and flames are drawn live, over the stamp.

type Layer = 'all' | 'hull' | 'turret';
type VehicleKind = 'tank' | 'artillery' | 'buggy' | 'hauler' | 'ace' | 'flametank' | 'missilecarrier' | 'bastion' | 'flaktrack' | 'supplytruck' | /* Air Command */ 'mobilesam' | /* Armour Command */ 'tankdestroyer' | 'apc' | 'mortar' | 'pioneer';
type TrooperKind = 'rifleman' | 'rocketeer' | 'grenadier' | 'medic' | 'spy' | 'commando' | 'engineer' | 'skyhunter' | /* Gaur: their own stamps */ 'sapper' | 'vanguard' | 'seacommando'
  // Infantry Command (round 10).
  | 'marksman' | 'mgteam' | 'mortarteam' | 'atteam' | 'shocktrooper';
/** Infantry Command (round 10): the kinds drawTrooper hands to schoolBack, schoolKit and schoolHead. */
const SCHOOL_KINDS: readonly TrooperKind[] = ['marksman', 'mgteam', 'mortarteam', 'atteam', 'shocktrooper'];
type VehicleFn = (ctx: Ctx, team: Team, p: UnitPose, layer: Layer) => void;

const ANGLES = 48;
const VANGLES = 64;
/** Hull length and width, for placing live damage effects. */
const HULL: Record<VehicleKind, [number, number]> = {
  tank: [22, 13],
  artillery: [20, 10],
  buggy: [17, 9],
  hauler: [26, 14],
  ace: [27, 15],
  flametank: [23, 14],
  missilecarrier: [26, 11],
  bastion: [34, 20],
  flaktrack: [23, 13],
  supplytruck: [26, 14],
  mobilesam: [24, 13],
  tankdestroyer: [24, 14],
  apc: [24, 13],
  mortar: [21, 10],
  pioneer: [24, 14],
};
/** Half the side of a vehicle's sprite canvas: the Ace's twin barrels and pennant reach further. */
const VHALF: Record<VehicleKind, number> = { tank: 26, artillery: 26, buggy: 26, hauler: 26, ace: 31, flametank: 26, missilecarrier: 28, bastion: 40, flaktrack: 28, supplytruck: 26, mobilesam: 28, tankdestroyer: 30, apc: 26, mortar: 26, pioneer: 28 };
const SPRITE_BUDGET = 12_000_000;
const sprites = new Map<string, HTMLCanvasElement>();
let spritePixels = 0;

function sprite(ctx: Ctx, key: string, half: number, draw: (g: Ctx) => void) {
  const m = ctx.getTransform();
  const res = Math.max(1, Math.min(4, Math.ceil(Math.hypot(m.a, m.b) * 2) / 2));
  const k = `${key}@${res}`;
  let c = sprites.get(k);
  if (!c) {
    const size = Math.ceil(half * 2 * res);
    if (spritePixels + size * size > SPRITE_BUDGET) {
      sprites.clear();
      spritePixels = 0;
    }
    c = document.createElement('canvas');
    c.width = c.height = size;
    const g = c.getContext('2d')!;
    g.scale(res, res);
    g.translate(half, half);
    const outer = baseAlpha;
    baseAlpha = 1;
    draw(g);
    baseAlpha = outer;
    sprites.set(k, c);
    spritePixels += size * size;
  }
  ctx.drawImage(c, -half, -half, half * 2, half * 2);
}

function drawTrooperCached(ctx: Ctx, kind: TrooperKind, owner: Owner, team: Team, p: UnitPose) {
  const hp = clamp01(p.hp, 1);
  const firing = p.firing ?? p.sinceShot < 0.15;
  const flash = firing && p.sinceShot < 0.1;
  const step = p.moving ? Math.round(Math.sin(p.t * 16) * 2) / 2 : 0;
  const facing = Math.round(frac(p.turret / TAU) * ANGLES) % ANGLES;
  const hurt = hp < 0.5;
  const key = `${kind}${owner}${firing ? 1 : 0}${flash ? 1 : 0}${hurt ? 1 : 0}${p.moving ? 1 : 0}/${facing}/${step}`;
  // Infantry Command (round 10): a dug-in soldier stands in a scrape, drawn live under the stamp.
  if (p.dug) diggings(ctx, p.turret);
  sprite(ctx, key, kind in HERO_SCALE || kind === 'vanguard' ? 30 : 22, g =>
    drawTrooper(g, kind, team, {
      hull: 0,
      turret: (facing / ANGLES) * TAU,
      t: Math.asin(step) / 16,
      moving: p.moving,
      cargo: 0,
      sinceShot: flash ? 0 : firing ? 0.12 : 9,
      hp: hurt ? 0.4 : 1,
      firing,
    }),
  );
  if (hp < 0.25) sparks(ctx, 0, -2, p.t, 2, 3);
  if (p.shimmer) cloakShimmer(ctx, p.t);
  if (p.repairing && kind === 'engineer') weldSpark(ctx, p.turret, p.t);
  if (p.repairing && kind === 'medic') healPulse(ctx, p.turret, p.t);
  if (p.pinned) pinnedDust(ctx, p.t);
}

/**
 * Infantry Command (round 10): the scrape a dug-in soldier stands in. Turned earth, and a crescent
 * of sandbags on the side he faces.
 */
function diggings(ctx: Ctx, facing: number) {
  ctx.save();
  ctx.rotate(facing);
  ctx.fillStyle = 'rgba(78,62,40,0.55)';
  ctx.beginPath();
  ctx.ellipse(0, 0, 9.5, 8.5, 0, 0, TAU);
  ctx.fill();
  for (let i = -2; i <= 2; i++) {
    const a = i * 0.42;
    const x = Math.cos(a) * 8.6;
    const y = Math.sin(a) * 8.6;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(a);
    ctx.fillStyle = '#9c8a62';
    rrect(ctx, -1.6, -2.4, 3.2, 4.8, 1.2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(40,30,18,0.6)';
    ctx.lineWidth = 0.6;
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}

/** Infantry Command (round 10): dust kicked up round a soldier pinned down by fire, drawn live. */
function pinnedDust(ctx: Ctx, t: number) {
  ctx.save();
  for (let i = 0; i < 6; i++) {
    const a = i * (TAU / 6) + t * 0.9;
    const r = 10 + Math.sin(t * 7 + i * 1.7) * 1.6;
    ctx.fillStyle = `rgba(196,180,150,${0.28 + 0.18 * Math.sin(t * 9 + i)})`;
    circle(ctx, Math.cos(a) * r, Math.sin(a) * r, 2.2);
    ctx.fill();
  }
  ctx.restore();
}

function drawVehicleCached(ctx: Ctx, kind: VehicleKind, owner: Owner, team: Team, p: UnitPose, fn: VehicleFn) {
  const hp = clamp01(p.hp, 1);
  const firing = p.firing ?? p.sinceShot < 0.15;
  const hurt = hp < 0.25 ? 3 : hp < 0.5 ? 2 : hp < 0.7 ? 1 : 0;
  const hpq = [1, 0.6, 0.4, 0.2][hurt];
  // Six track frames looping every half second while moving.
  const frame = p.moving ? Math.floor(frac(p.t * 2) * 6) : 0;
  const tq = frame / 12;
  const hf = Math.round(frac(p.hull / TAU) * VANGLES) % VANGLES;
  const cargo = kind === 'hauler' ? Math.round(clamp01(p.cargo, 0) * 8) : 0;
  sprite(ctx, `${kind}${owner}h${hf}/${p.moving ? frame : 'i'}/${hurt}/${cargo}`, VHALF[kind], g =>
    fn(g, team, { hull: (hf / VANGLES) * TAU, turret: 0, t: tq, moving: p.moving, cargo: cargo / 8, sinceShot: 9, hp: hpq, firing: false }, 'hull'),
  );
  if (hp < 0.5) {
    ctx.save();
    ctx.rotate(p.hull);
    hullDamage(ctx, hp, p.t, HULL[kind][0], HULL[kind][1], 'live');
    ctx.restore();
  }
  if (kind === 'hauler') return;
  const tf = Math.round(frac(p.turret / TAU) * VANGLES) % VANGLES;
  const rq = Math.min(8, Math.floor(p.sinceShot / 0.05));
  // The Missile Carrier shows an empty rail for a few seconds after a launch, while it reloads.
  const reload = kind === 'missilecarrier' && p.sinceShot < CARRIER_RELOAD_SHOWN ? 1 : 0;
  sprite(ctx, `${kind}${owner}t${tf}/${rq}/${firing ? 1 : 0}/${p.moving ? frame : 'i'}/${reload}`, VHALF[kind], g =>
    fn(g, team, { hull: 0, turret: (tf / VANGLES) * TAU, t: tq, moving: p.moving, cargo: reload, sinceShot: rq === 8 ? 9 : rq * 0.05, hp: hpq, firing }, 'turret'),
  );
  // A Flame Tank's pilot light, flickering live at the nozzle.
  if (kind === 'flametank') pilotLight(ctx, p.turret, p.t, firing);
}

// ---------------------------------------------------------------------------------------------
// Heroes (campaign). Four silhouettes that read at a glance against line troops: the Spy is slim
// in a long coat and a wide hat, the Commando broad with a beret, a bandolier and a heavy gun, the
// Engineer in a hard hat and a hi-vis vest with a toolkit, and the Ace a larger prototype tank in
// gunmetal with team slashes, twin barrels and a commander's pennant. Every hero also carries a
// gold star and level pips (drawHeroBadge), drawn by the renderer over the stamp.

const GOLD = '#ffd34d';
const GOLD_DARK = '#8a6412';
/** Hero infantry are drawn a little larger than line troops (1.6). */
const HERO_SCALE: Record<string, number> = { spy: 1.85, commando: 2.0, engineer: 1.85 };

/** A five-pointed star centred on (x, y). */
export function starPath(ctx: Ctx, x: number, y: number, r: number, inner = 0.45) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const d = i % 2 ? r * inner : r;
    if (i) ctx.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d);
    else ctx.moveTo(x + Math.cos(a) * d, y + Math.sin(a) * d);
  }
  ctx.closePath();
}

/** A playing-card spade, point up in the current frame: the Ace's emblem. */
export function spadePath(ctx: Ctx, x: number, y: number, s: number) {
  ctx.beginPath();
  ctx.moveTo(x, y - s);
  ctx.bezierCurveTo(x + s * 0.4, y - s * 0.5, x + s * 1.05, y - s * 0.15, x + s * 0.85, y + s * 0.35);
  ctx.bezierCurveTo(x + s * 0.7, y + s * 0.7, x + s * 0.25, y + s * 0.65, x + s * 0.08, y + s * 0.35);
  ctx.lineTo(x + s * 0.3, y + s);
  ctx.lineTo(x - s * 0.3, y + s);
  ctx.lineTo(x - s * 0.08, y + s * 0.35);
  ctx.bezierCurveTo(x - s * 0.25, y + s * 0.65, x - s * 0.7, y + s * 0.7, x - s * 0.85, y + s * 0.35);
  ctx.bezierCurveTo(x - s * 1.05, y - s * 0.15, x - s * 0.4, y - s * 0.5, x, y - s);
  ctx.closePath();
}

/**
 * The hero mark: a gold star with a dark edge, and five level pips beside it, filled up to
 * `level`. (x, y) is the star's centre, in world pixels; about 22 px wide in all.
 */
export function drawHeroBadge(ctx: Ctx, x: number, y: number, level: number): void {
  const lv = Math.max(1, Math.min(5, Math.round(level)));
  ctx.save();
  ctx.fillStyle = 'rgba(8,10,12,0.72)';
  rrect(ctx, x - 5, y - 4.6, 23, 9.2, 3);
  ctx.fill();
  starPath(ctx, x, y, 4.2);
  ctx.fillStyle = GOLD;
  ctx.fill();
  ctx.strokeStyle = GOLD_DARK;
  ctx.lineWidth = 0.8;
  ctx.stroke();
  for (let i = 0; i < 5; i++) {
    const px = x + 6 + i * 2.6;
    ctx.fillStyle = i < lv ? GOLD : 'rgba(255,255,255,0.2)';
    if (i < lv) ctx.fillRect(px - 0.9, y - 2, 1.8, 4);
    else ctx.fillRect(px - 0.9, y - 1.2, 1.8, 2.4);
  }
  ctx.restore();
}

/** The Spy's cloak: a pale band sweeping across him and a few motes, drawn live over the stamp. */
function cloakShimmer(ctx: Ctx, t: number) {
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(-1.5, 0, 9, 9, 0, 0, TAU);
  ctx.clip();
  ctx.globalCompositeOperation = 'lighter';
  const ph = frac(t * 0.55);
  const bx = -14 + ph * 28;
  const g = ctx.createLinearGradient(bx - 2.2, -2.6, bx + 2.2, 2.6);
  g.addColorStop(0, 'rgba(150,210,255,0)');
  g.addColorStop(0.5, 'rgba(180,230,255,0.38)');
  g.addColorStop(1, 'rgba(150,210,255,0)');
  alpha(ctx, 1);
  ctx.fillStyle = g;
  ctx.fillRect(-10, -10, 20, 20);
  ctx.restore();
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = '#cfeeff';
  for (let i = 0; i < 5; i++) {
    const q = frac(t * 0.8 + i * 0.23);
    const a = i * 1.9 + t * 0.9;
    const d = 5 + 3 * Math.sin(t * 1.7 + i);
    alpha(ctx, Math.sin(q * Math.PI) * 0.55);
    ctx.fillRect(Math.cos(a) * d - 0.6, Math.sin(a) * d - q * 5 - 0.6, 1.2, 1.2);
  }
  alpha(ctx, 1);
  ctx.restore();
}

/** The Engineer's torch at work: a blue-white core, flickering, and sparks spitting off it. */
function weldSpark(ctx: Ctx, facing: number, t: number) {
  const sc = HERO_SCALE.engineer;
  const c = Math.cos(facing);
  const s = Math.sin(facing);
  const lx = 5.6 * sc;
  const ly = -1.4 * sc;
  const x = lx * c - ly * s;
  const y = lx * s + ly * c;
  const f = 0.6 + 0.4 * Math.sin(t * 37) * Math.sin(t * 23);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const g = ctx.createRadialGradient(x, y, 0, x, y, 7);
  g.addColorStop(0, `rgba(220,240,255,${0.9 * f})`);
  g.addColorStop(0.35, `rgba(120,190,255,${0.45 * f})`);
  g.addColorStop(1, 'rgba(80,140,255,0)');
  alpha(ctx, 1);
  ctx.fillStyle = g;
  ctx.fillRect(x - 7, y - 7, 14, 14);
  ctx.restore();
  sparks(ctx, x, y, t * 2.5, 5, 7);
}

// ---------------------------------------------------------------------------------------------
// Structures

export interface BuildingPose {
  t: number;
  /** 0..1 while the structure rises after placement. */
  rise: number;
  lowPower: boolean;
  turret: number;
  sinceShot: number;
  /** Health fraction 0..1, for drawn damage. Missing means unhurt. */
  hp?: number;
  /**
   * Producing something right now (refinery unloading, factory or barracks building); for a Repair
   * Bay, mending a vehicle beside it, which `turret` then points at.
   */
  working?: boolean;
  /** Sandbag Wall: which neighbouring tiles hold the same side's walls, N 1, E 2, S 4, W 8. */
  joins?: number;
  /** Strike Command: how far the missile is charged, 0..1, and how far its silo doors stand open, 0..1. */
  ready?: number;
  open?: number;
  /** Strike Command: seconds since its missile left, while the launch is still smoking. */
  launch?: number;
}

export function drawBuilding(ctx: Ctx, kind: BuildingKind, owner: Owner, x: number, y: number, pose: BuildingPose): void {
  const spec = BUILDINGS[kind];
  const w = spec.w * TILE;
  const h = spec.h * TILE;
  const team = TEAM[owner];
  baseAlpha = ctx.globalAlpha;
  ctx.save();
  ctx.translate(x, y);
  const rising = pose.rise < 1;
  if (rising) {
    // Rising out of its footing behind timber scaffolding.
    riseFooting(ctx, w, h);
    ctx.save();
    ctx.beginPath();
    ctx.rect(-4, h - (h + 8) * pose.rise, w + 8, (h + 8) * pose.rise + 4);
    ctx.clip();
  }
  const seed = (Math.round(x) * 7 + Math.round(y) * 13 + kind.charCodeAt(0) * 31) | 0;
  const fn = STRUCTURES[kind];
  // The static part is stamped from the structure cache; what moves is drawn live over it.
  if (structureCache) {
    structureSprite(ctx, structureKey(kind, owner, pose), w, h, g => {
      groundShadow(g, kind, w, h);
      fn(g, w, h, team, staticPose(kind, pose), ST);
    });
    fn(ctx, w, h, team, pose, LV);
  } else {
    groundShadow(ctx, kind, w, h);
    fn(ctx, w, h, team, pose, ST | LV);
  }
  if (kind !== 'wall') buildingDamage(ctx, w, h, clamp01(pose.hp, 1), pose.t, seed);
  if (rising) {
    ctx.restore();
    riseScaffold(ctx, w, h, pose.rise, pose.t);
  }
  ctx.restore();
  ctx.globalAlpha = baseAlpha;
}

/**
 * Damage on a structure: scorched stone first, then tiles broken through to the rafters with
 * sparks, then cracks through the masonry, a gaping hole burning and ashlar fallen at the plinth.
 * Positions come from a hash of where the structure stands, so each one breaks its own way but
 * the same way every frame.
 */
function buildingDamage(ctx: Ctx, w: number, h: number, hp: number, t: number, seed: number) {
  if (hp >= 0.75) return;
  const small = w <= TILE;
  const r = (k: number) => hash(seed * 97 + k);
  const m = small ? 6 : 10;
  const n = hp < 0.25 ? 4 : hp < 0.5 ? 3 : 2;
  for (let i = 0; i < n; i++) scorch(ctx, m + r(i) * (w - m * 2), m + r(i + 20) * (h - m * 2), (small ? 5 : 8) + r(i + 40) * (small ? 3 : 7), 0.5);
  if (hp < 0.5) {
    const holes = small ? 1 : hp < 0.25 ? 3 : 2;
    for (let i = 0; i < holes; i++) {
      const hx = m + r(i + 60) * (w - m * 2);
      const hy = m + r(i + 80) * (h - m * 2);
      brokenRoof(ctx, hx, hy, small ? 3 : 3.5 + r(i + 90) * 2.5, seed + i * 11);
      sparks(ctx, hx, hy - 1, t, small ? 2 : 3, seed + i);
    }
  }
  if (hp < 0.25) {
    // Cracks through the masonry, stepping along the joints.
    ctx.strokeStyle = 'rgba(15,12,10,0.7)';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    for (let c = 0; c < (small ? 1 : 3); c++) {
      let cx = r(c + 100) * w;
      let cy = r(c + 110) * h;
      ctx.moveTo(cx, cy);
      for (let k = 0; k < 5; k++) {
        if (k % 2) cx += (r(c * 7 + k + 120) - 0.5) * (small ? 9 : 18);
        else cy += (r(c * 7 + k + 140) - 0.5) * (small ? 9 : 18);
        ctx.lineTo(Math.max(2, Math.min(w - 2, cx)), Math.max(2, Math.min(h - 2, cy)));
      }
    }
    ctx.stroke();
    const bx = m + r(160) * (w - m * 2);
    const by = m + r(170) * (h - m * 2);
    brokenRoof(ctx, bx, by, small ? 4 : 7, seed + 77);
    embers(ctx, bx, by, small ? 5 : 9, t, seed);
    sparks(ctx, bx, by - 2, t + 0.3, 5, seed + 5);
    rubble(ctx, 4 + r(180) * (w - 8), h - 4, small ? 3 : 5, seed + 3);
    if (!small) rubble(ctx, w - 4, 6 + r(190) * (h - 12), 4, seed + 9);
  }
}

/**
 * A structure rising: the footing laid round the whole plot first, then (drawn over the part
 * already up) the timber scaffold walkway round its edge with its poles, and along the rising
 * front the course of ashlar being set, a gin pole lifting the next block.
 */
function riseFooting(ctx: Ctx, w: number, h: number) {
  ctx.fillStyle = 'rgba(78,60,39,0.55)';
  ctx.fillRect(2, 2, w - 4, h - 4);
  ctx.strokeStyle = BS.stone.main;
  ctx.lineWidth = 2.4;
  ctx.strokeRect(3.2, 3.2, w - 6.4, h - 6.4);
  ctx.strokeStyle = BS.joint;
  ctx.lineWidth = 2.6;
  ctx.setLineDash([0.5, 4.5]);
  ctx.strokeRect(3.2, 3.2, w - 6.4, h - 6.4);
  ctx.setLineDash([]);
}

function riseScaffold(ctx: Ctx, w: number, h: number, rise: number, t: number) {
  const front = h - (h + 8) * rise;
  // The walkway: planks round the edge, poles at its corners and every 8 px.
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.fillRect(0.6, 0.6, w, 3.6);
  ctx.fillStyle = BS.timber.light;
  ctx.fillRect(-1, -1, w + 2, 3.4);
  ctx.fillRect(-1, h - 2.4, w + 2, 3.4);
  ctx.fillRect(-1, -1, 3.4, h + 2);
  ctx.fillRect(w - 2.4, -1, 3.4, h + 2);
  if (lod(ctx) >= 1.25) {
    ctx.strokeStyle = 'rgba(40,26,14,0.5)';
    ctx.lineWidth = 0.35;
    ctx.beginPath();
    for (let i = 3; i < w; i += 3) {
      ctx.moveTo(i, -1);
      ctx.lineTo(i, 2.4);
      ctx.moveTo(i, h - 2.4);
      ctx.lineTo(i, h + 1);
    }
    for (let j = 3; j < h; j += 3) {
      ctx.moveTo(-1, j);
      ctx.lineTo(2.4, j);
      ctx.moveTo(w - 2.4, j);
      ctx.lineTo(w + 1, j);
    }
    ctx.stroke();
  }
  ctx.fillStyle = BS.timber.dark;
  for (let i = 0; i <= w; i += 8) {
    ctx.fillRect(i - 0.8, -1.6, 1.6, 1.6);
    ctx.fillRect(i - 0.8, h, 1.6, 1.6);
  }
  for (let j = 8; j < h; j += 8) {
    ctx.fillRect(-1.6, j - 0.8, 1.6, 1.6);
    ctx.fillRect(w, j - 0.8, 1.6, 1.6);
  }
  // The course being set along the rising front.
  if (front > 2 && front < h - 1) {
    for (let x = 2.4, k = 0; x < w - 2.4; x += 4.2, k++) {
      ctx.fillStyle = k % 2 ? BS.stone.main : BS.stone.light;
      ctx.fillRect(x, front - 1.4, 4, 2.8);
    }
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(2.4, front + 1.4, w - 4.8, 0.7);
    // The gin pole's block swinging on its rope.
    const gx = w * 0.5 + Math.sin(t * 1.4) * w * 0.25;
    ctx.strokeStyle = 'rgba(30,22,14,0.7)';
    ctx.lineWidth = 0.5;
    ctx.beginPath();
    ctx.moveTo(w * 0.5, -1);
    ctx.lineTo(gx, front - 4);
    ctx.stroke();
    ctx.fillStyle = BS.quoin;
    ctx.fillRect(gx - 2, front - 6, 4, 2.6);
  }
}

/** A status lamp with a soft glow while lit. `rate` is how fast it pulses; `blink` makes it on/off. */
function lamp(ctx: Ctx, x: number, y: number, on: boolean, colour: string, t: number, rate = 4, blink = false) {
  const a = !on ? 0.14 : blink ? (frac(t * rate * 0.16 + x * 0.013) < 0.5 ? 1 : 0.12) : 0.55 + 0.45 * Math.sin(t * rate + x);
  ctx.fillStyle = '#1e2120';
  circle(ctx, x, y, 2.1);
  ctx.fill();
  ctx.fillStyle = colour;
  if (a > 0.6) {
    alpha(ctx, (a - 0.5) * 0.5);
    circle(ctx, x, y, 4.6);
    ctx.fill();
  }
  alpha(ctx, a);
  circle(ctx, x, y, 1.5);
  ctx.fill();
  alpha(ctx, 1);
}

/** Smoke or steam puffing from a stack: four puffs rising and fading, cycling on t. */
function puffs(ctx: Ctx, x: number, y: number, t: number, strength: number, rgb = '128,126,120') {
  if (strength <= 0) return;
  for (let i = 0; i < 4; i++) {
    const ph = frac(t * 0.42 + i * 0.25);
    const px = x + ph * 8 + Math.sin(t * 1.3 + i * 2.1) * 1.4;
    const py = y - ph * 20;
    ctx.fillStyle = `rgba(${rgb},${(1 - ph) * 0.62 * strength})`;
    circle(ctx, px, py, 2 + ph * 5.5);
    ctx.fill();
  }
}

function hazardStripe(ctx: Ctx, x: number, y: number, w: number, h: number, step = 4) {
  for (let i = 0; i * step < w; i++) {
    ctx.fillStyle = i % 2 ? ART.hazard : '#222';
    ctx.fillRect(x + i * step, y, Math.min(step, w - i * step), h);
  }
}

/** The dock pad below a refinery, painted on the ground. */
export function drawDock(ctx: Ctx, x: number, y: number) {
  ctx.fillStyle = 'rgba(60,62,60,0.85)';
  ctx.fillRect(x + 2, y + 2, TILE - 4, TILE - 4);
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.fillRect(x + 8, y + 6, TILE - 16, TILE - 12);
  ctx.strokeStyle = ART.hazard;
  ctx.lineWidth = 2;
  ctx.setLineDash([4, 3]);
  ctx.strokeRect(x + 3, y + 3, TILE - 6, TILE - 6);
  ctx.setLineDash([]);
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x + TILE / 2 - 4, y + TILE / 2);
  ctx.lineTo(x + TILE / 2 + 4, y + TILE / 2);
  ctx.moveTo(x + TILE / 2, y + TILE / 2 - 4);
  ctx.lineTo(x + TILE / 2, y + TILE / 2 + 4);
  ctx.stroke();
}

// ---------------------------------------------------------------------------------------------
// Advanced tech: the Grenadier, the Medic, the Flame Tank, the Missile Carrier and the Bastion.

/** The Medic's cross: green on white, so it reads at a glance and is nobody's real emblem. */
const MEDIC_GREEN = '#2fa35a';
/** Seconds after a launch that the Missile Carrier's second rail shows empty. */
const CARRIER_RELOAD_SHOWN = 3;

/** The Medic at work: a soft green glow between his hands, and small crosses drifting off it. */
function healPulse(ctx: Ctx, facing: number, t: number) {
  const x = Math.cos(facing) * 5.4;
  const y = Math.sin(facing) * 5.4;
  const f = 0.6 + 0.4 * Math.sin(t * 9);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const g = ctx.createRadialGradient(x, y, 0, x, y, 8);
  g.addColorStop(0, `rgba(190,255,200,${0.75 * f})`);
  g.addColorStop(0.4, `rgba(90,220,130,${0.35 * f})`);
  g.addColorStop(1, 'rgba(60,200,110,0)');
  alpha(ctx, 1);
  ctx.fillStyle = g;
  ctx.fillRect(x - 8, y - 8, 16, 16);
  ctx.fillStyle = '#c8ffd2';
  for (let i = 0; i < 2; i++) {
    const q = frac(t * 0.9 + i * 0.5);
    alpha(ctx, Math.sin(q * Math.PI) * 0.8);
    const cx = x + (i ? 2.5 : -2.5);
    const cy = y - q * 9;
    ctx.fillRect(cx - 0.5, cy - 1.6, 1, 3.2);
    ctx.fillRect(cx - 1.6, cy - 0.5, 3.2, 1);
  }
  alpha(ctx, 1);
  ctx.restore();
}

/** The Flame Tank's pilot light: a small blue-and-amber flicker at the nozzle, brighter when firing. */
function pilotLight(ctx: Ctx, turret: number, t: number, firing: boolean) {
  const x = Math.cos(turret) * 13.2;
  const y = Math.sin(turret) * 13.2;
  const f = 0.55 + 0.45 * Math.sin(t * 31) * Math.sin(t * 17 + 1);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const r = firing ? 6 : 3.2;
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, `rgba(255,236,190,${0.85 * f})`);
  g.addColorStop(0.4, firing ? `rgba(255,140,40,${0.6 * f})` : `rgba(110,170,255,${0.5 * f})`);
  g.addColorStop(1, 'rgba(255,90,20,0)');
  alpha(ctx, 1);
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
  ctx.restore();
}

// ---------------------------------------------------------------------------------------------
// Advanced structures: the Tech Centre, the Repair Bay, the Sandbag Wall, the Rocket Turret and
// the Strike Command.

/**
 * A two-bone arm reaching from `bx, by` toward `tx, ty`, bent on side `bend` (1 or -1): yellow
 * booms, dark joints, and a clamp at the tip. Returns where the tip ended up.
 */
function arm(ctx: Ctx, bx: number, by: number, tx: number, ty: number, l1: number, l2: number, bend: number) {
  const dx = tx - bx;
  const dy = ty - by;
  const d = Math.min(l1 + l2 - 0.5, Math.max(Math.abs(l1 - l2) + 0.5, Math.hypot(dx, dy)));
  const base = Math.atan2(dy, dx);
  const k = Math.acos(Math.max(-1, Math.min(1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d))));
  const a1 = base + bend * k;
  const ex = bx + Math.cos(a1) * l1;
  const ey = by + Math.sin(a1) * l1;
  const hx = bx + Math.cos(base) * d;
  const hy = by + Math.sin(base) * d;
  ctx.lineCap = 'round';
  for (const pass of [0, 1, 2]) {
    const o = pass === 0 ? 3 : 0;
    ctx.strokeStyle = pass === 0 ? 'rgba(0,0,0,0.3)' : pass === 1 ? '#3a3226' : ART.hazard;
    ctx.lineWidth = pass === 1 ? 5.4 : 4;
    ctx.beginPath();
    ctx.moveTo(bx + o, by + o + 1);
    ctx.lineTo(ex + o, ey + o + 1);
    ctx.lineTo(hx + o, hy + o + 1);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(bx - 1, by - 1);
  ctx.lineTo(ex - 1, ey - 1);
  ctx.lineTo(hx - 1, hy - 1);
  ctx.stroke();
  ctx.lineCap = 'butt';
  for (const [jx, jy, r] of [
    [bx, by, 3.4],
    [ex, ey, 2.4],
  ]) {
    ctx.fillStyle = '#2c3032';
    circle(ctx, jx, jy, r);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.3)';
    circle(ctx, jx - 0.6, jy - 0.6, r * 0.4);
    ctx.fill();
  }
  // The clamp: two jaws either side of the tip.
  const c = Math.cos(base);
  const s = Math.sin(base);
  ctx.strokeStyle = '#25282a';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(hx - s * 2.6, hy + c * 2.6);
  ctx.lineTo(hx + c * 3 - s * 2, hy + s * 3 + c * 2);
  ctx.moveTo(hx + s * 2.6, hy - c * 2.6);
  ctx.lineTo(hx + c * 3 + s * 2, hy + s * 3 - c * 2);
  ctx.stroke();
  return { x: hx + c * 3, y: hy + s * 3 };
}

// ---------------------------------------------------------------------------------------------
// Air power and research (round 4, workstream A): the Skyhunter's launcher, the Flak Track, the
// Gunship and the Bomber with their shadows, the Helipad, the Flak Cannon and the Research Lab.

// round5:C begin. Engineering vehicles (fireline-round5-design.md): its drawing functions, appended here.
/**
 * Engineering vehicles are stamped from the sprite cache as one layer (they have no turret): by
 * kind, side, hull facing, track frame and damage, with live damage drawn over the stamp.
 */
function drawEngineeringCached(ctx: Ctx, kind: 'repairtruck' | 'basetruck', owner: Owner, team: Team, p: UnitPose, half: number, hull: [number, number]) {
  const hp = clamp01(p.hp, 1);
  const hurt = hp < 0.25 ? 3 : hp < 0.5 ? 2 : hp < 0.7 ? 1 : 0;
  const hpq = [1, 0.6, 0.4, 0.2][hurt];
  const frame = p.moving ? Math.floor(frac(p.t * 2) * 6) : 0;
  const hf = Math.round(frac(p.hull / TAU) * VANGLES) % VANGLES;
  sprite(ctx, `${kind}${owner}h${hf}/${p.moving ? frame : 'i'}/${hurt}`, half, g => {
    const pose: UnitPose = { hull: (hf / VANGLES) * TAU, turret: 0, t: frame / 12, moving: p.moving, cargo: 0, sinceShot: 9, hp: hpq };
    if (kind === 'repairtruck') drawRepairTruck(g, team, pose);
    else drawBaseTruck(g, team, pose);
  });
  if (hp < 0.5) {
    ctx.save();
    ctx.rotate(p.hull);
    hullDamage(ctx, hp, p.t, hull[0], hull[1], 'live');
    ctx.restore();
  }
}

// round5:C end.

// round5:D begin. Neutral sites and tier three (fireline-round5-design.md): its drawing functions (drawSite
// among them), appended here.

/** Neutral sites' own colours: a held site flies its holder's colours, an unheld one this grey. */
export const SITE_ART = {
  neutral: '#9aa1a4',
  neutralDark: '#5c6366',
  neutralLight: '#d3d8da',
  oil: '#1d1b19',
  tank: '#b9b2a2',
  tent: '#e9ece6',
  tentShade: '#b7bdb4',
  cross: '#3fae5a',
  dish: '#d7dcdd',
  rail: 'rgba(140,220,255,',
};

type T3Kind = 'railtank' | 'stealthtank';
const T3_HULL: Record<T3Kind, [number, number]> = { railtank: [26, 15], stealthtank: [23, 13] };
const T3_HALF: Record<T3Kind, number> = { railtank: 32, stealthtank: 26 };

/** Tier three's two vehicles: stamped from the sprite cache as two layers, as the others are. */
function drawTierThreeCached(ctx: Ctx, kind: T3Kind, owner: Owner, team: Team, p: UnitPose) {
  const fn = kind === 'railtank' ? drawRailTank : drawStealthTank;
  const hp = clamp01(p.hp, 1);
  const firing = p.firing ?? p.sinceShot < 0.15;
  const hurt = hp < 0.25 ? 3 : hp < 0.5 ? 2 : hp < 0.7 ? 1 : 0;
  const hpq = [1, 0.6, 0.4, 0.2][hurt];
  const frame = p.moving ? Math.floor(frac(p.t * 2) * 6) : 0;
  const tq = frame / 12;
  const hf = Math.round(frac(p.hull / TAU) * VANGLES) % VANGLES;
  sprite(ctx, `${kind}${owner}h${hf}/${p.moving ? frame : 'i'}/${hurt}`, T3_HALF[kind], g =>
    fn(g, team, { hull: (hf / VANGLES) * TAU, turret: 0, t: tq, moving: p.moving, cargo: 0, sinceShot: 9, hp: hpq, firing: false }, 'hull'),
  );
  if (hp < 0.5) {
    ctx.save();
    ctx.rotate(p.hull);
    hullDamage(ctx, hp, p.t, T3_HULL[kind][0], T3_HULL[kind][1], 'live');
    ctx.restore();
  }
  const tf = Math.round(frac(p.turret / TAU) * VANGLES) % VANGLES;
  const rq = Math.min(8, Math.floor(p.sinceShot / 0.05));
  sprite(ctx, `${kind}${owner}t${tf}/${rq}/${firing ? 1 : 0}`, T3_HALF[kind], g =>
    fn(g, team, { hull: 0, turret: (tf / VANGLES) * TAU, t: tq, moving: p.moving, cargo: 0, sinceShot: rq === 8 ? 9 : rq * 0.05, hp: hpq, firing }, 'turret'),
  );
  // The Railgun Tank's coils glow live as it charges; the Stealth Tank's skin ripples.
  if (kind === 'railtank') railCharge(ctx, p.turret, p.sinceShot, p.t);
  else stealthRipple(ctx, p.hull, p.t);
}

function railCharge(ctx: Ctx, ang: number, since: number, t: number) {
  const charge = Math.min(1, since / 4.5);
  ctx.save();
  ctx.rotate(ang);
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 3; i++) {
    const a = 0.25 + 0.55 * charge * (0.6 + 0.4 * Math.sin(t * 9 + i * 1.7));
    alpha(ctx, a);
    ctx.fillStyle = '#7fd8ff';
    ctx.fillRect(9 + i * 4.2, -3.4, 1.6, 6.8);
  }
  if (since < 0.25) {
    alpha(ctx, 1 - since / 0.25);
    ctx.fillStyle = '#e6f8ff';
    circle(ctx, 25, 0, 4.5);
    ctx.fill();
  }
  ctx.restore();
  alpha(ctx, 1);
}

function stealthRipple(ctx: Ctx, ang: number, t: number) {
  ctx.save();
  ctx.rotate(ang);
  ctx.beginPath();
  ctx.ellipse(0, 0, 13, 8.5, 0, 0, TAU);
  ctx.clip();
  ctx.globalCompositeOperation = 'lighter';
  const bx = -16 + frac(t * 0.45) * 32;
  const g = ctx.createLinearGradient(bx - 3, -4, bx + 3, 4);
  g.addColorStop(0, 'rgba(150,210,255,0)');
  g.addColorStop(0.5, 'rgba(180,230,255,0.32)');
  g.addColorStop(1, 'rgba(150,210,255,0)');
  alpha(ctx, 1);
  ctx.fillStyle = g;
  ctx.fillRect(-14, -9, 28, 18);
  ctx.restore();
}

/**
 * A neutral site, 2 by 2 tiles, top-left at (x, y): its machinery, a flag in its holder's colours
 * (grey while nobody holds it), and while a capture is under way a ring filling round it in the
 * capturing side's colour.
 */
export function drawSite(ctx: Ctx, kind: SiteKind, owner: Owner | null, x: number, y: number, t: number, capture: { by: Owner; progress: number } | null, militia: number | null = null): void {
  // Grand War: a town is 3 by 3; the Island map's Arsenal 4 by 4; every other site 2 by 2.
  const w = SITE_SPECS[kind].w * TILE;
  const h = SITE_SPECS[kind].h * TILE;
  const flag = owner === null ? { main: SITE_ART.neutral, dark: SITE_ART.neutralDark, light: SITE_ART.neutralLight } : TEAM[owner];
  baseAlpha = ctx.globalAlpha;
  ctx.save();
  ctx.translate(x, y);
  // The site's machinery is stamped from the structure cache (it is the same for every holder);
  // the kerb ringed in the holder's colour, the moving parts and the lamps are drawn live.
  const fn = SITES[kind];
  const held = owner !== null;
  if (structureCache)
    structureSprite(ctx, `site:${kind}`, w, h, g => {
      siteGround(g, w, h);
      fn(g, w, h, 0, false, ST);
    });
  else {
    siteGround(ctx, w, h);
    fn(ctx, w, h, t, held, ST);
  }
  ctx.strokeStyle = LB.ink;
  ctx.lineWidth = 3;
  rrect(ctx, 2.6, 2.6, w - 5.2, h - 5.2, 4);
  ctx.stroke();
  ctx.strokeStyle = flag.main;
  ctx.lineWidth = 2;
  ctx.stroke();
  fn(ctx, w, h, t, held, LV);
  // The flag on its pole, top left.
  ctx.strokeStyle = '#2c3032';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(8, 30);
  ctx.lineTo(8, 6);
  ctx.stroke();
  const wave = Math.sin(t * 4) * 1.2;
  ctx.fillStyle = flag.main;
  ctx.beginPath();
  ctx.moveTo(8.6, 6);
  ctx.lineTo(20, 8 + wave);
  ctx.lineTo(8.6, 13);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = flag.dark;
  ctx.lineWidth = 0.6;
  ctx.stroke();
  // Grand War: a town's militia, as a bar along its foot while it stands.
  if (militia !== null && militia > 0) {
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(6, h - 7, w - 12, 4);
    ctx.fillStyle = flag.light;
    ctx.fillRect(7, h - 6, (w - 14) * clamp01(militia, 0), 2);
  }
  if (capture) {
    const c = TEAM[capture.by];
    ctx.strokeStyle = 'rgba(0,0,0,0.45)';
    ctx.lineWidth = 5;
    circle(ctx, w / 2, h / 2, w * 0.62);
    ctx.stroke();
    ctx.strokeStyle = c.light;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, w * 0.62, -Math.PI / 2, -Math.PI / 2 + TAU * clamp01(capture.progress, 0));
    ctx.stroke();
  }
  ctx.restore();
  ctx.globalAlpha = baseAlpha;
}

type SiteFn = (ctx: Ctx, w: number, h: number, t: number, held: boolean, L: number) => void;

/** A site's ground: a packed-earth yard on a low kerb of dressed stone, shared by every neutral site. */
function siteGround(ctx: Ctx, w: number, h: number) {
  ctx.fillStyle = 'rgba(0,0,0,0.14)';
  rrect(ctx, 4, 5, w + 2, h + 2, 6);
  ctx.fill();
  plinth(ctx, 2, 2, w - 4, h - 4);
  yard(ctx, 4.6, 4.6, w - 9.2, h - 9.2, 'earth');
}

/** Two more tile tones, so a town's roofs are not all of one firing. */
const TILE_B: Tone = { main: '#a4573a', dark: '#5e2c18', light: '#d48a62' };
const TILE_C: Tone = { main: '#bf6c45', dark: '#73381f', light: '#e8a077' };

/** The Oil Derrick: a riveted tank under its conical roof, a pump jack nodding over the wellhead, the pipe between. */
function siteDerrick(ctx: Ctx, w: number, h: number, t: number, held: boolean, L: number) {
  const jx = w / 2 - 2;
  const jy = h - 34;
  if (L & ST) {
    ctx.fillStyle = 'rgba(20,18,16,0.45)';
    ctx.beginPath();
    ctx.ellipse(w / 2 - 4, h - 16, 12, 6, 0, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = BS.iron.main;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(w / 2 - 22, h - 16);
    ctx.lineTo(w / 2 - 22, h - 9);
    ctx.lineTo(w - 20, h - 9);
    ctx.lineTo(w - 20, 29);
    ctx.stroke();
    roundShadow(ctx, w - 20, 18, 11, 6);
    cone(ctx, w - 20, 18, 11, BS.iron, 12, LB.graphite, false);
    ctx.strokeStyle = 'rgba(14,16,18,0.55)';
    ctx.lineWidth = 0.6;
    circle(ctx, w - 20, 18, 8);
    ctx.stroke();
    // Drums by the wellhead.
    for (const [dx, dy] of [
      [w - 14, h - 20],
      [w - 20, h - 18],
    ]) {
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      circle(ctx, dx + 1, dy + 1.4, 2.8);
      ctx.fill();
      ctx.fillStyle = '#7a4a2c';
      circle(ctx, dx, dy, 2.8);
      ctx.fill();
      ctx.strokeStyle = LB.outline;
      ctx.lineWidth = 0.5;
      ctx.stroke();
    }
    ctx.fillStyle = SITE_ART.oil;
    circle(ctx, w / 2 - 22, h - 16, 3);
    ctx.fill();
    ctx.fillStyle = BS.iron.dark;
    ctx.beginPath();
    ctx.moveTo(jx - 8, h - 12);
    ctx.lineTo(jx, jy);
    ctx.lineTo(jx + 8, h - 12);
    ctx.closePath();
    ctx.fill();
  }
  if (L & LV) {
    const nod = held ? Math.sin(t * 2.2) * 0.28 : 0.1;
    ctx.save();
    ctx.translate(jx, jy);
    ctx.rotate(nod);
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.fillRect(-16, 2, 30, 4);
    ctx.fillStyle = '#c99a2a';
    ctx.fillRect(-18, -2.2, 30, 4.4);
    ctx.strokeStyle = LB.outline;
    ctx.lineWidth = 0.5;
    ctx.strokeRect(-18, -2.2, 30, 4.4);
    ctx.fillStyle = BS.iron.dark;
    ctx.beginPath();
    ctx.moveTo(-18, -5);
    ctx.lineTo(-23, 0);
    ctx.lineTo(-18, 5);
    ctx.closePath();
    ctx.fill();
    circle(ctx, 12, 0, 4);
    ctx.fill();
    ctx.restore();
    lamp(ctx, w - 20, 18, held, '#ffb43a', t, 2);
  }
}

/** The Field Hospital: an ospitalea, the pilgrims' hospice, under a tiled gable, its roof marked with the cross. */
function siteHospital(ctx: Ctx, w: number, h: number, t: number, held: boolean, L: number) {
  const cx = 16 + (w - 22) / 2;
  if (L & ST) {
    const ry = gable(ctx, 16, 10, w - 22, 30, 'x', 0.5, BS.tile, 'tile', null, 4);
    // The cross on a bone plate across the ridge.
    eaveShadow(ctx, cx - 8, ry - 8, 16, 16, 1.5, 1.5);
    ctx.fillStyle = LB.bone;
    rrect(ctx, cx - 8, ry - 8, 16, 16, 1.5);
    ctx.fill();
    ctx.strokeStyle = LB.outline;
    ctx.lineWidth = 0.6;
    ctx.stroke();
    ctx.fillStyle = SITE_ART.cross;
    ctx.fillRect(cx - 2, ry - 6, 4, 12);
    ctx.fillRect(cx - 6, ry - 2, 12, 4);
    chimney(ctx, w - 14, 13, 3.4, BS.stone, 4);
    // The porch threshold, crates, and a bench under the oak.
    ctx.fillStyle = BS.stone.light;
    ctx.fillRect(cx - 6, 40, 12, 2.4);
    crate(ctx, 13, h - 18, 7, '#9c8458');
    crate(ctx, 21, h - 16, 5, '#8a744b');
    tree(ctx, w - 15, h - 15, 7, 11);
  }
  if (L & LV) lamp(ctx, cx + 9, 44, held, '#7dff8a', t, 2);
}

/** The Relay Station: a little stone atalaya beside an equipment hut, its dish sweeping the horizon while held. */
function siteRelay(ctx: Ctx, w: number, h: number, t: number, held: boolean, L: number) {
  const dx = w - 20;
  const dy = 22;
  if (L & ST) {
    // The cable trench from hut to tower.
    ctx.fillStyle = 'rgba(30,24,16,0.45)';
    ctx.fillRect(34, h - 21, dx - 34, 2);
    ctx.fillRect(dx - 1, dy, 2, h - 21 - dy);
    leanTo(ctx, 12, h - 30, 22, 16, 's', BS.tile, 'tile', 3);
    ctx.fillStyle = LB.ink;
    ctx.fillRect(14, h - 14, 18, 3);
    // The tower: a round stone drum, the dish's pier on it.
    roundShadow(ctx, dx, dy, 9, 8);
    const g = ctx.createRadialGradient(dx - 4, dy - 4, 1, dx, dy, 9);
    g.addColorStop(0, BS.stone.light);
    g.addColorStop(1, BS.stone.dark);
    ctx.fillStyle = g;
    circle(ctx, dx, dy, 9);
    ctx.fill();
    ctx.strokeStyle = LB.outline;
    ctx.lineWidth = 0.8;
    ctx.stroke();
    if (lod(ctx) >= 1.25) {
      ctx.strokeStyle = BS.joint;
      ctx.lineWidth = 0.35;
      circle(ctx, dx, dy, 6.6);
      ctx.stroke();
    }
    ctx.fillStyle = BS.iron.dark;
    circle(ctx, dx, dy, 2.4);
    ctx.fill();
  }
  if (L & LV) {
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = held && hash(i * 5 + Math.floor(t * 3 + i)) > 0.4 ? '#7dff8a' : '#3c423f';
      ctx.fillRect(15.5 + i * 4, h - 13.4, 2, 1.6);
    }
    ctx.save();
    ctx.translate(dx, dy);
    ctx.rotate(held ? t * 0.9 : -0.6);
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.ellipse(2, 3, 11, 4.5, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = SITE_ART.dish;
    ctx.beginPath();
    ctx.ellipse(0, 0, 11, 4.5, 0, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = LB.outline;
    ctx.lineWidth = 0.7;
    ctx.stroke();
    ctx.fillStyle = BS.iron.dark;
    ctx.fillRect(-1, -1, 7, 2);
    ctx.restore();
    lamp(ctx, dx, 10, held, '#ff4a3a', t, 3, true);
  }
}

/**
 * Grand War's independent town: caseríos under tiled gables of three firings round a flagged
 * plaza with its fountain, the church's nave and square tower at the head of it.
 */
function siteTown(ctx: Ctx, w: number, h: number, t: number, held: boolean, L: number) {
  if (L & ST) {
    yard(ctx, 32, 30, 32, 34, 'flags');
    // The fountain.
    roundShadow(ctx, 48, 47, 5.5, 2);
    ctx.fillStyle = BS.stone.light;
    circle(ctx, 48, 47, 5.5);
    ctx.fill();
    ctx.strokeStyle = LB.outline;
    ctx.lineWidth = 0.6;
    ctx.stroke();
    ctx.fillStyle = BS.water;
    circle(ctx, 48, 47, 3.8);
    ctx.fill();
    ctx.fillStyle = BS.stone.main;
    circle(ctx, 48, 47, 1.2);
    ctx.fill();
    // The church: its nave and its tower.
    gable(ctx, 40, 6, 34, 18, 'x', 0.5, TILE_B, 'tile', null, 4);
    eaveShadow(ctx, 76, 6, 14, 14, 7);
    ctx.fillStyle = BS.stone.main;
    ctx.fillRect(76, 6, 14, 14);
    hip(ctx, 77, 7, 12, 12, BS.tile, 'tile', null, 0);
    const houses: [number, number, number, number, 'x' | 'y', Tone][] = [
      [22, 8, 16, 20, 'y', BS.tile],
      [8, 36, 22, 18, 'x', TILE_C],
      [8, 60, 20, 24, 'y', TILE_B],
      [34, 70, 26, 16, 'x', BS.tile],
      [66, 64, 22, 22, 'y', TILE_C],
      [70, 34, 18, 22, 'y', BS.tile],
    ];
    houses.forEach(([x, y, bw, bh, axis, k], i) => {
      const r = gable(ctx, x, y, bw, bh, axis, i % 2 ? 0.42 : 0.5, k, 'tile', null, 3.5);
      if (i % 3 !== 2) chimney(ctx, axis === 'y' ? r + 2.5 : x + bw - 6, axis === 'y' ? y + bh - 7 : r + 2.5, 3, BS.stone, 3.5);
    });
    tree(ctx, 30, 30, 5, 4);
    tree(ctx, 64, 30, 5, 9);
  }
  if (L & LV) lamp(ctx, w - 14, 30, held, '#ffd36a', t, 3, true);
}

/**
 * The Island map's Arsenal (fireline-maps-island-expanse.md): two long works halls under tiled
 * gables, their chimneys, a slipway down to the sea with a hull on it, and a crane over the yard.
 */
function siteArsenal(ctx: Ctx, w: number, h: number, t: number, held: boolean, L: number) {
  if (L & ST) {
    // The slipway, along the bottom edge, and the hull building on it.
    ctx.fillStyle = 'rgba(30,24,16,0.45)';
    ctx.fillRect(14, h - 30, w - 28, 18);
    ctx.fillStyle = BS.stone.dark;
    for (let x = 18; x < w - 16; x += 8) ctx.fillRect(x, h - 29, 2, 16);
    ctx.fillStyle = BS.iron.dark;
    ctx.beginPath();
    ctx.moveTo(26, h - 26);
    ctx.lineTo(w - 36, h - 26);
    ctx.lineTo(w - 22, h - 21);
    ctx.lineTo(w - 36, h - 16);
    ctx.lineTo(26, h - 16);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = LB.outline;
    ctx.lineWidth = 0.6;
    ctx.stroke();
    // The two halls.
    gable(ctx, 12, 12, w / 2 - 16, 50, 'y', 0.5, BS.tile, 'tile', null, 4);
    gable(ctx, w / 2 + 4, 12, w / 2 - 16, 50, 'y', 0.5, BS.tile, 'tile', null, 4);
    chimney(ctx, 22, 16, 4, BS.stone, 6);
    chimney(ctx, w - 22, 16, 4, BS.stone, 6);
    // The yard between the halls and the slipway: stacked crates and shells.
    crate(ctx, 16, 70, 8, '#9c8458');
    crate(ctx, 26, 72, 6, '#8a744b');
    crate(ctx, w - 26, 70, 8, '#9c8458');
    ctx.fillStyle = BS.iron.dark;
    for (let i = 0; i < 4; i++) {
      circle(ctx, w / 2 - 9 + i * 6, 76, 2.2);
      ctx.fill();
    }
  }
  if (L & LV) {
    // The crane: a jib that swings over the slipway while the works are held.
    const cx = w / 2;
    const cy = h - 40;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(held ? Math.sin(t * 0.5) * 0.6 : 0.3);
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.fillRect(-4, 2, 44, 4);
    ctx.fillStyle = '#c99a2a';
    ctx.fillRect(-6, -2.5, 46, 5);
    ctx.strokeStyle = LB.outline;
    ctx.lineWidth = 0.5;
    ctx.strokeRect(-6, -2.5, 46, 5);
    ctx.restore();
    ctx.fillStyle = BS.iron.dark;
    circle(ctx, cx, cy, 4);
    ctx.fill();
    lamp(ctx, 14, h - 34, held, '#ffd36a', t, 3, true);
    lamp(ctx, w - 14, h - 34, held, '#ffd36a', t, 3, true);
  }
}

const SITES: Record<SiteKind, SiteFn> = { derrick: siteDerrick, hospital: siteHospital, relay: siteRelay, town: siteTown, arsenal: siteArsenal };

/**
 * The renderer's one call before the structures: every site side 0 has seen (any tile of it
 * explored), and the streak of each Railgun shot side 0 can see, which lands the instant it fires
 * and so has no projectile of its own to draw.
 */
export function drawSiteLayer(ctx: Ctx, s: GameState, explored: string, vis: Uint8Array, rt: number, t: number): void {
  for (const site of s.sites ?? []) {
    let seen = false;
    for (let y = site.y; y < site.y + SITE_SPECS[site.kind].h && !seen; y++) for (let x = site.x; x < site.x + SITE_SPECS[site.kind].w; x++) if (explored.charCodeAt(y * s.mapW + x) === 49) seen = true;
    if (!seen) continue;
    // Grand War: a town shows what is left of its militia.
    const militia = site.kind === 'town' ? (site.garrison ?? 0) / Math.max(1, townGarrisonMax(s)) : null;
    drawSite(ctx, site.kind, site.owner, site.x * TILE, site.y * TILE, t + site.id * 0.71, site.capture, militia);
  }
  for (const e of s.effects) {
    if (e.kind !== 'muzzle' || e.weapon !== 'rail') continue;
    const age = rt - e.at;
    if (age < 0 || age > 4) continue;
    const k1 = Math.floor(e.y) * s.mapW + Math.floor(e.x);
    const k2 = Math.floor(e.y2 ?? e.y) * s.mapW + Math.floor(e.x2 ?? e.x);
    if (!vis[k1] && !vis[k2]) continue;
    const a = 1 - age / 4;
    const x1 = e.x * TILE;
    const y1 = e.y * TILE;
    const x2 = (e.x2 ?? e.x) * TILE;
    const y2 = (e.y2 ?? e.y) * TILE;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    ctx.strokeStyle = `${SITE_ART.rail}${0.35 * a})`;
    ctx.lineWidth = 7 * a + 1;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.strokeStyle = `rgba(235,250,255,${a})`;
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.restore();
  }
}
// round5:D end.

// round6:A begin. Two armies (fireline-round6-design.md, workstream A): its drawing functions, appended here.

// round6:A end.

// round6:B begin. Heroes in free play (fireline-round6-design.md, workstream B): its drawing functions, appended here.
// round6:B end.

// round6:C begin. Generals (fireline-round6-design.md, workstream C): its drawing functions, appended here.
import { GENERAL_AURA_RANGE } from '../sim/rules';

/**
 * The command aura: a slowly turning dashed ring of the side's light colour round each General the
 * renderer drew, at GENERAL_AURA_RANGE tiles, with a faint wash inside. Called once by the renderer
 * after the units pass.
 */
export function drawGeneralAuras(ctx: Ctx, drawn: { u: { kind: UnitKind; owner: Owner }; x: number; y: number }[], t: number, ranges?: number[]) {
  for (const { u, x, y } of drawn) {
    if (u.kind !== 'general') continue;
    // heroes:F2: Wide command's reach, per side; GENERAL_AURA_RANGE otherwise.
    const r = (ranges?.[u.owner] ?? GENERAL_AURA_RANGE) * TILE;
    const team = TEAM[u.owner];
    ctx.save();
    ctx.globalAlpha = 0.07;
    ctx.fillStyle = team.light;
    circle(ctx, x, y, r);
    ctx.fill();
    ctx.globalAlpha = 0.45;
    ctx.strokeStyle = team.light;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([10, 8]);
    ctx.lineDashOffset = -t * 12;
    circle(ctx, x, y, r);
    ctx.stroke();
    ctx.restore();
  }
}
// round6:C end.

// heroes:F1 begin. The field General's orders (generalOrders.ts): the order's ring and the marks it leaves.
import { CHARGE_TICKS, GENERAL_ORDER_RANGE, GENERAL_ORDER_RING_TICKS, HOLD_TICKS } from '../sim/rules';

/**
 * For GENERAL_ORDER_RING_TICKS after a General drawn gives an order, a ring round him: Hold the line
 * closes in to his reach, Charge and Rally spread out to it (Rally doubled). Then a small mark over each
 * unit drawn still under one: a bar for Hold, a forward chevron for Charge, fading as it runs out.
 * `tick` is the battle's tick (with the frame's share), so the ring follows the game clock.
 */
export function drawGeneralOrders(
  ctx: Ctx,
  drawn: { u: { kind: UnitKind; owner: Owner; holdUntil?: number; chargeUntil?: number }; x: number; y: number }[],
  orders: ({ kind: 'hold' | 'charge' | 'rally'; tick: number } | undefined)[],
  tick: number,
) {
  const reach = GENERAL_ORDER_RANGE * TILE;
  for (const { u, x, y } of drawn) {
    if (u.kind === 'general') {
      const f = orders[u.owner];
      const age = f ? tick - f.tick : Infinity;
      if (f && age >= 0 && age < GENERAL_ORDER_RING_TICKS) {
        const k = age / GENERAL_ORDER_RING_TICKS;
        const team = TEAM[u.owner];
        ctx.save();
        ctx.strokeStyle = team.light;
        ctx.globalAlpha = 0.85 * (1 - k);
        ctx.lineWidth = f.kind === 'hold' ? 4 : 2.5;
        if (f.kind === 'charge') ctx.setLineDash([14, 6]);
        circle(ctx, x, y, f.kind === 'hold' ? reach * (1.4 - 0.4 * k) : reach * (0.2 + 0.8 * k));
        ctx.stroke();
        if (f.kind === 'rally') {
          circle(ctx, x, y, reach * (0.1 + 0.6 * k));
          ctx.stroke();
        }
        ctx.restore();
      }
    }
    const holdLeft = u.holdUntil !== undefined ? u.holdUntil - tick : 0;
    const chargeLeft = u.chargeUntil !== undefined ? u.chargeUntil - tick : 0;
    if (holdLeft <= 0 && chargeLeft <= 0) continue;
    const team = TEAM[u.owner];
    ctx.save();
    ctx.strokeStyle = team.light;
    ctx.lineWidth = 2;
    ctx.globalAlpha = 0.4 + 0.5 * Math.min(1, holdLeft > 0 ? holdLeft / HOLD_TICKS : chargeLeft / CHARGE_TICKS);
    ctx.beginPath();
    if (holdLeft > 0) {
      ctx.moveTo(x - 5, y - 15);
      ctx.lineTo(x + 5, y - 15);
    } else {
      ctx.moveTo(x - 4, y - 13);
      ctx.lineTo(x, y - 17);
      ctx.lineTo(x + 4, y - 13);
    }
    ctx.stroke();
    ctx.restore();
  }
}
// heroes:F1 end.

// heroes:F2/F3 begin. The field General's rank badge, and the mark over a wavering unit (generalRank.ts).
/**
 * Over each General drawn whose side has reached a rank, a small plate with one star per rank above his
 * health bar. Over each unit drawn still wavering since its General fell (`waver` past `tick`), a broken
 * zigzag, fading as it runs out.
 */
export function drawGeneralRanks(
  ctx: Ctx,
  drawn: { u: { kind: UnitKind; owner: Owner; waver?: number }; x: number; y: number }[],
  ranks: number[],
  tick: number,
  waverTicks: number,
) {
  for (const { u, x, y } of drawn) {
    if (u.kind === 'general') {
      const rank = ranks[u.owner] ?? 0;
      if (rank > 0) {
        const team = TEAM[u.owner];
        const w = 8 * rank + 4;
        ctx.save();
        ctx.fillStyle = 'rgba(0,0,0,0.7)';
        ctx.fillRect(x - w / 2, y - 30, w, 10);
        ctx.fillStyle = team.light;
        for (let i = 0; i < rank; i++) star(ctx, x - w / 2 + 6 + i * 8, y - 25, 3.4);
        ctx.restore();
      }
    }
    const left = u.waver !== undefined ? u.waver - tick : 0;
    if (left <= 0) continue;
    ctx.save();
    ctx.strokeStyle = '#e8c547';
    ctx.lineWidth = 1.5;
    ctx.globalAlpha = 0.35 + 0.55 * Math.min(1, left / waverTicks);
    ctx.beginPath();
    ctx.moveTo(x - 6, y - 19);
    ctx.lineTo(x - 3, y - 22);
    ctx.lineTo(x, y - 19);
    ctx.moveTo(x + 1, y - 22);
    ctx.lineTo(x + 4, y - 19);
    ctx.lineTo(x + 7, y - 22);
    ctx.stroke();
    ctx.restore();
  }
}

/** heroes:F4. A small shield beside each General his guards box in (bodyguard.ts): a Spy cannot reach him. */
export function drawGuardShields(ctx: Ctx, drawn: { u: { id: number; kind: UnitKind; owner: Owner }; x: number; y: number }[], guarded: Set<number>) {
  for (const { u, x, y } of drawn) {
    if (u.kind !== 'general' || !guarded.has(u.id)) continue;
    const team = TEAM[u.owner];
    const cx = x + 12;
    const cy = y - 12;
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.7)';
    ctx.strokeStyle = team.light;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(cx - 4, cy - 4);
    ctx.lineTo(cx + 4, cy - 4);
    ctx.lineTo(cx + 4, cy);
    ctx.quadraticCurveTo(cx + 4, cy + 4, cx, cy + 6);
    ctx.quadraticCurveTo(cx - 4, cy + 4, cx - 4, cy);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}

function star(ctx: Ctx, cx: number, cy: number, r: number) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 ? r * 0.45 : r;
    if (i === 0) ctx.moveTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
    else ctx.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.fill();
}
// heroes:F2/F3 end.

// ---- The naval war (2026-11-11) ----------------------------------------------------------------

type ShipKind = 'gunboat' | 'destroyer' | 'submarine' | 'battleship' | 'landingcraft' | /* Naval Command (round 12) */ 'frigate' | 'cruiser' | 'minesweeper' | /* round two */ 'aircraftcarrier';

/** Hull length and beam of each ship, in pixels, nose along +x. */
const SHIP_SIZE: Record<ShipKind, [number, number]> = {
  gunboat: [22, 7],
  destroyer: [34, 9],
  submarine: [30, 7],
  battleship: [50, 14],
  landingcraft: [30, 13],
  // Naval Command (round 12).
  frigate: [30, 8],
  cruiser: [42, 11],
  minesweeper: [24, 8],
  // Island and Expanse, round two: the flat-top, longest of all.
  aircraftcarrier: [56, 16],
};

// ---------------------------------------------------------------------------------------------
// Industry (2026-11-21, setup.industry)

// ---------------------------------------------------------------------------------------------
// Supply lines (2026-11-21, setup.supply)

/** Supply lines between linked hubs, drawn under the structures: a faint dashed line, its dashes moving outward. */
export function drawSupplyLines(ctx: Ctx, hubs: Building[], t: number): void {
  const centre = (b: Building) => {
    const spec = BUILDINGS[b.kind];
    return { x: (b.x + spec.w / 2) * TILE, y: (b.y + spec.h / 2) * TILE };
  };
  ctx.save();
  ctx.lineWidth = 3;
  ctx.setLineDash([8, 6]);
  ctx.lineDashOffset = -((t * 12) % 14);
  ctx.strokeStyle = 'rgba(120,220,255,0.6)';
  const reach = SUPPLY_LINK_RANGE * TILE;
  for (let i = 0; i < hubs.length; i++)
    for (let j = i + 1; j < hubs.length; j++) {
      const a = centre(hubs[i]);
      const b = centre(hubs[j]);
      if ((a.x - b.x) ** 2 + (a.y - b.y) ** 2 > reach * reach) continue;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
  ctx.restore();
}

/** A cut-off producer's badge: an amber pill reading CUT, with what it holds on site. */
export function drawCutBadge(ctx: Ctx, cx: number, top: number, held: number, kind: BuildingKind, t: number): void {
  drawBadge(ctx, cx, top, held > 0 ? `CUT ${Math.floor(held)}${kind === 'fuelwell' ? ' fuel' : kind === 'refinery' ? ' cr' : kind === 'plantation' ? ' rub' : ''}` : 'CUT', t);
}

/** An amber warning pill over a structure (CUT, NO CREW). */
export function drawBadge(ctx: Ctx, cx: number, top: number, text: string, t: number): void {
  ctx.save();
  ctx.font = '700 11px ui-monospace, Menlo, Consolas, monospace';
  const w = ctx.measureText(text).width + 12;
  ctx.globalAlpha = 0.9 + 0.1 * Math.sin(t * 4);
  ctx.fillStyle = 'rgba(30,18,6,0.95)';
  rrect(ctx, cx - w / 2, top - 15, w, 16, 4);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,170,80,1)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = '#ffc070';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, cx, top - 7);
  ctx.restore();
}

// ---------------------------------------------------------------------------------------------
// Territory and workforce (2026-11-21, setup.territory)

/** The borders of a territory grid inside the given tile window: a line wherever a side's tile meets another's. */
export function drawBorders(ctx: Ctx, grid: Int8Array, mapW: number, tx0: number, ty0: number, tx1: number, ty1: number, colourOf: (owner: number) => string | null): void {
  ctx.save();
  ctx.lineWidth = 2;
  ctx.setLineDash([5, 4]);
  for (let y = ty0; y <= ty1; y++)
    for (let x = tx0; x <= tx1; x++) {
      const o = grid[x + y * mapW];
      if (o < 0) continue;
      const colour = colourOf(o);
      if (!colour) continue;
      ctx.strokeStyle = colour;
      ctx.beginPath();
      if (y === 0 || grid[x + (y - 1) * mapW] !== o) {
        ctx.moveTo(x * TILE, y * TILE);
        ctx.lineTo((x + 1) * TILE, y * TILE);
      }
      if (grid[x + (y + 1) * mapW] !== o) {
        ctx.moveTo(x * TILE, (y + 1) * TILE);
        ctx.lineTo((x + 1) * TILE, (y + 1) * TILE);
      }
      if (x === 0 || grid[x - 1 + y * mapW] !== o) {
        ctx.moveTo(x * TILE, y * TILE);
        ctx.lineTo(x * TILE, (y + 1) * TILE);
      }
      if (x === mapW - 1 || grid[x + 1 + y * mapW] !== o) {
        ctx.moveTo((x + 1) * TILE, y * TILE);
        ctx.lineTo((x + 1) * TILE, (y + 1) * TILE);
      }
      ctx.stroke();
    }
  ctx.restore();
}
// round7:fortification begin.
// round7:fortification end.

// round7:structures begin. Strategic structures (fireline-round7-structures.md): their art.

/** Your own Decoy on the battlefield: what it passes for, half seen through, with a dashed outline. */
export function drawOwnDecoy(ctx: Ctx, look: BuildingKind, owner: Owner, x: number, y: number, pose: BuildingPose, t: number): void {
  const spec = BUILDINGS.decoy;
  const before = ctx.globalAlpha;
  ctx.globalAlpha = before * 0.55;
  drawBuilding(ctx, look, owner, x, y, pose);
  ctx.globalAlpha = before;
  ctx.save();
  ctx.setLineDash([4, 3]);
  ctx.lineDashOffset = -((t * 8) % 7);
  ctx.strokeStyle = TEAM[owner].light;
  ctx.lineWidth = 1.5;
  ctx.strokeRect(x + 2.5, y + 2.5, spec.w * TILE - 5, spec.h * TILE - 5);
  ctx.restore();
}

/** A structure's level, as gold chevrons in its top-left corner: one for level 2, two for level 3. */
export function drawLevelChevrons(ctx: Ctx, x: number, y: number, level: number): void {
  const n = Math.max(0, level - 1);
  if (!n) return;
  ctx.save();
  ctx.lineJoin = 'miter';
  for (let i = 0; i < n; i++) {
    const cy = y + 8 - i * 3.8;
    ctx.beginPath();
    ctx.moveTo(x + 2, cy - 2.4);
    ctx.lineTo(x + 6, cy + 0.8);
    ctx.lineTo(x + 10, cy - 2.4);
    ctx.strokeStyle = 'rgba(0,0,0,0.8)';
    ctx.lineWidth = 3.2;
    ctx.stroke();
    ctx.strokeStyle = ART.hazard;
    ctx.lineWidth = 1.6;
    ctx.stroke();
  }
  ctx.restore();
}

/** Work under way on a structure: a hazard-striped bar along its foot, filling as the upgrade goes. */
export function drawUpgradeBar(ctx: Ctx, x: number, y: number, w: number, frac: number): void {
  const f = Math.max(0, Math.min(1, frac));
  ctx.fillStyle = 'rgba(0,0,0,0.7)';
  ctx.fillRect(x - 1, y - 1, w + 2, 5);
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w * f, 3);
  ctx.clip();
  hazardStripe(ctx, x, y, w, 3, 4);
  ctx.restore();
}
// round7:structures end.

// ---------------------------------------------------------------------------------------------
// Advanced production (2026-11-22, setup.production)

// ---------------------------------------------------------------------------------------------
// High tiers (2026-11-28, setup.highTiers): tier three's Outrider and Mechanised Infantry, tier
// four's Rotary Cannon, tier five's Atomic Tank; the drone section and the high-altitude planes;
// Battlefield Command and the Reactor Complex.

type HTKind = 'mechinf' | 'rotarygun' | 'atomictank';
const HT_HULL: Record<HTKind, [number, number]> = { mechinf: [25, 14], rotarygun: [24, 14], atomictank: [36, 22] };
const HT_HALF: Record<HTKind, number> = { mechinf: 28, rotarygun: 30, atomictank: 42 };
const HT_FN: Record<HTKind, VehicleFn> = {
  mechinf: (c, t, p, l) => drawMechInf(c, t, p, l),
  rotarygun: (c, t, p, l) => drawRotaryGun(c, t, p, l),
  atomictank: (c, t, p, l) => drawAtomicTank(c, t, p, l),
};

/** The three high-tier tracked vehicles: two cached layers, as tier three's are, plus live effects. */
function drawHighTierCached(ctx: Ctx, kind: HTKind, owner: Owner, team: Team, p: UnitPose) {
  const fn = HT_FN[kind];
  const hp = clamp01(p.hp, 1);
  const firing = p.firing ?? p.sinceShot < 0.15;
  const hurt = hp < 0.25 ? 3 : hp < 0.5 ? 2 : hp < 0.7 ? 1 : 0;
  const hpq = [1, 0.6, 0.4, 0.2][hurt];
  const frame = p.moving ? Math.floor(frac(p.t * 2) * 6) : 0;
  const tq = frame / 12;
  const hf = Math.round(frac(p.hull / TAU) * VANGLES) % VANGLES;
  sprite(ctx, `${kind}${owner}h${hf}/${p.moving ? frame : 'i'}/${hurt}`, HT_HALF[kind], g =>
    fn(g, team, { hull: (hf / VANGLES) * TAU, turret: 0, t: tq, moving: p.moving, cargo: 0, sinceShot: 9, hp: hpq, firing: false }, 'hull'),
  );
  if (hp < 0.5) {
    ctx.save();
    ctx.rotate(p.hull);
    hullDamage(ctx, hp, p.t, HT_HULL[kind][0], HT_HULL[kind][1], 'live');
    ctx.restore();
  }
  const tf = Math.round(frac(p.turret / TAU) * VANGLES) % VANGLES;
  const rq = Math.min(8, Math.floor(p.sinceShot / 0.05));
  sprite(ctx, `${kind}${owner}t${tf}/${rq}/${firing ? 1 : 0}`, HT_HALF[kind], g =>
    fn(g, team, { hull: 0, turret: (tf / VANGLES) * TAU, t: tq, moving: p.moving, cargo: 0, sinceShot: rq === 8 ? 9 : rq * 0.05, hp: hpq, firing }, 'turret'),
  );
  if (kind === 'rotarygun') rotarySpin(ctx, p.turret, p.t, p.sinceShot);
  else if (kind === 'atomictank') reactorGlow(ctx, p.hull, p.t, hp);
  else if (!p.moving) dismountedSquad(ctx, p.hull, team, p.t);
}

/** Mechanised Infantry halted: the squad out of the back, kneeling in a fan behind the carrier. */
function dismountedSquad(ctx: Ctx, hull: number, team: Team, t: number) {
  ctx.save();
  ctx.rotate(hull);
  for (const [sx, sy] of [
    [-16, -6],
    [-18, 0],
    [-16, 6],
    [-12, -9],
    [-12, 9],
  ] as const) {
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    circle(ctx, sx + 0.8, sy + 1, 1.9);
    ctx.fill();
    ctx.fillStyle = team.main;
    circle(ctx, sx, sy, 1.8);
    ctx.fill();
    ctx.fillStyle = '#3c4334';
    circle(ctx, sx + 0.3, sy, 1.05);
    ctx.fill();
  }
  ctx.fillStyle = `rgba(255,220,140,${0.25 + 0.25 * Math.sin(t * 7)})`;
  circle(ctx, -20, 0, 0.8);
  ctx.fill();
  ctx.restore();
}

/** The Rotary Cannon's barrels blur and flash live while it fires. */
function rotarySpin(ctx: Ctx, ang: number, t: number, since: number) {
  if (since > 0.9) return;
  ctx.save();
  ctx.rotate(ang);
  const k = 1 - since / 0.9;
  ctx.fillStyle = `rgba(200,210,215,${0.35 * k})`;
  const ph = frac(t * 30);
  for (let i = 0; i < 3; i++) ctx.fillRect(4, -2.4 + ((i + ph) % 3) * 1.8, 14, 0.9);
  if (since < 0.12) {
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = 'rgba(255,214,130,0.9)';
    ctx.beginPath();
    ctx.moveTo(18.5, -2.6);
    ctx.lineTo(25 + Math.sin(t * 60) * 1.5, 0);
    ctx.lineTo(18.5, 2.6);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

/** The Atomic Tank's reactor glows green, live; a badly hurt one flickers. */
function reactorGlow(ctx: Ctx, hull: number, t: number, hp: number) {
  ctx.save();
  ctx.rotate(hull);
  ctx.globalCompositeOperation = 'lighter';
  const flicker = hp < 0.3 ? (frac(t * 7) < 0.5 ? 0.4 : 1) : 1;
  alpha(ctx, (0.45 + 0.2 * Math.sin(t * 4)) * flicker);
  ctx.fillStyle = '#7dff9a';
  circle(ctx, -13, 0, 2.2);
  ctx.fill();
  alpha(ctx, 0.18 * flicker);
  circle(ctx, -13, 0, 6.5);
  ctx.fill();
  ctx.restore();
  alpha(ctx, 1);
}

/**
 * Grand War construction (construction.ts): a building site. A dug pad with a dashed line in the
 * side's colour, the scaffold's full frame, the structure rising inside it as the work goes, one
 * hard-hatted figure per worker on the rising edge, and the progress below. With no crew the figures
 * are gone and the frame stands empty: the player can see at a glance that the site is waiting.
 */
export function drawConstruction(ctx: Ctx, kind: BuildingKind, owner: Owner, x: number, y: number, frac: number, crew: number, t: number): void {
  const spec = BUILDINGS[kind];
  const w = spec.w * TILE;
  const h = spec.h * TILE;
  const team = TEAM[owner];
  const f = Math.max(0, Math.min(1, frac));
  ctx.save();
  ctx.translate(x, y);
  // The pad: churned earth, and the footprint pegged out in the side's colour.
  ctx.fillStyle = 'rgba(92,70,44,0.55)';
  rrect(ctx, 1, 1, w - 2, h - 2, 3);
  ctx.fill();
  ctx.setLineDash([5, 4]);
  ctx.strokeStyle = team.main;
  ctx.lineWidth = 2;
  rrect(ctx, 1.5, 1.5, w - 3, h - 3, 3);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();
  // The structure, risen as far as the work has gone (drawBuilding clips it and draws its scaffold).
  if (f > 0.02) drawBuilding(ctx, kind, owner, x, y, { t, rise: Math.max(0.04, Math.min(0.97, f)), lowPower: false, turret: -Math.PI / 4, sinceShot: 9 });
  ctx.save();
  ctx.translate(x, y);
  // The scaffold's frame still to fill: corner poles and the top rail, above the work.
  ctx.strokeStyle = 'rgba(200,170,90,0.6)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(2, h - h * f);
  ctx.lineTo(2, 2);
  ctx.lineTo(w - 2, 2);
  ctx.lineTo(w - 2, h - h * f);
  ctx.stroke();
  // The workers, along the rising edge, each moving to and fro on its own beat.
  const edge = Math.max(6, h - h * f - 2);
  for (let i = 0; i < crew; i++) {
    const span = w - 10;
    const phase = t * (0.6 + 0.17 * i) + i * 1.9;
    const wx = 5 + ((Math.sin(phase) + 1) / 2) * span;
    const wy = Math.min(h - 6, edge + (i % 2) * 5);
    const bob = Math.abs(Math.sin(phase * 3)) * 1.5;
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.beginPath();
    ctx.ellipse(wx + 1, wy + 5, 4, 1.6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = team.dark;
    ctx.fillRect(wx - 2.5, wy - 2 - bob, 5, 7);
    ctx.strokeStyle = 'rgba(0,0,0,0.6)';
    ctx.lineWidth = 1;
    ctx.strokeRect(wx - 2.5, wy - 2 - bob, 5, 7);
    ctx.fillStyle = '#f0c030';
    ctx.beginPath();
    ctx.arc(wx, wy - 4 - bob, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
  drawUpgradeBar(ctx, x + 4, y + h - 6, w - 8, f);
}

// ---------------------------------------------------------------------------------------------
// Ground vehicles: the Lauburu kit (fireline-vehicles-lauburu-design.md).
//
// Every ground vehicle is built from the same few parts, so the whole fleet reads as one family:
//
//  - Faceted planes (facet): each armour body is a convex polygon with a bevel round its edge.
//    The flat top plane carries the side's colour as one confident field; every bevel is a
//    separate plane, its tone chosen from its own outward normal against the world light (top
//    left), so a hull reads as cut solid, not airbrushed, and stays correct at every facing.
//  - The livery (gunwale, bow band, insignia, numeral): a fine pinstripe down each flank in the
//    side's stripe colour, a band across the deck where the glacis begins (so the hull's heading
//    reads at a glance, apart from the turret's), the side's mark as a designed badge, and a
//    model numeral drawn in flared-terminal strokes.
//  - Running gear and weapons in one neutral graphite, with a band of the side's colour at each
//    muzzle, the way a trainera's oar blades carry the club's colour.
//  - Two reading distances (lod): hairlines, bolts and numerals are drawn only when the sprite is
//    rendered at 2.5 device pixels to the unit or more, so the battle zoom keeps a clean
//    silhouette and colour blocks and the close zoom gets the engineering.

type Pt = readonly [number, number];
type Tone = { readonly main: string; readonly dark: string; readonly light: string };

/** The Lauburu palette: the neutrals every side shares. */
const LB = {
  bone: '#f0e8d4',
  boneShade: '#c8bea6',
  ink: '#15171a',
  outline: 'rgba(13,15,17,0.92)',
  graphite: '#373b3e',
  graphiteHi: '#646b70',
  graphiteLo: '#1f2224',
  steel: '#8b9297',
  glass: '#86c3d8',
  glassDeep: '#1b313b',
  lamp: '#fff3c8',
  lampOff: '#cfc29c',
  butano: '#ee7b1e',
  signal: '#e8b42a',
  mender: '#2f9e57',
  enamel: { main: '#d9d2c1', dark: '#7d786c', light: '#f7f2e6' } as Tone,
  gunmetal: { main: '#4a5157', dark: '#1f2326', light: '#8f989f' } as Tone,
  chassis: { main: '#52585c', dark: '#25292b', light: '#8c9499' } as Tone,
};

const mixMemo = new Map<string, string>();
/** Mixes two #rrggbb colours; memoised, since a sprite asks for the same few tones again and again. */
function mix(a: string, b: string, t: number): string {
  const q = Math.round(Math.max(0, Math.min(1, t)) * 40) / 40;
  const key = a + b + q;
  let v = mixMemo.get(key);
  if (!v) {
    const pa = parseInt(a.slice(1), 16);
    const pb = parseInt(b.slice(1), 16);
    const ch = (s: number) => Math.round(((pa >> s) & 255) * (1 - q) + ((pb >> s) & 255) * q);
    v = `rgb(${ch(16)},${ch(8)},${ch(0)})`;
    mixMemo.set(key, v);
  }
  return v;
}

/** How squarely a plane with local outward normal (nx, ny), in a frame turned by `ang`, faces the light. -1..1. */
function sun(ang: number, nx: number, ny: number): number {
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  return -(nx * c - ny * s + (nx * s + ny * c)) * 0.7071;
}

/** A plane's colour from its light: towards `light` when lit, `dark` when turned away. */
function planeTone(k: Tone, d: number): string {
  return d >= 0 ? mix(k.main, k.light, Math.min(1, d) * 0.6) : mix(k.main, k.dark, Math.min(1, -d) * 0.8);
}

/** Device pixels per unit in the current transform: the sprite cache draws at its own resolution. */
function lod(ctx: Ctx): number {
  const m = ctx.getTransform();
  return Math.hypot(m.a, m.b);
}
const FINE = 2.5;
/** The hull's field sits a shade under the side's colour, the turret a shade over: an order of planes. */
const HULL_LIFT = -0.08;
const TURRET_LIFT = 0.3;

function poly(ctx: Ctx, pts: readonly Pt[]) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath();
}

function inward(a: Pt, b: Pt): [number, number] {
  const ex = b[0] - a[0];
  const ey = b[1] - a[1];
  const l = Math.hypot(ex, ey) || 1;
  return [-ey / l, ex / l];
}

/** A convex polygon (clockwise on screen) moved in by d on every edge. */
function inset(pts: readonly Pt[], d: number): Pt[] {
  const n = pts.length;
  const out: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const a = inward(pts[(i + n - 1) % n], pts[i]);
    const b = inward(pts[i], pts[(i + 1) % n]);
    const k = d / (1 + a[0] * b[0] + a[1] * b[1]);
    out.push([pts[i][0] + (a[0] + b[0]) * k, pts[i][1] + (a[1] + b[1]) * k]);
  }
  return out;
}

/**
 * A faceted armour body: the outline, a bevel plane on every edge toned by its own normal, and
 * the flat top plane (`top`, or the side's colour lifted toward its light by `lift`). Returns the
 * top plane's polygon, for the livery to follow.
 */
function facet(ctx: Ctx, pts: readonly Pt[], ang: number, bevel: number, k: Tone, lift = 0, top?: string | CanvasGradient): Pt[] {
  const inner = inset(pts, bevel);
  const n = pts.length;
  ctx.fillStyle = k.main;
  poly(ctx, pts);
  ctx.fill();
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const w = inward(pts[i], pts[j]);
    ctx.fillStyle = planeTone(k, sun(ang, -w[0], -w[1]) * 0.9 - 0.08);
    ctx.beginPath();
    ctx.moveTo(pts[i][0], pts[i][1]);
    ctx.lineTo(pts[j][0], pts[j][1]);
    ctx.lineTo(inner[j][0], inner[j][1]);
    ctx.lineTo(inner[i][0], inner[i][1]);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = top ?? (lift > 0 ? mix(k.main, k.light, lift) : lift < 0 ? mix(k.main, k.dark, -lift) : k.main);
  poly(ctx, inner);
  ctx.fill();
  ctx.strokeStyle = LB.outline;
  ctx.lineWidth = lod(ctx) >= FINE ? 0.65 : 0.85;
  poly(ctx, pts);
  ctx.stroke();
  return inner;
}

/** A flat plane laid on a body (a glacis, a deck panel), toned by the way it tilts: n is its lean. */
function plate(ctx: Ctx, pts: readonly Pt[], ang: number, k: Tone, nx: number, ny: number, edge = true) {
  ctx.fillStyle = planeTone(k, sun(ang, nx, ny));
  poly(ctx, pts);
  ctx.fill();
  if (edge) {
    ctx.strokeStyle = 'rgba(13,15,17,0.45)';
    ctx.lineWidth = 0.4;
    ctx.stroke();
  }
}

/**
 * The shadow a body throws down and to the right: a hard core and a soft halo, offset in world
 * space whatever the facing. `pts` in the body's own frame.
 */
function castShadow(ctx: Ctx, ang: number, pts: readonly Pt[], lift = 1) {
  ctx.save();
  ctx.translate(2.2 * lift, 3 * lift);
  ctx.rotate(ang);
  ctx.fillStyle = 'rgba(0,0,0,0.13)';
  poly(ctx, inset(pts, -1.4));
  ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.26)';
  poly(ctx, pts);
  ctx.fill();
  ctx.restore();
}

/** A turret's own shadow on the hull, in the turret's frame: a world offset turned into it. */
function turretShadow(ctx: Ctx, ang: number, pts: readonly Pt[], d = 1.6) {
  const c = Math.cos(-ang);
  const s = Math.sin(-ang);
  const wx = d * 0.75;
  const wy = d;
  ctx.save();
  ctx.translate(wx * c - wy * s, wx * s + wy * c);
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  poly(ctx, pts);
  ctx.fill();
  ctx.restore();
}

/** A rectangle as points, clockwise. */
function box(x: number, y: number, w: number, h: number): Pt[] {
  return [
    [x, y],
    [x + w, y],
    [x + w, y + h],
    [x, y + h],
  ];
}

/** A rectangle with its corners cut by c: the octagon most hulls and turrets start from. */
function chamfer(x: number, y: number, w: number, h: number, c: number, cf = c): Pt[] {
  return [
    [x + c, y],
    [x + w - cf, y],
    [x + w, y + cf],
    [x + w, y + h - cf],
    [x + w - cf, y + h],
    [x + c, y + h],
    [x, y + h - c],
    [x, y + c],
  ];
}

/**
 * A track run, seen from above: the dark belt, grousers that roll with pose.t, a centre row of
 * guide horns, the sprocket and idler at the ends, and the outer edge lit or shaded by facing.
 */
function track(ctx: Ctx, ang: number, x0: number, x1: number, yc: number, w: number, t: number, moving: boolean) {
  const side = yc < 0 ? -1 : 1;
  const len = x1 - x0;
  const y = yc - w / 2;
  ctx.fillStyle = LB.ink;
  rrect(ctx, x0, y, len, w, Math.min(w * 0.42, 2.4));
  ctx.fill();
  ctx.save();
  rrect(ctx, x0, y, len, w, Math.min(w * 0.42, 2.4));
  ctx.clip();
  ctx.fillStyle = LB.graphiteLo;
  ctx.fillRect(x0, y + 0.45, len, w - 0.9);
  const pitch = 1.9;
  const ph = moving ? frac(t * 4.5) * pitch : 0;
  ctx.fillStyle = LB.graphite;
  ctx.beginPath();
  for (let i = x0 + ph - pitch; i < x1; i += pitch) {
    ctx.rect(i, y + 0.55, 1.05, w * 0.5 - 0.95);
    ctx.rect(i, yc + 0.4, 1.05, w * 0.5 - 0.95);
  }
  ctx.fill();
  // The lit faces of the grousers.
  const d = sun(ang, 1, 0) > 0 ? 0 : 0.7;
  ctx.fillStyle = 'rgba(160,168,172,0.28)';
  ctx.beginPath();
  for (let i = x0 + ph - pitch; i < x1; i += pitch) ctx.rect(i + d, y + 0.55, 0.35, w - 1.1);
  ctx.fill();
  // The outer edge of the belt, lit when it faces the light.
  ctx.fillStyle = sun(ang, 0, side) > 0 ? 'rgba(170,178,182,0.55)' : 'rgba(0,0,0,0.4)';
  ctx.fillRect(x0, side < 0 ? y : y + w - 0.55, len, 0.55);
  ctx.restore();
  // Sprocket at the front, idler at the back: two hubs showing past the belt's ends.
  ctx.fillStyle = LB.graphiteHi;
  for (const hx of [x1 - w * 0.42, x0 + w * 0.42]) {
    circle(ctx, hx, yc, w * 0.2);
    ctx.fill();
  }
}

/**
 * A tyre, from above: the black carcass, chevron tread rolling with pose.t, a lit or shaded
 * sidewall on its outer face.
 */
function tyre(ctx: Ctx, ang: number, x: number, y: number, len: number, wid: number, t: number, moving: boolean) {
  const side = y < 0 ? -1 : 1;
  ctx.fillStyle = LB.ink;
  rrect(ctx, x - len / 2, y - wid / 2, len, wid, Math.min(wid, len) * 0.38);
  ctx.fill();
  ctx.save();
  rrect(ctx, x - len / 2, y - wid / 2, len, wid, Math.min(wid, len) * 0.38);
  ctx.clip();
  const pitch = 1.25;
  const ph = moving ? frac(t * 6) * pitch : 0;
  ctx.strokeStyle = LB.graphite;
  ctx.lineWidth = 0.55;
  ctx.beginPath();
  for (let i = x - len / 2 - pitch + ph; i < x + len / 2 + pitch; i += pitch) {
    ctx.moveTo(i - 0.5, y - wid / 2 + 0.3);
    ctx.lineTo(i + 0.2, y);
    ctx.lineTo(i - 0.5, y + wid / 2 - 0.3);
  }
  ctx.stroke();
  ctx.fillStyle = sun(ang, 0, side) > 0 ? 'rgba(170,178,182,0.5)' : 'rgba(0,0,0,0.45)';
  ctx.fillRect(x - len / 2, side < 0 ? y - wid / 2 : y + wid / 2 - 0.5, len, 0.5);
  ctx.restore();
}

/**
 * A gun tube along +x from x0 (minus recoil): a shadow on what lies below, the lit and shaded
 * halves of the tube, a fume extractor, thermal-sleeve joints, a band of the side's colour at the
 * muzzle and the brake. `ang` is the frame's world angle, for the light.
 */
function gun(ctx: Ctx, ang: number, team: Team | null, x0: number, len: number, w: number, recoil: number, hot: boolean, brake = true) {
  const x = x0 - recoil;
  const fine = lod(ctx) >= FINE;
  turretShadow(ctx, ang, box(x, -w / 2, len, w), 1.3);
  const up = sun(ang, 0, -1) > 0;
  ctx.fillStyle = LB.graphite;
  ctx.fillRect(x, -w / 2, len, w);
  ctx.fillStyle = LB.graphiteHi;
  ctx.fillRect(x, up ? -w / 2 : w / 2 - w * 0.32, len, w * 0.32);
  ctx.fillStyle = LB.graphiteLo;
  ctx.fillRect(x, up ? w / 2 - w * 0.22 : -w / 2, len, w * 0.22);
  // Fume extractor.
  ctx.fillStyle = LB.graphite;
  ctx.fillRect(x + len * 0.42, -w / 2 - 0.35, len * 0.16, w + 0.7);
  ctx.fillStyle = up ? LB.graphiteHi : LB.graphiteLo;
  ctx.fillRect(x + len * 0.42, up ? -w / 2 - 0.35 : w / 2, len * 0.16, 0.35);
  if (fine) {
    ctx.fillStyle = LB.ink;
    for (const f of [0.25, 0.68]) ctx.fillRect(x + len * f, -w / 2, 0.3, w);
  }
  // The side's colour at the muzzle: the oar blade.
  if (team) {
    ctx.fillStyle = team.main;
    ctx.fillRect(x + len - 2.6 - (brake ? 1.6 : 0), -w / 2, 1.5, w);
    ctx.fillStyle = team.stripe;
    ctx.fillRect(x + len - 2.6 - (brake ? 1.6 : 0) + 1.5, -w / 2, 0.35, w);
  }
  if (brake) {
    ctx.fillStyle = LB.ink;
    ctx.fillRect(x + len - 1.8, -w / 2 - 0.55, 1.9, w + 1.1);
    ctx.fillStyle = LB.graphiteHi;
    ctx.fillRect(x + len - 1.8, up ? -w / 2 - 0.55 : w / 2 + 0.25, 1.9, 0.3);
    if (fine) {
      ctx.fillStyle = LB.graphite;
      ctx.fillRect(x + len - 1.2, -w / 2 - 0.55, 0.5, w + 1.1);
    }
  }
  if (hot) {
    ctx.fillStyle = 'rgba(255,170,80,0.9)';
    ctx.fillRect(x + len - 0.4, -w / 2 + 0.2, 0.6, w - 0.4);
  }
}

/** A round hatch: a ring, a lid lit on the side toward the light, a hinge. */
function hatch(ctx: Ctx, ang: number, x: number, y: number, r: number, ring: string) {
  ctx.fillStyle = ring;
  circle(ctx, x, y, r);
  ctx.fill();
  ctx.strokeStyle = LB.outline;
  ctx.lineWidth = 0.45;
  ctx.stroke();
  const la = Math.atan2(-1, -1) - ang;
  const fine = lod(ctx) >= FINE;
  ctx.fillStyle = fine ? LB.graphite : ring;
  circle(ctx, x, y, r * 0.72);
  ctx.fill();
  ctx.strokeStyle = 'rgba(235,238,240,0.55)';
  ctx.lineWidth = r * 0.22;
  ctx.beginPath();
  ctx.arc(x, y, r * 0.6, la - 1.1, la + 1.1);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(0,0,0,0.55)';
  ctx.beginPath();
  ctx.arc(x, y, r * 0.6, la + Math.PI - 1.1, la + Math.PI + 1.1);
  ctx.stroke();
  if (fine) {
    ctx.fillStyle = LB.ink;
    ctx.fillRect(x - r * 0.75, y - r * 0.1, r * 0.45, r * 0.2);
  }
}

/** A vision block or sight: a dark housing with a glass face toward +x and a glint. */
function sight(ctx: Ctx, x: number, y: number, w: number, h: number) {
  ctx.fillStyle = LB.ink;
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = LB.glass;
  ctx.fillRect(x + w * 0.55, y + h * 0.18, w * 0.35, h * 0.64);
  if (lod(ctx) >= FINE) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(x + w * 0.6, y + h * 0.22, w * 0.12, h * 0.25);
  }
}

/** A recessed grille: a dark well with n slats across it, lit on their upper edges. */
function grille(ctx: Ctx, x: number, y: number, w: number, h: number, n: number, across = true) {
  ctx.fillStyle = LB.ink;
  ctx.fillRect(x, y, w, h);
  if (lod(ctx) < FINE) return;
  ctx.fillStyle = LB.graphite;
  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    if (across) ctx.rect(x + 0.3 + (i * (w - 0.6)) / n, y + 0.3, ((w - 0.6) / n) * 0.55, h - 0.6);
    else ctx.rect(x + 0.3, y + 0.3 + (i * (h - 0.6)) / n, w - 0.6, ((h - 0.6) / n) * 0.55);
  }
  ctx.fill();
}

/**
 * A fan cover cut like an argizaiola's chip-carved rosette: n wedges alternately catching and
 * losing the light, inside a ring.
 */
function rosette(ctx: Ctx, ang: number, x: number, y: number, r: number, n: number) {
  ctx.fillStyle = LB.ink;
  circle(ctx, x, y, r);
  ctx.fill();
  if (lod(ctx) < FINE && r < 3) {
    ctx.fillStyle = LB.graphite;
    circle(ctx, x, y, r * 0.6);
    ctx.fill();
    return;
  }
  const la = Math.atan2(-1, -1) - ang;
  for (let pass = 0; pass < 2; pass++) {
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * TAU + 0.2;
      const lit = Math.cos(a0 + Math.PI / n - la) > 0;
      if ((pass === 0) !== lit) continue;
      ctx.moveTo(x, y);
      ctx.arc(x, y, r * 0.82, a0, a0 + (TAU / n) * 0.62);
      ctx.closePath();
    }
    ctx.fillStyle = pass === 0 ? LB.graphiteHi : LB.graphite;
    ctx.fill();
  }
  ctx.fillStyle = LB.ink;
  circle(ctx, x, y, r * 0.22);
  ctx.fill();
}

/** A headlamp in its guard. */
function headlamp(ctx: Ctx, x: number, y: number, on: boolean, s = 1) {
  ctx.fillStyle = LB.ink;
  ctx.fillRect(x - 0.3 * s, y - 0.95 * s, 1.5 * s, 1.9 * s);
  ctx.fillStyle = on ? LB.lamp : LB.lampOff;
  ctx.fillRect(x, y - 0.65 * s, 0.95 * s, 1.3 * s);
}

/** The path of a side's mark, centred, of radius s. */
function markPath(ctx: Ctx, mark: string, x: number, y: number, s: number) {
  ctx.beginPath();
  if (mark === 'diamond') {
    ctx.moveTo(x, y - s);
    ctx.lineTo(x + s * 0.78, y);
    ctx.lineTo(x, y + s);
    ctx.lineTo(x - s * 0.78, y);
  } else if (mark === 'circle') {
    ctx.arc(x, y, s * 0.86, 0, TAU);
  } else if (mark === 'square') {
    ctx.rect(x - s * 0.74, y - s * 0.74, s * 1.48, s * 1.48);
  } else {
    ctx.moveTo(x - s, y - s * 0.68);
    ctx.lineTo(x + s, y - s * 0.68);
    ctx.lineTo(x, y + s * 0.95);
  }
  ctx.closePath();
}

/**
 * The side's mark as a designed badge: the shape in the stripe colour, an inline of the side's
 * dark cut inside it (the inline lettering of the euskal letra signs), on a hairline ink keyline.
 * Drawn upright in the frame it is given.
 */
function insignia(ctx: Ctx, team: Team, x: number, y: number, s: number) {
  markPath(ctx, team.mark, x, y, s + 0.45);
  ctx.fillStyle = LB.ink;
  ctx.fill();
  markPath(ctx, team.mark, x, y, s);
  ctx.fillStyle = team.stripe;
  ctx.fill();
  if (lod(ctx) * s < 4) return;
  markPath(ctx, team.mark, x, y, s * 0.46);
  ctx.fillStyle = team.mark === 'square' ? team.main : team.dark;
  ctx.fill();
}

/**
 * The lauburu: four comma heads turning about a point, each a half disc with a small lobe added
 * at its tip and bitten out at its root. r is the whole mark's radius.
 */
function lauburu(ctx: Ctx, x: number, y: number, r: number, rot: number) {
  const R = r / 2;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.beginPath();
  for (let k = 0; k < 4; k++) {
    const c = Math.cos((k * Math.PI) / 2);
    const s = Math.sin((k * Math.PI) / 2);
    const P = (px: number, py: number): [number, number] => [px * c - py * s, px * s + py * c];
    const a = k * (Math.PI / 2);
    const [x0, y0] = P(0, 0);
    ctx.moveTo(x0, y0);
    const [cx1, cy1] = P(R, 0);
    ctx.arc(cx1, cy1, R, Math.PI + a, TAU + a);
    const [cx2, cy2] = P(1.5 * R, 0);
    ctx.arc(cx2, cy2, R / 2, a, Math.PI + a);
    const [cx3, cy3] = P(0.5 * R, 0);
    ctx.arc(cx3, cy3, R / 2, a, Math.PI + a, true);
    ctx.closePath();
  }
  ctx.fill();
  ctx.restore();
}

/**
 * Model numerals, drawn as strokes on a 1 x 1.6 grid with flared terminals (the wedge ends of
 * euskal letra). Each digit is a list of polylines in 0..1 units.
 */
const DIGITS: Record<string, number[][]> = {
  '0': [[0, 0, 1, 0, 1, 1, 0, 1, 0, 0]],
  '1': [
    [0.15, 0.2, 0.55, 0, 0.55, 1],
    [0.15, 1, 0.95, 1],
  ],
  '2': [[0, 0, 1, 0, 1, 0.5, 0, 0.5, 0, 1, 1, 1]],
  '3': [
    [0, 0, 1, 0, 1, 1, 0, 1],
    [0.3, 0.5, 1, 0.5],
  ],
  '4': [
    [0, 0, 0, 0.62, 1, 0.62],
    [0.72, 0.3, 0.72, 1],
  ],
  '5': [[1, 0, 0, 0, 0, 0.48, 1, 0.48, 1, 1, 0, 1]],
  '6': [[1, 0, 0, 0, 0, 1, 1, 1, 1, 0.5, 0, 0.5]],
  '7': [[0, 0, 1, 0, 0.42, 1]],
  '8': [
    [0, 0, 1, 0, 1, 1, 0, 1, 0, 0],
    [0, 0.5, 1, 0.5],
  ],
  '9': [[1, 0.5, 0, 0.5, 0, 0, 1, 0, 1, 1, 0, 1]],
};

/** A model number, h units tall, centred on (x, y), drawn only where it can be read. */
function numeral(ctx: Ctx, text: string, x: number, y: number, h: number, colour: string, rot = 0) {
  if (lod(ctx) * h < 6) return;
  const w = h * 0.56;
  const sw = h * 0.17;
  const gap = h * 0.24;
  const total = text.length * w + (text.length - 1) * gap;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.strokeStyle = colour;
  ctx.fillStyle = colour;
  ctx.lineWidth = sw;
  ctx.lineJoin = 'miter';
  ctx.lineCap = 'butt';
  for (let i = 0; i < text.length; i++) {
    const ox = -total / 2 + i * (w + gap) + sw / 2;
    const gw = w - sw;
    const gh = h - sw;
    const oy = -h / 2 + sw / 2;
    for (const line of DIGITS[text[i]] ?? []) {
      ctx.beginPath();
      for (let k = 0; k < line.length; k += 2) {
        const px = ox + line[k] * gw;
        const py = oy + line[k + 1] * gh;
        if (k) ctx.lineTo(px, py);
        else ctx.moveTo(px, py);
      }
      const closed = line[0] === line[line.length - 2] && line[1] === line[line.length - 1];
      if (closed) ctx.closePath();
      ctx.stroke();
      if (closed) continue;
      // Flared terminals: a wedge across each open end, wider than the stroke.
      for (const e of [0, line.length - 2]) {
        const px = ox + line[e] * gw;
        const py = oy + line[e + 1] * gh;
        const nx = e ? line[e - 2] : line[2];
        const ny = e ? line[e - 1] : line[3];
        const dx = ox + nx * gw - px;
        const dy = oy + ny * gh - py;
        const l = Math.hypot(dx, dy) || 1;
        const ux = dx / l;
        const uy = dy / l;
        const f = sw * 0.95;
        ctx.beginPath();
        ctx.moveTo(px - uy * f - ux * sw * 0.5, py + ux * f - uy * sw * 0.5);
        ctx.lineTo(px + uy * f - ux * sw * 0.5, py - ux * f - uy * sw * 0.5);
        ctx.lineTo(px + ux * sw * 1.4, py + uy * sw * 1.4);
        ctx.closePath();
        ctx.fill();
      }
    }
  }
  ctx.restore();
}

/**
 * The livery's gunwale and bow band on a deck, in the side's stripe colour: a pinstripe down each
 * flank from x0 to x1 at +-y, and a band across at the bow end, w wide.
 */
function gunwale(ctx: Ctx, team: Team, x0: number, x1: number, y: number, band: number) {
  ctx.fillStyle = team.stripe;
  ctx.fillRect(x0, -y - 0.28, x1 - x0, 0.56);
  ctx.fillRect(x0, y - 0.28, x1 - x0, 0.56);
  if (band > 0) ctx.fillRect(x1, -y - 0.28, band, y * 2 + 0.56);
}

/** Hairline panel joints and bolt heads, only at the close reading distance. */
function seams(ctx: Ctx, lines: number[][], bolts: number[] = []) {
  if (lod(ctx) < FINE) return;
  ctx.strokeStyle = 'rgba(10,12,14,0.42)';
  ctx.lineWidth = 0.3;
  ctx.beginPath();
  for (const l of lines) {
    ctx.moveTo(l[0], l[1]);
    for (let k = 2; k < l.length; k += 2) ctx.lineTo(l[k], l[k + 1]);
  }
  ctx.stroke();
  if (bolts.length) {
    ctx.fillStyle = 'rgba(10,12,14,0.5)';
    ctx.beginPath();
    for (let k = 0; k < bolts.length; k += 2) ctx.rect(bolts[k] - 0.2, bolts[k + 1] - 0.2, 0.4, 0.4);
    ctx.fill();
  }
}

/** A whip antenna from (x, y), streaming back, swaying while the vehicle moves. */
function whip(ctx: Ctx, p: UnitPose, x: number, y: number, len: number, rate = 9) {
  const sway = p.moving ? Math.sin(p.t * rate) * 1.4 : 0.4;
  ctx.strokeStyle = 'rgba(15,16,18,0.8)';
  ctx.lineWidth = 0.45;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.quadraticCurveTo(x - len * 0.5, y + 0.6 + sway * 0.4, x - len, y + 1.2 + sway);
  ctx.stroke();
  ctx.fillStyle = LB.ink;
  circle(ctx, x, y, 0.55);
  ctx.fill();
}

// ---------------------------------------------------------------------------------------------
// The Battle Tank (model 21): the fleet's reference. An eight-sided hull with a lit glacis, the
// gunwale and bow band, an engine deck with a rosette fan between two grilles; a six-sided
// turret with cupola, loader's hatch, sight, the side's badge and its number.

const TANK_HULL: Pt[] = [
  [-10.6, -6.9],
  [6.2, -6.9],
  [11.6, -4.5],
  [11.6, 4.5],
  [6.2, 6.9],
  [-10.6, 6.9],
  [-11.8, 5.6],
  [-11.8, -5.6],
];
const TANK_TURRET: Pt[] = [
  [-7.4, -3.1],
  [-5.8, -4.5],
  [1.8, -4.9],
  [6, -2.2],
  [6, 2.2],
  [1.8, 4.9],
  [-5.8, 4.5],
  [-7.4, 3.1],
];

function drawTank(ctx: Ctx, team: Team, p: UnitPose, layer: Layer = 'all') {
  const hp = clamp01(p.hp, 1);
  const firing = p.firing ?? p.sinceShot < 0.15;
  if (layer !== 'turret') {
    const a = p.hull;
    castShadow(ctx, a, chamfer(-12.6, -10.3, 25.2, 20.6, 2.4));
    ctx.save();
    ctx.rotate(a);
    track(ctx, a, -12.6, 12.6, -7.7, 5.2, p.t, p.moving);
    track(ctx, a, -12.6, 12.6, 7.7, 5.2, p.t, p.moving);
    facet(ctx, TANK_HULL, a, 1.25, team, HULL_LIFT);
    // Glacis: a lit plane leaning forward, carrying the bow number like a trainera's.
    plate(
      ctx,
      [
        [6.1, -5.65],
        [10.35, -3.75],
        [10.35, 3.75],
        [6.1, 5.65],
      ],
      a,
      team,
      0.7,
      0,
    );
    numeral(ctx, '21', 8.1, 0, 2.3, team.stripe, Math.PI / 2);
    gunwale(ctx, team, -7.4, 4.9, 4.85, 1.0);
    // Engine deck at the stern: a recessed panel, two grilles and the rosette fan between them.
    ctx.fillStyle = mix(team.main, team.dark, 0.55);
    ctx.fillRect(-10.9, -4.5, 3.9, 9);
    grille(ctx, -10.6, -4.2, 3.3, 2.7, 4);
    grille(ctx, -10.6, 1.5, 3.3, 2.7, 4);
    rosette(ctx, a, -8.95, 0, 1.15, 6);
    // Exhausts at the rear corners, lamps at the bow.
    ctx.fillStyle = LB.ink;
    ctx.fillRect(-12.3, -5.2, 1.5, 1.8);
    ctx.fillRect(-12.3, 3.4, 1.5, 1.8);
    headlamp(ctx, 10.4, -4.6, p.moving);
    headlamp(ctx, 10.4, 4.6, p.moving);
    if (lod(ctx) >= FINE) {
      // Tow eyes at the bow, spare track links on the glacis' shoulders.
      ctx.fillStyle = LB.ink;
      ctx.fillRect(11.4, -2.6, 0.9, 1.1);
      ctx.fillRect(11.4, 1.5, 0.9, 1.1);
      ctx.fillStyle = LB.graphite;
      for (const sy of [-1, 1]) for (let i = 0; i < 2; i++) ctx.fillRect(6.9 + i * 1.3, sy > 0 ? 4.1 - i * 0.55 : -5.2 + i * 0.55, 1.05, 1.1);
    }
    // The turret ring, a dark race round the turret's foot.
    ctx.strokeStyle = 'rgba(10,12,14,0.5)';
    ctx.lineWidth = 0.6;
    circle(ctx, -0.6, 0, 5.6);
    ctx.stroke();
    seams(
      ctx,
      [
        [-7, -5.6, -7, 5.6],
        [6.1, -5.65, 6.1, 5.65],
      ],
      [-9.6, -5.5, -6.4, -5.5, -3.2, -5.5, 0, -5.5, 3.2, -5.5, -9.6, 5.5, -6.4, 5.5, -3.2, 5.5, 0, 5.5, 3.2, 5.5],
    );
    hullDamage(ctx, hp, p.t, 22, 13, layer === 'all' ? 'both' : 'static');
    ctx.restore();
  }
  if (layer !== 'hull') {
    const a = p.turret;
    ctx.save();
    ctx.rotate(a);
    const recoil = Math.max(0, 2.6 - p.sinceShot * 12);
    gun(ctx, a, team, 5, 13, 2.4, recoil, firing);
    turretShadow(ctx, a, TANK_TURRET);
    const top = facet(ctx, TANK_TURRET, a, 1.15, team, TURRET_LIFT);
    ctx.strokeStyle = team.stripe;
    ctx.globalAlpha = baseAlpha * 0.6;
    ctx.lineWidth = 0.4;
    poly(ctx, inset(top, 0.5));
    ctx.stroke();
    ctx.globalAlpha = baseAlpha;
    // Mantlet.
    facet(ctx, box(4.8 - recoil * 0.3, -2.2, 2.2, 4.4), a, 0.55, LB.gunmetal);
    hatch(ctx, a, -2.6, -1.9, 1.9, mix(team.main, team.dark, 0.35));
    // Loader's hatch, square, with its hinge: close reading only.
    if (lod(ctx) >= FINE) {
      ctx.fillStyle = mix(team.main, team.dark, 0.4);
      ctx.fillRect(-0.6, 0.9, 2.8, 2.5);
      ctx.fillStyle = LB.graphite;
      ctx.fillRect(-0.25, 1.25, 2.1, 1.8);
    }
    sight(ctx, 2.2, -3.8, 2, 1.4);
    insignia(ctx, team, -4.4, 2.0, 1.45);
    if (lod(ctx) >= FINE) {
      // Smoke dischargers on the cheeks and the stowage rack on the bustle.
      ctx.fillStyle = LB.ink;
      for (const sy of [-1, 1]) for (let i = 0; i < 3; i++) {
        circle(ctx, 2.6 + i * 0.95, sy * (4.35 - i * 0.45), 0.42);
        ctx.fill();
      }
      ctx.strokeStyle = LB.ink;
      ctx.lineWidth = 0.3;
      ctx.beginPath();
      ctx.moveTo(-8.9, -2.6);
      ctx.lineTo(-8.9, 2.6);
      for (let i = -2; i <= 2; i++) {
        ctx.moveTo(-8.9, i * 1.25);
        ctx.lineTo(-7.6, i * 1.25);
      }
      ctx.stroke();
    }
    whip(ctx, p, -6.6, -2.4, 6);
    ctx.restore();
  }
}

/** A truck cab: a faceted box in the side's colour, a raked windscreen, a stripe across its roof. */
function cab(ctx: Ctx, a: number, team: Team, x0: number, x1: number, hw: number) {
  facet(ctx, chamfer(x0, -hw, x1 - x0, hw * 2, 0.7, 2.1), a, 1, team, 0.12);
  const gx = x1 - 2.7;
  ctx.fillStyle = LB.glassDeep;
  poly(ctx, [
    [gx, -hw + 1.5],
    [x1 - 1.1, -hw + 2.3],
    [x1 - 1.1, hw - 2.3],
    [gx, hw - 1.5],
  ]);
  ctx.fill();
  ctx.fillStyle = litGrad(ctx, a, hw, LB.glass, LB.glassDeep);
  poly(ctx, [
    [gx + 0.35, -hw + 1.85],
    [x1 - 1.45, -hw + 2.55],
    [x1 - 1.45, hw - 2.55],
    [gx + 0.35, hw - 1.85],
  ]);
  ctx.fill();
  ctx.fillStyle = team.stripe;
  ctx.fillRect(gx - 1.15, -hw + 1.1, 0.6, hw * 2 - 2.2);
}

/** An amber beacon that turns while the vehicle drives. */
function beacon(ctx: Ctx, p: UnitPose, x: number, y: number, rate = 9) {
  const b = p.moving ? 0.5 + 0.5 * Math.sin(p.t * rate) : 0.25;
  ctx.fillStyle = LB.ink;
  circle(ctx, x, y, 1.25);
  ctx.fill();
  ctx.fillStyle = `rgba(255,170,40,${0.4 + 0.6 * b})`;
  circle(ctx, x, y, 0.85);
  ctx.fill();
}

/** Frontón court lines: evenly spaced ticks along a band, every fourth one long. */
function courtLines(ctx: Ctx, x0: number, x1: number, y: number, h: number, n: number, colour: string) {
  ctx.fillStyle = colour;
  ctx.beginPath();
  for (let i = 0; i <= n; i++) {
    const x = x0 + ((x1 - x0) * i) / n;
    const long = i % 4 === 0;
    ctx.rect(x - 0.2, long ? y : y + h * 0.35, 0.4, long ? h : h * 0.65);
  }
  ctx.fill();
}

// ---------------------------------------------------------------------------------------------
// Light wheels: the Buggy (12), the Raider (14), the Outrider (16).

const BUGGY_BODY: Pt[] = [
  [-8.6, -4.1],
  [3.4, -4.5],
  [9.8, -1.5],
  [9.8, 1.5],
  [3.4, 4.5],
  [-8.6, 4.1],
];

function drawBuggy(ctx: Ctx, team: Team, p: UnitPose, layer: Layer = 'all') {
  const hp = clamp01(p.hp, 1);
  const firing = p.firing ?? p.sinceShot < 0.15;
  if (layer !== 'turret') {
    const a = p.hull;
    castShadow(ctx, a, chamfer(-9.6, -7.4, 19.6, 14.8, 2.2), 0.85);
    ctx.save();
    ctx.rotate(a);
    const bounce = p.moving ? Math.sin(p.t * 30) * 0.35 : 0;
    // Suspension arms out to the wheels.
    ctx.fillStyle = LB.graphiteLo;
    ctx.fillRect(-6.2, -6, 1.4, 12);
    ctx.fillRect(4.5, -6, 1.4, 12);
    for (const wx of [-5.5, 5.2]) for (const wy of [-5.7, 5.7]) tyre(ctx, a, wx, wy + bounce, 5.4, 3.2, p.t, p.moving);
    facet(ctx, BUGGY_BODY, a, 1.0, team, HULL_LIFT);
    // The bonnet, lit, with the model number on it.
    plate(
      ctx,
      [
        [3.6, -3.45],
        [8.8, -1.15],
        [8.8, 1.15],
        [3.6, 3.45],
      ],
      a,
      team,
      0.6,
      0,
    );
    numeral(ctx, '12', 6, 0, 1.7, team.stripe, Math.PI / 2);
    gunwale(ctx, team, -7.6, 2.6, 3.35, 0.9);
    // The open tub: seats, the driver in a helmet of the side's stripe colour.
    ctx.fillStyle = LB.ink;
    rrect(ctx, -4.6, -2.7, 6.6, 5.4, 1);
    ctx.fill();
    ctx.fillStyle = LB.graphite;
    ctx.fillRect(-3.9, -2.2, 2.2, 1.9);
    ctx.fillRect(-3.9, 0.3, 2.2, 1.9);
    ctx.fillStyle = team.stripe;
    circle(ctx, -1.4, -1.25, 1.15);
    ctx.fill();
    ctx.fillStyle = team.main;
    ctx.fillRect(-1.6, -2.4, 0.4, 2.3);
    // Roll hoop and its brace, a graphite tube.
    ctx.strokeStyle = LB.graphite;
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(-4.2, -3.1);
    ctx.lineTo(-4.2, 3.1);
    ctx.moveTo(-4.2, -3.1);
    ctx.lineTo(1.6, -3.1);
    ctx.moveTo(-4.2, 3.1);
    ctx.lineTo(1.6, 3.1);
    ctx.stroke();
    ctx.strokeStyle = LB.graphiteHi;
    ctx.lineWidth = 0.35;
    ctx.stroke();
    // Spare wheel on the tail, lamps at the nose.
    ctx.fillStyle = LB.ink;
    circle(ctx, -9.2, 0, 2.2);
    ctx.fill();
    ctx.fillStyle = LB.graphite;
    circle(ctx, -9.2, 0, 1.2);
    ctx.fill();
    ctx.fillStyle = team.main;
    circle(ctx, -9.2, 0, 0.5);
    ctx.fill();
    headlamp(ctx, 8.6, -1.6, p.moving, 0.8);
    headlamp(ctx, 8.6, 1.6, p.moving, 0.8);
    seams(ctx, [[3.6, -3.45, 3.6, 3.45]], [-7.2, -3.4, -5.4, -3.4, -7.2, 3.4, -5.4, 3.4]);
    hullDamage(ctx, hp, p.t, 17, 9, layer === 'all' ? 'both' : 'static');
    whip(ctx, p, -6.8, -3, 5.5, 11);
    ctx.restore();
  }
  // Pintle machine gun on a post behind the driver.
  if (layer !== 'hull') {
    const a = p.turret;
    ctx.save();
    ctx.rotate(a);
    const kick = firing ? Math.sin(p.t * 90) * 0.5 : 0;
    gun(ctx, a, team, 0.5 - kick, 9.2, 1.25, 0, false, false);
    ctx.fillStyle = LB.ink;
    circle(ctx, 0, 0, 1.5);
    ctx.fill();
    turretShadow(ctx, a, box(-1, -1, 4, 2), 1);
    facet(ctx, box(-1, -1, 4, 2), a, 0.4, LB.gunmetal);
    // The gunner's shield, a plate of the side's colour, and the ammunition box.
    facet(ctx, box(2.8, -2.3, 0.9, 4.6), a, 0.3, team, TURRET_LIFT);
    ctx.fillStyle = '#4b5a3a';
    ctx.fillRect(-0.4, 1, 1.6, 1.1);
    if (firing) {
      ctx.fillStyle = 'rgba(255,230,140,0.95)';
      ctx.beginPath();
      ctx.moveTo(9.6, -1.3);
      ctx.lineTo(12.4, 0);
      ctx.lineTo(9.6, 1.3);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }
}

function drawRaiderBike(ctx: Ctx, team: Team, p: UnitPose) {
  const hp = clamp01(p.hp, 1);
  const firing = p.firing ?? p.sinceShot < 0.15;
  const a = p.hull;
  castShadow(ctx, a, chamfer(-8.4, -2, 16.4, 4, 1.4), 0.7);
  ctx.save();
  ctx.rotate(a);
  tyre(ctx, a, -5.5, 0, 5.6, 2.5, p.t, p.moving);
  tyre(ctx, a, 5.6, 0, 5.4, 2.3, p.t, p.moving);
  facet(
    ctx,
    [
      [-6.4, -1.7],
      [3.4, -2.3],
      [7.6, -0.6],
      [7.6, 0.6],
      [3.4, 2.3],
      [-6.4, 1.7],
    ],
    a,
    0.6,
    team,
    0.1,
  );
  // The racing stripe down the spine and the bars across the steering head.
  ctx.fillStyle = team.stripe;
  ctx.fillRect(-5.4, -0.3, 11.4, 0.6);
  ctx.fillStyle = LB.ink;
  ctx.fillRect(3, -3.3, 0.9, 6.6);
  ctx.fillStyle = LB.graphiteHi;
  ctx.fillRect(3.15, -3.3, 0.3, 6.6);
  headlamp(ctx, 7.1, 0, p.moving, 0.7);
  hullDamage(ctx, hp, p.t, 14, 5, 'both');
  ctx.restore();
  // The rider and the rocket tube, turned to the target.
  ctx.save();
  ctx.rotate(p.turret);
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  circle(ctx, 0.2, 0.7, 2.2);
  ctx.fill();
  ctx.fillStyle = '#3d4535';
  circle(ctx, -0.5, 0, 2.1);
  ctx.fill();
  ctx.fillStyle = team.stripe;
  circle(ctx, -0.3, -0.2, 1.3);
  ctx.fill();
  ctx.fillStyle = team.main;
  ctx.fillRect(-1.6, -0.45, 2.6, 0.5);
  ctx.fillStyle = LB.graphite;
  rrect(ctx, -3.4, 1.3, 9.6, 1.8, 0.8);
  ctx.fill();
  ctx.fillStyle = LB.graphiteHi;
  ctx.fillRect(-3, 1.4, 8.8, 0.45);
  ctx.fillStyle = team.main;
  ctx.fillRect(4.3, 1.3, 1.1, 1.8);
  if (firing && p.sinceShot < 0.1) {
    ctx.fillStyle = 'rgba(255,190,110,0.85)';
    circle(ctx, -4.4, 2.2, 1.8);
    ctx.fill();
  }
  ctx.restore();
}

function drawOutrider(ctx: Ctx, team: Team, p: UnitPose) {
  const hp = clamp01(p.hp, 1);
  const firing = p.firing ?? p.sinceShot < 0.12;
  const a = p.hull;
  castShadow(ctx, a, chamfer(-8.4, -3.4, 16.6, 10.6, 2), 0.7);
  ctx.save();
  ctx.rotate(a);
  tyre(ctx, a, -5.5, -1.6, 5.4, 2.4, p.t, p.moving);
  tyre(ctx, a, 5.5, -1.6, 5.2, 2.3, p.t, p.moving);
  tyre(ctx, a, -3, 4.6, 4.4, 2.2, p.t, p.moving);
  // The bike.
  facet(
    ctx,
    [
      [-6.2, -3.1],
      [3.6, -3.5],
      [7.4, -1.9],
      [7.4, -1.3],
      [3.6, 0.3],
      [-6.2, -0.1],
    ],
    a,
    0.55,
    team,
    0.1,
  );
  ctx.fillStyle = team.stripe;
  ctx.fillRect(-5.2, -1.85, 10.6, 0.5);
  // The sidecar: a trainera's hull in miniature, pointed bow, bone gunwale.
  const car = facet(
    ctx,
    [
      [-5.4, 1.5],
      [2.4, 1.3],
      [5.6, 3.9],
      [2.4, 6.6],
      [-5.4, 6.4],
    ],
    a,
    0.7,
    team,
  );
  ctx.strokeStyle = team.stripe;
  ctx.lineWidth = 0.45;
  poly(ctx, inset(car, 0.35));
  ctx.stroke();
  ctx.fillStyle = LB.ink;
  rrect(ctx, -3.4, 2.5, 4.8, 2.9, 1);
  ctx.fill();
  ctx.fillStyle = LB.ink;
  ctx.fillRect(3, -3.5, 0.8, 4);
  headlamp(ctx, 7, -1.6, p.moving, 0.7);
  // The rider.
  ctx.fillStyle = '#3d4535';
  circle(ctx, -1.6, -1.6, 1.8);
  ctx.fill();
  ctx.fillStyle = team.stripe;
  circle(ctx, -1.4, -1.75, 1.15);
  ctx.fill();
  hullDamage(ctx, hp, p.t, 14, 8, 'both');
  ctx.restore();
  // The gunner and his gun, turned to the target.
  ctx.save();
  ctx.rotate(a);
  ctx.translate(-0.8, 3.9);
  ctx.rotate(p.turret - a);
  ctx.fillStyle = '#3d4535';
  circle(ctx, 0, 0, 1.8);
  ctx.fill();
  ctx.fillStyle = team.stripe;
  circle(ctx, 0.1, -0.1, 1.1);
  ctx.fill();
  ctx.fillStyle = LB.graphite;
  ctx.fillRect(0.6, -0.5, 6.6, 1);
  ctx.fillStyle = team.main;
  ctx.fillRect(5.6, -0.5, 0.9, 1);
  if (firing) {
    ctx.fillStyle = 'rgba(255,214,130,0.9)';
    circle(ctx, 7.8, 0, 1.4);
    ctx.fill();
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------------------------
// Line and support armour: the Flame Tank (23), the Mechanised Infantry carrier (25), the
// Artillery (31), the Missile Carrier (33), the Flak Track (35).

/** A butane bottle lying on a deck: orange cylinder shaded across, a bone band and a valve. */
function butane(ctx: Ctx, a: number, x: number, y: number, len: number, r: number) {
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  rrect(ctx, x + 0.7, y - r + 1, len, r * 2, r);
  ctx.fill();
  const lit = sun(a, 0, -1) > 0;
  const g = ctx.createLinearGradient(0, y - r, 0, y + r);
  g.addColorStop(0, lit ? '#ffad63' : '#8c3a0c');
  g.addColorStop(0.5, LB.butano);
  g.addColorStop(1, lit ? '#8c3a0c' : '#ffad63');
  ctx.fillStyle = g;
  rrect(ctx, x, y - r, len, r * 2, r);
  ctx.fill();
  ctx.strokeStyle = LB.outline;
  ctx.lineWidth = 0.5;
  ctx.stroke();
  ctx.fillStyle = LB.bone;
  ctx.fillRect(x + len * 0.32, y - r, 0.9, r * 2);
  ctx.fillStyle = LB.ink;
  ctx.fillRect(x + len * 0.32 + 0.9, y - r, 0.3, r * 2);
  ctx.fillStyle = LB.graphite;
  rrect(ctx, x + len - 0.4, y - r * 0.5, 1.5, r, 0.4);
  ctx.fill();
  ctx.fillStyle = LB.ink;
  circle(ctx, x + len + 0.7, y, r * 0.3);
  ctx.fill();
}

const FLAME_HULL: Pt[] = chamfer(-11.6, -7, 23.2, 14, 1.4, 2.6);

function drawFlameTank(ctx: Ctx, team: Team, p: UnitPose, layer: Layer = 'all') {
  const hp = clamp01(p.hp, 1);
  const firing = p.firing ?? p.sinceShot < 0.15;
  if (layer !== 'turret') {
    const a = p.hull;
    castShadow(ctx, a, chamfer(-13, -10.6, 26, 21.2, 2.4));
    ctx.save();
    ctx.rotate(a);
    track(ctx, a, -13, 13, -7.9, 5.4, p.t, p.moving);
    track(ctx, a, -13, 13, 7.9, 5.4, p.t, p.moving);
    facet(ctx, FLAME_HULL, a, 1.2, team, HULL_LIFT);
    // The bow: a slatted heat shield in gunmetal instead of soot, the number beside it.
    plate(
      ctx,
      [
        [7.2, -5.8],
        [10.4, -4.2],
        [10.4, 4.2],
        [7.2, 5.8],
      ],
      a,
      LB.gunmetal,
      0.7,
      0,
    );
    ctx.fillStyle = 'rgba(10,12,14,0.55)';
    for (let i = 0; i < 4; i++) ctx.fillRect(7.8 + i * 0.75, -3.6, 0.32, 7.2);
    gunwale(ctx, team, -0.6, 6, 5.05, 0.9);
    numeral(ctx, '23', 4.4, -3.4, 1.5, team.stripe);
    // Two butane bottles on the rear deck, and their feed pipes forward to the turret ring.
    ctx.fillStyle = mix(team.main, team.dark, 0.55);
    ctx.fillRect(-10.8, -6, 10, 12);
    butane(ctx, a, -10.6, -3.1, 8.2, 2.5);
    butane(ctx, a, -10.6, 3.1, 8.2, 2.5);
    ctx.strokeStyle = LB.ink;
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(-1.4, -3.1);
    ctx.quadraticCurveTo(1, -3.1, 1.8, -1.2);
    ctx.moveTo(-1.4, 3.1);
    ctx.quadraticCurveTo(1, 3.1, 1.8, 1.2);
    ctx.stroke();
    headlamp(ctx, 10.2, -5, p.moving);
    headlamp(ctx, 10.2, 5, p.moving);
    seams(ctx, [[7.2, -5.8, 7.2, 5.8]], [-11, -6.3, -8, -6.3, -5, -6.3, -2, -6.3, -11, 6.3, -8, 6.3, -5, 6.3, -2, 6.3]);
    hullDamage(ctx, hp, p.t, 23, 14, layer === 'all' ? 'both' : 'static');
    ctx.restore();
  }
  if (layer !== 'hull') {
    const a = p.turret;
    ctx.save();
    ctx.rotate(a);
    const kick = firing ? 0.6 : 0;
    // The projector: a short, fat shroud with ribs, and a flared nozzle ending at 14.
    turretShadow(ctx, a, box(3.5 - kick, -2.3, 10.5, 4.6), 1.3);
    facet(ctx, box(3.5 - kick, -2.3, 8.6, 4.6), a, 0.7, LB.gunmetal);
    ctx.fillStyle = LB.ink;
    for (let i = 0; i < 3; i++) ctx.fillRect(5.2 + i * 2 - kick, -2.55, 0.7, 5.1);
    ctx.fillStyle = team.main;
    ctx.fillRect(10.3 - kick, -2.3, 1.3, 4.6);
    ctx.fillStyle = firing ? '#6b3a1e' : LB.graphite;
    ctx.beginPath();
    ctx.moveTo(12 - kick, -2.1);
    ctx.lineTo(14 - kick, -2.9);
    ctx.lineTo(14 - kick, 2.9);
    ctx.lineTo(12 - kick, 2.1);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = LB.outline;
    ctx.lineWidth = 0.45;
    ctx.stroke();
    if (firing) {
      ctx.fillStyle = 'rgba(255,170,70,0.9)';
      ctx.fillRect(13.3 - kick, -2.2, 0.8, 4.4);
    }
    // The turret: a pelota, a low dome with its seam drawn as the side's pinstripe.
    const cx = -0.6;
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    circle(ctx, cx + 1, 1.3, 5.8);
    ctx.fill();
    ctx.fillStyle = litGrad(ctx, a, 6, team.light, team.dark);
    circle(ctx, cx, 0, 5.9);
    ctx.fill();
    ctx.fillStyle = litGrad(ctx, a, 5, mix(team.main, team.light, 0.35), team.main);
    circle(ctx, cx - 0.2, -0.2, 4.7);
    ctx.fill();
    ctx.strokeStyle = LB.outline;
    ctx.lineWidth = 0.6;
    circle(ctx, cx, 0, 5.9);
    ctx.stroke();
    // The pelota's seam: one continuous reversed S across the crown, in the side's stripe.
    ctx.strokeStyle = team.stripe;
    ctx.lineWidth = 0.5;
    ctx.beginPath();
    ctx.moveTo(cx - 4.3, 1.4);
    ctx.bezierCurveTo(cx - 1.6, 5.4, cx + 1.6, -5.4, cx + 4.3, -1.4);
    ctx.stroke();
    hatch(ctx, a, -3.2, -2.1, 1.45, mix(team.main, team.dark, 0.35));
    sight(ctx, 2.6, -3, 1.5, 1.2);
    insignia(ctx, team, 1.4, 2.3, 1.15);
    ctx.restore();
  }
}

const MECH_HULL: Pt[] = [
  [-12, -6.5],
  [7.6, -6.5],
  [12.6, -3],
  [12.6, 3],
  [7.6, 6.5],
  [-12, 6.5],
];

function drawMechInf(ctx: Ctx, team: Team, p: UnitPose, layer: Layer = 'all') {
  const hp = clamp01(p.hp, 1);
  if (layer !== 'turret') {
    const a = p.hull;
    castShadow(ctx, a, chamfer(-12.8, -10, 25.8, 20, 2.4));
    ctx.save();
    ctx.rotate(a);
    track(ctx, a, -12.8, 12.6, -7.6, 4.6, p.t, p.moving);
    track(ctx, a, -12.8, 12.6, 7.6, 4.6, p.t, p.moving);
    facet(ctx, MECH_HULL, a, 1.2, team, HULL_LIFT);
    plate(
      ctx,
      [
        [7.4, -5.3],
        [11.4, -2.5],
        [11.4, 2.5],
        [7.4, 5.3],
      ],
      a,
      team,
      0.7,
      0,
    );
    numeral(ctx, '25', 9.2, 0, 1.9, team.stripe, Math.PI / 2);
    gunwale(ctx, team, -10.8, 5.9, 4.8, 0.9);
    // The troop roof: four hatches in a rigorous grid, and the rear ramp with its hinge.
    for (const hx of [-9.6, -5.6])
      for (const hy of [-3.7, 0.5]) {
        ctx.fillStyle = mix(team.main, team.dark, 0.45);
        ctx.fillRect(hx, hy, 3.4, 3.2);
        ctx.fillStyle = mix(team.main, team.light, sun(a, 0, -1) > 0 ? 0.25 : 0);
        ctx.fillRect(hx + 0.4, hy + 0.4, 2.6, 2.4);
        ctx.fillStyle = LB.ink;
        ctx.fillRect(hx + 0.4, hy + 1.5, 2.6, 0.25);
      }
    ctx.fillStyle = LB.graphite;
    ctx.fillRect(-13.1, -4.6, 1.5, 9.2);
    ctx.fillStyle = team.stripe;
    ctx.fillRect(-12.9, -4.2, 0.4, 8.4);
    headlamp(ctx, 11.6, -4.3, p.moving, 0.9);
    headlamp(ctx, 11.6, 4.3, p.moving, 0.9);
    seams(ctx, [[7.4, -5.3, 7.4, 5.3], [-2, -5.2, -2, 5.2]], [-11, -5.6, -7, -5.6, -3, -5.6, 1, -5.6, -11, 5.6, -7, 5.6, -3, 5.6, 1, 5.6]);
    hullDamage(ctx, hp, p.t, 25, 14, layer === 'all' ? 'both' : 'static');
    ctx.restore();
  }
  if (layer !== 'hull') {
    const a = p.turret;
    ctx.save();
    ctx.rotate(a);
    ctx.translate(2, 0);
    const recoil = Math.max(0, 1.2 - p.sinceShot * 8);
    gun(ctx, a, team, 2.6, 9.6, 1.3, recoil, false, false);
    const pts = chamfer(-3.4, -3.3, 7.4, 6.6, 1.4, 2);
    turretShadow(ctx, a, pts, 1.2);
    facet(ctx, pts, a, 0.8, team, TURRET_LIFT);
    sight(ctx, 1.6, -2.6, 1.5, 1.1);
    insignia(ctx, team, -1, 0.6, 1.15);
    if (p.firing && p.sinceShot < 0.1) {
      ctx.fillStyle = 'rgba(255,220,140,0.85)';
      circle(ctx, 12.8, 0, 1.8);
      ctx.fill();
    }
    ctx.restore();
  }
}

function drawArtillery(ctx: Ctx, team: Team, p: UnitPose, layer: Layer = 'all') {
  const hp = clamp01(p.hp, 1);
  const firing = p.firing ?? p.sinceShot < 0.15;
  if (layer !== 'turret') {
    const a = p.hull;
    castShadow(ctx, a, chamfer(-12.4, -9, 24, 18, 2));
    ctx.save();
    ctx.rotate(a);
    track(ctx, a, -11.6, 11.6, -6.8, 4.4, p.t, p.moving);
    track(ctx, a, -11.6, 11.6, 6.8, 4.4, p.t, p.moving);
    facet(ctx, chamfer(-10.4, -5.4, 20.8, 10.8, 1.2, 2.4), a, 1, team, HULL_LIFT);
    // The driver's cab, raised at the bow, its glass forward.
    facet(ctx, chamfer(4.8, -4.2, 4.9, 8.4, 0.5, 1.6), a, 0.7, team, 0.16);
    ctx.fillStyle = litGrad(ctx, a, 4, LB.glass, LB.glassDeep);
    ctx.fillRect(8.4, -2.8, 0.9, 5.6);
    numeral(ctx, '31', 6.6, 0, 1.6, team.stripe, Math.PI / 2);
    gunwale(ctx, team, -9.4, 3.6, 4.15, 0.8);
    // Ammunition lockers on the stern and the recoil spade.
    for (const ly of [-4, 0.6]) {
      facet(ctx, box(-9.8, ly, 3.2, 3.4), a, 0.45, LB.chassis);
      ctx.fillStyle = LB.bone;
      ctx.fillRect(-8.5, ly + 1.4, 0.6, 0.6);
    }
    ctx.fillStyle = LB.ink;
    ctx.fillRect(-12.4, -3.4, 2, 6.8);
    ctx.fillStyle = LB.signal;
    ctx.fillRect(-12.2, -3.1, 1.6, 6.2);
    ctx.fillStyle = LB.ink;
    ctx.fillRect(-12.2, -1.2, 1.6, 0.5);
    ctx.fillRect(-12.2, 0.7, 1.6, 0.5);
    headlamp(ctx, 9.5, -4.4, p.moving, 0.85);
    headlamp(ctx, 9.5, 4.4, p.moving, 0.85);
    seams(ctx, [[-6.2, -4.4, -6.2, 4.4]], [-4, -4.6, -1, -4.6, 2, -4.6, -4, 4.6, -1, 4.6, 2, 4.6]);
    hullDamage(ctx, hp, p.t, 20, 10, layer === 'all' ? 'both' : 'static');
    ctx.restore();
  }
  if (layer !== 'hull') {
    const a = p.turret;
    ctx.save();
    ctx.rotate(a);
    const recoil = Math.max(0, 4 - p.sinceShot * 10);
    // Recuperator cylinders over and under the long barrel.
    ctx.fillStyle = LB.graphite;
    ctx.fillRect(1.5 - recoil * 0.4, -2.55, 8.5, 1.1);
    ctx.fillRect(1.5 - recoil * 0.4, 1.45, 8.5, 1.1);
    ctx.fillStyle = LB.graphiteHi;
    ctx.fillRect(1.5 - recoil * 0.4, -2.55, 8.5, 0.35);
    gun(ctx, a, team, 0.5, 21.5, 2.2, recoil, firing);
    // The gun house: an open shield in the side's colour, the crew's well dark inside it.
    const shield: Pt[] = [
      [-6.4, -4.9],
      [1.6, -5],
      [3.8, -3],
      [3.8, 3],
      [1.6, 5],
      [-6.4, 4.9],
    ];
    turretShadow(ctx, a, shield, 1.4);
    facet(ctx, shield, a, 1.1, team, TURRET_LIFT);
    ctx.fillStyle = LB.ink;
    ctx.fillRect(-6.4, -3.1, 4.6, 6.2);
    ctx.fillStyle = LB.graphite;
    ctx.fillRect(-3.4, -1.3, 3.2, 2.6);
    ctx.fillStyle = LB.graphiteHi;
    ctx.fillRect(-3.4, -1.3, 3.2, 0.5);
    ctx.fillStyle = '#3d4535';
    circle(ctx, -5.2, -1.6, 0.95);
    ctx.fill();
    circle(ctx, -5.2, 1.6, 0.95);
    ctx.fill();
    insignia(ctx, team, 1.2, 2.9, 1.1);
    sight(ctx, 0.6, -4.1, 1.8, 1.2);
    ctx.restore();
  }
}

function drawMissileCarrier(ctx: Ctx, team: Team, p: UnitPose, layer: Layer = 'all') {
  const hp = clamp01(p.hp, 1);
  const firing = p.firing ?? p.sinceShot < 0.15;
  if (layer !== 'turret') {
    const a = p.hull;
    castShadow(ctx, a, chamfer(-14, -8, 28, 16, 2));
    ctx.save();
    ctx.rotate(a);
    const bounce = p.moving ? Math.sin(p.t * 24) * 0.3 : 0;
    ctx.fillStyle = LB.graphiteLo;
    ctx.fillRect(-12, -6.4, 22, 12.8);
    for (const wx of [-9, -3.6, 7.4]) for (const wy of [-6.3, 6.3]) tyre(ctx, a, wx, wy + bounce, 5.2, 3.3, p.t, p.moving);
    // Chassis and its flat bed, the bed's ribs spaced like a frontón's court lines.
    facet(ctx, box(-13, -5.3, 19, 10.6), a, 0.9, team, -0.3);
    ctx.fillStyle = mix(team.main, team.dark, 0.6);
    ctx.fillRect(-12, -3.4, 17, 6.8);
    courtLines(ctx, -11.6, 4.4, -4.5, 1.1, 8, team.stripe);
    courtLines(ctx, -11.6, 4.4, 3.4, 1.1, 8, team.stripe);
    // Stabiliser jacks at the rear corners.
    ctx.fillStyle = LB.ink;
    ctx.fillRect(-13.8, -6.4, 2.4, 2.4);
    ctx.fillRect(-13.8, 4, 2.4, 2.4);
    ctx.fillStyle = LB.signal;
    ctx.fillRect(-13.5, -6.1, 1.8, 1.8);
    ctx.fillRect(-13.5, 4.3, 1.8, 1.8);
    cab(ctx, a, team, 5.8, 13.8, 5.9);
    insignia(ctx, team, 8, 0, 1.4);
    headlamp(ctx, 13.1, -4.4, p.moving, 0.8);
    headlamp(ctx, 13.1, 4.4, p.moving, 0.8);
    numeral(ctx, '33', -9.6, 0, 1.6, LB.bone, Math.PI / 2);
    hullDamage(ctx, hp, p.t, 26, 11, layer === 'all' ? 'both' : 'static');
    ctx.restore();
  }
  if (layer !== 'hull') {
    const a = p.turret;
    ctx.save();
    ctx.rotate(a);
    const empty = p.cargo > 0.5;
    const kick = Math.max(0, 1.6 - p.sinceShot * 8);
    ctx.fillStyle = LB.ink;
    circle(ctx, 0, 0, 3.9);
    ctx.fill();
    // The launcher: a cradle in the side's colour, two rails, a missile on each.
    const cradle = box(-6.6 - kick, -3.7, 13, 7.4);
    turretShadow(ctx, a, cradle, 1.4);
    facet(ctx, cradle, a, 0.7, team, TURRET_LIFT);
    const missile = (y: number) => {
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.fillRect(-7 - kick, y - 0.5, 13.6, 2);
      ctx.fillStyle = LB.bone;
      rrect(ctx, -7.6 - kick, y - 1, 13.6, 2, 0.9);
      ctx.fill();
      ctx.fillStyle = LB.boneShade;
      ctx.fillRect(-7.2 - kick, y + (sun(a, 0, -1) > 0 ? 0.35 : -1), 12.6, 0.65);
      ctx.strokeStyle = LB.outline;
      ctx.lineWidth = 0.4;
      rrect(ctx, -7.6 - kick, y - 1, 13.6, 2, 0.9);
      ctx.stroke();
      ctx.fillStyle = LB.ink;
      ctx.beginPath();
      ctx.moveTo(6 - kick, y - 1);
      ctx.lineTo(8.8 - kick, y);
      ctx.lineTo(6 - kick, y + 1);
      ctx.closePath();
      ctx.fill();
      ctx.fillRect(-8 - kick, y - 1.75, 2, 0.7);
      ctx.fillRect(-8 - kick, y + 1.05, 2, 0.7);
      ctx.fillStyle = team.main;
      ctx.fillRect(3.4 - kick, y - 1, 1.1, 2);
    };
    missile(-1.75);
    if (!empty) missile(1.75);
    else {
      ctx.fillStyle = LB.ink;
      ctx.fillRect(-6.6 - kick, 0.75, 13, 2);
      ctx.fillStyle = LB.graphiteHi;
      ctx.fillRect(-6.2 - kick, 1.6, 12.2, 0.35);
    }
    if (firing && p.sinceShot < 0.12) {
      ctx.fillStyle = 'rgba(230,220,200,0.6)';
      circle(ctx, -10.5, 1.7, 3.2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,190,100,0.85)';
      circle(ctx, -9, 1.7, 1.6);
      ctx.fill();
    }
    ctx.restore();
  }
}

function drawFlakTrack(ctx: Ctx, team: Team, p: UnitPose, layer: Layer = 'all') {
  const hp = clamp01(p.hp, 1);
  const firing = p.firing ?? p.sinceShot < 0.15;
  if (layer !== 'turret') {
    const a = p.hull;
    castShadow(ctx, a, chamfer(-12.6, -8.8, 24.4, 17.6, 2));
    ctx.save();
    ctx.rotate(a);
    // Tracks at the back, wheels at the front.
    track(ctx, a, -12.4, 1.2, -6.2, 4.8, p.t, p.moving);
    track(ctx, a, -12.4, 1.2, 6.2, 4.8, p.t, p.moving);
    tyre(ctx, a, 7.2, -6.4, 5.6, 3.6, p.t, p.moving);
    tyre(ctx, a, 7.2, 6.4, 5.6, 3.6, p.t, p.moving);
    facet(ctx, chamfer(-11.6, -5.6, 23.2, 11.2, 1, 2.4), a, 1, team, HULL_LIFT);
    // The open bed: a dark well with ammunition boxes stencilled in bone.
    ctx.fillStyle = LB.ink;
    ctx.fillRect(-10.4, -4.1, 13.4, 8.2);
    ctx.fillStyle = LB.graphiteLo;
    ctx.fillRect(-10, -3.7, 12.6, 7.4);
    for (const by of [-3.4, 0.9]) {
      facet(ctx, box(-9.8, by, 3.2, 2.5), a, 0.4, LB.chassis);
      ctx.fillStyle = LB.bone;
      ctx.fillRect(-8.9, by + 1, 1.4, 0.45);
    }
    cab(ctx, a, team, 4.2, 11.4, 5);
    insignia(ctx, team, 6.6, 0, 1.3);
    gunwale(ctx, team, -10.6, 3.2, 4.6, 0);
    headlamp(ctx, 10.8, -3.6, p.moving, 0.8);
    headlamp(ctx, 10.8, 3.6, p.moving, 0.8);
    numeral(ctx, '35', 4.9, -3.1, 1.2, team.stripe);
    hullDamage(ctx, hp, p.t, 23, 13, layer === 'all' ? 'both' : 'static');
    ctx.restore();
  }
  if (layer !== 'hull') {
    const a = p.turret;
    ctx.save();
    ctx.translate(-3, 0);
    ctx.rotate(a);
    const kick = firing ? Math.sin(p.t * 70) * 0.8 : 0;
    // Twin long, thin barrels with flash hiders.
    for (const by of [-2.2, 2.2]) {
      ctx.save();
      ctx.translate(0, by);
      gun(ctx, a, team, 2 - kick, 14, 1.3, 0, false, false);
      ctx.fillStyle = LB.ink;
      ctx.fillRect(14.6 - kick, -0.95, 1.8, 1.9);
      ctx.restore();
      if (firing && p.sinceShot < 0.08) {
        ctx.fillStyle = 'rgba(255,225,140,0.95)';
        ctx.beginPath();
        ctx.moveTo(16.4 - kick, by - 1.5);
        ctx.lineTo(19.8 - kick, by);
        ctx.lineTo(16.4 - kick, by + 1.5);
        ctx.closePath();
        ctx.fill();
      }
    }
    // The mount: a gunmetal drum, a shield of the side's colour, the radar plate behind.
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    circle(ctx, 1, 1.3, 5.4);
    ctx.fill();
    ctx.fillStyle = litGrad(ctx, a, 6, team.light, team.dark);
    circle(ctx, 0, 0, 5.4);
    ctx.fill();
    ctx.strokeStyle = LB.outline;
    ctx.lineWidth = 0.6;
    ctx.stroke();
    ctx.fillStyle = mix(team.main, team.light, 0.3);
    circle(ctx, -0.2, -0.2, 4.3);
    ctx.fill();
    ctx.fillStyle = LB.ink;
    ctx.fillRect(-3.2, -2.8, 4.4, 5.6);
    ctx.fillStyle = LB.graphite;
    ctx.fillRect(-2.8, -2.4, 3.6, 4.8);
    facet(ctx, box(1.4, -4.3, 1.5, 8.6), a, 0.4, LB.gunmetal);
    ctx.fillStyle = team.stripe;
    ctx.fillRect(-2.8, -0.3, 3.6, 0.6);
    ctx.save();
    ctx.translate(-6.4, 0);
    ctx.rotate(Math.sin(p.t * 1.7) * 0.5);
    facet(ctx, box(-1, -4.3, 2, 8.6), a, 0.4, LB.gunmetal);
    ctx.fillStyle = 'rgba(160,220,255,0.55)';
    ctx.fillRect(-0.3, -3.4, 0.6, 6.8);
    ctx.restore();
    ctx.restore();
  }
}

// ---------------------------------------------------------------------------------------------
// Heavy armour: the Ace (1), the Bastion (41), the Rotary Cannon (43), the Atomic Tank (61).

const ACE_HULL: Pt[] = [
  [-12.6, -7.6],
  [7.6, -7.6],
  [13.6, -4],
  [13.6, 4],
  [7.6, 7.6],
  [-12.6, 7.6],
  [-13.8, 6.2],
  [-13.8, -6.2],
];
const ACE_TURRET: Pt[] = [
  [-9.2, -4.2],
  [-7.4, -6],
  [3.6, -6.6],
  [8.8, -2.6],
  [8.8, 2.6],
  [3.6, 6.6],
  [-7.4, 6],
  [-9.2, 4.2],
];

/** The Ace's chevrons: Chillida-heavy forward-pointing bands of the side's colour, gold-edged. */
function aceChevron(ctx: Ctx, team: Team, x: number, hw: number, d: number) {
  ctx.fillStyle = team.main;
  ctx.beginPath();
  ctx.moveTo(x - d, -hw);
  ctx.lineTo(x, -hw);
  ctx.lineTo(x + d * 1.2, 0);
  ctx.lineTo(x, hw);
  ctx.lineTo(x - d, hw);
  ctx.lineTo(x + d * 0.2, 0);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 0.4;
  ctx.stroke();
}

function drawAce(ctx: Ctx, team: Team, p: UnitPose, layer: Layer = 'all') {
  const hp = clamp01(p.hp, 1);
  const firing = p.firing ?? p.sinceShot < 0.15;
  if (layer !== 'turret') {
    const a = p.hull;
    castShadow(ctx, a, chamfer(-15, -12, 30, 24, 2.8));
    ctx.save();
    ctx.rotate(a);
    track(ctx, a, -15, 15, -8.7, 6, p.t, p.moving);
    track(ctx, a, -15, 15, 8.7, 6, p.t, p.moving);
    // Skirts over the tracks, graphite with a gold rule.
    for (const s of [-1, 1]) {
      facet(ctx, box(-13.4, s < 0 ? -11.6 : 9.6, 24.6, 2), a, 0.4, LB.gunmetal);
      ctx.fillStyle = GOLD;
      ctx.fillRect(-12.6, s < 0 ? -10.75 : 10.45, 23, 0.3);
    }
    const top = facet(ctx, ACE_HULL, a, 1.3, LB.gunmetal);
    ctx.save();
    poly(ctx, top);
    ctx.clip();
    aceChevron(ctx, team, -6.8, 7, 3.2);
    aceChevron(ctx, team, 0.4, 7, 3.2);
    ctx.restore();
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 0.55;
    poly(ctx, inset(top, 0.45));
    ctx.stroke();
    plate(
      ctx,
      [
        [8, -6.1],
        [12.3, -3.5],
        [12.3, 3.5],
        [8, 6.1],
      ],
      a,
      LB.gunmetal,
      0.7,
      0,
    );
    numeral(ctx, '1', 10, 0, 2.4, GOLD, Math.PI / 2);
    // Engine deck: twin grilles and exhausts.
    grille(ctx, -12.6, -5.4, 4.6, 4.2, 5);
    grille(ctx, -12.6, 1.2, 4.6, 4.2, 5);
    ctx.fillStyle = LB.ink;
    ctx.fillRect(-14.4, -6.8, 1.8, 2);
    ctx.fillRect(-14.4, 4.8, 1.8, 2);
    headlamp(ctx, 12.4, -5.4, p.moving);
    headlamp(ctx, 12.4, 5.4, p.moving);
    seams(ctx, [[-7.8, -6.2, -7.8, 6.2], [8, -6.1, 8, 6.1]], [-11, -6.6, -7, -6.6, -3, -6.6, 1, -6.6, 5, -6.6, -11, 6.6, -7, 6.6, -3, 6.6, 1, 6.6, 5, 6.6]);
    hullDamage(ctx, hp, p.t, 27, 15, layer === 'all' ? 'both' : 'static');
    ctx.restore();
  }
  if (layer !== 'hull') {
    const a = p.turret;
    ctx.save();
    ctx.rotate(a);
    const recoil = Math.max(0, 2.8 - p.sinceShot * 12);
    // Twin long barrels, firing together.
    for (const off of [-2, 2]) {
      ctx.save();
      ctx.translate(0, off);
      gun(ctx, a, team, 6, 15.6, 2.1, recoil, firing);
      ctx.restore();
    }
    turretShadow(ctx, a, ACE_TURRET, 1.8);
    const top = facet(ctx, ACE_TURRET, a, 1.25, LB.gunmetal, 0.12);
    ctx.save();
    poly(ctx, top);
    ctx.clip();
    aceChevron(ctx, team, 0.6, 7, 3);
    ctx.restore();
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 0.45;
    poly(ctx, inset(top, 0.4));
    ctx.stroke();
    facet(ctx, box(7.4 - recoil * 0.3, -3.6, 2.2, 7.2), a, 0.5, LB.gunmetal);
    hatch(ctx, a, -5, -2.6, 2, LB.gunmetal.dark);
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 0.45;
    circle(ctx, -5, -2.6, 2);
    ctx.stroke();
    // The gold lauburu on the bustle: the commander's own mark.
    ctx.fillStyle = GOLD;
    lauburu(ctx, -5.2, 2.8, 2.4, 0);
    sight(ctx, 3.6, -4.8, 2, 1.3);
    // The pennant on a short mast, streaming behind.
    const flap = Math.sin(p.t * (p.moving ? 14 : 4)) * (p.moving ? 1.2 : 0.5);
    ctx.strokeStyle = LB.ink;
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    ctx.moveTo(-8, -4.6);
    ctx.lineTo(-8, -5.8);
    ctx.stroke();
    ctx.fillStyle = team.main;
    ctx.beginPath();
    ctx.moveTo(-8, -5.8);
    ctx.quadraticCurveTo(-11.5, -6.8 + flap, -15.4, -6.2 + flap * 1.4);
    ctx.lineTo(-8, -3.6);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 0.5;
    ctx.stroke();
    insignia(ctx, team, -1.6, 3.8, 1.2);
    whip(ctx, p, -8.2, 4.4, 7);
    ctx.restore();
  }
}

const BASTION_HULL: Pt[] = [
  [-16.4, -10.6],
  [10.6, -10.6],
  [17.4, -7],
  [17.4, 7],
  [10.6, 10.6],
  [-16.4, 10.6],
  [-17.6, 9.2],
  [-17.6, -9.2],
];
const BASTION_TURRET: Pt[] = [
  [-12.4, -5.4],
  [-10.4, -8.4],
  [5.6, -9.2],
  [10.8, -4.2],
  [10.8, 4.2],
  [5.6, 9.2],
  [-10.4, 8.4],
  [-12.4, 5.4],
];

function drawBastion(ctx: Ctx, team: Team, p: UnitPose, layer: Layer = 'all') {
  const hp = clamp01(p.hp, 1);
  const firing = p.firing ?? p.sinceShot < 0.15;
  if (layer !== 'turret') {
    const a = p.hull;
    castShadow(ctx, a, chamfer(-19, -15.6, 39, 31.2, 3), 1.3);
    ctx.save();
    ctx.rotate(a);
    track(ctx, a, -18.6, 18.6, -11.8, 7, p.t, p.moving);
    track(ctx, a, -18.6, 18.6, 11.8, 7, p.t, p.moving);
    // Side skirts ruled like a frontón's wall: a tick every cuadro, a long one every fourth.
    for (const s of [-1, 1]) {
      const y = s < 0 ? -15.6 : 12.8;
      facet(ctx, box(-17, y, 32, 2.8), a, 0.5, { main: team.dark, dark: '#0f1112', light: team.main });
      courtLines(ctx, -15.6, 13.6, y + 0.6, 1.6, 12, team.stripe);
    }
    facet(ctx, BASTION_HULL, a, 1.6, team, HULL_LIFT);
    // Applique armour: four bolted plates, each its own faceted body.
    for (const [px, py, pw, ph] of [
      [-6, -9.6, 9, 3.2],
      [-6, 6.4, 9, 3.2],
      [4.4, -9.6, 6, 3.2],
      [4.4, 6.4, 6, 3.2],
    ])
      facet(ctx, box(px, py, pw, ph), a, 0.6, team, 0.08);
    plate(
      ctx,
      [
        [11, -9],
        [16, -6.2],
        [16, 6.2],
        [11, 9],
      ],
      a,
      team,
      0.7,
      0,
    );
    numeral(ctx, '41', 13.4, 0, 3, team.stripe, Math.PI / 2);
    gunwale(ctx, team, -15.4, 10.2, 5.9, 0.8);
    // The dozer blade, ink, its face ruled in signal yellow.
    facet(ctx, box(17.4, -10, 2.2, 20), a, 0.5, LB.gunmetal);
    ctx.fillStyle = LB.signal;
    for (let i = 0; i < 4; i++) ctx.fillRect(17.9, -8.6 + i * 5, 1.2, 2.2);
    // Engine deck: two rosette fans and three grilles, exhaust stacks at the corners.
    ctx.fillStyle = mix(team.main, team.dark, 0.55);
    ctx.fillRect(-16.4, -8.2, 6.6, 16.4);
    rosette(ctx, a, -13.1, -4.1, 2.3, 8);
    rosette(ctx, a, -13.1, 4.1, 2.3, 8);
    grille(ctx, -16, -1.1, 5.8, 2.2, 6);
    ctx.fillStyle = LB.ink;
    circle(ctx, -16, -9.6, 1.4);
    ctx.fill();
    circle(ctx, -16, 9.6, 1.4);
    ctx.fill();
    headlamp(ctx, 15.6, -8.6, p.moving, 1.2);
    headlamp(ctx, 15.6, 8.6, p.moving, 1.2);
    seams(
      ctx,
      [
        [-9.8, -8.6, -9.8, 8.6],
        [11, -9, 11, 9],
      ],
      [-5.4, -9, 2.4, -9, -5.4, 9, 2.4, 9, 5, -9, 9.8, -9, 5, 9, 9.8, 9],
    );
    hullDamage(ctx, hp, p.t, 34, 20, layer === 'all' ? 'both' : 'static');
    ctx.restore();
  }
  if (layer !== 'hull') {
    const a = p.turret;
    ctx.save();
    ctx.rotate(a);
    const recoil = Math.max(0, 3.4 - p.sinceShot * 12);
    for (const by of [-3, 3]) {
      ctx.save();
      ctx.translate(0, by);
      gun(ctx, a, team, 7, 20.5, 3, recoil, firing);
      ctx.restore();
    }
    turretShadow(ctx, a, BASTION_TURRET, 2);
    const top = facet(ctx, BASTION_TURRET, a, 1.6, team, TURRET_LIFT);
    ctx.strokeStyle = team.stripe;
    alpha(ctx, 0.6);
    ctx.lineWidth = 0.45;
    poly(ctx, inset(top, 0.6));
    ctx.stroke();
    alpha(ctx, 1);
    facet(ctx, box(8.4 - recoil * 0.3, -6.6, 3, 13.2), a, 0.7, LB.gunmetal);
    hatch(ctx, a, -4.6, -3.6, 2.7, mix(team.main, team.dark, 0.35));
    ctx.fillStyle = mix(team.main, team.dark, 0.4);
    ctx.fillRect(-1.4, 2.2, 4, 3.4);
    ctx.fillStyle = LB.graphite;
    ctx.fillRect(-0.9, 2.7, 3, 2.4);
    sight(ctx, 2.2, -7.2, 2.4, 1.6);
    sight(ctx, -2.2, -6.6, 1.6, 1.1);
    // The side's lauburu on the bustle, and the badge.
    ctx.fillStyle = team.stripe;
    lauburu(ctx, -8.4, 0, 3.4, 0);
    insignia(ctx, team, -4.4, 4.6, 1.6);
    whip(ctx, p, -10.4, 5.6, 8, 8);
    whip(ctx, p, -10.4, -5.6, 7, 8);
    ctx.restore();
  }
}

function drawRotaryGun(ctx: Ctx, team: Team, p: UnitPose, layer: Layer = 'all') {
  const hp = clamp01(p.hp, 1);
  if (layer !== 'turret') {
    const a = p.hull;
    castShadow(ctx, a, chamfer(-12.4, -10.3, 24.8, 20.6, 2.4));
    ctx.save();
    ctx.rotate(a);
    track(ctx, a, -12.2, 12.2, -7.8, 5, p.t, p.moving);
    track(ctx, a, -12.2, 12.2, 7.8, 5, p.t, p.moving);
    facet(ctx, chamfer(-11.6, -6.6, 23.2, 13.2, 1.4, 3), a, 1.2, team, HULL_LIFT);
    plate(
      ctx,
      [
        [7.4, -5.4],
        [10.4, -3.6],
        [10.4, 3.6],
        [7.4, 5.4],
      ],
      a,
      team,
      0.7,
      0,
    );
    numeral(ctx, '43', 8.9, 0, 1.8, team.stripe, Math.PI / 2);
    gunwale(ctx, team, -8.8, 6.4, 4.95, 0.9);
    // Ammunition drums either side of the ring, their feed chutes in bone.
    for (const s of [-1, 1]) {
      const y = s * 3.4;
      ctx.fillStyle = LB.ink;
      rrect(ctx, -9.6, y - 1.9, 6.6, 3.8, 1.6);
      ctx.fill();
      ctx.fillStyle = litGrad(ctx, a, 3, LB.chassis.light, LB.chassis.dark);
      rrect(ctx, -9.2, y - 1.5, 5.8, 3, 1.3);
      ctx.fill();
      ctx.fillStyle = LB.bone;
      ctx.fillRect(-3.4, y - 0.4, 1.6, 0.8);
    }
    // A stern band ruled in court lines instead of hazard paint.
    ctx.fillStyle = LB.ink;
    ctx.fillRect(-11.8, -5.2, 1.6, 10.4);
    courtLines(ctx, -11.6, -10.4, -4.8, 9.6, 1, team.stripe);
    headlamp(ctx, 10.4, -4.8, p.moving, 0.9);
    headlamp(ctx, 10.4, 4.8, p.moving, 0.9);
    seams(ctx, [[7.4, -5.4, 7.4, 5.4]], [-8, -5.6, -4, -5.6, 0, -5.6, 4, -5.6, -8, 5.6, -4, 5.6, 0, 5.6, 4, 5.6]);
    hullDamage(ctx, hp, p.t, 24, 14, layer === 'all' ? 'both' : 'static');
    ctx.restore();
  }
  if (layer !== 'hull') {
    const a = p.turret;
    ctx.save();
    ctx.rotate(a);
    // The barrel cluster: a clamped bundle, three barrels showing, a muzzle ring at the end.
    turretShadow(ctx, a, box(3, -2.8, 15.6, 5.6), 1.3);
    ctx.fillStyle = LB.ink;
    rrect(ctx, 3, -2.8, 15, 5.6, 1.2);
    ctx.fill();
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = LB.graphite;
      ctx.fillRect(4, -2.2 + i * 1.8, 14, 0.9);
      ctx.fillStyle = LB.graphiteHi;
      ctx.fillRect(4, -2.2 + i * 1.8, 14, 0.3);
    }
    ctx.fillStyle = LB.graphite;
    ctx.fillRect(8.6, -3.1, 1.3, 6.2);
    ctx.fillStyle = team.main;
    ctx.fillRect(14.2, -3.1, 1.4, 6.2);
    ctx.fillStyle = LB.ink;
    ctx.fillRect(17, -3, 1.7, 6);
    // The mantlet drum, a disc of the side's colour with the badge on it.
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    circle(ctx, 1, 1.3, 5.6);
    ctx.fill();
    ctx.fillStyle = litGrad(ctx, a, 6, team.light, team.dark);
    circle(ctx, 0, 0, 5.6);
    ctx.fill();
    ctx.fillStyle = litGrad(ctx, a, 5, mix(team.main, team.light, 0.3), team.main);
    circle(ctx, -0.2, -0.2, 4.4);
    ctx.fill();
    ctx.strokeStyle = LB.outline;
    ctx.lineWidth = 0.6;
    circle(ctx, 0, 0, 5.6);
    ctx.stroke();
    ctx.strokeStyle = team.stripe;
    ctx.lineWidth = 0.4;
    circle(ctx, -0.1, -0.1, 3.7);
    ctx.stroke();
    insignia(ctx, team, -1.2, 0, 1.4);
    sight(ctx, 2, -3.6, 1.6, 1.1);
    ctx.restore();
  }
}

const ATOMIC_HULL: Pt[] = [
  [-16.6, -10],
  [11.6, -10],
  [18.2, -5.2],
  [18.2, 5.2],
  [11.6, 10],
  [-16.6, 10],
  [-18, 8.4],
  [-18, -8.4],
];
const ATOMIC_TURRET: Pt[] = [
  [-8.4, -5.4],
  [-6.6, -7.6],
  [4.6, -7.6],
  [9.4, -3.2],
  [9.4, 3.2],
  [4.6, 7.6],
  [-6.6, 7.6],
  [-8.4, 5.4],
];

function drawAtomicTank(ctx: Ctx, team: Team, p: UnitPose, layer: Layer = 'all') {
  const hp = clamp01(p.hp, 1);
  if (layer !== 'turret') {
    const a = p.hull;
    castShadow(ctx, a, chamfer(-19, -14.4, 38, 28.8, 3), 1.3);
    ctx.save();
    ctx.rotate(a);
    track(ctx, a, -18.4, 18.4, -11.6, 5.4, p.t, p.moving);
    track(ctx, a, -18.4, 18.4, 11.6, 5.4, p.t, p.moving);
    // The inner pair of tracks shows past the hull's waist.
    track(ctx, a, -15.4, 15.4, -6.2, 3.6, p.t, p.moving);
    track(ctx, a, -15.4, 15.4, 6.2, 3.6, p.t, p.moving);
    facet(ctx, ATOMIC_HULL, a, 1.6, team, HULL_LIFT);
    plate(
      ctx,
      [
        [11.8, -8.4],
        [16.8, -4.6],
        [16.8, 4.6],
        [11.8, 8.4],
      ],
      a,
      team,
      0.7,
      0,
    );
    numeral(ctx, '61', 14.2, 0, 2.6, team.stripe, Math.PI / 2);
    gunwale(ctx, team, -9, 10.6, 8.6, 0.8);
    // The reactor housing at the stern: a dark well, radial fins cut like a rosette, a signal ring.
    ctx.fillStyle = mix(team.main, team.dark, 0.6);
    ctx.fillRect(-17.2, -8, 9, 16);
    ctx.fillStyle = LB.ink;
    circle(ctx, -13, 0, 5.4);
    ctx.fill();
    rosette(ctx, a, -13, 0, 4.9, 10);
    ctx.strokeStyle = LB.signal;
    ctx.lineWidth = 0.9;
    circle(ctx, -13, 0, 4.7);
    ctx.stroke();
    ctx.fillStyle = '#16341f';
    circle(ctx, -13, 0, 2);
    ctx.fill();
    for (const s of [-1, 1]) grille(ctx, -17, s < 0 ? -7.6 : 5.4, 7.4, 2.2, 7);
    headlamp(ctx, 16.8, -7, p.moving, 1.1);
    headlamp(ctx, 16.8, 7, p.moving, 1.1);
    seams(ctx, [[-8.2, -8.4, -8.2, 8.4], [11.8, -8.4, 11.8, 8.4]], [-6, -9, -2, -9, 2, -9, 6, -9, -6, 9, -2, 9, 2, 9, 6, 9]);
    hullDamage(ctx, hp, p.t, 36, 22, layer === 'all' ? 'both' : 'static');
    ctx.restore();
  }
  if (layer !== 'hull') {
    const a = p.turret;
    ctx.save();
    ctx.rotate(a);
    const recoil = Math.max(0, 3.2 - p.sinceShot * 9);
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(0, side * 2.9);
      gun(ctx, a, team, 7, 19.6, 2.3, recoil, p.firing === true);
      ctx.restore();
    }
    turretShadow(ctx, a, ATOMIC_TURRET, 1.9);
    const top = facet(ctx, ATOMIC_TURRET, a, 1.5, team, TURRET_LIFT);
    ctx.strokeStyle = team.stripe;
    alpha(ctx, 0.6);
    ctx.lineWidth = 0.45;
    poly(ctx, inset(top, 0.55));
    ctx.stroke();
    alpha(ctx, 1);
    facet(ctx, box(8.6 - recoil * 0.3, -5.4, 2.4, 10.8), a, 0.6, LB.gunmetal);
    hatch(ctx, a, -3, -3, 2.2, mix(team.main, team.dark, 0.35));
    sight(ctx, 2.6, -5.8, 2.2, 1.4);
    ctx.fillStyle = team.stripe;
    lauburu(ctx, 1.4, 3.4, 3, 0);
    insignia(ctx, team, -4.6, 3.6, 1.6);
    ctx.restore();
  }
}

// ---------------------------------------------------------------------------------------------
// Tier three: the Railgun Tank (51) and the Stealth Tank (53).

const RAIL_HULL: Pt[] = [
  [-12, -7.4],
  [8.2, -7.4],
  [13.2, -4.6],
  [13.2, 4.6],
  [8.2, 7.4],
  [-12, 7.4],
  [-13.2, 6],
  [-13.2, -6],
];

function drawRailTank(ctx: Ctx, team: Team, p: UnitPose, layer: Layer = 'all') {
  const hp = clamp01(p.hp, 1);
  if (layer !== 'turret') {
    const a = p.hull;
    castShadow(ctx, a, chamfer(-14.2, -11.3, 28.4, 22.6, 2.4));
    ctx.save();
    ctx.rotate(a);
    track(ctx, a, -14.2, 14.2, -8.4, 5.8, p.t, p.moving);
    track(ctx, a, -14.2, 14.2, 8.4, 5.8, p.t, p.moving);
    facet(ctx, RAIL_HULL, a, 1.3, team, HULL_LIFT);
    plate(
      ctx,
      [
        [8.4, -6.1],
        [12, -4],
        [12, 4],
        [8.4, 6.1],
      ],
      a,
      team,
      0.7,
      0,
    );
    numeral(ctx, '51', 10.2, 0, 2, team.stripe, Math.PI / 2);
    gunwale(ctx, team, -5.6, 6.6, 5.6, 0.9);
    // The capacitor bank: a raised block of cells in a disciplined grid, glass-blue.
    facet(ctx, box(-12.4, -5.6, 7.6, 11.2), a, 0.6, LB.gunmetal);
    for (let i = 0; i < 4; i++)
      for (let j = 0; j < 2; j++) {
        ctx.fillStyle = (i + j) % 2 ? '#3d7f9a' : '#2c5f75';
        ctx.fillRect(-11.6 + i * 1.7, -4.8 + j * 4.9, 1.3, 4.7);
        ctx.fillStyle = 'rgba(190,235,255,0.35)';
        ctx.fillRect(-11.6 + i * 1.7, -4.8 + j * 4.9, 1.3, 0.5);
      }
    headlamp(ctx, 12, -5.6, p.moving);
    headlamp(ctx, 12, 5.6, p.moving);
    seams(ctx, [[8.4, -6.1, 8.4, 6.1]], [-3, -6.6, 0, -6.6, 3, -6.6, -3, 6.6, 0, 6.6, 3, 6.6]);
    hullDamage(ctx, hp, p.t, 26, 15, layer === 'all' ? 'both' : 'static');
    ctx.restore();
  }
  if (layer !== 'hull') {
    const a = p.turret;
    ctx.save();
    ctx.rotate(a);
    const recoil = Math.max(0, 3 - p.sinceShot * 10);
    // Twin rails, longer than any gun on the field; three coils between them (glowing live).
    turretShadow(ctx, a, box(5 - recoil, -3.8, 21, 7.6), 1.4);
    for (const side of [-1, 1]) {
      facet(ctx, box(5 - recoil, side * 2.6 - 1, 21, 2), a, 0.45, LB.gunmetal);
    }
    ctx.fillStyle = LB.ink;
    ctx.fillRect(5 - recoil, -1.4, 21, 2.8);
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = LB.ink;
      ctx.fillRect(9 + i * 4.2 - 0.3, -3.8, 2.2, 7.6);
      ctx.fillStyle = '#2c5f75';
      ctx.fillRect(9 + i * 4.2, -3.4, 1.6, 6.8);
    }
    ctx.fillStyle = team.main;
    ctx.fillRect(22.2 - recoil, -3.6, 1.4, 7.2);
    ctx.fillStyle = LB.ink;
    ctx.fillRect(24.6 - recoil, -3.8, 1.6, 7.6);
    const pts: Pt[] = [
      [-8.4, -3.8],
      [-6.8, -5.6],
      [3.6, -6],
      [7.6, -2.4],
      [7.6, 2.4],
      [3.6, 6],
      [-6.8, 5.6],
      [-8.4, 3.8],
    ];
    turretShadow(ctx, a, pts, 1.6);
    facet(ctx, pts, a, 1.1, team, TURRET_LIFT);
    hatch(ctx, a, -2.6, -2.2, 1.8, mix(team.main, team.dark, 0.35));
    sight(ctx, 2.6, -4.4, 2, 1.4);
    insignia(ctx, team, -3, 2.8, 1.45);
    ctx.restore();
  }
}

const STEALTH: Tone = { main: '#3c4348', dark: '#14171a', light: '#79838b' };

function drawStealthTank(ctx: Ctx, team: Team, p: UnitPose, layer: Layer = 'all') {
  const hp = clamp01(p.hp, 1);
  if (layer !== 'turret') {
    const a = p.hull;
    castShadow(ctx, a, chamfer(-12.6, -9.6, 25, 19.2, 2.4));
    ctx.save();
    ctx.rotate(a);
    track(ctx, a, -11.6, 11.6, -7.2, 4.8, p.t, p.moving);
    track(ctx, a, -11.6, 11.6, 7.2, 4.8, p.t, p.moving);
    // A low faceted hull: the deck split along its ridges into planes each lit by its own lean.
    const out: Pt[] = [
      [-11.8, -6.6],
      [6.8, -6.6],
      [12.4, -1.8],
      [12.4, 1.8],
      [6.8, 6.6],
      [-11.8, 6.6],
    ];
    ctx.fillStyle = STEALTH.main;
    poly(ctx, out);
    ctx.fill();
    const ridge: Pt[] = [
      [-10.6, 0],
      [7.4, 0],
    ];
    const planes: [Pt[], number, number][] = [
      [[out[0], out[1], ridge[1], ridge[0]], 0, -1],
      [[ridge[0], ridge[1], out[4], out[5]], 0, 1],
      [[out[1], out[2], [12.4, 0], ridge[1]], 0.7, -0.7],
      [[ridge[1], [12.4, 0], out[3], out[4]], 0.7, 0.7],
      [[out[5], out[0], ridge[0]], -1, 0],
    ];
    for (const [pts, nx, ny] of planes) plate(ctx, pts, a, STEALTH, nx * 0.8, ny * 0.8, false);
    ctx.strokeStyle = 'rgba(160,175,185,0.22)';
    ctx.lineWidth = 0.4;
    ctx.beginPath();
    ctx.moveTo(-10.6, 0);
    ctx.lineTo(12.4, 0);
    ctx.moveTo(6.8, -6.6);
    ctx.lineTo(7.4, 0);
    ctx.lineTo(6.8, 6.6);
    ctx.stroke();
    ctx.strokeStyle = LB.outline;
    ctx.lineWidth = 0.65;
    poly(ctx, out);
    ctx.stroke();
    // The side's colour only as the gunwale pinstripe, in its own colour, not the stripe's.
    ctx.fillStyle = team.main;
    ctx.fillRect(-10.4, -5.9, 15.6, 0.6);
    ctx.fillRect(-10.4, 5.3, 15.6, 0.6);
    numeral(ctx, '53', -8.4, 0, 1.5, mix(team.main, STEALTH.main, 0.35), Math.PI / 2);
    hullDamage(ctx, hp, p.t, 23, 13, layer === 'all' ? 'both' : 'static');
    ctx.restore();
  }
  if (layer !== 'hull') {
    const a = p.turret;
    ctx.save();
    ctx.rotate(a);
    const recoil = Math.max(0, 1.6 - p.sinceShot * 8);
    // Two rocket pods either side of a flat sensor head.
    for (const side of [-1, 1]) {
      const pod = box(-3 - recoil, side * 4.2 - 2, 10, 4);
      turretShadow(ctx, a, pod, 1.1);
      facet(ctx, pod, a, 0.5, STEALTH);
      ctx.fillStyle = LB.ink;
      for (let i = 0; i < 2; i++) {
        circle(ctx, 6.2 - recoil, side * 4.2 - 0.9 + i * 1.8, 0.7);
        ctx.fill();
      }
    }
    const head: Pt[] = [
      [-5, -3.2],
      [3.6, -2.6],
      [5.6, 0],
      [3.6, 2.6],
      [-5, 3.2],
    ];
    turretShadow(ctx, a, head, 1.2);
    facet(ctx, head, a, 0.8, STEALTH, 0.1);
    ctx.fillStyle = '#7fd8ff';
    ctx.fillRect(2.6, -0.7, 1.6, 1.4);
    ctx.fillStyle = team.main;
    ctx.fillRect(-4.2, -0.25, 5.6, 0.5);
    ctx.restore();
  }
}

// ---------------------------------------------------------------------------------------------
// Logistics: the Ore Hauler (71), the Supply Truck (73), the Repair Truck (75) and the Forward
// Base Truck (77). Their working bodies are Fagor enamel; the side's colour is the cab.

function drawHauler(ctx: Ctx, team: Team, p: UnitPose, layer: Layer = 'all') {
  const hp = clamp01(p.hp, 1);
  if (layer !== 'turret') {
    const a = p.hull;
    castShadow(ctx, a, chamfer(-14.6, -11, 29.2, 22, 2.4));
    ctx.save();
    ctx.rotate(a);
    track(ctx, a, -14.4, 14.4, -8.3, 5.4, p.t, p.moving);
    track(ctx, a, -14.4, 14.4, 8.3, 5.4, p.t, p.moving);
    // The ore hopper, white enamel, its ribs ruled like court lines, the load inside.
    const bed = facet(ctx, chamfer(-14, -7.4, 18, 14.8, 1.4, 0.4), a, 1.2, LB.enamel);
    ctx.fillStyle = '#3a342c';
    poly(ctx, inset(bed, 0.5));
    ctx.fill();
    courtLines(ctx, -12.4, 2.4, -7.3, 1.2, 8, LB.enamel.dark);
    courtLines(ctx, -12.4, 2.4, 6.1, 1.2, 8, LB.enamel.dark);
    if (p.cargo > 0.01) {
      const n = Math.ceil(clamp01(p.cargo, 0) * 8);
      for (let i = 0; i < n; i++) {
        const cx = -10.6 + (i % 4) * 3.6;
        const cy = -2.7 + Math.floor(i / 4) * 5.4;
        // Each crystal cut in two planes, lit and shaded.
        ctx.fillStyle = i % 3 === 0 ? ART.oreGlow : ART.ore;
        ctx.beginPath();
        ctx.moveTo(cx, cy - 2.5);
        ctx.lineTo(cx + 2.1, cy);
        ctx.lineTo(cx - 2.1, cy);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = ART.oreDark;
        ctx.beginPath();
        ctx.moveTo(cx + 2.1, cy);
        ctx.lineTo(cx, cy + 2.5);
        ctx.lineTo(cx - 2.1, cy);
        ctx.closePath();
        ctx.fill();
      }
    }
    // Hydraulic rams that tip the bed.
    ctx.fillStyle = LB.steel;
    ctx.fillRect(1.6, -6.9, 3, 0.9);
    ctx.fillRect(1.6, 6, 3, 0.9);
    cab(ctx, a, team, 4.4, 14.4, 7.4);
    ctx.fillStyle = LB.ink;
    circle(ctx, 6.4, -5.4, 1.2);
    ctx.fill();
    beacon(ctx, p, 6.6, 5.2);
    insignia(ctx, team, 8.2, 0, 1.7);
    headlamp(ctx, 13.7, -5.8, p.moving);
    headlamp(ctx, 13.7, 5.8, p.moving);
    hullDamage(ctx, hp, p.t, 26, 14, layer === 'all' ? 'both' : 'static');
    ctx.restore();
  }
}

/** The Supply Truck: six wheels under a closed enamel cargo box banded in the side's colour. */
function drawSupplyTruck(ctx: Ctx, team: Team, p: UnitPose, layer: Layer = 'all') {
  // A single body: its turret layer is empty, so the stamp does not draw a second, unturned copy.
  if (layer === 'turret') return;
  const hp = clamp01(p.hp, 1);
  const a = p.hull;
  castShadow(ctx, a, chamfer(-14.4, -9, 29, 18, 2));
  ctx.save();
  ctx.rotate(a);
  const bounce = p.moving ? Math.sin(p.t * 24) * 0.3 : 0;
  ctx.fillStyle = LB.graphiteLo;
  ctx.fillRect(-12, -7, 23, 14);
  for (const wx of [-10, -4.4, 8.6]) for (const wy of [-7, 7]) tyre(ctx, a, wx, wy + bounce, 5.2, 3.4, p.t, p.moving);
  // The cargo box: an enamel volume, a broad band of the side's colour round its middle, and the
  // roof's panel joints and vents.
  const boxTop = facet(ctx, chamfer(-14, -7.2, 18.6, 14.4, 0.8, 0.6), a, 1.3, LB.enamel);
  ctx.fillStyle = team.main;
  ctx.fillRect(-6.4, boxTop[0][1], 4.4, boxTop[5][1] - boxTop[0][1]);
  ctx.fillStyle = team.stripe;
  ctx.fillRect(-6.4, boxTop[0][1], 0.45, boxTop[5][1] - boxTop[0][1]);
  ctx.fillRect(-2.45, boxTop[0][1], 0.45, boxTop[5][1] - boxTop[0][1]);
  insignia(ctx, team, -4.2, 0, 1.5);
  ctx.fillStyle = LB.enamel.dark;
  ctx.fillRect(-12.2, -1.2, 3.6, 2.4);
  ctx.fillRect(0, -1.2, 2.6, 2.4);
  numeral(ctx, '73', -10.4, 3.6, 2, LB.enamel.dark);
  seams(ctx, [[-9, -6, -9, 6], [1, -6, 1, 6]], [-12.8, -6, -12.8, 6, 3.4, -6, 3.4, 6]);
  cab(ctx, a, team, 5, 14.6, 6.8);
  ctx.fillStyle = LB.ink;
  circle(ctx, 6.6, -5, 1.1);
  ctx.fill();
  beacon(ctx, p, 6.8, 4.8);
  headlamp(ctx, 13.9, -5.2, p.moving);
  headlamp(ctx, 13.9, 5.2, p.moving);
  hullDamage(ctx, hp, p.t, 26, 14, layer === 'all' ? 'both' : 'static');
  ctx.restore();
}

function drawRepairTruck(ctx: Ctx, team: Team, p: UnitPose) {
  const hp = clamp01(p.hp, 1);
  const a = p.hull;
  castShadow(ctx, a, chamfer(-13.4, -9, 27, 18, 2));
  ctx.save();
  ctx.rotate(a);
  ctx.fillStyle = LB.graphiteLo;
  ctx.fillRect(-11, -6.6, 20, 13.2);
  for (const wx of [-8, 7]) for (const wy of [-7.1, 7.1]) tyre(ctx, a, wx, wy, 6.2, 3.6, p.t, p.moving);
  // The bed: gunmetal, a tool locker in enamel down one side, ruled at the tail.
  facet(ctx, box(-13, -6.3, 17.2, 12.6), a, 0.9, LB.chassis);
  facet(ctx, box(-11.8, -5.4, 13.2, 3.2), a, 0.5, LB.enamel);
  ctx.fillStyle = LB.enamel.dark;
  for (let i = 0; i < 3; i++) ctx.fillRect(-10.6 + i * 4.3, -4.2, 0.4, 0.8);
  ctx.fillStyle = LB.ink;
  ctx.fillRect(-13.3, -6.3, 1.2, 12.6);
  ctx.fillStyle = LB.signal;
  for (let i = 0; i < 3; i++) ctx.fillRect(-13.1, -5.5 + i * 4.2, 0.8, 2.2);
  // The crane: a turntable at the back, its signal-yellow boom folded forward, the hook hanging.
  ctx.fillStyle = LB.ink;
  circle(ctx, -7.4, 2.1, 2.9);
  ctx.fill();
  ctx.fillStyle = litGrad(ctx, a, 3, LB.chassis.light, LB.chassis.dark);
  circle(ctx, -7.4, 2.1, 2.3);
  ctx.fill();
  ctx.save();
  ctx.translate(-7.4, 2.1);
  ctx.rotate(-0.08);
  facet(ctx, box(0, -1.1, 10.2, 2.2), a - 0.08, 0.45, { main: LB.signal, dark: '#7a5a0a', light: '#ffe08a' });
  ctx.fillStyle = 'rgba(20,20,20,0.45)';
  for (let i = 0; i < 4; i++) ctx.fillRect(1.6 + i * 2.2, -0.9, 0.35, 1.8);
  ctx.restore();
  ctx.fillStyle = LB.ink;
  circle(ctx, 2.8, 1.3, 0.9);
  ctx.fill();
  cab(ctx, a, team, 4.2, 13.6, 6.6);
  // The mender's cross on an enamel panel on the cab roof.
  ctx.fillStyle = LB.ink;
  ctx.fillRect(5.1, -2.9, 4.6, 5.8);
  ctx.fillStyle = LB.enamel.light;
  ctx.fillRect(5.4, -2.6, 4, 5.2);
  ctx.fillStyle = LB.mender;
  ctx.fillRect(6.9, -2, 1, 4);
  ctx.fillRect(5.4 + 0.6, -0.5, 2.8, 1);
  beacon(ctx, p, 6, -5, 9);
  insignia(ctx, team, -3, 2.6, 1.4);
  headlamp(ctx, 12.9, -5, p.moving);
  headlamp(ctx, 12.9, 5, p.moving);
  numeral(ctx, '75', -3.2, -3.8, 1.3, LB.enamel.dark);
  hullDamage(ctx, hp, p.t, 24, 13, 'static');
  ctx.restore();
}

function drawBaseTruck(ctx: Ctx, team: Team, p: UnitPose) {
  const hp = clamp01(p.hp, 1);
  const a = p.hull;
  castShadow(ctx, a, chamfer(-18, -12.4, 36, 24.8, 2.8), 1.2);
  ctx.save();
  ctx.rotate(a);
  track(ctx, a, -17.4, 17.4, -9.6, 5.6, p.t, p.moving);
  track(ctx, a, -17.4, 17.4, 9.6, 5.6, p.t, p.moving);
  facet(ctx, box(-17, -8.4, 34, 16.8), a, 1, LB.chassis);
  // Outrigger feet folded at the four corners.
  for (const [x, y] of [
    [-15.6, -9.8],
    [-15.6, 7.6],
    [6.4, -9.8],
    [6.4, 7.6],
  ])
    facet(ctx, box(x, y, 4, 2.2), a, 0.4, LB.gunmetal);
  // The folded yard module: enamel, its long edges ruled in court lines, the side's roof panel
  // and the lauburu on it.
  const mod = facet(ctx, chamfer(-15.2, -7, 21.4, 14, 0.8), a, 1.2, LB.enamel);
  courtLines(ctx, mod[7][0] + 0.6, mod[2][0] - 0.6, mod[0][1] + 0.1, 1.3, 12, LB.ink);
  courtLines(ctx, mod[7][0] + 0.6, mod[2][0] - 0.6, mod[5][1] - 1.4, 1.3, 12, LB.ink);
  facet(ctx, box(-12.4, -3.9, 12.6, 7.8), a, 0.7, team, 0.1);
  ctx.fillStyle = team.stripe;
  lauburu(ctx, -6.1, 0, 2.9, 0);
  // Folded mast along the module, its beacon at the tip.
  ctx.strokeStyle = LB.ink;
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(3.4, -4.8);
  ctx.lineTo(-12.6, -4.8);
  ctx.stroke();
  ctx.strokeStyle = LB.graphiteHi;
  ctx.lineWidth = 0.35;
  ctx.stroke();
  beacon(ctx, p, -13, -4.8, 7);
  cab(ctx, a, team, 7.8, 17.2, 7.6);
  insignia(ctx, team, 10.6, 2.8, 1.5);
  ctx.fillStyle = LB.ink;
  circle(ctx, 9.6, -5.6, 1.2);
  ctx.fill();
  headlamp(ctx, 16.5, -6, p.moving);
  headlamp(ctx, 16.5, 6, p.moving);
  numeral(ctx, '77', 2.8, 0, 2, LB.enamel.dark, Math.PI / 2);
  hullDamage(ctx, hp, p.t, 32, 16, 'static');
  ctx.restore();
}

// ---------------------------------------------------------------------------------------------
// Structures: the Baserri kit (fireline-structures-baserri-design.md).
//
// Every structure is architecture seen from straight overhead with the light from the top left,
// so the roof is the reading surface. A structure stands on a stone plinth (ashlar edge, dressed
// quoins at the corners) carrying a yard (setts, flags, earth, a court) and one or more roofs.
// Roofs are drawn as planes: a gable is two planes either side of its ridge, a hip four, a
// north-light shed a run of teeth, a tower a cone of wedges; each plane is toned by where its slope
// faces the light, and its material (Roman tile, standing seam, riveted sheet) is ruled across it
// only at a reading distance that can resolve it. Whatever stands up throws its shadow down and to
// the right.
//
// The livery is the vehicles' (fireline-vehicles-lauburu-design.md), translated: the main roof is
// the side's colour as one confident field; the ridge cap and the entrance band are the stripe
// colour (the gunwale and the bow band); the side's badge sits on the roof; terracotta, stone,
// timber and iron carry the rest. The lauburu is kept for the Command Yard and Battle Command.
//
// The static part of each structure is drawn once into a cache (structureSprite) at the screen's
// resolution and stamped every frame; only what moves is drawn live. Each structure function takes
// L: ST draws its static part, LV its live part, ST | LV both.

const ST = 1;
const LV = 2;

/** The Baserri palette: the neutrals every side's architecture shares. */
const BS = {
  stone: { main: '#b3a78f', dark: '#6c6250', light: '#ddd4bf' } as Tone,
  quoin: '#e6ddc8',
  joint: 'rgba(48,40,30,0.42)',
  setts: { main: '#8c8578', dark: '#564f45', light: '#b0a796' } as Tone,
  flags: { main: '#a39b88', dark: '#6b6455', light: '#c9c1ad' } as Tone,
  earth: { main: '#7a6142', dark: '#4e3c27', light: '#9f8662' } as Tone,
  tile: { main: '#b5603b', dark: '#6e321c', light: '#e3946a' } as Tone,
  slate: { main: '#7d878d', dark: '#4a545a', light: '#bcc5ca' } as Tone,
  render: '#ece5d3',
  timber: { main: '#5a4130', dark: '#2e2118', light: '#8c6a4c' } as Tone,
  iron: { main: '#4d5459', dark: '#22272a', light: '#8e979d' } as Tone,
  copper: { main: '#4f9a86', dark: '#2a5a4d', light: '#9fd3c2' } as Tone,
  glass: { main: '#6f97a6', dark: '#26414b', light: '#cfe7ef' } as Tone,
  court: { main: '#5d6a5c', dark: '#3b463b', light: '#7f8c7d' } as Tone,
  water: '#356a80',
  waterLight: '#9ccbe0',
  vine: '#58833a',
  vineLight: '#93bd5e',
  glow: '#ffd68a',
};

/** How squarely a roof plane whose downhill direction is (dx, dy) faces the light, -1..1. */
function slopeSun(dx: number, dy: number): number {
  return -(dx + dy) * 0.7071;
}

/** A roof plane's colour: lit planes toward the tone's light, planes turned away toward its dark. */
function roofTone(k: Tone, dx: number, dy: number, lift = 0): string {
  const d = slopeSun(dx, dy) + lift;
  return d >= 0 ? mix(k.main, k.light, Math.min(1, d) * 0.5) : mix(k.main, k.dark, Math.min(1, -d) * 0.78);
}

function rectPath(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  if (r > 0) rrect(ctx, x, y, w, h, r);
  else {
    ctx.beginPath();
    ctx.rect(x, y, w, h);
  }
}

/** The shadow a roof or wall of height d throws on what lies below, down and to the right. */
function eaveShadow(ctx: Ctx, x: number, y: number, w: number, h: number, d: number, r = 0) {
  ctx.fillStyle = 'rgba(0,0,0,0.14)';
  rectPath(ctx, x + d * 0.75 - 0.7, y + d - 0.7, w + 1.8, h + 1.8, r);
  ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.24)';
  rectPath(ctx, x + d * 0.75, y + d, w, h, r);
  ctx.fill();
}

/** A round thing's shadow (a tower, a kiln, a stack): a capsule from its foot out along the light. */
function roundShadow(ctx: Ctx, cx: number, cy: number, r: number, d: number) {
  ctx.fillStyle = 'rgba(0,0,0,0.14)';
  circle(ctx, cx + d * 0.75, cy + d, r + 0.8);
  ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.26)';
  ctx.beginPath();
  ctx.arc(cx, cy, r, -Math.PI * 0.2, Math.PI * 0.7);
  ctx.arc(cx + d * 0.75, cy + d, r, Math.PI * 0.7, Math.PI * 1.8);
  ctx.closePath();
  ctx.fill();
}

/** A run of parallel lines in one path: vertical lines across x, or horizontal lines across y. */
function ruled(ctx: Ctx, x0: number, y0: number, x1: number, y1: number, pitch: number, vertical: boolean, colour: string, width: number, offset = 0) {
  ctx.strokeStyle = colour;
  ctx.lineWidth = width;
  ctx.beginPath();
  if (vertical)
    for (let x = x0 + offset; x < x1; x += pitch) {
      ctx.moveTo(x, y0);
      ctx.lineTo(x, y1);
    }
  else
    for (let y = y0 + offset; y < y1; y += pitch) {
      ctx.moveTo(x0, y);
      ctx.lineTo(x1, y);
    }
  ctx.stroke();
}

type RoofMat = 'tile' | 'seam' | 'sheet' | 'slate' | 'plain';

/**
 * The material of a roof plane, ruled over (x0, y0)-(x1, y1), already clipped to the plane. `down`
 * is the way water runs: 'v' north or south (Roman tile channels run down the slope, so they are
 * vertical lines), 'h' east or west.
 */
function roofTexture(ctx: Ctx, mat: RoofMat, x0: number, y0: number, x1: number, y1: number, down: 'v' | 'h', k: Tone) {
  const l = lod(ctx);
  if (l < 1.25 || mat === 'plain') return;
  const vert = down === 'v';
  if (mat === 'tile') {
    // Canal tile: caps every 2.4 units running down the slope, each lit along one edge with the
    // pan's shadow beside it; close up, the courses where each tile laps the next, and the odd
    // tile a shade off its neighbours, as a real roof weathers.
    ruled(ctx, x0, y0, x1, y1, 2.4, vert, 'rgba(255,236,214,0.2)', 0.7, 0.5);
    ruled(ctx, x0, y0, x1, y1, 2.4, vert, 'rgba(18,8,4,0.34)', 0.5, 1.45);
    if (l >= FINE) {
      ctx.strokeStyle = 'rgba(18,8,4,0.22)';
      ctx.lineWidth = 0.3;
      ctx.beginPath();
      let row = 0;
      if (vert)
        for (let y = y0 + 1.2; y < y1; y += 3.2, row++)
          for (let x = x0 + 0.5 + (row % 2) * 1.2; x < x1; x += 2.4) {
            ctx.moveTo(x, y);
            ctx.lineTo(x + 1.2, y);
          }
      else
        for (let x = x0 + 1.2; x < x1; x += 3.2, row++)
          for (let y = y0 + 0.5 + (row % 2) * 1.2; y < y1; y += 2.4) {
            ctx.moveTo(x, y);
            ctx.lineTo(x, y + 1.2);
          }
      ctx.stroke();
      tileMottle(ctx, x0, y0, x1, y1, vert);
    }
  } else if (mat === 'seam') {
    // Standing seam sheet: a raised seam every 3 units, its lit edge beside it.
    ruled(ctx, x0, y0, x1, y1, 3, vert, mix(k.main, k.dark, 0.5), 0.42, 1.5);
    if (l >= FINE) ruled(ctx, x0, y0, x1, y1, 3, vert, mix(k.main, k.light, 0.45), 0.25, 1.95);
  } else if (mat === 'sheet') {
    // Riveted sheet: plate joints across the slope and along it; rivet rows close up.
    ruled(ctx, x0, y0, x1, y1, 6, !vert, mix(k.main, k.dark, 0.42), 0.4, 3);
    ruled(ctx, x0, y0, x1, y1, 8, vert, mix(k.main, k.dark, 0.28), 0.3, 4);
    if (l >= FINE) {
      ctx.fillStyle = mix(k.main, k.dark, 0.6);
      ctx.beginPath();
      if (vert) for (let y = y0 + 3; y < y1; y += 6) for (let x = x0 + 1; x < x1; x += 1.6) ctx.rect(x - 0.18, y - 0.95, 0.36, 0.36);
      else for (let x = x0 + 3; x < x1; x += 6) for (let y = y0 + 1; y < y1; y += 1.6) ctx.rect(x - 0.95, y - 0.18, 0.36, 0.36);
      ctx.fill();
    }
  } else {
    // Slate: small courses across the slope.
    ruled(ctx, x0, y0, x1, y1, 1.8, !vert, 'rgba(10,12,14,0.3)', 0.3, 0.9);
  }
}

/** The odd tile a shade lighter or darker than its neighbours, from a hash of where it lies. */
function tileMottle(ctx: Ctx, x0: number, y0: number, x1: number, y1: number, vert: boolean) {
  for (let pass = 0; pass < 2; pass++) {
    ctx.fillStyle = pass ? 'rgba(10,4,2,0.12)' : 'rgba(255,240,220,0.1)';
    ctx.beginPath();
    for (let u = vert ? x0 : y0; u < (vert ? x1 : y1); u += 2.4)
      for (let v = vert ? y0 : x0; v < (vert ? y1 : x1); v += 3.2) {
        if (hash(Math.round(u * 13.1) * 31 + Math.round(v * 7.3) + pass * 977) > 0.16) continue;
        if (vert) ctx.rect(u + 0.5, v, 1.6, 3.2);
        else ctx.rect(v, u + 0.5, 3.2, 1.6);
      }
    ctx.fill();
  }
}

/** A roof plane: a polygon filled with its tone, its material ruled over it, clipped to it. */
function roofPlane(ctx: Ctx, pts: readonly Pt[], k: Tone, mat: RoofMat, dx: number, dy: number, lift = 0) {
  ctx.fillStyle = roofTone(k, dx, dy, lift);
  poly(ctx, pts);
  ctx.fill();
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const [px, py] of pts) {
    x0 = Math.min(x0, px);
    y0 = Math.min(y0, py);
    x1 = Math.max(x1, px);
    y1 = Math.max(y1, py);
  }
  // Weathering down the slope: a touch of light at the ridge, darker toward the eaves.
  const g = ctx.createLinearGradient(dx < 0 ? x1 : dx > 0 ? x0 : 0, dy < 0 ? y1 : dy > 0 ? y0 : 0, dx < 0 ? x0 : dx > 0 ? x1 : 0, dy < 0 ? y0 : dy > 0 ? y1 : 0);
  g.addColorStop(0, 'rgba(255,250,240,0.08)');
  g.addColorStop(0.6, 'rgba(0,0,0,0)');
  g.addColorStop(1, 'rgba(0,0,0,0.14)');
  ctx.fillStyle = g;
  poly(ctx, pts);
  ctx.fill();
  if (mat === 'plain' || lod(ctx) < 1.25) return;
  ctx.save();
  poly(ctx, pts);
  ctx.clip();
  roofTexture(ctx, mat, x0, y0, x1, y1, dy !== 0 ? 'v' : 'h', k);
  ctx.restore();
}

/**
 * A dormer: a little gable standing out of a roof plane toward `face`, glazed at its outer end
 * (glowing while the structure has power).
 */
function dormer(ctx: Ctx, x: number, y: number, w: number, h: number, face: 'n' | 'e' | 's' | 'w', k: Tone, ridge: string, lit: boolean) {
  const across = face === 'e' || face === 'w';
  gable(ctx, x, y, w, h, across ? 'x' : 'y', 0.5, k, 'tile', ridge, 1.6);
  ctx.fillStyle = LB.ink;
  if (face === 'e') ctx.fillRect(x + w - 0.4, y + 1, 1.4, h - 2);
  else if (face === 'w') ctx.fillRect(x - 1, y + 1, 1.4, h - 2);
  else if (face === 's') ctx.fillRect(x + 1, y + h - 0.4, w - 2, 1.4);
  else ctx.fillRect(x + 1, y - 1, w - 2, 1.4);
  ctx.fillStyle = lit ? BS.glow : BS.glass.dark;
  if (face === 'e') ctx.fillRect(x + w - 0.1, y + 1.5, 0.8, h - 3);
  else if (face === 'w') ctx.fillRect(x - 0.7, y + 1.5, 0.8, h - 3);
  else if (face === 's') ctx.fillRect(x + 1.5, y + h - 0.1, w - 3, 0.8);
  else ctx.fillRect(x + 1.5, y - 0.7, w - 3, 0.8);
}

/** A tree seen from above: a shadow on the ground, clustered canopy lit from the top left. */
function tree(ctx: Ctx, cx: number, cy: number, r: number, seed: number) {
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath();
  ctx.ellipse(cx + r * 0.55, cy + r * 0.75, r * 0.95, r * 0.85, 0, 0, TAU);
  ctx.fill();
  const n = 6;
  const blobs: [number, number, number][] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + hash(seed + i) * 0.8;
    const d = r * (0.38 + hash(seed + i + 9) * 0.18);
    blobs.push([cx + Math.cos(a) * d, cy + Math.sin(a) * d, r * (0.5 + hash(seed + i + 17) * 0.12)]);
  }
  blobs.push([cx, cy, r * 0.55]);
  ctx.fillStyle = ART.treeDark;
  ctx.beginPath();
  for (const [x, y, rr] of blobs) {
    ctx.moveTo(x + rr, y);
    ctx.arc(x, y, rr, 0, TAU);
  }
  ctx.fill();
  ctx.fillStyle = ART.tree;
  ctx.beginPath();
  for (const [x, y, rr] of blobs) {
    ctx.moveTo(x - rr * 0.12 + rr * 0.8, y - rr * 0.14);
    ctx.arc(x - rr * 0.12, y - rr * 0.14, rr * 0.8, 0, TAU);
  }
  ctx.fill();
  ctx.fillStyle = ART.treeLight;
  ctx.beginPath();
  for (const [x, y, rr] of blobs) {
    ctx.moveTo(x - rr * 0.3 + rr * 0.42, y - rr * 0.34);
    ctx.arc(x - rr * 0.3, y - rr * 0.34, rr * 0.42, 0, TAU);
  }
  ctx.fill();
}

/**
 * The round ends of the canal tiles along an eave, one dark mouth under every cap: along x at y
 * (horizontal) or along y at x.
 */
function tileEnds(ctx: Ctx, a: number, at: number, b: number, horizontal: boolean) {
  if (lod(ctx) < 1.25) return;
  ctx.fillStyle = 'rgba(20,8,4,0.6)';
  ctx.beginPath();
  for (let u = a + 0.9; u < b - 0.5; u += 2.4) {
    if (horizontal) ctx.rect(u - 0.45, at - 0.45, 0.9, 0.9);
    else ctx.rect(at - 0.45, u - 0.45, 0.9, 0.9);
  }
  ctx.fill();
}

/** A ridge or hip line in the given colour, edged in ink so it holds on any field. */
function ridgeLine(ctx: Ctx, x0: number, y0: number, x1: number, y1: number, colour: string, w = 1.8) {
  ctx.lineCap = 'butt';
  ctx.strokeStyle = 'rgba(14,12,10,0.6)';
  ctx.lineWidth = w + 0.7;
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.stroke();
  ctx.strokeStyle = colour;
  ctx.lineWidth = w;
  ctx.stroke();
}

/**
 * The livery trim round a roof in the side's colour: an ink line and the stripe just inside the
 * eaves, so a side's roof parts from terracotta, slate and its neighbours by its frame as well as
 * its colour. Drawn wherever a roof carries the side's ridge.
 */
function liveryTrim(ctx: Ctx, x: number, y: number, w: number, h: number, stripe: string, r = 0) {
  ctx.lineJoin = 'miter';
  ctx.strokeStyle = 'rgba(14,12,10,0.75)';
  ctx.lineWidth = 1.5;
  if (r) {
    rrect(ctx, x + 1.3, y + 1.3, w - 2.6, h - 2.6, r);
    ctx.stroke();
    ctx.strokeStyle = stripe;
    ctx.lineWidth = 0.75;
    ctx.stroke();
    return;
  }
  ctx.strokeRect(x + 1.3, y + 1.3, w - 2.6, h - 2.6);
  ctx.strokeStyle = stripe;
  ctx.lineWidth = 0.75;
  ctx.strokeRect(x + 1.3, y + 1.3, w - 2.6, h - 2.6);
}

/** The keyline round a roof, as the vehicles carry round every body. */
function roofOutline(ctx: Ctx, x: number, y: number, w: number, h: number) {
  ctx.strokeStyle = LB.outline;
  ctx.lineWidth = lod(ctx) >= FINE ? 0.7 : 0.9;
  ctx.strokeRect(x, y, w, h);
}

/**
 * A gable roof over (x, y, w, h): two planes either side of the ridge. axis 'x' runs the ridge east
 * to west at y + h * r; 'y' runs it north to south at x + w * r. An r other than 0.5 is the
 * baserri's asymmetric gable. `ridge` is the cap's colour, or null. Returns the ridge's position.
 */
function gable(ctx: Ctx, x: number, y: number, w: number, h: number, axis: 'x' | 'y', r: number, k: Tone, mat: RoofMat, ridge: string | null, shadow = 4): number {
  if (shadow > 0) eaveShadow(ctx, x, y, w, h, shadow);
  if (axis === 'x') {
    const ry = y + h * r;
    roofPlane(ctx, box(x, y, w, ry - y), k, mat, 0, -1);
    roofPlane(ctx, box(x, ry, w, y + h - ry), k, mat, 0, 1);
    if (mat === 'tile') {
      tileEnds(ctx, x, y + 0.5, x + w, true);
      tileEnds(ctx, x, y + h - 0.5, x + w, true);
    }
    // Barge boards along the gable ends.
    ctx.fillStyle = mix(k.main, k.dark, 0.55);
    ctx.fillRect(x, y, 0.9, h);
    ctx.fillRect(x + w - 0.9, y, 0.9, h);
    if (ridge) {
      liveryTrim(ctx, x, y, w, h, ridge);
      ridgeLine(ctx, x + 0.5, ry, x + w - 0.5, ry, ridge);
    }
    roofOutline(ctx, x, y, w, h);
    return ry;
  }
  const rx = x + w * r;
  roofPlane(ctx, box(x, y, rx - x, h), k, mat, -1, 0);
  roofPlane(ctx, box(rx, y, x + w - rx, h), k, mat, 1, 0);
  if (mat === 'tile') {
    tileEnds(ctx, x + 0.5, y, y + h, false);
    tileEnds(ctx, x + w - 0.5, y, y + h, false);
  }
  ctx.fillStyle = mix(k.main, k.dark, 0.55);
  ctx.fillRect(x, y, w, 0.9);
  ctx.fillRect(x, y + h - 0.9, w, 0.9);
  if (ridge) {
    liveryTrim(ctx, x, y, w, h, ridge);
    ridgeLine(ctx, rx, y + 0.5, rx, y + h - 0.5, ridge);
  }
  roofOutline(ctx, x, y, w, h);
  return rx;
}

/** A hip roof: four planes rising to a ridge along the long axis (a pyramid on a square). */
function hip(ctx: Ctx, x: number, y: number, w: number, h: number, k: Tone, mat: RoofMat, ridge: string | null, shadow = 4) {
  if (shadow > 0) eaveShadow(ctx, x, y, w, h, shadow);
  const x1 = x + w;
  const y1 = y + h;
  const along = w >= h;
  const a: Pt = along ? [x + h / 2, y + h / 2] : [x + w / 2, y + w / 2];
  const b: Pt = along ? [x1 - h / 2, y + h / 2] : [x + w / 2, y1 - w / 2];
  if (along) {
    roofPlane(ctx, [[x, y], [x1, y], b, a], k, mat, 0, -1);
    roofPlane(ctx, [a, b, [x1, y1], [x, y1]], k, mat, 0, 1);
    roofPlane(ctx, [[x, y], a, [x, y1]], k, mat, -1, 0);
    roofPlane(ctx, [[x1, y], [x1, y1], b], k, mat, 1, 0);
  } else {
    roofPlane(ctx, [[x, y], a, b, [x, y1]], k, mat, -1, 0);
    roofPlane(ctx, [[x1, y], [x1, y1], b, a], k, mat, 1, 0);
    roofPlane(ctx, [[x, y], [x1, y], a], k, mat, 0, -1);
    roofPlane(ctx, [[x, y1], b, [x1, y1]], k, mat, 0, 1);
  }
  if (ridge) {
    liveryTrim(ctx, x, y, w, h, ridge);
    const hw = 1.2;
    ridgeLine(ctx, x + 0.4, y + 0.4, a[0], a[1], ridge, hw);
    ridgeLine(ctx, x + 0.4, y1 - 0.4, along ? a[0] : b[0], along ? a[1] : b[1], ridge, hw);
    ridgeLine(ctx, x1 - 0.4, y + 0.4, along ? b[0] : a[0], along ? b[1] : a[1], ridge, hw);
    ridgeLine(ctx, x1 - 0.4, y1 - 0.4, b[0], b[1], ridge, hw);
    if (a[0] !== b[0] || a[1] !== b[1]) ridgeLine(ctx, a[0], a[1], b[0], b[1], ridge);
  }
  roofOutline(ctx, x, y, w, h);
}

/** A lean-to: one plane falling toward `fall`, its high edge flashed against a wall. */
function leanTo(ctx: Ctx, x: number, y: number, w: number, h: number, fall: 'n' | 'e' | 's' | 'w', k: Tone, mat: RoofMat, shadow = 3) {
  if (shadow > 0) eaveShadow(ctx, x, y, w, h, shadow);
  const d = { n: [0, -1], e: [1, 0], s: [0, 1], w: [-1, 0] }[fall];
  roofPlane(ctx, box(x, y, w, h), k, mat, d[0], d[1]);
  ctx.fillStyle = 'rgba(20,16,12,0.55)';
  if (fall === 's') ctx.fillRect(x, y, w, 0.9);
  else if (fall === 'n') ctx.fillRect(x, y + h - 0.9, w, 0.9);
  else if (fall === 'e') ctx.fillRect(x, y, 0.9, h);
  else ctx.fillRect(x + w - 0.9, y, 0.9, h);
  roofOutline(ctx, x, y, w, h);
}

/**
 * A north-light shed roof: n teeth down y, each a glazed strip facing north and a painted slope
 * falling south to the valley gutter. The Euskalduna and Altos Hornos sheds.
 */
function sawtooth(ctx: Ctx, x: number, y: number, w: number, h: number, n: number, k: Tone, shadow = 5, trim: string | null = null) {
  if (shadow > 0) eaveShadow(ctx, x, y, w, h, shadow);
  const bandH = h / n;
  const l = lod(ctx);
  for (let i = 0; i < n; i++) {
    const y0 = y + i * bandH;
    const g = bandH * 0.3;
    const grad = ctx.createLinearGradient(0, y0 + g, 0, y0 + bandH);
    grad.addColorStop(0, mix(k.main, k.light, 0.3));
    grad.addColorStop(1, mix(k.main, k.dark, 0.3));
    ctx.fillStyle = grad;
    ctx.fillRect(x, y0 + g, w, bandH - g);
    if (l >= 1.25) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y0 + g, w, bandH - g);
      ctx.clip();
      roofTexture(ctx, 'seam', x, y0 + g, x + w, y0 + bandH, 'v', k);
      ctx.restore();
    }
    // The glazing, sky-bright, with its mullions.
    ctx.fillStyle = BS.glass.main;
    ctx.fillRect(x, y0, w, g);
    ctx.fillStyle = 'rgba(220,240,248,0.5)';
    ctx.fillRect(x, y0, w, g * 0.4);
    if (l >= 1.25) ruled(ctx, x, y0, x + w, y0 + g, l >= FINE ? 2 : 4, true, 'rgba(18,30,36,0.5)', 0.3, 1);
    ctx.fillStyle = mix(k.main, k.light, 0.65);
    ctx.fillRect(x, y0 + g, w, 0.45);
    ctx.fillStyle = 'rgba(14,12,10,0.6)';
    ctx.fillRect(x, y0 + bandH - 0.6, w, 0.6);
  }
  if (trim) liveryTrim(ctx, x, y, w, h, trim);
  roofOutline(ctx, x, y, w, h);
}

/** A barrel vault along x (or y): lit on its north (or west) flank, its material ruled across. */
function vault(ctx: Ctx, x: number, y: number, w: number, h: number, axis: 'x' | 'y', k: Tone, mat: RoofMat, shadow = 5, trim: string | null = null) {
  if (shadow > 0) eaveShadow(ctx, x, y, w, h, shadow, 2);
  const grad = axis === 'x' ? ctx.createLinearGradient(0, y, 0, y + h) : ctx.createLinearGradient(x, 0, x + w, 0);
  grad.addColorStop(0, mix(k.main, k.light, 0.1));
  grad.addColorStop(0.28, mix(k.main, k.light, 0.5));
  grad.addColorStop(0.55, k.main);
  grad.addColorStop(1, mix(k.main, k.dark, 0.6));
  ctx.fillStyle = grad;
  rrect(ctx, x, y, w, h, 2);
  ctx.fill();
  ctx.save();
  rrect(ctx, x, y, w, h, 2);
  ctx.clip();
  roofTexture(ctx, mat, x, y, x + w, y + h, axis === 'x' ? 'v' : 'h', k);
  ctx.restore();
  if (trim) liveryTrim(ctx, x, y, w, h, trim, 1.5);
  ctx.strokeStyle = LB.outline;
  ctx.lineWidth = 0.9;
  rrect(ctx, x, y, w, h, 2);
  ctx.stroke();
}

/** A conical roof of n wedges (a tower, a kiln hood), each toned by the way it falls. */
function cone(ctx: Ctx, cx: number, cy: number, r: number, k: Tone, n = 16, finial: string | null = null, channels = true) {
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * TAU;
    const a1 = ((i + 1) / n) * TAU;
    const am = (a0 + a1) / 2;
    ctx.fillStyle = roofTone(k, Math.cos(am), Math.sin(am));
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, r, a0, a1 + 0.02);
    ctx.closePath();
    ctx.fill();
  }
  if (channels && lod(ctx) >= 1.25) {
    ctx.strokeStyle = 'rgba(20,10,6,0.26)';
    ctx.lineWidth = 0.35;
    ctx.beginPath();
    const m = Math.max(12, Math.round(r * 2.4));
    for (let i = 0; i < m; i++) {
      const a = (i / m) * TAU;
      ctx.moveTo(cx + Math.cos(a) * r * 0.25, cy + Math.sin(a) * r * 0.25);
      ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    }
    ctx.stroke();
  }
  ctx.strokeStyle = LB.outline;
  ctx.lineWidth = 0.9;
  circle(ctx, cx, cy, r);
  ctx.stroke();
  if (finial) {
    ctx.fillStyle = LB.ink;
    circle(ctx, cx, cy, 1.4);
    ctx.fill();
    ctx.fillStyle = finial;
    circle(ctx, cx, cy, 0.9);
    ctx.fill();
  }
}

/** A dome lit from the top left: a radial body and its ribs. */
function dome(ctx: Ctx, cx: number, cy: number, r: number, k: Tone, ribs = 8) {
  const g = ctx.createRadialGradient(cx - r * 0.38, cy - r * 0.42, r * 0.08, cx, cy, r);
  g.addColorStop(0, mix(k.main, k.light, 0.75));
  g.addColorStop(0.55, k.main);
  g.addColorStop(1, mix(k.main, k.dark, 0.65));
  ctx.fillStyle = g;
  circle(ctx, cx, cy, r);
  ctx.fill();
  if (lod(ctx) >= 1.25 && ribs > 0) {
    ctx.strokeStyle = mix(k.main, k.dark, 0.45);
    ctx.lineWidth = 0.4;
    ctx.beginPath();
    for (let i = 0; i < ribs; i++) {
      const a = (i / ribs) * TAU;
      ctx.moveTo(cx + Math.cos(a) * r * 0.2, cy + Math.sin(a) * r * 0.2);
      ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    }
    ctx.stroke();
  }
  ctx.strokeStyle = LB.outline;
  ctx.lineWidth = 0.9;
  circle(ctx, cx, cy, r);
  ctx.stroke();
}

/**
 * The stone plinth a structure stands on: dressed ashlar round its edge in alternate long and short
 * blocks, quoins at the corners, lit on its top and left lips.
 */
function plinth(ctx: Ctx, x: number, y: number, w: number, h: number, k: Tone = BS.stone, edge = 2.6) {
  ctx.fillStyle = k.main;
  ctx.fillRect(x, y, w, h);
  if (lod(ctx) >= 1.25) {
    ctx.strokeStyle = BS.joint;
    ctx.lineWidth = 0.35;
    ctx.beginPath();
    for (const [x0, y0, len, horiz] of [
      [x, y, w, true],
      [x, y + h - edge, w, true],
      [x, y, h, false],
      [x + w - edge, y, h, false],
    ] as [number, number, number, boolean][]) {
      let s = 6.5;
      let i = 0;
      while (s < len - 5) {
        if (horiz) {
          ctx.moveTo(x0 + s, y0);
          ctx.lineTo(x0 + s, y0 + edge);
        } else {
          ctx.moveTo(x0, y0 + s);
          ctx.lineTo(x0 + edge, y0 + s);
        }
        s += i++ % 2 ? 4.2 : 6.4;
      }
    }
    ctx.rect(x + edge, y + edge, w - edge * 2, h - edge * 2);
    ctx.stroke();
  }
  // Quoins: the corner stones, long one way then the other.
  ctx.fillStyle = BS.quoin;
  for (const [qx, qy] of [
    [x, y],
    [x + w, y],
    [x, y + h],
    [x + w, y + h],
  ]) {
    const sx = qx === x ? 1 : -1;
    const sy = qy === y ? 1 : -1;
    ctx.fillRect(sx > 0 ? qx : qx - 6, sy > 0 ? qy : qy - edge, 6, edge);
    ctx.fillRect(sx > 0 ? qx : qx - edge, sy > 0 ? qy : qy - 4.5, edge, 4.5);
  }
  ctx.fillStyle = 'rgba(255,250,235,0.35)';
  ctx.fillRect(x, y, w, 0.6);
  ctx.fillRect(x, y, 0.6, h);
  ctx.fillStyle = 'rgba(20,16,10,0.4)';
  ctx.fillRect(x, y + h - 0.7, w, 0.7);
  ctx.fillRect(x + w - 0.7, y, 0.7, h);
  ctx.strokeStyle = 'rgba(14,12,10,0.7)';
  ctx.lineWidth = 0.8;
  ctx.strokeRect(x, y, w, h);
}

type Paving = 'setts' | 'flags' | 'earth' | 'court';

/** A yard's paving inside (x, y, w, h): setts in staggered courses, big flags, earth, or a court. */
function yard(ctx: Ctx, x: number, y: number, w: number, h: number, kind: Paving) {
  const k = kind === 'setts' ? BS.setts : kind === 'flags' ? BS.flags : kind === 'earth' ? BS.earth : BS.court;
  const g = ctx.createLinearGradient(x, y, x + w * 0.4, y + h);
  g.addColorStop(0, mix(k.main, k.light, 0.22));
  g.addColorStop(1, mix(k.main, k.dark, 0.22));
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);
  const l = lod(ctx);
  if (l < 1.25 || kind === 'court') return;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  if (kind === 'setts') {
    const s = 2;
    ctx.strokeStyle = 'rgba(20,18,14,0.28)';
    ctx.lineWidth = 0.3;
    ctx.beginPath();
    for (let j = 0, yy = y; yy < y + h; yy += s, j++) {
      ctx.moveTo(x, yy);
      ctx.lineTo(x + w, yy);
      for (let xx = x + (j % 2) * 1.25; xx < x + w; xx += 2.5) {
        ctx.moveTo(xx, yy);
        ctx.lineTo(xx, yy + s);
      }
    }
    ctx.stroke();
  } else if (kind === 'flags') {
    ctx.strokeStyle = 'rgba(30,26,20,0.3)';
    ctx.lineWidth = 0.35;
    ctx.beginPath();
    let row = 0;
    for (let yy = y; yy < y + h; yy += 5.5, row++) {
      ctx.moveTo(x, yy);
      ctx.lineTo(x + w, yy);
      let xx = x + hash(row * 7 + 3) * 5;
      let i = 0;
      while (xx < x + w) {
        ctx.moveTo(xx, yy);
        ctx.lineTo(xx, yy + 5.5);
        xx += 5 + hash(row * 31 + i++) * 4;
      }
    }
    ctx.stroke();
  } else {
    ctx.fillStyle = 'rgba(30,20,10,0.2)';
    ctx.beginPath();
    for (let i = 0; i < (w * h) / 20; i++) ctx.rect(x + hash(i * 3 + 1) * w, y + hash(i * 5 + 2) * h, 0.9, 0.6);
    ctx.fill();
  }
  ctx.restore();
}

/** A square stone chimney: its long shadow, a lit and a shaded face, the dark flue. */
function chimney(ctx: Ctx, x: number, y: number, s: number, k: Tone = BS.stone, height = 7) {
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath();
  ctx.moveTo(x + s, y);
  ctx.lineTo(x + s + height * 0.75, y + height);
  ctx.lineTo(x + s + height * 0.75, y + s + height);
  ctx.lineTo(x + height * 0.75, y + s + height);
  ctx.lineTo(x, y + s);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = k.main;
  ctx.fillRect(x, y, s, s);
  ctx.fillStyle = k.light;
  ctx.fillRect(x, y, s, s * 0.22);
  ctx.fillRect(x, y, s * 0.22, s);
  ctx.fillStyle = LB.ink;
  ctx.fillRect(x + s * 0.3, y + s * 0.3, s * 0.42, s * 0.42);
  ctx.strokeStyle = LB.outline;
  ctx.lineWidth = 0.6;
  ctx.strokeRect(x, y, s, s);
}

/** A round stack (brick or iron): its shadow, a lit rim and the dark flue. */
function roundStack(ctx: Ctx, cx: number, cy: number, r: number, k: Tone, height = 10) {
  roundShadow(ctx, cx, cy, r, height);
  const g = ctx.createRadialGradient(cx - r * 0.4, cy - r * 0.4, 0.2, cx, cy, r);
  g.addColorStop(0, k.light);
  g.addColorStop(1, k.dark);
  ctx.fillStyle = g;
  circle(ctx, cx, cy, r);
  ctx.fill();
  ctx.strokeStyle = LB.outline;
  ctx.lineWidth = 0.6;
  ctx.stroke();
  ctx.fillStyle = LB.ink;
  circle(ctx, cx, cy, r * 0.56);
  ctx.fill();
}

/** A skylight, glowing warm while the structure has power. */
function skylight(ctx: Ctx, x: number, y: number, w: number, h: number, lit: boolean) {
  ctx.fillStyle = LB.ink;
  ctx.fillRect(x - 0.4, y - 0.4, w + 0.8, h + 0.8);
  ctx.fillStyle = lit ? BS.glow : BS.glass.dark;
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = lit ? 'rgba(255,250,225,0.75)' : 'rgba(160,200,215,0.35)';
  ctx.fillRect(x, y, w, Math.min(h, w) * 0.3);
  if (lod(ctx) >= FINE && w > 2.5) {
    ctx.fillStyle = 'rgba(20,16,10,0.6)';
    ctx.fillRect(x + w / 2 - 0.15, y, 0.3, h);
  }
}

/** A crate, seen from above: lid planks, a lit edge, its shadow. */
function crate(ctx: Ctx, x: number, y: number, s: number, tone: string) {
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.fillRect(x + 1.2, y + 1.5, s, s);
  ctx.fillStyle = tone;
  ctx.fillRect(x, y, s, s);
  ctx.fillStyle = 'rgba(255,245,225,0.25)';
  ctx.fillRect(x, y, s, 0.6);
  ctx.fillRect(x, y, 0.6, s);
  ctx.strokeStyle = 'rgba(20,14,8,0.6)';
  ctx.lineWidth = 0.4;
  ctx.strokeRect(x, y, s, s);
  if (lod(ctx) >= 1.25) {
    ctx.beginPath();
    ctx.moveTo(x, y + s / 3);
    ctx.lineTo(x + s, y + s / 3);
    ctx.moveTo(x, y + (2 * s) / 3);
    ctx.lineTo(x + s, y + (2 * s) / 3);
    ctx.stroke();
  }
}

/** The side's badge on a roof, with a little shadow under it so it sits proud of the field. */
function roofBadge(ctx: Ctx, team: Team, x: number, y: number, s: number) {
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  markPath(ctx, team.mark, x + 0.5, y + 0.7, s + 0.6);
  ctx.fill();
  insignia(ctx, team, x, y, s);
}

/** The lauburu roundel of the Command Yard and Battle Command: the side's dark, ringed in its stripe. */
function lauburuRoundel(ctx: Ctx, team: Team, x: number, y: number, r: number) {
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  circle(ctx, x + 0.6, y + 0.8, r + 0.9);
  ctx.fill();
  ctx.fillStyle = LB.ink;
  circle(ctx, x, y, r + 0.6);
  ctx.fill();
  ctx.fillStyle = team.stripe;
  circle(ctx, x, y, r);
  ctx.fill();
  ctx.fillStyle = team.dark;
  circle(ctx, x, y, r * 0.84);
  ctx.fill();
  ctx.fillStyle = team.stripe;
  lauburu(ctx, x, y, r * 0.74, 0.3);
}

/**
 * The lauburu laid across a roof plane: ink first for its keyline and shadow, then the stripe.
 * Reserved, like the roundel, to the HQ and Battle Command.
 */
function roofLauburu(ctx: Ctx, team: Team, x: number, y: number, r: number) {
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  lauburu(ctx, x + 0.8, y + 1, r + 0.4, 0.3);
  ctx.fillStyle = LB.ink;
  lauburu(ctx, x, y, r + 1.1, 0.3);
  ctx.fillStyle = team.stripe;
  lauburu(ctx, x, y, r, 0.3);
}

/** A band of the stripe colour across an entrance (the bow band), edged in ink. */
function band(ctx: Ctx, team: Team, x: number, y: number, w: number, h: number) {
  ctx.fillStyle = LB.ink;
  ctx.fillRect(x - 0.35, y - 0.35, w + 0.7, h + 0.7);
  ctx.fillStyle = team.stripe;
  ctx.fillRect(x, y, w, h);
}

/** A lattice mast seen from above: four legs, cross bracing, its long shadow. */
function lattice(ctx: Ctx, x: number, y: number, s: number, height = 14) {
  ctx.strokeStyle = 'rgba(0,0,0,0.32)';
  ctx.lineWidth = s * 0.5;
  ctx.beginPath();
  ctx.moveTo(x + s / 2, y + s / 2);
  ctx.lineTo(x + s / 2 + height * 0.75, y + s / 2 + height);
  ctx.stroke();
  ctx.strokeStyle = LB.graphite;
  ctx.lineWidth = 0.7;
  ctx.strokeRect(x, y, s, s);
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + s, y + s);
  ctx.moveTo(x + s, y);
  ctx.lineTo(x, y + s);
  ctx.stroke();
}

/** A fence of posts and a rail along a line. */
function fence(ctx: Ctx, pts: readonly Pt[], colour: string = LB.graphite) {
  ctx.strokeStyle = colour;
  ctx.lineWidth = 0.5;
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.stroke();
  ctx.fillStyle = LB.ink;
  ctx.beginPath();
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, ay] = pts[i];
    const [bx, by] = pts[i + 1];
    const n = Math.max(1, Math.round(Math.hypot(bx - ax, by - ay) / 4));
    for (let k = 0; k <= n; k++) ctx.rect(ax + ((bx - ax) * k) / n - 0.45, ay + ((by - ay) * k) / n - 0.45, 0.9, 0.9);
  }
  ctx.fill();
}

/** Rails, two steel lines on timber sleepers, from (x0, y0) to (x1, y1). */
function rails(ctx: Ctx, x0: number, y0: number, x1: number, y1: number, gauge = 4) {
  const len = Math.hypot(x1 - x0, y1 - y0) || 1;
  const ux = (x1 - x0) / len;
  const uy = (y1 - y0) / len;
  const px = -uy * gauge * 0.5;
  const py = ux * gauge * 0.5;
  if (lod(ctx) >= 1.25) {
    ctx.strokeStyle = 'rgba(60,44,30,0.55)';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    for (let s = 1; s < len; s += 2.2) {
      ctx.moveTo(x0 + ux * s - px * 1.4, y0 + uy * s - py * 1.4);
      ctx.lineTo(x0 + ux * s + px * 1.4, y0 + uy * s + py * 1.4);
    }
    ctx.stroke();
  }
  ctx.strokeStyle = '#b9bec1';
  ctx.lineWidth = 0.55;
  ctx.beginPath();
  ctx.moveTo(x0 - px, y0 - py);
  ctx.lineTo(x1 - px, y1 - py);
  ctx.moveTo(x0 + px, y0 + py);
  ctx.lineTo(x1 + px, y1 + py);
  ctx.stroke();
}

/** Frontón court lines across a floor: lines every cuadro (pitch), every fourth one long and bolder. */
function cuadros(ctx: Ctx, x0: number, y0: number, x1: number, y1: number, pitch: number, vertical: boolean, colour: string) {
  ctx.fillStyle = colour;
  ctx.beginPath();
  let i = 0;
  if (vertical)
    for (let x = x0; x <= x1 + 0.01; x += pitch, i++) {
      const long = i % 4 === 0;
      ctx.rect(x - (long ? 0.35 : 0.22), long ? y0 : y0 + (y1 - y0) * 0.15, long ? 0.7 : 0.44, long ? y1 - y0 : (y1 - y0) * 0.7);
    }
  else
    for (let y = y0; y <= y1 + 0.01; y += pitch, i++) {
      const long = i % 4 === 0;
      ctx.rect(long ? x0 : x0 + (x1 - x0) * 0.15, y - (long ? 0.35 : 0.22), long ? x1 - x0 : (x1 - x0) * 0.7, long ? 0.7 : 0.44);
    }
  ctx.fill();
}

// ---------------------------------------------------------------------------------------------
// The structure cache: the static part of each structure, drawn once at the screen's resolution.

const STRUCTURE_BUDGET = 16_000_000;
const structureSprites = new Map<string, HTMLCanvasElement>();
let structurePixels = 0;
/** How far a structure's drawing may reach outside its footprint (eaves, shadows) on each side. */
const SPAD = 10;
/** Set false to draw every structure from paths every frame, for comparison. */
let structureCache = true;
export function setStructureCache(on: boolean): void {
  structureCache = on;
}

function structureSprite(ctx: Ctx, key: string, w: number, h: number, draw: (g: Ctx) => void) {
  const m = ctx.getTransform();
  const res = Math.max(1, Math.min(4, Math.ceil(Math.hypot(m.a, m.b) * 2) / 2));
  const k = `${key}@${res}`;
  let c = structureSprites.get(k);
  if (c) {
    // Most recently used goes to the back, so the budget evicts what has not been seen for longest.
    structureSprites.delete(k);
    structureSprites.set(k, c);
  } else {
    const cw = Math.ceil((w + SPAD * 2) * res);
    const ch = Math.ceil((h + SPAD * 2) * res);
    while (structurePixels + cw * ch > STRUCTURE_BUDGET && structureSprites.size) {
      const [oldKey, old] = structureSprites.entries().next().value as [string, HTMLCanvasElement];
      structureSprites.delete(oldKey);
      structurePixels -= old.width * old.height;
    }
    c = document.createElement('canvas');
    c.width = cw;
    c.height = ch;
    const g = c.getContext('2d')!;
    g.scale(res, res);
    g.translate(SPAD, SPAD);
    const outer = baseAlpha;
    baseAlpha = 1;
    draw(g);
    baseAlpha = outer;
    structureSprites.set(k, c);
    structurePixels += cw * ch;
  }
  ctx.drawImage(c, -SPAD, -SPAD, c.width / res, c.height / res);
}

// ---------------------------------------------------------------------------------------------
// The Command Yard, the War Factory, the Generator, the Refinery, the Barracks.

/**
 * The Command Yard: the great baserri. A broad asymmetric gable in the side's colour over most of
 * the plot, its ridge running north to south and the lauburu roundel on its long east slope, a
 * terracotta lean-to on the east, a stone chimney, a lattice mast, and a yard of setts where a
 * slewing crane stacks crates.
 */
function drawHq(ctx: Ctx, w: number, h: number, team: Team, p: BuildingPose, L = ST | LV) {
  const on = !p.lowPower;
  if (L & ST) {
    plinth(ctx, 2, 2, w - 4, h - 4);
    yard(ctx, 4.6, 4.6, w - 9.2, h - 9.2, 'setts');
    // Crane rails and the crane's turntable in the south-east yard.
    ctx.fillStyle = 'rgba(30,26,20,0.35)';
    circle(ctx, 72, 76, 7);
    ctx.fill();
    // The slate lean-to against the house's east wall.
    leanTo(ctx, 60, 9, 27, 28, 'e', BS.slate, 'slate', 3);
    // The house.
    const rx = gable(ctx, 7, 6, 53, 62, 'y', 0.42, team, 'tile', team.stripe, 5);
    // The entrance band across the south gable, and the porch's stone threshold below it.
    band(ctx, team, 7.4, 63.2, 52.2, 1.6);
    ctx.fillStyle = BS.stone.light;
    ctx.fillRect(22, 68.6, 16, 2.4);
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.fillRect(22, 71, 16, 0.7);
    // Dormers on the lit west slope, glowing while the yard has power.
    for (const dy of [14, 33, 50]) dormer(ctx, 7.6, dy, 9, 6.4, 'w', team, team.stripe, on);
    // The lauburu, large and confident across the east plane in the stripe colour.
    roofLauburu(ctx, team, rx + 15.4, 30, 13);
    roofBadge(ctx, team, rx + 15.4, 55, 3.4);
    chimney(ctx, rx + 3, 40, 5, BS.stone, 6);
    chimney(ctx, 70, 15, 4.4, BS.stone, 5);
    // The mast in the north-east corner, its stays to the ground.
    ctx.strokeStyle = 'rgba(20,22,24,0.45)';
    ctx.lineWidth = 0.4;
    ctx.beginPath();
    ctx.moveTo(83.5, 48.5);
    ctx.lineTo(76, 42);
    ctx.moveTo(83.5, 48.5);
    ctx.lineTo(91, 42);
    ctx.moveTo(83.5, 48.5);
    ctx.lineTo(83.5, 58);
    ctx.stroke();
    lattice(ctx, 81, 46, 5, 18);
    // Crates stacked by the crane, and a pallet of timber.
    crate(ctx, 82, 64, 6, '#8d7146');
    crate(ctx, 82, 71, 6, '#7c6340');
    crate(ctx, 76, 84, 6, '#8d7146');
    ctx.fillStyle = BS.timber.light;
    ctx.fillRect(40, 78, 14, 7);
    ruled(ctx, 40, 78, 54, 85, 1.4, false, 'rgba(30,20,12,0.5)', 0.35, 1.4);
    ctx.strokeStyle = 'rgba(20,14,8,0.6)';
    ctx.lineWidth = 0.4;
    ctx.strokeRect(40, 78, 14, 7);
    // The oak by the door, as every baserri keeps one.
    tree(ctx, 16, 80, 8.5, 5);
  }
  if (L & LV) {
    puffs(ctx, 7 + 53 * 0.42 + 5.5, 42, p.t, on ? 0.5 : 0.2);
    lamp(ctx, 83.5, 48.5, on, '#ff4a3a', p.t, 4, true);
    // The crane: a lattice boom in the signal colour slewing slowly over the yard, hook on its cable.
    ctx.save();
    ctx.translate(72, 76);
    ctx.rotate(Math.sin(p.t * 0.4) * 0.7 - 2.3);
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.fillRect(2, 2.5, 26, 3.2);
    ctx.fillStyle = LB.signal;
    ctx.fillRect(0, -1.4, 26, 2.8);
    ctx.strokeStyle = 'rgba(60,40,6,0.85)';
    ctx.lineWidth = 0.4;
    ctx.beginPath();
    for (let i = 0; i < 26; i += 2.6) {
      ctx.moveTo(i, -1.4);
      ctx.lineTo(i + 2.6, 1.4);
    }
    ctx.stroke();
    ctx.strokeRect(0, -1.4, 26, 2.8);
    ctx.fillStyle = LB.graphite;
    ctx.fillRect(-7, -2.6, 5, 5.2);
    ctx.fillStyle = BS.iron.dark;
    rrect(ctx, -3.6, -3.6, 7.2, 7.2, 1.4);
    ctx.fill();
    ctx.fillStyle = team.main;
    ctx.fillRect(-2.6, -2.6, 5.2, 5.2);
    ctx.fillStyle = LB.ink;
    ctx.fillRect(23, -0.4, 1.6, 4);
    ctx.restore();
  }
}

/**
 * The War Factory: a riveted steel shed under a north-light saw-tooth roof in the side's colour,
 * the Euskalduna way; a stripe along its south eave over the bay door, rails running out across an
 * apron of setts, a gantry crane on its own rails, and a round brick stack.
 */
function drawFactory(ctx: Ctx, w: number, h: number, team: Team, p: BuildingPose, L = ST | LV) {
  const on = !p.lowPower;
  const work = !!p.working;
  if (L & ST) {
    plinth(ctx, 2, 2, w - 4, h - 4);
    yard(ctx, 4.6, 4.6, w - 9.2, h - 9.2, 'setts');
    rails(ctx, 40, 66, 40, h - 3);
    rails(ctx, 56, 66, 56, h - 3);
    // The gantry's own rails along the apron.
    ctx.fillStyle = BS.iron.main;
    ctx.fillRect(6, 70, w - 12, 1.2);
    ctx.fillRect(6, h - 7, w - 12, 1.2);
    sawtooth(ctx, 6, 6, w - 12, 56, 5, team, 5, team.stripe);
    // Riveted gable fascias.
    for (const fx of [6, w - 8]) {
      ctx.fillStyle = BS.iron.main;
      ctx.fillRect(fx, 6, 2, 56);
      if (lod(ctx) >= FINE) {
        ctx.fillStyle = BS.iron.light;
        for (let y = 8; y < 61; y += 2.4) ctx.fillRect(fx + 0.8, y, 0.4, 0.4);
      }
    }
    roofOutline(ctx, 6, 6, w - 12, 56);
    // The eaves stripe and the bay door's canopy with the badge over it.
    band(ctx, team, 6.2, 60.4, w - 12.4, 1.4);
    ctx.fillStyle = BS.iron.dark;
    ctx.fillRect(28, 62, 40, 4.6);
    ctx.fillStyle = mix(team.main, team.dark, 0.4);
    ctx.fillRect(28, 62, 40, 1.6);
    ctx.strokeStyle = LB.outline;
    ctx.lineWidth = 0.6;
    ctx.strokeRect(28, 62, 40, 4.6);
    roofBadge(ctx, team, 17, 52.5, 3.8);
    numeral(ctx, '20', 79, 52.5, 4.2, team.stripe);
    // Roof ventilators on the teeth.
    rosette(ctx, 0, 30, 30.5, 2.6, 8);
    rosette(ctx, 0, 66, 30.5, 2.6, 8);
    roundStack(ctx, 85, 82, 4.4, { main: '#9a4a2c', dark: '#5a2614', light: '#cf7a52' }, 14);
  }
  if (L & LV) {
    if (work) {
      // Light spilling from the open bay onto the apron.
      const g = ctx.createRadialGradient(48, 67, 2, 48, 70, 26);
      g.addColorStop(0, `rgba(255,190,100,${on ? 0.6 : 0.32})`);
      g.addColorStop(1, 'rgba(255,160,70,0)');
      ctx.fillStyle = g;
      ctx.fillRect(22, 66, 52, 24);
      ctx.fillStyle = `rgba(255,214,150,${on ? 0.95 : 0.5})`;
      ctx.fillRect(30, 66.6, 36, 1.4);
    } else {
      ctx.fillStyle = BS.iron.main;
      ctx.fillRect(30, 66.6, 36, 1.4);
    }
    puffs(ctx, 85, 80, p.t, work ? 0.95 : on ? 0.3 : 0.1);
    // The gantry: legs on both rails, a yellow bridge between them, its trolley running.
    const gx = work ? 14 + (0.5 + 0.5 * Math.sin(p.t * 0.9)) * (w - 30) : 14;
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.fillRect(gx + 2.2, 72, 3, h - 79);
    ctx.fillStyle = LB.signal;
    ctx.fillRect(gx, 68.5, 3, h - 74.5);
    ctx.fillStyle = LB.ink;
    ctx.fillRect(gx - 1, 68.5, 5, 2.6);
    ctx.fillRect(gx - 1, h - 8.6, 5, 2.6);
    const ty = work ? 78 + Math.sin(p.t * 1.7) * 5 : 76;
    ctx.fillStyle = LB.graphite;
    ctx.fillRect(gx - 1.5, ty - 2.2, 6, 4.4);
    ctx.fillStyle = work && on ? '#ffb43a' : LB.graphiteHi;
    ctx.fillRect(gx + 0.6, ty - 0.5, 1.8, 1);
    lamp(ctx, 25, 64.5, on, '#ffb43a', p.t, work ? 9 : 2, work);
    lamp(ctx, 71, 64.5, on, '#ffb43a', p.t + 0.5, work ? 9 : 2, work);
  }
}

/**
 * The Generator: a ferrería. A stone-lined mill race down its west side turns an undershot wheel;
 * the turbine hall beside it wears a hip roof in the side's colour with a glowing ridge lantern,
 * and the transformer yard below carries two transformers on porcelain insulators.
 */
function drawPower(ctx: Ctx, w: number, h: number, team: Team, p: BuildingPose, L = ST | LV) {
  const on = !p.lowPower;
  if (L & ST) {
    plinth(ctx, 2, 2, w - 4, h - 4);
    yard(ctx, 17, 4.6, w - 21.6, h - 9.2, 'flags');
    // The mill race: dressed copings either side of the water.
    ctx.fillStyle = BS.water;
    ctx.fillRect(6, 2, 8, h - 4);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(6, 2, 8, 1.6);
    ctx.fillRect(6, 2, 1.4, h - 4);
    for (const cx of [4, 14]) {
      ctx.fillStyle = BS.stone.light;
      ctx.fillRect(cx, 2, 2, h - 4);
      if (lod(ctx) >= 1.25) ruled(ctx, cx, 2, cx + 2, h - 2, 4.4, false, BS.joint, 0.35, 2);
    }
    // The penstock from the race into the hall.
    ctx.fillStyle = BS.iron.main;
    ctx.fillRect(14, 30, 6, 3);
    ctx.fillStyle = BS.iron.light;
    ctx.fillRect(14, 30, 6, 0.8);
    // The turbine hall.
    hip(ctx, 19, 5, 41, 33, team, 'seam', team.stripe, 5);
    // The ridge lantern: glazing along the ridge.
    ctx.fillStyle = LB.ink;
    ctx.fillRect(34.6, 19.6, 10.8, 3.8);
    ctx.fillStyle = on ? BS.glow : BS.glass.dark;
    ctx.fillRect(35.2, 20.2, 9.6, 2.6);
    roofBadge(ctx, team, 27, 30, 3.2);
    // The transformer yard: a fence, two transformers on plinths, the bus bars between them.
    fence(ctx, [[20, 42], [60, 42], [60, 60], [20, 60], [20, 42]]);
    for (const tx of [24, 42]) {
      eaveShadow(ctx, tx, 46, 13, 10, 2.5);
      facet(ctx, box(tx, 46, 13, 10), 0, 1, BS.iron);
      grille(ctx, tx + 2, 48, 9, 2.2, 6);
      for (let i = 0; i < 3; i++) {
        ctx.fillStyle = LB.ink;
        circle(ctx, tx + 2.8 + i * 3.7, 53.3, 1.45);
        ctx.fill();
        ctx.fillStyle = LB.bone;
        circle(ctx, tx + 2.8 + i * 3.7, 53.3, 1.05);
        ctx.fill();
      }
    }
    ctx.strokeStyle = BS.iron.dark;
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    ctx.moveTo(26.8, 53.3);
    ctx.lineTo(26.8, 44);
    ctx.lineTo(51.8, 44);
    ctx.lineTo(51.8, 53.3);
    ctx.moveTo(38, 44);
    ctx.lineTo(38, 38);
    ctx.stroke();
  }
  if (L & LV) {
    // The race running: ripples carried south.
    ctx.save();
    ctx.beginPath();
    ctx.rect(6, 2, 8, h - 4);
    ctx.clip();
    ctx.strokeStyle = 'rgba(190,228,240,0.5)';
    ctx.lineWidth = 0.5;
    ctx.beginPath();
    const flow = frac(p.t * (on ? 0.9 : 0.25)) * 7;
    for (let y = -7 + flow; y < h; y += 7) {
      ctx.moveTo(7.5, y);
      ctx.quadraticCurveTo(10, y + 1.8, 12.5, y);
    }
    ctx.stroke();
    ctx.restore();
    // The wheel: a timber drum, its paddles turning in the race.
    const turn = frac(p.t * (on ? 0.7 : 0.15));
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(7, 18, 8, 20);
    ctx.fillStyle = BS.timber.dark;
    ctx.fillRect(5.4, 16, 9.2, 20);
    ctx.fillStyle = BS.timber.main;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const y = 16 + frac(turn + i / 6) * 20;
      const k = Math.sin(frac(turn + i / 6) * Math.PI);
      ctx.rect(5.4, y - 0.8 * k, 9.2, 1.6 * k + 0.2);
    }
    ctx.fill();
    ctx.fillStyle = BS.timber.light;
    ctx.fillRect(5.4, 16, 9.2, 0.6);
    ctx.fillStyle = BS.iron.dark;
    ctx.fillRect(14.6, 25, 4.4, 2);
    ctx.fillStyle = 'rgba(220,240,250,0.55)';
    ctx.fillRect(6, 36, 8, 1 + frac(p.t * 3) * 0.6);
    // The arc across the insulators, now and then.
    if (on && frac(p.t * 1.7) < 0.12) {
      ctx.strokeStyle = 'rgba(200,236,255,0.95)';
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.moveTo(26.8, 53.3);
      ctx.lineTo(28.6, 51.6);
      ctx.lineTo(30.5, 53.3);
      ctx.lineTo(32.4, 51.8);
      ctx.lineTo(34.2, 53.3);
      ctx.stroke();
    }
    const glow = on ? 0.35 + 0.25 * Math.sin(p.t * 3) : 0;
    if (glow > 0) {
      ctx.fillStyle = `rgba(255,200,110,${glow})`;
      ctx.fillRect(33.6, 18.6, 12.8, 5.8);
    }
    lamp(ctx, 57, 8, on, '#ffb43a', p.t, 5, true);
  }
}

/**
 * The Refinery: an ore-roasting works after the Bilbao calcining kilns. A charging shed in the
 * side's colour, a great round stone kiln banded in iron with the ore glowing in its mouth, a brick
 * stack, a conveyor down to the dock and the dock arm that swings out to unload.
 */
function drawRefinery(ctx: Ctx, w: number, h: number, team: Team, p: BuildingPose, L = ST | LV) {
  const on = !p.lowPower;
  const work = !!p.working;
  const kx = 76;
  const ky = 25;
  if (L & ST) {
    plinth(ctx, 2, 2, w - 4, h - 4);
    yard(ctx, 4.6, 4.6, w - 9.2, h - 9.2, 'setts');
    // The conveyor's bed down to the dock.
    ctx.fillStyle = LB.ink;
    ctx.fillRect(41, 36, 14, h - 36);
    ctx.fillStyle = BS.iron.main;
    ctx.fillRect(40, 36, 1.6, h - 36);
    ctx.fillRect(54.4, 36, 1.6, h - 36);
    // The kiln: a stone drum, iron bands, a firebrick mouth.
    roundShadow(ctx, kx, ky, 15.5, 7);
    const g = ctx.createRadialGradient(kx - 6, ky - 6, 2, kx, ky, 16);
    g.addColorStop(0, BS.stone.light);
    g.addColorStop(1, BS.stone.dark);
    ctx.fillStyle = g;
    circle(ctx, kx, ky, 15.5);
    ctx.fill();
    if (lod(ctx) >= 1.25) {
      ctx.strokeStyle = BS.joint;
      ctx.lineWidth = 0.35;
      ctx.beginPath();
      for (let i = 0; i < 18; i++) {
        const a = (i / 18) * TAU + (i % 2) * 0.1;
        ctx.moveTo(kx + Math.cos(a) * 11.5, ky + Math.sin(a) * 11.5);
        ctx.lineTo(kx + Math.cos(a) * 15.5, ky + Math.sin(a) * 15.5);
      }
      ctx.stroke();
    }
    ctx.strokeStyle = BS.iron.dark;
    ctx.lineWidth = 1.1;
    circle(ctx, kx, ky, 13.4);
    ctx.stroke();
    ctx.strokeStyle = LB.outline;
    ctx.lineWidth = 0.9;
    circle(ctx, kx, ky, 15.5);
    ctx.stroke();
    ctx.fillStyle = BS.tile.dark;
    circle(ctx, kx, ky, 9.6);
    ctx.fill();
    ctx.fillStyle = '#2a1a12';
    circle(ctx, kx, ky, 6.8);
    ctx.fill();
    // The charging gallery across the mouth, and the ladder up the kiln's east side.
    ctx.fillStyle = BS.iron.main;
    ctx.fillRect(kx - 15, ky - 1.2, 9, 2.4);
    ctx.strokeStyle = BS.iron.dark;
    ctx.lineWidth = 0.5;
    ctx.beginPath();
    ctx.moveTo(kx + 15.8, ky - 7);
    ctx.lineTo(kx + 15.8, ky + 7);
    ctx.moveTo(kx + 17.6, ky - 7);
    ctx.lineTo(kx + 17.6, ky + 7);
    for (let j = ky - 6; j < ky + 7; j += 2) {
      ctx.moveTo(kx + 15.8, j);
      ctx.lineTo(kx + 17.6, j);
    }
    ctx.stroke();
    // The charging shed.
    const ry = gable(ctx, 6, 6, 50, 30, 'x', 0.5, team, 'seam', team.stripe, 5);
    for (let i = 0; i < 4; i++) skylight(ctx, 12 + i * 11, 10, 5, 3.4, on);
    roofBadge(ctx, team, 13, ry + 7.5, 3.4);
    band(ctx, team, 40, 34.6, 16, 1.4);
    roundStack(ctx, 62, 11, 3.6, { main: '#9a4a2c', dark: '#5a2614', light: '#cf7a52' }, 14);
    // The chute mouth at the dock, ruled in the signal colour.
    ctx.fillStyle = BS.iron.dark;
    ctx.fillRect(39, h - 7, 18, 5);
    cuadros(ctx, 40, h - 6.2, 56, h - 3, 2, true, LB.signal);
  }
  if (L & LV) {
    // Rollers running while it unloads, ore riding down the belt.
    const belt = work ? frac(p.t * 1.6) * 4 : 0;
    ctx.fillStyle = BS.iron.main;
    ctx.beginPath();
    for (let j = 37 + belt; j < h - 7; j += 4) ctx.rect(42, j, 12, 1.1);
    ctx.fill();
    if (work) {
      for (let k = 0; k < 3; k++) {
        const oy = 37 + frac(p.t * 0.4 + k / 3) * (h - 46);
        ctx.fillStyle = k % 2 ? ART.ore : ART.oreGlow;
        ctx.beginPath();
        ctx.moveTo(48, oy - 2);
        ctx.lineTo(50, oy);
        ctx.lineTo(48, oy + 2);
        ctx.lineTo(46, oy);
        ctx.closePath();
        ctx.fill();
      }
    }
    // The ore glowing in the kiln's mouth.
    alpha(ctx, (work ? 0.85 : on ? 0.6 : 0.35) + 0.15 * Math.sin(p.t * (work ? 6 : 2)));
    const mg = ctx.createRadialGradient(kx - 1, ky - 1, 0, kx, ky, 6.8);
    mg.addColorStop(0, ART.oreGlow);
    mg.addColorStop(0.5, '#ffae3c');
    mg.addColorStop(1, 'rgba(160,60,20,0.2)');
    ctx.fillStyle = mg;
    circle(ctx, kx, ky, 6.8);
    ctx.fill();
    alpha(ctx, 1);
    puffs(ctx, 62, 9, p.t, work ? 0.9 : on ? 0.35 : 0.15);
    puffs(ctx, kx + 2, ky - 4, p.t + 1.3, work ? 0.45 : 0.12, '205,196,180');
    lamp(ctx, 66, 40, on, work ? '#ffb43a' : '#7dff8a', p.t, 6, work);
    // The dock arm: a lattice boom in the signal colour from the shed out over the pad.
    ctx.save();
    ctx.translate(30, 44);
    const reach = work ? 0.95 + 0.06 * Math.sin(p.t * 3) : 0.28;
    ctx.rotate(reach);
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.fillRect(2, 2, 30, 4);
    ctx.fillStyle = LB.signal;
    ctx.fillRect(0, -1.8, 30, 3.6);
    ctx.strokeStyle = 'rgba(60,40,6,0.85)';
    ctx.lineWidth = 0.45;
    ctx.beginPath();
    for (let i = 0; i < 30; i += 3) {
      ctx.moveTo(i, -1.8);
      ctx.lineTo(i + 3, 1.8);
    }
    ctx.stroke();
    ctx.strokeRect(0, -1.8, 30, 3.6);
    ctx.fillStyle = BS.iron.main;
    rrect(ctx, 26, -4, 8, 8, 1.5);
    ctx.fill();
    ctx.strokeStyle = LB.outline;
    ctx.lineWidth = 0.7;
    ctx.stroke();
    if (work) {
      ctx.fillStyle = ART.oreGlow;
      alpha(ctx, 0.5 + 0.5 * Math.sin(p.t * 9));
      circle(ctx, 30, 0, 1.6);
      ctx.fill();
      alpha(ctx, 1);
    }
    ctx.fillStyle = BS.iron.dark;
    circle(ctx, 0, 0, 4);
    ctx.fill();
    ctx.fillStyle = team.main;
    circle(ctx, 0, 0, 2.2);
    ctx.fill();
    ctx.restore();
  }
}

/**
 * The Barracks: a baserri turned to the army. The house under a tiled gable in the side's colour,
 * its timber balcony (the solana) under the south eave, and before it a frontón: the court with
 * its stone front wall and the cuadros ruled across the floor.
 */
function drawBarracks(ctx: Ctx, w: number, h: number, team: Team, p: BuildingPose, L = ST | LV) {
  const on = !p.lowPower;
  const work = !!p.working;
  if (L & ST) {
    plinth(ctx, 2, 2, w - 4, h - 4);
    yard(ctx, 4.6, 4.6, w - 9.2, 31, 'flags');
    // The court.
    yard(ctx, 4.6, 35, w - 9.2, h - 39.6, 'court');
    cuadros(ctx, 13, 37.5, w - 6, h - 6.5, 4.4, true, 'rgba(240,232,212,0.8)');
    ctx.fillStyle = 'rgba(240,232,212,0.8)';
    ctx.fillRect(10, h - 7.2, w - 16, 0.6);
    // The front wall (frontis) on the west and the left wall along the north, in dressed stone.
    eaveShadow(ctx, 4.6, 35, 5, h - 39.6, 4);
    eaveShadow(ctx, 4.6, 35, w - 9.2, 2.4, 2.5);
    for (const [x, y, ww, hh] of [
      [4.6, 35, 5, h - 39.6],
      [4.6, 35, w - 9.2, 2.4],
    ]) {
      ctx.fillStyle = BS.stone.light;
      ctx.fillRect(x, y, ww, hh);
      ctx.fillStyle = 'rgba(0,0,0,0.18)';
      ctx.fillRect(x, y + hh - 0.6, ww, 0.6);
      ctx.strokeStyle = LB.outline;
      ctx.lineWidth = 0.6;
      ctx.strokeRect(x, y, ww, hh);
    }
    if (lod(ctx) >= 1.25) ruled(ctx, 4.6, 39, 9.6, h - 5, 4.4, false, BS.joint, 0.35);
    // The house, its balcony and door.
    const ry = gable(ctx, 5, 4, w - 10, 26, 'x', 0.42, team, 'tile', team.stripe, 4);
    ctx.fillStyle = BS.timber.dark;
    ctx.fillRect(14, 30, 36, 3);
    ctx.fillStyle = mix(team.main, team.dark, 0.35);
    ctx.fillRect(14, 30, 36, 1.1);
    if (lod(ctx) >= 1.25) ruled(ctx, 15, 31.1, 49.5, 33, 1.5, true, 'rgba(240,232,212,0.6)', 0.3);
    roofBadge(ctx, team, w - 15, ry + 6.4, 3.4);
    chimney(ctx, 12, 7.5, 4.2, BS.stone, 5);
    ctx.fillStyle = BS.stone.light;
    ctx.fillRect(27, 33.2, 10, 1.8);
  }
  if (L & LV) {
    if (work) {
      // The door stands open on a lit hall while it trains someone.
      const g = ctx.createRadialGradient(32, 34, 0, 32, 36, 13);
      g.addColorStop(0, `rgba(255,214,140,${on ? 0.8 : 0.4})`);
      g.addColorStop(1, 'rgba(255,200,110,0)');
      ctx.fillStyle = g;
      ctx.fillRect(19, 33, 26, 14);
    }
    lamp(ctx, 52, 39, on, '#ffd27a', p.t, work ? 8 : 1.5, false);
    // The flag on its pole at the court's corner, streaming west.
    const px = w - 8;
    const py = h - 9;
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(px + 6, py + 8);
    ctx.stroke();
    const wave = Math.sin(p.t * 5) * 1.2;
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath();
    ctx.moveTo(px + 3, py + 4);
    ctx.quadraticCurveTo(px - 2, py + 5 + wave, px - 7, py + 4);
    ctx.lineTo(px - 7, py + 9);
    ctx.quadraticCurveTo(px - 2, py + 10 + wave, px + 3, py + 9);
    ctx.fill();
    ctx.fillStyle = team.main;
    ctx.beginPath();
    ctx.moveTo(px, py - 2.5);
    ctx.quadraticCurveTo(px - 5, py - 1.5 + wave, px - 10, py - 2.5);
    ctx.lineTo(px - 10, py + 2.5);
    ctx.quadraticCurveTo(px - 5, py + 3.5 + wave, px, py + 2.5);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = team.stripe;
    ctx.fillRect(px - 10, py - 0.5 + wave * 0.5, 10, 1);
    ctx.fillStyle = LB.ink;
    circle(ctx, px, py, 1);
    ctx.fill();
  }
}

// ---------------------------------------------------------------------------------------------
// Emplacements: the Gun Turret, the Rocket Turret, the Flak Cannon (and the Fortress' great gun).

/** The stone emplacement under a one-tile gun: an octagon of dressed ashlar sloped like a bastion, and the race. */
function emplacement(ctx: Ctx, cx: number, cy: number, r: number) {
  const oct: Pt[] = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU + Math.PI / 8;
    oct.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  poly(ctx, oct.map(([x, y]) => [x + 3, y + 4] as Pt));
  ctx.fill();
  const top = facet(ctx, oct, 0, r * 0.2, BS.stone);
  if (lod(ctx) >= 1.25) {
    // Joints across the sloped faces: the ashlar courses.
    ctx.strokeStyle = BS.joint;
    ctx.lineWidth = 0.35;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU + Math.PI / 4;
      ctx.moveTo(cx + Math.cos(a) * r * 0.78, cy + Math.sin(a) * r * 0.78);
      ctx.lineTo(cx + Math.cos(a) * r * 0.97, cy + Math.sin(a) * r * 0.97);
    }
    ctx.stroke();
  }
  // Quoin blocks at the corners of the top course.
  ctx.fillStyle = BS.quoin;
  for (let i = 0; i < 8; i += 2) ctx.fillRect(top[i][0] - 1, top[i][1] - 1, 2, 2);
  ctx.fillStyle = LB.ink;
  circle(ctx, cx, cy, r * 0.62);
  ctx.fill();
  ctx.strokeStyle = BS.iron.main;
  ctx.lineWidth = 0.9;
  circle(ctx, cx, cy, r * 0.56);
  ctx.stroke();
}

const GUN_HEAD: Pt[] = [
  [-7.6, -3.6],
  [-5.6, -6],
  [2.4, -6.2],
  [6.4, -3],
  [6.4, 3],
  [2.4, 6.2],
  [-5.6, 6],
  [-7.6, 3.6],
];

function drawTurret(ctx: Ctx, w: number, h: number, team: Team, p: BuildingPose, L = ST | LV) {
  const cx = w / 2;
  const cy = h / 2;
  if (L & ST) emplacement(ctx, cx, cy, 14.5);
  if (L & LV) {
    const a = p.turret;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(a);
    const recoil = Math.max(0, 3 - p.sinceShot * 14);
    gun(ctx, a, team, 4, 15, 3.2, recoil, p.sinceShot < 0.15);
    turretShadow(ctx, a, GUN_HEAD);
    const top = facet(ctx, GUN_HEAD, a, 1.3, team, TURRET_LIFT);
    ctx.strokeStyle = team.stripe;
    alpha(ctx, 0.6);
    ctx.lineWidth = 0.45;
    poly(ctx, inset(top, 0.6));
    ctx.stroke();
    alpha(ctx, 1);
    facet(ctx, box(5.4 - recoil * 0.3, -2.6, 2.4, 5.2), a, 0.6, LB.gunmetal);
    hatch(ctx, a, -3, -2, 2, mix(team.main, team.dark, 0.35));
    sight(ctx, 1.6, -4.6, 2.2, 1.5);
    insignia(ctx, team, -2.8, 2.6, 1.7);
    ctx.restore();
    lamp(ctx, cx + 10.5, cy + 10.5, !p.lowPower, '#ff4a3a', p.t, 4, true);
  }
}

/**
 * A Sandbag Wall tile, built as a harbour mole is: big dressed coping stones laid across the wall,
 * a course of the side's colour painted down its crown, running toward each neighbouring wall of
 * the same side (pose.joins, N 1 E 2 S 4 W 8). Damage knocks copings askew, then breaches it.
 */
function drawWall(ctx: Ctx, team: Team, p: BuildingPose, L = ST | LV) {
  if (!(L & ST)) return;
  const j = p.joins ?? 0;
  const n = (j & 1) !== 0;
  const e = (j & 2) !== 0;
  const so = (j & 4) !== 0;
  const wv = (j & 8) !== 0;
  const hp = clamp01(p.hp, 1);
  const T = TILE;
  const horiz = e || wv || !(n || so);
  const vert = n || so;
  const A = 9;
  const B = 23;
  const hx0 = wv ? 0 : vert && !e ? A : 3;
  const hx1 = e ? T : vert && !wv ? B : T - 3;
  const vy0 = n ? 0 : vert && horiz ? A : 3;
  const vy1 = so ? T : vert && horiz ? B : T - 3;
  const blocks = (x0: number, y0: number, x1: number, y1: number, along: 'x' | 'y') => {
    const len = along === 'x' ? x1 - x0 : y1 - y0;
    const L0 = along === 'x' ? x0 : y0;
    // Copings of 5.3 units, phased by the tile so a run lines up across tiles.
    let s = Math.floor(L0 / 5.33) * 5.33;
    let k = Math.round(s / 5.33);
    while (s < L0 + len) {
      const a0 = Math.max(L0, s);
      const a1 = Math.min(L0 + len, s + 5.33);
      const seed = k * 13 + (along === 'x' ? 1 : 7);
      const hurt = hp < 0.6 && hash(seed) < (hp < 0.3 ? 0.5 : 0.25);
      const tone = hurt ? BS.stone.dark : hash(seed + 3) < 0.5 ? BS.stone.main : mix(BS.stone.main, BS.stone.light, 0.35);
      ctx.save();
      if (hurt) {
        const cx = along === 'x' ? (a0 + a1) / 2 : (x0 + x1) / 2;
        const cy = along === 'x' ? (y0 + y1) / 2 : (a0 + a1) / 2;
        ctx.translate(cx, cy);
        ctx.rotate((hash(seed + 5) - 0.5) * 0.35);
        ctx.translate(-cx, -cy);
      }
      ctx.fillStyle = tone;
      if (along === 'x') ctx.fillRect(a0, y0, a1 - a0, y1 - y0);
      else ctx.fillRect(x0, a0, x1 - x0, a1 - a0);
      // Lit north and west edges of each stone, a joint at its end.
      ctx.fillStyle = 'rgba(255,250,235,0.32)';
      if (along === 'x') {
        ctx.fillRect(a0, y0, a1 - a0, 0.7);
        ctx.fillRect(a0, y0, 0.6, y1 - y0);
      } else {
        ctx.fillRect(x0, a0, x1 - x0, 0.7);
        ctx.fillRect(x0, a0, 0.6, a1 - a0);
      }
      ctx.fillStyle = 'rgba(30,24,16,0.55)';
      if (along === 'x') ctx.fillRect(a1 - 0.5, y0, 0.5, y1 - y0);
      else ctx.fillRect(x0, a1 - 0.5, x1 - x0, 0.5);
      ctx.restore();
      s += 5.33;
      k++;
    }
  };
  const run = (x0: number, y0: number, x1: number, y1: number, along: 'x' | 'y') => {
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.fillRect(x0 + 2.4, y0 + 3.2, x1 - x0, y1 - y0);
    ctx.fillStyle = BS.stone.dark;
    ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
    blocks(x0, y0, x1, y1, along);
    // The kerb course along the crown, painted in alternate blocks of the side's colour and its
    // stripe, as a harbour wall's kerb is: the court-line rhythm, one block per coping.
    const len = along === 'x' ? x1 - x0 : y1 - y0;
    const L0 = along === 'x' ? x0 : y0;
    const kw = 3;
    ctx.fillStyle = LB.ink;
    if (along === 'x') ctx.fillRect(x0, y0 + 1.6, len, kw + 0.6);
    else ctx.fillRect(x0 + 1.6, y0, kw + 0.6, len);
    for (let s = Math.floor(L0 / 5.33) * 5.33, k = Math.round(s / 5.33); s < L0 + len; s += 5.33, k++) {
      const a0 = Math.max(L0, s + 0.25);
      const a1 = Math.min(L0 + len, s + 5.08);
      if (a1 <= a0) continue;
      ctx.fillStyle = k % 2 ? team.stripe : team.main;
      if (along === 'x') ctx.fillRect(a0, y0 + 1.9, a1 - a0, kw);
      else ctx.fillRect(x0 + 1.9, a0, kw, a1 - a0);
    }
    ctx.strokeStyle = LB.outline;
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    if (along === 'x') {
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y0);
      ctx.moveTo(x0, y1);
      ctx.lineTo(x1, y1);
      if (!wv || x0 > 0) {
        ctx.moveTo(x0, y0);
        ctx.lineTo(x0, y1);
      }
      if (!e || x1 < T) {
        ctx.moveTo(x1, y0);
        ctx.lineTo(x1, y1);
      }
    } else {
      ctx.moveTo(x0, y0);
      ctx.lineTo(x0, y1);
      ctx.moveTo(x1, y0);
      ctx.lineTo(x1, y1);
      if (!n || y0 > 0) {
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y0);
      }
      if (!so || y1 < T) {
        ctx.moveTo(x0, y1);
        ctx.lineTo(x1, y1);
      }
    }
    ctx.stroke();
  };
  if (vert) run(A, vy0, B, vy1, 'y');
  if (horiz) run(hx0, A, hx1, B, 'x');
  if (vert && horiz) {
    // The corner stone where the runs meet: one big dressed block.
    ctx.fillStyle = BS.quoin;
    ctx.fillRect(A + 0.5, A + 0.5, B - A - 1, B - A - 1);
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.fillRect(A + 0.5, B - 1.5, B - A - 1, 1);
    ctx.fillRect(B - 1.5, A + 0.5, 1, B - A - 1);
    insignia(ctx, team, 16, 16, 3.4);
    ctx.strokeStyle = LB.outline;
    ctx.lineWidth = 0.6;
    ctx.strokeRect(A + 0.5, A + 0.5, B - A - 1, B - A - 1);
  }
  if (hp < 0.3) {
    // A breach: scorch and spilled rubble.
    scorch(ctx, 16, 16, 8, 0.5);
    ctx.fillStyle = BS.stone.main;
    for (let k = 0; k < 9; k++) ctx.fillRect(9 + hash(k * 3 + 1) * 14, 18 + hash(k * 5 + 2) * 9, 1.6, 1.3);
  }
}

// ---------------------------------------------------------------------------------------------
// The Tech Centre, the Repair Bay, the Comms Uplink, the Helipad, the Research Lab.

/**
 * The Tech Centre: a laboratory wing under a slate gable in the side's colour with a glazed
 * gallery along its east face (the miradores of the coast), and an observatory drum of dressed
 * stone whose glass dome shows the core pulsing inside, a ring of light turning round it.
 */
function drawTechCentre(ctx: Ctx, w: number, h: number, team: Team, p: BuildingPose, L = ST | LV) {
  const on = !p.lowPower;
  const dx = 44;
  const dy = 22;
  if (L & ST) {
    plinth(ctx, 2, 2, w - 4, h - 4);
    yard(ctx, 4.6, 4.6, w - 9.2, h - 9.2, 'flags');
    // The annex: a flat roof of iron with its long skylight and the masts.
    eaveShadow(ctx, 31, 40, 27, 16, 3);
    facet(ctx, box(31, 40, 27, 16), 0, 1.2, BS.iron);
    ctx.fillStyle = LB.ink;
    ctx.fillRect(34, 44, 21, 3.6);
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.fillRect(34, 50, 21, 2);
    for (const mx of [37, 45, 53]) {
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.fillRect(mx, 38, 3.4, 1);
      ctx.fillStyle = LB.graphite;
      circle(ctx, mx, 38, 1);
      ctx.fill();
    }
    // The observatory drum.
    roundShadow(ctx, dx, dy, 15, 6);
    ctx.fillStyle = BS.stone.main;
    circle(ctx, dx, dy, 15);
    ctx.fill();
    ctx.fillStyle = BS.stone.light;
    ctx.beginPath();
    ctx.arc(dx, dy, 15, Math.PI * 0.75, Math.PI * 1.75);
    ctx.arc(dx, dy, 12.6, Math.PI * 1.75, Math.PI * 0.75, true);
    ctx.fill();
    if (lod(ctx) >= 1.25) {
      ctx.strokeStyle = BS.joint;
      ctx.lineWidth = 0.35;
      ctx.beginPath();
      for (let i = 0; i < 20; i++) {
        const a = (i / 20) * TAU;
        ctx.moveTo(dx + Math.cos(a) * 12.6, dy + Math.sin(a) * 12.6);
        ctx.lineTo(dx + Math.cos(a) * 15, dy + Math.sin(a) * 15);
      }
      ctx.stroke();
    }
    ctx.strokeStyle = LB.outline;
    ctx.lineWidth = 0.9;
    circle(ctx, dx, dy, 15);
    ctx.stroke();
    // The pipes from the wing into the drum.
    ctx.fillStyle = BS.iron.main;
    ctx.fillRect(30, 20, 4, 2.4);
    ctx.fillRect(30, 27, 3, 2.4);
    // The wing and its glazed gallery.
    eaveShadow(ctx, 26, 6, 4, 50, 2);
    ctx.fillStyle = BS.glass.main;
    ctx.fillRect(26, 6, 4, 50);
    ctx.fillStyle = 'rgba(220,240,248,0.5)';
    ctx.fillRect(26, 6, 1.4, 50);
    if (lod(ctx) >= 1.25) ruled(ctx, 26, 6, 30, 56, 3, false, 'rgba(18,30,36,0.6)', 0.35, 1);
    ctx.strokeStyle = LB.outline;
    ctx.lineWidth = 0.6;
    ctx.strokeRect(26, 6, 4, 50);
    const rx = gable(ctx, 5, 5, 21, 52, 'y', 0.5, team, 'slate', team.stripe, 4);
    roofBadge(ctx, team, rx + 5.4, 12, 3);
    for (let i = 0; i < 3; i++) skylight(ctx, 7.5, 22 + i * 9, 3.6, 5, on);
    chimney(ctx, rx + 2.5, 46, 4, BS.stone, 5);
  }
  if (L & LV) {
    // The core under the glass, pulsing; a ring of light turning round it.
    const pulse = on ? 0.6 + 0.4 * Math.sin(p.t * 2.4) : 0.15;
    const core = ctx.createRadialGradient(dx - 2, dy - 2, 0, dx, dy, 12.6);
    core.addColorStop(0, `rgba(215,255,250,${0.95 * pulse})`);
    core.addColorStop(0.4, `rgba(80,215,228,${0.7 * pulse + 0.1})`);
    core.addColorStop(1, 'rgba(18,52,64,0.95)');
    ctx.fillStyle = core;
    circle(ctx, dx, dy, 12.6);
    ctx.fill();
    if (on) {
      ctx.strokeStyle = 'rgba(170,255,250,0.85)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      for (let k = 0; k < 3; k++) {
        const a = p.t * 1.6 + (k * TAU) / 3;
        ctx.moveTo(dx + Math.cos(a) * 9, dy + Math.sin(a) * 9);
        ctx.arc(dx, dy, 9, a, a + 0.9);
      }
      ctx.stroke();
    }
    // The dome's glazing bars and the light on the glass.
    ctx.strokeStyle = 'rgba(16,30,36,0.75)';
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * TAU;
      ctx.moveTo(dx + Math.cos(a) * 2.4, dy + Math.sin(a) * 2.4);
      ctx.lineTo(dx + Math.cos(a) * 12.6, dy + Math.sin(a) * 12.6);
    }
    ctx.moveTo(dx + 6.6, dy);
    ctx.arc(dx, dy, 6.6, 0, TAU);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.3)';
    ctx.beginPath();
    ctx.ellipse(dx - 4.6, dy - 5, 4.6, 2.2, -0.75, 0, TAU);
    ctx.fill();
    ctx.fillStyle = on ? `rgba(180,160,255,${0.55 + 0.25 * Math.sin(p.t * 1.3)})` : 'rgba(60,60,80,0.8)';
    ctx.fillRect(34.4, 44.4, 20.2, 2.8);
    puffs(ctx, 36, 48, p.t, on ? 0.3 : 0.08, '190,196,200');
    lamp(ctx, 37, 35, on, '#6cf5ff', p.t, 5, true);
    lamp(ctx, 45, 35, on, '#b49aff', p.t + 0.3, 5, true);
    lamp(ctx, 53, 35, on, '#6cf5ff', p.t + 0.6, 5, true);
  }
}

/**
 * The Repair Bay: a dry dock's floor of setts round a turntable on its stone race, the edges of the
 * pad ruled in the signal colour, a control booth, and two Euskalduna arms that reach out to the
 * vehicle being mended (pose.working, pose.turret toward it) and weld.
 */
function drawRepairBay(ctx: Ctx, w: number, h: number, team: Team, p: BuildingPose, L = ST | LV) {
  const on = !p.lowPower;
  const work = !!p.working;
  const cx = w / 2;
  const cy = h / 2;
  if (L & ST) {
    plinth(ctx, 2, 2, w - 4, h - 4);
    yard(ctx, 4.6, 4.6, w - 9.2, h - 9.2, 'court');
    ctx.fillStyle = LB.ink;
    ctx.fillRect(5, 5, w - 10, 3);
    ctx.fillRect(5, h - 8, w - 10, 3);
    cuadros(ctx, 6, 5.4, w - 6, 7.6, 2.6, true, LB.signal);
    cuadros(ctx, 6, h - 7.6, w - 6, h - 5.4, 2.6, true, LB.signal);
    // Drains across the pad.
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    for (let i = 0; i < 4; i++) ctx.fillRect(12 + i * 13, 10, 0.8, h - 20);
    // The turntable's race, a ring of dressed stone, and the table in iron with the side's ring.
    ctx.fillStyle = BS.stone.light;
    circle(ctx, cx, cy, 16.5);
    ctx.fill();
    ctx.strokeStyle = LB.outline;
    ctx.lineWidth = 0.7;
    ctx.stroke();
    ctx.fillStyle = LB.ink;
    circle(ctx, cx, cy, 14.6);
    ctx.fill();
    ctx.fillStyle = BS.iron.main;
    circle(ctx, cx, cy, 13.8);
    ctx.fill();
    ctx.strokeStyle = team.main;
    ctx.lineWidth = 2;
    circle(ctx, cx, cy, 12.2);
    ctx.stroke();
    ctx.strokeStyle = team.stripe;
    ctx.lineWidth = 0.4;
    circle(ctx, cx, cy, 13.4);
    ctx.stroke();
    // The control booth in the corner.
    hip(ctx, 7, h - 25, 14, 12, team, 'seam', team.stripe, 3);
    ctx.fillStyle = on ? BS.glow : BS.glass.dark;
    ctx.fillRect(9, h - 13.4, 10, 1);
  }
  if (L & LV) {
    // The table's grip ridges, turning while it works.
    const spin = work && on ? p.t * 0.6 : 0;
    ctx.strokeStyle = 'rgba(0,0,0,0.4)';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * TAU + spin;
      ctx.moveTo(cx + Math.cos(a) * 4, cy + Math.sin(a) * 4);
      ctx.lineTo(cx + Math.cos(a) * 10.8, cy + Math.sin(a) * 10.8);
    }
    ctx.stroke();
    insignia(ctx, team, cx, cy, 3.2);
    const a = work ? p.turret : -Math.PI / 2;
    const ux = Math.cos(a);
    const uy = Math.sin(a);
    const px = -uy;
    const py = ux;
    const tips: { x: number; y: number }[] = [];
    for (const side of [-1, 1]) {
      const bx = cx + px * side * 13 + ux * 6;
      const by = cy + py * side * 13 + uy * 6;
      let tx: number;
      let ty: number;
      if (work) {
        const j = on ? Math.sin(p.t * (5 + side) + side) * 2 : 0;
        tx = cx + ux * 40 + px * side * 6 + px * j;
        ty = cy + uy * 40 + py * side * 6 + py * j;
      } else {
        tx = bx - ux * 28;
        ty = by - uy * 28;
      }
      ctx.fillStyle = BS.iron.dark;
      ctx.fillRect(bx - 4, by - 4, 8, 8);
      ctx.fillStyle = team.main;
      ctx.fillRect(bx - 4, by - 4, 8, 1.8);
      tips.push(arm(ctx, bx, by, tx, ty, 19, 18, work ? side : -side));
    }
    if (work && on) {
      for (let i = 0; i < tips.length; i++) {
        const { x, y } = tips[i];
        const f = 0.55 + 0.45 * Math.sin(p.t * 33 + i * 2) * Math.sin(p.t * 19 + i);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const g = ctx.createRadialGradient(x, y, 0, x, y, 7);
        g.addColorStop(0, `rgba(230,245,255,${0.9 * f})`);
        g.addColorStop(0.35, `rgba(130,190,255,${0.45 * f})`);
        g.addColorStop(1, 'rgba(80,140,255,0)');
        ctx.fillStyle = g;
        ctx.fillRect(x - 7, y - 7, 14, 14);
        ctx.restore();
        sparks(ctx, x, y, p.t * 2.2 + i, 5, 11 + i * 5);
      }
    }
    lamp(ctx, w - 10, 12, on, work ? '#7dff8a' : '#ffb43a', p.t, work ? 8 : 2, work);
    lamp(ctx, w - 10, h - 12, on, work ? '#7dff8a' : '#ffb43a', p.t + 0.4, work ? 8 : 2, work);
  }
}

/**
 * The Comms Uplink: an atalaya, the stone whaling lookout of the coast, with a terracotta cone and
 * a signal mast from its apex; an equipment house in the side's colour; and the dish on its pier,
 * slewing while powered.
 */
function drawUplink(ctx: Ctx, w: number, h: number, team: Team, p: BuildingPose, L = ST | LV) {
  const on = !p.lowPower;
  if (L & ST) {
    plinth(ctx, 2, 2, w - 4, h - 4);
    yard(ctx, 4.6, 4.6, w - 9.2, h - 9.2, 'flags');
    // Cable trench from the house to the dish.
    ctx.fillStyle = 'rgba(30,26,20,0.5)';
    ctx.fillRect(30, 46, 14, 2);
    ctx.fillRect(42.4, 30, 2, 16);
    // The equipment house.
    const ry = gable(ctx, 6, 37, 26, 20, 'x', 0.5, team, 'tile', team.stripe, 3.5);
    roofBadge(ctx, team, 12, ry + 4.8, 2.8);
    // The dish's pier, a round of stone.
    roundShadow(ctx, 43, 24, 4.2, 5);
    ctx.fillStyle = BS.stone.main;
    circle(ctx, 43, 24, 4.2);
    ctx.fill();
    ctx.strokeStyle = LB.outline;
    ctx.lineWidth = 0.7;
    ctx.stroke();
    // The atalaya.
    roundShadow(ctx, 17, 17, 10.5, 9);
    ctx.fillStyle = BS.stone.main;
    circle(ctx, 17, 17, 10.5);
    ctx.fill();
    cone(ctx, 17, 17, 9.6, BS.slate, 16, null);
    ctx.fillStyle = LB.ink;
    circle(ctx, 17, 17, 1.4);
    ctx.fill();
  }
  if (L & LV) {
    // The mast from the apex: a whip with its beacon.
    lamp(ctx, 17, 17, on, '#ff4a3a', p.t, 3, true);
    // Status lights on the house's gable.
    for (let i = 0; i < 5; i++) {
      const lit = on && hash(i * 7 + Math.floor(p.t * 3 + i)) > 0.4;
      ctx.fillStyle = lit ? (i % 2 ? '#ffb43a' : '#7dff8a') : '#3c423f';
      ctx.fillRect(15 + i * 3, 56.4, 1.6, 1.4);
    }
    // The dish: a lit bowl with ribs and a feed horn on three struts, slewing while powered.
    ctx.save();
    ctx.translate(43, 24);
    const a = p.lowPower ? 0.4 : p.t * 0.8;
    ctx.rotate(a);
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath();
    ctx.ellipse(3.5, 5, 15, 7, 0, 0, TAU);
    ctx.fill();
    const g = ctx.createLinearGradient(0, -7, 0, 7);
    g.addColorStop(0, LB.bone);
    g.addColorStop(1, LB.boneShade);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(0, 0, 15, 7, 0, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = LB.outline;
    ctx.lineWidth = 0.8;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(0,0,0,0.16)';
    ctx.lineWidth = 0.5;
    ctx.beginPath();
    for (let k = 0; k < 8; k++) {
      const b = (k / 8) * TAU;
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(b) * 14.5, Math.sin(b) * 6.7);
    }
    ctx.moveTo(9, 0);
    ctx.ellipse(0, 0, 9, 4.2, 0, 0, TAU);
    ctx.stroke();
    ctx.fillStyle = team.main;
    ctx.beginPath();
    ctx.ellipse(0, 0, 15, 7, 0, Math.PI * 0.92, Math.PI * 1.08);
    ctx.lineTo(0, 0);
    ctx.fill();
    ctx.strokeStyle = LB.ink;
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.moveTo(-11, -2);
    ctx.lineTo(0, -9);
    ctx.moveTo(11, -2);
    ctx.lineTo(0, -9);
    ctx.moveTo(0, 5.6);
    ctx.lineTo(0, -9);
    ctx.stroke();
    ctx.fillStyle = LB.ink;
    circle(ctx, 0, -9, 1.6);
    ctx.fill();
    ctx.restore();
    lamp(ctx, 56, 56, on, '#7dff8a', p.t, 2, true);
  }
}

/**
 * The Helipad: a frontón apron. The tall front wall (frontis) and the left wall in pale ashlar
 * with the side's tin strip along the frontis, the court ruled in its cuadros, the landing ring in
 * the side's colour with the H in the stripe, and a stone control hut under slate with the
 * windsock and the fuel bottle.
 */
function drawHelipad(ctx: Ctx, w: number, h: number, team: Team, p: BuildingPose, L = ST | LV) {
  const on = !p.lowPower;
  const cx = 32;
  const cy = 32;
  const pr = 16.5;
  if (L & ST) {
    plinth(ctx, 2, 2, w - 4, h - 4);
    yard(ctx, 4.6, 4.6, w - 9.2, h - 9.2, 'setts');
    // The court.
    ctx.fillStyle = BS.court.main;
    ctx.fillRect(10, 10, w - 14.6, h - 14.6);
    cuadros(ctx, 11, h - 8.6, w - 6, h - 5.4, 4, true, 'rgba(240,232,212,0.75)');
    // The frontis along the north and the left wall along the west: pale ashlar, sun on top.
    ctx.fillStyle = 'rgba(0,0,0,0.32)';
    ctx.fillRect(10, 10, 44, 3);
    ctx.fillRect(10, 10, 3, 44);
    for (const [x, y, ww, hh] of [
      [5, 5, 50, 5],
      [5, 10, 5, 45],
    ]) {
      ctx.fillStyle = BS.stone.light;
      ctx.fillRect(x, y, ww, hh);
      if (lod(ctx) >= 1.25) {
        ctx.strokeStyle = BS.joint;
        ctx.lineWidth = 0.35;
        ctx.beginPath();
        const along = ww > hh;
        for (let i = 3.6; i < (along ? ww : hh); i += 3.6) {
          if (along) {
            ctx.moveTo(x + i, y);
            ctx.lineTo(x + i, y + hh);
          } else {
            ctx.moveTo(x, y + i);
            ctx.lineTo(x + ww, y + i);
          }
        }
        ctx.stroke();
      }
    }
    ctx.fillStyle = BS.quoin;
    ctx.fillRect(5, 5, 5, 5);
    ctx.fillRect(52, 5, 3, 5);
    ctx.fillRect(5, 52, 5, 3);
    ctx.strokeStyle = LB.outline;
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.moveTo(55, 5);
    ctx.lineTo(5, 5);
    ctx.lineTo(5, 55);
    ctx.lineTo(10, 55);
    ctx.lineTo(10, 10);
    ctx.lineTo(55, 10);
    ctx.closePath();
    ctx.stroke();
    // The tin strip in the side's colour along the foot of the frontis.
    ctx.fillStyle = LB.ink;
    ctx.fillRect(10, 8.2, 45, 2.2);
    ctx.fillStyle = team.main;
    ctx.fillRect(10, 8.6, 45, 1.5);
    // The landing ring and the H.
    ctx.fillStyle = mix(BS.court.main, BS.court.dark, 0.35);
    circle(ctx, cx, cy, pr + 2);
    ctx.fill();
    ctx.strokeStyle = LB.ink;
    ctx.lineWidth = 4.2;
    circle(ctx, cx, cy, pr - 1);
    ctx.stroke();
    ctx.strokeStyle = team.main;
    ctx.lineWidth = 3.2;
    ctx.stroke();
    ctx.strokeStyle = team.stripe;
    ctx.lineWidth = 0.6;
    circle(ctx, cx, cy, pr - 3.6);
    ctx.stroke();
    for (const [x, y, ww, hh] of [
      [cx - 6.6, cy - 7.5, 3.2, 15],
      [cx + 3.4, cy - 7.5, 3.2, 15],
      [cx - 3.4, cy - 1.5, 6.8, 3],
    ]) {
      ctx.fillStyle = LB.ink;
      ctx.fillRect(x - 0.45, y - 0.45, ww + 0.9, hh + 0.9);
    }
    ctx.fillStyle = team.stripe;
    ctx.fillRect(cx - 6.6, cy - 7.5, 3.2, 15);
    ctx.fillRect(cx + 3.4, cy - 7.5, 3.2, 15);
    ctx.fillRect(cx - 3.4, cy - 1.5, 6.8, 3);
    // The control hut in the south-east corner: stone walls under a slate hip.
    eaveShadow(ctx, 46, 46, 13, 13, 3.5);
    ctx.fillStyle = BS.stone.main;
    ctx.fillRect(46, 46, 13, 13);
    hip(ctx, 46.6, 46.6, 11.8, 11.8, BS.slate, 'slate', null, 0);
    ctx.fillStyle = BS.quoin;
    ctx.fillRect(46, 46, 1.8, 1.8);
    ctx.fillStyle = LB.butano;
    circle(ctx, 43, 57, 1.7);
    ctx.fill();
    ctx.strokeStyle = LB.outline;
    ctx.lineWidth = 0.4;
    ctx.stroke();
    ctx.fillStyle = LB.ink;
    circle(ctx, 58, 13, 1);
    ctx.fill();
  }
  if (L & LV) {
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * TAU;
      const lit = on && Math.floor(frac(p.t * 0.9) * 8) === k;
      ctx.fillStyle = lit ? '#ffe27a' : on ? 'rgba(255,226,122,0.45)' : 'rgba(80,70,40,0.6)';
      circle(ctx, cx + Math.cos(a) * (pr + 1), cy + Math.sin(a) * (pr + 1), lit ? 1.7 : 1);
      ctx.fill();
    }
    // The hut's window, lit while there is power.
    ctx.fillStyle = on ? 'rgba(255,214,140,0.85)' : 'rgba(40,44,46,0.9)';
    ctx.fillRect(49, 58.2, 4, 1);
    const sway = Math.sin(p.t * 1.3) * 0.35;
    ctx.save();
    ctx.translate(58, 13);
    ctx.rotate(Math.PI * 0.62 + sway);
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.fillRect(1, 1.5, 8, 2.4);
    ctx.fillStyle = LB.butano;
    ctx.beginPath();
    ctx.moveTo(0, -1.6);
    ctx.lineTo(8, -0.8);
    ctx.lineTo(8, 0.8);
    ctx.lineTo(0, 1.6);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = LB.bone;
    ctx.fillRect(2.8, -1.3, 1.5, 2.6);
    ctx.fillRect(5.8, -1, 1.2, 2);
    ctx.restore();
    lamp(ctx, 52.5, 52.5, on, '#7dff8a', p.t, 2);
  }
}

/**
 * The Research Lab: an observatory dome in the side's colour, its slit open and glowing while
 * research runs, over a long laboratory under terracotta; a dish on a post and a mast.
 */
function drawResearchLab(ctx: Ctx, w: number, h: number, team: Team, p: BuildingPose, L = ST | LV) {
  const on = !p.lowPower;
  const work = !!p.working && on;
  const dx = w / 2 + 6;
  const dy = 22;
  if (L & ST) {
    plinth(ctx, 2, 2, w - 4, h - 4);
    yard(ctx, 4.6, 4.6, w - 9.2, h - 9.2, 'flags');
    const ry = gable(ctx, 5, h - 27, w - 10, 20, 'x', 0.5, BS.slate, 'slate', null, 4);
    for (let i = 0; i < 5; i++) skylight(ctx, 9 + i * 10, ry + 3, 4, 3, on);
    band(ctx, team, 5.4, h - 8.2, w - 10.8, 1.3);
    // The dome on its drum.
    roundShadow(ctx, dx, dy, 16, 7);
    ctx.fillStyle = BS.stone.main;
    circle(ctx, dx, dy, 16);
    ctx.fill();
    ctx.strokeStyle = LB.outline;
    ctx.lineWidth = 0.8;
    ctx.stroke();
    // The post of the dish, and the mast.
    ctx.fillStyle = LB.graphite;
    circle(ctx, 13, 15, 1.6);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.3)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(w - 8, 9);
    ctx.lineTo(w - 3, 16);
    ctx.stroke();
  }
  if (L & LV) {
    // The dome turns while it works; its slit glows.
    ctx.save();
    ctx.translate(dx, dy);
    ctx.rotate(-0.6 + (work ? Math.sin(p.t * 0.4) * 0.5 : 0));
    dome(ctx, 0, 0, 14.4, team, 10);
    ctx.fillStyle = LB.ink;
    ctx.fillRect(-2.6, -14, 5.2, 14.5);
    ctx.fillStyle = work ? `rgba(140,230,255,${0.6 + 0.3 * Math.sin(p.t * 5)})` : '#1f2a30';
    ctx.fillRect(-1.8, -13.2, 3.6, 13.2);
    ctx.fillStyle = team.stripe;
    ctx.fillRect(-3.4, -0.5, 6.8, 1);
    ctx.restore();
    insignia(ctx, team, dx + 7, dy + 7, 2.6);
    ctx.save();
    ctx.translate(13, 15);
    ctx.rotate(work ? p.t * 0.8 : -0.5);
    ctx.fillStyle = LB.bone;
    ctx.beginPath();
    ctx.ellipse(0, 0, 6, 2.6, 0, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = LB.outline;
    ctx.lineWidth = 0.6;
    ctx.stroke();
    ctx.restore();
    lamp(ctx, w - 8, 9, on, work ? '#7dff8a' : '#ffb43a', p.t, work ? 8 : 2, work);
  }
}

// ---------------------------------------------------------------------------------------------
// The Rocket Turret and the Flak Cannon.

const POD_HEAD: Pt[] = [
  [-8, -6.2],
  [6.4, -6.2],
  [7.4, -5],
  [7.4, 5],
  [6.4, 6.2],
  [-8, 6.2],
  [-9, 5],
  [-9, -5],
];

function drawRocketTurret(ctx: Ctx, w: number, h: number, team: Team, p: BuildingPose, L = ST | LV) {
  const cx = w / 2;
  const cy = h / 2;
  if (L & ST) emplacement(ctx, cx, cy, 14.5);
  if (!(L & LV)) return;
  const a = p.turret;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(a);
  const kick = Math.max(0, 1.8 - p.sinceShot * 9);
  ctx.translate(-kick, 0);
  turretShadow(ctx, a, POD_HEAD);
  facet(ctx, POD_HEAD, a, 1.2, team, TURRET_LIFT);
  // Four tubes in two pairs, their mouths dark, the rockets' bone noses showing.
  const empty = p.sinceShot < 2;
  for (const [ty, k] of [
    [-3.2, 0],
    [3.2, 1],
  ] as const) {
    ctx.fillStyle = LB.ink;
    ctx.fillRect(5.4, ty - 2.5, 3, 5);
    if (empty && k === 1) continue;
    for (const oy of [-1.2, 1.2]) {
      ctx.fillStyle = LB.bone;
      ctx.fillRect(6.2, ty + oy - 0.9, 2.2, 1.8);
      ctx.fillStyle = team.main;
      ctx.beginPath();
      ctx.moveTo(8.4, ty + oy - 0.9);
      ctx.lineTo(10, ty + oy);
      ctx.lineTo(8.4, ty + oy + 0.9);
      ctx.closePath();
      ctx.fill();
    }
  }
  ctx.fillStyle = team.stripe;
  ctx.fillRect(-8.6, -0.35, 13.6, 0.7);
  sight(ctx, -4, -8.6, 4, 2.2);
  insignia(ctx, team, -4.4, 3, 1.7);
  if (p.sinceShot < 0.15) {
    ctx.fillStyle = 'rgba(230,220,200,0.55)';
    circle(ctx, -11, 3.2, 3.6);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,190,100,0.85)';
    circle(ctx, -9.6, 3.2, 1.8);
    ctx.fill();
  }
  ctx.restore();
  lamp(ctx, cx + 10.5, cy + 10.5, !p.lowPower, '#ffb43a', p.t, 4, true);
}

const FLAK_HEAD: Pt[] = [
  [-7, -4],
  [-4.6, -6.4],
  [3, -6.4],
  [4.6, -4.6],
  [4.6, 4.6],
  [3, 6.4],
  [-4.6, 6.4],
  [-7, 4],
];

function drawFlakCannon(ctx: Ctx, w: number, h: number, team: Team, p: BuildingPose, L = ST | LV) {
  const cx = w / 2;
  const cy = h / 2;
  if (L & ST) emplacement(ctx, cx, cy, 14.5);
  if (!(L & LV)) return;
  const a = p.turret;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(a);
  const firing = p.sinceShot < 0.2;
  const kick = firing ? Math.max(0, 1.5 - p.sinceShot * 12) : 0;
  for (const by of [-3.6, -1.2, 1.2, 3.6]) {
    const k = by === -1.2 || by === 3.6 ? kick : 0;
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.fillRect(3 - k + 0.8, by - 0.6 + 1.2, 14, 1.2);
    ctx.fillStyle = LB.graphite;
    ctx.fillRect(3 - k, by - 0.6, 14, 1.2);
    ctx.fillStyle = LB.graphiteHi;
    ctx.fillRect(3 - k, by - 0.6, 14, 0.35);
    ctx.fillStyle = team.main;
    ctx.fillRect(13.2 - k, by - 0.6, 1.2, 1.2);
    ctx.fillStyle = LB.ink;
    ctx.fillRect(16 - k, by - 0.9, 1.6, 1.8);
  }
  if (firing && p.sinceShot < 0.08) {
    ctx.fillStyle = 'rgba(255,225,140,0.95)';
    ctx.beginPath();
    ctx.moveTo(17.5, -4.5);
    ctx.lineTo(22, 0);
    ctx.lineTo(17.5, 4.5);
    ctx.closePath();
    ctx.fill();
  }
  turretShadow(ctx, a, FLAK_HEAD);
  facet(ctx, FLAK_HEAD, a, 1.1, team, TURRET_LIFT);
  ctx.fillStyle = team.stripe;
  ctx.fillRect(-6.4, -0.3, 10.4, 0.6);
  insignia(ctx, team, -2.2, 2.8, 1.6);
  ctx.restore();
  // The radar dish turns on its own, slower while power is short.
  const spin = p.t * (p.lowPower ? 0.6 : 2.2);
  ctx.save();
  ctx.translate(cx - 8.5, cy - 8.5);
  ctx.rotate(spin);
  ctx.fillStyle = LB.bone;
  ctx.beginPath();
  ctx.ellipse(0, 0, 4.2, 1.6, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = LB.outline;
  ctx.lineWidth = 0.5;
  ctx.stroke();
  ctx.restore();
  lamp(ctx, cx + 10.5, cy + 10.5, !p.lowPower, '#5ad0ff', p.t, 4, true);
}

// ---------------------------------------------------------------------------------------------
// Strike Command and the Naval Yard.

/**
 * The Strike Command: a ferrería's forge yard round a missile silo. The silo is set in a collar of
 * ashlar voussoirs, its heavy doors sliding apart as the missile finishes charging (pose.open) and
 * standing open while it is ready; at a launch the pit blazes (pose.launch) and the doors close
 * behind it. The forge hall under the side's colour carries its square stone chimney, the charge
 * gauge (pose.ready) sits in a stone blockhouse, and the mill race that drove the hammers runs
 * along the yard's foot.
 */
function drawStrikeCommand(ctx: Ctx, w: number, h: number, team: Team, p: BuildingPose, L = ST | LV) {
  const on = !p.lowPower;
  const ready = clamp01(p.ready, 0);
  const open = clamp01(p.open, 0);
  const launch = p.launch;
  const sx = 36;
  const sy = 49;
  const R = 21;
  const C = R + 7;
  if (L & ST) {
    plinth(ctx, 2, 2, w - 4, h - 4);
    yard(ctx, 4.6, 4.6, w - 9.2, h - 9.2, 'flags');
    // The mill race along the foot, between its copings.
    ctx.fillStyle = BS.stone.light;
    ctx.fillRect(4.6, 83.4, w - 9.2, 1.6);
    ctx.fillStyle = BS.water;
    ctx.fillRect(4.6, 85, w - 9.2, 5);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(4.6, 85, w - 9.2, 1);
    // The charcoal store along the north, under slate, and its heap.
    leanTo(ctx, 6, 5, 24, 11, 's', BS.slate, 'slate', 2.5);
    ctx.fillStyle = '#2a2622';
    circle(ctx, 40, 11, 4.4);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    circle(ctx, 39, 9.8, 2);
    ctx.fill();
    scorch(ctx, sx + 2, sy + 2, 34, 0.25);
    // Fuel and power lines from the forge hall to the collar.
    ctx.fillStyle = BS.iron.main;
    ctx.fillRect(sx + C - 2, 30.6, 68 - sx - C + 2, 2.6);
    ctx.fillRect(sx + C - 4, 66.6, 70 - sx - C + 4, 2.6);
    // The collar: voussoirs of dressed stone round the pit, alternately pale and dark, keyed.
    roundShadow(ctx, sx, sy, C, 3);
    const n = 22;
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * TAU;
      const a1 = ((i + 1) / n) * TAU;
      const lit = Math.cos((a0 + a1) / 2 + Math.PI * 0.75);
      ctx.fillStyle = mix(i % 2 ? BS.stone.main : BS.quoin, lit > 0 ? BS.stone.light : BS.stone.dark, Math.abs(lit) * 0.35);
      ctx.beginPath();
      ctx.arc(sx, sy, C, a0, a1);
      ctx.arc(sx, sy, R + 2.4, a1, a0, true);
      ctx.closePath();
      ctx.fill();
    }
    ctx.strokeStyle = BS.joint;
    ctx.lineWidth = 0.5;
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU;
      ctx.moveTo(sx + Math.cos(a) * (R + 2.4), sy + Math.sin(a) * (R + 2.4));
      ctx.lineTo(sx + Math.cos(a) * C, sy + Math.sin(a) * C);
    }
    ctx.stroke();
    ctx.strokeStyle = LB.outline;
    ctx.lineWidth = 0.9;
    circle(ctx, sx, sy, C);
    ctx.stroke();
    // The ring in the side's colour, inside the voussoirs, and the dark rim of the pit.
    ctx.strokeStyle = LB.ink;
    ctx.lineWidth = 2.6;
    circle(ctx, sx, sy, R + 1.3);
    ctx.stroke();
    ctx.strokeStyle = team.main;
    ctx.lineWidth = 1.6;
    ctx.stroke();
    // The forge hall: a tiled gable in the side's colour, its stone chimney, the door's band.
    const rx = gable(ctx, 66, 5, 26, 50, 'y', 0.42, team, 'tile', team.stripe, 5);
    roofBadge(ctx, team, rx + 8, 42, 3.4);
    band(ctx, team, 66.4, 52.4, 25.2, 1.4);
    // The gauge blockhouse: dressed stone, its dark well.
    eaveShadow(ctx, 68, 59, 22, 22, 4);
    facet(ctx, box(68, 59, 22, 22), 0, 2.2, BS.stone);
    ctx.fillStyle = BS.quoin;
    for (const [qx, qy] of [
      [68, 59],
      [87.6, 59],
      [68, 78.6],
      [87.6, 78.6],
    ])
      ctx.fillRect(qx, qy, 2.4, 2.4);
    ctx.fillStyle = LB.ink;
    ctx.fillRect(73, 62, 12, 16.4);
    chimney(ctx, 69, 9, 6, BS.stone, 8);
    // An anvil and the hammer's block by the hall door.
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.fillRect(59.6, 60.6, 6, 3);
    ctx.fillStyle = BS.iron.main;
    ctx.fillRect(58.6, 59.4, 6, 2.6);
    ctx.fillStyle = BS.timber.main;
    ctx.fillRect(59.6, 62, 4, 2.6);
  }
  if (L & LV) {
    // The race's ripples.
    ctx.strokeStyle = 'rgba(200,232,246,0.5)';
    ctx.lineWidth = 0.5;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const x = 6 + frac(p.t * 0.25 + i / 6) * (w - 14);
      ctx.moveTo(x, 87.6);
      ctx.lineTo(x + 4, 87.6);
    }
    ctx.stroke();
    // The forge: its chimney mouth glowing and smoking while there is power.
    const glow = on ? 0.6 + 0.4 * Math.sin(p.t * 7) * Math.sin(p.t * 2.3) : 0;
    ctx.fillStyle = on ? `rgba(255,${Math.round(110 + 70 * glow)},40,${0.6 + 0.35 * glow})` : '#2a2420';
    ctx.fillRect(70.4, 10.4, 3.2, 3.2);
    puffs(ctx, 72, 9, p.t, on ? 0.55 : 0.15);
    // The pit: dark, the missile's nose cone and fins seen from above, the gantries.
    ctx.save();
    circle(ctx, sx, sy, R);
    ctx.clip();
    const pit = ctx.createRadialGradient(sx, sy, 2, sx, sy, R);
    pit.addColorStop(0, '#2b2f30');
    pit.addColorStop(1, '#0d0f10');
    ctx.fillStyle = pit;
    ctx.fillRect(sx - R, sy - R, R * 2, R * 2);
    ctx.strokeStyle = '#3d4244';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(sx - R, sy - 6);
    ctx.lineTo(sx - 10, sy - 6);
    ctx.moveTo(sx + R, sy + 6);
    ctx.lineTo(sx + 10, sy + 6);
    ctx.stroke();
    const fresh = launch !== undefined && launch < 2.5;
    if (!fresh) {
      ctx.fillStyle = '#26292a';
      for (let k = 0; k < 4; k++) {
        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(Math.PI / 4 + (k * Math.PI) / 2);
        ctx.fillRect(4, -1.2, 9, 2.4);
        ctx.restore();
      }
      ctx.fillStyle = team.main;
      circle(ctx, sx, sy, 8);
      ctx.fill();
      ctx.strokeStyle = team.stripe;
      ctx.lineWidth = 0.6;
      ctx.stroke();
      const cone2 = ctx.createRadialGradient(sx - 2, sy - 2, 0, sx, sy, 6.5);
      cone2.addColorStop(0, '#ffffff');
      cone2.addColorStop(0.6, LB.bone);
      cone2.addColorStop(1, LB.boneShade);
      ctx.fillStyle = cone2;
      circle(ctx, sx, sy, 6.2);
      ctx.fill();
      ctx.fillStyle = LB.ink;
      circle(ctx, sx, sy, 1.6);
      ctx.fill();
    }
    if (launch !== undefined && launch < 4) {
      const k = 1 - launch / 4;
      ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, R);
      g.addColorStop(0, `rgba(255,245,210,${k})`);
      g.addColorStop(0.4, `rgba(255,150,50,${0.8 * k})`);
      g.addColorStop(1, `rgba(140,40,10,${0.4 * k})`);
      ctx.fillStyle = g;
      ctx.fillRect(sx - R, sy - R, R * 2, R * 2);
      ctx.globalCompositeOperation = 'source-over';
    }
    // The doors: two heavy leaves of riveted iron sliding apart under the collar.
    const slide = open * (R + 2);
    for (const side of [-1, 1]) {
      const x0 = side < 0 ? sx - R - slide : sx + slide;
      const g = ctx.createLinearGradient(x0, sy - R, x0 + R * 0.4, sy + R);
      g.addColorStop(0, BS.iron.light);
      g.addColorStop(1, BS.iron.dark);
      ctx.fillStyle = g;
      ctx.fillRect(x0, sy - R, R, R * 2);
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      for (let k = 1; k < 4; k++) ctx.fillRect(x0 + 2, sy - R + k * 10.5, R - 4, 1.2);
      ctx.fillStyle = 'rgba(255,255,255,0.18)';
      for (let k = 1; k < 4; k++) ctx.fillRect(x0 + 2, sy - R + k * 10.5 - 0.6, R - 4, 0.6);
      const edge = side < 0 ? x0 + R - 3.4 : x0;
      ctx.fillStyle = LB.ink;
      ctx.fillRect(edge, sy - R, 3.4, R * 2);
      ctx.fillStyle = LB.signal;
      for (let k = 0; k < 11; k += 2) ctx.fillRect(edge, sy - R + k * 4, 3.4, 4);
      ctx.fillStyle = team.main;
      ctx.fillRect(side < 0 ? x0 + 5 : x0 + R - 10, sy - 4, 5, 8);
      ctx.strokeStyle = LB.outline;
      ctx.lineWidth = 0.7;
      ctx.strokeRect(x0 + 0.4, sy - R + 0.4, R - 0.8, R * 2 - 0.8);
    }
    ctx.restore();
    // Lamps set in the voussoirs, chasing while the missile stands ready.
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * TAU + Math.PI / 8;
      const lit = on && ready >= 1 && Math.floor(frac(p.t * 1.2) * 8) === k;
      ctx.fillStyle = lit ? '#ff5a3a' : on && ready >= 1 ? 'rgba(255,90,58,0.5)' : 'rgba(90,50,40,0.75)';
      circle(ctx, sx + Math.cos(a) * (R + 4.8), sy + Math.sin(a) * (R + 4.8), lit ? 1.9 : 1.2);
      ctx.fill();
    }
    if (launch !== undefined && launch < 6) puffs(ctx, sx, sy - 6, p.t, 1 - launch / 6, '200,196,190');
    lamp(ctx, 88, 9, on, '#ff4a3a', p.t, ready >= 1 ? 12 : 3, true);
    const cells = 8;
    for (let i = 0; i < cells; i++) {
      const lit = on && ready >= (i + 1) / cells - 1e-6;
      const full = ready >= 1;
      ctx.fillStyle = !lit ? '#353b39' : full ? `rgba(255,${90 + 60 * Math.sin(p.t * 6)},70,1)` : i < 3 ? '#e8c440' : '#7dff8a';
      ctx.fillRect(74.5, 75.6 - i * 1.95, 9, 1.4);
    }
  }
}

/**
 * The Naval Yard: Euskalduna. A slipway of dressed stone running down to the water at the plot's
 * foot, a hull in grey plating on the keel blocks, a gantry crane in the side's colour straddling
 * the slip on its rails, the yard office, bollards along the quay.
 */
function drawShipyard(ctx: Ctx, w: number, h: number, team: Team, p: BuildingPose, L = ST | LV) {
  const on = !p.lowPower;
  if (L & ST) {
    plinth(ctx, 2, 2, w - 4, h - 4);
    yard(ctx, 4.6, 4.6, w - 9.2, h - 9.2, 'setts');
    // The basin at the foot, behind its quay edge.
    ctx.fillStyle = BS.water;
    ctx.fillRect(14, h - 16, w - 28, 11.4);
    ctx.fillStyle = 'rgba(160,210,230,0.35)';
    if (lod(ctx) >= 1.25) ruled(ctx, 16, h - 14, w - 16, h - 6, 3, false, 'rgba(160,210,230,0.3)', 0.4, 1);
    ctx.fillStyle = BS.stone.light;
    ctx.fillRect(14, h - 17, w - 28, 1.6);
    // The slip: a stone trough falling to the water, keel blocks down its middle.
    ctx.fillStyle = mix(BS.stone.main, BS.stone.dark, 0.45);
    ctx.fillRect(24, 12, 48, h - 28);
    const sg = ctx.createLinearGradient(0, 12, 0, h - 16);
    sg.addColorStop(0, 'rgba(255,255,255,0.08)');
    sg.addColorStop(1, 'rgba(0,0,0,0.3)');
    ctx.fillStyle = sg;
    ctx.fillRect(24, 12, 48, h - 28);
    if (lod(ctx) >= 1.25) ruled(ctx, 24, 12, 72, h - 16, 4.4, false, BS.joint, 0.35, 2);
    ctx.fillStyle = BS.timber.main;
    for (let y = 18; y < h - 22; y += 6) ctx.fillRect(45, y, 6, 2);
    rails(ctx, 18, 8, 18, h - 18, 3);
    rails(ctx, 78, 8, 78, h - 18, 3);
    // The hull on the slip, bow up the slope.
    ctx.save();
    ctx.translate(48, 44);
    ctx.rotate(-Math.PI / 2);
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.save();
    ctx.translate(-3, 3);
    hullPath(ctx, 52, 18);
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = litGrad(ctx, -Math.PI / 2, 14, '#b4bcbb', '#5f6766');
    hullPath(ctx, 52, 18);
    ctx.fill();
    ctx.strokeStyle = LB.outline;
    ctx.lineWidth = 0.8;
    ctx.stroke();
    if (lod(ctx) >= 1.25) {
      ctx.strokeStyle = 'rgba(0,0,0,0.25)';
      ctx.lineWidth = 0.35;
      ctx.beginPath();
      for (let x = -20; x < 22; x += 5) {
        ctx.moveTo(x, -7.5);
        ctx.lineTo(x, 7.5);
      }
      ctx.stroke();
    }
    ctx.fillStyle = team.main;
    ctx.fillRect(-20, -1, 30, 2);
    ctx.fillStyle = team.stripe;
    ctx.fillRect(-20, -1.6, 30, 0.6);
    ctx.restore();
    // The yard office, top left, and its badge.
    gable(ctx, 4.6, 4.6, 14, 18, 'y', 0.5, team, 'tile', team.stripe, 3);
    roofBadge(ctx, team, 11.6, 17, 2.6);
    // Bollards on the quay.
    for (let i = 0; i < 5; i++) {
      ctx.fillStyle = LB.ink;
      circle(ctx, 18 + i * 15, h - 19.4, 1.3);
      ctx.fill();
      ctx.fillStyle = BS.iron.light;
      circle(ctx, 17.7 + i * 15, h - 19.7, 0.5);
      ctx.fill();
    }
  }
  if (L & LV) {
    // The gantry straddling the slip: legs on both rails, a bridge in the side's colour.
    const gy = on ? 20 + (Math.sin(p.t * 0.25) * 0.5 + 0.5) * 40 : 30;
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.fillRect(18, gy + 4, 64, 5);
    ctx.fillStyle = team.main;
    ctx.fillRect(15, gy, 66, 5);
    ctx.fillStyle = mix(team.main, team.light, 0.5);
    ctx.fillRect(15, gy, 66, 1.2);
    ctx.fillStyle = team.stripe;
    ctx.fillRect(15, gy + 2.2, 66, 0.6);
    ctx.strokeStyle = LB.outline;
    ctx.lineWidth = 0.6;
    ctx.strokeRect(15, gy, 66, 5);
    for (const lx of [15, 77]) {
      ctx.fillStyle = BS.iron.dark;
      ctx.fillRect(lx, gy - 1.5, 4, 8);
    }
    const slide = on ? (Math.sin(p.t * 0.6) * 0.5 + 0.5) * 44 : 22;
    ctx.fillStyle = LB.signal;
    ctx.fillRect(24 + slide, gy - 1, 6, 7);
    ctx.fillStyle = LB.ink;
    ctx.fillRect(26.4 + slide, gy + 6, 1.2, 4);
    lamp(ctx, w - 7, h - 24, on, '#7dff8a', p.t, 2);
  }
}

/**
 * Naval Command (round 12): the Dry Dock. A drained stone basin with stepped altars down its sides, a
 * hull on the keel blocks in grey plating with the side's band, a caisson gate at the water's end, and
 * a travelling crane in the side's colour on rails along the dock's length.
 */
function drawDryDock(ctx: Ctx, w: number, h: number, team: Team, p: BuildingPose, L = ST | LV) {
  const on = !p.lowPower;
  if (L & ST) {
    plinth(ctx, 2, 2, w - 4, h - 4);
    yard(ctx, 4.6, 4.6, w - 9.2, h - 9.2, 'setts');
    // The basin: stepped altars falling to a dark floor.
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = mix(BS.stone.main, BS.stone.dark, 0.25 + i * 0.2);
      ctx.fillRect(20 + i * 3, 10 + i * 2, w - 40 - i * 6, h - 22 - i * 2);
    }
    ctx.fillStyle = mix(BS.stone.dark, LB.ink, 0.4);
    ctx.fillRect(29, 16, w - 58, h - 30);
    if (lod(ctx) >= 1.25) ruled(ctx, 20, 10, w - 20, h - 12, 3, true, BS.joint, 0.3, 1);
    // Keel blocks and the hull on them.
    ctx.fillStyle = BS.timber.main;
    for (let y = 22; y < h - 22; y += 7) ctx.fillRect(w / 2 - 3, y, 6, 2);
    ctx.save();
    ctx.translate(w / 2, h / 2 - 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.save();
    ctx.translate(-3, 3);
    hullPath(ctx, 54, 20);
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = litGrad(ctx, -Math.PI / 2, 14, '#aeb6b5', '#59615f');
    hullPath(ctx, 54, 20);
    ctx.fill();
    ctx.strokeStyle = LB.outline;
    ctx.lineWidth = 0.8;
    ctx.stroke();
    ctx.fillStyle = team.main;
    ctx.fillRect(-22, -1.2, 36, 2.4);
    ctx.fillStyle = team.stripe;
    ctx.fillRect(-22, -1.8, 36, 0.6);
    ctx.restore();
    // The caisson gate across the foot, in the side's colour, and the sea beyond it.
    ctx.fillStyle = BS.water;
    ctx.fillRect(22, h - 10, w - 44, 6);
    ctx.fillStyle = team.main;
    ctx.fillRect(20, h - 13, w - 40, 3.4);
    ctx.fillStyle = team.stripe;
    ctx.fillRect(20, h - 12, w - 40, 0.7);
    rails(ctx, 12, 8, 12, h - 16, 3);
    rails(ctx, w - 12, 8, w - 12, h - 16, 3);
    // The pump house, top right, and its badge.
    gable(ctx, w - 22, 4.6, 16, 14, 'x', 0.5, team, 'tile', team.stripe, 3);
    roofBadge(ctx, team, w - 14, 11.6, 2.4);
  }
  if (L & LV) {
    // The travelling crane, running along the dock on its rails.
    const gy = on ? 18 + (Math.sin(p.t * 0.2) * 0.5 + 0.5) * 44 : 34;
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.fillRect(12, gy + 4, w - 22, 5);
    ctx.fillStyle = team.main;
    ctx.fillRect(9, gy, w - 18, 5);
    ctx.fillStyle = mix(team.main, team.light, 0.5);
    ctx.fillRect(9, gy, w - 18, 1.2);
    ctx.strokeStyle = LB.outline;
    ctx.lineWidth = 0.6;
    ctx.strokeRect(9, gy, w - 18, 5);
    const slide = on ? (Math.sin(p.t * 0.5) * 0.5 + 0.5) * (w - 40) : (w - 40) / 2;
    ctx.fillStyle = LB.signal;
    ctx.fillRect(16 + slide, gy - 1, 6, 7);
    if (p.working) lamp(ctx, 8, h - 20, on, '#7dff8a', p.t, 2);
    lamp(ctx, w - 8, h - 20, on, '#7dff8a', p.t, 2);
  }
}

/** Naval Command (round 12): the Coastal Gun. A concrete casemate on the shore and a long naval gun that turns. */
function drawCoastalGun(ctx: Ctx, w: number, h: number, team: Team, p: BuildingPose, L = ST | LV) {
  const cx = w / 2;
  const cy = h / 2;
  if (L & ST) {
    plinth(ctx, 3, 3, w - 6, h - 6);
    emplacement(ctx, cx, cy, 22);
    ctx.fillStyle = team.stripe;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      ctx.fillRect(cx + Math.cos(a) * 24 - 0.8, cy + Math.sin(a) * 24 - 0.8, 1.6, 1.6);
    }
  }
  if (L & LV) {
    const a = p.turret;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(a);
    const recoil = Math.max(0, 4 - p.sinceShot * 14);
    gun(ctx, a, team, 6, 26, 4.2, recoil, p.sinceShot < 0.15);
    turretShadow(ctx, a, GUN_HEAD);
    ctx.save();
    ctx.scale(1.5, 1.5);
    const top = facet(ctx, GUN_HEAD, a, 1.3, team, TURRET_LIFT);
    ctx.strokeStyle = team.stripe;
    alpha(ctx, 0.6);
    ctx.lineWidth = 0.45;
    poly(ctx, inset(top, 0.6));
    ctx.stroke();
    alpha(ctx, 1);
    insignia(ctx, team, -2.8, 0, 1.7);
    ctx.restore();
    ctx.restore();
    lamp(ctx, w - 8, h - 8, !p.lowPower, '#ff4a3a', p.t, 4, true);
  }
}

// ---------------------------------------------------------------------------------------------
// Tier three and the high tiers: the Prototype Works, Battle Command, the Reactor Complex, the
// Fortress.

/**
 * The Prototype Works: a great riveted hangar under a barrel vault in the side's colour (the
 * Euskalduna engine shops), its door ruled in the signal colour, a reactor cupola on its back and a
 * gantry crane running along the north edge.
 */
function drawProtoWorks(ctx: Ctx, w: number, h: number, team: Team, p: BuildingPose, L = ST | LV) {
  const on = !p.lowPower;
  const rx = w - 24;
  const ry = 34;
  if (L & ST) {
    plinth(ctx, 2, 2, w - 4, h - 4);
    yard(ctx, 4.6, 4.6, w - 9.2, h - 9.2, 'setts');
    ctx.fillStyle = BS.iron.dark;
    ctx.fillRect(6, 7, w - 12, 1.6);
    rails(ctx, 48, 70, 48, h - 3, 6);
    vault(ctx, 7, 13, w - 14, 56, 'x', team, 'sheet', 6, team.stripe);
    // Arched ribs across the vault.
    ctx.strokeStyle = mix(team.main, team.dark, 0.55);
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    for (let x = 17; x < w - 10; x += 12) {
      ctx.moveTo(x, 13.5);
      ctx.lineTo(x, 68.5);
    }
    ctx.stroke();
    // The great door and its canopy.
    ctx.fillStyle = LB.ink;
    ctx.fillRect(w / 2 - 16, 68, 32, 4.4);
    cuadros(ctx, w / 2 - 15, 68.6, w / 2 + 15, 71.8, 2, true, LB.signal);
    band(ctx, team, 7.4, 66, w - 14.8, 1.3);
    roofBadge(ctx, team, 18, 28, 4);
    numeral(ctx, '50', 18, 52, 4.2, team.stripe);
    // The cupola's collar.
    roundShadow(ctx, rx, ry, 11, 4);
    ctx.fillStyle = BS.iron.main;
    circle(ctx, rx, ry, 11);
    ctx.fill();
    ctx.strokeStyle = LB.outline;
    ctx.lineWidth = 0.8;
    ctx.stroke();
    ctx.fillStyle = LB.ink;
    circle(ctx, rx, ry, 8.6);
    ctx.fill();
  }
  if (L & LV) {
    ctx.strokeStyle = on ? `rgba(127,216,255,${0.6 + 0.3 * Math.sin(p.t * 3)})` : '#3a4246';
    ctx.lineWidth = 3;
    circle(ctx, rx, ry, 6.4);
    ctx.stroke();
    if (on) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      alpha(ctx, 0.3 + 0.15 * Math.sin(p.t * 3));
      ctx.fillStyle = '#7fd8ff';
      circle(ctx, rx, ry, 10);
      ctx.fill();
      ctx.restore();
      alpha(ctx, 1);
    }
    const tx = 12 + (0.5 + 0.5 * Math.sin(p.t * 0.6)) * (w - 30);
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.fillRect(tx + 2, 7, 8, 7);
    ctx.fillStyle = LB.signal;
    ctx.fillRect(tx, 4.6, 8, 6.4);
    ctx.fillStyle = LB.ink;
    ctx.fillRect(tx + 3.4, 11, 1.2, 4);
    lamp(ctx, 12, h - 12, on, '#7fd8ff', p.t, 3, true);
    lamp(ctx, w - 12, h - 12, on, '#ffb43a', p.t, 2);
  }
}

/**
 * Battle Command: after the Assembly House of Gernika. A hall under a broad hip roof in the side's
 * colour with the lauburu on it, a glazed lantern over the plotting table (the front line glowing
 * on the map inside), two masts and a turning dish, and the oak before its door.
 */
function drawBattleCommand(ctx: Ctx, w: number, h: number, team: Team, p: BuildingPose, L = ST | LV) {
  const on = !p.lowPower;
  const tx = w / 2 - 15;
  const ty = 26;
  if (L & ST) {
    plinth(ctx, 2, 2, w - 4, h - 4);
    yard(ctx, 4.6, 4.6, w - 9.2, h - 9.2, 'flags');
    // The forecourt's stone steps.
    ctx.fillStyle = BS.stone.light;
    ctx.fillRect(28, 66, 40, 2.4);
    ctx.fillRect(31, 68.4, 34, 2.4);
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.fillRect(28, 68.2, 40, 0.5);
    ctx.fillRect(31, 70.6, 34, 0.5);
    hip(ctx, 8, 10, w - 16, 56, team, 'tile', team.stripe, 6);
    // The lantern: a glazed box on the ridge, the table's dark glass inside it.
    eaveShadow(ctx, tx - 2, ty - 2, 34, 22, 2.5);
    ctx.fillStyle = BS.iron.dark;
    ctx.fillRect(tx - 2, ty - 2, 34, 22);
    ctx.fillStyle = '#122029';
    ctx.fillRect(tx, ty, 30, 18);
    ctx.strokeStyle = LB.outline;
    ctx.lineWidth = 0.8;
    ctx.strokeRect(tx - 2, ty - 2, 34, 22);
    roofLauburu(ctx, team, w / 2, 53, 9.5);
    band(ctx, team, 8.4, 64.4, w - 16.8, 1.3);
    roofBadge(ctx, team, 18, 22, 3.6);
    // Mast feet, the dish's pier, and the oak.
    for (const mx of [12, w - 12]) {
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.fillRect(mx, h - 14, 8, 1.2);
      ctx.fillStyle = LB.graphite;
      circle(ctx, mx, h - 14, 1.3);
      ctx.fill();
    }
    tree(ctx, w - 18, h - 18, 9, 21);
  }
  if (L & LV) {
    if (on) {
      ctx.strokeStyle = `rgba(127,216,255,${0.55 + 0.25 * Math.sin(p.t * 2)})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(tx + 3, ty + 12);
      ctx.bezierCurveTo(tx + 10, ty + 4, tx + 18, ty + 15, tx + 27, ty + 6);
      ctx.stroke();
      ctx.fillStyle = '#ff6a5a';
      for (const [mx, my] of [
        [8, 5],
        [19, 12],
        [24, 4],
      ])
        ctx.fillRect(tx + mx, ty + my, 2, 2);
    }
    // Glazing bars over the table.
    ctx.strokeStyle = 'rgba(14,20,24,0.8)';
    ctx.lineWidth = 0.5;
    ctx.beginPath();
    for (let x = tx + 6; x < tx + 30; x += 6) {
      ctx.moveTo(x, ty);
      ctx.lineTo(x, ty + 18);
    }
    ctx.moveTo(tx, ty + 9);
    ctx.lineTo(tx + 30, ty + 9);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(tx, ty, 30, 4);
    for (const mx of [12, w - 12]) lamp(ctx, mx, h - 14, on, '#ff4a3a', p.t, 2, true);
    ctx.save();
    ctx.translate(w - 22, 18);
    ctx.rotate(on ? p.t * 0.8 : 0);
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.ellipse(2, 3, 8, 3, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = LB.bone;
    ctx.beginPath();
    ctx.ellipse(0, 0, 8, 3, 0, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = LB.outline;
    ctx.lineWidth = 0.6;
    ctx.stroke();
    ctx.restore();
    lamp(ctx, 22, h - 12, on, '#7fd8ff', p.t, 3);
  }
}

/**
 * The Reactor Complex: a blast furnace and its cooling pond, after Altos Hornos de Bizkaia. The
 * furnace is a drum of dressed stone hooped in iron under a conical cap in the side's colour, its
 * tuyeres glowing round the cap while powered; three hot-blast stoves with caps ringed in the
 * side's colour feed it along the bustle main; a stone cooling tower stands in the pond venting
 * steam, and a skip runs up the incline from the ore bunkers.
 */
function drawReactor(ctx: Ctx, w: number, h: number, team: Team, p: BuildingPose, L = ST | LV) {
  const on = !p.lowPower;
  const fx = 70;
  const fy = 43;
  const tx = 27;
  const ty = 72;
  const stoves = [14, 30, 46];
  const ramp: [Pt, Pt] = [
    [84, 79],
    [80, 62],
  ];
  if (L & ST) {
    plinth(ctx, 2, 2, w - 4, h - 4);
    yard(ctx, 4.6, 4.6, w - 9.2, h - 9.2, 'setts');
    // The pond and its coping.
    ctx.fillStyle = BS.stone.light;
    rrect(ctx, 5, 52, 46, 39, 6);
    ctx.fill();
    ctx.strokeStyle = LB.outline;
    ctx.lineWidth = 0.7;
    ctx.stroke();
    const wg = ctx.createLinearGradient(7, 54, 49, 89);
    wg.addColorStop(0, BS.water);
    wg.addColorStop(1, mix(BS.water, '#0f2430', 0.45));
    ctx.fillStyle = wg;
    rrect(ctx, 7.4, 54.4, 41.2, 34.2, 4.5);
    ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.fillRect(8, 54.4, 40, 1.4);
    // The cooling tower, standing in the pond.
    ctx.fillStyle = 'rgba(8,24,32,0.45)';
    circle(ctx, tx + 5, ty + 5, 13);
    ctx.fill();
    const g = ctx.createRadialGradient(tx - 5, ty - 5, 1, tx, ty, 13);
    g.addColorStop(0, BS.stone.light);
    g.addColorStop(1, BS.stone.dark);
    ctx.fillStyle = g;
    circle(ctx, tx, ty, 13);
    ctx.fill();
    if (lod(ctx) >= 1.25) {
      ctx.strokeStyle = BS.joint;
      ctx.lineWidth = 0.35;
      for (const rr of [10.6, 12]) {
        circle(ctx, tx, ty, rr);
        ctx.stroke();
      }
    }
    ctx.strokeStyle = LB.outline;
    ctx.lineWidth = 0.9;
    circle(ctx, tx, ty, 13);
    ctx.stroke();
    ctx.fillStyle = LB.ink;
    circle(ctx, tx, ty, 8.6);
    ctx.fill();
    // The bustle main from the stoves to the furnace.
    ctx.strokeStyle = 'rgba(0,0,0,0.3)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(14, 29);
    ctx.lineTo(fx + 1, 29);
    ctx.stroke();
    ctx.strokeStyle = BS.iron.main;
    ctx.beginPath();
    ctx.moveTo(14, 27);
    ctx.lineTo(fx - 1, 27);
    for (const sx of stoves) {
      ctx.moveTo(sx, 20);
      ctx.lineTo(sx, 27);
    }
    ctx.stroke();
    // The stoves: stone cylinders under iron domes, ringed in the side's colour.
    for (const sx of stoves) {
      roundShadow(ctx, sx, 15, 7.4, 7);
      const sg = ctx.createRadialGradient(sx - 3, 12, 0.5, sx, 15, 7.4);
      sg.addColorStop(0, BS.stone.light);
      sg.addColorStop(1, BS.stone.dark);
      ctx.fillStyle = sg;
      circle(ctx, sx, 15, 7.4);
      ctx.fill();
      ctx.strokeStyle = LB.outline;
      ctx.lineWidth = 0.7;
      ctx.stroke();
      ctx.strokeStyle = LB.ink;
      ctx.lineWidth = 2.2;
      circle(ctx, sx, 15, 5.8);
      ctx.stroke();
      ctx.strokeStyle = team.main;
      ctx.lineWidth = 1.4;
      ctx.stroke();
      dome(ctx, sx, 15, 4.6, BS.iron, 6);
    }
    // The ore bunkers, the incline's rails.
    eaveShadow(ctx, 74, 80, 18, 10, 2);
    ctx.fillStyle = BS.iron.dark;
    ctx.fillRect(74, 80, 18, 10);
    ctx.fillStyle = '#6b4a36';
    ctx.fillRect(75.5, 81.5, 7, 7);
    ctx.fillStyle = '#4a4440';
    ctx.fillRect(84, 81.5, 6.5, 7);
    ctx.strokeStyle = BS.iron.main;
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    for (const o of [-2, 2]) {
      ctx.moveTo(ramp[0][0] + o, ramp[0][1]);
      ctx.lineTo(ramp[1][0] + o, ramp[1][1]);
    }
    ctx.stroke();
    // The furnace: an ashlar drum hooped in iron.
    roundShadow(ctx, fx, fy, 21, 10);
    const fg = ctx.createRadialGradient(fx - 8, fy - 8, 2, fx, fy, 21);
    fg.addColorStop(0, BS.stone.light);
    fg.addColorStop(0.7, BS.stone.main);
    fg.addColorStop(1, BS.stone.dark);
    ctx.fillStyle = fg;
    circle(ctx, fx, fy, 21);
    ctx.fill();
    if (lod(ctx) >= 1.25) {
      ctx.strokeStyle = BS.joint;
      ctx.lineWidth = 0.4;
      ctx.beginPath();
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * TAU + (i % 2) * 0.06;
        ctx.moveTo(fx + Math.cos(a) * 17, fy + Math.sin(a) * 17);
        ctx.lineTo(fx + Math.cos(a) * 21, fy + Math.sin(a) * 21);
      }
      ctx.stroke();
    }
    ctx.strokeStyle = BS.iron.dark;
    ctx.lineWidth = 1.1;
    circle(ctx, fx, fy, 19.4);
    ctx.stroke();
    ctx.strokeStyle = LB.outline;
    ctx.lineWidth = 0.9;
    circle(ctx, fx, fy, 21);
    ctx.stroke();
    // Its cap in the side's colour, framed in the stripe.
    ctx.fillStyle = LB.ink;
    circle(ctx, fx, fy, 16.4);
    ctx.fill();
    cone(ctx, fx, fy, 15.4, team, 12, LB.ink, false);
    ctx.strokeStyle = team.stripe;
    ctx.lineWidth = 0.8;
    circle(ctx, fx, fy, 14.6);
    ctx.stroke();
    roofBadge(ctx, team, fx - 6, fy - 5, 3);
  }
  if (L & LV) {
    // Steam from the tower.
    for (let i = 0; i < 4; i++) {
      const k = frac(p.t * 0.32 + i / 4);
      ctx.fillStyle = `rgba(235,238,240,${(on ? 0.5 : 0.16) * (1 - k)})`;
      circle(ctx, tx + k * 7, ty - k * 14, 5 + k * 7);
      ctx.fill();
    }
    // The tuyeres round the cap.
    ctx.fillStyle = on ? `rgba(125,255,154,${0.65 + 0.3 * Math.sin(p.t * 3)})` : '#3a4246';
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU;
      const px = fx + Math.cos(a) * 17.8;
      const py = fy + Math.sin(a) * 17.8;
      ctx.moveTo(px + 1.3, py);
      ctx.arc(px, py, 1.3, 0, TAU);
    }
    ctx.fill();
    if (on) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      alpha(ctx, 0.16 + 0.08 * Math.sin(p.t * 3));
      ctx.fillStyle = '#7dff9a';
      circle(ctx, fx, fy, 20);
      ctx.fill();
      ctx.restore();
      alpha(ctx, 1);
    }
    // The skip, running up the incline and back.
    const k = on ? 0.5 - 0.5 * Math.cos(p.t * 0.9) : 0;
    const kx = ramp[0][0] + (ramp[1][0] - ramp[0][0]) * k;
    const ky = ramp[0][1] + (ramp[1][1] - ramp[0][1]) * k;
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.fillRect(kx - 2, ky - 1.4, 5.6, 4.4);
    ctx.fillStyle = LB.signal;
    ctx.fillRect(kx - 2.8, ky - 2.2, 5.6, 4.4);
    ctx.fillStyle = '#5a4030';
    ctx.fillRect(kx - 1.8, ky - 1.2, 3.6, 2.4);
    lamp(ctx, w - 8, 8, on, '#7dff9a', p.t, 3);
    lamp(ctx, 56, h - 9, on, '#ffb43a', p.t, 2, true);
  }
}

/**
 * The Fortress: a bastion of the Hondarribia walls. Its talus falls on every face in courses of
 * dressed ashlar, each face lit by the way it slopes, quoins up every arris, the cordon (the
 * rounded string course) round its top, a parapet with embrasures, and a garita (sentry box) on
 * each corner under a cap in the side's colour. The great gun turns on its race in the middle.
 */
function drawFortress(ctx: Ctx, w: number, h: number, team: Team, p: BuildingPose, L = ST | LV) {
  const cx = w / 2;
  const cy = h / 2;
  if (L & ST) {
    const ring = (d: number): Pt[] => {
      const a = 1.5 + d;
      const b = w - 1.5 - d;
      const c = 11 - d * 0.42;
      return [
        [a + c, a],
        [b - c, a],
        [b, a + c],
        [b, b - c],
        [b - c, b],
        [a + c, b],
        [a, b - c],
        [a, a + c],
      ];
    };
    const outer = ring(0);
    const top = ring(6);
    const terrace = ring(9.5);
    ctx.fillStyle = 'rgba(0,0,0,0.32)';
    poly(ctx, outer.map(([x, y]) => [x + 3.5, y + 4.5] as Pt));
    ctx.fill();
    const fine = lod(ctx) >= 1.25;
    for (let i = 0; i < 8; i++) {
      const A = outer[i];
      const B = outer[(i + 1) % 8];
      const C = top[(i + 1) % 8];
      const D = top[i];
      const ex = B[0] - A[0];
      const ey = B[1] - A[1];
      const len = Math.hypot(ex, ey);
      const ux = ex / len;
      const uy = ey / len;
      // Outward normal: the edge turned a quarter clockwise in screen space.
      const nx = uy;
      const ny = -ux;
      ctx.fillStyle = roofTone(BS.stone, nx, ny);
      poly(ctx, [A, B, C, D]);
      ctx.fill();
      if (fine) {
        ctx.save();
        poly(ctx, [A, B, C, D]);
        ctx.clip();
        ctx.strokeStyle = BS.joint;
        ctx.lineWidth = 0.35;
        ctx.beginPath();
        for (let k = 0; k < 4; k++) {
          const d0 = k * 1.5;
          ctx.moveTo(A[0] - nx * d0 - ux * 4, A[1] - ny * d0 - uy * 4);
          ctx.lineTo(B[0] - nx * d0 + ux * 4, B[1] - ny * d0 + uy * 4);
          for (let s = (k % 2) * 1.8; s < len + 4; s += 3.6) {
            const px = A[0] + ux * s - nx * d0;
            const py = A[1] + uy * s - ny * d0;
            ctx.moveTo(px, py);
            ctx.lineTo(px - nx * 1.5, py - ny * 1.5);
          }
        }
        ctx.stroke();
        ctx.restore();
      }
    }
    // Quoins up every arris.
    ctx.lineCap = 'butt';
    for (let i = 0; i < 8; i++) {
      const [ax, ay] = outer[i];
      const [bx, by] = top[i];
      ctx.strokeStyle = BS.quoin;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.stroke();
      if (fine) {
        ctx.strokeStyle = BS.joint;
        ctx.lineWidth = 1.7;
        ctx.setLineDash([0.5, 1.5]);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }
    ctx.strokeStyle = LB.outline;
    ctx.lineWidth = 0.9;
    poly(ctx, outer);
    ctx.stroke();
    // The terrace, its parapet with embrasures, and the cordon below it.
    ctx.fillStyle = BS.stone.light;
    poly(ctx, top);
    ctx.fill();
    ctx.fillStyle = BS.flags.main;
    poly(ctx, terrace);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(terrace[7][0], terrace[7][1]);
    ctx.lineTo(terrace[0][0], terrace[0][1]);
    ctx.lineTo(terrace[1][0], terrace[1][1]);
    ctx.moveTo(terrace[6][0], terrace[6][1]);
    ctx.lineTo(terrace[7][0], terrace[7][1]);
    ctx.stroke();
    ctx.fillStyle = LB.ink;
    for (const [ex, ey, ew, eh] of [
      [cx - 2, 7.5, 4, 3.5],
      [cx - 2, h - 11, 4, 3.5],
      [7.5, cy - 2, 3.5, 4],
      [w - 11, cy - 2, 3.5, 4],
    ])
      ctx.fillRect(ex, ey, ew, eh);
    ctx.strokeStyle = BS.quoin;
    ctx.lineWidth = 1.3;
    poly(ctx, top);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(30,24,16,0.55)';
    ctx.lineWidth = 0.5;
    poly(ctx, ring(6.9));
    ctx.stroke();
    // The race and the gun's ring.
    ctx.fillStyle = LB.ink;
    circle(ctx, cx, cy, 13.4);
    ctx.fill();
    ctx.strokeStyle = BS.iron.main;
    ctx.lineWidth = 1;
    circle(ctx, cx, cy, 12.4);
    ctx.stroke();
    // The garitas on the four corners, capped in the side's colour.
    for (const i of [0, 2, 4, 6]) {
      const [ax, ay] = top[i];
      const [bx, by] = top[(i + 7) % 8];
      const gx = (ax + bx) / 2;
      const gy = (ay + by) / 2;
      roundShadow(ctx, gx, gy, 4.4, 4);
      ctx.fillStyle = BS.stone.main;
      circle(ctx, gx, gy, 4.4);
      ctx.fill();
      ctx.strokeStyle = LB.outline;
      ctx.lineWidth = 0.6;
      ctx.stroke();
      cone(ctx, gx, gy, 3.6, team, 8, LB.ink, false);
    }
  }
  if (!(L & LV)) return;
  const a = p.turret;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(a);
  const recoil = Math.max(0, 4 - p.sinceShot * 14);
  gun(ctx, a, team, 8, 24, 5.4, recoil, p.sinceShot < 0.15);
  const head = BASTION_TURRET;
  turretShadow(ctx, a, head, 2);
  const top = facet(ctx, head, a, 1.6, team, TURRET_LIFT);
  ctx.strokeStyle = team.stripe;
  alpha(ctx, 0.6);
  ctx.lineWidth = 0.5;
  poly(ctx, inset(top, 0.8));
  ctx.stroke();
  alpha(ctx, 1);
  facet(ctx, box(8.6 - recoil * 0.3, -4, 3.4, 8), a, 0.8, LB.gunmetal);
  hatch(ctx, a, -5, -3.6, 2.8, mix(team.main, team.dark, 0.35));
  sight(ctx, 2.4, -7.6, 3.4, 2);
  insignia(ctx, team, -5.6, 3.8, 2.6);
  ctx.restore();
  lamp(ctx, cx, h - 4.5, !p.lowPower, '#ff4a3a', p.t, 4, true);
}

// ---------------------------------------------------------------------------------------------
// The Field Yard and the Command Academy.

/** A flat container roof, ribbed: the Field Yard's modules. */
function container(ctx: Ctx, x: number, y: number, w: number, h: number, k: Tone, trim: string | null) {
  eaveShadow(ctx, x, y, w, h, 3);
  const g = ctx.createLinearGradient(x, y, x + w * 0.4, y + h);
  g.addColorStop(0, mix(k.main, k.light, 0.35));
  g.addColorStop(1, mix(k.main, k.dark, 0.25));
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);
  if (lod(ctx) >= 1.25) ruled(ctx, x, y, x + w, y + h, 1.6, true, mix(k.main, k.dark, 0.5), 0.45, 1);
  ctx.fillStyle = LB.ink;
  for (const [cx, cy] of [
    [x, y],
    [x + w - 1.8, y],
    [x, y + h - 1.8],
    [x + w - 1.8, y + h - 1.8],
  ])
    ctx.fillRect(cx, cy, 1.8, 1.8);
  if (trim) liveryTrim(ctx, x, y, w, h, trim);
  ctx.strokeStyle = LB.outline;
  ctx.lineWidth = 0.8;
  ctx.strokeRect(x, y, w, h);
}


/**
 * The Field Yard: an open builder's yard. Flat ribbed modules (one in the side's colour, one in
 * iron) set down on outrigger feet, timber and dressed stone stacked on the earth, the court-ruled
 * loading edges, and the crane that slews while it builds.
 */
function drawFieldYard(ctx: Ctx, w: number, h: number, team: Team, p: BuildingPose, L = ST | LV) {
  const on = !p.lowPower;
  const work = !!p.working;
  const bx = w - 16;
  const by = h - 16;
  if (L & ST) {
    plinth(ctx, 2, 2, w - 4, h - 4);
    yard(ctx, 4.6, 4.6, w - 9.2, h - 9.2, 'earth');
    ctx.fillStyle = LB.ink;
    ctx.fillRect(5, 5, w - 10, 2.4);
    ctx.fillRect(5, h - 7.4, w - 10, 2.4);
    cuadros(ctx, 6, 5.3, w - 6, 7.1, 2.6, true, LB.signal);
    cuadros(ctx, 6, h - 7.1, w - 6, h - 5.3, 2.6, true, LB.signal);
    // Outrigger feet.
    ctx.fillStyle = LB.ink;
    for (const [fx, fy] of [
      [7, 10],
      [41, 10],
      [7, 29],
      [41, 29],
    ])
      ctx.fillRect(fx - 2, fy - 2, 4, 4);
    container(ctx, 9, 11, 30, 17, team, team.stripe);
    roofBadge(ctx, team, 17, 19.5, 3);
    container(ctx, 43, 11, 14, 22, BS.iron, null);
    // Stacked timber, dressed stone, a mortar box.
    ctx.fillStyle = BS.timber.light;
    ctx.fillRect(8, 34, 16, 3);
    ctx.fillRect(9, 37.4, 14, 3);
    ctx.fillRect(8, 40.8, 16, 3);
    ctx.fillStyle = 'rgba(30,20,12,0.45)';
    ctx.fillRect(8, 37, 16, 0.5);
    ctx.fillRect(8, 43.8, 16, 0.7);
    for (let i = 0; i < 3; i++) crate(ctx, 8 + i * 6, h - 19, 5, i % 2 ? BS.stone.main : BS.stone.light);
    ctx.fillStyle = '#bdb6a6';
    ctx.fillRect(28, 37, 9, 6);
    ctx.strokeStyle = LB.outline;
    ctx.lineWidth = 0.5;
    ctx.strokeRect(28, 37, 9, 6);
    ctx.fillStyle = BS.iron.dark;
    circle(ctx, bx, by, 3.4);
    ctx.fill();
  }
  if (L & LV) {
    const a = work && on ? -Math.PI / 2 + Math.sin(p.t * 0.7) * 0.9 : -2.4;
    ctx.strokeStyle = 'rgba(0,0,0,0.3)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(bx + 2, by + 3);
    ctx.lineTo(bx + 2 + Math.cos(a) * 22, by + 3 + Math.sin(a) * 22);
    ctx.stroke();
    ctx.strokeStyle = LB.signal;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(bx, by);
    ctx.lineTo(bx + Math.cos(a) * 22, by + Math.sin(a) * 22);
    ctx.stroke();
    ctx.fillStyle = team.main;
    circle(ctx, bx, by, 2.2);
    ctx.fill();
    ctx.fillStyle = LB.ink;
    circle(ctx, bx + Math.cos(a) * 22, by + Math.sin(a) * 22, 1.2);
    ctx.fill();
    lamp(ctx, w - 9, 11, on, work ? '#7dff8a' : '#ffb43a', p.t, work ? 8 : 2, work);
  }
}

/**
 * The Command Academy: a casa consistorial in its U. A hip roof in the side's colour over the main
 * range, two pavilions coming forward at its ends, the arcade (soportales) between them, the
 * square stone tower with its bell over the middle, and the plaza ruled as a frontón below.
 */
function drawAcademy(ctx: Ctx, w: number, h: number, team: Team, p: BuildingPose, L = ST | LV) {
  const on = !p.lowPower;
  const work = !!p.working && on;
  const mx = w - 7;
  if (L & ST) {
    plinth(ctx, 2, 2, w - 4, h - 4);
    yard(ctx, 4.6, 4.6, w - 9.2, h - 9.2, 'flags');
    yard(ctx, 18, 44, w - 36, 13, 'court');
    cuadros(ctx, 20, 45, w - 20, 56, 4, true, 'rgba(240,232,212,0.8)');
    // The arcade between the pavilions: piers and dark arches.
    ctx.fillStyle = BS.stone.light;
    ctx.fillRect(17, 34, 30, 5);
    ctx.fillStyle = LB.ink;
    for (let i = 0; i < 4; i++) ctx.fillRect(18.6 + i * 7.2, 35, 4.8, 3.6);
    hip(ctx, 5, 7, w - 10, 28, team, 'tile', team.stripe, 4);
    hip(ctx, 5, 26, 13, 17, team, 'tile', team.stripe, 4);
    hip(ctx, w - 18, 26, 13, 17, team, 'tile', team.stripe, 4);
    // The tower: dressed stone, its slate pyramid, the bell in its opening.
    eaveShadow(ctx, 25, 11, 14, 14, 8);
    facet(ctx, box(25, 11, 14, 14), 0, 1.6, BS.stone);
    hip(ctx, 26.4, 12.4, 11.2, 11.2, BS.slate, 'slate', null, 0);
    ctx.fillStyle = '#c99a2a';
    circle(ctx, 32, 18, 1.1);
    ctx.fill();
    ctx.fillStyle = LB.ink;
    circle(ctx, mx, h - 18, 1);
    ctx.fill();
    roofBadge(ctx, team, 11.5, 36, 2.8);
  }
  if (L & LV) {
    for (let i = 0; i < 4; i++) {
      const lit = on && (work ? frac(p.t * 0.6 + i * 0.29) < 0.75 : i % 2 === 0);
      if (!lit) continue;
      ctx.fillStyle = 'rgba(255,214,140,0.8)';
      ctx.fillRect(19.2 + i * 7.2, 36.6, 3.6, 1.6);
    }
    const wave = Math.sin(p.t * 3) * 1.2;
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath();
    ctx.moveTo(mx + 3, h - 14);
    ctx.lineTo(mx - 6, h - 13 + wave);
    ctx.lineTo(mx - 6, h - 9 + wave);
    ctx.lineTo(mx + 3, h - 10);
    ctx.fill();
    ctx.fillStyle = team.main;
    ctx.beginPath();
    ctx.moveTo(mx, h - 20.5);
    ctx.quadraticCurveTo(mx - 4, h - 19.5 + wave, mx - 9, h - 20);
    ctx.lineTo(mx - 9, h - 16);
    ctx.quadraticCurveTo(mx - 4, h - 15.5 + wave, mx, h - 16.5);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = team.stripe;
    ctx.fillRect(mx - 9, h - 18.6 + wave * 0.4, 9, 0.8);
    lamp(ctx, w - 9, h - 7, on, work ? '#7dff8a' : '#ffb43a', p.t, work ? 8 : 2, work);
  }
}

// ---------------------------------------------------------------------------------------------
// Industry, supply and territory: the Fuel Well, the Foundry, the Depot, the Watchtower, the Quarters.

/** The Fuel Well: a pump jack nodding over the wellhead, a fuel tank banded in the side's colour, and the pipe between. */
function drawFuelWell(ctx: Ctx, w: number, h: number, team: Team, p: BuildingPose, L = ST | LV) {
  const work = !!p.working && !p.lowPower;
  const px = 24;
  const py = h - 30;
  if (L & ST) {
    plinth(ctx, 2, 2, w - 4, h - 4);
    yard(ctx, 4.6, 4.6, w - 9.2, h - 9.2, 'earth');
    ctx.fillStyle = 'rgba(20,18,16,0.4)';
    ctx.beginPath();
    ctx.ellipse(15, h - 14, 8, 5, 0, 0, TAU);
    ctx.fill();
    // The tank: a horizontal cylinder in the side's colour on stone saddles.
    const tx = w - 22;
    const ty = 7;
    eaveShadow(ctx, tx, ty, 15, 30, 5, 7);
    ctx.fillStyle = BS.stone.light;
    ctx.fillRect(tx - 1.5, ty + 5, 18, 3);
    ctx.fillRect(tx - 1.5, ty + 22, 18, 3);
    const g = ctx.createLinearGradient(tx, 0, tx + 15, 0);
    g.addColorStop(0, team.light);
    g.addColorStop(0.35, team.main);
    g.addColorStop(1, team.dark);
    ctx.fillStyle = g;
    rrect(ctx, tx, ty, 15, 30, 7);
    ctx.fill();
    ctx.strokeStyle = LB.outline;
    ctx.lineWidth = 0.8;
    ctx.stroke();
    ctx.fillStyle = team.stripe;
    ctx.fillRect(tx, ty + 13, 15, 3);
    ctx.fillStyle = LB.ink;
    ctx.fillRect(tx, ty + 12.6, 15, 0.4);
    ctx.fillRect(tx, ty + 16, 15, 0.4);
    roofBadge(ctx, team, tx + 7.5, ty + 24.5, 2.6);
    // The pipe from the wellhead to the tank.
    ctx.strokeStyle = BS.iron.main;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(15, h - 14);
    ctx.lineTo(tx + 7.5, h - 14);
    ctx.lineTo(tx + 7.5, ty + 30);
    ctx.stroke();
    ctx.fillStyle = LB.ink;
    circle(ctx, 15, h - 14, 3.6);
    ctx.fill();
    // The jack's A-frame.
    ctx.strokeStyle = BS.iron.dark;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(px - 6, py + 18);
    ctx.lineTo(px, py);
    ctx.lineTo(px + 6, py + 18);
    ctx.stroke();
  }
  if (L & LV) {
    const tilt = work ? Math.sin(p.t * 2.4) * 0.28 : 0.1;
    const c = Math.cos(tilt);
    const sn = Math.sin(tilt);
    const head = { x: px - 13 * c, y: py - 13 * sn };
    const tail = { x: px + 11 * c, y: py + 11 * sn };
    ctx.strokeStyle = 'rgba(0,0,0,0.3)';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(head.x + 3, head.y + 4);
    ctx.lineTo(tail.x + 3, tail.y + 4);
    ctx.stroke();
    ctx.strokeStyle = LB.signal;
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(head.x, head.y);
    ctx.lineTo(tail.x, tail.y);
    ctx.stroke();
    ctx.fillStyle = team.main;
    rrect(ctx, head.x - 3, head.y - 3, 6, 8, 2);
    ctx.fill();
    ctx.strokeStyle = LB.outline;
    ctx.lineWidth = 0.6;
    ctx.stroke();
    ctx.strokeStyle = LB.ink;
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(head.x, head.y + 5);
    ctx.lineTo(15, h - 15);
    ctx.stroke();
    ctx.fillStyle = BS.iron.dark;
    circle(ctx, tail.x, tail.y + 2, 3.2);
    ctx.fill();
    ctx.fillStyle = LB.ink;
    circle(ctx, px, py, 1.4);
    ctx.fill();
    lamp(ctx, w - 8, h - 8, work, '#7ee08a', p.t, 3);
  }
}

/**
 * The Foundry: a ferrería and its blast furnace. A casting hall under riveted sheet in the side's
 * colour, a round furnace stack of dressed stone banded in iron with the tap glowing while it
 * smelts, ingots stacked on the apron.
 */
function drawFoundry(ctx: Ctx, w: number, h: number, team: Team, p: BuildingPose, L = ST | LV) {
  const work = !!p.working && !p.lowPower;
  const fx = w - 17;
  const fy = 20;
  if (L & ST) {
    plinth(ctx, 2, 2, w - 4, h - 4);
    yard(ctx, 4.6, 4.6, w - 9.2, h - 9.2, 'setts');
    const ry = gable(ctx, 6, 7, w - 34, h - 26, 'x', 0.5, team, 'sheet', team.stripe, 5);
    roofBadge(ctx, team, 14, ry + 7, 3);
    for (let i = 0; i < 4; i++) skylight(ctx, 12 + i * 12, 10, 6, 3.4, work);
    // The tap mouth and its runner in the apron.
    ctx.fillStyle = LB.ink;
    ctx.fillRect(16, h - 18, 22, 4);
    ctx.fillStyle = '#2a1a12';
    ctx.fillRect(17, h - 17, 20, 2);
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.fillRect(43 + i * 7, h - 13, 6, 4);
      ctx.fillStyle = i % 2 ? '#a7adb1' : '#c3c9cc';
      ctx.fillRect(42 + i * 7, h - 14, 6, 4);
    }
    // The furnace: stone, iron bands, its dark throat.
    roundShadow(ctx, fx, fy, 12, 14);
    const g = ctx.createRadialGradient(fx - 5, fy - 5, 1, fx, fy, 12);
    g.addColorStop(0, BS.stone.light);
    g.addColorStop(1, BS.stone.dark);
    ctx.fillStyle = g;
    circle(ctx, fx, fy, 12);
    ctx.fill();
    ctx.strokeStyle = BS.iron.dark;
    ctx.lineWidth = 1;
    circle(ctx, fx, fy, 10.2);
    ctx.stroke();
    ctx.strokeStyle = LB.outline;
    ctx.lineWidth = 0.9;
    circle(ctx, fx, fy, 12);
    ctx.stroke();
    ctx.fillStyle = BS.tile.dark;
    circle(ctx, fx, fy, 7);
    ctx.fill();
    ctx.fillStyle = LB.ink;
    circle(ctx, fx, fy, 5);
    ctx.fill();
    // Its charging bridge from the hall.
    ctx.fillStyle = BS.iron.main;
    ctx.fillRect(w - 28, fy - 1.4, 4, 2.8);
    band(ctx, team, fx - 12, fy + 14, 24, 1.3);
  }
  if (L & LV) {
    if (work) {
      const glow = 0.65 + 0.35 * Math.sin(p.t * 5);
      ctx.fillStyle = `rgba(255,${Math.round(120 + 60 * glow)},40,${0.55 + 0.4 * glow})`;
      ctx.fillRect(17, h - 17, 20, 2);
      ctx.fillStyle = `rgba(255,${Math.round(140 + 60 * glow)},60,${0.5 + 0.4 * glow})`;
      circle(ctx, fx, fy, 4.6);
      ctx.fill();
      for (let i = 0; i < 3; i++) {
        const f = frac(p.t * 0.5 + i / 3);
        alpha(ctx, 0.4 * (1 - f));
        ctx.fillStyle = '#8a8780';
        circle(ctx, fx + f * 6, fy - 3 - f * 12, 3 + f * 4);
        ctx.fill();
      }
      alpha(ctx, 1);
    }
    lamp(ctx, w - 8, h - 7, work, '#ffb050', p.t, 3);
  }
}

/** The Depot: crates stacked under an open terracotta shed, a pallet under a tarpaulin in the side's colour, a mast lit while linked. */
function drawDepot(ctx: Ctx, w: number, h: number, team: Team, p: BuildingPose, L = ST | LV) {
  const mx = w - 10;
  if (L & ST) {
    plinth(ctx, 2, 2, w - 4, h - 4);
    yard(ctx, 4.6, 4.6, w - 9.2, h - 9.2, 'setts');
    crate(ctx, 8, h - 25, 12, '#9c8458');
    crate(ctx, 21, h - 25, 12, '#8a744b');
    crate(ctx, 34, h - 22, 9, '#a88f60');
    // The open shed along the north: posts and a lean-to of tile.
    leanTo(ctx, 6, 6, 34, 18, 's', BS.slate, 'slate', 4);
    ctx.fillStyle = BS.timber.dark;
    for (const x of [7, 22, 38]) ctx.fillRect(x, 23, 1.6, 1.6);
    // The pallet under its tarpaulin, lashed.
    eaveShadow(ctx, w - 22, 9, 16, 16, 3, 3);
    const g = ctx.createLinearGradient(w - 22, 9, w - 6, 25);
    g.addColorStop(0, team.light);
    g.addColorStop(0.4, team.main);
    g.addColorStop(1, team.dark);
    ctx.fillStyle = g;
    rrect(ctx, w - 22, 9, 16, 16, 3);
    ctx.fill();
    ctx.strokeStyle = LB.outline;
    ctx.lineWidth = 0.7;
    ctx.stroke();
    ctx.strokeStyle = team.stripe;
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    ctx.moveTo(w - 22, 14);
    ctx.lineTo(w - 6, 14);
    ctx.moveTo(w - 22, 20);
    ctx.lineTo(w - 6, 20);
    ctx.stroke();
    insignia(ctx, team, w - 14, 17, 2.4);
    lattice(ctx, mx - 2, h - 33, 4, 12);
  }
  if (L & LV) lamp(ctx, mx, h - 31, !p.lowPower, '#78d8ff', p.t, 2, true);
}

/** The Watchtower: a timber tower seen from above, its plank platform, a pennant in the side's colour and a gun that turns. */
function drawWatchtower(ctx: Ctx, w: number, h: number, team: Team, p: BuildingPose, L = ST | LV) {
  const cx = w / 2;
  const cy = h / 2;
  if (L & ST) {
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.fillRect(9, 11, w - 10, h - 10);
    ctx.fillStyle = BS.stone.main;
    for (const [x, y] of [
      [3, 3],
      [w - 8, 3],
      [3, h - 8],
      [w - 8, h - 8],
    ])
      ctx.fillRect(x, y, 5, 5);
    ctx.fillStyle = BS.timber.light;
    ctx.fillRect(5, 5, w - 10, h - 10);
    ruled(ctx, 5, 5, w - 5, h - 5, 2.6, true, 'rgba(40,26,14,0.55)', 0.4, 1.3);
    ctx.fillStyle = BS.timber.dark;
    ctx.fillRect(5, 5, w - 10, 1.4);
    ctx.fillRect(5, h - 6.4, w - 10, 1.4);
    ctx.fillStyle = team.main;
    ctx.fillRect(5, 6.4, w - 10, 1);
    ctx.strokeStyle = LB.outline;
    ctx.lineWidth = 0.8;
    ctx.strokeRect(5, 5, w - 10, h - 10);
    ctx.fillStyle = BS.iron.dark;
    circle(ctx, cx, cy, 3.6);
    ctx.fill();
  }
  if (L & LV) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(p.turret);
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.fillRect(1, 0, 10, 2.4);
    ctx.fillStyle = LB.graphite;
    ctx.fillRect(0, -1.2, 10, 2.4);
    ctx.fillStyle = team.main;
    ctx.fillRect(7.6, -1.2, 1, 2.4);
    ctx.restore();
    ctx.fillStyle = team.main;
    circle(ctx, cx, cy, 2.2);
    ctx.fill();
    const wave = Math.sin(p.t * 5) * 0.8;
    ctx.fillStyle = team.main;
    ctx.beginPath();
    ctx.moveTo(w - 6, 3);
    ctx.lineTo(w + 1, 5 + wave);
    ctx.lineTo(w - 6, 7.5);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = LB.ink;
    circle(ctx, w - 6, 3, 0.8);
    ctx.fill();
    if (p.sinceShot < 0.12) {
      ctx.fillStyle = 'rgba(255,220,120,0.9)';
      circle(ctx, cx + Math.cos(p.turret) * 11, cy + Math.sin(p.turret) * 11, 2);
      ctx.fill();
    }
  }
}

/**
 * The Quarters: a courtyard house, the etxe round its patio. One tiled roof in the side's colour
 * runs round the square, falling outward to the eaves and inward to the patio, where the tree
 * stands; the way in is an arch through the south range.
 */
function drawQuarters(ctx: Ctx, w: number, h: number, team: Team, p: BuildingPose, L = ST | LV) {
  if (!(L & ST)) return;
  const on = !p.lowPower;
  plinth(ctx, 2, 2, w - 4, h - 4);
  yard(ctx, 4.6, 4.6, w - 9.2, h - 9.2, 'flags');
  const o = 5;
  const O = w - 5;
  const r = 13;
  const R = w - 13;
  const i = 21;
  const I = w - 21;
  eaveShadow(ctx, o, o, O - o, O - o, 5);
  const k = team;
  // Outer planes, falling to the eaves.
  roofPlane(ctx, [[o, o], [O, o], [R, r], [r, r]], k, 'tile', 0, -1);
  roofPlane(ctx, [[O, o], [O, O], [R, R], [R, r]], k, 'tile', 1, 0);
  roofPlane(ctx, [[O, O], [o, O], [r, R], [R, R]], k, 'tile', 0, 1);
  roofPlane(ctx, [[o, O], [o, o], [r, r], [r, R]], k, 'tile', -1, 0);
  // Inner planes, falling to the patio.
  roofPlane(ctx, [[r, r], [R, r], [I, i], [i, i]], k, 'tile', 0, 1);
  roofPlane(ctx, [[R, r], [R, R], [I, I], [I, i]], k, 'tile', -1, 0);
  roofPlane(ctx, [[R, R], [r, R], [i, I], [I, I]], k, 'tile', 0, -1);
  roofPlane(ctx, [[r, R], [r, r], [i, i], [i, I]], k, 'tile', 1, 0);
  liveryTrim(ctx, o, o, O - o, O - o, team.stripe);
  // The patio: flags, the roof's shadow across its north and west, the tree.
  ctx.fillStyle = BS.flags.main;
  ctx.fillRect(i, i, I - i, I - i);
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.fillRect(i, i, I - i, 3.5);
  ctx.fillRect(i, i + 3.5, 3.5, I - i - 3.5);
  tree(ctx, w / 2 + 1, h / 2 + 1, 6, 17);
  // The ridges and hips in the stripe.
  ctx.strokeStyle = 'rgba(14,12,10,0.6)';
  ctx.lineWidth = 2.2;
  ctx.strokeRect(r, r, R - r, R - r);
  ctx.strokeStyle = team.stripe;
  ctx.lineWidth = 1.4;
  ctx.strokeRect(r, r, R - r, R - r);
  for (const [ax, ay, bx, by] of [
    [o, o, i, i],
    [O, o, I, i],
    [O, O, I, I],
    [o, O, i, I],
  ])
    ridgeLine(ctx, ax, ay, bx, by, team.stripe, 0.9);
  ctx.strokeStyle = LB.outline;
  ctx.lineWidth = 0.8;
  ctx.strokeRect(o, o, O - o, O - o);
  ctx.strokeRect(i, i, I - i, I - i);
  // The arch through the south range.
  ctx.fillStyle = LB.ink;
  ctx.fillRect(w / 2 - 3, I, 6, O - I);
  ctx.fillStyle = BS.stone.light;
  ctx.fillRect(w / 2 - 4, O - 1.4, 8, 1.4);
  chimney(ctx, 9, 30, 3.4, BS.stone, 4);
  chimney(ctx, 50, 24, 3.4, BS.stone, 4);
  skylight(ctx, 26, 15, 3, 2, on);
  skylight(ctx, 46, 34, 2, 3, on);
  roofBadge(ctx, team, 44, 55.5, 2.6);
}

// ---------------------------------------------------------------------------------------------
// Defences and strategic structures: the Point Defence, the Bunker, the Supply Cache, the
// Intelligence Centre, the Decoy.

/** The Point Defence: a square block of dressed stone with its radar and a fast mount, firing at shells in flight. */
function drawPointDefence(ctx: Ctx, w: number, h: number, team: Team, p: BuildingPose, L = ST | LV) {
  const cx = w / 2;
  const cy = h / 2;
  if (L & ST) {
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.fillRect(4.5, 5.5, w - 4, h - 4);
    facet(ctx, box(1.5, 1.5, w - 3, h - 3), 0, 3.2, BS.stone);
    ctx.fillStyle = BS.quoin;
    for (const [x, y] of [
      [1.5, 1.5],
      [w - 4.5, 1.5],
      [1.5, h - 4.5],
      [w - 4.5, h - 4.5],
    ])
      ctx.fillRect(x, y, 3, 3);
    ctx.fillStyle = LB.ink;
    circle(ctx, cx, cy + 1, 7.4);
    ctx.fill();
    ctx.fillStyle = team.main;
    ctx.fillRect(5, h - 6, w - 10, 1.2);
  }
  if (!(L & LV)) return;
  const spin = p.t * (p.lowPower ? 0.8 : 3);
  ctx.save();
  ctx.translate(cx + 8, cy - 8);
  ctx.rotate(spin);
  ctx.fillStyle = LB.bone;
  ctx.fillRect(-4.5, -1, 9, 2);
  ctx.strokeStyle = LB.outline;
  ctx.lineWidth = 0.5;
  ctx.strokeRect(-4.5, -1, 9, 2);
  ctx.restore();
  ctx.save();
  ctx.translate(cx, cy + 1);
  ctx.rotate(p.turret);
  const firing = p.sinceShot < 0.25;
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.fillRect(3, -1, 11, 4);
  ctx.fillStyle = LB.graphite;
  ctx.fillRect(3, -1.8, 10, 3.6);
  ctx.fillStyle = LB.ink;
  for (const by of [-1.1, 0, 1.1]) ctx.fillRect(12, by - 0.35, 2.2, 0.7);
  if (firing) {
    ctx.fillStyle = `rgba(190,240,255,${1 - p.sinceShot * 4})`;
    circle(ctx, 15.5, 0, 2.6);
    ctx.fill();
  }
  const g = litGrad(ctx, p.turret, 6, mix(team.main, team.light, 0.4), team.dark);
  ctx.fillStyle = g;
  circle(ctx, 0, 0, 6);
  ctx.fill();
  ctx.strokeStyle = LB.outline;
  ctx.lineWidth = 0.7;
  ctx.stroke();
  insignia(ctx, team, -1, 0.6, 1.5);
  ctx.restore();
  lamp(ctx, cx - 9.5, cy + 9.5, !p.lowPower, '#5ad0ff', p.t, 4, true);
}

/** The Fortified Bunker: a round pillbox of dressed stone ringed by a low wall, its slits flashing while the garrison fights. */
function drawBunker(ctx: Ctx, w: number, h: number, team: Team, p: BuildingPose, L = ST | LV) {
  const cx = w / 2;
  const cy = h / 2;
  const r = w * 0.32;
  if (L & ST) {
    // The ring wall.
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    circle(ctx, cx + 2.5, cy + 3.5, w / 2 - 2);
    ctx.fill();
    ctx.fillStyle = BS.stone.main;
    circle(ctx, cx, cy, w / 2 - 3);
    ctx.fill();
    ctx.fillStyle = BS.earth.main;
    circle(ctx, cx, cy, w / 2 - 7);
    ctx.fill();
    if (lod(ctx) >= 1.25) {
      ctx.strokeStyle = BS.joint;
      ctx.lineWidth = 0.4;
      ctx.beginPath();
      for (let i = 0; i < 22; i++) {
        const a = (i / 22) * TAU;
        ctx.moveTo(cx + Math.cos(a) * (w / 2 - 7), cy + Math.sin(a) * (w / 2 - 7));
        ctx.lineTo(cx + Math.cos(a) * (w / 2 - 3), cy + Math.sin(a) * (w / 2 - 3));
      }
      ctx.stroke();
    }
    ctx.strokeStyle = LB.outline;
    ctx.lineWidth = 0.8;
    circle(ctx, cx, cy, w / 2 - 3);
    ctx.stroke();
    // The pillbox: a stone dome.
    roundShadow(ctx, cx, cy, r, 5);
    dome(ctx, cx, cy, r, BS.stone, 0);
    if (lod(ctx) >= 1.25) {
      ctx.strokeStyle = BS.joint;
      ctx.lineWidth = 0.4;
      for (const rr of [r * 0.45, r * 0.75]) {
        circle(ctx, cx, cy, rr);
        ctx.stroke();
      }
    }
    ctx.strokeStyle = LB.ink;
    ctx.lineWidth = 2.6;
    circle(ctx, cx, cy, w * 0.16);
    ctx.stroke();
    ctx.strokeStyle = team.main;
    ctx.lineWidth = 2;
    ctx.stroke();
    insignia(ctx, team, cx, cy, 3.6);
  }
  if (L & LV) {
    const firing = !!p.working && Math.sin(p.t * 22) > 0.2;
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * TAU + Math.PI / 4;
      ctx.save();
      ctx.translate(cx + Math.cos(a) * w * 0.24, cy + Math.sin(a) * h * 0.24);
      ctx.rotate(a + Math.PI / 2);
      ctx.fillStyle = firing && k % 2 === Math.floor(p.t * 3) % 2 ? 'rgba(255,214,120,0.95)' : LB.ink;
      ctx.fillRect(-4, -1.1, 8, 2.2);
      ctx.restore();
    }
  }
}

/** The Supply Cache: crates under a tarpaulin in the side's colour, with a mending cross that glows while it is at work. */
function drawSupplyCache(ctx: Ctx, w: number, h: number, team: Team, p: BuildingPose, L = ST | LV) {
  if (L & ST) {
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.fillRect(4, 6, w - 6, h - 7);
    crate(ctx, 3, h - 14, 11, '#9c8458');
    crate(ctx, 15, h - 14, 11, '#8a744b');
    const g = ctx.createLinearGradient(5, 4, w - 5, 17);
    g.addColorStop(0, team.light);
    g.addColorStop(0.4, team.main);
    g.addColorStop(1, team.dark);
    ctx.fillStyle = g;
    rrect(ctx, 5, 4, w - 10, 13, 3);
    ctx.fill();
    ctx.strokeStyle = LB.outline;
    ctx.lineWidth = 0.7;
    ctx.stroke();
    ctx.fillStyle = LB.bone;
    ctx.fillRect(w / 2 - 5.5, 5.5, 11, 10);
  }
  if (L & LV) {
    const glow = p.working ? 0.65 + 0.35 * Math.sin(p.t * 5) : 0.9;
    ctx.fillStyle = LB.mender;
    alpha(ctx, glow);
    ctx.fillRect(w / 2 - 1.5, 6.5, 3, 8);
    ctx.fillRect(w / 2 - 4.5, 9, 9, 3);
    alpha(ctx, 1);
  }
}

/**
 * The Intelligence Centre: a sealed blockhouse with a flat roof terrace in the side's colour behind
 * a stone parapet, a great dish turning on its pier in the middle, the aerial array along the north
 * and the row of screens under the front; dark when short of power.
 */
function drawIntelCentre(ctx: Ctx, w: number, h: number, team: Team, p: BuildingPose, L = ST | LV) {
  const on = !p.lowPower;
  const cx = 29;
  const cy = 28;
  if (L & ST) {
    plinth(ctx, 2, 2, w - 4, h - 4);
    yard(ctx, 4.6, 4.6, w - 9.2, h - 9.2, 'setts');
    eaveShadow(ctx, 6, 6, w - 12, h - 18, 5);
    // The parapet, then the terrace inside it.
    ctx.fillStyle = BS.stone.light;
    ctx.fillRect(6, 6, w - 12, h - 18);
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.fillRect(9, 9, w - 18, 1.6);
    ctx.fillRect(9, 9, 1.6, h - 24);
    const g = ctx.createLinearGradient(9, 9, w - 9, h - 15);
    g.addColorStop(0, mix(team.main, team.light, 0.2));
    g.addColorStop(1, mix(team.main, team.dark, 0.3));
    ctx.fillStyle = g;
    ctx.fillRect(10.6, 10.6, w - 21.2, h - 27.2);
    if (lod(ctx) >= 1.25) ruled(ctx, 10.6, 10.6, w - 10.6, h - 16.6, 4, false, mix(team.main, team.dark, 0.45), 0.4, 1);
    ctx.strokeStyle = team.stripe;
    ctx.lineWidth = 0.75;
    ctx.strokeRect(11.4, 11.4, w - 22.8, h - 28.8);
    ctx.fillStyle = BS.quoin;
    for (const [qx, qy] of [
      [6, 6],
      [w - 9, 6],
      [6, h - 15],
      [w - 9, h - 15],
    ])
      ctx.fillRect(qx, qy, 3, 3);
    ctx.strokeStyle = LB.outline;
    ctx.lineWidth = 0.8;
    ctx.strokeRect(6, 6, w - 12, h - 18);
    // The dish's pier.
    roundShadow(ctx, cx, cy, 5, 2);
    ctx.fillStyle = BS.stone.main;
    circle(ctx, cx, cy, 5);
    ctx.fill();
    ctx.strokeStyle = LB.outline;
    ctx.lineWidth = 0.5;
    ctx.stroke();
    // Aerial array in the north-east corner of the terrace.
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.fillRect(w - 19 + i * 3.4, 15, 3, 0.8);
      ctx.fillStyle = LB.graphite;
      circle(ctx, w - 19 + i * 3.4, 15, 0.9);
      ctx.fill();
    }
    roofBadge(ctx, team, w - 17, h - 22, 3);
    ctx.fillStyle = LB.ink;
    ctx.fillRect(9, h - 11, w - 18, 4.6);
  }
  if (L & LV) {
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = on ? ((i + Math.floor(p.t * 2)) % 4 === 0 ? 'rgba(160,255,190,0.95)' : 'rgba(110,200,255,0.8)') : 'rgba(40,46,48,0.9)';
      ctx.fillRect(10 + i * ((w - 20) / 4), h - 10, (w - 20) / 4 - 2, 2.6);
    }
    const ang = on ? p.t * 1.4 : 0.6;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(ang);
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath();
    ctx.ellipse(2, 3, 13, 7, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = litGrad(ctx, ang, 13, LB.bone, LB.boneShade);
    ctx.beginPath();
    ctx.ellipse(0, 0, 13, 7, 0, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = LB.outline;
    ctx.lineWidth = 0.7;
    ctx.stroke();
    ctx.strokeStyle = LB.ink;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(10.5, 0);
    ctx.stroke();
    ctx.restore();
    ctx.fillStyle = team.main;
    circle(ctx, cx, cy, 2.4);
    ctx.fill();
    lamp(ctx, w - 19, 15, on, '#ff6a5a', p.t, 1.5, true);
  }
}

/** The Decoy, as its owner sees it: an inflatable in the side's colour, pegged down at the corners. */
function drawDecoy(ctx: Ctx, w: number, h: number, team: Team, p: BuildingPose, L = ST | LV) {
  if (L & ST) {
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    rrect(ctx, 6, 8, w - 8, h - 10, 10);
    ctx.fill();
    ctx.fillStyle = BS.iron.dark;
    for (const [x, y] of [
      [4, 4],
      [w - 4, 4],
      [4, h - 4],
      [w - 4, h - 4],
    ])
      ctx.fillRect(x - 1.5, y - 1.5, 3, 3);
  }
  if (!(L & LV)) return;
  const sway = Math.sin(p.t * 1.7) * 0.8;
  ctx.strokeStyle = 'rgba(30,30,30,0.6)';
  ctx.lineWidth = 0.6;
  ctx.beginPath();
  for (const [x, y] of [
    [4, 4],
    [w - 4, 4],
    [4, h - 4],
    [w - 4, h - 4],
  ]) {
    ctx.moveTo(x, y);
    ctx.lineTo(w / 2 + (x < w / 2 ? -9 : 9) + sway, h / 2 + (y < h / 2 ? -8 : 8));
  }
  ctx.stroke();
  ctx.save();
  ctx.translate(w / 2 + sway, h / 2);
  ctx.fillStyle = litGrad(ctx, 0, w * 0.36, team.light, team.dark);
  rrect(ctx, -w * 0.34, -h * 0.3, w * 0.68, h * 0.6, 10);
  ctx.fill();
  ctx.strokeStyle = LB.outline;
  ctx.lineWidth = 0.7;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.28)';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(-w * 0.12, -h * 0.28);
  ctx.lineTo(-w * 0.12, h * 0.28);
  ctx.moveTo(w * 0.12, -h * 0.28);
  ctx.lineTo(w * 0.12, h * 0.28);
  ctx.stroke();
  ctx.restore();
}

// ---------------------------------------------------------------------------------------------
// Advanced production: the Farm, the Munitions Works, the Training Centre.

/**
 * The Farm: a txakoli vineyard in pergola rows (the parra) on tilled earth, a baserri barn under a
 * tiled gable in the side's colour, and an hórreo, the granary raised on its stone piers.
 */
function drawFarm(ctx: Ctx, w: number, h: number, team: Team, p: BuildingPose, L = ST | LV) {
  const work = !!p.working;
  if (L & ST) {
    plinth(ctx, 2, 2, w - 4, h - 4);
    yard(ctx, 4.6, 4.6, w - 9.2, h - 9.2, 'earth');
    // Furrows under the vines.
    if (lod(ctx) >= 1.25) ruled(ctx, 6, 6, w - 36, h - 6, 3, false, 'rgba(40,28,14,0.3)', 0.6, 1.5);
    // The pergola posts.
    ctx.fillStyle = BS.timber.dark;
    for (let row = 0; row < 4; row++) for (let x = 8; x < w - 38; x += 8) ctx.fillRect(x, 9 + row * 21.5, 1.4, 1.4);
    // The barn.
    const bx = w - 32;
    const ry = gable(ctx, bx, 6, 27, 30, 'y', 0.5, team, 'tile', team.stripe, 4);
    roofBadge(ctx, team, ry + 7, 26, 2.8);
    chimney(ctx, ry - 9, 9, 3.6, BS.stone, 4);
    // The hórreo: its piers' caps peeking past the eaves, the granary's tiled hip.
    for (const [px, py] of [
      [bx + 3, 46],
      [bx + 21, 46],
      [bx + 3, 64],
      [bx + 21, 64],
    ]) {
      ctx.fillStyle = BS.stone.light;
      circle(ctx, px, py, 2.2);
      ctx.fill();
      ctx.strokeStyle = LB.outline;
      ctx.lineWidth = 0.5;
      ctx.stroke();
    }
    eaveShadow(ctx, bx + 2, 46, 21, 19, 6);
    ctx.fillStyle = BS.timber.main;
    ctx.fillRect(bx + 1, 45, 23, 21);
    hip(ctx, bx, 44, 25, 23, BS.slate, 'slate', null, 0);
    // A cart and the hay.
    ctx.fillStyle = '#c9b46a';
    circle(ctx, bx + 9, h - 14, 4);
    ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    circle(ctx, bx + 10, h - 12.6, 4);
    ctx.fill();
    ctx.fillStyle = '#d8c47a';
    circle(ctx, bx + 9, h - 14, 3.4);
    ctx.fill();
  }
  if (L & LV) {
    // The vine canopy along each pergola, stirring while it grows.
    const sway = work ? Math.sin(p.t * 2) * 0.6 : 0;
    for (let row = 0; row < 4; row++) {
      const y = 6 + row * 21.5;
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.fillRect(9, y + 3, w - 46, 6.4);
      ctx.fillStyle = BS.vine;
      ctx.fillRect(6 + sway, y, w - 46, 6.4);
      ctx.fillStyle = BS.vineLight;
      ctx.beginPath();
      for (let x = 7; x < w - 41; x += 3.2) ctx.rect(x + sway + ((x * 7) % 2), y + 0.6 + ((x * 13) % 3) * 0.6, 1.8, 1.6);
      ctx.fill();
      if (work) {
        ctx.fillStyle = '#c6d77a';
        ctx.beginPath();
        for (let x = 10; x < w - 42; x += 7) ctx.rect(x + sway, y + 4.4, 1.2, 1.2);
        ctx.fill();
      }
    }
  }
}

/**
 * Production chains (2026-12-18). The Rubber Plantation: rows of tapped rubber trees on worked earth,
 * each with its cup, and the latex shed with its tiled gable in the side's colour. The canopy stirs
 * and the cups shine while it works.
 */
function drawPlantation(ctx: Ctx, w: number, h: number, team: Team, p: BuildingPose, L = ST | LV) {
  const work = !!p.working;
  if (L & ST) {
    plinth(ctx, 2, 2, w - 4, h - 4);
    yard(ctx, 4.6, 4.6, w - 9.2, h - 9.2, 'earth');
    if (lod(ctx) >= 1.25) ruled(ctx, 6, 6, w - 34, h - 6, 4, true, 'rgba(40,28,14,0.28)', 0.6, 2);
    // The latex shed.
    const bx = w - 30;
    const ry = gable(ctx, bx, 8, 24, 34, 'y', 0.5, team, 'tile', team.stripe, 4);
    roofBadge(ctx, team, ry + 6, 24, 2.6);
    // Drying racks of sheet rubber.
    ctx.fillStyle = BS.timber.dark;
    ctx.fillRect(bx + 1, 50, 24, 1.4);
    ctx.fillRect(bx + 1, 64, 24, 1.4);
    ctx.fillStyle = '#c9b48a';
    for (let x = bx + 2; x < bx + 24; x += 5) {
      ctx.fillRect(x, 51.4, 3.6, 8);
      ctx.fillRect(x, 65.4, 3.6, 8);
    }
  }
  if (L & LV) {
    const sway = work ? Math.sin(p.t * 1.6) * 0.5 : 0;
    for (let row = 0; row < 4; row++)
      for (let col = 0; col < 4; col++) {
        const x = 12 + col * 15 + (row % 2) * 4;
        const y = 12 + row * 20;
        // Trunk and its tapping cup.
        ctx.fillStyle = BS.timber.main;
        ctx.fillRect(x - 0.8, y + 2, 1.6, 6);
        ctx.fillStyle = work ? '#f4efe0' : '#cfc8b4';
        ctx.fillRect(x + 1, y + 5.6, 1.6, 1.6);
        // Canopy.
        ctx.fillStyle = 'rgba(0,0,0,0.25)';
        circle(ctx, x + 1.6, y + 1.6, 5.4);
        ctx.fill();
        ctx.fillStyle = BS.vine;
        circle(ctx, x + sway, y, 5.4);
        ctx.fill();
        ctx.fillStyle = BS.vineLight;
        circle(ctx, x - 1.4 + sway, y - 1.4, 2.4);
        ctx.fill();
      }
  }
}

/**
 * The Synthetic Rubber Plant: a squat reactor drum with its iron bands, a stack, and pipework to a
 * slate-roofed control hut. The stack's mouth glows while it runs.
 */
function drawSynthRubber(ctx: Ctx, w: number, h: number, team: Team, p: BuildingPose, L = ST | LV) {
  const work = !!p.working && !p.lowPower;
  if (L & ST) {
    plinth(ctx, 2, 2, w - 4, h - 4);
    yard(ctx, 4.6, 4.6, w - 9.2, h - 9.2, 'setts');
    hip(ctx, 6, h - 26, 26, 20, BS.slate, 'slate', null, 4);
    roofBadge(ctx, team, 19, h - 16, 2.4);
    // The pipe from hut to drum.
    ctx.strokeStyle = BS.iron.dark;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(30, h - 16);
    ctx.lineTo(w - 26, h - 16);
    ctx.lineTo(w - 26, 34);
    ctx.stroke();
    // The drum.
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    circle(ctx, w - 22, 26, 15);
    ctx.fill();
    ctx.fillStyle = BS.iron.main;
    circle(ctx, w - 25, 23, 15);
    ctx.fill();
    ctx.strokeStyle = BS.iron.light;
    ctx.lineWidth = 0.8;
    for (const r of [8, 12]) {
      circle(ctx, w - 25, 23, r);
      ctx.stroke();
    }
    ctx.fillStyle = team.main;
    circle(ctx, w - 25, 23, 4);
    ctx.fill();
    chimney(ctx, 10, 8, 5, BS.iron, 9);
  }
  if (L & LV) {
    ctx.fillStyle = work ? BS.glow : BS.iron.dark;
    circle(ctx, 12.5, 10.5, 1.8);
    ctx.fill();
  }
}

/**
 * The Field Kitchen: a timber cookhouse under a tiled gable, its range chimney, a stack of ration
 * crates on the flags and a water butt. The chimney's fire shows while it cooks.
 */
function drawKitchen(ctx: Ctx, w: number, h: number, team: Team, p: BuildingPose, L = ST | LV) {
  const work = !!p.working && !p.lowPower;
  if (L & ST) {
    plinth(ctx, 2, 2, w - 4, h - 4);
    yard(ctx, 4.6, 4.6, w - 9.2, h - 9.2, 'flags');
    const ry = gable(ctx, 7, 7, w - 26, h - 22, 'x', 0.5, team, 'tile', team.stripe, 4);
    roofBadge(ctx, team, (w - 12) / 2, ry, 2.6);
    chimney(ctx, w - 30, 10, 4.4, BS.stone, 7);
    // Ration crates.
    ctx.fillStyle = BS.timber.light;
    for (const [cx, cy] of [
      [w - 16, 10],
      [w - 16, 19],
      [w - 16, 28],
    ]) {
      ctx.fillRect(cx, cy, 8, 7);
      ctx.strokeStyle = BS.timber.dark;
      ctx.lineWidth = 0.6;
      ctx.strokeRect(cx, cy, 8, 7);
    }
    // The water butt.
    ctx.fillStyle = BS.timber.main;
    circle(ctx, w - 12, h - 12, 4.2);
    ctx.fill();
    ctx.fillStyle = BS.water;
    circle(ctx, w - 12, h - 12, 3);
    ctx.fill();
  }
  if (L & LV) {
    ctx.fillStyle = work ? BS.glow : BS.stone.dark;
    ctx.fillRect(w - 29, 11, 2.4, 2.4);
  }
}

/**
 * The Assembly Plant: a long north-lit shed (a sawtooth of glazed and seamed slopes) in the side's
 * colour, a gantry over the loading apron, and tyres and track links stacked by the door. The
 * glazing lights while the line runs.
 */
function drawAssembly(ctx: Ctx, w: number, h: number, team: Team, p: BuildingPose, L = ST | LV) {
  const work = !!p.working && !p.lowPower;
  if (L & ST) {
    plinth(ctx, 2, 2, w - 4, h - 4);
    yard(ctx, 4.6, 4.6, w - 9.2, h - 9.2, 'setts');
    eaveShadow(ctx, 7, 7, w - 30, h - 26, 5);
    const bays = 4;
    const bw = (w - 30) / bays;
    for (let i = 0; i < bays; i++) {
      const x = 7 + i * bw;
      ctx.fillStyle = i % 2 ? team.main : team.dark;
      ctx.fillRect(x, 7, bw * 0.65, h - 26);
      ctx.fillStyle = BS.glass.main;
      ctx.fillRect(x + bw * 0.65, 7, bw * 0.35, h - 26);
    }
    ctx.strokeStyle = LB.outline;
    ctx.lineWidth = 0.6;
    ctx.strokeRect(7, 7, w - 30, h - 26);
    // The gantry over the apron.
    ctx.strokeStyle = BS.iron.dark;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(8, h - 12);
    ctx.lineTo(w - 24, h - 12);
    ctx.stroke();
    // Tyres and track links.
    for (const [tx, ty] of [
      [w - 14, 12],
      [w - 14, 22],
      [w - 14, 32],
    ]) {
      ctx.fillStyle = '#26221f';
      circle(ctx, tx, ty, 4);
      ctx.fill();
      ctx.fillStyle = BS.iron.main;
      circle(ctx, tx, ty, 1.6);
      ctx.fill();
    }
    ctx.fillStyle = BS.iron.dark;
    for (let y = h - 26; y < h - 8; y += 3) ctx.fillRect(w - 19, y, 10, 1.8);
  }
  if (L & LV) {
    ctx.fillStyle = work ? 'rgba(255,214,138,0.55)' : 'rgba(0,0,0,0)';
    const bw = (w - 30) / 4;
    for (let i = 0; i < 4; i++) ctx.fillRect(7 + i * bw + bw * 0.65, 9, bw * 0.35, h - 30);
  }
}

/**
 * The Munitions Works: two powder magazines under grassed earth mounds, each with its stone portal
 * banded in the side's colour, a ventilator cowl and a lightning rod, the narrow-gauge track along
 * the front with a spur to each door, shells on the apron and the court-ruled loading edge.
 */
function drawMunitions(ctx: Ctx, w: number, h: number, team: Team, p: BuildingPose, L = ST | LV) {
  const work = !!p.working && !p.lowPower;
  const grass: Tone = { main: '#6a7d48', dark: '#3d4b28', light: '#9cb06c' };
  if (L & ST) {
    plinth(ctx, 2, 2, w - 4, h - 4);
    yard(ctx, 4.6, 4.6, w - 9.2, h - 9.2, 'setts');
    // The track and its spurs.
    rails(ctx, 6, 44, w - 6, 44, 3);
    for (const px of [25, 71]) rails(ctx, px, 34, px, 44, 3);
    for (const [mx, mw] of [
      [6, 39],
      [51, 39],
    ]) {
      vault(ctx, mx, 6, mw, 28, 'x', grass, 'plain', 4);
      if (lod(ctx) >= 1.25) {
        ctx.fillStyle = 'rgba(30,40,16,0.35)';
        ctx.beginPath();
        for (let i = 0; i < 40; i++) ctx.rect(mx + 2 + hash(i * 3 + mx) * (mw - 4), 8 + hash(i * 7 + 1 + mx) * 24, 1, 0.7);
        ctx.fill();
        ctx.fillStyle = 'rgba(200,220,140,0.35)';
        ctx.beginPath();
        for (let i = 0; i < 24; i++) ctx.rect(mx + 2 + hash(i * 5 + mx + 9) * (mw - 4), 8 + hash(i * 11 + mx) * 12, 0.8, 0.8);
        ctx.fill();
      }
      // The portal: dressed stone, the door, the side's band over it.
      const px = mx + mw / 2;
      eaveShadow(ctx, px - 9, 27, 18, 7, 2);
      ctx.fillStyle = BS.stone.light;
      ctx.fillRect(px - 9, 27, 18, 7);
      ctx.fillStyle = LB.ink;
      ctx.fillRect(px - 4, 30, 8, 4);
      ctx.fillStyle = LB.ink;
      ctx.fillRect(px - 9, 26.6, 18, 2.8);
      ctx.fillStyle = team.main;
      ctx.fillRect(px - 9, 27, 18, 2);
      ctx.fillStyle = team.stripe;
      ctx.fillRect(px - 9, 28.6, 18, 0.5);
      ctx.strokeStyle = LB.outline;
      ctx.lineWidth = 0.6;
      ctx.strokeRect(px - 9, 26.6, 18, 7.4);
      // The cowl and the rod.
      roundShadow(ctx, px + 8, 13, 2.2, 3);
      ctx.fillStyle = BS.iron.main;
      circle(ctx, px + 8, 13, 2.2);
      ctx.fill();
      ctx.fillStyle = LB.ink;
      circle(ctx, px + 8, 13, 1);
      ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.fillRect(mx + 5, 12, 6, 0.6);
      ctx.fillStyle = LB.graphite;
      circle(ctx, mx + 5, 12, 0.8);
      ctx.fill();
      roofBadge(ctx, team, mx + 10, 20, 3);
    }
    for (let i = 0; i < 6; i++) {
      const x = 9 + i * 6;
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.fillRect(x + 1, h - 13, 4, 7);
      ctx.fillStyle = '#c9a24a';
      ctx.fillRect(x, h - 14, 4, 6);
      ctx.fillStyle = BS.iron.dark;
      ctx.fillRect(x, h - 16, 4, 2.6);
    }
    ctx.fillStyle = LB.ink;
    ctx.fillRect(w - 31, h - 10, 23, 4);
    cuadros(ctx, w - 30, h - 9.4, w - 9, h - 6.6, 2, true, LB.signal);
  }
  if (L & LV) {
    // A powder wagon on the track while it works.
    const x = work ? 10 + (0.5 - 0.5 * Math.cos(p.t * 0.5)) * (w - 30) : 12;
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.fillRect(x + 1, 42, 9, 5);
    ctx.fillStyle = work ? team.main : mix(team.main, team.dark, 0.4);
    ctx.fillRect(x, 41, 9, 5);
    ctx.strokeStyle = LB.outline;
    ctx.lineWidth = 0.5;
    ctx.strokeRect(x, 41, 9, 5);
    lamp(ctx, w - 10, h - 18, work, '#ff6a4a', p.t, 5, true);
  }
}

/**
 * The Training Centre: an eskola in an L. A long tiled range in the side's colour along the north
 * and a shorter one down the west, meeting at a valley, embracing the drill court in the open
 * corner with its timber bars.
 */
function drawTrainingCentre(ctx: Ctx, w: number, h: number, team: Team, p: BuildingPose, L = ST | LV) {
  const on = !p.lowPower;
  if (L & ST) {
    plinth(ctx, 2, 2, w - 4, h - 4);
    yard(ctx, 4.6, 4.6, w - 9.2, h - 9.2, 'flags');
    yard(ctx, 25, 25, w - 30.6, h - 30.6, 'court');
    cuadros(ctx, 27, 27, w - 7.6, h - 7.6, 4.4, true, 'rgba(240,232,212,0.7)');
    ctx.strokeStyle = 'rgba(240,232,212,0.9)';
    ctx.lineWidth = 1;
    circle(ctx, 42, 42, 5);
    ctx.stroke();
    // Timber bars along the court's east edge.
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.fillRect(54, 30, 2.4, 22);
    ctx.fillStyle = BS.timber.light;
    ctx.fillRect(53, 29, 2, 22);
    ctx.fillStyle = BS.timber.dark;
    for (let y = 30; y < 51; y += 4) ctx.fillRect(52.4, y, 3.2, 0.9);
    // The west range, then the north range over it.
    const rx = gable(ctx, 5, 17, 17, w - 22, 'y', 0.45, team, 'tile', team.stripe, 4);
    const ry = gable(ctx, 5, 5, w - 10, 17, 'x', 0.45, team, 'tile', team.stripe, 4);
    // The valley where they meet.
    ctx.strokeStyle = 'rgba(14,12,10,0.55)';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(5, 22);
    ctx.lineTo(rx, ry + 4);
    ctx.lineTo(22, 22);
    ctx.stroke();
    for (let i = 0; i < 3; i++) skylight(ctx, 30 + i * 9, ry + 2.5, 4, 3, on);
    chimney(ctx, rx + 2, 44, 3.4, BS.stone, 4);
    roofBadge(ctx, team, 13, 46, 3);
  }
  if (L & LV) lamp(ctx, w - 9, h - 9, on && !!p.working, '#9ad7ff', p.t, 2);
}

/**
 * Infantry Command (round 10): the Infantry School, in the Baserri kit. A long gabled range on the
 * north side, a drill yard with an obstacle course of timber hurdles, and a firing range of three
 * targets along the south edge.
 */
function drawInfantrySchool(ctx: Ctx, w: number, h: number, team: Team, p: BuildingPose, L = ST | LV) {
  const on = !p.lowPower;
  if (L & ST) {
    plinth(ctx, 2, 2, w - 4, h - 4);
    yard(ctx, 4.6, 4.6, w - 9.2, h - 9.2, 'earth');
    // Hurdles across the yard's east half.
    for (let i = 0; i < 3; i++) {
      const x = w * 0.52 + i * 8;
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.fillRect(x + 1, h * 0.5, 1.6, 12);
      ctx.fillStyle = BS.timber.light;
      ctx.fillRect(x, h * 0.48, 1.4, 12);
      ctx.fillStyle = BS.timber.dark;
      ctx.fillRect(x - 0.6, h * 0.48 + 2, 2.6, 0.9);
      ctx.fillRect(x - 0.6, h * 0.48 + 8, 2.6, 0.9);
    }
    // The firing range: a sand berm and three targets.
    ctx.fillStyle = '#b8a272';
    ctx.fillRect(6, h - 11, w - 12, 4);
    for (let i = 0; i < 3; i++) {
      const tx = 12 + i * ((w - 24) / 2);
      ctx.fillStyle = '#efe6cf';
      circle(ctx, tx, h - 12, 2.6);
      ctx.fill();
      ctx.strokeStyle = '#b8352a';
      ctx.lineWidth = 0.8;
      circle(ctx, tx, h - 12, 1.6);
      ctx.stroke();
      ctx.fillStyle = '#b8352a';
      circle(ctx, tx, h - 12, 0.6);
      ctx.fill();
    }
    // The schoolhouse.
    const ry = gable(ctx, 5, 5, w - 10, 18, 'x', 0.45, team, 'tile', team.stripe, 4);
    for (let i = 0; i < 2; i++) skylight(ctx, 14 + i * 14, ry + 2.5, 4, 3, on);
    roofBadge(ctx, team, w - 14, ry - 3, 3);
  }
  if (L & LV) lamp(ctx, w - 8, h * 0.5 - 4, on && !!p.working, '#ffd27a', p.t, 2);
}

// ---------------------------------------------------------------------------------------------
// Dispatch: which structures are drawn by the Baserri kit, and what their static part depends on.

type StructureFn = (ctx: Ctx, w: number, h: number, team: Team, p: BuildingPose, L: number) => void;

const STRUCTURES: Record<BuildingKind, StructureFn> = {
  hq: drawHq,
  factory: drawFactory,
  power: drawPower,
  refinery: drawRefinery,
  barracks: drawBarracks,
  turret: drawTurret,
  wall: (ctx, _w, _h, team, p, L) => drawWall(ctx, team, p, L),
  techcentre: drawTechCentre,
  repairbay: drawRepairBay,
  uplink: drawUplink,
  helipad: drawHelipad,
  researchlab: drawResearchLab,
  rocketturret: drawRocketTurret,
  flakcannon: drawFlakCannon,
  strikecommand: drawStrikeCommand,
  shipyard: drawShipyard,
  protoworks: drawProtoWorks,
  battlecommand: drawBattleCommand,
  reactor: drawReactor,
  fortress: drawFortress,
  fieldyard: drawFieldYard,
  academy: drawAcademy,
  fuelwell: drawFuelWell,
  foundry: drawFoundry,
  depot: drawDepot,
  watchtower: drawWatchtower,
  quarters: drawQuarters,
  pointdefence: drawPointDefence,
  bunker: drawBunker,
  supplycache: drawSupplyCache,
  intelcentre: drawIntelCentre,
  decoy: drawDecoy,
  farm: drawFarm,
  munitions: drawMunitions,
  trainingcentre: drawTrainingCentre,
  // Air Command (round 9): drawn whole on the live layer, so nothing of them is cached.
  airfield: (ctx, w, h, team, p, L) => { if (L & LV) drawAirfield(ctx, w, h, team, p); },
  radarstation: (ctx, w, h, team, p, L) => { if (L & LV) drawRadarStation(ctx, w, h, team, p); },
  samsite: (ctx, w, h, team, p, L) => { if (L & LV) drawSamSite(ctx, w, h, team, p); },
  // Infantry Command (round 10).
  infantryschool: drawInfantrySchool,
  // Armour Command (round 11).
  armourworks: drawArmourWorks,
  // Naval Command (round 12).
  drydock: drawDryDock,
  coastalgun: drawCoastalGun,
  // Production chains (2026-12-18).
  plantation: drawPlantation,
  synthrubber: drawSynthRubber,
  kitchen: drawKitchen,
  assembly: drawAssembly,
};

/** A Sandbag Wall's look follows its damage in three bands (whole, knocked about, breached). */
function wallBand(hp: number) {
  return hp < 0.3 ? 2 : hp < 0.6 ? 1 : 0;
}

/**
 * Everything the static part of a structure depends on: its kind and side, whether its side is
 * short of power (lit windows, glowing lanterns), and for a wall its joins and damage band.
 * Animation, aim, work and the hp-driven damage are drawn live over the stamp.
 */
function structureKey(kind: BuildingKind, owner: Owner, p: BuildingPose): string {
  const base = `${kind}${owner}${p.lowPower ? 'L' : ''}`;
  return kind === 'wall' ? `${base}j${p.joins ?? 0}h${wallBand(clamp01(p.hp, 1))}` : base;
}

function staticPose(kind: BuildingKind, p: BuildingPose): BuildingPose {
  const hp = kind === 'wall' ? [1, 0.45, 0.2][wallBand(clamp01(p.hp, 1))] : 1;
  return { t: 0, rise: 1, lowPower: p.lowPower, turret: 0, sinceShot: 9, hp, working: false, joins: p.joins, ready: 0, open: 0 };
}

const GROUNDLESS = new Set<BuildingKind>(['turret', 'rocketturret', 'wall', 'flakcannon', 'pointdefence', 'fortress', 'bunker', 'decoy', 'watchtower', 'supplycache']);

/** The soft shadow a structure's plinth throws on the ground (one-tile guns and walls throw their own). */
function groundShadow(ctx: Ctx, kind: BuildingKind, w: number, h: number) {
  if (GROUNDLESS.has(kind)) return;
  ctx.fillStyle = 'rgba(0,0,0,0.13)';
  rrect(ctx, 3.5, 4.5, w, h, 4);
  ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  ctx.fillRect(4, 5, w - 3, h - 3);
}

// ---------------------------------------------------------------------------------------------
// Air Command (round 9, setup.airCommand; fireline-round9-air.md section 2): the Strike Fighter,
// the Warhawk, the Jammer and the Mobile SAM, then the Airfield, the Radar Station and the SAM Site.

/**
 * The Airfield (3x3): a short runway with its centre line and threshold bars, four parking spots, a
 * hangar with its doors and a control tower whose beacon turns while powered.
 */
function drawAirfield(ctx: Ctx, w: number, h: number, team: Team, p: BuildingPose) {
  slab(ctx, w, h);
  const on = !p.lowPower;
  // The apron.
  ctx.fillStyle = '#4a4f4c';
  rrect(ctx, 5, 5, w - 10, h - 10, 4);
  ctx.fill();
  // Runway along the bottom edge.
  ctx.fillStyle = '#2f3331';
  ctx.fillRect(6, h - 22, w - 12, 15);
  ctx.fillStyle = '#ecebe2';
  for (let x = 14; x < w - 14; x += 10) ctx.fillRect(x, h - 15, 5, 1.4);
  for (const x of [8, w - 11]) for (let k = 0; k < 4; k++) ctx.fillRect(x, h - 20 + k * 3.4, 3, 1.8);
  // Four parking circles in two rows (where the aircraft sit: padSpot in air.ts).
  ctx.strokeStyle = 'rgba(236,235,226,0.5)';
  ctx.lineWidth = 1;
  for (const [cx, cy] of [[0.85, 0.85], [2.15, 0.85], [0.85, 2.15], [2.15, 2.15]]) {
    circle(ctx, (cx / 3) * w, (cy / 3) * h - (cy > 1 ? 10 : 0), 7);
    ctx.stroke();
  }
  // Hangar in the top right: a curved roof in the team colour, doors open a crack.
  block(ctx, w - 30, 7, 22, 16, shade(ctx, w - 30, 7, 22, 16, team.light, team.main), team.dark, 3);
  ctx.strokeStyle = 'rgba(0,0,0,0.3)';
  ctx.lineWidth = 0.8;
  for (let x = w - 27; x < w - 9; x += 4) {
    ctx.beginPath();
    ctx.moveTo(x, 8);
    ctx.lineTo(x, 22);
    ctx.stroke();
  }
  // Control tower in the top left, with a turning beacon.
  block(ctx, 8, 8, 10, 10, '#9aa09c', '#5b605d', 5);
  ctx.fillStyle = 'rgba(120,200,240,0.7)';
  ctx.fillRect(9.5, 9.5, 7, 3);
  const a = p.t * (on ? 2.6 : 0);
  ctx.fillStyle = on ? '#ffe27a' : 'rgba(80,70,40,0.6)';
  circle(ctx, 13 + Math.cos(a) * 2.5, 13 + Math.sin(a) * 2.5, 1.4);
  ctx.fill();
  emblem(ctx, team, w - 19, 15, 2);
  lamp(ctx, w - 8, h - 8, on, '#7dff8a', p.t, 2);
}

/** The Radar Station (2x2): an equipment hut and a tall mast with a wide dish that sweeps while powered. */
function drawRadarStation(ctx: Ctx, w: number, h: number, team: Team, p: BuildingPose) {
  slab(ctx, w, h);
  const on = !p.lowPower;
  block(ctx, 5, h - 20, 18, 14, shade(ctx, 5, h - 20, 18, 14, team.light, team.main), team.dark, 3);
  ctx.fillStyle = 'rgba(120,200,240,0.6)';
  ctx.fillRect(8, h - 17, 5, 2);
  const cx = w / 2 + 6;
  const cy = h / 2 - 4;
  // Mast and the sweep's pale wedge.
  ctx.fillStyle = '#3a3f40';
  circle(ctx, cx, cy, 4);
  ctx.fill();
  const a = p.t * (on ? 1.8 : 0);
  if (on) {
    ctx.fillStyle = 'rgba(140,230,170,0.12)';
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, 22, a - 0.5, a);
    ctx.closePath();
    ctx.fill();
  }
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(a);
  ctx.fillStyle = '#d4d9db';
  ctx.beginPath();
  ctx.ellipse(0, 0, 3, 12, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.5)';
  ctx.lineWidth = 0.7;
  ctx.stroke();
  ctx.fillStyle = '#7a8285';
  ctx.fillRect(-1, -11, 2, 22);
  ctx.restore();
  emblem(ctx, team, 14, h - 13, 1.5);
  lamp(ctx, w - 6, h - 6, on, '#5ad0ff', p.t, 3, true);
}

/** The SAM Site (2x2): a sandbagged pit, a turning launcher of four large missiles and a guidance radar. */
function drawSamSite(ctx: Ctx, w: number, h: number, team: Team, p: BuildingPose) {
  slab(ctx, w, h);
  const on = !p.lowPower;
  const cx = w / 2;
  const cy = h / 2 + 2;
  ctx.fillStyle = '#8a7f62';
  circle(ctx, cx, cy, 18);
  ctx.fill();
  ctx.fillStyle = '#5c5440';
  circle(ctx, cx, cy, 13);
  ctx.fill();
  // Guidance radar in the corner.
  ctx.save();
  ctx.translate(w - 9, 9);
  ctx.rotate(p.t * (on ? 2.2 : 0.4));
  ctx.fillStyle = '#d4d9db';
  ctx.fillRect(-5, -1.2, 10, 2.4);
  ctx.restore();
  // The launcher, turned to its last target; a missile is missing for a moment after each launch.
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(p.turret);
  ctx.fillStyle = litGrad(ctx, p.turret, 8, team.light, team.dark);
  rrect(ctx, -7, -8, 12, 16, 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.55)';
  ctx.lineWidth = 0.9;
  ctx.stroke();
  const spent = p.sinceShot < 2.5;
  for (const [i, y] of [-6, -2, 2, 6].entries()) {
    if (spent && i === 0) continue;
    ctx.fillStyle = '#ecebe2';
    ctx.fillRect(-4, y - 1, 15, 2);
    ctx.fillStyle = '#c4462c';
    ctx.fillRect(11, y - 1, 2, 2);
  }
  if (p.sinceShot < 0.12) {
    ctx.fillStyle = 'rgba(255,200,120,0.9)';
    circle(ctx, -6, -6, 3);
    ctx.fill();
  }
  ctx.restore();
  lamp(ctx, 7, h - 7, on, '#ff6a4a', p.t, 2, true);
}

// Helpers the Air Command art (round 9) was drawn with, kept for it after the Baserri pass retired them.
function shade(ctx: Ctx, x: number, y: number, w: number, h: number, light: string, dark: string) {
  const g = ctx.createLinearGradient(x, y, x + w * 0.4, y + h);
  g.addColorStop(0, light);
  g.addColorStop(1, dark);
  return g;
}

/** A soft shadow under a rotated body: two passes, the outer one fainter. */
function bodyShadow(ctx: Ctx, ang: number, w: number, h: number, r: number, ox = 3, oy = 4) {
  ctx.save();
  ctx.translate(ox, oy);
  ctx.rotate(ang);
  ctx.fillStyle = 'rgba(0,0,0,0.14)';
  rrect(ctx, -w / 2 - 2, -h / 2 - 2, w + 4, h + 4, r + 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  rrect(ctx, -w / 2, -h / 2, w, h, r);
  ctx.fill();
  ctx.restore();
}

function slab(ctx: Ctx, w: number, h: number, inset = 2) {
  ctx.fillStyle = shade(ctx, 0, 0, w, h, ART.concreteLight, ART.concreteDark);
  rrect(ctx, inset, inset, w - inset * 2, h - inset * 2, 3);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.5)';
  ctx.lineWidth = 1;
  ctx.stroke();
  // Lit top and left lip.
  ctx.strokeStyle = 'rgba(255,255,255,0.3)';
  ctx.beginPath();
  ctx.moveTo(inset + 1.5, h - inset - 3);
  ctx.lineTo(inset + 1.5, inset + 1.5);
  ctx.lineTo(w - inset - 3, inset + 1.5);
  ctx.stroke();
  // Expansion joints and a bolt at each corner.
  ctx.strokeStyle = 'rgba(0,0,0,0.12)';
  ctx.beginPath();
  for (let i = TILE; i < w; i += TILE) {
    ctx.moveTo(i, inset);
    ctx.lineTo(i, h - inset);
  }
  for (let j = TILE; j < h; j += TILE) {
    ctx.moveTo(inset, j);
    ctx.lineTo(w - inset, j);
  }
  ctx.stroke();
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  for (const [bx, by] of [
    [inset + 3, inset + 3],
    [w - inset - 4, inset + 3],
    [inset + 3, h - inset - 4],
    [w - inset - 4, h - inset - 4],
  ])
    ctx.fillRect(bx, by, 1.4, 1.4);
}

function block(ctx: Ctx, x: number, y: number, w: number, h: number, top: string | CanvasGradient, side: string, depth = 4) {
  ctx.fillStyle = side;
  ctx.fillRect(x, y + depth, w, h);
  ctx.fillStyle = top;
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = 'rgba(0,0,0,0.4)';
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h + depth - 1);
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.beginPath();
  ctx.moveTo(x + 1.5, y + h - 1);
  ctx.lineTo(x + 1.5, y + 1.5);
  ctx.lineTo(x + w - 1.5, y + 1.5);
  ctx.stroke();
}

// =============================================================================================
// The Gaur kit: infantry, ships and aircraft (fireline-units-gaur-design.md).
//
// The same world as the Lauburu vehicles and the Baserri structures: the side's colour as one
// confident field with a crisp ink keyline, the side's `stripe` as the inline and pinstripe, the
// side's mark as a badge with an inline cut, faceted planes lit per facing through `sun`, and two
// reading distances decided inside the cached draw.

/** The Gaur neutrals, beside the vehicles' LB palette. */
const GR = {
  skin: '#c99c74',
  skinShade: '#94694a',
  beret: { main: '#25272b', dark: '#0f1012', light: '#5d636a' } as Tone,
  canvas: { main: '#6e6b57', dark: '#37352b', light: '#a7a288' } as Tone,
  butano: { main: '#ee7b1e', dark: '#8a3f08', light: '#ffc07a' } as Tone,
  signal: { main: '#e8b42a', dark: '#8a6412', light: '#ffe48a' } as Tone,
  pelota: '#55613f',
  leather: '#f1ece0',
  strap: '#3b2c1c',
  wetsuit: { main: '#2b3034', dark: '#121416', light: '#66707a' } as Tone,
  brass: '#d9a640',
  flash: '#fff1b8',
  flashHot: '#ffb04a',
  red: '#c23a2c',
  foam: '#e9f3f6',
  steel: '#e3eaee',
  haft: '#b88a55',
  hull: { main: '#2f3539', dark: '#14181a', light: '#6d777e' } as Tone,
};

/** Device pixels per unit at which a figure (in its own scaled frame) shows its close detail. */
const TFINE = 4.2;

/** A faceted body like `facet`, with the keyline width given (figures are drawn in a scaled frame). */
function gfacet(ctx: Ctx, pts: readonly Pt[], ang: number, bevel: number, k: Tone, lift: number, key: number): Pt[] {
  const inner = inset(pts, bevel);
  const n = pts.length;
  ctx.fillStyle = k.main;
  poly(ctx, pts);
  ctx.fill();
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const w = inward(pts[i], pts[j]);
    ctx.fillStyle = planeTone(k, sun(ang, -w[0], -w[1]) * 0.9 - 0.08);
    ctx.beginPath();
    ctx.moveTo(pts[i][0], pts[i][1]);
    ctx.lineTo(pts[j][0], pts[j][1]);
    ctx.lineTo(inner[j][0], inner[j][1]);
    ctx.lineTo(inner[i][0], inner[i][1]);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = lift > 0 ? mix(k.main, k.light, lift) : lift < 0 ? mix(k.main, k.dark, -lift) : k.main;
  poly(ctx, inner);
  ctx.fill();
  if (key > 0) {
    ctx.strokeStyle = LB.outline;
    ctx.lineWidth = key;
    poly(ctx, pts);
    ctx.stroke();
  }
  return inner;
}

/** A stroke with an ink keyline under it: limbs, straps, booms. */
function limb(ctx: Ctx, pts: readonly number[], w: number, colour: string, key = 0.45) {
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
  if (key > 0) {
    ctx.strokeStyle = LB.outline;
    ctx.lineWidth = w + key * 2;
    ctx.stroke();
  }
  ctx.strokeStyle = colour;
  ctx.lineWidth = w;
  ctx.stroke();
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'miter';
}

/** A disc with an optional keyline. */
function disc(ctx: Ctx, x: number, y: number, r: number, fill: string, key = 0) {
  ctx.fillStyle = fill;
  circle(ctx, x, y, r);
  ctx.fill();
  if (key > 0) {
    ctx.strokeStyle = LB.outline;
    ctx.lineWidth = key;
    ctx.stroke();
  }
}

/** The world light's direction seen in a frame turned by `ang`: where the lit rim of a disc sits. */
function litAngle(ang: number): number {
  return Math.atan2(-1, -1) - ang;
}

/**
 * A muzzle flash cut as a Gaur form: a hard four-point star with a hot wedge forward, not a soft
 * glow. Along +x from (x, y), s long.
 */
function cutFlash(ctx: Ctx, x: number, y: number, s: number) {
  ctx.fillStyle = GR.flashHot;
  ctx.beginPath();
  ctx.moveTo(x, y - s * 0.32);
  ctx.lineTo(x + s * 0.34, y - s * 0.1);
  ctx.lineTo(x + s, y);
  ctx.lineTo(x + s * 0.34, y + s * 0.1);
  ctx.lineTo(x, y + s * 0.32);
  ctx.lineTo(x + s * 0.12, y);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = GR.flash;
  ctx.beginPath();
  ctx.moveTo(x + s * 0.06, y - s * 0.16);
  ctx.lineTo(x + s * 0.62, y);
  ctx.lineTo(x + s * 0.06, y + s * 0.16);
  ctx.lineTo(x + s * 0.18, y);
  ctx.closePath();
  ctx.fill();
}

// ---- Infantry: a pictogram family ------------------------------------------------------------
//
// Every figure is the same construction, seen from above with +x forward: a hard shadow, two
// boots, the class's kit on the back, a chamfered torso in the side's colour (faceted, so its
// bevels are lit per facing) with the stripe running down both shoulders and across the yoke,
// arms in the side's colour, the class's one designed piece of kit, and the txapela as the head.

/** Every figure's torso: a chamfered block, wider across the shoulders than it is deep. */
const TORSO: Pt[] = chamfer(-1.85, -3.3, 3.6, 6.6, 1.25);
const TORSO_BROAD: Pt[] = chamfer(-2.15, -3.95, 4.15, 7.9, 1.5);

interface Fig {
  ctx: Ctx;
  team: Team;
  p: UnitPose;
  /** The facing in world space (the frame is turned by it), for the light. */
  a: number;
  firing: boolean;
  /** The instant of the shot. */
  flash: boolean;
  step: number;
  fine: boolean;
  hurt: boolean;
}

function figure(ctx: Ctx, team: Team, p: UnitPose, scale: number): Fig {
  const firing = p.firing ?? p.sinceShot < 0.15;
  return {
    ctx,
    team,
    p,
    a: p.turret,
    firing,
    flash: firing && p.sinceShot < 0.1,
    step: p.moving ? Math.sin(p.t * 16) : 0,
    fine: lod(ctx) * scale >= TFINE,
    hurt: clamp01(p.hp, 1) < 0.5,
  };
}

/** The figure's shadow, thrown down and to the right in world space; then the frame turns to face. */
function figShadow(f: Fig, body: readonly Pt[], extra = 0) {
  const { ctx } = f;
  ctx.save();
  ctx.translate(0.95, 1.35);
  ctx.rotate(f.a);
  ctx.fillStyle = 'rgba(0,0,0,0.12)';
  poly(ctx, inset(body, -0.9 - extra));
  ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.24)';
  poly(ctx, body);
  ctx.fill();
  circle(ctx, 0.3, 0, 1.8);
  ctx.fill();
  ctx.restore();
  ctx.rotate(f.a);
}

/** Two boots: striding, standing or braced for the shot. Fins, for the Sea Commando. */
function boots(f: Fig, braced: boolean, colour: string = LB.ink, fins = false) {
  const { ctx, step } = f;
  const feet: [number, number][] = braced
    ? [
        [1.7, -1.55],
        [-1.5, 1.6],
      ]
    : [
        [0.5 + step * 2.1, -1.3],
        [0.5 - step * 2.1, 1.3],
      ];
  for (const [x, y] of feet) {
    ctx.fillStyle = colour;
    if (fins) {
      poly(ctx, [
        [x + 0.9, y - 0.55],
        [x + 0.9, y + 0.55],
        [x - 2.9, y + 1.05],
        [x - 2.9, y - 1.05],
      ]);
      ctx.fill();
      ctx.strokeStyle = LB.outline;
      ctx.lineWidth = 0.3;
      ctx.stroke();
      continue;
    }
    rrect(ctx, x - 1.1, y - 0.6, 2.3, 1.2, 0.55);
    ctx.fill();
    if (f.fine) {
      ctx.fillStyle = 'rgba(255,255,255,0.18)';
      ctx.fillRect(x + 0.35, y - 0.42, 0.55, 0.3);
    }
  }
}

/**
 * The torso in the side's colour: the faceted block, the stripe down both shoulders and across
 * the yoke behind the head (the vehicles' gunwale, worn), and at close reading the belt.
 */
function torso(f: Fig, pts: readonly Pt[], k: Tone = f.team, stripe: string | null = f.team.stripe) {
  const { ctx } = f;
  const top = gfacet(ctx, pts, f.a, 0.55, k, 0.06, 0.5);
  if (!stripe) return top;
  let x0 = Infinity;
  let x1 = -Infinity;
  let y0 = Infinity;
  for (const q of top) {
    x0 = Math.min(x0, q[0]);
    x1 = Math.max(x1, q[0]);
    y0 = Math.min(y0, q[1]);
  }
  const sw = f.fine ? 0.36 : 0.5;
  const y = -y0 - 0.55;
  ctx.fillStyle = stripe;
  ctx.fillRect(x0 + 0.35, -y - sw / 2, x1 - x0 - 0.9, sw);
  ctx.fillRect(x0 + 0.35, y - sw / 2, x1 - x0 - 0.9, sw);
  ctx.fillRect(x0 + 0.35, -y, sw, y * 2);
  return top;
}

/** A sleeve from the shoulder to the hand, and the hand. */
function sleeve(f: Fig, x0: number, y0: number, x1: number, y1: number, colour?: string, w = 1.05, hand: string | null = GR.skin) {
  limb(f.ctx, [x0, y0, x1, y1], w, colour ?? mix(f.team.main, f.team.dark, 0.22), 0.32);
  if (hand) disc(f.ctx, x1, y1, 0.52, hand);
}

/**
 * The txapela: the head every figure shares. A flat disc a little wider than the head, cut into
 * two planes across the light (the half toward it lit, the other in shade), a crisp keyline and
 * the little stalk at its crown; the face peeks out in front. `slump` pushes it to one side, as a
 * beret is worn; `band` rings it (gold for the elite).
 */
function txapela(f: Fig, x: number, r: number, k: Tone = GR.beret, opts: { slump?: number; band?: string; stalk?: boolean; face?: boolean } = {}) {
  const { ctx } = f;
  const by = opts.slump ?? 0.18;
  const bx = x - 0.1;
  if (opts.face !== false) {
    disc(ctx, x + 0.5, 0, r * 0.72, GR.skin, 0.28);
    if (f.fine) disc(ctx, x + 0.5 + r * 0.58, 0, r * 0.15, GR.skinShade);
  }
  ctx.fillStyle = k.main;
  ctx.beginPath();
  ctx.ellipse(bx, by, r, r * 0.96, 0, 0, TAU);
  ctx.fill();
  // The lit plane: the half of the disc toward the light, a shade up.
  const la = litAngle(f.a);
  const c = Math.cos(la);
  const s = Math.sin(la);
  ctx.save();
  ctx.clip();
  ctx.fillStyle = mix(k.main, k.light, 0.42);
  ctx.beginPath();
  ctx.moveTo(bx - s * r * 1.2 + c * 0.12, by + c * r * 1.2 + s * 0.12);
  ctx.lineTo(bx + s * r * 1.2 + c * 0.12, by - c * r * 1.2 + s * 0.12);
  ctx.lineTo(bx + s * r * 1.2 + c * r * 1.3, by - c * r * 1.2 + s * r * 1.3);
  ctx.lineTo(bx - s * r * 1.2 + c * r * 1.3, by + c * r * 1.2 + s * r * 1.3);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = LB.outline;
  ctx.lineWidth = 0.34;
  ctx.beginPath();
  ctx.ellipse(bx, by, r, r * 0.96, 0, 0, TAU);
  ctx.stroke();
  if (opts.band) {
    ctx.strokeStyle = opts.band;
    ctx.lineWidth = r * 0.14;
    circle(ctx, bx, by, r * 0.66);
    ctx.stroke();
  }
  if (opts.stalk !== false) disc(ctx, bx, by, f.fine ? 0.2 : 0.26, k.dark);
}

/**
 * A long arm (rifle, carbine), along its own +x from (x, y) at angle `ang`: stock, receiver,
 * handguard, barrel, and the oar blade of the side's colour near the muzzle. The coarse reading is
 * one ink bar with the oar band.
 */
function longArm(f: Fig, x: number, y: number, ang: number, len: number, scope = false) {
  const { ctx, team } = f;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ang);
  ctx.fillStyle = LB.outline;
  ctx.fillRect(-0.3, -0.75, len * 0.5 + 0.3, 1.5);
  ctx.fillRect(len * 0.5, -0.5, len * 0.5 + 0.3, 1.0);
  ctx.fillStyle = LB.graphite;
  ctx.fillRect(0, -0.52, len * 0.24, 1.04);
  ctx.fillStyle = LB.ink;
  ctx.fillRect(len * 0.24, -0.5, len * 0.28, 1.0);
  ctx.fillStyle = LB.graphite;
  ctx.fillRect(len * 0.52, -0.3, len * 0.48, 0.6);
  ctx.fillStyle = team.main;
  ctx.fillRect(len - 2.0, -0.42, 0.95, 0.84);
  ctx.fillStyle = team.stripe;
  ctx.fillRect(len - 1.05, -0.42, 0.3, 0.84);
  if (f.fine) {
    ctx.fillStyle = LB.graphiteHi;
    ctx.fillRect(0, -0.52, len * 0.24, 0.26);
    ctx.fillRect(len * 0.52, -0.3, len * 0.48 - 2, 0.16);
    ctx.fillStyle = LB.ink;
    for (let i = 0; i < 3; i++) ctx.fillRect(len * 0.56 + i * 0.6, -0.3, 0.2, 0.6);
  }
  if (scope) {
    ctx.fillStyle = LB.ink;
    ctx.fillRect(len * 0.25, -0.45, len * 0.24, 0.9);
    ctx.fillStyle = LB.glass;
    ctx.fillRect(len * 0.49 - 0.35, -0.3, 0.35, 0.6);
  }
  ctx.restore();
}

/** A pack on the back: a faceted canvas block, its flap and straps at close reading. */
function pack(f: Fig, x: number, w: number, h: number, k: Tone = GR.canvas) {
  const { ctx } = f;
  gfacet(ctx, chamfer(x, -h / 2, w, h, 0.5), f.a, 0.4, k, 0, 0.36);
  if (f.fine) {
    ctx.fillStyle = 'rgba(10,12,14,0.4)';
    ctx.fillRect(x + w * 0.55, -h / 2 + 0.3, 0.2, h - 0.6);
    ctx.fillRect(x + 0.3, -h * 0.22, w * 0.5, 0.22);
    ctx.fillRect(x + 0.3, h * 0.22 - 0.22, w * 0.5, 0.22);
  }
}

/**
 * A grenade drawn as a pelota: the white leather ball with its continuous dark seam, bright on
 * every side's colour, so the grenadier reads as the figure carrying white balls.
 */
function pelota(f: Fig, x: number, y: number, r: number) {
  const { ctx } = f;
  disc(ctx, x, y, r, GR.leather, 0.3);
  ctx.strokeStyle = f.fine ? GR.pelota : 'rgba(60,64,48,0.55)';
  ctx.lineWidth = r * 0.22;
  ctx.beginPath();
  ctx.moveTo(x - r * 0.7, y - r * 0.35);
  ctx.bezierCurveTo(x - r * 0.1, y - r * 0.9, x + r * 0.1, y + r * 0.9, x + r * 0.7, y + r * 0.35);
  ctx.stroke();
}

/** The green cross, the Medic's one mark. */
function mendCross(ctx: Ctx, x: number, y: number, s: number) {
  ctx.fillStyle = LB.mender;
  ctx.fillRect(x - s * 0.3, y - s, s * 0.6, s * 2);
  ctx.fillRect(x - s, y - s * 0.3, s * 2, s * 0.6);
}

/** A field dressing on the left shoulder: what a hurt figure wears. */
function dressing(f: Fig, y = -2.9) {
  const { ctx } = f;
  ctx.fillStyle = LB.bone;
  ctx.fillRect(-0.9, y - 0.5, 1.8, 1.0);
  ctx.fillStyle = GR.red;
  ctx.fillRect(-0.25, y - 0.5, 0.5, 1.0);
}

/** A small gold lauburu: the heroes' and the General's mark. A gold stud when too small to cut. */
function goldLauburu(f: Fig, x: number, y: number, r: number) {
  const { ctx } = f;
  if (!f.fine) {
    disc(ctx, x, y, r * 0.7, GOLD, 0.2);
    return;
  }
  disc(ctx, x, y, r * 1.12, GOLD_DARK);
  ctx.fillStyle = GOLD;
  lauburu(ctx, x, y, r, 0);
}

/** A back-blast thrown out of a tube's rear, as two hard wedges. */
function backBlast(ctx: Ctx, x: number, y: number) {
  ctx.fillStyle = 'rgba(232,224,204,0.72)';
  poly(ctx, [
    [x, y - 0.7],
    [x - 4.4, y - 2.4],
    [x - 3.2, y],
    [x - 4.4, y + 2.4],
    [x, y + 0.7],
  ]);
  ctx.fill();
  ctx.fillStyle = GR.flashHot;
  poly(ctx, [
    [x, y - 0.5],
    [x - 2.2, y],
    [x, y + 0.5],
  ]);
  ctx.fill();
}

/**
 * The aizkolari's axe, carried on the right shoulder and turned by `ang`: an ash haft and a broad
 * steel head whose bit faces outward, bright enough to read at battle zoom; the hand on the haft.
 */
function aizkolariAxe(f: Fig, ang: number) {
  const { ctx } = f;
  ctx.save();
  ctx.translate(0.2, 2.5);
  ctx.rotate(ang);
  limb(ctx, [-3.4, 0.3, 5.6, 0.3], 0.62, GR.haft, 0.3);
  const head: Pt[] = [
    [3.7, -0.75],
    [5.9, -0.75],
    [6.8, 2.7],
    [2.9, 2.7],
  ];
  ctx.fillStyle = GR.steel;
  poly(ctx, head);
  ctx.fill();
  ctx.strokeStyle = LB.outline;
  ctx.lineWidth = 0.42;
  ctx.stroke();
  // The ground bit: a bright edge; the cheek in shade at close reading.
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(3.1, 2.05, 3.5, 0.45);
  if (f.fine) {
    ctx.fillStyle = 'rgba(40,48,54,0.28)';
    poly(ctx, [
      [3.7, -0.75],
      [4.6, -0.75],
      [4.2, 1.9],
      [3.2, 1.9],
    ]);
    ctx.fill();
  }
  ctx.restore();
  sleeve(f, 0.2, 2.6, 1.9, 2.8 + ang * 1.6);
}

/** Every line figure is drawn by this one function, the kit chosen by kind. */
// ---------------------------------------------------------------------------------------------
// Infantry Command (round 10, fireline-round10-infantry.md) in the Gaur kit: the Infantry School's
// five on the Gaur figure. The three weapon teams carry their second man beside them, a smaller
// Gaur figure of his own (torso in the side's colour, the stripe, the txapela), so a team reads
// apart from a lone soldier at a glance. Weapons are gunmetal blocks keyed in ink with the side's
// band and stripe near the muzzle, as on every Gaur arm; flashes are cut, not glowed.

/** The Marksman's scrim: moss, the one soldier who wears green. */
const SCRIM: Tone = { main: '#5d6b3e', dark: '#2f3820', light: '#93a160' };
/** The Shock Trooper's helmet: dark steel, the only helmet in the army, with an orange visor. */
const SHOCK_HELM: Tone = { main: '#3a3d42', dark: '#18191c', light: '#7a8088' };
const SHOCK_VISOR = '#e0782c';

function schoolTeam(kind: TrooperKind): boolean {
  return kind === 'mgteam' || kind === 'mortarteam' || kind === 'atteam';
}

/** (x, y) turned by `a` about the figure's centre: where a hand lands on a weapon carried turned. */
function turnPt(x: number, y: number, a: number): Pt {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [x * c - y * s, x * s + y * c];
}

/**
 * The weapon team's second man at (x, y) in the figure's frame: his shadow, boots, a compact
 * torso in the side's colour with the stripe, a hand reaching to (hx, hy), and his txapela.
 */
function crewmate(f: Fig, x: number, y: number, hx: number, hy: number) {
  const { ctx } = f;
  ctx.save();
  ctx.translate(x, y);
  const body = chamfer(-1.5, -2.55, 2.9, 5.1, 1.0);
  // The shadow, thrown down and to the right in world space, as figShadow throws the leader's.
  const [sx, sy] = turnPt(0.95, 1.35, -f.a);
  ctx.save();
  ctx.translate(sx, sy);
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  poly(ctx, body);
  ctx.fill();
  circle(ctx, 0.3, 0, 1.4);
  ctx.fill();
  ctx.restore();
  for (const [bx, by] of [
    [0.4 + f.step * 1.6, -1.05],
    [0.4 - f.step * 1.6, 1.05],
  ]) {
    ctx.fillStyle = LB.ink;
    rrect(ctx, bx - 0.95, by - 0.5, 1.95, 1.0, 0.45);
    ctx.fill();
  }
  torso(f, body);
  sleeve(f, 0.1, -1.95, 1.3, -1.1, undefined, 0.9);
  sleeve(f, 0.1, 1.95, hx - x, hy - y, undefined, 0.9);
  txapela(f, 0.3, 1.25);
  ctx.restore();
}

/** A mortar bomb lying along +x at (x, y): a bone teardrop, an ink nose and the fin box behind. */
function mortarBomb(f: Fig, x: number, y: number, r: number) {
  const { ctx } = f;
  ctx.fillStyle = LB.outline;
  poly(ctx, [
    [x - r * 1.9, y - r * 0.6],
    [x - r * 0.9, y - r * 0.6],
    [x - r * 0.9, y + r * 0.6],
    [x - r * 1.9, y + r * 0.6],
  ]);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(x, y, r * 1.25, r * 0.95, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = LB.bone;
  ctx.beginPath();
  ctx.ellipse(x, y, r * 1.05, r * 0.75, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = LB.ink;
  ctx.beginPath();
  ctx.ellipse(x + r * 0.85, y, r * 0.35, r * 0.4, 0, 0, TAU);
  ctx.fill();
  if (f.fine) {
    ctx.fillStyle = LB.boneShade;
    ctx.fillRect(x - r * 0.9, y, r * 1.6, r * 0.55);
  }
}

/** An anti-tank round along +x at (x, y): the bone lozenge with an ink tip, the Rocketeer's warhead grown. */
function atRound(f: Fig, x: number, y: number, s: number) {
  const { ctx } = f;
  const shape = (k: number): Pt[] => [
    [x - 1.9 * s - k, y - 0.6 * s - k],
    [x + 0.3 * s, y - 0.75 * s - k],
    [x + 1.9 * s + k, y],
    [x + 0.3 * s, y + 0.75 * s + k],
    [x - 1.9 * s - k, y + 0.6 * s + k],
  ];
  ctx.fillStyle = LB.outline;
  poly(ctx, shape(0.25));
  ctx.fill();
  ctx.fillStyle = LB.bone;
  poly(ctx, shape(0));
  ctx.fill();
  ctx.fillStyle = LB.ink;
  poly(ctx, [
    [x + 1.2 * s, y - 0.4 * s],
    [x + 1.9 * s, y],
    [x + 1.2 * s, y + 0.4 * s],
  ]);
  ctx.fill();
  if (f.fine) {
    ctx.fillStyle = LB.boneShade;
    ctx.fillRect(x - 1.9 * s, y, 2.2 * s, 0.6 * s);
  }
}

/** The School's back kit, in place of the line soldier's pack and bedroll. */
function schoolBack(f: Fig, kind: TrooperKind) {
  const { ctx } = f;
  if (kind === 'shocktrooper') {
    // Two butane-orange fuel tanks, the Shock Trooper's mark at any distance, in an ink harness.
    for (const ty of [-1.25, 1.25]) {
      ctx.fillStyle = LB.outline;
      rrect(ctx, -5.3, ty - 1.2, 3.8, 2.4, 1.15);
      ctx.fill();
      ctx.fillStyle = GR.butano.main;
      rrect(ctx, -5.05, ty - 0.95, 3.3, 1.9, 0.9);
      ctx.fill();
      ctx.fillStyle = GR.butano.light;
      ctx.fillRect(-4.6, ty - 0.7, 2.4, 0.4);
      if (f.fine) {
        ctx.fillStyle = GR.butano.dark;
        ctx.fillRect(-4.6, ty + 0.4, 2.4, 0.3);
      }
      disc(ctx, -1.6, ty, 0.45, LB.gunmetal.main, 0.25);
    }
    ctx.fillStyle = LB.ink;
    ctx.fillRect(-3.7, -2.5, 0.55, 5.0);
    return;
  }
  pack(f, -3.4, 1.9, 3.8, kind === 'marksman' ? SCRIM : GR.canvas);
  if (kind === 'marksman') {
    // The scrim's tail hanging off the pack: three ragged moss strips.
    for (const [i, c] of [
      [-1, SCRIM.light],
      [0, SCRIM.dark],
      [1, SCRIM.light],
    ] as const)
      limb(ctx, [-3.4, i * 1.1, -4.9, i * 1.5], 0.45, c, 0.2);
  } else if (kind === 'mgteam') {
    // The spare barrel strapped along the pack.
    limb(ctx, [-4.6, -2.1, -1.7, -2.6], 0.55, LB.gunmetal.main, 0.28);
    ctx.fillStyle = LB.ink;
    ctx.fillRect(-4.9, -2.45, 0.5, 0.6);
  } else if (kind === 'mortarteam') {
    // Two bombs standing in the pack, seen nose-down: bone with the ink fin box.
    for (const by of [-0.95, 0.95]) {
      disc(ctx, -2.6, by, 0.82, LB.bone, 0.3);
      disc(ctx, -2.6, by, 0.32, LB.ink);
    }
  } else if (kind === 'atteam') {
    atRound(f, -2.5, 0, 0.62);
  }
}

/** The School's arms and weapons, drawn over the torso. */
function schoolKit(f: Fig, kind: TrooperKind) {
  const { ctx, team, p, firing, flash } = f;
  if (kind === 'marksman') {
    // A long rifle with a scope, longer than any line soldier's: the marksman's silhouette.
    const len = 11.2;
    if (firing) {
      sleeve(f, 0.2, -2.6, 4.2, 1.0);
      sleeve(f, 0.2, 2.7, 1.3, 1.5);
      longArm(f, 0.3, 1.15, 0, len, true);
      disc(ctx, 4.25, 1.0, 0.52, GR.skin);
      if (flash) cutFlash(ctx, 0.3 + len, 1.15, 2.6);
    } else {
      longArm(f, -1.2, 3.0, -0.6, len * 0.8, true);
      sleeve(f, 0.2, 2.7, 0.4, 2.2);
      sleeve(f, 0.2, -2.6, 2.2, 0.2);
    }
    return;
  }
  if (kind === 'mgteam') {
    // The loader's ammunition box, and the brass belt from it into the gun's feed.
    gfacet(ctx, chamfer(0.3, -4.5, 2.4, 1.8, 0.3), f.a, 0.35, GR.canvas, 0, 0.3);
    ctx.fillStyle = LB.ink;
    ctx.fillRect(1.3, -4.5, 0.4, 1.8);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(1.9, -2.7);
    ctx.quadraticCurveTo(3.4, -1.6, 2.6, 0.5);
    ctx.strokeStyle = LB.outline;
    ctx.lineWidth = 1.1;
    ctx.stroke();
    ctx.strokeStyle = GR.brass;
    ctx.lineWidth = 0.7;
    ctx.stroke();
    ctx.lineCap = 'butt';
    const a = firing ? 0 : -0.22;
    ctx.save();
    ctx.rotate(a);
    // The bipod, splayed under the jacket.
    limb(ctx, [7.6, 1.2, 8.7, -0.9], 0.38, LB.ink, 0);
    limb(ctx, [7.6, 1.2, 8.7, 3.3], 0.38, LB.ink, 0);
    ctx.fillStyle = LB.outline;
    ctx.fillRect(0.6, 0.15, 9.7, 2.1);
    gfacet(ctx, box(0.9, 0.35, 4.0, 1.7), f.a, 0.35, LB.gunmetal, 0, 0);
    ctx.fillStyle = LB.graphite;
    ctx.fillRect(4.9, 0.55, 4.5, 1.3);
    ctx.fillStyle = LB.ink;
    if (f.fine) for (let i = 0; i < 4; i++) ctx.fillRect(6.2 + i * 0.85, 0.85, 0.4, 0.7);
    else ctx.fillRect(6.2, 1.05, 3.0, 0.3);
    ctx.fillRect(9.4, 0.7, 0.9, 1.0);
    ctx.fillRect(1.6, 0.0, 1.6, 0.45);
    ctx.fillStyle = team.main;
    ctx.fillRect(4.9, 0.55, 0.95, 1.3);
    ctx.fillStyle = team.stripe;
    ctx.fillRect(5.85, 0.55, 0.3, 1.3);
    if (f.fine) {
      ctx.fillStyle = LB.graphiteHi;
      ctx.fillRect(4.9, 0.55, 4.5, 0.22);
    }
    if (flash) cutFlash(ctx, 10.3, 1.2, 3.0);
    ctx.restore();
    const [gx, gy] = turnPt(1.4, 1.9, a);
    const [lx, ly] = turnPt(3.4, 0.6, a);
    sleeve(f, 0.2, 2.6, gx, gy);
    sleeve(f, 0.2, -2.6, lx, ly);
    return;
  }
  if (kind === 'mortarteam') {
    // The baseplate, the bipod, and the tube pitched forward, its bore toward the camera.
    disc(ctx, 4.3, 0.6, 2.1, LB.gunmetal.dark, 0.32);
    if (f.fine) disc(ctx, 4.3, 0.6, 1.5, LB.gunmetal.main);
    limb(ctx, [6.6, 0.6, 7.9, -1.1], 0.36, LB.ink, 0);
    limb(ctx, [6.6, 0.6, 7.9, 2.3], 0.36, LB.ink, 0);
    ctx.fillStyle = LB.outline;
    ctx.fillRect(3.2, -0.35, 5.0, 1.9);
    gfacet(ctx, box(3.4, -0.15, 4.6, 1.5), f.a, 0.3, LB.gunmetal, 0, 0);
    ctx.fillStyle = team.main;
    ctx.fillRect(5.2, -0.15, 0.9, 1.5);
    ctx.fillStyle = team.stripe;
    ctx.fillRect(6.1, -0.15, 0.3, 1.5);
    disc(ctx, 8.1, 0.6, 1.0, LB.ink);
    disc(ctx, 8.1, 0.6, 0.55, LB.graphite);
    ctx.fillStyle = LB.ink;
    ctx.fillRect(4.0, 1.35, 1.2, 0.8);
    if (f.fine) {
      ctx.fillStyle = LB.glass;
      ctx.fillRect(4.15, 1.5, 0.4, 0.5);
    }
    if (flash) {
      // The bomb gone: a hard bone puff over the bore and a short cut flash.
      ctx.fillStyle = 'rgba(232,224,204,0.78)';
      poly(ctx, [
        [8.1, -1.6],
        [9.9, -0.6],
        [10.4, 1.2],
        [9.2, 2.8],
        [7.2, 2.6],
        [6.6, 0.8],
      ]);
      ctx.fill();
      cutFlash(ctx, 8.4, 0.6, 2.2);
    }
    sleeve(f, 0.2, 2.6, 4.2, 2.0);
    sleeve(f, 0.2, -2.6, 4.0, -0.7);
    // The loader's bomb: held ready beside the tube, or gone down it on the shot.
    if (!firing) mortarBomb(f, 5.0, -3.4, 0.75);
    return;
  }
  if (kind === 'atteam') {
    // The recoilless tube on the shoulder: heavier than the Rocketeer's, a flared venturi behind,
    // the side's band ahead of the sight, an ochre warning band where the blast comes out.
    const a = firing ? 0 : -0.3;
    ctx.save();
    ctx.rotate(a);
    ctx.fillStyle = LB.outline;
    ctx.fillRect(-4.3, -3.85, 13.2, 3.1);
    poly(ctx, [
      [-4.0, -3.7],
      [-5.6, -4.3],
      [-5.6, -0.3],
      [-4.0, -0.9],
    ]);
    ctx.fill();
    gfacet(ctx, box(-4.0, -3.6, 12.6, 2.6), f.a, 0.45, LB.gunmetal, 0, 0);
    ctx.fillStyle = LB.graphite;
    poly(ctx, [
      [-4.1, -3.4],
      [-5.3, -3.9],
      [-5.3, -0.7],
      [-4.1, -1.2],
    ]);
    ctx.fill();
    ctx.fillStyle = LB.signal;
    ctx.fillRect(-3.2, -3.6, 0.6, 2.6);
    ctx.fillStyle = LB.ink;
    ctx.fillRect(7.9, -3.85, 0.9, 3.1);
    ctx.fillRect(0.5, -5.1, 2.2, 1.5);
    ctx.fillRect(1.6, -1.0, 1.1, 1.2);
    ctx.fillStyle = LB.glass;
    ctx.fillRect(2.1, -4.8, 0.45, 0.9);
    ctx.fillStyle = team.main;
    ctx.fillRect(4.6, -3.6, 1.2, 2.6);
    ctx.fillStyle = team.stripe;
    ctx.fillRect(5.8, -3.6, 0.35, 2.6);
    if (firing && p.sinceShot < 0.12) {
      backBlast(ctx, -5.6, -2.3);
      if (flash) cutFlash(ctx, 8.8, -2.3, 3.0);
    }
    ctx.restore();
    const [hx, hy] = turnPt(firing ? 2.3 : 2.0, -0.6, a);
    sleeve(f, 0.2, 2.6, hx, hy);
    // The loader's spare round, carried on the far side, clear of the back-blast.
    atRound(f, 1.4, 4.3, 0.7);
    return;
  }
  // The Shock Trooper: the hose from his tanks to the flame gun, the pilot light at the nozzle.
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-1.7, 1.25);
  ctx.quadraticCurveTo(0.6, 3.6, 1.7, 1.7);
  ctx.strokeStyle = LB.outline;
  ctx.lineWidth = 0.95;
  ctx.stroke();
  ctx.strokeStyle = LB.graphite;
  ctx.lineWidth = 0.5;
  ctx.stroke();
  ctx.lineCap = 'butt';
  ctx.fillStyle = LB.outline;
  ctx.fillRect(1.0, 0.75, 6.4, 1.5);
  gfacet(ctx, box(1.2, 0.95, 5.0, 1.1), f.a, 0.3, LB.gunmetal, 0, 0);
  ctx.fillStyle = GR.steel;
  ctx.fillRect(6.2, 0.9, 1.0, 1.2);
  ctx.fillStyle = team.main;
  ctx.fillRect(3.1, 0.95, 0.9, 1.1);
  ctx.fillStyle = team.stripe;
  ctx.fillRect(4.0, 0.95, 0.3, 1.1);
  if (firing && p.sinceShot < 0.12) {
    // The flame, cut as three nested wedges: butane, hot, white at the core.
    const tongue = (k: number, c: string) => {
      ctx.fillStyle = c;
      poly(ctx, [
        [7.2, 1.5 - 0.7 * k],
        [9.8, 1.5 - 2.1 * k],
        [12.4 * (0.82 + 0.18 * k), 1.5 - 1.3 * k],
        [12.9 * (0.82 + 0.18 * k), 1.5],
        [12.4 * (0.82 + 0.18 * k), 1.5 + 1.3 * k],
        [9.8, 1.5 + 2.1 * k],
        [7.2, 1.5 + 0.7 * k],
      ]);
      ctx.fill();
    };
    tongue(1, GR.butano.main);
    tongue(0.62, GR.flashHot);
    tongue(0.3, GR.flash);
  } else disc(ctx, 7.6, 1.5, firing ? 0.6 : 0.42, firing ? GR.flashHot : LB.glass, 0.22);
  sleeve(f, 0.2, 2.6, 1.9, 1.9);
  sleeve(f, 0.2, -2.6, 4.3, 0.9);
}

/** The School's heads: the Marksman's scrim, the Shock Trooper's steel helmet and visor. */
function schoolHead(f: Fig, kind: TrooperKind) {
  const { ctx } = f;
  if (kind === 'marksman') {
    for (const [i, c] of [
      [-1, SCRIM.dark],
      [0, SCRIM.light],
      [1, SCRIM.dark],
    ] as const)
      limb(ctx, [-0.6, i * 0.9, -2.3, i * 1.5], 0.42, c, 0.2);
    txapela(f, 0.4, 1.55, SCRIM, { band: SCRIM.dark });
  } else if (kind === 'shocktrooper') {
    txapela(f, 0.35, 1.75, SHOCK_HELM, { stalk: false, face: false, slump: 0 });
    ctx.fillStyle = LB.outline;
    rrect(ctx, 0.8, -1.15, 1.2, 2.3, 0.4);
    ctx.fill();
    ctx.fillStyle = SHOCK_VISOR;
    rrect(ctx, 0.98, -0.95, 0.8, 1.9, 0.3);
    ctx.fill();
    if (f.fine) {
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.fillRect(1.2, -0.85, 0.22, 0.55);
    }
  } else txapela(f, 0.4, 1.5);
}

function drawTrooper(ctx: Ctx, kind: TrooperKind, team: Team, p: UnitPose) {
  if (kind === 'spy' || kind === 'commando' || kind === 'engineer') {
    drawHeroTrooper(ctx, kind, team, p);
    return;
  }
  const S = kind === 'vanguard' ? 1.9 : 1.6;
  ctx.scale(S, S);
  const f = figure(ctx, team, p, S);
  const { firing, flash } = f;
  const sea = kind === 'seacommando';
  const rifle = kind === 'rifleman' || kind === 'vanguard' || sea;
  const school = SCHOOL_KINDS.includes(kind);
  figShadow(f, kind === 'vanguard' ? TORSO_BROAD : TORSO);
  // A weapon team's second man stands a step off, drawn first so the leader overlaps him.
  if (kind === 'mgteam') crewmate(f, -1.6, -5.0, 0.6, -3.7);
  else if (kind === 'mortarteam') crewmate(f, 1.6, -5.2, 4.4, -3.6);
  else if (kind === 'atteam') crewmate(f, -1.7, 5.0, 0.6, 4.4);
  boots(f, firing && !p.moving && (rifle || kind === 'rocketeer' || kind === 'skyhunter' || (school && kind !== 'shocktrooper')), sea ? GR.wetsuit.dark : LB.ink, sea);
  // The kit on the back.
  if (kind === 'medic') {
    gfacet(ctx, chamfer(-4.4, -2.1, 3, 4.2, 0.6), f.a, 0.45, LB.enamel, 0.3, 0.38);
    mendCross(ctx, -2.9, 0, 1.25);
  } else if (kind === 'grenadier') {
    // Three big white pelotas on the back: the grenadier's mark at battle zoom.
    for (const gy of [-1.9, 0, 1.9]) pelota(f, -2.8, gy, 1.12);
  } else if (kind === 'sapper') {
    // The charge: a butane-orange block in ink straps, the detonator coil on top.
    gfacet(ctx, chamfer(-4.9, -2.5, 3.4, 5, 0.5), f.a, 0.45, GR.butano, 0, 0.4);
    ctx.fillStyle = LB.ink;
    ctx.fillRect(-4.3, -2.5, 0.55, 5);
    ctx.fillRect(-2.7, -2.5, 0.55, 5);
    ctx.strokeStyle = LB.bone;
    ctx.lineWidth = f.fine ? 0.28 : 0.4;
    circle(ctx, -3.3, 0, 0.9);
    ctx.stroke();
  } else if (sea) {
    for (const ty of [-1.05, 1.05]) {
      disc(ctx, -2.9, ty, 1.0, LB.bone, 0.32);
      if (f.fine) disc(ctx, -2.9, ty, 0.45, LB.boneShade);
    }
  } else if (kind === 'rocketeer') {
    pack(f, -3.6, 2.1, 4.0);
    // Two spare rounds standing in the pack.
    ctx.fillStyle = LB.bone;
    for (const ry of [-0.9, 0.9]) {
      poly(ctx, [
        [-3.9, ry - 0.55],
        [-2.6, ry - 0.55],
        [-1.9, ry],
        [-2.6, ry + 0.55],
        [-3.9, ry + 0.55],
      ]);
      ctx.fill();
    }
  } else if (kind === 'skyhunter') {
    // The search dish on the back: a bone disc with an ink rim and feed, the Skyhunter's mark at
    // battle zoom (the Rocketeer carries a canvas pack with spare rounds).
    pack(f, -3.3, 1.6, 2.8, LB.chassis);
    disc(ctx, -3.1, 0, 2.15, LB.bone, 0.4);
    if (f.fine) disc(ctx, -3.1, 0, 1.4, LB.boneShade);
    disc(ctx, -3.1, 0, 0.55, LB.ink);
  } else if (school) {
    schoolBack(f, kind);
  } else {
    pack(f, -3.4, 1.9, 3.8);
    // The bedroll across the top.
    ctx.fillStyle = GR.canvas.light;
    rrect(ctx, -3.95, -2.25, 1.0, 4.5, 0.45);
    ctx.fill();
    if (f.fine) {
      ctx.fillStyle = GR.canvas.main;
      ctx.fillRect(-3.95, -0.1, 1.0, 0.2);
    }
  }
  // The torso: the side's colour, or the Sea Commando's wetsuit with the side's colour as a sash.
  if (sea) {
    torso(f, TORSO, GR.wetsuit, null);
    ctx.save();
    poly(ctx, inset(TORSO, 0.3));
    ctx.clip();
    ctx.fillStyle = team.stripe;
    poly(ctx, [
      [-3.6, -3.8],
      [0.4, -3.8],
      [3.4, 3.8],
      [-0.6, 3.8],
    ]);
    ctx.fill();
    ctx.fillStyle = team.main;
    poly(ctx, [
      [-3.1, -3.8],
      [-0.1, -3.8],
      [2.9, 3.8],
      [-0.1, 3.8],
    ]);
    ctx.fill();
    ctx.restore();
  } else if (kind === 'vanguard') {
    torso(f, TORSO_BROAD);
  } else torso(f, TORSO);
  if (kind === 'grenadier') {
    // The bandolier: a leather arc swung across the chest with three white pelotas riding on it,
    // which with the three on the back are the grenadier's mark at any distance.
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-1.7, -3.1);
    ctx.quadraticCurveTo(2.0, -0.4, 0.2, 3.2);
    ctx.strokeStyle = LB.outline;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.strokeStyle = GR.strap;
    ctx.lineWidth = 0.95;
    ctx.stroke();
    ctx.lineCap = 'butt';
    for (const [gx, gy] of [
      [-0.55, -2.3],
      [0.8, -0.5],
      [0.85, 1.6],
    ])
      pelota(f, gx, gy, 0.8);
  } else if (kind === 'medic') {
    ctx.fillStyle = LB.bone;
    ctx.fillRect(-0.9, -3.35, 1.8, 1.05);
    mendCross(ctx, 0, -2.82, 0.42);
  }
  // Arms and kit.
  if (rifle) {
    const len = sea ? 7.2 : kind === 'vanguard' ? 9.4 : 8.6;
    if (firing) {
      sleeve(f, 0.2, -2.6, 3.8, 1.0);
      sleeve(f, 0.2, 2.7, 1.3, 1.5);
      longArm(f, 0.3, 1.15, 0, len, kind === 'vanguard');
      disc(ctx, 3.85, 1.0, 0.52, GR.skin);
      if (flash) cutFlash(ctx, 0.3 + len, 1.15, 3.2);
    } else {
      longArm(f, -0.9, 2.8, -0.68, len * 0.78, kind === 'vanguard');
      sleeve(f, 0.2, 2.7, 0.4, 2.2);
      sleeve(f, 0.2, -2.6, 2.0, 0.1);
    }
  } else if (kind === 'sapper') {
    // The aizkolari's axe on the right shoulder, its bright steel head the sapper's mark; the
    // left hand sets a charge when he acts.
    aizkolariAxe(f, firing ? 0.25 : -0.1);
    if (firing && p.sinceShot >= 0.08) {
      sleeve(f, 0.2, -2.4, 2.4, -3.6);
      ctx.fillStyle = LB.butano;
      rrect(ctx, 2.0, -4.4, 1.8, 1.4, 0.25);
      ctx.fill();
      ctx.strokeStyle = LB.outline;
      ctx.lineWidth = 0.3;
      ctx.stroke();
    } else sleeve(f, 0.2, -2.4, firing ? 3.6 : 1.8, firing ? -1.8 : -0.9);
  } else if (kind === 'grenadier') {
    const charge = (x: number, y: number) => {
      if (kind === 'grenadier') {
        pelota(f, x, y, 1.25);
        return;
      }
      ctx.fillStyle = LB.butano;
      rrect(ctx, x - 0.9, y - 0.7, 1.8, 1.4, 0.25);
      ctx.fill();
      ctx.strokeStyle = LB.outline;
      ctx.lineWidth = 0.3;
      ctx.stroke();
      ctx.fillStyle = LB.ink;
      ctx.fillRect(x - 0.15, y - 0.7, 0.3, 1.4);
    };
    if (firing) {
      const thrown = p.sinceShot < 0.08;
      sleeve(f, 0.2, 2.6, 2.2, 2.4);
      if (thrown) sleeve(f, 0.2, -2.4, 3.9, -1.6);
      else {
        sleeve(f, 0.2, -2.4, 2.2, -4.3);
        charge(2.6, -5.2);
      }
    } else {
      sleeve(f, 0.2, -2.4, 1.8, -0.7);
      sleeve(f, 0.2, 2.5, 1.8, 0.8);
      charge(2.5, 0);
    }
  } else if (kind === 'medic') {
    const reach = p.moving ? 0 : 0.8;
    sleeve(f, 0.2, -2.4, 2 + reach, -1.2);
    sleeve(f, 0.2, 2.5, 2 + reach, 1.2);
    ctx.fillStyle = LB.bone;
    ctx.fillRect(2.45 + reach, -0.7, 1.4, 1.4);
    ctx.strokeStyle = LB.outline;
    ctx.lineWidth = 0.25;
    ctx.strokeRect(2.45 + reach, -0.7, 1.4, 1.4);
  } else if (kind === 'rocketeer') {
    ctx.save();
    if (!firing) ctx.rotate(-0.35);
    // The tube on the left shoulder: gunmetal, ringed near the mouth in the side's colour.
    ctx.fillStyle = LB.outline;
    ctx.fillRect(-3.9, -3.55, 10.7, 2.7);
    gfacet(ctx, box(-3.6, -3.3, 10.2, 2.2), f.a, 0.45, LB.gunmetal, 0, 0);
    ctx.fillStyle = LB.ink;
    ctx.fillRect(-4.2, -3.55, 0.9, 2.7);
    ctx.fillRect(1.2, -1.1, 1.4, 1.0);
    ctx.fillStyle = team.main;
    ctx.fillRect(4.6, -3.3, 1.1, 2.2);
    ctx.fillStyle = team.stripe;
    ctx.fillRect(5.7, -3.3, 0.35, 2.2);
    if (!firing) {
      // The warhead: a bone lozenge with an ink tip, the piece of kit that names him.
      ctx.fillStyle = LB.outline;
      poly(ctx, [
        [6.3, -3.75],
        [8.4, -3.5],
        [10.0, -2.2],
        [8.4, -0.9],
        [6.3, -0.65],
      ]);
      ctx.fill();
      ctx.fillStyle = LB.bone;
      poly(ctx, [
        [6.5, -3.5],
        [8.3, -3.25],
        [9.6, -2.2],
        [8.3, -1.15],
        [6.5, -0.9],
      ]);
      ctx.fill();
      if (f.fine) {
        ctx.fillStyle = LB.boneShade;
        ctx.fillRect(6.5, -2.2, 1.8, 1.05);
      }
      ctx.fillStyle = LB.ink;
      poly(ctx, [
        [8.9, -2.75],
        [9.6, -2.2],
        [8.9, -1.65],
      ]);
      ctx.fill();
    }
    if (firing && p.sinceShot < 0.12) {
      backBlast(ctx, -4.2, -2.2);
      if (flash) cutFlash(ctx, 6.6, -2.2, 2.6);
    }
    ctx.restore();
    sleeve(f, 0.2, 2.6, firing ? 2.4 : 1.8, firing ? -1.1 : -0.6);
  } else if (school) {
    // Infantry Command (round 10): the School's five carry their own kit on the Gaur figure.
    schoolKit(f, kind);
  } else {
    // The Skyhunter: a long bone tube raised, a sight box and the IFF cross at its head.
    ctx.save();
    if (!firing) ctx.rotate(-0.42);
    ctx.fillStyle = LB.outline;
    ctx.fillRect(-4.3, -3.55, 12.9, 2.5);
    gfacet(ctx, box(-4.0, -3.3, 12.3, 2.0), f.a, 0.4, LB.enamel, 0.35, 0);
    // The red nose cap: the missile's seeker, the other half of telling him from the Rocketeer.
    ctx.fillStyle = GR.red;
    ctx.fillRect(6.4, -3.3, 1.9, 2.0);
    ctx.fillStyle = team.main;
    ctx.fillRect(2.2, -3.3, 1.2, 2.0);
    ctx.fillStyle = team.stripe;
    ctx.fillRect(3.4, -3.3, 0.35, 2.0);
    ctx.fillStyle = LB.ink;
    ctx.fillRect(-4.6, -3.55, 0.8, 2.5);
    ctx.fillRect(0.2, -5.1, 2.6, 1.7);
    ctx.fillStyle = LB.glass;
    ctx.fillRect(2.1, -4.8, 0.5, 1.1);
    ctx.strokeStyle = LB.ink;
    ctx.lineWidth = f.fine ? 0.25 : 0.35;
    ctx.beginPath();
    ctx.moveTo(6.8, -5.0);
    ctx.lineTo(6.8, 0.4);
    ctx.moveTo(6.8, -2.3);
    ctx.lineTo(8.6, -2.3);
    ctx.stroke();
    disc(ctx, 8.5, -2.3, 0.95, firing ? '#ff6a4a' : LB.glassDeep, 0.3);
    if (f.fine) disc(ctx, 8.25, -2.55, 0.3, 'rgba(255,255,255,0.6)');
    if (firing && p.sinceShot < 0.12) backBlast(ctx, -4.6, -2.3);
    ctx.restore();
    sleeve(f, 0.2, 2.6, firing ? 2.6 : 2.0, firing ? -1.2 : -0.7);
  }
  // The head.
  if (kind === 'medic') {
    txapela(f, 0.4, 1.6, LB.enamel, { stalk: false });
    mendCross(ctx, 0.3, 0.18, 0.62);
  } else if (sea) {
    // A dive hood, the txapela's shape in neoprene, and the mask's glass at the front.
    // In the side's colour, so the side reads at any distance on all four sides.
    txapela(f, 0.35, 1.8, f.team, { stalk: false, face: false, slump: 0 });
    ctx.fillStyle = LB.outline;
    rrect(ctx, 0.75, -1.15, 1.25, 2.3, 0.4);
    ctx.fill();
    ctx.fillStyle = LB.glass;
    rrect(ctx, 0.95, -0.95, 0.85, 1.9, 0.3);
    ctx.fill();
    if (f.fine) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(1.2, -0.9, 0.25, 0.6);
    }
  } else if (kind === 'vanguard') {
    // Bone pauldrons keyed in gold on both shoulders, either side of the head: from above the head
    // hides the chest, so the shoulders carry the mark that tells the Vanguard from a Rifleman.
    for (const sy of [-1, 1]) {
      const plate = gfacet(
        ctx,
        chamfer(-1.6, sy > 0 ? 1.9 : -4.25, 2.9, 2.35, 0.7),
        f.a,
        0.35,
        { main: LB.bone, dark: LB.boneShade, light: '#ffffff' },
        0.1,
        0.4,
      );
      ctx.strokeStyle = GOLD;
      ctx.lineWidth = f.fine ? 0.3 : 0.45;
      poly(ctx, inset(plate, 0.3));
      ctx.stroke();
    }
    txapela(f, 0.4, 1.6, { main: team.dark, dark: mix(team.dark, '#000000', 0.5), light: team.main }, { band: GOLD });
  } else if (school) schoolHead(f, kind);
  else txapela(f, 0.4, 1.5);
  if (f.hurt) dressing(f);
}

/** The Spy's wide hat: the txapela grown a brim, the side's colour as its band, the gold mark. */
function spyHat(f: Fig) {
  const { ctx } = f;
  const la = litAngle(f.a);
  disc(ctx, 0.2, 0, 2.8, GR.beret.main, 0.38);
  ctx.strokeStyle = GR.beret.light;
  ctx.lineWidth = 0.45;
  ctx.beginPath();
  ctx.arc(0.2, 0, 2.45, la - 0.9, la + 0.9);
  ctx.stroke();
  ctx.strokeStyle = f.team.main;
  ctx.lineWidth = 0.55;
  circle(ctx, 0.25, 0, 1.75);
  ctx.stroke();
  disc(ctx, 0.25, 0, 1.5, GR.beret.dark);
  goldLauburu(f, 0.25, 0, 0.75);
}

/**
 * The heroes: the same construction, larger, each with the one piece of kit that names him and a
 * small gold lauburu: the Spy's long coat and wide hat, the Commando's heavy gun and slumped
 * txapela, the Engineer's hard hat, torch and butane-orange toolbox.
 */
function drawHeroTrooper(ctx: Ctx, kind: 'spy' | 'commando' | 'engineer', team: Team, p: UnitPose) {
  const sc = HERO_SCALE[kind];
  ctx.scale(sc, sc);
  const f = figure(ctx, team, p, sc);
  const { firing, flash, step } = f;
  if (kind === 'spy') {
    // The long cloak: a wedge trailing far behind the shoulders, the spy's silhouette at any
    // distance, swinging a little with the stride.
    const sw = step * 0.5;
    const tail: Pt = [-9.6, sw];
    const cloak: Pt[] = [
      [1.0, -2.7],
      [-1.4, -3.4],
      [-5.2, -2.3 + sw * 0.5],
      tail,
      [-5.2, 2.3 + sw * 0.5],
      [-1.4, 3.4],
      [1.0, 2.7],
    ];
    figShadow(f, cloak);
    boots(f, false, '#1b1c20');
    ctx.fillStyle = team.main;
    poly(ctx, cloak);
    ctx.fill();
    // The cloak's two planes, split along its spine: the half away from the light in the side's dark.
    ctx.fillStyle = sun(f.a, 0, 1) > 0 ? mix(team.main, team.light, 0.25) : team.dark;
    poly(ctx, [[1.0, 0], [1.0, 2.7], [-1.4, 3.4], [-5.2, 2.3 + sw * 0.5], tail]);
    ctx.fill();
    ctx.strokeStyle = LB.outline;
    ctx.lineWidth = 0.42;
    poly(ctx, cloak);
    ctx.stroke();
    // The hem inline in the stripe.
    ctx.strokeStyle = team.stripe;
    ctx.lineWidth = f.fine ? 0.24 : 0.34;
    poly(ctx, inset(cw(cloak), 0.5));
    ctx.stroke();
    // The shoulders in the side's dark, a collar for the hat to sit in.
    gfacet(ctx, chamfer(-1.5, -2.6, 2.6, 5.2, 1.0), f.a, 0.4, { main: team.dark, dark: mix(team.dark, '#000000', 0.5), light: team.main }, 0.05, 0.38);
    if (firing) {
      sleeve(f, 0.2, 1.8, 3.6, 0.6, team.dark, 0.9);
      ctx.fillStyle = LB.ink;
      ctx.fillRect(3.4, 0.25, 2.2, 0.8);
      disc(ctx, 3.5, 0.65, 0.5, GR.skin);
      if (flash) cutFlash(ctx, 5.6, 0.65, 2.4);
    }
    spyHat(f);
  } else if (kind === 'commando') {
    figShadow(f, TORSO_BROAD);
    boots(f, firing && !p.moving, '#1d2018');
    pack(f, -3.9, 2.0, 4.6);
    torso(f, TORSO_BROAD);
    // The bandolier, brass rounds along it.
    limb(ctx, [-2.0, -3.6, 1.6, 3.6], 0.95, GR.strap, 0.22);
    ctx.fillStyle = GR.brass;
    for (let i = 0; i < 6; i++) {
      const q = 0.1 + i * 0.16;
      ctx.fillRect(-2.0 + 3.6 * q - 0.3, -3.6 + 7.2 * q - 0.3, 0.6, 0.6);
    }
    // The heavy gun: level and blazing when firing, carried low across the body otherwise.
    ctx.save();
    if (!firing) {
      ctx.translate(0.4, 0.6);
      ctx.rotate(-0.55);
    }
    sleeve(f, 0, -3.3, 3.8, 0.9, undefined, 1.25, null);
    sleeve(f, 0, 3.3, 1.4, 2.2, undefined, 1.25);
    ctx.fillStyle = LB.outline;
    ctx.fillRect(-0.1, 0.4, 11.1, 2.6);
    ctx.fillStyle = LB.ink;
    ctx.fillRect(0.2, 0.7, 6.4, 2.0);
    ctx.fillStyle = LB.graphite;
    ctx.fillRect(6.4, 1.05, 4.3, 1.3);
    ctx.fillStyle = team.main;
    ctx.fillRect(8.6, 1.05, 1.0, 1.3);
    ctx.fillStyle = team.stripe;
    ctx.fillRect(9.6, 1.05, 0.3, 1.3);
    if (f.fine) {
      ctx.fillStyle = 'rgba(255,255,255,0.3)';
      for (let i = 0; i < 3; i++) ctx.fillRect(6.7 + i * 0.6, 1.2, 0.3, 0.3);
      ctx.fillStyle = LB.graphiteHi;
      ctx.fillRect(0.2, 0.7, 6.4, 0.3);
    }
    gfacet(ctx, box(1.6, 2.7, 2.3, 1.8), f.a, 0.3, GR.canvas, 0, 0.3);
    ctx.fillStyle = GR.brass;
    ctx.fillRect(2.2, 2.45, 0.5, 0.5);
    ctx.fillRect(2.9, 2.45, 0.5, 0.5);
    disc(ctx, 3.8, 0.9, 0.55, GR.skin);
    if (flash) cutFlash(ctx, 10.8, 1.75, 3.6);
    ctx.restore();
    // The txapela slumped to the side, the gold lauburu on it.
    txapela(f, 0.5, 1.75, GR.beret, { slump: -0.5 });
    goldLauburu(f, 0.05, -0.75, 0.62);
  } else {
    figShadow(f, TORSO);
    boots(f, false, '#20283a');
    // The toolbox: signal yellow like the hard hat, so the engineer is the yellow block (the
    // sapper is the orange one), an ink handle.
    gfacet(ctx, chamfer(-0.9, 2.9, 3.8, 2.4, 0.4), f.a, 0.35, GR.signal, 0, 0.35);
    ctx.fillStyle = LB.ink;
    ctx.fillRect(0.3, 2.75, 1.4, 0.45);
    torso(f, TORSO, team, null);
    // The reflective bands of the work vest: the stripe, as two bands down the back.
    ctx.fillStyle = team.stripe;
    ctx.fillRect(-1.25, -2.9, 0.42, 5.8);
    ctx.fillRect(-0.25, -3.05, 0.42, 6.1);
    const reach = p.repairing ? 3.3 : 2.3;
    sleeve(f, 0.2, 2.6, 1.0, 3.1);
    sleeve(f, 0.2, -2.6, reach, -1.6, undefined, 1.05, null);
    limb(ctx, [reach - 0.1, -1.6, p.repairing ? 5.6 : 4.4, -1.4], 0.6, LB.graphite, 0.25);
    disc(ctx, reach, -1.6, 0.5, GR.skin);
    // The hard hat: the txapela's form in signal yellow, a ridge across it, the gold mark.
    txapela(f, 0.4, 2.0, GR.signal, { slump: 0, stalk: false });
    ctx.fillStyle = GR.signal.dark;
    ctx.fillRect(-1.5, -0.22, 3.3, 0.44);
    goldLauburu(f, -0.35, 0.85, 0.48);
  }
  if (f.hurt) dressing(f, -2.6);
}

/** The Sapper: his own stamp, the Grenadier's stance with a demolition charge for the pelotas. */
function drawSapper(ctx: Ctx, owner: Owner, team: Team, p: UnitPose) {
  drawTrooperCached(ctx, 'sapper', owner, team, p);
}

/** The Vanguard: the rifleman's frame in heavier kit, a gunmetal plastron, a gold-banded txapela. */
function drawVanguard(ctx: Ctx, owner: Owner, team: Team, p: UnitPose) {
  drawTrooperCached(ctx, 'vanguard', owner, team, p);
}

/** The Sea Commando: a wetsuit with the side's colour as a sash, a dive hood and mask, fins and tanks. */
function drawSeaCommando(ctx: Ctx, owner: Owner, team: Team, p: UnitPose) {
  drawTrooperCached(ctx, 'seacommando', owner, team, p);
}

/**
 * The field General: a long greatcoat of the side's dark colour, the side's colour on the
 * shoulders, gold epaulettes and aiguillette, and the champion's txapela, wide and black with a
 * gold band and the gold lauburu. A pistol drawn when firing. One per side at most, so it is drawn
 * live rather than stamped.
 */
function drawGeneral(ctx: Ctx, team: Team, p: UnitPose) {
  const hp = clamp01(p.hp, 1);
  ctx.save();
  ctx.scale(1.8, 1.8);
  const f = figure(ctx, team, p, 1.8);
  f.step = p.moving ? Math.sin(p.t * 14) : 0;
  const coat: Pt[] = [
    [1.6, -3.4],
    [1.6, 3.4],
    [-4.6, 3.95],
    [-5.5, 2.2],
    [-5.5, -2.2],
    [-4.6, -3.95],
  ];
  figShadow(f, coat);
  boots(f, false, LB.ink);
  gfacet(ctx, coat, f.a, 0.5, { main: team.dark, dark: mix(team.dark, '#000000', 0.55), light: team.main }, 0, 0.42);
  // The vent, and the stripe down it.
  ctx.fillStyle = team.stripe;
  ctx.fillRect(-5.15, -2.0, f.fine ? 0.22 : 0.32, 4.0);
  ctx.fillStyle = LB.outline;
  ctx.fillRect(-5.5, -0.12, 1.4, 0.24);
  gfacet(ctx, chamfer(-1.8, -3.55, 3.6, 7.1, 1.3), f.a, 0.5, team, 0.08, 0.42);
  // Gold epaulettes and the aiguillette.
  for (const sy of [-1, 1]) {
    ctx.fillStyle = GOLD_DARK;
    rrect(ctx, -1.1, sy * 3.25 - 0.7, 2.2, 1.4, 0.4);
    ctx.fill();
    ctx.fillStyle = GOLD;
    rrect(ctx, -0.9, sy * 3.25 - 0.5, 1.8, 1.0, 0.35);
    ctx.fill();
  }
  limb(ctx, [-1.4, -2.7, 0.2, -0.4, 1.3, 2.4], 0.45, GOLD, 0.15);
  if (f.firing) {
    sleeve(f, 0.4, 2.4, 4.4, 1.2, undefined, 1.1, LB.bone);
    ctx.fillStyle = LB.ink;
    ctx.fillRect(4.6, 0.8, 2.2, 0.8);
    if (f.flash) cutFlash(ctx, 6.8, 1.2, 2.4);
  } else sleeve(f, 0.2, 2.6, 1.8, 3.4, undefined, 1.1, LB.bone);
  sleeve(f, 0.2, -2.6, 1.4, -3.4, undefined, 1.1, LB.bone);
  // The champion's txapela: wide, black, a gold band, the gold lauburu at its crown.
  txapela(f, 0.35, 2.15, GR.beret, { band: GOLD, stalk: false, slump: 0.12 });
  // The lauburu cut into the txapela itself, filling it: the head alone names the General.
  disc(ctx, 0.25, 0.12, 1.55, GOLD_DARK);
  ctx.fillStyle = GOLD;
  lauburu(ctx, 0.25, 0.12, 1.4, 0);
  ctx.restore();
  if (hp < 0.25) sparks(ctx, 0, -2, p.t, 2, 3);
}

// ---- Ships: trainera hulls --------------------------------------------------------------------
//
// Every hull is a racing trainera seen from above: the deck in the side's colour as one field, the
// freeboard as bevel planes lit per facing, a stripe gunwale all the way round and a stripe band
// across the bow, the catalogue number set across the foredeck. Upperworks are enamel (the Fagor
// white of the vehicles' logistics bodies), funnels wear the side's colour as a shipping line's
// band, turrets are the side's colour lifted, like a tank's over its hull. The hull, its deck and
// upperworks are stamped from the sprite cache per facing; turrets, the wake, flashes and the
// sonar's pulse are drawn live.

/** Each ship's catalogue number (the 6x family: hulls). */
const SHIP_NO: Record<ShipKind, string> = { gunboat: '62', landingcraft: '64', submarine: '66', destroyer: '67', battleship: '69', /* Naval Command (round 12) */ minesweeper: '71', frigate: '73', cruiser: '75', /* round two */ aircraftcarrier: '79' };

/** A hull's plan, nose along +x, clockwise on screen: a trainera's fine bow, or a blunt ramp bow. */
function hullPlan(kind: ShipKind): Pt[] {
  const [L, B] = SHIP_SIZE[kind];
  const h = B / 2;
  if (kind === 'landingcraft') {
    return [
      [-L / 2, -h + 0.9],
      [-L / 2 + 0.9, -h],
      [L / 2 - 3, -h],
      [L / 2, -h + 1.6],
      [L / 2, h - 1.6],
      [L / 2 - 3, h],
      [-L / 2 + 0.9, h],
      [-L / 2, h - 0.9],
    ];
  }
  if (kind === 'submarine') {
    const pts: Pt[] = [];
    for (let i = 0; i < 16; i++) {
      const a = Math.PI + (i / 16) * TAU;
      const c = Math.cos(a);
      // A cigar: blunt at the bow, drawn fine to the screw.
      const x = c * (c > 0 ? L * 0.5 : L * 0.5);
      const y = Math.sin(a) * h * (c > 0 ? 1 : 0.55 + 0.45 * Math.pow(1 + c, 0.6));
      pts.push([x, y]);
    }
    return pts;
  }
  return [
    [-L / 2, -h + 0.9],
    [-L / 2 + 1.1, -h],
    [L / 2 - L * 0.32, -h],
    [L / 2 - L * 0.13, -h * 0.66],
    [L / 2, 0],
    [L / 2 - L * 0.13, h * 0.66],
    [L / 2 - L * 0.32, h],
    [-L / 2 + 1.1, h],
    [-L / 2, h - 0.9],
  ];
}
const HULL_PLANS = {} as Record<ShipKind, Pt[]>;
for (const k of Object.keys(SHIP_SIZE) as ShipKind[]) HULL_PLANS[k] = hullPlan(k);

/** An enamel deckhouse: a faceted white block with a band of glazing on its forward face. */
function deckhouse(ctx: Ctx, a: number, x: number, w: number, hw: number, glaze = true, k: Tone = LB.enamel) {
  const fine = lod(ctx) >= FINE;
  gfacet(ctx, chamfer(x, -hw, w, hw * 2, Math.min(0.8, hw * 0.4)), a, 0.55, k, 0.2, fine ? 0.4 : 0.55);
  if (glaze) {
    ctx.fillStyle = LB.glassDeep;
    ctx.fillRect(x + w - 1.25, -hw + 0.8, 0.6, hw * 2 - 1.6);
    if (fine) {
      ctx.fillStyle = LB.glass;
      ctx.beginPath();
      for (let y = -hw + 0.95; y < hw - 0.9; y += 0.8) ctx.rect(x + w - 1.15, y, 0.4, 0.5);
      ctx.fill();
    }
  }
}

/** A funnel: an ink-topped stack ringed with the side's colour and the stripe, a shipping line's band. */
function funnel(ctx: Ctx, a: number, team: Team, x: number, rx: number, ry: number) {
  const la = litAngle(a);
  ctx.fillStyle = LB.outline;
  ctx.beginPath();
  ctx.ellipse(x, 0, rx + 0.35, ry + 0.35, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = team.main;
  ctx.beginPath();
  ctx.ellipse(x, 0, rx, ry, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = team.stripe;
  ctx.lineWidth = Math.min(rx, ry) * 0.22;
  ctx.beginPath();
  ctx.ellipse(x, 0, rx * 0.74, ry * 0.74, 0, 0, TAU);
  ctx.stroke();
  ctx.fillStyle = LB.ink;
  ctx.beginPath();
  ctx.ellipse(x, 0, rx * 0.52, ry * 0.52, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.3)';
  ctx.lineWidth = Math.min(rx, ry) * 0.18;
  ctx.beginPath();
  ctx.ellipse(x, 0, rx * 0.9, ry * 0.9, 0, la - 0.9, la + 0.9);
  ctx.stroke();
}

/** A mast seen from above: a yard across, a lamp at its truck. */
function mast(ctx: Ctx, x: number, yard: number) {
  ctx.strokeStyle = LB.ink;
  ctx.lineWidth = 0.45;
  ctx.beginPath();
  ctx.moveTo(x, -yard);
  ctx.lineTo(x, yard);
  ctx.moveTo(x - 1.2, 0);
  ctx.lineTo(x + 0.6, 0);
  ctx.stroke();
  disc(ctx, x, 0, 0.55, LB.graphite, 0.2);
}

/** The static hull: shadow, boot-topping, the faceted deck in the side's colour, gunwale, band and number. */
function shipHull(ctx: Ctx, kind: ShipKind, team: Team, a: number, cargo: number) {
  const [L, B] = SHIP_SIZE[kind];
  const plan = HULL_PLANS[kind];
  const fine = lod(ctx) >= FINE;
  const sub = kind === 'submarine';
  // The shadow on the water, offset in world space, and the dark boot-topping at the waterline.
  ctx.save();
  ctx.rotate(-a);
  ctx.translate(1.4, 2);
  ctx.rotate(a);
  ctx.fillStyle = 'rgba(0,18,28,0.32)';
  poly(ctx, inset(plan, -0.8));
  ctx.fill();
  ctx.restore();
  ctx.fillStyle = 'rgba(6,14,18,0.75)';
  poly(ctx, inset(plan, -0.55));
  ctx.fill();
  const tone: Tone = sub ? GR.hull : team;
  const deck = gfacet(ctx, plan, a, sub ? 1.2 : B > 10 ? 1.3 : 1.0, tone, sub ? 0 : HULL_LIFT, fine ? 0.5 : 0.7);
  if (sub) return deck;
  // The gunwale, all the way round, and the band across the bow.
  ctx.strokeStyle = team.stripe;
  ctx.lineWidth = fine ? 0.45 : 0.6;
  poly(ctx, inset(deck, 0.45));
  ctx.stroke();
  const bandX = kind === 'landingcraft' ? L / 2 - 4.6 : L / 2 - L * 0.3;
  ctx.fillStyle = team.stripe;
  ctx.fillRect(bandX, -B / 2 + 1.0, fine ? 0.55 : 0.75, B - 2.0);
  if (fine) {
    // Deck planking: hairlines along the length, every fourth a little darker.
    ctx.strokeStyle = 'rgba(10,12,14,0.16)';
    ctx.lineWidth = 0.18;
    ctx.beginPath();
    for (let y = -B / 2 + 1.8; y < B / 2 - 1.6; y += 0.9) {
      ctx.moveTo(-L / 2 + 1.6, y);
      ctx.lineTo(bandX - 0.3, y);
    }
    ctx.stroke();
  }
  return deck;
}

/** A deck gun's barbette: the dark ring the turret turns on (static). */
function barbette(ctx: Ctx, x: number, r: number) {
  ctx.fillStyle = 'rgba(10,12,14,0.55)';
  circle(ctx, x, 0, r + 0.5);
  ctx.fill();
}

/** A turret, live: barrels with the oar blade and recoil, then the faceted head in the side's colour. */
function shipTurret(ctx: Ctx, team: Team, hullA: number, x: number, r: number, rel: number, len: number, n: number, kick: number, flash: boolean) {
  const a = hullA + rel;
  const fine = lod(ctx) >= FINE;
  ctx.save();
  ctx.translate(x, 0);
  ctx.rotate(rel);
  const w = r * (n > 2 ? 0.28 : n > 1 ? 0.34 : 0.42);
  const up = sun(a, 0, -1) > 0;
  for (let i = 0; i < n; i++) {
    const off = n === 1 ? 0 : (i - (n - 1) / 2) * w * 1.65;
    const x0 = r * 0.4 - kick;
    ctx.fillStyle = LB.outline;
    ctx.fillRect(x0, off - w / 2 - 0.25, len + 0.25, w + 0.5);
    ctx.fillStyle = LB.graphite;
    ctx.fillRect(x0, off - w / 2, len, w);
    ctx.fillStyle = up ? LB.graphiteHi : LB.graphiteLo;
    ctx.fillRect(x0, up ? off - w / 2 : off + w / 2 - w * 0.35, len, w * 0.35);
    ctx.fillStyle = team.main;
    ctx.fillRect(x0 + len - 1.9, off - w / 2, 1.0, w);
    ctx.fillStyle = team.stripe;
    ctx.fillRect(x0 + len - 0.9, off - w / 2, 0.3, w);
    if (flash) cutFlash(ctx, x0 + len, off, 2.4 + r * 0.5);
  }
  const head: Pt[] = [
    [-r * 0.95, -r * 0.72],
    [r * 0.3, -r * 0.86],
    [r * 0.98, -r * 0.4],
    [r * 0.98, r * 0.4],
    [r * 0.3, r * 0.86],
    [-r * 0.95, r * 0.72],
  ];
  turretShadow(ctx, a, head, 0.9);
  const top = gfacet(ctx, head, a, Math.min(0.75, r * 0.25), team, TURRET_LIFT, fine ? 0.45 : 0.6);
  if (r > 2.2) {
    ctx.fillStyle = team.stripe;
    ctx.fillRect(top[0][0] + 0.25, -r * 0.45, 0.4, r * 0.9);
  }
  if (fine) {
    ctx.fillStyle = LB.ink;
    ctx.fillRect(-r * 0.75, -r * 0.95, r * 0.35, r * 1.9);
    hatch(ctx, a, -r * 0.2, r * 0.32, r * 0.24, mix(team.main, team.dark, 0.3));
  }
  ctx.restore();
}

/** The foam's two cut bands, nearest the hull first: flat fills, cheap and in the planar language. */
const FOAM_BANDS = ['rgba(233,243,246,0.5)', 'rgba(233,243,246,0.24)'];

/**
 * A ship's wake along +x, cut like the rest of the Gaur world into flat planes rather than soft
 * gradients: the Kelvin wedge's two blades and the screw's white water in two stepped bands of
 * foam (one path per band for both blades), the bow wave, and the churn's chevrons riding back
 * from the screws as two paths, the near ones brighter. A pure function of `t`; no gradient is
 * built and at most five paths are filled or stroked per ship.
 */
function wake(ctx: Ctx, L: number, B: number, t: number, sub: boolean) {
  const flick = Math.sin(t * 9) * 0.5;
  // The Kelvin wedge: the inner edge from the bow shoulder, the outer a little wider, both
  // running out behind the stern; cut at two stations along x into bands.
  const xs = [L * 0.26, -L * 0.24, -L * 0.85];
  const inner = (x: number) => B * 0.4 + ((L * 0.32 - x) / (L * 1.37)) * (B * 0.85 + flick);
  const outer = (x: number) => B * 0.5 + 0.6 + ((L * 0.2 - x) / (L * 1.25)) * (B * 0.75 + 1.0 + flick);
  const ww = [-L / 2 + 0.5, -L / 2 - L * 0.22, -L / 2 - L * 0.48];
  const wy = (x: number) => B * 0.32 + ((-L / 2 + 0.5 - x) / (L * 0.55 + 0.5)) * B * 0.23;
  for (let k = 0; k < 2; k++) {
    ctx.fillStyle = FOAM_BANDS[k];
    ctx.beginPath();
    const a = xs[k];
    const b = xs[k + 1];
    for (const s of [-1, 1]) {
      ctx.moveTo(a, s * inner(a));
      ctx.lineTo(b, s * inner(b));
      ctx.lineTo(b, s * outer(b));
      ctx.lineTo(a, s * outer(a));
      ctx.closePath();
    }
    // The screw's white water behind the transom, in the same band.
    const c = ww[k];
    const d = ww[k + 1];
    ctx.moveTo(c, -wy(c));
    ctx.lineTo(d, -wy(d));
    ctx.lineTo(d, wy(d));
    ctx.lineTo(c, wy(c));
    ctx.closePath();
    ctx.fill();
  }
  // The bow wave.
  ctx.fillStyle = 'rgba(233,243,246,0.55)';
  ctx.beginPath();
  ctx.moveTo(L / 2 + 1.3, 0);
  ctx.lineTo(L / 2 - L * 0.12, -B * 0.5 - 0.7);
  ctx.lineTo(L / 2 - L * 0.08, 0);
  ctx.lineTo(L / 2 - L * 0.12, B * 0.5 + 0.7);
  ctx.closePath();
  if (sub) ctx.ellipse(6.5, 0, 1.4, 2.2, 0, 0, TAU);
  ctx.fill();
  // The churn: four chevrons riding back from the screws, the near two brighter.
  ctx.strokeStyle = GR.foam;
  ctx.lineWidth = 0.8;
  for (const near of [true, false]) {
    ctx.beginPath();
    for (let i = 0; i < 4; i++) {
      const q = frac(t * 1.6 + i / 4);
      if (q < 0.5 !== near) continue;
      const x = -L / 2 - 1 - q * L * 0.45;
      const w = B * (0.2 + q * 0.3);
      ctx.moveTo(x - 1.2, -w);
      ctx.lineTo(x + 0.6, 0);
      ctx.lineTo(x - 1.2, w);
    }
    alpha(ctx, near ? 0.5 : 0.2);
    ctx.stroke();
  }
  alpha(ctx, 1);
}

/** Each kind's deck and upperworks: everything that does not turn. */
function shipDeck(ctx: Ctx, kind: ShipKind, team: Team, a: number, cargo: number) {
  const [L, B] = SHIP_SIZE[kind];
  const fine = lod(ctx) >= FINE;
  const no = SHIP_NO[kind];
  if (kind === 'gunboat') {
    barbette(ctx, 6.5, 1.8);
    deckhouse(ctx, a, -4.2, 6.6, 2.2);
    insignia(ctx, team, -1.6, 0, 1.15);
    mast(ctx, -5.6, 1.6);
    numeral(ctx, no, -8.4, 0, 2.2, team.stripe, Math.PI / 2);
    if (fine) {
      // Two life rings on the deckhouse's flanks, bone and red, and the stern's mooring bitts.
      for (const s of [-1, 1]) {
        ctx.strokeStyle = LB.bone;
        ctx.lineWidth = 0.35;
        circle(ctx, -2.4, s * 2.75, 0.45);
        ctx.stroke();
      }
      ctx.fillStyle = LB.ink;
      ctx.fillRect(-10.2, -1.6, 0.6, 0.6);
      ctx.fillRect(-10.2, 1.0, 0.6, 0.6);
    }
  } else if (kind === 'landingcraft') {
    // The ramp: a gunmetal plate at the bow, ruled across like a frontón floor.
    gfacet(ctx, box(L / 2 - 3.2, -B / 2 + 1.3, 2.6, B - 2.6), a, 0.45, LB.gunmetal, 0.15, 0.45);
    ctx.fillStyle = LB.signal;
    ctx.beginPath();
    for (let i = 0; i <= 8; i++) {
      const y = -B / 2 + 1.7 + ((B - 3.4) * i) / 8;
      ctx.rect(L / 2 - (i % 4 === 0 ? 3.0 : 2.3), y - 0.12, i % 4 === 0 ? 2.2 : 1.5, 0.24);
    }
    ctx.fill();
    // The well: an ink floor, the seats as places for six figures who fill it as troops board.
    ctx.fillStyle = LB.ink;
    rrect(ctx, -6.8, -B / 2 + 2.0, 16.6, B - 4.0, 0.8);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    for (let i = 1; i < 3; i++) ctx.fillRect(-6.8 + i * 5.53, -B / 2 + 2.0, 0.25, B - 4);
    const filled = Math.round(clamp01(cargo, 0) * 6);
    for (let i = 0; i < 6; i++) {
      const sx = -4.0 + (i % 3) * 5.5;
      const sy = i < 3 ? -2.0 : 2.0;
      if (i < filled) {
        ctx.fillStyle = team.main;
        rrect(ctx, sx - 1.0, sy - 1.6, 2.0, 3.2, 0.7);
        ctx.fill();
        ctx.fillStyle = team.stripe;
        ctx.fillRect(sx - 0.95, sy - 0.2, 0.45, 0.4);
        disc(ctx, sx + 0.2, sy, 0.95, GR.beret.main, 0.25);
      } else {
        ctx.fillStyle = 'rgba(120,128,132,0.35)';
        ctx.fillRect(sx - 0.9, sy - 1.3, 1.8, 2.6);
      }
    }
    deckhouse(ctx, a, -L / 2 + 1.4, 5.2, 3.0);
    insignia(ctx, team, -L / 2 + 3.4, 0, 1.3);
    numeral(ctx, no, L / 2 - 6.0, 0, 2.0, team.stripe, Math.PI / 2);
  } else if (kind === 'submarine') {
    // The casing along the spine in the side's colour, stripe-edged: the trainera's band on a black hull.
    const cx0 = -L / 2 + 4.5;
    const cx1 = L / 2 - 3.5;
    ctx.fillStyle = team.stripe;
    rrect(ctx, cx0 - 0.4, -1.75, cx1 - cx0 + 0.8, 3.5, 1.4);
    ctx.fill();
    ctx.fillStyle = team.main;
    rrect(ctx, cx0, -1.35, cx1 - cx0, 2.7, 1.1);
    ctx.fill();
    if (fine) {
      ctx.fillStyle = 'rgba(10,12,14,0.35)';
      ctx.beginPath();
      for (let x = cx0 + 1.5; x < cx1 - 1; x += 1.6) ctx.rect(x, -1.1, 0.18, 2.2);
      ctx.fill();
      // Missile hatches abaft the sail.
      for (let i = 0; i < 3; i++) for (const s of [-1, 1]) disc(ctx, -2.2 - i * 2.1, s * 0.6, 0.45, mix(team.main, team.dark, 0.4));
    }
    // The stern planes and rudder: a cross at the screw.
    ctx.fillStyle = GR.hull.main;
    poly(ctx, [
      [-L / 2 + 2.6, -0.4],
      [-L / 2 + 0.6, -B / 2 - 1.3],
      [-L / 2 - 0.4, -B / 2 - 1.3],
      [-L / 2 + 0.4, -0.4],
      [-L / 2 + 0.4, 0.4],
      [-L / 2 - 0.4, B / 2 + 1.3],
      [-L / 2 + 0.6, B / 2 + 1.3],
      [-L / 2 + 2.6, 0.4],
    ]);
    ctx.fill();
    ctx.strokeStyle = LB.outline;
    ctx.lineWidth = 0.4;
    ctx.stroke();
    // The sail: a faceted gunmetal fin with its own planes, the number on it, periscopes.
    gfacet(
      ctx,
      [
        [2.2, -1.2],
        [6.4, -1.0],
        [7.6, 0],
        [6.4, 1.0],
        [2.2, 1.2],
      ],
      a,
      0.5,
      LB.gunmetal,
      0.1,
      fine ? 0.4 : 0.55,
    );
    ctx.fillStyle = GR.hull.dark;
    ctx.fillRect(5.0, -2.6, 1.2, 5.2);
    numeral(ctx, no, 3.7, 0, 1.6, team.stripe, Math.PI / 2);
    disc(ctx, 6.6, -0.35, 0.35, LB.ink);
    disc(ctx, 6.0, 0.35, 0.3, LB.ink);
    // Awash: the sea washing over the bow and the stern.
    for (const [x, rx] of [
      [L / 2 - 2.2, 3.6],
      [-L / 2 + 1.8, 4.2],
    ] as const) {
      const g = ctx.createRadialGradient(x, 0, 0, x, 0, rx);
      g.addColorStop(0, 'rgba(43,90,115,0.75)');
      g.addColorStop(1, 'rgba(43,90,115,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - rx, -rx, rx * 2, rx * 2);
    }
    ctx.strokeStyle = 'rgba(233,243,246,0.45)';
    ctx.lineWidth = 0.4;
    ctx.beginPath();
    ctx.ellipse(0, 0, L / 2 + 0.3, B / 2 + 0.3, 0, -2.6, -0.5);
    ctx.stroke();
  } else if (kind === 'destroyer') {
    barbette(ctx, 9, 2.6);
    barbette(ctx, -12.5, 2);
    // The bridge: a stepped enamel block, glazed forward, the badge on its roof.
    deckhouse(ctx, a, -1.2, 7.4, 3.1);
    deckhouse(ctx, a, 2.6, 3.4, 2.2, true, { main: '#ece6d8', dark: '#8a8476', light: '#ffffff' });
    insignia(ctx, team, 0.9, 0, 1.3);
    funnel(ctx, a, team, -4.6, 2.0, 1.5);
    mast(ctx, -1.8, 2.6);
    deckhouse(ctx, a, -9.4, 2.4, 1.6, false);
    numeral(ctx, no, 13.3, 0, 1.8, team.stripe, Math.PI / 2);
    if (fine) {
      // Depth-charge rails at the stern, ruled like court lines.
      ctx.fillStyle = LB.ink;
      for (const s of [-1, 1]) for (let i = 0; i < 4; i++) ctx.fillRect(-16.4 + i * 0.75, s * 2.9 - 0.3, 0.45, 0.6);
      // Torpedo tubes amidships.
      for (const s of [-1, 1]) {
        ctx.fillStyle = LB.graphite;
        ctx.fillRect(-8.0, s * 3.2 - 0.35, 3.2, 0.7);
      }
    }
  } else if (kind === 'frigate') {
    // Naval Command (round 12): a slim hull, the bridge forward, and two box launchers abaft it.
    barbette(ctx, 10, 1.8);
    deckhouse(ctx, a, 0.2, 6.2, 2.6);
    deckhouse(ctx, a, 3.6, 2.6, 1.8, true, { main: '#ece6d8', dark: '#8a8476', light: '#ffffff' });
    insignia(ctx, team, 2.0, 0, 1.15);
    funnel(ctx, a, team, -2.8, 1.6, 1.3);
    mast(ctx, 0.8, 2.4);
    for (const s of [-1, 1]) {
      gfacet(ctx, box(-9.6, s > 0 ? 0.5 : -3.1, 4.4, 2.6), a, 0.35, LB.gunmetal, 0.12, 0.45);
      if (fine) {
        ctx.fillStyle = LB.ink;
        for (let i = 0; i < 4; i++) ctx.fillRect(-9.1 + i * 1.05, s > 0 ? 1.1 : -2.5, 0.6, 1.4);
      }
    }
    numeral(ctx, no, 12.4, 0, 1.6, team.stripe, Math.PI / 2);
    // The helicopter pad at the stern.
    ctx.strokeStyle = team.stripe;
    ctx.lineWidth = 0.35;
    circle(ctx, -12.6, 0, 1.9);
    ctx.stroke();
  } else if (kind === 'cruiser') {
    // Naval Command (round 12): a long hull with a gun forward and rows of missile cells.
    barbette(ctx, 15, 2.6);
    deckhouse(ctx, a, 2.0, 8.0, 3.6);
    deckhouse(ctx, a, 6.2, 3.4, 2.6, true, { main: '#ece6d8', dark: '#8a8476', light: '#ffffff' });
    insignia(ctx, team, 4.0, 0, 1.35);
    funnel(ctx, a, team, -1.2, 1.9, 1.5);
    funnel(ctx, a, team, -5.0, 1.9, 1.5);
    mast(ctx, 3.0, 3.0);
    for (const x0 of [8.8, -14.6]) {
      gfacet(ctx, box(x0, -3.2, 5.0, 6.4), a, 0.35, LB.gunmetal, 0.1, 0.45);
      ctx.fillStyle = fine ? LB.ink : 'rgba(10,12,14,0.6)';
      for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) ctx.fillRect(x0 + 0.45 + i * 1.15, -2.7 + j * 1.45, 0.75, 1.0);
    }
    numeral(ctx, no, 18.6, 0, 2.0, team.stripe, Math.PI / 2);
    courtLines(ctx, -20.2, -17.0, -3.0, 1.2, 6, team.stripe);
    courtLines(ctx, -20.2, -17.0, 1.8, 1.2, 6, team.stripe);
  } else if (kind === 'aircraftcarrier') {
    // Round two: a flight deck of graphite end to end, its centreline dashed in bone, landing spots ringed
    // in the stripe, the island to starboard with the side's funnel band, and a flak mount at each corner.
    gfacet(ctx, box(-L / 2 + 1.4, -B / 2 + 1.1, L - 4.2, B - 2.2), a, 0.3, { main: '#3a3f44', dark: '#1e2124', light: '#5a6066' }, 0.1, 0.4);
    ctx.fillStyle = LB.bone;
    for (let i = 0; i < 9; i++) ctx.fillRect(-L / 2 + 3 + i * 5, -0.2, 2.6, 0.4);
    for (let i = 0; i < 4; i++) {
      ctx.strokeStyle = team.stripe;
      ctx.lineWidth = 0.4;
      circle(ctx, 14 - i * 9, -2.2, 1.6);
      ctx.stroke();
    }
    ctx.save();
    ctx.translate(0, B / 2 - 3.2);
    deckhouse(ctx, a, 2, 9, 3.2);
    deckhouse(ctx, a, 2.6, 4, 2.2, true, { main: '#ece6d8', dark: '#8a8476', light: '#ffffff' });
    funnel(ctx, a, team, 0.4, 1.8, 1.4);
    mast(ctx, 4.2, 2.4);
    ctx.restore();
    insignia(ctx, team, -14, 3.6, 1.2);
    numeral(ctx, no, L / 2 - 5, 0, 2.4, team.stripe, Math.PI / 2);
    for (const [x, y] of [[L / 2 - 6, -B / 2 + 2], [L / 2 - 6, B / 2 - 2], [-L / 2 + 4, -B / 2 + 2], [-L / 2 + 4, B / 2 - 2]]) disc(ctx, x, y, 1.2, LB.ink, 0.25);
  } else if (kind === 'minesweeper') {
    // Naval Command (round 12): a small gun forward, the house amidships, mine rails and a davit aft.
    barbette(ctx, 7.6, 1.5);
    deckhouse(ctx, a, -1.8, 6.0, 2.4);
    insignia(ctx, team, 0.8, 0, 1.05);
    funnel(ctx, a, team, -3.2, 1.3, 1.1);
    mast(ctx, 1.2, 2.2);
    numeral(ctx, no, 9.6, 0, 1.6, team.stripe, Math.PI / 2);
    // The mines waiting on their rails: dark spheres in two rows down the quarterdeck.
    for (const s of [-1, 1]) {
      ctx.fillStyle = LB.graphite;
      ctx.fillRect(-11.4, s * 2.2 - 0.25, 6.6, 0.5);
      for (let i = 0; i < 3; i++) disc(ctx, -10.4 + i * 2.2, s * 2.2, 0.8, LB.ink, 0.25);
    }
    // The sweep's float at the stern, in the stripe.
    disc(ctx, -11.8, 0, 0.7, team.stripe, 0.2);
  } else {
    barbette(ctx, 17, 3.6);
    barbette(ctx, 10.5, 3.4);
    barbette(ctx, -16, 3.4);
    // The citadel: tiers of enamel, the bridge tower forward, two funnels with the side's band.
    deckhouse(ctx, a, -11.5, 18.5, 4.8, false);
    deckhouse(ctx, a, -1.8, 8.5, 3.6);
    deckhouse(ctx, a, 2.6, 3.6, 2.4, true, { main: '#ece6d8', dark: '#8a8476', light: '#ffffff' });
    funnel(ctx, a, team, -3.8, 2.1, 1.7);
    funnel(ctx, a, team, -8.0, 2.1, 1.7);
    mast(ctx, 0.6, 3.2);
    insignia(ctx, team, 4.4, 0, 1.4);
    numeral(ctx, no, 21.4, 0, 2.4, team.stripe, Math.PI / 2);
    // The quarterdeck: a frontón floor ruled across, for the seaplane.
    courtLines(ctx, -24.2, -20.2, -4.6, 1.4, 8, team.stripe);
    courtLines(ctx, -24.2, -20.2, 3.2, 1.4, 8, team.stripe);
    if (fine) {
      // Secondary batteries along the citadel's flanks, and the boats.
      for (const s of [-1, 1]) for (let i = 0; i < 4; i++) {
        disc(ctx, -9.5 + i * 3.6, s * 5.6, 0.75, mix(team.main, team.light, 0.2), 0.25);
        ctx.fillStyle = LB.graphite;
        ctx.fillRect(-9.5 + i * 3.6, s * 5.6 - 0.15, 1.6, 0.3);
      }
      for (const s of [-1, 1]) {
        ctx.fillStyle = LB.bone;
        rrect(ctx, -6.4, s * 3.7 - 0.55, 3.0, 1.1, 0.5);
        ctx.fill();
      }
    }
  }
}

/** Half the side of each ship's stamp. */
const SHIP_HALF: Record<ShipKind, number> = { gunboat: 18, landingcraft: 21, submarine: 21, destroyer: 24, battleship: 34, /* Naval Command (round 12) */ minesweeper: 18, frigate: 22, cruiser: 29, /* round two */ aircraftcarrier: 38 };
const SHIP_ANGLES = 64;

/**
 * Every ship: the wake while it moves, the stamped hull (per facing, damage band and, for the
 * Landing Craft, places taken), then the turrets turned to the target, recoiling and flashing, and
 * the live damage. Signature as before: (ctx, kind, team, pose).
 */
function drawShip(ctx: Ctx, kind: ShipKind, team: Team, p: UnitPose) {
  const hp = clamp01(p.hp, 1);
  const [L, B] = SHIP_SIZE[kind];
  const firing = p.firing ?? p.sinceShot < 0.15;
  const kick = firing ? Math.max(0, 1.4 - p.sinceShot * 10) : 0;
  const flash = firing && p.sinceShot < 0.1;
  const hf = Math.round(frac(p.hull / TAU) * SHIP_ANGLES) % SHIP_ANGLES;
  const a = (hf / SHIP_ANGLES) * TAU;
  const hurt = hp < 0.25 ? 3 : hp < 0.5 ? 2 : hp < 0.7 ? 1 : 0;
  const hpq = [1, 0.6, 0.4, 0.2][hurt];
  const cargo = kind === 'landingcraft' ? Math.round(clamp01(p.cargo, 0) * 6) : 0;
  if (p.moving) {
    ctx.save();
    ctx.rotate(a);
    wake(ctx, L, B, p.t, kind === 'submarine');
    ctx.restore();
  }
  sprite(ctx, `ship${kind}${team.mark}/${hf}/${hurt}/${cargo}`, SHIP_HALF[kind], g => {
    g.rotate(a);
    shipHull(g, kind, team, a, cargo / 6);
    shipDeck(g, kind, team, a, cargo / 6);
    hullDamage(g, hpq, 0, L * 0.5, B * 0.5, 'static');
  });
  ctx.save();
  ctx.rotate(a);
  const rel = Math.atan2(Math.sin(p.turret - a), Math.cos(p.turret - a));
  if (kind === 'gunboat') shipTurret(ctx, team, a, 6.5, 1.8, rel, 5, 2, kick, flash);
  else if (kind === 'destroyer') {
    shipTurret(ctx, team, a, 9, 2.6, rel, 7, 1, kick, flash);
    shipTurret(ctx, team, a, -12.5, 2, rel, 5, 1, kick * 0.5, flash);
    // The sonar dome at the bow, pulsing.
    ctx.fillStyle = `rgba(160,220,255,${0.35 + 0.25 * Math.sin(p.t * 3)})`;
    circle(ctx, L / 2 - 4.2, 0, 1.2);
    ctx.fill();
  } else if (kind === 'battleship') {
    shipTurret(ctx, team, a, 17, 3.6, rel, 10, 3, kick, flash);
    shipTurret(ctx, team, a, 10.5, 3.4, rel, 9, 3, kick, flash);
    shipTurret(ctx, team, a, -16, 3.4, rel, 9, 3, kick, flash);
  } else if (kind === 'frigate') shipTurret(ctx, team, a, 10, 1.8, rel, 5, 1, kick * 0.4, false);
  else if (kind === 'cruiser') shipTurret(ctx, team, a, 15, 2.6, rel, 7, 1, kick * 0.4, false);
  else if (kind === 'minesweeper') shipTurret(ctx, team, a, 7.6, 1.5, rel, 4, 1, kick, flash);
  // Round two: the carrier's forward flak mount.
  else if (kind === 'aircraftcarrier') shipTurret(ctx, team, a, L / 2 - 6, 1.4, rel, 4, 2, kick, flash);
  hullDamage(ctx, hp, p.t, L * 0.5, B * 0.5, 'live');
  ctx.restore();
}
/** A pointed hull outline, nose along +x: L long, B wide, with a square stern. */
function hullPath(ctx: Ctx, L: number, B: number, blunt = false) {
  ctx.beginPath();
  ctx.moveTo(L / 2, 0);
  if (blunt) {
    ctx.lineTo(L / 2 - 2, -B / 2);
  } else {
    ctx.quadraticCurveTo(L / 2 - L * 0.12, -B / 2, L / 2 - L * 0.32, -B / 2);
  }
  ctx.lineTo(-L / 2, -B / 2 + 0.5);
  ctx.lineTo(-L / 2, B / 2 - 0.5);
  if (blunt) ctx.lineTo(L / 2 - 2, B / 2);
  else {
    ctx.lineTo(L / 2 - L * 0.32, B / 2);
    ctx.quadraticCurveTo(L / 2 - L * 0.12, B / 2, L / 2, 0);
  }
  ctx.closePath();
}

// ---- Aircraft: rational machines in racing livery ----------------------------------------------
//
// Every aircraft is a planform of flat planes: wings and tail in the side's colour held a shade
// down, the fuselage lifted a shade above them (the order of planes the tanks use for turret over
// hull), each plane bevelled and lit by its own facing. The livery is the trainera's: a stripe
// gunwale down both flanks of the fuselage and a band across it behind the canopy, which says
// where the nose is; a stripe band near each wingtip with the tip beyond it in the side's dark
// (the oar blade); control surfaces a shade darker along the trailing edges; the badge on the
// wings; the catalogue number (8x rotorcraft and drones, 9x fixed wing) on the fuselage. Rotors
// and props carry the oar blade at their tips, so a turning rotor traces a ring of the side's
// colour, and their hubs are argizaiola rosettes. The static airframe is stamped from the sprite
// cache per facing; rotors, props, burners, flashes, smoke and the jamming field are drawn live.
// Planforms are kept as data so the shadow on the ground is the same shape as the body above it.

type AirKind =
  | 'scoutdrone'
  | 'strikedrone'
  | 'kestrel'
  | 'gunship'
  | 'warhawk'
  | 'carrier'
  | 'reconplane'
  | 'interceptor'
  | 'strikefighter'
  | 'jammer'
  | 'pathfinder'
  | 'bomber'
  | 'firebrand'
  | 'heavybomber'
  | 'shadowbomber'
  | 'stratos'
  // Round two.
  | 'blackhawk'
  | 'lifter'
  | 'sonicjet';
type AirPart = 'body' | 'live';

/** Positive shoelace: the winding `inset` and `gfacet` expect. */
function cw(pts: Pt[]): Pt[] {
  let s = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    s += a[0] * b[1] - b[0] * a[1];
  }
  return s >= 0 ? pts : pts.slice().reverse();
}
/** The other wing: mirrored across the centreline, rewound. */
function mirror(pts: readonly Pt[]): Pt[] {
  return cw(pts.map(([x, y]) => [x, -y] as Pt));
}

/** A planform: its scale, its planes (each a convex polygon) and its rotor discs, for body and shadow. */
interface Plan {
  s: number;
  wings: Pt[][];
  tails: Pt[][];
  fus: Pt[];
  extra?: Pt[][];
  rotors?: [number, number][];
}
function pair(pts: Pt[]): Pt[][] {
  const a = cw(pts);
  return [a, mirror(a)];
}

const PLANS: Record<AirKind, Plan> = {
  scoutdrone: {
    s: 1,
    wings: [],
    tails: [],
    fus: cw(chamfer(-3.2, -2.4, 6.4, 4.8, 1.2)),
    extra: [
      cw([
        [-4.6, -5.4],
        [5.4, 4.6],
        [4.6, 5.4],
        [-5.4, -4.6],
      ]),
      cw([
        [-5.4, 4.6],
        [4.6, -5.4],
        [5.4, -4.6],
        [-4.6, 5.4],
      ]),
    ],
    rotors: [
      [5, 5],
      [-5, 5],
    ],
  },
  strikedrone: {
    s: 1,
    wings: pair([
      [2, -1.4],
      [-5, -8],
      [-7, -8],
      [-5.4, -1.4],
    ]),
    tails: [],
    fus: cw([
      [-8.4, -1.5],
      [6.2, -1.6],
      [10, 0],
      [6.2, 1.6],
      [-8.4, 1.5],
    ]),
  },
  kestrel: {
    s: 0.82,
    wings: [cw(chamfer(-2.5, -9.5, 5, 19, 1.2))],
    tails: [
      cw([
        [-19.2, -1.3],
        [-21.8, -5.4],
        [-19.8, -5.4],
        [-16.8, -1.3],
      ]),
    ],
    fus: cw([
      [-6, -3.6],
      [4, -4.6],
      [9.6, -3.2],
      [12, 0],
      [9.6, 3.2],
      [4, 4.6],
      [-6, 3.6],
      [-9, 0],
    ]),
    extra: [cw(chamfer(-20, -1.3, 13, 2.6, 0.8))],
    rotors: [[0, 16]],
  },
  gunship: {
    s: 1,
    wings: [cw(chamfer(-2.5, -9.5, 5, 19, 1.2))],
    tails: [
      cw([
        [-19.2, -1.3],
        [-21.8, -5.4],
        [-19.8, -5.4],
        [-16.8, -1.3],
      ]),
    ],
    fus: cw([
      [-6, -3.6],
      [4, -4.6],
      [9.6, -3.2],
      [12, 0],
      [9.6, 3.2],
      [4, 4.6],
      [-6, 3.6],
      [-9, 0],
    ]),
    extra: [cw(chamfer(-20, -1.3, 13, 2.6, 0.8))],
    rotors: [[0, 16]],
  },
  warhawk: {
    s: 1,
    wings: [cw(chamfer(-3, -11.5, 6, 23, 1.4))],
    tails: [cw(chamfer(-24.5, -6, 3.2, 12, 1))],
    fus: cw([
      [-8.4, -4.4],
      [8.6, -4],
      [14, -1.2],
      [14, 1.2],
      [8.6, 4],
      [-8.4, 4.4],
      [-10, 0],
    ]),
    extra: [cw(chamfer(-23, -1.6, 15, 3.2, 1))],
    rotors: [[0, 19]],
  },
  carrier: {
    s: 1,
    wings: [cw(chamfer(-6, -6.8, 12, 13.6, 1.2))],
    tails: [cw(chamfer(-19.6, -3.6, 3, 7.2, 0.8))],
    fus: cw([
      [-17.2, -4.8],
      [11, -5],
      [15, -3.4],
      [16, 0],
      [15, 3.4],
      [11, 5],
      [-17.2, 4.8],
    ]),
    rotors: [
      [10, 13],
      [-12, 13],
    ],
  },
  reconplane: {
    s: 1,
    wings: pair([
      [3.2, -1.5],
      [1.6, -17],
      [-2.2, -17],
      [-2.6, -1.5],
    ]),
    tails: [cw(chamfer(-15.8, -6.6, 2.8, 13.2, 0.7))],
    fus: cw([
      [-9.4, -2],
      [2, -2.8],
      [8, -2.2],
      [10.6, 0],
      [8, 2.2],
      [2, 2.8],
      [-9.4, 2],
    ]),
    extra: [cw(chamfer(-14, -5.8, 13, 1.6, 0.4)), cw(chamfer(-14, 4.2, 13, 1.6, 0.4))],
  },
  interceptor: {
    s: 1,
    wings: pair([
      [6, -1.6],
      [-9, -11],
      [-11.5, -11],
      [-10.4, -1.6],
    ]),
    tails: [],
    fus: cw([
      [-12.4, -1.9],
      [3.6, -2.5],
      [9.6, -1.7],
      [14.4, 0],
      [9.6, 1.7],
      [3.6, 2.5],
      [-12.4, 1.9],
    ]),
  },
  strikefighter: {
    s: 1.08,
    wings: pair([
      [3, -2.2],
      [-6, -13],
      [-9.5, -13],
      [-6.6, -2.2],
    ]),
    tails: pair([
      [-9, -1.8],
      [-14, -6],
      [-15.4, -6],
      [-13.4, -1.8],
    ]),
    fus: cw([
      [-13.4, -2.2],
      [3, -2.7],
      [10, -2],
      [15.4, 0],
      [10, 2],
      [3, 2.7],
      [-13.4, 2.2],
    ]),
  },
  jammer: {
    s: 1.08,
    wings: pair([
      [1, -2.4],
      [0.4, -13],
      [-5.6, -13],
      [-6, -2.4],
    ]),
    tails: pair([
      [-10.6, -1.8],
      [-12.6, -5.2],
      [-14.4, -5.2],
      [-13.6, -1.8],
    ]),
    fus: cw([
      [-13.4, -2],
      [2, -2.7],
      [9, -2.1],
      [14.2, 0],
      [9, 2.1],
      [2, 2.7],
      [-13.4, 2],
    ]),
    extra: [cw(chamfer(-7.4, -14.6, 9.6, 3.2, 1.4)), cw(chamfer(-7.4, 11.4, 9.6, 3.2, 1.4))],
  },
  pathfinder: {
    s: 1,
    wings: pair([
      [4, -1.5],
      [-4, -18],
      [-7, -18],
      [-4.4, -1.5],
    ]),
    tails: pair([
      [-10, -1.4],
      [-13.4, -5],
      [-14.8, -5],
      [-13.2, -1.4],
    ]),
    fus: cw([
      [-13.4, -1.7],
      [4, -2.3],
      [10, -1.6],
      [15.4, 0],
      [10, 1.6],
      [4, 2.3],
      [-13.4, 1.7],
    ]),
  },
  bomber: {
    s: 1,
    wings: pair([
      [4, -2.6],
      [-6, -19],
      [-11, -19],
      [-5.4, -2.6],
    ]),
    tails: pair([
      [-11, -1.6],
      [-16, -7],
      [-18.2, -7],
      [-15.2, -1.6],
    ]),
    fus: cw([
      [-17.2, -2.4],
      [-15, -2.9],
      [8, -3.3],
      [13, -2.4],
      [15.4, 0],
      [13, 2.4],
      [8, 3.3],
      [-15, 2.9],
      [-17.2, 2.4],
    ]),
  },
  firebrand: {
    s: 0.88,
    wings: pair([
      [4, -2.6],
      [-6, -19],
      [-11, -19],
      [-5.4, -2.6],
    ]),
    tails: pair([
      [-11, -1.6],
      [-16, -7],
      [-18.2, -7],
      [-15.2, -1.6],
    ]),
    fus: cw([
      [-17.2, -2.4],
      [-15, -2.9],
      [8, -3.3],
      [13, -2.4],
      [15.4, 0],
      [13, 2.4],
      [8, 3.3],
      [-15, 2.9],
      [-17.2, 2.4],
    ]),
  },
  heavybomber: {
    s: 1.45,
    wings: pair([
      [3.2, -2.8],
      [-1.6, -20],
      [-7.2, -20],
      [-6.6, -2.8],
    ]),
    tails: pair([
      [-13, -1.6],
      [-16.4, -7],
      [-18.8, -7],
      [-17.4, -1.6],
    ]),
    fus: cw([
      [-19.4, -1.8],
      [-17, -2.6],
      [8, -3.5],
      [14, -2.6],
      [16.4, 0],
      [14, 2.6],
      [8, 3.5],
      [-17, 2.6],
      [-19.4, 1.8],
    ]),
  },
  shadowbomber: {
    s: 1,
    wings: [],
    tails: [],
    fus: cw([
      [13.4, 0],
      [-4, -22],
      [-8, -19],
      [-9, 0],
      [-8, 19],
      [-4, 22],
    ]),
  },
  stratos: {
    s: 1,
    wings: pair([
      [1.2, -1.2],
      [-0.8, -22],
      [-3.6, -22],
      [-3.2, -1.2],
    ]),
    tails: [cw(chamfer(-15.2, -4, 2.2, 8, 0.5))],
    fus: cw([
      [-14.2, -1.2],
      [2, -1.8],
      [8, -1.4],
      [12.2, 0],
      [8, 1.4],
      [2, 1.8],
      [-14.2, 1.2],
    ]),
  },
  // Island and Expanse, round two: the Black Hawk (the Gunship's frame, larger), the Heavy Lifter (the Heavy
  // Bomber's wing on a wide-bodied hull) and the Sonic Jet (the Strike Fighter's, smaller).
  blackhawk: {
    s: 1.18,
    wings: [cw(chamfer(-2.5, -9.5, 5, 19, 1.2))],
    tails: [
      cw([
        [-19.2, -1.3],
        [-21.8, -5.4],
        [-19.8, -5.4],
        [-16.8, -1.3],
      ]),
    ],
    fus: cw([
      [-6, -3.6],
      [4, -4.6],
      [9.6, -3.2],
      [12, 0],
      [9.6, 3.2],
      [4, 4.6],
      [-6, 3.6],
      [-9, 0],
    ]),
    extra: [cw(chamfer(-20, -1.3, 13, 2.6, 0.8))],
    rotors: [[0, 16]],
  },  lifter: {
    s: 1.45,
    wings: pair([
      [3.2, -2.8],
      [-1.6, -20],
      [-7.2, -20],
      [-6.6, -2.8],
    ]),
    tails: pair([
      [-13, -1.6],
      [-16.4, -7],
      [-18.8, -7],
      [-17.4, -1.6],
    ]),
    fus: cw([
      [-19.4, -3.06],
      [-17, -4.42],
      [8, -5.95],
      [14, -4.42],
      [16.4, 0.0],
      [14, 4.42],
      [8, 5.95],
      [-17, 4.42],
      [-19.4, 3.06],
    ]),
  },  sonicjet: {
    s: 0.9,
    wings: pair([
      [3, -2.2],
      [-6, -13],
      [-9.5, -13],
      [-6.6, -2.2],
    ]),
    tails: pair([
      [-9, -1.8],
      [-14, -6],
      [-15.4, -6],
      [-13.4, -1.8],
    ]),
    fus: cw([
      [-13.4, -2.2],
      [3, -2.7],
      [10, -2],
      [15.4, 0],
      [10, 2],
      [3, 2.7],
      [-13.4, 2.2],
    ]),
  },
};

/** Catalogue numbers: 8x rotorcraft and drones, 9x fixed wing. */
const AIR_NO: Record<AirKind, string> = {
  scoutdrone: '81',
  strikedrone: '82',
  kestrel: '83',
  gunship: '84',
  warhawk: '85',
  carrier: '86',
  reconplane: '90',
  interceptor: '91',
  strikefighter: '92',
  jammer: '93',
  pathfinder: '94',
  bomber: '95',
  firebrand: '96',
  heavybomber: '97',
  shadowbomber: '98',
  stratos: '99',
  // Round two.
  blackhawk: '87',
  lifter: '89',
  sonicjet: '9S',
};

/** Half the side of each aircraft's stamp. */
const AIR_HALF: Record<AirKind, number> = {
  scoutdrone: 12,
  strikedrone: 13,
  kestrel: 20,
  gunship: 24,
  warhawk: 28,
  carrier: 22,
  reconplane: 21,
  interceptor: 17,
  strikefighter: 19,
  jammer: 19,
  pathfinder: 21,
  bomber: 23,
  firebrand: 21,
  heavybomber: 34,
  shadowbomber: 26,
  stratos: 26,
  // Round two.
  blackhawk: 30,
  lifter: 38,
  sonicjet: 19,
};

/** A wing or tail plane in the side's colour, held a shade down, lit per facing. */
function airPlane(ctx: Ctx, a: number, pts: readonly Pt[], k: Tone, lift: number, fine: boolean): Pt[] {
  return gfacet(ctx, pts, a, 0.75, k, lift, fine ? 0.5 : 0.7);
}

/**
 * The wing's livery, clipped to its top plane: control surfaces a shade darker along the trailing
 * edge (`te`, how deep), a stripe band near the tip and the tip beyond it in the side's dark.
 */
function wingLivery(ctx: Ctx, top: readonly Pt[], team: Team, tip: number, te: number, fine: boolean) {
  let xmin = Infinity;
  for (const q of top) xmin = Math.min(xmin, q[0]);
  const side = top.reduce((s, q) => s + q[1], 0) > 0 ? 1 : -1;
  ctx.save();
  poly(ctx, top);
  ctx.clip();
  if (te > 0) {
    // The trailing edge: every top point's x pulled toward the rear, approximated by a band
    // following the rearmost edge.
    const n = top.length;
    let best = 0;
    let bi = 0;
    for (let i = 0; i < n; i++) {
      const p0 = top[i];
      const p1 = top[(i + 1) % n];
      const len = Math.abs(p1[1] - p0[1]);
      const mx = (p0[0] + p1[0]) / 2;
      const score = len - mx * 0.6;
      if (len > 1 && score > best) {
        best = score;
        bi = i;
      }
    }
    const p0 = top[bi];
    const p1 = top[(bi + 1) % n];
    ctx.fillStyle = mix(team.main, team.dark, 0.38);
    poly(ctx, [p0, p1, [p1[0] + te, p1[1]], [p0[0] + te, p0[1]]]);
    ctx.fill();
    if (fine) {
      ctx.strokeStyle = 'rgba(10,12,14,0.4)';
      ctx.lineWidth = 0.22;
      ctx.beginPath();
      ctx.moveTo(p0[0] + te, p0[1]);
      ctx.lineTo(p1[0] + te, p1[1]);
      ctx.stroke();
    }
  }
  if (tip > 0) {
    // The oar blade: the tip beyond a stripe band in the side's dark, measured from the true tip.
    let ymax = 0;
    for (const q of top) ymax = Math.max(ymax, Math.abs(q[1]));
    const d = Math.max(2.2, ymax * 0.16);
    ctx.fillStyle = team.dark;
    if (side > 0) ctx.fillRect(xmin - 30, ymax - d, 60, 30);
    else ctx.fillRect(xmin - 30, -ymax + d - 30, 60, 30);
    ctx.fillStyle = team.stripe;
    ctx.fillRect(xmin - 30, side > 0 ? ymax - d - 0.8 : -ymax + d, 60, 0.8);
  }
  ctx.restore();
}

/**
 * The fuselage: lifted above the wings, its two halves cut along the spine and lit apart, a stripe
 * gunwale down both flanks and a band across it at `band` (behind the canopy).
 */
function fuselage(ctx: Ctx, a: number, pts: readonly Pt[], team: Team, band: number, fine: boolean, k: Tone = team, lift = 0.22) {
  const top = gfacet(ctx, pts, a, 0.6, k, lift, fine ? 0.5 : 0.7);
  ctx.save();
  poly(ctx, top);
  ctx.clip();
  ctx.fillStyle = sun(a, 0, 1) > 0 ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.13)';
  ctx.fillRect(-40, 0, 80, 20);
  let x0 = Infinity;
  let x1 = -Infinity;
  let hw = 0;
  for (const q of top) {
    x0 = Math.min(x0, q[0]);
    x1 = Math.max(x1, q[0]);
    hw = Math.max(hw, Math.abs(q[1]));
  }
  if (k === team) {
    ctx.fillStyle = team.stripe;
    const sw = fine ? 0.4 : 0.55;
    ctx.fillRect(x0, -hw + 0.35, band - x0, sw);
    ctx.fillRect(x0, hw - 0.35 - sw, band - x0, sw);
    ctx.fillRect(band - 0.2, -hw, fine ? 0.6 : 0.8, hw * 2);
  }
  if (fine) {
    ctx.strokeStyle = 'rgba(10,12,14,0.3)';
    ctx.lineWidth = 0.2;
    ctx.beginPath();
    for (let x = x0 + 3; x < band - 1; x += 3.2) {
      ctx.moveTo(x, -hw);
      ctx.lineTo(x, hw);
    }
    ctx.moveTo(x0, 0);
    ctx.lineTo(x1 - 2, 0);
    ctx.stroke();
  }
  ctx.restore();
  return top;
}

/** A canopy: a teardrop of deep glass, its lit half, and the frame at close reading. */
function canopy(ctx: Ctx, a: number, x: number, rx: number, ry: number, fine: boolean) {
  ctx.fillStyle = LB.outline;
  ctx.beginPath();
  ctx.ellipse(x, 0, rx + 0.3, ry + 0.3, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = LB.glassDeep;
  ctx.beginPath();
  ctx.ellipse(x, 0, rx, ry, 0, 0, TAU);
  ctx.fill();
  const la = litAngle(a);
  ctx.save();
  ctx.clip();
  ctx.fillStyle = LB.glass;
  ctx.globalAlpha = baseAlpha * 0.75;
  ctx.beginPath();
  ctx.ellipse(x + Math.cos(la) * rx * 0.45, Math.sin(la) * ry * 0.45, rx * 0.7, ry * 0.55, 0, 0, TAU);
  ctx.fill();
  ctx.globalAlpha = baseAlpha;
  if (fine) {
    ctx.strokeStyle = LB.ink;
    ctx.lineWidth = 0.25;
    ctx.beginPath();
    ctx.moveTo(x - rx * 0.2, -ry);
    ctx.lineTo(x - rx * 0.2, ry);
    ctx.moveTo(x - rx, 0);
    ctx.lineTo(x + rx, 0);
    ctx.stroke();
  }
  ctx.restore();
}

/** An engine nacelle: a gunmetal body, an ink intake ring at the front and a nozzle at the back. */
function nacelle(ctx: Ctx, a: number, x: number, y: number, len: number, r: number, fine: boolean) {
  gfacet(ctx, chamfer(x - len / 2, y - r, len, r * 2, r * 0.6), a, Math.min(0.5, r * 0.3), LB.gunmetal, 0.05, fine ? 0.4 : 0.55);
  ctx.fillStyle = LB.ink;
  ctx.fillRect(x + len / 2 - 0.7, y - r * 0.7, 0.7, r * 1.4);
  ctx.fillRect(x - len / 2, y - r * 0.55, 0.6, r * 1.1);
  if (fine) {
    ctx.fillStyle = LB.graphiteHi;
    ctx.fillRect(x - len / 2 + 1, y - r * 0.15, len - 2.2, r * 0.3);
  }
}

/** A store under a wing: a bone missile or a bomb, along +x, with a band of the side's colour. */
function store(ctx: Ctx, team: Team, x: number, y: number, len: number, w: number, tip = GR.red) {
  ctx.fillStyle = LB.outline;
  ctx.fillRect(x - 0.25, y - w / 2 - 0.25, len + 0.5, w + 0.5);
  ctx.fillStyle = LB.bone;
  ctx.fillRect(x, y - w / 2, len, w);
  ctx.fillStyle = team.main;
  ctx.fillRect(x + len * 0.55, y - w / 2, len * 0.14, w);
  ctx.fillStyle = tip;
  ctx.fillRect(x + len - w * 0.8, y - w / 2, w * 0.8, w);
  ctx.fillStyle = LB.ink;
  ctx.fillRect(x - 0.4, y - w * 0.9, 0.6, w * 1.8);
}

/** The badge on a wing, upright in the airframe's frame. */
function wingBadge(ctx: Ctx, team: Team, x: number, y: number, s: number) {
  insignia(ctx, team, x, y, s);
}

/**
 * A rotor, live: the faint disc, the ring the oar-blade tips trace in the side's colour, two
 * ghost sweeps behind each blade, the blades (graphite, tipped in the side's colour and the
 * stripe), and an argizaiola rosette as the hub. Pure function of t.
 */
function rotor(ctx: Ctx, team: Team, x: number, y: number, r: number, n: number, spin: number) {
  ctx.fillStyle = 'rgba(222,226,218,0.1)';
  circle(ctx, x, y, r);
  ctx.fill();
  ctx.strokeStyle = team.main;
  alpha(ctx, 0.5);
  ctx.lineWidth = r * 0.1;
  circle(ctx, x, y, r * 0.92);
  ctx.stroke();
  ctx.strokeStyle = team.stripe;
  alpha(ctx, 0.35);
  ctx.lineWidth = r * 0.025;
  circle(ctx, x, y, r * 0.84);
  ctx.stroke();
  const blade = (ang: number, op: number, tipCol: boolean) => {
    const c = Math.cos(ang);
    const s = Math.sin(ang);
    const w0 = r * 0.075;
    const w1 = r * 0.055;
    const P = (d: number, o: number): [number, number] => [x + c * d - s * o, y + s * d + c * o];
    alpha(ctx, op);
    ctx.fillStyle = LB.graphite;
    ctx.beginPath();
    ctx.moveTo(...P(r * 0.1, -w0));
    ctx.lineTo(...P(r, -w1));
    ctx.lineTo(...P(r, w1));
    ctx.lineTo(...P(r * 0.1, w0));
    ctx.closePath();
    ctx.fill();
    if (tipCol) {
      ctx.fillStyle = team.main;
      ctx.beginPath();
      ctx.moveTo(...P(r * 0.8, -w1));
      ctx.lineTo(...P(r, -w1));
      ctx.lineTo(...P(r, w1));
      ctx.lineTo(...P(r * 0.8, w1));
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = team.stripe;
      ctx.beginPath();
      ctx.moveTo(...P(r * 0.76, -w1));
      ctx.lineTo(...P(r * 0.8, -w1));
      ctx.lineTo(...P(r * 0.8, w1));
      ctx.lineTo(...P(r * 0.76, w1));
      ctx.closePath();
      ctx.fill();
    }
  };
  for (let k = 0; k < n; k++) {
    const b = spin + (k * TAU) / n;
    blade(b - 0.3, 0.14, false);
    blade(b - 0.15, 0.26, false);
    blade(b, 0.9, true);
  }
  alpha(ctx, 1);
  rosette(ctx, spin, x, y, Math.max(1.2, r * 0.12), 6);
  ctx.strokeStyle = LB.outline;
  ctx.lineWidth = 0.35;
  circle(ctx, x, y, Math.max(1.2, r * 0.12));
  ctx.stroke();
}

/** A propeller seen from above, live: the faint disc across the axis and a blade foreshortened by its turn. */
function prop(ctx: Ctx, team: Team, x: number, y: number, r: number, spin: number) {
  ctx.fillStyle = 'rgba(222,226,218,0.18)';
  ctx.beginPath();
  ctx.ellipse(x, y, 0.7, r, 0, 0, TAU);
  ctx.fill();
  const l = r * Math.abs(Math.cos(spin));
  ctx.fillStyle = LB.graphite;
  ctx.fillRect(x - 0.3, y - l, 0.6, l * 2);
  ctx.fillStyle = team.main;
  ctx.fillRect(x - 0.3, y - l, 0.6, Math.min(l, r * 0.22));
  ctx.fillRect(x - 0.3, y + l - Math.min(l, r * 0.22), 0.6, Math.min(l, r * 0.22));
  disc(ctx, x, y, 0.55, LB.ink);
}

/** An afterburner, live: a hard cut flame with a hot core, flickering on t. */
function burner(ctx: Ctx, x: number, y: number, w: number, len: number, t: number) {
  const f = 0.85 + 0.15 * Math.sin(t * 40 + y * 3);
  ctx.fillStyle = 'rgba(255,170,80,0.82)';
  ctx.beginPath();
  ctx.moveTo(x, y - w);
  ctx.lineTo(x - len * f, y);
  ctx.lineTo(x, y + w);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(255,241,184,0.9)';
  ctx.beginPath();
  ctx.moveTo(x, y - w * 0.5);
  ctx.lineTo(x - len * 0.45 * f, y);
  ctx.lineTo(x, y + w * 0.5);
  ctx.closePath();
  ctx.fill();
}

/** A burning airframe trails smoke, live: puffs leaving the wound and drifting back as they grow. */
function smokeTrail(ctx: Ctx, x: number, y: number, t: number) {
  for (let i = 0; i < 5; i++) {
    const q = frac(t * 1.4 + i / 5);
    alpha(ctx, (1 - q) * 0.45);
    ctx.fillStyle = q < 0.15 ? '#ffb04a' : '#2a2724';
    circle(ctx, x - q * 16, y + Math.sin(i * 2.1) * q * 2, 1 + q * 3);
    ctx.fill();
  }
  alpha(ctx, 1);
}

/** A fuel or load gauge laid along the fuselage: a dark slot filling with green, amber when low. */
function gauge(ctx: Ctx, x: number, y: number, w: number, h: number, v: number, vertical = false) {
  ctx.fillStyle = LB.ink;
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = v > 0.25 ? '#9fe08a' : '#ff8a5a';
  if (vertical) ctx.fillRect(x + 0.15, y + h - (h - 0.3) * v - 0.15, w - 0.3, (h - 0.3) * v);
  else ctx.fillRect(x + 0.15, y + 0.15, (w - 0.3) * v, h - 0.3);
}

/** The planes of a planform, in order: extra (booms, arms), wings, tails; returns each wing's top. */
function planform(ctx: Ctx, kind: AirKind, team: Team, a: number, fine: boolean, tip: number, te: number) {
  const P = PLANS[kind];
  const darkTone: Tone = { main: mix(team.main, team.dark, 0.35), dark: team.dark, light: team.main };
  for (const e of P.extra ?? []) gfacet(ctx, e, a, 0.45, darkTone, 0, fine ? 0.45 : 0.6);
  const tops: Pt[][] = [];
  for (const w of P.wings) {
    const top = airPlane(ctx, a, w, team, HULL_LIFT, fine);
    wingLivery(ctx, top, team, tip, te, fine);
    tops.push(top);
  }
  for (const w of P.tails) {
    const top = airPlane(ctx, a, w, team, HULL_LIFT, fine);
    wingLivery(ctx, top, team, 0, te * 0.8, fine);
  }
  return tops;
}

/** Each aircraft's airframe (part 'body', stamped) and its moving parts (part 'live'). */
type AirFn = (ctx: Ctx, team: Team, p: UnitPose, a: number, part: AirPart) => void;

function gunshipArt(kind: 'gunship' | 'kestrel' | 'blackhawk'): AirFn {
  return (ctx, team, p, a, part) => {
    const fine = lod(ctx) >= FINE;
    const firing = p.firing ?? p.sinceShot < 0.15;
    const blades = kind === 'kestrel' ? 2 : kind === 'blackhawk' ? 4 : 3;
    if (part === 'live') {
      rotor(ctx, team, -20.2, 2.4, 2.8, 2, -p.t * 60);
      if (firing && p.sinceShot < 0.1) for (const s of [-1, 1]) cutFlash(ctx, 4.6, s * 8.4, 3);
      if (firing && p.sinceShot < 0.1) cutFlash(ctx, 14.5, 0, 2.6);
      rotor(ctx, team, 0, 0, 16, blades, p.t * 38);
      return;
    }
    const P = PLANS[kind];
    const dk: Tone = { main: mix(team.main, team.dark, 0.35), dark: team.dark, light: team.main };
    gfacet(ctx, P.extra![0], a, 0.45, dk, 0, fine ? 0.45 : 0.6);
    airPlane(ctx, a, P.tails[0], team, HULL_LIFT, fine);
    gfacet(ctx, P.wings[0], a, 0.5, LB.gunmetal, 0, fine ? 0.45 : 0.6);
    const loaded = clamp01(p.cargo, 0);
    for (const s of [-1, 1]) {
      gfacet(ctx, chamfer(-3.6, s * 8.4 - 1.8, 8, 3.6, 1.4), a, 0.5, LB.gunmetal, 0.15, fine ? 0.4 : 0.55);
      ctx.fillStyle = team.main;
      ctx.fillRect(1.6, s * 8.4 - 1.8, 1, 3.6);
      ctx.fillStyle = LB.ink;
      ctx.fillRect(4, s * 8.4 - 1.4, 0.4, 2.8);
      // The pods' tubes: bone noses while rockets are left, a share of seven.
      const n = Math.round(loaded * 7);
      for (let i = 0; i < 7; i++) {
        const ty = s * 8.4 + (i - 3) * 0.42;
        ctx.fillStyle = i < n ? LB.bone : LB.graphiteLo;
        ctx.fillRect(4.1, ty - 0.17, 0.5, 0.34);
      }
    }
    fuselage(ctx, a, P.fus, team, 3.4, fine);
    canopy(ctx, a, 7.6, 3.2, 2.5, fine);
    // Chin gun and the engine intakes either side of the rotor mast.
    ctx.fillStyle = LB.outline;
    ctx.fillRect(10.6, -0.85, 4.2, 1.7);
    ctx.fillStyle = LB.graphite;
    ctx.fillRect(10.8, -0.6, 4, 1.2);
    for (const s of [-1, 1]) nacelle(ctx, a, -2.4, s * 2.9, 5, 1.2, fine);
    wingBadge(ctx, team, -6.6, 0, 1.5);
    numeral(ctx, AIR_NO[kind], -12.6, 0, 1.8, team.stripe, Math.PI / 2);
    if (kind === 'kestrel') {
      // The Kestrel's nose band: a broad bone bar, so the two read apart at a glance.
      ctx.fillStyle = team.stripe;
      ctx.fillRect(4.6, -4.4, 1.5, 8.8);
    }
  };
}

const warhawkArt: AirFn = (ctx, team, p, a, part) => {
  const fine = lod(ctx) >= FINE;
  const firing = p.firing ?? p.sinceShot < 0.15;
  if (part === 'live') {
    rotor(ctx, team, -22.9, 3.6, 3.2, 3, -p.t * 60);
    if (firing && p.sinceShot < 0.1) {
      for (const s of [-1, 1]) cutFlash(ctx, 6, s * 8.5, 3.2);
      cutFlash(ctx, 17.6, 0, 3);
    }
    rotor(ctx, team, 0, 0, 19, 4, p.t * 34);
    return;
  }
  const P = PLANS.warhawk;
  const dk: Tone = { main: mix(team.main, team.dark, 0.35), dark: team.dark, light: team.main };
  gfacet(ctx, P.extra![0], a, 0.45, dk, 0, fine ? 0.45 : 0.6);
  airPlane(ctx, a, P.tails[0], team, HULL_LIFT, fine);
  wingLivery(ctx, inset(P.tails[0], 0.75), team, 6, 0, fine);
  gfacet(ctx, P.wings[0], a, 0.5, LB.gunmetal, 0, fine ? 0.45 : 0.6);
  const loaded = Math.round(clamp01(p.cargo, 0) * 4);
  for (const s of [-1, 1]) {
    for (let k = 0; k < 4; k++) {
      const y = s * (7.2 + (k % 2) * 2.6);
      const x = k < 2 ? -1 : -4.2;
      if (k < loaded) store(ctx, team, x, y, 6.6, 1.3);
      else {
        ctx.fillStyle = LB.ink;
        ctx.fillRect(x, y - 0.4, 6, 0.8);
      }
    }
  }
  fuselage(ctx, a, P.fus, team, 1.8, fine);
  canopy(ctx, a, 9.4, 2.6, 2.4, fine);
  canopy(ctx, a, 4.6, 2.6, 2.6, fine);
  ctx.fillStyle = LB.outline;
  ctx.fillRect(12.4, -0.95, 5.4, 1.9);
  ctx.fillStyle = LB.graphite;
  ctx.fillRect(12.6, -0.7, 5, 1.4);
  for (const s of [-1, 1]) nacelle(ctx, a, -3.6, s * 3.4, 6, 1.4, fine);
  wingBadge(ctx, team, -6.4, 0, 1.6);
  numeral(ctx, AIR_NO.warhawk, -14.6, 0, 2.0, team.stripe, Math.PI / 2);
};

const carrierArt: AirFn = (ctx, team, p, a, part) => {
  const fine = lod(ctx) >= FINE;
  if (part === 'live') {
    rotor(ctx, team, 10, 0, 13, 3, p.t * 30);
    rotor(ctx, team, -12, 0, 13, 3, -p.t * 30);
    return;
  }
  const P = PLANS.carrier;
  gfacet(ctx, P.wings[0], a, 0.5, LB.gunmetal, 0, fine ? 0.45 : 0.6);
  // The rear ramp: a gunmetal plate ruled in signal court lines.
  gfacet(ctx, P.tails[0], a, 0.4, LB.gunmetal, 0.2, fine ? 0.45 : 0.6);
  ctx.fillStyle = LB.signal;
  for (let i = 0; i < 5; i++) ctx.fillRect(-19.2 + i * 0.5, -3.1, 0.18, 6.2);
  fuselage(ctx, a, P.fus, team, 9.4, fine);
  // The bay: an ink well with six places; each taken one holds a figure in the side's colour.
  ctx.fillStyle = LB.ink;
  rrect(ctx, -11.6, -3.1, 16, 6.2, 1.2);
  ctx.fill();
  const filled = Math.round(clamp01(p.cargo, 0) * 6);
  for (let i = 0; i < 6; i++) {
    const sx = -8.8 + (i % 3) * 4.8;
    const sy = i < 3 ? -1.45 : 1.45;
    if (i < filled) {
      ctx.fillStyle = team.main;
      rrect(ctx, sx - 1.1, sy - 1.1, 2.2, 2.2, 0.6);
      ctx.fill();
      disc(ctx, sx + 0.2, sy, 0.75, GR.beret.main, 0.2);
    } else {
      ctx.fillStyle = 'rgba(120,128,132,0.4)';
      ctx.fillRect(sx - 0.7, sy - 0.7, 1.4, 1.4);
    }
  }
  canopy(ctx, a, 12.6, 2.4, 3.4, fine);
  for (const s of [-1, 1]) {
    ctx.fillStyle = team.stripe;
    ctx.fillRect(-16.6, s * 4.0 - 0.25, 27, 0.5);
  }
  wingBadge(ctx, team, 6.4, 0, 1.5);
  numeral(ctx, AIR_NO.carrier, -14.4, 0, 2.0, team.stripe, Math.PI / 2);
  for (const ox of [10, -12]) disc(ctx, ox, 0, 1.8, LB.graphite, 0.4);
};

function droneArt(kind: 'scoutdrone' | 'strikedrone'): AirFn {
  return (ctx, team, p, a, part) => {
    const fine = lod(ctx) >= FINE;
    if (kind === 'scoutdrone') {
      if (part === 'live') {
        for (const [rx, ry] of [
          [-5, -5],
          [5, 5],
          [-5, 5],
          [5, -5],
        ] as const)
          rotor(ctx, team, rx, ry, 3.4, 2, p.t * 40 * (rx * ry > 0 ? 1 : -1) + rx);
        return;
      }
      // The arms in the side's colour with the stripe inline, and a solid guard ring in the
      // side's colour round each rotor: at battle zoom the drone is a coloured X of rings.
      for (const [rx, ry] of [
        [-5, -5],
        [5, 5],
        [-5, 5],
        [5, -5],
      ] as const) {
        ctx.strokeStyle = LB.outline;
        ctx.lineWidth = 1.5;
        circle(ctx, rx, ry, 3.3);
        ctx.stroke();
        ctx.strokeStyle = team.main;
        ctx.lineWidth = 0.9;
        ctx.stroke();
      }
      for (const e of PLANS.scoutdrone.extra!) gfacet(ctx, e, a, 0.3, team, 0, 0.45);
      ctx.strokeStyle = team.stripe;
      ctx.lineWidth = 0.35;
      ctx.beginPath();
      ctx.moveTo(-4.6, -4.6);
      ctx.lineTo(4.6, 4.6);
      ctx.moveTo(-4.6, 4.6);
      ctx.lineTo(4.6, -4.6);
      ctx.stroke();
      for (const [rx, ry] of [
        [-5, -5],
        [5, 5],
        [-5, 5],
        [5, -5],
      ] as const)
        disc(ctx, rx, ry, 1.1, team.dark, 0.35);
      fuselage(ctx, a, PLANS.scoutdrone.fus, team, 1.4, fine, team, 0.25);
      disc(ctx, 3.3, 0, 1.3, LB.ink);
      disc(ctx, 3.5, -0.2, 0.6, LB.glass);
      gauge(ctx, -2.6, -0.45, 3.4, 0.9, clamp01(p.cargo, 0));
      return;
    }
    if (part === 'live') {
      prop(ctx, team, -9.2, 0, 3.6, p.t * 50);
      return;
    }
    planform(ctx, 'strikedrone', team, a, fine, 0, 0.35);
    fuselage(ctx, a, PLANS.strikedrone.fus, team, 4.6, fine);
    // The warhead: bone, an ink fuse and a red tip.
    ctx.fillStyle = LB.bone;
    poly(ctx, [
      [6.2, -1.3],
      [9.4, 0],
      [6.2, 1.3],
    ]);
    ctx.fill();
    ctx.fillStyle = GR.red;
    poly(ctx, [
      [8.2, -0.5],
      [9.6, 0],
      [8.2, 0.5],
    ]);
    ctx.fill();
  };
}

const reconArt: AirFn = (ctx, team, p, a, part) => {
  const fine = lod(ctx) >= FINE;
  if (part === 'live') {
    prop(ctx, team, -10, 0, 4.6, p.t * 50);
    // The rotodome's bar, turning whatever the heading.
    const r = p.t * 3;
    ctx.save();
    ctx.translate(-0.5, 0);
    ctx.rotate(r);
    ctx.fillStyle = team.main;
    ctx.fillRect(-3.8, -0.65, 7.6, 1.3);
    ctx.fillStyle = team.stripe;
    ctx.fillRect(-3.8, -0.2, 7.6, 0.4);
    ctx.restore();
    return;
  }
  const tops = planform(ctx, 'reconplane', team, a, fine, 17, 1.0);
  for (const t of tops) void t;
  fuselage(ctx, a, PLANS.reconplane.fus, team, 4.4, fine);
  canopy(ctx, a, 7, 2.4, 1.6, fine);
  wingBadge(ctx, team, -0.6, -11.5, 1.5);
  wingBadge(ctx, team, -0.6, 11.5, 1.5);
  // The rotodome: a bone disc on its pylon.
  disc(ctx, -0.5, 0, 4.4, LB.outline);
  gfacet(ctx, cw(Array.from({ length: 12 }, (_, i) => [-0.5 + Math.cos((i / 12) * TAU) * 4.1, Math.sin((i / 12) * TAU) * 4.1] as Pt)), a, 0.7, LB.enamel, 0.25, 0);
  gauge(ctx, 0.6, -2.4, 0.9, 4.8, clamp01(p.cargo, 0), true);
  numeral(ctx, AIR_NO.reconplane, -6.4, 0, 1.6, team.stripe, Math.PI / 2);
};

function jetArt(kind: 'interceptor' | 'strikefighter' | 'jammer' | 'pathfinder' | 'sonicjet'): AirFn {
  return (ctx, team, p, a, part) => {
    const fine = lod(ctx) >= FINE;
    const firing = p.firing ?? p.sinceShot < 0.15;
    const P = PLANS[kind];
    const tail = P.fus.reduce((m, q) => Math.min(m, q[0]), 0);
    const twin = kind === 'strikefighter' || kind === 'pathfinder' || kind === 'sonicjet';
    if (part === 'live') {
      if (p.moving) {
        if (twin) for (const s of [-1, 1]) burner(ctx, tail, s * 1.3, 0.9, 6, p.t + s);
        else burner(ctx, tail, 0, 1.3, 7, p.t);
      }
      if (firing && p.sinceShot < 0.1) {
        if (kind === 'interceptor') for (const s of [-1, 1]) cutFlash(ctx, -1, s * 6, 2.8);
        if (kind === 'strikefighter') for (const s of [-1, 1]) cutFlash(ctx, 1.4, s * 6, 3);
      }
      if (kind === 'jammer' && p.moving) {
        for (let k = 0; k < 2; k++) {
          const q = frac(p.t * 1.3 + k * 0.5);
          ctx.strokeStyle = `rgba(180,140,255,${0.35 * (1 - q)})`;
          ctx.lineWidth = 1.2;
          circle(ctx, 0, 0, 8 + q * 30);
          ctx.stroke();
          // The field's rhythm: court ticks on the ring.
          ctx.strokeStyle = `rgba(220,200,255,${0.4 * (1 - q)})`;
          ctx.lineWidth = 2.2;
          ctx.setLineDash([0.6, 5.4]);
          circle(ctx, 0, 0, 8 + q * 30);
          ctx.stroke();
          ctx.setLineDash([]);
        }
      }
      return;
    }
    const loaded = clamp01(p.cargo, 0);
    // Stores first, under the wings.
    if (kind === 'interceptor') {
      for (const s of [-1, 1])
        for (const [k, off] of [
          [0, 5.5],
          [1, 8.5],
        ] as const) {
          if (loaded > (k === 0 ? 0 : 0.5)) store(ctx, team, -7.4 + k * 0.6, s * off, 6.4, 1.2);
        }
    }
    const tops = planform(ctx, kind, team, a, fine, kind === 'interceptor' ? 0 : kind === 'jammer' ? 0 : P.wings[0].reduce((m, q) => Math.max(m, Math.abs(q[1])), 0) - 0.8, 1.0);
    if (kind === 'interceptor') {
      // The delta's livery: a stripe chevron following each leading edge.
      for (const t of tops) {
        const side = t.reduce((s, q) => s + q[1], 0) > 0 ? 1 : -1;
        ctx.save();
        poly(ctx, t);
        ctx.clip();
        ctx.strokeStyle = team.stripe;
        ctx.lineWidth = fine ? 0.6 : 0.8;
        ctx.beginPath();
        ctx.moveTo(3, side * 1.6);
        ctx.lineTo(-10, side * 10.6);
        ctx.stroke();
        ctx.fillStyle = team.dark;
        ctx.beginPath();
        ctx.moveTo(-6.4, side * 12);
        ctx.lineTo(-12, side * 12);
        ctx.lineTo(-12, side * 7.6);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }
    if (kind === 'strikefighter') {
      for (const s of [-1, 1]) {
        nacelle(ctx, a, -2, s * 6, 6, 1.3, fine);
        const n = Math.round(loaded * 7);
        for (let i = 0; i < 7; i++) {
          ctx.fillStyle = i < n ? LB.bone : LB.graphiteLo;
          ctx.fillRect(0.6, s * 6 + (i - 3) * 0.34 - 0.13, 0.4, 0.26);
        }
        if (loaded > 0.5) store(ctx, team, -9.4, s * 12.4, 6.4, 1.0);
      }
    }
    if (kind === 'jammer') {
      for (const s of [-1, 1]) {
        ctx.fillStyle = team.stripe;
        ctx.fillRect(-6.8, s * 13 - 0.25, 8, 0.5);
      }
    }
    fuselage(ctx, a, P.fus, team, kind === 'interceptor' ? 1.4 : 2.0, fine);
    canopy(ctx, a, kind === 'interceptor' ? 5.6 : kind === 'pathfinder' ? 8 : 6.6, 3.0, 1.45, fine);
    // The nozzle: an ink ring at the tail (two, for the twin-engined).
    ctx.fillStyle = LB.ink;
    if (twin) for (const s of [-1, 1]) ctx.fillRect(tail - 0.4, s * 1.3 - 0.75, 1.2, 1.5);
    else ctx.fillRect(tail - 0.4, -1.1, 1.2, 2.2);
    if (kind === 'interceptor') {
      // The fin, seen from above as a dark spine.
      gfacet(ctx, box(-12.2, -0.55, 6.6, 1.1), a, 0.3, { main: team.dark, dark: '#000000', light: team.main }, 0, 0.35);
      wingBadge(ctx, team, -6.4, -6.4, 1.3);
      wingBadge(ctx, team, -6.4, 6.4, 1.3);
    } else if (kind === 'jammer') {
      // The antenna canoe along the spine, ruled like a frontón wall, and the fuel gauge in it.
      gfacet(ctx, chamfer(-10.4, -1.25, 15.4, 2.5, 1.0), a, 0.4, LB.enamel, 0.2, fine ? 0.4 : 0.55);
      courtLines(ctx, -9.4, 3.6, -1.0, 0.8, 12, LB.ink);
      gauge(ctx, -9, 0.15, 12, 0.7, loaded);
      wingBadge(ctx, team, -2.6, 8.2, 1.4);
      wingBadge(ctx, team, -2.6, -8.2, 1.4);
    } else if (kind === 'pathfinder') {
      gfacet(ctx, chamfer(-8.4, -1.05, 10.4, 2.1, 1.0), a, 0.4, LB.enamel, 0.2, fine ? 0.4 : 0.55);
      gauge(ctx, -4.6, -12.2, 1.2, 8, loaded, true);
      wingBadge(ctx, team, -6.2, 9.4, 1.3);
    } else {
      wingBadge(ctx, team, -6.4, -8.6, 1.3);
      wingBadge(ctx, team, -6.4, 8.6, 1.3);
    }
    numeral(ctx, AIR_NO[kind], kind === 'jammer' ? 7.4 : -9.6, 0, 1.5, team.stripe, Math.PI / 2);
  };
}

function bomberArt(kind: 'bomber' | 'firebrand' | 'heavybomber' | 'lifter'): AirFn {
  return (ctx, team, p, a, part) => {
    const fine = lod(ctx) >= FINE;
    const heavy = kind === 'heavybomber' || kind === 'lifter';
    const engines: [number, number][] = heavy
      ? [
          [1.6, 6.5],
          [0.5, 12.5],
        ]
      : [
          [-0.5, 7.5],
          [-4.5, 13],
        ];
    if (part === 'live') {
      for (const s of [-1, 1])
        for (const [ex, ey] of engines) {
          if (heavy) prop(ctx, team, ex + 3.6, s * ey, 2.9, p.t * 44 + ey);
          ctx.fillStyle = p.moving ? 'rgba(255,170,90,0.75)' : 'rgba(120,90,70,0.6)';
          ctx.fillRect(ex - 3.7, s * ey - 0.6, 0.8, 1.2);
        }
      return;
    }
    const P = PLANS[kind];
    planform(ctx, kind, team, a, fine, heavy ? 19 : 18, 1.4);
    if (kind === 'firebrand') {
      // The incendiaries' warning: butane-orange chevrons on each wing.
      ctx.fillStyle = LB.butano;
      for (const s of [-1, 1]) {
        poly(ctx, [
          [-3.2, s * 15.2],
          [-1.4, s * 11.6],
          [-3.2, s * 11.6],
          [-5.0, s * 15.2],
        ]);
        ctx.fill();
      }
    }
    for (const s of [-1, 1]) for (const [ex, ey] of engines) nacelle(ctx, a, ex, s * ey, 6, heavy ? 1.2 : 1.3, fine);
    fuselage(ctx, a, P.fus, team, 6.4, fine);
    canopy(ctx, a, heavy ? 12 : 11, 2.6, 1.8, fine);
    if (heavy) {
      // The tall fin, seen from above as a dark spine.
      gfacet(ctx, box(-19.2, -0.6, 7, 1.2), a, 0.3, { main: team.dark, dark: '#000000', light: team.main }, 0, 0.35);
    }
    // The bomb bay and the load left in it.
    const n = heavy ? 10 : 6;
    const bx0 = heavy ? -10 : -7;
    const bw = heavy ? 16 : 11;
    ctx.fillStyle = LB.ink;
    ctx.fillRect(bx0, -1.6, bw, 3.2);
    const bombs = Math.round(clamp01(p.cargo, 0) * n);
    for (let i = 0; i < bombs; i++) {
      const bx = heavy ? bx0 + 0.5 + (i % 5) * 3.1 : bx0 + 0.6 + i * 1.75;
      const by = heavy ? (i < 5 ? -1.3 : 0.15) : -0.9;
      const bw2 = heavy ? 2.3 : 1.3;
      const bh = heavy ? 1.15 : 1.8;
      ctx.fillStyle = kind === 'firebrand' ? LB.butano : LB.bone;
      ctx.fillRect(bx, by, bw2, bh);
      ctx.fillStyle = team.main;
      ctx.fillRect(bx + bw2 * 0.6, by, bw2 * 0.15, bh);
    }
    if (fine) {
      ctx.strokeStyle = 'rgba(255,255,255,0.18)';
      ctx.lineWidth = 0.2;
      ctx.strokeRect(bx0, -1.6, bw, 3.2);
    }
    wingBadge(ctx, team, heavy ? -3 : -6, -15, 1.6);
    wingBadge(ctx, team, heavy ? -3 : -6, 15, 1.6);
    numeral(ctx, AIR_NO[kind], -13, 0, 1.9, team.stripe, Math.PI / 2);
  };
}

/** The Shadow Bomber's planes: the flying wing cut along its ridges, each plane lit by its own lean. */
const WING_STEALTH: Tone = { main: '#353c42', dark: '#111417', light: '#6a737b' };
const shadowArt: AirFn = (ctx, team, p, a, part) => {
  const fine = lod(ctx) >= FINE;
  if (part === 'live') return;
  const out: Pt[] = [
    [13, 0],
    [-4, -22],
    [-8, -19],
    [-5, -13],
    [-9, -8],
    [-6, -3],
    [-9, 0],
    [-6, 3],
    [-9, 8],
    [-5, 13],
    [-8, 19],
    [-4, 22],
  ];
  ctx.fillStyle = WING_STEALTH.main;
  poly(ctx, out);
  ctx.fill();
  // Four planes meeting at the spine and the wing ridges, each toned by its lean.
  const planes: [Pt[], number, number][] = [
    [
      [
        [13, 0],
        [-4, -22],
        [-2, -8],
        [2, 0],
      ],
      -0.5,
      -0.6,
    ],
    [
      [
        [13, 0],
        [2, 0],
        [-2, 8],
        [-4, 22],
      ],
      -0.5,
      0.6,
    ],
    [
      [
        [2, 0],
        [-2, -8],
        [-4, -22],
        [-8, -19],
        [-5, -13],
        [-9, -8],
        [-6, -3],
        [-9, 0],
      ],
      0.6,
      -0.4,
    ],
    [
      [
        [2, 0],
        [-9, 0],
        [-6, 3],
        [-9, 8],
        [-5, 13],
        [-8, 19],
        [-4, 22],
        [-2, 8],
      ],
      0.6,
      0.4,
    ],
  ];
  for (const [pts, nx, ny] of planes) {
    ctx.fillStyle = planeTone(WING_STEALTH, sun(a, nx, ny) * 0.8);
    poly(ctx, pts);
    ctx.fill();
  }
  ctx.strokeStyle = LB.outline;
  ctx.lineWidth = fine ? 0.5 : 0.7;
  poly(ctx, out);
  ctx.stroke();
  // The side's colour only as pinstripes down both leading edges: the livery at its quietest.
  ctx.strokeStyle = team.main;
  ctx.lineWidth = fine ? 0.7 : 0.9;
  ctx.beginPath();
  ctx.moveTo(10.4, -0.9);
  ctx.lineTo(-3.4, -19);
  ctx.moveTo(10.4, 0.9);
  ctx.lineTo(-3.4, 19);
  ctx.stroke();
  canopy(ctx, a, 6, 2.6, 1.3, fine);
  ctx.fillStyle = LB.ink;
  for (const s of [-1, 1]) {
    poly(ctx, [
      [3, s * 3.6],
      [0, s * 5.8],
      [-1.4, s * 5.2],
      [1.6, s * 3.2],
    ]);
    ctx.fill();
  }
  numeral(ctx, AIR_NO.shadowbomber, -3.4, 0, 1.6, mix(WING_STEALTH.main, team.main, 0.55), Math.PI / 2);
  if (fine) {
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 0.2;
    ctx.beginPath();
    ctx.moveTo(2, 0);
    ctx.lineTo(-9, 0);
    ctx.stroke();
  }
};

const stratosArt: AirFn = (ctx, team, p, a, part) => {
  const fine = lod(ctx) >= FINE;
  if (part === 'live') {
    const g = ctx.createLinearGradient(-6, 0, -46, 0);
    g.addColorStop(0, 'rgba(240,244,248,0.55)');
    g.addColorStop(1, 'rgba(240,244,248,0)');
    ctx.fillStyle = g;
    for (const s of [-1, 1]) ctx.fillRect(-46, s * 6 - 0.9, 40, 1.8);
    return;
  }
  const k: Tone = { main: '#3e454b', dark: '#1d2226', light: '#6d767e' };
  for (const w of PLANS.stratos.wings) {
    const top = gfacet(ctx, w, a, 0.6, k, 0, fine ? 0.45 : 0.6);
    const side = top.reduce((s, q) => s + q[1], 0) > 0 ? 1 : -1;
    ctx.save();
    poly(ctx, top);
    ctx.clip();
    ctx.fillStyle = team.main;
    ctx.fillRect(-6, side > 0 ? 18.6 : -22, 8, 3.4);
    ctx.fillStyle = team.stripe;
    ctx.fillRect(-6, side > 0 ? 18 : -18.6, 8, 0.6);
    ctx.restore();
  }
  gfacet(ctx, PLANS.stratos.tails[0], a, 0.4, k, 0, fine ? 0.4 : 0.55);
  fuselage(ctx, a, PLANS.stratos.fus, team, 2, fine, { main: '#4d555c', dark: '#22272b', light: '#80898f' }, 0.1);
  ctx.fillStyle = team.main;
  ctx.fillRect(1.6, -1.6, 0.8, 3.2);
  canopy(ctx, a, 6.4, 1.8, 0.9, fine);
};

const AIR_ART: Record<AirKind, AirFn> = {
  scoutdrone: droneArt('scoutdrone'),
  strikedrone: droneArt('strikedrone'),
  kestrel: gunshipArt('kestrel'),
  gunship: gunshipArt('gunship'),
  warhawk: warhawkArt,
  carrier: carrierArt,
  reconplane: reconArt,
  interceptor: jetArt('interceptor'),
  strikefighter: jetArt('strikefighter'),
  jammer: jetArt('jammer'),
  pathfinder: jetArt('pathfinder'),
  bomber: bomberArt('bomber'),
  firebrand: bomberArt('firebrand'),
  heavybomber: bomberArt('heavybomber'),
  shadowbomber: shadowArt,
  stratos: stratosArt,
  // Round two.
  blackhawk: gunshipArt('blackhawk'),
  lifter: bomberArt('lifter'),
  sonicjet: jetArt('sonicjet'),
};
const AIR_ANGLES = 64;

/**
 * An aircraft: the airframe stamped from the cache (by kind, side, facing, damage band and load),
 * then its moving parts live in the same quantised frame, then the live damage and, below a
 * quarter, a smoke trail.
 */
function drawAircraft(ctx: Ctx, kind: AirKind, team: Team, p: UnitPose) {
  const hp = clamp01(p.hp, 1);
  const P = PLANS[kind];
  const hf = Math.round(frac(p.hull / TAU) * AIR_ANGLES) % AIR_ANGLES;
  const a = (hf / AIR_ANGLES) * TAU;
  const hurt = hp < 0.25 ? 3 : hp < 0.5 ? 2 : hp < 0.7 ? 1 : 0;
  const hpq = [1, 0.6, 0.4, 0.2][hurt];
  const cargo = Math.round(clamp01(p.cargo, 0) * 12);
  const fn = AIR_ART[kind];
  const len = Math.min(30, P.fus.reduce((m, q) => Math.max(m, Math.abs(q[0])), 0) * 2 * P.s);
  const wid = Math.min(11, Math.max(6, P.fus.reduce((m, q) => Math.max(m, Math.abs(q[1])), 0) * 2.6 * P.s));
  const stratos = kind === 'stratos';
  ctx.save();
  if (stratos) alpha(ctx, 0.85);
  sprite(ctx, `air${kind}${team.mark}/${hf}/${hurt}/${cargo}`, AIR_HALF[kind], g => {
    g.rotate(a);
    g.scale(P.s, P.s);
    fn(g, team, { ...p, hull: a, cargo: cargo / 12, hp: hpq, sinceShot: 9, firing: false, moving: false, t: 0 }, a, 'body');
    hullDamage(g, hpq, 0, len / P.s, wid / P.s, 'static');
  });
  if (stratos) alpha(ctx, 1);
  ctx.rotate(a);
  ctx.scale(P.s, P.s);
  fn(ctx, team, p, a, 'live');
  hullDamage(ctx, hp, p.t, len / P.s, wid / P.s, 'live');
  if (hp < 0.25) smokeTrail(ctx, -len / P.s / 2 + 2, 0, p.t);
  ctx.restore();
  if (stratos) {
    // The designation ring it casts below, faint and turning.
    ctx.save();
    ctx.strokeStyle = 'rgba(255,90,70,0.28)';
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 6]);
    ctx.lineDashOffset = -p.t * 12;
    circle(ctx, 0, 0, 30);
    ctx.stroke();
    ctx.restore();
  }
}

function drawGunship(ctx: Ctx, team: Team, p: UnitPose) {
  drawAircraft(ctx, 'gunship', team, p);
}
function drawKestrel(ctx: Ctx, team: Team, p: UnitPose) {
  drawAircraft(ctx, 'kestrel', team, p);
}
function drawWarhawk(ctx: Ctx, team: Team, p: UnitPose) {
  drawAircraft(ctx, 'warhawk', team, p);
}
function drawCarrier(ctx: Ctx, team: Team, p: UnitPose) {
  drawAircraft(ctx, 'carrier', team, p);
}
function drawScoutDrone(ctx: Ctx, team: Team, p: UnitPose) {
  drawAircraft(ctx, 'scoutdrone', team, p);
}
function drawStrikeDrone(ctx: Ctx, team: Team, p: UnitPose) {
  drawAircraft(ctx, 'strikedrone', team, p);
}
function drawReconPlane(ctx: Ctx, team: Team, p: UnitPose) {
  drawAircraft(ctx, 'reconplane', team, p);
}
function drawInterceptor(ctx: Ctx, team: Team, p: UnitPose) {
  drawAircraft(ctx, 'interceptor', team, p);
}
function drawStrikeFighter(ctx: Ctx, team: Team, p: UnitPose) {
  drawAircraft(ctx, 'strikefighter', team, p);
}
function drawJammer(ctx: Ctx, team: Team, p: UnitPose) {
  drawAircraft(ctx, 'jammer', team, p);
}
function drawPathfinder(ctx: Ctx, team: Team, p: UnitPose) {
  drawAircraft(ctx, 'pathfinder', team, p);
}
function drawBomber(ctx: Ctx, team: Team, p: UnitPose) {
  drawAircraft(ctx, 'bomber', team, p);
}
function drawFirebrand(ctx: Ctx, team: Team, p: UnitPose) {
  drawAircraft(ctx, 'firebrand', team, p);
}
function drawHeavyBomber(ctx: Ctx, team: Team, p: UnitPose) {
  drawAircraft(ctx, 'heavybomber', team, p);
}
function drawShadowBomber(ctx: Ctx, team: Team, p: UnitPose) {
  drawAircraft(ctx, 'shadowbomber', team, p);
}
function drawStratos(ctx: Ctx, team: Team, p: UnitPose) {
  drawAircraft(ctx, 'stratos', team, p);
}

/**
 * An aircraft's shadow on the ground below it, at (x, y): the same planform the body is drawn
 * from (PLANS), flattened and dark, its rotor discs faint. The caller draws the aircraft itself
 * AIR_LIFT tiles higher.
 */
export function drawAirShadow(ctx: Ctx, kind: UnitKind, x: number, y: number, hull: number): void {
  const P = (PLANS as Partial<Record<UnitKind, Plan>>)[kind];
  ctx.save();
  ctx.translate(x + 5, y + 4);
  ctx.rotate(hull);
  ctx.fillStyle = 'rgba(0,0,0,0.26)';
  if (!P) {
    ctx.beginPath();
    ctx.ellipse(0, 0, 11, 4.4, 0, 0, TAU);
    ctx.fill();
    ctx.restore();
    return;
  }
  ctx.scale(P.s, P.s);
  ctx.beginPath();
  for (const pts of [P.fus, ...P.wings, ...P.tails, ...(P.extra ?? [])]) {
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.closePath();
  }
  ctx.fill('nonzero');
  if (P.rotors) {
    ctx.fillStyle = 'rgba(0,0,0,0.1)';
    for (const [rx, r] of P.rotors) {
      if (kind === 'scoutdrone') {
        for (const [dx, dy] of [
          [5, 5],
          [-5, 5],
          [5, -5],
          [-5, -5],
        ]) {
          circle(ctx, dx, dy, 3.4);
          ctx.fill();
        }
        break;
      }
      circle(ctx, rx, 0, r);
      ctx.fill();
    }
  }
  ctx.restore();
}

// ---- The Mobile SAM (model 37), in the Lauburu vehicle language ---------------------------------

const SAM_CHASSIS: Pt[] = [
  [-12.4, -5.4],
  [5.4, -5.4],
  [6.4, -4.4],
  [6.4, 4.4],
  [5.4, 5.4],
  [-12.4, 5.4],
  [-13.2, 4.4],
  [-13.2, -4.4],
];
const SAM_BOX: Pt[] = chamfer(-6.2, -4.9, 13, 9.8, 1.2);

/**
 * The Mobile SAM, along +x: a six-wheeled truck (hull) whose bed is ruled in court lines with
 * signal stabiliser jacks at its corners and a faceted cab carrying the badge, and a turning
 * launcher box (turret) in the side's colour with four tubes, the one just fired dark.
 */
function drawMobileSam(ctx: Ctx, team: Team, p: UnitPose, layer: Layer = 'all') {
  const hp = clamp01(p.hp, 1);
  const firing = p.firing ?? p.sinceShot < 0.15;
  const fine = lod(ctx) >= FINE;
  if (layer !== 'turret') {
    const a = p.hull;
    castShadow(ctx, a, chamfer(-13.2, -7.4, 26.2, 14.8, 2));
    ctx.save();
    ctx.rotate(a);
    for (const s of [-1, 1]) for (const x of [-9.4, -4.2, 7.6]) tyre(ctx, a, x, s * 6.2, 4.4, 2.6, p.t, p.moving);
    // Stabiliser jacks at the bed's corners, signal yellow.
    ctx.fillStyle = LB.signal;
    for (const s of [-1, 1]) for (const x of [-12.2, 3.4]) ctx.fillRect(x, s * 6.4 - 0.6, 1.4, 1.2);
    facet(ctx, SAM_CHASSIS, a, 1.0, team, HULL_LIFT);
    // The bed: a dark well ruled like a frontón floor, under the launcher's ring.
    ctx.fillStyle = mix(team.main, team.dark, 0.55);
    ctx.fillRect(-12, -3.9, 15.6, 7.8);
    courtLines(ctx, -11.6, 3.2, -3.6, 1.3, 12, team.stripe);
    courtLines(ctx, -11.6, 3.2, 2.3, 1.3, 12, team.stripe);
    gunwale(ctx, team, -12.4, 4.2, 4.85, 0);
    cab(ctx, a, team, 5.6, 12.6, 5.0);
    insignia(ctx, team, 7.6, 0, 1.4);
    numeral(ctx, '37', -11.0, 0, 2.0, team.stripe, Math.PI / 2);
    headlamp(ctx, 12.2, -3.9, p.moving, 0.9);
    headlamp(ctx, 12.2, 3.9, p.moving, 0.9);
    ctx.strokeStyle = 'rgba(10,12,14,0.55)';
    ctx.lineWidth = 0.6;
    circle(ctx, -3, 0, 4.6);
    ctx.stroke();
    seams(ctx, [[3.6, -5, 3.6, 5]], [-10, -4.6, -6, -4.6, -2, -4.6, 2, -4.6, -10, 4.6, -6, 4.6, -2, 4.6, 2, 4.6]);
    hullDamage(ctx, hp, p.t, 24, 13, layer === 'all' ? 'both' : 'static');
    ctx.restore();
  }
  if (layer !== 'hull') {
    const a = p.turret;
    ctx.save();
    ctx.translate(-3, 0);
    ctx.rotate(a);
    turretShadow(ctx, a, SAM_BOX);
    const top = facet(ctx, SAM_BOX, a, 0.9, team, TURRET_LIFT);
    ctx.strokeStyle = team.stripe;
    ctx.globalAlpha = baseAlpha * 0.6;
    ctx.lineWidth = 0.4;
    poly(ctx, inset(top, 0.5));
    ctx.stroke();
    ctx.globalAlpha = baseAlpha;
    // The tube face: a gunmetal plate with four mouths, a bone nose in each loaded tube.
    facet(ctx, box(4.8, -4.6, 2.4, 9.2), a, 0.45, LB.gunmetal);
    for (const [i, y] of [-3.3, -1.1, 1.1, 3.3].entries()) {
      const spent = firing && i === 0;
      disc(ctx, 6.6, y, 0.95, LB.ink);
      if (!spent) {
        disc(ctx, 6.75, y, 0.62, LB.bone);
        if (fine) disc(ctx, 7.0, y, 0.25, GR.red);
      }
    }
    if (firing && p.sinceShot < 0.08) cutFlash(ctx, 7.6, -3.3, 4);
    insignia(ctx, team, -2.6, 0, 1.5);
    if (fine) {
      ctx.fillStyle = LB.ink;
      ctx.fillRect(-5.6, -4.2, 1.2, 8.4);
      sight(ctx, 2.2, -4.4, 1.8, 1.2);
    }
    ctx.restore();
  }
}

// ---------------------------------------------------------------------------------------------
// Armour Command (round 11, setup.armourCommand; fireline-round11-vehicles.md). Its four vehicles,
// drawn through drawVehicleCached like the rest, and the Armour Works in the Baserri kit.

/** The Tank Destroyer: a low, wide casemate on tracks with a long gun fixed in its front plate. */
function drawTankDestroyer(ctx: Ctx, team: Team, p: UnitPose, layer: Layer = 'all') {
  const hp = clamp01(p.hp, 1);
  const firing = p.firing ?? p.sinceShot < 0.15;
  if (layer !== 'turret') {
    const a = p.hull;
    bodyShadow(ctx, a, 27, 21, 4);
    ctx.save();
    ctx.rotate(a);
    track(ctx, a, -13, 13, -8, 5.2, p.t, p.moving);
    track(ctx, a, -13, 13, 8, 5.2, p.t, p.moving);
    // The casemate: a wedge, lower at the front.
    ctx.fillStyle = litGrad(ctx, a, 12, team.main, team.dark);
    ctx.beginPath();
    ctx.moveTo(-11.5, -6.4);
    ctx.lineTo(7.5, -6.4);
    ctx.lineTo(11.5, -3.6);
    ctx.lineTo(11.5, 3.6);
    ctx.lineTo(7.5, 6.4);
    ctx.lineTo(-11.5, 6.4);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.55)';
    ctx.lineWidth = 0.9;
    ctx.stroke();
    // The sloped front plate, lit, and the engine deck at the stern.
    ctx.fillStyle = litGrad(ctx, a, 6, team.light, team.main);
    ctx.beginPath();
    ctx.moveTo(3, -5.2);
    ctx.lineTo(10.4, -3);
    ctx.lineTo(10.4, 3);
    ctx.lineTo(3, 5.2);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = mix(team.main, team.dark, 0.55);
    ctx.fillRect(-10.6, -4.4, 4, 8.8);
    grille(ctx, -10.3, -4, 3.4, 3.2, 4);
    grille(ctx, -10.3, 0.8, 3.4, 3.2, 4);
    emblem(ctx, team, -3, 0, 1.5);
    hatch(ctx, a, -1, -3, 1.6, mix(team.main, team.dark, 0.35));
    headlamp(ctx, 10.8, -4.6, p.moving);
    headlamp(ctx, 10.8, 4.6, p.moving);
    hullDamage(ctx, hp, p.t, 24, 14, layer === 'all' ? 'both' : 'static');
    ctx.restore();
  }
  if (layer !== 'hull') {
    // The gun, in a ball mantlet on the front plate; it turns with the hull (the sim keeps the
    // turret on the hull's heading while it fights).
    const a = p.turret;
    ctx.save();
    ctx.rotate(a);
    const recoil = Math.max(0, 2.2 - p.sinceShot * 10);
    gun(ctx, a, team, 6, 15, 2.6, recoil, firing);
    ctx.fillStyle = LB.gunmetal.main;
    circle(ctx, 7.2 - recoil * 0.3, 0, 2.4);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.5)';
    ctx.lineWidth = 0.6;
    ctx.stroke();
    ctx.restore();
  }
}

/** The APC: a tall boxy hull on six wheels, a rear door and a small machine-gun cupola. */
function drawApc(ctx: Ctx, team: Team, p: UnitPose, layer: Layer = 'all') {
  const hp = clamp01(p.hp, 1);
  const firing = p.firing ?? p.sinceShot < 0.15;
  if (layer !== 'turret') {
    const a = p.hull;
    bodyShadow(ctx, a, 26, 18, 4);
    ctx.save();
    ctx.rotate(a);
    for (const side of [-1, 1]) for (const x of [-8, -1.5, 6]) {
      ctx.fillStyle = '#161818';
      rrect(ctx, x - 2.6, side * 6.3 - 2.1, 5.2, 4.2, 1.6);
      ctx.fill();
      if (p.moving) {
        ctx.fillStyle = '#3a3d3e';
        ctx.fillRect(x - 0.4 + Math.sin(p.t * 30 + x) * 1.4, side * 6.3 - 1.6, 0.8, 3.2);
      }
    }
    ctx.fillStyle = litGrad(ctx, a, 12, team.main, team.dark);
    rrect(ctx, -12, -5.6, 24, 11.2, 2.4);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.55)';
    ctx.lineWidth = 0.9;
    ctx.stroke();
    // The bow slopes down to the driver's slit; the roof hatches over the troop bay; the rear door.
    ctx.fillStyle = litGrad(ctx, a, 6, team.light, team.main);
    rrect(ctx, 6, -5, 6, 10, 1.6);
    ctx.fill();
    ctx.fillStyle = '#20343e';
    ctx.fillRect(10.2, -2.6, 1.1, 5.2);
    ctx.fillStyle = mix(team.main, team.dark, 0.3);
    for (const y of [-3.4, 0.6]) rrect(ctx, -8.5, y, 6, 2.8, 0.8), ctx.fill();
    ctx.fillStyle = team.stripe;
    ctx.fillRect(-11.8, -3, 1, 6);
    emblem(ctx, team, 2.5, 0, 1.3);
    hullDamage(ctx, hp, p.t, 24, 13, layer === 'all' ? 'both' : 'static');
    ctx.restore();
  }
  if (layer !== 'hull') {
    const a = p.turret;
    ctx.save();
    ctx.translate(1.5, 0);
    ctx.rotate(a);
    gun(ctx, a, null, 2.5, 6.5, 1, 0, firing, false);
    ctx.fillStyle = litGrad(ctx, a, 4, team.light, team.dark);
    circle(ctx, 0, 0, 3);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.6)';
    ctx.lineWidth = 0.6;
    ctx.stroke();
    ctx.restore();
  }
}

/** The Mortar Carrier: a light open-topped track with a mortar tube in its fighting compartment. */
function drawMortarCarrier(ctx: Ctx, team: Team, p: UnitPose, layer: Layer = 'all') {
  const hp = clamp01(p.hp, 1);
  const firing = p.firing ?? p.sinceShot < 0.15;
  if (layer !== 'turret') {
    const a = p.hull;
    bodyShadow(ctx, a, 24, 17, 4);
    ctx.save();
    ctx.rotate(a);
    track(ctx, a, -11, 11, -6.6, 4.2, p.t, p.moving);
    track(ctx, a, -11, 11, 6.6, 4.2, p.t, p.moving);
    ctx.fillStyle = litGrad(ctx, a, 11, team.main, team.dark);
    rrect(ctx, -10.5, -5, 21, 10, 1.8);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.55)';
    ctx.lineWidth = 0.9;
    ctx.stroke();
    // The open compartment, dark inside, with ammunition racks along its walls.
    ctx.fillStyle = '#23262a';
    rrect(ctx, -8.6, -3.6, 11.6, 7.2, 1.2);
    ctx.fill();
    ctx.fillStyle = '#a88b4a';
    for (let i = 0; i < 4; i++) ctx.fillRect(-8 + i * 2.6, -3.3, 1.4, 1.2), ctx.fillRect(-8 + i * 2.6, 2.1, 1.4, 1.2);
    ctx.fillStyle = litGrad(ctx, a, 5, team.light, team.main);
    rrect(ctx, 4.4, -4.4, 5.6, 8.8, 1.4);
    ctx.fill();
    emblem(ctx, team, 7, 0, 1.2);
    headlamp(ctx, 9.8, -3.8, p.moving);
    headlamp(ctx, 9.8, 3.8, p.moving);
    hullDamage(ctx, hp, p.t, 21, 10, layer === 'all' ? 'both' : 'static');
    ctx.restore();
  }
  if (layer !== 'hull') {
    // The tube, short and fat, pointing where it lobs; a puff at its mouth as it fires.
    const a = p.turret;
    ctx.save();
    ctx.translate(-2.5, 0);
    ctx.rotate(a);
    ctx.fillStyle = LB.gunmetal.dark;
    circle(ctx, 0, 0, 2.6);
    ctx.fill();
    ctx.fillStyle = LB.gunmetal.main;
    rrect(ctx, -0.5, -1.4, 6.5, 2.8, 1.2);
    ctx.fill();
    ctx.fillStyle = '#0d0f10';
    circle(ctx, 6, 0, 1.1);
    ctx.fill();
    if (firing && p.sinceShot < 0.1) {
      ctx.fillStyle = 'rgba(220,214,200,0.8)';
      circle(ctx, 7.6, 0, 2.6);
      ctx.fill();
    }
    ctx.restore();
  }
}

/** The Pioneer: a heavy tracked engineer vehicle with a dozer blade, a jib crane and mine racks. */
function drawPioneer(ctx: Ctx, team: Team, p: UnitPose, layer: Layer = 'all') {
  const hp = clamp01(p.hp, 1);
  if (layer !== 'turret') {
    const a = p.hull;
    bodyShadow(ctx, a, 28, 21, 4);
    ctx.save();
    ctx.rotate(a);
    track(ctx, a, -12.6, 11, -7.8, 5, p.t, p.moving);
    track(ctx, a, -12.6, 11, 7.8, 5, p.t, p.moving);
    // The dozer blade across the bow, on its arms.
    ctx.fillStyle = LB.gunmetal.dark;
    ctx.fillRect(10.2, -7, 2, 2.4);
    ctx.fillRect(10.2, 4.6, 2, 2.4);
    ctx.fillStyle = litGrad(ctx, a, 9, '#c9b04a', '#7c6a22');
    rrect(ctx, 12, -10, 2.6, 20, 0.8);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.6)';
    ctx.lineWidth = 0.6;
    ctx.stroke();
    ctx.fillStyle = litGrad(ctx, a, 12, team.main, team.dark);
    rrect(ctx, -12, -6.2, 22.4, 12.4, 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.55)';
    ctx.lineWidth = 0.9;
    ctx.stroke();
    // Mine racks on the rear deck: three discs a side.
    for (const y of [-3.6, 3.6])
      for (let i = 0; i < 3; i++) {
        ctx.fillStyle = '#4b5034';
        circle(ctx, -9.4 + i * 3, y, 1.25);
        ctx.fill();
        ctx.strokeStyle = 'rgba(0,0,0,0.5)';
        ctx.lineWidth = 0.4;
        ctx.stroke();
      }
    // Hazard chevrons on the bow.
    ctx.fillStyle = '#d8b23a';
    for (let i = 0; i < 3; i++) ctx.fillRect(6.4, -5 + i * 3.6, 3, 1.6);
    emblem(ctx, team, 1.5, 0, 1.4);
    hullDamage(ctx, hp, p.t, 24, 14, layer === 'all' ? 'both' : 'static');
    ctx.restore();
  }
  if (layer !== 'hull') {
    // The jib crane, slewing with the turret.
    const a = p.turret;
    ctx.save();
    ctx.translate(-1, 0);
    ctx.rotate(a);
    ctx.fillStyle = litGrad(ctx, a, 4, '#d2bd5a', '#80701f');
    circle(ctx, 0, 0, 3);
    ctx.fill();
    ctx.fillStyle = '#c9b04a';
    ctx.fillRect(0, -0.8, 10, 1.6);
    ctx.strokeStyle = 'rgba(0,0,0,0.5)';
    ctx.lineWidth = 0.5;
    ctx.strokeRect(0, -0.8, 10, 1.6);
    ctx.fillStyle = '#2a2a2a';
    ctx.fillRect(9.2, -0.3, 1.6, 0.6);
    ctx.restore();
  }
}

/**
 * The Armour Works (3x3): a long assembly hall under a sawtooth roof in the side's colour, a test
 * track round the yard with a ramp, and a gantry crane over the finishing bay that runs while it works.
 */
function drawArmourWorks(ctx: Ctx, w: number, h: number, team: Team, p: BuildingPose, L = ST | LV) {
  const on = !p.lowPower;
  if (L & ST) {
    plinth(ctx, 2, 2, w - 4, h - 4);
    yard(ctx, 4.6, 4.6, w - 9.2, h - 9.2, 'earth');
    // The test track: an oval of churned ground with a concrete ramp on its far side.
    ctx.strokeStyle = 'rgba(70,56,38,0.55)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.ellipse(w / 2, h * 0.76, w * 0.36, h * 0.14, 0, 0, TAU);
    ctx.stroke();
    ctx.fillStyle = BS.setts.main;
    ctx.fillRect(w * 0.7, h * 0.86, 12, 5);
    ctx.fillStyle = BS.setts.dark;
    ctx.fillRect(w * 0.7, h * 0.86 + 4, 12, 1);
    // The hall.
    sawtooth(ctx, 6, 6, w - 12, h * 0.5, 4, team, 5, team.stripe);
    roofOutline(ctx, 6, 6, w - 12, h * 0.5);
    band(ctx, team, 6.2, 6 + h * 0.5 - 1.6, w - 12.4, 1.4);
    roofBadge(ctx, team, w - 18, h * 0.5 - 4, 3.6);
    // The bay door's canopy.
    ctx.fillStyle = BS.iron.dark;
    ctx.fillRect(w * 0.3, 6 + h * 0.5, w * 0.4, 4.4);
    ctx.fillStyle = mix(team.main, team.dark, 0.4);
    ctx.fillRect(w * 0.3, 6 + h * 0.5, w * 0.4, 1.4);
    // A finished hull waiting in the yard, under a tarpaulin.
    ctx.fillStyle = '#5d6a4c';
    rrect(ctx, 10, h * 0.66, 18, 10, 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.4)';
    ctx.lineWidth = 0.7;
    ctx.stroke();
  }
  if (L & LV) {
    const work = !!p.working;
    // The gantry over the finishing bay, running while it works.
    const gx = work ? w * 0.32 + (0.5 + 0.5 * Math.sin(p.t * 0.8)) * w * 0.3 : w * 0.32;
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.fillRect(gx + 2, 6 + h * 0.5 + 5, 2.6, h * 0.36);
    ctx.fillStyle = LB.signal;
    ctx.fillRect(gx, 6 + h * 0.5 + 4, 2.6, h * 0.36);
    lamp(ctx, w - 9, 6 + h * 0.5 + 6, on && work, '#ffd27a', p.t, 2);
  }
}
