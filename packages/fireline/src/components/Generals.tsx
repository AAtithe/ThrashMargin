/**
 * Generals (fireline-round6-design.md, workstream C): everything of theirs on screen. The setup
 * fields, the General's button in a battle, its note in the selection panel, and How to play's panel.
 * Each is placed by one line between workstream C's markers in the file that shows it.
 */
import { generalHeld } from '../sim/prisoners';
import { guardsOf } from '../sim/bodyguard';
import { AIRLIFT_ENEMY_GAP, AIRLIFT_GATHER, AIRLIFT_UNITS, AMBUSH_DAMAGE, AMBUSH_SLOW, REYES_AMBUSH_TICKS } from '../sim/rules';
import { RENOWN_ASSASSIN, RENOWN_CITY, RENOWN_FEAR, RENOWN_GENERAL, RENOWN_STRUCTURE } from '../sim/rules';
import { DOCTRINE_COMMIT_TICKS, DOCTRINE_COMMITTED, DOCTRINE_RIVAL_SETBACK, GENERAL_RIVALS } from '../sim/rules';
import { postOn, postProblem, postShut } from '../sim/commandPost';
import {
  GENERAL_LINE_CUT_TICKS,
  GENERAL_POST_AURA_DAMAGE,
  GENERAL_POST_AURA_RANGE,
  GENERAL_POST_AURA_RELOAD,
  GENERAL_POST_REACH,
  GENERAL_POST_THROWN_HP,
  GENERAL_RADIO_RANGE,
} from '../sim/rules';
import { GENERAL_AI_BOX_MEMORY, GENERAL_GUARD_RANGE, GENERAL_GUARD_SHARE, GENERAL_GUARDS_FOIL } from '../sim/rules';
import { buildingSpecOf } from '../sim/specs';
import { PRISON_AI_WAIT, PRISON_ALONE_RANGE, PRISON_FREED_HP, PRISON_TAKE_RANGE } from '../sim/rules';
import { fieldGenerals, generalCooldown, generalOf } from '../sim/generals';
import {
  GENERAL_AURA_DAMAGE,
  GENERAL_AURA_RANGE,
  GENERAL_AURA_RELOAD,
  GENERAL_FACTION,
  GENERAL_IDS,
  GENERAL_REPLACE_TICKS,
  GENERALS,
  UNITS,
  type Faction,
  type GeneralId,
  type SkirmishSetup,
} from '../sim/rules';
import { maxHpOf } from '../sim/state';
import type { GameAction, GameState, Unit } from '../sim/types';
// heroes:F1. The field General's orders.
import { generalOrderCooldown, generalOrderProblem } from '../sim/generalOrders';
import {
  CHARGE_DAMAGE,
  CHARGE_SPEED,
  CHARGE_TAKEN,
  CHARGE_TICKS,
  GENERAL_ORDER_CD,
  GENERAL_ORDER_KINDS,
  GENERAL_ORDER_NAMES,
  GENERAL_ORDER_RANGE,
  HOLD_SPEED,
  HOLD_TAKEN,
  HOLD_TICKS,
  RALLY_HEAL,
  type GeneralOrderKind,
} from '../sim/rules';
import { keyFor } from '../lib/keymap';
// heroes:F2/F3. The field General's rank and morale.
import { generalRankOf, pendingPick, rankPickProblem } from '../sim/generalRank';
import { orderCooldownOf } from '../sim/generalOrders';
import {
  GENERAL_DIG_TAKEN,
  GENERAL_INSPIRING_DAMAGE,
  GENERAL_INSPIRING_RELOAD,
  GENERAL_IRON_TAKEN,
  GENERAL_OLD_HEAL,
  GENERAL_OLD_HEAL_TICKS,
  GENERAL_RANK_MERIT,
  GENERAL_STAFF_CD,
  GENERAL_STEADY_DECAY,
  GENERAL_TALENT_CHOICES,
  GENERAL_TALENT_NAMES,
  GENERAL_WAVER_RANGE,
  GENERAL_WAVER_RELOAD,
  GENERAL_WAVER_TICKS,
  GENERAL_WIDE_RANGE,
  type GeneralTalent,
} from '../sim/rules';
import { Button } from '../lib/Kit';
import {
  DOCTRINE_DOWN_RATE,
  DOCTRINE_FIRST_CHARGE,
  DOCTRINE_GROUND_RANGE,
  DOCTRINE_POWER,
  FEINT_PHANTOMS,
  IRON_COLUMN_REPAIR,
  IRON_COLUMN_REPAIR_TICKS,
  IRON_COLUMN_SPEED,
  IRON_COLUMN_TICKS,
  JAMMING_INTEL_SHARE,
  JAMMING_RELOAD,
  JAMMING_TICKS,
  LAST_STAND_TAKEN,
  LAST_STAND_TICKS,
  PHANTOM_TICKS,
  POWERS,
  type SupportPower,
} from '../sim/rules';
import { Label, ManualSection, bodySmall } from './ui';
import { DoctrineTalentsManual } from './DoctrineTalents';

const pct = (mul: number) => `${Math.round(Math.abs(1 - mul) * 100)}%`;
const seconds = (ticks: number) => Math.ceil(ticks / 10);

/** The setup's two fields: a doctrine General per seat, and Generals (the field General) off or on. */
export function GeneralsSetup({ value, set }: { value: SkirmishSetup; set: (patch: Partial<SkirmishSetup>) => void }) {
  const advanced = value.tech === 'advanced';
  const on = advanced && value.generals === true;
  const seats = Array.from({ length: value.sides }, (_, i) => i);
  const factionAt = (i: number): Faction => value.factions?.[i] ?? 'meridian';
  const pickAt = (i: number): GeneralId | null => {
    const g = value.generalPicks?.[i] ?? null;
    return g && GENERAL_FACTION[g] === factionAt(i) ? g : null;
  };
  const pick = (i: number, g: GeneralId | null) => set({ generalPicks: seats.map(j => (j === i ? g : pickAt(j))) });
  const label = (i: number) => (i === 0 ? 'You' : value.sides === 2 ? 'Computer' : `Computer ${i}`);
  return (
    <>
      <div className="fl-setup-field" data-testid="generals-doctrine">
        <Label>Doctrine General</Label>
        <div className="fl-gen-seats">
          {seats.map(i => {
            const chosen = pickAt(i);
            const own = GENERAL_IDS.filter(g => GENERAL_FACTION[g] === factionAt(i));
            return (
              <div key={i} className="fl-gen-seat">
                <span className="fl-gen-seat-name">{label(i)}</span>
                <div className="fl-seg" role="radiogroup" aria-label={`Doctrine General: ${label(i)}`}>
                  <button type="button" role="radio" aria-checked={chosen === null} data-testid={`general-${i}-none`} onClick={() => pick(i, null)}>
                    {i > 0 && on ? 'Any' : 'None'}
                  </button>
                  {own.map(g => (
                    <button key={g} type="button" role="radio" aria-checked={chosen === g} data-testid={`general-${i}-${g}`} title={GENERALS[g].blurb} onClick={() => pick(i, g)}>
                      {GENERALS[g].name.replace('General ', '')} ({GENERALS[g].doctrine})
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
        <p className="fl-setup-note" data-testid="generals-doctrine-note">
          {pickAt(0) ? `${GENERALS[pickAt(0)!].name}: ${GENERALS[pickAt(0)!].blurb}` : 'No doctrine for you: every price and rate as standard.'}
          {on ? (value.generalCommand ? ' With Generals on, a computer seat left on Any fights under one of its army\'s three, chosen by the seed.' : ' With Generals on, a computer seat left on Any fights under one of its army\'s first two, chosen by the seed (Marlow and Reyes join the draw with Generals\' command).') : ''}
        </p>
      </div>
      <GeneralCommandSetup value={value} set={set} />
      <div className="fl-setup-field" data-testid="generals-field">
        <Label>Generals</Label>
        <div className="fl-seg" role="radiogroup" aria-label="Generals">
          {[false, true].map(v => (
            <button
              key={v ? 'on' : 'off'}
              type="button"
              role="radio"
              aria-checked={!!value.generals === v}
              disabled={!advanced && v}
              data-testid={`generals-${v ? 'on' : 'off'}`}
              onClick={() => set({ generals: v })}
            >
              {v ? 'On' : 'Off'}
            </button>
          ))}
        </div>
        <p className="fl-setup-note">
          {!advanced
            ? 'Advanced tech only.'
            : on
              ? `Every side may field one General, trained at the Barracks once a Comms Uplink stands. Units within ${GENERAL_AURA_RANGE} tiles of it hit ${pct(GENERAL_AURA_DAMAGE)} harder and fire ${pct(GENERAL_AURA_RELOAD)} faster. Lose it and the doctrine counts at half until a replacement arrives. It gives three field orders, Hold the line, Charge and Rally, one every ${seconds(GENERAL_ORDER_CD)} seconds.`
              : 'No field Generals: the doctrine, if any, holds all battle.'}
        </p>
      </div>
      {/* heroes:F5. The command post, a sub-switch of Generals. */}
      <CommandPostSetup value={value} set={set} />
    </>
  );
}

/** heroes:F5. The setup's switch for the command post (commandPost.ts): with Generals on only. */
export function CommandPostSetup({ value, set }: { value: SkirmishSetup; set: (patch: Partial<SkirmishSetup>) => void }) {
  const usable = value.tech === 'advanced' && value.generals === true;
  const on = usable && value.commandPost === true;
  return (
    <div className="fl-setup-field" data-testid="generals-post">
      <Label>Command post</Label>
      <div className="fl-seg" role="radiogroup" aria-label="Command post">
        {[false, true].map(v => (
          <button
            key={v ? 'on' : 'off'}
            type="button"
            role="radio"
            aria-checked={on === v}
            disabled={!usable && v}
            data-testid={`generals-post-${v ? 'on' : 'off'}`}
            onClick={() => set({ commandPost: v })}
          >
            {v ? 'On' : 'Off'}
          </button>
        ))}
      </div>
      <p className="fl-setup-note">
        {!usable
          ? 'Turn Generals on first.'
          : on
            ? `A General may be posted in his Command Yard or a Comms Uplink: out of every fight, his aura reaching ${GENERAL_POST_AURA_RANGE} tiles at a lighter strength, his orders reaching every unit within ${GENERAL_RADIO_RANGE} tiles of a powered Uplink.`
            : 'Off: the General commands from the field only.'}
      </p>
    </div>
  );
}

/** What the General's button should do when pressed (or 0 is pressed): select it, or with it already the whole selection, centre on it. */
export function generalPress(s: GameState, selected: Set<number>): { select: Set<number> } | { centre: { x: number; y: number } } | null {
  const g = generalOf(s, 0);
  // heroes:F6. Held prisoner: the button shows where (prisoners.ts).
  const held = g ? undefined : generalHeld(s, 0);
  if (held) return { centre: { x: held.x, y: held.y } };
  if (!g) return null;
  if (selected.size === 1 && selected.has(g.id)) return { centre: { x: g.x, y: g.y } };
  return { select: new Set([g.id]) };
}

/** The General's button beside the hero and power bars: its health, or why there is none. Skirmish with Generals on only. */
export function GeneralButton({
  s,
  selected,
  onPress,
  lift = 0,
  inline = false,
  compact = false,
  onOrder,
  onRank,
}: {
  s: GameState;
  selected: Set<number>;
  onPress: () => void;
  /** heroes:F1. Gives a field order; with it, the inline bar shows the three order buttons. */
  onOrder?: (order: GeneralOrderKind) => void;
  /** heroes:F2. Takes a rank's pick; with it, the bar shows the two choices while one waits. */
  onRank?: (pick: GeneralTalent) => void;
  lift?: number;
  /** In the bar row beside the hero and power bars (round 6 integration), rather than in its own corner. */
  inline?: boolean;
  /** In a phone's one-line strip: the star, and the health bar or the wait for a replacement. */
  compact?: boolean;
}) {
  if (!fieldGenerals(s) || s.winner !== null) return null;
  const g = generalOf(s, 0);
  const p = s.players[0];
  const doctrine = p.general ? GENERALS[p.general] : null;
  const queued = p.queues.infantry.some(q => q.kind === 'general');
  const wait = generalCooldown(s, 0);
  // heroes:F6. Taken prisoner: where he is held, and what a replacement costs (prisoners.ts).
  const held = g ? undefined : generalHeld(s, 0);
  const prison = held ? s.buildings.find(b => b.id === held.prison) : undefined;
  let status: string;
  if (held && !queued) status = `Prisoner in their ${prison ? buildingSpecOf(s, prison).name : 'base'}: take or destroy it${wait > 0 ? '' : ', or train a replacement and give him up'}`;
  else if (g && g.posted !== undefined) status = postShut(s, 0) ?? 'At his command post';
  else if (g) status = doctrine ? `${doctrine.doctrine} doctrine at full strength` : 'Command aura';
  else if (queued) status = 'In training at the Barracks';
  else if (wait > 0) status = `Fallen: a replacement in ${seconds(wait)}s`;
  else if (p.generalLostAt !== undefined) status = 'Fallen: train a replacement';
  else status = 'Train one at the Barracks';
  // heroes:F2. His rank, beside the doctrine.
  const rank = g ? generalRankOf(s, 0) : 0;
  if (rank > 0) status = `Rank ${rank}: ${status}`;
  const hp = g ? Math.max(0, Math.min(1, g.hp / maxHpOf(g))) : 0;
  if (compact) {
    const short = g ? null : held && !queued ? 'Held' : queued ? 'Training' : wait > 0 ? `${seconds(wait)}s` : 'None';
    return (
      <button
        type="button"
        className="fl-genbtn fl-genbtn-compact"
        data-testid="general-button"
        data-selected={g && selected.has(g.id) ? '1' : '0'}
        data-fallen={!g && p.generalLostAt !== undefined ? '1' : '0'}
        data-prisoner={held ? '1' : '0'}
        data-ready={g ? '1' : '0'}
        disabled={!g && !held}
        aria-label={`${doctrine ? doctrine.name : 'General'}: ${g ? `${status}, health ${Math.round(hp * 100)}%` : status}`}
        title={g ? 'Select your General (0); press again to jump to it' : held ? `${status}. Press to see the prison.` : status}
        onClick={onPress}
      >
        <span className="fl-genbtn-star" aria-hidden="true">
          ★
        </span>
        {rank > 0 && (
          <small aria-hidden="true" data-testid="general-rank-compact">
            {rank}
          </small>
        )}
        {g ? (
          <span className="fl-genbtn-hp" aria-hidden="true">
            <span style={{ width: `${hp * 100}%` }} data-low={hp < 0.4 ? '1' : '0'} />
          </span>
        ) : (
          <small aria-hidden="true">{short}</small>
        )}
      </button>
    );
  }
  return (
    <div className={inline ? 'fl-genbar fl-genbar-inline' : 'fl-genbar'} style={lift && !inline ? { bottom: 10 + lift } : undefined}>
      {inline && (
        <span className="fl-d-dock-label" aria-hidden="true">
          General
        </span>
      )}
      <button
        type="button"
        className="fl-genbtn"
        data-testid="general-button"
        data-selected={g && selected.has(g.id) ? '1' : '0'}
        data-fallen={!g && p.generalLostAt !== undefined ? '1' : '0'}
        data-prisoner={held ? '1' : '0'}
        data-ready={g ? '1' : '0'}
        disabled={!g && !held}
        title={g ? 'Select your General (0); press again to jump to it' : held ? `${status}. Press to see the prison.` : status}
        onClick={onPress}
      >
        <span className="fl-genbtn-star" aria-hidden="true">
          ★
        </span>
        <span className="fl-genbtn-info">
          <strong>
            {doctrine ? doctrine.name : 'General'} <kbd>0</kbd>
          </strong>
          <span>{status}</span>
          {g && (
            <span className="fl-genbtn-hp" aria-label={`Health ${Math.round(hp * 100)}%`}>
              <span style={{ width: `${hp * 100}%` }} data-low={hp < 0.4 ? '1' : '0'} />
            </span>
          )}
          {!g && p.generalLostAt !== undefined && doctrine && <span className="fl-genbtn-half">Doctrine at half strength</span>}
        </span>
      </button>
      {g && onOrder && <OrderButtons s={s} onOrder={onOrder} />}
      {g && onRank && <RankPicks s={s} onPick={onRank} />}
    </div>
  );
}

/** The selection panel's note when a General is selected: what its aura does, and (heroes:F1) his three orders. */
export function GeneralNote({ units, state, dispatch }: { units: Unit[]; state?: GameState; dispatch?: (a: GameAction) => boolean }) {
  if (!units.some(u => u.kind === 'general')) return null;
  return (
    <>
      <p className="fl-gen-note" data-testid="general-note">
        Command aura: your units within {GENERAL_AURA_RANGE} tiles hit {pct(GENERAL_AURA_DAMAGE)} harder and fire {pct(GENERAL_AURA_RELOAD)} faster. Two auras do not add up.
      </p>
      {state && dispatch && fieldGenerals(state) && units.some(u => u.kind === 'general' && u.owner === 0) && (
        <>
          <OrderButtons s={state} onOrder={order => dispatch({ type: 'generalOrder', order })} panel />
          {/* heroes:F2. His rank, his merit toward the next, his talents and any pick waiting. */}
          <RankLine s={state} />
          <RankPicks s={state} onPick={pick => dispatch({ type: 'generalRank', pick })} panel />
        </>
      )}
      {/* heroes:F5. The command post (commandPost.ts). */}
      {state && dispatch && postOn(state) && units.some(u => u.kind === 'general' && u.owner === 0) && <PostButton s={state} onPost={building => dispatch({ type: 'generalPost', building })} />}
      {/* heroes:F4. His guards (bodyguard.ts). */}
      {state && fieldGenerals(state) && <GuardLine s={state} units={units} />}
    </>
  );
}

/** heroes:F5. Take the post (his nearest Command Yard or Uplink in reach) or leave it, with the post's state and the reason when he cannot. */
export function PostButton({ s, onPost }: { s: GameState; onPost: (building: number | undefined) => void }) {
  const g = generalOf(s, 0);
  if (!g) return null;
  const posted = g.posted !== undefined;
  const why = postProblem(s, 0, posted ? 0 : undefined);
  const b = posted ? s.buildings.find(x => x.id === g.posted) : undefined;
  const shut = posted ? postShut(s, 0) : null;
  return (
    <div className="fl-genorders fl-genorders-panel" data-testid="general-post" data-posted={posted ? '1' : '0'}>
      <Button
        size="small"
        className="fl-genorder"
        data-testid="general-post-button"
        disabled={why !== null}
        disabledReason={why ?? undefined}
        onClick={() => onPost(posted ? 0 : undefined)}
      >
        {posted ? 'Leave post' : 'Take post'}
      </Button>
      <span className="fl-genorders-state" data-testid="general-post-state">
        {posted
          ? `Posted in the ${b ? buildingSpecOf(s, b).name : 'post'}: ${shut ?? `aura ${GENERAL_POST_AURA_RANGE} tiles, radio ${GENERAL_RADIO_RANGE} tiles round each powered Uplink`}.`
          : `In his Command Yard or an Uplink he is out of the fight, with a wider, lighter aura.`}
      </span>
    </div>
  );
}

/** heroes:F4. How many guards stand round the selected General, and what they do. */
export function GuardLine({ s, units }: { s: GameState; units: Unit[] }) {
  const g = units.find(u => u.kind === 'general');
  const live = g ? s.units.find(u => u.id === g.id) : undefined;
  if (!live) return null;
  const n = guardsOf(s, live).length;
  const own = live.owner === 0;
  return (
    <p className="fl-gen-note" data-testid="general-guards" data-guards={n}>
      <strong>Guards: {n}.</strong>{' '}
      {n === 0
        ? own
          ? `Put him in a formation (a box guards him best): squad members within ${GENERAL_GUARD_RANGE} tiles take ${Math.round(GENERAL_GUARD_SHARE * 100)}% of each hit on him.`
          : 'No guards round him.'
        : `They take ${Math.round(GENERAL_GUARD_SHARE * 100)}% of each hit on him.${n >= GENERAL_GUARDS_FOIL ? ' No Spy can reach him.' : ` With ${GENERAL_GUARDS_FOIL}, no Spy can reach him.`}`}
    </p>
  );
}

// heroes:F1 begin. The field General's orders on screen (fireline-heroes-design.md §4 F1).

/** What each order does, in a line, with the numbers from rules.ts. */
export const ORDER_BLURBS: Record<GeneralOrderKind, string> = {
  hold: `${seconds(HOLD_TICKS)}s: ${pct(HOLD_TAKEN)} less damage taken, never pinned down, at ${Math.round(HOLD_SPEED * 100)}% speed.`,
  charge: `${seconds(CHARGE_TICKS)}s: ${pct(CHARGE_SPEED)} faster, ${pct(CHARGE_DAMAGE)} more damage dealt and ${pct(CHARGE_TAKEN)} more taken.`,
  rally: `At once: suppression cleared, infantry healed by ${Math.round(RALLY_HEAL * 100)}% of their health.`,
};
const ORDER_SHORT: Record<GeneralOrderKind, string> = { hold: 'Hold', charge: 'Charge', rally: 'Rally' };
const ORDER_KEY: Record<GeneralOrderKind, string> = { hold: 'genHold', charge: 'genCharge', rally: 'genRally' };

/** The three order buttons: one shared cooldown, the reason shown as text when they wait. */
export function OrderButtons({ s, onOrder, panel = false }: { s: GameState; onOrder: (order: GeneralOrderKind) => void; panel?: boolean }) {
  const why = generalOrderProblem(s, 0, 'hold');
  const wait = generalOrderCooldown(s, 0);
  const last = s.players[0]?.fieldOrder;
  return (
    <div className={panel ? 'fl-genorders fl-genorders-panel' : 'fl-genorders'} data-testid={panel ? 'general-orders-panel' : 'general-orders'} role="group" aria-label="General's orders">
      <div className="fl-genorders-row">
        {GENERAL_ORDER_KINDS.map(k => (
          <Button
            key={k}
            size="small"
            className="fl-genorder"
            data-testid={`general-order-${k}`}
            data-order={k}
            disabled={why !== null}
            title={`${GENERAL_ORDER_NAMES[k]} (${keyFor(ORDER_KEY[k])}): ${ORDER_BLURBS[k]}`}
            aria-label={`${GENERAL_ORDER_NAMES[k]}: ${ORDER_BLURBS[k]}`}
            onClick={() => onOrder(k)}
          >
            {ORDER_SHORT[k]} <kbd>{keyFor(ORDER_KEY[k])}</kbd>
          </Button>
        ))}
      </div>
      <span className="fl-genorders-state" data-testid="general-orders-state">
        {why === null
          ? `Orders ready: units within ${GENERAL_ORDER_RANGE} tiles`
          : wait > 0 && last
            ? `${GENERAL_ORDER_NAMES[last.kind]} given; next order in ${seconds(wait)}s`
            : why}
      </span>
    </div>
  );
}
// heroes:F1 end.

// heroes:F2 begin. The field General's rank on screen (fireline-heroes-design.md §4 F2).

/** What each talent does, in a line, with the numbers from rules.ts. */
export const TALENT_BLURBS: Record<GeneralTalent, string> = {
  wide: `His aura reaches ${GENERAL_WIDE_RANGE} tiles, not ${GENERAL_AURA_RANGE}.`,
  iron: `He takes ${pct(GENERAL_IRON_TAKEN)} less damage.`,
  staff: `His orders come every ${seconds(GENERAL_STAFF_CD)} seconds, not ${seconds(GENERAL_ORDER_CD)}.`,
  dig: `Your units in his aura take ${pct(GENERAL_DIG_TAKEN)} less damage while they are not on the move.`,
  inspiring: `His aura gives ${pct(GENERAL_INSPIRING_DAMAGE)} more damage and ${pct(GENERAL_INSPIRING_RELOAD)} faster fire, not ${pct(GENERAL_AURA_DAMAGE)}.`,
  old: `He mends ${Math.round(GENERAL_OLD_HEAL * 100)}% of his health every ${seconds(GENERAL_OLD_HEAL_TICKS)} seconds, and kills in his aura count twice toward veterancy.`,
};

/** His rank, merit toward the next rank, and the talents taken. */
export function RankLine({ s }: { s: GameState }) {
  if (!fieldGenerals(s) || !generalOf(s, 0)) return null;
  const p = s.players[0];
  const merit = p.generalMerit ?? 0;
  const rank = generalRankOf(s, 0);
  const nextAt = GENERAL_RANK_MERIT[rank];
  const talents = p.generalTalents ?? [];
  return (
    <p className="fl-gen-note" data-testid="general-rank" data-rank={rank}>
      <strong>Rank {rank}</strong>
      {nextAt !== undefined ? `: merit ${merit} of ${nextAt} for rank ${rank + 1}` : `: merit ${merit}, the highest rank`}
      {talents.length > 0 ? `. ${talents.map(t => GENERAL_TALENT_NAMES[t]).join(', ')}.` : '.'} Orders every {seconds(orderCooldownOf(s, 0))}s.
    </p>
  );
}

/** The two choices at a rank reached, while one waits. */
export function RankPicks({ s, onPick, panel = false }: { s: GameState; onPick: (pick: GeneralTalent) => void; panel?: boolean }) {
  const pair = pendingPick(s, 0);
  if (!pair) return null;
  const rank = (s.players[0].generalTalents?.length ?? 0) + 1;
  return (
    <div className={panel ? 'fl-genorders fl-genorders-panel' : 'fl-genorders'} data-testid={panel ? 'general-rank-picks-panel' : 'general-rank-picks'} role="group" aria-label={`General's rank ${rank}: choose one`}>
      <span className="fl-genorders-state">Rank {rank}: choose one</span>
      <div className="fl-genorders-row">
        {pair.map(t => (
          <Button
            key={t}
            size="small"
            className="fl-genorder"
            data-testid={`general-rank-${t}`}
            disabled={rankPickProblem(s, 0, t) !== null}
            title={`${GENERAL_TALENT_NAMES[t]}: ${TALENT_BLURBS[t]}`}
            aria-label={`${GENERAL_TALENT_NAMES[t]}: ${TALENT_BLURBS[t]}`}
            onClick={() => onPick(t)}
          >
            {GENERAL_TALENT_NAMES[t]}
          </Button>
        ))}
      </div>
    </div>
  );
}
// heroes:F2 end.

/** How to play: Generals. */
export function GeneralsPanel() {
  return (
    <ManualSection title="Generals">
      <ul style={{ ...bodySmall, margin: 0, paddingLeft: '1.2rem', display: 'flex', flexDirection: 'column', gap: 6 }}>
        <li>
          In a skirmish each side may fight under a doctrine General, chosen in the setup: one of its army&apos;s three. Each changes a few
          prices and rates for that side alone.
        </li>
        {GENERAL_IDS.map(g => (
          <li key={g}>
            <strong>
              {GENERALS[g].name} ({GENERALS[g].doctrine})
            </strong>
            : {GENERALS[g].blurb}
          </li>
        ))}
        <li>
          With <strong>Generals</strong> on (advanced tech), every side may also field one General unit ({UNITS.general.cost} credits, at the
          Barracks once a Comms Uplink stands). Your units within {GENERAL_AURA_RANGE} tiles of it hit {pct(GENERAL_AURA_DAMAGE)} harder and
          fire {pct(GENERAL_AURA_RELOAD)} faster; two Generals&apos; auras do not add up. Press <kbd>0</kbd> to select yours, twice to jump to it.
        </li>
        <DoctrineSignatures />
        {/* heroes:D2 and D3. Doctrine talents and the computer's style. */}
        <DoctrineTalentsManual />
        {/* heroes:D4. Rivalries and intercepted orders (rivals.ts). */}
        <li data-testid="doctrine-rivals-help">
          <strong>Rivals.</strong> With Generals&apos; command on,{' '}
          {[...new Set(GENERAL_IDS.map(g => [g, GENERAL_RIVALS[g]].sort().join('|')))].map((pair, i, all) => {
            const [a, b] = pair.split('|') as GeneralId[];
            return (
              <span key={pair}>
                {GENERALS[a].name.replace('General ', '')} and {GENERALS[b].name.replace('General ', '')}
                {i < all.length - 2 ? ', ' : i === all.length - 2 ? ' and ' : ''}
              </span>
            );
          })}{' '}
          are old rivals: kill your rival&apos;s field General and your signature power is ready at once, and theirs is set back{' '}
          {seconds(DOCTRINE_RIVAL_SETBACK)} seconds. The computer commits its aimed powers ({DOCTRINE_COMMITTED.map(p => POWERS[p].name).join(', ')}){' '}
          {seconds(DOCTRINE_COMMIT_TICKS)} seconds ahead: a working Intelligence Centre of yours reads the order, marks the point on the map
          and says what is coming, and a Feint read so is known for one: its phantoms fool nobody who read it.
        </li>
        <li>
          If your General falls, its aura goes with it and your doctrine counts at half strength until a replacement arrives. A replacement
          may be trained {seconds(GENERAL_REPLACE_TICKS)} seconds after the fall. The computer keeps its General behind its attack and pulls it
          back when it is badly hurt.
        </li>
        {/* heroes:F1. The field General's orders. */}
        <li>
          Your General gives <strong>field orders</strong> to your ground units within {GENERAL_ORDER_RANGE} tiles of him, himself included,
          one at a time: after any order the next waits {seconds(GENERAL_ORDER_CD)} seconds. <strong>Hold the line</strong> (<kbd>[</kbd>):{' '}
          {ORDER_BLURBS.hold} <strong>Charge</strong> (<kbd>]</kbd>): {ORDER_BLURBS.charge} <strong>Rally</strong> (<kbd>\</kbd>):{' '}
          {ORDER_BLURBS.rally} The buttons are beside his button and in the selection panel; the keys can be moved in the key settings.
        </li>
        <li>
          Anyone who can see a General when he gives an order hears it. The computer charges when its attack meets yours, holds when it is
          outnumbered at home, rallies a battered wave, and answers a Charge it sees with Hold the line.
        </li>
        {/* heroes:F2. Rank and a choice. */}
        <li data-testid="general-rank-help">
          Your General earns <strong>merit</strong>: the price of every enemy unit killed by your units inside his aura. At{' '}
          {GENERAL_RANK_MERIT.join(', ').replace(/, (?=[^,]*$)/, ' and ')} merit he reaches ranks one to three, and at each you choose one of
          two (on his button and in the selection panel):
          <ul style={{ margin: '4px 0 0', paddingLeft: '1.1rem' }}>
            {GENERAL_TALENT_CHOICES.map(([a, b], i) => (
              <li key={a}>
                Rank {i + 1}: <strong>{GENERAL_TALENT_NAMES[a]}</strong> ({TALENT_BLURBS[a]}) or <strong>{GENERAL_TALENT_NAMES[b]}</strong> (
                {TALENT_BLURBS[b]})
              </li>
            ))}
          </ul>
          His rank and choices are lost when he falls: a replacement starts again. The computer chooses by its character, and its Spy goes
          first for a General of rank two or more.
        </li>
        {/* heroes:F3. Morale. */}
        <li data-testid="general-morale-help">
          <strong>Morale.</strong> Inside his aura, suppression wears off {GENERAL_STEADY_DECAY} times as fast. When a General falls, his
          ground units within {GENERAL_WAVER_RANGE} tiles <strong>waver</strong> for {seconds(GENERAL_WAVER_TICKS)} seconds: they fire{' '}
          {pct(GENERAL_WAVER_RELOAD)} slower, and with Infantry Command his infantry are pinned down. A replacement&apos;s Rally ends it. The
          computer pulls back a wavering wave, and turns its fire on an enemy General in reach.
        </li>
        {/* heroes:F4. The bodyguard (bodyguard.ts). */}
        <li data-testid="general-guard-help">
          <strong>The bodyguard.</strong> Put your General in a formation with his men (a box keeps them all round him): every member of
          his squad within {GENERAL_GUARD_RANGE} tiles of him is a guard, and between them the guards take{' '}
          {Math.round(GENERAL_GUARD_SHARE * 100)}% of each hit on him. With {GENERAL_GUARDS_FOIL} guards or more a Spy&apos;s knife fails: the
          Spy&apos;s Infiltrate is spent and his cover blown, and a shield shows beside the General. The computer boxes its General for{' '}
          {seconds(GENERAL_AI_BOX_MEMORY) / 60} minutes after it sees one of your Spies, and its own Spy leaves a boxed General alone.
        </li>
        {/* heroes:D5. Renown in Grand War (renown.ts). */}
        <li data-testid="general-renown-help">
          <strong>Renown</strong> (Grand War with Generals on). Each power earns renown: {RENOWN_STRUCTURE} for an enemy structure destroyed,{' '}
          {RENOWN_CITY} for a city destroyed or a town taken, {RENOWN_GENERAL} for an enemy General killed or taken prisoner. A Spy&apos;s
          assassination earns nothing and costs {RENOWN_ASSASSIN}. At {RENOWN_FEAR} every weaker power fears you (&ldquo;They fear General
          Voss&rdquo;): it wants war on you less and sooner takes your ceasefires and trade pacts. A war begun before renown keeps none.
        </li>
        {/* heroes:F5. The command post (commandPost.ts). */}
        <li data-testid="general-post-help">
          <strong>Command post</strong> (a setup switch beside Generals). Standing within {GENERAL_POST_REACH} tiles of your Command Yard or a
          Comms Uplink, your General may take his post there (Take post in the selection panel). Inside he is out of the fight: nothing can
          shoot him and no Spy can knife him. His aura reaches {GENERAL_POST_AURA_RANGE} tiles from the post, but lighter (
          {pct(GENERAL_POST_AURA_DAMAGE)} more damage, {pct(GENERAL_POST_AURA_RELOAD)} faster fire), and his orders reach every ground unit
          within {GENERAL_RADIO_RANGE} tiles of one of your Uplinks while you have power. A blackout or low power shuts the post, and an enemy
          Spy in your Command Yard or an Uplink cuts the line for {seconds(GENERAL_LINE_CUT_TICKS)} seconds: shut, he gives no aura and no
          orders. If the post is destroyed or taken he is thrown out at {Math.round(GENERAL_POST_THROWN_HP * 100)}% health at most. Any order
          brings him out. The post&apos;s flag shows to anyone who sees the structure. The computer posts its General while no attack of its is
          out, and sends its Spy at an enemy post it sees.
        </li>
        {/* heroes:F6. Captured, not killed (prisoners.ts). */}
        <li>
          A General who falls within {PRISON_TAKE_RANGE} tiles of enemy infantry with none of your units within {PRISON_ALONE_RANGE} tiles is{' '}
          <strong>taken prisoner</strong>, not killed. He is held in the captor&apos;s nearest Barracks or Command Yard (marked PRISONER) and
          talks: their Spies&apos; listening posts in your base are found, and the computer&apos;s next attack is shown. Take or destroy that
          structure, or send a Commando to attack it (he gets in and brings him out), and he walks free at{' '}
          {Math.round(PRISON_FREED_HP * 100)}% health and takes command again. Training a replacement gives him up. The computer raids the
          prison, or sends its Commando, and trains a replacement only {seconds(PRISON_AI_WAIT) / 60} minutes after he was taken.
        </li>
      </ul>
    </ManualSection>
  );
}

// ---- Doctrine Generals' command (fireline-heroes-design.md §5, D1; src/sim/doctrine.ts) -----------

/** A signature power in a sentence, its numbers drawn from the constants. */
export function doctrineBlurb(p: SupportPower): string {
  switch (p) {
    case 'laststand':
      return `For ${seconds(LAST_STAND_TICKS)} seconds your units and structures on your own ground (within ${DOCTRINE_GROUND_RANGE} tiles of one of your structures) take ${pct(LAST_STAND_TAKEN)} less damage.`;
    case 'ironcolumn':
      return `For ${seconds(IRON_COLUMN_TICKS)} seconds your vehicles move ${pct(IRON_COLUMN_SPEED)} faster and mend ${Math.round(IRON_COLUMN_REPAIR * 100)}% of their health every ${IRON_COLUMN_REPAIR_TICKS / 10 === 1 ? 'second' : `${IRON_COLUMN_REPAIR_TICKS / 10} seconds`}.`;
    case 'feint':
      return `${FEINT_PHANTOMS} phantom tanks march on the point you click and set off the enemy's alert near its base. They fire no shot, fade on contact or after ${seconds(PHANTOM_TICKS)} seconds, and count for nothing. An enemy Spy or working Intelligence Centre in reach sees through them.`;
    case 'jamming':
      return `The enemy nearest the point you click loses its radar and recon for ${seconds(JAMMING_TICKS)} seconds, and its anti-air within ${POWERS.jamming.radius} tiles of the point reloads ${JAMMING_RELOAD} times slower. A working Intelligence Centre halves both (${seconds(Math.round(JAMMING_TICKS * JAMMING_INTEL_SHARE))} seconds).`;
    // heroes:D6.
    case 'airlift':
      return `Up to ${AIRLIFT_UNITS} of your fighting troops within ${AIRLIFT_GATHER} tiles of your base are flown at once to open ground you have scouted, no nearer than ${AIRLIFT_ENEMY_GAP} tiles to an enemy structure.`;
    case 'ambush':
      return `For ${seconds(REYES_AMBUSH_TICKS)} seconds your infantry within ${POWERS.ambush.radius} tiles of the point deal ${pct(AMBUSH_DAMAGE)} more damage and enemy ground units there move at ${Math.round(AMBUSH_SLOW * 100)}% speed. The enemy is not told; its Spy or working Intelligence Centre in reach finds it, and its units then pass unslowed.`;
    default:
      return POWERS[p].blurb;
  }
}

/** The setup's checkbox for the doctrine Generals' command: each General's signature power. */
export function GeneralCommandSetup({ value, set }: { value: SkirmishSetup; set: (patch: Partial<SkirmishSetup>) => void }) {
  const advanced = value.tech === 'advanced';
  const any = value.generals === true || (value.generalPicks ?? []).some(g => g !== null);
  const usable = advanced && any;
  const on = usable && value.generalCommand === true;
  return (
    <div className="fl-setup-field" data-testid="generals-command">
      <Label>Generals&apos; command</Label>
      <div className="fl-seg" role="radiogroup" aria-label="Generals' command: signature powers">
        {[false, true].map(v => (
          <button
            key={v ? 'on' : 'off'}
            type="button"
            role="radio"
            aria-checked={on === v}
            disabled={!usable && v}
            data-testid={`generals-command-${v ? 'on' : 'off'}`}
            onClick={() => set({ generalCommand: v })}
          >
            {v ? 'On' : 'Off'}
          </button>
        ))}
      </div>
      <p className="fl-setup-note">
        {!advanced
          ? 'Advanced tech only.'
          : !any
            ? 'Pick a doctrine General for a seat, or turn Generals on, to give it a signature power.'
            : on
              ? `Each side under a doctrine General holds its signature power, first ready after ${seconds(DOCTRINE_FIRST_CHARGE) / 60} minutes and charging at half speed while its field General is down. The computer uses its own.`
              : 'Off: the doctrines change prices and rates only.'}
      </p>
    </div>
  );
}

/** How to play: each General's signature power, behind the Generals' command. */
export function DoctrineSignatures() {
  return (
    <li data-testid="doctrine-signatures">
      With <strong>Generals&apos; command</strong> on, each doctrine General brings a signature power to your power bar, first ready after{' '}
      {seconds(DOCTRINE_FIRST_CHARGE) / 60} minutes and charging at {pct(1 - DOCTRINE_DOWN_RATE)} speed while your field General is down. Each is
      announced under the General&apos;s name.
      <ul style={{ margin: '4px 0 0', paddingLeft: '1.1rem' }}>
        {GENERAL_IDS.map(g => (
          <li key={g}>
            <strong>
              {GENERALS[g].name}, {POWERS[DOCTRINE_POWER[g]].name}
            </strong>
            : {doctrineBlurb(DOCTRINE_POWER[g])}
          </li>
        ))}
      </ul>
    </li>
  );
}
