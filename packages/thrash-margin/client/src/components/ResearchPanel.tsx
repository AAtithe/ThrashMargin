/**
 * The tech tree. The classic tree is three branches of four. The expanded tree runs over five
 * eras with prerequisites that cross branches, and groups each choice of one (doctrine, economy,
 * government) in a box that says what it closes, so a player sees the cost of a choice before
 * making it rather than afterwards from a greyed-out card.
 *
 * A planner on top: every row says what it unlocks, a locked row can show the whole chain still
 * needed with its total price (and rings those rows), a filter shows only what is open now, and a
 * branch folds away. All of it reads the tree itself (`techsFor`, `techFor`, `closedBy`,
 * `techReady`) and the engine's prices (`apCost`), so the plan cannot disagree with the game.
 */
import { useMemo, useState } from 'react';
import {
  BRANCH_LABELS, BRANCH_ORDER, ERA_NAMES, FORKS, apCost, branchTechs, closedBy, explain, researchProgress, techFor,
  techReady, techTreeOf, techsFor,
  type GameAction, type GameState, type TechBranch, type TechDef,
  techCostFor,
} from 'shared/sim';
import { FONT, UI } from '../theme';
import { Toggle } from '../lib/Kit';
import Icon from './Icon';
import { Button, Card, Cost, Muted } from './ui';

const BRANCH_COLOR: Record<TechBranch, string> = { military: UI.attack, economic: UI.gold, expansion: UI.move };
const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V'];

const COLLAPSED_KEY = 'tm_research_collapsed';
const FILTER_KEY = 'tm_research_ready_only';

function readCollapsed(): Set<TechBranch> {
  try {
    const raw = JSON.parse(localStorage.getItem(COLLAPSED_KEY) ?? '[]');
    return new Set(Array.isArray(raw) ? raw.filter((b): b is TechBranch => BRANCH_ORDER.includes(b)) : []);
  } catch { return new Set(); }
}
function readReadyOnly(): boolean {
  try { return localStorage.getItem(FILTER_KEY) === '1'; } catch { return false; }
}

/** The chain still needed before a technology can be researched, itself included, oldest first. */
interface Plan {
  target: string;
  ids: string[];
  gold: number;
  mat: number;
  actions: number;
  /** Why the chain cannot be finished (a choice of one already closed it), or null. */
  blocked: string | null;
}

function planFor(state: GameState, id: string): Plan {
  const cfg = state.config;
  const research = state.factions[state.activeFaction].research;
  const out: string[] = [];
  const seen = new Set<string>();
  let blocked: string | null = null;
  const visit = (tid: string) => {
    if (seen.has(tid) || research.includes(tid)) return;
    seen.add(tid);
    const d = techFor(cfg, tid);
    if (!d) return;
    const shut = closedBy(cfg, research, d);
    if (shut) { blocked ??= `${d.name} is closed: you chose ${shut.name}.`; return; }
    d.prereqs.forEach(visit);
    if (d.anyOf && !d.anyOf.some(x => research.includes(x))) {
      // A choice of several: one already in the plan, else the first still open (as victoryPath does).
      const open = d.anyOf.filter(x => { const o = techFor(cfg, x); return o && !closedBy(cfg, research, o); });
      const pick = open.find(x => seen.has(x)) ?? open[0];
      if (pick) visit(pick); else blocked ??= `Every route to ${d.name} is closed.`;
    }
    out.push(tid);
  };
  visit(id);
  let gold = 0, mat = 0, actions = 0;
  for (const tid of out) {
    const price = techCostFor(state.factions[state.activeFaction], techFor(cfg, tid)!);
    gold += price.gold;
    mat += price.mat;
    actions += apCost(state, { type: 'RESEARCH', techId: tid });
  }
  return { target: id, ids: out, gold, mat, actions, blocked };
}

interface RowCtx {
  state: GameState;
  act: (a: GameAction) => void;
  unlocks: Map<string, TechDef[]>;
  plan: Plan | null;
  onPlan: (id: string | null) => void;
  readyOnly: boolean;
}

export default function ResearchPanel({ state, act }: { state: GameState; act: (a: GameAction) => void }) {
  const me = state.factions[state.activeFaction];
  const cfg = state.config;
  const [collapsed, setCollapsed] = useState<Set<TechBranch>>(readCollapsed);
  const [readyOnly, setReadyOnly] = useState(readReadyOnly);
  const [planId, setPlanId] = useState<string | null>(null);
  // What each technology opens: the reverse of every prerequisite and every "one of these".
  const unlocks = useMemo(() => {
    const m = new Map<string, TechDef[]>();
    for (const d of techsFor(cfg)) for (const p of [...d.prereqs, ...(d.anyOf ?? [])]) m.set(p, [...(m.get(p) ?? []), d]);
    return m;
  }, [cfg]);
  const plan = planId && !me.research.includes(planId) ? planFor(state, planId) : null;

  if (!cfg.enableTechTree) return <Card><Muted>The tech tree is off in this game.</Muted></Card>;
  const expanded = techTreeOf(cfg) === 'expanded';
  const progress = researchProgress(cfg, me.research);
  const victory = cfg.enableAltVictory
    ? expanded ? ' Researching any capstone wins the game.' : ' Completing a branch wins the game.'
    : '';
  const toggleBranch = (b: TechBranch) => setCollapsed(prev => {
    const next = new Set(prev);
    if (next.has(b)) next.delete(b); else next.add(b);
    try { localStorage.setItem(COLLAPSED_KEY, JSON.stringify([...next])); } catch { /* not remembered */ }
    return next;
  });
  const setReady = (v: boolean) => {
    setReadyOnly(v);
    try { localStorage.setItem(FILTER_KEY, v ? '1' : '0'); } catch { /* not remembered */ }
  };
  const ctx: RowCtx = { state, act, unlocks, plan, onPlan: setPlanId, readyOnly };
  return (
    <div style={{ display: 'grid', gap: 10 }}>
      <Muted style={{ fontSize: 11.5 }}>
        Each technology costs 1 action plus its price.
        {expanded ? ' Some need work in another branch first, and three are choices of one: taking an option closes the others for the rest of the game.' : ''}
        {victory}
      </Muted>
      <Toggle id="tm-research-ready" pressed={readyOnly} onPressedChange={setReady}>Available now only</Toggle>
      {BRANCH_ORDER.map(branch => {
        const list = branchTechs(cfg, branch);
        const done = list.filter(d => me.research.includes(d.id)).length;
        const open = list.filter(d => !closedBy(cfg, me.research, d)).length;
        const road = progress.find(p => p.branch === branch)!;
        const shown = readyOnly ? list.filter(d => techReady(cfg, me.research, d)) : list;
        const folded = collapsed.has(branch);
        const inPlan = plan ? list.filter(d => plan.ids.includes(d.id)).length : 0;
        return (
          <Card key={branch}>
            <button type="button" className="tm-btn tm-research-branch" aria-expanded={!folded} onClick={() => toggleBranch(branch)}
              style={{ display: 'flex', alignItems: 'center', gap: 8, width: '100%', minHeight: 40, margin: '-8px 0 0', padding: '0 2px', background: 'none', border: 'none', color: UI.text, cursor: 'pointer', textAlign: 'left' }}>
              <span aria-hidden="true" style={{ display: 'inline-flex', color: UI.textSoft, transform: folded ? 'none' : 'rotate(90deg)', transition: 'transform 0.15s' }}><Icon name="next" size={12} /></span>
              <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: 2, background: BRANCH_COLOR[branch] }} />
              <span style={{ fontSize: 10.5, letterSpacing: '0.09em', textTransform: 'uppercase', fontWeight: 600, flex: 1 }}>{BRANCH_LABELS[branch]}</span>
              <span style={{ fontSize: 11, color: UI.textSoft }}>
                {done}/{open}{expanded && cfg.enableAltVictory ? ` · capstone road ${road.have}/${road.need}` : ''}{folded && inPlan ? ` · ${inPlan} in your plan` : ''}
              </span>
            </button>
            {!folded && (
              <div style={{ display: 'grid', gap: 6, marginTop: 6 }}>
                {shown.length === 0 && <Muted>Nothing in this branch can be researched right now.</Muted>}
                {expanded ? <Eras ctx={ctx} list={shown} /> : shown.map(d => <TechRow key={d.id} ctx={ctx} d={d} />)}
              </div>
            )}
          </Card>
        );
      })}
    </div>
  );
}

/** One branch of the expanded tree, era by era, with each choice of one boxed together. */
function Eras({ ctx, list }: { ctx: RowCtx; list: TechDef[] }) {
  const { state } = ctx;
  const tiers = [...new Set(list.map(d => d.tier))].sort((a, b) => a - b);
  return (
    <>
      {tiers.map(tier => {
        const here = list.filter(d => d.tier === tier);
        const forks = [...new Set(here.filter(d => d.fork).map(d => d.fork!))];
        return (
          <div key={tier} style={{ display: 'grid', gap: 6 }}>
            <div style={{ fontSize: 10.5, letterSpacing: 0.6, textTransform: 'uppercase', color: UI.textFaint, marginTop: tier === tiers[0] ? 0 : 4 }}>
              Era {ROMAN[tier]} · {ERA_NAMES[tier]}
            </div>
            {here.filter(d => !d.fork).map(d => <TechRow key={d.id} ctx={ctx} d={d} />)}
            {forks.map(fork => {
              const options = here.filter(d => d.fork === fork);
              const chosen = techsFor(state.config).find(d => d.fork === fork && state.factions[state.activeFaction].research.includes(d.id));
              return (
                <div key={fork} role="group" aria-label={`${FORKS[fork].name}: choose one`}
                  style={{ display: 'grid', gap: 6, padding: 8, borderRadius: 8, border: `1px solid ${UI.ruleStrong}`, background: UI.panelSunk }}>
                  <div style={{ fontSize: 12, fontWeight: 600, color: UI.text }}>
                    {FORKS[fork].name}{chosen ? `: ${chosen.name}` : ': choose one'}
                  </div>
                  {!chosen && <div style={{ fontSize: 11, color: UI.textSoft }}>{FORKS[fork].desc}</div>}
                  {options.map(d => <TechRow key={d.id} ctx={ctx} d={d} />)}
                </div>
              );
            })}
          </div>
        );
      })}
    </>
  );
}

function TechRow({ ctx, d }: { ctx: RowCtx; d: TechDef }) {
  const { state, act, unlocks, plan, onPlan } = ctx;
  const me = state.factions[state.activeFaction];
  const done = me.research.includes(d.id);
  const shut = closedBy(state.config, me.research, d);
  const a: GameAction = { type: 'RESEARCH', techId: d.id };
  const why = done ? null : explain(state, a);
  const locked = !done && !shut && (d.prereqs.some(id => !me.research.includes(id)) || (!!d.anyOf && !d.anyOf.some(id => me.research.includes(id))));
  const inPlan = !!plan && plan.ids.includes(d.id);
  const isTarget = !!plan && plan.target === d.id;
  const opens = (unlocks.get(d.id) ?? []).filter(o => !me.research.includes(o.id));
  return (
    <div data-tech={d.id} data-in-plan={inPlan || undefined} style={{
      display: 'grid', gap: 6, padding: '7px 9px', borderRadius: 6,
      background: done ? UI.goodBg : inPlan ? UI.accentBg : shut ? UI.panelSunk : UI.panel,
      border: `1px ${(locked || shut) && !inPlan ? 'dashed' : 'solid'} ${done ? UI.goodRule : inPlan ? UI.accent : locked ? UI.ruleStrong : UI.rule}`,
    }}>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <span style={{ fontFamily: FONT.data, fontSize: 10.5, color: UI.textFaint, width: 14 }}>{d.tier}</span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 12.5, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', color: (locked || shut) && !inPlan ? UI.textSoft : UI.text }}>
            {d.name}
            {done && <Icon name="check" size={12} color={UI.good} />}
            {d.capstone && <span style={{ fontSize: 10, fontWeight: 600, padding: '1px 5px', borderRadius: 4, background: UI.accentBg, color: UI.text }}>Capstone</span>}
            {shut && <span style={{ fontSize: 10.5, fontWeight: 600, color: UI.textSoft }}>Closed</span>}
            {inPlan && !isTarget && <span style={{ fontSize: 10.5, fontWeight: 600, color: UI.text }}>In your plan</span>}
          </div>
          <div style={{ fontSize: 11, color: UI.textSoft }}>{d.desc}</div>
          {opens.length > 0 && !shut && (
            <div style={{ fontSize: 11, color: UI.textSoft, marginTop: 2 }}>Unlocks: {opens.map(o => o.name).join(', ')}</div>
          )}
        </div>
        {!done && !shut && (
          <div style={{ textAlign: 'right', display: 'grid', justifyItems: 'end', gap: 4 }}>
            <Cost gold={techCostFor(me, d).gold} mat={techCostFor(me, d).mat} have={me.resources} />
            <Button small icon="research" disabled={!!why} disabledReason={why} reasonEnd wrapStyle={{ maxWidth: 150 }} onClick={() => act(a)}>Research</Button>
            {locked && (
              <Button small tone="quiet" onClick={() => onPlan(isTarget ? null : d.id)} ariaLabel={isTarget ? `Hide the path to ${d.name}` : `Show the path to ${d.name}`}>
                {isTarget ? 'Hide path' : 'Show path'}
              </Button>
            )}
          </div>
        )}
      </div>
      {isTarget && plan && <PlanSummary state={state} plan={plan} />}
    </div>
  );
}

function PlanSummary({ state, plan }: { state: GameState; plan: Plan }) {
  const names = plan.ids.map(id => techFor(state.config, id)?.name ?? id);
  const n = plan.ids.length;
  return (
    <div role="status" style={{ fontSize: 11.5, color: UI.text, lineHeight: 1.5, borderTop: `1px solid ${UI.rule}`, paddingTop: 6 }}>
      {plan.blocked ? (
        <span style={{ color: UI.warn }}>{plan.blocked}</span>
      ) : (
        <>
          <div>In order: {names.join(', then ')}.</div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginTop: 2 }}>
            <b>{n} technolog{n === 1 ? 'y' : 'ies'}</b>
            <Cost gold={plan.gold} mat={plan.mat} />
            <span>{plan.actions} action{plan.actions === 1 ? '' : 's'}</span>
          </div>
        </>
      )}
    </div>
  );
}
