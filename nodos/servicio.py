"""Consultas sobre las tablas de dbt (data/nodos.duckdb) para el mapa y la API."""

from __future__ import annotations

from collections import defaultdict
from contextlib import contextmanager
from datetime import date

from . import config

BASE = config.RAIZ / "data" / "nodos.duckdb"


class SinDatos(RuntimeError):
    pass


@contextmanager
def conexion():
    """Conexión de solo lectura, abierta y cerrada por consulta (la base se reemplaza al actualizar)."""
    import duckdb

    if not BASE.exists():
        raise SinDatos("Todavía no hay datos: la primera actualización está en curso o falló.")
    con = duckdb.connect(str(BASE), read_only=True)
    try:
        yield con
    finally:
        con.close()


def _nombre(texto) -> str:
    return str(texto or "").replace("S/E ", "").title()


def _r(v, dec):
    return None if v is None else round(float(v), dec)


def _tablas(con) -> set[str]:
    """Tablas del esquema modelo. La vista rápida del primer arranque solo trae el pronóstico."""
    return {r[0] for r in con.execute(
        "select table_name from information_schema.tables where table_schema = 'modelo'").fetchall()}


def _tablas_proyeccion(con) -> set[str]:
    return {r[0] for r in con.execute(
        "select table_name from information_schema.tables where table_schema = 'proyeccion'").fetchall()}


def _dias_proyeccion(con) -> list[str]:
    if "subestacion_horaria" not in _tablas_proyeccion(con):
        return []
    return [r[0].isoformat() for r in con.execute(
        "select distinct dia from proyeccion.subestacion_horaria order by dia").fetchall()]


def _dias(con, tabla: str, tablas: set[str]) -> list[str]:
    if tabla not in tablas:
        return []
    return [r[0].isoformat() for r in con.execute(f"select distinct dia from modelo.{tabla} order by dia").fetchall()]


def dias_disponibles() -> dict:
    with conexion() as con:
        tablas = _tablas(con)
        demanda = _dias(con, "fct_demanda_horaria", tablas)
        cmg = set(_dias(con, "fct_cmg_horario", tablas))
        pron = _dias(con, "fct_pronostico_horario", tablas)
        proy = _dias_proyeccion(con)
    return {
        "demanda": [{"dia": d, "con_precio": d in cmg} for d in demanda],
        "solo_precio": sorted(cmg - set(demanda)),
        "pronostico": pron,
        "proyeccion": proy,
    }


def datos_dia(dia: date) -> dict:
    """Subestaciones con demanda y costo marginal por hora, más los totales del sistema."""
    with conexion() as con:
        if "mart_subestacion_horaria" not in _tablas(con):
            raise SinDatos("La demanda real todavía se está descargando.")
        filas = con.execute(
            """
            select id_subestacion, subestacion, comuna, region, lat, lon, hora,
                   demanda_mwh, mwh_regulado, cmg_usd_mwh
            from modelo.mart_subestacion_horaria
            where dia = ?
            order by id_subestacion, hora
            """,
            [dia],
        ).fetchall()
        if not filas:
            raise SinDatos(f"No hay datos para {dia}.")
        barras = defaultdict(list)
        for id_sub, barra in con.execute(
            """
            select distinct b.id_subestacion, b.barra
            from modelo.dim_barra b
            where b.tiene_coordenadas and b.barra in (
                select barra from modelo.fct_demanda_horaria where dia = ?
                union select barra from modelo.fct_cmg_horario where dia = ?)
            """,
            [dia, dia],
        ).fetchall():
            barras[id_sub].append(barra)
        sistema = con.execute(
            """
            select hora, demanda_mwh, demanda_ubicada_mwh, cmg_ponderado_usd_mwh
            from modelo.fct_sistema_horario where dia = ? order by hora
            """,
            [dia],
        ).fetchall()
        barras_dia = con.execute(
            """
            select count(distinct d.barra), count(distinct d.barra) filter (where b.tiene_coordenadas)
            from modelo.fct_demanda_horaria d join modelo.dim_barra b using (barra)
            where d.dia = ?
            """,
            [dia],
        ).fetchone()

    nodos: dict[int, dict] = {}
    for id_sub, nombre, comuna, region, lat, lon, hora, dem, reg, cmg in filas:
        n = nodos.setdefault(
            id_sub,
            {
                "id": int(id_sub), "n": _nombre(nombre), "c": comuna, "r": region,
                "la": round(lat, 4), "lo": round(lon, 4), "b": sorted(barras.get(id_sub, [])),
                "d": [None] * 24, "p": [None] * 24, "_reg": 0.0, "_tot": 0.0,
            },
        )
        n["d"][hora] = _r(dem, 2)
        n["p"][hora] = _r(cmg, 1)
        if dem and dem > 0:
            n["_tot"] += dem
            n["_reg"] += reg or 0
    salida = []
    for n in nodos.values():
        n["reg"] = round(n["_reg"] / n["_tot"], 3) if n["_tot"] > 0 else None
        del n["_reg"], n["_tot"]
        if all(v is None for v in n["d"]):
            n["d"] = None
        if all(v is None for v in n["p"]):
            n["p"] = None
        salida.append(n)

    d, du, p = [None] * 24, [None] * 24, [None] * 24
    for hora, dem, dem_ub, cmg in sistema:
        d[hora], du[hora], p[hora] = _r(dem, 1), _r(dem_ub, 1), _r(cmg, 1)
    total = sum(v for v in d if v)
    ubicada = sum(v for v in du if v)
    return {
        "dia": dia.isoformat(),
        "nodos": salida,
        "sistema": {"d": d, "p": p},
        "cobertura": {
            "energia": round(ubicada / total, 3) if total else None,
            "barras_ubicadas": barras_dia[1],
            "barras_total": barras_dia[0],
        },
    }


def datos_pronostico(dia: date) -> dict:
    with conexion() as con:
        filas = con.execute(
            """
            select s.id_subestacion, s.nombre, s.comuna, s.region, s.lat, s.lon, f.hora,
                   sum(f.energia_mwh), list(distinct f.barra_pronostico)
            from modelo.fct_pronostico_horario f
            join modelo.dim_subestacion s using (id_subestacion)
            where f.dia = ? and s.tiene_coordenadas
            group by all
            order by 1, 7
            """,
            [dia],
        ).fetchall()
        total = con.execute(
            "select hora, sum(energia_mwh) from modelo.fct_pronostico_horario where dia = ? group by 1 order by 1",
            [dia],
        ).fetchall()
    if not filas:
        raise SinDatos(f"No hay pronóstico para {dia}.")
    nodos: dict[int, dict] = {}
    for id_sub, nombre, comuna, region, lat, lon, hora, mwh, bs in filas:
        n = nodos.setdefault(
            id_sub,
            {"id": int(id_sub), "n": _nombre(nombre), "c": comuna, "r": region,
             "la": round(lat, 4), "lo": round(lon, 4), "b": set(), "f": [None] * 24},
        )
        n["f"][hora] = _r(mwh, 2)
        n["b"].update(bs)
    for n in nodos.values():
        n["b"] = sorted(n["b"])
    f = [None] * 24
    for hora, mwh in total:
        f[hora] = _r(mwh, 1)
    return {"dia": dia.isoformat(), "nodos": list(nodos.values()), "sistema": {"f": f}}


def ultimo_dia(lista: list) -> date | None:
    return date.fromisoformat(lista[-1]) if lista else None


def _error_esperado(con, horizonte: int) -> dict | None:
    """Error del backtest a la anticipación más cercana que no supere la pedida (o la mínima)."""
    filas = con.execute(
        "select horizonte, metodo, mape, dias from proyeccion.backtest_resumen order by horizonte").fetchall()
    if not filas:
        return None
    horizontes = sorted({f[0] for f in filas})
    h = max([x for x in horizontes if x <= horizonte] or [horizontes[0]])
    errores = {m: e for hh, m, e, _ in filas if hh == h}
    return {"horizonte": h, "modelo": _r(errores.get("modelo"), 2), "perfil": _r(errores.get("perfil"), 2),
            "cen_ajustado": _r(errores.get("cen_ajustado"), 2), "cen": _r(errores.get("cen"), 2)}


def datos_proyeccion(dia: date) -> dict:
    """Proyección propia por subestación (reparto de la del sistema) y su comparación con el CEN."""
    with conexion() as con:
        if "subestacion_horaria" not in _tablas_proyeccion(con):
            raise SinDatos("Todavía no hay proyección propia.")
        filas = con.execute(
            """
            select s.id_subestacion, s.nombre, s.comuna, s.region, s.lat, s.lon, p.hora, p.demanda_mwh
            from proyeccion.subestacion_horaria p
            join modelo.dim_subestacion s using (id_subestacion)
            where p.dia = ? and s.tiene_coordenadas
            order by 1, 7
            """,
            [dia],
        ).fetchall()
        if not filas:
            raise SinDatos(f"No hay proyección para {dia}.")
        sistema = con.execute(
            """
            select p.hora, p.proyeccion_mwh, f.pronostico_mwh, p.datos_hasta, p.horizonte_dias, p.metodo
            from proyeccion.sistema_horaria p
            left join modelo.fct_sistema_horario f using (fecha_hora)
            where p.dia = ? order by p.hora
            """,
            [dia],
        ).fetchall()
        horizonte = sistema[0][4] if sistema else None
        error = _error_esperado(con, horizonte) if horizonte else None
    nodos: dict[int, dict] = {}
    for id_sub, nombre, comuna, region, lat, lon, hora, mwh in filas:
        n = nodos.setdefault(
            id_sub,
            {"id": int(id_sub), "n": _nombre(nombre), "c": comuna, "r": region,
             "la": round(lat, 4), "lo": round(lon, 4), "f": [None] * 24},
        )
        n["f"][hora] = _r(mwh, 2)
    f, cen = [None] * 24, [None] * 24
    for hora, mwh, pron, *_ in sistema:
        f[hora], cen[hora] = _r(mwh, 1), _r(pron, 1)
    return {
        "dia": dia.isoformat(),
        "nodos": list(nodos.values()),
        "sistema": {"f": f, "cen": cen},
        "proyeccion": {
            "datos_hasta": sistema[0][3].isoformat() if sistema else None,
            "horizonte_dias": horizonte,
            "metodo": sistema[0][5] if sistema else None,
            "error_backtest": error,
        },
    }


def backtest() -> dict:
    """Resumen del backtest (error por anticipación y método) y la serie horaria a 1 día."""
    with conexion() as con:
        if "backtest_resumen" not in _tablas_proyeccion(con):
            raise SinDatos("Todavía no hay backtest.")
        info = con.execute("select generado, dias_historia, datos_hasta, metodo, estado, mensaje from proyeccion.info").fetchone()
        resumen = con.execute(
            "select horizonte, metodo, nombre, mape, dias from proyeccion.backtest_resumen order by horizonte, metodo").fetchall()
        # Últimos 14 días del backtest a 1 día, hora a hora, para el gráfico.
        serie = con.execute(
            """
            select fecha_hora, real_mwh, modelo, cen, cen_ajustado, semana_anterior
            from proyeccion.backtest_horario
            where dia > (select max(dia) from proyeccion.backtest_horario) - interval 14 day
            order by fecha_hora
            """
        ).fetchall()
    generado, dias_historia, datos_hasta, metodo, estado_, mensaje = info or (None,) * 6
    return {
        "info": {
            "generado": generado.isoformat() if generado else None,
            "dias_historia": dias_historia,
            "datos_hasta": datos_hasta.isoformat() if datos_hasta else None,
            "metodo": metodo, "estado": estado_, "mensaje": mensaje,
        },
        "resumen": [{"horizonte": h, "metodo": m, "nombre": n, "mape": _r(e, 2), "dias": d} for h, m, n, e, d in resumen],
        "serie": {
            "t": [r[0].isoformat(timespec="minutes") for r in serie],
            "real": [_r(r[1], 0) for r in serie],
            "modelo": [_r(r[2], 0) for r in serie],
            "cen": [_r(r[3], 0) for r in serie],
            "cen_ajustado": [_r(r[4], 0) for r in serie],
            "semana_anterior": [_r(r[5], 0) for r in serie],
        },
    }
