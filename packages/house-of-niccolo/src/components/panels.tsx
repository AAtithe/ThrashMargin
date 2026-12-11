/**
 * The side panel's content: the selected city or unit, the house's books, condotte, the chapter,
 * the rivals and the chronicle. Every order goes through `act`, and every button that can be refused
 * shows the reducer's own reason (`why`) as visible text.
 */
import { useEffect, useMemo, useState } from 'react';
import { houseSummary } from '../sim/ai';
import { buildCost, canRecruit, purse, unitCost } from '../sim/actions';
import { objectives, type Objective as ObjectiveData } from '../sim/chapters';
import {
  SYSTEM, chapterText, goalStatus, lockedText, modeOf, systemFor, systemOpen, systemsOpenedAt, unlockChapter,
} from '../sim/modes';
import {
  BUILDING, BUILDING_KINDS, CHAPTERS, CITY, GOOD, GOOD_IDS, HOUSE_COLOUR, HOUSES, POWER_NAMES, REGION_NAMES, TROOP,
  TROOP_KINDS, UNIT, UNIT_KINDS_FOR_SALE, WORKSHOP, shortDate, yearOf,
} from '../sim/content';
import { contractPay, contractSummary, offersFor } from '../sim/contracts';
import { activeWars } from '../sim/history';
import { temperaments } from '../sim/variety';
import { cityOpen, findPath } from '../sim/map';
import { midPrice, priceAt, spread } from '../sim/market';
import type { AgentMission, CityId, GameAction, GameState, GoodId, HouseId, RouteStop, SystemId, TradeRoute, Unit } from '../sim/types';
import {
  building, cargoTotal, creditLimit, netWorth, strength, troopCount, upkeep, warehouse, warehouseCap,
} from '../sim/world';
import { UI } from '../theme';
import { Icon } from './icons';
import { TipBubble, TipButton, useTipGroup, useTipId, type TipGroup } from './InfoTip';
import { Bar, Btn, Cargo, Empty, GoodName, Qty, SOFT, Section, Stat, Title, d, num } from './ui';
import type { RouteEditorState } from './GuidedTour';

export interface PanelProps {
  s: GameState;
  act: (a: GameAction) => void;
  why: (a: GameAction) => string | null;
}

const kindLabel = (u: Unit) => UNIT[u.kind].name;

/**
 * Story: how a control for an order is shown while its system is shut. An order whose system is
 * open (or needs none) is 'open'; one that opens with the next chapter is shown 'locked', disabled
 * with the engine's reason as visible text (what comes next is worth seeing); one further off is
 * 'hidden', so the first chapters stay simple. Outside Story everything is open.
 */
export function lockState(s: GameState, a: GameAction): 'open' | 'locked' | 'hidden' {
  const id = systemFor(s, a);
  if (!id || systemOpen(s, id)) return 'open';
  return unlockChapter(id) === s.chapter.index + 1 ? 'locked' : 'hidden';
}
const shut = (s: GameState, id: SystemId) => !systemOpen(s, id);

export function whereIs(u: Unit): string {
  if (u.at) return `in ${CITY[u.at].name}`;
  const left = Math.max(0, Math.ceil(u.legDays - u.progress));
  return `bound for ${CITY[u.to!].name}${u.path.length ? ` then ${CITY[u.path[u.path.length - 1]].name}` : ''}, ${left} day${left === 1 ? '' : 's'}${u.passage ? ' by sea' : ''}`;
}

function taskLabel(s: GameState, u: Unit): string {
  const t = u.task;
  if (t.kind === 'contract') {
    const c = s.contracts.find(x => x.id === t.contractId);
    return c ? `${contractSummary(c)} (${c.progress}/${c.needed})` : 'Under contract';
  }
  if (t.kind === 'patrol') return 'Patrolling the roads round its city';
  if (t.kind === 'mission') {
    const target = t.mission === 'court' || t.mission === 'guard' ? '' : ` against ${s.houses[t.target as HouseId]?.name ?? t.target}`;
    return `${MISSION_NAME[t.mission]}${target}, ${t.daysLeft} days left`;
  }
  if (u.route) return `Trade route, ${u.route.stops.length} stops`;
  return u.at ? 'Idle' : 'Travelling';
}

const MISSION_NAME: Record<AgentMission, string> = {
  court: 'At court', spy: 'Watching', sabotage: 'Sabotage', guard: 'Guarding the house',
};

// ---------------------------------------------------------------------------------------------
// City

export function CityPanel({ s, act, why, cityId, onSelectUnit, onSendHere, onHold }: PanelProps & {
  cityId: string;
  onSelectUnit: (id: string) => void;
  onSendHere: ((city: string) => void) | null;
  /** Told what "Deal from" names ('' for the warehouse), for the guided tour. */
  onHold?: (h: { city: string; id: string } | null) => void;
}) {
  const c = CITY[cityId];
  const cs = s.cities[cityId];
  const open = cityOpen(s, 'player', cityId);
  const here = s.units.filter(u => u.at === cityId);
  const mineHere = here.filter(u => u.owner === 'player' && UNIT[u.kind].capacity > 0);
  const hasAgency = !!building(s, 'player', cityId, 'agency');
  const [holdId, setHoldId] = useState<string>('');
  useEffect(() => {
    if (holdId && !mineHere.some(u => u.id === holdId)) setHoldId('');
    if (!holdId && !hasAgency && mineHere[0]) setHoldId(mineHere[0].id);
  }, [cityId, holdId, hasAgency, mineHere]);
  const unitId = holdId || null;
  useEffect(() => { onHold?.({ city: cityId, id: holdId }); }, [onHold, cityId, holdId]);
  useEffect(() => () => onHold?.(null), [onHold]);
  const hold = unitId ? s.units.find(u => u.id === unitId)?.cargo ?? {} : warehouse(s, 'player', cityId)?.goods ?? {};
  const [qty, setQty] = useState(10);
  const sp = spread(s, 'player', cityId);
  const power = cs.power;
  const fav = Math.round(s.favour[power] ?? 0);
  const plague = cs.plagueUntil > s.day;
  const theirs = s.buildings.filter(b => b.city === cityId && b.owner !== 'player');
  const offers = s.contracts.filter(k => k.city === cityId && k.status === 'open');
  const holds = [
    ...(hasAgency ? [{ id: '', label: `Warehouse (${cargoTotal(warehouse(s, 'player', cityId)?.goods ?? {})}/${warehouseCap(s, 'player', cityId)})` }] : []),
    ...mineHere.map(u => ({ id: u.id, label: `${u.name} (${cargoTotal(u.cargo)}/${UNIT[u.kind].capacity})` })),
  ];
  const goods = GOOD_IDS.filter(g => cs.market[g]);

  return (
    <div>
      <Title icon="city">{c.name}</Title>
      <p style={SOFT}>
        {REGION_NAMES[c.region] ?? c.region}. Held by {POWER_NAMES[power] ?? power}; your favour there {fav > 0 ? '+' : ''}{fav}.
        {c.port ? ' A port.' : ''}
        {!open && ' Not yet open to your house: a later chapter opens it.'}
        {plague && ` Plague: markets shut until ${shortDate(cs.plagueUntil)}.`}
      </p>
      {onSendHere && open && (
        <div style={{ marginBottom: '0.8rem' }}>
          <Btn tone="primary" onClick={() => onSendHere(cityId)}><Icon name="sendto" size={16} />Send the selected unit here</Btn>
        </div>
      )}

      <Section title="Market" icon="ducats" right={<span style={{ ...SOFT, margin: 0, whiteSpace: 'nowrap' }}>spread {num(sp * 100, 1)}%</span>}>
        {holds.length > 0 && open && (
          <div className="hn-row" style={{ marginBottom: '0.45rem' }}>
            <label style={{ fontSize: '0.84rem', color: UI.textSoft }} htmlFor="hn-hold">Deal from</label>
            <select id="hn-hold" className="kit-input hn-select" value={holdId} onChange={e => setHoldId(e.target.value)}>
              {holds.map(h => <option key={h.id} value={h.id}>{h.label}</option>)}
            </select>
            <Qty value={qty} onChange={setQty} label="Quantity to deal" />
          </div>
        )}
        {open && holds.length === 0 && (
          <p style={SOFT}>To deal here, bring a ship or mule train, or open an agency for a warehouse.</p>
        )}
        <div className="hn-table-wrap">
        <table className="hn-table">
          <thead>
            <tr>
              <th>Good</th>
              <th className="num">Buy</th>
              <th className="num">Sell</th>
              <th className="num">Stock</th>
              {holds.length > 0 && open && <th className="num">Held</th>}
              {holds.length > 0 && open && <th />}
            </tr>
          </thead>
          <tbody>
            {goods.map(g => {
              const e = cs.market[g]!;
              const buy = priceAt(e, e.stock) * (1 + sp);
              const sell = priceAt(e, e.stock) * (1 - sp);
              const cheap = midPrice(e) < e.base * 0.85;
              const dear = midPrice(e) > e.base * 1.2;
              const held = hold[g as GoodId] ?? 0;
              const buyA: GameAction = { type: 'BUY', unitId, city: cityId, good: g as GoodId, qty };
              const sellA: GameAction = { type: 'SELL', unitId, city: cityId, good: g as GoodId, qty: Math.min(qty, held) || qty };
              return (
                <tr key={g}>
                  <td style={{ color: cheap ? UI.good : dear ? UI.warn : UI.text, fontWeight: cheap || dear ? 700 : undefined }}><GoodName good={g as GoodId} /></td>
                  <td className="num">{num(buy)}</td>
                  <td className="num">{num(sell)}</td>
                  <td className="num">{Math.floor(e.stock)}</td>
                  {holds.length > 0 && open && <td className="num">{held}</td>}
                  {holds.length > 0 && open && (
                    <td className="hn-deal">
                      <button type="button" id={`hn-buy-${g}`} className="kit-btn kit-btn--small nr-btn" disabled={!!why(buyA)} title={why(buyA) ?? `Buy ${qty}`}
                        aria-label={`Buy ${qty} ${GOOD[g as GoodId].name}`} onClick={() => act(buyA)}>Buy</button>{' '}
                      <button type="button" id={`hn-sell-${g}`} className="kit-btn kit-btn--small nr-btn" disabled={!!why(sellA)} title={why(sellA) ?? `Sell ${sellA.qty}`}
                        aria-label={`Sell ${GOOD[g as GoodId].name}`} onClick={() => act(sellA)}>Sell</button>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
        </div>
        <p style={{ ...SOFT, marginTop: '0.35rem' }}>
          Goods in green are cheap here, in amber dear. Prices move as you deal: buying lifts them, selling drops them, and they drift back by the day.
        </p>
      </Section>

      {open && (
        <Section title="Your house here" icon="house">
          {BUILDING_KINDS.map(kind => {
            if (kind === 'workshop' && !c.workshop) return null;
            if (kind === 'shipyard' && !c.port) return null;
            const b = building(s, 'player', cityId, kind);
            const cost = buildCost(s, cityId, kind);
            const a: GameAction = { type: 'BUILD', city: cityId, kind };
            if (lockState(s, a) === 'hidden') return null;
            const name = kind === 'workshop' && c.workshop ? workshopName(cityId) : BUILDING[kind].name;
            return (
              <div key={kind} id={`hn-building-${kind}`} className="hn-card hn-building">
                <div style={{ minWidth: 0 }}>
                  <div className="hn-building-name">
                    <Icon name={kind} size={22} />
                    <span>
                      {name}{b && <span className="hn-level">level {b.level}</span>}
                      {b && b.disabledUntil > s.day && <span style={{ color: UI.bad, fontWeight: 'normal' }}> (idle until {shortDate(b.disabledUntil)})</span>}
                    </span>
                  </div>
                  <div className="hn-building-blurb">{kind === 'workshop' && c.workshop ? workshopText(cityId) : BUILDING[kind].blurb}</div>
                </div>
                {cost !== null && (
                  <Btn id={`hn-build-${kind}`} disabledReason={why(a) ?? undefined} disabled={!!why(a)} onClick={() => act(a)}>
                    {b ? 'Enlarge' : 'Build'} {d(cost)}
                  </Btn>
                )}
              </div>
            );
          })}
        </Section>
      )}

      {open && (
        <Section title="Buy" icon="cog">
          <div className="hn-row">
            {UNIT_KINDS_FOR_SALE.map(kind => {
              const a: GameAction = { type: 'BUY_UNIT', city: cityId, kind };
              if (UNIT[kind].medium === 'sea' && !c.port) return null;
              // Story: no agent is offered until agents open.
              if (lockState(s, a) !== 'open') return null;
              return (
                <Btn key={kind} id={`hn-buy-unit-${kind}`} disabled={!!why(a)} disabledReason={why(a) ?? undefined} onClick={() => act(a)} title={UNIT[kind].blurb}>
                  <Icon name={kind} size={18} />{UNIT[kind].name} {d(unitCost(s, cityId, kind))}
                </Btn>
              );
            })}
          </div>
        </Section>
      )}

      {open && <Recruit s={s} act={act} why={why} cityId={cityId} />}

      {offers.length > 0 && !shut(s, 'arms') && (
        <Section title="Condotte offered here" icon="condotte">
          {offers.map(k => <p key={k.id} style={{ fontSize: '0.86rem', margin: '0.2rem 0' }}>{k.title}: {d(k.pay)} a day, needs strength {k.minStrength}.</p>)}
          <p style={SOFT}>Take them from a company's panel or the Condotte tab.</p>
        </Section>
      )}

      <Section title="Here now" icon="agent">
        {here.length === 0 && <Empty>Nobody of note.</Empty>}
        {here.map(u => (
          <button key={u.id} id={`hn-here-${u.id}`} type="button" className="kit-btn kit-btn--small nr-btn hn-listbtn" onClick={() => onSelectUnit(u.id)}>
            <span className="hn-listbtn-main">
              <span className="hn-swatch" style={{ background: HOUSE_COLOUR[u.owner] }} aria-hidden />
              <Icon name={u.kind} size={20} />
              {u.name}
            </span>
            <span className="hn-listbtn-side">{kindLabel(u)}, {s.houses[u.owner].name}</span>
          </button>
        ))}
        {theirs.length > 0 && (
          <p style={SOFT}>Rival works: {theirs.map(b => `${s.houses[b.owner].name} ${BUILDING[b.kind].name.toLowerCase()} ${b.level}`).join('; ')}.</p>
        )}
      </Section>
    </div>
  );
}

/**
 * A city's workshop as the panels name it. Florence's makes the same cloth as the Flemish dyeworks,
 * but it is the cloth workshop Story's second chapter asks for and the teaching card names, so it is
 * called that, with a line of its own.
 */
const WORKSHOP_HERE: Partial<Record<CityId, { name: string; lead: string }>> = {
  florence: { name: 'Cloth workshop', lead: 'Florence\'s wool guild finishes the finest cloth in Italy.' },
};

export function workshopName(city: CityId): string {
  const wk = CITY[city].workshop;
  return WORKSHOP_HERE[city]?.name ?? (wk ? WORKSHOP[wk].name : BUILDING.workshop.name);
}

function workshopText(city: CityId): string {
  const wk = CITY[city].workshop!;
  const lead = WORKSHOP_HERE[city]?.lead;
  return lead ? `${lead} ${workshopLine(wk)}` : workshopLine(wk);
}

function workshopLine(kind: keyof typeof WORKSHOP): string {
  const w = WORKSHOP[kind];
  const ins = Object.entries(w.inputs).map(([g, n]) => `${n} ${GOOD[g as GoodId].name.toLowerCase()}`).join(', ');
  const outs = Object.entries(w.outputs).map(([g, n]) => `${n} ${GOOD[g as GoodId].name.toLowerCase()}`).join(', ');
  return `Each level, each day: ${ins ? `${ins} into ` : ''}${outs}, for ${w.running} ducats' wages.`;
}

function Recruit({ s, act, why, cityId, unitId }: PanelProps & { cityId: string; unitId?: string }) {
  const [n, setN] = useState(10);
  const avail = TROOP_KINDS.filter(t => canRecruit(s, cityId, t));
  // Story: hiring is not offered until companies open.
  if (!avail.length || shut(s, 'arms')) return null;
  return (
    <Section title={unitId ? 'Hire into this company' : 'Hire a company'} icon="company">
      <div className="hn-row" style={{ marginBottom: '0.35rem' }}>
        <Qty value={n} onChange={setN} label="Men to hire" max={200} />
        <span style={{ fontSize: '0.84rem', color: UI.textSoft }}>men of</span>
      </div>
      <div className="hn-row">
        {avail.map(t => {
          const a: GameAction = { type: 'RECRUIT', city: cityId, troop: t, qty: n, ...(unitId ? { unitId } : {}) };
          return (
            <Btn key={t} disabled={!!why(a)} disabledReason={why(a) ?? undefined} onClick={() => act(a)}>
              <Icon name={t} size={18} />{TROOP[t].name} {d(TROOP[t].cost * n)}
            </Btn>
          );
        })}
      </div>
      {!unitId && <p style={SOFT}>Hiring with no company here raises a new one. Pay is upkeep every day; a contract pays more.</p>}
    </Section>
  );
}

// ---------------------------------------------------------------------------------------------
// Unit

export function UnitPanel({ s, act, why, unitId, onTarget, targeting, onSelectCity, onEditor }: PanelProps & {
  unitId: string;
  onTarget: () => void;
  targeting: boolean;
  onSelectCity: (id: string) => void;
  /** Told the route editor's draft, for the guided tour. */
  onEditor?: (e: RouteEditorState | null) => void;
}) {
  const u = s.units.find(x => x.id === unitId);
  const [name, setName] = useState('');
  useEffect(() => setName(u?.name ?? ''), [unitId, u?.name]);
  if (!u) return <Empty>That unit is no more.</Empty>;
  const mine = u.owner === 'player';
  const def = UNIT[u.kind];

  if (!mine) {
    const watched = s.houses[u.owner].watchedUntil > s.day;
    return (
      <div>
        <Title icon={u.kind} colour={HOUSE_COLOUR[u.owner]}>{u.name}</Title>
        <p style={SOFT}>{def.name} of {s.houses[u.owner].name}, {whereIs(u)}.</p>
        {u.kind === 'company' && <Stat label="Strength" value={Math.round(strength(u))} />}
        {watched && def.capacity > 0 && <Stat label="Cargo (your spy reports)" value={<Cargo cargo={u.cargo} />} />}
        {!watched && <p style={SOFT}>Set an agent to watch this house and you will see what it carries.</p>}
      </div>
    );
  }

  const stop: GameAction = { type: 'STOP', unitId };
  return (
    <div>
      <Title icon={u.kind}>{u.name}</Title>
      <p style={SOFT}>{def.name}, {whereIs(u)}. {taskLabel(s, u)}.</p>
      <div className="hn-row hn-btnrow" style={{ marginBottom: '0.8rem' }}>
        <Btn id="hn-sendto" tone={targeting ? 'primary' : 'default'} onClick={onTarget} aria-pressed={targeting}>
          <Icon name="sendto" size={16} />{targeting ? 'Click a city on the map' : 'Send to…'}
        </Btn>
        <Btn disabled={!!why(stop)} disabledReason={why(stop) ?? undefined} onClick={() => act(stop)}>Stop</Btn>
        {u.at && <Btn id="hn-open-city" tone="quiet" onClick={() => onSelectCity(u.at!)}>Open {CITY[u.at].name}</Btn>}
      </div>
      <Stat label="Upkeep" icon="ducats" value={`${num(upkeep(u), 1)} d a day`} />
      {def.capacity > 0 && (
        <>
          <Stat label="Hold" icon="spices" value={`${cargoTotal(u.cargo)} of ${def.capacity}`} />
          <div style={{ margin: '0.15rem 0 0.35rem' }}><Bar have={cargoTotal(u.cargo)} need={def.capacity} /></div>
          <Stat label="Cargo" value={<Cargo cargo={u.cargo} />} />
          {(u.kind === 'mule' || u.kind === 'cog') && (
            <div style={{ margin: '0.5rem 0' }}>
              <Btn onClick={() => act({ type: 'GUARDS', unitId, on: !u.guards })}>
                {u.guards ? 'Dismiss the guards' : 'Hire guards (treble defence)'}
              </Btn>
            </div>
          )}
          {u.at && building(s, 'player', u.at, 'agency') && <Transfer s={s} act={act} why={why} u={u} />}
          <RouteEditor s={s} act={act} why={why} u={u} onEditor={onEditor} />
        </>
      )}
      {u.kind === 'company' && <CompanyBlock s={s} act={act} why={why} u={u} />}
      {u.kind === 'agent' && <AgentBlock s={s} act={act} why={why} u={u} />}

      <Section title="Name" icon="chronicle">
        <div className="hn-row">
          <input className="kit-input" style={{ flex: 1, minWidth: '8rem' }} value={name} maxLength={40} aria-label="Unit name" onChange={e => setName(e.target.value)} />
          <Btn disabled={!name.trim() || name === u.name} onClick={() => act({ type: 'RENAME_UNIT', unitId, name: name.trim() })}>Rename</Btn>
        </div>
      </Section>
      <Section title="Dismiss" icon="debt">
        <Btn tone="danger" onClick={() => act({ type: 'DISBAND', unitId })}>
          {u.kind === 'company' ? 'Pay off the company' : u.kind === 'agent' ? 'Dismiss the agent' : 'Sell for a third of its price'}
        </Btn>
        {cargoTotal(u.cargo) > 0 && <p style={SOFT}>Its cargo goes with it.</p>}
      </Section>
    </div>
  );
}

function Transfer({ s, act, why, u }: PanelProps & { u: Unit }) {
  const w = warehouse(s, 'player', u.at!)?.goods ?? {};
  const goods = GOOD_IDS.filter(g => (w[g] ?? 0) > 0 || (u.cargo[g] ?? 0) > 0);
  if (!goods.length) return null;
  return (
    <Section title={`Warehouse in ${CITY[u.at!].name}`} icon="agency">
      <table className="hn-table">
        <thead><tr><th>Good</th><th className="num">Stored</th><th className="num">Aboard</th><th /></tr></thead>
        <tbody>
          {goods.map(g => {
            const room = UNIT[u.kind].capacity - cargoTotal(u.cargo);
            const load: GameAction = { type: 'TRANSFER', unitId: u.id, good: g, qty: Math.min(w[g] ?? 0, room), dir: 'load' };
            const unload: GameAction = { type: 'TRANSFER', unitId: u.id, good: g, qty: u.cargo[g] ?? 0, dir: 'unload' };
            return (
              <tr key={g}>
                <td><GoodName good={g} /></td>
                <td className="num">{w[g] ?? 0}</td>
                <td className="num">{u.cargo[g] ?? 0}</td>
                <td className="hn-deal">
                  <button type="button" className="kit-btn kit-btn--small nr-btn" disabled={!!why(load)} title={why(load) ?? 'Load all that fits'} onClick={() => act(load)}>Load</button>{' '}
                  <button type="button" className="kit-btn kit-btn--small nr-btn" disabled={!!why(unload)} title={why(unload) ?? 'Unload it all'} onClick={() => act(unload)}>Unload</button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </Section>
  );
}

function CompanyBlock({ s, act, why, u }: PanelProps & { u: Unit }) {
  const offers = offersFor(s, 'player');
  const patrolA: GameAction = { type: 'PATROL', unitId: u.id, on: u.task.kind !== 'patrol' };
  return (
    <>
      <Section title="Company" icon="company">
        <Stat label="Strength" icon="condotte" value={Math.round(strength(u))} />
        <Stat label="Men" value={troopCount(u.troops)} />
        {TROOP_KINDS.filter(t => u.troops[t] > 0).map(t => <Stat key={t} icon={t} label={TROOP[t].name} value={u.troops[t]} />)}
        <Stat label="Veterancy" value={`${Math.round(u.veterancy * 100)}%`} />
        <div className="hn-row" style={{ marginTop: '0.5rem' }}>
          {u.task.kind === 'contract' ? (
            <Btn tone="danger" onClick={() => act({ type: 'ABANDON_CONTRACT', unitId: u.id })}>Abandon the contract</Btn>
          ) : (
            <Btn disabled={!!why(patrolA)} disabledReason={why(patrolA) ?? undefined} onClick={() => act(patrolA)}>
              {u.task.kind === 'patrol' ? 'Stop patrolling' : 'Patrol the roads here'}
            </Btn>
          )}
        </div>
        <p style={SOFT}>A patrol cuts the danger on every road out of its city by two thirds, for your trains and everyone's.</p>
      </Section>
      {u.at && <Recruit s={s} act={act} why={why} cityId={u.at} unitId={u.id} />}
      {u.task.kind !== 'contract' && (
        <div id="hn-company-offers">
        <Section title="Condotte you could take" icon="condotte">
          {offers.length === 0 && <Empty>No prince is hiring in any city open to you.</Empty>}
          {offers.slice(0, 12).map(c => {
            const a: GameAction = { type: 'TAKE_CONTRACT', contractId: c.id, unitId: u.id };
            const r = why(a);
            return (
              <div key={c.id} className="hn-card">
                <div style={{ fontWeight: 700 }}>{c.title}</div>
                <div style={{ fontSize: '0.8rem', color: UI.textSoft }}>
                  {contractSummary(c)}. {d(contractPay(c, u))} a day at your strength, {d(c.bonus)} on completion. Needs strength {c.minStrength};{' '}
                  {c.kind === 'garrison' ? `${c.needed} days' service` : `${c.needed} engagements won`}. Be there by {shortDate(c.arriveBy)}.
                </div>
                <div style={{ marginTop: '0.25rem' }}>
                  <Btn disabled={!!r} disabledReason={r ?? undefined} onClick={() => act(a)}>Take it</Btn>
                </div>
              </div>
            );
          })}
        </Section>
        </div>
      )}
    </>
  );
}

const RIVALS: Exclude<HouseId, 'player'>[] = ['stpol', 'doria', 'vatachino', 'medici'];

function AgentBlock({ s, act, why, u }: PanelProps & { u: Unit }) {
  const [target, setTarget] = useState<HouseId>('stpol');
  const mission = (m: AgentMission): GameAction => ({ type: 'MISSION', unitId: u.id, mission: m, target: m === 'court' || m === 'guard' ? '' : target });
  const btn = (m: AgentMission, label: string) => {
    const a = mission(m);
    return <Btn disabled={!!why(a)} disabledReason={why(a) ?? undefined} onClick={() => act(a)}>{label}</Btn>;
  };
  return (
    <Section title="Missions" icon="agent">
      <p style={SOFT}>
        Court raises your favour with the prince here (150 d in gifts). Watch shows you a rival's cargoes and warns of their schemes.
        Sabotage idles a rival's works in this city for a season, and they may learn who did it. Guard foils schemes against you at this court.
      </p>
      <div className="hn-row" style={{ marginBottom: '0.4rem' }}>
        {btn('court', 'Go to court')}
        {btn('guard', 'Guard the house')}
      </div>
      <div className="hn-row">
        <label htmlFor="hn-target" style={{ fontSize: '0.84rem', color: UI.textSoft }}>Against</label>
        <select id="hn-target" className="kit-input hn-select" value={target} onChange={e => setTarget(e.target.value as HouseId)}>
          {RIVALS.map(h => <option key={h} value={h}>{s.houses[h].name}</option>)}
        </select>
        {btn('spy', 'Watch them')}
        {btn('sabotage', 'Sabotage')}
      </div>
    </Section>
  );
}

// ---------------------------------------------------------------------------------------------
// Route editor

function RouteEditor({ s, act, why, u, onEditor }: PanelProps & { u: Unit; onEditor?: (e: RouteEditorState | null) => void }) {
  const [draft, setDraftRaw] = useState<RouteStop[] | null>(null);
  /** The good chosen at each stop of the draft (StopOrders' picker), kept here so removing a stop keeps the others'. */
  const [picks, setPicks] = useState<GoodId[]>([]);
  const editing = draft !== null;
  const stops = draft ?? u.route?.stops ?? [];
  const firstGood = (city: string) => GOOD_IDS.find(g => s.cities[city].market[g]) ?? 'wool';
  const setDraft = (next: RouteStop[] | null, nextPicks?: GoodId[]) => {
    setDraftRaw(next);
    setPicks(next ? nextPicks ?? next.map((st, i) => (picks[i] && st.city === stops[i]?.city ? picks[i] : firstGood(st.city))) : []);
  };
  const openCities = useMemo(
    () => Object.keys(s.cities).filter(c => cityOpen(s, 'player', c)).sort((a, b) => CITY[a].name.localeCompare(CITY[b].name)),
    [s],
  );
  const [addCity, setAddCity] = useState('');
  useEffect(() => { onEditor?.({ unitId: u.id, draft, addCity, picks }); }, [onEditor, u.id, draft, addCity, picks]);
  useEffect(() => () => onEditor?.(null), [onEditor]);

  const update = (i: number, f: (st: RouteStop) => RouteStop) => setDraft(stops.map((st, j) => (j === i ? f(st) : st)));
  const route: TradeRoute | null = draft ? { stops: draft, next: 0 } : null;
  const setA: GameAction = { type: 'SET_ROUTE', unitId: u.id, route };
  const reason = editing ? why(setA) : null;

  const reachable = (c: string) => {
    const from = stops[stops.length - 1]?.city ?? u.at ?? u.to;
    return !from || from === c ? stops.length === 0 : !!findPath(s, 'player', u.kind, from, c);
  };

  return (
    <Section
      title="Trade route"
      icon="date"
      right={!editing ? (
        <span className="hn-row">
          <Btn id="hn-route-plan" tone="quiet" onClick={() => setDraft(structuredClone(u.route?.stops ?? []))}>{u.route ? 'Edit' : 'Plan one'}</Btn>
          {u.route && <Btn tone="quiet" onClick={() => act({ type: 'SET_ROUTE', unitId: u.id, route: null })}>Clear</Btn>}
        </span>
      ) : undefined}
    >
      {!editing && !u.route && <p style={SOFT}>A route runs by itself: the unit goes round its stops for ever, buying, selling, loading and unloading as told. It never buys dearer than the next stop will pay.</p>}
      {stops.length > 0 && (
        <ol className="hn-stops">
          {stops.map((st, i) => (
            <li key={i} className={`hn-card hn-stop${!editing && u.route?.next === i ? ' is-current' : ''}`}>
              <div className="hn-stop-head">
                <span className="hn-stop-num" aria-hidden>{i + 1}</span>
                <span className="hn-city-chip"><Icon name="city" size={16} />{CITY[st.city].name}</span>
                {!editing && u.route?.next === i && <span className="hn-stop-next">next</span>}
                {editing && <Btn tone="quiet" className="hn-stop-remove" onClick={() => setDraft(stops.filter((_, j) => j !== i), picks.filter((_, j) => j !== i))}>Remove</Btn>}
              </div>
              {!editing ? (
                <div className="hn-stop-orders">{stopLine(st)}</div>
              ) : (
                <StopOrders s={s} st={st} index={i} good={picks[i] ?? firstGood(st.city)}
                  setGood={g => setPicks(ps => stops.map((x, j) => (j === i ? g : ps[j] ?? firstGood(x.city))))}
                  onChange={next => update(i, () => next)} />
              )}
            </li>
          ))}
        </ol>
      )}
      {editing && (
        <div className="hn-route-edit">
          <div className="hn-row hn-addstop">
            <Icon name="city" size={18} />
            <select id="hn-route-city" className="kit-input hn-select" value={addCity} aria-label="City to add" onChange={e => setAddCity(e.target.value)}>
              <option value="">Choose a city…</option>
              {openCities.filter(reachable).map(c => <option key={c} value={c}>{CITY[c].name}</option>)}
            </select>
            <Btn id="hn-route-add" disabled={!addCity} onClick={() => {
              setDraft([...stops, { city: addCity, buy: [], sell: [], load: [], unload: [] }], [...stops.map((x, j) => picks[j] ?? firstGood(x.city)), firstGood(addCity)]);
              setAddCity('');
            }}>Add</Btn>
          </div>
          <div className="hn-row hn-btnrow" style={{ marginBottom: '0.5rem' }}>
            <Btn id="hn-route-set" tone="primary" disabled={!!reason} disabledReason={reason ?? undefined} onClick={() => { act(setA); setDraft(null); }}>Set the route</Btn>
            <Btn tone="quiet" onClick={() => setDraft(null)}>Cancel</Btn>
          </div>
        </div>
      )}
    </Section>
  );
}

function stopLine(st: RouteStop): string {
  const parts: string[] = [];
  if (st.buy.length) parts.push(`buy ${st.buy.map(b => `${b.qty} ${GOOD[b.good].name.toLowerCase()}`).join(', ')}`);
  if (st.sell.length) parts.push(`sell ${st.sell.map(b => GOOD[b.good].name.toLowerCase()).join(', ')}`);
  if (st.load.length) parts.push(`load ${st.load.map(g => GOOD[g].name.toLowerCase()).join(', ')}`);
  if (st.unload.length) parts.push(`unload ${st.unload.map(g => GOOD[g].name.toLowerCase()).join(', ')}`);
  return parts.length ? parts.join('; ') : 'no orders: passes through';
}

function StopOrders({ s, st, index, good, setGood, onChange }: {
  s: GameState;
  st: RouteStop;
  index: number;
  good: GoodId;
  setGood: (g: GoodId) => void;
  onChange: (st: RouteStop) => void;
}) {
  const traded = GOOD_IDS.filter(g => s.cities[st.city].market[g]);
  const agency = !!building(s, 'player', st.city, 'agency');
  const [qty, setQty] = useState(20);
  const all = agency ? GOOD_IDS : traded;
  return (
    <div style={{ fontSize: '0.8rem' }}>
      <div style={{ color: UI.textSoft, margin: '0.15rem 0 0.3rem' }}>{stopLine(st)}</div>
      <div className="hn-row">
        <select id={`hn-stop-${index}-good`} className="kit-input hn-select" value={good} aria-label="Good" onChange={e => setGood(e.target.value as GoodId)}>
          {all.map(g => <option key={g} value={g}>{GOOD[g].name}{traded.includes(g) ? '' : ' (warehouse)'}</option>)}
        </select>
        <Qty value={qty} onChange={setQty} label="Quantity to buy" />
      </div>
      <div className="hn-row" style={{ marginTop: '0.3rem' }}>
        {traded.includes(good) && (
          <>
            <Btn id={`hn-stop-${index}-buy`} onClick={() => onChange({ ...st, buy: [...st.buy.filter(b => b.good !== good), { good, qty: Math.max(1, qty), maxPrice: 0 }] })}>Buy</Btn>
            <Btn id={`hn-stop-${index}-sell`} onClick={() => onChange({ ...st, sell: [...st.sell.filter(b => b.good !== good), { good, minPrice: 0 }] })}>Sell</Btn>
          </>
        )}
        {agency && (
          <>
            <Btn onClick={() => onChange({ ...st, load: [...st.load.filter(g => g !== good), good] })}>Load</Btn>
            <Btn onClick={() => onChange({ ...st, unload: [...st.unload.filter(g => g !== good), good] })}>Unload</Btn>
          </>
        )}
        <Btn tone="quiet" onClick={() => onChange({ city: st.city, buy: [], sell: [], load: [], unload: [] })}>Clear orders</Btn>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// House

const HEADINGS: Record<string, string> = {
  sales: 'Sales', purchases: 'Purchases', condotte: 'Condotte', banking: 'Banking and agencies', loans: 'Loans to princes',
  workshops: 'Workshop wages', upkeep: 'Upkeep', company: 'Company pay', buildings: 'Building', fleet: 'Ships and trains',
  agents: 'Agents', recruits: 'Hiring troops', interest: 'Interest', rewards: 'Chapter rewards', court: 'Gifts at court',
  household: 'Household', passage: 'Sea passage', guards: 'Guards', 'company keep': 'Company keep',
};
/** A heading the table above does not name yet, capitalised rather than shown as the raw key. */
const heading = (k: string) => HEADINGS[k] ?? k.charAt(0).toUpperCase() + k.slice(1);

export function HousePanel({ s, act, why, onSelectUnit, onSelectCity }: PanelProps & { onSelectUnit: (id: string) => void; onSelectCity: (id: string) => void }) {
  const h = s.houses.player;
  const limit = creditLimit(s);
  const [amount, setAmount] = useState(1000);
  const units = s.units.filter(u => u.owner === 'player');
  const blds = s.buildings.filter(b => b.owner === 'player').sort((a, b) => CITY[a.city].name.localeCompare(CITY[b.city].name));
  const [pick, setYear] = useState<'current' | 'last'>('current');
  // In the first year there is no last year to show.
  const hasLast = h.books.year > yearOf(0);
  const year = hasLast ? pick : 'current';
  const rows = Object.entries(h.books[year]).sort((a, b) => b[1] - a[1]);
  const total = rows.reduce((n, [, v]) => n + v, 0);
  const borrow: GameAction = { type: 'BORROW', amount };
  const repay: GameAction = { type: 'REPAY', amount: Math.min(amount, h.debt) || amount };
  const banks = blds.filter(b => b.kind === 'bank');
  // Story: the Medici line is not offered until credit opens; a debt run up by upkeep can still be repaid.
  const creditShut = shut(s, 'credit');
  return (
    <div>
      <Title icon="crest">{h.name}</Title>
      <div className="hn-card" style={{ marginBottom: '0.9rem' }}>
        <Stat label="Cash" icon="ducats" value={d(h.cash)} />
        <Stat label="Owed to the Medici" icon="debt" value={d(h.debt)} tone={h.debt > limit ? 'bad' : h.debt > 0 ? 'warn' : undefined} />
        {!creditShut && <Stat label="Credit line" icon="bank" value={d(limit)} />}
        {!creditShut && <Stat label="Can spend" icon="gold" value={d(purse(s))} />}
        <Stat label="Net worth" icon="worth" value={d(netWorth(s, 'player'))} />
        <Stat label="Standing" icon="standing" value={`${Math.round(h.standing)} of 100`} />
        <div style={{ marginTop: '0.3rem' }}><Bar have={h.standing} need={100} /></div>
      </div>
      {h.overLimitDays > 0 && <p style={{ ...SOFT, color: UI.bad }}>Over your credit limit for {h.overLimitDays} days. At 91 the Medici call it in and the house is bankrupt.</p>}

      {(!creditShut || h.debt > 0) && (
      <div id="hn-credit">
      <Section title="The Medici line" icon="bank">
        <div className="hn-row hn-btnrow">
          <Qty value={amount} onChange={setAmount} label="Ducats" />
          <Btn disabled={!!why(borrow)} disabledReason={why(borrow) ?? undefined} onClick={() => act(borrow)}>Borrow</Btn>
          <Btn disabled={!!why(repay)} disabledReason={why(repay) ?? undefined} onClick={() => act(repay)}>Repay</Btn>
        </div>
        <p style={SOFT}>
          {creditShut
            ? 'Upkeep beyond your cash is owed to the Medici at ten in the hundred a year; repay it when you can. Cash above 2,000 pays it down by itself.'
            : 'Ten in the hundred a year on what you owe. Cash above 2,000 pays the line down by itself.'}
        </p>
      </Section>
      </div>
      )}

      {banks.length > 0 && (
        <Section title="Lend to princes" icon="standing">
          {banks.map(b => {
            const a: GameAction = { type: 'LEND', city: b.city, amount };
            return (
              <div key={b.city} className="hn-row hn-btnrow" style={{ marginBottom: '0.3rem' }}>
                <span style={{ fontSize: '0.86rem', flex: 1 }}>{CITY[b.city].name} ({POWER_NAMES[s.cities[b.city].power]})</span>
                <Btn disabled={!!why(a)} disabledReason={why(a) ?? undefined} onClick={() => act(a)}>Lend {d(amount)}</Btn>
              </div>
            );
          })}
          {s.loans.map(l => (
            <Stat key={l.id} label={`${POWER_NAMES[l.power] ?? l.power}, due ${shortDate(l.due)}`} value={`${d(l.amount)} at ${Math.round(l.rate * 100)}%`} />
          ))}
          <p style={SOFT}>A prince pays well, and favour with it, if he pays. A prince who loses his war may not.</p>
        </Section>
      )}

      <Section
        title="Books"
        icon="chapter"
        right={
          hasLast ? (
            <span className="hn-row">
              <Btn tone={year === 'current' ? 'primary' : 'quiet'} onClick={() => setYear('current')}>{h.books.year}</Btn>
              <Btn tone={year === 'last' ? 'primary' : 'quiet'} onClick={() => setYear('last')}>{h.books.year - 1}</Btn>
            </span>
          ) : <span className="hn-soft" style={{ margin: 0 }}>{h.books.year}</span>
        }
      >
        {rows.length === 0 && <Empty>Nothing entered.</Empty>}
        <table className="hn-table">
          <tbody>
            {rows.map(([k, v]) => (
              <tr key={k}><td>{heading(k)}</td><td className="num" style={{ color: v < 0 ? UI.bad : UI.good }}>{num(v)}</td></tr>
            ))}
            {rows.length > 0 && <tr className="hn-total"><td><strong style={{ color: UI.brass }}>Result</strong></td><td className="num" style={{ color: total < 0 ? UI.bad : UI.good }}>{num(total)}</td></tr>}
          </tbody>
        </table>
        <p style={SOFT}>Purchases count when made, sales when made: a hold full of goods shows as a cost until it is sold.</p>
      </Section>

      <Section title={`Units (${units.length})`} icon="mule">
        {units.map(u => (
          <button key={u.id} id={`hn-house-unit-${u.id}`} type="button" className="kit-btn kit-btn--small nr-btn hn-listbtn" onClick={() => onSelectUnit(u.id)}>
            <span className="hn-listbtn-main"><Icon name={u.kind} size={20} />{u.name}</span>
            <span className="hn-listbtn-side">{kindLabel(u)}, {u.at ? CITY[u.at].name : `to ${CITY[u.to!].name}`}{u.route ? ', route' : ''}</span>
          </button>
        ))}
      </Section>

      <Section title={`Buildings (${blds.length})`} icon="workshop">
        {blds.map(b => (
          <button key={`${b.city}-${b.kind}`} type="button" className="kit-btn kit-btn--small nr-btn hn-listbtn" onClick={() => onSelectCity(b.city)}>
            <span className="hn-listbtn-main"><Icon name={b.kind} size={20} />{CITY[b.city].name}</span>
            <span className="hn-listbtn-side" style={{ color: b.disabledUntil > s.day ? UI.bad : undefined }}>
              {b.kind === 'workshop' && CITY[b.city].workshop ? workshopName(b.city) : BUILDING[b.kind].name} {b.level}
            </span>
          </button>
        ))}
      </Section>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// Condotte

export function ContractsPanel({ s, onSelectUnit, onSelectCity }: { s: GameState; onSelectUnit: (id: string) => void; onSelectCity: (id: string) => void }) {
  const wars = activeWars(s);
  const mine = s.contracts.filter(c => c.holder === 'player' && c.status === 'taken');
  const offers = offersFor(s, 'player');
  const companies = s.units.filter(u => u.owner === 'player' && u.kind === 'company');
  return (
    <div>
      <Title icon="condotte">Condotte</Title>
      <p style={SOFT}>
        A company earns its keep under contract. Garrisons pay for sitting still; campaigns pay more and are won in engagements, against the enemy and against any
        rival company in the enemy's pay. A company that falls below a third of its strength routs and the contract fails.
      </p>
      <Section title="Wars" icon="gun">
        {wars.length === 0 && <Empty>Christendom is, for the moment, at peace with itself.</Empty>}
        {wars.map(w => (
          <p key={w.id} style={{ fontSize: '0.86rem', margin: '0.2rem 0' }}>
            {w.name}: {POWER_NAMES[w.sideA] ?? w.sideA} against {POWER_NAMES[w.sideB] ?? w.sideB}, until {yearOf(w.end)}.
          </p>
        ))}
      </Section>
      <Section title="Your companies" icon="company">
        {companies.length === 0 && <Empty>None. Hire men in a city that offers them.</Empty>}
        {companies.map(u => (
          <button key={u.id} type="button" className="kit-btn kit-btn--small nr-btn hn-listbtn" onClick={() => onSelectUnit(u.id)}>
            <span className="hn-listbtn-main"><Icon name="company" size={20} />{u.name} ({Math.round(strength(u))})</span>
            <span className="hn-listbtn-side">{taskLabel(s, u)}</span>
          </button>
        ))}
        {mine.map(c => <div key={c.id} style={{ margin: '0.3rem 0' }}><Bar have={c.progress} need={c.needed} /></div>)}
      </Section>
      <Section title={`Offers (${offers.length})`} icon="debt">
        {offers.length === 0 && <Empty>No offers in cities open to you.</Empty>}
        {offers.map(c => (
          <button key={c.id} type="button" className="kit-btn kit-btn--small nr-btn hn-listbtn"
            style={{ display: 'block', whiteSpace: 'normal' }}
            onClick={() => onSelectCity(c.city)}>
            <div style={{ fontWeight: 700 }}>{c.title}</div>
            <div style={{ fontSize: '0.8rem', color: UI.textSoft }}>
              {contractSummary(c)}: up to {d(c.pay * 2)} a day, {d(c.bonus)} bonus, strength {c.minStrength}, by {shortDate(c.arriveBy)}.
            </div>
          </button>
        ))}
      </Section>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// Chapter

export function ChapterPanel({ s }: { s: GameState }) {
  if (modeOf(s) === 'free') return <GoalPanel s={s} />;
  const ch = chapterText(s, s.chapter.index);
  const objs = objectives(s);
  const story = modeOf(s) === 'story';
  // Story: what the next chapter opens to the house, named before it comes.
  const next = story && !s.chapter.won ? systemsOpenedAt(s.chapter.index + 1) : [];
  const openNow = story ? (s.story?.open ?? []) : [];
  return (
    <div>
      <p className="hn-kicker">Chapter {ch.index + 1} of {CHAPTERS.length}</p>
      <Title icon="chapter">{ch.title}</Title>
      {s.chapter.won ? (
        <p style={SOFT}>Every chapter is done. Play on to 1484 and see how high the house can climb.</p>
      ) : (
        <>
          <p style={SOFT}>{ch.intro}</p>
          <ObjectiveList objs={objs} hints={story ? STORY_HINTS[ch.index] : undefined} />
          <p style={{ ...SOFT, display: 'flex', gap: '0.4rem', alignItems: 'flex-start' }}><Icon name="ducats" size={18} /><span>Reward: {ch.reward.cash ? `${d(ch.reward.cash)}, ` : ''}{ch.reward.standing} standing{CHAPTERS[ch.index + 1]?.opens.length ? `, and the map opens: ${CHAPTERS[ch.index + 1].opens.map(r => REGION_NAMES[r] ?? r).join(', ')}` : ''}.</span></p>
        </>
      )}
      {next.length > 0 && (
        <div className="hn-card hn-next-system" id="hn-next-system">
          {next.map(id => (
            <div key={id}>
              <p className="hn-next-system-head"><Icon name="open" size={16} /><span>Opens next chapter: {SYSTEM[id].name}</span></p>
              <p style={{ ...SOFT, margin: '0.1rem 0 0.3rem' }}>{SYSTEM[id].blurb}</p>
            </div>
          ))}
        </div>
      )}
      {story && openNow.length > 0 && (
        <p style={SOFT}>Open to your house: {openNow.map(id => SYSTEM[id].name.charAt(0).toLowerCase() + SYSTEM[id].name.slice(1)).join('; ')}.</p>
      )}
      <Section title="The story so far" icon="chronicle">
        {CHAPTERS.slice(0, s.chapter.index).map(c => (
          <p key={c.index} style={{ fontSize: '0.84rem', margin: '0.3rem 0' }}><span style={{ color: UI.brass, fontWeight: 700 }}>{c.title}.</span> {chapterText(s, c.index).outro}</p>
        ))}
        {s.chapter.index === 0 && <Empty>It begins in Bruges.</Empty>}
      </Section>
    </div>
  );
}

/**
 * Story: a line of advice under an objective a new player can stall on, by chapter and objective
 * (the first chapter's dyeworks stops when its stock runs out, and nothing at the start says it eats).
 */
const STORY_HINTS: Partial<Record<number, Partial<Record<number, string>>>> = {
  0: { 0: 'It stops when its wool, alum and madder run out: buy them into the Bruges warehouse, and sell its cloth.' },
};

/** Done, for a tick: the figures met, and settled (free play's richest house is only a lead until 1484). */
export const objectiveDone = (o: ObjectiveData) => o.have >= o.need && !o.provisional;

/**
 * The chapter's objectives (or free play's goal), each with its tip behind an info button; one tip
 * open at a time (InfoTip.tsx). `#hn-objectives` is the guided tour's target.
 */
function ObjectiveList({ objs, hints }: { objs: ObjectiveData[]; hints?: Partial<Record<number, string>> }) {
  const tips = useTipGroup();
  return (
    <div id="hn-objectives">
      {objs.map((o, i) => <Objective key={o.text} o={o} hint={hints?.[i]} tips={tips} />)}
    </div>
  );
}

/** One objective: its line, its tip, a tick when met, its figures, and the bar. */
function Objective({ o, hint, tips }: { o: ObjectiveData; hint?: string; tips: TipGroup }) {
  const done = objectiveDone(o);
  const tipId = useTipId();
  return (
    <div className="hn-goal" data-objective={done ? 'done' : o.provisional ?? 'open'}>
      <div className="hn-goal-line">
        <span className="hn-goal-text" style={{ color: done ? UI.good : UI.text, fontWeight: done ? 700 : undefined }}>
          <Icon name={done ? 'check' : 'open'} size={16} /><span>{o.text}</span>
          {o.tip && <TipButton group={tips} id={tipId} label={`How to: ${o.text}`} />}
        </span>
        <span style={{ color: UI.textSoft, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>{o.provisional ?? (o.need === 1 ? (o.have >= 1 ? 'done' : 'not yet') : `${num(o.have)} / ${num(o.need)}`)}</span>
      </div>
      {o.tip && <TipBubble group={tips} id={tipId}>{o.tip}</TipBubble>}
      <Bar have={o.provisional ? Math.min(o.have, o.need * 0.9) : o.have} need={o.need} />
      {hint && !done && <p className="hn-goal-hint">{hint}</p>}
    </div>
  );
}

const PLACE_WORD = ['first', 'second', 'third', 'fourth', 'fifth'];

/** Free play's page in place of the chapter's: the goal, how the house stands against it, and the five houses. */
function GoalPanel({ s }: { s: GameState }) {
  const g = goalStatus(s);
  const objs = objectives(s);
  const ranking = (['player', ...HOUSES.map(h => h.id)] as HouseId[])
    .map(id => ({ id, name: s.houses[id].name, worth: netWorth(s, id) }))
    .sort((a, b) => b.worth - a.worth);
  return (
    <div>
      <p className="hn-kicker">Free play</p>
      <Title icon="worth">Your goal</Title>
      {g && <p style={SOFT}>{g.text}</p>}
      {g?.met ? (
        <p style={{ ...SOFT, color: UI.good, fontWeight: 700 }}>
          The goal is met{g.metDay !== null ? ` (${shortDate(g.metDay)})` : ''}. Play on to 1484 and see how high the house can climb.
        </p>
      ) : g?.failed ? (
        <p style={{ ...SOFT, color: UI.bad, fontWeight: 700 }}>The game is over and the goal was not met.</p>
      ) : null}
      <ObjectiveList objs={objs} />
      {g && (
        <div className="hn-card" style={{ margin: '0.5rem 0 0.9rem' }}>
          <Stat label="Your net worth" icon="worth" value={d(g.worth)} />
          <Stat label={g.goal.kind === 'target' ? 'The goal' : 'The richest rival'} icon="chapter" value={d(g.target)} />
          <Stat label="Your place" icon="standing" value={`${PLACE_WORD[g.place - 1]} of five`} tone={g.place === 1 ? 'good' : undefined} />
        </div>
      )}
      <Section title="The five houses" icon="rivals">
        <table className="hn-table">
          <caption className="kit-sr-only">Net worth today, richest first</caption>
          <tbody>
            {ranking.map((r, i) => (
              <tr key={r.id} style={r.id === 'player' ? { fontWeight: 700 } : undefined}>
                <td style={{ width: '2rem', color: UI.textSoft }}>{i + 1}.</td>
                <td><span className="hn-swatch" style={{ background: HOUSE_COLOUR[r.id], display: 'inline-block', marginRight: '0.4rem' }} aria-hidden />{r.name}{r.id === 'player' ? ' (you)' : ''}</td>
                <td className="num">{d(r.worth)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Section>
      <p style={SOFT}>Every part of the house and every region of the map is open. The game runs to 1 January 1484, or until the Medici call in a debt.</p>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// Rivals

export function RivalsPanel({ s }: { s: GameState }) {
  const me = netWorth(s, 'player');
  // Varied fortunes only: each rival's temperament (sim/variety.ts). A faithful game has none.
  const tempers: Partial<Record<HouseId, { name: string; blurb: string }>> = Object.fromEntries(temperaments(s).map(t => [t.id, t]));
  // Story: the hostile houses scheme only once agents open, and the Medici lend once credit does.
  const schemes = systemOpen(s, 'agents');
  const blurb = (id: HouseId, text: string) => (id === 'medici' && !systemOpen(s, 'credit')
    ? `Tommaso Portinari keeps the Bruges branch, and the Medici lend to everyone. ${lockedText('credit')}`
    : text);
  return (
    <div>
      <Title icon="rivals">The other houses</Title>
      {s.options.variety && <p style={SOFT}>Varied fortunes: each rival keeps a temperament of its own, drawn when the house was founded.</p>}
      <div className="hn-card" style={{ marginBottom: '0.9rem' }}><Stat label="Your house" icon="worth" value={d(me)} /></div>
      {HOUSES.map(def => {
        const h = s.houses[def.id];
        const sum = houseSummary(s, def.id);
        const worth = netWorth(s, def.id);
        const watched = h.watchedUntil > s.day;
        return (
          <Section key={def.id} title={h.name}>
            <div className="hn-rival" style={{ borderLeftColor: HOUSE_COLOUR[def.id] }}>
              <p style={{ ...SOFT, marginTop: 0 }}>{blurb(def.id, def.blurb)}</p>
              <Stat label="Net worth" icon="worth" value={d(worth)} tone={worth > me ? 'warn' : undefined} />
              <Stat label="Towards you" icon="rivals" value={def.temper === 'hostile' ? 'Hostile' : def.temper === 'rival' ? 'Rival' : 'Friendly'} tone={def.temper === 'hostile' ? 'bad' : undefined} />
              {tempers[def.id] && (
                <>
                  <Stat label="Its style" icon="standing" value={tempers[def.id]!.name} />
                  <p style={{ ...SOFT, margin: '0.1rem 0 0.35rem' }}>{tempers[def.id]!.blurb}</p>
                </>
              )}
              <Stat label="Ships and trains" icon="cog" value={sum.traders} />
              <Stat label="Companies" icon="company" value={sum.companies} />
              <Stat label="Agents" icon="agent" value={sum.agents} />
              <Stat label="Works" icon="agency" value={sum.buildings.length ? [...new Set(sum.buildings.map(b => CITY[b.city].name))].join(', ') : 'none'} />
              {watched && <Stat label="Cash (your spy)" icon="ducats" value={d(h.cash)} />}
            </div>
          </Section>
        );
      })}
      {schemes ? (
        <p style={SOFT}>Hostile houses scheme against you: raids on your trains, sabotage, slander at court, dumping goods where you sell. An agent on guard at a court, or watching them, foils it.</p>
      ) : (
        <p style={SOFT} id="hn-rivals-quiet">
          St Pol and Doria are watching your house, but will not move against it until agents open
          (chapter {unlockChapter('agents') + 1}, {CHAPTERS[unlockChapter('agents')].title}). From then on they scheme: raids on your
          trains, sabotage, slander at court, dumping goods where you sell, and an agent on guard or watching them foils it.
        </p>
      )}
    </div>
  );
}

export { yearOf };
