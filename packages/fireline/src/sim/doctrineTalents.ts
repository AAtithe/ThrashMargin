/**
 * Doctrine talents and the computer's General's voice (fireline-heroes-design.md §5, D2 and D3),
 * behind `setup.generalCommand`.
 *
 * D2. A side fighting under a doctrine General reaches two milestones: the first at its first enemy
 * structure destroyed or TALENT_FIRST_TICKS (ten minutes), the second, once the first is taken, at
 * TALENT_SECOND_KILLS kills or TALENT_SECOND_TICKS (25 minutes). Each opens an offer of two talents
 * (TALENTS: the first pair shapes the signature power, the second the doctrine itself); an offer left
 * unchosen for TALENT_CHOOSE_TICKS takes its first talent. A person picks on screen
 * ({type:'doctrineTalent'}); the computer picks at once, by its character (`lean`).
 *
 * The talents' readers: `talentSpec` (the doctrine's prices and rates, read by generals.ts's
 * doctrineOf, so perks, prices and rearming all follow) and the signature-power numbers below, read
 * by doctrine.ts. Each returns exactly the old number for a side without the talent.
 *
 * D3. The computer's General speaks three fixed lines, to the sides it fights: at the start
 * (createInitialState, through grantDoctrinePowers), when its first wave forms, and when its field
 * General falls. No draws: the line is the General's.
 *
 * Pure: no Math.random, no clock. Nothing here runs or is written without the command, and
 * migrateState drops every field when it is off.
 */
import { characterOf, type CharacterId } from './characters';
import {
  FEINT_PHANTOMS,
  GENERAL_IDS,
  GENERALS,
  HALE_MASONS_COST,
  HALE_STAFF_COOLDOWN,
  HALE_UNBROKEN_TICKS,
  ILSE_AIRWING_COST,
  ILSE_DEEP_JAM_TICKS,
  ILSE_TURNAROUND_REARM,
  ILSE_WIDE_JAM_RADIUS,
  IRON_COLUMN_REPAIR,
  IRON_COLUMN_TICKS,
  JAMMING_TICKS,
  KADE_DECEPTION_PHANTOMS,
  KADE_LIGHTNING_BUILD,
  KADE_SHADOWS_ALERT_RANGE,
  KADE_SHADOWS_TICKS,
  KADE_TEMPO_COOLDOWN,
  LAST_STAND_TICKS,
  MORTAR_MEND,
  MORTAR_MEND_TICKS,
  PHANTOM_ALERT_RANGE,
  PHANTOM_TICKS,
  POWERS,
  TALENT_CHOOSE_TICKS,
  TALENT_FIRST_TICKS,
  TALENT_SECOND_KILLS,
  TALENT_SECOND_TICKS,
  VOSS_FOUNDRIES_COST,
  VOSS_LONG_COLUMN_TICKS,
  VOSS_SUPPLY_HARVEST,
  VOSS_WORKSHOP_REPAIR_MUL,
  AIRLIFT_ENEMY_GAP,
  AIRLIFT_UNITS,
  MARLOW_DEPOTS_COST,
  MARLOW_HEAVY_LIFT,
  MARLOW_HOT_GAP,
  MARLOW_QUARTERMASTER_HARVEST,
  REYES_AMBUSH_TICKS,
  REYES_KILLZONE_RADIUS,
  REYES_LONG_WAIT_TICKS,
  REYES_MILITIA_COST,
  REYES_NETWORKS_COOLDOWN,
  type GeneralId,
  type GeneralSpec,
  type Owner,
} from './rules';
import { isEnemy, playedByPerson, sidesOf } from './sides';
import { tell } from './state';
import type { GameState } from './types';

export type DoctrineTalentId =
  | 'mortar'
  | 'unbroken'
  | 'masons'
  | 'staff'
  | 'workshops'
  | 'longcolumn'
  | 'foundries'
  | 'supply'
  | 'deception'
  | 'shadows'
  | 'lightning'
  | 'tempo'
  | 'deepjam'
  | 'widejam'
  | 'airwing'
  | 'turnaround'
  // heroes:D6.
  | 'heavylift'
  | 'hotlanding'
  | 'depots'
  | 'quartermaster'
  | 'killzone'
  | 'longwait'
  | 'militia'
  | 'networks';

export interface DoctrineTalent {
  name: string;
  /** One sentence, its numbers drawn from the constants. */
  blurb: string;
  /** The computer characters that take this one (else the pair's first). */
  lean: CharacterId[];
}

const secs = (ticks: number): number => Math.round(ticks / 10);
const pct = (mul: number): number => Math.round(Math.abs(1 - mul) * 100);

export const TALENTS: Record<DoctrineTalentId, DoctrineTalent> = {
  mortar: {
    name: 'Mortar and stone',
    blurb: `While Last Stand holds, your structures mend ${Math.round(MORTAR_MEND * 100)}% of their health every ${MORTAR_MEND_TICKS === 10 ? 'second' : `${secs(MORTAR_MEND_TICKS)} seconds`}.`,
    lean: ['bulwark', 'builder'],
  },
  unbroken: {
    name: 'Unbroken',
    blurb: `Last Stand holds for ${secs(HALE_UNBROKEN_TICKS)} seconds instead of ${secs(LAST_STAND_TICKS)}.`,
    lean: ['steady', 'striker', 'hunter'],
  },
  masons: {
    name: 'Masons',
    blurb: `Defences cost ${pct(HALE_MASONS_COST)}% less, instead of ${pct(GENERALS.hale.costs.turret ?? 1)}%.`,
    lean: ['bulwark', 'builder', 'steady'],
  },
  staff: {
    name: 'Staff college',
    blurb: `Support powers recharge ${pct(HALE_STAFF_COOLDOWN)}% sooner, instead of ${pct(GENERALS.hale.powerCooldownMul)}%.`,
    lean: ['striker', 'hunter'],
  },
  workshops: {
    name: 'Field workshops',
    blurb: `Iron Column mends your vehicles ${VOSS_WORKSHOP_REPAIR_MUL} times as fast.`,
    lean: ['steady', 'bulwark', 'builder'],
  },
  longcolumn: {
    name: 'Long column',
    blurb: `Iron Column lasts ${secs(VOSS_LONG_COLUMN_TICKS)} seconds instead of ${secs(IRON_COLUMN_TICKS)}.`,
    lean: ['striker', 'hunter'],
  },
  foundries: {
    name: 'Heavy foundries',
    blurb: `The doctrine's armour costs ${pct(VOSS_FOUNDRIES_COST)}% less, instead of ${pct(GENERALS.voss.costs.tank ?? 1)}%.`,
    lean: ['steady', 'bulwark', 'striker'],
  },
  supply: {
    name: 'Supply lines',
    blurb: `Harvesting at full speed: the doctrine's ${pct(GENERALS.voss.harvestMul)}% slower harvest is lifted.`,
    lean: ['builder', 'hunter'],
  },
  deception: {
    name: 'Grand deception',
    blurb: `The Feint sends ${KADE_DECEPTION_PHANTOMS} phantom tanks instead of ${FEINT_PHANTOMS}.`,
    lean: ['striker', 'steady'],
  },
  shadows: {
    name: 'Long shadows',
    blurb: `Phantoms last ${secs(KADE_SHADOWS_TICKS)} seconds instead of ${secs(PHANTOM_TICKS)} and set off the alert from ${KADE_SHADOWS_ALERT_RANGE} tiles instead of ${PHANTOM_ALERT_RANGE}.`,
    lean: ['hunter', 'bulwark', 'builder'],
  },
  lightning: {
    name: 'Lightning',
    blurb: `Every queue works ${pct(KADE_LIGHTNING_BUILD)}% faster, instead of ${pct(GENERALS.kade.buildSpeedMul)}%.`,
    lean: ['striker', 'hunter', 'builder'],
  },
  tempo: {
    name: 'Tempo',
    blurb: `Support powers recharge ${pct(KADE_TEMPO_COOLDOWN)}% sooner, instead of ${pct(GENERALS.kade.powerCooldownMul)}%.`,
    lean: ['steady', 'bulwark'],
  },
  deepjam: {
    name: 'Deep jamming',
    blurb: `Radar Jamming keeps the radar dark for ${secs(ILSE_DEEP_JAM_TICKS)} seconds instead of ${secs(JAMMING_TICKS)}.`,
    lean: ['hunter', 'steady'],
  },
  widejam: {
    name: 'Wide jamming',
    blurb: `Radar Jamming slows the anti-air within ${ILSE_WIDE_JAM_RADIUS} tiles of the point instead of ${POWERS.jamming.radius}.`,
    lean: ['striker', 'bulwark', 'builder'],
  },
  airwing: {
    name: 'Air wing',
    blurb: `Aircraft cost ${pct(ILSE_AIRWING_COST)}% less, instead of ${pct(GENERALS.ilse.airCostMul)}%.`,
    lean: ['hunter', 'builder', 'steady'],
  },
  // heroes:D6. Marlow and Reyes.
  heavylift: {
    name: 'Heavy lift',
    blurb: `The Airlift carries ${MARLOW_HEAVY_LIFT} troops instead of ${AIRLIFT_UNITS}.`,
    lean: ['striker', 'steady'],
  },
  hotlanding: {
    name: 'Hot landing',
    blurb: `The Airlift lands within ${MARLOW_HOT_GAP} tiles of enemy structures instead of ${AIRLIFT_ENEMY_GAP}.`,
    lean: ['hunter', 'bulwark', 'builder'],
  },
  depots: {
    name: 'Depots',
    blurb: `Haulers and Supply Trucks cost ${pct(MARLOW_DEPOTS_COST)}% less, instead of ${pct(GENERALS.marlow.costs.hauler ?? 1)}%.`,
    lean: ['builder', 'bulwark', 'steady'],
  },
  quartermaster: {
    name: 'Quartermaster',
    blurb: `Harvesting ${pct(MARLOW_QUARTERMASTER_HARVEST)}% faster, instead of ${pct(GENERALS.marlow.harvestMul)}%.`,
    lean: ['striker', 'hunter'],
  },
  killzone: {
    name: 'Killing ground',
    blurb: `The Ambush covers ${REYES_KILLZONE_RADIUS} tiles round the point instead of ${POWERS.ambush.radius}.`,
    lean: ['bulwark', 'builder', 'steady'],
  },
  longwait: {
    name: 'Long wait',
    blurb: `The Ambush lasts ${secs(REYES_LONG_WAIT_TICKS)} seconds instead of ${secs(REYES_AMBUSH_TICKS)}.`,
    lean: ['striker', 'hunter'],
  },
  militia: {
    name: 'Militia',
    blurb: `Fighting infantry cost ${pct(REYES_MILITIA_COST)}% less, instead of ${pct(GENERALS.reyes.costs.rifleman ?? 1)}%.`,
    lean: ['striker', 'bulwark', 'builder'],
  },
  networks: {
    name: 'Networks',
    blurb: `Support powers recharge ${pct(REYES_NETWORKS_COOLDOWN)}% sooner, instead of ${pct(GENERALS.reyes.powerCooldownMul)}%.`,
    lean: ['hunter', 'steady'],
  },
  turnaround: {
    name: 'Quick turnaround',
    blurb: `Aircraft rearm ${pct(ILSE_TURNAROUND_REARM)}% faster, instead of ${pct(GENERALS.ilse.rearmMul)}%.`,
    lean: ['striker', 'bulwark'],
  },
};

/** Each General's two offers: the first pair shapes the signature power, the second the doctrine. The pair's first is the one taken unchosen. */
export const GENERAL_TALENTS: Record<GeneralId, [[DoctrineTalentId, DoctrineTalentId], [DoctrineTalentId, DoctrineTalentId]]> = {
  hale: [
    ['mortar', 'unbroken'],
    ['masons', 'staff'],
  ],
  voss: [
    ['workshops', 'longcolumn'],
    ['foundries', 'supply'],
  ],
  kade: [
    ['deception', 'shadows'],
    ['lightning', 'tempo'],
  ],
  ilse: [
    ['deepjam', 'widejam'],
    ['airwing', 'turnaround'],
  ],
  // heroes:D6.
  marlow: [
    ['heavylift', 'hotlanding'],
    ['depots', 'quartermaster'],
  ],
  reyes: [
    ['killzone', 'longwait'],
    ['militia', 'networks'],
  ],
};

const TALENT_IDS = Object.keys(TALENTS) as DoctrineTalentId[];
const isGeneralId = (g: unknown): g is GeneralId => typeof g === 'string' && (GENERAL_IDS as string[]).includes(g);
const commandOn = (s: GameState): boolean => !s.mission && !s.planet && s.setup?.generalCommand === true;

/** This side's General, when the command is in this battle; else null. */
function generalWithCommand(s: GameState, owner: Owner): GeneralId | null {
  const g = s.players[owner]?.general;
  return commandOn(s) && isGeneralId(g) ? g : null;
}

/** True when this side holds the talent (never without the command: migrateState drops them). */
export const hasTalent = (s: GameState, owner: Owner, t: DoctrineTalentId): boolean => s.players[owner]?.doctrineTalents?.includes(t) === true;

/** The two talents on offer to this side now, or null with no offer open. */
export function talentOffer(s: GameState, owner: Owner): [DoctrineTalentId, DoctrineTalentId] | null {
  const g = generalWithCommand(s, owner);
  const p = s.players[owner];
  if (!g || p.doctrineOffer === undefined) return null;
  const n = p.doctrineTalents?.length ?? 0;
  return n < 2 ? GENERAL_TALENTS[g][n] : null;
}

/** Ticks before an open offer takes its first talent; 0 with none open. */
export function talentOfferLeft(s: GameState, owner: Owner): number {
  const at = s.players[owner]?.doctrineOffer;
  return at === undefined ? 0 : Math.max(0, at + TALENT_CHOOSE_TICKS - s.tick);
}

// ---- The readers: each the old number exactly, without the talent -------------------------------

/** The doctrine's spec with this side's talents (generals.ts doctrineOf). Without talents: `spec` itself. */
export function talentSpec(s: GameState, owner: Owner, spec: GeneralSpec): GeneralSpec {
  const list = s.players[owner]?.doctrineTalents;
  if (!list?.length) return spec;
  let out = spec;
  const scaleCosts = (mul: number) => {
    const costs: GeneralSpec['costs'] = {};
    for (const k of Object.keys(out.costs) as (keyof GeneralSpec['costs'])[]) costs[k] = mul;
    out = { ...out, costs };
  };
  for (const t of list) {
    if (t === 'masons') scaleCosts(HALE_MASONS_COST);
    else if (t === 'staff') out = { ...out, powerCooldownMul: HALE_STAFF_COOLDOWN };
    else if (t === 'foundries') scaleCosts(VOSS_FOUNDRIES_COST);
    else if (t === 'supply') out = { ...out, harvestMul: VOSS_SUPPLY_HARVEST };
    else if (t === 'lightning') out = { ...out, buildSpeedMul: KADE_LIGHTNING_BUILD };
    else if (t === 'tempo') out = { ...out, powerCooldownMul: KADE_TEMPO_COOLDOWN };
    else if (t === 'airwing') out = { ...out, airCostMul: ILSE_AIRWING_COST };
    else if (t === 'turnaround') out = { ...out, rearmMul: ILSE_TURNAROUND_REARM };
    // heroes:D6.
    else if (t === 'depots') scaleCosts(MARLOW_DEPOTS_COST);
    else if (t === 'quartermaster') out = { ...out, harvestMul: MARLOW_QUARTERMASTER_HARVEST };
    else if (t === 'militia') scaleCosts(REYES_MILITIA_COST);
    else if (t === 'networks') out = { ...out, powerCooldownMul: REYES_NETWORKS_COOLDOWN };
  }
  return out;
}

export const lastStandTicks = (s: GameState, o: Owner): number => (hasTalent(s, o, 'unbroken') ? HALE_UNBROKEN_TICKS : LAST_STAND_TICKS);
export const ironColumnTicks = (s: GameState, o: Owner): number => (hasTalent(s, o, 'longcolumn') ? VOSS_LONG_COLUMN_TICKS : IRON_COLUMN_TICKS);
export const ironColumnRepair = (s: GameState, o: Owner): number => (hasTalent(s, o, 'workshops') ? IRON_COLUMN_REPAIR * VOSS_WORKSHOP_REPAIR_MUL : IRON_COLUMN_REPAIR);
export const feintPhantoms = (s: GameState, o: Owner): number => (hasTalent(s, o, 'deception') ? KADE_DECEPTION_PHANTOMS : FEINT_PHANTOMS);
export const phantomTicks = (s: GameState, o: Owner): number => (hasTalent(s, o, 'shadows') ? KADE_SHADOWS_TICKS : PHANTOM_TICKS);
export const phantomAlertRange = (s: GameState, o: Owner): number => (hasTalent(s, o, 'shadows') ? KADE_SHADOWS_ALERT_RANGE : PHANTOM_ALERT_RANGE);
export const jammingTicks = (s: GameState, o: Owner): number => (hasTalent(s, o, 'deepjam') ? ILSE_DEEP_JAM_TICKS : JAMMING_TICKS);
export const jammingRadius = (s: GameState, o: Owner): number => (hasTalent(s, o, 'widejam') ? ILSE_WIDE_JAM_RADIUS : POWERS.jamming.radius);
// heroes:D6. Marlow's Airlift and Reyes's Ambush.
export const airliftUnits = (s: GameState, o: Owner): number => (hasTalent(s, o, 'heavylift') ? MARLOW_HEAVY_LIFT : AIRLIFT_UNITS);
export const airliftGap = (s: GameState, o: Owner): number => (hasTalent(s, o, 'hotlanding') ? MARLOW_HOT_GAP : AIRLIFT_ENEMY_GAP);
export const ambushRadius = (s: GameState, o: Owner): number => (hasTalent(s, o, 'killzone') ? REYES_KILLZONE_RADIUS : POWERS.ambush.radius);
export const ambushTicks = (s: GameState, o: Owner): number => (hasTalent(s, o, 'longwait') ? REYES_LONG_WAIT_TICKS : REYES_AMBUSH_TICKS);
/** Mortar and stone: this side's structures mend while its Last Stand holds. */
export const mortarMends = (s: GameState, o: Owner): boolean => hasTalent(s, o, 'mortar');

// ---- Milestones, the pick, and the computer's choice ----------------------------------------------

/** A side the computer plays: any side no person plays, and side 0 under the harness's autopilot. */
export const computerSeat = (s: GameState, o: Owner): boolean => (o === 0 ? !!s.autopilot : !playedByPerson(s, o));

function open(s: GameState, owner: Owner): void {
  const p = s.players[owner];
  if (p.doctrineOffer !== undefined || (p.doctrineTalents?.length ?? 0) >= 2) return;
  p.doctrineOffer = s.tick;
  const offer = talentOffer(s, owner)!;
  tell(s, owner, `${GENERALS[p.general!].name} may take a talent: ${TALENTS[offer[0]].name} or ${TALENTS[offer[1]].name}. ${TALENTS[offer[0]].name} is taken in ${secs(TALENT_CHOOSE_TICKS)} seconds unless you choose.`, 'good');
}

/** Why this side may not take this talent now, or null when it may. */
export function talentProblem(s: GameState, owner: Owner, t: unknown): string | null {
  if (typeof t !== 'string' || !(TALENT_IDS as string[]).includes(t)) return 'No such talent';
  const offer = talentOffer(s, owner);
  if (!offer) return 'No talent on offer';
  if (!offer.includes(t as DoctrineTalentId)) return `${TALENTS[t as DoctrineTalentId].name} is not on offer`;
  return null;
}

/** Takes a talent on offer (on a cloned state; talentProblem has passed). `refresh` re-sets the side's perks (generals.ts). */
export function takeTalent(s: GameState, owner: Owner, t: DoctrineTalentId, refresh: (s: GameState, o: Owner) => void, auto = false): void {
  const p = s.players[owner];
  p.doctrineTalents = [...(p.doctrineTalents ?? []), t];
  delete p.doctrineOffer;
  refresh(s, owner);
  tell(s, owner, `${GENERALS[p.general!].name}: ${TALENTS[t].name}${auto ? ' (taken unchosen)' : ''}. ${TALENTS[t].blurb}`, 'good');
}

/** The talent the computer takes from an offer: the one whose lean holds its character, else the first. */
export function computerTalent(s: GameState, owner: Owner, offer: [DoctrineTalentId, DoctrineTalentId]): DoctrineTalentId {
  const c = characterOf(s, owner);
  return (c && offer.find(t => TALENTS[t].lean.includes(c))) || offer[0];
}

/**
 * credit's part (tick.ts), on any structure kill: the side's first enemy structure opens its first
 * milestone. Called only with the command on.
 */
export function talentStructureKill(s: GameState, by: Owner): void {
  if (!generalWithCommand(s, by) || (s.players[by].doctrineTalents?.length ?? 0) > 0) return;
  open(s, by);
}

/** Once a tick, from doctrineStep: milestones by time and kills, the computer's picks, the unchosen offer, and the computer's General's lines. */
export function talentStep(s: GameState, refresh: (s: GameState, o: Owner) => void): void {
  for (const o of sidesOf(s)) {
    const g = generalWithCommand(s, o);
    if (!g) continue;
    const p = s.players[o];
    const n = p.doctrineTalents?.length ?? 0;
    if (p.doctrineOffer === undefined) {
      if (n === 0 && s.tick >= TALENT_FIRST_TICKS) open(s, o);
      else if (n === 1 && (s.tick >= TALENT_SECOND_TICKS || p.stats.killed >= TALENT_SECOND_KILLS)) open(s, o);
    }
    const offer = talentOffer(s, o);
    if (offer) {
      if (computerSeat(s, o)) takeTalent(s, o, computerTalent(s, o, offer), refresh);
      else if (talentOfferLeft(s, o) === 0) takeTalent(s, o, offer[0], refresh, true);
    }
    if (computerSeat(s, o)) generalLines(s, o, g);
  }
}

// ---- D3: the computer's General's voice ------------------------------------------------------------

/** Each General's three lines: at the start, at its first wave, and when its field General falls. Fixed, never drawn. */
export const GENERAL_LINES: Record<GeneralId, { start: string; wave: string; fallen: string }> = {
  hale: {
    start: 'General Hale favours walls: expect turrets and walls, then a late, heavy siege.',
    wave: 'General Hale: "Slowly now. Every yard we take, we keep."',
    fallen: 'General Hale is down. "Hold the walls" was the last order.',
  },
  voss: {
    start: 'General Voss favours armour: expect a steady build and columns of tanks.',
    wave: 'General Voss: "Armour forward. Keep the column tight."',
    fallen: 'General Voss is down. The tanks fight on without their master.',
  },
  kade: {
    start: 'General Kade favours speed: expect early raids.',
    wave: 'General Kade: "Hit them before they wake. Go!"',
    fallen: 'General Kade is down. The blitz has lost its head.',
  },
  ilse: {
    start: 'General Ilse favours the hunt: expect raiders on your haulers and aircraft overhead.',
    wave: 'General Ilse: "Find their haulers. Leave them blind."',
    fallen: 'General Ilse is down. The hunters scatter.',
  },
  // heroes:D6.
  marlow: {
    start: 'General Marlow favours supply: expect a broad economy, and troops flown in where you least want them.',
    wave: 'General Marlow: "Load them up. We land where they are thin."',
    fallen: 'General Marlow is down. The convoys lose their way.',
  },
  reyes: {
    start: 'General Reyes favours the ambush: expect cheap infantry, and fire from where you saw nothing.',
    wave: 'General Reyes: "Let them come to us. Not a shot until they are in."',
    fallen: 'General Reyes is down. The partisans melt away.',
  },
};

/** Every side the computer's General is at war with hears it. */
function speak(s: GameState, owner: Owner, text: string): void {
  for (const o of sidesOf(s)) if (o !== owner && isEnemy(s, owner, o)) tell(s, o, text, 'info');
}

/** At createInitialState (grantDoctrinePowers): each computer General's opening line. */
export function generalOpenings(s: GameState): void {
  if (!commandOn(s)) return;
  for (const o of sidesOf(s)) {
    const g = generalWithCommand(s, o);
    if (g && computerSeat(s, o)) speak(s, o, GENERAL_LINES[g].start);
  }
}

function generalLines(s: GameState, o: Owner, g: GeneralId): void {
  const key = `doctrine-wave-${o}`;
  if (s.alarms[key] === undefined && (s.ai[o]?.wave ?? 0) >= 1) {
    s.alarms[key] = s.tick;
    speak(s, o, GENERAL_LINES[g].wave);
  }
  if (s.players[o].generalLostAt === s.tick) speak(s, o, GENERAL_LINES[g].fallen);
}

/** migrateDoctrine's part: without the command every talent field goes; with it, only well-formed talents of the side's own General, and a whole-number offer tick. */
export function migrateTalents(out: GameState): void {
  const on = commandOn(out);
  if (!out.players.some(p => p.doctrineTalents !== undefined || p.doctrineOffer !== undefined)) return;
  out.players = out.players.map(p => {
    if (p.doctrineTalents === undefined && p.doctrineOffer === undefined) return p;
    const c = { ...p };
    const g = on && isGeneralId(p.general) ? p.general : null;
    const list = Array.isArray(p.doctrineTalents) ? p.doctrineTalents : [];
    // Kept only as a prefix that follows the General's own offers, one from each pair in order.
    const kept: DoctrineTalentId[] = [];
    if (g) for (let i = 0; i < Math.min(2, list.length); i++) {
      if (!GENERAL_TALENTS[g][i].includes(list[i])) break;
      kept.push(list[i]);
    }
    if (kept.length) c.doctrineTalents = kept;
    else delete c.doctrineTalents;
    if (!g || !Number.isInteger(p.doctrineOffer) || (p.doctrineOffer as number) < 0 || kept.length >= 2) delete c.doctrineOffer;
    return c;
  });
}
