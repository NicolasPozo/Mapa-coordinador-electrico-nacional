"""Proyección propia de la demanda horaria del sistema y backtest contra el pronóstico del CEN.

Se proyecta la demanda total del sistema (todas las barras) hora a hora y luego se reparte
entre subestaciones según su participación reciente («top-down»). No se compara barra a barra
con el CEN porque su pronóstico usa otras barras (139 nodos agregados), no las ~540 de la
demanda real: la comparación justa es a nivel sistema.

Tres métodos, del más simple al más elaborado:

- semana_anterior: la misma hora del último día equivalente (mismo día de la semana; los
  feriados cuentan como domingo). Es la vara mínima que todo modelo debe superar.
- perfil: promedio de los últimos 4 días equivalentes.
- modelo: un HistGradientBoostingRegressor (scikit-learn) que aprende a corregir esos perfiles
  con la hora, el tipo de día, los feriados, la tendencia reciente y la anticipación.

Todo se calcula desde un «origen» T (el último día con demanda real completa) hacia un día D.
La demanda real se publica con 1-2 meses de atraso, así que en producción la anticipación es
larga; el backtest mide el error a varias anticipaciones (1, 7, 14, 28 y 56 días) para saber
cuánto cuesta ese atraso. El backtest es «walk-forward»: para predecir D solo se usa lo que se
conocía en T (el modelo se reentrena cada 7 días de origen).

El pronóstico del CEN cubre un alcance algo distinto (en promedio ~5 % más energía que la suma
de la demanda real publicada), así que además del CEN tal cual se informa un «CEN ajustado»:
su pronóstico escalado por la razón real/CEN de los 28 días anteriores al origen.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date, datetime, timedelta
from pathlib import Path

import numpy as np
import pandas as pd

ESQUEMA = "proyeccion"
HORIZONTES = (1, 7, 14, 28, 56)
H_ENTRENAMIENTO = 28      # anticipaciones con que se entrena el modelo (más allá, se extrapola)
DIAS_MINIMOS = 14         # días completos de demanda real para proyectar
DIAS_NIVEL = 7            # ventana del nivel reciente
DIAS_TENDENCIA = 28       # ventana larga para la tendencia
ANALOGOS = 4              # días equivalentes que promedia el perfil
BUSQUEDA_ANALOGOS = 70    # días hacia atrás donde se buscan los equivalentes
REENTRENAR_CADA = 7       # backtest: días de origen entre reentrenamientos
FILAS_MINIMAS = 24 * 20   # ejemplos mínimos para entrenar el modelo

METODOS = ("semana_anterior", "perfil", "modelo", "cen", "cen_ajustado")
NOMBRES = {
    "semana_anterior": "Semana anterior",
    "perfil": "Perfil de 4 semanas",
    "modelo": "Mi modelo",
    "cen": "CEN (tal cual)",
    "cen_ajustado": "CEN ajustado por alcance",
}
COLUMNAS = ["hora", "tipo", "feriado", "h", "semana", "perfil", "tendencia", "ultimo"]


# ---------------------------------------------------------------- calendario

def feriados(desde: int = 2024, hasta: int | None = None) -> set[date]:
    import holidays

    hasta = hasta or date.today().year + 2
    return set(holidays.Chile(years=range(desde, hasta + 1)))


def tipo_dia(d: date, fer: set[date]) -> int:
    """Día de la semana (0 = lunes); un feriado cuenta como domingo (6)."""
    return 6 if d in fer else d.weekday()


def tipo_reparto(d: date, fer: set[date]) -> int:
    """Para repartir entre subestaciones: 0 laboral, 1 sábado, 2 domingo o feriado."""
    t = tipo_dia(d, fer)
    return 0 if t < 5 else t - 4


# ---------------------------------------------------------------- historia

def matriz_diaria(horario: pd.DataFrame, columna: str = "demanda_mwh") -> pd.DataFrame:
    """Una fila por día y 24 columnas (horas), solo con días completos (24 horas con dato)."""
    if horario.empty:
        return pd.DataFrame(columns=range(24), dtype=float)
    h = horario[["fecha_hora", columna]].dropna()
    h = h.assign(dia=pd.to_datetime(h["fecha_hora"]).dt.date, hora=pd.to_datetime(h["fecha_hora"]).dt.hour)
    m = h.pivot_table(index="dia", columns="hora", values=columna, aggfunc="sum")
    m = m.reindex(columns=range(24)).dropna()
    return m.sort_index()


@dataclass
class Origen:
    """Lo que se sabía al cierre del día T."""

    T: date
    nivel: float
    tendencia: float
    ultimo: np.ndarray
    analogos: dict[int, list[np.ndarray]] = field(default_factory=dict)


class Historia:
    def __init__(self, real: pd.DataFrame, fer: set[date] | None = None):
        self.real = real
        self.fer = fer if fer is not None else feriados()
        self.dias: list[date] = list(real.index)
        self.valores = {d: real.loc[d].to_numpy(dtype=float) for d in self.dias}
        self._origenes: dict[date, Origen | None] = {}
        self.pares: dict[tuple[date, date], pd.DataFrame | None] = {}

    def origen(self, T: date) -> Origen | None:
        if T not in self._origenes:
            self._origenes[T] = self._calcular_origen(T)
        return self._origenes[T]

    def _calcular_origen(self, T: date) -> Origen | None:
        previos = [d for d in self.dias if T - timedelta(days=BUSQUEDA_ANALOGOS) < d <= T]
        if not previos or previos[-1] != T:
            return None
        recientes = [self.valores[d] for d in previos if d > T - timedelta(days=DIAS_NIVEL)]
        largos = [self.valores[d] for d in previos if d > T - timedelta(days=DIAS_TENDENCIA)]
        if len(recientes) < 5:
            return None
        nivel = float(np.mean(recientes))
        if nivel <= 0:
            return None
        analogos: dict[int, list[np.ndarray]] = {}
        for d in reversed(previos):
            lista = analogos.setdefault(tipo_dia(d, self.fer), [])
            if len(lista) < ANALOGOS:
                lista.append(self.valores[d])
        return Origen(T, nivel, nivel / float(np.mean(largos)), self.valores[T], analogos)

    def ultimo_origen(self, hasta: date | None = None) -> date | None:
        candidatos = [d for d in self.dias if hasta is None or d <= hasta]
        return candidatos[-1] if candidatos else None


# ---------------------------------------------------------------- métodos

def semana_anterior(o: Origen, D: date, fer: set[date]) -> np.ndarray | None:
    a = o.analogos.get(tipo_dia(D, fer))
    return a[0] if a else None


def perfil(o: Origen, D: date, fer: set[date]) -> np.ndarray | None:
    a = o.analogos.get(tipo_dia(D, fer))
    return np.mean(a, axis=0) if a else None


def caracteristicas(o: Origen, D: date, fer: set[date]) -> pd.DataFrame | None:
    """24 filas (una por hora) con todo relativo al nivel reciente, para que el modelo sirva
    aunque la demanda suba o baje de un mes a otro."""
    s, p = semana_anterior(o, D, fer), perfil(o, D, fer)
    if s is None:
        return None
    return pd.DataFrame({
        "hora": np.arange(24),
        "tipo": tipo_dia(D, fer),
        "feriado": int(D in fer),
        "h": (D - o.T).days,
        "semana": s / o.nivel,
        "perfil": p / o.nivel,
        "tendencia": o.tendencia,
        "ultimo": o.ultimo / o.nivel,
    })[COLUMNAS]


def ejemplos(hist: Historia, hasta: date) -> tuple[pd.DataFrame, np.ndarray]:
    """Pares (origen T, día D) con D <= hasta: lo que se podía aprender al cierre de `hasta`."""
    X, y = [], []
    dias = [d for d in hist.dias if d <= hasta]
    for i, T in enumerate(dias):
        o = hist.origen(T)
        if o is None:
            continue
        for D in dias[i + 1:]:
            if (D - T).days > H_ENTRENAMIENTO:
                break
            if (T, D) not in hist.pares:  # el backtest reentrena varias veces: no recalcular
                hist.pares[(T, D)] = caracteristicas(o, D, hist.fer)
            f = hist.pares[(T, D)]
            if f is not None:
                X.append(f)
                y.append(hist.valores[D] / o.nivel)
    if not X:
        return pd.DataFrame(columns=COLUMNAS), np.array([])
    return pd.concat(X, ignore_index=True), np.concatenate(y)


def entrenar(hist: Historia, hasta: date):
    from sklearn.ensemble import HistGradientBoostingRegressor

    X, y = ejemplos(hist, hasta)
    if len(y) < FILAS_MINIMAS:
        return None
    modelo = HistGradientBoostingRegressor(
        max_iter=300, learning_rate=0.05, max_leaf_nodes=15, min_samples_leaf=20,
        categorical_features=[COLUMNAS.index("tipo")], random_state=0,
    )
    return modelo.fit(X, y)


def predecir(modelo, o: Origen, D: date, fer: set[date]) -> np.ndarray | None:
    f = caracteristicas(o, D, fer)
    if modelo is None or f is None:
        return None
    return modelo.predict(f) * o.nivel


def mape(prediccion, real) -> float:
    real = np.asarray(real, dtype=float)
    return float(np.mean(np.abs(np.asarray(prediccion, dtype=float) - real) / np.abs(real)) * 100)


# ---------------------------------------------------------------- backtest

def razon_cen(hist: Historia, cen: pd.DataFrame, T: date) -> float | None:
    dias = [d for d in hist.dias if T - timedelta(days=DIAS_TENDENCIA) < d <= T and d in cen.index]
    if len(dias) < 7:
        return None
    return float(sum(hist.valores[d].sum() for d in dias) / cen.loc[dias].to_numpy().sum())


def backtest(hist: Historia, cen: pd.DataFrame, horizontes=HORIZONTES) -> tuple[pd.DataFrame, pd.DataFrame]:
    """Devuelve (error por día y método, predicciones horarias a 1 día)."""
    modelos: dict[date, object] = {}
    primero = hist.dias[0] if hist.dias else None

    def modelo_para(T: date):
        # Se reentrena cada REENTRENAR_CADA días de origen (como se haría en producción).
        corte = T - timedelta(days=(T - primero).days % REENTRENAR_CADA)
        if corte not in modelos:
            modelos[corte] = entrenar(hist, corte)
        return modelos[corte]

    filas, horarias = [], []
    for H in horizontes:
        for D in hist.dias:
            T = hist.ultimo_origen(D - timedelta(days=H))
            o = hist.origen(T) if T else None
            if o is None:
                continue
            real = hist.valores[D]
            preds = {
                "semana_anterior": semana_anterior(o, D, hist.fer),
                "perfil": perfil(o, D, hist.fer),
                "modelo": predecir(modelo_para(T), o, D, hist.fer),
            }
            if D in cen.index:
                c = cen.loc[D].to_numpy(dtype=float)
                preds["cen"] = c
                k = razon_cen(hist, cen, T)
                preds["cen_ajustado"] = c * k if k else None
            for metodo, p in preds.items():
                if p is not None:
                    filas.append({"dia": D, "horizonte": H, "metodo": metodo, "origen": T,
                                  "mape": mape(p, real), "error_energia": float(p.sum() / real.sum() - 1) * 100})
            if H == 1:
                for hora in range(24):
                    fila = {"fecha_hora": datetime.combine(D, datetime.min.time()) + timedelta(hours=hora),
                            "dia": D, "hora": hora, "real_mwh": real[hora]}
                    for metodo in METODOS:
                        p = preds.get(metodo)
                        fila[metodo] = None if p is None else float(p[hora])
                    horarias.append(fila)
    return _marco(filas, ESQUEMA_DIA), _marco(horarias, ESQUEMA_HORARIO)


def resumen(por_dia: pd.DataFrame) -> pd.DataFrame:
    """Error medio por anticipación y método, solo en los días donde todos los métodos
    disponibles tienen predicción (si no, cada uno se mediría en días distintos)."""
    if por_dia.empty:
        return _marco([], ESQUEMA_RESUMEN)
    filas = []
    for H, g in por_dia.groupby("horizonte"):
        tabla = g.pivot_table(index="dia", columns="metodo", values="mape")
        # El CEN (y su ajuste) solo existe en días con pronóstico; si eso deja muy pocos días,
        # se resume sin él para no perder la comparación entre métodos propios.
        tabla = tabla.dropna(axis=1, thresh=max(1, len(tabla) // 2)).dropna()
        for metodo in tabla.columns:
            filas.append({"horizonte": int(H), "metodo": metodo, "nombre": NOMBRES[metodo],
                          "mape": float(tabla[metodo].mean()), "dias": int(len(tabla))})
    return _marco(filas, ESQUEMA_RESUMEN)


# ---------------------------------------------------------------- producción

def proyectar(hist: Historia, dias: list[date]) -> tuple[pd.DataFrame, dict]:
    T = hist.ultimo_origen()
    o = hist.origen(T) if T else None
    if o is None:
        return _marco([], ESQUEMA_SISTEMA), {"metodo": None}
    modelo = entrenar(hist, T)
    metodo = "modelo" if modelo is not None else "perfil"
    filas = []
    for D in dias:
        if D <= T:
            continue
        p = predecir(modelo, o, D, hist.fer) if modelo is not None else perfil(o, D, hist.fer)
        if p is None:
            continue
        for hora in range(24):
            filas.append({"fecha_hora": datetime.combine(D, datetime.min.time()) + timedelta(hours=hora),
                          "dia": D, "hora": hora, "proyeccion_mwh": float(p[hora]),
                          "datos_hasta": T, "horizonte_dias": (D - T).days, "metodo": metodo})
    return _marco(filas, ESQUEMA_SISTEMA), {"metodo": metodo}


def participaciones(sub: pd.DataFrame, sistema: pd.DataFrame, T: date, fer: set[date]) -> pd.DataFrame:
    """Participación de cada subestación en la demanda del sistema, por tipo de día y hora,
    en los últimos 28 días hasta T."""
    desde = T - timedelta(days=DIAS_TENDENCIA)
    s = sub[(sub["dia"] > desde) & (sub["dia"] <= T)].dropna(subset=["demanda_mwh"])
    tot = sistema[(sistema["dia"] > desde) & (sistema["dia"] <= T)].dropna(subset=["demanda_mwh"])
    if s.empty or tot.empty:
        return pd.DataFrame(columns=["id_subestacion", "tipo", "hora", "participacion"])
    tipos = {d: tipo_reparto(d, fer) for d in set(s["dia"]) | set(tot["dia"])}
    s = s.assign(tipo=s["dia"].map(tipos)).groupby(["id_subestacion", "tipo", "hora"], as_index=False)["demanda_mwh"].sum()
    t = tot.assign(tipo=tot["dia"].map(tipos)).groupby(["tipo", "hora"], as_index=False)["demanda_mwh"].sum()
    m = s.merge(t, on=["tipo", "hora"], suffixes=("", "_total"))
    m["participacion"] = m["demanda_mwh"] / m["demanda_mwh_total"]
    return m[["id_subestacion", "tipo", "hora", "participacion"]]


def repartir(proy: pd.DataFrame, partes: pd.DataFrame, fer: set[date]) -> pd.DataFrame:
    if proy.empty or partes.empty:
        return _marco([], ESQUEMA_SUBESTACION)
    p = proy.assign(tipo=proy["dia"].map(lambda d: tipo_reparto(d, fer)))
    m = p.merge(partes, on=["tipo", "hora"])
    m["demanda_mwh"] = m["proyeccion_mwh"] * m["participacion"]
    return m[list(ESQUEMA_SUBESTACION)].sort_values(["id_subestacion", "fecha_hora"]).reset_index(drop=True)


# ---------------------------------------------------------------- tablas

ESQUEMA_DIA = {"dia": "date", "horizonte": "int", "metodo": "str", "origen": "date", "mape": "float", "error_energia": "float"}
ESQUEMA_HORARIO = {"fecha_hora": "ts", "dia": "date", "hora": "int", "real_mwh": "float", **{m: "float" for m in METODOS}}
ESQUEMA_RESUMEN = {"horizonte": "int", "metodo": "str", "nombre": "str", "mape": "float", "dias": "int"}
ESQUEMA_SISTEMA = {"fecha_hora": "ts", "dia": "date", "hora": "int", "proyeccion_mwh": "float",
                   "datos_hasta": "date", "horizonte_dias": "int", "metodo": "str"}
ESQUEMA_SUBESTACION = {"id_subestacion": "int", "fecha_hora": "ts", "dia": "date", "hora": "int", "demanda_mwh": "float"}
_TIPOS_SQL = {"date": "DATE", "int": "INTEGER", "str": "VARCHAR", "float": "DOUBLE", "ts": "TIMESTAMP"}


def _marco(filas: list[dict], esquema: dict) -> pd.DataFrame:
    df = pd.DataFrame(filas, columns=list(esquema))
    df.attrs["esquema"] = esquema
    return df


def _guardar(con, nombre: str, df: pd.DataFrame, esquema: dict) -> None:
    columnas = ", ".join(f'"{c}" {_TIPOS_SQL[t]}' for c, t in esquema.items())
    con.execute(f"create or replace table {ESQUEMA}.{nombre} ({columnas})")
    if not df.empty:
        con.register("_df", df[list(esquema)])
        con.execute(f"insert into {ESQUEMA}.{nombre} select * from _df")
        con.unregister("_df")


def _leer(con, sql: str) -> pd.DataFrame:
    try:
        df = con.execute(sql).df()
    except Exception:  # noqa: BLE001  (tabla inexistente: vista rápida o base vacía)
        return pd.DataFrame()
    if "dia" in df:  # DuckDB entrega DATE como Timestamp de pandas; aquí se trabaja con date
        df["dia"] = pd.to_datetime(df["dia"]).dt.date
    return df


def ejecutar(ruta: Path | str, hoy: date | None = None, horizontes=HORIZONTES) -> dict:
    """Calcula backtest y proyección sobre la base `ruta` y los guarda en el esquema proyeccion."""
    import duckdb

    hoy = hoy or date.today()
    con = duckdb.connect(str(ruta))
    try:
        sistema = _leer(con, "select fecha_hora, cast(dia as date) dia, hora, demanda_mwh, pronostico_mwh from modelo.fct_sistema_horario")
        sub = _leer(con, "select id_subestacion, cast(dia as date) dia, hora, demanda_mwh from modelo.mart_subestacion_horaria")
        dias_pron = _leer(con, "select distinct cast(dia as date) dia from modelo.fct_pronostico_horario")
        fer = feriados()
        real = matriz_diaria(sistema) if not sistema.empty else matriz_diaria(pd.DataFrame())
        cen = matriz_diaria(sistema, "pronostico_mwh") if not sistema.empty else matriz_diaria(pd.DataFrame())
        hist = Historia(real, fer)

        info = {"generado": datetime.now().replace(microsecond=0), "dias_historia": len(hist.dias),
                "datos_hasta": hist.dias[-1] if hist.dias else None, "metodo": None}
        por_dia, horario = _marco([], ESQUEMA_DIA), _marco([], ESQUEMA_HORARIO)
        proy, por_sub = _marco([], ESQUEMA_SISTEMA), _marco([], ESQUEMA_SUBESTACION)
        if len(hist.dias) < DIAS_MINIMOS:
            info["estado"] = "historia_insuficiente"
            info["mensaje"] = (f"Hay {len(hist.dias)} días completos de demanda real; se necesitan al menos "
                               f"{DIAS_MINIMOS}. Pide más historia con «Más datos».")
        else:
            por_dia, horario = backtest(hist, cen, horizontes)
            objetivos = set(dias_pron["dia"]) if not dias_pron.empty else set()
            objetivos |= {hoy, hoy + timedelta(days=1)}
            proy, extra = proyectar(hist, sorted(objetivos))
            info.update(extra)
            partes = participaciones(sub, sistema.dropna(subset=["demanda_mwh"]), hist.dias[-1], fer) if not sub.empty else pd.DataFrame()
            por_sub = repartir(proy, partes, fer)
            info["estado"] = "ok"
            info["mensaje"] = None

        con.execute(f"create schema if not exists {ESQUEMA}")
        _guardar(con, "backtest_dia", por_dia, ESQUEMA_DIA)
        _guardar(con, "backtest_horario", horario, ESQUEMA_HORARIO)
        _guardar(con, "backtest_resumen", resumen(por_dia), ESQUEMA_RESUMEN)
        _guardar(con, "sistema_horaria", proy, ESQUEMA_SISTEMA)
        _guardar(con, "subestacion_horaria", por_sub, ESQUEMA_SUBESTACION)
        esquema_info = {"generado": "ts", "dias_historia": "int", "datos_hasta": "date", "metodo": "str",
                        "estado": "str", "mensaje": "str"}
        _guardar(con, "info", _marco([info], esquema_info), esquema_info)
        return info
    finally:
        con.close()
