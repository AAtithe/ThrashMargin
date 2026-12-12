import { useState, useEffect } from 'react';
import { getToken, setToken, setStoredUser, rememberPreference, setRememberPreference } from '../lib/token';
import PortalNav from '../components/PortalNav';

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

/** The game a sign-in is for, so the card names it rather than always saying Thrash Margin. */
const GAME_TITLES: { prefix: string; title: string; subtitle: string }[] = [
  { prefix: '/rising/', title: 'Niccolò Rising', subtitle: 'Bruges · 1460 · in real time' },
  { prefix: '/house/', title: 'The House of Niccolò', subtitle: 'Real-time strategy · Trade · Condotte · 1460 to 1484' },
  { prefix: '/niccolo/', title: 'Banco di Niccolo', subtitle: 'Trade · Credit · Intelligence' },
  { prefix: '/tea-race/', title: 'The Tea Race', subtitle: 'Clippers · Cargo · First home' },
  { prefix: '/steady-eddie/', title: 'Steady Eddie', subtitle: 'Haulage · Loads · First to the depot' },
  { prefix: '/founders-ledger/', title: "The Founder's Ledger", subtitle: 'CEO coaching · Profit · Space' },
  { prefix: '/fireline/', title: 'Fireline', subtitle: 'Real-time strategy · Build · Harvest · Conquer' },
];

/** The server's answer in plain words: what went wrong and what to do. */
function plainError(status: number, message: string | undefined, mode: 'login' | 'register'): string {
  if (mode === 'login' && status === 401) return 'That username and password do not match. Check them and try again.';
  if (status >= 500) return 'The portal could not sign you in just now. Try again in a moment.';
  return message ?? 'Something went wrong. Try again.';
}

export default function Login() {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  // Registered while the portal requires approval: no session yet, so say so rather than sign in.
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  // "Keep me signed in on this device": no idle limit, and renewed every day it is used (session.ts),
  // so a player on their own phone signs in once. Ticked by default, as AutoAP's sessions simply are;
  // unticked for a shared computer, and the choice is remembered per device.
  const [remember, setRemember] = useState(() => (localStorage.getItem('tm_remember') !== null ? rememberPreference() : true));
  const [showPassword, setShowPassword] = useState(false);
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
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setError(plainError(res.status, data.message, mode)); return; }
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
      setError('We could not reach the portal. Check the connection and try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="tm-portal" style={s.outer}>
      <PortalNav variant="header" />
      <div style={s.page}>
        <div style={s.card}>
        <p style={s.eyebrow}>{mode === 'login' ? 'Welcome back' : 'New here'}</p>
        <h1 style={s.title}>{game?.title ?? 'Thrash Margin'}</h1>
        <p style={s.subtitle}>{game?.subtitle ?? 'Territory · Economy · Conquest'}</p>

        <div style={s.tabs} role="group" aria-label="Sign in or register">
          {(['login', 'register'] as const).map(m => (
            <button key={m} type="button" aria-pressed={mode === m} style={mode === m ? s.tabOn : s.tabOff} onClick={() => { setMode(m); setError(null); setNotice(null); }}>
              {m === 'login' ? 'Sign in' : 'Register'}
            </button>
          ))}
        </div>

        {new URLSearchParams(window.location.search).get('deleted') === '1' && !error && (
          <p style={s.notice} role="status">Your account and saved games have been deleted.</p>
        )}
        {error && <p style={s.error} role="alert">{error}</p>}
        {notice && !error && <p style={s.notice} role="status">{notice}</p>}

        <form onSubmit={submit} style={s.form} autoComplete="on">
          <label style={s.field}>
            <span style={s.label}>Username</span>
            <input
              style={s.input} name="username" autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} autoFocus
              value={username} onChange={e => setUsername(e.target.value)} required
            />
          </label>
          {mode === 'register' && (
            <label style={s.field}>
              <span style={s.label}>Email address</span>
              <input
                style={s.input} name="email" type="email" autoComplete="email" inputMode="email"
                value={email} onChange={e => setEmail(e.target.value)} required
              />
            </label>
          )}
          <label style={s.field}>
            <span style={s.label}>Password</span>
            <span style={s.pwWrap}>
              <input
                style={{ ...s.input, ...s.pwInput }} name="password" type={showPassword ? 'text' : 'password'}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                value={password} onChange={e => setPassword(e.target.value)} required
              />
              <button
                type="button" style={s.reveal} onClick={() => setShowPassword(v => !v)}
                aria-label={showPassword ? 'Hide password' : 'Show password'} aria-pressed={showPassword}
              >
                {showPassword ? 'Hide' : 'Show'}
              </button>
            </span>
          </label>
          <label style={s.remember}>
            <input type="checkbox" checked={remember} onChange={e => setRemember(e.target.checked)} style={s.check} />
            <span>Keep me signed in on this device</span>
          </label>
          <p style={s.hint}>
            {remember
              ? 'You stay signed in while you keep using it. Untick on a shared computer.'
              : 'You will be signed out after an hour away, or 12 hours at most.'}
          </p>
          <button style={{ ...s.btn, ...(loading ? s.btnBusy : {}) }} type="submit" disabled={loading} aria-busy={loading}>
            {loading
              ? (mode === 'login' ? 'Signing in…' : 'Creating your account…')
              : mode === 'login' ? 'Sign in' : 'Create account'}
          </button>
        </form>
        {mode === 'login' && (
          <p style={s.aside}>Forgotten your password? Ask an admin to reset it.</p>
        )}
        <p style={{ fontSize: 12, color: 'var(--portal-soft)', textAlign: 'center', margin: '14px 0 0', lineHeight: 1.5 }}>
          What we keep about you, and how to delete it: <a href="/privacy.html" style={{ color: 'var(--tm-portal-link-text)' }}>privacy notice</a>
        </p>
        </div>
      </div>
      <PortalNav variant="footer" />
    </div>
  );
}

const s: Record<string, React.CSSProperties> = {
  outer:   { minHeight: '100vh', display: 'flex', flexDirection: 'column' },
  page:    { flex: 1, background: 'var(--portal-ground)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: 'system-ui,sans-serif', padding: '32px 16px' },
  card:    { background: 'var(--portal-panel)', border: '1px solid var(--portal-rule)', borderRadius: 10, padding: 'clamp(28px, 8vw, 40px) clamp(20px, 8vw, 48px)', width: 436, maxWidth: '100%', boxSizing: 'border-box' },
  eyebrow: { color: 'var(--portal-soft)', fontSize: 11, fontWeight: 700, letterSpacing: 1.6, textTransform: 'uppercase', margin: '0 0 6px' },
  title:   { color: 'var(--portal-text)', fontSize: 28, fontWeight: 700, margin: '0 0 4px', letterSpacing: -0.5 },
  subtitle:{ color: 'var(--portal-soft)', margin: '0 0 28px', fontSize: 13 },
  tabs:    { display: 'flex', gap: 2, marginBottom: 20, background: 'var(--portal-ground)', borderRadius: 6, padding: 3 },
  tabOn:   { flex: 1, padding: '7px 0', border: 'none', background: 'var(--portal-raised)', color: 'var(--portal-text)', cursor: 'pointer', borderRadius: 4, fontSize: 13, fontWeight: 600 },
  tabOff:  { flex: 1, padding: '7px 0', border: 'none', background: 'transparent', color: 'var(--portal-soft)', cursor: 'pointer', borderRadius: 4, fontSize: 13 },
  form:    { display: 'flex', flexDirection: 'column', gap: 14 },
  field:   { display: 'flex', flexDirection: 'column', gap: 6 },
  label:   { color: 'var(--portal-text)', fontSize: 13, fontWeight: 600 },
  // 16px: below that, phones zoom the page in when the field is tapped.
  input:   { padding: '11px 12px', minHeight: 44, boxSizing: 'border-box', width: '100%', background: 'var(--portal-ground)', border: '1px solid var(--portal-rule)', borderRadius: 6, color: 'var(--portal-text)', fontSize: 16 },
  pwWrap:  { position: 'relative', display: 'block' },
  pwInput: { paddingRight: 72 },
  reveal:  { position: 'absolute', right: 4, top: '50%', transform: 'translateY(-50%)', minHeight: 40, minWidth: 56, padding: '0 10px', background: 'transparent', border: 'none', borderRadius: 4, color: 'var(--tm-portal-link-text)', fontSize: 13, fontWeight: 600, cursor: 'pointer' },
  remember:{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 44, fontSize: 13, color: 'var(--portal-text)', cursor: 'pointer' },
  check:   { width: 20, height: 20, margin: 0, accentColor: 'var(--portal-text)' },
  hint:    { color: 'var(--portal-soft)', fontSize: 12, margin: '-4px 0 0', lineHeight: 1.45 },
  error:   { color: 'var(--portal-bad)', fontSize: 13, margin: '0 0 14px', lineHeight: 1.45, padding: '10px 12px', border: '1px solid var(--portal-bad)', borderRadius: 6 },
  notice:  { color: 'var(--portal-good)', fontSize: 13, margin: '0 0 14px', lineHeight: 1.45 },
  btn:     { marginTop: 4, minHeight: 48, padding: '12px 0', background: 'var(--portal-action)', border: 'none', borderRadius: 6, color: '#fff', fontWeight: 600, fontSize: 16, cursor: 'pointer' },
  btnBusy: { opacity: 0.75, cursor: 'progress' },
  aside:   { color: 'var(--portal-soft)', fontSize: 13, textAlign: 'center', margin: '16px 0 0', lineHeight: 1.5 },
};
