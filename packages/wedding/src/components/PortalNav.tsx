import { getStoredUser, clearToken } from '../lib/portalAuth';
import ThemeToggle from './ThemeToggle';

/**
 * The portal's strip, in the portal's own colours so it reads as the site rather than the app.
 * Shorter than the games' version: the planner is a private tool, so it links home rather than
 * listing every game.
 */
export default function PortalNav({ variant = 'header' }: { variant?: 'header' | 'footer' }) {
  const user = getStoredUser();
  const isFooter = variant === 'footer';
  return (
    <div className={`portal-nav ${isFooter ? 'portal-nav-footer' : 'portal-nav-header'}`} style={{ ...styles.bar, ...(isFooter ? styles.barFooter : styles.barHeader) }}>
      <div className="portal-nav-links" style={styles.links}>
        <a href="/" className="portal-nav-link" style={styles.link}>Home</a>
        <span className="portal-nav-sep" aria-hidden="true" style={styles.sep}>·</span>
        <a href="/thrash-margin/feedback" className="portal-nav-link" style={styles.link}>Feedback</a>
        {user?.isAdmin && (
          <>
            <span className="portal-nav-sep" aria-hidden="true" style={styles.sep}>·</span>
            <a href="/thrash-margin/admin" className="portal-nav-link" style={styles.link}>Admin</a>
          </>
        )}
      </div>
      <div className="portal-nav-right" style={styles.right}>
        <ThemeToggle />
        {user ? (
          <>
            <span className="portal-nav-user">Signed in as {user.username}</span>
            <button
              className="portal-nav-btn"
              style={styles.signOut}
              onClick={() => {
                clearToken();
                window.location.reload();
              }}
            >
              Sign out
            </button>
          </>
        ) : (
          <a href="/thrash-margin/login?next=/wedding/" className="portal-nav-link" style={styles.link}>Sign in</a>
        )}
      </div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  bar: {
    display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.4rem',
    padding: '0.45rem 1.25rem', background: 'var(--portal-bar)', fontSize: '0.78rem',
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif', color: 'var(--portal-bar-text)',
  },
  barHeader: { borderBottom: '1px solid var(--portal-bar-rule)' },
  barFooter: { borderTop: '1px solid var(--portal-bar-rule)' },
  links: { display: 'flex', alignItems: 'center', flexWrap: 'wrap' },
  sep: { color: 'var(--portal-sep)', margin: '0 0.6rem' },
  right: { display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' },
  link: { color: 'var(--portal-link)', textDecoration: 'none' },
  signOut: {
    background: 'transparent', border: '1px solid var(--portal-btn-rule)', color: 'var(--portal-link)',
    borderRadius: 4, padding: '0.15rem 0.5rem', fontSize: '0.72rem', cursor: 'pointer',
  },
};
