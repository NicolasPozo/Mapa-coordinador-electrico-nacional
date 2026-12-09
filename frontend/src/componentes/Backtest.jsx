// «¿Le ganamos al CEN?»: resultado del backtest de la proyección propia.
// Pide /api/backtest solo cuando se abre (url null mientras está cerrado).

import { useApi } from '../hooks/useApi.js';
import { fechaCorta, fmt, pct } from '../formato.js';
import Dialogo from './Dialogo.jsx';
import GraficoBacktest from './GraficoBacktest.jsx';

const FILAS = [
  ['modelo', 'Mi modelo', '--s-modelo'],
  ['perfil', 'Perfil de 4 semanas'],
  ['semana_anterior', 'Semana anterior'],
  ['cen_ajustado', 'CEN ajustado por alcance', '--s-cen'],
  ['cen', 'CEN (tal cual)'],
];

/** { horizonte: { metodo: fila } } y la lista de horizontes ordenada. */
export function agrupar(resumen) {
  const por = {};
  for (const r of resumen || []) (por[r.horizonte] ??= {})[r.metodo] = r;
  return { por, horizontes: Object.keys(por).map(Number).sort((a, b) => a - b) };
}

/** Frase principal: a 1 día, mi modelo contra el CEN ajustado (la comparación justa). */
export function veredicto(resumen, mensaje) {
  const { por, horizontes } = agrupar(resumen);
  const d1 = por[horizontes[0]] || {};
  const m = d1.modelo?.mape;
  const c = d1.cen_ajustado?.mape;
  const cr = d1.cen?.mape;
  if (m == null) return { texto: mensaje || 'Todavía no hay suficiente historia para entrenar el modelo.' };
  if (c == null) return { texto: `A ${horizontes[0]} día: mi modelo se equivoca en promedio ${pct(m)} por hora.` };
  const dif = m - c;
  const titulo =
    Math.abs(dif) < 0.1
      ? 'Empate técnico'
      : dif < 0
        ? `Sí, por ${fmt(-dif, 2)} puntos`
        : `No, el CEN gana por ${fmt(dif, 2)} puntos`;
  return {
    titulo,
    texto:
      `Proyectando con 1 día de anticipación, mi modelo se equivoca ${pct(m)} por hora; el CEN ajustado, ${pct(c)}` +
      (cr != null ? ` (y ${pct(cr)} sin ajustar).` : '.'),
  };
}

function Tabla({ resumen }) {
  const { por, horizontes } = agrupar(resumen);
  const mejor = Object.fromEntries(horizontes.map((h) => [h, Math.min(...Object.values(por[h]).map((r) => r.mape))]));
  return (
    <table className="tabla">
      <thead>
        <tr>
          <th scope="col">Método</th>
          {horizontes.map((h) => (
            <th scope="col" key={h}>
              a {h} día{h > 1 ? 's' : ''}
              <small>{Object.values(por[h])[0]?.dias ?? 0} días</small>
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {FILAS.map(([clave, nombre, color]) => (
          <tr key={clave}>
            <td>
              {color && <span className="muestra" style={{ borderColor: `var(${color})` }} />}
              {nombre}
            </td>
            {horizontes.map((h) => {
              const v = por[h][clave]?.mape;
              const esMejor = v != null && v === mejor[h];
              return (
                <td key={h} className={esMejor ? 'mejor' : ''} aria-label={esMejor ? `${pct(v)}, el mejor` : undefined}>
                  {pct(v)}
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default function Backtest({ abierto, onCerrar }) {
  const { datos, error, cargando } = useApi(abierto ? 'api/backtest' : null);
  const info = datos?.info || {};
  const v = datos ? veredicto(datos.resumen, info.mensaje) : null;
  return (
    <Dialogo abierto={abierto} onCerrar={onCerrar} className="dlg" etiqueta="bt-titulo">
      <div className="cuerpo">
        <header>
          <div>
            <h2 id="bt-titulo">¿Le ganamos al CEN?</h2>
            <p className="etq">
              {info.datos_hasta
                ? `${info.dias_historia} días de demanda real, hasta el ${fechaCorta(info.datos_hasta)}`
                : info.mensaje || ''}
            </p>
          </div>
          <button className="btn" aria-label="Cerrar" onClick={onCerrar}>
            ✕
          </button>
        </header>
        {cargando && <p className="etq">Cargando…</p>}
        {error && <p className="titular">Todavía no hay backtest: hace falta más historia de demanda real.</p>}
        {v && (
          <>
            <p className="titular">
              {v.titulo && <b>{v.titulo}. </b>}
              {v.texto}
            </p>
            <div>
              <p className="etq" style={{ marginBottom: 6 }}>
                Error medio por hora (MAPE) según cuántos días antes se proyecta. Menor es mejor; ◆ = el mejor de cada
                columna.
              </p>
              <div className="envoltura-tabla">
                <Tabla resumen={datos.resumen} />
              </div>
            </div>
            <div>
              <p className="etq" style={{ marginBottom: 6 }}>
                Demanda del sistema hora a hora, proyectada el día anterior (últimos 14 días del backtest)
              </p>
              <GraficoBacktest serie={datos.serie} />
            </div>
          </>
        )}
        <div className="pie">
          <p>
            <b>Cómo se mide:</b> backtest «walk-forward». Para cada día se proyecta usando solo lo que se sabía antes (el
            modelo se reentrena cada 7 días), y se compara con la demanda real que el CEN publicó después.
          </p>
          <p>
            <b>CEN ajustado:</b> el pronóstico del CEN suma ~5 % más energía que la demanda real publicada, porque cubre
            otras barras. Para comparar justo, se escala por la razón real/CEN de los 28 días anteriores. El CEN siempre
            pronostica con 1 día de anticipación; en las otras columnas solo cambia ese ajuste.
          </p>
          <p>
            <b>Por qué importa la anticipación:</b> la demanda real llega con 1–2 meses de atraso, así que la proyección
            de hoy se hace con datos de hace semanas.
          </p>
        </div>
      </div>
    </Dialogo>
  );
}
