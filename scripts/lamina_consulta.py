"""Lámina de una consulta (coca analizar): lotes con mayor y menor probabilidad de «textura fina». Imagen Esri: solo local."""
import sys

import geopandas as gpd
import matplotlib
import numpy as np
import pandas as pd

matplotlib.use("Agg")
import matplotlib.pyplot as plt

from coca.config import ajustes
from coca.ingesta import alta_res as A

v = sys.argv[1] if len(sys.argv) > 1 else "ad_prueba_valle_del_guamuez"
ciclo = sys.argv[2] if len(sys.argv) > 2 else "adhoc_v0"
df = pd.read_parquet(ajustes().runs / ciclo / v / "objetos.parquet").sort_values("prob_coca")
geo = gpd.read_file(ajustes().runs / ciclo / v / "vectores" / "objetos.geojson").set_index("id").geometry
meta = pd.read_parquet(ajustes().data / "alta_res" / "meta.parquet")
meta = meta[meta.ventana == v].set_index("objeto_id")
sel = [("Mayor probabilidad de textura fina", df.tail(8).iloc[::-1]), ("Menor probabilidad", df.head(4))]
fig, axs = plt.subplots(3, 4, figsize=(13, 10.4))
filas = list(sel[0][1].iterrows())[:8] + list(sel[1][1].iterrows())
for k, (ax, (i, r)) in enumerate(zip(axs.ravel(), filas, strict=False)):
    mt = meta.loc[i]
    img = A.cargar(v, int(i))
    mask = A.mascara(geo.loc[i], float(mt.x0), float(mt.y0))
    ax.imshow(img)
    ax.contour(mask, levels=[0.5], colors="#00E5FF", linewidths=1.3)
    ys, xs = np.where(mask)
    if len(ys):
        m = 30
        ax.set_xlim(max(xs.min() - m, 0), min(xs.max() + m, img.shape[1]))
        ax.set_ylim(min(ys.max() + m, img.shape[0]), max(ys.min() - m, 0))
    ax.set_title(f"#{int(i)} · P(fina) {r.prob_coca:.2f} · {r.area_ha:.1f} ha\nmodelo: {r.clase_modelo}", fontsize=9, color="#b00020" if k < 8 else "#1b5e20")
    ax.axis("off")
fig.suptitle(f"{v} · arriba y centro: mayor P(textura fina) · última fila: menor — imagen © Esri, Maxar, Earthstar Geographics", fontsize=9)
fig.tight_layout()
out = ajustes().data / "ejemplos" / f"CONSULTA_{v}.png"
fig.savefig(out, dpi=120)
print(out)
