// Ficha de la subestación bajo el cursor. Se mide después de dibujarse (useLayoutEffect)
// para que no se salga de la pantalla.

import { useLayoutEffect, useRef, useState } from 'react';
import { fmt, horaTexto } from '../formato.js';

export default function Tooltip({ objeto, x, y, modo, hora }) {
  const ref = useRef(null);
  const [pos, setPos] = useState({ left: x + 14, top: y + 14 });

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setPos({
      left: Math.min(innerWidth - el.offsetWidth - 8, x + 14),
      top: Math.max(8, Math.min(innerHeight - el.offsetHeight - 8, y + 14)),
    });
  }, [x, y, objeto]);

  if (!objeto) return null;
  const n = objeto;
  const h = horaTexto(hora);
  return (
    <div ref={ref} className="tip caja" style={pos}>
      <strong>{n.n}</strong>
      <div className="k">{[n.c, n.r].filter(Boolean).join(' · ')}</div>
      {modo === 'pron' && (
        <div>
          Pronóstico {h}: <b>{fmt(n.f?.[hora], 1)}</b> MWh
        </div>
      )}
      {modo === 'proy' && (
        <div>
          Mi proyección {h}: <b>{fmt(n.f?.[hora], 1)}</b> MWh
        </div>
      )}
      {modo === 'demanda' && (
        <>
          <div>
            Demanda {h}: <b>{fmt(n.d?.[hora], 1)}</b> MWh
          </div>
          <div>
            Costo marginal: <b>{fmt(n.p?.[hora], 1)}</b> USD/MWh
          </div>
        </>
      )}
    </div>
  );
}
