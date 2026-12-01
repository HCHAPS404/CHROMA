"""Robustez y rigor de la evaluación: región fuera, métricas ponderadas por el diseño de muestreo y precisión en el top-N.

- ``loro``: *leave-one-region-out*. Cada región se predice con un modelo que NO vio ninguna de sus ventanas. Es la medida
  principal de generalización. Los controles se agrupan como una región («control»).
- ``ponderadas``: el muestreo es estratificado (peso = N_h / n_h por lote); las métricas por población usan esos pesos.
- ``precision_top``: del ranking por probabilidad de «textura fina», qué fracción de los N primeros son realmente textura fina
  según la referencia humana (el producto de revisión).
- ``normalizar_por_ventana``: estandarización robusta (mediana/IQR) con TODOS los lotes de cada ventana, no solo los etiquetados.
"""

from __future__ import annotations

import numpy as np
import pandas as pd
from sklearn.metrics import cohen_kappa_score, f1_score

from . import clasificar as cl
from . import datos as D
from . import evaluar as ev

BASE = ("rf", "xgb", "mlp")


def grupo_region(df: pd.DataFrame) -> pd.Series:
    """Región para la partición: las regiones con coca van por separado y todos los controles juntos."""
    return pd.Series(np.where(df["rol"] == "control", "control", df["region"]), index=df.index)


def normalizar_por_ventana(df: pd.DataFrame, ciclo: str, cols: list[str]) -> pd.DataFrame:
    d = df.copy()
    for v in d["ventana"].unique():
        ref = D.objetos(ciclo, v)[cols]
        med = ref.median()
        iqr = (ref.quantile(0.75) - ref.quantile(0.25)).replace(0, np.nan)
        m = d["ventana"] == v
        d.loc[m, cols] = ((d.loc[m, cols] - med) / iqr).clip(-6, 6)
    return d


def ponderadas(y: np.ndarray, pred: np.ndarray, w: np.ndarray, clases: list[str]) -> dict:
    return {"exactitud": float(np.average(y == pred, weights=w)),
            "f1_macro": float(f1_score(y, pred, labels=clases, average="macro", sample_weight=w, zero_division=0))}


def precision_top(es_fina: np.ndarray, score: np.ndarray, ks=(10, 25, 50, 100)) -> list[dict]:
    orden = np.argsort(-score)
    base = float(es_fina.mean())
    out = []
    for k in ks:
        if k <= len(score):
            p = float(es_fina[orden[:k]].mean())
            out.append({"k": k, "precision": p, "base": base, "mejora": p / base if base > 0 else None})
    return out


def _metricas(y, pred, p, clases, w) -> dict:
    m = ev.metricas(y, pred, clases, p)
    out = {"n": int(len(y)), "exactitud": m["exactitud"], "f1_macro": m["f1_macro"], "kappa": m["kappa"],
           "f1_coca": m.get("f1_coca"), "precision_coca": m.get("precision_coca"),
           "exhaustividad_coca": m.get("exhaustividad_coca"),
           "trivial": float(pd.Series(y).value_counts(normalize=True).max()),
           "f1_por_clase": m["f1_por_clase"], "ponderadas": ponderadas(y, pred, w, clases)}
    if len(y) >= 20:
        out["ic95"] = ev.bootstrap(y, pred, clases, n=500)
    return out


def loro(df: pd.DataFrame, cols: list[str], clases: list[str], ciclo: str = "c0", tipos=("rf", "xgb", "ens"),
         normalizar: bool = False, semilla: int = 0) -> dict:
    """Cada región se predice con modelos entrenados sin ella. Devuelve métricas por región y agrupadas."""
    d = normalizar_por_ventana(df, ciclo, cols) if normalizar else df
    d = d.reset_index(drop=True)
    grupos = grupo_region(d)
    y = d["clase"].to_numpy()
    w = d["peso"].to_numpy(dtype=float) if "peso" in d else np.ones(len(d))
    base = (*BASE, "lr") if "lr" in tipos else BASE
    P = {t: np.zeros((len(d), len(clases))) for t in base}
    usadas = set()
    for g in sorted(grupos.unique()):
        te = (grupos == g).to_numpy()
        if te.sum() < 10 or len(set(y[~te])) < 2:
            continue
        usadas.add(g)
        for t in base:
            m = cl.Modelo(t, cols, semilla).fit(d[~te].reset_index(drop=True), y[~te])
            P[t][te] = cl._alinear(m.proba(d[te].reset_index(drop=True)), m.clases, clases)
    P["ens"] = np.mean([P[t] for t in BASE], axis=0)
    res = {"normalizado": normalizar, "regiones": sorted(usadas), "modelos": {}}
    for t in tipos:
        pred = cl._pred(P[t], clases)
        reg = {}
        for g in sorted(usadas):
            te = (grupos == g).to_numpy()
            reg[g] = _metricas(y[te], pred[te], P[t][te], clases, w[te])
        ok = grupos.isin(usadas).to_numpy()
        res["modelos"][t] = {
            "por_region": reg, "agrupado": _metricas(y[ok], pred[ok], P[t][ok], clases, w[ok]),
            "f1_macro_medio": float(np.mean([r["f1_macro"] for r in reg.values()])) if reg else None}
        if "coca" in clases:
            res["modelos"][t]["precision_top"] = precision_top(y[ok] == "coca", P[t][ok][:, clases.index("coca")])
    return res


def evaluar_modelo(modelo, temperatura: float, clases: list[str], df: pd.DataFrame, umbral: float = 0.40) -> dict:
    """Aplica un modelo YA ENTRENADO a lotes etiquetados que no participaron en su entrenamiento."""
    df = df.reset_index(drop=True)
    y = df["clase"].to_numpy()
    w = df["peso"].to_numpy(dtype=float) if "peso" in df else np.ones(len(df))
    p = ev.aplicar_temperatura(cl._alinear(modelo.proba(df), modelo.clases, clases), temperatura)
    pred = cl._pred(p, clases)
    out = {"global": _metricas(y, pred, p, clases, w), "por_ventana": {}, "matriz": ev.matriz(y, pred, clases), "clases": clases}
    for v, g in df.groupby("ventana"):
        i = g.index.to_numpy()
        out["por_ventana"][v] = _metricas(y[i], pred[i], p[i], clases, w[i])
    if "coca" in clases:
        out["precision_top"] = precision_top(y == "coca", p[:, clases.index("coca")])
        es_ctl = (df["rol"] == "control").to_numpy()
        if es_ctl.any():
            marcada = (pred == "coca") & (p.max(axis=1) >= umbral)
            out["control"] = {"n": int(es_ctl.sum()), "humano_fina": int((y[es_ctl] == "coca").sum()),
                              "modelo_fina": int(marcada[es_ctl].sum()),
                              "falsas_alarmas": float((marcada & (y != "coca"))[es_ctl].mean())}
    out["kappa_modelo_humano"] = float(cohen_kappa_score(y, pred, labels=clases))
    return out
