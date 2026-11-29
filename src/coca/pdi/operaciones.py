"""Operaciones clásicas de PDI usadas por el pipeline (filtros, umbrales, bordes, morfología).

Implementaciones con scikit-image / SciPy. ``control_cruzado.py`` repite las operaciones
clave con OpenCV para verificar que dos librerías independientes coinciden.
"""

from __future__ import annotations

import numpy as np
from scipy import ndimage as ndi
from skimage import exposure, feature, filters, morphology


def rellenar_nan(a: np.ndarray) -> np.ndarray:
    """Sustituye NaN por el valor válido más cercano (para filtros que no aceptan NaN)."""
    m = ~np.isfinite(a)
    if not m.any():
        return a
    idx = ndi.distance_transform_edt(m, return_distances=False, return_indices=True)
    return a[tuple(idx)]


# ------------------------------------------------------------------ filtros (semana 7)
def mediana(a: np.ndarray, tam: int = 3) -> np.ndarray:
    return ndi.median_filter(rellenar_nan(a), size=tam).astype("float32")


def gaussiano(a: np.ndarray, sigma: float = 1.0) -> np.ndarray:
    return ndi.gaussian_filter(rellenar_nan(a), sigma=sigma).astype("float32")


def lee(lineal: np.ndarray, tam: int = 7, looks: float = 4.4) -> np.ndarray:
    """Filtro de Lee para moteado multiplicativo del radar (sobre intensidad lineal).

    x̂ = μ + k·(x − μ),  k = var_x / (var_x + μ²·σv²),  σv² = 1/L  (L = número equivalente de looks)
    """
    x = rellenar_nan(lineal).astype("float64")
    mu = ndi.uniform_filter(x, tam)
    mu2 = ndi.uniform_filter(x * x, tam)
    var = np.maximum(mu2 - mu * mu, 0)
    sv2 = 1.0 / looks
    var_x = np.maximum((var - mu * mu * sv2) / (1 + sv2), 0)
    k = var_x / (var_x + mu * mu * sv2 + 1e-12)
    return (mu + k * (x - mu)).astype("float32")


def indice_moteado(lineal: np.ndarray, tam: int = 7) -> float:
    """Coeficiente de variación local medio (σ/μ): menor = menos moteado."""
    x = rellenar_nan(lineal).astype("float64")
    mu = ndi.uniform_filter(x, tam)
    sd = np.sqrt(np.maximum(ndi.uniform_filter(x * x, tam) - mu * mu, 0))
    return float(np.nanmean(sd / (mu + 1e-12)))


# ------------------------------------------------------------------ realce (semanas 3, 6)
def clahe_luminancia(rgb_u8: np.ndarray, limite: float = 0.01) -> np.ndarray:
    """CLAHE sobre la luminancia (espacio Lab) para no alterar el matiz."""
    from skimage import color as skcolor

    lab = skcolor.rgb2lab(rgb_u8 / 255.0)
    lab[..., 0] = exposure.equalize_adapthist(lab[..., 0] / 100.0, clip_limit=limite) * 100.0
    return (np.clip(skcolor.lab2rgb(lab), 0, 1) * 255).astype("uint8")


def ecualizar(rgb_u8: np.ndarray) -> np.ndarray:
    from skimage import color as skcolor

    lab = skcolor.rgb2lab(rgb_u8 / 255.0)
    lab[..., 0] = exposure.equalize_hist(lab[..., 0] / 100.0) * 100.0
    return (np.clip(skcolor.lab2rgb(lab), 0, 1) * 255).astype("uint8")


# ------------------------------------------------------------------ umbrales (semana 4)
def otsu(a: np.ndarray, mascara: np.ndarray | None = None) -> float:
    v = a[np.isfinite(a)] if mascara is None else a[mascara & np.isfinite(a)]
    return float(filters.threshold_otsu(v))


def umbral_adaptativo(a: np.ndarray, bloque: int = 51, desplazamiento: float = 0.0) -> np.ndarray:
    return filters.threshold_local(rellenar_nan(a), block_size=bloque, method="gaussian", offset=desplazamiento)


# ------------------------------------------------------------------ bordes (semana 11)
def sobel(a: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    x = rellenar_nan(a)
    gx = ndi.sobel(x, axis=1)
    gy = ndi.sobel(x, axis=0)
    return np.hypot(gx, gy).astype("float32"), np.arctan2(gy, gx).astype("float32")


def gradiente_multibanda(capas: list[np.ndarray]) -> np.ndarray:
    """Máximo de la magnitud de Sobel sobre capas normalizadas por percentiles."""
    mags = []
    for c in capas:
        x = rellenar_nan(c)
        lo, hi = np.percentile(x, (2, 98))
        x = np.clip((x - lo) / (hi - lo + 1e-9), 0, 1)
        mags.append(sobel(x)[0])
    return np.max(np.stack(mags), axis=0)


def canny(a: np.ndarray, sigma: float = 1.0, bajo: float = 0.7, alto: float = 0.9) -> np.ndarray:
    """Canny con umbrales por cuantiles de la magnitud del gradiente."""
    return feature.canny(rellenar_nan(a), sigma=sigma, low_threshold=bajo, high_threshold=alto,
                         use_quantiles=True)


# ------------------------------------------------------------------ morfología (semana 10)
def limpiar(mascara: np.ndarray, radio: int = 2, min_px: int = 25, rellenar_px: int = 25) -> np.ndarray:
    se = morphology.disk(radio)
    m = morphology.opening(mascara, se)
    m = morphology.closing(m, se)
    m = morphology.remove_small_objects(m, min_size=min_px)
    return morphology.remove_small_holes(m, area_threshold=rellenar_px)


def claros_encerrados(bosque: np.ndarray, min_px: int = 10, max_px: int = 600) -> np.ndarray:
    """Huecos del bosque: zonas sin bosque totalmente rodeadas por bosque (relleno de huecos − bosque)."""
    huecos = ndi.binary_fill_holes(bosque) & ~bosque
    etiquetas, n = ndi.label(huecos)
    if n == 0:
        return huecos
    tam = ndi.sum(huecos, etiquetas, index=np.arange(1, n + 1))
    validos = np.zeros(n + 1, dtype=bool)
    validos[1:] = (tam >= min_px) & (tam <= max_px)
    return validos[etiquetas]
