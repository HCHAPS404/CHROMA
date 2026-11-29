"""Registro de imágenes (semanas 8, 12 y 13): correlación de fase, ORB, correspondencias y RANSAC.

1. Correlación de fase (Fourier): estima el desplazamiento entre dos fechas del mismo lugar; sirve
   para verificar que los compuestos de distintos periodos están alineados (desplazamiento ≈ 0).
2. ORB + RANSAC: se deforma una copia con una transformación afín CONOCIDA (rotación + traslación),
   se buscan puntos de interés ORB en ambas, se emparejan los descriptores y RANSAC estima la
   transformación descartando correspondencias falsas. Comparar lo estimado con lo conocido mide
   la exactitud del método. Es el mismo procedimiento que alinea los recortes de muy alta
   resolución y el mapa de densidad de SIMCI con la malla de trabajo.
"""

from __future__ import annotations

import numpy as np
from skimage.feature import ORB, match_descriptors
from skimage.measure import ransac
from skimage.registration import phase_cross_correlation
from skimage.transform import AffineTransform, EuclideanTransform, warp


def fase(a: np.ndarray, b: np.ndarray) -> tuple[np.ndarray, float]:
    desp, error, _ = phase_cross_correlation(np.nan_to_num(a), np.nan_to_num(b), upsample_factor=20)
    return desp, float(error)


def demo_orb_ransac(img: np.ndarray, rot_deg: float = 4.0, tras=(14.3, -9.1), semilla: int = 0) -> dict:
    x = np.nan_to_num(img)
    x = (x - x.min()) / (x.max() - x.min() + 1e-9)
    c = np.array(x.shape[::-1]) / 2
    real = (EuclideanTransform(translation=-c) + EuclideanTransform(rotation=np.radians(rot_deg))
            + EuclideanTransform(translation=c + np.array(tras)))
    movida = warp(x, real.inverse, preserve_range=True)

    orb = ORB(n_keypoints=600, fast_threshold=0.05)
    orb.detect_and_extract(x)
    k1, d1 = orb.keypoints, orb.descriptors
    orb.detect_and_extract(movida)
    k2, d2 = orb.keypoints, orb.descriptors
    pares = match_descriptors(d1, d2, cross_check=True, max_ratio=0.85)
    src = k1[pares[:, 0]][:, ::-1]  # (x, y)
    dst = k2[pares[:, 1]][:, ::-1]
    modelo, inliers = ransac((src, dst), AffineTransform, min_samples=3, residual_threshold=1.5,
                             max_trials=2000, rng=semilla)
    rot_est = float(np.degrees(modelo.rotation))
    # Error de reproyección sobre una rejilla de puntos de control
    yy, xx = np.mgrid[50:x.shape[0] - 50:40, 50:x.shape[1] - 50:40]
    pts = np.column_stack([xx.ravel(), yy.ravel()]).astype(float)
    err = np.linalg.norm(modelo(pts) - real(pts), axis=1)
    corregida = warp(movida, modelo, preserve_range=True)
    return {
        "original": x, "movida": movida, "corregida": corregida, "k1": k1, "k2": k2, "pares": pares,
        "inliers": inliers, "rot_real": rot_deg, "rot_est": rot_est, "tras_real": tras,
        # Desplazamiento que cada transformación aplica al centro de la imagen
        "tras_est": tuple(float(v) for v in (modelo(c[None, :])[0] - c)),
        "tras_centro_real": tuple(float(v) for v in (real(c[None, :])[0] - c)),
        "n_puntos": (len(k1), len(k2)), "n_pares": len(pares), "n_inliers": int(inliers.sum()),
        "error_medio_px": float(err.mean()), "error_max_px": float(err.max()),
    }


def tablero(a: np.ndarray, b: np.ndarray, celda: int = 50) -> np.ndarray:
    """Mosaico en damero: muestra si dos imágenes coinciden en los bordes de las celdas."""
    yy, xx = np.indices(a.shape)
    return np.where(((yy // celda) + (xx // celda)) % 2 == 0, a, b)
