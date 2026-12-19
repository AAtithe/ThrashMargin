import { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { getToken, getStoredUser, setStoredUser, setToken, clearToken } from '../lib/token';
import PortalNav from '../components/PortalNav';
import { GAMES } from 'shared/games';
import { Toggle } from '../lib/Kit';

const API = import.meta.env.VITE_API_URL ?? '';

interface ProfileData {
  id: string;
  username: string;
  email: string;
  registeredAt: number;
  lastLoginAt: number | null;
  gamesByTitle: Record<string, number>;
  activeGames: number;
  wins: number;
  turnEmails?: boolean;
}

function authHeaders(): HeadersInit {
  const token = getToken();
  return { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) };
}

function fmtDate(ms: number | null): string {
  if (!ms) return 'Never';
  return new Date(ms).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

export default function Profile() {
  const [profile, setProfile] = useState<ProfileData | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [reminderError, setReminderError] = useState<string | null>(null);
  const [reminderBusy, setReminderBusy] = useState(false);

  const signedIn = !!getToken();

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(false);
    try {
      const res = await fetch(`${API}/api/profile`, { headers: authHeaders() });
      if (!res.ok) { setLoadError(true); return; }
      const data = await res.json();
      setProfile(data);
      // Keeps the nav's Admin link, and the games the lobbies offer, in step with changes an admin
      // has made since sign-in.
      const stored = getStoredUser();
      const games = Array.isArray(data.games) ? data.games : stored?.games;
      if (stored && (stored.isAdmin !== (data.isAdmin === true) || JSON.stringify(stored.games) !== JSON.stringify(games))) {
        setStoredUser({ ...stored, isAdmin: data.isAdmin === true, ...(games ? { games } : {}) });
      }
      setNewEmail(data.email);
    } catch {
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { if (signedIn) load(); else setLoading(false); }, [signedIn, load]);

  const setTurnEmails = async (on: boolean) => {
    if (!profile) return;
    setReminderError(null);
    setReminderBusy(true);
    try {
      const res = await fetch(`${API}/api/profile`, { method: 'PATCH', headers: authHeaders(), body: JSON.stringify({ turnEmails: on }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setReminderError(data.message ?? 'Could not save that'); return; }
      setProfile({ ...profile, turnEmails: on });
    } catch {
      setReminderError('Network error. Try again.');
    } finally {
      setReminderBusy(false);
    }
  };

  const deleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setDeleteError(null);
    if (!deletePassword) { setDeleteError('Enter your password to confirm.'); return; }
    if (!window.confirm('Delete your account and every saved game in every game? This cannot be undone.')) return;
    setDeleting(true);
    try {
      const res = await fetch(`${API}/api/profile`, {
        method: 'DELETE',
        headers: authHeaders(),
        body: JSON.stringify({ password: deletePassword }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setDeleteError(data.message ?? 'Could not delete the account'); return; }
      clearToken();
      window.location.replace('/thrash-margin/login?deleted=1');
    } catch {
      setDeleteError('Network error, try again');
    } finally {
      setDeleting(false);
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSaved(false);
    if (!currentPassword) { setFormError('Enter your current password to make changes.'); return; }
    const emailChanged = profile && newEmail.trim().toLowerCase() !== profile.email.toLowerCase();
    if (!emailChanged && !newPassword) { setFormError('Nothing to update.'); return; }

    setSaving(true);
    try {
      const res = await fetch(`${API}/api/profile`, {
        method: 'PATCH',
        headers: authHeaders(),
        body: JSON.stringify({
          currentPassword,
          ...(emailChanged && { newEmail: newEmail.trim() }),
          ...(newPassword && { newPassword }),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setFormError(data.message ?? 'Failed to update'); return; }
      // A password change signs out every other session, this one included; the server sends a
      // fresh token so this tab carries on.
      if (typeof data.token === 'string') setToken(data.token);
      setSaved(true);
      setCurrentPassword('');
      setNewPassword('');
      load();
    } catch {
      setFormError('Network error. Try again.');
    } finally {
      setSaving(false);
    }
  };

  if (!signedIn) {
    return (
      <Shell>
        <Centered>
          <p style={{ color: 'var(--portal-soft)', fontSize: 14 }}>Sign in to view your profile.</p>
          <Link to="/login" style={s.link}>Sign in →</Link>
        </Centered>
      </Shell>
    );
  }

  if (loading) return <Shell><Centered><p style={{ color: 'var(--portal-soft)' }}>Loading…</p></Centered></Shell>;

  if (loadError || !profile) {
    return (
      <Shell>
        <Centered>
          <p style={{ color: 'var(--portal-bad)', fontSize: 14, fontWeight: 600 }}>Session expired. Sign in again.</p>
          <Link to="/login" style={s.link}>Sign in →</Link>
        </Centered>
      </Shell>
    );
  }

  return (
    <Shell>
      <div style={s.page}>
        <div style={s.col}>
          <section style={s.card}>
            <h1 style={s.title}>{profile.username}</h1>
            <p style={s.subtitle}>{profile.email}</p>
            <div style={s.statGrid}>
              <Stat label="Registered" value={fmtDate(profile.registeredAt)} />
              <Stat label="Last login" value={fmtDate(profile.lastLoginAt)} />
              {GAMES.map(g => (
                <Stat key={g.key} label={g.label} value={String(profile.gamesByTitle[g.key] ?? 0)} />
              ))}
              <Stat label="Wins" value={String(profile.wins)} />
            </div>
          </section>

          <section style={s.card}>
            <h2 style={s.h2}>Account settings</h2>
            <form onSubmit={submit} style={s.form}>
              <label style={s.label}>
                Email
                <input style={s.input} type="email" value={newEmail} onChange={e => setNewEmail(e.target.value)} />
              </label>
              <label style={s.label}>
                New password <span style={{ color: 'var(--portal-soft)', fontWeight: 400 }}>(leave blank to keep current)</span>
                <input style={s.input} type="password" autoComplete="new-password" value={newPassword} onChange={e => setNewPassword(e.target.value)} />
              </label>
              <label style={s.label}>
                Current password <span style={{ color: 'var(--portal-soft)', fontWeight: 400 }}>(required to save any change)</span>
                <input style={s.input} type="password" autoComplete="current-password" value={currentPassword} onChange={e => setCurrentPassword(e.target.value)} />
              </label>
              {formError && <p style={s.error}>{formError}</p>}
              {saved && <p style={s.success}>✓ Saved.</p>}
              <button style={s.btn} type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save changes'}</button>
            </form>
          </section>

          <section style={s.card}>
            <h2 style={s.h2}>Emails</h2>
            <Toggle id="tm-turn-emails" pressed={profile.turnEmails !== false} disabled={reminderBusy} onPressedChange={on => void setTurnEmails(on)}>
              Email me when it is my turn in an online match
            </Toggle>
            <p style={{ color: 'var(--portal-softer)', fontSize: 13, lineHeight: 1.5, margin: '10px 0 0' }}>
              One email per turn, sent once your turn has waited about 12 hours, to {profile.email}.
            </p>
            {reminderError && <p style={s.error}>{reminderError}</p>}
          </section>

          <section style={{ ...s.card, borderColor: 'color-mix(in srgb, var(--portal-bad) 45%, var(--portal-rule))' }}>
            <h2 style={s.h2}>Delete account</h2>
            <p style={{ color: 'var(--portal-softer)', fontSize: 13, lineHeight: 1.5, margin: '0 0 14px' }}>
              Permanently deletes your account and every saved game in every game. Feedback you sent is kept
              without your name. See the <a href="/privacy.html" style={{ color: 'var(--tm-portal-link-text)' }}>privacy notice</a>.
            </p>
            <form onSubmit={deleteAccount} style={s.form}>
              <label style={s.label}>
                Password
                <input style={s.input} type="password" autoComplete="current-password" value={deletePassword} onChange={e => setDeletePassword(e.target.value)} />
              </label>
              {deleteError && <p style={s.error}>{deleteError}</p>}
              <button style={{ ...s.btn, background: 'color-mix(in srgb, var(--portal-bad) 82%, black)' }} type="submit" disabled={deleting}>
                {deleting ? 'Deleting…' : 'Delete my account'}
              </button>
            </form>
          </section>
        </div>
      </div>
    </Shell>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div style={{ color: 'var(--portal-soft)', fontSize: 10.5, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 2 }}>{label}</div>
      <div style={{ color: 'var(--portal-text)', fontSize: value.length > 6 ? 14 : 16, fontWeight: 700, lineHeight: 1.3 }}>{value}</div>
    </div>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="tm-portal" style={s.outer}>
      <PortalNav variant="header" />
      {children}
      <PortalNav variant="footer" />
    </div>
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ flex: 1, background: 'var(--portal-ground)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 12, fontFamily: 'system-ui,sans-serif', minHeight: '60vh' }}>
      {children}
    </div>
  );
}

const s: Record<string, React.CSSProperties> = {
  outer:    { minHeight: '100vh', display: 'flex', flexDirection: 'column' },
  page:     { flex: 1, background: 'var(--portal-ground)', display: 'flex', justifyContent: 'center', fontFamily: 'system-ui,sans-serif', padding: '32px 16px' },
  col:      { display: 'flex', flexDirection: 'column', gap: 20, width: 420, maxWidth: '100%' },
  card:     { background: 'var(--portal-panel)', border: '1px solid var(--portal-rule)', borderRadius: 10, padding: 'clamp(20px, 6vw, 28px) clamp(18px, 7vw, 32px)' },
  title:    { color: 'var(--portal-text)', fontSize: 22, fontWeight: 700, margin: '0 0 2px', letterSpacing: -0.5 },
  subtitle: { color: 'var(--portal-soft)', margin: '0 0 20px', fontSize: 13 },
  h2:       { fontSize: 13, fontWeight: 700, color: 'var(--portal-softer)', textTransform: 'uppercase', letterSpacing: 0.5, margin: '0 0 18px' },
  statGrid: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px 20px' },
  form:     { display: 'flex', flexDirection: 'column', gap: 14 },
  label:    { display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12, color: 'var(--portal-softer)', fontWeight: 600 },
  input:    { padding: '9px 12px', background: 'var(--portal-ground)', border: '1px solid var(--portal-rule)', borderRadius: 6, color: 'var(--portal-text)', fontSize: 13, outline: 'none', fontWeight: 400 },
  error:    { color: 'var(--portal-bad)', fontSize: 12, margin: 0 },
  success:  { color: 'var(--portal-good)', fontSize: 12, margin: 0, fontWeight: 600 },
  btn:      { marginTop: 4, padding: '10px 0', background: 'var(--portal-action)', border: 'none', borderRadius: 6, color: '#fff', fontWeight: 600, fontSize: 14, cursor: 'pointer' },
  link:     { color: 'var(--tm-portal-link-text)', fontSize: 14, fontWeight: 600, textDecoration: 'none', display: 'inline-flex', alignItems: 'center', minHeight: 40 },
};
