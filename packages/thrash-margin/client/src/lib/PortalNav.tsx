// GENERATED from shared/portal/client/PortalNav.tsx by scripts/sync-shared.mjs. Do not edit this copy: edit the original,
// then run `npm run sync-shared`. `npm run check` fails while any copy differs.
import type { ReactNode } from 'react';
import { clearToken, getStoredUser, hasGameAccess } from './session';
import ThemeToggle from './ThemeToggle';
import MotionToggle from './MotionToggle';

/**
 * The Race of Scorpions bar: the one strip that is the same in every game, on the welcome page's
 * header and on the public Race of Scorpions page (landing/race-of-scorpions/), so moving between
 * them never feels like changing sites. It used to be nine hand-kept copies that had drifted apart
 * (different game orders, two without the motion switch); it is now this one file, copied into each
 * game by scripts/sync-shared.mjs.
 *
 * Its colours are its own (--rs-* in portal.css), not the game's palette and not the --portal-*
 * values the games' own header buttons reuse, so the bar looks identical everywhere and repainting it
 * can never make a game's buttons unreadable.
 *
 * Adding a game: add it to GAMES below as well as to packages/thrash-margin/shared/games.ts.
 */

interface Game {
  key: string;
  label: string;
  path: string;
  /** Off for every account until an admin turns it on (shared/games.ts optIn): never shown signed out. */
  optIn?: boolean;
}

/** The order of the Race of Scorpions page: the easiest first game first. */
const GAMES: Game[] = [
  { key: 'tea_race', label: 'The Tea Race', path: '/tea-race/' },
  { key: 'mahjong', label: 'Mahjong', path: '/mahjong/' },
  { key: 'steady_eddie', label: 'Steady Eddie', path: '/steady-eddie/' },
  { key: 'thrash_margin', label: 'Thrash Margin', path: '/thrash-margin/' },
  { key: 'niccolo', label: 'Banco di Niccolò', path: '/niccolo/' },
  { key: 'house_niccolo', label: 'House of Niccolò', path: '/house/' },
  { key: 'fireline', label: 'Fireline', path: '/fireline/' },
  { key: 'founders_ledger', label: "Founder's Ledger", path: '/founders-ledger/', optIn: true },
  { key: 'wedding', label: 'Wedding planner', path: '/wedding/', optIn: true },
];

/** The coin and scorpion: the Race of Scorpions mark, as on the public page. */
export function ScorpionMark({ size = 26 }: { size?: number }) {
  return (
    <svg className="rs-mark" viewBox="0 0 64 64" width={size} height={size} aria-hidden="true" focusable="false">
      <circle cx="32" cy="32" r="30" className="rs-mark-coin" strokeWidth="3" />
      <g fill="none" className="rs-mark-scorp" strokeWidth="3.6" strokeLinecap="round" strokeLinejoin="round">
        <path d="M24 44c-5 0-8-3-8-8s4-8 10-8h10c5 0 8-3 8-8 0-3-2-6-4-7" />
        <path d="M41 12l-5 2 3 4" />
        <ellipse cx="27" cy="45" rx="6" ry="4.5" />
        <path d="M21 48l-5 5M33 48l5 5M22 42l-5-2M32 42l5-2" />
      </g>
    </svg>
  );
}

interface PortalNavProps {
  variant?: 'header' | 'footer';
  /** A game's own switches (The House of Niccolò's sound), placed beside light/dark and motion. */
  extra?: ReactNode;
}

export default function PortalNav({ variant = 'header', extra }: PortalNavProps) {
  const user = getStoredUser();
  const here = typeof window === 'undefined' ? '' : window.location.pathname;
  // Games the account has not been given are left out (Admin page, Game access). A courtesy only:
  // the server refuses them regardless (api/play/[kind].ts). Signed out, every public game is listed,
  // since each lobby then offers sign-in. An opt-in game is listed only when the account's list names
  // it: a session from before game access had no list, which hasGameAccess reads as every game.
  const named = (key: string) => Array.isArray(user?.games) && user!.games!.includes(key);
  const games = GAMES.filter(g => (g.optIn ? named(g.key) : !user || hasGameAccess(user, g.key)));
  const signIn = `/thrash-margin/login?next=${encodeURIComponent(here || '/')}`;

  return (
    <nav className={`portal-nav rs-bar rs-bar--${variant}`} aria-label="Race of Scorpions">
      <a href="/" className="rs-brand" aria-label="Race of Scorpions, all games">
        <ScorpionMark />
        <span className="rs-brand-text">Race of Scorpions</span>
      </a>
      <div className="portal-nav-links rs-games">
        {games.map(g => {
          const current = here.startsWith(g.path);
          return (
            <a
              key={g.key}
              href={g.path}
              className="portal-nav-link rs-game"
              data-game={g.key}
              aria-current={current ? 'page' : undefined}
            >
              {g.label}
            </a>
          );
        })}
      </div>
      <div className="portal-nav-right rs-account">
        <a href="/thrash-margin/feedback" className="portal-nav-link rs-link">
          Feedback
        </a>
        {/* Shown to admins only, as a courtesy: every admin endpoint checks users.role. */}
        {user?.isAdmin && (
          <a href="/thrash-margin/admin" className="portal-nav-link rs-link">
            Admin
          </a>
        )}
        {extra}
        <MotionToggle className="rs-btn" />
        <ThemeToggle className="rs-btn" />
        {user ? (
          <>
            <a href="/thrash-margin/profile" className="portal-nav-link rs-link portal-nav-user" title={`Signed in as ${user.username}`}>
              {user.username}
            </a>
            <button
              type="button"
              className="portal-nav-btn rs-btn rs-btn--ink"
              onClick={() => {
                clearToken();
                window.location.reload();
              }}
            >
              Sign out
            </button>
          </>
        ) : (
          <a href={signIn} className="portal-nav-link rs-btn rs-btn--ink">
            Sign in
          </a>
        )}
      </div>
    </nav>
  );
}
