"""Región fuera con embeddings profundos de la imagen de alta resolución (regresión logística) y combinación con XGBoost.

Uso: python scripts/loro_embeddings.py [--modelo resnet50] [--fuente ruta.jsonl] [--ventanas ...]
"""
from __future__ import annotations

import argparse
import pathlib
import sys

import numpy as np
import pandas as pd
from sklearn.decomposition import PCA
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import f1_score
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

from coca.config import ajustes
from coca.modelos import clasificar as cl
from coca.modelos import datos as D
from coca.modelos import robustez as RB

sys.stdout.reconfigure(encoding="utf-8")
ap = argparse.ArgumentParser()
ap.add_argument("--modelo", default="resnet50")
ap.add_argument("--fuente", default=str(ajustes().data / "etiquetas" / "respaldo_pre_congelado.jsonl"))
ap.add_argument("--ventanas", default="catatumbo_a,catatumbo_b,putumayo_a,control_a")
ap.add_argument("--pca", type=int, default=64)
a = ap.parse_args()

et = [e for e in D.leer_jsonl(pathlib.Path(a.fuente)) if e.modo == "ciego"]
df = D.conjunto("c0", a.ventanas.split(","), et)
df = df[df["clase"].isin(D.CLASES_ENTRENO)].reset_index(drop=True)
emb = pd.read_parquet(ajustes().runs / "c0" / "patrones" / f"emb_hr_{a.modelo}.parquet")
ecols = [c for c in emb.columns if c.startswith("e") and c[1:].isdigit()]
df = df.merge(emb, on=["ventana", "objeto_id"], how="left")
clases = [c for c in D.CLASES_ENTRENO if c in set(df["clase"])]
y = df["clase"].to_numpy()
g = RB.grupo_region(df).to_numpy()
w = df["peso"].to_numpy(dtype=float)
cols = [c for c in D.columnas() if c in df.columns]
P = {k: np.zeros((len(df), len(clases))) for k in ("emb", "xgb", "emb+xgb")}
for r in sorted(set(g)):
    te = g == r
    tr = ~te
    for C in (0.01,):
        lr = make_pipeline(StandardScaler(), PCA(a.pca, random_state=0), LogisticRegression(C=C, max_iter=2000, class_weight="balanced"))
        lr.fit(df.loc[tr, ecols].to_numpy(), y[tr])
        P["emb"][te] = cl._alinear(lr.predict_proba(df.loc[te, ecols].to_numpy()), list(lr.classes_), clases)
    m = cl.Modelo("xgb", cols).fit(df[tr].reset_index(drop=True), y[tr])
    P["xgb"][te] = cl._alinear(m.proba(df[te].reset_index(drop=True)), m.clases, clases)
P["emb+xgb"] = (P["emb"] + P["xgb"]) / 2
print(f"modelo {a.modelo} · PCA {a.pca} · n={len(df)} · regiones {sorted(set(g))}")
for k, p in P.items():
    pred = np.array(clases)[p.argmax(1)]
    f1r = [f1_score(y[g == r], pred[g == r], labels=clases, average="macro", zero_division=0) for r in sorted(set(g))]
    ex = [(y[g == r] == pred[g == r]).mean() for r in sorted(set(g))]
    triv = [pd.Series(y[g == r]).value_counts(normalize=True).max() for r in sorted(set(g))]
    print(f"{k:8s} F1 macro medio {np.mean(f1r):.3f} (por región {[round(x, 3) for x in f1r]}) · exactitud {[round(x, 3) for x in ex]} · trivial {[round(x, 3) for x in triv]}")
