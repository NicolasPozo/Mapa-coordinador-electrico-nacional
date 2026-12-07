"""Proyección propia: calendario, métodos simples, backtest sin fugas y tablas de salida."""

from datetime import date, datetime, timedelta

import duckdb
import numpy as np
import pandas as pd
import pytest

from nodos import proyeccion as p

FERIADOS = {date(2026, 9, 18), date(2026, 9, 19)}
PERFIL_HORA = 8000 + 1500 * np.sin(np.arange(24) / 24 * 2 * np.pi - 2)


def serie_sintetica(dias: int, desde: date = date(2026, 7, 1), ruido: float = 0.0, semilla: int = 0) -> pd.DataFrame:
    """Demanda horaria con forma diaria, fin de semana más bajo y feriados como domingo."""
    azar = np.random.default_rng(semilla)
    filas = []
    for i in range(dias):
        d = desde + timedelta(days=i)
        t = p.tipo_dia(d, FERIADOS)
        factor = 1.0 if t < 5 else (0.93 if t == 5 else 0.87)
        for h in range(24):
            v = PERFIL_HORA[h] * factor * (1 + ruido * azar.standard_normal())
            filas.append({"fecha_hora": datetime.combine(d, datetime.min.time()) + timedelta(hours=h), "demanda_mwh": v})
    return pd.DataFrame(filas)


def historia(dias: int, **kw) -> p.Historia:
    return p.Historia(p.matriz_diaria(serie_sintetica(dias, **kw)), FERIADOS)


def test_feriado_cuenta_como_domingo():
    assert p.tipo_dia(date(2026, 9, 18), FERIADOS) == 6   # viernes feriado
    assert p.tipo_dia(date(2026, 9, 17), FERIADOS) == 3   # jueves normal
    assert p.tipo_reparto(date(2026, 9, 19), FERIADOS) == 2
    assert p.tipo_reparto(date(2026, 9, 12), FERIADOS) == 1   # sábado


def test_feriados_de_chile_incluyen_fiestas_patrias():
    assert date(2026, 9, 18) in p.feriados(2026, 2026)


def test_matriz_diaria_descarta_dias_incompletos():
    s = serie_sintetica(3)
    s = s[~((s["fecha_hora"].dt.date == date(2026, 7, 3)) & (s["fecha_hora"].dt.hour == 23))]  # 23 horas
    m = p.matriz_diaria(s)
    assert list(m.index) == [date(2026, 7, 1), date(2026, 7, 2)]
    assert m.shape[1] == 24


def test_semana_anterior_usa_el_ultimo_dia_equivalente():
    h = historia(30)
    T = h.dias[-1]                       # 30 jul (jueves)
    o = h.origen(T)
    D = T + timedelta(days=3)            # domingo
    esperado = h.valores[date(2026, 7, 26)]   # último domingo <= T
    assert np.allclose(p.semana_anterior(o, D, FERIADOS), esperado)


def test_con_patron_semanal_exacto_los_metodos_simples_no_se_equivocan():
    h = historia(40)
    o = h.origen(h.dias[-1])
    D = h.dias[-1] + timedelta(days=1)
    real = serie_sintetica(41)["demanda_mwh"].to_numpy()[-24:]   # el día D, sin ruido
    assert p.mape(p.perfil(o, D, FERIADOS), real) < 1e-6
    assert p.mape(p.semana_anterior(o, D, FERIADOS), real) < 1e-6


def test_backtest_es_walk_forward_y_el_modelo_aprende():
    h = historia(70, ruido=0.01)
    cen = p.matriz_diaria(serie_sintetica(70, ruido=0.03, semilla=1)) * 1.05   # alcance distinto
    por_dia, horario = p.backtest(h, cen, horizontes=(1, 7))
    assert not por_dia.empty
    # Nunca se usa información del día que se proyecta (ni posterior).
    assert (pd.to_datetime(por_dia["origen"]) < pd.to_datetime(por_dia["dia"])).all()
    assert ((pd.to_datetime(por_dia["dia"]) - pd.to_datetime(por_dia["origen"])).dt.days >= por_dia["horizonte"]).all()
    r = p.resumen(por_dia).set_index(["horizonte", "metodo"])["mape"]
    assert r[(1, "modelo")] < 3
    # El ajuste por alcance corrige el 5 % de más del CEN.
    assert r[(1, "cen_ajustado")] < r[(1, "cen")]
    assert len(horario) % 24 == 0 and set(p.METODOS) <= set(horario.columns)


def test_proyectar_y_repartir_entre_subestaciones():
    h = historia(35)
    T = h.dias[-1]
    dias = [T - timedelta(days=1), T + timedelta(days=1), T + timedelta(days=2)]
    proy, info = p.proyectar(h, dias)
    assert info["metodo"] == "modelo"
    assert sorted(set(proy["dia"])) == dias[1:]          # no se "proyecta" el pasado
    assert (proy["horizonte_dias"] >= 1).all()
    # Dos subestaciones que siempre pesan 60 % y 30 % del sistema.
    sistema = serie_sintetica(35).assign(dia=lambda x: x["fecha_hora"].dt.date, hora=lambda x: x["fecha_hora"].dt.hour)
    sub = pd.concat([sistema.assign(id_subestacion=1, demanda_mwh=sistema["demanda_mwh"] * 0.6),
                     sistema.assign(id_subestacion=2, demanda_mwh=sistema["demanda_mwh"] * 0.3)])
    partes = p.participaciones(sub, sistema, T, FERIADOS)
    reparto = p.repartir(proy, partes, FERIADOS)
    suma = reparto.groupby("fecha_hora")["demanda_mwh"].sum().to_numpy()
    assert np.allclose(suma, proy.sort_values("fecha_hora")["proyeccion_mwh"].to_numpy() * 0.9)


def _base(ruta, dias: int) -> None:
    con = duckdb.connect(str(ruta))
    s = serie_sintetica(dias).assign(pronostico_mwh=lambda x: x["demanda_mwh"] * 1.04)
    s = s.assign(dia=s["fecha_hora"].dt.date, hora=s["fecha_hora"].dt.hour)
    sub = s.assign(id_subestacion=7, demanda_mwh=s["demanda_mwh"] * 0.5)[["id_subestacion", "fecha_hora", "dia", "hora", "demanda_mwh"]]
    con.execute("create schema modelo")
    con.register("s", s)
    con.register("sub", sub)
    con.execute("create table modelo.fct_sistema_horario as select * from s")
    con.execute("create table modelo.mart_subestacion_horaria as select * from sub")
    con.execute("create table modelo.fct_pronostico_horario as select distinct dia from s")
    con.close()


@pytest.mark.parametrize("dias, estado", [(5, "historia_insuficiente"), (40, "ok")])
def test_ejecutar_guarda_las_tablas(tmp_path, dias, estado):
    ruta = tmp_path / "prueba.duckdb"
    _base(ruta, dias)
    info = p.ejecutar(ruta, hoy=date(2026, 7, 1) + timedelta(days=dias + 3), horizontes=(1, 7))
    assert info["estado"] == estado
    con = duckdb.connect(str(ruta), read_only=True)
    tablas = {r[0] for r in con.execute(
        "select table_name from information_schema.tables where table_schema = 'proyeccion'").fetchall()}
    assert tablas == {"backtest_dia", "backtest_horario", "backtest_resumen", "sistema_horaria", "subestacion_horaria", "info"}
    n = con.execute("select count(*) from proyeccion.subestacion_horaria").fetchone()[0]
    con.close()
    assert (n > 0) == (estado == "ok")
