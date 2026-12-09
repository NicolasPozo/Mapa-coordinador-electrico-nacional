import { fechaCorta, pct } from '../formato.js';

/** Con qué datos se proyectó el día y cuánto se equivocó el método a esa anticipación. */
export default function NotaProyeccion({ proyeccion: p }) {
  if (!p) return null;
  const e = p.error_backtest;
  return (
    <p className="nota">
      <b>
        Proyectada con demanda real hasta el {fechaCorta(p.datos_hasta)} ({p.horizonte_dias} días antes).
      </b>{' '}
      {e && (
        <span className="det">
          Error esperado (backtest a {e.horizonte} días): {pct(e.modelo ?? e.perfil)} · CEN ajustado: {pct(e.cen_ajustado)}
        </span>
      )}
    </p>
  );
}
