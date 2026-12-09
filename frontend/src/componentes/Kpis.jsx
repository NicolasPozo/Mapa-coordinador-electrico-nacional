// Tres cifras de la hora elegida. En «Mi proyección» la segunda es lo que pronostica
// el CEN para la misma hora (para comparar); en demanda real, el costo marginal.
import { fmt } from '../formato.js';

export default function Kpis({ sistema, modo, hora, subestaciones }) {
  const s = sistema || {};
  const demanda = modo === 'demanda' ? s.d?.[hora] : s.f?.[hora];
  const segunda =
    modo === 'proy'
      ? { k: 'Pronóstico CEN', v: fmt(s.cen?.[hora]), u: 'MWh' }
      : { k: 'Costo marginal', v: modo === 'pron' ? '—' : fmt(s.p?.[hora], 1), u: 'USD/MWh' };
  return (
    <div className="kpis" aria-live="polite">
      <div className="kpi">
        <div className="k">Demanda del sistema</div>
        <div>
          <span className="v">{fmt(demanda)}</span>
          <span className="u">MWh</span>
        </div>
      </div>
      <div className="kpi">
        <div className="k">{segunda.k}</div>
        <div>
          <span className="v">{segunda.v}</span>
          <span className="u">{segunda.u}</span>
        </div>
      </div>
      <div className="kpi">
        <div className="k">Subestaciones</div>
        <div>
          <span className="v">{fmt(subestaciones)}</span>
        </div>
      </div>
    </div>
  );
}
