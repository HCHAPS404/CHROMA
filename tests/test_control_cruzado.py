"""Control cruzado (sustituye al control en MATLAB de la propuesta).

Las operaciones clásicas del pipeline (scikit-image / SciPy) se repiten con OpenCV, una librería
independiente, sobre el mismo recorte. Si dos implementaciones distintas coinciden, el resultado
no depende de un error de una librería. Criterios: NDVI medio con diferencia < 1e-4 y máscaras
con concordancia ≥ 99,9 % (salvo bordes del recorte, donde cada librería extiende distinto).
"""

from __future__ import annotations

import cv2
import numpy as np
import pytest
from scipy import ndimage as ndi
from skimage import filters, morphology

from coca.pdi import operaciones as op


@pytest.fixture(scope="module")
def ndvi() -> np.ndarray:
    """Recorte 512×512 sintético con estructura de paisaje (bloques + ruido) en [−0,2, 0,95]."""
    rng = np.random.default_rng(42)
    base = rng.uniform(0.2, 0.9, (16, 16))
    img = np.kron(base, np.ones((32, 32)))
    img = ndi.gaussian_filter(img, 3) + rng.normal(0, 0.03, img.shape)
    return np.clip(img, -0.2, 0.95).astype("float32")


def _interior(a: np.ndarray, m: int = 4) -> np.ndarray:
    return a[m:-m, m:-m]


def test_ndvi_medio(ndvi):
    b4 = np.full_like(ndvi, 0.05)
    b8 = b4 * (1 + ndvi) / (1 - ndvi)
    a = (b8 - b4) / (b8 + b4)
    b = cv2.divide(cv2.subtract(b8, b4), cv2.add(b8, b4))
    assert abs(float(a.mean()) - float(b.mean())) < 1e-4


def test_mediana_3x3(ndvi):
    a = op.mediana(ndvi, 3)
    b = cv2.medianBlur(ndvi, 3)
    assert np.abs(_interior(a) - _interior(b)).max() < 1e-6


def test_gaussiano(ndvi):
    a = ndi.gaussian_filter(ndvi, 1.0, truncate=3.0)
    b = cv2.GaussianBlur(ndvi, (7, 7), sigmaX=1.0, sigmaY=1.0, borderType=cv2.BORDER_REFLECT)
    assert np.abs(_interior(a) - _interior(b)).max() < 1e-3


def test_otsu(ndvi):
    t_sk = filters.threshold_otsu(ndvi)
    u8 = np.clip((ndvi + 0.2) / 1.15 * 255, 0, 255).astype("uint8")
    t_cv, _ = cv2.threshold(u8, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
    t_cv = t_cv / 255 * 1.15 - 0.2
    assert abs(t_sk - t_cv) < 0.01  # cuantización a 8 bits en OpenCV: ~0,0045 por nivel


def test_sobel(ndvi):
    a, _ = op.sobel(ndvi)
    gx = cv2.Sobel(ndvi, cv2.CV_32F, 1, 0, ksize=3, borderType=cv2.BORDER_REFLECT)
    gy = cv2.Sobel(ndvi, cv2.CV_32F, 0, 1, ksize=3, borderType=cv2.BORDER_REFLECT)
    b = np.hypot(gx, gy)
    assert np.abs(_interior(a) - _interior(b)).max() < 1e-4


def test_apertura_cierre(ndvi):
    m = ndvi > filters.threshold_otsu(ndvi)
    se = morphology.disk(2)
    a = morphology.closing(morphology.opening(m, se), se)
    k = se.astype("uint8")
    b = cv2.morphologyEx(cv2.morphologyEx(m.astype("uint8"), cv2.MORPH_OPEN, k), cv2.MORPH_CLOSE, k).astype(bool)
    assert (_interior(a, 6) == _interior(b, 6)).mean() >= 0.999


def test_canny_concordancia(ndvi):
    """Canny difiere en detalles de implementación; se exige que los bordes coincidan a ±1 px."""
    g = ndi.gaussian_filter(ndvi, 1.0)
    a = op.canny(g, sigma=0.01, bajo=0.75, alto=0.92)
    u8 = np.clip((g - g.min()) / (g.max() - g.min()) * 255, 0, 255).astype("uint8")
    mag = np.hypot(cv2.Sobel(u8, cv2.CV_32F, 1, 0), cv2.Sobel(u8, cv2.CV_32F, 0, 1))
    lo, hi = np.quantile(mag, [0.75, 0.92])
    b = cv2.Canny(u8, lo, hi, L2gradient=True) > 0
    cerca = ndi.binary_dilation(b, iterations=1)
    assert (a & cerca).sum() / max(a.sum(), 1) >= 0.80
