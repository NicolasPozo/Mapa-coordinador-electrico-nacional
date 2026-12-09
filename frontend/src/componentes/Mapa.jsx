// Mapa 3D: MapLibre (mapa base) + deck.gl (agujas) dentro del mismo canvas ("interleaved").
// react-map-gl maneja el mapa como componente; deck.gl entra como un "control" del mapa
// con el hook useControl (patrón recomendado por ambas librerías).

import { useEffect, useMemo, useRef, useState } from 'react';
import { Map, NavigationControl, useControl } from 'react-map-gl/maplibre';
import { MapboxOverlay } from '@deck.gl/mapbox';
import { ColumnLayer, ScatterplotLayer } from '@deck.gl/layers';
import { CAMARA, VISTA_INICIAL, ZONAS } from '../mapa/config.js';
import { colorNodo, serie, tamano } from '../mapa/capas.js';

function CapaDeck(props) {
  // useControl crea el overlay una sola vez; en cada render se le pasan las capas nuevas.
  const overlay = useControl(() => new MapboxOverlay({ ...props, interleaved: true }));
  overlay.setProps(props);
  return null;
}

const reducirMovimiento = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

function margenes() {
  // El panel de controles tapa parte del mapa: se deja ese espacio al encuadrar.
  if (innerWidth > 700) return { top: 60, bottom: 90, left: 400, right: 20 };
  const panel = document.querySelector('.panel')?.getBoundingClientRect();
  return { top: Math.min(innerHeight * 0.4, (panel?.bottom ?? 0) + 10), bottom: 80, left: 20, right: 20 };
}

export default function Mapa({ datos, modo, hora, sel, escala, paleta, estilo, zona, onSeleccionar, onHover }) {
  const mapa = useRef(null);
  const [zoom, setZoom] = useState(VISTA_INICIAL.zoom);
  const [listo, setListo] = useState(false);

  // Volar a la zona elegida (y encuadrar todo Chile al cargar).
  useEffect(() => {
    if (!listo || !zona) return;
    mapa.current?.fitBounds(ZONAS[zona.clave].caja, {
      ...CAMARA,
      padding: margenes(),
      duration: zona.animar && !reducirMovimiento() ? 2200 : 0,
      essential: true,
    });
  }, [zona, listo]);

  // Las capas se recalculan solo si cambia algo que las afecta (useMemo).
  const capas = useMemo(() => {
    if (!datos || !paleta) return [];
    const { radio, alturaMax } = tamano(zoom);
    const valor = (n) => serie(n, modo)?.[hora];
    const visibles = datos.nodos.filter((n) => (valor(n) ?? 0) > 0);
    const opciones = { modo, hora, sel, pMax: escala.pMax, paleta };
    const disparo = [hora, modo, sel, escala.pMax, paleta];
    const comunes = { data: visibles, pickable: true, getPosition: (n) => [n.lo, n.la] };
    const transicion = reducirMovimiento()
      ? {}
      : { getElevation: { duration: 450 }, getFillColor: { duration: 450 } };
    return [
      new ScatterplotLayer({
        ...comunes,
        id: 'bases',
        radiusUnits: 'pixels',
        getRadius: 3,
        stroked: false,
        getFillColor: (n) => colorNodo(n, opciones),
        updateTriggers: { getFillColor: disparo },
      }),
      new ColumnLayer({
        ...comunes,
        id: 'agujas',
        diskResolution: 8,
        radius: radio,
        extruded: true,
        elevationScale: alturaMax / escala.dMax,
        getElevation: (n) => Math.max(0, valor(n) ?? 0),
        getFillColor: (n) => colorNodo(n, opciones),
        material: { ambient: 0.85, diffuse: 0.35, shininess: 8, specularColor: [30, 30, 30] },
        updateTriggers: { getElevation: disparo, getFillColor: disparo },
        transitions: transicion,
      }),
    ];
  }, [datos, modo, hora, sel, escala, paleta, zoom]);

  const alHacerClic = ({ object }) => {
    onSeleccionar(object ? object.id : null);
    if (object && object.id !== sel) {
      mapa.current?.flyTo({
        center: [object.lo, object.la],
        zoom: Math.max(mapa.current.getZoom(), 9),
        ...CAMARA,
        duration: reducirMovimiento() ? 0 : 1800,
        essential: true,
      });
    }
  };

  return (
    <div id="mapa" role="application" aria-label="Mapa 3D de Chile con las subestaciones del SEN">
      <Map
        ref={mapa}
        initialViewState={VISTA_INICIAL}
        mapStyle={estilo}
        maxPitch={75}
        attributionControl={{ compact: true }}
        onLoad={() => setListo(true)}
        onZoom={(e) => setZoom(e.viewState.zoom)}
      >
        <NavigationControl position="bottom-right" visualizePitch />
        <CapaDeck layers={capas} onClick={alHacerClic} onHover={onHover} />
      </Map>
    </div>
  );
}
