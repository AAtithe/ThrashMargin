import { useState, useEffect } from 'react';
import { getToken, setToken, setStoredUser, rememberPreference, setRememberPreference } from '../lib/token';
import PortalNav from '../components/PortalNav';
import { ScorpionMark } from '../lib/PortalNav';

const API = import.meta.env.VITE_API_URL ?? '';

/**
 * Where to go after signing in: the page that sent you here (`?next=/niccolo/`), else the portal's
 * welcome page. Same-site paths only, so the parameter cannot bounce a fresh session elsewhere.
 */
function destination(): string {
  const next = new URLSearchParams(window.location.search).get('next');
  // A backslash is refused too: browsers read '/\\evil.example' as '//evil.example'.
  return next && next.startsWith('/') && !next.startsWith('//') && !next.includes('\\') ? next : '/';
}

/**
 * The game a sign-in is for, so the card names it. A sign-in for the welcome page itself, or for
 * no game in this list, names the suite: Race of Scorpions.
 */
const GAME_TITLES: { prefix: string; title: string; subtitle: string }[] = [
  { prefix: '/thrash-margin/', title: 'Thrash Margin', subtitle: 'Territory · Economy · Conquest' },
  { prefix: '/house/', title: 'The House of Niccolò', subtitle: 'Real-time strategy · Trade · Condotte · 1460 to 1484' },
  { prefix: '/niccolo/', title: 'Banco di Niccolo', subtitle: 'Trade · Credit · Intelligence' },
  { prefix: '/tea-race/', title: 'The Tea Race', subtitle: 'Clippers · Cargo · First home' },
  { prefix: '/steady-eddie/', title: 'Steady Eddie', subtitle: 'Haulage · Loads · First to the depot' },
  { prefix: '/founders-ledger/', title: "The Founder's Ledger", subtitle: 'CEO coaching · Profit · Space' },
  { prefix: '/fireline/', title: 'Fireline', subtitle: 'Real-time strategy · Build · Harvest · Conquer' },
  { prefix: '/mahjong/', title: 'Mahjong', subtitle: 'Hong Kong rules · Lessons · A coach at your shoulder' },
  { prefix: '/wedding/', title: 'Wedding planner', subtitle: 'London · The Lake District · August 2027' },
];

export default function Login() {
  // `?mode=register` opens on the register tab: the Race of Scorpions page's "Create an account".
  const [mode, setMode] = useState<'login' | 'register'>(() =>
    new URLSearchParams(window.location.search).get('mode') === 'register' ? 'register' : 'login');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  // Registered while the portal requires approval: no session yet, so say so rather than sign in.
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  // "Keep me signed in on this device": 30 days, no idle limit, enforced by the server. Ticked by
  // default when opened as an app from the home screen, and the choice is remembered per device.
  const [remember, setRemember] = useState(() => {
    const saved = localStorage.getItem('tm_remember');
    if (saved !== null) return rememberPreference();
    return window.matchMedia?.('(display-mode: standalone)').matches === true || (navigator as { standalone?: boolean }).standalone === true;
  });
  const game = GAME_TITLES.find(g => destination().startsWith(g.prefix));

  useEffect(() => {
    if (getToken()) window.location.replace(destination());
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setLoading(true);
    try {
      const body = mode === 'register'
        ? { username, email, password, remember }
        : { username, password, remember };
      setRememberPreference(remember);
      const res = await fetch(`${API}/api/auth/${mode}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) { setError(data.message ?? 'Failed'); return; }
      if (data.pending) {
        setNotice(data.message ?? 'Account created. An admin needs to approve it before you can sign in.');
        setMode('login');
        setPassword('');
        return;
      }
      setToken(data.token);
      setStoredUser({
        userId: data.userId,
        username: data.username,
        isAdmin: data.isAdmin === true,
        ...(Array.isArray(data.games) ? { games: data.games } : {}),
      });
      // A full page load, not a router push: the destination is usually another app on the portal.
      window.location.assign(destination());
    } catch {
      setError('Network error. Try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="tm-portal" style={s.outer}>
      <PortalNav variant="header" />
      <div style={s.page}>
        <div style={s.card}>
        <div style={s.mark}><ScorpionMark size={52} /></div>
        <h1 style={s.title}>{game?.title ?? 'Race of Scorpions'}</h1>
        <p style={s.subtitle}>{game?.subtitle ?? 'Strategy · Trade · Racing · One account'}</p>

        <div style={s.tabs} role="group" aria-label="Sign in or register">
          {(['login', 'register'] as const).map(m => (
            <button key={m} type="button" aria-pressed={mode === m} style={mode === m ? s.tabOn : s.tabOff} onClick={() => { setMode(m); setError(null); setNotice(null); }}>
              {m === 'login' ? 'Sign in' : 'Register'}
            </button>
          ))}
        </div>

        <form onSubmit={submit} style={s.form}>
          <input
            style={s.input} placeholder="Username" autoComplete="username"
            value={username} onChange={e => setUsername(e.target.value)} required
          />
          {mode === 'register' && (
            <input
              style={s.input} type="email" placeholder="Email" autoComplete="email"
              value={email} onChange={e => setEmail(e.target.value)} required
            />
          )}
          <input
            style={s.input} type="password" placeholder="Password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
            value={password} onChange={e => setPassword(e.target.value)} required
          />
          <label style={s.remember}>
            <input type="checkbox" checked={remember} onChange={e => setRemember(e.target.checked)} style={s.check} />
            <span>Keep me signed in on this device for 30 days</span>
          </label>
          {remember && <p style={s.hint}>Only on your own phone or computer. Signing out, or changing your password, ends it.</p>}
          {new URLSearchParams(window.location.search).get('deleted') === '1' && !error && (
            <p style={{ color: 'var(--portal-good)', fontSize: 13, margin: 0 }} role="status">Your account and saved games have been deleted.</p>
          )}
          {error && <p style={s.error}>{error}</p>}
          {notice && !error && <p style={s.notice} role="status">{notice}</p>}
          <button style={s.btn} type="submit" disabled={loading}>
            {loading ? '…' : game ? (mode === 'login' ? 'Sign in →' : 'Create account →') : mode === 'login' ? 'Enter campaign' : 'Begin campaign'}
          </button>
        </form>
        <p style={{ fontSize: 12, color: 'var(--portal-soft)', textAlign: 'center', margin: '14px 0 0', lineHeight: 1.5 }}>
          What we keep about you, and how to delete it: <a href="/privacy.html" style={{ color: 'var(--tm-portal-link-text)' }}>privacy notice</a>
        </p>
        </div>
      </div>
      <PortalNav variant="footer" />
    </div>
  );
}

// The Race of Scorpions look (--rs-* in portal.css, the public page's palette): this page is the step
// between the public page and the games, so it wears the same paper, ink and terracotta.
const FONT = 'ui-rounded, "SF Pro Rounded", -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif';
const s: Record<string, React.CSSProperties> = {
  outer:   { minHeight: '100vh', display: 'flex', flexDirection: 'column', background: 'var(--rs-bar)' },
  page:    { flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: FONT, padding: '32px 16px' },
  card:    { background: 'var(--rs-card)', border: '2px solid var(--rs-card-edge)', borderRadius: 20, boxShadow: '0 5px 0 var(--rs-card-edge)', padding: 'clamp(28px, 8vw, 40px) clamp(20px, 8vw, 44px)', width: 436, maxWidth: '100%', boxSizing: 'border-box' },
  mark:    { display: 'flex', justifyContent: 'center', margin: '0 0 12px' },
  title:   { color: 'var(--rs-ink-head)', fontSize: 28, fontWeight: 850, margin: '0 0 4px', letterSpacing: -0.5, textAlign: 'center' },
  subtitle:{ color: 'var(--rs-ink-soft)', margin: '0 0 24px', fontSize: 14, textAlign: 'center' },
  tabs:    { display: 'flex', gap: 4, marginBottom: 20, background: 'var(--rs-raised)', borderRadius: 999, padding: 4 },
  tabOn:   { flex: 1, minHeight: 40, border: 'none', background: 'var(--rs-ink-head)', color: 'var(--rs-on-ink)', cursor: 'pointer', borderRadius: 999, fontSize: 14, fontWeight: 750, fontFamily: FONT },
  tabOff:  { flex: 1, minHeight: 40, border: 'none', background: 'transparent', color: 'var(--rs-ink-soft)', cursor: 'pointer', borderRadius: 999, fontSize: 14, fontWeight: 650, fontFamily: FONT },
  form:    { display: 'flex', flexDirection: 'column', gap: 10 },
  input:   { minHeight: 44, padding: '9px 14px', background: 'var(--rs-bar)', border: '2px solid var(--rs-card-edge)', borderRadius: 12, color: 'var(--rs-ink-head)', fontSize: 15, outline: 'none', fontFamily: FONT },
  remember:{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 44, fontSize: 14, color: 'var(--rs-ink)', cursor: 'pointer' },
  check:   { width: 20, height: 20, margin: 0, accentColor: 'var(--rs-brand)' },
  hint:    { color: 'var(--rs-ink-soft)', fontSize: 13, margin: '-4px 0 0', lineHeight: 1.45 },
  error:   { color: 'var(--portal-bad)', fontSize: 13, margin: 0 },
  notice:  { color: 'var(--portal-good)', fontSize: 14, margin: 0, lineHeight: 1.45 },
  btn:     { marginTop: 8, minHeight: 48, padding: '10px 0', background: 'var(--rs-brand)', border: 'none', borderRadius: 999, boxShadow: '0 4px 0 var(--rs-ink-head)', color: 'var(--rs-on-brand)', fontWeight: 800, fontSize: 16, cursor: 'pointer', fontFamily: FONT },
};
