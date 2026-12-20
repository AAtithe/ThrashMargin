/**
 * The resource bar along the top of the game screen, as an RTS player expects it: the company's
 * seal and name, the round, and the figures that matter (money, shares or worth, ships, season and
 * wind, the stage of the game), each pulsing when it changes. The screen's own controls (motion,
 * theme, guided run, lobby) sit at its right; on a phone they fold into a menu with the HUD toggles.
 *
 * Presentation only. Every figure is read from the state; every control is handed in.
 */
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Counted } from '../Motion';
import { replayClass } from '../../lib/motion';
import { FONT, UI, money, HUD } from '../../theme';
import { MAX_SHIPS } from '../../sim/rules';
import { SEASON_NAMES, roundsLeftInSeason, voyageYear, type Season } from '../../sim/weather';
import { currentEra } from '../../sim/eras';
import { assetValue } from '../../sim/actions';
import type { Captain, GameState } from '../../sim/types';
import { CoinBurst, CompassWind, IconCoin, IconCompass, IconShare, IconShip, WaxSeal } from './HudArt';

const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI'];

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
    <span ref={ref} className={`tr-hud-counter${className ? ` ${className}` : ''}`} style={tight ? { position: 'relative', padding: '0.2rem 0.5rem' } : { position: 'relative' }} title={title}>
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
}

export default function ResourceBar({ state, captain, shipsOwned, season, wind, over, controls, menuExtras, phone }: ResourceBarProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);
  // Close the menu on any click outside it, or Escape.
  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMenuOpen(false);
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

  const era = state.rampPlan ? currentEra(state) : null;
  const eraNum = state.era ?? era?.era ?? 1;

  return (
    <header className="tr-header tr-hud-frame tr-hud-rail" style={bar} aria-label="Resources">
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', minWidth: 0, flex: '0 1 auto' }}>
        <WaxSeal size={phone ? 26 : 32} letter="T" />
        <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0, lineHeight: 1.1 }}>
          {/* On a phone the bar has room for the figures or the voyage's name, and the figures win. */}
          {!phone && (
            <span style={{ fontFamily: FONT.display, fontSize: '1rem', color: hudText, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '14rem' }}>
              {state.name}
            </span>
          )}
          <span style={{ fontFamily: FONT.ui, fontSize: '0.64rem', fontWeight: 600, color: hudSoft, letterSpacing: '0.12em', whiteSpace: 'nowrap' }}>
            {phone ? 'RD ' : 'ROUND '}{state.round}
            {captain && !over && !phone && (
              <>
                {' · '}
                <span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: '50%', background: captain.colour, verticalAlign: 'middle', marginRight: 3 }} />
                {captain.name}
              </>
            )}
          </span>
        </div>
      </div>

      {captain && !over && (
        <div style={statsRow}>
          <Stat tight={phone} label="Money" value={captain.cash} icon={phone ? undefined : <IconCoin size={18} />} burst>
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
            <Stat label="Season" value={0} className="tr-hide-phone" icon={wind ? <CompassWind size={24} direction={wind.from} /> : <IconCompass size={18} />} title={`Year ${voyageYear(state.round)}. The season turns in ${roundsLeftInSeason(state.round)} round${roundsLeftInSeason(state.round) === 1 ? '' : 's'}. Green chevrons on the chart point the way the wind is fair; crossed swords mark piratical waters.`}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                {SEASON_NAMES[season]}
                <small>
                  {wind?.label ?? `${roundsLeftInSeason(state.round)} rd${roundsLeftInSeason(state.round) === 1 ? '' : 's'} left`}
                </small>
              </span>
            </Stat>
          )}
          {era && (
            <Stat label="Stage" value={eraNum} className="tr-hide-phone" title={era.blurb}>
              {ROMAN[eraNum] ?? eraNum} {era.name}
            </Stat>
          )}
        </div>
      )}

      {phone ? (
        <div ref={menuRef} style={{ position: 'relative', flex: '0 0 auto' }}>
          <button
            type="button"
            className="tr-hud-btn"
            style={menuBtn}
            aria-expanded={menuOpen}
            aria-haspopup="true"
            onClick={() => setMenuOpen(o => !o)}
          >
            Menu
          </button>
          {menuOpen && (
            <div style={menuSheet} className="tr-hud-frame tr-card-enter" role="menu" onClick={e => { if ((e.target as HTMLElement).closest('button')) window.setTimeout(() => setMenuOpen(false), 0); }}>
              {menuExtras}
              {controls}
            </div>
          )}
        </div>
      ) : (
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flex: '0 0 auto' }}>{controls}</div>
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

const statsRow: CSSProperties = {
  display: 'flex',
  alignItems: 'stretch',
  gap: '0.35rem',
  flex: '1 1 auto',
  justifyContent: 'center',
  minWidth: 0,
  overflow: 'hidden',
};

const menuBtn: CSSProperties = {
  minHeight: 40,
  minWidth: 40,
  padding: '0 0.7rem',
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
