/**
 * The selected territory: what it produces, what defends it, and (if it is yours) recruiting,
 * building and raising the settlement. For anybody else's territory, intelligence and spies.
 */
import { useEffect, useState } from 'react';
import {
  BASE_BUILDINGS, BUILDING_UPGRADES, BUILDINGS, LEVELS, MAX_LV, SPY_REVEAL_COST, SPY_SABOTAGE_COST,
  defenceOf, explain, factionName, foodOf, fortificationOf, goldOf, incomeOf, matOf, neighboursOf, popOf,
  recruitCostOf, researchOf, slotsOf, terrainOf, troopCapOf, upgradeCost, FACTION_COLORS, NEUTRAL,
  type BuildingType, type GameAction, type GameState, type Territory,
  fxOf,
  WONDERS, WONDER_BY_ID,
} from 'shared/sim';
import { FONT, UI, signed } from '../theme';
import Icon from './Icon';
import { PIP } from './MapView';
import { Button, Card, Chip, Cost, Label, Muted, Stat, Stepper, Why } from './ui';

const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'];

interface Props {
  state: GameState;
  node: Territory;
  visible: boolean;
  act: (a: GameAction) => void;
  onPlanAssault: (target: number) => void;
}

export default function TerritoryPanel({ state, node, visible, act, onPlanAssault }: Props) {
  const me = state.activeFaction;
  const mine = node.owner === me;
  const f = state.factions[me];
  const research = researchOf(state, node.owner);
  const fc = FACTION_COLORS[node.owner] ?? FACTION_COLORS[0];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <Card>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ width: 10, height: 10, borderRadius: 3, background: fc.fill, border: `1px solid ${fc.edge}` }} />
          <h3 style={{ margin: 0, fontFamily: FONT.display, fontSize: 19, fontWeight: 600 }}>{node.name}</h3>
          <span style={{ fontFamily: FONT.data, fontSize: 12, color: UI.textSoft }}>Lv {ROMAN[node.lv]}</span>
          <span style={{ flex: 1 }} />
          {node.capital && <span title="Capital" style={{ color: UI.accent }}><Icon name="capital" size={15} /></span>}
          {node.stronghold && <span title="Stronghold: +3 gold" style={{ color: '#f0b64f' }}><Icon name="stronghold" size={15} /></span>}
        </div>
        <Muted style={{ marginTop: 4 }}>
          {node.owner === NEUTRAL ? 'Neutral' : factionName(state, node.owner)} · {terrainOf(node.terrain).label}: {terrainOf(node.terrain).note}
        </Muted>
        {visible ? (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '10px 12px', marginTop: 12 }}>
            <Stat label="Troops" value={`${node.troops}/${troopCapOf(node, research)}`} />
            <Stat label="Defence" value={defenceOf(node, research)} sub={`${node.troops} + ${fortificationOf(node, research)} fixed`} />
            <Stat label="Slots" value={`${node.buildings.length}/${slotsOf(node)}`} />
            <Stat label="Gold" value={signed(goldOf(node, research))} color={UI.gold} />
            <Stat label="Food" value={signed(foodOf(node, research))} color={UI.food} />
            <Stat label="Materials" value={signed(matOf(node, research))} color={UI.mat} />
          </div>
        ) : (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 12, color: UI.textSoft, fontSize: 12 }}>
            <Icon name="fog" /> Beyond your sight. Its garrison and buildings are unknown.
          </div>
        )}
        {node.wonder && WONDER_BY_ID[node.wonder] && (
          <div style={{ marginTop: 10, padding: '7px 9px', borderRadius: 6, background: UI.panelSunk, border: `1px solid ${UI.ruleStrong}` }}>
            <div style={{ fontSize: 12.5, fontWeight: 600 }}>{WONDER_BY_ID[node.wonder].name}</div>
            <div style={{ fontSize: 11, color: UI.textSoft }}>{WONDER_BY_ID[node.wonder].desc} Whoever holds {node.name} holds it.</div>
          </div>
        )}
        {visible && node.buildings.length > 0 && !mine && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
            {node.buildings.map((b, i) => <BuildingTag key={i} b={b} />)}
          </div>
        )}
      </Card>

      {mine ? (
        <>
          <Recruit state={state} node={node} act={act} />
          <Buildings state={state} node={node} act={act} />
          <Settlement state={state} node={node} act={act} />
          {state.config.enableWonders && !node.wonder && <Wonders state={state} node={node} act={act} />}
          <Muted style={{ fontSize: 11.5 }}>
            Click a highlighted neighbour to attack it, or any of your territories to march troops there.
          </Muted>
        </>
      ) : (
        <>
          {neighboursOf(state, node.id).some(m => state.nodes[m].owner === me) && (
            <Button tone="attack" icon="attack" full onClick={() => onPlanAssault(node.id)}>Plan an assault on {node.name}</Button>
          )}
          {state.config.enableSpies && (
            <Card title="Spies" right={<Chip kind="influence" value={f.resources.influence} compact />}>
              <div style={{ display: 'grid', gap: 8 }}>
                <SpyRow
                  label="Watch it" desc={`See its garrison for 3 turns`} cost={SPY_REVEAL_COST}
                  why={explain(state, { type: 'SPY', nodeId: node.id, mode: 'reveal' })}
                  onClick={() => act({ type: 'SPY', nodeId: node.id, mode: 'reveal' })}
                />
                <SpyRow
                  label="Sabotage" desc="Wreck its best building one tier" cost={SPY_SABOTAGE_COST}
                  why={explain(state, { type: 'SPY', nodeId: node.id, mode: 'sabotage' })}
                  onClick={() => act({ type: 'SPY', nodeId: node.id, mode: 'sabotage' })}
                />
              </div>
            </Card>
          )}
        </>
      )}
    </div>
  );
}

function SpyRow({ label, desc, cost, why, onClick }: { label: string; desc: string; cost: number; why: string | null; onClick: () => void }) {
  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 13, fontWeight: 600 }}>{label}</div>
          <div style={{ fontSize: 11, color: UI.textSoft }}>{desc}</div>
        </div>
        <Cost influence={cost} />
        <Button small icon="spy" onClick={onClick} disabled={!!why}>Go</Button>
      </div>
      <Why text={why} />
    </div>
  );
}

function BuildingTag({ b }: { b: BuildingType }) {
  const d = BUILDINGS[b];
  return (
    <span title={d.desc} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '3px 7px', borderRadius: 5, background: UI.panel, border: `1px solid ${UI.rule}`, fontSize: 11.5 }}>
      <span style={{ width: 7, height: 7, borderRadius: 2, background: PIP[d.family] }} />{d.name}
    </span>
  );
}

function Recruit({ state, node, act }: { state: GameState; node: Territory; act: (a: GameAction) => void }) {
  const f = state.factions[state.activeFaction];
  const cost = recruitCostOf(state, state.activeFaction);
  const room = troopCapOf(node, fxOf(f)) - node.troops;
  const max = Math.max(0, Math.min(room, Math.floor(f.resources.gold / cost)));
  const [n, setN] = useState(Math.min(5, max));
  useEffect(() => { setN(v => Math.max(max ? 1 : 0, Math.min(v || Math.min(5, max), max))); }, [max, node.id]);
  const action: GameAction = { type: 'RECRUIT', nodeId: node.id, amount: Math.max(1, n) };
  const why = explain(state, action);
  // Food per turn now and after recruiting k here, read from the engine's own income on a board
  // with those troops added, so upkeep research and rounding are exactly what End turn will charge.
  const foodAfter = (k: number) => k <= 0 ? incomeOf(state, state.activeFaction).foodNet
    : incomeOf({ ...state, nodes: state.nodes.map(t => (t.id === node.id ? { ...t, troops: t.troops + k } : t)) }, state.activeFaction).foodNet;
  const foodNow = foodAfter(0);
  const foodThen = foodAfter(Math.max(1, n));
  // The most this territory can take while food per turn stays at or above nought.
  let fed = 0;
  if (foodNow >= 0) { let lo = 0, hi = max; while (lo < hi) { const mid = Math.ceil((lo + hi) / 2); if (foodAfter(mid) >= 0) lo = mid; else hi = mid - 1; } fed = lo; }
  return (
    <Card title="Recruit" right={<span style={{ fontSize: 11, color: UI.textFaint }}>{cost} gold each · no action cost</span>}>
      {room < 1 ? (
        <Muted>At capacity ({troopCapOf(node, fxOf(f))}). Barracks, forts and higher levels raise it.</Muted>
      ) : (
        <>
          <Stepper value={n} min={max ? 1 : 0} max={max} onChange={setN} />
          <div id="tm-recruit-food" style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginTop: 8, fontSize: 11.5, color: UI.textSoft }}>
            <span>
              Food per turn <span className="tm-num" style={{ fontFamily: FONT.data, color: foodNow < 0 ? UI.bad : UI.text }}>{signed(foodNow)}</span>
              {' → '}
              <b className="tm-num" style={{ fontFamily: FONT.data, color: foodThen < 0 ? UI.bad : UI.text }}>{signed(foodThen)}</b>
            </span>
            <span style={{ flex: 1 }} />
            {max > 0 && (foodNow < 0
              ? <span style={{ color: UI.bad }}>Already short of food</span>
              : <Button small tone="quiet" disabled={fed < 1 || fed === n} disabledReason={fed < 1 ? 'Even one more would leave food short' : null} reasonEnd onClick={() => setN(fed)} title="The most you can recruit here and still keep food per turn at or above 0">
                  {fed < 1 ? 'None fed' : `Most fed: ${fed}`}
                </Button>)}
          </div>
          {foodThen < 0 && <div style={{ fontSize: 11, color: UI.warn, marginTop: 4 }}>At this food rate troops starve once your stores run out ({f.resources.food} in store).</div>}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', marginTop: 8 }}>
            <Button id="tm-recruit" small tone="primary" icon="troops" disabled={!!why || n < 1} onClick={() => act(action)}>Recruit {n} for {n * cost}</Button>
          </div>
          <Why text={max < 1 ? why : null} />
        </>
      )}
    </Card>
  );
}

function Buildings({ state, node, act }: { state: GameState; node: Territory; act: (a: GameAction) => void }) {
  const f = state.factions[state.activeFaction];
  const free = slotsOf(node) - node.buildings.length;
  const [open, setOpen] = useState(false);
  useEffect(() => { setOpen(false); }, [node.id]);
  return (
    <Card title={`Buildings ${node.buildings.length}/${slotsOf(node)}`}>
      <div style={{ display: 'grid', gap: 6 }}>
        {node.buildings.map((b, i) => {
          const up = BUILDING_UPGRADES[b];
          const a: GameAction | null = up ? { type: 'BUILD', nodeId: node.id, building: up } : null;
          const why = a ? explain(state, a) : null;
          return (
            <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 8px', background: UI.panel, borderRadius: 6, border: `1px solid ${UI.rule}` }}>
              <span style={{ width: 8, height: 8, borderRadius: 2, background: PIP[BUILDINGS[b].family] }} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 12.5, fontWeight: 600 }}>{BUILDINGS[b].name}</div>
                <div style={{ fontSize: 11, color: UI.textSoft }}>{BUILDINGS[b].desc}</div>
              </div>
              {up && a && (
                <div style={{ textAlign: 'right' }}>
                  <Button small icon="upgrade" disabled={!!why} disabledReason={why} reasonEnd wrapStyle={{ maxWidth: 150 }} onClick={() => act(a)} title={why ? undefined : `Upgrade to ${BUILDINGS[up].name}: ${BUILDINGS[up].desc}`}>{BUILDINGS[up].name}</Button>
                  <div style={{ marginTop: 3 }}><Cost gold={BUILDINGS[up].cost.gold} mat={BUILDINGS[up].cost.mat} have={f.resources} /></div>
                </div>
              )}
            </div>
          );
        })}
        {free > 0 && !open && (
          <Button id="tm-build-open" icon="build" onClick={() => setOpen(true)} full>{`Build in ${free === 1 ? 'the free slot' : `one of ${free} free slots`}`}</Button>
        )}
        {free > 0 && open && (
          <div style={{ display: 'grid', gap: 6 }}>
            {BASE_BUILDINGS.map(b => {
              const a: GameAction = { type: 'BUILD', nodeId: node.id, building: b };
              const why = explain(state, a);
              return (
                <button key={b} type="button" id={`tm-build-${b}`} className="tm-btn tm-row-hover" disabled={!!why} onClick={() => { act(a); setOpen(false); }}
                  style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '7px 9px', borderRadius: 6, background: UI.panelSunk, border: `1px ${why ? 'dashed' : 'solid'} ${why ? UI.ruleStrong : UI.rule}`, cursor: why ? 'not-allowed' : 'pointer', textAlign: 'left', opacity: 1 }}>
                  <span style={{ width: 8, height: 8, borderRadius: 2, background: PIP[BUILDINGS[b].family] }} />
                  <span style={{ flex: 1 }}>
                    <span style={{ fontSize: 12.5, fontWeight: 600, display: 'block', color: why ? UI.textSoft : UI.text }}>{BUILDINGS[b].name}</span>
                    <span style={{ fontSize: 11, color: UI.textSoft }}>{BUILDINGS[b].desc}</span>
                    {why && <span style={{ fontSize: 11, color: UI.warn, display: 'block', marginTop: 2 }}>{why}</span>}
                  </span>
                  <Cost gold={BUILDINGS[b].cost.gold} mat={BUILDINGS[b].cost.mat} have={f.resources} />
                </button>
              );
            })}
            <Button small tone="quiet" onClick={() => setOpen(false)}>Cancel</Button>
          </div>
        )}
        {free <= 0 && node.buildings.length === 0 && <Muted>No slots.</Muted>}
      </div>
      <div style={{ fontSize: 11, color: UI.textFaint, marginTop: 8 }}>Building or upgrading costs 1 action.</div>
    </Card>
  );
}

function Settlement({ state, node, act }: { state: GameState; node: Territory; act: (a: GameAction) => void }) {
  const f = state.factions[state.activeFaction];
  const cost = upgradeCost(node, fxOf(f));
  if (!cost) return <Card title="Settlement"><Muted>{node.name} is at the highest level.</Muted></Card>;
  const to = node.lv + 1;
  const a: GameAction = { type: 'UPGRADE', nodeId: node.id };
  const why = explain(state, a);
  return (
    <Card title={`Raise to level ${ROMAN[to]}`} right={<Cost gold={cost.gold} mat={cost.mat} pop={cost.pop} have={f.resources} />}>
      <div style={{ display: 'flex', gap: 14, fontSize: 12, color: UI.textSoft, flexWrap: 'wrap' }}>
        <span>Slots {LEVELS.slots[node.lv]} → <b style={{ color: UI.text }}>{LEVELS.slots[to]}</b></span>
        <span>Capacity +{LEVELS.troopCap[to] - LEVELS.troopCap[node.lv]}</span>
        <span>Gold +{LEVELS.gold[to] - LEVELS.gold[node.lv]}</span>
        <span>Food +{LEVELS.food[to] - LEVELS.food[node.lv]}</span>
        <span>Defence +{to > 1 ? (node.lv > 1 ? 1 : 2) : 0}</span>
      </div>
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 8 }}>
        <Button small icon="upgrade" disabled={!!why || node.lv >= MAX_LV} onClick={() => act(a)}>Raise settlement</Button>
      </div>
      <Why text={why} />
      {popOf(node, fxOf(f)) > 0 && <div style={{ fontSize: 11, color: UI.textFaint, marginTop: 6 }}>Farms here grow {popOf(node, fxOf(f))} population a turn.</div>}
    </Card>
  );
}

export { Label };

/** The wonders still unbuilt anywhere, and whether this territory can raise one now. */
function Wonders({ state, node, act }: { state: GameState; node: Territory; act: (a: GameAction) => void }) {
  const f = state.factions[state.activeFaction];
  const standing = new Set(state.nodes.map(n => n.wonder).filter(Boolean));
  const open = WONDERS.filter(w => !standing.has(w.id));
  const [shown, setShown] = useState(false);
  useEffect(() => { setShown(false); }, [node.id]);
  if (!open.length) return null;
  const ready = open.filter(w => !explain(state, { type: 'BUILD_WONDER', nodeId: node.id, wonder: w.id })).length;
  return (
    <Card title="Wonders" right={<span style={{ fontSize: 11, color: UI.textFaint }}>{open.length} unbuilt · one each in the world</span>}>
      <button type="button" className="tm-link-btn" aria-expanded={shown} onClick={() => setShown(v => !v)}
        style={{ background: 'none', border: 'none', padding: '4px 0', minHeight: 40, color: UI.text, cursor: 'pointer', fontSize: 12.5, textAlign: 'left', width: '100%' }}>
        {shown ? 'Hide the wonders' : ready ? `${ready} you could raise here now` : `See what ${node.name} would need`}
      </button>
      {shown && (
        <div style={{ display: 'grid', gap: 6, marginTop: 4 }}>
          {open.map(w => {
            const a: GameAction = { type: 'BUILD_WONDER', nodeId: node.id, wonder: w.id };
            const why = explain(state, a);
            return (
              <div key={w.id} style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '7px 9px', borderRadius: 6, background: UI.panel, border: `1px solid ${UI.rule}` }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 12.5, fontWeight: 600 }}>{w.name}</div>
                  <div style={{ fontSize: 11, color: UI.textSoft }}>{w.desc} Needs level {w.level}.</div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <Cost gold={w.cost.gold} mat={w.cost.mat} have={f.resources} />
                  <div style={{ marginTop: 4 }}>
                    <Button small icon="build" disabled={!!why} disabledReason={why} reasonEnd wrapStyle={{ maxWidth: 160 }} onClick={() => act(a)}>Raise</Button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}
