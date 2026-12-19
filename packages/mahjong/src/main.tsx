import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import Lobby from './pages/Lobby';
import Learn from './pages/Learn';
import GameScreen from './pages/GameScreen';
import { TileDefs } from './components/Tile';
import { applyScheme, initialScheme } from './lib/colorScheme';
import { initMotion } from './lib/motion';
import './portal.css';
import './lib/kit.css';
import './styles.css';

// Light or dark and the animation pace are the player's choice, shared across the portal.
applyScheme(initialScheme());
initMotion();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <TileDefs />
    <BrowserRouter basename={import.meta.env.BASE_URL}>
      <Routes>
        <Route path="/" element={<Lobby />} />
        <Route path="/learn" element={<Learn />} />
        <Route path="/learn/:lesson" element={<Learn />} />
        <Route path="/game/:id" element={<GameScreen />} />
      </Routes>
    </BrowserRouter>
  </React.StrictMode>,
);
