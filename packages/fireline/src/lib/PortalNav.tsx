// GENERATED from shared/portal/client/PortalNav.tsx by scripts/sync-shared.mjs. Do not edit this copy: edit the original,
// then run `npm run sync-shared`. `npm run check` fails while any copy differs.
import type { ReactNode } from 'react';
import { clearToken, getStoredUser, hasGameAccess } from './session';
import ThemeToggle from './ThemeToggle';
import MotionToggle from './MotionToggle';

/**
 * The Three Stag Race bar: the one strip that is the same in every game, on the welcome page's
 * header and on the public Three Stag Race page (landing/three-stag-race/), so moving between
 * them never feels like changing sites. It used to be nine hand-kept copies that had drifted apart
 * (different game orders, two without the motion switch); it is now this one file, copied into each
 * game by scripts/sync-shared.mjs.
 *
 * No crest, by the owner's choice: the name alone, in spaced capitals. Its colours are its own
 * (--ts-* in portal.css), not the game's palette and not the --portal-*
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

/** The order of the Three Stag Race page: the easiest first game first. */
const GAMES: Game[] = [
  { key: 'tea_race', label: 'The Tea Race', path: '/tea-race/' },
  { key: 'mahjong', label: 'Mahjong', path: '/mahjong/' },
  { key: 'steady_eddie', label: 'Steady Eddie', path: '/steady-eddie/' },
  { key: 'thrash_margin', label: 'Thrash Margin', path: '/thrash-margin/' },
  { key: 'niccolo', label: 'Banco di Niccolò', path: '/niccolo/' },
  { key: 'house_niccolo', label: 'House of Niccolò', path: '/house/' },
  { key: 'fireline', label: 'Fireline', path: '/fireline/' },
  { key: 'bird_bastard', label: 'Bird and Bastard', path: '/bird-and-bastard/', optIn: true },
  { key: 'founders_ledger', label: "Founder's Ledger", path: '/founders-ledger/', optIn: true },
  { key: 'wedding', label: 'Wedding planner', path: '/wedding/', optIn: true },
];

interface PortalNavProps {
  variant?: 'header' | 'footer';
  /** A game's own switches (The House of Niccolò's sound), placed beside light/dark and motion. */
  extra?: ReactNode;
}

export default function PortalNav({ variant = 'header', extra }: PortalNavProps) {
  const user = getStoredUser();
  const here = typeof window === 'undefined' ? '' : window.location.pathname;
  // The account pages (sign-in, profile, feedback, admin) live under Thrash Margin's address but
  // belong to the whole site: on them, no game is marked as the one you are in.
  const sitePage = /^\/thrash-margin\/(login|profile|feedback|admin)\b/.test(here);
  // Games the account has not been given are left out (Admin page, Game access). A courtesy only:
  // the server refuses them regardless (api/play/[kind].ts). Signed out, every public game is listed,
  // since each lobby then offers sign-in. An opt-in game is listed only when the account's list names
  // it: a session from before game access had no list, which hasGameAccess reads as every game.
  const named = (key: string) => Array.isArray(user?.games) && user!.games!.includes(key);
  const games = GAMES.filter(g => (g.optIn ? named(g.key) : !user || hasGameAccess(user, g.key)));
  const signIn = `/thrash-margin/login?next=${encodeURIComponent(here || '/')}`;

  return (
    <nav className={`portal-nav ts-bar ts-bar--${variant}`} aria-label="Three Stag Race">
      <a href="/" className="ts-brand" aria-label="Three Stag Race, all games">
        <span className="ts-brand-text">Three Stag Race</span>
      </a>
      <div className="portal-nav-links ts-games">
        {games.map(g => {
          const current = !sitePage && here.startsWith(g.path);
          return (
            <a
              key={g.key}
              href={g.path}
              className="portal-nav-link ts-game"
              data-game={g.key}
              aria-current={current ? 'page' : undefined}
            >
              {g.label}
            </a>
          );
        })}
      </div>
      <div className="portal-nav-right ts-account">
        <a href="/thrash-margin/feedback" className="portal-nav-link ts-link">
          Feedback
        </a>
        {/* Shown to admins only, as a courtesy: every admin endpoint checks users.role. */}
        {user?.isAdmin && (
          <a href="/thrash-margin/admin" className="portal-nav-link ts-link">
            Admin
          </a>
        )}
        {extra}
        <MotionToggle className="ts-btn" />
        <ThemeToggle className="ts-btn" />
        {user ? (
          <>
            <a href="/thrash-margin/profile" className="portal-nav-link ts-link portal-nav-user" title={`Signed in as ${user.username}`}>
              {user.username}
            </a>
            <button
              type="button"
              className="portal-nav-btn ts-btn ts-btn--ink"
              onClick={() => {
                clearToken();
                window.location.reload();
              }}
            >
              Sign out
            </button>
          </>
        ) : (
          <a href={signIn} className="portal-nav-link ts-btn ts-btn--ink">
            Sign in
          </a>
        )}
      </div>
    </nav>
  );
}
