"""Región fuera por familias de rasgos: ¿qué aporta cada una al pasar a una región nunca vista?

Uso: python scripts/loro_familias.py [--fuente ruta.jsonl] [--ventanas a,b,c]
"""
from __future__ import annotations

import argparse
import json
import sys

from coca.config import ajustes
from coca.modelos import datos as D
from coca.modelos import robustez as RB

ap = argparse.ArgumentParser()
ap.add_argument("--fuente", default=str(ajustes().data / "etiquetas" / "respaldo_pre_congelado.jsonl"))
ap.add_argument("--ventanas", default="catatumbo_a,catatumbo_b,putumayo_a,control_a")
ap.add_argument("--salida", default=None)
a = ap.parse_args()
sys.stdout.reconfigure(encoding="utf-8")

et = [e for e in D.leer_jsonl(__import__("pathlib").Path(a.fuente)) if e.modo == "ciego"]
df = D.conjunto("c0", a.ventanas.split(","), et)
df = df[df["clase"].isin(D.CLASES_ENTRENO)].reset_index(drop=True)
clases = [c for c in D.CLASES_ENTRENO if c in set(df["clase"])]
todas = [f for f in D.FAMILIAS if f != "fenologia_t"]
conjuntos = {
    "todas (sin fenología nueva)": todas,
    "todas + fenología nueva": [*todas, "fenologia_t"],
    "sin embedding": [f for f in todas if f != "embedding"],
    "sin embedding + fenología": [*[f for f in todas if f != "embedding"], "fenologia_t"],
    "solo fenología nueva": ["fenologia_t"],
    "solo textura_hr": ["textura_hr"],
    "solo espectral+radar+fenología": ["espectral", "radar", "fenologia", "fenologia_t"],
}
res = {}
for nombre, fams in conjuntos.items():
    cols = [c for c in D.columnas(fams) if c in df.columns]
    r = RB.loro(df, cols, clases, "c0", tipos=("rf", "xgb"))
    res[nombre] = {t: {"f1_macro_medio": m["f1_macro_medio"], "agrupado": m["agrupado"]["f1_macro"],
                       "exactitud": m["agrupado"]["exactitud"], "trivial": m["agrupado"]["trivial"]}
                   for t, m in r["modelos"].items()}
    print(f"{nombre:38s} n_rasgos={len(cols):3d} " + " | ".join(
        f"{t}: F1 {v['f1_macro_medio']:.3f} (agr {v['agrupado']:.3f}, exact {v['exactitud']:.3f})" for t, v in res[nombre].items()), flush=True)
if a.salida:
    open(a.salida, "w", encoding="utf-8").write(json.dumps(res, ensure_ascii=False, indent=1))
