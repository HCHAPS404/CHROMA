"""Validación anidada por bloques espaciales: una estimación sin sesgo de selección.

Problema que resuelve: en E1 se prueban varios modelos sobre los MISMOS pliegues y se reporta el mejor; esa cifra es algo
optimista porque el modelo se eligió mirando el resultado. Aquí, en cada pliegue externo:
  1. con SOLO los datos de entrenamiento se evalúa cada candidato (rf, xgb, mlp, ensamble) en una validación interna
     por bloques y se elige el de mayor F1 macro;
  2. el elegido se entrena con todo el entrenamiento y se evalúa en el pliegue externo, que no participó en la elección.
Las predicciones externas de todos los pliegues se juntan y de ahí salen las métricas honestas.

Además se repite con bloques de 1 km y de 2,5 km: lotes vecinos están correlacionados espacialmente, así que bloques más
grandes dan una estimación más conservadora (menos fuga entre entrenamiento y prueba).
"""

from __future__ import annotations

import json
from collections import Counter

import numpy as np
import pandas as pd
from scipy.stats import binomtest
from sklearn.model_selection import GroupKFold

from ..config import ajustes
from . import clasificar as cl
from . import evaluar as ev

CANDIDATOS = ("rf", "xgb", "mlp", "ens")
BASE = ("rf", "xgb", "mlp")


def con_bloques(df: pd.DataFrame, px: int) -> pd.DataFrame:
    d = df.copy()
    d["bloque"] = (d["ventana"] + ":" + (d["centro_fila"] // px).astype(int).astype(str) + "-"
                   + (d["centro_col"] // px).astype(int).astype(str))
    return d


def _probas(tr: pd.DataFrame, te: pd.DataFrame, cols: list[str], clases: list[str], semilla: int) -> dict[str, np.ndarray]:
    """Ajusta rf, xgb y mlp con ``tr``, predice ``te`` y arma el ensamble promediando."""
    y = tr["clase"].to_numpy()
    out = {}
    for t in BASE:
        m = cl.Modelo(t, cols, semilla).fit(tr, y)
        out[t] = cl._alinear(m.proba(te), m.clases, clases)
    out["ens"] = np.mean([out[t] for t in BASE], axis=0)
    return out


def validar(df: pd.DataFrame, cols: list[str], clases: list[str], px_bloque: int = 100, k_ext: int = 5,
            k_int: int = 3, semilla: int = 0) -> dict:
    d = con_bloques(df, px_bloque).reset_index(drop=True)
    y = d["clase"].to_numpy()
    n = len(d)
    k_ext = min(k_ext, d["bloque"].nunique())
    p_ext = {c: np.zeros((n, len(clases))) for c in CANDIDATOS}     # todos los candidatos, mismos pliegues externos
    p_anid = np.zeros((n, len(clases)))                              # el elegido DENTRO de cada pliegue
    elegidos: list[str] = []
    for tr, te in GroupKFold(n_splits=k_ext).split(d, y, d["bloque"]):
        dtr, dte = d.iloc[tr].reset_index(drop=True), d.iloc[te].reset_index(drop=True)
        # --- selección interna (solo con datos de entrenamiento)
        k_i = min(k_int, dtr["bloque"].nunique())
        oof = {t: cl.fuera_de_pliegue(t, dtr, cols, clases, k=k_i, semilla=semilla) for t in BASE}
        oof["ens"] = np.mean([oof[t] for t in BASE], axis=0)
        ytr = dtr["clase"].to_numpy()
        punt = {t: ev.metricas(ytr, cl._pred(oof[t], clases), clases)["f1_macro"] for t in CANDIDATOS}
        elegido = max(punt, key=punt.get)
        elegidos.append(elegido)
        # --- evaluación externa: todos los candidatos con el mismo pliegue
        pe = _probas(dtr, dte, cols, clases, semilla)
        for t in CANDIDATOS:
            p_ext[t][te] = pe[t]
        p_anid[te] = pe[elegido]
    pred = cl._pred(p_anid, clases)
    met = ev.metricas(y, pred, clases, p_anid)
    ic = ev.bootstrap(y, pred, clases)
    triv = pd.Series(y).value_counts(normalize=True).max()
    aciertos = int((pred == y).sum())
    por_candidato = {t: ev.metricas(y, cl._pred(p_ext[t], clases), clases)["f1_macro"] for t in CANDIDATOS}
    mejor_c = max(por_candidato, key=por_candidato.get)
    return {
        "bloque_px": px_bloque, "bloque_km": px_bloque / 100, "n": n, "pliegues_externos": k_ext, "grupos": int(d["bloque"].nunique()),
        "anidada": {"exactitud": met["exactitud"], "f1_macro": met["f1_macro"], "kappa": met["kappa"],
                    "f1_por_clase": met["f1_por_clase"], "ic95_f1_macro": ic["f1_macro"],
                    "ic95_exactitud": [float(x) for x in _wilson(aciertos, n)]},
        "no_anidada_mejor_de_4": {"modelo": mejor_c, "f1_macro": por_candidato[mejor_c], "por_candidato": por_candidato},
        "sesgo_de_seleccion_f1": por_candidato[mejor_c] - met["f1_macro"],
        "referencia_trivial": float(triv), "azar": 1 / len(clases),
        "p_vs_trivial": float(binomtest(aciertos, n, triv, alternative="greater").pvalue),
        "modelos_elegidos_por_pliegue": dict(Counter(elegidos)),
    }


def _wilson(a: int, n: int, z: float = 1.96) -> tuple[float, float]:
    p = a / n
    d = 1 + z * z / n
    c = (p + z * z / (2 * n)) / d
    h = z * np.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d
    return max(c - h, 0.0), min(c + h, 1.0)


def adicionales(df: pd.DataFrame, cols: list[str], clases: list[str], res: dict) -> dict:
    """Pruebas de significancia y peso por familia, calculados desde los artefactos y las etiquetas.

    - heuristico: ¿el índice del ciclo 0 supera a decir siempre la clase más frecuente?
    - e2: ¿el modelo supera a lo trivial en una región que no vio? (exactitud de E2 frente a la clase más frecuente de esa región)
    - control: textura fina en las ventanas con coca frente al control (prueba exacta de Fisher)
    - familias: peso de cada familia de rasgos en un bosque aleatorio con todos los rasgos
    """
    from scipy.stats import fisher_exact
    from sklearn.ensemble import RandomForestClassifier
    from sklearn.impute import SimpleImputer
    from sklearn.pipeline import make_pipeline

    from . import datos as D

    out: dict = {}
    reglas = next(m for m in res["modelos"] if m["id"] == "reglas")
    M = np.array(reglas["matriz"])
    n, ac = int(M.sum()), int(np.trace(M))
    triv = float(M.sum(axis=1).max() / n)
    out["heuristico"] = {"n": n, "exactitud": ac / n, "referencia_trivial": triv,
                         "p_vs_trivial": float(binomtest(ac, n, triv, alternative="greater").pvalue)}
    e2 = []
    for g in res["generalizacion"]:
        lote = df[df["region"] == g["prueba"]]
        if lote.empty:
            continue
        triv_r = float(lote["clase"].value_counts(normalize=True).max())
        k = int(round(g["metricas"]["exactitud"] * g["n_prueba"]))
        e2.append({"region": g["prueba"], "n": g["n_prueba"], "exactitud": g["metricas"]["exactitud"],
                   "f1_macro": g["metricas"]["f1_macro"], "referencia_trivial": triv_r,
                   "p_vs_trivial": float(binomtest(k, g["n_prueba"], triv_r, alternative="greater").pvalue)})
    out["e2"] = e2
    con_coca, ctl = df[df["rol"] == "coca"], df[df["rol"] == "control"]
    a, b = int((con_coca["clase"] == "coca").sum()), int((ctl["clase"] == "coca").sum())
    odds, p = fisher_exact([[a, len(con_coca) - a], [b, len(ctl) - b]])
    out["control"] = {"coca": [a, len(con_coca)], "control": [b, len(ctl)], "razon_momios": float(odds), "p_fisher": float(p)}
    fam = {c: f for f, cs in D.FAMILIAS.items() for c in cs}
    rf = make_pipeline(SimpleImputer(strategy="median"), RandomForestClassifier(
        500, class_weight="balanced", min_samples_leaf=2, random_state=0, n_jobs=3)).fit(df[cols].to_numpy(dtype=float), df["clase"])
    imp = rf[-1].feature_importances_
    t = pd.DataFrame({"fam": [fam[c] for c in cols], "imp": imp}).groupby("fam").agg(n=("imp", "size"), peso=("imp", "sum"))
    out["familias"] = [{"familia": f, "n": int(r.n), "peso": float(r.peso)} for f, r in t.sort_values("peso", ascending=False).iterrows()]
    out["peso_no_pdi"] = float(t.loc["embedding", "peso"]) if "embedding" in t.index else 0.0
    return out


def guardar(ciclo: str, validaciones: list[dict], extra: dict | None = None) -> None:
    ruta = ajustes().runs / ciclo / "modelos" / "anidada.json"
    ruta.write_text(json.dumps({"validaciones": validaciones, **(extra or {})}, ensure_ascii=False, indent=1), encoding="utf-8")


def cargar_validaciones(ciclo: str) -> list[dict]:
    ruta = ajustes().runs / ciclo / "modelos" / "anidada.json"
    if not ruta.exists():
        return []
    d = json.loads(ruta.read_text(encoding="utf-8"))
    return d if isinstance(d, list) else d.get("validaciones", [])
