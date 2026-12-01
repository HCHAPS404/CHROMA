"""Región fuera en 4 clases con el modelo lineal regularizado frente a RF, XGBoost y el ensamble (8 ventanas, sin Diego)."""
import pathlib
import sys

from coca.modelos import datos as D
from coca.modelos import robustez as RB

sys.stdout.reconfigure(encoding="utf-8")
et = [e for e in D.leer_jsonl(pathlib.Path(r"C:\datos\pdi-coca\etiquetas\sin_diego.jsonl")) if e.modo == "ciego"]
V = "catatumbo_a,catatumbo_b,putumayo_a,control_a,narino_a,cauca_a,control_b,control_c".split(",")
df = D.conjunto("c0", V, et)
df = df[df["clase"].isin(D.CLASES_ENTRENO)].reset_index(drop=True)
clases = [c for c in D.CLASES_ENTRENO if c in set(df["clase"])]
cols = [c for c in D.columnas() if c in df.columns and c not in D.FAMILIAS["embedding"]]
for nombre, cs in {"sin embedding": cols, "con embedding": [c for c in D.columnas() if c in df.columns]}.items():
    r = RB.loro(df, cs, clases, "c0", tipos=("lr", "rf", "xgb", "ens"))
    for t, m in r["modelos"].items():
        por = " ".join(f"{k[:4]} {x['f1_macro']:.2f}/{x['exactitud']:.2f}(t{x['trivial']:.2f})" for k, x in m["por_region"].items())
        print(f"{nombre:14s} {t:4s} F1 medio {m['f1_macro_medio']:.3f} · exactitud agrupada {m['agrupado']['exactitud']:.3f} · {por}", flush=True)
