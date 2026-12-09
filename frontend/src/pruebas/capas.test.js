import { describe, expect, it } from 'vitest';
import { colorNodo, colorPrecio, escalas } from '../mapa/capas.js';

const PALETA = { rampa: [[0, 0, 255], [255, 255, 0], [255, 0, 0]], sinPrecio: [128, 128, 128], acento: [1, 2, 3], modelo: [4, 5, 6] };

describe('colores de las agujas', () => {
  it('precio bajo, medio y alto siguen la rampa; sin precio es gris', () => {
    expect(colorPrecio(0, 100, PALETA)).toEqual([0, 0, 255]);
    expect(colorPrecio(45, 100, PALETA)).toEqual([255, 255, 0]);
    expect(colorPrecio(500, 100, PALETA)).toEqual([255, 0, 0]);
    expect(colorPrecio(null, 100, PALETA)).toEqual([128, 128, 128]);
  });

  it('con una subestación seleccionada, las demás quedan tenues', () => {
    const n = { id: 1, p: [10] };
    expect(colorNodo(n, { modo: 'proy', hora: 0, sel: 2, pMax: 100, paleta: PALETA })).toEqual([4, 5, 6, 90]);
    expect(colorNodo(n, { modo: 'proy', hora: 0, sel: 1, pMax: 100, paleta: PALETA })[3]).toBe(255);
  });
});

describe('escalas', () => {
  it('el precio máximo es el percentil 97 (un pico no aplana el resto), mínimo 60', () => {
    const nodos = Array.from({ length: 100 }, (_, i) => ({ d: [i], p: [i === 99 ? 9999 : 100] }));
    const { pMax, dMax } = escalas({ nodos }, 'demanda');
    expect(pMax).toBe(100);
    expect(dMax).toBe(99);
    expect(escalas({ nodos: [] }, 'demanda').pMax).toBe(120);
  });
});
