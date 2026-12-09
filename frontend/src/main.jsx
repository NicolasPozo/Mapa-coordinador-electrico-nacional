import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
// MapLibre 5 (no 6): deck.gl 9.4 dibuja dentro del mapa ("interleaved") con la API de capas
// personalizadas de MapLibre 5; con la 6 falla al renderizar.
import 'maplibre-gl/dist/maplibre-gl.css';
import './estilos.css';
import App from './App.jsx';

createRoot(document.getElementById('raiz')).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
