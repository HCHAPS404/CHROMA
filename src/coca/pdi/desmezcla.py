"""Desmezcla espectral lineal con tres miembros puros: dosel continuo, suelo desnudo y cultivo.

Cada píxel de 10 m se escribe como combinación lineal no negativa de los tres espectros
(mínimos cuadrados no negativos, con una fila extra que empuja la suma a 1). Si ninguna fracción
supera 0,60 el píxel es «mezcla»: ahí caen el lote pequeño, el rastrojo y las asociaciones.

Selección de miembros puros sin etiquetas (Ciclo 0/1), mediana de 15 píxeles extremos:
- dosel: píxeles de bosque con NDMI medio más alto (dosel cerrado y húmedo);
- suelo: píxeles sin vegetación ni agua con NDVI medio más bajo;
- cultivo: píxeles de parcelas estructuradas con NDVI medio en el cuartil superior y menor amplitud.
"""

from __future__ import annotations

import numpy as np
from scipy.optimize import nnls

MIEMBROS = ("dosel", "suelo", "cultivo")


def _extremos(espectros: np.ndarray, puntaje: np.ndarray, mascara: np.ndarray, k: int = 15,
              mayor: bool = True) -> np.ndarray:
    idx = np.flatnonzero(mascara.ravel() & np.isfinite(puntaje.ravel()))
    if len(idx) < k:
        raise ValueError("No hay suficientes píxeles para el miembro puro")
    orden = np.argsort(puntaje.ravel()[idx])
    sel = idx[orden[-k:]] if mayor else idx[orden[:k]]
    return np.nanmedian(espectros.reshape(espectros.shape[0], -1)[:, sel], axis=1)


def miembros_puros(anual: np.ndarray, ndvi_media: np.ndarray, ndvi_amp: np.ndarray, ndmi_media: np.ndarray,
                   bosque: np.ndarray, sin_veg: np.ndarray, estructurada: np.ndarray) -> np.ndarray:
    dosel = _extremos(anual, ndmi_media, bosque, mayor=True)
    suelo = _extremos(anual, ndvi_media, sin_veg, mayor=False)
    if estructurada.sum() < 15:
        estructurada = ~bosque & ~sin_veg
    umbral = np.nanpercentile(ndvi_media[estructurada], 75)
    cultivo = _extremos(anual, -ndvi_amp, estructurada & (ndvi_media >= umbral), mayor=True)
    return np.stack([dosel, suelo, cultivo], axis=1)  # (bandas, 3)


def desmezclar(anual: np.ndarray, M: np.ndarray, mascara: np.ndarray, peso_suma: float = 1.0) -> np.ndarray:
    """Devuelve fracciones (3, H, W); NaN fuera de ``mascara``."""
    b, h, w = anual.shape
    A = np.vstack([M, peso_suma * np.ones((1, M.shape[1]))])
    x = anual.reshape(b, -1)
    out = np.full((M.shape[1], h * w), np.nan, dtype="float32")
    for i in np.flatnonzero(mascara.ravel()):
        v = x[:, i]
        if not np.isfinite(v).all():
            continue
        f, _ = nnls(A, np.append(v, peso_suma))
        s = f.sum()
        out[:, i] = f / s if s > 0 else f
    return out.reshape(M.shape[1], h, w)
