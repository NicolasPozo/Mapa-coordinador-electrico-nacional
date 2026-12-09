// Tema claro/oscuro del sistema operativo y colores del mapa leídos de las variables CSS.
// Los colores viven en estilos.css (una sola fuente de verdad); deck.gl los necesita como
// [r, g, b], así que se leen y convierten cada vez que cambia el tema.

import { useEffect, useMemo, useState } from 'react';

const consulta = '(prefers-color-scheme: dark)';

export function useOscuro() {
  const [oscuro, setOscuro] = useState(() => matchMedia(consulta).matches);
  useEffect(() => {
    const m = matchMedia(consulta);
    const cambio = () => setOscuro(m.matches);
    m.addEventListener('change', cambio);
    return () => m.removeEventListener('change', cambio);
  }, []);
  return oscuro;
}

export const css = (variable) => getComputedStyle(document.documentElement).getPropertyValue(variable).trim();

export const hexARgb = (h) => {
  const s = h.replace('#', '');
  return [0, 2, 4].map((i) => parseInt(s.slice(i, i + 2), 16));
};

export function usePaleta(oscuro) {
  return useMemo(
    () => ({
      rampa: ['--p0', '--p1', '--p2'].map((v) => hexARgb(css(v))),
      sinPrecio: hexARgb(css('--sinprecio')),
      acento: hexARgb(css('--accent')),
      modelo: hexARgb(css('--s-modelo')),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [oscuro],
  );
}
