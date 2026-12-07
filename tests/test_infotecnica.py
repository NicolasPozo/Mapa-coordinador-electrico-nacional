"""Ubicación de las barras: números de las fichas, UTM -> lat/lon y cruce por nombre."""

import pandas as pd
import pytest

from nodos.infotecnica import _normalizar, _numero, _tension_kv, a_latlon, emparejar_por_nombre


@pytest.mark.parametrize(
    "texto, esperado",
    [
        ("6.292.393,01", 6292393.01),  # miles con punto y decimales con coma
        ("350123,5", 350123.5),
        ("389153.99", 389153.99),
        (" 250 123 ", 250123.0),
        ("", None),
        (None, None),
        ("sin dato", None),
    ],
)
def test_numero_de_ficha(texto, esperado):
    assert _numero(texto) == esperado


def test_utm_a_latlon_en_valparaiso():
    lat, lon, estado = a_latlon(250123.25, 6334053.43, "19H")
    assert estado == "ok"
    assert lat == pytest.approx(-33.1035, abs=1e-3)
    assert lon == pytest.approx(-71.6776, abs=1e-3)


def test_utm_con_este_y_norte_invertidos_se_corrige():
    lat, lon, estado = a_latlon(6334053.43, 250123.25, "19H")
    assert estado == "corregido"
    assert (lat, lon) == pytest.approx(a_latlon(250123.25, 6334053.43, "19H")[:2])


def test_fichas_con_grados_decimales():
    assert a_latlon(-70.65, -33.45, None) == (-33.45, -70.65, "grados")


@pytest.mark.parametrize(
    "este, norte, estado",
    [(None, 6300000, "sin_coordenadas"), (1e6, 1e6, "fuera_de_chile"), (10.0, 10.0, "fuera_de_chile")],
)
def test_coordenadas_invalidas(este, norte, estado):
    assert a_latlon(este, norte, "19H") == (None, None, estado)


@pytest.mark.parametrize(
    "nombre, kv", [("Alto Jahuel 110kV", 110.0), ("Barra 13,2 KV", 13.2), ("Barra principal", None)]
)
def test_tension_desde_el_nombre(nombre, kv):
    assert _tension_kv(nombre) == kv


def test_normalizar_quita_prefijo_tildes_y_simbolos():
    assert _normalizar("S/E Las Arañas (CGE)") == "LASARANASCGE"


@pytest.fixture
def infotecnica():
    return pd.DataFrame(
        [
            {"barra_infotecnica": "Alto Jahuel 110kV", "id_subestacion": 1, "subestacion": "S/E Alto Jahuel"},
            {"barra_infotecnica": "Chacaya 110kV", "id_subestacion": 2, "subestacion": "S/E Chacaya"},
            {"barra_infotecnica": "Las Palmas 220kV", "id_subestacion": 3, "subestacion": "S/E Las Palmas de Los Andes"},
            {"barra_infotecnica": "Maitencillo 220kV", "id_subestacion": 4, "subestacion": "S/E Maitencillo"},
            {"barra_infotecnica": "Maitencillo 110kV", "id_subestacion": 5, "subestacion": "S/E Maitencillo"},
        ]
    )


def _cruce(codigos, infotecnica):
    return dict(emparejar_por_nombre(codigos, infotecnica)[["barra", "id_subestacion"]].values)


def test_abreviaturas_del_codigo(infotecnica):
    # 'A.' es una abreviatura (ALTO): el código cabe en 14 caracteres + 3 de tensión.
    assert _cruce(["A.JAHUEL______110"], infotecnica) == {"A.JAHUEL______110": 1}


def test_no_confunde_un_nombre_corto_con_otro_mas_largo(infotecnica):
    # CHACA no está truncado (termina en '_'), así que no puede ser «Chacaya».
    assert _cruce(["CHACA_________110"], infotecnica) == {}


def test_nombre_truncado_coincide_por_el_inicio(infotecnica):
    # Sin '_' al final, el nombre se cortó en 14 caracteres: basta el comienzo.
    assert _cruce(["LASPALMASDELOS220"], infotecnica) == {"LASPALMASDELOS220": 3}


def test_la_tension_desempata_subestaciones_con_el_mismo_nombre(infotecnica):
    assert _cruce(["MAITENCILLO___220"], infotecnica) == {"MAITENCILLO___220": 4}
