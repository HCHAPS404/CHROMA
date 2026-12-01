"""Calcula los rasgos de correspondencia con plantilla para todos los lotes, los prueba con región fuera y dibuja un ejemplo.

Uso: python scripts/plantilla_rasgos.py [--sin-calcular]
Salida: runs/c0/patrones/plantilla.parquet · runs/c1/plantilla.json · ejemplos/PLANTILLA_EJEMPLO.png (imagen Esri: solo local)
"""
from __future__ import annotations

import argparse
import json
import os
import pathlib
import sys
from concurrent.futures import ProcessPoolExecutor

import geopandas as gpd
import numpy as np
import pandas as pd

from coca.config import ajustes
from coca.ingesta import alta_res as A
from coca.pdi import plantilla as PL

V = "catatumbo_a,catatumbo_b,putumayo_a,control_a,narino_a,cauca_a,control_b,control_c".split(",")


def _uno(a):
    v, i, g, x0, y0, m = a
    try:
        return {"ventana": v, "objeto_id": i, **PL.rasgos(A.cargar(v, i), A.mascara(g, x0, y0), m)}
    except Exception:  # noqa: BLE001
        return {"ventana": v, "objeto_id": i, **dict.fromkeys(PL.COLUMNAS, np.nan)}


def calcular(ruta: pathlib.Path) -> pd.DataFrame:
    meta = pd.read_parquet(ajustes().data / "alta_res" / "meta.parquet")
    tareas = []
    for v in V:
        geo = gpd.read_file(ajustes().runs / "c0" / v / "vectores" / "objetos.geojson").set_index("id")
        m = meta[meta["ventana"] == v].set_index("objeto_id")
        for i, g in geo.geometry.items():
            if int(i) in m.index:
                tareas.append((v, int(i), g, float(m.loc[i, "x0"]), float(m.loc[i, "y0"]), float(m.loc[i, "m_por_px"])))
    print(f"{len(tareas)} lotes", flush=True)
    with ProcessPoolExecutor(4) as ex:
        filas = list(ex.map(_uno, tareas, chunksize=16))
    df = pd.DataFrame(filas)
    df.to_parquet(ruta)
    return df


def figura(df: pd.DataFrame, cons: pd.DataFrame) -> None:
    import cv2
    import matplotlib

    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    meta = pd.read_parquet(ajustes().data / "alta_res" / "meta.parquet").set_index(["ventana", "objeto_id"])
    elegidos = []
    for clase in ("coca", "pasto"):
        c = cons[(cons.clase == clase) & cons.ventana.isin(["cauca_a", "narino_a"])].merge(df, on=["ventana", "objeto_id"])
        if len(c):
            elegidos.append((clase, c.sort_values("pl_dens_ha_r20", ascending=(clase == "pasto")).iloc[len(c) // 8]))
    fig, ax = plt.subplots(2, len(elegidos), figsize=(4.2 * len(elegidos), 8))
    ax = np.atleast_2d(ax).reshape(2, -1)
    for j, (clase, r) in enumerate(elegidos):
        img = A.cargar(r.ventana, int(r.objeto_id))
        gris = cv2.cvtColor(img, cv2.COLOR_RGB2GRAY)
        geo = gpd.read_file(ajustes().runs / "c0" / r.ventana / "vectores" / "objetos.geojson").set_index("id").geometry
        mt = meta.loc[(r.ventana, int(r.objeto_id))]
        mask = A.mascara(geo.loc[int(r.objeto_id)], float(mt.x0), float(mt.y0))
        pts = PL.copas(gris, 2.0, mask)
        ax[0, j].imshow(img)
        ax[0, j].contour(mask, levels=[0.5], colors="#00E5FF", linewidths=1.4)
        ax[0, j].plot(pts[:, 1], pts[:, 0], "o", mfc="none", mec="#FFD400", ms=5, mew=0.9)
        ax[0, j].set_title(f"{r.ventana} #{int(r.objeto_id)} · leído «{'textura fina' if clase == 'coca' else 'abierto liso'}»\n"
                           f"{r.pl_dens_ha_r20:.0f} copas/ha · distancia {r.pl_dist_m_r20:.1f} m", fontsize=9)
        ax[1, j].imshow(np.where(mask, PL.respuesta(gris, 2.0), np.nan), cmap="magma", vmin=-0.2, vmax=0.8)
        ax[1, j].set_title("Correlación con la plantilla dentro del lote (radio 2 px)", fontsize=9)
        for a_ in ax[:, j]:
            a_.axis("off")
    fig.suptitle("Correspondencia con plantilla · imagen © Esri, Maxar, Earthstar Geographics", fontsize=8)
    fig.tight_layout()
    out = ajustes().data / "ejemplos" / "PLANTILLA_EJEMPLO.png"
    fig.savefig(out, dpi=140)
    print("figura →", out)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--sin-calcular", action="store_true")
    a = ap.parse_args()
    sys.stdout.reconfigure(encoding="utf-8")
    from sklearn.metrics import roc_auc_score

    from coca.modelos import clasificar as cl
    from coca.modelos import datos as D
    from coca.modelos import robustez as RB

    ruta = ajustes().runs / "c0" / "patrones" / "plantilla.parquet"
    pl = pd.read_parquet(ruta) if (a.sin_calcular and ruta.exists()) else calcular(ruta)
    et = D.para_modelo(D.leer_jsonl(pathlib.Path(os.environ.get("COCA_ETIQUETAS", r"C:\datos\pdi-coca\etiquetas\ultimo.jsonl"))))
    df = D.conjunto("c0", V, et)
    df = df[df["clase"].isin(D.CLASES_ENTRENO)].merge(pl, on=["ventana", "objeto_id"], how="left").reset_index(drop=True)
    clases = [c for c in D.CLASES_ENTRENO if c in set(df["clase"])]
    base = [c for c in D.columnas() if c in df.columns]
    y = (df["clase"] == "coca").to_numpy()
    g = RB.grupo_region(df).to_numpy()
    sal = {"n": int(len(df)), "auc_univariado": {}, "binaria": {}, "cuatro_clases": {}}
    print("\nAUC de cada rasgo de plantilla por sí solo (media entre ventanas con ambas clases):")
    for c in PL.COLUMNAS:
        aucs = []
        for v in V:
            m = (df["ventana"] == v).to_numpy() & df[c].notna().to_numpy()
            if m.sum() >= 30 and 0 < y[m].sum() < m.sum():
                aucs.append(roc_auc_score(y[m], df.loc[m, c]))
        sal["auc_univariado"][c] = float(np.mean(aucs)) if aucs else None
        print(f"  {c:16s} {np.mean(aucs):.3f}  ({len(aucs)} ventanas)")
    for nombre, cols in {"base": base, "base + plantilla": base + PL.COLUMNAS, "solo plantilla": PL.COLUMNAS}.items():
        aucs = []
        for r in sorted(set(g)):
            te = g == r
            if len(set(y[te])) < 2:
                continue
            mo = cl.Modelo("xgb", cols).fit(df[~te].reset_index(drop=True), np.where(y[~te], "coca", "otra"))
            aucs.append(roc_auc_score(y[te], mo.proba(df[te].reset_index(drop=True))[:, mo.clases.index("coca")]))
        sal["binaria"][nombre] = float(np.mean(aucs))
        lo = RB.loro(df, cols, clases, "c0", tipos=("rf", "xgb"))
        sal["cuatro_clases"][nombre] = {t: m["f1_macro_medio"] for t, m in lo["modelos"].items()}
        print(f"{nombre:18s} AUC binario (XGB) {np.mean(aucs):.3f} · F1 4 clases " + " ".join(f"{t} {m['f1_macro_medio']:.3f}" for t, m in lo["modelos"].items()), flush=True)
    (ajustes().runs / "c1").mkdir(parents=True, exist_ok=True)
    (ajustes().runs / "c1" / "plantilla.json").write_text(json.dumps(sal, ensure_ascii=False, indent=1), encoding="utf-8")
    try:
        figura(pl, D.consenso(et))
    except Exception as exc:  # noqa: BLE001
        print("figura no generada:", exc)
