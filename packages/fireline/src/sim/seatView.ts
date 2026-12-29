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
 * Any seat of two to four sides: that seat and side 0 change places, every other side stays put. The view is for looking and for asking the rules; it
 * is never stepped and never saved. Each seat sees only its own messages: side 1's are those marked
 * `to: 1` (tell, state.ts).
 *
 * Pure: a copy, the state passed in untouched.
 */
import type { Owner } from './rules';
import { asSeen } from './ace';
import type { GameState } from './types';

export function seatView(s: GameState, seat: number): GameState {
  // Side 0 sees the battle itself, less the messages meant for the other people (`to`, tell in state.ts).
  if (seat === 0 || seat >= s.players.length) return s.log.some(e => e.to !== undefined) ? { ...s, log: s.log.filter(e => e.to === undefined) } : s;
  /** Sides 0 and `seat` change places; every other side stays where it is. */
  const sw = (o: number): Owner => (o === 0 ? seat : o === seat ? 0 : o) as Owner;
  /** A per-side array with sides 0 and `seat` swapped. */
  const pair = <T>(a: T[] | undefined): T[] | undefined => {
    if (!a || a.length <= seat) return a;
    const c = a.slice();
    c[0] = a[seat];
    c[seat] = a[0];
    return c;
  };
  /** Tuples carrying a side at index k, that side swapped. */
  const tuples = <T extends number[]>(list: T[] | undefined, k: number): T[] | undefined =>
    list?.map(t => {
      const c = t.slice() as T;
      c[k] = sw(c[k]);
      return c;
    });
  const unit = <U extends { owner: Owner }>(u: U): U => ({ ...u, owner: sw(u.owner) });
  // The people in the view: everyone who plays, renumbered; side 0 always is one, so it is never listed.
  const people = (s.humans?.length ? [0, ...s.humans] : [0]).map(sw).filter(o => o !== 0).sort((a, b) => a - b) as Owner[];
  const exploredBy = s.exploredBy ? pair(s.exploredBy)!.slice() : undefined;
  if (exploredBy) {
    exploredBy[seat] = s.explored;
    exploredBy[0] = null;
  }
  const v: GameState = {
    ...s,
    explored: s.exploredBy?.[seat] ?? s.explored,
    ...(exploredBy ? { exploredBy } : {}),
    humans: people,
    teams: pair(s.teams)!,
    // heroes:C4. A hijacked vehicle's Commando swapped with it.
    units: s.units.map(u => (u.crewOf ? { ...unit(u), crewOf: unit(u.crewOf) } : unit(u))),
    buildings: s.buildings.map(b => ({
      ...unit(b),
      ...(b.capture ? { capture: { ...b.capture, by: sw(b.capture.by) } } : {}),
      ...(b.garrison ? { garrison: b.garrison.map(unit) } : {}),
    })),
    players: pair(s.players)!.map(p => ({
      ...p,
      owner: sw(p.owner),
      // heroes:F1. Who saw the field General's last order: a bit per side, swapped with the sides.
      ...(p.fieldOrder ? { fieldOrder: { ...p.fieldOrder, seen: s.players.reduce((m, _, o) => (p.fieldOrder!.seen & (1 << o) ? m | (1 << sw(o)) : m), 0) } } : {}),
      // heroes:D4. Who read the computer's committed plan: a bit per side, swapped with the sides.
      ...(p.sigPlan ? { sigPlan: { ...p.sigPlan, read: s.players.reduce((m, _, o) => (p.sigPlan!.read & (1 << o) ? m | (1 << sw(o)) : m), 0) } } : {}),
    })),
    projectiles: s.projectiles.map(unit),
    ai: pair(s.ai)!,
    winner: s.winner === null ? null : sw(s.winner),
    // This seat's own messages, as side 0's are shown: without the mark.
    log: s.log.filter(e => e.to === seat).map(e => ({ tick: e.tick, text: e.text, tone: e.tone })),
    alarms: {},
  };
  if (s.setup) {
    v.setup = {
      ...s.setup,
      ...(s.setup.factions ? { factions: pair(s.setup.factions as never[]) as never } : {}),
      ...(s.setup.generalPicks ? { generalPicks: pair(s.setup.generalPicks as never[]) as never } : {}),
    };
  }
  // The Ace's plain colours (ace.ts): an enemy Ace this seat does not know is an ordinary Tank on its view,
  // as she is on side 0's screen (the renderer's asSeen). Only with an Ace on the field; the one loss in a
  // view swapped twice, and harmless, since a view is never stepped, saved or sent.
  if (s.units.some(u => u.kind === 'ace' && u.hero)) v.units = v.units.map(u => asSeen(v, u, 0));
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
  // Doctrine Generals (doctrine.ts): the caller and the side jammed swapped; phantoms like units.
  // heroes:D6: and who has found an Ambush, a bit per side.
  if (s.doctrineFx)
    v.doctrineFx = s.doctrineFx.map(e => ({
      ...e,
      owner: sw(e.owner),
      ...(e.target !== undefined ? { target: sw(e.target) } : {}),
      ...(e.known !== undefined ? { known: s.players.reduce((m, _, o) => (e.known! & (1 << o) ? m | (1 << sw(o)) : m), 0) } : {}),
    }));
  // heroes:D4: and who knows a phantom for one, a bit per side.
  if (s.phantoms) v.phantoms = s.phantoms.map(ph => ({ ...unit(ph), ...(ph.named !== undefined ? { named: s.players.reduce((m, _, o) => (ph.named! & (1 << o) ? m | (1 << sw(o)) : m), 0) } : {}) }));
  if (s.reveals) v.reveals = tuples(s.reveals, 4);
  // Prisoners (prisoners.ts): whose man and who holds him, swapped with the sides.
  if (s.prisoners) v.prisoners = s.prisoners.map(p => ({ ...p, of: sw(p.of), by: sw(p.by) }));
  // heroes:ransom. Ransom offers over them: who offers and who answers, swapped.
  if (s.grand?.ransoms) v.grand = { ...s.grand, ransoms: s.grand.ransoms.map(r => ({ ...r, from: sw(r.from), to: sw(r.to) })) };
  // The Commando's remote charges (commandos.ts): the planting side swapped.
  if (s.charges) v.charges = s.charges.map(c => ({ ...c, side: sw(c.side) }));
  // heroes:E3. The Engineer's rigs (engineers.ts): the rigging side swapped.
  if (s.rigs) v.rigs = s.rigs.map(r => ({ ...r, side: sw(r.side) }));
  // heroes:C5. Tripwires: the laying side swapped.
  if (s.traps) v.traps = s.traps.map(t => ({ ...t, side: sw(t.side) }));
  if (s.mines) v.mines = s.mines.map(m => ({ ...unit(m), ...(m.by !== undefined ? { by: sw(m.by) } : {}) }));
  if (s.seaMines) v.seaMines = s.seaMines.map(m => ({ ...unit(m), ...(m.by !== undefined ? { by: sw(m.by) } : {}) }));
  if (s.wrecks) v.wrecks = s.wrecks.map(w => ({ ...unit(w), ...(w.by !== undefined ? { by: sw(w.by) } : {}) }));
  if (s.sites) v.sites = s.sites.map(x => ({ ...x, owner: x.owner === null ? null : sw(x.owner), capture: x.capture ? { ...x.capture, by: sw(x.capture.by) } : null }));
  if (s.perks !== undefined || s.sidePerks) {
    const sidePerks = { ...(s.sidePerks ?? {}) };
    v.perks = sidePerks[seat as Owner];
    if (s.perks) sidePerks[seat as Owner] = s.perks;
    else delete sidePerks[seat as Owner];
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
