"""Rasgos estables entre regiones y curva de aprendizaje, con región fuera y selección SOLO con las regiones de entrenamiento.

Idea: un rasgo que separa «textura fina» del resto con el mismo signo en casi todas las ventanas de entrenamiento es más
probable que sea una propiedad de la imagen que un artefacto de una región. Se seleccionan esos rasgos (sin mirar la región de
prueba) y se ajusta un modelo lineal pequeño e interpretable. También: ¿cuánto sube el resultado al aumentar las etiquetas?
"""
from __future__ import annotations

import pathlib
import sys

import numpy as np
import pandas as pd
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import roc_auc_score
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

from coca.modelos import clasificar as cl
from coca.modelos import datos as D
from coca.modelos import robustez as RB

sys.stdout.reconfigure(encoding="utf-8")
et = [e for e in D.leer_jsonl(pathlib.Path(r"C:\datos\pdi-coca\etiquetas\ultimo.jsonl")) if e.modo == "ciego"]
V = "catatumbo_a,catatumbo_b,putumayo_a,control_a,narino_a,cauca_a,control_b,control_c".split(",")
df = D.conjunto("c0", V, et)
df = df[df["clase"].isin(D.CLASES_ENTRENO)].reset_index(drop=True)
cols = [c for c in D.columnas() if c in df.columns and c not in D.FAMILIAS["embedding"]]
y = (df["clase"] == "coca").to_numpy()
g = RB.grupo_region(df).to_numpy()
ven = df["ventana"].to_numpy()
X = df[cols].to_numpy(dtype=float)
print(f"n={len(df)} lotes · {len(cols)} rasgos (sin embedding) · prevalencia textura fina {y.mean():.2f}")


def auc_ventana(Xtr, ytr, vtr):
    """AUC por rasgo y ventana (filas = ventanas válidas)."""
    filas = []
    for v in sorted(set(vtr)):
        m = vtr == v
        if m.sum() >= 30 and 0 < ytr[m].sum() < m.sum():
            a = []
            for j in range(Xtr.shape[1]):
                x = Xtr[m, j]
                ok = ~np.isnan(x)
                a.append(roc_auc_score(ytr[m][ok], x[ok]) if ok.sum() > 20 and len(set(ytr[m][ok])) == 2 and np.nanstd(x[ok]) > 0 else 0.5)
            filas.append(a)
    return np.array(filas)


def estables(Xtr, ytr, vtr, k=15, margen=0.08):
    A = auc_ventana(Xtr, ytr, vtr)
    if len(A) < 3:
        return []
    firme = np.minimum(np.abs(A - 0.5).min(axis=0), 1) * (np.sign(A - 0.5).min(axis=0) == np.sign(A - 0.5).max(axis=0))
    # mismo signo en TODAS las ventanas de entrenamiento; se ordena por la menor desviación respecto de 0,5
    orden = np.argsort(-firme)
    return [j for j in orden[:k] if firme[j] >= margen * 0.5]


res = {"estables_lr": [], "xgb_todo": [], "lr_todo": []}
elegidos = {}
for r in sorted(set(g)):
    te, tr = g == r, g != r
    if len(set(y[te])) < 2:
        continue
    j = estables(X[tr], y[tr], ven[tr])
    elegidos[r] = [cols[i] for i in j]
    if len(j) >= 3:
        lr = make_pipeline(SimpleImputer(strategy="median"), StandardScaler(), LogisticRegression(C=0.3, max_iter=2000, class_weight="balanced"))
        lr.fit(X[tr][:, j], y[tr])
        res["estables_lr"].append((r, roc_auc_score(y[te], lr.predict_proba(X[te][:, j])[:, 1]), len(j)))
    m = cl.Modelo("xgb", cols).fit(df[tr].reset_index(drop=True), np.where(y[tr], "coca", "otra"))
    p = m.proba(df[te].reset_index(drop=True))[:, m.clases.index("coca")]
    res["xgb_todo"].append((r, roc_auc_score(y[te], p), len(cols)))
    lr2 = make_pipeline(SimpleImputer(strategy="median"), StandardScaler(), LogisticRegression(C=0.01, max_iter=3000, class_weight="balanced"))
    lr2.fit(X[tr], y[tr])
    res["lr_todo"].append((r, roc_auc_score(y[te], lr2.predict_proba(X[te])[:, 1]), len(cols)))
print("\nAUC «textura fina» con región fuera (0,5 = azar):")
print(f"{'región':12s} {'estables+LR':>12s} {'XGB todo':>10s} {'LR todo':>9s}")
regs = [a[0] for a in res["xgb_todo"]]
for r in regs:
    f = lambda k: next((f"{a[1]:.3f}" for a in res[k] if a[0] == r), "  n/d")
    print(f"{r:12s} {f('estables_lr'):>12s} {f('xgb_todo'):>10s} {f('lr_todo'):>9s}")
for k, nom in (("estables_lr", "estables+LR"), ("xgb_todo", "XGB todo"), ("lr_todo", "LR todo")):
    print(f"media {nom:12s} {np.mean([a[1] for a in res[k]]):.3f}")
print("\nRasgos elegidos de forma estable (primeras regiones):")
cuenta = pd.Series([c for v in elegidos.values() for c in v]).value_counts()
print(cuenta.head(12).to_string())

print("\nCurva de aprendizaje (XGB, AUC medio con región fuera) según la fracción de etiquetas de entrenamiento:")
rng = np.random.default_rng(0)
curva: dict[float, float] = {}
for frac in (0.25, 0.5, 0.75, 1.0):
    aucs = []
    for r in regs:
        te, tr = g == r, np.flatnonzero(g != r)
        for rep in range(3 if frac < 1 else 1):
            s = rng.choice(tr, size=int(len(tr) * frac), replace=False) if frac < 1 else tr
            if len(set(y[s])) < 2:
                continue
            m = cl.Modelo("xgb", cols, rep).fit(df.iloc[s].reset_index(drop=True), np.where(y[s], "coca", "otra"))
            aucs.append(roc_auc_score(y[te], m.proba(df[te].reset_index(drop=True))[:, m.clases.index("coca")]))
    curva[frac] = float(np.mean(aucs))
    print(f"  {int(frac * 100):3d}% de las etiquetas (≈{int(frac * (g != g[0]).sum())} lotes): AUC {np.mean(aucs):.3f}", flush=True)

import json

(__import__("coca.config", fromlist=["ajustes"]).ajustes().runs / "c1").mkdir(parents=True, exist_ok=True)
salida = {
    "n_lotes": int(len(df)), "n_rasgos": len(cols), "prevalencia": float(y.mean()),
    "auc_por_region": {r: {k: next((float(a[1]) for a in res[k] if a[0] == r), None) for k in res} for r in regs},
    "auc_medio": {k: float(np.mean([a[1] for a in res[k]])) for k in res},
    "rasgos_estables": {k: int(v) for k, v in cuenta.head(12).items()},
    "curva_aprendizaje": [{"fraccion": k, "n_lotes": int(k * (g != g[0]).sum()), "auc": v} for k, v in curva.items()],
}
(__import__("coca.config", fromlist=["ajustes"]).ajustes().runs / "c1" / "binaria.json").write_text(
    json.dumps(salida, ensure_ascii=False, indent=1), encoding="utf-8")
