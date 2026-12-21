/**
 * Port upgrades (tea-race-element-design.md 8.4), the HUD's side. The rule lives in `sim/upgrades.ts`;
 * this file only reads the log lines it writes, so the alert feed, the event cards and the chronicle
 * tone them alike.
 *
 *  - An upgrade is an `agent` line with `data.tier` (2 a warehouse, 3 a wharf). The viewer's own is a
 *    gain; a rival's is a warning (she is digging in at a port).
 *  - Storing and taking are `warehouse` lines (`data.stored` or `data.taken`). Positional under fog
 *    (they say where her ship lies), so `hud/fog.ts` filters them with the others.
 *  - A new wharf taking in a ship that waited in the roads is an `arrive` line with `data.wharf`.
 */
import type { LogEntry, LogKind } from '../../sim/types';

/** Is this the line of a warehouse or wharf being built? */
export const isUpgradeLine = (e: { kind: LogKind; data?: LogEntry['data'] }): boolean =>
  e.kind === 'agent' && e.data?.tier !== undefined;

/** Is this a ship tying up at her owner's wharf (built while she waited in the roads)? */
export const isWharfArrival = (e: { kind: LogKind; data?: LogEntry['data'] }): boolean =>
  e.kind === 'arrive' && Number(e.data?.wharf) === 1;

/**
 * How the viewer feels a port-upgrade line: her own upgrade, or her ship taken in at her new wharf, a
 * gain; a rival's upgrade a warning. Undefined for anything else (the kind's own tone applies).
 */
export function upgradeTone(kind: LogKind, captainId: string | null, data: LogEntry['data'] | undefined, viewerId: string | null): 'gain' | 'warn' | undefined {
  const e = { kind, data };
  if (isUpgradeLine(e)) return captainId === viewerId ? 'gain' : 'warn';
  if (isWharfArrival(e) && captainId === viewerId) return 'gain';
  return undefined;
}

/** The tier word for an upgrade line ("warehouse", "wharf"), or null. */
export const upgradeWord = (data: LogEntry['data'] | undefined): 'warehouse' | 'wharf' | null =>
  Number(data?.tier) === 3 ? 'wharf' : Number(data?.tier) === 2 ? 'warehouse' : null;
