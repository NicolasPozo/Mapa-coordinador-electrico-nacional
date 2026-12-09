import { describe, expect, it } from 'vitest';
import { diaPreferido, diasDelModo, estadoInicial, reducer } from '../estado.js';
import { modoEfectivo } from '../App.jsx';

const DIAS = {
  demanda: [
    { dia: '2026-09-28', con_precio: true },
    { dia: '2026-09-29', con_precio: true },
    { dia: '2026-09-30', con_precio: false },
  ],
  pronostico: ['2026-12-08', '2026-12-09', '2026-12-10'],
  proyeccion: [],
};

describe('reducer', () => {
  it('cambiar de modo borra el día y la selección', () => {
    const e = { ...estadoInicial, dia: '2026-09-29', sel: 7 };
    expect(reducer(e, { tipo: 'modo', modo: 'pron' })).toMatchObject({ modo: 'pron', dia: null, sel: null });
  });

  it('la hora da la vuelta a las 24', () => {
    expect(reducer({ ...estadoInicial, hora: 23 }, { tipo: 'siguienteHora' }).hora).toBe(0);
    expect(reducer(estadoInicial, { tipo: 'hora', hora: -1 }).hora).toBe(23);
  });

  it('clic en la misma subestación la deselecciona', () => {
    const e = reducer(estadoInicial, { tipo: 'seleccionar', id: 5 });
    expect(e.sel).toBe(5);
    expect(reducer(e, { tipo: 'seleccionar', id: 5 }).sel).toBeNull();
  });

  it('rechaza acciones desconocidas', () => {
    expect(() => reducer(estadoInicial, { tipo: 'nada' })).toThrow();
  });
});

describe('días por modo', () => {
  it('lista del más reciente al más antiguo', () => {
    expect(diasDelModo(DIAS, 'demanda').map((d) => d.dia)).toEqual(['2026-09-30', '2026-09-29', '2026-09-28']);
  });

  it('demanda: el último día con precio; pronóstico: hoy si está', () => {
    expect(diaPreferido(DIAS, 'demanda')).toBe('2026-09-29');
    expect(diaPreferido(DIAS, 'pron', '2026-12-09')).toBe('2026-12-09');
    expect(diaPreferido(DIAS, 'pron', '2027-01-01')).toBe('2026-12-10');
  });
});

describe('modo efectivo', () => {
  it('sin demanda real (vista rápida) muestra el pronóstico', () => {
    expect(modoEfectivo('demanda', { ...DIAS, demanda: [] })).toBe('pron');
  });

  it('sin proyección, «Mi proyección» cae a demanda real', () => {
    expect(modoEfectivo('proy', DIAS)).toBe('demanda');
    expect(modoEfectivo('proy', { ...DIAS, proyeccion: ['2026-12-09'] })).toBe('proy');
  });
});
