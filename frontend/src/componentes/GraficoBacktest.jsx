// Línea temporal en SVG: demanda real (tinta), mi modelo y CEN ajustado (punteada), una sola
// escala. Al pasar el puntero: cruz vertical y ficha con los tres valores de esa hora.
// El ancho se mide del contenedor (ResizeObserver) para que los textos no se encojan en el celular.

import { useEffect, useMemo, useRef, useState } from 'react';
import { css } from '../hooks/useTema.js';
import { fechaCorta, fmt } from '../formato.js';

const SERIES = [
  { k: 'real', n: 'Real', color: '--ink' },
  { k: 'modelo', n: 'Mi modelo', color: '--s-modelo' },
  { k: 'cen_ajustado', n: 'CEN ajustado', color: '--s-cen', guiones: '5 3' },
];

/** Escala "redonda" con ~4 marcas entre el mínimo y el máximo. */
export function marcas(min, max) {
  const bruto = (max - min) / 4 || 1;
  const p10 = Math.pow(10, Math.floor(Math.log10(bruto)));
  const paso = [1, 2, 2.5, 5, 10].map((k) => k * p10).find((v) => v >= bruto);
  const lo = Math.floor(min / paso) * paso;
  const hi = Math.ceil(max / paso) * paso;
  const lista = [];
  for (let v = lo; v <= hi + paso / 2; v += paso) lista.push(v);
  return { lo, hi, lista };
}

function useAncho(ref) {
  const [ancho, setAncho] = useState(700);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(([e]) => setAncho(Math.max(300, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return ancho;
}

export default function GraficoBacktest({ serie: s }) {
  const caja = useRef(null);
  const W = useAncho(caja);
  const H = W < 500 ? 200 : 220;
  const M = { l: 46, r: 8, t: 8, b: 22 };
  const [i, setI] = useState(null);
  const colores = useMemo(() => Object.fromEntries(SERIES.map((x) => [x.k, css(x.color) || 'currentColor'])), []);

  const geo = useMemo(() => {
    const n = s?.t?.length || 0;
    if (!n) return null;
    const vals = SERIES.flatMap((x) => s[x.k] || []).filter((v) => v != null);
    const { lo, hi, lista } = marcas(Math.min(...vals), Math.max(...vals));
    const x = (j) => M.l + (j / Math.max(1, n - 1)) * (W - M.l - M.r);
    const y = (v) => M.t + (1 - (v - lo) / (hi - lo || 1)) * (H - M.t - M.b);
    const ruta = (arr) =>
      arr.reduce((acc, v, j) => {
        if (v == null) return acc;
        const sigue = j > 0 && arr[j - 1] != null;
        return `${acc}${sigue ? 'L' : 'M'}${x(j).toFixed(1)},${y(v).toFixed(1)}`;
      }, '');
    const dias = s.t.map((t, j) => [t, j]).filter(([t]) => t.endsWith('T00:00'));
    const cada = Math.ceil(dias.length / Math.max(2, Math.floor((W - M.l) / 64))); // ~64 px por etiqueta
    return { n, x, y, ruta, lista, dias: dias.filter((_, k) => k % cada === 0) };
  }, [s, W, H]); // eslint-disable-line react-hooks/exhaustive-deps

  const leyenda = (
    <div className="leyenda-graf">
      {SERIES.map((x) => (
        <span key={x.k}>
          <i style={{ borderColor: colores[x.k], borderTopStyle: x.guiones ? 'dashed' : 'solid' }} />
          {x.n}
        </span>
      ))}
    </div>
  );

  if (!geo) {
    return (
      <>
        {leyenda}
        <p className="etq">Sin datos para graficar.</p>
      </>
    );
  }

  const mover = (ev) => {
    const r = ev.currentTarget.getBoundingClientRect();
    const px = (ev.clientX - r.left) * (W / r.width);
    setI(Math.max(0, Math.min(geo.n - 1, Math.round(((px - M.l) / (W - M.l - M.r)) * (geo.n - 1)))));
  };

  return (
    <>
      {leyenda}
      <div className="grafico" ref={caja}>
        <svg
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-label="Demanda real, mi modelo y CEN ajustado, hora a hora"
          onPointerMove={mover}
          onPointerLeave={() => setI(null)}
        >
          <g className="rejilla">
            {geo.lista.map((v) => (
              <line key={v} x1={M.l} x2={W - M.r} y1={geo.y(v)} y2={geo.y(v)} />
            ))}
          </g>
          <g className="eje">
            {geo.lista.map((v) => (
              <text key={v} x={M.l - 6} y={geo.y(v) + 3} textAnchor="end">
                {fmt(v)}
              </text>
            ))}
            {geo.dias.map(([t, j]) => (
              <text key={t} x={geo.x(j)} y={H - 6} textAnchor="start">
                {fechaCorta(t.slice(0, 10))}
              </text>
            ))}
          </g>
          {SERIES.map((x) => (
            <path
              key={x.k}
              className="linea"
              d={geo.ruta(s[x.k] || [])}
              stroke={colores[x.k]}
              strokeDasharray={x.guiones}
            />
          ))}
          {i != null && <line className="cruz" x1={geo.x(i)} x2={geo.x(i)} y1={M.t} y2={H - M.b} />}
          <rect x={M.l} y="0" width={W - M.l - M.r} height={H} fill="transparent" />
        </svg>
        {i != null && (
          <div
            className="tip-graf caja"
            style={{ left: Math.min(W - 170, Math.max(0, geo.x(i) + 12)), top: 0 }}
          >
            <span className="k">
              {new Date(s.t[i]).toLocaleDateString('es-CL', { weekday: 'short', day: 'numeric', month: 'short' })} ·{' '}
              {s.t[i].slice(11, 16)}
            </span>
            {SERIES.map((x) => (
              <div key={x.k}>
                <span>{x.n}</span>
                <b>{fmt(s[x.k]?.[i])}</b>
              </div>
            ))}
          </div>
        )}
      </div>
    </>
  );
}
