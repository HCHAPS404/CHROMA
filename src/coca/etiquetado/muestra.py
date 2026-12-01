"""Muestra estratificada de objetos para fotointerpretación.

Estratos = clase de la capa 1 (parcela estructurada / mosaico) × banda del índice heurístico
(bajo < 0,50 · medio 0,50–0,75 · alto ≥ 0,75): seis estratos por ventana. Asignación casi igual
entre estratos (los estratos raros, como «índice alto», quedan bien representados) y peso de
muestreo w = N_h / n_h guardado por objeto, que exige la estimación de áreas de Olofsson.

El orden de etiquetado («prioridad») intercala los estratos: si el equipo solo alcanza a etiquetar
la mitad, esa mitad sigue siendo estratificada. Un 20 % se marca para doble lectura (kappa).
El índice NO se muestra al anotador: la lectura es ciega al modelo.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import TYPE_CHECKING

from ..config import ajustes

if TYPE_CHECKING:  # el servidor de etiquetado solo usa cargar_todas(): sin dependencias pesadas
    import pandas as pd

BANDAS = [(-1.0, 0.50, "bajo"), (0.50, 0.75, "medio"), (0.75, 2.0, "alto")]


def estratos(df: pd.DataFrame) -> pd.Series:
    import numpy as np
    import pandas as pd

    banda = pd.Series("bajo", index=df.index)
    for lo, hi, nombre in BANDAS:
        banda[(df["indice"] >= lo) & (df["indice"] < hi)] = nombre
    c1 = np.where(df["clase_c1"].str.startswith("Parcela"), "estructurada", "mosaico")
    return pd.Series(c1, index=df.index) + "·" + banda


def asignar(conteos: pd.Series, n: int) -> pd.Series:
    """Asignación casi igual con tope N_h y redistribución del sobrante."""
    import pandas as pd

    n = min(n, int(conteos.sum()))
    asig = pd.Series(0, index=conteos.index)
    restante = n
    activos = conteos[conteos > 0].index.tolist()
    while restante > 0 and activos:
        cuota = max(1, restante // len(activos))
        for h in list(activos):
            dar = min(cuota, conteos[h] - asig[h], restante)
            asig[h] += dar
            restante -= dar
            if asig[h] >= conteos[h]:
                activos.remove(h)
            if restante == 0:
                break
    return asig


def generar(ciclo: str, ventana: str, n: int = 150, frac_doble: float = 0.20, semilla: int = 0, fase: int = 1,
            nucleo: int = 0) -> dict:
    """``fase`` 0 se sirve antes que la 1 (zonas nuevas primero). Los ``nucleo`` lotes de mayor prioridad (intercalados
    entre estratos) los leen TODAS las personas (3 lecturas); el resto, dos."""
    import geopandas as gpd
    import numpy as np
    import pandas as pd

    raiz = ajustes().runs / ciclo / ventana
    df = pd.read_parquet(raiz / "objetos.parquet")
    df["estrato"] = estratos(df)
    conteos = df["estrato"].value_counts().sort_index()
    asig = asignar(conteos, n)
    rng = np.random.default_rng(semilla)

    geo = gpd.read_file(raiz / "vectores" / "objetos.geojson").set_index("id")
    filas = []
    for h, nh in asig.items():
        if nh == 0:
            continue
        ids = rng.choice(df.index[df["estrato"] == h].to_numpy(), size=nh, replace=False)
        for k, i in enumerate(ids):
            g = geo.geometry.loc[int(i)]
            filas.append({
                "ventana": ventana, "ciclo": ciclo, "objeto_id": int(i), "estrato": h,
                "N_h": int(conteos[h]), "n_h": int(nh), "peso": float(conteos[h] / nh),
                # intercalado: posición relativa dentro del estrato + ruido pequeño
                "prioridad": float((k + rng.uniform(0, 0.5)) / nh),
                "bbox": [round(v, 6) for v in g.bounds],
                "area_ha": round(float(df.loc[i, "area_ha"]), 3),
            })
    muestra = pd.DataFrame(filas).sort_values("prioridad").reset_index(drop=True)
    n_doble = int(round(frac_doble * len(muestra)))
    muestra["doble"] = False
    muestra.loc[rng.choice(len(muestra), size=n_doble, replace=False), "doble"] = True
    muestra["fase"] = int(fase)
    muestra["nucleo"] = False
    if nucleo:
        muestra.loc[muestra.index[:nucleo], "nucleo"] = True  # ya está ordenada por prioridad
    muestra["lectores"] = muestra["nucleo"].map({True: 3, False: 2}) if fase == 0 else 0
    salida = {
        "ventana": ventana, "ciclo": ciclo, "n": len(muestra), "n_doble": n_doble, "semilla": semilla, "fase": int(fase),
        "nucleo": int(nucleo),
        "estratos": {h: {"N_h": int(conteos[h]), "n_h": int(asig[h])} for h in conteos.index},
        "objetos": muestra.to_dict(orient="records"),
    }
    (raiz / "muestra.json").write_text(json.dumps(salida, ensure_ascii=False, indent=1), encoding="utf-8")
    return salida


def cargar_todas(ciclo: str) -> list[dict]:
    """Objetos de todas las muestras del ciclo, ordenados por prioridad intercalando ventanas."""
    objetos = []
    for ruta in sorted(Path(ajustes().runs / ciclo).glob("*/muestra.json")):
        objetos.extend(json.loads(ruta.read_text(encoding="utf-8"))["objetos"])
    return sorted(objetos, key=lambda o: (o.get("fase", 1), o["prioridad"], o["ventana"]))
