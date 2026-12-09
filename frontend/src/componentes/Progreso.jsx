// Barra de avance mientras el servidor actualiza (también al pedir «Más datos»):
// «Paso 4 de 7 · descargando demanda real» y «día 9 de 14 · 26 sep · página 12/41 · 23 min».

export function avanceGlobal(e) {
  const total = e.pasos_total || 1;
  const paso = e.paso_n || 1;
  // Pasos terminados más la fracción de días del paso actual.
  return Math.min(1, (paso - 1 + (e.avance_paso || 0)) / total);
}

export default function Progreso({ estado: e }) {
  if (!e?.en_curso) return null;
  const frac = avanceGlobal(e);
  const pedido = e.ventana?.['demanda-real'];
  const min = e.transcurrido_s != null ? Math.floor(e.transcurrido_s / 60) : null;
  const dias = e.dias_total > 1 && e.dia_n ? `día ${e.dia_n} de ${e.dias_total}` : null;
  return (
    <div className="progreso" role="status" aria-live="polite">
      <div className="t">
        <b>{pedido > 1 ? `Descargando ${pedido} días de historia` : 'Actualizando datos'}</b>
        <span>{Math.round(frac * 100)} %</span>
      </div>
      <div className="barra">
        <i style={{ width: `${Math.max(3, frac * 100).toFixed(1)}%` }} />
      </div>
      <div className="det">
        {`Paso ${e.paso_n || 1} de ${e.pasos_total || 1} · ${e.paso || 'empezando'}`}
        {'\n'}
        {[dias, e.detalle, min != null ? `${min} min` : null].filter(Boolean).join(' · ')}
      </div>
    </div>
  );
}
