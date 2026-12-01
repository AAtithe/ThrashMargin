import { canAdvance, eraOf, eraTechsDone, pathAt } from '../sim/eras';
import { hasUpgrade, pathProblem, researchCostOf, researchProblem, researchTicksOf } from '../sim/research';
import { ERAS, ERA_ADVANCE, ERA_ORDER, ERA_PATHS, ERA_TECHS, ERA_TECH_ORDER, PATHS, UPGRADES, type EraId, type EraTechId, type PathId } from '../sim/rules';
import { TICKS_PER_SECOND } from '../sim/rules';
import type { GameAction, GameState } from '../sim/types';

/**
 * The era tree (2026-11-29, setup.eras; src/sim/eras.ts), on the Research tab: where the side stands,
 * the three paths when the next era's door is open, and every era's economy techs. The development
 * lines below (or beside, in the build window) carry the line marks, each now in its era.
 */
const ROMAN = ['', 'I', 'II', 'III', 'IV'] as const;

const secs = (ticks: number): string => {
  const s = Math.round(ticks / TICKS_PER_SECOND);
  return s >= 60 ? `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, '0')}s` : `${s}s`;
};

type TechState = 'done' | 'running' | 'ready' | 'blocked' | 'closed';

function techState(state: GameState, id: EraTechId): TechState {
  if (hasUpgrade(state, 0, id)) return 'done';
  if (state.players[0].research?.id === id) return 'running';
  const t = ERA_TECHS[id];
  if (t.path && pathAt(state, 0, PATHS[t.path].era) && pathAt(state, 0, PATHS[t.path].era) !== t.path) return 'closed';
  const why = researchProblem(state, 0, id);
  return !why || why === 'Not enough credits' || why === 'Already researching' ? 'ready' : 'blocked';
}

/** One sentence for where the side stands and what opens the next era. */
export function eraSummary(state: GameState): string {
  const era = eraOf(state, 0);
  const head = `Era ${ROMAN[era]}: ${ERAS[era].name}.`;
  if (era === 4) return `${head} The last era.`;
  const done = Math.min(ERA_ADVANCE, eraTechsDone(state, 0, era));
  const next = ERAS[(era + 1) as EraId];
  if (canAdvance(state, 0)) return `${head} The ${next.name} era is open: choose its ${next.choice!.toLowerCase()}.`;
  return `${head} ${done} of ${ERA_ADVANCE} ${ERAS[era].name} techs researched toward the ${next.name} era.`;
}

export function EraPanel({ state, dispatch }: { state: GameState; dispatch: (a: GameAction) => boolean }) {
  const era = eraOf(state, 0);
  const open = canAdvance(state, 0);
  const door = open ? ((era + 1) as 2 | 3 | 4) : null;
  return (
    <section className="fl-research fl-eras" data-testid="eras" data-era={era} aria-label="Eras">
      <p className="fl-era-now" aria-live="polite">
        {eraSummary(state)}
      </p>
      {door && (
        <div className="fl-era-door" role="group" aria-label={`${ERAS[door].choice}: choose one`} data-testid="era-door">
          <span className="fl-era-door-head">
            {ERAS[door].choice}: choose one. The other two, and their techs, close for the rest of the battle.
          </span>
          <div className="fl-era-paths">
            {ERA_PATHS[door].map(path => (
              <PathCard key={path} state={state} path={path} dispatch={dispatch} />
            ))}
          </div>
        </div>
      )}
      {ERA_ORDER.map(e => {
        const chosen = e > 1 ? pathAt(state, 0, e as 2 | 3 | 4) : null;
        const techs = ERA_TECH_ORDER.filter(id => ERA_TECHS[id].era === e && (!ERA_TECHS[id].path || ERA_TECHS[id].path === chosen));
        const where = e < era ? 'past' : e === era ? 'current' : 'future';
        return (
          <div key={e} className="fl-era" data-testid={`era-${e}`} data-state={where}>
            <span className="fl-era-head">
              Era {ROMAN[e]}: {ERAS[e].name}
              {chosen && <span className="fl-era-path-tag"> {PATHS[chosen].name}</span>}
            </span>
            <div className="fl-era-techs">
              {techs.map(id => (
                <TechCard key={id} state={state} id={id} dispatch={dispatch} />
              ))}
            </div>
            <span className="fl-era-note">
              {e === 1 ? 'Also in this era: every line’s Mk I.' : e === 2 ? 'Also in this era: every line’s Mk II.' : e === 3 ? 'Also in this era: the doctrines.' : 'The last techs, and the grand strategy’s own.'}
            </span>
          </div>
        );
      })}
    </section>
  );
}

function PathCard({ state, path, dispatch }: { state: GameState; path: PathId; dispatch: (a: GameAction) => boolean }) {
  const spec = PATHS[path];
  const why = pathProblem(state, 0, path);
  return (
    <div className="fl-era-path" data-testid={`path-${path}`}>
      <strong className="fl-line-name">{spec.name}</strong>
      <span className="fl-research-blurb">{spec.blurb}</span>
      <span className="fl-research-blurb">Opens {UPGRADES[spec.tech].name}: {UPGRADES[spec.tech].blurb.replace(/^[^.]*only\. /, '')}</span>
      <button
        type="button"
        className="fl-research-btn fl-line-adopt"
        disabled={!!why}
        aria-label={`Adopt ${spec.name}`}
        onClick={() => dispatch({ type: 'path', path })}
      >
        Adopt
      </button>
    </div>
  );
}

function TechCard({ state, id, dispatch }: { state: GameState; id: EraTechId; dispatch: (a: GameAction) => boolean }) {
  const spec = UPGRADES[id];
  const st = techState(state, id);
  const busy = state.players[0].research;
  const why = st === 'ready' || st === 'blocked' ? researchProblem(state, 0, id) : null;
  const cost = researchCostOf(state, id, 0);
  const pct = st === 'running' && busy ? Math.round((busy.progress / researchTicksOf(state, id)) * 100) : 0;
  const after = ERA_TECHS[id].after;
  return (
    <div className="fl-line-node fl-era-tech" data-testid={`research-${id}`} data-state={st}>
      <span className="fl-line-name">{spec.name}</span>
      <span className="fl-era-blurb">{spec.blurb}</span>
      {after.length > 0 && st !== 'done' && <span className="fl-era-after">After {after.map(a => UPGRADES[a].name).join(' and ')}</span>}
      {st === 'done' ? (
        <span className="fl-research-done">Done</span>
      ) : st === 'closed' ? (
        <span className="fl-era-after">Closed</span>
      ) : st === 'running' ? (
        <>
          <div className="fl-research-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
            <span style={{ width: `${pct}%` }} />
          </div>
          <button type="button" className="fl-research-btn" data-kind="cancel" onClick={() => dispatch({ type: 'cancelResearch' })}>
            Cancel
          </button>
        </>
      ) : (
        <>
          <button
            type="button"
            className="fl-research-btn"
            disabled={!!why && why !== 'Not enough credits'}
            aria-label={`Research ${spec.name} for ${cost} credits`}
            onClick={() => dispatch({ type: 'research', upgrade: id })}
          >
            {cost}
          </button>
          <span className="fl-era-after">
            {secs(researchTicksOf(state, id))}
            {why && why !== 'Not enough credits' && why !== 'Already researching' ? `. ${why}.` : ''}
          </span>
        </>
      )}
    </div>
  );
}
