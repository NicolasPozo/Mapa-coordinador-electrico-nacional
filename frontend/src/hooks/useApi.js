// Hook para pedir JSON a la API con estados de carga y error.
//   const { datos, error, cargando } = useApi(url, version)
// - url null = no pedir nada (p. ej. todavía no hay día elegido).
// - version: cambia cuando el servidor publica datos nuevos, para volver a pedirlos.
// - Si la url cambia antes de que llegue la respuesta, el pedido anterior se cancela
//   (AbortController): así una respuesta vieja nunca pisa a una nueva.

import { useEffect, useState } from 'react';
import { pedirJson } from '../api.js';

export function useApi(url, version) {
  const [res, setRes] = useState({ datos: null, error: null, cargando: Boolean(url), url: null });

  useEffect(() => {
    if (!url) {
      setRes({ datos: null, error: null, cargando: false, url: null });
      return undefined;
    }
    const control = new AbortController();
    setRes((r) => ({ ...r, cargando: true, error: null }));
    pedirJson(url, { signal: control.signal })
      .then((datos) => setRes({ datos, error: null, cargando: false, url }))
      .catch((error) => {
        if (error.name === 'AbortError') return;
        setRes({ datos: null, error, cargando: false, url });
      });
    return () => control.abort();
  }, [url, version]);

  return res;
}
