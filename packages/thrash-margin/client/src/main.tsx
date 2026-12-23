import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import Game from './pages/Game';
import Lobby from './pages/Lobby';
import Match from './pages/Match';
import Login from './pages/Login';
import Feedback from './pages/Feedback';
import Profile from './pages/Profile';
import Admin from './pages/Admin';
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
        <Route path="/"         element={<Lobby />} />
        <Route path="/login"    element={<Login />} />
        <Route path="/game/:id" element={<Game />} />
        <Route path="/match/:id" element={<Match />} />
        <Route path="/feedback" element={<Feedback />} />
        <Route path="/profile"  element={<Profile />} />
        {/* No nav link anywhere — admin access is gated server-side by username, not by
            hiding this route. Reaching the page means nothing without a valid admin session. */}
        <Route path="/admin"    element={<Admin />} />
      </Routes>
    </BrowserRouter>
  </React.StrictMode>
);
