"""Cliente de la API SIP: paginación que empieza en 0 o en 1 y errores 502/504.

No llama a la API real: un servidor simulado reemplaza ClienteSIP._get.
"""

import math
from datetime import date

import pytest

from nodos import sip
from nodos.endpoints import ENDPOINTS

DIA = date(2026, 9, 29)


class ApiSimulada(sip.ClienteSIP):
    """Responde como el SIP: `total` filas, páginas que empiezan en `base` (0 o 1).

    Con base 1, la página 0 repite la 1 (así se comporta el CEN en pronósticos).
    `falla_sobre`: responde 502 a páginas más grandes que eso.
    `fallas_pasajeras`: cantidad de 502 iniciales aunque la página sea chica.
    """

    def __init__(self, total, base, falla_sobre=None, fallas_pasajeras=0):
        super().__init__(intervalo_min=0)
        self.filas = [{"i": i} for i in range(total)]
        self.base, self.falla_sobre, self.fallas_pasajeras = base, falla_sobre, fallas_pasajeras
        self.llamadas = 0

    def _get(self, ruta, params):
        self.llamadas += 1
        limite, pagina = params["limit"], params["page"]
        if limite > 2 and self.fallas_pasajeras > 0:
            self.fallas_pasajeras -= 1
            raise sip._PaginaGrande()
        if self.falla_sobre and limite > self.falla_sobre:
            raise sip._PaginaGrande()
        indice = max(pagina - self.base, 0)
        lote = self.filas[indice * limite : (indice + 1) * limite]
        return {"data": lote, "totalPages": math.ceil(len(self.filas) / limite), "page": pagina, "limit": limite}


@pytest.fixture(autouse=True)
def sin_esperas(monkeypatch):
    monkeypatch.setenv("CEN_SIP_USER_KEY", "clave-de-prueba")
    monkeypatch.setattr(sip.time, "sleep", lambda s: None)


@pytest.mark.parametrize("base", [0, 1])
def test_baja_todas_las_filas_sin_repetir_ni_perder(base):
    api = ApiSimulada(total=23_456, base=base)
    df = api.descargar_dia(ENDPOINTS["cmg-real"], DIA)
    assert len(df) == 23_456
    assert df["i"].is_unique
    assert api._bases[ENDPOINTS["cmg-real"].ruta] == base


def test_dia_sin_datos_devuelve_tabla_vacia():
    assert ApiSimulada(total=0, base=0).descargar_dia(ENDPOINTS["cmg-real"], DIA).empty


def test_achica_la_pagina_si_el_servidor_responde_502():
    api = ApiSimulada(total=23_456, base=0, falla_sobre=5_000)
    df = api.descargar_dia(ENDPOINTS["cmg-real"], DIA)
    assert len(df) == 23_456 and df["i"].is_unique


def test_un_502_pasajero_se_reintenta_sin_achicar_la_pagina():
    api = ApiSimulada(total=23_456, base=0, fallas_pasajeras=1)
    df = api.descargar_dia(ENDPOINTS["cmg-real"], DIA)
    assert len(df) == 23_456 and df["i"].is_unique
    assert api.llamadas == 2 + 1 + 3  # detectar la base + un reintento + 3 páginas de 10.000


def test_la_clave_no_aparece_en_los_mensajes(monkeypatch):
    monkeypatch.setenv("CEN_SIP_USER_KEY", "secreta123")
    cliente = sip.ClienteSIP(intervalo_min=0)
    assert "secreta123" not in cliente._ocultar("error en ...?user_key=secreta123&page=1")


class _Respuesta:
    def __init__(self, codigo):
        self.status_code, self.text = codigo, ""

    def json(self):
        return {"data": [{"i": 1}]}


def _cliente_con_respuestas(codigos):
    cliente = sip.ClienteSIP(intervalo_min=0)
    pendientes = list(codigos)
    cliente._sesion.get = lambda url, params, timeout: _Respuesta(pendientes.pop(0))
    return cliente


def test_un_403_pasajero_se_reintenta():
    # Visto en el CEN: 403 a una clave válida y al minuto 200.
    cliente = _cliente_con_respuestas([403, 200])
    assert cliente._get("costo-marginal-real/v4/findByDate", {})["data"]
    assert cliente.peticiones == 2


def test_un_403_que_persiste_es_problema_de_clave():
    cliente = _cliente_con_respuestas([403, 403, 403])
    with pytest.raises(sip.ErrorClave):
        cliente._get("costo-marginal-real/v4/findByDate", {})
    assert cliente.peticiones == 3


def test_un_401_no_se_reintenta():
    cliente = _cliente_con_respuestas([401])
    with pytest.raises(sip.ErrorClave):
        cliente._get("costo-marginal-real/v4/findByDate", {})
