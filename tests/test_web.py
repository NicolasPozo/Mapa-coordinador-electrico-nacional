"""API web y configuración, sin descargar nada (NODOS_SIN_ACTUALIZAR=1)."""

import pytest
from fastapi.testclient import TestClient

from nodos import config


@pytest.fixture
def cliente(monkeypatch):
    monkeypatch.setenv("NODOS_SIN_ACTUALIZAR", "1")
    from nodos.web import app

    with TestClient(app) as c:
        yield c


def test_salud(cliente):
    assert cliente.get("/salud").json() == {"ok": True}


def test_la_pagina_principal_es_el_mapa(cliente):
    r = cliente.get("/")
    assert r.status_code == 200 and "<title>Nodos del SEN</title>" in r.text


def test_sin_compilar_el_mapa_explica_como_hacerlo(cliente, monkeypatch, tmp_path):
    from nodos import web

    monkeypatch.setattr(web, "WEB", tmp_path)
    r = cliente.get("/")
    assert r.status_code == 503 and "npm run build" in r.text


@pytest.mark.parametrize("ruta", ["/2d", "/3d"])
def test_enlaces_antiguos_redirigen(cliente, ruta):
    r = cliente.get(ruta, follow_redirects=False)
    assert r.status_code == 308 and r.headers["location"] == "/"


def test_sin_actualizador_no_se_puede_pedir_mas_datos(cliente):
    assert cliente.post("/api/ampliar", json={"dias": 7}).status_code == 403
    assert cliente.get("/api/estado").json()["ampliar"]["permitido"] is False


@pytest.mark.parametrize("valor", ["abc\r", ' "abc" ', "abc"])
def test_variables_limpias_de_crlf_y_comillas(monkeypatch, valor):
    # docker run --env-file con un .env de Windows deja un "\r" pegado al valor.
    monkeypatch.setenv("NODOS_PRUEBA", valor)
    assert config.obtener("NODOS_PRUEBA") == "abc"
