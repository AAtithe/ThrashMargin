import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import Lobby from './pages/Lobby';
import GameScreen from './pages/GameScreen';
import { applyScheme, initialScheme } from './lib/colorScheme';
import { initMotion } from './lib/motion';
// Served from the portal itself: its security policy allows no outside fonts. Both are under the SIL Open Font License.
import '@fontsource/im-fell-english/latin-400.css';
import '@fontsource/alegreya-sans/latin-500.css';
import '@fontsource/alegreya-sans/latin-700.css';
import './portal.css';
import './lib/kit.css';
import './styles.css';

// Light or dark and the animation pace are the player's choice, shared across the portal.
applyScheme(initialScheme());
initMotion();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {/* useTransitions off: a page change shows at once, as in react-router 6. Left on, 7 makes it low
        priority, and the address changed while the old page was still up. */}
    <BrowserRouter basename={import.meta.env.BASE_URL} useTransitions={false}>
      <Routes>
        <Route path="/" element={<Lobby />} />
        <Route path="/game/:id" element={<GameScreen />} />
      </Routes>
    </BrowserRouter>
  </React.StrictMode>,
);
