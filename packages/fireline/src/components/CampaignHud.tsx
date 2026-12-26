import { doctrineBlurb } from './Generals';
import { signatureOf } from '../sim/doctrine';
import { forwardRef, useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { abilityCooldown, abilityProblem, heroUnit } from '../sim/mission';
import { maxHpOf, perksFor } from '../sim/state';
import { engineerStatus } from '../sim/engineers';
import { commandoStatus, satchelsOf } from '../sim/commandos';
import { taskLine } from '../sim/bridges';
import { aceStatus } from '../sim/ace';
import { airCommandOn, armourCommandOn, infantryCommandOn, navalCommandOn } from '../sim/fortify';
import {
  BUILDINGS,
  HERO_ABILITY,
  HERO_COOLDOWN_PER_LEVEL,
  HERO_KINDS,
  HERO_HP_PER_LEVEL,
  HERO_LEVEL_XP,
  HERO_MAX_LEVEL,
  POWERS,
  MISSION_STRUCTURE_POWERS,
  SKIRMISH_POWERS,
  TICKS_PER_SECOND,
  ACE_DREAD_MARKS,
  ACE_REPAINT_TICKS,
  UNITS,
  type BuildingKind,
  type HeroKind,
  type SupportPower,
  DOCTRINE_INSTANT,
} from '../sim/rules';
import type { GameState, ObjectiveRuntime, Unit } from '../sim/types';
import { HeroPortrait } from './CampaignArt';

/**
 * The battle screen's campaign layer: objectives, mission clock, hero bar and support powers.
 * Rendered only when `s.mission` is set, so a skirmish never reaches any of it.
 */

/** Keys that select heroes 1 to 4, in hero-bar order. */
export const HERO_KEYS = ['z', 'x', 'c', 'v'] as const;
export const POWER_ORDER: SupportPower[] = ['recon', 'barrage', 'reinforce', 'paradrop', 'irondome', 'cruise', 'missile', /* Air Command */ 'airstrike', /* Infantry Command */ 'rangers', /* Armour Command */ 'smoke', /* Naval Command */ 'bombard'];

export type Targeting =
  | { kind: 'ability'; heroId: number; hero: HeroKind }
  | { kind: 'power'; power: SupportPower }
  /** heroes:C3. The Commando's Paint (key G): a click on the point to paint (commandos.ts). */
  | { kind: 'paint'; heroId: number }
  | null;

/** A hero's name mid-sentence: "the Spy". */
export const heroName = (k: HeroKind) => UNITS[k].name.replace(/^The /, 'the ');

export const clockOf = (ticks: number) => {
  const secs = Math.max(0, Math.ceil(ticks / TICKS_PER_SECOND));
  return `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
};

/** A hero's full ability cooldown at its level, for the sweep. */
/** 0..1 through the current level; 1 at the top level. */
export function levelProgress(xp: number, level: number): number {
  if (level >= HERO_MAX_LEVEL) return 1;
  const lo = HERO_LEVEL_XP[level - 1];
  const hi = HERO_LEVEL_XP[level];
  return Math.max(0, Math.min(1, (xp - lo) / (hi - lo)));
}

/** Why the ability button is unusable right now, or null. Building-target abilities only need a target later. */
export function abilityBlock(s: GameState, u: Unit): string | null {
  const kind = u.kind as HeroKind;
  // The Commando (commandos.ts, C1): his cooldown is the next satchel; Detonate wants only a charge in reach.
  if (kind === 'commando') return abilityProblem(s, 0, u.id);
  if (u.hero && u.hero.abilityCd > 0) return `Ready in ${Math.ceil(u.hero.abilityCd / TICKS_PER_SECOND)}s`;
  if (HERO_ABILITY[kind].target === 'none') return abilityProblem(s, 0, u.id);
  return null;
}

const OBJECTIVES_KEY = 'fireline_objectives_open';

function readOpen(): boolean {
  try {
    return localStorage.getItem(OBJECTIVES_KEY) !== '0';
  } catch {
    return true;
  }
}

/**
 * Where an objective's target is, if the player has seen it: the nearest explored enemy structure
 * of the kind an infiltrate, capture or destroy objective names, or the point of a reach or hold.
 * Null when there is nothing to show yet (the target is still under the fog).
 */
function objectiveTarget(s: GameState, o: ObjectiveRuntime): { x: number; y: number } | null {
  const sp = o.spec;
  if (sp.kind === 'reach' || sp.kind === 'holdZone') return { x: sp.x, y: sp.y };
  if (sp.kind === 'escort') {
    // The convoy's leading vehicle while it travels: that is where the player needs to look.
    const ids = s.mission?.convoy ?? [];
    let best: { x: number; y: number } | null = null;
    let bestD = Infinity;
    for (const u of s.units) {
      if (u.owner !== 0 || !ids.includes(u.id)) continue;
      const d = Math.hypot(u.x - sp.x, u.y - sp.y);
      if (d < bestD) {
        bestD = d;
        best = { x: u.x, y: u.y };
      }
    }
    return best ?? { x: sp.x, y: sp.y };
  }
  if (sp.kind !== 'infiltrate' && sp.kind !== 'capture' && sp.kind !== 'destroy' && sp.kind !== 'destroyWithin') return null;
  for (const b of s.buildings) {
    if (b.owner === 0 || b.kind !== sp.building) continue;
    if (s.explored.charCodeAt(b.y * s.mapW + b.x) !== 49) continue;
    const spec = BUILDINGS[b.kind];
    return { x: b.x + spec.w / 2, y: b.y + spec.h / 2 };
  }
  return null;
}

/**
 * The mission's objectives, top right of the battlefield. It can be hidden (button or O) down to a
 * small pill, so it never sits over something the player needs to click; the choice is remembered.
 * On a phone it heads the battle dock instead (GameScreen), in flow above the banners and the feed,
 * and its rows scroll inside it when the map is short.
 * Objectives whose target has been seen carry a Show button that centres the view on it. For a finger
 * (a phone, or `touch`: a tablet, where the panel keeps its desktop place) the whole row is that
 * button instead, at least 40px tall, with "Show" kept as its cue: a finger gets the row's full width
 * rather than a 44 by 18px chip, and the text loses no width to it. Hide and the pill grow to 40px
 * too (`data-touch`; the sizing is in the stylesheet, the phone's placing in the dock stays its own).
 */
export function ObjectivesPanel({
  s,
  onLocate,
  phone = false,
  touch = false,
}: {
  s: GameState;
  onLocate?: (x: number, y: number) => void;
  phone?: boolean;
  touch?: boolean;
}) {
  const finger = phone || touch;
  const [open, setOpenState] = useState(readOpen);
  const setOpen = (v: boolean) => {
    setOpenState(v);
    try {
      localStorage.setItem(OBJECTIVES_KEY, v ? '1' : '0');
    } catch {
      /* not remembered: harmless */
    }
  };
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key.toLowerCase() === 'o' && !e.ctrlKey && !e.metaKey && !e.altKey) setOpenState(v => {
        try {
          localStorage.setItem(OBJECTIVES_KEY, v ? '0' : '1');
        } catch {
          /* ignore */
        }
        return !v;
      });
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);
  const m = s.mission;
  if (!m) return null;
  const left = m.timeLimit !== null ? m.timeLimit - s.tick : null;
  const done = m.objectives.filter(o => o.done).length;
  if (!open) {
    return (
      <button
        type="button"
        className="fl-objectives-pill"
        data-testid="objectives-show"
        data-touch={finger ? '1' : undefined}
        onClick={() => setOpen(true)}
        title="Show the objectives (O)"
      >
        Objectives {done}/{m.objectives.length}
        {left !== null && <span className="fl-mission-clock"> {clockOf(left)}</span>}
        <kbd>O</kbd>
      </button>
    );
  }
  return (
    <section className="fl-objectives" data-testid="objectives" data-touch={finger ? '1' : undefined} aria-label="Objectives">
      <header>
        <span className="fl-objectives-toggle">Objectives</span>
        {left !== null && (
          <span className="fl-mission-clock" data-low={left < 60 * TICKS_PER_SECOND ? '1' : '0'} data-testid="mission-clock" title="Time left to complete the objectives">
            {clockOf(left)}
          </span>
        )}
        <button type="button" className="fl-objectives-hide" data-testid="objectives-hide" onClick={() => setOpen(false)} title="Hide the objectives (O)">
          Hide <kbd>O</kbd>
        </button>
      </header>
      {/* The rows, in one box: on a phone it scrolls inside the panel while the header stays put. */}
      {(
        <div className="fl-objectives-body">
          <ul>
            {m.objectives.map((o, i) => (
              <ObjectiveRow key={`p${i}`} o={o} at={onLocate ? objectiveTarget(s, o) : null} onLocate={onLocate} left={timeLeft(s, o)} finger={finger} />
            ))}
          </ul>
          {m.bonus.length > 0 && (
            <>
              <p className="fl-objectives-sub">Bonus, optional: a star each</p>
              <ul>
                {m.bonus.map((o, i) => (
                  <ObjectiveRow key={`b${i}`} o={o} bonus at={onLocate ? objectiveTarget(s, o) : null} onLocate={onLocate} left={timeLeft(s, o)} finger={finger} />
                ))}
              </ul>
            </>
          )}
        </div>
      )}
    </section>
  );
}

/** Ticks left on an objective with its own clock (destroyWithin), or null. */
function timeLeft(s: GameState, o: ObjectiveRuntime): number | null {
  return o.spec.kind === 'destroyWithin' && !o.done && !o.failed ? Math.max(0, o.spec.ticks - s.tick) : null;
}

function ObjectiveRow({
  o,
  bonus = false,
  at,
  onLocate,
  left = null,
  finger = false,
}: {
  o: ObjectiveRuntime;
  bonus?: boolean;
  at?: { x: number; y: number } | null;
  onLocate?: (x: number, y: number) => void;
  /** Ticks left on the objective's own clock, if it has one. */
  left?: number | null;
  /** For a finger (a phone or a tablet) a row that can be shown is one button, the whole row. */
  finger?: boolean;
}) {
  const state = o.failed ? 'failed' : o.done ? 'done' : 'open';
  const locate = state === 'open' && at && onLocate ? () => onLocate(at.x, at.y) : null;
  const mark = (
    <span className="fl-objective-mark" aria-label={state === 'done' ? 'Done' : state === 'failed' ? 'Failed' : 'Not yet'}>
      {state === 'done' ? '✓' : state === 'failed' ? '✕' : bonus ? '☆' : '○'}
    </span>
  );
  const text = (
    <span className="fl-objective-text">
      {o.label}
      {left !== null && (
        <span className="fl-objective-clock" data-low={left < 60 * TICKS_PER_SECOND ? '1' : '0'} title="Time left for this objective">
          {' '}
          {clockOf(left)} left
        </span>
      )}
      {state === 'open' && o.progress > 0 && o.progress < 1 && (
        <span className="fl-bar" aria-hidden="true">
          <span style={{ width: `${Math.round(o.progress * 100)}%` }} />
        </span>
      )}
    </span>
  );
  if (finger && locate)
    return (
      <li className="fl-objective" data-state={state} data-bonus={bonus ? '1' : '0'} data-locate="1">
        <button
          type="button"
          className="fl-objective-locate"
          onClick={locate}
          aria-label={`Show on the map: ${o.label}${left !== null ? `, ${clockOf(left)} left` : ''}`}
        >
          {mark}
          {text}
          <span className="fl-objective-cue" aria-hidden="true">
            Show
          </span>
        </button>
      </li>
    );
  return (
    <li className="fl-objective" data-state={state} data-bonus={bonus ? '1' : '0'}>
      {mark}
      {text}
      {locate && (
        <button type="button" className="fl-objective-show" onClick={locate} title="Centre the view on it">
          Show
        </button>
      )}
    </li>
  );
}

/** The Ace's colours button's title (ace.ts): what she wears, and what a press does. */
function paintTitle(h: NonNullable<GameState['units'][number]['hero']>): string {
  const n = h.marks ?? 0;
  const now = h.painted
    ? `Painted: her ${n} kill marks show${n >= ACE_DREAD_MARKS ? ', and enemy troops near her who see her waver' : ` (at ${ACE_DREAD_MARKS} the enemy near her wavers)`}, but the enemy knows her and goes for her.`
    : `Plain colours: the enemy takes her for an ordinary Tank until three hits in ten seconds give her away. ${n} kill mark${n === 1 ? '' : 's'}.`;
  if (h.repaint !== undefined) return `${now} Repainting: press to stop.`;
  return `${now} Press to repaint her ${h.painted ? 'plain' : 'with her marks'}, standing still for ${ACE_REPAINT_TICKS / TICKS_PER_SECOND} seconds.`;
}

export function HeroBar({
  s,
  heroes,
  selected,
  targeting,
  onSelect,
  onAbility,
  onPaint,
}: {
  s: GameState;
  /** Heroes fielded in this mission, in bar order, fallen ones included. */
  heroes: HeroKind[];
  selected: Set<number>;
  targeting: Targeting;
  onSelect: (kind: HeroKind) => void;
  onAbility: (kind: HeroKind) => void;
  /** The Ace's kill marks (ace.ts): repaint her (painted marks or plain colours), by unit id. Absent: no button. */
  onPaint?: (id: number) => void;
}) {
  if (!heroes.length) return null;
  return (
    <div className="fl-herobar" data-testid="hero-bar" role="group" aria-label="Heroes">
      <span className="fl-d-dock-label" aria-hidden="true">
        Heroes
      </span>
      {heroes.map((kind, i) => {
        const u = heroUnit(s, 0, kind);
        const key = HERO_KEYS[i]?.toUpperCase();
        const ab = HERO_ABILITY[kind];
        if (!u || !u.hero) {
          return (
            <div key={kind} className="fl-hero-slot" data-fallen="1" data-testid={`hero-${kind}`}>
              <HeroPortrait hero={kind} level={1} wounded size={44} />
              <div className="fl-hero-info">
                <strong>{UNITS[kind].name}</strong>
                <span className="fl-hero-fallen">Fallen: out for this mission</span>
              </div>
            </div>
          );
        }
        const level = u.hero.level;
        const hp = Math.max(0, Math.min(1, u.hp / maxHpOf(u)));
        const block = abilityBlock(s, u);
        const cdFull = abilityCooldown(kind, level);
        const sweep = u.hero.abilityCd > 0 ? Math.min(1, u.hero.abilityCd / cdFull) : 0;
        const aiming = targeting?.kind === 'ability' && targeting.heroId === u.id;
        const busy = u.hero.active;
        // The Engineer's errand and sweep (fireline-heroes-design.md E1, E2): mending, on his way, sweeping.
        // The Commando's satchels and charges set (commandos.ts, C1).
        // The Ace on foot, remounting or about to be taken (ace.ts, A2).
        const doing = taskLine(u) ?? engineerStatus(s, u) ?? commandoStatus(s, u) ?? aceStatus(s, u);
        return (
          <div key={kind} className="fl-hero-slot" data-selected={selected.has(u.id) ? '1' : '0'} data-testid={`hero-${kind}`}>
            <button
              type="button"
              className="fl-hero-pick"
              onClick={() => onSelect(kind)}
              title={`Select ${heroName(kind)} (${key}; twice to jump to it)`}
              aria-label={`Select ${heroName(kind)}, hotkey ${key}`}
            >
              <HeroPortrait hero={kind} level={level} size={44} />
              {key && <kbd className="fl-hero-key">{key}</kbd>}
            </button>
            <div className="fl-hero-info">
              <strong>
                {UNITS[kind].name}
                <span className="fl-pips" aria-label={`Level ${level} of ${HERO_MAX_LEVEL}`}>
                  {Array.from({ length: HERO_MAX_LEVEL }, (_, j) => (
                    <span key={j} data-on={j < level ? '1' : '0'} />
                  ))}
                </span>
              </strong>
              <span className="fl-bar fl-bar-hp" title={`Health ${Math.ceil(u.hp)}`} data-low={hp < 0.35 ? '1' : '0'}>
                <span style={{ width: `${Math.round(hp * 100)}%` }} />
              </span>
              <span className="fl-bar fl-bar-xp" title={level >= HERO_MAX_LEVEL ? 'Top level' : `${Math.floor(u.hero.xp)} / ${HERO_LEVEL_XP[level]} xp to level ${level + 1}`}>
                <span style={{ width: `${Math.round(levelProgress(u.hero.xp, level) * 100)}%` }} />
              </span>
            </div>
            <button
              type="button"
              className="fl-ability"
              data-ready={block ? '0' : '1'}
              data-testid={`ability-${kind}`}
              data-satchels={kind === 'commando' ? satchelsOf(u) : undefined}
              aria-pressed={aiming}
              disabled={!!block}
              onClick={() => onAbility(kind)}
              title={`${ab.name} (F with ${heroName(kind)} selected). ${block ?? ab.blurb}`}
              style={{ '--sweep': `${Math.round(sweep * 360)}deg` } as CSSProperties}
            >
              <span>{ab.name}</span>
              {busy && <small>{busy.kind === 'capture' ? `Capturing ${Math.round(busy.progress * 100)}%` : busy.kind === 'plant' ? `Planting ${Math.round(busy.progress * 100)}%` : /* heroes:E3 */ busy.kind === 'rig' ? `Rigging ${Math.round(busy.progress * 100)}%` : busy.kind === 'unrig' ? `Defusing ${Math.round(busy.progress * 100)}%` : busy.kind === 'reverse' ? `Dismantling ${Math.round(busy.progress * 100)}%` : 'Active'}</small>}
              {!busy && (u.hero.abilityCd > 0 || doing) && (
                <small>{[u.hero.abilityCd > 0 ? `${Math.ceil(u.hero.abilityCd / TICKS_PER_SECOND)}s` : null, doing].filter(Boolean).join(' · ')}</small>
              )}
            </button>
            {kind === 'ace' && onPaint && (
              <button
                type="button"
                className="fl-ability fl-ace-paint"
                data-ready="1"
                data-testid="ace-paint"
                data-painted={u.hero.painted ? '1' : '0'}
                aria-pressed={u.hero.repaint !== undefined}
                disabled={!!u.hero.afoot}
                onClick={() => onPaint(u.id)}
                title={u.hero.afoot ? 'On foot, the Ace has no tank to paint: walk her home to remount.' : paintTitle(u.hero)}
              >
                <span>{u.hero.painted ? 'Painted' : 'Plain'}</span>
                <small>
                  {u.hero.repaint !== undefined ? `Repainting ${Math.round((u.hero.repaint / ACE_REPAINT_TICKS) * 100)}%` : `${u.hero.marks ?? 0} mark${u.hero.marks === 1 ? '' : 's'}`}
                </small>
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}

/**
 * A power's name in a phone's one-line strip, where the full name would not fit beside the rest. The
 * button's accessible name and title keep the full name.
 */
export const POWER_SHORT: Record<SupportPower, string> = {
  recon: 'Recon',
  barrage: 'Barrage',
  reinforce: 'Reinforce',
  missile: 'Missile',
  cruise: 'Cruise',
  irondome: 'Dome',
  paradrop: 'Paras',
  airstrike: 'Strike',
  rangers: 'Rangers',
  smoke: 'Smoke',
  bombard: 'Bombard',
  // Doctrine Generals' signature powers (doctrine.ts).
  laststand: 'Stand',
  ironcolumn: 'Column',
  feint: 'Feint',
  jamming: 'Jam',
  // heroes:D6.
  airlift: 'Airlift',
  ambush: 'Ambush',
};

/** The support-power buttons' wrapper: the console's Support drawer, or bare in a phone's strip. */
function PowerGroup({ compact, testid, many = false, children }: { compact: boolean; testid: string; many?: boolean; children: ReactNode }) {
  return (
    <div
      className={compact ? 'fl-barstrip-powers' : 'fl-powerbar'}
      data-testid={testid}
      data-many={many ? '1' : undefined}
      role="group"
      aria-label="Support powers"
    >
      {!compact && (
        <span className="fl-d-dock-label" aria-hidden="true">
          Support
        </span>
      )}
      {children}
    </div>
  );
}

export function PowerBar({
  s,
  targeting,
  onPower,
  compact = false,
}: {
  s: GameState;
  targeting: Targeting;
  onPower: (p: SupportPower) => void;
  /** In a phone's one-line strip: short names. */
  compact?: boolean;
}) {
  const mine = s.powers?.[0];
  if (!mine) return null;
  const list = POWER_ORDER.filter(p => mine[p] !== undefined);
  if (!list.length) return null;
  const mul = perksFor(s, 0)?.powerCooldownMul ?? 1;
  return (
    <PowerGroup compact={compact} testid="power-bar" many={list.length > 4}>
      {list.map(p => {
        const cd = mine[p] ?? 0;
        const full = Math.max(1, POWERS[p].cooldown * mul);
        const sweep = cd > 0 ? Math.min(1, cd / full) : 0;
        const status = cd > 0 ? clockOf(cd) : 'Ready';
        return (
          <button
            key={p}
            type="button"
            className="fl-power"
            data-testid={`power-${p}`}
            data-ready={cd > 0 ? '0' : '1'}
            aria-pressed={targeting?.kind === 'power' && targeting.power === p}
            aria-label={compact ? `${POWERS[p].name}: ${cd > 0 ? `ready in ${status}` : 'ready'}` : undefined}
            disabled={cd > 0}
            onClick={() => onPower(p)}
            title={`${POWERS[p].name}. ${POWERS[p].blurb}${cd > 0 ? ` Ready in ${Math.ceil(cd / TICKS_PER_SECOND)}s.` : ' Click, then click the map.'}`}
            style={{ '--sweep': `${Math.round(sweep * 360)}deg` } as CSSProperties}
          >
            <span>{compact ? POWER_SHORT[p] : POWERS[p].name}</span>
            <small>{status}</small>
          </button>
        );
      })}
    </PowerGroup>
  );
}

/**
 * The skirmish's support powers (advanced tech only): every power a structure can grant, in
 * SKIRMISH_POWERS order. One whose structure is standing charges and then fires like the campaign's;
 * one without says what to build, so the bar also teaches where the powers come from.
 */
export function SkirmishPowerBar({
  s,
  targeting,
  onPower,
  compact = false,
}: {
  s: GameState;
  targeting: Targeting;
  onPower: (p: SupportPower) => void;
  /** In a phone's one-line strip: short names, and "Locked" for a power whose structure is not built. */
  compact?: boolean;
}) {
  if (s.mission || !s.powers || s.setup?.tech !== 'advanced') return null;
  const mine = s.powers[0] ?? {};
  // On a phone the strip is one line: the newer powers (not in MISSION_STRUCTURE_POWERS) show only
  // once held, so six locked buttons never push the row off a 390px screen. The desktop bar shows all.
  // Air Command (round 9): the Air strike only in a battle that plays it (its Airfield exists nowhere else).
  const air = airCommandOn(s);
  // Infantry Command (round 10): likewise the Rangers (its Infantry School exists nowhere else).
  const foot = infantryCommandOn(s);
  // Armour Command (round 11): likewise the Smoke screen (its Armour Works exists nowhere else).
  const armour = armourCommandOn(s);
  // Naval Command (round 12): likewise Shore bombardment (its Dry Dock exists nowhere else).
  const naval = navalCommandOn(s);
  const list = (Object.entries(SKIRMISH_POWERS) as [SupportPower, BuildingKind][]).filter(
    ([p]) => (p !== 'airstrike' || air) && (p !== 'rangers' || foot) && (p !== 'smoke' || armour) && (p !== 'bombard' || naval) && (!compact || p in MISSION_STRUCTURE_POWERS || mine[p] !== undefined),
  );
  // Doctrine Generals (doctrine.ts): the side's signature power, first, under its General's name. It needs no structure.
  const sig = signatureOf(s, 0);
  if (sig) list.unshift([sig, 'hq']);
  return (
    <PowerGroup compact={compact} testid="skirmish-power-bar" many={list.length > 4}>
      {list.map(([p, from]) => {
        const held = mine[p] !== undefined;
        const cd = mine[p] ?? 0;
        const full = Math.max(1, POWERS[p].cooldown);
        const sweep = held && cd > 0 ? Math.min(1, cd / full) : 0;
        const instant = DOCTRINE_INSTANT.includes(p);
        const title = held
          ? `${POWERS[p].name}. ${p === sig ? doctrineBlurb(p) : POWERS[p].blurb}${cd > 0 ? ` Ready in ${Math.ceil(cd / TICKS_PER_SECOND)}s.` : instant ? ' Click to call it.' : ' Click, then click the map.'}`
          : `${POWERS[p].name}. ${POWERS[p].blurb} Build a ${BUILDINGS[from].name} to gain it; it charges once built.`;
        return (
          <button
            key={p}
            type="button"
            className="fl-power"
            data-testid={`power-${p}`}
            data-signature={p === sig ? '1' : undefined}
            data-held={held ? '1' : '0'}
            data-ready={held && cd <= 0 ? '1' : '0'}
            aria-pressed={targeting?.kind === 'power' && targeting.power === p}
            aria-label={
              compact ? `${POWERS[p].name}: ${!held ? `needs a ${BUILDINGS[from].name}` : cd > 0 ? `ready in ${clockOf(cd)}` : 'ready'}` : undefined
            }
            disabled={!held || cd > 0}
            onClick={() => onPower(p)}
            title={title}
            style={{ '--sweep': `${Math.round(sweep * 360)}deg` } as CSSProperties}
          >
            <span>{compact ? POWER_SHORT[p] : POWERS[p].name}</span>
            <small>{!held ? (compact ? 'Locked' : `Needs ${BUILDINGS[from].name}`) : cd > 0 ? clockOf(cd) : 'Ready'}</small>
          </button>
        );
      })}
    </PowerGroup>
  );
}

/**
 * The Heroes button of a phone's one-line strip, standing in for the hero bar, which opens in a
 * drawer over the map. It shows how many heroes stand, and a dot when one is down (red) or, with
 * none down, when an ability is ready to use.
 */
export const HeroesButton = forwardRef<
  HTMLButtonElement,
  { s: GameState; heroes: HeroKind[]; open: boolean; targeting: Targeting; selected: Set<number>; onToggle: () => void }
>(function HeroesButton({ s, heroes, open, targeting, selected, onToggle }, ref) {
  const standing = heroes.map(k => heroUnit(s, 0, k)).filter((u): u is Unit => !!u && !!u.hero);
  // Down: a mission's fallen hero (still in its bar), or a skirmish's awaiting recruitment.
  const down = heroes.length - standing.length + HERO_KINDS.filter(k => s.players[0].heroFallen?.[k] && !heroes.includes(k)).length;
  const ready = standing.filter(u => !abilityBlock(s, u)).length;
  const alert = down > 0 ? 'down' : ready > 0 ? 'ready' : null;
  const said = [`${standing.length} standing`, ready ? `${ready} ${ready === 1 ? 'ability' : 'abilities'} ready` : '', down ? `${down} down` : '']
    .filter(Boolean)
    .join(', ');
  return (
    <button
      ref={ref}
      type="button"
      className="fl-heroes-btn"
      data-testid="heroes-button"
      data-alert={alert ?? undefined}
      data-selected={standing.some(u => selected.has(u.id)) ? '1' : '0'}
      data-aiming={targeting?.kind === 'ability' ? '1' : '0'}
      aria-expanded={open}
      aria-controls="fl-hero-drawer"
      aria-label={`Heroes: ${said}`}
      title={`Heroes: ${said}`}
      onClick={onToggle}
    >
      <span className="fl-heroes-btn-name">Heroes</span>
      <span className="fl-heroes-btn-count" aria-hidden="true">
        {standing.length}
      </span>
      {alert && <span className="fl-heroes-btn-dot" data-kind={alert} aria-hidden="true" />}
    </button>
  );
});
