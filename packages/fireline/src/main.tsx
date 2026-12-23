import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import MapEditor from './pages/MapEditor';
import Lobby from './pages/Lobby';
import HowToPlay from './pages/HowToPlay';
import GameScreen, { ReplayScreen } from './pages/GameScreen';
import OnlineBattle from './pages/OnlineBattle';
import { applyScheme, initialScheme } from './lib/colorScheme';
import { initMotion } from './lib/motion';
import { applySidePalette } from './lib/sidePalette';
// The campaign map's typeface (game/campaignArt.ts): latin only, bundled and served from this origin.
import '@fontsource/old-standard-tt/latin-400.css';
import '@fontsource/old-standard-tt/latin-400-italic.css';
import '@fontsource/old-standard-tt/latin-700.css';
import './portal.css';
import './lib/kit.css';
import './styles.css';

// Light or dark is the player's choice, shared across the portal (lib/colorScheme.ts). index.html
// has already set it before first paint; this keeps the two in step if that script was skipped.
applyScheme(initialScheme());
// The portal's animation pace (full, quick, off), shared by every game (lib/motion.ts).
initMotion();
// Side colours, Standard or Distinct (lib/sidePalette.ts), before anything is drawn.
applySidePalette();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {/* useTransitions off: a page change shows at once, as in react-router 6. Left on, 7 makes it low
        priority, and the address changed while the old page was still up. */}
    <BrowserRouter basename={import.meta.env.BASE_URL} useTransitions={false}>
      <Routes>
        <Route path="/" element={<Lobby />} />
        <Route path="/how-to-play" element={<HowToPlay />} />
        <Route path="/game/:id" element={<GameScreen />} />
        <Route path="/replay/:id" element={<ReplayScreen />} />
        <Route path="/editor" element={<MapEditor />} />
        <Route path="/editor/:id" element={<MapEditor />} />
        <Route path="/online/:id" element={<OnlineBattle />} />
      </Routes>
    </BrowserRouter>
  </React.StrictMode>,
);
