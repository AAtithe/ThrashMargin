/**
 * The army's side of the panels (sim/armies.ts, Story and Free play): a company's captain, rank,
 * record, stance and escort, and its last battles; and the Condotte page's contracts read as
 * missions (employer, enemy, where, pay, the swift bonus and the dates). In Classic, where armies are
 * off, `ArmyBlock` draws nothing and `ContractMissions` only the progress bars it always had.
 */
import { useState } from 'react';
import { RANKS, STANCES, STANCE_IDS, SWIFT_BONUS, TRAITS, armiesOn, nextRank, rankOf, swiftBonus } from '../sim/armies';
import { CITY, POWER_NAMES, shortDate } from '../sim/content';
import { contractPay } from '../sim/contracts';
import type { Contract, GameAction, GameState, Unit } from '../sim/types';
import { BattleCard, BattleStrip } from './BattleReport';
import { Icon } from './icons';
import { Bar, Btn, Empty, Section, Stat, d } from './ui';

type Act = (a: GameAction) => void;
type Why = (a: GameAction) => string | null;

/** A rank's chevrons: filled for each one held, the rest as outlines, so four always show. */
export function Chevrons({ n, label }: { n: number; label?: string }) {
  return (
    <svg className="hn-chevrons" width={54} height={18} viewBox="0 0 54 18" role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true} focusable="false">
      {[0, 1, 2, 3].map(i => (
        <path key={i} d={`M${2 + i * 13} 5L${7.5 + i * 13} 13L${13 + i * 13} 5`} className={i < n ? 'is-on' : 'is-off'} />
      ))}
    </svg>
  );
}

/** Captain, rank, record, stance, escort and recent battles: the top of a company's page. */
export function ArmyBlock({ s, act, why, u }: { s: GameState; act: Act; why: Why; u: Unit }) {
  const [open, setOpen] = useState<string | null>(null);
  if (!armiesOn(s) || u.kind !== 'company') return null;
  const rank = rankOf(u.veterancy);
  const next = nextRank(u.veterancy);
  const rec = u.record;
  const trait = u.captain ? TRAITS[u.captain.trait] : null;
  const stance = u.stance ?? 'steady';
  const trains = u.at ? s.units.filter(t => t.owner === 'player' && t.kind === 'mule' && t.at === u.at) : [];
  const escorting = u.task.kind === 'escort' ? s.units.find(t => t.id === (u.task as { unitId: string }).unitId) : undefined;
  const battles = (s.battles ?? []).filter(b => b.unitId === u.id).slice(0, 5);
  return (
    <>
      <Section title="Captain and rank" icon="company">
        <div className="hn-army-captain">
          <div>
            <div className="hn-army-name">{u.captain ? `Captain ${u.captain.name}` : 'No captain yet'}</div>
            {trait && <div className="hn-army-trait"><strong>{trait.name}.</strong> {trait.blurb}</div>}
          </div>
          <div className="hn-army-rank">
            <Chevrons n={rank.chevrons} label={`${rank.name}, ${rank.chevrons} of ${RANKS.length - 1} chevrons`} />
            <span className="hn-army-rank-name">{rank.name}</span>
          </div>
        </div>
        <Stat label="Veterancy" value={`${Math.round(u.veterancy * 100)} of 100`} />
        {next && (
          <>
            <div style={{ margin: '0.15rem 0 0.1rem' }}><Bar have={u.veterancy - rank.from} need={next.from - rank.from} /></div>
            <p className="hn-soft hn-army-small">{next.name} at {Math.round(next.from * 100)}. Veterans count for up to half again in strength.</p>
          </>
        )}
        {rec && (
          <div className="hn-army-record" aria-label="The company's record">
            <span><strong>{rec.won}</strong> won</span>
            <span><strong>{rec.lost}</strong> lost</span>
            <span><strong>{rec.withdrawn}</strong> declined</span>
            <span><strong>{rec.contracts}</strong> condotte</span>
            <span><strong>{rec.brigands}</strong> bands beaten</span>
            <span><strong>{d(rec.loot)}</strong> taken</span>
          </div>
        )}
      </Section>

      <Section title="Stance" icon="condotte">
        <div className="hn-army-stances" role="group" aria-label="Stance">
          {STANCE_IDS.map(id => {
            const a: GameAction = { type: 'STANCE', unitId: u.id, stance: id };
            const on = stance === id;
            return (
              <Btn key={id} id={`hn-stance-${id}`} aria-pressed={on} tone={on ? 'primary' : 'default'}
                disabled={!on && !!why(a)} disabledReason={!on ? why(a) ?? undefined : undefined} onClick={() => { if (!on) act(a); }}>
                {STANCES[id].name}
              </Btn>
            );
          })}
        </div>
        <p className="hn-soft hn-army-small">{STANCES[stance].blurb}</p>
      </Section>

      <Section title="Escort" icon="mule">
        {escorting ? (
          <>
            <p className="hn-soft hn-army-small">Riding with {escorting.name}. Brigands who fall on it meet the company, and a beaten band pays for its trouble.</p>
            <Btn onClick={() => act({ type: 'ESCORT', unitId: u.id, trainId: null })}>Stop escorting</Btn>
          </>
        ) : (
          <>
            {trains.length === 0 && <Empty>No mule train of yours stands here to escort.</Empty>}
            <div className="hn-row" style={{ flexWrap: 'wrap', gap: '0.4rem' }}>
              {trains.map(t => {
                const a: GameAction = { type: 'ESCORT', unitId: u.id, trainId: t.id };
                const r = why(a);
                return (
                  <Btn key={t.id} disabled={!!r} disabledReason={r ?? undefined} onClick={() => act(a)}>
                    <Icon name="mule" size={16} />Escort {t.name}
                  </Btn>
                );
              })}
            </div>
            <p className="hn-soft hn-army-small">An escorted train is the company's to defend: brigands fight the company, not the drovers. A patrolling company hunts the worst band on the roads out of its city now and then, for a bounty.</p>
          </>
        )}
      </Section>

      <Section title="Battles" icon="chronicle">
        {battles.length === 0 && <Empty>None yet.</Empty>}
        <ul className="hn-army-battles">
          {battles.map(b => (
            <li key={b.id}>
              <button type="button" className="kit-btn kit-btn--small nr-btn hn-army-battle-btn" aria-expanded={open === b.id}
                onClick={() => setOpen(o => (o === b.id ? null : b.id))}>
                <span className="hn-entry-date">{shortDate(b.day)}</span>
                <BattleStrip b={b} />
              </button>
              {open === b.id && <BattleCard b={b} s={s} />}
            </li>
          ))}
        </ul>
      </Section>
    </>
  );
}

function enemyOf(c: Contract): string {
  if (!c.enemy) return c.kind === 'garrison' ? 'raiders, now and then' : 'the enemy';
  return POWER_NAMES[c.enemy] ?? c.enemy;
}

/**
 * The house's contracts as missions: who pays, against whom, where, for how much, by when; a
 * campaign's swift bonus and its day; who holds it and in what stance. Classic shows the bars alone.
 */
export function ContractMissions({ s, mine, onSelectUnit, onSelectCity }: {
  s: GameState;
  mine: Contract[];
  onSelectUnit: (id: string) => void;
  onSelectCity: (id: string) => void;
}) {
  if (!armiesOn(s)) return <>{mine.map(c => <div key={c.id} style={{ margin: '0.3rem 0' }}><Bar have={c.progress} need={c.needed} /></div>)}</>;
  return (
    <div className="hn-missions">
      {mine.map(c => {
        const u = s.units.find(x => x.id === c.unitId);
        const swift = swiftBonus(s, c);
        const there = u?.at === c.city;
        return (
          <div key={c.id} className="hn-card hn-mission" data-contract={c.id}>
            <div className="hn-mission-head">
              <Icon name="condotte" size={20} />
              <span className="hn-mission-title">{c.kind === 'garrison' ? 'Garrison' : 'Campaign'} at {CITY[c.city]?.name ?? c.city}</span>
            </div>
            <dl className="hn-mission-dl">
              <div><dt>Employer</dt><dd>{POWER_NAMES[c.employer] ?? c.employer}</dd></div>
              <div><dt>Against</dt><dd>{enemyOf(c)}</dd></div>
              <div><dt>Pay</dt><dd>{u ? `${d(contractPay(c, u))} a day` : `${d(c.pay)} a day`}</dd></div>
              <div><dt>Bonus</dt><dd>{d(c.bonus)}{c.kind === 'campaign' && c.swiftBy !== undefined ? `, ${d(Math.round(c.bonus * SWIFT_BONUS))} if won by ${shortDate(c.swiftBy)}` : ''}</dd></div>
              <div><dt>{there ? 'On station' : 'Be there by'}</dt><dd>{there ? 'yes' : shortDate(c.arriveBy)}</dd></div>
            </dl>
            <div style={{ margin: '0.3rem 0 0.15rem' }}><Bar have={c.progress} need={c.needed} /></div>
            <p className="hn-soft hn-army-small">
              {c.kind === 'garrison' ? `${c.progress} of ${c.needed} days served.` : `${c.progress} of ${c.needed} engagements won.`}
              {c.kind === 'campaign' && c.swiftBy !== undefined && (swift.swift ? ' The swift bonus is still to be had.' : ' Too late for the swift bonus.')}
              {u ? ` ${u.name}, ${STANCES[u.stance ?? 'steady'].name.toLowerCase()}.` : ''}
            </p>
            <div className="hn-row" style={{ gap: '0.4rem', flexWrap: 'wrap' }}>
              {u && <Btn onClick={() => onSelectUnit(u.id)}>Show the company</Btn>}
              <Btn tone="quiet" onClick={() => onSelectCity(c.city)}>Show {CITY[c.city]?.name ?? c.city}</Btn>
            </div>
          </div>
        );
      })}
    </div>
  );
}
