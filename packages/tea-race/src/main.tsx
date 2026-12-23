import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import Lobby from './pages/Lobby';
import Tutorial from './pages/Tutorial';
import GameScreen from './pages/GameScreen';
import Match from './pages/Match';
import { applyScheme, initialScheme } from './lib/colorScheme';
import { initMotion } from './lib/motion';
import './portal.css';
import './lib/kit.css';
import './styles.css';

// Light or dark is the player's choice, shared across the portal (lib/colorScheme.ts). index.html
// has already set it before first paint; this keeps the two in step if that script was skipped.
applyScheme(initialScheme());
// Animation pace (full, quick, off), shared across the portal like the colour scheme.
initMotion();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {/* useTransitions off: a page change shows at once, as in react-router 6. Left on, 7 makes it low
        priority, and the address changed while the old page was still up. */}
    <BrowserRouter basename={import.meta.env.BASE_URL} useTransitions={false}>
      <Routes>
        <Route path="/" element={<Lobby />} />
        <Route path="/how-to-play" element={<Tutorial />} />
        <Route path="/game/:id" element={<GameScreen />} />
        <Route path="/match/:id" element={<Match />} />
      </Routes>
    </BrowserRouter>
  </React.StrictMode>,
);
