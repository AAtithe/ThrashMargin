/**
 * The tech tree. The classic tree is three branches of four. The expanded tree runs over five
 * eras with prerequisites that cross branches, and groups each choice of one (doctrine, economy,
 * government) in a box that says what it closes, so a player sees the cost of a choice before
 * making it rather than afterwards from a greyed-out card.
 */
import {
  BRANCH_LABELS, BRANCH_ORDER, ERA_NAMES, FORKS, branchTechs, closedBy, explain, researchProgress, techTreeOf,
  type GameAction, type GameState, type TechBranch, type TechDef,
} from 'shared/sim';
import { FONT, UI } from '../theme';
import Icon from './Icon';
import { Button, Card, Cost, Muted } from './ui';

const BRANCH_COLOR: Record<TechBranch, string> = { military: UI.attack, economic: UI.gold, expansion: UI.move };
const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V'];

export default function ResearchPanel({ state, act }: { state: GameState; act: (a: GameAction) => void }) {
  const me = state.factions[state.activeFaction];
  const cfg = state.config;
  if (!cfg.enableTechTree) return <Card><Muted>The tech tree is off in this game.</Muted></Card>;
  const expanded = techTreeOf(cfg) === 'expanded';
  const progress = researchProgress(cfg, me.research);
  const victory = cfg.enableAltVictory
    ? expanded ? ' Researching any capstone wins the game.' : ' Completing a branch wins the game.'
    : '';
  return (
    <div style={{ display: 'grid', gap: 10 }}>
      <Muted style={{ fontSize: 11.5 }}>
        Each technology costs 1 action plus its price.
        {expanded ? ' Some need work in another branch first, and three are choices of one: taking an option closes the others for the rest of the game.' : ''}
        {victory}
      </Muted>
      {BRANCH_ORDER.map(branch => {
        const list = branchTechs(cfg, branch);
        const done = list.filter(d => me.research.includes(d.id)).length;
        const open = list.filter(d => !closedBy(cfg, me.research, d)).length;
        const road = progress.find(p => p.branch === branch)!;
        return (
          <Card key={branch}
            title={<span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: UI.text }}><span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: 2, background: BRANCH_COLOR[branch] }} />{BRANCH_LABELS[branch]}</span>}
            right={<span style={{ fontSize: 11, color: UI.textFaint }}>{done}/{open}{expanded && cfg.enableAltVictory ? ` · capstone road ${road.have}/${road.need}` : ''}</span>}>
            <div style={{ display: 'grid', gap: 6 }}>
              {expanded ? <Eras state={state} list={list} act={act} /> : list.map(d => <TechRow key={d.id} state={state} d={d} act={act} />)}
            </div>
          </Card>
        );
      })}
    </div>
  );
}

/** One branch of the expanded tree, era by era, with each choice of one boxed together. */
function Eras({ state, list, act }: { state: GameState; list: TechDef[]; act: (a: GameAction) => void }) {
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
            {here.filter(d => !d.fork).map(d => <TechRow key={d.id} state={state} d={d} act={act} />)}
            {forks.map(fork => {
              const options = here.filter(d => d.fork === fork);
              const chosen = options.find(d => state.factions[state.activeFaction].research.includes(d.id));
              return (
                <div key={fork} role="group" aria-label={`${FORKS[fork].name}: choose one`}
                  style={{ display: 'grid', gap: 6, padding: 8, borderRadius: 8, border: `1px solid ${UI.ruleStrong}`, background: UI.panelSunk }}>
                  <div style={{ fontSize: 12, fontWeight: 600, color: UI.text }}>
                    {FORKS[fork].name}{chosen ? `: ${chosen.name}` : ': choose one'}
                  </div>
                  {!chosen && <div style={{ fontSize: 11, color: UI.textSoft }}>{FORKS[fork].desc}</div>}
                  {options.map(d => <TechRow key={d.id} state={state} d={d} act={act} />)}
                </div>
              );
            })}
          </div>
        );
      })}
    </>
  );
}

function TechRow({ state, d, act }: { state: GameState; d: TechDef; act: (a: GameAction) => void }) {
  const me = state.factions[state.activeFaction];
  const done = me.research.includes(d.id);
  const shut = closedBy(state.config, me.research, d);
  const a: GameAction = { type: 'RESEARCH', techId: d.id };
  const why = done ? null : explain(state, a);
  const locked = !done && !shut && (d.prereqs.some(id => !me.research.includes(id)) || (!!d.anyOf && !d.anyOf.some(id => me.research.includes(id))));
  return (
    <div style={{
      display: 'flex', gap: 8, alignItems: 'center', padding: '7px 9px', borderRadius: 6,
      background: done ? UI.goodBg : shut ? UI.panelSunk : UI.panel,
      border: `1px ${locked || shut ? 'dashed' : 'solid'} ${done ? UI.goodRule : locked ? UI.ruleStrong : UI.rule}`,
    }}>
      <span style={{ fontFamily: FONT.data, fontSize: 10.5, color: UI.textFaint, width: 14 }}>{d.tier}</span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 12.5, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', color: locked || shut ? UI.textSoft : UI.text }}>
          {d.name}
          {done && <Icon name="check" size={12} color={UI.good} />}
          {d.capstone && <span style={{ fontSize: 10, fontWeight: 600, padding: '1px 5px', borderRadius: 4, background: UI.accentBg, color: UI.text }}>Capstone</span>}
          {shut && <span style={{ fontSize: 10.5, fontWeight: 600, color: UI.textSoft }}>Closed</span>}
        </div>
        <div style={{ fontSize: 11, color: UI.textSoft }}>{d.desc}</div>
      </div>
      {!done && !shut && (
        <div style={{ textAlign: 'right' }}>
          <Cost gold={d.cost.gold} mat={d.cost.mat} have={me.resources} />
          <div style={{ marginTop: 4 }}>
            <Button small icon="research" disabled={!!why} disabledReason={why} reasonEnd wrapStyle={{ maxWidth: 150 }} onClick={() => act(a)}>Research</Button>
          </div>
        </div>
      )}
    </div>
  );
}
