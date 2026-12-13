import { getStoredUser, hasGameAccess } from './lib/portalAuth';
import NoGameAccess from './lib/NoGameAccess';
import PortalNav from './components/PortalNav';
import Planner from './pages/Planner';
import { useEffect } from 'react';
import { endParticles } from './particles';

const GAME_KEY = 'wedding';

export default function App() {
  const user = getStoredUser();
  const gated = !user || !hasGameAccess(user, GAME_KEY);
  // The sign-in and no-access panels are the whole page: nothing is loading, so the particles go.
  // Before the early returns below: a hook after them would only run on some renders.
  useEffect(() => {
    if (gated) endParticles();
  }, [gated]);

  /**
   * Everything on the portal requires a real account. **There is no guest path, and none is to be
   * added.** See CLAUDE.md at the repo root.
   *
   * This check is presentational: it reads `tm_user` from localStorage and decides what to render, so
   * it protects nothing on its own. It stays because it stops the app inviting somebody to start a
   * plan they cannot save. The real boundary is server-side: api/play/[kind].ts runs `requireUser`
   * (401) and the account's access (403) before this app's handler, which checks the user again and
   * only ever reads a plan the caller owns or was added to.
   */
  if (!user) {
    return (
      <div className="wp-page">
        <PortalNav />
        <main className="wp-gate">
          <div className="wp-gate-card">
            <h1>Wedding planner</h1>
            <p>Sign in to open your plan.</p>
            <a className="kit-btn kit-btn--primary" href="/thrash-margin/login?next=/wedding/">Sign in</a>
          </div>
        </main>
        <PortalNav variant="footer" />
      </div>
    );
  }

  // Opt-in (shared/games.ts): off for every account until an admin turns it on. Presentational, like
  // the check above: the server refuses every request from an account without it.
  if (!hasGameAccess(user, GAME_KEY)) {
    return <NoGameAccess title="Wedding planner" header={<PortalNav />} footer={<PortalNav variant="footer" />} />;
  }

  return <Planner />;
}
