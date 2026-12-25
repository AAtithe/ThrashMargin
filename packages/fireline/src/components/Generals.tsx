/**
 * Generals (fireline-round6-design.md, workstream C): everything of theirs on screen. The setup
 * fields, the General's button in a battle, its note in the selection panel, and How to play's panel.
 * Each is placed by one line between workstream C's markers in the file that shows it.
 */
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
          {on ? ' With Generals on, a computer seat left on Any fights under one of its army\'s two, chosen by the seed.' : ''}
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
    </>
  );
}

/** What the General's button should do when pressed (or 0 is pressed): select it, or with it already the whole selection, centre on it. */
export function generalPress(s: GameState, selected: Set<number>): { select: Set<number> } | { centre: { x: number; y: number } } | null {
  const g = generalOf(s, 0);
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
}: {
  s: GameState;
  selected: Set<number>;
  onPress: () => void;
  /** heroes:F1. Gives a field order; with it, the inline bar shows the three order buttons. */
  onOrder?: (order: GeneralOrderKind) => void;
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
  let status: string;
  if (g) status = doctrine ? `${doctrine.doctrine} doctrine at full strength` : 'Command aura';
  else if (queued) status = 'In training at the Barracks';
  else if (wait > 0) status = `Fallen: a replacement in ${seconds(wait)}s`;
  else if (p.generalLostAt !== undefined) status = 'Fallen: train a replacement';
  else status = 'Train one at the Barracks';
  const hp = g ? Math.max(0, Math.min(1, g.hp / maxHpOf(g))) : 0;
  if (compact) {
    const short = g ? null : queued ? 'Training' : wait > 0 ? `${seconds(wait)}s` : 'None';
    return (
      <button
        type="button"
        className="fl-genbtn fl-genbtn-compact"
        data-testid="general-button"
        data-selected={g && selected.has(g.id) ? '1' : '0'}
        data-fallen={!g && p.generalLostAt !== undefined ? '1' : '0'}
        data-ready={g ? '1' : '0'}
        disabled={!g}
        aria-label={`${doctrine ? doctrine.name : 'General'}: ${g ? `${status}, health ${Math.round(hp * 100)}%` : status}`}
        title={g ? 'Select your General (0); press again to jump to it' : status}
        onClick={onPress}
      >
        <span className="fl-genbtn-star" aria-hidden="true">
          ★
        </span>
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
        data-ready={g ? '1' : '0'}
        disabled={!g}
        title={g ? 'Select your General (0); press again to jump to it' : status}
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
        <OrderButtons s={state} onOrder={order => dispatch({ type: 'generalOrder', order })} panel />
      )}
    </>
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

/** How to play: Generals. */
export function GeneralsPanel() {
  return (
    <ManualSection title="Generals">
      <ul style={{ ...bodySmall, margin: 0, paddingLeft: '1.2rem', display: 'flex', flexDirection: 'column', gap: 6 }}>
        <li>
          In a skirmish each side may fight under a doctrine General, chosen in the setup: one of its army&apos;s two. Each changes a few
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
