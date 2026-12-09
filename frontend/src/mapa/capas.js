// Lógica pura de las agujas (sin React ni WebGL): qué serie se dibuja, colores y escalas.
// Agujas: una columna fina por subestación; altura = energía de la hora, color = costo
// marginal (demanda real), color fijo en pronóstico y en mi proyección.

/** Demanda real: n.d (+ precio n.p); pronóstico del CEN y mi proyección: n.f */
export const serie = (n, modo) => (modo === 'demanda' ? n.d : n.f);

const mezcla = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));

/** Rampa de 3 colores: bajo (0) -> medio (45 %) -> alto (pMax o más). Gris si no hay precio. */
export function colorPrecio(p, pMax, paleta) {
  if (p == null) return paleta.sinPrecio;
  const t = Math.max(0, Math.min(1, p / pMax));
  const [r0, r1, r2] = paleta.rampa;
  return t < 0.45 ? mezcla(r0, r1, t / 0.45) : mezcla(r1, r2, (t - 0.45) / 0.55);
}

export function colorNodo(n, { modo, hora, sel, pMax, paleta }) {
  const c = modo === 'pron' ? paleta.acento : modo === 'proy' ? paleta.modelo : colorPrecio(n.p?.[hora], pMax, paleta);
  return [...c, sel && sel !== n.id ? 90 : 255];
}

/** Escalas del día: precio en el percentil 97 (un pico no aplana el resto) y demanda máxima. */
export function escalas(datos, modo) {
  const nodos = datos?.nodos || [];
  const precios = nodos.flatMap((n) => n.p || []).filter((v) => v != null).sort((a, b) => a - b);
  const pMax = Math.max(60, precios[Math.floor(precios.length * 0.97)] || 120);
  const valores = nodos.flatMap((n) => serie(n, modo) || []).filter((v) => v != null);
  const dMax = Math.max(1, ...valores);
  return { pMax, dMax };
}

/** Grosor y altura según el zoom: a escala país las agujas deben verse; en Santiago, no taparse. */
export function tamano(zoom) {
  return {
    radio: Math.max(250, Math.min(9000, 2200 * Math.pow(2, 7 - zoom) ** 0.85)) * 0.3,
    alturaMax: Math.max(4000, 380000 * Math.pow(2, 4.6 - zoom) ** 0.8) * 1.7,
  };
}
