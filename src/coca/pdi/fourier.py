"""Análisis en frecuencia (semana 9): espectro 2D, perfil radial, orientación y filtrado.

Con píxel de 10 m, la frecuencia de Nyquist es 1/(2·10 m) = 0,05 ciclos/m: el periodo mínimo
recuperable es 20 m. El surco de la coca (~1 m, 1 ciclo/m) queda 20 veces por encima, así que
no se puede observar en Sentinel-2. Este módulo lo demuestra con el propio espectro.
"""

from __future__ import annotations

import numpy as np


def espectro(a: np.ndarray, ventana_hann: bool = True) -> tuple[np.ndarray, np.ndarray]:
    """Devuelve (F centrado complejo, magnitud log) de la imagen sin media."""
    x = np.nan_to_num(a - np.nanmean(a))
    if ventana_hann:
        h = np.outer(np.hanning(x.shape[0]), np.hanning(x.shape[1]))
        x = x * h
    f = np.fft.fftshift(np.fft.fft2(x))
    return f, np.log1p(np.abs(f))


def frecuencias(n: int, res: float) -> np.ndarray:
    return np.fft.fftshift(np.fft.fftfreq(n, d=res))  # ciclos/m


def perfil_radial(f: np.ndarray, res: float, nbins: int = 60) -> tuple[np.ndarray, np.ndarray]:
    n = f.shape[0]
    fy, fx = np.meshgrid(frecuencias(n, res), frecuencias(f.shape[1], res), indexing="ij")
    r = np.hypot(fx, fy)
    p = np.abs(f) ** 2
    bordes = np.linspace(0, r.max(), nbins + 1)
    idx = np.digitize(r.ravel(), bordes) - 1
    pot = np.bincount(idx, weights=p.ravel(), minlength=nbins + 1)[:nbins]
    cnt = np.bincount(idx, minlength=nbins + 1)[:nbins]
    centros = (bordes[:-1] + bordes[1:]) / 2
    return centros, pot / np.maximum(cnt, 1)


def energia_angular(f: np.ndarray, nbins: int = 36, fmin_frac: float = 0.05) -> tuple[np.ndarray, np.ndarray]:
    """Energía por orientación (0–180°). Linderos rectos concentran la energía en pocas direcciones."""
    n, m = f.shape
    yy, xx = np.meshgrid(np.arange(n) - n // 2, np.arange(m) - m // 2, indexing="ij")
    r = np.hypot(xx, yy)
    ang = (np.degrees(np.arctan2(yy, xx)) + 180) % 180
    sel = r > fmin_frac * r.max()
    p = (np.abs(f) ** 2)[sel]
    bordes = np.linspace(0, 180, nbins + 1)
    e, _ = np.histogram(ang[sel], bins=bordes, weights=p)
    return (bordes[:-1] + bordes[1:]) / 2, e / e.sum()


def filtro_gaussiano_frecuencia(a: np.ndarray, corte_frac: float, paso: str = "bajo") -> np.ndarray:
    """Filtrado en frecuencia con máscara gaussiana H(u,v) = exp(−D²/2D0²) (o 1 − H para paso alto)."""
    x = np.nan_to_num(a, nan=float(np.nanmean(a)))
    f = np.fft.fftshift(np.fft.fft2(x))
    n, m = x.shape
    yy, xx = np.meshgrid(np.arange(n) - n // 2, np.arange(m) - m // 2, indexing="ij")
    d0 = corte_frac * min(n, m) / 2
    h = np.exp(-(xx ** 2 + yy ** 2) / (2 * d0 ** 2))
    if paso == "alto":
        h = 1 - h
    return np.real(np.fft.ifft2(np.fft.ifftshift(f * h))).astype("float32")
