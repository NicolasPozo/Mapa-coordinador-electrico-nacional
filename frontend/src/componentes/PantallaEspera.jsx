// Capa sobre el mapa mientras carga un día o mientras el servidor prepara la primera base.
// En ese caso muestra el avance y por qué tarda (límites de la API del CEN).

const LIMITES = [
  <>La API pública del Coordinador entrega como máximo <b>10.000 filas por consulta</b> y tarda unos <b>4–5 s</b> en responder cada una.</>,
  <>Un día de demanda real son <b>~400.000 registros</b> (≈41 consultas) y uno de costo marginal ~160.000 (un precio cada 15 min en ~1.650 barras).</>,
  <>Para no saturar la API se esperan 2 s entre consultas; si responde 429 o 502 se reintenta con pausas.</>,
  <>La demanda real se publica <b>por mes completo, con 1–2 meses de desfase</b>, y el costo marginal con ~1 semana: por eso los días del mapa no son de hoy.</>,
  <>Por eso se parte con una <b>muestra de 1 día</b>. Cuando aparezca el mapa, «Más datos» descarga más historia.</>,
];

function Espera({ estado: e = {} }) {
  const min = e.transcurrido_s != null ? Math.floor(e.transcurrido_s / 60) : null;
  const avance = e.pasos_total ? Math.max(0.03, (e.paso_n - 1) / e.pasos_total) : 0.03;
  return (
    <div className="espera">
      {e.en_curso && (
        <>
          <div className="barra" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow={Math.round(avance * 100)}>
            <i style={{ width: `${(avance * 100).toFixed(0)}%` }} />
          </div>
          <div className="paso">
            {(e.pasos_total ? `Paso ${e.paso_n} de ${e.pasos_total} · ` : '') + (e.paso || 'empezando')}
          </div>
          <div className="det">{[e.detalle, min != null ? `${min} min` : null].filter(Boolean).join(' · ')}</div>
        </>
      )}
      {!e.en_curso && e.error && (
        <div className="paso error">La actualización falló y se reintentará: {String(e.error).split(/\r?\n/)[0]}</div>
      )}
      <details open>
        <summary>¿Por qué tarda?</summary>
        <ul>
          {LIMITES.map((texto, i) => (
            <li key={i}>{texto}</li>
          ))}
        </ul>
      </details>
    </div>
  );
}

export default function PantallaEspera({ titulo, texto, estado, conDetalle }) {
  if (!titulo) return null;
  return (
    <div className="aviso">
      <div className="caja">
        <strong>{titulo}</strong>
        {texto && <p>{texto}</p>}
        {conDetalle && <Espera estado={estado || {}} />}
      </div>
    </div>
  );
}
