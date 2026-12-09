import type { CSSProperties, ReactNode } from 'react';
import { Button as KitButton, type ButtonProps } from '../lib/Kit';
import { GOOD } from '../sim/content';
import type { GoodId } from '../sim/types';
import { UI } from '../theme';
import { Icon, type IconName } from './icons';

/** Ducats, rounded, with thousands separated. */
export function d(n: number): string {
  return `${Math.round(n).toLocaleString('en-GB')} d`;
}

/**
 * Ducats short enough for the header's plaques: in full below 100,000, then in thousands (512k d)
 * and millions to two places (1.27M d). The full figure goes in the plaque's tooltip and accessible name.
 */
export function dShort(n: number): string {
  const a = Math.abs(n);
  const sign = n < 0 ? '−' : '';
  if (a < 100_000) return d(n);
  if (a < 999_500) return `${sign}${Math.round(a / 1000).toLocaleString('en-GB')}k d`;
  return `${sign}${(a / 1_000_000).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}M d`;
}

export function num(n: number, dp = 0): string {
  return n.toLocaleString('en-GB', { minimumFractionDigits: dp, maximumFractionDigits: dp });
}

/** A game button: the kit's, small, never wrapping, drawn as a raised plaque (styles.css). */
export function Btn({ className, size = 'small', ...rest }: ButtonProps) {
  return <KitButton className={`nr-btn ${className ?? ''}`} size={size} {...rest} />;
}

/** A section of a panel: an engraved heading with an optional icon, and a control at its right. */
export function Section({ title, children, right, icon }: { title: string; children: ReactNode; right?: ReactNode; icon?: IconName }) {
  return (
    <section className="hn-section">
      <div className="hn-section-head">
        <h3 className="hn-h3">
          {icon && <Icon name={icon} size={18} />}
          <span>{title}</span>
        </h3>
        {right}
      </div>
      {children}
    </section>
  );
}

/** A panel's title: chunky, dark, with its picture. */
export function Title({ children, icon, colour }: { children: ReactNode; icon?: IconName; colour?: string }) {
  return (
    <h2 className="hn-title">
      {icon && <Icon name={icon} size={26} />}
      {colour && <span className="hn-swatch" style={{ background: colour, width: 12, height: 26 }} aria-hidden />}
      <span>{children}</span>
    </h2>
  );
}

/** Kept for any caller that styles its own heading; panels use Section and Title. */
export const H3: CSSProperties = {
  fontSize: '0.72rem',
  letterSpacing: '0.14em',
  textTransform: 'uppercase',
  color: UI.textSoft,
  fontWeight: 'normal',
  margin: 0,
};

export const SOFT: CSSProperties = { color: UI.textSoft, fontSize: '0.84rem', margin: '0.2rem 0 0.55rem', lineHeight: 1.5 };

/** A ledger line: the label, a dotted leader, the figure. */
export function Stat({ label, value, tone, icon }: { label: ReactNode; value: ReactNode; tone?: 'good' | 'bad' | 'warn'; icon?: IconName }) {
  const colour = tone === 'good' ? UI.good : tone === 'bad' ? UI.bad : tone === 'warn' ? UI.warn : UI.text;
  return (
    <div className="hn-stat">
      <span className="hn-stat-label">{icon && <Icon name={icon} size={16} />}{label}</span>
      <span className="hn-stat-dots" aria-hidden />
      <span className="hn-stat-val" style={{ color: colour }}>{value}</span>
    </div>
  );
}

/** Progress as a trough filling with gold bars. */
export function Bar({ have, need }: { have: number; need: number }) {
  const pct = need > 0 ? Math.max(0, Math.min(100, (have / need) * 100)) : 0;
  return (
    <div className="hn-bar" role="progressbar" aria-valuemin={0} aria-valuemax={need} aria-valuenow={Math.round(have)}>
      <span style={{ width: `calc(${pct}% - 2px)`, display: pct > 0 ? undefined : 'none' }} />
    </div>
  );
}

/** A good's name with its picture. */
export function GoodName({ good, size = 18, lower }: { good: GoodId; size?: number; lower?: boolean }) {
  const name = GOOD[good].name;
  return (
    <span className="hn-good">
      <Icon name={good} size={size} />
      {lower ? name.toLowerCase() : name}
    </span>
  );
}

/** What a hold carries, as little pictures with counts; "empty" when it carries nothing. */
export function Cargo({ cargo }: { cargo: Partial<Record<GoodId, number>> }) {
  const parts = (Object.entries(cargo) as [GoodId, number | undefined][]).filter(([, n]) => (n ?? 0) > 0);
  if (!parts.length) return <span style={{ fontStyle: 'italic', fontWeight: 'normal' }}>empty</span>;
  return (
    <span className="hn-chips">
      {parts.map(([g, n]) => (
        <span key={g} className="hn-chip"><Icon name={g} size={16} />{n} {GOOD[g].name.toLowerCase()}</span>
      ))}
    </span>
  );
}

/** A small number box that keeps its own text so a half-typed value is not clamped mid-keystroke. */
export function Qty({ value, onChange, label, max }: { value: number; onChange: (n: number) => void; label: string; max?: number }) {
  return (
    <input
      className="kit-input hn-qty"
      type="number"
      inputMode="numeric"
      min={1}
      max={max}
      aria-label={label}
      value={Number.isFinite(value) ? value : ''}
      onChange={e => {
        const n = Math.floor(Number(e.target.value));
        onChange(Number.isFinite(n) ? Math.max(0, n) : 0);
      }}
    />
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="hn-soft" style={{ fontStyle: 'italic' }}>{children}</p>;
}
