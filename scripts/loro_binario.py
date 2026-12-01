"""Región fuera: ¿se detecta «textura fina» (clase coca) mejor como tarea binaria? AUC, precisión@k y κ frente al techo humano."""
from __future__ import annotations

import pathlib
import sys

import numpy as np
import pandas as pd
from sklearn.metrics import average_precision_score, cohen_kappa_score, roc_auc_score

from coca.config import ajustes
from coca.modelos import clasificar as cl
from coca.modelos import datos as D
from coca.modelos import robustez as RB

sys.stdout.reconfigure(encoding="utf-8")
fuente = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else ajustes().data / "etiquetas" / "respaldo_pre_congelado.jsonl")
ventanas = (sys.argv[2] if len(sys.argv) > 2 else "catatumbo_a,catatumbo_b,putumayo_a,control_a").split(",")
et = [e for e in D.leer_jsonl(fuente) if e.modo == "ciego"]
df = D.conjunto("c0", ventanas, et)
df = df[df["clase"].isin(D.CLASES_ENTRENO)].reset_index(drop=True)
y = (df["clase"] == "coca").to_numpy()
g = RB.grupo_region(df).to_numpy()
cols = [c for c in D.columnas() if c in df.columns]
p = np.zeros(len(df))
for r in sorted(set(g)):
    te = g == r
    m = cl.Modelo("xgb", cols).fit(df[~te].reset_index(drop=True), np.where(y[~te], "coca", "otra"))
    p[te] = m.proba(df[te].reset_index(drop=True))[:, m.clases.index("coca")]
print(f"n={len(df)}  prevalencia textura fina {y.mean():.2f}")
for r in sorted(set(g)):
    te = g == r
    if len(set(y[te])) < 2:
        continue
    print(f"{r:10s} n={te.sum():3d} prev={y[te].mean():.2f}  AUC {roc_auc_score(y[te], p[te]):.3f}  AP {average_precision_score(y[te], p[te]):.3f} (azar {y[te].mean():.2f})")
print(f"agrupado  AUC {roc_auc_score(y, p):.3f}  AP {average_precision_score(y, p):.3f}")
for k in (20, 50, 100):
    o = np.argsort(-p)[:k]
    print(f"precisión@{k}: {y[o].mean():.2f} (base {y.mean():.2f})")
