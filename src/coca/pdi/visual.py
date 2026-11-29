"""Conversión de arreglos a imágenes para la app: estiramientos, rampas y superposiciones.

Todo lo de este módulo es SOLO visual. Los índices y las clasificaciones se calculan sobre la
reflectancia original; nunca sobre una imagen realzada.
"""

from __future__ import annotations

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402
from matplotlib import colormaps  # noqa: E402
from skimage.segmentation import find_boundaries  # noqa: E402

# Paleta categórica Okabe-Ito (segura para daltonismo)
OKABE = {
    "naranja": "#E69F00", "celeste": "#56B4E9", "verde": "#009E73", "amarillo": "#F0E442",
    "azul": "#0072B2", "bermellon": "#D55E00", "purpura": "#CC79A7", "gris": "#999999",
}

FONDO_FIG = "#0b1220"
TEXTO_FIG = "#cbd5e1"


def hex_a_rgb(h: str) -> tuple[int, int, int]:
    h = h.lstrip("#")
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))  # type: ignore[return-value]


def rampa_hex(nombre: str, n: int = 9) -> list[str]:
    cm = colormaps[nombre]
    return ["#%02x%02x%02x" % tuple(int(255 * c) for c in cm(i / (n - 1))[:3]) for i in range(n)]


def percentiles(a: np.ndarray, p=(2, 98)) -> tuple[float, float]:
    v = a[np.isfinite(a)]
    if v.size == 0:
        return 0.0, 1.0
    lo, hi = np.percentile(v, p)
    return float(lo), float(hi if hi > lo else lo + 1e-6)


def estirar(banda: np.ndarray, lo: float | None = None, hi: float | None = None, gamma: float = 1.0) -> np.ndarray:
    if lo is None or hi is None:
        lo, hi = percentiles(banda)
    x = np.clip((banda - lo) / (hi - lo), 0, 1)
    if gamma != 1.0:
        x = x ** (1 / gamma)
    return np.nan_to_num(x, nan=0.0)


def rgb(r: np.ndarray, g: np.ndarray, b: np.ndarray, conjunto: bool = True, gamma: float = 1.0,
        p=(2, 98)) -> np.ndarray:
    """Composición RGB uint8. ``conjunto``: mismos límites para las tres bandas (conserva el color)."""
    if conjunto:
        lo, hi = percentiles(np.stack([r, g, b]), p)
        canales = [estirar(c, lo, hi, gamma) for c in (r, g, b)]
    else:
        canales = [estirar(c, *percentiles(c, p), gamma) for c in (r, g, b)]
    return (np.dstack(canales) * 255).astype("uint8")


def lineal_sin_estirar(r, g, b, maximo: float = 1.0) -> np.ndarray:
    """Reflectancia tal cual (0..max → 0..255): muestra por qué hace falta realzar."""
    return (np.dstack([np.clip(np.nan_to_num(c) / maximo, 0, 1) for c in (r, g, b)]) * 255).astype("uint8")


def color(a: np.ndarray, cmap: str, vmin: float, vmax: float, alfa: float = 1.0,
          mascara: np.ndarray | None = None) -> np.ndarray:
    """Arreglo continuo → RGBA uint8. NaN y ``~mascara`` quedan transparentes."""
    cm = colormaps[cmap]
    x = np.clip((a - vmin) / (vmax - vmin + 1e-12), 0, 1)
    out = (cm(np.nan_to_num(x)) * 255).astype("uint8")
    transparente = ~np.isfinite(a)
    if mascara is not None:
        transparente |= ~mascara
    out[..., 3] = np.where(transparente, 0, int(255 * alfa))
    return out


def categorica(etiquetas: np.ndarray, colores: dict[int, str], alfa: float = 1.0) -> np.ndarray:
    out = np.zeros((*etiquetas.shape, 4), dtype="uint8")
    for valor, h in colores.items():
        sel = etiquetas == valor
        out[sel, :3] = hex_a_rgb(h)
        out[sel, 3] = int(255 * alfa)
    return out


def mascara_sobre(base: np.ndarray, mascara: np.ndarray, h: str = OKABE["amarillo"], alfa: float = 0.55) -> np.ndarray:
    out = base[..., :3].astype("float32").copy()
    c = np.array(hex_a_rgb(h), dtype="float32")
    out[mascara] = (1 - alfa) * out[mascara] + alfa * c
    return out.astype("uint8")


def bordes_sobre(base: np.ndarray, etiquetas: np.ndarray, h: str = OKABE["amarillo"]) -> np.ndarray:
    out = base[..., :3].copy()
    out[find_boundaries(etiquetas, mode="inner")] = hex_a_rgb(h)
    return out


def gris(a: np.ndarray, lo: float | None = None, hi: float | None = None) -> np.ndarray:
    x = estirar(a, lo, hi)
    g = (x * 255).astype("uint8")
    return np.dstack([g, g, g])


def ampliar(img: np.ndarray, factor: int) -> np.ndarray:
    """Ampliación por vecino más cercano (para ver píxeles individuales en las vistas)."""
    return np.repeat(np.repeat(img, factor, axis=0), factor, axis=1)


def figura(ancho: float = 7.0, alto: float = 4.0, ncols: int = 1, nrows: int = 1):
    fig, ax = plt.subplots(nrows, ncols, figsize=(ancho, alto), facecolor=FONDO_FIG)
    ejes = np.atleast_1d(ax).ravel()
    for e in ejes:
        e.set_facecolor(FONDO_FIG)
        e.tick_params(colors=TEXTO_FIG, labelsize=8)
        for s in e.spines.values():
            s.set_color("#334155")
        e.xaxis.label.set_color(TEXTO_FIG)
        e.yaxis.label.set_color(TEXTO_FIG)
        e.title.set_color("#e2e8f0")
    return fig, ax
