import { renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useApi } from '../hooks/useApi.js';

const respuesta = (cuerpo, status = 200) =>
  Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(cuerpo) });

describe('useApi', () => {
  it('pasa de cargando a datos', async () => {
    vi.spyOn(globalThis, 'fetch').mockReturnValue(respuesta({ hola: 1 }));
    const { result } = renderHook(() => useApi('api/dias'));
    expect(result.current.cargando).toBe(true);
    await waitFor(() => expect(result.current.datos).toEqual({ hola: 1 }));
    expect(result.current.cargando).toBe(false);
  });

  it('un 503 llega como error con su status y el mensaje del servidor', async () => {
    vi.spyOn(globalThis, 'fetch').mockReturnValue(respuesta({ detail: 'Todavía no hay datos' }, 503));
    const { result } = renderHook(() => useApi('api/dias'));
    await waitFor(() => expect(result.current.error).not.toBeNull());
    expect(result.current.error.status).toBe(503);
    expect(result.current.error.message).toBe('Todavía no hay datos');
  });

  it('sin url no pide nada', () => {
    const f = vi.spyOn(globalThis, 'fetch');
    const { result } = renderHook(() => useApi(null));
    expect(f).not.toHaveBeenCalled();
    expect(result.current.cargando).toBe(false);
  });

  it('al cambiar de url cancela el pedido anterior', async () => {
    const senales = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation((url, op) => {
      senales.push(op.signal);
      return respuesta({ url });
    });
    const { result, rerender } = renderHook(({ url }) => useApi(url), { initialProps: { url: 'api/mapa?dia=1' } });
    rerender({ url: 'api/mapa?dia=2' });
    await waitFor(() => expect(result.current.datos).toEqual({ url: 'api/mapa?dia=2' }));
    expect(senales[0].aborted).toBe(true);
  });

  it('vuelve a pedir cuando cambia la versión de los datos', async () => {
    const f = vi.spyOn(globalThis, 'fetch').mockImplementation(() => respuesta({}));
    const { rerender } = renderHook(({ v }) => useApi('api/dias', v), { initialProps: { v: 'a' } });
    await waitFor(() => expect(f).toHaveBeenCalledTimes(1));
    rerender({ v: 'b' });
    await waitFor(() => expect(f).toHaveBeenCalledTimes(2));
  });
});
