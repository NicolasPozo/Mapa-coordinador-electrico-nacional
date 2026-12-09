// «Más datos»: por defecto el servidor carga una muestra pequeña; desde aquí se pide más
// historia (POST api/ampliar). El servidor la descarga en segundo plano y el mapa se
// actualiza solo cuando publica (lo detecta useEstadoServidor).

import { useState } from 'react';
import { pedirMasHistoria } from '../api.js';
import { aFecha } from '../formato.js';
import Dialogo from './Dialogo.jsx';

const NOMBRES = { 7: '1 semana', 14: '2 semanas', 30: '1 mes' };
const duracion = (min) =>
  min < 60 ? `~${min} min` : `~${(min / 60).toLocaleString('es-CL', { maximumFractionDigits: 1 })} h`;
const fecha = (d) => aFecha(d).toLocaleDateString('es-CL', { day: 'numeric', month: 'short', year: 'numeric' });

export default function MasDatos({ abierto, onCerrar, estado, diasDemanda, onPedido }) {
  const [mensaje, setMensaje] = useState('');
  const [enviando, setEnviando] = useState(false);
  const pedido = estado?.ventana?.['demanda-real'] || 0;
  const dem = diasDemanda || [];

  async function pedir(dias) {
    setEnviando(true);
    setMensaje('Pidiendo…');
    try {
      const r = await pedirMasHistoria(dias);
      setMensaje(
        r.en_curso
          ? 'Pedido. Empieza cuando termine la actualización en curso; el mapa se actualizará solo.'
          : 'Pedido. La descarga empezó; el mapa se actualizará solo cuando termine.',
      );
      onPedido?.();
    } catch (e) {
      setMensaje(`No se pudo: ${e.message}`);
    } finally {
      setEnviando(false);
    }
  }

  const cerrar = () => {
    setMensaje('');
    onCerrar();
  };

  return (
    <Dialogo abierto={abierto} onCerrar={cerrar} className="ampliar" etiqueta="ampliar-t">
      <h2 id="ampliar-t">Más historia</h2>
      <p className="txt">
        {dem.length ? (
          <>
            Ahora hay <b>{dem.length} {dem.length === 1 ? 'día' : 'días'}</b> de demanda real (
            {dem.length > 1 ? `${fecha(dem[0].dia)} – ` : ''}
            {fecha(dem.at(-1).dia)}). Para ver más, el servidor descarga días anteriores del Coordinador. El mapa sigue
            funcionando mientras tanto y se actualiza solo al terminar.
          </>
        ) : (
          'Todavía no hay demanda real cargada. Puedes pedir más historia y se descargará en la próxima actualización.'
        )}
      </p>
      <div className="opciones">
        {(estado?.ampliar?.opciones || []).map((o) => (
          <button key={o.dias} className="opcion" disabled={enviando || pedido >= o.dias} onClick={() => pedir(o.dias)}>
            <b>{NOMBRES[o.dias] || `${o.dias} días`}</b>
            <span>{pedido >= o.dias ? 'ya pedido' : duracion(o.minutos)}</span>
          </button>
        ))}
      </div>
      <div className="msg" role="status">
        {mensaje || (estado?.en_curso ? `Actualizando ahora${estado.paso ? `: ${estado.paso}` : ''}…` : '')}
      </div>
      <div className="pie">
        <button className="btn" onClick={cerrar}>
          Cerrar
        </button>
      </div>
    </Dialogo>
  );
}
