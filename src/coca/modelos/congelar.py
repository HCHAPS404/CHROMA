"""Modelo congelado y prueba externa.

``congelar`` entrena el ensamble (RF + XGBoost + MLP) SOLO con las etiquetas de las ventanas indicadas y hasta una fecha de
corte, calibra su temperatura con validación por bloques y lo guarda en disco junto con los metadatos y una copia de las
etiquetas usadas. ``prueba_externa`` lo aplica a ventanas que no participaron en el entrenamiento y mide el acierto contra las
etiquetas humanas a ciegas: son los datos de PRUEBA; las ventanas de entrenamiento son los datos de AJUSTE.
"""

from __future__ import annotations

import hashlib
import json
from datetime import datetime
from pathlib import Path

import joblib
import numpy as np
import pandas as pd

from ..config import ajustes
from . import clasificar as cl
from . import datos as D
from . import evaluar as ev
from . import robustez as rb


def carpeta() -> Path:
    c = ajustes().data / "modelos"
    c.mkdir(parents=True, exist_ok=True)
    return c


def congelar(nombre: str, etiquetas: list, ventanas: list[str], origen: str = "c0", corte: str | None = None) -> dict:
    et = [e for e in etiquetas if e.modo == "ciego" and e.ventana in ventanas]
    if corte:
        et = [e for e in et if e.creado <= corte]
    df = D.conjunto(origen, ventanas, et)
    df = df[df["clase"].isin(D.CLASES_ENTRENO)].reset_index(drop=True)
    clases = [c for c in D.CLASES_ENTRENO if c in set(df["clase"])]
    cols = [c for c in D.columnas() if c in df.columns]
    y = df["clase"].to_numpy()
    oof = [cl.fuera_de_pliegue(t, df, cols, clases) for t in rb.BASE]
    p_ens = np.mean(oof, axis=0)
    temperatura = float(ev.temperatura(y, p_ens, clases))
    modelo = cl.Modelo("ens", cols).fit(df, y)
    instantanea = "\n".join(e.model_dump_json() for e in sorted(et, key=lambda e: e.creado))
    meta = {"nombre": nombre, "creado": datetime.now().isoformat(timespec="seconds"), "corte": corte,
            "ventanas_entrenamiento": ventanas, "n_etiquetas": len(et), "n_lotes": len(df), "clases": clases,
            "n_rasgos": len(cols), "temperatura": temperatura, "umbral_incierto": cl.UMBRAL_INCIERTO,
            "modelo": "ensamble RF + XGBoost + MLP",
            "huella_etiquetas": hashlib.sha256(instantanea.encode("utf-8")).hexdigest()[:16],
            "cv_bloques_f1_macro": ev.metricas(y, cl._pred(p_ens, clases), clases)["f1_macro"],
            "por_clase": {k: int(v) for k, v in pd.Series(y).value_counts().items()}}
    joblib.dump({"modelo": modelo, "temperatura": temperatura, "clases": clases, "cols": cols, "meta": meta},
                carpeta() / f"{nombre}.joblib")
    (carpeta() / f"{nombre}.json").write_text(json.dumps(meta, ensure_ascii=False, indent=1), encoding="utf-8")
    (carpeta() / f"{nombre}_etiquetas.jsonl").write_text(instantanea, encoding="utf-8")
    return meta


def cargar(nombre: str) -> dict:
    return joblib.load(carpeta() / f"{nombre}.joblib")


def prueba_externa(nombre: str, etiquetas: list, ventanas: list[str], origen: str = "c0") -> dict:
    m = cargar(nombre)
    if set(ventanas) & set(m["meta"]["ventanas_entrenamiento"]):
        raise ValueError("La prueba externa exige ventanas que NO participaron en el entrenamiento")
    et = [e for e in etiquetas if e.modo == "ciego" and e.ventana in ventanas]
    df = D.conjunto(origen, ventanas, et)
    df = df[df["clase"].isin(m["clases"])].reset_index(drop=True)
    r = rb.evaluar_modelo(m["modelo"], m["temperatura"], m["clases"], df, m["meta"]["umbral_incierto"])
    r.update({"modelo": m["meta"], "n_etiquetas_prueba": len(et), "ventanas_prueba": ventanas,
              "referencia": "etiquetas humanas a ciegas; ninguna participó en el entrenamiento del modelo congelado"})
    return r
