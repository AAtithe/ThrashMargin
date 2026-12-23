/**
 * The server's check on a save the client sends (api/game/index.ts, PUT).
 *
 * The client is authoritative for play: the engine runs in the browser and the whole state is
 * saved. This does not replay the game, so it cannot prove a save was played fairly; what it
 * does refuse is anything the engine could never have produced: a save for another game id, a
 * malformed or out-of-range field (a fractional turn used to reach Postgres and come back as a
 * 500), an unknown building, technology, leader, wonder or achievement, a wonder standing twice
 * or held by the wrong faction, more buildings than a settlement has slots, and any setting a
 * lobby could not have produced (a +100% attack bonus, say), checked by passing the save's own
 * settings back through `sanitizeConfig` and requiring them unchanged.
 *
 * Only fields that exist are checked, and unknown extra fields are ignored rather than refused,
 * so a save written by an older version of the game is never locked out of saving again. The
 * harness runs this on every state of every whole game it plays: a legitimate save must never
 * fail it. Pure.
 */
import { ACHIEVEMENT_BY_ID } from './achievements';
import { BUILDINGS, LEVELS, MAX_LV, TERRAIN, UNLIMITED_AP } from './content';
import { isLeaderId } from './leaders';
import { sanitizeConfig } from './state';
import { techFor } from './tech';
import type { BuildingType, GameAction, GameConfig } from './types';
import { LOG_LIMIT } from './victory';
import { isWonderId } from './wonders';

const own = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const whole = (v: unknown, lo: number, hi: number) => typeof v === 'number' && Number.isInteger(v) && v >= lo && v <= hi;
const amount = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1e9;

/** Why this save cannot be stored as game `id`, or null when it can. */
export function checkSave(raw: unknown, id: string): string | null {
  if (!isObj(raw)) return 'the save is not an object';
  const s = raw;
  if (s.version !== 2) return 'the save is not a version 2 game';
  if (s.id !== id) return 'the save belongs to a different game';
  if (!whole(s.turn, 1, 100_000)) return 'turn is not a whole number from 1';
  if (!['active', 'victory', 'defeated'].includes(s.status as string)) return 'status is not active, victory or defeated';
  // The seed starts unsigned and becomes a signed 32-bit integer after the first roll (rng.ts).
  if (!whole(s.rngSeed, -0x80000000, 0xffffffff)) return 'the dice seed is out of range';

  // Settings: each one present must be what the lobby would have made of it.
  if (!isObj(s.config)) return 'settings are missing';
  const cfg = s.config as Partial<GameConfig> & Record<string, unknown>;
  const clean = sanitizeConfig(cfg) as unknown as Record<string, unknown>;
  for (const k of Object.keys(cfg)) {
    if (!own(clean, k)) continue; // An unknown key does nothing, so an old save may keep one.
    if (JSON.stringify(cfg[k]) !== JSON.stringify(clean[k])) return `setting ${k} is out of range`;
  }

  // Factions.
  if (!isObj(s.factions)) return 'factions are missing';
  const factionIds = Object.keys(s.factions).map(Number);
  if (!factionIds.length || factionIds.some(f => !whole(f, 1, 4))) return 'faction ids must be 1 to 4';
  const wondersHeld = new Map<string, number>();
  for (const fid of factionIds) {
    const f = s.factions[fid];
    if (!isObj(f)) return `faction ${fid} is malformed`;
    if (f.id !== fid) return `faction ${fid} has the wrong id`;
    if (typeof f.name !== 'string' || f.name.length > 80) return `faction ${fid} has a bad name`;
    if (!isObj(f.resources)) return `faction ${fid} has no treasury`;
    for (const r of ['gold', 'food', 'mat', 'influence', 'population']) {
      if (own(f.resources, r) && !amount(f.resources[r])) return `faction ${fid} ${r} is out of range`;
    }
    if (!Array.isArray(f.research)) return `faction ${fid} research is not a list`;
    const seen = new Set<string>();
    for (const t of f.research) {
      if (typeof t !== 'string' || !techFor({ expandedTech: cfg.expandedTech === true }, t)) return `faction ${fid} has an unknown technology`;
      if (seen.has(t)) return `faction ${fid} has a technology twice`;
      seen.add(t);
    }
    if (f.leader !== undefined && !isLeaderId(f.leader)) return `faction ${fid} has an unknown leader`;
    if (f.wonders !== undefined) {
      if (!Array.isArray(f.wonders)) return `faction ${fid} wonders is not a list`;
      for (const w of f.wonders) {
        if (!isWonderId(w)) return `faction ${fid} has an unknown wonder`;
        if (wondersHeld.has(w)) return 'a wonder is held twice';
        wondersHeld.set(w, fid);
      }
    }
  }
  if (!whole(s.activeFaction, 1, 4) || !factionIds.includes(s.activeFaction as number)) return 'the active faction does not exist';
  if (!whole(s.actionsLeft, 0, UNLIMITED_AP)) return 'actions left is out of range';

  // The board.
  if (!Array.isArray(s.nodes) || !s.nodes.length || s.nodes.length > 200) return 'the board is missing or too large';
  const standing = new Map<string, number>();
  for (let i = 0; i < s.nodes.length; i++) {
    const n = s.nodes[i];
    if (!isObj(n)) return `territory ${i} is malformed`;
    if (n.id !== i) return `territory ${i} has the wrong id`;
    if (typeof n.name !== 'string' || n.name.length > 60) return `territory ${i} has a bad name`;
    if (!whole(n.owner, 0, 4) || (n.owner !== 0 && !factionIds.includes(n.owner as number))) return `territory ${i} has an unknown owner`;
    if (!whole(n.troops, 0, 100_000)) return `territory ${i} troops is not a whole number in range`;
    if (!whole(n.lv, 1, MAX_LV)) return `territory ${i} level is out of range`;
    if (!Array.isArray(n.buildings) || n.buildings.some(b => typeof b !== 'string' || !own(BUILDINGS, b))) return `territory ${i} has an unknown building`;
    if (n.buildings.length > LEVELS.slots[n.lv as number]) return `territory ${i} has more buildings than slots`;
    if (n.terrain !== undefined && (typeof n.terrain !== 'string' || !own(TERRAIN, n.terrain))) return `territory ${i} has an unknown terrain`;
    if (n.wonder !== undefined) {
      if (!isWonderId(n.wonder)) return `territory ${i} has an unknown wonder`;
      if (standing.has(n.wonder)) return 'a wonder stands twice';
      standing.set(n.wonder, n.owner as number);
    }
  }
  for (const [w, fid] of wondersHeld) if (standing.get(w) !== fid) return 'a faction holds a wonder it does not stand on';
  for (const [w, owner] of standing) if (wondersHeld.get(w) !== owner) return 'a wonder stands where its holder does not list it';
  if (!Array.isArray(s.edges) || s.edges.some(e => !Array.isArray(e) || e.length !== 2 || !e.every(x => whole(x, 0, (s.nodes as unknown[]).length - 1)))) return 'the roads are malformed';

  // The record.
  if (!Array.isArray(s.log) || s.log.length > LOG_LIMIT) return 'the chronicle is malformed';
  if (!Array.isArray(s.achievements) || new Set(s.achievements).size !== s.achievements.length || s.achievements.some(a => typeof a !== 'string' || !own(ACHIEVEMENT_BY_ID, a))) return 'achievements are malformed';
  if (s.name !== undefined && (typeof s.name !== 'string' || s.name.length > 80)) return 'the name is too long';
  return null;
}

// ---------------------------------------------------------------------------
// Actions from the network
// ---------------------------------------------------------------------------

const ID_MAX = 999;
const COUNT_MAX = 100_000;
const NAME_RE = /^[a-z0-9_]{1,64}$/;
const SUPPORT_MAX = 16;

/**
 * One action as it arrives from another player's browser (api/game/match.ts), turned into a
 * well-formed GameAction, or null if it cannot be one. This is a check of shape, not of legality:
 * whole numbers in range, known names, nothing extra carried through. Whether the move is allowed is
 * still `explain`'s alone (invariant 2 in this package's CLAUDE.md), which runs next.
 *
 * Needed because `explain` was written for actions the game's own screen builds: it compares
 * numbers, and a string or a fraction from a hand-made request could slip past a comparison and
 * corrupt a shared match. The harness checks that every action the AI ever proposes comes through
 * this unchanged, so a legitimate move is never refused. Pure.
 */
export function parseAction(raw: unknown): GameAction | null {
  if (!isObj(raw) || typeof raw.type !== 'string') return null;
  const id = (k: string) => (whole(raw[k], 0, ID_MAX) ? (raw[k] as number) : null);
  const count = (k: string) => (whole(raw[k], 1, COUNT_MAX) ? (raw[k] as number) : null);
  const name = (k: string) => (typeof raw[k] === 'string' && NAME_RE.test(raw[k] as string) ? (raw[k] as string) : null);
  switch (raw.type) {
    case 'END_TURN':
      return { type: 'END_TURN' };
    case 'ATTACK': {
      const fromId = id('fromId'), toId = id('toId'), troops = count('troops');
      if (fromId === null || toId === null || troops === null) return null;
      if (raw.support === undefined) return { type: 'ATTACK', fromId, toId, troops };
      if (!Array.isArray(raw.support) || raw.support.length > SUPPORT_MAX) return null;
      const support: Array<{ fromId: number; troops: number }> = [];
      for (const c of raw.support) {
        if (!isObj(c) || !whole(c.fromId, 0, ID_MAX) || !whole(c.troops, 1, COUNT_MAX)) return null;
        support.push({ fromId: c.fromId as number, troops: c.troops as number });
      }
      return { type: 'ATTACK', fromId, toId, troops, support };
    }
    case 'RECRUIT': {
      const nodeId = id('nodeId'), amount = count('amount');
      return nodeId === null || amount === null ? null : { type: 'RECRUIT', nodeId, amount };
    }
    case 'BUILD': {
      const nodeId = id('nodeId'), building = name('building');
      if (nodeId === null || building === null || !own(BUILDINGS, building)) return null;
      return { type: 'BUILD', nodeId, building: building as BuildingType };
    }
    case 'UPGRADE':
    case 'ANNEX': {
      const nodeId = id('nodeId');
      return nodeId === null ? null : { type: raw.type, nodeId };
    }
    case 'MOVE': {
      const fromId = id('fromId'), toId = id('toId'), troops = count('troops');
      return fromId === null || toId === null || troops === null ? null : { type: 'MOVE', fromId, toId, troops };
    }
    case 'RESEARCH': {
      const techId = name('techId');
      return techId === null ? null : { type: 'RESEARCH', techId };
    }
    case 'SPY': {
      const nodeId = id('nodeId');
      if (nodeId === null || (raw.mode !== 'reveal' && raw.mode !== 'sabotage')) return null;
      return { type: 'SPY', nodeId, mode: raw.mode };
    }
    case 'BUILD_WONDER': {
      const nodeId = id('nodeId'), wonder = name('wonder');
      return nodeId === null || wonder === null ? null : { type: 'BUILD_WONDER', nodeId, wonder };
    }
    case 'CEASEFIRE': {
      const faction = whole(raw.faction, 0, 8) ? (raw.faction as number) : null;
      return faction === null ? null : { type: 'CEASEFIRE', faction };
    }
    case 'CHOICE': {
      const choiceIndex = whole(raw.choiceIndex, 0, 9) ? (raw.choiceIndex as number) : null;
      return choiceIndex === null ? null : { type: 'CHOICE', choiceIndex };
    }
    case 'TRADE': {
      const lots = count('lots');
      if (lots === null || (raw.resource !== 'food' && raw.resource !== 'mat') || (raw.side !== 'buy' && raw.side !== 'sell')) return null;
      return { type: 'TRADE', resource: raw.resource, side: raw.side, lots };
    }
    default:
      return null;
  }
}
