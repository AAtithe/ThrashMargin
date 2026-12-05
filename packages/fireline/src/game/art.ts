import type { BuildingKind, Owner, UnitKind } from '../sim/rules';
// round5:D. Neutral sites and tier three (fireline-round5-design.md, workstream D).
import type { SiteKind } from '../sim/rules';
import type { Building, GameState } from '../sim/types';
import { BUILDINGS, SUPPLY_LINK_RANGE } from '../sim/rules';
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

function shade(ctx: Ctx, x: number, y: number, w: number, h: number, light: string, dark: string) {
  const g = ctx.createLinearGradient(x, y, x + w * 0.4, y + h);
  g.addColorStop(0, light);
  g.addColorStop(1, dark);
  return g;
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

/** A jagged hole in plating, with a bent girder showing through and a lit lip. */
function brokenPanel(ctx: Ctx, x: number, y: number, r: number, seed: number) {
  scorch(ctx, x + r * 0.3, y + r * 0.3, r * 2.1, 0.55);
  // Bent plate around the hole, catching the light on its upper-left lip.
  ctx.fillStyle = 'rgba(205,200,188,0.45)';
  ctx.beginPath();
  for (let k = 0; k < 7; k++) {
    const a = (k / 7) * TAU + hash(seed + k) * 0.5;
    const d = r * (0.55 + hash(seed * 3 + k) * 0.5) + 1.2;
    const px = x + Math.cos(a) * d - 0.8;
    const py = y + Math.sin(a) * d - 0.8;
    if (k) ctx.lineTo(px, py);
    else ctx.moveTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#2a2622';
  ctx.beginPath();
  for (let k = 0; k < 7; k++) {
    const a = (k / 7) * TAU + hash(seed + k) * 0.5;
    const d = r * (0.55 + hash(seed * 3 + k) * 0.5);
    const px = x + Math.cos(a) * d;
    const py = y + Math.sin(a) * d;
    if (k) ctx.lineTo(px, py);
    else ctx.moveTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.5)';
  ctx.lineWidth = 0.7;
  ctx.stroke();
  ctx.strokeStyle = '#7d807a';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x - r * 0.7, y - r * 0.2);
  ctx.lineTo(x + r * 0.1, y + r * 0.15);
  ctx.lineTo(x + r * 0.6, y - r * 0.35);
  ctx.stroke();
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
    case 'gunboat':
    case 'destroyer':
    case 'submarine':
    case 'battleship':
    case 'landingcraft':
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
type VehicleKind = 'tank' | 'artillery' | 'buggy' | 'hauler' | 'ace' | 'flametank' | 'missilecarrier' | 'bastion' | 'flaktrack' | 'supplytruck';
type TrooperKind = 'rifleman' | 'rocketeer' | 'grenadier' | 'medic' | 'spy' | 'commando' | 'engineer' | 'skyhunter';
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
};
/** Half the side of a vehicle's sprite canvas: the Ace's twin barrels and pennant reach further. */
const VHALF: Record<VehicleKind, number> = { tank: 26, artillery: 26, buggy: 26, hauler: 26, ace: 31, flametank: 26, missilecarrier: 28, bastion: 40, flaktrack: 28, supplytruck: 26 };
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
  sprite(ctx, key, kind in HERO_SCALE ? 30 : 22, g =>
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

function barrel(ctx: Ctx, x0: number, len: number, w: number, recoil: number, hot: boolean) {
  const x = x0 - recoil;
  ctx.fillStyle = '#262a2b';
  ctx.fillRect(x, -w / 2, len, w);
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.fillRect(x, -w / 2, len, w * 0.3);
  // Bore evacuator band and muzzle brake.
  ctx.fillStyle = '#1a1c1d';
  ctx.fillRect(x + len * 0.45, -w / 2 - 0.4, 1.6, w + 0.8);
  ctx.fillRect(x + len - 2.4, -w / 2 - 0.7, 2.6, w + 1.4);
  if (hot) {
    ctx.fillStyle = 'rgba(255,160,70,0.8)';
    ctx.fillRect(x + len - 0.6, -w / 2 + 0.3, 1, w - 0.6);
  }
}

/**
 * Infantry, from above: shadow, legs, pack, shoulders, arms, weapon, helmet. Idle, the weapon is
 * carried at port across the chest; firing, it is shouldered and pointing at the target with the
 * stance braced, and a short flash leaves the muzzle.
 */
function drawTrooper(ctx: Ctx, kind: TrooperKind, team: Team, p: UnitPose) {
  if (kind === 'spy' || kind === 'commando' || kind === 'engineer') {
    drawHeroTrooper(ctx, kind, team, p);
    return;
  }
  const hp = clamp01(p.hp, 1);
  const firing = p.firing ?? p.sinceShot < 0.15;
  const step = p.moving ? Math.sin(p.t * 16) : 0;
  ctx.scale(1.6, 1.6);
  ctx.fillStyle = 'rgba(0,0,0,0.16)';
  ctx.beginPath();
  ctx.ellipse(1.6, 2.6, 5.2, 3.6, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.2)';
  ctx.beginPath();
  ctx.ellipse(1.4, 2.4, 3.8, 2.6, 0, 0, TAU);
  ctx.fill();
  ctx.save();
  ctx.rotate(p.turret);
  // Legs: striding when moving, braced apart when firing.
  ctx.strokeStyle = '#25261f';
  ctx.lineWidth = 1.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  if (firing && !p.moving) {
    ctx.moveTo(-0.6, -1.4);
    ctx.lineTo(1.6, -2.6);
    ctx.moveTo(-0.6, 1.4);
    ctx.lineTo(-2.8, 2.4);
  } else {
    ctx.moveTo(-0.8, -1.4);
    ctx.lineTo(-0.8 + step * 2.6, -1.8);
    ctx.moveTo(-0.8, 1.4);
    ctx.lineTo(-0.8 - step * 2.6, 1.8);
  }
  ctx.stroke();
  // Pack: the Medic carries a white kit with a green cross, the Grenadier a satchel of grenades.
  ctx.fillStyle = kind === 'medic' ? '#e2e0d4' : '#3c3f31';
  rrect(ctx, kind === 'medic' ? -4.2 : -3.6, -1.9, kind === 'medic' ? 2.8 : 2.2, 3.8, 0.8);
  ctx.fill();
  if (kind === 'medic') {
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 0.35;
    ctx.stroke();
    ctx.fillStyle = MEDIC_GREEN;
    ctx.fillRect(-3.15, -1.2, 0.7, 2.4);
    ctx.fillRect(-4, -0.35, 2.4, 0.7);
  } else if (kind === 'grenadier') {
    ctx.fillStyle = '#56603f';
    for (const gy of [-1.1, 0, 1.1]) {
      circle(ctx, -3.9, gy, 0.6);
      ctx.fill();
    }
  }
  // Shoulders in team colour, lit on the side toward the light.
  ctx.fillStyle = litGrad(ctx, p.turret, 3, team.light, team.main);
  ctx.beginPath();
  ctx.ellipse(0, 0, 2.3, 3.5, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = team.dark;
  ctx.lineWidth = 0.7;
  ctx.stroke();
  if (kind === 'medic') {
    // White armband with a green cross on the left shoulder.
    ctx.fillStyle = '#f2f0e6';
    ctx.fillRect(-1, -3.7, 2, 1.3);
    ctx.fillStyle = MEDIC_GREEN;
    ctx.fillRect(-0.2, -3.6, 0.45, 1.1);
    ctx.fillRect(-0.55, -3.27, 1.15, 0.42);
  } else if (kind === 'grenadier') {
    // A bandolier of grenades across the chest.
    ctx.strokeStyle = '#4a3c26';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(-1.4, -3);
    ctx.lineTo(1.3, 2.9);
    ctx.stroke();
    ctx.fillStyle = '#5c6842';
    for (let i = 0; i < 4; i++) {
      circle(ctx, -1 + i * 0.75, -2.1 + i * 1.6, 0.55);
      ctx.fill();
    }
  }
  // Arms and weapon.
  const skin = '#c8a07a';
  if (kind === 'rifleman') {
    if (firing) {
      ctx.strokeStyle = team.main;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(0.2, -2.4);
      ctx.lineTo(3.6, 0.9);
      ctx.moveTo(0.2, 2.6);
      ctx.lineTo(1.6, 1.4);
      ctx.stroke();
      ctx.fillStyle = '#17181a';
      ctx.fillRect(0.4, 0.75, 7.8, 1.2);
      ctx.fillStyle = '#5a4630';
      ctx.fillRect(0.4, 0.75, 2.2, 1.3);
      ctx.fillStyle = skin;
      circle(ctx, 3.7, 1.1, 0.55);
      ctx.fill();
      if (p.sinceShot < 0.08) {
        ctx.fillStyle = 'rgba(255,235,150,0.95)';
        ctx.beginPath();
        ctx.moveTo(8.2, 0.3);
        ctx.lineTo(10.6, 1.35);
        ctx.lineTo(8.2, 2.4);
        ctx.closePath();
        ctx.fill();
      }
    } else {
      ctx.strokeStyle = '#17181a';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(-0.8, 2.8);
      ctx.lineTo(4.6, -1.6);
      ctx.stroke();
      ctx.fillStyle = skin;
      circle(ctx, 1.6, 0.5, 0.55);
      ctx.fill();
    }
  } else if (kind === 'grenadier') {
    grenadierArms(ctx, team, p, firing, skin);
  } else if (kind === 'medic') {
    medicArms(ctx, team, p, skin);
  } else if (kind === 'skyhunter') {
    skyhunterArms(ctx, team, p, firing, skin);
  } else {
    // Rocket tube on the shoulder: level and forward when firing, angled back when carried.
    ctx.save();
    if (!firing) ctx.rotate(-0.35);
    ctx.fillStyle = '#44503d';
    ctx.fillRect(-3.4, -3.4, 10.4, 2.4);
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fillRect(-3.4, -3.4, 10.4, 0.7);
    ctx.fillStyle = '#1f241c';
    ctx.fillRect(6.4, -3.7, 1.5, 3);
    ctx.fillRect(-4, -3.6, 1, 2.8);
    ctx.fillStyle = ART.hazard;
    ctx.fillRect(1.8, -3.4, 0.8, 2.4);
    if (firing && p.sinceShot < 0.12) {
      // Back-blast.
      ctx.fillStyle = 'rgba(230,220,200,0.55)';
      circle(ctx, -6, -2.2, 2.2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,200,110,0.8)';
      circle(ctx, -4.8, -2.2, 1.1);
      ctx.fill();
    }
    ctx.restore();
    ctx.fillStyle = skin;
    circle(ctx, firing ? 2.6 : 2, firing ? -1 : -0.6, 0.55);
    ctx.fill();
  }
  // Helmet with a team band (the Medic's is white with a green cross; the Skyhunter's is pale grey).
  ctx.fillStyle = kind === 'medic' ? '#dcdcd0' : kind === 'skyhunter' ? '#8d969b' : '#4b543f';
  circle(ctx, 0.4, 0, 1.9);
  ctx.fill();
  if (kind === 'medic') {
    ctx.fillStyle = MEDIC_GREEN;
    ctx.fillRect(0.05, -0.95, 0.7, 1.9);
    ctx.fillRect(-0.55, -0.35, 1.9, 0.7);
  }
  ctx.strokeStyle = team.light;
  ctx.lineWidth = 0.55;
  ctx.beginPath();
  ctx.arc(0.4, 0, 1.55, -1.2, 1.2);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.25)';
  circle(ctx, -0.1, -0.6, 0.65);
  ctx.fill();
  ctx.restore();
  if (hp < 0.5) {
    // A field dressing, then a limp-and-smoulder.
    ctx.fillStyle = '#e9e4d6';
    ctx.fillRect(-1.6, -2.4, 1.6, 0.9);
    ctx.fillStyle = '#b8352a';
    ctx.fillRect(-1.1, -2.4, 0.6, 0.9);
    if (hp < 0.25) sparks(ctx, 0, -1, p.t, 2, 3);
  }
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

function heroLegs(ctx: Ctx, colour: string, width: number, step: number, braced: boolean) {
  ctx.strokeStyle = colour;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.beginPath();
  if (braced) {
    ctx.moveTo(-0.6, -1.5);
    ctx.lineTo(1.8, -2.9);
    ctx.moveTo(-0.6, 1.5);
    ctx.lineTo(-3, 2.6);
  } else {
    ctx.moveTo(-0.8, -1.4);
    ctx.lineTo(-0.8 + step * 2.6, -1.8);
    ctx.moveTo(-0.8, 1.4);
    ctx.lineTo(-0.8 - step * 2.6, 1.8);
  }
  ctx.stroke();
}

function drawHeroTrooper(ctx: Ctx, kind: 'spy' | 'commando' | 'engineer', team: Team, p: UnitPose) {
  const hp = clamp01(p.hp, 1);
  const firing = p.firing ?? p.sinceShot < 0.15;
  const step = p.moving ? Math.sin(p.t * 16) : 0;
  const skin = '#c8a07a';
  const sc = HERO_SCALE[kind];
  ctx.scale(sc, sc);
  ctx.fillStyle = 'rgba(0,0,0,0.16)';
  ctx.beginPath();
  ctx.ellipse(1.6, 2.6, kind === 'commando' ? 6 : 5.4, 3.8, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.2)';
  ctx.beginPath();
  ctx.ellipse(1.4, 2.4, kind === 'commando' ? 4.4 : 3.8, 2.8, 0, 0, TAU);
  ctx.fill();
  ctx.save();
  ctx.rotate(p.turret);

  if (kind === 'spy') {
    heroLegs(ctx, '#1d1d22', 1.3, step, false);
    // The long coat, flaring behind him with a split vent; a team-colour belt.
    ctx.fillStyle = litGrad(ctx, p.turret, 4, '#c4a874', '#6a5636');
    ctx.beginPath();
    ctx.moveTo(1.2, -1.9);
    ctx.quadraticCurveTo(0.2, -2.3, -1.2, -2.2);
    ctx.lineTo(-5.6 - step * 0.4, -2.8);
    ctx.lineTo(-6.0, -0.5);
    ctx.lineTo(-4.9, 0);
    ctx.lineTo(-6.0, 0.5);
    ctx.lineTo(-5.6 + step * 0.4, 2.8);
    ctx.lineTo(-1.2, 2.2);
    ctx.quadraticCurveTo(0.2, 2.3, 1.2, 1.9);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.55)';
    ctx.lineWidth = 0.6;
    ctx.stroke();
    ctx.strokeStyle = team.main;
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(-1.6, -2.3);
    ctx.lineTo(-1.6, 2.3);
    ctx.stroke();
    // Turned-up collar.
    ctx.fillStyle = '#7d6745';
    ctx.beginPath();
    ctx.ellipse(-0.3, 0, 1.2, 2.2, 0, 0, TAU);
    ctx.fill();
    // Pistol arm out when firing; hands in pockets otherwise.
    if (firing) {
      ctx.strokeStyle = '#4a453d';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(0.2, 1.8);
      ctx.lineTo(3.6, 0.6);
      ctx.stroke();
      ctx.fillStyle = '#141416';
      ctx.fillRect(3.4, 0.25, 2.2, 0.8);
      ctx.fillStyle = skin;
      circle(ctx, 3.5, 0.65, 0.5);
      ctx.fill();
      if (p.sinceShot < 0.08) {
        ctx.fillStyle = 'rgba(255,235,150,0.95)';
        circle(ctx, 6.2, 0.65, 0.9);
        ctx.fill();
      }
    }
    // Wide-brimmed hat with a team band: the silhouette that names him.
    ctx.fillStyle = '#26231f';
    circle(ctx, 0.2, 0, 2.75);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 0.4;
    ctx.beginPath();
    ctx.arc(0.2, 0, 2.55, Math.PI * 0.9, Math.PI * 1.6);
    ctx.stroke();
    ctx.fillStyle = '#423c34';
    ctx.beginPath();
    ctx.ellipse(0.3, 0, 1.75, 1.45, 0, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = team.main;
    ctx.lineWidth = 0.55;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(0,0,0,0.5)';
    ctx.lineWidth = 0.4;
    ctx.beginPath();
    ctx.moveTo(-0.9, 0);
    ctx.lineTo(1.4, 0);
    ctx.stroke();
  } else if (kind === 'commando') {
    heroLegs(ctx, '#262b1d', 1.7, step, firing && !p.moving);
    // Broad shoulders in olive, team patches on each.
    ctx.fillStyle = litGrad(ctx, p.turret, 4, '#7c8a5a', '#3c4529');
    ctx.beginPath();
    ctx.ellipse(-0.2, 0, 2.8, 4.3, 0, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.55)';
    ctx.lineWidth = 0.6;
    ctx.stroke();
    ctx.fillStyle = team.main;
    ctx.fillRect(-1.1, -4.1, 1.8, 1.1);
    ctx.fillRect(-1.1, 3.0, 1.8, 1.1);
    // Bandolier across the chest, brass rounds along it.
    ctx.strokeStyle = '#3d2b19';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(-2.2, -3.2);
    ctx.lineTo(1.8, 3.3);
    ctx.stroke();
    ctx.fillStyle = '#e0b04a';
    for (let i = 0; i < 6; i++) {
      const f = 0.1 + i * 0.15;
      ctx.fillRect(-2.2 + 4 * f - 0.35, -3.2 + 6.5 * f - 0.35, 0.7, 0.7);
    }
    // The heavy gun: level and blazing when firing, carried low across the body otherwise.
    ctx.save();
    if (!firing) {
      ctx.translate(0.4, 0.6);
      ctx.rotate(-0.55);
    }
    ctx.strokeStyle = skin;
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(0, -3.2);
    ctx.lineTo(3.8, 0.9);
    ctx.moveTo(0, 3.2);
    ctx.lineTo(1.4, 2.2);
    ctx.stroke();
    ctx.fillStyle = '#1a1b1d';
    ctx.fillRect(0.2, 0.7, 6.4, 2.1);
    ctx.fillStyle = '#2b2d30';
    ctx.fillRect(6.4, 1.1, 4.2, 1.3);
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    for (let i = 0; i < 4; i++) ctx.fillRect(6.8 + i * 0.95, 1.2, 0.4, 0.4);
    ctx.fillStyle = '#4a5233';
    ctx.fillRect(1.6, 2.8, 2.2, 1.7);
    ctx.fillStyle = '#c99a3a';
    ctx.fillRect(2.2, 2.6, 0.5, 0.6);
    ctx.fillRect(2.9, 2.6, 0.5, 0.6);
    if (firing && p.sinceShot < 0.1) {
      ctx.fillStyle = 'rgba(255,235,150,0.95)';
      ctx.beginPath();
      ctx.moveTo(10.6, 0.3);
      ctx.lineTo(13.6, 1.75);
      ctx.lineTo(10.6, 3.2);
      ctx.lineTo(11.4, 1.75);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(255,170,70,0.9)';
      circle(ctx, 11, 1.75, 1.1);
      ctx.fill();
    }
    ctx.restore();
    // Head and a beret slumped to one side, with a gold cap badge.
    ctx.fillStyle = skin;
    circle(ctx, 0.5, 0, 1.6);
    ctx.fill();
    ctx.fillStyle = team.dark;
    ctx.beginPath();
    ctx.ellipse(0.1, -0.45, 2.05, 1.75, -0.3, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.5)';
    ctx.lineWidth = 0.4;
    ctx.stroke();
    ctx.fillStyle = GOLD;
    circle(ctx, 1.1, -1.1, 0.5);
    ctx.fill();
  } else {
    heroLegs(ctx, '#2c3a52', 1.4, step, false);
    // Toolkit in the left hand: a red box with a handle.
    ctx.fillStyle = '#b8352a';
    rrect(ctx, -0.6, 3.1, 3.2, 1.9, 0.4);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.3)';
    ctx.fillRect(-0.6, 3.1, 3.2, 0.5);
    ctx.strokeStyle = '#222';
    ctx.lineWidth = 0.4;
    ctx.strokeRect(0.3, 2.7, 1.4, 0.5);
    // Shoulders in the hi-vis vest, reflective stripes across the back; team-colour sleeves.
    ctx.fillStyle = litGrad(ctx, p.turret, 3.5, '#ffc43a', '#d77d10');
    ctx.beginPath();
    ctx.ellipse(-0.1, 0, 2.4, 3.6, 0, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.5)';
    ctx.lineWidth = 0.6;
    ctx.stroke();
    ctx.strokeStyle = '#eef3f4';
    ctx.lineWidth = 0.55;
    ctx.beginPath();
    ctx.moveTo(-1.3, -3.2);
    ctx.lineTo(-1.3, 3.2);
    ctx.moveTo(-0.2, -3.5);
    ctx.lineTo(-0.2, 3.5);
    ctx.stroke();
    // Torch arm forward (further when welding), the other down to the toolkit.
    ctx.strokeStyle = team.main;
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    ctx.moveTo(0.2, -2.6);
    ctx.lineTo(p.repairing ? 3.4 : 2.4, -1.6);
    ctx.moveTo(0.2, 2.6);
    ctx.lineTo(1, 3.2);
    ctx.stroke();
    ctx.strokeStyle = '#3b3e40';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(p.repairing ? 3.2 : 2.2, -1.6);
    ctx.lineTo(p.repairing ? 5.6 : 4.4, -1.4);
    ctx.stroke();
    ctx.fillStyle = skin;
    circle(ctx, p.repairing ? 3.3 : 2.3, -1.6, 0.5);
    ctx.fill();
    // Hard hat with a brim and a ridge, a team sticker on the side.
    ctx.fillStyle = '#e8b51f';
    circle(ctx, 0.3, 0, 2.35);
    ctx.fill();
    ctx.fillStyle = '#ffd94a';
    circle(ctx, 0.35, 0, 1.85);
    ctx.fill();
    ctx.strokeStyle = 'rgba(120,80,0,0.6)';
    ctx.lineWidth = 0.5;
    ctx.beginPath();
    ctx.moveTo(-1.4, 0);
    ctx.lineTo(2.1, 0);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    circle(ctx, -0.2, -0.8, 0.6);
    ctx.fill();
    ctx.fillStyle = team.main;
    ctx.fillRect(-0.4, 0.8, 1.1, 0.7);
  }
  ctx.restore();
  if (hp < 0.5) {
    ctx.fillStyle = '#e9e4d6';
    ctx.fillRect(-1.6, -2.6, 1.6, 0.9);
    ctx.fillStyle = '#b8352a';
    ctx.fillRect(-1.1, -2.6, 0.6, 0.9);
  }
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
  if (pose.rise < 1) {
    // Rising out of the ground behind scaffolding.
    ctx.beginPath();
    ctx.rect(-4, h - (h + 8) * pose.rise, w + 8, (h + 8) * pose.rise + 4);
    ctx.clip();
  }
  // Ground shadow, cast down and to the right, with a soft outer edge.
  if (kind !== 'turret' && kind !== 'rocketturret' && kind !== 'wall' && kind !== 'flakcannon') {
    ctx.fillStyle = 'rgba(0,0,0,0.14)';
    rrect(ctx, 4, 5, w + 2, h + 2, 6);
    ctx.fill();
    ctx.fillStyle = ART.shadow;
    rrect(ctx, 5, 6, w - 2, h - 2, 4);
    ctx.fill();
  }
  const seed = (Math.round(x) * 7 + Math.round(y) * 13 + kind.charCodeAt(0) * 31) | 0;
  switch (kind) {
    case 'hq':
      drawHq(ctx, w, h, team, pose);
      break;
    case 'power':
      drawPower(ctx, w, h, team, pose);
      break;
    case 'refinery':
      drawRefinery(ctx, w, h, team, pose);
      break;
    case 'barracks':
      drawBarracks(ctx, w, h, team, pose);
      break;
    case 'factory':
      drawFactory(ctx, w, h, team, pose);
      break;
    case 'turret':
      drawTurret(ctx, w, h, team, pose);
      break;
    case 'uplink':
      drawUplink(ctx, w, h, team, pose);
      break;
    case 'techcentre':
      drawTechCentre(ctx, w, h, team, pose);
      break;
    case 'repairbay':
      drawRepairBay(ctx, w, h, team, pose);
      break;
    case 'wall':
      drawWall(ctx, team, pose);
      break;
    case 'rocketturret':
      drawRocketTurret(ctx, w, h, team, pose);
      break;
    case 'strikecommand':
      drawStrikeCommand(ctx, w, h, team, pose);
      break;
    case 'helipad':
      drawHelipad(ctx, w, h, team, pose);
      break;
    case 'shipyard':
      drawShipyard(ctx, w, h, team, pose);
      break;
    case 'flakcannon':
      drawFlakCannon(ctx, w, h, team, pose);
      break;
    case 'researchlab':
      drawResearchLab(ctx, w, h, team, pose);
      break;
    // round5:C begin. Engineering vehicles (fireline-round5-design.md): its structures' cases, appended here.
    case 'fieldyard':
      drawFieldYard(ctx, w, h, team, pose);
      break;
    // round5:C end.
    // round5:D begin. Tier three (fireline-round5-design.md): its structures' cases, appended here.
    case 'protoworks':
      drawProtoWorks(ctx, w, h, team, pose);
      break;
    case 'fortress':
      drawFortress(ctx, w, h, team, pose);
      break;
    // High tiers (2026-11-28).
    case 'battlecommand':
      drawBattleCommand(ctx, w, h, team, pose);
      break;
    case 'reactor':
      drawReactor(ctx, w, h, team, pose);
      break;
    // round5:D end.
    // round6:A begin. Two armies: its structures' cases, if any, appended here.
    // round6:A end.
    // round6:B begin. Heroes in free play: its structures' cases (the Command Academy), appended here.
    case 'academy':
      drawAcademy(ctx, w, h, team, pose);
      break;
    // round6:B end.
    // round6:C begin. Generals: its structures' cases, if any, appended here.
    // round6:C end.
    // Industry (2026-11-21).
    case 'fuelwell':
      drawFuelWell(ctx, w, h, team, pose);
      break;
    case 'foundry':
      drawFoundry(ctx, w, h, team, pose);
      break;
    // Supply lines (2026-11-21).
    case 'depot':
      drawDepot(ctx, w, h, team, pose);
      break;
    // Territory and workforce (2026-11-21).
    case 'watchtower':
      drawWatchtower(ctx, w, h, team, pose);
      break;
    case 'quarters':
      drawQuarters(ctx, w, h, team, pose);
      break;
    // round7:fortification begin. The Point Defence emplacement.
    case 'pointdefence':
      drawPointDefence(ctx, w, h, team, pose);
      break;
    // round7:fortification end.
    // round7:structures begin. Strategic structures.
    case 'bunker':
      drawBunker(ctx, w, h, team, pose);
      break;
    case 'supplycache':
      drawSupplyCache(ctx, w, h, team, pose);
      break;
    case 'intelcentre':
      drawIntelCentre(ctx, w, h, team, pose);
      break;
    case 'decoy':
      drawDecoy(ctx, w, h, team, pose);
      break;
    // round7:structures end.
    // Advanced production (2026-11-22).
    case 'farm':
      drawFarm(ctx, w, h, team, pose);
      break;
    case 'munitions':
      drawMunitions(ctx, w, h, team, pose);
      break;
    case 'trainingcentre':
      drawTrainingCentre(ctx, w, h, team, pose);
      break;
  }
  if (kind !== 'wall') buildingDamage(ctx, w, h, clamp01(pose.hp, 1), pose.t, seed);
  if (pose.rise < 1) {
    ctx.strokeStyle = 'rgba(230,190,60,0.85)';
    ctx.lineWidth = 1.5;
    for (let i = 0; i <= w; i += 8) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, h);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(230,190,60,0.6)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let j = 8; j < h; j += 16) {
      ctx.moveTo(0, j);
      ctx.lineTo(w, j);
    }
    ctx.stroke();
  }
  ctx.restore();
  ctx.globalAlpha = baseAlpha;
}

/**
 * Damage on a structure: scorch first, then broken panels with sparks, then cracks, a gaping hole
 * and embers. Positions come from a hash of where the structure stands, so each one breaks its own
 * way but the same way every frame.
 */
function buildingDamage(ctx: Ctx, w: number, h: number, hp: number, t: number, seed: number) {
  if (hp >= 0.75) return;
  const small = w <= TILE;
  const r = (k: number) => hash(seed * 97 + k);
  const m = small ? 6 : 10;
  const n = hp < 0.25 ? 5 : hp < 0.5 ? 3 : 2;
  for (let i = 0; i < n; i++) scorch(ctx, m + r(i) * (w - m * 2), m + r(i + 20) * (h - m * 2), (small ? 5 : 8) + r(i + 40) * (small ? 3 : 8));
  if (hp < 0.5) {
    const holes = small ? 1 : hp < 0.25 ? 3 : 2;
    for (let i = 0; i < holes; i++) {
      const hx = m + r(i + 60) * (w - m * 2);
      const hy = m + r(i + 80) * (h - m * 2);
      brokenPanel(ctx, hx, hy, small ? 3 : 3.5 + r(i + 90) * 2.5, seed + i * 11);
      sparks(ctx, hx, hy - 1, t, small ? 2 : 3, seed + i);
    }
  }
  if (hp < 0.25) {
    // Cracks running across the roof.
    ctx.strokeStyle = 'rgba(15,12,10,0.7)';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    for (let c = 0; c < (small ? 1 : 3); c++) {
      let cx = r(c + 100) * w;
      let cy = r(c + 110) * h;
      ctx.moveTo(cx, cy);
      for (let k = 0; k < 4; k++) {
        cx += (r(c * 7 + k + 120) - 0.5) * (small ? 10 : 22);
        cy += (r(c * 7 + k + 140) - 0.5) * (small ? 10 : 22);
        ctx.lineTo(Math.max(2, Math.min(w - 2, cx)), Math.max(2, Math.min(h - 2, cy)));
      }
    }
    ctx.stroke();
    const bx = m + r(160) * (w - m * 2);
    const by = m + r(170) * (h - m * 2);
    brokenPanel(ctx, bx, by, small ? 4 : 7, seed + 77);
    embers(ctx, bx, by, small ? 5 : 9, t, seed);
    sparks(ctx, bx, by - 2, t + 0.3, 5, seed + 5);
  }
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

function stack(ctx: Ctx, x: number, y: number, r: number) {
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  circle(ctx, x + 2, y + 3, r);
  ctx.fill();
  ctx.fillStyle = '#6a6e6b';
  circle(ctx, x, y, r);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.3)';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.arc(x, y, r - 0.5, Math.PI, Math.PI * 1.6);
  ctx.stroke();
  ctx.fillStyle = '#1b1c1b';
  circle(ctx, x, y, r * 0.55);
  ctx.fill();
}

function hazardStripe(ctx: Ctx, x: number, y: number, w: number, h: number, step = 4) {
  for (let i = 0; i * step < w; i++) {
    ctx.fillStyle = i % 2 ? ART.hazard : '#222';
    ctx.fillRect(x + i * step, y, Math.min(step, w - i * step), h);
  }
}

function drawHq(ctx: Ctx, w: number, h: number, team: Team, p: BuildingPose) {
  slab(ctx, w, h);
  const on = !p.lowPower;
  // Helipad with landing lights chasing round it.
  ctx.fillStyle = '#3a3e3c';
  circle(ctx, w - 22, h - 22, 15);
  ctx.fill();
  ctx.strokeStyle = ART.hazard;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.lineWidth = 1;
  circle(ctx, w - 22, h - 22, 11);
  ctx.stroke();
  ctx.fillStyle = '#e8e8e0';
  ctx.fillRect(w - 27, h - 28, 2.4, 12);
  ctx.fillRect(w - 19.4, h - 28, 2.4, 12);
  ctx.fillRect(w - 25, h - 23.2, 6, 2.4);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    const lit = on && Math.floor(frac(p.t * 0.8) * 6) === i;
    ctx.fillStyle = lit ? '#b8ff9a' : 'rgba(120,180,110,0.45)';
    circle(ctx, w - 22 + Math.cos(a) * 13, h - 22 + Math.sin(a) * 13, lit ? 1.6 : 1);
    ctx.fill();
  }
  // Annex with door and an exhaust vent.
  block(ctx, 64, 10, 24, 24, '#9aa09c', '#5f6562', 5);
  ctx.fillStyle = '#2d3130';
  ctx.fillRect(70, 33, 9, 6);
  ctx.fillStyle = on ? 'rgba(255,220,140,0.85)' : 'rgba(120,110,80,0.6)';
  ctx.fillRect(71.5, 34, 6, 1.2);
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  for (let i = 0; i < 4; i++) ctx.fillRect(67, 14 + i * 3, 10, 1.2);
  stack(ctx, 82, 16, 3);
  puffs(ctx, 82, 14, p.t, on ? 0.6 : 0.25);
  // Main command block.
  block(ctx, 10, 10, 50, 38, shade(ctx, 10, 10, 50, 38, team.light, team.main), team.dark, 6);
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.fillRect(14, 14, 42, 7);
  for (let i = 0; i < 5; i++) {
    const flick = on ? 0.65 + 0.35 * (hash(i * 13 + Math.floor(p.t * 0.7)) > 0.25 ? 1 : 0.3) : 0.25;
    ctx.fillStyle = `rgba(170,230,255,${flick})`;
    ctx.fillRect(16 + i * 8, 15.5, 5, 4);
  }
  // Roof plant: two fans spinning, a hatch, the team mark.
  for (const fx of [18, 30]) {
    ctx.fillStyle = '#5b605d';
    ctx.fillRect(fx - 5, 26, 10, 10);
    ctx.fillStyle = '#2a2d2c';
    circle(ctx, fx, 31, 3.8);
    ctx.fill();
    ctx.strokeStyle = '#8a908c';
    ctx.lineWidth = 1;
    const a = on ? p.t * 7 : 0.3;
    ctx.beginPath();
    ctx.moveTo(fx + Math.cos(a) * 3.2, 31 + Math.sin(a) * 3.2);
    ctx.lineTo(fx - Math.cos(a) * 3.2, 31 - Math.sin(a) * 3.2);
    ctx.moveTo(fx + Math.cos(a + 1.57) * 3.2, 31 + Math.sin(a + 1.57) * 3.2);
    ctx.lineTo(fx - Math.cos(a + 1.57) * 3.2, 31 - Math.sin(a + 1.57) * 3.2);
    ctx.stroke();
  }
  ctx.fillStyle = team.dark;
  ctx.fillRect(38, 39, 9, 6);
  emblem(ctx, team, 50, 40, 4);
  // Antenna mast with crossbar and stays, red beacon on top.
  ctx.strokeStyle = 'rgba(30,32,34,0.5)';
  ctx.lineWidth = 0.6;
  ctx.beginPath();
  ctx.moveTo(50, 6);
  ctx.lineTo(43, 28);
  ctx.moveTo(50, 6);
  ctx.lineTo(57, 28);
  ctx.stroke();
  ctx.strokeStyle = '#2c3032';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(50, 28);
  ctx.lineTo(50, 4);
  ctx.moveTo(46, 11);
  ctx.lineTo(54, 11);
  ctx.stroke();
  lamp(ctx, 50, 4, on, '#ff4a3a', p.t, 4, true);
  // Supply crates.
  for (const [cx, cy] of [
    [42, 58],
    [50, 58],
    [46, 52],
  ]) {
    ctx.fillStyle = '#7d6a45';
    ctx.fillRect(cx, cy, 7, 6);
    ctx.strokeStyle = 'rgba(0,0,0,0.45)';
    ctx.lineWidth = 0.7;
    ctx.strokeRect(cx + 0.5, cy + 0.5, 6, 5);
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + 7, cy + 6);
    ctx.stroke();
  }
  // Crane: a lattice boom slewing slowly, with a hook on a cable.
  ctx.save();
  ctx.translate(22, 70);
  ctx.rotate(Math.sin(p.t * 0.4) * 0.6 - 0.6);
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.fillRect(1, 2, 34, 4);
  ctx.strokeStyle = ART.hazard;
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(0, -2);
  ctx.lineTo(34, -1.2);
  ctx.moveTo(0, 2);
  ctx.lineTo(34, 1.2);
  for (let i = 0; i < 34; i += 4) {
    ctx.moveTo(i, -2 + i * 0.024);
    ctx.lineTo(i + 4, 2 - (i + 4) * 0.024);
  }
  ctx.stroke();
  ctx.fillStyle = '#2c3032';
  ctx.fillRect(-5, -5, 10, 10);
  ctx.fillStyle = ART.hazard;
  ctx.fillRect(-5, -5, 10, 2);
  ctx.fillStyle = '#222';
  ctx.fillRect(28, 2.5, 3, 3);
  ctx.restore();
}

function drawPower(ctx: Ctx, w: number, h: number, team: Team, p: BuildingPose) {
  slab(ctx, w, h);
  const on = !p.lowPower;
  // Conduit between the two cores.
  ctx.strokeStyle = '#3a3f3d';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(26, 26);
  ctx.lineTo(38, 37);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(26, 25);
  ctx.lineTo(38, 36);
  ctx.stroke();
  // Transformer: a box with three insulators and an arc flickering between them.
  block(ctx, 38, 6, 20, 12, '#7f8582', '#545a57', 3);
  ctx.fillStyle = team.main;
  ctx.fillRect(38, 6, 20, 3);
  for (let i = 0; i < 3; i++) {
    ctx.fillStyle = '#c9c2a8';
    circle(ctx, 42 + i * 6, 13, 1.6);
    ctx.fill();
    ctx.fillStyle = '#6b6450';
    circle(ctx, 42 + i * 6, 13, 0.7);
    ctx.fill();
  }
  if (on && frac(p.t * 1.7) < 0.12) {
    ctx.strokeStyle = 'rgba(190,230,255,0.9)';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(42, 13);
    ctx.lineTo(45, 11.5);
    ctx.lineTo(48, 13);
    ctx.lineTo(51, 11.8);
    ctx.lineTo(54, 13);
    ctx.stroke();
  }
  // Control hut with a lit window and a beacon.
  block(ctx, 6, 42, 18, 14, team.main, team.dark, 3);
  ctx.fillStyle = on ? 'rgba(255,225,150,0.9)' : 'rgba(110,100,80,0.7)';
  ctx.fillRect(9, 47, 5, 3);
  ctx.fillRect(16, 47, 5, 3);
  lamp(ctx, 21, 44.5, on, '#ffb43a', p.t, 5, true);
  hazardStripe(ctx, 26, 56, 14, 3);
  // The two cores. Glow pulses when powered and drops to a guttering ember when short.
  for (const [cx, cy, s] of [
    [19, 20, 0],
    [44, 42, 1.7],
  ]) {
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    circle(ctx, cx + 3, cy + 4, 12);
    ctx.fill();
    const g = ctx.createRadialGradient(cx - 4, cy - 4, 2, cx, cy, 12);
    g.addColorStop(0, '#d5d8d2');
    g.addColorStop(1, '#717773');
    ctx.fillStyle = g;
    circle(ctx, cx, cy, 11.5);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.45)';
    ctx.lineWidth = 1;
    ctx.stroke();
    // Ribs round the rim.
    ctx.strokeStyle = 'rgba(0,0,0,0.2)';
    ctx.beginPath();
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * TAU;
      ctx.moveTo(cx + Math.cos(a) * 7.5, cy + Math.sin(a) * 7.5);
      ctx.lineTo(cx + Math.cos(a) * 11, cy + Math.sin(a) * 11);
    }
    ctx.stroke();
    ctx.fillStyle = '#242827';
    circle(ctx, cx, cy, 7);
    ctx.fill();
    const glow = on ? 0.6 + 0.25 * Math.sin(p.t * 3 + s * 2) : 0.14 + (frac(p.t * 3.1 + s) < 0.08 ? 0.25 : 0);
    const cg = ctx.createRadialGradient(cx, cy, 0, cx, cy, 6.5);
    cg.addColorStop(0, `rgba(255,236,170,${glow})`);
    cg.addColorStop(0.55, `rgba(255,180,60,${glow * 0.8})`);
    cg.addColorStop(1, 'rgba(255,140,40,0)');
    ctx.fillStyle = cg;
    circle(ctx, cx, cy, 6.5);
    ctx.fill();
    puffs(ctx, cx, cy - 2, p.t + s, on ? 0.55 : 0.12, '235,235,230');
  }
}

function drawRefinery(ctx: Ctx, w: number, h: number, team: Team, p: BuildingPose) {
  slab(ctx, w, h);
  const on = !p.lowPower;
  const work = !!p.working;
  // Conveyor from the shed down to the dock, rollers running while it unloads.
  ctx.fillStyle = '#232625';
  ctx.fillRect(41, 40, 14, 24);
  ctx.fillStyle = '#5a5f5c';
  ctx.fillRect(40, 40, 1.6, 24);
  ctx.fillRect(54.4, 40, 1.6, 24);
  const belt = work ? frac(p.t * 1.6) * 4 : 0;
  ctx.fillStyle = '#3e4341';
  for (let j = 40 + belt; j < 64; j += 4) ctx.fillRect(42, j, 12, 1.2);
  if (work) {
    for (let k = 0; k < 3; k++) {
      const oy = 40 + frac(p.t * 0.4 + k / 3) * 22;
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
  // Processing shed with skylights and a team band.
  block(ctx, 6, 8, 50, 30, '#9aa09c', '#5f6562', 6);
  ctx.fillStyle = team.main;
  ctx.fillRect(6, 8, 50, 7);
  emblem(ctx, team, 12, 11.5, 2.6);
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  for (let i = 0; i < 5; i++) ctx.fillRect(10 + i * 9, 19, 5, 15);
  ctx.fillStyle = work ? 'rgba(255,200,90,0.55)' : 'rgba(140,200,230,0.35)';
  for (let i = 0; i < 5; i++) ctx.fillRect(11 + i * 9, 20, 3, 4);
  // Chimney.
  stack(ctx, 62, 12, 3.6);
  puffs(ctx, 62, 10, p.t, work ? 0.9 : on ? 0.35 : 0.15);
  // Silo with ladder, rim and the ore glow at its mouth.
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  circle(ctx, 79, 30, 15);
  ctx.fill();
  const g = ctx.createRadialGradient(71, 20, 2, 76, 26, 16);
  g.addColorStop(0, '#dcd7be');
  g.addColorStop(1, '#878269');
  ctx.fillStyle = g;
  circle(ctx, 76, 26, 15);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.45)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(0,0,0,0.18)';
  circle(ctx, 76, 26, 10.5);
  ctx.stroke();
  ctx.strokeStyle = '#4f4c3e';
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  ctx.moveTo(88, 20);
  ctx.lineTo(88, 34);
  ctx.moveTo(90, 20);
  ctx.lineTo(90, 34);
  for (let j = 21; j < 34; j += 2.5) {
    ctx.moveTo(88, j);
    ctx.lineTo(90, j);
  }
  ctx.stroke();
  ctx.fillStyle = '#3b3a30';
  circle(ctx, 76, 26, 6);
  ctx.fill();
  alpha(ctx, (work ? 0.85 : 0.6) + 0.15 * Math.sin(p.t * (work ? 6 : 2)));
  ctx.fillStyle = ART.ore;
  circle(ctx, 76, 26, 4.6);
  ctx.fill();
  ctx.fillStyle = ART.oreGlow;
  circle(ctx, 75, 25, 1.8);
  ctx.fill();
  alpha(ctx, 1);
  lamp(ctx, 66, 40, on, work ? '#ffb43a' : '#7dff8a', p.t, 6, work);
  // Dock arm: a boom from the shed that swings out over the pad and dips while unloading.
  ctx.save();
  ctx.translate(30, 46);
  const reach = work ? 0.95 + 0.06 * Math.sin(p.t * 3) : 0.28;
  ctx.rotate(reach);
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.fillRect(2, 1, 30, 5);
  ctx.fillStyle = ART.hazard;
  ctx.fillRect(0, -2, 30, 4);
  ctx.fillStyle = '#222';
  for (let i = 4; i < 30; i += 6) ctx.fillRect(i, -2, 2, 4);
  ctx.fillStyle = '#4b504e';
  rrect(ctx, 26, -4, 8, 8, 1.5);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.5)';
  ctx.lineWidth = 0.8;
  ctx.stroke();
  if (work) {
    ctx.fillStyle = ART.oreGlow;
    alpha(ctx, 0.5 + 0.5 * Math.sin(p.t * 9));
    circle(ctx, 30, 0, 1.6);
    ctx.fill();
    alpha(ctx, 1);
  }
  ctx.fillStyle = '#2c3032';
  circle(ctx, 0, 0, 4);
  ctx.fill();
  ctx.fillStyle = '#8a908c';
  circle(ctx, 0, 0, 1.4);
  ctx.fill();
  ctx.restore();
  // Chute mouth.
  ctx.fillStyle = '#4b504e';
  ctx.fillRect(40, 58, 16, 6);
  hazardStripe(ctx, 40, 61, 16, 3);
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

function drawBarracks(ctx: Ctx, w: number, h: number, team: Team, p: BuildingPose) {
  const on = !p.lowPower;
  const work = !!p.working;
  // Sandbag ring, bag by bag.
  ctx.fillStyle = '#6f6447';
  rrect(ctx, 2, 2, w - 4, h - 4, 8);
  ctx.fill();
  ctx.strokeStyle = '#4e4530';
  ctx.lineWidth = 1;
  ctx.stroke();
  const bag = (bx: number, by: number, horiz: boolean) => {
    ctx.fillStyle = '#9a8a62';
    ctx.beginPath();
    ctx.ellipse(bx, by, horiz ? 3.4 : 2.4, horiz ? 2.4 : 3.4, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.beginPath();
    ctx.ellipse(bx - 0.8, by - 0.8, horiz ? 1.8 : 1.1, horiz ? 1 : 1.8, 0, 0, TAU);
    ctx.fill();
  };
  for (let i = 8; i < w - 6; i += 6.5) {
    bag(i, 4.6, true);
    if (i < 22 || i > 42) bag(i, h - 4.6, true);
  }
  for (let j = 10; j < h - 8; j += 6.5) {
    bag(4.6, j, false);
    bag(w - 4.6, j, false);
  }
  ctx.fillStyle = '#665c40';
  rrect(ctx, 8, 8, w - 16, h - 16, 4);
  ctx.fill();
  // Two ridged tents.
  for (const tx of [10, 34]) {
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.fillRect(tx + 2, 14, 20, 30);
    const g = ctx.createLinearGradient(tx, 0, tx + 20, 0);
    g.addColorStop(0, '#7a8a52');
    g.addColorStop(0.5, '#9aab70');
    g.addColorStop(0.52, '#5f6d3e');
    g.addColorStop(1, '#4f5a34');
    ctx.fillStyle = g;
    ctx.fillRect(tx, 12, 20, 30);
    ctx.strokeStyle = 'rgba(0,0,0,0.45)';
    ctx.lineWidth = 1;
    ctx.strokeRect(tx + 0.5, 12.5, 19, 29);
    ctx.strokeStyle = 'rgba(0,0,0,0.18)';
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    for (let j = 18; j < 42; j += 6) {
      ctx.moveTo(tx + 1, j);
      ctx.lineTo(tx + 19, j);
    }
    ctx.stroke();
  }
  ctx.fillStyle = team.main;
  ctx.fillRect(10, 12, 20, 3);
  emblem(ctx, team, 44, 27, 3.4);
  // Ammunition crates and a lamp post.
  ctx.fillStyle = '#5d6a3a';
  ctx.fillRect(12, 46, 7, 5);
  ctx.fillRect(14, 43, 5, 3);
  ctx.strokeStyle = 'rgba(0,0,0,0.45)';
  ctx.lineWidth = 0.6;
  ctx.strokeRect(12.5, 46.5, 6, 4);
  lamp(ctx, 47, 47, on, '#ffd27a', p.t, work ? 8 : 1.5, false);
  // Gate: canvas flaps closed, or drawn back on a lit doorway while it trains someone.
  if (work) {
    const g = ctx.createRadialGradient(32, h - 5, 0, 32, h - 5, 12);
    g.addColorStop(0, 'rgba(255,220,140,0.9)');
    g.addColorStop(1, 'rgba(255,200,110,0)');
    ctx.fillStyle = g;
    ctx.fillRect(20, h - 17, 24, 17);
    ctx.fillStyle = '#ffe1a0';
    ctx.fillRect(27, h - 9, 10, 7);
    ctx.fillStyle = '#556136';
    ctx.fillRect(24.5, h - 10, 2.5, 8);
    ctx.fillRect(37, h - 10, 2.5, 8);
  } else {
    ctx.fillStyle = '#3a3426';
    ctx.fillRect(26, h - 9, 12, 7);
    ctx.fillStyle = '#556136';
    ctx.fillRect(26, h - 9, 6, 7);
    ctx.fillRect(32, h - 9, 6, 7);
    ctx.strokeStyle = 'rgba(0,0,0,0.5)';
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    ctx.moveTo(32, h - 9);
    ctx.lineTo(32, h - 2);
    ctx.stroke();
  }
  // Flag.
  ctx.strokeStyle = '#2a2a2a';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(57, 48);
  ctx.lineTo(57, 28);
  ctx.stroke();
  const wave = Math.sin(p.t * 5) * 1.5;
  ctx.fillStyle = team.main;
  ctx.beginPath();
  ctx.moveTo(57, 28);
  ctx.quadraticCurveTo(62, 29 + wave, 66, 28);
  ctx.lineTo(66, 35);
  ctx.quadraticCurveTo(62, 36 + wave, 57, 35);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = team.light;
  ctx.fillRect(59, 30.5 + wave * 0.3, 4, 1.6);
}

function drawFactory(ctx: Ctx, w: number, h: number, team: Team, p: BuildingPose) {
  slab(ctx, w, h);
  const on = !p.lowPower;
  const work = !!p.working;
  // Light spilling out of the bay onto the apron while it builds.
  if (work) {
    const g = ctx.createRadialGradient(48, h - 6, 2, 48, h - 2, 30);
    g.addColorStop(0, `rgba(255,170,80,${on ? 0.55 : 0.3})`);
    g.addColorStop(1, 'rgba(255,150,60,0)');
    ctx.fillStyle = g;
    ctx.fillRect(18, h - 26, 60, 32);
  }
  // Hangar roof, ribbed, with skylights.
  block(ctx, 8, 6, w - 16, h - 30, '#848a87', '#565c59', 6);
  ctx.strokeStyle = 'rgba(0,0,0,0.25)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let i = 14; i < w - 10; i += 6) {
    ctx.moveTo(i, 15);
    ctx.lineTo(i, h - 26);
  }
  ctx.stroke();
  ctx.fillStyle = team.main;
  ctx.fillRect(8, 6, w - 16, 8);
  emblem(ctx, team, 48, 10, 3);
  ctx.fillStyle = work ? 'rgba(255,190,110,0.5)' : 'rgba(150,200,230,0.3)';
  ctx.fillRect(36, 40, 24, 5);
  ctx.fillRect(36, 50, 24, 5);
  // Roof vents with heat shimmer.
  for (const vx of [22, 74]) {
    ctx.fillStyle = '#3d4240';
    circle(ctx, vx, 30, 6);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.2)';
    ctx.lineWidth = 0.8;
    ctx.stroke();
    ctx.fillStyle = on ? `rgba(255,140,60,${(work ? 0.5 : 0.3) + 0.2 * Math.sin(p.t * 6 + vx)})` : '#2a2a2a';
    circle(ctx, vx, 30, 3);
    ctx.fill();
  }
  // Chimney.
  stack(ctx, 80, 52, 3.8);
  puffs(ctx, 80, 50, p.t, work ? 0.95 : on ? 0.3 : 0.1);
  // Gantry crane on rails along the roof: traverses while a vehicle is on the line.
  ctx.fillStyle = '#4c524f';
  ctx.fillRect(12, 17, w - 24, 1.6);
  ctx.fillRect(12, 64, w - 24, 1.6);
  const gx = work ? 18 + (0.5 + 0.5 * Math.sin(p.t * 0.9)) * (w - 40) : 18;
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.fillRect(gx + 2, 18, 4, 49);
  ctx.fillStyle = ART.hazard;
  ctx.fillRect(gx, 16, 4, 51);
  ctx.fillStyle = '#222';
  for (let j = 20; j < 66; j += 7) ctx.fillRect(gx, j, 4, 2);
  const ty = work ? 41 + Math.sin(p.t * 1.7) * 14 : 30;
  ctx.fillStyle = '#2f3432';
  ctx.fillRect(gx - 2, ty - 3, 8, 6);
  ctx.fillStyle = work ? '#ffb43a' : '#556';
  ctx.fillRect(gx + 1, ty - 0.6, 2, 1.2);
  // Bay door: shutter half up and the line lit inside while building.
  ctx.fillStyle = '#242827';
  ctx.fillRect(28, h - 22, 40, 18);
  if (work) {
    const bay = ctx.createLinearGradient(0, h - 22, 0, h - 4);
    bay.addColorStop(0, 'rgba(255,150,60,0.4)');
    bay.addColorStop(1, 'rgba(255,200,120,0.95)');
    ctx.fillStyle = bay;
    ctx.fillRect(29, h - 14, 38, 10);
    ctx.fillStyle = '#4b514e';
    ctx.fillRect(28, h - 22, 40, 8);
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(40, h - 10, 16, 5);
  } else {
    ctx.fillStyle = '#4b514e';
    ctx.fillRect(28, h - 22, 40, 17);
  }
  ctx.strokeStyle = 'rgba(0,0,0,0.35)';
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  for (let j = h - 20; j < (work ? h - 14 : h - 5); j += 2.5) {
    ctx.moveTo(29, j);
    ctx.lineTo(67, j);
  }
  ctx.stroke();
  hazardStripe(ctx, 28, h - 6, 40, 3);
  lamp(ctx, 25, h - 20, on, '#ffb43a', p.t, work ? 9 : 2, work);
  lamp(ctx, 71, h - 20, on, '#ffb43a', p.t + 0.5, work ? 9 : 2, work);
}

function drawTurret(ctx: Ctx, w: number, h: number, team: Team, p: BuildingPose) {
  const cx = w / 2;
  const cy = h / 2;
  turretBase(ctx, cx, cy);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(p.turret);
  const recoil = Math.max(0, 3 - p.sinceShot * 14);
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.fillRect(3 - recoil, 0, 16, 4.5);
  barrel(ctx, 2, 16, 4, recoil, p.sinceShot < 0.15);
  ctx.fillStyle = litGrad(ctx, p.turret, 8, team.light, team.dark);
  rrect(ctx, -7.5, -7, 13, 14, 3.5);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.55)';
  ctx.lineWidth = 0.9;
  ctx.stroke();
  ctx.fillStyle = '#1f2a33';
  circle(ctx, -2.5, -2, 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 0.6;
  ctx.stroke();
  ctx.fillStyle = '#9fd6ff';
  ctx.fillRect(2, -5.2, 1.6, 1.4);
  emblem(ctx, team, -2, 3.2, 1.6);
  ctx.restore();
  lamp(ctx, cx + 10, cy + 10, !p.lowPower, '#ff4a3a', p.t, 4, true);
}

function drawUplink(ctx: Ctx, w: number, h: number, team: Team, p: BuildingPose) {
  slab(ctx, w, h);
  const on = !p.lowPower;
  // Equipment house with racks of status lights.
  block(ctx, 6, 34, 28, 20, '#8d9390', '#5a605d', 5);
  ctx.fillStyle = team.main;
  ctx.fillRect(6, 34, 28, 5);
  emblem(ctx, team, 11, 36.5, 2);
  ctx.fillStyle = '#2a2e2d';
  ctx.fillRect(9, 42, 22, 9);
  for (let i = 0; i < 6; i++)
    for (let j = 0; j < 2; j++) {
      const lit = on && hash(i * 7 + j * 3 + Math.floor(p.t * 3 + i)) > 0.4;
      ctx.fillStyle = lit ? (j ? '#ffb43a' : '#7dff8a') : '#3c423f';
      ctx.fillRect(10.5 + i * 3.4, 44 + j * 3.6, 1.8, 1.6);
    }
  // Cable tray from the house to the mast.
  ctx.strokeStyle = '#2b2f2e';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(34, 46);
  ctx.lineTo(41, 46);
  ctx.stroke();
  // Secondary whip antenna.
  ctx.strokeStyle = '#2c3032';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(14, 34);
  ctx.lineTo(14, 14);
  ctx.stroke();
  lamp(ctx, 14, 13, on, '#ff4a3a', p.t, 3, true);
  // Mast.
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.fillRect(43, 32, 6, 22);
  ctx.fillStyle = '#3a3f3d';
  ctx.fillRect(41, 30, 6, 22);
  ctx.fillStyle = 'rgba(255,255,255,0.2)';
  ctx.fillRect(41, 30, 1.5, 22);
  // Dish: a lit bowl with ribs and a feed horn on three struts, slewing while powered.
  ctx.save();
  ctx.translate(42, 24);
  const a = p.lowPower ? 0.4 : p.t * 0.8;
  ctx.rotate(a);
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath();
  ctx.ellipse(2, 3, 16, 7.5, 0, 0, TAU);
  ctx.fill();
  const g = ctx.createLinearGradient(0, -7, 0, 7);
  g.addColorStop(0, '#f0f2ec');
  g.addColorStop(1, '#a8aea7');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(0, 0, 16, 7.5, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.5)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(0,0,0,0.15)';
  ctx.lineWidth = 0.6;
  ctx.beginPath();
  for (let k = 0; k < 8; k++) {
    const b = (k / 8) * TAU;
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(b) * 15.5, Math.sin(b) * 7.2);
  }
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(0, 0, 9.5, 4.4, 0, 0, TAU);
  ctx.stroke();
  ctx.strokeStyle = '#2a2d2c';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(-12, -2);
  ctx.lineTo(0, -10);
  ctx.moveTo(12, -2);
  ctx.lineTo(0, -10);
  ctx.moveTo(0, 6);
  ctx.lineTo(0, -10);
  ctx.stroke();
  ctx.fillStyle = '#2a2d2c';
  circle(ctx, 0, -10, 1.8);
  ctx.fill();
  ctx.restore();
  lamp(ctx, 42, 14, on, '#6cf5ff', p.t * 2, 4, false);
  lamp(ctx, 56, 56, on, '#7dff8a', p.t, 2, true);
}

// ---------------------------------------------------------------------------------------------
// Advanced tech: the Grenadier, the Medic, the Flame Tank, the Missile Carrier and the Bastion.

/** The Medic's cross: green on white, so it reads at a glance and is nobody's real emblem. */
const MEDIC_GREEN = '#2fa35a';
/** Seconds after a launch that the Missile Carrier's second rail shows empty. */
const CARRIER_RELOAD_SHOWN = 3;

/**
 * The Grenadier's throwing arm, in the trooper's 1.6x frame. Idle, a grenade is held at the chest;
 * firing, the arm swings over and forward, and for the instant of the throw the hand is empty.
 */
function grenadierArms(ctx: Ctx, team: Team, p: UnitPose, firing: boolean, skin: string) {
  ctx.lineCap = 'round';
  if (firing) {
    const thrown = p.sinceShot < 0.08;
    ctx.strokeStyle = team.main;
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(0.2, -2.4);
    ctx.lineTo(thrown ? 3.9 : 2.2, thrown ? -1.6 : -4.4);
    ctx.moveTo(0.2, 2.6);
    ctx.lineTo(2.2, 2.4);
    ctx.stroke();
    ctx.fillStyle = skin;
    circle(ctx, thrown ? 4 : 2.3, thrown ? -1.5 : -4.5, 0.6);
    ctx.fill();
    if (!thrown) {
      ctx.fillStyle = '#4b5735';
      circle(ctx, 2.6, -5.2, 0.85);
      ctx.fill();
      ctx.fillStyle = '#c9c4ad';
      ctx.fillRect(2.4, -6.3, 0.5, 0.6);
    }
  } else {
    ctx.strokeStyle = team.main;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0.2, -2.4);
    ctx.lineTo(1.8, -0.7);
    ctx.moveTo(0.2, 2.5);
    ctx.lineTo(1.8, 0.8);
    ctx.stroke();
    ctx.fillStyle = '#4b5735';
    circle(ctx, 2.4, 0, 0.95);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.3)';
    circle(ctx, 2.15, -0.3, 0.35);
    ctx.fill();
    ctx.fillStyle = skin;
    circle(ctx, 1.9, -0.7, 0.5);
    ctx.fill();
    circle(ctx, 1.9, 0.8, 0.5);
    ctx.fill();
  }
}

/** The Medic carries no weapon: both hands forward, a field dressing ready in one of them. */
function medicArms(ctx: Ctx, team: Team, p: UnitPose, skin: string) {
  const reach = p.moving ? 0 : 0.8;
  ctx.lineCap = 'round';
  ctx.strokeStyle = team.main;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0.2, -2.4);
  ctx.lineTo(2 + reach, -1.2);
  ctx.moveTo(0.2, 2.5);
  ctx.lineTo(2 + reach, 1.2);
  ctx.stroke();
  ctx.fillStyle = skin;
  circle(ctx, 2.1 + reach, -1.2, 0.55);
  ctx.fill();
  circle(ctx, 2.1 + reach, 1.2, 0.55);
  ctx.fill();
  ctx.fillStyle = '#f4f2ea';
  ctx.fillRect(2.4 + reach, -0.7, 1.4, 1.4);
}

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

/** The octagonal concrete base both turrets stand on, with its own shadow. */
function turretBase(ctx: Ctx, cx: number, cy: number) {
  const oct = (r: number, ox = 0, oy = 0) => {
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU + Math.PI / 8;
      ctx.lineTo(cx + ox + Math.cos(a) * r, cy + oy + Math.sin(a) * r);
    }
    ctx.closePath();
  };
  ctx.fillStyle = 'rgba(0,0,0,0.32)';
  oct(15, 3, 4);
  ctx.fill();
  ctx.fillStyle = shade(ctx, cx - 15, cy - 15, 30, 30, '#9a9e9a', '#545855');
  oct(15);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.55)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = '#5f6360';
  oct(11.5);
  ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    ctx.fillRect(cx + Math.cos(a) * 13.2 - 0.6, cy + Math.sin(a) * 13.2 - 0.6, 1.2, 1.2);
  }
}

function drawTechCentre(ctx: Ctx, w: number, h: number, team: Team, p: BuildingPose) {
  slab(ctx, w, h);
  const on = !p.lowPower;
  // Coolant pipes from the wing to the dome.
  ctx.strokeStyle = '#3a3f3d';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(26, 22);
  ctx.lineTo(34, 22);
  ctx.moveTo(26, 30);
  ctx.lineTo(32, 30);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(26, 21);
  ctx.lineTo(34, 21);
  ctx.stroke();
  // The laboratory wing: team roof stripe, a row of lit windows, cooling fins.
  block(ctx, 5, 6, 22, 48, shade(ctx, 5, 6, 22, 48, '#a3aaa6', '#6c7370'), '#545b58', 5);
  ctx.fillStyle = team.main;
  ctx.fillRect(5, 6, 22, 6);
  emblem(ctx, team, 16, 9, 2.2);
  for (let i = 0; i < 4; i++) {
    const lit = on ? 0.55 + 0.45 * (hash(i * 17 + Math.floor(p.t * 0.6 + i)) > 0.3 ? 1 : 0.2) : 0.15;
    ctx.fillStyle = `rgba(190,170,255,${lit})`;
    ctx.fillRect(8, 15 + i * 6, 5, 3.2);
    ctx.fillStyle = `rgba(150,230,255,${lit * 0.9})`;
    ctx.fillRect(15, 15 + i * 6, 8, 3.2);
  }
  ctx.fillStyle = 'rgba(0,0,0,0.32)';
  for (let i = 0; i < 7; i++) ctx.fillRect(8 + i * 2.6, 42, 1.2, 9);
  stack(ctx, 22, 46, 2.4);
  puffs(ctx, 22, 44, p.t, on ? 0.35 : 0.1, '190,196,200');
  // The research dome: glass over a core that pulses, and a ring of light turning round it.
  const dx = 44;
  const dy = 22;
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  circle(ctx, dx + 3, dy + 4, 15);
  ctx.fill();
  ctx.fillStyle = '#4a504e';
  circle(ctx, dx, dy, 15);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.5)';
  ctx.lineWidth = 1;
  ctx.stroke();
  const pulse = on ? 0.6 + 0.4 * Math.sin(p.t * 2.4) : 0.15;
  const core = ctx.createRadialGradient(dx, dy, 0, dx, dy, 12);
  core.addColorStop(0, `rgba(210,255,250,${0.95 * pulse})`);
  core.addColorStop(0.35, `rgba(80,220,230,${0.75 * pulse})`);
  core.addColorStop(1, 'rgba(20,70,90,0.9)');
  ctx.fillStyle = core;
  circle(ctx, dx, dy, 12.5);
  ctx.fill();
  if (on) {
    ctx.strokeStyle = 'rgba(170,255,250,0.85)';
    ctx.lineWidth = 1.6;
    for (let k = 0; k < 3; k++) {
      const a = p.t * 1.6 + (k * TAU) / 3;
      ctx.beginPath();
      ctx.arc(dx, dy, 9, a, a + 0.9);
      ctx.stroke();
    }
  }
  // Glass: ribs and a highlight toward the light.
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.lineWidth = 0.6;
  ctx.beginPath();
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * TAU;
    ctx.moveTo(dx, dy);
    ctx.lineTo(dx + Math.cos(a) * 12.5, dy + Math.sin(a) * 12.5);
  }
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.32)';
  ctx.beginPath();
  ctx.ellipse(dx - 4.5, dy - 5, 5, 2.6, -0.7, 0, TAU);
  ctx.fill();
  // The low annex with a glowing skylight, and an array of three masts with lamps.
  block(ctx, 31, 40, 27, 16, '#8d9390', '#5a605d', 4);
  ctx.fillStyle = on ? `rgba(170,150,255,${0.45 + 0.25 * Math.sin(p.t * 1.3)})` : 'rgba(80,80,100,0.5)';
  ctx.fillRect(34, 44, 21, 3.5);
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.fillRect(34, 50, 21, 2);
  ctx.strokeStyle = '#2c3032';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  for (const mx of [37, 45, 53]) {
    ctx.moveTo(mx, 40);
    ctx.lineTo(mx, 33);
  }
  ctx.stroke();
  lamp(ctx, 37, 33, on, '#6cf5ff', p.t, 5, true);
  lamp(ctx, 45, 33, on, '#b49aff', p.t + 0.3, 5, true);
  lamp(ctx, 53, 33, on, '#6cf5ff', p.t + 0.6, 5, true);
}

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

/**
 * The Repair Bay: a pad with a turntable and two lifting arms. While it is mending a vehicle
 * beside it (pose.working, pose.turret pointing at the vehicle) the arms reach out to it and weld.
 */
function drawRepairBay(ctx: Ctx, w: number, h: number, team: Team, p: BuildingPose) {
  slab(ctx, w, h);
  const on = !p.lowPower;
  const work = !!p.working;
  // The pad, edged with hazard stripes.
  ctx.fillStyle = '#4b514f';
  rrect(ctx, 6, 6, w - 12, h - 12, 3);
  ctx.fill();
  hazardStripe(ctx, 6, 6, w - 12, 3);
  hazardStripe(ctx, 6, h - 9, w - 12, 3);
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  for (let i = 0; i < 4; i++) ctx.fillRect(12 + i * 11, 12, 1, h - 24);
  // Turntable with grip ridges and a team ring.
  const cx = w / 2;
  const cy = h / 2;
  ctx.fillStyle = '#5c6260';
  circle(ctx, cx, cy, 14);
  ctx.fill();
  ctx.strokeStyle = team.main;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(0,0,0,0.3)';
  ctx.lineWidth = 0.8;
  const spin = work && on ? p.t * 0.6 : 0;
  ctx.beginPath();
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * TAU + spin;
    ctx.moveTo(cx + Math.cos(a) * 4, cy + Math.sin(a) * 4);
    ctx.lineTo(cx + Math.cos(a) * 12, cy + Math.sin(a) * 12);
  }
  ctx.stroke();
  emblem(ctx, team, cx, cy, 3);
  // Control booth in the corner.
  block(ctx, 8, h - 24, 13, 11, '#8d9390', '#5a605d', 3);
  ctx.fillStyle = on ? 'rgba(170,230,255,0.8)' : 'rgba(90,110,120,0.6)';
  ctx.fillRect(10, h - 22, 9, 3);
  // The arms: two posts on the side facing the work, each with a two-boom arm.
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
      // Out past the edge of the pad, where the vehicle sits; a little working jitter.
      const j = on ? Math.sin(p.t * (5 + side) + side) * 2 : 0;
      tx = cx + ux * 40 + px * side * 6 + px * j;
      ty = cy + uy * 40 + py * side * 6 + py * j;
    } else {
      // Parked: folded back over the pad.
      tx = bx - ux * 28;
      ty = by - uy * 28;
    }
    ctx.fillStyle = '#2c3032';
    ctx.fillRect(bx - 4, by - 4, 8, 8);
    ctx.fillStyle = ART.hazard;
    ctx.fillRect(bx - 4, by - 4, 8, 1.6);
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

/**
 * A Sandbag Wall, one tile. Bags run toward each neighbouring wall of the same side (pose.joins), so
 * a line of them reads as one wall; a lone one is a short stack. Damage tears bags open.
 */
function drawWall(ctx: Ctx, team: Team, p: BuildingPose) {
  const j = p.joins ?? 0;
  const n = (j & 1) !== 0;
  const e = (j & 2) !== 0;
  const so = (j & 4) !== 0;
  const wv = (j & 8) !== 0;
  const hp = clamp01(p.hp, 1);
  const T = TILE;
  const horiz = e || wv || !(n || so);
  const vert = n || so;
  // Extents of each run of bags, in the tile.
  const hx0 = wv ? 0 : vert && !e ? 7 : 3;
  const hx1 = e ? T : vert && !wv ? 25 : T - 3;
  const vy0 = n ? 0 : 4;
  const vy1 = so ? T : horiz ? 23 : T - 4;
  const DEPTH = 4;
  const bag = (x: number, y: number, bw: number, bh: number, seed: number) => {
    const torn = hp < 0.6 && hash(seed) < (hp < 0.3 ? 0.45 : 0.2);
    const g = ctx.createLinearGradient(x, y, x + bw * 0.5, y + bh);
    g.addColorStop(0, torn ? '#8f7b55' : '#cdb98c');
    g.addColorStop(1, torn ? '#5d4e33' : '#8c7650');
    ctx.fillStyle = g;
    rrect(ctx, x + 0.4, y + 0.4, bw - 0.8, bh - 0.8, Math.min(bw, bh) * 0.38);
    ctx.fill();
    ctx.strokeStyle = 'rgba(40,30,18,0.55)';
    ctx.lineWidth = 0.7;
    ctx.stroke();
    // A tied end, and a fold catching the light.
    ctx.strokeStyle = 'rgba(60,45,25,0.5)';
    ctx.lineWidth = 0.5;
    ctx.beginPath();
    if (bw > bh) {
      ctx.moveTo(x + bw - 2, y + 1.2);
      ctx.lineTo(x + bw - 2, y + bh - 1.2);
    } else {
      ctx.moveTo(x + 1.2, y + bh - 2);
      ctx.lineTo(x + bw - 1.2, y + bh - 2);
    }
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,245,215,0.28)';
    ctx.fillRect(x + 1.4, y + 1.2, bw > bh ? bw * 0.45 : 1, bw > bh ? 1 : bh * 0.45);
    if (torn) {
      ctx.fillStyle = '#c9b07a';
      for (let k = 0; k < 4; k++) ctx.fillRect(x + hash(seed + k) * bw, y + bh - 0.5 + hash(seed + k + 9) * 3, 1, 1);
    }
  };
  const run = (x0: number, y0: number, x1: number, y1: number, along: 'x' | 'y') => {
    // Shadow, then the hessian side face on the south, then two staggered courses of bags.
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.fillRect(x0 + 3, y0 + 4, x1 - x0, y1 - y0 + (along === 'x' || !so ? DEPTH : 0));
    ctx.fillStyle = '#6d5c3e';
    if (along === 'x') ctx.fillRect(x0, y1, x1 - x0, DEPTH);
    else if (!so) ctx.fillRect(x0, y1, x1 - x0, DEPTH);
    ctx.save();
    ctx.beginPath();
    ctx.rect(x0, y0, x1 - x0, y1 - y0);
    ctx.clip();
    const L = 8;
    if (along === 'x') {
      const mid = (y0 + y1) / 2;
      for (let k = -1; k <= T / L; k++) bag(k * L, y0, L, mid - y0, k * 7 + 1);
      for (let k = -1; k <= T / L; k++) bag(k * L - L / 2, mid, L, y1 - mid, k * 7 + 3);
    } else {
      const mid = (x0 + x1) / 2;
      for (let k = -1; k <= T / L; k++) bag(x0, k * L, mid - x0, L, k * 7 + 5);
      for (let k = -1; k <= T / L; k++) bag(mid, k * L - L / 2, x1 - mid, L, k * 7 + 6);
    }
    ctx.restore();
    // Rounded ends where the run stops short of the tile edge.
    ctx.strokeStyle = 'rgba(40,30,18,0.5)';
    ctx.lineWidth = 0.8;
    ctx.strokeRect(along === 'x' && !wv ? x0 + 0.4 : x0 - 1, along === 'y' && !n ? y0 + 0.4 : y0 - 1, x1 - x0 + 2, y1 - y0 + 2);
    // A strip of team colour along the top edge of the south face.
    ctx.fillStyle = team.main;
    if (along === 'x' || !so) ctx.fillRect(x0, y1, x1 - x0, 1.1);
  };
  if (vert) run(7, vy0, 25, vy1, 'y');
  if (horiz) run(hx0, 6, hx1, 23, 'x');
  if (hp < 0.3) {
    // A blown gap: scorch and spilled sand.
    scorch(ctx, 16, 15, 8, 0.5);
    ctx.fillStyle = 'rgba(200,180,130,0.7)';
    for (let k = 0; k < 10; k++) ctx.fillRect(10 + hash(k * 3 + 1) * 12, 20 + hash(k * 5 + 2) * 8, 1.3, 1.1);
  }
}

function drawRocketTurret(ctx: Ctx, w: number, h: number, team: Team, p: BuildingPose) {
  const cx = w / 2;
  const cy = h / 2;
  turretBase(ctx, cx, cy);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(p.turret);
  const kick = Math.max(0, 1.8 - p.sinceShot * 9);
  // The pod: four tubes in two pairs, team-coloured, with a sensor box on its flank.
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.fillRect(-6, -4.6, 15, 12);
  ctx.fillStyle = litGrad(ctx, p.turret, 8, team.light, team.dark);
  rrect(ctx, -8 - kick, -6.2, 15, 12.4, 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.6)';
  ctx.lineWidth = 0.9;
  ctx.stroke();
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  ctx.fillRect(-8 - kick, -0.5, 15, 1);
  const empty = p.sinceShot < 2;
  for (const [ty, k] of [
    [-3.4, 0],
    [3.4, 1],
  ] as const) {
    ctx.fillStyle = '#1c1f20';
    ctx.fillRect(6 - kick, ty - 2.3, 2.2, 4.6);
    if (empty && k === 1) continue;
    // Rocket noses poking out of the tubes.
    ctx.fillStyle = '#e4e2da';
    ctx.fillRect(6.6 - kick, ty - 1.5, 2.4, 3);
    ctx.fillStyle = '#c0392b';
    ctx.beginPath();
    ctx.moveTo(9 - kick, ty - 1.5);
    ctx.lineTo(11 - kick, ty);
    ctx.lineTo(9 - kick, ty + 1.5);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = '#3a3f40';
  ctx.fillRect(-4 - kick, -9, 6, 3);
  ctx.fillStyle = '#9fd6ff';
  ctx.fillRect(1 - kick, -8.6, 1, 2.2);
  emblem(ctx, team, -3 - kick, 2.8, 1.5);
  if (p.sinceShot < 0.15) {
    ctx.fillStyle = 'rgba(230,220,200,0.55)';
    circle(ctx, -11, 3.4, 3.6);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,190,100,0.85)';
    circle(ctx, -9.6, 3.4, 1.8);
    ctx.fill();
  }
  ctx.restore();
  lamp(ctx, cx + 10, cy + 10, !p.lowPower, '#ffb43a', p.t, 4, true);
}

/**
 * The Strike Command: a missile silo beside a hardened control bunker. The silo's doors slide
 * open as the missile finishes charging (pose.open) and stand open, the nose cone showing, while
 * it is ready; at a launch the pit blazes (pose.launch) and the doors close behind it. The
 * bunker's gauge shows the charge (pose.ready).
 */
function drawStrikeCommand(ctx: Ctx, w: number, h: number, team: Team, p: BuildingPose) {
  slab(ctx, w, h);
  const on = !p.lowPower;
  const ready = clamp01(p.ready, 0);
  const open = clamp01(p.open, 0);
  const launch = p.launch;
  const sx = 38;
  const sy = 48;
  const R = 24;
  // Blast scorch round the silo, from launches past.
  scorch(ctx, sx + 2, sy + 2, 36, 0.35);
  // Fuel and power lines from the bunker.
  ctx.strokeStyle = '#3a3f3d';
  ctx.lineWidth = 3.4;
  ctx.beginPath();
  ctx.moveTo(68, 30);
  ctx.lineTo(sx + R + 2, 30);
  ctx.moveTo(68, 66);
  ctx.lineTo(sx + R - 1, 66);
  ctx.stroke();
  // The silo collar: a thick concrete ring with a hazard band and bolts.
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  circle(ctx, sx + 3, sy + 4, R + 4);
  ctx.fill();
  ctx.fillStyle = shade(ctx, sx - R, sy - R, R * 2, R * 2, '#b2b6b1', '#5f6461');
  circle(ctx, sx, sy, R + 4);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.5)';
  ctx.lineWidth = 1;
  ctx.stroke();
  for (let k = 0; k < 24; k++) {
    const a0 = (k / 24) * TAU;
    ctx.strokeStyle = k % 2 ? ART.hazard : '#222';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(sx, sy, R + 1.6, a0, a0 + TAU / 24);
    ctx.stroke();
  }
  // The pit: dark, with the missile's nose cone and fins seen from above, and service gantries.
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
    const cone = ctx.createRadialGradient(sx - 2, sy - 2, 0, sx, sy, 6.5);
    cone.addColorStop(0, '#ffffff');
    cone.addColorStop(0.6, '#c9ccc6');
    cone.addColorStop(1, '#7c807c');
    ctx.fillStyle = cone;
    circle(ctx, sx, sy, 6.2);
    ctx.fill();
    ctx.fillStyle = '#b8352a';
    circle(ctx, sx, sy, 1.6);
    ctx.fill();
  }
  if (launch !== undefined && launch < 4) {
    // The launch: the pit blazes, then glows as it cools.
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
  // The doors: two heavy leaves sliding apart under the collar.
  const slide = open * (R + 2);
  for (const side of [-1, 1]) {
    const x0 = side < 0 ? sx - R - slide : sx + slide;
    ctx.fillStyle = shade(ctx, x0, sy - R, R, R * 2, '#8e9491', '#4e5452');
    ctx.fillRect(x0, sy - R, R, R * 2);
    ctx.strokeStyle = 'rgba(0,0,0,0.5)';
    ctx.lineWidth = 1;
    ctx.strokeRect(x0 + 0.5, sy - R + 0.5, R - 1, R * 2 - 1);
    // Ribs, rivets, and hazard chevrons on the meeting edge.
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    for (let k = 1; k < 4; k++) ctx.fillRect(x0 + 2, sy - R + k * 12, R - 4, 1.4);
    const edge = side < 0 ? x0 + R - 4 : x0;
    for (let k = 0; k < 12; k++) {
      ctx.fillStyle = k % 2 ? ART.hazard : '#222';
      ctx.fillRect(edge, sy - R + k * 4, 4, 4);
    }
    ctx.fillStyle = team.main;
    ctx.fillRect(side < 0 ? x0 + 4 : x0 + R - 8, sy - 3, 4, 6);
  }
  ctx.restore();
  // Warning lamps round the collar: they run while the missile is ready.
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * TAU + Math.PI / 8;
    const lit = on && ready >= 1 && Math.floor(frac(p.t * 1.2) * 8) === k;
    ctx.fillStyle = lit ? '#ff5a3a' : on && ready >= 1 ? 'rgba(255,90,58,0.45)' : 'rgba(90,50,40,0.6)';
    circle(ctx, sx + Math.cos(a) * (R + 2.5), sy + Math.sin(a) * (R + 2.5), lit ? 1.9 : 1.2);
    ctx.fill();
  }
  if (launch !== undefined && launch < 6) puffs(ctx, sx, sy - 6, p.t, 1 - launch / 6, '200,196,190');
  // The control bunker: team roof, a mast with a beacon, and the charge gauge.
  block(ctx, 68, 8, 22, 36, shade(ctx, 68, 8, 22, 36, team.light, team.main), team.dark, 5);
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.fillRect(71, 12, 16, 4);
  ctx.fillStyle = on ? 'rgba(170,230,255,0.8)' : 'rgba(90,110,120,0.5)';
  for (let i = 0; i < 3; i++) ctx.fillRect(72 + i * 5, 12.6, 3.5, 2.6);
  emblem(ctx, team, 79, 30, 3.4);
  ctx.strokeStyle = '#2c3032';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(84, 22);
  ctx.lineTo(84, 4);
  ctx.stroke();
  lamp(ctx, 84, 4, on, '#ff4a3a', p.t, ready >= 1 ? 12 : 3, true);
  block(ctx, 70, 52, 18, 36, '#8d9390', '#5a605d', 4);
  ctx.fillStyle = '#1d2120';
  ctx.fillRect(73, 55, 12, 30);
  const cells = 8;
  for (let i = 0; i < cells; i++) {
    const lit = on && ready >= (i + 1) / cells - 1e-6;
    const full = ready >= 1;
    const y = 81 - i * 3.6;
    ctx.fillStyle = !lit ? '#353b39' : full ? `rgba(255,${90 + 60 * Math.sin(p.t * 6)},70,1)` : i < 3 ? '#e8c440' : '#7dff8a';
    ctx.fillRect(75, y, 8, 2.6);
  }
  hazardStripe(ctx, 70, 89, 18, 3);
}

// ---------------------------------------------------------------------------------------------
// Air power and research (round 4, workstream A): the Skyhunter's launcher, the Flak Track, the
// Gunship and the Bomber with their shadows, the Helipad, the Flak Cannon and the Research Lab.

/** The Skyhunter's arms and launcher: a long pale tube with a team band and a big sight box, raised skyward when firing. */
function skyhunterArms(ctx: Ctx, team: Team, p: UnitPose, firing: boolean, skin: string) {
  ctx.save();
  if (!firing) ctx.rotate(-0.4);
  ctx.fillStyle = '#b9c0c4';
  ctx.fillRect(-4, -3.6, 12, 2.6);
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.fillRect(-4, -3.6, 12, 0.7);
  ctx.fillStyle = team.main;
  ctx.fillRect(2.2, -3.6, 1.1, 2.6);
  // Sight box on the left of the tube, and the seeker head, which glows while locked on.
  ctx.fillStyle = '#2b3135';
  ctx.fillRect(0, -5.2, 3, 1.8);
  ctx.fillStyle = firing ? '#ff6a4a' : '#3d4448';
  circle(ctx, 8.3, -2.3, 1.1);
  ctx.fill();
  ctx.fillStyle = '#1f2427';
  ctx.fillRect(-4.6, -3.8, 1, 3);
  if (firing && p.sinceShot < 0.12) {
    ctx.fillStyle = 'rgba(230,226,215,0.6)';
    circle(ctx, -6.4, -2.3, 2.4);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,205,120,0.85)';
    circle(ctx, -5.2, -2.3, 1.2);
    ctx.fill();
  }
  ctx.restore();
  ctx.fillStyle = skin;
  circle(ctx, firing ? 2.8 : 2.1, firing ? -1.1 : -0.7, 0.55);
  ctx.fill();
}

/**
 * A Gunship, nose along +x: a slim fuselage with a bubble canopy, stub wings carrying rocket pods,
 * a tail boom with its rotor, and the main rotor turning (a blur disc and two blades). pose.cargo
 * is the share of its rockets left, shown as the pods' loaded tubes.
 */
function drawGunship(ctx: Ctx, team: Team, p: UnitPose) {
  const hp = clamp01(p.hp, 1);
  const firing = p.firing ?? p.sinceShot < 0.15;
  ctx.save();
  ctx.rotate(p.hull);
  // Tail boom, fin and tail rotor.
  ctx.fillStyle = team.dark;
  rrect(ctx, -19, -1.4, 14, 2.8, 1.2);
  ctx.fill();
  ctx.fillStyle = team.main;
  ctx.beginPath();
  ctx.moveTo(-19, -1.2);
  ctx.lineTo(-22, -5);
  ctx.lineTo(-20, -5);
  ctx.lineTo(-16.5, -1.2);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(30,30,30,0.5)';
  circle(ctx, -19.5, 2.6, 2.8);
  ctx.fill();
  // Stub wings with a rocket pod under each tip.
  ctx.fillStyle = '#3b4246';
  rrect(ctx, -2.5, -9.5, 5, 19, 1.4);
  ctx.fill();
  const loaded = Math.max(0, Math.min(1, p.cargo));
  for (const side of [-1, 1]) {
    ctx.fillStyle = '#25292b';
    rrect(ctx, -3.5, side * 8.4 - 1.8, 8, 3.6, 1.6);
    ctx.fill();
    ctx.fillStyle = loaded > 0 ? '#e0ddd2' : '#4a4e50';
    for (const dy of [-0.8, 0.8]) ctx.fillRect(4, side * 8.4 + dy - 0.5, 1.2, 1);
    if (firing && p.sinceShot < 0.1) {
      ctx.fillStyle = 'rgba(255,200,110,0.85)';
      circle(ctx, -5.5, side * 8.4, 2);
      ctx.fill();
    }
  }
  // Fuselage, lit from the world's top left, and the canopy.
  ctx.fillStyle = litGrad(ctx, p.hull, 10, team.light, team.main);
  ctx.beginPath();
  ctx.ellipse(1, 0, 10.5, 4.6, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.55)';
  ctx.lineWidth = 0.9;
  ctx.stroke();
  ctx.fillStyle = 'rgba(20,40,55,0.9)';
  ctx.beginPath();
  ctx.ellipse(7, 0, 3.6, 3, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = 'rgba(170,225,255,0.55)';
  ctx.beginPath();
  ctx.ellipse(7.8, -1, 1.6, 1.1, 0, 0, TAU);
  ctx.fill();
  // Chin gun.
  ctx.fillStyle = '#1d2022';
  ctx.fillRect(10.5, -0.6, 4, 1.2);
  emblem(ctx, team, -2.5, 0, 1.8);
  hullDamage(ctx, hp, p.t, 20, 9, 'both');
  ctx.restore();
  // Main rotor: a pale blur disc and two blades, turning fast.
  const spin = p.t * 38;
  ctx.fillStyle = 'rgba(210,214,206,0.13)';
  circle(ctx, 0, 0, 16);
  ctx.fill();
  ctx.strokeStyle = 'rgba(25,27,28,0.75)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  for (const off of [0, Math.PI / 2]) {
    const a = spin + off;
    ctx.moveTo(Math.cos(a) * 16, Math.sin(a) * 16);
    ctx.lineTo(-Math.cos(a) * 16, -Math.sin(a) * 16);
  }
  ctx.stroke();
  ctx.fillStyle = '#2a2e30';
  circle(ctx, 0, 0, 1.8);
  ctx.fill();
}

/**
 * A Bomber, nose along +x: a long fuselage, swept wings with two engines each, a twin tail, and
 * bomb-bay doors that show the load left (pose.cargo, 0 to 1).
 */
function drawBomber(ctx: Ctx, team: Team, p: UnitPose) {
  const hp = clamp01(p.hp, 1);
  ctx.save();
  ctx.rotate(p.hull);
  // Wings, swept back, lit along their leading edge.
  for (const side of [-1, 1]) {
    ctx.fillStyle = litGrad(ctx, p.hull, 14, team.main, team.dark);
    ctx.beginPath();
    ctx.moveTo(4, side * 2.4);
    ctx.lineTo(-6, side * 19);
    ctx.lineTo(-11, side * 19);
    ctx.lineTo(-5, side * 2.4);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.5)';
    ctx.lineWidth = 0.8;
    ctx.stroke();
    // Two engine nacelles on each wing, with a faint exhaust glow.
    for (const [ex, ey] of [
      [-0.5, 7.5],
      [-4.5, 13],
    ]) {
      ctx.fillStyle = '#2b3033';
      rrect(ctx, ex - 3, side * ey - 1.3, 6, 2.6, 1.2);
      ctx.fill();
      ctx.fillStyle = p.moving ? 'rgba(255,170,90,0.7)' : 'rgba(120,90,70,0.6)';
      ctx.fillRect(ex - 3.6, side * ey - 0.8, 0.8, 1.6);
    }
    // Twin tail.
    ctx.fillStyle = team.main;
    ctx.beginPath();
    ctx.moveTo(-11, side * 1.6);
    ctx.lineTo(-16, side * 7);
    ctx.lineTo(-18, side * 7);
    ctx.lineTo(-15, side * 1.6);
    ctx.closePath();
    ctx.fill();
  }
  // Fuselage.
  ctx.fillStyle = litGrad(ctx, p.hull, 12, team.light, team.main);
  ctx.beginPath();
  ctx.moveTo(15, 0);
  ctx.quadraticCurveTo(13, -3.2, 8, -3.2);
  ctx.lineTo(-15, -2.4);
  ctx.lineTo(-17, 0);
  ctx.lineTo(-15, 2.4);
  ctx.lineTo(8, 3.2);
  ctx.quadraticCurveTo(13, 3.2, 15, 0);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.55)';
  ctx.lineWidth = 0.9;
  ctx.stroke();
  // Cockpit glazing, bomb bay and the load in it.
  ctx.fillStyle = 'rgba(25,45,60,0.9)';
  ctx.beginPath();
  ctx.ellipse(11, 0, 2.6, 1.8, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = 'rgba(170,225,255,0.5)';
  ctx.fillRect(11, -1, 1.4, 0.8);
  ctx.fillStyle = '#1b1e20';
  ctx.fillRect(-7, -1.5, 11, 3);
  const bombs = Math.round(Math.max(0, Math.min(1, p.cargo)) * 6);
  ctx.fillStyle = '#5b5f4a';
  for (let i = 0; i < bombs; i++) ctx.fillRect(-6.4 + i * 1.75, -0.9, 1.3, 1.8);
  emblem(ctx, team, -10, 0, 1.6);
  hullDamage(ctx, hp, p.t, 28, 8, 'both');
  ctx.restore();
}

/**
 * A Recon Plane, nose along +x: a slim pusher-prop scout with long straight wings, twin tail booms
 * and a rotating radar dome on its back. Its fuel (pose.cargo) shows as a strip on the wing root.
 */
function drawReconPlane(ctx: Ctx, team: Team, p: UnitPose) {
  const hp = clamp01(p.hp, 1);
  ctx.save();
  ctx.rotate(p.hull);
  // Long straight wings, lit along the leading edge, with team-coloured tips.
  ctx.fillStyle = litGrad(ctx, p.hull, 16, team.light, team.main);
  ctx.beginPath();
  ctx.moveTo(3, -1.5);
  ctx.lineTo(1.5, -17);
  ctx.lineTo(-2, -17);
  ctx.lineTo(-2.5, -1.5);
  ctx.lineTo(-2.5, 1.5);
  ctx.lineTo(-2, 17);
  ctx.lineTo(1.5, 17);
  ctx.lineTo(3, 1.5);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.5)';
  ctx.lineWidth = 0.8;
  ctx.stroke();
  ctx.fillStyle = team.dark;
  ctx.fillRect(-2, -17, 3.5, 2.4);
  ctx.fillRect(-2, 14.6, 3.5, 2.4);
  // Twin booms back to a tailplane.
  ctx.fillStyle = team.dark;
  for (const side of [-1, 1]) ctx.fillRect(-14, side * 5 - 0.8, 13, 1.6);
  ctx.fillStyle = team.main;
  ctx.fillRect(-15.5, -6.5, 2.6, 13);
  // Pod fuselage.
  ctx.fillStyle = litGrad(ctx, p.hull, 9, team.light, team.main);
  ctx.beginPath();
  ctx.ellipse(1, 0, 9.5, 2.8, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.55)';
  ctx.lineWidth = 0.8;
  ctx.stroke();
  ctx.fillStyle = 'rgba(25,45,60,0.9)';
  ctx.beginPath();
  ctx.ellipse(7, 0, 2.6, 1.7, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = 'rgba(170,225,255,0.5)';
  ctx.fillRect(7.4, -0.9, 1.3, 0.7);
  // Fuel strip.
  const fuel = Math.max(0, Math.min(1, p.cargo));
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.fillRect(-6, -0.6, 6, 1.2);
  ctx.fillStyle = fuel > 0.25 ? '#9fe08a' : '#ff8a5a';
  ctx.fillRect(-6, -0.6, 6 * fuel, 1.2);
  // Pusher propeller: a blur disc at the tail of the pod.
  ctx.fillStyle = 'rgba(210,214,206,0.18)';
  ctx.beginPath();
  ctx.ellipse(-9, 0, 1.2, 4.6, 0, 0, TAU);
  ctx.fill();
  hullDamage(ctx, hp, p.t, 16, 6, 'both');
  ctx.restore();
  // Radar dome on top, turning whatever the heading.
  ctx.fillStyle = '#d9dcd2';
  ctx.beginPath();
  ctx.ellipse(0, 0, 4.4, 4.4, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.5)';
  ctx.lineWidth = 0.7;
  ctx.stroke();
  const a = p.t * 3;
  ctx.strokeStyle = team.main;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(-Math.cos(a) * 4, -Math.sin(a) * 4);
  ctx.lineTo(Math.cos(a) * 4, Math.sin(a) * 4);
  ctx.stroke();
}

/**
 * An Interceptor, nose along +x: a small delta-wing jet with a single fin, a missile under each wing
 * while it has them (pose.cargo), and an afterburner glow when moving.
 */
function drawInterceptor(ctx: Ctx, team: Team, p: UnitPose) {
  const hp = clamp01(p.hp, 1);
  const firing = p.firing ?? p.sinceShot < 0.15;
  ctx.save();
  ctx.rotate(p.hull);
  // Afterburner.
  if (p.moving) {
    ctx.fillStyle = 'rgba(255,170,80,0.75)';
    ctx.beginPath();
    ctx.moveTo(-12, -1.4);
    ctx.lineTo(-18 - Math.sin(p.t * 40) * 1.5, 0);
    ctx.lineTo(-12, 1.4);
    ctx.closePath();
    ctx.fill();
  }
  // Delta wing.
  ctx.fillStyle = litGrad(ctx, p.hull, 12, team.main, team.dark);
  ctx.beginPath();
  ctx.moveTo(6, 0);
  ctx.lineTo(-9, -11);
  ctx.lineTo(-11.5, -11);
  ctx.lineTo(-10, 0);
  ctx.lineTo(-11.5, 11);
  ctx.lineTo(-9, 11);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.5)';
  ctx.lineWidth = 0.8;
  ctx.stroke();
  // Missiles under the wings, one per side per half load.
  const loaded = Math.max(0, Math.min(1, p.cargo));
  for (const side of [-1, 1]) {
    for (const [k, off] of [
      [0, 5.5],
      [1, 8.5],
    ] as const) {
      if (loaded <= (k === 0 ? 0 : 0.5)) continue;
      ctx.fillStyle = '#e8e6de';
      ctx.fillRect(-7, side * off - 0.6, 6, 1.2);
      ctx.fillStyle = '#ff7a4a';
      ctx.fillRect(-1, side * off - 0.6, 1, 1.2);
    }
    if (firing && p.sinceShot < 0.1) {
      ctx.fillStyle = 'rgba(255,220,140,0.85)';
      circle(ctx, -8, side * 6, 1.8);
      ctx.fill();
    }
  }
  // Fuselage and canopy.
  ctx.fillStyle = litGrad(ctx, p.hull, 10, team.light, team.main);
  ctx.beginPath();
  ctx.moveTo(14, 0);
  ctx.quadraticCurveTo(10, -2.4, 4, -2.4);
  ctx.lineTo(-12, -1.8);
  ctx.lineTo(-12, 1.8);
  ctx.lineTo(4, 2.4);
  ctx.quadraticCurveTo(10, 2.4, 14, 0);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.55)';
  ctx.lineWidth = 0.8;
  ctx.stroke();
  ctx.fillStyle = 'rgba(25,45,60,0.9)';
  ctx.beginPath();
  ctx.ellipse(5.5, 0, 3, 1.5, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = 'rgba(170,225,255,0.55)';
  ctx.fillRect(5.6, -0.8, 1.6, 0.6);
  // Fin, seen from above as a dark spine.
  ctx.fillStyle = team.dark;
  ctx.fillRect(-12, -0.5, 6, 1);
  emblem(ctx, team, -6.5, 0, 1.3);
  hullDamage(ctx, hp, p.t, 16, 8, 'both');
  ctx.restore();
}

/**
 * A Troop Carrier, nose along +x: a long boxy twin-rotor transport with a rear ramp; the seats in
 * its open bay fill with team-coloured troops as pose.cargo (share aboard, 0 to 1) rises.
 */
function drawCarrier(ctx: Ctx, team: Team, p: UnitPose) {
  const hp = clamp01(p.hp, 1);
  ctx.save();
  ctx.rotate(p.hull);
  // Hull: a long rounded box, lit from the world's top left.
  ctx.fillStyle = litGrad(ctx, p.hull, 12, team.light, team.main);
  rrect(ctx, -17, -5, 33, 10, 4);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.55)';
  ctx.lineWidth = 0.9;
  ctx.stroke();
  // Rear ramp and side sponsons.
  ctx.fillStyle = team.dark;
  ctx.fillRect(-19, -3.6, 2.6, 7.2);
  ctx.fillStyle = '#3b4246';
  rrect(ctx, -6, -6.6, 12, 2.2, 1);
  ctx.fill();
  rrect(ctx, -6, 4.4, 12, 2.2, 1);
  ctx.fill();
  // The bay: six seats in two rows, a helmet in each one taken.
  const seats = 6;
  const filled = Math.round(Math.max(0, Math.min(1, p.cargo)) * seats);
  ctx.fillStyle = 'rgba(20,24,26,0.75)';
  rrect(ctx, -11, -2.8, 15, 5.6, 1.5);
  ctx.fill();
  for (let i = 0; i < seats; i++) {
    const sx = -9 + (i % 3) * 4.6;
    const sy = i < 3 ? -1.3 : 1.3;
    ctx.fillStyle = i < filled ? team.light : 'rgba(90,96,98,0.6)';
    circle(ctx, sx, sy, i < filled ? 1.2 : 0.7);
    ctx.fill();
  }
  // Cockpit.
  ctx.fillStyle = 'rgba(20,40,55,0.9)';
  ctx.beginPath();
  ctx.ellipse(12, 0, 3, 3.6, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = 'rgba(170,225,255,0.55)';
  ctx.fillRect(12.5, -1.8, 1.4, 1.2);
  emblem(ctx, team, 6.5, 0, 1.4);
  hullDamage(ctx, hp, p.t, 22, 9, 'both');
  ctx.restore();
  // Two rotors, fore and aft, turning opposite ways.
  for (const [ox, dir] of [
    [10, 1],
    [-12, -1],
  ] as const) {
    const cx = Math.cos(p.hull) * ox;
    const cy = Math.sin(p.hull) * ox;
    const spin = p.t * 30 * dir;
    ctx.fillStyle = 'rgba(210,214,206,0.12)';
    circle(ctx, cx, cy, 13);
    ctx.fill();
    ctx.strokeStyle = 'rgba(25,27,28,0.7)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    for (const off of [0, (TAU / 3), (2 * TAU) / 3]) {
      const a = spin + off;
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(a) * 13, cy + Math.sin(a) * 13);
    }
    ctx.stroke();
    ctx.fillStyle = '#2a2e30';
    circle(ctx, cx, cy, 1.6);
    ctx.fill();
  }
}

/**
 * A Heavy Bomber, nose along +x: half as big again as the Bomber, broad straight-swept wings with
 * four engines, a single tall tail and a long bomb bay showing the load left (pose.cargo).
 */
function drawHeavyBomber(ctx: Ctx, team: Team, p: UnitPose) {
  const hp = clamp01(p.hp, 1);
  ctx.save();
  ctx.rotate(p.hull);
  ctx.scale(1.45, 1.45);
  for (const side of [-1, 1]) {
    ctx.fillStyle = litGrad(ctx, p.hull, 14, team.main, team.dark);
    ctx.beginPath();
    ctx.moveTo(3, side * 2.6);
    ctx.lineTo(-2, side * 20);
    ctx.lineTo(-7, side * 20);
    ctx.lineTo(-6, side * 2.6);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.5)';
    ctx.lineWidth = 0.7;
    ctx.stroke();
    for (const ey of [6.5, 12.5]) {
      ctx.fillStyle = '#2b3033';
      rrect(ctx, -1 - (ey - 6.5) * 0.18, side * ey - 1.2, 6, 2.4, 1.1);
      ctx.fill();
      ctx.fillStyle = 'rgba(200,205,200,0.18)';
      ctx.beginPath();
      ctx.ellipse(5.4 - (ey - 6.5) * 0.18, side * ey, 0.6, 2.8, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = p.moving ? 'rgba(255,170,90,0.7)' : 'rgba(120,90,70,0.6)';
      ctx.fillRect(-1.6 - (ey - 6.5) * 0.18, side * ey - 0.7, 0.7, 1.4);
    }
    // Tailplane.
    ctx.fillStyle = team.main;
    ctx.beginPath();
    ctx.moveTo(-13, side * 1.6);
    ctx.lineTo(-16.5, side * 7);
    ctx.lineTo(-18.5, side * 7);
    ctx.lineTo(-17, side * 1.6);
    ctx.closePath();
    ctx.fill();
  }
  // Fuselage.
  ctx.fillStyle = litGrad(ctx, p.hull, 12, team.light, team.main);
  ctx.beginPath();
  ctx.moveTo(16, 0);
  ctx.quadraticCurveTo(14, -3.4, 8, -3.4);
  ctx.lineTo(-17, -2.4);
  ctx.lineTo(-19, 0);
  ctx.lineTo(-17, 2.4);
  ctx.lineTo(8, 3.4);
  ctx.quadraticCurveTo(14, 3.4, 16, 0);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.55)';
  ctx.lineWidth = 0.7;
  ctx.stroke();
  // Tall fin seen from above, a dark spine.
  ctx.fillStyle = team.dark;
  ctx.fillRect(-19, -0.6, 7, 1.2);
  // Cockpit and the long bomb bay with the load left.
  ctx.fillStyle = 'rgba(25,45,60,0.9)';
  ctx.beginPath();
  ctx.ellipse(12, 0, 2.6, 1.9, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#1b1e20';
  ctx.fillRect(-10, -1.6, 16, 3.2);
  const bombs = Math.round(Math.max(0, Math.min(1, p.cargo)) * 10);
  ctx.fillStyle = '#5b5f4a';
  for (let i = 0; i < bombs; i++) ctx.fillRect(-9.5 + (i % 5) * 3.1, i < 5 ? -1.3 : 0.15, 2.3, 1.15);
  emblem(ctx, team, -12, 0, 1.4);
  hullDamage(ctx, hp, p.t, 28, 8, 'both');
  ctx.restore();
}

/**
 * An aircraft's shadow on the ground below it, at (x, y): the same outline, flattened and dark.
 * The caller draws the aircraft itself AIR_LIFT tiles higher.
 */
export function drawAirShadow(ctx: Ctx, kind: UnitKind, x: number, y: number, hull: number): void {
  ctx.save();
  ctx.translate(x + 5, y + 4);
  ctx.rotate(hull);
  ctx.fillStyle = 'rgba(0,0,0,0.26)';
  if (kind === 'bomber' || kind === 'firebrand') {
    ctx.beginPath();
    ctx.moveTo(15, 0);
    ctx.lineTo(4, -2.4);
    ctx.lineTo(-6, -19);
    ctx.lineTo(-11, -19);
    ctx.lineTo(-11, -3);
    ctx.lineTo(-18, -7);
    ctx.lineTo(-17, 0);
    ctx.lineTo(-18, 7);
    ctx.lineTo(-11, 3);
    ctx.lineTo(-11, 19);
    ctx.lineTo(-6, 19);
    ctx.lineTo(4, 2.4);
    ctx.closePath();
    ctx.fill();
  } else if (kind === 'heavybomber') {
    ctx.scale(1.45, 1.45);
    ctx.fillRect(-7, -20, 6, 40);
    ctx.beginPath();
    ctx.ellipse(-1, 0, 17, 3.2, 0, 0, TAU);
    ctx.fill();
    ctx.fillRect(-18.5, -7, 3, 14);
  } else if (kind === 'carrier') {
    rrect(ctx, -19, -5, 35, 10, 4);
    ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,0.1)';
    circle(ctx, 10, 0, 13);
    ctx.fill();
    circle(ctx, -12, 0, 13);
    ctx.fill();
  } else if (kind === 'reconplane') {
    ctx.fillRect(-2.5, -17, 5, 34);
    ctx.beginPath();
    ctx.ellipse(1, 0, 9.5, 2.8, 0, 0, TAU);
    ctx.fill();
    ctx.fillRect(-15.5, -6.5, 2.6, 13);
  } else if (kind === 'interceptor') {
    ctx.beginPath();
    ctx.moveTo(14, 0);
    ctx.lineTo(4, -2.4);
    ctx.lineTo(-9, -11);
    ctx.lineTo(-11.5, -11);
    ctx.lineTo(-12, 0);
    ctx.lineTo(-11.5, 11);
    ctx.lineTo(-9, 11);
    ctx.lineTo(4, 2.4);
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.ellipse(0, 0, 11, 4.4, 0, 0, TAU);
    ctx.fill();
    ctx.fillRect(-19, -1.2, 14, 2.4);
    ctx.fillStyle = 'rgba(0,0,0,0.1)';
    circle(ctx, 0, 0, 15);
    ctx.fill();
  }
  ctx.restore();
}

/** The Helipad: a raised pad with a team ring and an H, landing lights at its corners, a windsock and a fuel bowser. */
function drawHelipad(ctx: Ctx, w: number, h: number, team: Team, p: BuildingPose) {
  slab(ctx, w, h);
  const on = !p.lowPower;
  const cx = w / 2;
  const cy = h / 2;
  ctx.fillStyle = '#3e4442';
  circle(ctx, cx, cy, 25);
  ctx.fill();
  ctx.strokeStyle = team.main;
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.lineWidth = 1;
  circle(ctx, cx, cy, 20.5);
  ctx.stroke();
  // The H.
  ctx.fillStyle = '#ecebe2';
  ctx.fillRect(cx - 8, cy - 9, 3.6, 18);
  ctx.fillRect(cx + 4.4, cy - 9, 3.6, 18);
  ctx.fillRect(cx - 5, cy - 1.8, 10, 3.6);
  // Landing lights round the rim, chasing while powered.
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * TAU;
    const lit = on && Math.floor(frac(p.t * 0.9) * 8) === k;
    ctx.fillStyle = lit ? '#ffe27a' : on ? 'rgba(255,226,122,0.4)' : 'rgba(80,70,40,0.6)';
    circle(ctx, cx + Math.cos(a) * 25, cy + Math.sin(a) * 25, lit ? 1.8 : 1.1);
    ctx.fill();
  }
  // Windsock in the corner, swinging a little.
  ctx.strokeStyle = '#2a2d2e';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(w - 7, h - 6);
  ctx.lineTo(w - 7, h - 15);
  ctx.stroke();
  const sway = Math.sin(p.t * 1.3) * 0.35;
  ctx.save();
  ctx.translate(w - 7, h - 15);
  ctx.rotate(Math.PI + sway);
  ctx.fillStyle = '#e8622c';
  ctx.beginPath();
  ctx.moveTo(0, -1.6);
  ctx.lineTo(8, -0.8);
  ctx.lineTo(8, 0.8);
  ctx.lineTo(0, 1.6);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#f2efe6';
  ctx.fillRect(3, -1.2, 1.5, 2.4);
  ctx.restore();
  // Fuel bowser by the pad.
  block(ctx, 4, 4, 10, 6, shade(ctx, 4, 4, 10, 6, team.light, team.main), team.dark, 2);
  ctx.fillStyle = '#2b2f30';
  ctx.fillRect(14, 6, 2, 2);
  lamp(ctx, w - 7, 7, on, '#7dff8a', p.t, 2);
}

/** The Flak Cannon: four long thin barrels on a raised mount with a radar dish, the guns' muzzles flashing as it fires. */
function drawFlakCannon(ctx: Ctx, w: number, h: number, team: Team, p: BuildingPose) {
  const cx = w / 2;
  const cy = h / 2;
  turretBase(ctx, cx, cy);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(p.turret);
  const firing = p.sinceShot < 0.2;
  const kick = firing ? Math.max(0, 1.5 - p.sinceShot * 12) : 0;
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.fillRect(3, -3, 15, 9);
  for (const by of [-3.6, -1.2, 1.2, 3.6]) {
    ctx.fillStyle = '#25292b';
    ctx.fillRect(3 - (by === -1.2 || by === 3.6 ? kick : 0), by - 0.6, 14, 1.2);
    ctx.fillStyle = '#141617';
    ctx.fillRect(16, by - 0.9, 1.6, 1.8);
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
  ctx.fillStyle = litGrad(ctx, p.turret, 8, team.light, team.dark);
  rrect(ctx, -7, -6.5, 11, 13, 3);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.55)';
  ctx.lineWidth = 0.9;
  ctx.stroke();
  emblem(ctx, team, -2, 0, 1.6);
  ctx.restore();
  // The radar dish turns on its own, slower while power is short.
  const spin = p.t * (p.lowPower ? 0.6 : 2.2);
  ctx.save();
  ctx.translate(cx - 8, cy - 8);
  ctx.rotate(spin);
  ctx.fillStyle = '#c9cfd2';
  ctx.beginPath();
  ctx.ellipse(0, 0, 4.2, 1.6, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.5)';
  ctx.lineWidth = 0.6;
  ctx.stroke();
  ctx.restore();
  lamp(ctx, cx + 10, cy + 10, !p.lowPower, '#5ad0ff', p.t, 4, true);
}

/**
 * The Research Lab: a long low lab block beside an observatory dome in team colours, with a dish
 * and a mast. While research runs (pose.working) the dome's slit glows and the dish turns.
 */
function drawResearchLab(ctx: Ctx, w: number, h: number, team: Team, p: BuildingPose) {
  slab(ctx, w, h);
  const on = !p.lowPower;
  const work = !!p.working && on;
  // The lab block along the bottom, with lit windows.
  block(ctx, 6, h - 26, w - 12, 16, shade(ctx, 6, h - 26, w - 12, 16, '#a7aca8', '#6f7571'), '#4f5552', 4);
  for (let i = 0; i < 6; i++) {
    const lit = on && (work ? frac(p.t * 0.7 + i * 0.37) < 0.7 : i % 2 === 0);
    ctx.fillStyle = lit ? 'rgba(170,230,255,0.85)' : 'rgba(70,90,100,0.6)';
    ctx.fillRect(10 + i * 8, h - 22, 5, 4);
  }
  hazardStripe(ctx, 6, h - 8, w - 12, 2.5);
  // The dome, team-coloured, its observation slit open and glowing while it works.
  const dx = w / 2 + 6;
  const dy = 22;
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  circle(ctx, dx + 3, dy + 4, 15);
  ctx.fill();
  const g = ctx.createRadialGradient(dx - 5, dy - 6, 2, dx, dy, 16);
  g.addColorStop(0, team.light);
  g.addColorStop(0.55, team.main);
  g.addColorStop(1, team.dark);
  ctx.fillStyle = g;
  circle(ctx, dx, dy, 15);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.5)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.save();
  ctx.translate(dx, dy);
  ctx.rotate(-0.6 + (work ? Math.sin(p.t * 0.4) * 0.5 : 0));
  ctx.fillStyle = work ? `rgba(140,230,255,${0.6 + 0.3 * Math.sin(p.t * 5)})` : '#1f2a30';
  ctx.fillRect(-2, -14, 4, 15);
  ctx.restore();
  emblem(ctx, team, dx + 6, dy + 7, 2.4);
  // A dish on a post and a mast with a beacon.
  ctx.save();
  ctx.translate(13, 15);
  ctx.rotate(work ? p.t * 0.8 : -0.5);
  ctx.fillStyle = '#d2d7d8';
  ctx.beginPath();
  ctx.ellipse(0, 0, 6, 2.6, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.45)';
  ctx.lineWidth = 0.7;
  ctx.stroke();
  ctx.restore();
  ctx.strokeStyle = '#2c3032';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(w - 8, h - 28);
  ctx.lineTo(w - 8, 6);
  ctx.stroke();
  lamp(ctx, w - 8, 6, on, work ? '#7dff8a' : '#ffb43a', p.t, work ? 8 : 2, work);
}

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

/**
 * The Field Yard: the truck's module unfolded on its outriggers over a hazard-edged pad, a prefab
 * office in the side's colours, a small crane that swings while the yard builds, a mast with a
 * beacon, and stacked materials.
 */
function drawFieldYard(ctx: Ctx, w: number, h: number, team: Team, p: BuildingPose) {
  slab(ctx, w, h);
  const on = !p.lowPower;
  const work = !!p.working;
  ctx.fillStyle = '#4b514f';
  rrect(ctx, 5, 5, w - 10, h - 10, 3);
  ctx.fill();
  hazardStripe(ctx, 5, 5, w - 10, 2.6);
  hazardStripe(ctx, 5, h - 7.6, w - 10, 2.6);
  // Outrigger feet at the corners, struts in to the module.
  const feet: [number, number][] = [
    [9, 11],
    [w - 9, 11],
    [9, h - 11],
    [w - 9, h - 11],
  ];
  ctx.strokeStyle = '#2c3032';
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (const [fx, fy] of feet) {
    ctx.moveTo(fx, fy);
    ctx.lineTo(w / 2 + (fx < w / 2 ? -10 : 10), h / 2 + (fy < h / 2 ? -7 : 7));
  }
  ctx.stroke();
  ctx.fillStyle = '#1e2120';
  for (const [fx, fy] of feet) ctx.fillRect(fx - 2.5, fy - 2.5, 5, 5);
  // The unfolded module: a prefab office with the side's roof and a window strip.
  block(ctx, 14, 16, w - 28, 22, ART.concreteLight, ART.concreteDark, 4);
  ctx.fillStyle = team.main;
  ctx.fillRect(16, 18, w - 32, 8);
  ctx.fillStyle = 'rgba(255,255,255,0.25)';
  ctx.fillRect(16, 18, w - 32, 1.5);
  ctx.fillStyle = on ? 'rgba(170,230,255,0.8)' : 'rgba(90,110,120,0.6)';
  ctx.fillRect(18, 30, w - 36, 3);
  emblem(ctx, team, w / 2, 22, 2.6);
  // Stacked materials in a corner.
  ctx.fillStyle = '#8a6a44';
  ctx.fillRect(9, h - 20, 9, 3);
  ctx.fillRect(10, h - 23, 7, 3);
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.fillRect(9, h - 17.6, 9, 0.6);
  // The crane, swinging while the yard is building something.
  const a = work && on ? -Math.PI / 2 + Math.sin(p.t * 0.7) * 0.9 : -2.4;
  const bx = w - 16;
  const by = h - 16;
  ctx.fillStyle = '#2c3032';
  circle(ctx, bx, by, 3.4);
  ctx.fill();
  ctx.strokeStyle = ART.hazard;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(bx, by);
  ctx.lineTo(bx + Math.cos(a) * 20, by + Math.sin(a) * 20);
  ctx.stroke();
  ctx.fillStyle = '#1b1c1b';
  circle(ctx, bx + Math.cos(a) * 20, by + Math.sin(a) * 20, 1.2);
  ctx.fill();
  // Mast with a beacon.
  ctx.strokeStyle = '#2c3032';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(12, h - 26);
  ctx.lineTo(12, 9);
  ctx.stroke();
  lamp(ctx, 12, 9, on, work ? '#7dff8a' : '#ffb43a', p.t, work ? 8 : 2, work);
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

function drawProtoWorks(ctx: Ctx, w: number, h: number, team: Team, p: BuildingPose) {
  slab(ctx, w, h);
  const on = !p.lowPower;
  // The assembly hall: a long block with a team-coloured roof and a great door on its front.
  block(ctx, 8, 16, w - 16, h - 40, shade(ctx, 8, 16, w - 16, h - 40, team.light, team.dark), '#3b4144', 6);
  ctx.strokeStyle = 'rgba(0,0,0,0.25)';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  for (let x = 16; x < w - 10; x += 8) {
    ctx.moveTo(x, 17);
    ctx.lineTo(x, h - 25);
  }
  ctx.stroke();
  emblem(ctx, team, 18, 26, 3);
  ctx.fillStyle = '#2a2e30';
  ctx.fillRect(w / 2 - 14, h - 22, 28, 12);
  hazardStripe(ctx, w / 2 - 14, h - 12, 28, 2.5);
  // A reactor ring on the roof that glows while powered.
  const rx = w - 26;
  const ry = 34;
  ctx.fillStyle = '#1e2326';
  circle(ctx, rx, ry, 10);
  ctx.fill();
  ctx.strokeStyle = on ? `rgba(127,216,255,${0.6 + 0.3 * Math.sin(p.t * 3)})` : '#3a4246';
  ctx.lineWidth = 3;
  circle(ctx, rx, ry, 7);
  ctx.stroke();
  if (on) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    alpha(ctx, 0.35 + 0.15 * Math.sin(p.t * 3));
    ctx.fillStyle = '#7fd8ff';
    circle(ctx, rx, ry, 11);
    ctx.fill();
    ctx.restore();
    alpha(ctx, 1);
  }
  // A gantry crane along the top edge, its trolley running back and forth.
  ctx.strokeStyle = '#2c3032';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(6, 8);
  ctx.lineTo(w - 6, 8);
  ctx.stroke();
  const tx = 12 + (0.5 + 0.5 * Math.sin(p.t * 0.6)) * (w - 30);
  ctx.fillStyle = ART.hazard;
  ctx.fillRect(tx, 5, 8, 6);
  ctx.strokeStyle = '#2c3032';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(tx + 4, 11);
  ctx.lineTo(tx + 4, 16);
  ctx.stroke();
  lamp(ctx, 12, h - 14, on, '#7fd8ff', p.t, 3, true);
  lamp(ctx, w - 12, h - 14, on, '#ffb43a', p.t, 2);
}

function drawFortress(ctx: Ctx, w: number, h: number, team: Team, p: BuildingPose) {
  const cx = w / 2;
  const cy = h / 2;
  // A heavy octagonal bunker with sloped walls.
  const oct = (r: number, ox = 0, oy = 0) => {
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU + Math.PI / 8;
      ctx.lineTo(cx + ox + Math.cos(a) * r, cy + oy + Math.sin(a) * r);
    }
    ctx.closePath();
  };
  ctx.fillStyle = 'rgba(0,0,0,0.32)';
  oct(30, 3, 4);
  ctx.fill();
  ctx.fillStyle = shade(ctx, 0, 0, w, h, ART.concreteLight, ART.concreteDark);
  oct(30);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.55)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.fillStyle = shade(ctx, 0, 0, w, h, '#7c817e', '#4b504d');
  oct(22);
  ctx.fill();
  ctx.fillStyle = team.main;
  for (let i = 0; i < 8; i += 2) {
    const a = (i / 8) * TAU + Math.PI / 8;
    ctx.fillRect(cx + Math.cos(a) * 26 - 2, cy + Math.sin(a) * 26 - 2, 4, 4);
  }
  // The gun: a broad turret with a long, thick barrel.
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(p.turret);
  const recoil = Math.max(0, 4 - p.sinceShot * 14);
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.fillRect(6 - recoil, 0, 24, 7);
  barrel(ctx, 6, 24, 6, recoil, p.sinceShot < 0.15);
  ctx.fillStyle = litGrad(ctx, p.turret, 14, team.light, team.dark);
  rrect(ctx, -13, -12, 23, 24, 5);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.55)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = 'rgba(0,0,0,0.2)';
  ctx.fillRect(-13, -3, 23, 6);
  ctx.fillStyle = '#1f2a33';
  circle(ctx, -5, -6, 2.6);
  ctx.fill();
  ctx.fillStyle = '#9fd6ff';
  ctx.fillRect(4, -9, 2, 1.8);
  emblem(ctx, team, -4, 6, 2.4);
  ctx.restore();
  lamp(ctx, w - 9, h - 9, !p.lowPower, '#ff4a3a', p.t, 4, true);
}

/**
 * A neutral site, 2 by 2 tiles, top-left at (x, y): its machinery, a flag in its holder's colours
 * (grey while nobody holds it), and while a capture is under way a ring filling round it in the
 * capturing side's colour.
 */
export function drawSite(ctx: Ctx, kind: SiteKind, owner: Owner | null, x: number, y: number, t: number, capture: { by: Owner; progress: number } | null, militia: number | null = null): void {
  // Grand War: a town is 3 by 3; every other site 2 by 2.
  const w = (kind === 'town' ? 3 : 2) * TILE;
  const h = (kind === 'town' ? 3 : 2) * TILE;
  const flag = owner === null ? { main: SITE_ART.neutral, dark: SITE_ART.neutralDark, light: SITE_ART.neutralLight } : TEAM[owner];
  baseAlpha = ctx.globalAlpha;
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = 'rgba(0,0,0,0.14)';
  rrect(ctx, 4, 5, w + 2, h + 2, 6);
  ctx.fill();
  // A packed-earth pad ringed in the holder's colour.
  ctx.fillStyle = shade(ctx, 0, 0, w, h, ART.dirtLight, ART.dirtDark);
  rrect(ctx, 2, 2, w - 4, h - 4, 6);
  ctx.fill();
  ctx.strokeStyle = flag.main;
  ctx.lineWidth = 2;
  ctx.stroke();
  if (kind === 'derrick') siteDerrick(ctx, w, h, t, owner !== null);
  else if (kind === 'hospital') siteHospital(ctx, w, h, t, owner !== null);
  else if (kind === 'town') siteTown(ctx, w, h, t, owner !== null);
  else siteRelay(ctx, w, h, t, owner !== null);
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

function siteDerrick(ctx: Ctx, w: number, h: number, t: number, working: boolean) {
  // A storage tank at the back right and a pump jack nodding in front.
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  circle(ctx, w - 18, 20, 11);
  ctx.fill();
  ctx.fillStyle = shade(ctx, w - 30, 8, 22, 22, '#d8d2c4', SITE_ART.tank);
  circle(ctx, w - 20, 18, 11);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.45)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(0,0,0,0.2)';
  circle(ctx, w - 20, 18, 7);
  ctx.stroke();
  // An oil stain round the wellhead.
  ctx.fillStyle = 'rgba(20,18,16,0.45)';
  ctx.beginPath();
  ctx.ellipse(w / 2 - 4, h - 16, 12, 6, 0, 0, TAU);
  ctx.fill();
  // The jack: a frame, a beam rocking on it, a horse head at the well end.
  const nod = working ? Math.sin(t * 2.2) * 0.28 : 0.1;
  ctx.fillStyle = '#3a3f42';
  ctx.beginPath();
  ctx.moveTo(w / 2 - 10, h - 12);
  ctx.lineTo(w / 2 - 2, h - 34);
  ctx.lineTo(w / 2 + 6, h - 12);
  ctx.closePath();
  ctx.fill();
  ctx.save();
  ctx.translate(w / 2 - 2, h - 34);
  ctx.rotate(nod);
  ctx.fillStyle = '#c99a2a';
  ctx.fillRect(-18, -2.2, 30, 4.4);
  ctx.fillStyle = '#2b2f31';
  ctx.beginPath();
  ctx.moveTo(-18, -5);
  ctx.lineTo(-23, 0);
  ctx.lineTo(-18, 5);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#2b2f31';
  circle(ctx, 12, 0, 4);
  ctx.fill();
  ctx.restore();
  ctx.fillStyle = SITE_ART.oil;
  circle(ctx, w / 2 - 22, h - 16, 3);
  ctx.fill();
  // A pipe to the tank.
  ctx.strokeStyle = '#5d6366';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(w / 2 - 22, h - 16);
  ctx.lineTo(w / 2 - 22, h - 8);
  ctx.lineTo(w - 20, h - 8);
  ctx.lineTo(w - 20, 29);
  ctx.stroke();
}

function siteHospital(ctx: Ctx, w: number, h: number, t: number, working: boolean) {
  // A long field tent with a green cross on its roof, and supply crates beside it.
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  rrect(ctx, 15, 17, 42, 30, 4);
  ctx.fill();
  ctx.fillStyle = shade(ctx, 12, 14, 42, 30, SITE_ART.tent, SITE_ART.tentShade);
  rrect(ctx, 12, 14, 42, 30, 4);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.4)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(0,0,0,0.15)';
  ctx.beginPath();
  ctx.moveTo(12, 29);
  ctx.lineTo(54, 29);
  ctx.stroke();
  ctx.fillStyle = SITE_ART.cross;
  ctx.fillRect(29, 20, 8, 18);
  ctx.fillRect(24, 25, 18, 8);
  ctx.fillStyle = '#8a6a3c';
  ctx.fillRect(14, h - 16, 8, 7);
  ctx.fillRect(24, h - 14, 6, 5);
  ctx.strokeStyle = 'rgba(0,0,0,0.35)';
  ctx.strokeRect(14.5, h - 15.5, 7, 6);
  lamp(ctx, w - 9, h - 10, working, '#7dff8a', t, 2);
}

/** Grand War: an independent town, a cluster of roofs round a square with a well, a lamp lit while held. */
function siteTown(ctx: Ctx, w: number, h: number, t: number, held: boolean) {
  const houses: [number, number, number, number, string][] = [
    [14, 16, 22, 16, '#b0705a'],
    [42, 12, 24, 18, '#8e5a48'],
    [70, 18, 18, 16, '#a66a52'],
    [16, 46, 18, 20, '#9a604c'],
    [64, 50, 24, 18, '#b4775e'],
    [36, 66, 26, 14, '#8a5644'],
  ];
  for (const [x, y, bw, bh, roof] of houses) {
    if (x + bw > w - 4 || y + bh > h - 8) continue;
    block(ctx, x, y, bw, bh, roof, '#5b3a2e', 3);
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fillRect(x + 2, y + 2, bw - 4, 2);
  }
  // The square and its well.
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  circle(ctx, w / 2, h / 2 + 2, 7);
  ctx.fill();
  ctx.fillStyle = '#7d8682';
  circle(ctx, w / 2, h / 2, 5);
  ctx.fill();
  ctx.fillStyle = '#2b4a5c';
  circle(ctx, w / 2, h / 2, 2.6);
  ctx.fill();
  lamp(ctx, w - 14, 10, held, '#ffd36a', t, 3, true);
}

function siteRelay(ctx: Ctx, w: number, h: number, t: number, working: boolean) {
  // An equipment hut, a mast and a dish that sweeps the horizon while held.
  block(ctx, 12, h - 26, 22, 14, '#8d9390', '#5a605d', 4);
  ctx.fillStyle = '#2a2e2d';
  ctx.fillRect(15, h - 22, 16, 5);
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = working && hash(i * 5 + Math.floor(t * 3 + i)) > 0.4 ? '#7dff8a' : '#3c423f';
    ctx.fillRect(16.5 + i * 3.6, h - 21, 1.8, 1.6);
  }
  ctx.strokeStyle = '#2c3032';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(w - 20, h - 12);
  ctx.lineTo(w - 20, 18);
  ctx.stroke();
  ctx.save();
  ctx.translate(w - 20, 20);
  ctx.rotate(working ? t * 0.9 : -0.6);
  ctx.fillStyle = SITE_ART.dish;
  ctx.beginPath();
  ctx.ellipse(0, 0, 11, 4.5, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.45)';
  ctx.lineWidth = 0.8;
  ctx.stroke();
  ctx.fillStyle = '#5d6366';
  ctx.fillRect(-1, -1, 7, 2);
  ctx.restore();
  lamp(ctx, w - 20, 10, working, '#ff4a3a', t, 3, true);
}

/**
 * The renderer's one call before the structures: every site side 0 has seen (any tile of it
 * explored), and the streak of each Railgun shot side 0 can see, which lands the instant it fires
 * and so has no projectile of its own to draw.
 */
export function drawSiteLayer(ctx: Ctx, s: GameState, explored: string, vis: Uint8Array, rt: number, t: number): void {
  for (const site of s.sites ?? []) {
    let seen = false;
    for (let y = site.y; y < site.y + 2 && !seen; y++) for (let x = site.x; x < site.x + 2; x++) if (explored.charCodeAt(y * s.mapW + x) === 49) seen = true;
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

/**
 * The Sapper (Meridian): a trooper stamped from the Grenadier's sprites (the same kit and stance),
 * with a satchel charge on his back and a red-banded fuse bag drawn live over the stamp.
 */
function drawSapper(ctx: Ctx, owner: Owner, team: Team, p: UnitPose) {
  drawTrooperCached(ctx, 'grenadier', owner, team, p);
  ctx.save();
  ctx.rotate(p.turret);
  ctx.fillStyle = '#5a4a2e';
  rrect(ctx, -6.2, -2.6, 3.2, 5.2, 0.8);
  ctx.fill();
  ctx.fillStyle = '#c0392b';
  ctx.fillRect(-6.2, -0.5, 3.2, 1);
  ctx.strokeStyle = 'rgba(0,0,0,0.5)';
  ctx.lineWidth = 0.5;
  rrect(ctx, -6.2, -2.6, 3.2, 5.2, 0.8);
  ctx.stroke();
  ctx.restore();
}

/**
 * The Kestrel (Ashen's light gunship): the Gunship's frame drawn smaller, with a pale nose band
 * so the two read apart at a glance.
 */
function drawKestrel(ctx: Ctx, team: Team, p: UnitPose) {
  ctx.save();
  ctx.scale(0.82, 0.82);
  drawGunship(ctx, team, p);
  ctx.rotate(p.hull);
  ctx.fillStyle = team.light;
  ctx.fillRect(3.5, -4.2, 1.4, 8.4);
  ctx.restore();
}

/**
 * The Firebrand (Ashen's bomber): the Bomber's frame drawn a little smaller, with orange warning
 * stripes on the wings for the incendiaries it carries.
 */
function drawFirebrand(ctx: Ctx, team: Team, p: UnitPose) {
  ctx.save();
  ctx.scale(0.88, 0.88);
  drawBomber(ctx, team, p);
  ctx.rotate(p.hull);
  ctx.fillStyle = '#e8742a';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(-3.2, side * 15);
    ctx.lineTo(-1.6, side * 12);
    ctx.lineTo(-3.4, side * 12);
    ctx.lineTo(-5, side * 15);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}
// round6:A end.

// round6:B begin. Heroes in free play (fireline-round6-design.md, workstream B): its drawing functions, appended here.
/**
 * The Command Academy: a pale stone hall with a colonnade along its front, a team-coloured roof with
 * the side's emblem, a flag on a mast, and a small parade square marked out beside it. Its windows
 * light while a hero trains.
 */
function drawAcademy(ctx: Ctx, w: number, h: number, team: Team, p: BuildingPose) {
  slab(ctx, w, h);
  const on = !p.lowPower;
  const work = !!p.working && on;
  // The parade square: a marked-out patch of ground along the bottom.
  ctx.fillStyle = 'rgba(40,46,42,0.35)';
  ctx.fillRect(6, h - 15, w - 12, 10);
  ctx.strokeStyle = 'rgba(235,235,220,0.55)';
  ctx.lineWidth = 0.8;
  ctx.strokeRect(7.5, h - 13.5, w - 15, 7);
  hazardStripe(ctx, 6, h - 5, w - 12, 2);
  // The hall.
  const hx = 7;
  const hy = 10;
  const hw = w - 22;
  const hh = h - 30;
  block(ctx, hx, hy, hw, hh, shade(ctx, hx, hy, hw, hh, '#d9d2bf', '#a39a83'), '#7b7360', 4);
  // The roof, team-coloured, and the emblem on it.
  ctx.fillStyle = shade(ctx, hx - 1, hy - 3, hw + 2, 9, team.light, team.dark);
  ctx.beginPath();
  ctx.moveTo(hx - 2, hy + 5);
  ctx.lineTo(hx + hw / 2, hy - 4);
  ctx.lineTo(hx + hw + 2, hy + 5);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.45)';
  ctx.lineWidth = 0.8;
  ctx.stroke();
  emblem(ctx, team, hx + hw / 2, hy + 1.5, 1.8);
  // The colonnade along the front, with lit windows between the columns.
  const cols = 5;
  for (let i = 0; i < cols; i++) {
    const cx = hx + 3 + (i * (hw - 6)) / (cols - 1);
    ctx.fillStyle = '#efe9d8';
    ctx.fillRect(cx - 1.2, hy + 7, 2.4, hh - 4);
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.fillRect(cx + 1.2, hy + 7, 0.8, hh - 4);
    if (i < cols - 1) {
      const lit = on && (work ? frac(p.t * 0.6 + i * 0.29) < 0.75 : i % 2 === 0);
      ctx.fillStyle = lit ? 'rgba(255,220,140,0.85)' : 'rgba(60,64,62,0.7)';
      ctx.fillRect(cx + 3, hy + 10, (hw - 6) / (cols - 1) - 5, 5);
    }
  }
  // Steps in front.
  ctx.fillStyle = '#bdb5a0';
  ctx.fillRect(hx + 2, hy + hh + 3, hw - 4, 2);
  // The flag mast at the side, its flag stirring.
  const mx = w - 9;
  ctx.strokeStyle = '#2c3032';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(mx, h - 16);
  ctx.lineTo(mx, 5);
  ctx.stroke();
  const wave = Math.sin(p.t * 3) * 1.2;
  ctx.fillStyle = team.main;
  ctx.beginPath();
  ctx.moveTo(mx, 5);
  ctx.quadraticCurveTo(mx - 4, 7 + wave, mx - 8, 6.5);
  ctx.lineTo(mx - 8, 11.5);
  ctx.quadraticCurveTo(mx - 4, 12 + wave, mx, 11);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.4)';
  ctx.lineWidth = 0.6;
  ctx.stroke();
  lamp(ctx, mx, h - 18, on, work ? '#7dff8a' : '#ffb43a', p.t, work ? 8 : 2, work);
}
// round6:B end.

// round6:C begin. Generals (fireline-round6-design.md, workstream C): its drawing functions, appended here.
import { GENERAL_AURA_RANGE } from '../sim/rules';

/**
 * The field General: an officer a little larger than a line trooper, in a long greatcoat of the
 * side's dark colour, gold epaulettes, a peaked cap with a gold band and star, and a pistol drawn
 * when firing. Painted from the battlefield palette (ART, TEAM, the heroes' GOLD), the same in both
 * colour modes. One per side at most, so it is drawn live rather than stamped.
 */
function drawGeneral(ctx: Ctx, team: Team, p: UnitPose) {
  const hp = clamp01(p.hp, 1);
  const firing = p.firing ?? p.sinceShot < 0.15;
  const step = p.moving ? Math.sin(p.t * 14) : 0;
  ctx.save();
  ctx.scale(1.8, 1.8);
  ctx.fillStyle = ART.shadow;
  ctx.beginPath();
  ctx.ellipse(1.4, 2.6, 5.4, 3.8, 0, 0, TAU);
  ctx.fill();
  ctx.rotate(p.turret);
  // Boots, striding or planted.
  ctx.strokeStyle = ART.metalDark;
  ctx.lineWidth = 1.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-0.6, -1.3);
  ctx.lineTo(-0.6 + step * 2.4, -1.7);
  ctx.moveTo(-0.6, 1.3);
  ctx.lineTo(-0.6 - step * 2.4, 1.7);
  ctx.stroke();
  // Greatcoat: long, flaring behind.
  ctx.fillStyle = team.dark;
  ctx.beginPath();
  ctx.moveTo(1.6, -3.4);
  ctx.lineTo(-4.6, -3.9);
  ctx.quadraticCurveTo(-5.6, 0, -4.6, 3.9);
  ctx.lineTo(1.6, 3.4);
  ctx.closePath();
  ctx.fill();
  // Shoulders in team colour, lit toward the light.
  ctx.fillStyle = litGrad(ctx, p.turret, 3, team.light, team.main);
  ctx.beginPath();
  ctx.ellipse(0, 0, 2.5, 3.7, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = team.dark;
  ctx.lineWidth = 0.7;
  ctx.stroke();
  // Gold epaulettes and a sash.
  ctx.fillStyle = GOLD;
  rrect(ctx, -1, -4.1, 2, 1.2, 0.4);
  ctx.fill();
  rrect(ctx, -1, 2.9, 2, 1.2, 0.4);
  ctx.fill();
  ctx.strokeStyle = GOLD_DARK;
  ctx.lineWidth = 0.6;
  ctx.beginPath();
  ctx.moveTo(-1.6, -2.8);
  ctx.lineTo(1.4, 2.6);
  ctx.stroke();
  // The pistol arm: out and level when firing, at the side otherwise. White gloves.
  const skin = ART.concreteLight;
  ctx.strokeStyle = team.main;
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  if (firing) {
    ctx.moveTo(0.4, 2.4);
    ctx.lineTo(4.4, 1.2);
  } else {
    ctx.moveTo(0.2, 2.6);
    ctx.lineTo(1.8, 3.4);
  }
  ctx.stroke();
  ctx.fillStyle = skin;
  circle(ctx, firing ? 4.5 : 1.9, firing ? 1.2 : 3.4, 0.55);
  ctx.fill();
  if (firing) {
    ctx.fillStyle = ART.metalDark;
    ctx.fillRect(4.6, 0.8, 2.2, 0.8);
    if (p.sinceShot < 0.08) {
      ctx.fillStyle = ART.oreGlow;
      ctx.beginPath();
      ctx.moveTo(6.8, 0.6);
      ctx.lineTo(8.6, 1.2);
      ctx.lineTo(6.8, 1.8);
      ctx.closePath();
      ctx.fill();
    }
  }
  // Peaked cap: dark crown, a gold band, the peak toward the facing, and a star on top.
  ctx.fillStyle = ART.metalDark;
  ctx.beginPath();
  ctx.ellipse(1.9, 0, 1.1, 1.8, 0, -Math.PI / 2, Math.PI / 2);
  ctx.fill();
  ctx.fillStyle = team.dark;
  circle(ctx, 0.3, 0, 2.1);
  ctx.fill();
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 0.6;
  circle(ctx, 0.3, 0, 1.8);
  ctx.stroke();
  ctx.fillStyle = GOLD;
  starPath(ctx, 0.3, 0, 1.05);
  ctx.fill();
  ctx.restore();
  if (hp < 0.25) sparks(ctx, 0, -2, p.t, 2, 3);
}

/**
 * The command aura: a slowly turning dashed ring of the side's light colour round each General the
 * renderer drew, at GENERAL_AURA_RANGE tiles, with a faint wash inside. Called once by the renderer
 * after the units pass.
 */
export function drawGeneralAuras(ctx: Ctx, drawn: { u: { kind: UnitKind; owner: Owner }; x: number; y: number }[], t: number) {
  const r = GENERAL_AURA_RANGE * TILE;
  for (const { u, x, y } of drawn) {
    if (u.kind !== 'general') continue;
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

// ---- The naval war (2026-11-11) ----------------------------------------------------------------

type ShipKind = 'gunboat' | 'destroyer' | 'submarine' | 'battleship' | 'landingcraft';

/** Hull length and beam of each ship, in pixels, nose along +x. */
const SHIP_SIZE: Record<ShipKind, [number, number]> = {
  gunboat: [22, 7],
  destroyer: [34, 9],
  submarine: [30, 7],
  battleship: [50, 14],
  landingcraft: [30, 13],
};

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

/** A gun turret on deck at (x, 0), turned to `turret` (relative to the hull), barrels `n` of length `len`. */
function deckGun(ctx: Ctx, x: number, r: number, turret: number, len: number, n: number, team: Team, kick: number) {
  ctx.save();
  ctx.translate(x, 0);
  ctx.rotate(turret);
  ctx.fillStyle = '#2a2e30';
  for (let i = 0; i < n; i++) {
    const off = n === 1 ? 0 : (i - (n - 1) / 2) * 1.6;
    ctx.fillRect(r * 0.4 - kick, off - 0.55, len, 1.1);
  }
  ctx.fillStyle = team.main;
  circle(ctx, 0, 0, r);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.5)';
  ctx.lineWidth = 0.7;
  ctx.stroke();
  ctx.restore();
}

/**
 * Every ship: a wake while it moves, its hull in the team's colours, and the kind's own deck: the
 * Patrol Boat a gun tub, the Destroyer a forward turret and a sonar dome, the Submarine its conning
 * tower and little else, the Battleship three triple turrets, the Landing Craft an open well that
 * fills with the troops aboard (pose.cargo).
 */
function drawShip(ctx: Ctx, kind: ShipKind, team: Team, p: UnitPose) {
  const hp = clamp01(p.hp, 1);
  const [L, B] = SHIP_SIZE[kind];
  const firing = p.firing ?? p.sinceShot < 0.15;
  const kick = firing ? Math.max(0, 1.4 - p.sinceShot * 10) : 0;
  ctx.save();
  ctx.rotate(p.hull);
  // Wake: a foam V spreading behind, and a bow wave, only while under way.
  if (p.moving) {
    const flick = Math.sin(p.t * 9) * 0.6;
    ctx.strokeStyle = 'rgba(235,245,250,0.55)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-L / 2, -B / 2 + 1);
    ctx.lineTo(-L / 2 - L * 0.45, -B * 1.1 - flick);
    ctx.moveTo(-L / 2, B / 2 - 1);
    ctx.lineTo(-L / 2 - L * 0.45, B * 1.1 + flick);
    ctx.stroke();
    ctx.fillStyle = 'rgba(235,245,250,0.4)';
    ctx.beginPath();
    ctx.ellipse(-L / 2 - 2, 0, 3.5, B / 2, 0, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(L / 2 - 1, 0, 2, B / 2 + 1, 0, 0, TAU);
    ctx.fill();
  }
  // Shadow on the water, then the hull.
  ctx.fillStyle = 'rgba(0,20,30,0.28)';
  hullPath(ctx, L + 2, B + 2, kind === 'landingcraft');
  ctx.fill();
  const sub = kind === 'submarine';
  ctx.fillStyle = sub ? litGrad(ctx, p.hull, L / 2, '#4a5257', '#23292c') : litGrad(ctx, p.hull, L / 2, '#a9b0ae', '#6b7372');
  if (sub) {
    ctx.beginPath();
    ctx.ellipse(0, 0, L / 2, B / 2, 0, 0, TAU);
  } else hullPath(ctx, L, B, kind === 'landingcraft');
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.6)';
  ctx.lineWidth = 0.9;
  ctx.stroke();
  // A team-coloured stripe along the gunwale (the sub: a band across its deck).
  ctx.fillStyle = team.main;
  if (sub) ctx.fillRect(-L * 0.3, -B / 2 + 1, 3, B - 2);
  else {
    ctx.fillRect(-L / 2 + 1, -B / 2 + 0.5, L * 0.6, 1.1);
    ctx.fillRect(-L / 2 + 1, B / 2 - 1.6, L * 0.6, 1.1);
  }
  const turret = Math.atan2(Math.sin(p.turret - p.hull), Math.cos(p.turret - p.hull));
  if (kind === 'gunboat') {
    ctx.fillStyle = team.light;
    rrect(ctx, -4, -2.4, 7, 4.8, 1.2);
    ctx.fill();
    ctx.fillStyle = 'rgba(25,45,60,0.85)';
    ctx.fillRect(0.5, -1.6, 1.6, 3.2);
    deckGun(ctx, 6.5, 1.8, turret, 5, 2, team, kick);
  } else if (kind === 'destroyer') {
    ctx.fillStyle = team.light;
    rrect(ctx, -7, -3, 11, 6, 1.5);
    ctx.fill();
    ctx.fillStyle = '#2b3033';
    circle(ctx, -9.5, 0, 1.6);
    ctx.fill();
    ctx.fillStyle = 'rgba(25,45,60,0.85)';
    ctx.fillRect(1.5, -2.2, 2, 4.4);
    // Sonar dome at the bow, pulsing.
    ctx.fillStyle = `rgba(160,220,255,${0.35 + 0.25 * Math.sin(p.t * 3)})`;
    circle(ctx, L / 2 - 5, 0, 1.5);
    ctx.fill();
    deckGun(ctx, 9, 2.6, turret, 7, 1, team, kick);
    deckGun(ctx, -12.5, 2, turret, 5, 1, team, kick * 0.5);
  } else if (kind === 'submarine') {
    ctx.fillStyle = '#1b2023';
    rrect(ctx, -2, -1.8, 7, 3.6, 1.6);
    ctx.fill();
    ctx.fillStyle = team.main;
    ctx.fillRect(-1, -0.6, 5, 1.2);
    ctx.strokeStyle = '#1b2023';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(3, 0);
    ctx.lineTo(3, -4);
    ctx.stroke();
    // Fins at the stern.
    ctx.fillStyle = '#23292c';
    ctx.fillRect(-L / 2 - 1, -B / 2 - 1.4, 3, B + 2.8);
  } else if (kind === 'battleship') {
    ctx.fillStyle = team.light;
    rrect(ctx, -8, -4.4, 14, 8.8, 2);
    ctx.fill();
    ctx.fillStyle = '#2b3033';
    rrect(ctx, -4, -2.2, 4, 4.4, 1);
    ctx.fill();
    ctx.fillStyle = 'rgba(25,45,60,0.85)';
    ctx.fillRect(3, -3, 2.2, 6);
    deckGun(ctx, 17, 3.6, turret, 10, 3, team, kick);
    deckGun(ctx, 10.5, 3.4, turret, 9, 3, team, kick);
    deckGun(ctx, -16, 3.4, turret, 9, 3, team, kick);
    emblem(ctx, team, -2, 0, 1.6);
  } else {
    // The Landing Craft: an open well with seats that fill, a wheelhouse aft, a ramp at the bow.
    ctx.fillStyle = '#3a4042';
    rrect(ctx, -9, -B / 2 + 2, 20, B - 4, 1.5);
    ctx.fill();
    const seats = 6;
    const filled = Math.round(Math.max(0, Math.min(1, p.cargo)) * seats);
    for (let i = 0; i < seats; i++) {
      ctx.fillStyle = i < filled ? team.light : 'rgba(90,96,98,0.6)';
      rrect(ctx, -7.5 + (i % 3) * 6, i < 3 ? -3.6 : 0.8, 4.4, 2.8, 0.8);
      ctx.fill();
    }
    ctx.fillStyle = team.dark;
    ctx.fillRect(L / 2 - 3, -B / 2 + 1.5, 2.2, B - 3);
    ctx.fillStyle = team.main;
    rrect(ctx, -L / 2 + 1, -3, 4.5, 6, 1);
    ctx.fill();
  }
  hullDamage(ctx, hp, p.t, L * 0.5, B * 0.5, 'both');
  ctx.restore();
}

/**
 * The Naval Yard: a concrete apron with a slipway running to its seaward side, a hull on the stocks,
 * a gantry crane in the team's colours and a lamp that shows power.
 */
function drawShipyard(ctx: Ctx, w: number, h: number, team: Team, p: BuildingPose) {
  slab(ctx, w, h);
  const on = !p.lowPower;
  // The slipway: a dark trough with rails, and a hull being built on it.
  ctx.fillStyle = '#2d3335';
  rrect(ctx, w * 0.18, h * 0.2, w * 0.64, h * 0.6, 3);
  ctx.fill();
  ctx.strokeStyle = 'rgba(200,200,190,0.35)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(w * 0.25, h * 0.32);
  ctx.lineTo(w * 0.75, h * 0.32);
  ctx.moveTo(w * 0.25, h * 0.68);
  ctx.lineTo(w * 0.75, h * 0.68);
  ctx.stroke();
  ctx.save();
  ctx.translate(w / 2, h / 2);
  ctx.fillStyle = litGrad(ctx, 0, 14, '#a9b0ae', '#6b7372');
  hullPath(ctx, w * 0.5, h * 0.22);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.5)';
  ctx.lineWidth = 0.8;
  ctx.stroke();
  ctx.fillStyle = team.main;
  ctx.fillRect(-w * 0.2, -1, w * 0.3, 2);
  ctx.restore();
  // Gantry crane across the slipway, its trolley sliding while powered.
  ctx.fillStyle = team.dark;
  ctx.fillRect(w * 0.14, h * 0.12, 4, h * 0.76);
  ctx.fillRect(w * 0.86 - 4, h * 0.12, 4, h * 0.76);
  ctx.fillStyle = team.main;
  ctx.fillRect(w * 0.14, h * 0.12, w * 0.72, 3.5);
  const slide = on ? (Math.sin(p.t * 0.6) * 0.5 + 0.5) * (w * 0.6) : w * 0.3;
  ctx.fillStyle = '#e0c040';
  ctx.fillRect(w * 0.17 + slide, h * 0.1, 5, 6);
  // Bollards along the apron and the power lamp.
  ctx.fillStyle = '#2b2f30';
  for (let i = 0; i < 4; i++) {
    circle(ctx, w * 0.2 + i * w * 0.2, h - 5, 1.6);
    ctx.fill();
  }
  lamp(ctx, w - 7, 7, on, '#7dff8a', p.t, 2);
}

// ---------------------------------------------------------------------------------------------
// Industry (2026-11-21, setup.industry)

/** The Fuel Well: a pump jack nodding over the wellhead, and a team-banded fuel tank behind it. */
function drawFuelWell(ctx: Ctx, w: number, h: number, team: Team, p: BuildingPose) {
  slab(ctx, w, h);
  const work = !!p.working && !p.lowPower;
  // The tank, back right.
  const tx = w - 22;
  const ty = 8;
  ctx.fillStyle = shade(ctx, tx, ty, 16, 26, '#c9c4b4', '#8d887a');
  rrect(ctx, tx, ty, 16, 26, 6);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.45)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = team.main;
  ctx.fillRect(tx, ty + 11, 16, 4);
  // A pipe from the wellhead to the tank.
  ctx.strokeStyle = '#4a4e4b';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(14, h - 14);
  ctx.lineTo(tx + 8, h - 14);
  ctx.lineTo(tx + 8, ty + 26);
  ctx.stroke();
  // The wellhead.
  ctx.fillStyle = '#2d302e';
  circle(ctx, 14, h - 14, 4);
  ctx.fill();
  // The jack: an A-frame and a beam that nods while it pumps.
  const px = 22;
  const py = h - 30;
  ctx.strokeStyle = '#6b6f6a';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(px - 6, h - 10);
  ctx.lineTo(px, py);
  ctx.lineTo(px + 6, h - 10);
  ctx.stroke();
  const tilt = work ? Math.sin(p.t * 2.4) * 0.28 : 0.1;
  const c = Math.cos(tilt);
  const sn = Math.sin(tilt);
  const head = { x: px - 13 * c, y: py - 13 * sn };
  const tail = { x: px + 11 * c, y: py + 11 * sn };
  ctx.strokeStyle = team.dark;
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.moveTo(head.x, head.y);
  ctx.lineTo(tail.x, tail.y);
  ctx.stroke();
  // The horse's head over the well, and its rod down to it.
  ctx.fillStyle = team.light;
  rrect(ctx, head.x - 3, head.y - 3, 6, 8, 2);
  ctx.fill();
  ctx.strokeStyle = '#2a2c2b';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(head.x, head.y + 5);
  ctx.lineTo(14, h - 15);
  ctx.stroke();
  // The counterweight.
  ctx.fillStyle = '#3b3e3c';
  circle(ctx, tail.x, tail.y + 2, 3.2);
  ctx.fill();
  lamp(ctx, w - 8, h - 8, work, '#7ee08a', p.t, 3);
}

/** The Foundry: a long casting hall, a furnace mouth glowing while it smelts, and a stack. */
function drawFoundry(ctx: Ctx, w: number, h: number, team: Team, p: BuildingPose) {
  slab(ctx, w, h);
  const work = !!p.working && !p.lowPower;
  // The hall.
  const hx = 6;
  const hy = 10;
  const hw = w - 30;
  const hh = h - 24;
  block(ctx, hx, hy, hw, hh, shade(ctx, hx, hy, hw, hh, '#b9b2a2', '#857e6e'), '#625c4f', 4);
  // Team stripe along the roof ridge, and the emblem.
  ctx.fillStyle = team.main;
  ctx.fillRect(hx, hy + 3, hw, 3);
  emblem(ctx, team, hx + hw - 9, hy + hh / 2 + 3, 1.6);
  // The furnace mouth, glowing while it smelts.
  const fx = hx + 8;
  const fy = hy + hh - 10;
  ctx.fillStyle = '#1d1e1d';
  rrect(ctx, fx, fy, 20, 9, 2);
  ctx.fill();
  if (work) {
    const glow = 0.65 + 0.35 * Math.sin(p.t * 5);
    ctx.fillStyle = `rgba(255,${Math.round(120 + 60 * glow)},40,${0.55 + 0.4 * glow})`;
    rrect(ctx, fx + 2, fy + 2, 16, 5, 1.5);
    ctx.fill();
  }
  // Ingots stacked on the apron.
  for (let i = 0; i < 3; i++) {
    ctx.fillStyle = i % 2 ? '#a7adb1' : '#c3c9cc';
    ctx.fillRect(fx + 26 + i * 7, fy + 3, 6, 4);
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.fillRect(fx + 26 + i * 7, fy + 7, 6, 1);
  }
  // The stack, right, with smoke while it smelts.
  const sx = w - 18;
  ctx.fillStyle = shade(ctx, sx, 6, 10, h - 14, '#6d6a62', '#45433e');
  ctx.fillRect(sx, 6, 10, h - 14);
  ctx.strokeStyle = 'rgba(0,0,0,0.5)';
  ctx.lineWidth = 1;
  ctx.strokeRect(sx + 0.5, 6.5, 9, h - 15);
  ctx.fillStyle = team.main;
  ctx.fillRect(sx, 12, 10, 3);
  if (work) {
    for (let i = 0; i < 3; i++) {
      const f = frac(p.t * 0.5 + i / 3);
      alpha(ctx, 0.35 * (1 - f));
      ctx.fillStyle = '#8a8780';
      circle(ctx, sx + 5 + f * 6, 4 - f * 10, 2.5 + f * 4);
      ctx.fill();
    }
    alpha(ctx, 1);
  }
  lamp(ctx, w - 8, h - 7, work, '#ffb050', p.t, 3);
}

// ---------------------------------------------------------------------------------------------
// Supply lines (2026-11-21, setup.supply)

/** The Depot: a fenced yard of stacked crates under a mast, its beacon lit while it stands linked. */
function drawDepot(ctx: Ctx, w: number, h: number, team: Team, p: BuildingPose) {
  slab(ctx, w, h);
  // Crates, stacked.
  const crate = (x: number, y: number, s: number, tone: string) => {
    ctx.fillStyle = tone;
    ctx.fillRect(x, y, s, s);
    ctx.strokeStyle = 'rgba(0,0,0,0.45)';
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, s - 1, s - 1);
    ctx.beginPath();
    ctx.moveTo(x + 1, y + 1);
    ctx.lineTo(x + s - 1, y + s - 1);
    ctx.stroke();
  };
  crate(8, h - 26, 14, '#9c8458');
  crate(23, h - 26, 14, '#8a744b');
  crate(15, h - 39, 14, '#a88f60');
  // A team-coloured tarpaulin over a pallet on the right.
  ctx.fillStyle = shade(ctx, w - 26, 12, 18, 16, team.light, team.dark);
  rrect(ctx, w - 26, 12, 18, 16, 3);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.4)';
  ctx.stroke();
  // The mast and its beacon.
  const mx = w - 12;
  ctx.fillStyle = '#4b4f4c';
  ctx.fillRect(mx - 1, h - 30, 2, 22);
  lamp(ctx, mx, h - 31, !p.lowPower, '#78d8ff', p.t, 2, true);
  hazardStripe(ctx, 5, h - 7, w - 10, 2);
}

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
  drawBadge(ctx, cx, top, held > 0 ? `CUT ${Math.floor(held)}${kind === 'fuelwell' ? ' fuel' : kind === 'refinery' ? ' cr' : ''}` : 'CUT', t);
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

/** The Watchtower: a timber tower seen from above, a team pennant, and a gun that turns. */
function drawWatchtower(ctx: Ctx, w: number, h: number, team: Team, p: BuildingPose) {
  // Four legs and a platform.
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.fillRect(5, 7, w - 8, h - 8);
  ctx.fillStyle = '#6b5236';
  for (const [x, y] of [[4, 4], [w - 8, 4], [4, h - 8], [w - 8, h - 8]]) ctx.fillRect(x, y, 4, 4);
  ctx.fillStyle = shade(ctx, 5, 5, w - 10, h - 10, '#a9875a', '#7a5f3b');
  ctx.fillRect(5, 5, w - 10, h - 10);
  ctx.strokeStyle = 'rgba(0,0,0,0.45)';
  ctx.lineWidth = 1;
  ctx.strokeRect(5.5, 5.5, w - 11, h - 11);
  ctx.strokeStyle = 'rgba(60,40,20,0.5)';
  for (let i = 9; i < w - 5; i += 4) {
    ctx.beginPath();
    ctx.moveTo(i, 6);
    ctx.lineTo(i, h - 6);
    ctx.stroke();
  }
  // The gun, turning to its target.
  const cx = w / 2;
  const cy = h / 2;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(p.turret);
  ctx.fillStyle = '#2b2e2c';
  ctx.fillRect(0, -1.2, 10, 2.4);
  ctx.restore();
  ctx.fillStyle = '#3c403d';
  circle(ctx, cx, cy, 3.4);
  ctx.fill();
  // A pennant in the team colour.
  ctx.fillStyle = team.main;
  ctx.beginPath();
  ctx.moveTo(w - 7, 2);
  ctx.lineTo(w - 1, 4.5);
  ctx.lineTo(w - 7, 7);
  ctx.closePath();
  ctx.fill();
  if (p.sinceShot < 0.12) {
    ctx.fillStyle = 'rgba(255,220,120,0.9)';
    circle(ctx, cx + Math.cos(p.turret) * 11, cy + Math.sin(p.turret) * 11, 2);
    ctx.fill();
  }
}

/** The Quarters: two rows of huts with team roofs and lit windows. */
function drawQuarters(ctx: Ctx, w: number, h: number, team: Team, p: BuildingPose) {
  slab(ctx, w, h);
  const on = !p.lowPower;
  for (let row = 0; row < 2; row++)
    for (let col = 0; col < 2; col++) {
      const x = 6 + col * ((w - 12) / 2);
      const y = 7 + row * ((h - 14) / 2);
      const hw = (w - 12) / 2 - 4;
      const hh = (h - 14) / 2 - 5;
      block(ctx, x, y, hw, hh, shade(ctx, x, y, hw, hh, team.light, team.dark), '#4a4d4b', 3);
      ctx.fillStyle = on && (row + col) % 2 === 0 ? 'rgba(255,220,140,0.85)' : 'rgba(60,64,62,0.7)';
      ctx.fillRect(x + hw / 2 - 2, y + hh - 4, 4, 3);
    }
}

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
/**
 * The Point Defence emplacement (fireline-round7-fortification.md): a squat sloped concrete block, and
 * on it a domed mount in team colours with a short rotary barrel that turns to the last shot, a
 * search radar spinning behind it (slower while power is short) and a blue lamp. The barrel flashes
 * for a moment as it fires.
 */
function drawPointDefence(ctx: Ctx, w: number, h: number, team: Team, p: BuildingPose) {
  const cx = w / 2;
  const cy = h / 2;
  // The block: a sloped concrete apron with a darker top.
  ctx.fillStyle = '#8d918a';
  rrect(ctx, 1.5, 2.5, w - 3, h - 3, 4);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.45)';
  ctx.lineWidth = 0.9;
  ctx.stroke();
  ctx.fillStyle = '#6e726c';
  rrect(ctx, 5, 5.5, w - 10, h - 10, 3);
  ctx.fill();
  // Hazard corners.
  ctx.fillStyle = 'rgba(230,190,60,0.8)';
  for (const [x, y] of [[3, 4], [w - 6, 4], [3, h - 4], [w - 6, h - 4]]) ctx.fillRect(x, y - 1, 3, 1.4);
  // The radar, behind the mount.
  const spin = p.t * (p.lowPower ? 0.8 : 3);
  ctx.save();
  ctx.translate(cx + 7, cy - 7);
  ctx.fillStyle = '#2a2e2f';
  ctx.fillRect(-0.7, -0.5, 1.4, 4);
  ctx.rotate(spin);
  ctx.fillStyle = '#d4d9db';
  ctx.fillRect(-4.5, -1, 9, 2);
  ctx.strokeStyle = 'rgba(0,0,0,0.5)';
  ctx.lineWidth = 0.5;
  ctx.strokeRect(-4.5, -1, 9, 2);
  ctx.restore();
  // The mount and barrel, turned to the last shot.
  ctx.save();
  ctx.translate(cx, cy + 1);
  ctx.rotate(p.turret);
  const firing = p.sinceShot < 0.25;
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.fillRect(3, -2, 11, 5);
  ctx.fillStyle = '#25292b';
  ctx.fillRect(3, -1.8, 10, 3.6);
  ctx.fillStyle = '#141617';
  for (const by of [-1.1, 0, 1.1]) ctx.fillRect(12, by - 0.35, 2.2, 0.7);
  if (firing) {
    ctx.fillStyle = `rgba(190,240,255,${1 - p.sinceShot * 4})`;
    ctx.beginPath();
    ctx.arc(15.5, 0, 2.6, 0, TAU);
    ctx.fill();
  }
  ctx.fillStyle = litGrad(ctx, p.turret, 7, team.light, team.dark);
  ctx.beginPath();
  ctx.arc(0, 0, 6, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.55)';
  ctx.lineWidth = 0.9;
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.beginPath();
  ctx.arc(-1.8, -1.8, 2.4, 0, TAU);
  ctx.fill();
  emblem(ctx, team, -1, 1, 1.3);
  ctx.restore();
  lamp(ctx, cx - 9, cy + 9, !p.lowPower, '#5ad0ff', p.t, 4, true);
}
// round7:fortification end.

// round7:structures begin. Strategic structures (fireline-round7-structures.md): their art.

/** The Fortified Bunker: a low concrete pillbox ringed with sandbags, firing slits that flash while its garrison fights. */
function drawBunker(ctx: Ctx, w: number, h: number, team: Team, p: BuildingPose) {
  // Sandbags round the edge.
  ctx.fillStyle = '#9a8a62';
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU;
    const x = w / 2 + Math.cos(a) * (w / 2 - 5);
    const y = h / 2 + Math.sin(a) * (h / 2 - 5);
    ctx.beginPath();
    ctx.ellipse(x, y, 5, 3.4, a + Math.PI / 2, 0, TAU);
    ctx.fill();
  }
  ctx.strokeStyle = 'rgba(60,48,30,0.55)';
  ctx.lineWidth = 0.8;
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU;
    ctx.beginPath();
    ctx.ellipse(w / 2 + Math.cos(a) * (w / 2 - 5), h / 2 + Math.sin(a) * (h / 2 - 5), 5, 3.4, a + Math.PI / 2, 0, TAU);
    ctx.stroke();
  }
  // The dome.
  const cx = w / 2;
  const cy = h / 2;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = litGrad(ctx, -Math.PI * 0.75, w * 0.32, ART.concreteLight, ART.concreteDark);
  circle(ctx, 0, 0, w * 0.32);
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = 'rgba(0,0,0,0.5)';
  ctx.lineWidth = 1;
  circle(ctx, cx, cy, w * 0.32);
  ctx.stroke();
  // Firing slits, one each way.
  const firing = !!p.working && Math.sin(p.t * 22) > 0.2;
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * TAU + Math.PI / 4;
    ctx.save();
    ctx.translate(cx + Math.cos(a) * w * 0.22, cy + Math.sin(a) * h * 0.22);
    ctx.rotate(a + Math.PI / 2);
    ctx.fillStyle = firing && k % 2 === Math.floor(p.t * 3) % 2 ? 'rgba(255,214,120,0.95)' : '#1c1f1d';
    ctx.fillRect(-4, -1.1, 8, 2.2);
    ctx.restore();
  }
  // A team band on the roof.
  ctx.strokeStyle = team.main;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, w * 0.16, 0, TAU);
  ctx.stroke();
  emblem(ctx, team, cx, cy, 5);
}

/** The Supply Cache: crates under a team tarpaulin, with a mending cross that glows while it is at work. */
function drawSupplyCache(ctx: Ctx, w: number, h: number, team: Team, p: BuildingPose) {
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.fillRect(4, 6, w - 6, h - 7);
  const crate = (x: number, y: number, s: number, tone: string) => {
    ctx.fillStyle = tone;
    ctx.fillRect(x, y, s, s);
    ctx.strokeStyle = 'rgba(0,0,0,0.45)';
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, s - 1, s - 1);
  };
  crate(3, h - 14, 11, '#9c8458');
  crate(15, h - 14, 11, '#8a744b');
  ctx.fillStyle = shade(ctx, 5, 4, w - 10, 13, team.light, team.dark);
  rrect(ctx, 5, 4, w - 10, 13, 3);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.4)';
  ctx.stroke();
  const glow = p.working ? 0.65 + 0.35 * Math.sin(p.t * 5) : 0.85;
  ctx.fillStyle = ART.hpGood;
  alpha(ctx, glow);
  ctx.fillRect(w / 2 - 1.5, 6, 3, 9);
  ctx.fillRect(w / 2 - 4.5, 9, 9, 3);
  alpha(ctx, 1);
}

/** The Intelligence Centre: a sealed block under a turning radar dish and an aerial array; dark when short of power. */
function drawIntelCentre(ctx: Ctx, w: number, h: number, team: Team, p: BuildingPose) {
  slab(ctx, w, h);
  block(ctx, 7, 9, w - 14, h - 18, shade(ctx, 7, 9, w - 14, h - 18, ART.metal, ART.metalDark), '#2f3437', 4);
  // A row of lit screens along the front.
  const on = !p.lowPower;
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = on ? (i + Math.floor(p.t * 2)) % 4 === 0 ? 'rgba(160,255,190,0.95)' : 'rgba(110,200,255,0.8)' : 'rgba(40,46,48,0.9)';
    ctx.fillRect(11 + i * ((w - 22) / 4), h - 16, (w - 22) / 4 - 2, 4);
  }
  // The aerial array.
  ctx.strokeStyle = '#2a2e2c';
  ctx.lineWidth = 1;
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.moveTo(w - 13 + i * 3, 12);
    ctx.lineTo(w - 13 + i * 3, 3);
    ctx.stroke();
  }
  // The dish, turning while powered.
  const ang = on ? p.t * 1.4 : 0.6;
  const cx = w * 0.4;
  const cy = h * 0.42;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(ang);
  ctx.fillStyle = litGrad(ctx, -Math.PI * 0.75 - ang, 11, '#e2e6e1', '#8d938f');
  ctx.beginPath();
  ctx.ellipse(0, 0, 11, 6, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.45)';
  ctx.stroke();
  ctx.strokeStyle = '#3c403d';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(9, 0);
  ctx.stroke();
  ctx.restore();
  ctx.fillStyle = team.main;
  circle(ctx, cx, cy, 2.4);
  ctx.fill();
  lamp(ctx, w - 10, 4, on, '#ff6a5a', p.t, 1.5, true);
}

/** The Decoy, as its owner sees it: an inflatable in the team colour, pegged down at the corners. */
function drawDecoy(ctx: Ctx, w: number, h: number, team: Team, p: BuildingPose) {
  const sway = Math.sin(p.t * 1.7) * 0.8;
  ctx.strokeStyle = 'rgba(30,30,30,0.6)';
  ctx.lineWidth = 0.8;
  for (const [x, y] of [[4, 4], [w - 4, 4], [4, h - 4], [w - 4, h - 4]]) {
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(w / 2 + (x < w / 2 ? -9 : 9) + sway, h / 2 + (y < h / 2 ? -8 : 8));
    ctx.stroke();
    ctx.fillStyle = '#4b4f4c';
    ctx.fillRect(x - 1.5, y - 1.5, 3, 3);
  }
  ctx.save();
  ctx.translate(w / 2 + sway, h / 2);
  ctx.fillStyle = litGrad(ctx, -Math.PI * 0.75, w * 0.36, team.light, team.dark);
  rrect(ctx, -w * 0.34, -h * 0.3, w * 0.68, h * 0.6, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.35)';
  ctx.stroke();
  // Seams.
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.beginPath();
  ctx.moveTo(-w * 0.12, -h * 0.28);
  ctx.lineTo(-w * 0.12, h * 0.28);
  ctx.moveTo(w * 0.12, -h * 0.28);
  ctx.lineTo(w * 0.12, h * 0.28);
  ctx.stroke();
  ctx.restore();
}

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

/** The Farm: three strips of crops, a barn in the team colour and a silo. Crops sway while it grows. */
function drawFarm(ctx: Ctx, w: number, h: number, team: Team, p: BuildingPose) {
  // Tilled ground, not a concrete slab.
  ctx.fillStyle = shade(ctx, 2, 2, w - 4, h - 4, '#7a5a36', '#5a4226');
  rrect(ctx, 2, 2, w - 4, h - 4, 3);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.35)';
  ctx.lineWidth = 1;
  ctx.stroke();
  const work = !!p.working;
  const sway = work ? Math.sin(p.t * 2) * 0.8 : 0;
  for (let row = 0; row < 3; row++) {
    const y = 8 + row * 18;
    ctx.fillStyle = row % 2 ? '#7fa142' : '#93b54c';
    ctx.fillRect(6, y, w - 40, 12);
    ctx.strokeStyle = 'rgba(40,60,20,0.55)';
    for (let x = 9; x < w - 36; x += 5) {
      ctx.beginPath();
      ctx.moveTo(x, y + 11);
      ctx.lineTo(x + sway, y + 2);
      ctx.stroke();
    }
  }
  // The barn and the silo on the right.
  const bx = w - 30;
  block(ctx, bx, 10, 22, 24, shade(ctx, bx, 10, 22, 24, team.light, team.dark), '#4a3a2a', 3);
  ctx.fillStyle = '#efe6d2';
  ctx.fillRect(bx + 8, 24, 6, 10);
  ctx.fillStyle = shade(ctx, bx + 4, 46, 14, 40, '#cfd3d4', '#8e9497');
  rrect(ctx, bx + 4, 42, 14, 40, 6);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.4)';
  ctx.stroke();
}

/** The Munitions Works: a bunker under earth, a row of shells on the apron and a warning lamp. */
function drawMunitions(ctx: Ctx, w: number, h: number, team: Team, p: BuildingPose) {
  slab(ctx, w, h);
  const work = !!p.working && !p.lowPower;
  ctx.fillStyle = shade(ctx, 6, 8, w - 12, h - 26, '#6f7a5a', '#4b5540');
  rrect(ctx, 6, 8, w - 12, h - 26, 8);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.45)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = team.main;
  ctx.fillRect(10, 12, w - 20, 3);
  ctx.fillStyle = '#1e201f';
  rrect(ctx, w / 2 - 9, h - 26, 18, 8, 2);
  ctx.fill();
  // Shells on the apron, brass with dark tips.
  for (let i = 0; i < 6; i++) {
    const x = 10 + i * 7;
    ctx.fillStyle = '#c9a24a';
    ctx.fillRect(x, h - 14, 4, 8);
    ctx.fillStyle = '#4a4d4b';
    ctx.fillRect(x, h - 16, 4, 3);
  }
  hazardStripe(ctx, w - 30, h - 9, 22, 3);
  lamp(ctx, w - 10, h - 20, work, '#ff6a4a', p.t, 5, true);
}

/** The Training Centre: a classroom block with a team roof, a drill yard and a lit sign. */
function drawTrainingCentre(ctx: Ctx, w: number, h: number, team: Team, p: BuildingPose) {
  slab(ctx, w, h);
  const on = !p.lowPower;
  block(ctx, 6, 8, w - 12, h - 28, shade(ctx, 6, 8, w - 12, h - 28, '#d6d0c0', '#a39b86'), '#77705f', 4);
  ctx.fillStyle = team.main;
  ctx.fillRect(6, 8, w - 12, 5);
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = on ? 'rgba(255,220,140,0.85)' : 'rgba(60,64,62,0.7)';
    ctx.fillRect(10 + i * ((w - 24) / 4), 18, (w - 24) / 4 - 4, 6);
  }
  // The drill yard: a marked square with a cog painted on it.
  ctx.strokeStyle = 'rgba(235,235,220,0.6)';
  ctx.lineWidth = 0.8;
  ctx.strokeRect(10.5, h - 17.5, w - 21, 11);
  ctx.strokeStyle = 'rgba(235,235,220,0.75)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(w / 2, h - 12, 3.4, 0, Math.PI * 2);
  ctx.stroke();
  lamp(ctx, w - 9, h - 8, on && !!p.working, '#9ad7ff', p.t, 2);
}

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

/** The Scout Drone: a small X-frame quadcopter, its four rotors blurred, a camera pod at the nose. */
function drawScoutDrone(ctx: Ctx, team: Team, p: UnitPose) {
  const hp = clamp01(p.hp, 1);
  ctx.save();
  ctx.rotate(p.hull);
  ctx.strokeStyle = team.dark;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(-5, -5);
  ctx.lineTo(5, 5);
  ctx.moveTo(-5, 5);
  ctx.lineTo(5, -5);
  ctx.stroke();
  for (const [rx, ry] of [
    [-5, -5],
    [5, 5],
    [-5, 5],
    [5, -5],
  ] as const) {
    ctx.fillStyle = 'rgba(210,214,206,0.22)';
    circle(ctx, rx, ry, 3.4);
    ctx.fill();
    ctx.strokeStyle = 'rgba(40,44,46,0.6)';
    ctx.lineWidth = 0.6;
    const a = p.t * 40 + rx;
    ctx.beginPath();
    ctx.moveTo(rx - Math.cos(a) * 3, ry - Math.sin(a) * 3);
    ctx.lineTo(rx + Math.cos(a) * 3, ry + Math.sin(a) * 3);
    ctx.stroke();
  }
  ctx.fillStyle = litGrad(ctx, p.hull, 4, team.light, team.main);
  rrect(ctx, -3, -2.2, 6, 4.4, 1.4);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.5)';
  ctx.lineWidth = 0.6;
  ctx.stroke();
  ctx.fillStyle = '#1b2a33';
  circle(ctx, 3.2, 0, 1.3);
  ctx.fill();
  const fuel = Math.max(0, Math.min(1, p.cargo));
  ctx.fillStyle = fuel > 0.25 ? '#9fe08a' : '#ff8a5a';
  ctx.fillRect(-2.4, -0.4, 3.6 * fuel, 0.8);
  hullDamage(ctx, hp, p.t, 8, 6, 'both');
  ctx.restore();
}

/** The Strike Drone: a small swept munition with a pusher propeller and a red-tipped warhead. */
function drawStrikeDrone(ctx: Ctx, team: Team, p: UnitPose) {
  const hp = clamp01(p.hp, 1);
  ctx.save();
  ctx.rotate(p.hull);
  ctx.fillStyle = litGrad(ctx, p.hull, 8, team.main, team.dark);
  ctx.beginPath();
  ctx.moveTo(2, 0);
  ctx.lineTo(-5, -8);
  ctx.lineTo(-7, -8);
  ctx.lineTo(-5, 0);
  ctx.lineTo(-7, 8);
  ctx.lineTo(-5, 8);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.5)';
  ctx.lineWidth = 0.7;
  ctx.stroke();
  ctx.fillStyle = litGrad(ctx, p.hull, 6, team.light, team.main);
  rrect(ctx, -8, -1.6, 15, 3.2, 1.5);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#d8403a';
  ctx.beginPath();
  ctx.moveTo(10, 0);
  ctx.lineTo(7, -1.6);
  ctx.lineTo(7, 1.6);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(210,214,206,0.2)';
  ctx.beginPath();
  ctx.ellipse(-9, 0, 1, 3.6, 0, 0, TAU);
  ctx.fill();
  hullDamage(ctx, hp, p.t, 12, 5, 'both');
  ctx.restore();
}

/** The Pathfinder: a long, slim jet with a sensor spine and long swept wings. */
function drawPathfinder(ctx: Ctx, team: Team, p: UnitPose) {
  const hp = clamp01(p.hp, 1);
  ctx.save();
  ctx.rotate(p.hull);
  if (p.moving) {
    ctx.fillStyle = 'rgba(255,190,110,0.6)';
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(-12, side * 3 - 0.9);
      ctx.lineTo(-17 - Math.sin(p.t * 40) * 1.2, side * 3);
      ctx.lineTo(-12, side * 3 + 0.9);
      ctx.closePath();
      ctx.fill();
    }
  }
  ctx.fillStyle = litGrad(ctx, p.hull, 16, team.light, team.main);
  ctx.beginPath();
  ctx.moveTo(4, -1.5);
  ctx.lineTo(-4, -18);
  ctx.lineTo(-7, -18);
  ctx.lineTo(-4, -1.5);
  ctx.lineTo(-4, 1.5);
  ctx.lineTo(-7, 18);
  ctx.lineTo(-4, 18);
  ctx.lineTo(4, 1.5);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.5)';
  ctx.lineWidth = 0.8;
  ctx.stroke();
  ctx.fillStyle = litGrad(ctx, p.hull, 10, team.light, team.main);
  ctx.beginPath();
  ctx.moveTo(15, 0);
  ctx.quadraticCurveTo(10, -2.2, 4, -2.2);
  ctx.lineTo(-13, -1.6);
  ctx.lineTo(-13, 1.6);
  ctx.lineTo(4, 2.2);
  ctx.quadraticCurveTo(10, 2.2, 15, 0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#d9dcd2';
  rrect(ctx, -8, -1, 10, 2, 1);
  ctx.fill();
  ctx.fillStyle = 'rgba(25,45,60,0.9)';
  ctx.beginPath();
  ctx.ellipse(8, 0, 2.6, 1.3, 0, 0, TAU);
  ctx.fill();
  const fuel = Math.max(0, Math.min(1, p.cargo));
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.fillRect(-4, -12, 1.2, 8);
  ctx.fillStyle = fuel > 0.25 ? '#9fe08a' : '#ff8a5a';
  ctx.fillRect(-4, -12 + 8 * (1 - fuel), 1.2, 8 * fuel);
  emblem(ctx, team, -6, 0, 1.2);
  hullDamage(ctx, hp, p.t, 18, 8, 'both');
  ctx.restore();
}

/**
 * The Stratos: an ultra-high-altitude glider-winged spy plane. It is drawn small, faint and with
 * long contrails, so it reads as far above everything else; nothing on the field can reach it.
 */
function drawStratos(ctx: Ctx, team: Team, p: UnitPose) {
  ctx.save();
  ctx.rotate(p.hull);
  // Contrails, long and pale.
  const g = ctx.createLinearGradient(-6, 0, -46, 0);
  g.addColorStop(0, 'rgba(240,244,248,0.55)');
  g.addColorStop(1, 'rgba(240,244,248,0)');
  ctx.fillStyle = g;
  for (const side of [-1, 1]) ctx.fillRect(-46, side * 6 - 0.9, 40, 1.8);
  alpha(ctx, baseAlpha * 0.85);
  ctx.fillStyle = litGrad(ctx, p.hull, 20, '#4b5258', '#22272b');
  ctx.beginPath();
  ctx.moveTo(1, -1.2);
  ctx.lineTo(-1, -22);
  ctx.lineTo(-3.4, -22);
  ctx.lineTo(-3, -1.2);
  ctx.lineTo(-3, 1.2);
  ctx.lineTo(-3.4, 22);
  ctx.lineTo(-1, 22);
  ctx.lineTo(1, 1.2);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = team.main;
  ctx.fillRect(-3.2, -22, 2.6, 2);
  ctx.fillRect(-3.2, 20, 2.6, 2);
  ctx.fillStyle = litGrad(ctx, p.hull, 10, '#5d656c', '#2a3035');
  ctx.beginPath();
  ctx.moveTo(12, 0);
  ctx.quadraticCurveTo(8, -1.8, 2, -1.8);
  ctx.lineTo(-14, -1.2);
  ctx.lineTo(-14, 1.2);
  ctx.lineTo(2, 1.8);
  ctx.quadraticCurveTo(8, 1.8, 12, 0);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#22272b';
  ctx.fillRect(-15, -4, 2, 8);
  ctx.fillStyle = 'rgba(170,225,255,0.5)';
  ctx.fillRect(6, -0.6, 2, 1.2);
  ctx.restore();
  alpha(ctx, 1);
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

/** Battlefield Command: a low command block under a forest of masts, a plotting table lit on its roof. */
function drawBattleCommand(ctx: Ctx, w: number, h: number, team: Team, p: BuildingPose) {
  slab(ctx, w, h);
  const on = !p.lowPower;
  block(ctx, 10, 18, w - 20, h - 36, shade(ctx, 10, 18, w - 20, h - 36, team.light, team.dark), '#3b4144', 6);
  // The plotting table: a glowing map with a front line on it.
  const tx = w / 2 - 16;
  const ty = h / 2 - 9;
  ctx.fillStyle = '#132029';
  rrect(ctx, tx, ty, 32, 18, 2);
  ctx.fill();
  if (on) {
    ctx.strokeStyle = `rgba(127,216,255,${0.55 + 0.25 * Math.sin(p.t * 2)})`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(tx + 3, ty + 12);
    ctx.bezierCurveTo(tx + 10, ty + 4, tx + 18, ty + 15, tx + 29, ty + 6);
    ctx.stroke();
    ctx.fillStyle = '#ff6a5a';
    for (const [mx, my] of [
      [8, 5],
      [20, 13],
      [26, 4],
    ])
      ctx.fillRect(tx + mx, ty + my, 2, 2);
  }
  emblem(ctx, team, 20, h - 26, 3);
  // Masts and a turning dish.
  ctx.strokeStyle = '#2c3032';
  ctx.lineWidth = 1.4;
  for (const mx of [14, w - 14]) {
    ctx.beginPath();
    ctx.moveTo(mx, h - 14);
    ctx.lineTo(mx, 6);
    ctx.stroke();
    lamp(ctx, mx, 6, on, '#ff4a3a', p.t, 2, true);
  }
  const dx = w - 30;
  const dy = 14;
  ctx.fillStyle = '#d9dcd2';
  ctx.save();
  ctx.translate(dx, dy);
  ctx.rotate(on ? p.t * 0.8 : 0);
  ctx.beginPath();
  ctx.ellipse(0, 0, 8, 3, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.5)';
  ctx.lineWidth = 0.8;
  ctx.stroke();
  ctx.restore();
  lamp(ctx, 24, h - 12, on, '#7fd8ff', p.t, 3);
}

/** The Reactor Complex: a containment dome beside two cooling towers venting steam, its core glowing. */
function drawReactor(ctx: Ctx, w: number, h: number, team: Team, p: BuildingPose) {
  slab(ctx, w, h);
  const on = !p.lowPower;
  // Cooling towers.
  for (const [cx, cy] of [
    [w * 0.27, h * 0.3],
    [w * 0.27, h * 0.72],
  ]) {
    ctx.fillStyle = shade(ctx, cx - 11, cy - 11, 22, 22, ART.concreteLight, ART.concreteDark);
    circle(ctx, cx, cy, 11);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.45)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = '#2a2f30';
    circle(ctx, cx, cy, 7);
    ctx.fill();
    for (let i = 0; i < 3; i++) {
      const k = frac(p.t * 0.35 + i / 3);
      ctx.fillStyle = `rgba(235,238,240,${0.4 * (1 - k)})`;
      circle(ctx, cx + k * 4, cy - k * 10, 4 + k * 6);
      ctx.fill();
    }
  }
  // The containment dome, its core showing green through a ring of ports.
  const dx = w * 0.66;
  const dy = h * 0.5;
  ctx.fillStyle = shade(ctx, dx - 22, dy - 22, 44, 44, team.light, team.dark);
  circle(ctx, dx, dy, 20);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.5)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.strokeStyle = ART.hazard;
  ctx.lineWidth = 2;
  circle(ctx, dx, dy, 16);
  ctx.stroke();
  ctx.fillStyle = on ? `rgba(125,255,154,${0.6 + 0.3 * Math.sin(p.t * 3)})` : '#3a4246';
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    circle(ctx, dx + Math.cos(a) * 11, dy + Math.sin(a) * 11, 1.6);
    ctx.fill();
  }
  if (on) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    alpha(ctx, 0.3 + 0.12 * Math.sin(p.t * 3));
    ctx.fillStyle = '#7dff9a';
    circle(ctx, dx, dy, 8);
    ctx.fill();
    ctx.restore();
    alpha(ctx, 1);
  }
  emblem(ctx, team, dx, dy, 2.6);
  lamp(ctx, w - 10, 10, on, '#7dff9a', p.t, 3);
  lamp(ctx, w - 10, h - 10, on, '#ffb43a', p.t, 2, true);
}

/** The Vanguard: a rifleman's frame in heavier kit, with a gold beret and a gold shoulder flash. */
function drawVanguard(ctx: Ctx, owner: Owner, team: Team, p: UnitPose) {
  ctx.save();
  ctx.scale(1.18, 1.18);
  drawTrooperCached(ctx, 'rifleman', owner, team, p);
  ctx.rotate(p.turret);
  // Body armour plates.
  ctx.fillStyle = 'rgba(40,44,40,0.55)';
  rrect(ctx, -3.2, -3.4, 4.4, 6.8, 1.4);
  ctx.fill();
  ctx.fillStyle = '#d9a93a';
  circle(ctx, -0.6, 0, 1.9);
  ctx.fill();
  ctx.fillStyle = '#f4d27a';
  ctx.fillRect(-2.4, 2.6, 2, 1);
  ctx.restore();
}

/** The Sea Commando: black-clad, with a diving mask and a charge pack on the back. */
function drawSeaCommando(ctx: Ctx, owner: Owner, team: Team, p: UnitPose) {
  drawTrooperCached(ctx, 'rifleman', owner, team, p);
  ctx.save();
  ctx.rotate(p.turret);
  ctx.fillStyle = 'rgba(16,20,24,0.78)';
  circle(ctx, -0.6, 0, 3.6);
  ctx.fill();
  ctx.fillStyle = team.main;
  ctx.fillRect(-3.6, -0.5, 1.2, 1);
  // Mask glass and the charge pack.
  ctx.fillStyle = 'rgba(120,200,230,0.85)';
  ctx.fillRect(0.8, -1.1, 1.3, 2.2);
  ctx.fillStyle = '#3d3a2c';
  rrect(ctx, -4.6, -1.8, 2.2, 3.6, 0.6);
  ctx.fill();
  ctx.restore();
}

/** The Shadow Bomber: a dark flying wing with a saw-tooth trailing edge and shrouded engines. */
function drawShadowBomber(ctx: Ctx, team: Team, p: UnitPose) {
  const hp = clamp01(p.hp, 1);
  ctx.save();
  ctx.rotate(p.hull);
  ctx.fillStyle = litGrad(ctx, p.hull, 20, '#3e454b', '#15191c');
  ctx.beginPath();
  ctx.moveTo(13, 0);
  ctx.lineTo(-4, -22);
  ctx.lineTo(-8, -19);
  ctx.lineTo(-5, -13);
  ctx.lineTo(-9, -8);
  ctx.lineTo(-6, -3);
  ctx.lineTo(-9, 0);
  ctx.lineTo(-6, 3);
  ctx.lineTo(-9, 8);
  ctx.lineTo(-5, 13);
  ctx.lineTo(-8, 19);
  ctx.lineTo(-4, 22);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.6)';
  ctx.lineWidth = 0.8;
  ctx.stroke();
  // Cockpit, engine intakes and a thin side's stripe.
  ctx.fillStyle = 'rgba(60,90,110,0.85)';
  ctx.beginPath();
  ctx.ellipse(6, 0, 2.6, 1.4, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#0d1012';
  for (const side of [-1, 1]) ctx.fillRect(-1, side * 4.5 - 1, 4, 2);
  ctx.strokeStyle = team.main;
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.moveTo(10, 0);
  ctx.lineTo(-3, -18);
  ctx.moveTo(10, 0);
  ctx.lineTo(-3, 18);
  ctx.stroke();
  hullDamage(ctx, hp, p.t, 20, 12, 'both');
  ctx.restore();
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
