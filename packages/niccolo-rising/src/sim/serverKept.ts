/**
 * Actions for a character kept by the server (GameState.keptByServer), as a browser sends them: checked
 * for shape and rebuilt from their known fields, with the time replaced by the server's. Pure: the
 * server passes its clock in, as every caller of this sim does.
 *
 * Whether an action is allowed is the reducer's business (`whyIllegal`, `processAction`); this only
 * stops what no screen could send: unknown verbs, extra fields, wrong types, absurd quantities, and a
 * time chosen by the browser. TICK is not accepted: nothing needs saving between actions, because
 * every action advances the character to its own time first and the screen renders through
 * `advance(state, now)`.
 */
import type { BattleStat, GameAction } from './types';

type Field = 's' | 'n' | 'stat' | 'slot';
const VERBS: Record<string, Record<string, Field>> = {
  BUY_YARD: { yardId: 's' },
  TRAIN: { yardId: 's', stat: 'stat', times: 'n' },
  SCHEME: { schemeId: 's' },
  JOIN_JOB: { jobId: 's' },
  LEAVE_JOB: {},
  PROMOTE: {},
  ENROL: { courseId: 's' },
  TRAVEL: { to: 's' },
  BUY_ABROAD: { itemId: 's', qty: 'n' },
  BUY: { itemId: 's', qty: 'n' },
  SELL: { itemId: 's', qty: 'n' },
  USE_ITEM: { itemId: 's' },
  EQUIP: { itemId: 's' },
  UNEQUIP: { slot: 'slot' },
  BUY_LODGING: { lodgingId: 's' },
  DUEL: { opponentId: 's' },
  DEPOSIT: { amount: 'n', days: 'n' },
  BRIBE: {},
  ACCEPT_MISSION: { missionId: 's' },
  COMPLETE_MISSION: {},
  ABANDON_MISSION: {},
};
const STATS: BattleStat[] = ['strength', 'defence', 'speed', 'dexterity'];

function ok(kind: Field, v: unknown): boolean {
  switch (kind) {
    case 's': return typeof v === 'string' && v.length > 0 && v.length <= 64;
    // Whole numbers in a sane range: no quantity on any screen comes near a million.
    case 'n': return typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 1_000_000;
    case 'stat': return STATS.includes(v as BattleStat);
    case 'slot': return v === 'weapon' || v === 'armour';
  }
}

/** The action to run, stamped with `serverNow`, or null when no screen could have sent it. */
export function parseKeptAction(raw: unknown, serverNow: number): GameAction | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const spec = typeof r.type === 'string' && Object.prototype.hasOwnProperty.call(VERBS, r.type) ? VERBS[r.type] : null;
  if (!spec) return null;
  // `at` may come along (the browser's own reducer needs one); it is ignored, never trusted.
  if (Object.keys(r).some(k => k !== 'type' && k !== 'at' && !(k in spec))) return null;
  const out: Record<string, unknown> = { type: r.type, at: serverNow };
  for (const [k, kind] of Object.entries(spec)) {
    if (!ok(kind, r[k])) return null;
    out[k] = r[k];
  }
  return out as GameAction;
}
