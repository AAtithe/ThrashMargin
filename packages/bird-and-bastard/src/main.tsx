import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import Lobby from './pages/Lobby';
import { later } from './components/later';
import Fault from './components/Fault';
import { quietly } from './hooks/fetched';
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

/** The rules, the dale and all its drawing are a separate script, so the lobby opens without waiting for them. */
const GameScreen = later(() => import('./pages/GameScreen').then(m => m.default), 'window', 'Opening the dale');
// It is sent for once the first page has settled, and is there by the time a dale is chosen.
quietly([GameScreen.fetch], 0);

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {/* useTransitions off: a page change shows at once, as in react-router 6. Left on, 7 makes it low
        priority, and the address changed while the old page was still up. */}
    <Fault>
    <BrowserRouter basename={import.meta.env.BASE_URL} useTransitions={false}>
      <Routes>
        <Route path="/" element={<Lobby />} />
        <Route path="/game/:id" element={<GameScreen />} />
      </Routes>
    </BrowserRouter>
    </Fault>
  </React.StrictMode>,
);
