import { describe, expect, it } from 'vitest';
import { atraso, fmt, horaTexto, pct } from '../formato.js';

describe('formato', () => {
  it('usa punto de miles y coma decimal (es-CL)', () => {
    expect(fmt(9456.3)).toBe('9.456');
    expect(fmt(3.14159, 1)).toBe('3,1');
    expect(fmt(null)).toBe('—');
    expect(pct(3.304)).toBe('3,30 %');
  });

  it('dice el atraso de un día en palabras', () => {
    const ahora = new Date('2026-12-09T15:00');
    expect(atraso('2026-12-09', ahora)).toBe('hoy');
    expect(atraso('2026-12-08', ahora)).toBe('ayer');
    expect(atraso('2026-12-10', ahora)).toBe('mañana');
    expect(atraso('2026-09-30', ahora)).toBe('hace 70 días');
  });

  it('formatea la hora con dos dígitos', () => {
    expect(horaTexto(7)).toBe('07:00');
  });
});
