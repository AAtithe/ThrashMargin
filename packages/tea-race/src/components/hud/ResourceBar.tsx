/**
 * The resource bar along the top of the game screen, as an RTS player expects it: the company's
 * seal and name, the round, and the figures that matter (money, shares or worth, ships, season and
 * wind, the stage of the game), each pulsing when it changes. The screen's own controls (motion,
 * theme, guided run, lobby) sit at its right; on a phone they fold into a menu with the HUD toggles.
 *
 * Presentation only. Every figure is read from the state; every control is handed in.
 */
import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Counted } from '../Motion';
import { replayClass } from '../../lib/motion';
import { FONT, money, HUD } from '../../theme';
import { DECLARATION_TURNS, MAX_SHIPS, SHARE_MAJORITY, VICTORY_CASH } from '../../sim/rules';
import { IconDeclare } from './HudIcons';
import { SEASON_NAMES, roundsLeftInSeason, voyageYear, type Season } from '../../sim/weather';
import { readStage, type StageReading } from './stage';
import { assetValue } from '../../sim/actions';
import type { Captain, GameState } from '../../sim/types';
import { CoinBurst, CompassWind, IconCoin, IconCompass, IconShare, IconShip, WaxSeal } from './HudArt';

const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI'];
/** The seasons in turn, so the Season counter's value rises each time one turns (and pulses). */
const SEASON_ORDER = Object.keys(SEASON_NAMES) as Season[];

/**
 * The Stage counter: the era's numeral and name over a slim brass meter of the whole ramp. It is a
 * button: hover, focus-and-Enter or a tap opens a small card with what the next stage brings (the
 * line the old strip under the bar used to print), Escape or a click elsewhere closes it. The card is
 * fixed-positioned from the button's box, because the figures' row clips anything that overhangs it.
 */
function StageCounter({ stage }: { stage: StageReading }) {
  const [open, setOpen] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [box, setBox] = useState<{ left: number; top: number } | null>(null);
  const btn = useRef<HTMLButtonElement | null>(null);
  const card = useRef<HTMLDivElement | null>(null);
  const valueRef = useRef<HTMLSpanElement | null>(null);
  const prev = useRef(stage.era);
  const popId = useId();
  useEffect(() => {
    if (prev.current !== stage.era) replayClass(btn.current, stage.era > prev.current ? 'tr-hud-pulse-gain' : 'tr-hud-pulse-loss');
    if (prev.current !== stage.era) replayClass(valueRef.current, 'tr-num-roll');
    prev.current = stage.era;
  }, [stage.era]);
  const place = () => {
    const r = btn.current?.getBoundingClientRect();
    if (!r) return;
    const w = Math.min(300, window.innerWidth - 16);
    setBox({ left: Math.max(8, Math.min(window.innerWidth - w - 8, r.left + r.width / 2 - w / 2)), top: r.bottom + 8 });
  };
  const show = (pin: boolean) => {
    place();
    setOpen(true);
    if (pin) setPinned(true);
  };
  const hide = () => {
    setOpen(false);
    setPinned(false);
  };
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!btn.current?.contains(t) && !card.current?.contains(t)) hide();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        hide();
        btn.current?.focus();
      }
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    window.addEventListener('resize', hide);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', hide);
    };
  }, [open]);
  return (
    <>
      <button
        ref={btn}
        type="button"
        className="tr-hud-counter tr-hud-counter--button tr-hide-phone"
        aria-expanded={open}
        aria-controls={open ? popId : undefined}
        aria-label={`${stage.eyebrow}: ${stage.name}. What comes next`}
        onClick={() => (open && pinned ? hide() : show(true))}
        onMouseEnter={() => !open && show(false)}
        onMouseLeave={() => !pinned && setOpen(false)}
        onBlur={e => {
          if (!card.current?.contains(e.relatedTarget as Node)) hide();
        }}
      >
        <span className="tr-hud-counter__label">
          Stage {stage.era}/{stage.of}
        </span>
        {/* Below 1280px the name drops its article ("II Chart opens"), and in the most crowded bar
            (a claim in force, under 1100px) it is the numeral alone, so the round, money and the rest
            keep their room. The full name leads the card this button opens on hover, focus or tap. */}
        <span ref={valueRef} className="tr-hud-counter__value tr-num">
          <span className="tr-stage-name--full">{ROMAN[stage.era] ?? stage.era} {stage.name}</span>
          <span className="tr-stage-name--short" aria-hidden="true">{ROMAN[stage.era] ?? stage.era}<span className="tr-stage-word"> {shortStageName(stage.name)}</span></span>
        </span>
        <span className="tr-stage-meter" aria-hidden="true">
          <span className="tr-stage-meter__fill" style={{ width: `${stage.progress * 100}%` }} />
          {stage.marks.slice(1).map(m => (
            <span key={m.era} className="tr-stage-meter__mark" data-reached={m.reached ? '' : undefined} style={{ left: `${m.at * 100}%` }} />
          ))}
        </span>
      </button>
      {open && box && (
        <div ref={card} id={popId} role="tooltip" className="tr-hud-card tr-card-enter tr-stage-pop" style={{ left: box.left, top: box.top }}>
          <StageDetail stage={stage} />
        </div>
      )}
    </>
  );
}

/** A stage's name for a narrow bar: without its leading article ("The chart opens" reads "Chart opens"). */
export function shortStageName(name: string): string {
  const short = name.replace(/^The\s+/i, '');
  return short.charAt(0).toUpperCase() + short.slice(1);
}

/** The stage's eyebrow, name, the next stage's hint and the track of every stage. */
export function StageDetail({ stage }: { stage: StageReading }) {
  return (
    <>
      <span className="tr-eyebrow">{stage.eyebrow}</span>
      <span style={{ fontFamily: FONT.display, fontSize: '1rem', fontWeight: 600, color: hudText }}>{stage.name}</span>
      <span style={{ fontFamily: FONT.ui, fontSize: '0.78rem', lineHeight: 1.4, color: hudSoft }}>{stage.hint}</span>
      <span className="tr-stage-track" aria-hidden="true">
        <span className="tr-stage-track__line" />
        <span className="tr-stage-track__fill" style={{ width: `${stage.progress * 100}%` }} />
        {stage.marks.map(m => (
          <span key={m.era} className="tr-stage-track__dot" data-reached={m.reached ? '' : undefined} style={{ left: `${m.at * 100}%` }} title={m.title} />
        ))}
      </span>
      <span style={{ display: 'flex', justifyContent: 'space-between', gap: 4, fontFamily: FONT.ui, fontSize: '0.6rem', color: hudSoft }}>
        {stage.marks.map(m => (
          <span key={m.era} style={{ fontWeight: m.era === stage.era ? 700 : 500, color: m.era === stage.era ? hudText : undefined }}>
            {ROMAN[m.era] ?? m.era}
          </span>
        ))}
      </span>
    </>
  );
}

/**
 * A figure in the bar (`.tr-hud-counter`: brass medallion, small-caps label, large tabular value).
 * It pulses green when it rises and red when it falls, and the value rolls in. With `burst`, a rise
 * also throws a few coins from the medallion (money).
 */
function Stat({ label, value, children, title, className, icon, burst, tight }: { label: string; value: number; children: ReactNode; title?: string; className?: string; icon?: ReactNode; burst?: boolean; tight?: boolean }) {
  const ref = useRef<HTMLSpanElement | null>(null);
  const valueRef = useRef<HTMLSpanElement | null>(null);
  const prev = useRef(value);
  const [bursts, setBursts] = useState(0);
  useEffect(() => {
    const d = value - prev.current;
    prev.current = value;
    if (d === 0) return;
    replayClass(ref.current, d > 0 ? 'tr-hud-pulse-gain' : 'tr-hud-pulse-loss');
    replayClass(valueRef.current, 'tr-num-roll');
    if (d > 0 && burst) setBursts(n => n + 1);
  }, [value, burst]);
  return (
    <span ref={ref} className={`tr-hud-counter${tight ? ' tr-hud-counter--tight' : ''}${className ? ` ${className}` : ''}`} style={{ position: 'relative' }} title={title ?? label}>
      {icon && <span className="tr-hud-counter__icon">{icon}</span>}
      <span className="tr-hud-counter__label">{label}</span>
      <span ref={valueRef} className="tr-hud-counter__value tr-num">{children}</span>
      {/* Remounted per gain (a new key), so each one throws afresh. Nothing shows with motion off. */}
      {bursts > 0 && <CoinBurst key={bursts} style={{ position: 'absolute', left: icon ? 18 : '50%', top: 14, pointerEvents: 'none' }} />}
    </span>
  );
}

export interface ResourceBarProps {
  state: GameState;
  captain: Captain | null;
  shipsOwned: number;
  season: Season | null;
  /** The wind on the selected ship's leg, when she is at sea under weather: where from, and its phrase. */
  wind: { from?: string; label: string } | null;
  over: boolean;
  /** The quiet controls already in the header: motion, theme, guided run, lobby. */
  controls: ReactNode;
  /** Phone-only HUD toggles, shown in the menu. */
  menuExtras?: ReactNode;
  phone: boolean;
  /** Online (multiplayer-scope.md): this browser's own captain, marked "(you)" when at the helm, and the game marked online. */
  online?: { captainId: string } | null;
}

export default function ResourceBar({ state, captain, shipsOwned, season, wind, over, controls, menuExtras, phone, online }: ResourceBarProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const menuBtnRef = useRef<HTMLButtonElement | null>(null);
  const sheetId = useId();
  // Close the menu on any click outside it, or Escape. Escape and choosing an item hand focus back
  // to Menu (a click elsewhere leaves it where the click put it).
  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setMenuOpen(false);
      menuBtnRef.current?.focus();
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);
  useEffect(() => {
    if (!phone) setMenuOpen(false);
  }, [phone]);

  const stage = readStage(state);

  return (
    <header className="tr-header tr-hud-frame tr-hud-rail" style={phone ? barPhone : bar} aria-label="Resources">
      {/* The brand keeps its width (the round marker was clipped to "RD :" at 320 and "Yo" at 1024);
          only the voyage's name may ellipsise, and it narrows below 1280px. */}
      <div className="tr-hud-brand" style={{ display: 'flex', alignItems: 'center', gap: phone ? '0.4rem' : '0.5rem', minWidth: 0, flex: '0 0 auto' }}>
        <WaxSeal size={phone ? 26 : 32} letter="T" />
        <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0, lineHeight: 1.1 }}>
          {/* On a phone the bar has room for the figures or the voyage's name, and the figures win. */}
          {!phone && (
            <span className="tr-hud-voyage" title={state.name} style={{ fontFamily: FONT.display, fontSize: '1rem', color: hudText, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {state.name}
            </span>
          )}
          <span style={{ fontFamily: FONT.ui, fontSize: '0.64rem', fontWeight: 600, color: hudSoft, letterSpacing: '0.12em', whiteSpace: 'nowrap' }}>
            {phone ? 'RD ' : 'ROUND '}{state.round}
            {online && <span data-testid="tr-online-tag">{' · ONLINE'}</span>}
            {captain && !over && !phone && (
              <>
                {' · '}
                <span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: '50%', background: captain.colour, verticalAlign: 'middle', marginRight: 3 }} />
                {captain.name}
                {online && captain.id === online.captainId && <span> (you)</span>}
              </>
            )}
          </span>
        </div>
      </div>

      {captain && !over && (
        <div className="tr-hud-stats" style={statsRow}>
          <Stat tight={phone} label="Money" value={captain.cash} className="tr-hud-counter--money" icon={phone ? undefined : <IconCoin size={18} />} burst>
            <Counted key={captain.id} value={captain.cash} format={money} />
          </Stat>
          {state.rules === 'voyage' ? (
            <Stat label="Worth" value={assetValue(state, captain)} className="tr-hide-phone" icon={<IconShare size={18} />}>
              <Counted key={captain.id} value={assetValue(state, captain)} format={money} />
            </Stat>
          ) : (
            <Stat tight={phone} label="Shares" value={captain.shares} icon={phone ? undefined : <IconShare size={18} />}>
              <Counted key={captain.id} value={captain.shares} />
              <small>/10</small>
            </Stat>
          )}
          <Stat tight={phone} label="Ships" value={shipsOwned} icon={phone ? undefined : <IconShip size={18} />} title={`${shipsOwned} of at most ${MAX_SHIPS} ships`}>
            {shipsOwned}
            <small>/{MAX_SHIPS}</small>
          </Stat>
          {season && (
            <Stat label="Season" value={voyageYear(state.round) * 4 + SEASON_ORDER.indexOf(season)} className="tr-hide-phone tr-hud-counter--season" icon={wind ? <CompassWind size={24} direction={wind.from} /> : <IconCompass size={18} />} title={`${wind ? `${SEASON_NAMES[season]}, ${wind.label}. ` : ''}Year ${voyageYear(state.round)}. The season turns in ${roundsLeftInSeason(state.round)} round${roundsLeftInSeason(state.round) === 1 ? '' : 's'}. Green chevrons on the chart point the way the wind is fair; crossed swords mark piratical waters.`}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                {SEASON_NAMES[season]}
                <small>
                  {wind?.label ?? `${roundsLeftInSeason(state.round)} rd${roundsLeftInSeason(state.round) === 1 ? '' : 's'} left`}
                </small>
              </span>
            </Stat>
          )}
          {stage && <StageCounter stage={stage} />}
          {state.declaration && (() => {
            const who = state.captains.find(c => c.id === state.declaration!.captainId)?.name ?? 'A captain';
            const left = state.declaration.turnsRemaining;
            return (
              <Stat
                label={who === 'You' ? 'Your claim' : 'Rival claim'}
                value={-left}
                className="tr-hide-phone tr-hud-counter--claim"
                icon={<IconDeclare size={18} />}
                title={`${who} has claimed the company: ${left} of ${DECLARATION_TURNS} turns left. At the close they must still hold ${SHARE_MAJORITY} shares, ${money(VICTORY_CASH)} and a ship. The alert feed carries the details.`}
              >
                {left}
                <small> turn{left === 1 ? '' : 's'}</small>
              </Stat>
            );
          })()}
        </div>
      )}

      {phone ? (
        <div ref={menuRef} style={{ position: 'relative', flex: '0 0 auto' }}>
          {/* A plain disclosure, not an ARIA menu: its items are ordinary buttons reached with Tab
              (G-28), so it promises no arrow-key menu contract it does not keep. */}
          <button
            ref={menuBtnRef}
            type="button"
            className="tr-hud-btn tr-hud-menu-btn"
            style={menuBtn}
            aria-expanded={menuOpen}
            aria-controls={menuOpen ? sheetId : undefined}
            onClick={() => setMenuOpen(o => !o)}
          >
            Menu
          </button>
          {menuOpen && (
            <div
              id={sheetId}
              style={menuSheet}
              className="tr-hud-frame tr-card-enter"
              role="group"
              aria-label="Menu"
              onClick={e => {
                if ((e.target as HTMLElement).closest('button'))
                  window.setTimeout(() => {
                    setMenuOpen(false);
                    menuBtnRef.current?.focus();
                  }, 0);
              }}
            >
              {/* A phone has no room for the Stage counter in the bar, so the stage leads the menu. */}
              {stage && !over && (
                <div className="tr-stage-menu">
                  <StageDetail stage={stage} />
                </div>
              )}
              {menuExtras}
              {controls}
            </div>
          )}
        </div>
      ) : (
        // One brass-edged instrument rather than a row of loose web pills (styles.css, .tr-hud-utility).
        <div className="tr-hud-utility">{controls}</div>
      )}
    </header>
  );
}

const hudText = HUD.hudText;
const hudSoft = HUD.hudTextSoft;

const bar: CSSProperties = {
  position: 'relative',
  zIndex: 45,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: '0.6rem',
  padding: '0.3rem 0.6rem',
  borderRadius: 0,
  minWidth: 0,
};

const barPhone: CSSProperties = { ...bar, gap: '0.4rem' };

const statsRow: CSSProperties = {
  display: 'flex',
  alignItems: 'stretch',
  gap: '0.35rem',
  flex: '1 1 auto',
  // justify-content is in styles.css (.tr-hud-stats): "safe center", so a row too long for the bar
  // clips at its end rather than losing the money off its start.
  minWidth: 0,
  overflow: 'hidden',
};

const menuBtn: CSSProperties = {
  minHeight: 40,
  minWidth: 40,
  // Its padding is in styles.css (.tr-hud-menu-btn), narrower on a 320px phone.
  fontSize: '0.85rem',
  cursor: 'pointer',
};

const menuSheet: CSSProperties = {
  position: 'absolute',
  right: 0,
  top: 'calc(100% + 6px)',
  zIndex: 60,
  display: 'flex',
  flexDirection: 'column',
  gap: '0.35rem',
  padding: '0.5rem',
  minWidth: 200,
};
