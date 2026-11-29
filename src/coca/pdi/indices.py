"""Índices espectrales y estadísticas temporales (fenología).

Se calculan sobre reflectancia de superficie (0–1) sin realzar. Orden de bandas = BANDAS_S2:
B2 B3 B4 B5 B6 B7 B8 B8A B11 B12.
"""

from __future__ import annotations

import numpy as np

from ..ingesta.gee import BANDAS_S2

IDX = {b: i for i, b in enumerate(BANDAS_S2)}

FORMULAS = {
    "NDVI": "(B8 − B4) / (B8 + B4)",
    "NDWI": "(B3 − B8) / (B3 + B8)",
    "NDMI": "(B8 − B11) / (B8 + B11)",
    "NDRE": "(B8 − B5) / (B8 + B5)",
    "SAVI": "1,5 · (B8 − B4) / (B8 + B4 + 0,5)",
    "EVI": "2,5 · (B8 − B4) / (B8 + 6·B4 − 7,5·B2 + 1)",
}


def _nd(a: np.ndarray, b: np.ndarray) -> np.ndarray:
    with np.errstate(divide="ignore", invalid="ignore"):
        r = (a - b) / (a + b)
    return np.where(np.isfinite(r), r, np.nan).astype("float32")


def indices(c: np.ndarray) -> dict[str, np.ndarray]:
    """``c``: (B, H, W) o (T, B, H, W). Devuelve índices con la misma forma sin el eje de bandas."""
    eje = c.ndim - 3

    def b(n):
        return np.take(c, IDX[n], axis=eje)

    b2, b3, b4, b5, b8, b11 = b("B2"), b("B3"), b("B4"), b("B5"), b("B8"), b("B11")
    with np.errstate(divide="ignore", invalid="ignore"):
        savi = 1.5 * (b8 - b4) / (b8 + b4 + 0.5)
        evi = 2.5 * (b8 - b4) / (b8 + 6 * b4 - 7.5 * b2 + 1)
    return {
        "NDVI": _nd(b8, b4), "NDWI": _nd(b3, b8), "NDMI": _nd(b8, b11), "NDRE": _nd(b8, b5),
        "SAVI": savi.astype("float32"), "EVI": np.clip(evi, -1, 1).astype("float32"),
    }


def estadisticas_temporales(serie: np.ndarray, prefijo: str) -> dict[str, np.ndarray]:
    """``serie``: (T, H, W). Media, desviación, mínimo, máximo y amplitud anual por píxel."""
    with np.errstate(all="ignore"):
        mx = np.nanmax(serie, axis=0)
        mn = np.nanmin(serie, axis=0)
        return {
            f"{prefijo}_media": np.nanmean(serie, axis=0).astype("float32"),
            f"{prefijo}_desv": np.nanstd(serie, axis=0).astype("float32"),
            f"{prefijo}_min": mn.astype("float32"),
            f"{prefijo}_max": mx.astype("float32"),
            f"{prefijo}_amp": (mx - mn).astype("float32"),
        }


def a_db(lineal: np.ndarray) -> np.ndarray:
    with np.errstate(divide="ignore", invalid="ignore"):
        return (10 * np.log10(np.clip(lineal, 1e-6, None))).astype("float32")
