// Estado de la vista que comparten varios componentes: qué se muestra (modo), qué día,
// qué hora y qué subestación está seleccionada. Un reducer lo concentra en un solo lugar:
// cada cambio es una "acción" con nombre, fácil de seguir y de testear.

import { hoyISO } from './formato.js';

export const MODOS = {
  demanda: 'Demanda real',
  pron: 'Pronóstico',
  proy: 'Mi proyección',
};

export const estadoInicial = { modo: 'demanda', dia: null, hora: 12, sel: null };

export function reducer(estado, accion) {
  switch (accion.tipo) {
    case 'modo':
      // Al cambiar de modo el día anterior puede no existir en la nueva lista: se elige de nuevo.
      return accion.modo === estado.modo ? estado : { ...estado, modo: accion.modo, dia: null, sel: null };
    case 'dia':
      return { ...estado, dia: accion.dia, sel: null };
    case 'hora':
      return { ...estado, hora: ((accion.hora % 24) + 24) % 24 };
    case 'siguienteHora':
      return { ...estado, hora: (estado.hora + 1) % 24 };
    case 'seleccionar':
      // Clic en la misma aguja la deselecciona.
      return { ...estado, sel: accion.id === estado.sel ? null : accion.id };
    default:
      throw new Error(`Acción desconocida: ${accion.tipo}`);
  }
}

/** Días que ofrece el selector para un modo, del más reciente al más antiguo. */
export function diasDelModo(dias, modo) {
  if (!dias) return [];
  const lista =
    modo === 'pron'
      ? dias.pronostico.map((dia) => ({ dia }))
      : modo === 'proy'
        ? (dias.proyeccion || []).map((dia) => ({ dia }))
        : dias.demanda;
  return lista.slice().reverse();
}

/** Día por defecto: pronóstico y proyección, hoy si está; demanda, el último con precio. */
export function diaPreferido(dias, modo, hoy = hoyISO()) {
  const lista = diasDelModo(dias, modo);
  if (!lista.length) return null;
  if (modo === 'demanda') return (lista.find((d) => d.con_precio) || lista[0]).dia;
  return lista.some((d) => d.dia === hoy) ? hoy : lista[0].dia;
}
