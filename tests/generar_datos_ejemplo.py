"""Genera tests/datos_ejemplo/: un recorte pequeño de datos reales para correr `dbt build`
en GitHub Actions sin la clave de la API.

    python tests/generar_datos_ejemplo.py [--dias 2026-09-28 2026-09-29] [--barras 8]

Toma de la caché local (data/) unas pocas barras ubicadas, con sus 24 horas de demanda y
sus 96 intervalos de costo marginal, más el pronóstico y la demanda neta de esos días.
Son datos públicos del Coordinador Eléctrico Nacional.
"""

from __future__ import annotations

import argparse
import shutil
from pathlib import Path

import pandas as pd

RAIZ = Path(__file__).resolve().parent.parent
ORIGEN = RAIZ / "data"
DESTINO = RAIZ / "tests" / "datos_ejemplo" / "data"


def main() -> None:
    p = argparse.ArgumentParser()
    p.add_argument("--dias", nargs="+", default=["2026-09-28", "2026-09-29"])
    p.add_argument("--barras", type=int, default=8)
    args = p.parse_args()

    nodos = pd.read_parquet(ORIGEN / "processed" / "nodos.parquet")
    dem = {d: pd.read_parquet(ORIGEN / "raw" / "demanda-real" / f"{d}.parquet") for d in args.dias}
    cmg = {d: pd.read_parquet(ORIGEN / "raw" / "cmg-real" / f"{d}.parquet") for d in args.dias}

    # Barras ubicadas, con demanda las 24 h y costo marginal completo en todos los días;
    # se prefieren las de menos filas para que el ejemplo pese poco.
    ubicadas = set(nodos.loc[nodos["lat"].notna(), "barra"])
    candidatas = None
    for d in args.dias:
        h = dem[d].assign(h=pd.to_datetime(dem[d]["fecha_hora"]).dt.hour).groupby("barra")["h"].nunique()
        n = cmg[d].groupby("barra_transf").size()
        ok = set(h[h == 24].index) & set(n[n == 96].index) & ubicadas
        candidatas = ok if candidatas is None else candidatas & ok
    filas = pd.concat(dem.values()).query("barra in @candidatas").groupby("barra").size().sort_values()
    barras = list(filas.index[: args.barras])
    if len(barras) < args.barras:
        raise SystemExit(f"Solo encontré {len(barras)} barras completas en {args.dias}")

    if DESTINO.exists():
        shutil.rmtree(DESTINO)
    for sub in ("raw/demanda-real", "raw/cmg-real", "raw/pronostico", "raw/demanda-neta", "ref", "processed"):
        (DESTINO / sub).mkdir(parents=True)

    for d in args.dias:
        dem[d][dem[d]["barra"].isin(barras)].to_parquet(DESTINO / "raw/demanda-real" / f"{d}.parquet", index=False)
        cmg[d][cmg[d]["barra_transf"].isin(barras)].to_parquet(DESTINO / "raw/cmg-real" / f"{d}.parquet", index=False)
        shutil.copy(ORIGEN / "raw/demanda-neta" / f"{d}.parquet", DESTINO / "raw/demanda-neta" / f"{d}.parquet")

    sel = nodos[nodos["barra"].isin(barras)]
    subestaciones = set(sel["id_subestacion"].dropna().astype(int))
    inf_barras = pd.read_parquet(ORIGEN / "ref" / "infotecnica_barras.parquet")
    ids_barra = set(inf_barras.loc[inf_barras["id_subestacion"].isin(subestaciones), "id"])

    for d in args.dias:
        pron = pd.read_parquet(ORIGEN / "raw/pronostico" / f"{d}.parquet")
        pron = pron[pd.to_numeric(pron["id_barra_info"], errors="coerce").isin(ids_barra)]
        if not pron.empty:
            pron.to_parquet(DESTINO / "raw/pronostico" / f"{d}.parquet", index=False)

    inf_barras[inf_barras["id_subestacion"].isin(subestaciones)].to_parquet(
        DESTINO / "ref/infotecnica_barras.parquet", index=False)
    inf_sub = pd.read_parquet(ORIGEN / "ref" / "infotecnica_subestaciones.parquet")
    inf_sub[inf_sub["id"].isin(subestaciones)].to_parquet(DESTINO / "ref/infotecnica_subestaciones.parquet", index=False)
    sel.to_parquet(DESTINO / "processed/nodos.parquet", index=False)
    coords = pd.read_parquet(ORIGEN / "processed" / "coordenadas_subestaciones.parquet")
    coords[coords["id_subestacion"].isin(subestaciones)].to_parquet(
        DESTINO / "processed/coordenadas_subestaciones.parquet", index=False)

    peso = sum(f.stat().st_size for f in DESTINO.rglob("*") if f.is_file())
    print(f"{len(barras)} barras, {len(args.dias)} días -> {DESTINO.relative_to(RAIZ)} ({peso / 1024:.0f} KB)")
    print("Barras:", ", ".join(barras))


if __name__ == "__main__":
    main()
