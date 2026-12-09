// Acceso a la API de FastAPI. Rutas relativas ('api/...') para que la app funcione
// también publicada bajo un subdirectorio.

export class ErrorApi extends Error {
  constructor(mensaje, status) {
    super(mensaje);
    this.status = status;
  }
}

export async function pedirJson(url, opciones = {}) {
  const r = await fetch(url, { cache: 'no-cache', ...opciones });
  const datos = await r.json().catch(() => ({}));
  if (!r.ok) throw new ErrorApi(datos.detail || `HTTP ${r.status}`, r.status);
  return datos;
}

/** Qué endpoint dibuja cada modo del mapa. */
export const RUTA_MODO = { demanda: 'api/mapa', pron: 'api/pronostico', proy: 'api/proyeccion' };

export const urlDatos = (modo, dia) => (dia ? `${RUTA_MODO[modo]}?dia=${dia}` : null);

export const pedirMasHistoria = (dias) =>
  pedirJson('api/ampliar', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ dias }),
  });
