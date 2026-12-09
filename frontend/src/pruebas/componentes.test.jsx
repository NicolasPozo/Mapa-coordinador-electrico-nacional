import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import Backtest, { veredicto } from '../componentes/Backtest.jsx';
import Kpis from '../componentes/Kpis.jsx';
import MasDatos from '../componentes/MasDatos.jsx';
import Pestanas from '../componentes/Pestanas.jsx';
import { intervaloEstado } from '../hooks/useEstadoServidor.js';

const fila = (horizonte, metodo, mape) => ({ horizonte, metodo, mape, dias: 57 });

describe('Kpis', () => {
  const sistema = { d: [100], f: [200], p: [35.25], cen: [210] };
  it('demanda real muestra demanda y costo marginal', () => {
    render(<Kpis sistema={sistema} modo="demanda" hora={0} subestaciones={450} />);
    expect(screen.getByText('Costo marginal')).toBeInTheDocument();
    expect(screen.getByText('35,3')).toBeInTheDocument();
  });
  it('mi proyección compara con el pronóstico del CEN', () => {
    render(<Kpis sistema={sistema} modo="proy" hora={0} subestaciones={450} />);
    expect(screen.getByText('Pronóstico CEN')).toBeInTheDocument();
    expect(screen.getByText('200')).toBeInTheDocument();
    expect(screen.getByText('210')).toBeInTheDocument();
  });
});

describe('Pestanas', () => {
  it('avisa el cambio y respeta las deshabilitadas', async () => {
    const onCambio = vi.fn();
    const opciones = [
      { clave: 'a', texto: 'Uno' },
      { clave: 'b', texto: 'Dos', deshabilitado: true },
      { clave: 'c', texto: 'Tres' },
    ];
    render(<Pestanas etiqueta="x" opciones={opciones} valor="a" onCambio={onCambio} />);
    expect(screen.getByRole('tab', { name: 'Uno' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: 'Dos' })).toBeDisabled();
    await userEvent.click(screen.getByRole('tab', { name: 'Tres' }));
    expect(onCambio).toHaveBeenCalledWith('c');
  });
});

describe('¿Le ganamos al CEN?', () => {
  it('declara empate técnico si la diferencia es menor a 0,1 puntos', () => {
    const v = veredicto([fila(1, 'modelo', 3.3), fila(1, 'cen_ajustado', 3.28), fila(1, 'cen', 5.39)]);
    expect(v.titulo).toBe('Empate técnico');
    expect(v.texto).toContain('5,39 %');
  });
  it('dice quién gana y por cuánto', () => {
    expect(veredicto([fila(1, 'modelo', 3.0), fila(1, 'cen_ajustado', 3.5)]).titulo).toBe('Sí, por 0,50 puntos');
    expect(veredicto([fila(1, 'modelo', 4.0), fila(1, 'cen_ajustado', 3.5)]).titulo).toBe('No, el CEN gana por 0,50 puntos');
  });
  it('pide el backtest al abrirse y marca el mejor de cada columna', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      status: 200,
      json: () =>
        Promise.resolve({
          info: { dias_historia: 76, datos_hasta: '2026-09-29' },
          resumen: [fila(1, 'modelo', 3.3), fila(1, 'cen_ajustado', 3.28), fila(7, 'modelo', 3.4), fila(7, 'cen_ajustado', 3.6)],
          serie: { t: [] },
        }),
    });
    render(<Backtest abierto onCerrar={() => {}} />);
    expect(await screen.findByText('Empate técnico.')).toBeInTheDocument();
    expect(globalThis.fetch).toHaveBeenCalledWith('api/backtest', expect.anything());
    expect(screen.getByLabelText('3,28 %, el mejor')).toBeInTheDocument();
    expect(screen.getByLabelText('3,40 %, el mejor')).toBeInTheDocument();
  });
  it('cerrado no pide nada', () => {
    const f = vi.spyOn(globalThis, 'fetch');
    render(<Backtest abierto={false} onCerrar={() => {}} />);
    expect(f).not.toHaveBeenCalled();
  });
});

describe('Más datos', () => {
  const estado = {
    ventana: { 'demanda-real': 7 },
    ampliar: { permitido: true, opciones: [{ dias: 7, minutos: 35 }, { dias: 14, minutos: 70 }] },
  };
  it('lo ya pedido queda deshabilitado y lo nuevo se pide con POST', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({ ok: true, status: 200, json: () => Promise.resolve({ en_curso: false }) });
    const onPedido = vi.fn();
    render(<MasDatos abierto onCerrar={() => {}} estado={estado} diasDemanda={[{ dia: '2026-09-29' }]} onPedido={onPedido} />);
    expect(screen.getByRole('button', { name: /1 semana/ })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: /2 semanas/ }));
    const [url, opciones] = globalThis.fetch.mock.calls[0];
    expect(url).toBe('api/ampliar');
    expect(opciones.method).toBe('POST');
    expect(JSON.parse(opciones.body)).toEqual({ dias: 14 });
    expect(await screen.findByText(/La descarga empezó/)).toBeInTheDocument();
    expect(onPedido).toHaveBeenCalled();
  });
});

describe('consulta del estado del servidor', () => {
  it('más seguido mientras no hay datos o se actualiza', () => {
    expect(intervaloEstado(null)).toBe(5000);
    expect(intervaloEstado({ hay_datos: true, en_curso: true })).toBe(15000);
    expect(intervaloEstado({ hay_datos: true, en_curso: false })).toBe(120000);
  });
});
