"""Transformada de Hough (semana 12): rectas en los linderos y concentración de orientaciones.

Una recta x·cos θ + y·sin θ = ρ es un punto en el espacio (ρ, θ); cada píxel de borde vota por
todas las rectas que pasan por él. La parcela estructurada concentra los votos en pocas
direcciones (linderos paralelos y perpendiculares); el lote irregular los reparte.
"""

from __future__ import annotations

import numpy as np
import pandas as pd
from scipy import ndimage as ndi
from skimage.segmentation import find_boundaries
from skimage.transform import hough_line, probabilistic_hough_line

THETAS = np.linspace(-np.pi / 2, np.pi / 2, 90, endpoint=False)


def rectas_ventana(bordes: np.ndarray, umbral: int = 12, largo_min: int = 12, hueco: int = 2, semilla: int = 0):
    """Segmentos rectos (Hough probabilístico) sobre los bordes de toda la ventana."""
    return probabilistic_hough_line(bordes, threshold=umbral, line_length=largo_min, line_gap=hueco,
                                    rng=semilla)


def orientacion_objetos(lab: np.ndarray, pad: int = 2) -> pd.DataFrame:
    filas = []
    borde_total = find_boundaries(lab, mode="inner") & (lab > 0)
    for i, sl in enumerate(ndi.find_objects(lab), start=1):
        if sl is None:
            continue
        b = np.pad(borde_total[sl] & (lab[sl] == i), pad)
        if b.sum() < 8:
            filas.append({"id": i, "hough_concentracion": np.nan, "hough_angulo_deg": np.nan})
            continue
        acum, angulos, _ = hough_line(b, theta=THETAS)
        # Energía por ángulo: suma de votos al cuadrado (premia rectas largas sobre votos dispersos)
        perfil = (acum.astype("float64") ** 2).sum(axis=0)
        perfil = perfil / perfil.sum()
        # Linderos perpendiculares cuentan como la misma «retícula»: plegar a 90°
        plegado = perfil[: len(perfil) // 2] + perfil[len(perfil) // 2:]
        suave = ndi.uniform_filter1d(plegado, 5, mode="wrap")
        filas.append({"id": i, "hough_concentracion": float(suave.max() / suave.mean()),
                      "hough_angulo_deg": float(np.degrees(angulos[int(np.argmax(suave))]))})
    df = pd.DataFrame(filas).set_index("id")
    return df.fillna(df.median())
