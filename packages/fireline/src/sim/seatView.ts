/**
 * The battle as one seat of an online battle sees it (multiplayer-scope.md §4.5).
 *
 * Fireline's screen was built for side 0: the renderer, the sidebar, the build window and the rules
 * they ask all take "you" to be side 0. Rather than teach every one of them a seat, the second player's
 * screen is shown the battle with sides 0 and 1 swapped. Orders never name a side (they carry unit and
 * structure ids, kinds and map points), so an order given on this view is exactly the order side 1 gives
 * in the real battle: the screen sends it to the relay with side 1, and every browser applies it to the
 * real battle. `scripts/drive-lockstep.ts` holds the view to that: every order the scripted person gives,
 * applied to the real battle for side 1 and to the view for side 0, must give the same battle.
 *
 * Two sides only (online battles are one on one). The view is for looking and for asking the rules; it
 * is never stepped and never saved. Each seat sees only its own messages: side 1's are those marked
 * `to: 1` (tell, state.ts).
 *
 * Pure: a copy, the state passed in untouched.
 */
import type { Owner } from './rules';
import type { GameState } from './types';

const sw = (o: number): Owner => (o === 0 ? 1 : o === 1 ? 0 : o) as Owner;
/** A per-side array with sides 0 and 1 swapped. */
const pair = <T>(a: T[] | undefined): T[] | undefined => (a && a.length >= 2 ? [a[1], a[0], ...a.slice(2)] : a);
/** Tuples carrying a side at index k, that side swapped. */
const tuples = <T extends number[]>(list: T[] | undefined, k: number): T[] | undefined =>
  list?.map(t => {
    const c = t.slice() as T;
    c[k] = sw(c[k]);
    return c;
  });

export function seatView(s: GameState, seat: number): GameState {
  // Side 0 sees the battle itself, less the messages meant for the other person (`to`, tell in state.ts).
  if (seat === 0 || s.players.length !== 2) return s.log.some(e => e.to !== undefined) ? { ...s, log: s.log.filter(e => e.to === undefined) } : s;
  const unit = <U extends { owner: Owner }>(u: U): U => ({ ...u, owner: sw(u.owner) });
  const v: GameState = {
    ...s,
    explored: s.exploredBy?.[1] ?? s.explored,
    exploredBy: [null, s.explored],
    units: s.units.map(unit),
    buildings: s.buildings.map(b => ({
      ...unit(b),
      ...(b.capture ? { capture: { ...b.capture, by: sw(b.capture.by) } } : {}),
      ...(b.garrison ? { garrison: b.garrison.map(unit) } : {}),
    })),
    players: pair(s.players)!.map(p => ({ ...p, owner: sw(p.owner) })),
    projectiles: s.projectiles.map(unit),
    ai: pair(s.ai)!,
    winner: s.winner === null ? null : sw(s.winner),
    // Side 1's own messages, as side 0's are shown: without the mark.
    log: s.log.filter(e => e.to === 1).map(e => ({ tick: e.tick, text: e.text, tone: e.tone })),
    alarms: {},
  };
  if (s.setup) {
    v.setup = {
      ...s.setup,
      ...(s.setup.factions ? { factions: pair(s.setup.factions as never[]) as never } : {}),
      ...(s.setup.generalPicks ? { generalPicks: pair(s.setup.generalPicks as never[]) as never } : {}),
    };
  }
  if (s.starts) v.starts = pair(s.starts);
  if (s.powers) v.powers = pair(s.powers);
  if (s.blackoutUntil) v.blackoutUntil = pair(s.blackoutUntil);
  if (s.holdScore) v.holdScore = pair(s.holdScore);
  // Recon sweeps: side 0's carry no side, another's carry it; swapped like every other side.
  if (s.recon)
    v.recon = s.recon.map(r => {
      const side = sw(r[4] ?? 0);
      return side === 0 ? [r[0], r[1], r[2], r[3]] : [r[0], r[1], r[2], r[3], side];
    });
  if (s.domes) v.domes = tuples(s.domes, 4);
  if (s.smokes) v.smokes = tuples(s.smokes, 4);
  if (s.reveals) v.reveals = tuples(s.reveals, 4);
  if (s.mines) v.mines = s.mines.map(m => ({ ...unit(m), ...(m.by !== undefined ? { by: sw(m.by) } : {}) }));
  if (s.seaMines) v.seaMines = s.seaMines.map(m => ({ ...unit(m), ...(m.by !== undefined ? { by: sw(m.by) } : {}) }));
  if (s.wrecks) v.wrecks = s.wrecks.map(w => ({ ...unit(w), ...(w.by !== undefined ? { by: sw(w.by) } : {}) }));
  if (s.sites) v.sites = s.sites.map(x => ({ ...x, owner: x.owner === null ? null : sw(x.owner), capture: x.capture ? { ...x.capture, by: sw(x.capture.by) } : null }));
  if (s.perks !== undefined || s.sidePerks) {
    const sidePerks = { ...(s.sidePerks ?? {}) };
    v.perks = sidePerks[1];
    if (s.perks) sidePerks[1] = s.perks;
    else delete sidePerks[1];
    v.sidePerks = sidePerks;
  }
  if (s.history) {
    const h = s.history;
    v.history = {
      ...h,
      s: pair(h.s)!,
      last: pair(h.last)!,
      acc: pair(h.acc)!,
      win: pair(h.win)!,
      ...(h.seen
        ? { seen: { ...h.seen, up: pair(h.seen.up)!, pw: pair(h.seen.pw)!, kinds: pair(h.seen.kinds)!, site: h.seen.site.map(o => (o === null ? null : sw(o))) } }
        : {}),
    };
  }
  return v;
}
