"""Textura por objeto con la matriz de coocurrencia de niveles de gris (GLCM).

32 niveles, desplazamiento de 1 píxel, promedio de 0°, 45°, 90° y 135°. Para medir SOLO el interior
del lote, los píxeles de fuera se codifican con el nivel reservado 0 y esa fila/columna se descarta
de la matriz antes de calcular las propiedades.
"""

from __future__ import annotations

import numpy as np
import pandas as pd
from scipy import ndimage as ndi
from skimage.feature import graycomatrix, graycoprops

PROPS = ("contrast", "homogeneity", "energy", "correlation")
NOMBRES = {"contrast": "glcm_contraste", "homogeneity": "glcm_homogeneidad", "energy": "glcm_energia",
           "correlation": "glcm_correlacion"}


def cuantizar(a: np.ndarray, niveles: int = 32) -> np.ndarray:
    lo, hi = np.nanpercentile(a, (2, 98))
    q = np.floor(np.clip((np.nan_to_num(a, nan=lo) - lo) / (hi - lo + 1e-9), 0, 0.999999) * niveles)
    return q.astype(np.uint8) + 1  # 1..niveles; 0 queda reservado para «fuera del objeto»


def glcm_objetos(lab: np.ndarray, imagen: np.ndarray, niveles: int = 32) -> pd.DataFrame:
    q = cuantizar(imagen, niveles)
    angulos = [0, np.pi / 4, np.pi / 2, 3 * np.pi / 4]
    filas = []
    for i, sl in enumerate(ndi.find_objects(lab), start=1):
        if sl is None:
            continue
        dentro = lab[sl] == i
        sub = np.where(dentro, q[sl], 0)
        if dentro.sum() < 4:
            filas.append({"id": i, **{NOMBRES[p]: np.nan for p in PROPS}})
            continue
        m = graycomatrix(sub, distances=[1], angles=angulos, levels=niveles + 1, symmetric=True)
        m = m[1:, 1:].astype("float64")
        if m.sum() == 0:
            filas.append({"id": i, **{NOMBRES[p]: np.nan for p in PROPS}})
            continue
        vals = {}
        for p in PROPS:
            v = graycoprops(m, p)[0]
            vals[NOMBRES[p]] = float(np.nanmean(v))
        filas.append({"id": i, **vals})
    df = pd.DataFrame(filas).set_index("id")
    return df.fillna(df.median())
