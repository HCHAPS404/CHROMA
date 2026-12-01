"""Elige subzonas rurales DENTRO de nuestras ventanas medidas para las demostraciones en vivo.

Criterio: sin casco urbano (Dynamic World «built» de la mitad inferior de la ventana; en las tres es < 8 %), mezcla de bosque y uso agropecuario, y muchos lotes ya leídos por
las personas con «textura fina» y otras clases presentes, para poder comparar el modelo con la referencia humana.
"""
import os
import pathlib
import sys

import numpy as np
import pandas as pd
from pyproj import Transformer

from coca import config
from coca.config import ajustes
from coca.malla import Malla
from coca.modelos import datos as D

sys.stdout.reconfigure(encoding="utf-8")
LADO, PASO = 200, 50  # 2 km de lado
et = D.para_modelo(D.leer_jsonl(pathlib.Path(os.environ.get("COCA_ETIQUETAS", r"C:\datos\pdi-coca\etiquetas\ultimo.jsonl"))))
cons = D.consenso(et)
cons = cons[cons.clase.isin(D.CLASES_ENTRENO)]
filas = []
for v in ("catatumbo_a", "catatumbo_b", "putumayo_a"):
    cfg = config.ventana(v)
    f = next(p for p in (ajustes().cache / v).glob("ctx_*.npz"))
    dw = np.load(f)["dw"].astype("float32")  # trees, crops, grass, shrub, bare, water, built
    obj = pd.read_parquet(ajustes().runs / "c0" / v / "objetos.parquet")
    h = cons[cons.ventana == v].merge(obj[["centro_fila", "centro_col"]], left_on="objeto_id", right_index=True)
    m = Malla.desde_centro(cfg.lon, cfg.lat, cfg.km, cfg.epsg)
    a_geo = Transformer.from_crs(cfg.epsg, 4326, always_xy=True)
    for r0 in range(0, 500 - LADO + 1, PASO):
        for c0 in range(0, 500 - LADO + 1, PASO):
            t = dw[:, r0:r0 + LADO, c0:c0 + LADO]
            lot = h[(h.centro_fila >= r0) & (h.centro_fila < r0 + LADO) & (h.centro_col >= c0) & (h.centro_col < c0 + LADO)]
            cx, cy = m.x0 + (c0 + LADO / 2) * m.res, m.y0 - (r0 + LADO / 2) * m.res
            lon, lat = a_geo.transform(cx, cy)
            filas.append({"ventana": v, "r0": r0, "c0": c0, "lon": round(lon, 5), "lat": round(lat, 5), "built": float(t[6].mean()),
                          "bosque": float(t[0].mean()), "agro": float(t[1:4].sum(0).mean()), "leidos": len(lot),
                          "fina": float((lot.clase == "coca").mean()) if len(lot) else np.nan,
                          "clases": lot.clase.nunique()})
d = pd.DataFrame(filas)
ok = d[(d.built <= d.groupby("ventana").built.transform("median")) & (d.leidos >= 22) & (d.clases >= 3) & d.fina.between(0.25, 0.7)
       & (d.agro >= d.groupby("ventana").agro.transform("median") * 0.9)].copy()
ok["puntaje"] = ok.leidos / 50 - (ok.fina - 0.4).abs() - ok.built * 5
elegidas = []
for v, g in ok.groupby("ventana"):
    usadas = []
    for _, r in g.sort_values("puntaje", ascending=False).iterrows():
        if all(abs(r.r0 - u.r0) >= LADO or abs(r.c0 - u.c0) >= LADO for u in usadas):  # sin solaparse
            usadas.append(r)
        if len(usadas) == 2:
            break
    for k, r in enumerate(usadas, 1):
        elegidas.append({"nombre": f"demo {v.replace('_', ' ')} {k}", "ventana": v, "lon": float(r.lon), "lat": float(r.lat), "km": 2.0,
                         "leidos": int(r.leidos), "fina_humana": round(float(r.fina), 2), "built": round(float(r.built), 3)})
print(pd.DataFrame(elegidas).to_string(index=False))
import json

(ajustes().data / "zonas_demo.json").write_text(json.dumps(elegidas, ensure_ascii=False, indent=1), encoding="utf-8")
