// Consulta /api/estado cada cierto tiempo: avance de la descarga, si se puede pedir más
// historia y cuándo se publicó la última base. `version` cambia cada vez que el servidor
// publica datos nuevos; los componentes la usan para volver a pedir lo suyo.
//
// Frecuencia: cada 5 s si todavía no hay datos, cada 15 s mientras actualiza y cada 2 min
// en reposo. `refrescar()` fuerza una consulta inmediata (p. ej. tras pedir más datos).

import { useCallback, useEffect, useRef, useState } from 'react';
import { pedirJson } from '../api.js';

export function intervaloEstado(estado) {
  if (!estado?.hay_datos) return 5000;
  return estado.en_curso ? 15000 : 120000;
}

export function useEstadoServidor() {
  const [estado, setEstado] = useState(null);
  const reloj = useRef(null);
  const vivo = useRef(true);

  const consultar = useCallback(async () => {
    clearTimeout(reloj.current);
    let nuevo = null;
    try {
      nuevo = await pedirJson('api/estado');
      if (vivo.current) setEstado(nuevo);
    } catch {
      // Sin servidor (p. ej. archivo abierto sin backend): se reintenta igual.
    }
    if (vivo.current) reloj.current = setTimeout(consultar, intervaloEstado(nuevo));
  }, []);

  useEffect(() => {
    vivo.current = true;
    consultar();
    return () => {
      vivo.current = false;
      clearTimeout(reloj.current);
    };
  }, [consultar]);

  return { estado, version: estado?.ultima_actualizacion ?? null, refrescar: consultar };
}
