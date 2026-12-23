import { useState, type CSSProperties } from 'react';
import type { Difficulty, FreeGoal, GameMode } from '../sim/types';
import { DEFAULT_MODE, GOAL_MAX, GOAL_MIN, GOAL_TARGETS, MODE_INFO, MODE_PRESETS } from '../sim/modes';
import { useNavigate } from 'react-router-dom';
import { FONT, UI } from '../theme';
import { useGameHybrid } from '../hooks/useGameHybrid';
import { getStoredUser, hasGameAccess } from '../lib/portalAuth';
import NoGameAccess from '../lib/NoGameAccess';
import PortalNav from '../components/PortalNav';
import type { SaveMeta } from '../hooks/useGameLocal';
import { BusyLabel, LoadingRows } from '../lib/Loading';
import { Button as KitButton, Field, SelectField, Toggle } from '../lib/Kit';
import OnlineFortunes from '../components/OnlineFortunes';
import { Icon } from '../components/icons';

/*
 * The lobby is a charter laid on a wooden table (styles.css: .hn-lobby, .hn-charter). The page is
 * the table; everything written sits on the parchment.
 */
const PAGE: React.CSSProperties = { color: UI.text, fontFamily: FONT.body };
const LEAD: React.CSSProperties = { color: UI.textSoft, fontSize: '0.98rem', margin: '0 0 0.7rem', textAlign: 'center', fontStyle: 'italic' };
/** The lobby's kit buttons (lib/Kit.tsx) are a size up from the game screen's; the tone gives the colours. */
const LOBBY_BUTTON: React.CSSProperties = { padding: '0.5rem 0.95rem', fontSize: '0.9rem', whiteSpace: 'nowrap' };
/** The name field is the kit's (`kit-input`), with its border and padding in styles.css (`.nr-field`). */
const FIELD: React.CSSProperties = { flex: 1, minWidth: 0, width: 'auto' };

const DIFFICULTIES: [Difficulty, string, string, number][] = [
  ['apprentice', 'Apprentice', 'More credit, gentler rivals and fewer corsairs.', 1],
  ['factor', 'Factor', 'The game as it was meant: middling credit, rivals and corsairs.', 2],
  ['banker', 'Banker', 'Less credit, richer and bolder rivals, more corsairs.', 3],
];

/** The three ways to play, in the order the lobby offers them, with the line each card carries. */
const MODE_CARDS: { mode: GameMode; line: string; icon: 'chapter' | 'worth' | 'crest' }[] = [
  { mode: 'story', line: 'Start small. One new part of the business opens each chapter.', icon: 'chapter' },
  { mode: 'free', line: 'Everything open from day one. Set your own goal.', icon: 'worth' },
  { mode: 'classic', line: 'The full game from the first day, with the eight chapters.', icon: 'crest' },
];

/** Free play's goal as the lobby's select names it: the richest house, a listed target, or a figure of one's own. */
type GoalPick = 'richest' | `${(typeof GOAL_TARGETS)[number]}` | 'custom';

const thousands = (n: number) => Math.round(n).toLocaleString('en-GB');

/** A save's way to play, for its line in the list. Saves listed without one predate modes: classic. */
function modeLine(save: Pick<SaveMeta, 'mode' | 'goal'>): string {
  const mode = save.mode ?? 'classic';
  if (mode !== 'free') return MODE_INFO[mode].name;
  const g = save.goal;
  return g && g.kind === 'target' ? `Free play, to ${thousands(g.worth)} d` : 'Free play, the richest house';
}

const focusId = (id: string) => document.getElementById(id)?.focus();

/**
 * A radio group's keys (the ARIA radio pattern, with a roving tabindex: only the chosen one is in the
 * Tab order): the arrows move the choice and the focus to the next or previous, wrapping; Home and
 * End to the first and last.
 */
function radioKeys<T>(list: readonly T[], value: T, choose: (v: T) => void) {
  return (e: React.KeyboardEvent) => {
    const i = list.indexOf(value);
    const to = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? (i + 1) % list.length
      : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? (i - 1 + list.length) % list.length
        : e.key === 'Home' ? 0 : e.key === 'End' ? list.length - 1 : -1;
    if (to < 0) return;
    e.preventDefault();
    choose(list[to]);
  };
}

function relTime(ts: number): string {
  const m = Math.floor((Date.now() - ts) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

const ERROR_NOTE: CSSProperties = { fontSize: '0.86rem', color: UI.bad, background: UI.tintBad, border: `1px solid ${UI.badRule}`, borderRadius: 4, padding: '0.6rem 0.8rem', margin: '0 0 1.2rem' };

export default function Lobby() {
  const { saves, savesLoaded, error, createGame, deleteGame } = useGameHybrid();
  const nav = useNavigate();
  const user = getStoredUser();
  const [name, setName] = useState('');
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  // The last start was refused: the reason shows beside the button, not only at the top of the page,
  // which is off screen by then (2026-12-23). A failed delete still reports at the top.
  const [refused, setRefused] = useState(false);
  const [difficulty, setDifficulty] = useState<Difficulty>('factor');
  /** The way to play (sim/modes.ts): Story is offered first, and chosen until the player picks another. */
  const [mode, setModeRaw] = useState<GameMode>(DEFAULT_MODE);
  /**
   * Varied fortunes (sim/variety.ts): each mode's own default (off in Story and Classic, on in Free
   * play), until the player sets it; after that a change of mode leaves their choice alone.
   */
  const [variety, setVarietyRaw] = useState(MODE_PRESETS[DEFAULT_MODE].variety);
  const [varietySet, setVarietySet] = useState(false);
  const setVariety = (v: boolean) => { setVarietyRaw(v); setVarietySet(true); };
  const setMode = (m: GameMode) => {
    setModeRaw(m);
    if (!varietySet) setVarietyRaw(MODE_PRESETS[m].variety);
  };
  /** Free play's goal. */
  const [goalPick, setGoalPick] = useState<GoalPick>('richest');
  const [custom, setCustom] = useState('100000');
  const customWorth = Math.round(Number(custom.replace(/[\s,]/g, '')));
  const customBad = goalPick === 'custom' && !(Number.isFinite(customWorth) && customWorth >= GOAL_MIN && customWorth <= GOAL_MAX)
    ? `Choose a figure from ${thousands(GOAL_MIN)} to ${thousands(GOAL_MAX)} ducats.`
    : null;
  const goal: FreeGoal | null = mode !== 'free'
    ? null
    : goalPick === 'richest'
      ? { kind: 'richest' }
      : { kind: 'target', worth: goalPick === 'custom' ? customWorth : Number(goalPick) };

  const handleNew = async () => {
    if (customBad && mode === 'free') return;
    setStarting(true);
    setRefused(false);
    const id = await Promise.resolve(createGame(name.trim() || undefined, undefined, difficulty, variety, { mode, goal }));
    setStarting(false);
    if (id) nav(`/game/${id}`);
    else setRefused(true);
  };

  /**
   * Every game on the portal requires a real account. **There is no guest path, and none is to be
   * added back**: one existed and was deliberately removed. See CLAUDE.md at the repo root.
   *
   * This check is presentational: it reads `tm_user` from localStorage and decides what to render,
   * so it protects nothing on its own. It still has to stay, because it is what stops the app
   * inviting somebody to found a house they cannot save.
   *
   * The real boundary is server-side, in `api/_lib/auth.ts`: `getUser(req)` requires a Bearer JWT
   * verified against JWT_SECRET, and the game endpoint 401s without one. Do not relax either half to
   * make local work easier; to check the UI, set `tm_user` in the browser console instead.
   */
  if (!user) {
    return (
      <div className="hn-lobby hn-wood" style={PAGE}>
        <PortalNav variant="header" />
        <div className="hn-lobby-table" style={{ alignItems: 'center' }}>
          <div className="hn-charter hn-parchment hn-studs" style={{ maxWidth: 400, textAlign: 'center' }}>
            <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '0.4rem' }}><Icon name="crest" size={52} /></div>
            <h1 className="hn-crest-title">The House of Niccolò</h1>
            <div className="hn-modal-rule" aria-hidden />
            <p style={{ color: UI.textSoft, fontSize: '0.95rem', margin: '0 0 1.4rem' }}>
              Sign in to keep your house on your account.
            </p>
            <button
              type="button"
              className="kit-btn kit-btn--primary nr-btn"
              style={{ ...LOBBY_BUTTON, width: '100%' }}
              onClick={() => { window.location.href = '/thrash-margin/login?next=/house/'; }}
            >
              Sign in / Register →
            </button>
          </div>
        </div>
        <PortalNav variant="footer" />
      </div>
    );
  }

  // Game access, set per account on the Admin page. Presentational, like the check above: the server
  // refuses every request to a game the account does not have (api/play/[kind].ts).
  if (!hasGameAccess(user, 'house_niccolo')) {
    return <NoGameAccess title="The House of Niccolò" header={<PortalNav variant="header" />} footer={<PortalNav variant="footer" />} />;
  }

  return (
    <div className="hn-lobby hn-wood" style={PAGE}>
      <PortalNav variant="header" />
      <div className="hn-lobby-table">
      <div className="hn-charter hn-parchment hn-studs">
        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '0.3rem' }}><Icon name="crest" size={56} /></div>
        <h1 className="hn-crest-title">The House of Niccolò</h1>
        <div className="hn-modal-rule" aria-hidden />
        <p style={LEAD}>
          {mode === 'story'
            ? 'Bruges, 1460. A dyeworks, one mule train, and twenty-four years.'
            : 'Bruges, 1460. A dyeworks, one mule train, Astorre\'s company in winter quarters, and twenty-four years.'}
        </p>
        <div aria-hidden style={{ display: 'flex', justifyContent: 'center', flexWrap: 'wrap', gap: '0.55rem', margin: '0.2rem 0 1rem' }}>
          {(['cloth', 'wine', 'silk', 'spices', 'gold', 'cog', 'mule', 'company'] as const).map(i => <Icon key={i} name={i} size={26} />)}
        </div>
        <p style={{ color: UI.textSoft, fontSize: '0.88rem', lineHeight: 1.6, margin: '0 0 1.8rem' }}>
          A real-time strategy game on Ptolemy's map of the known world. Run ships and mule trains on trade
          routes from Iceland to Timbuktu, build agencies, workshops and banks, hire a condotta company
          into the wars of Burgundy, Venice and the Turk, and set agents against St Pol, Doria and the
          Vatachino. {mode === 'free' ? 'From 1460 to 1484, to an end of your choosing' : 'Eight chapters, after the novels, from 1460 to 1484'}: at
          the normal pace a year takes about six minutes, so a whole game runs to hours. Pause whenever you like.
        </p>

        {error && !refused && (
          <p role="alert" style={ERROR_NOTE}>{error}</p>
        )}

        <h2 className="hn-h3" style={{ fontSize: '1.08rem', marginBottom: '0.7rem' }}><Icon name="debt" size={20} /><span>Found a new house</span></h2>
        <p className="hn-lobby-step" id="hn-mode-label">How will you play?</p>
        <div role="radiogroup" aria-labelledby="hn-mode-label" className="hn-modes"
          onKeyDown={radioKeys(MODE_CARDS.map(c => c.mode), mode, m => { setMode(m); focusId(`hn-mode-${m}`); })}>
          {MODE_CARDS.map(({ mode: m, line, icon }) => (
            <KitButton key={m} id={`hn-mode-${m}`} className="nr-btn hn-mode" role="radio" aria-checked={mode === m} tabIndex={mode === m ? 0 : -1}
              tone={mode === m ? 'primary' : 'default'} onClick={() => setMode(m)} data-mode={m}>
              <span className="hn-mode-head">
                <Icon name={icon} size={22} />
                <span className="hn-mode-name">{MODE_INFO[m].name}</span>
                {m === DEFAULT_MODE && <span className="hn-mode-badge">Recommended</span>}
              </span>
              <span className="hn-mode-line">{line}</span>
            </KitButton>
          ))}
        </div>
        <p className="hn-lobby-hint">{MODE_INFO[mode].blurb}</p>

        {mode === 'free' && (
          <div className="hn-goal-pick">
            <SelectField id="hn-goal" label="Your goal" value={goalPick} onChange={e => setGoalPick(e.target.value as GoalPick)}
              hint={goalPick === 'richest'
                ? 'Out-worth St Pol, Doria, the Vatachino and the Medici on 1 January 1484.'
                : 'Won the day the house is worth it; play on to 1484 for the final ledger.'}>
              <option value="richest">The richest house by 1484</option>
              {GOAL_TARGETS.map(t => <option key={t} value={String(t)}>A net worth of {thousands(t)} ducats</option>)}
              <option value="custom">A net worth of my choosing</option>
            </SelectField>
            {goalPick === 'custom' && (
              <Field id="hn-goal-custom" label="Net worth to reach, in ducats" inputMode="numeric" value={custom}
                onChange={e => setCustom(e.target.value)} error={customBad ?? undefined}
                hint={customBad ? undefined : `${thousands(GOAL_MIN)} to ${thousands(GOAL_MAX)}.`} autoComplete="off" />
            )}
          </div>
        )}

        <p className="hn-lobby-step" id="hn-diff-label">Difficulty</p>
        <div role="radiogroup" aria-labelledby="hn-diff-label" className="hn-diffs"
          onKeyDown={radioKeys(DIFFICULTIES.map(([d]) => d), difficulty, d => { setDifficulty(d); focusId(`hn-diff-${d}`); })}>
          {DIFFICULTIES.map(([d, label, hint, pips]) => (
            <KitButton key={d} id={`hn-diff-${d}`} className="nr-btn hn-diff" role="radio" aria-checked={difficulty === d} tabIndex={difficulty === d ? 0 : -1}
              tone={difficulty === d ? 'primary' : 'default'}
              title={hint} onClick={() => setDifficulty(d)}>
              <span className="hn-diff-name">{label}</span>
              <span className="hn-diff-pips" aria-hidden>{'◆'.repeat(pips)}{'◇'.repeat(3 - pips)}</span>
            </KitButton>
          ))}
        </div>
        <p style={{ color: UI.textSoft, fontSize: '0.84rem', fontStyle: 'italic', margin: '0 0 0.9rem', textAlign: 'center' }}>
          {DIFFICULTIES.find(([d]) => d === difficulty)?.[2]}
        </p>
        <div className="hn-variety">
          <Toggle pressed={variety} onPressedChange={setVariety} className="hn-variety-toggle" aria-describedby="hn-variety-hint">
            Varied fortunes
          </Toggle>
          <p id="hn-variety-hint" className="hn-variety-hint">
            {variety
              ? 'On: extra chance events (failed harvests, pirate fleets, guild bans, revolts) and rivals with temperaments of their own.'
              : 'Off: the historical game, its events and rivals as the novels have them.'}
          </p>
        </div>
        <label className="hn-lobby-step" htmlFor="nr-new-name" style={{ display: 'block' }}>Name your house</label>
        {error && refused && <p role="alert" data-testid="refused" style={{ ...ERROR_NOTE, margin: '0 0 0.8rem' }}>{error}</p>}
        <form
          style={{ display: 'flex', gap: '0.6rem', marginBottom: '2rem' }}
          onSubmit={e => { e.preventDefault(); if (!starting) void handleNew(); }}
        >
          <input id="nr-new-name" className="kit-input nr-field" style={FIELD} placeholder="Charetty" value={name} onChange={e => setName(e.target.value)} maxLength={40} autoComplete="off" />
          <KitButton className="nr-btn" type="submit" tone="primary" style={{ ...LOBBY_BUTTON, ...(starting ? { opacity: 0.6, cursor: 'wait' } : {}) }}
            disabled={starting || (mode === 'free' && !!customBad)} disabledReason={mode === 'free' && customBad ? 'Set a goal first.' : undefined}>
            {starting ? <BusyLabel>Founding…</BusyLabel> : 'Begin →'}
          </KitButton>
        </form>

        <h2 className="hn-h3" style={{ fontSize: '1.08rem', marginBottom: '0.7rem' }}><Icon name="chapter" size={20} /><span>Your houses</span></h2>
        {!savesLoaded && <LoadingRows rows={2} label="Loading your houses" />}
        {savesLoaded && saves.length === 0 && (
          <p style={{ color: UI.textSoft, fontSize: '0.9rem', fontStyle: 'italic', border: `1px dashed ${UI.ruleStrong}`, borderRadius: 5, padding: '0.9rem 1rem', margin: 0, textAlign: 'center' }}>
            None yet. Name your house above and begin.
          </p>
        )}
        {saves.map(save => (
          <SaveCard
            key={save.id}
            save={save}
            confirming={confirmDelete === save.id}
            onConfirm={() => setConfirmDelete(save.id)}
            onCancel={() => setConfirmDelete(null)}
            onContinue={() => nav(`/game/${save.id}`)}
            onDelete={() => { setRefused(false); deleteGame(save.id); setConfirmDelete(null); }}
          />
        ))}
        <div style={{ height: '1.8rem' }} aria-hidden />
        <OnlineFortunes />
      </div>
      </div>
      <PortalNav variant="footer" />
    </div>
  );
}

function SaveCard({ save, confirming, onConfirm, onCancel, onContinue, onDelete }: {
  save: SaveMeta;
  confirming: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  onContinue: () => void;
  onDelete: () => void;
}) {
  return (
    <div className="hn-save">
      <div style={{ flex: '1 1 8rem', minWidth: 0, display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
        <Icon name={save.status === 'completed' ? 'chapter' : 'house'} size={30} />
        <div style={{ minWidth: 0 }}>
        <div className="hn-save-name">{save.name}</div>
        <div style={{ fontSize: '0.8rem', color: UI.textSoft, marginTop: 2 }}><span className="hn-save-mode">{modeLine(save)}</span> · {save.status === 'completed' ? 'Ledger closed' : `Year ${save.turn}`} · {relTime(save.savedAt)}</div>
        </div>
      </div>
      <div style={{ display: 'flex', gap: '0.4rem', flexShrink: 0, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'flex-end' }}>
        {confirming ? (
          <>
            <span style={{ color: UI.bad, fontSize: '0.86rem', fontWeight: 700 }}>Delete for good?</span>
            <KitButton className="nr-btn" tone="danger" style={LOBBY_BUTTON} onClick={onDelete}>Yes</KitButton>
            <KitButton className="nr-btn" style={LOBBY_BUTTON} onClick={onCancel}>No</KitButton>
          </>
        ) : (
          <>
            <KitButton className="nr-btn" tone="primary" style={LOBBY_BUTTON} onClick={onContinue}>Continue →</KitButton>
            <KitButton className="nr-btn" tone="quiet" style={LOBBY_BUTTON} onClick={onConfirm}>Delete</KitButton>
          </>
        )}
      </div>
    </div>
  );
}
