"""Métricas, calibración por temperatura, intervalos por remuestreo y estimación de áreas."""

from __future__ import annotations

import numpy as np
import pandas as pd
from scipy.optimize import minimize_scalar
from sklearn.metrics import cohen_kappa_score, confusion_matrix, f1_score, precision_score, recall_score


def metricas(y: np.ndarray, pred: np.ndarray, clases: list[str], prob: np.ndarray | None = None) -> dict:
    out = {
        "exactitud": float((y == pred).mean()),
        "f1_macro": float(f1_score(y, pred, labels=clases, average="macro", zero_division=0)),
        "kappa": float(cohen_kappa_score(y, pred, labels=clases)),
        "f1_por_clase": {c: float(v) for c, v in zip(clases, f1_score(y, pred, labels=clases, average=None,
                                                                       zero_division=0), strict=True)},
    }
    if "coca" in clases:
        yb, pb = (y == "coca"), (pred == "coca")
        inter, union = (yb & pb).sum(), (yb | pb).sum()
        out.update({
            "f1_coca": float(f1_score(yb, pb, zero_division=0)),
            "precision_coca": float(precision_score(yb, pb, zero_division=0)),
            "exhaustividad_coca": float(recall_score(yb, pb, zero_division=0)),
            "iou_coca": float(inter / union) if union else 0.0,
            "dice_coca": float(2 * inter / (yb.sum() + pb.sum())) if (yb.sum() + pb.sum()) else 0.0,
        })
    if prob is not None:
        out["ece"] = ece(y, prob, clases)
    return out


def matriz(y, pred, clases) -> list[list[int]]:
    return confusion_matrix(y, pred, labels=clases).tolist()


def ece(y: np.ndarray, prob: np.ndarray, clases: list[str], bins: int = 10) -> float:
    """Error de calibración esperado sobre la confianza máxima."""
    conf = prob.max(axis=1)
    acierto = np.array(clases)[prob.argmax(axis=1)] == y
    bordes = np.linspace(0, 1, bins + 1)
    e = 0.0
    for lo, hi in zip(bordes[:-1], bordes[1:], strict=True):
        sel = (conf > lo) & (conf <= hi)
        if sel.any():
            e += sel.mean() * abs(acierto[sel].mean() - conf[sel].mean())
    return float(e)


def curva_calibracion(y, prob, clases, bins: int = 10) -> list[dict]:
    conf = prob.max(axis=1)
    acierto = np.array(clases)[prob.argmax(axis=1)] == y
    out = []
    for lo, hi in zip(np.linspace(0, 1, bins + 1)[:-1], np.linspace(0, 1, bins + 1)[1:], strict=True):
        sel = (conf > lo) & (conf <= hi)
        if sel.sum() >= 3:
            out.append({"confianza": float(conf[sel].mean()), "exactitud": float(acierto[sel].mean()), "n": int(sel.sum())})
    return out


def temperatura(y: np.ndarray, prob: np.ndarray, clases: list[str]) -> float:
    """T que minimiza la log-verosimilitud negativa de softmax(log p / T) (escalado de temperatura)."""
    idx = np.array([clases.index(c) for c in y])
    logp = np.log(np.clip(prob, 1e-9, 1))

    def nll(t):
        z = logp / t
        z = z - z.max(axis=1, keepdims=True)
        lp = z - np.log(np.exp(z).sum(axis=1, keepdims=True))
        return -lp[np.arange(len(idx)), idx].mean()

    return float(minimize_scalar(nll, bounds=(0.2, 10), method="bounded").x)


def aplicar_temperatura(prob: np.ndarray, t: float) -> np.ndarray:
    z = np.log(np.clip(prob, 1e-9, 1)) / t
    z = z - z.max(axis=1, keepdims=True)
    e = np.exp(z)
    return e / e.sum(axis=1, keepdims=True)


def cobertura_exactitud(y, prob, clases) -> list[dict]:
    """Al subir el umbral de «incierto», baja la cobertura y sube la exactitud de lo que sí se decide."""
    conf = prob.max(axis=1)
    pred = np.array(clases)[prob.argmax(axis=1)]
    out = []
    for t in np.linspace(0.3, 0.9, 13):
        sel = conf >= t
        if sel.sum() >= 5:
            out.append({"umbral": round(float(t), 3), "cobertura": float(sel.mean()),
                        "exactitud": float((pred[sel] == y[sel]).mean())})
    return out


def bootstrap(y, pred, clases, n: int = 1000, semilla: int = 0) -> dict:
    rng = np.random.default_rng(semilla)
    f_macro, f_coca = [], []
    for _ in range(n):
        i = rng.integers(0, len(y), len(y))
        f_macro.append(f1_score(y[i], pred[i], labels=clases, average="macro", zero_division=0))
        if "coca" in clases:
            f_coca.append(f1_score(y[i] == "coca", pred[i] == "coca", zero_division=0))
    out = {"f1_macro": [float(np.percentile(f_macro, 2.5)), float(np.percentile(f_macro, 97.5))]}
    if f_coca:
        out["f1_coca"] = [float(np.percentile(f_coca, 2.5)), float(np.percentile(f_coca, 97.5))]
    return out


def area_estratificada(df: pd.DataFrame, clase: str = "coca", z: float = 1.96) -> dict:
    """Área de la clase de REFERENCIA por estimador estratificado (diseño de la muestra).

    Para cada estrato h: ŷ_h = media de (𝟙[clase]·área) entre los objetos etiquetados del estrato.
    Â = Σ_h N_h·ŷ_h;  Var(Â) = Σ_h N_h²·(1 − n_h/N_h)·s_h²/n_h.  IC 95 % = Â ± 1,96·√Var.
    Es el principio de Olofsson et al. (2014): el área se estima con la referencia y el diseño
    muestral, no contando píxeles del mapa.
    """
    total, var = 0.0, 0.0
    for _, g in df.groupby("estrato"):
        n_h = len(g)
        N_h = int(g["N_h"].iloc[0])
        v = ((g["clase"] == clase) * g["area_ha"]).to_numpy(dtype=float)
        total += N_h * v.mean()
        if n_h > 1:
            var += N_h ** 2 * (1 - n_h / N_h) * v.var(ddof=1) / n_h
    se = float(np.sqrt(var))
    return {"ha": float(total), "ic95": [float(max(total - z * se, 0)), float(total + z * se)], "ee": se,
            "n": int(len(df))}
