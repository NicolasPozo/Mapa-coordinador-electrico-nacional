// Componente raíz: junta el estado compartido (reducer), los datos de la API (hooks) y
// arma la pantalla. Lo que se puede calcular a partir de otros datos (modo efectivo, día
// por defecto, escalas) se deriva en cada render en vez de guardarse: menos estados que
// sincronizar y menos errores.

import { useCallback, useMemo, useReducer, useState } from 'react';
import { urlDatos } from './api.js';
import { MODOS, diaPreferido, diasDelModo, estadoInicial, reducer } from './estado.js';
import { atraso, fechaLarga } from './formato.js';
import { useApi } from './hooks/useApi.js';
import { useEstadoServidor } from './hooks/useEstadoServidor.js';
import { useOscuro, usePaleta } from './hooks/useTema.js';
import { FONDOS, ZONAS, estiloFondo } from './mapa/config.js';
import { escalas, serie } from './mapa/capas.js';
import Backtest from './componentes/Backtest.jsx';
import ControlHora from './componentes/ControlHora.jsx';
import Kpis from './componentes/Kpis.jsx';
import Leyenda from './componentes/Leyenda.jsx';
import Mapa from './componentes/Mapa.jsx';
import MasDatos from './componentes/MasDatos.jsx';
import NotaProyeccion from './componentes/NotaProyeccion.jsx';
import PantallaEspera from './componentes/PantallaEspera.jsx';
import Pestanas from './componentes/Pestanas.jsx';
import Progreso from './componentes/Progreso.jsx';
import SelectorDia from './componentes/SelectorDia.jsx';
import Tooltip from './componentes/Tooltip.jsx';

const TITULO_MODO = { demanda: 'Demanda real CEN', pron: 'Pronóstico CEN', proy: 'Mi proyección' };

function leerFondo() {
  try {
    const f = localStorage.getItem('nodos3d.fondo');
    return f in FONDOS ? f : null;
  } catch {
    return null;
  }
}

/**
 * Modo que de verdad se muestra. En el primer arranque el servidor publica primero solo el
 * pronóstico («vista rápida»): sin demanda real se muestra el pronóstico, y al llegar la
 * demanda se vuelve sola. Sin proyección, «Mi proyección» cae a demanda real.
 */
export function modoEfectivo(modo, dias) {
  if (!dias) return modo;
  if (modo === 'demanda' && !dias.demanda.length) return 'pron';
  if (modo === 'proy' && !dias.proyeccion?.length) return dias.demanda.length ? 'demanda' : 'pron';
  return modo;
}

export default function App() {
  const [vista, despachar] = useReducer(reducer, estadoInicial);
  const { estado, version, refrescar } = useEstadoServidor();
  const dias = useApi('api/dias', version);

  const sinDemanda = Boolean(dias.datos) && !dias.datos.demanda.length;
  const hayProyeccion = Boolean(dias.datos?.proyeccion?.length);
  const modo = modoEfectivo(vista.modo, dias.datos);
  const opcionesDia = diasDelModo(dias.datos, modo);
  const dia = opcionesDia.some((d) => d.dia === vista.dia) ? vista.dia : diaPreferido(dias.datos, modo);

  const datosRes = useApi(urlDatos(modo, dia), version);
  const datos = datosRes.datos;

  const oscuro = useOscuro();
  const paleta = usePaleta(oscuro);
  const escala = useMemo(() => escalas(datos, modo), [datos, modo]);
  const visibles = useMemo(
    () => (datos?.nodos || []).filter((n) => (serie(n, modo)?.[vista.hora] ?? 0) > 0).length,
    [datos, modo, vista.hora],
  );

  const [fondo, setFondo] = useState(leerFondo);
  const fondoActual = fondo || (oscuro ? 'oscuro' : 'claro'); // sin elección: sigue el tema
  const estilo = useMemo(() => estiloFondo(fondoActual), [fondoActual, oscuro]); // eslint-disable-line react-hooks/exhaustive-deps
  const elegirFondo = (f) => {
    setFondo(f);
    try {
      localStorage.setItem('nodos3d.fondo', f);
    } catch {
      /* modo privado: no se recuerda */
    }
  };

  const [zona, setZona] = useState({ clave: 'todo', animar: false });
  const [tip, setTip] = useState(null);
  const [dialogo, setDialogo] = useState(null); // 'mas' | 'backtest' | null

  const siguienteHora = useCallback(() => despachar({ tipo: 'siguienteHora' }), []);
  const seleccionar = useCallback((id) => despachar({ tipo: 'seleccionar', id }), []);
  const alPasar = useCallback(({ object, x, y }) => setTip(object ? { objeto: object, x, y } : null), []);

  // Capa de aviso sobre el mapa: sin datos todavía, error o cargando un día.
  let aviso = null;
  if (dias.error?.status === 503) {
    aviso = {
      titulo: 'Preparando datos',
      texto:
        'Primera carga: se descarga una muestra del Coordinador Eléctrico Nacional (unos 10 minutos). La página se actualiza sola.',
      conDetalle: true,
    };
  } else if (dias.error) aviso = { titulo: 'No pude cargar los datos', texto: dias.error.message };
  else if (datosRes.error) aviso = { titulo: 'No pude cargar ese día', texto: datosRes.error.message };
  else if (datosRes.cargando && !datos) aviso = { titulo: 'Cargando', texto: dia };

  const modos = Object.entries(MODOS).map(([clave, texto]) => ({
    clave,
    texto,
    deshabilitado: (clave === 'demanda' && sinDemanda) || (clave === 'proy' && !hayProyeccion),
    titulo:
      clave === 'demanda' && sinDemanda
        ? 'La demanda real todavía se está descargando'
        : clave === 'proy' && !hayProyeccion
          ? 'Hace falta al menos 2 semanas de demanda real: pídelas con «Más datos»'
          : '',
  }));

  return (
    <>
      <Mapa
        datos={datos}
        modo={modo}
        hora={vista.hora}
        sel={vista.sel}
        escala={escala}
        paleta={paleta}
        estilo={estilo}
        zona={zona}
        onSeleccionar={seleccionar}
        onHover={alPasar}
      />

      <section className="panel caja" aria-label="Controles">
        <div>
          <h1>Nodos del SEN</h1>
          <p className="sub">
            {dia ? (
              <span>
                {TITULO_MODO[modo]} · {fechaLarga(dia)} <span className="atraso">· {atraso(dia)}</span>
              </span>
            ) : (
              <span>Cargando…</span>
            )}
          </p>
        </div>
        {sinDemanda && (
          <p className="nota">
            <b>Vista rápida:</b> pronóstico del CEN para hoy y mañana. La demanda real y los precios se están descargando y
            el mapa cambiará solo al terminar.
            {!estado?.en_curso && estado?.error && (
              <span className="det">La descarga falló; se reintentará en la próxima actualización.</span>
            )}
          </p>
        )}
        <Progreso estado={estado} />
        <div className="fila">
          <SelectorDia dias={opcionesDia} valor={dia} onCambio={(d) => despachar({ tipo: 'dia', dia: d })} />
          <Pestanas etiqueta="Qué mostrar" opciones={modos} valor={modo} onCambio={(m) => despachar({ tipo: 'modo', modo: m })} />
          {estado?.ampliar?.permitido && (
            <button className="btn" onClick={() => setDialogo('mas')}>
              Más datos
            </button>
          )}
        </div>
        {modo === 'proy' && <NotaProyeccion proyeccion={datos?.proyeccion} />}
        {hayProyeccion && (
          <div className="fila">
            <button className="btn" onClick={() => setDialogo('backtest')}>
              ¿Le ganamos al CEN?
            </button>
          </div>
        )}
        <div className="fila desliza">
          <span className="etq">Mapa</span>
          <Pestanas
            etiqueta="Mapa base"
            opciones={Object.entries(FONDOS).map(([clave, texto]) => ({ clave, texto }))}
            valor={fondoActual}
            onCambio={elegirFondo}
          />
        </div>
        <div className="fila desliza" role="group" aria-label="Volar a una zona">
          {Object.entries(ZONAS).map(([clave, z]) => (
            <button
              key={clave}
              className={`btn ${zona.clave === clave ? 'on' : ''}`}
              onClick={() => setZona({ clave, animar: true, t: Date.now() })}
            >
              {z.nombre}
            </button>
          ))}
        </div>
        <Kpis sistema={datos?.sistema} modo={modo} hora={vista.hora} subestaciones={datos ? visibles : null} />
      </section>

      <Leyenda modo={modo} pMax={escala.pMax} />
      <ControlHora
        hora={vista.hora}
        onCambio={(h) => despachar({ tipo: 'hora', hora: h })}
        onSiguiente={siguienteHora}
      />
      {tip && <Tooltip {...tip} modo={modo} hora={vista.hora} />}
      <PantallaEspera {...(aviso || {})} estado={estado} />

      <MasDatos
        abierto={dialogo === 'mas'}
        onCerrar={() => setDialogo(null)}
        estado={estado}
        diasDemanda={dias.datos?.demanda}
        onPedido={refrescar}
      />
      <Backtest abierto={dialogo === 'backtest'} onCerrar={() => setDialogo(null)} />
    </>
  );
}
