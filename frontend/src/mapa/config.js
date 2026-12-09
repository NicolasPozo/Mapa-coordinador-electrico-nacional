// Mapas base y zonas. CARTO (vectorial, sin clave), Esri World Imagery (satélite) y "mínimo":
// solo los contornos de Natural Earth que sirve el propio servidor (/api/base).
import { css } from '../hooks/useTema.js';

export const FONDOS = {
  claro: 'Claro',
  oscuro: 'Oscuro',
  voyager: 'Calles',
  satelite: 'Satélite',
  minimo: 'Mínimo',
};

export function estiloFondo(fondo) {
  switch (fondo) {
    case 'claro':
      return 'https://basemaps.cartocdn.com/gl/positron-gl-style/style.json';
    case 'oscuro':
      return 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json';
    case 'voyager':
      return 'https://basemaps.cartocdn.com/gl/voyager-gl-style/style.json';
    case 'satelite':
      return {
        version: 8,
        sources: {
          sat: {
            type: 'raster',
            tileSize: 256,
            maxzoom: 19,
            tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],
            attribution: 'Imágenes © Esri, Maxar, Earthstar Geographics',
          },
        },
        layers: [{ id: 'sat', type: 'raster', source: 'sat', paint: { 'raster-saturation': -0.25, 'raster-brightness-max': 0.85 } }],
      };
    default:
      // Los colores salen del tema (variables CSS), por eso se arma al momento.
      return {
        version: 8,
        sources: {
          base: { type: 'geojson', data: new URL('api/base', location.href).href, attribution: 'Contornos: Natural Earth' },
        },
        layers: [
          { id: 'mar', type: 'background', paint: { 'background-color': css('--mar') } },
          {
            id: 'tierra',
            type: 'fill',
            source: 'base',
            paint: { 'fill-color': ['match', ['get', 'iso'], 'CHL', css('--tierra-cl'), css('--tierra')] },
          },
          { id: 'borde', type: 'line', source: 'base', paint: { 'line-color': css('--border'), 'line-width': 0.8 } },
        ],
      };
  }
}

// Cámara inclinada mirando hacia el este, para que la cordillera quede de fondo.
export const CAMARA = { pitch: 55, bearing: 25 };
export const VISTA_INICIAL = { longitude: -70.8, latitude: -33.0, zoom: 4.6, ...CAMARA };

export const ZONAS = {
  todo: { nombre: 'Todo', caja: [[-76.0, -44.0], [-66.5, -17.5]] },
  norte: { nombre: 'Norte', caja: [[-71.2, -27.5], [-67.0, -17.4]] },
  centro: { nombre: 'Centro', caja: [[-72.6, -36.5], [-69.8, -27.5]] },
  santiago: { nombre: 'Santiago', caja: [[-71.2, -33.85], [-70.35, -33.2]] },
  sur: { nombre: 'Sur', caja: [[-74.4, -43.6], [-71.0, -36.3]] },
};
