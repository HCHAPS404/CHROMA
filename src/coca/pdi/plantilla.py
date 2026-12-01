"""Correspondencia con plantilla (template matching) de copas de arbusto en imagen de muy alta resolución.

Idea: un arbusto visto desde arriba es un punto claro rodeado de un anillo más oscuro (su sombra y el suelo). Se correlaciona la imagen
con una plantilla «sombrero mexicano» (laplaciano de gaussiana) a tres tamaños y se miden, DENTRO del lote:

- la fuerza de la correspondencia (promedio del 10 % más alto de la correlación normalizada),
- cuántas copas se detectan por hectárea (máximos locales por encima de un umbral),
- la distancia típica entre copas vecinas (en metros) y su regularidad (coeficiente de variación).

El tamaño de las copas es pequeño frente al píxel de 0,6 m (un arbusto de 1–2 m ocupa unos 2–3 píxeles), así que la prueba de
Nyquist de la etapa de Fourier ya anticipa que estas medidas están en el límite de lo resoluble: es un detector de textura de
plantación más que un contador de plantas.
"""

from __future__ import annotations

import cv2
import numpy as np
from skimage.feature import peak_local_max

RADIOS_PX = (1.5, 2.0, 3.0)  # radio de la copa en píxeles de 0,6 m: copas de ≈1,8 m, 2,4 m y 3,6 m de diámetro
UMBRAL = 0.35
COLUMNAS = [f"pl_{k}_r{r}".replace(".", "") for r in RADIOS_PX for k in ("fuerza", "dens_ha", "dist_m", "cv_dist")]


def plantilla(radio_px: float) -> np.ndarray:
    """Sombrero mexicano de media cero: centro claro y anillo oscuro."""
    s = radio_px / np.sqrt(2)
    n = int(2 * np.ceil(3 * s) + 1)
    y, x = np.mgrid[-(n // 2):n // 2 + 1, -(n // 2):n // 2 + 1].astype("float32")
    q = (x**2 + y**2) / (2 * s**2)
    k = (1 - q) * np.exp(-q)
    return (k - k.mean()).astype("float32")


def respuesta(gris: np.ndarray, radio_px: float) -> np.ndarray:
    """Correlación normalizada en [-1, 1], del mismo tamaño que la imagen (borde reflejado)."""
    k = plantilla(radio_px)
    p = k.shape[0] // 2
    g = cv2.copyMakeBorder(gris.astype("float32"), p, p, p, p, cv2.BORDER_REFLECT)
    return cv2.matchTemplate(g, k, cv2.TM_CCOEFF_NORMED)


def copas(gris: np.ndarray, radio_px: float, mascara: np.ndarray | None = None, umbral: float = UMBRAL) -> np.ndarray:
    """Coordenadas (fila, col) de las copas detectadas; si hay máscara, solo las de dentro del lote."""
    r = respuesta(gris, radio_px)
    pts = peak_local_max(r, min_distance=max(2, int(round(radio_px * 1.5))), threshold_abs=umbral, exclude_border=False)
    if mascara is not None and len(pts):
        pts = pts[mascara[pts[:, 0], pts[:, 1]]]
    return pts


def rasgos(img: np.ndarray, mask: np.ndarray, m_por_px: float) -> dict[str, float]:
    gris = cv2.cvtColor(img, cv2.COLOR_RGB2GRAY)
    ha = float(mask.sum()) * m_por_px**2 / 1e4
    out: dict[str, float] = {}
    for r in RADIOS_PX:
        tag = str(r).replace(".", "")
        resp = respuesta(gris, r)
        dentro = resp[mask]
        out[f"pl_fuerza_r{tag}"] = float(np.percentile(dentro, 90)) if dentro.size else np.nan
        pts = copas(gris, r, mask)
        out[f"pl_dens_ha_r{tag}"] = len(pts) / ha if ha > 0 else np.nan
        if len(pts) >= 4:
            d = np.sqrt(((pts[:, None, :] - pts[None, :, :]) ** 2).sum(-1))
            np.fill_diagonal(d, np.inf)
            vecino = d.min(axis=1) * m_por_px
            out[f"pl_dist_m_r{tag}"] = float(np.median(vecino))
            out[f"pl_cv_dist_r{tag}"] = float(vecino.std() / vecino.mean()) if vecino.mean() > 0 else np.nan
        else:
            out[f"pl_dist_m_r{tag}"] = out[f"pl_cv_dist_r{tag}"] = np.nan
    return out
