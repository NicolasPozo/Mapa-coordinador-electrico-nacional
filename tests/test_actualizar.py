"""Planificación de descargas: relleno de huecos, último día publicado y ventana pedida."""

from datetime import date, timedelta

import pytest

from nodos import actualizar
from nodos.actualizar import inicio_con_relleno

D = date


class TestRelleno:
    def test_rellena_el_hueco_entre_septiembre_y_octubre(self):
        # Se tenía hasta el 29 sep y la ventana de 14 días empieza el 17 oct.
        assert inicio_con_relleno(D(2026, 10, 17), [D(2026, 9, 23), D(2026, 9, 29)], 14) == D(2026, 9, 30)

    def test_la_muestra_de_un_dia_no_rellena(self):
        assert inicio_con_relleno(D(2026, 10, 17), [D(2026, 9, 29)], 1) == D(2026, 10, 17)

    def test_sin_hueco_no_cambia(self):
        assert inicio_con_relleno(D(2026, 10, 17), [D(2026, 10, 16)], 14) == D(2026, 10, 17)

    def test_sin_historia_anterior_no_cambia(self):
        assert inicio_con_relleno(D(2026, 10, 17), [D(2026, 10, 20)], 14) == D(2026, 10, 17)

    def test_un_hueco_enorme_se_rellena_hasta_el_tope(self):
        assert inicio_con_relleno(D(2026, 12, 30), [D(2026, 9, 29)], 14, maximo=62) == D(2026, 10, 29)


class ApiConCorte:
    """Simula la API: hay datos hasta `ultimo` (inclusive) y nada después."""

    def __init__(self, ultimo):
        self.ultimo, self.consultas = ultimo, 0

    def _get(self, ruta, params):
        self.consultas += 1
        return {"data": [{}] if date.fromisoformat(params["startDate"]) <= self.ultimo else []}


@pytest.mark.parametrize("atraso", [20, 21, 54, 100, 120])
def test_busqueda_binaria_del_ultimo_dia_publicado(atraso):
    ultimo = date.today() - timedelta(days=atraso)
    api = ApiConCorte(ultimo)
    assert actualizar.ultimo_dia_publicado(api, "demanda-real", 20) == ultimo
    assert api.consultas <= 10  # en vez de una consulta por día


def test_sin_datos_en_la_ventana_de_busqueda():
    api = ApiConCorte(date.today() - timedelta(days=200))
    assert actualizar.ultimo_dia_publicado(api, "demanda-real", 20) is None


def test_la_ventana_pedida_solo_crece(tmp_path, monkeypatch):
    monkeypatch.setattr(actualizar, "VENTANA", tmp_path / "ventana.json")
    assert actualizar.ampliar_ventana(30)["demanda-real"] == 30
    assert actualizar.ampliar_ventana(7)["demanda-real"] == 30
    with pytest.raises(ValueError):
        actualizar.ampliar_ventana(5)
