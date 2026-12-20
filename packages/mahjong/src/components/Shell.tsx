import type { CSSProperties, ReactNode } from 'react';
import PortalNav from './PortalNav';
import { FONT, UI } from '../theme';

/** The page frame for the lobby and the Learn pages: portal bar, content column, portal footer. */
export default function Shell({ children, wide }: { children: ReactNode; wide?: boolean }) {
  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', background: UI.ground }}>
      <PortalNav />
      <main style={{ flex: 1, width: '100%', maxWidth: wide ? 1180 : 980, margin: '0 auto', padding: 'clamp(14px, 3vw, 28px)' }}>{children}</main>
      <PortalNav variant="footer" />
    </div>
  );
}

export const eyebrow: CSSProperties = {
  textTransform: 'uppercase',
  letterSpacing: '0.14em',
  fontSize: '0.72rem',
  fontWeight: 700,
  color: UI.accent,
  margin: '0 0 0.4rem',
};

export const display: CSSProperties = {
  fontFamily: FONT.display,
  fontWeight: 700,
  color: UI.text,
  margin: 0,
  lineHeight: 1.1,
};

export const body: CSSProperties = { color: UI.soft, lineHeight: 1.6, fontSize: '0.95rem', margin: 0 };

export function Card({ children, style, title, testId }: { children: ReactNode; style?: CSSProperties; title?: ReactNode; testId?: string }) {
  return (
    <section className="mj-card" data-testid={testId} style={{ padding: 'clamp(14px, 2.4vw, 22px)', ...style }}>
      {title && <h2 style={{ ...display, fontSize: '1.25rem', marginBottom: '0.8rem' }}>{title}</h2>}
      {children}
    </section>
  );
}
