import type { CSSProperties, ReactNode } from 'react';
import { Button as KitButton, type ButtonProps } from '../lib/Kit';
import { FONT, UI } from '../theme';

/** Ducats, rounded, with thousands separated. */
export function d(n: number): string {
  return `${Math.round(n).toLocaleString('en-GB')} d`;
}

export function num(n: number, dp = 0): string {
  return n.toLocaleString('en-GB', { minimumFractionDigits: dp, maximumFractionDigits: dp });
}

/** A game button: the kit's, small, never wrapping. */
export function Btn({ className, size = 'small', ...rest }: ButtonProps) {
  return <KitButton className={`nr-btn ${className ?? ''}`} size={size} {...rest} />;
}

export function Section({ title, children, right }: { title: string; children: ReactNode; right?: ReactNode }) {
  return (
    <section style={{ marginBottom: '1.1rem' }}>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: '0.5rem', marginBottom: '0.4rem' }}>
        <h3 style={H3}>{title}</h3>
        {right}
      </div>
      {children}
    </section>
  );
}

export const H3: CSSProperties = {
  fontSize: '0.72rem',
  letterSpacing: '0.12em',
  textTransform: 'uppercase',
  color: UI.textSoft,
  fontWeight: 'normal',
  margin: 0,
};

export const TITLE: CSSProperties = {
  fontFamily: FONT.display,
  color: UI.brass,
  fontWeight: 'normal',
  fontSize: '1.15rem',
  margin: '0 0 0.2rem',
};

export const SOFT: CSSProperties = { color: UI.textSoft, fontSize: '0.8rem', margin: '0.2rem 0 0.5rem', lineHeight: 1.45 };

export function Stat({ label, value, tone }: { label: string; value: ReactNode; tone?: 'good' | 'bad' | 'warn' }) {
  const colour = tone === 'good' ? UI.good : tone === 'bad' ? UI.bad : tone === 'warn' ? UI.warn : UI.text;
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.6rem', fontSize: '0.82rem', padding: '0.12rem 0' }}>
      <span style={{ color: UI.textSoft }}>{label}</span>
      <span style={{ color: colour, fontVariantNumeric: 'tabular-nums', textAlign: 'right' }}>{value}</span>
    </div>
  );
}

export function Bar({ have, need }: { have: number; need: number }) {
  const pct = need > 0 ? Math.max(0, Math.min(100, (have / need) * 100)) : 0;
  return (
    <div className="hn-bar" role="progressbar" aria-valuemin={0} aria-valuemax={need} aria-valuenow={Math.round(have)}>
      <span style={{ width: `${pct}%` }} />
    </div>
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
  return <p style={{ ...SOFT, fontStyle: 'italic' }}>{children}</p>;
}
