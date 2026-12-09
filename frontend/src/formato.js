// Formato de números y fechas en español de Chile. Funciones puras: fáciles de testear.

const formateadores = {};
const nf = (dec) =>
  (formateadores[dec] ??= new Intl.NumberFormat('es-CL', { maximumFractionDigits: dec, minimumFractionDigits: dec }));

/** 9456.3 -> "9.456"; null -> "—" */
export const fmt = (v, dec = 0) => (v == null || Number.isNaN(v) ? '—' : nf(dec).format(v));

/** 3.304 -> "3,30 %" */
export const pct = (v) => (v == null ? '—' : `${nf(2).format(v)} %`);

/** Mediodía local, para que el cambio de hora no mueva el día. */
export const aFecha = (dia) => new Date(`${dia}T12:00`);

export const fechaCorta = (dia) => aFecha(dia).toLocaleDateString('es-CL', { day: 'numeric', month: 'short' });
export const fechaLarga = (dia) =>
  aFecha(dia).toLocaleDateString('es-CL', { day: 'numeric', month: 'long', year: 'numeric' });
export const fechaOpcion = (dia) =>
  aFecha(dia).toLocaleDateString('es-CL', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

/** AAAA-MM-DD de hoy en la zona horaria del navegador. */
export const hoyISO = (ahora = new Date()) => ahora.toLocaleDateString('sv-SE');

/** «hace 55 días», «hoy», «mañana»: la demanda real llega con ~2 meses de atraso y conviene decirlo. */
export function atraso(dia, ahora = new Date()) {
  const hoy = new Date(ahora);
  hoy.setHours(12, 0, 0, 0);
  const d = Math.round((hoy - aFecha(dia)) / 864e5);
  if (d === 0) return 'hoy';
  if (d === 1) return 'ayer';
  if (d === -1) return 'mañana';
  return d > 0 ? `hace ${d} días` : `en ${-d} días`;
}

export const horaTexto = (h) => `${String(h).padStart(2, '0')}:00`;
