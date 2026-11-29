"""Rasgos por objeto: forma (semana 5), momentos de Hu, espectrales, temporales y de contexto."""

from __future__ import annotations

import cv2
import numpy as np
import pandas as pd
from scipy import ndimage as ndi
from skimage.measure import regionprops
from skimage.segmentation import find_boundaries


def forma(lab: np.ndarray, res: float) -> pd.DataFrame:
    filas = []
    for r in regionprops(lab):
        area_px = r.area
        per_px = max(r.perimeter, 1.0)
        coords = r.coords[:, ::-1].astype(np.float32)  # (x, y)
        if len(coords) >= 3:
            (_, _), (w, h), _ang = cv2.minAreaRect(coords)
            rect_area = max((w + 1) * (h + 1), 1.0)
        else:
            rect_area = float(area_px)
        hu = r.moments_hu
        hu_log = -np.sign(hu) * np.log10(np.abs(hu) + 1e-30)
        filas.append({
            "id": r.label,
            "area_ha": area_px * res * res / 10_000,
            "perimetro_m": per_px * res,
            "compacidad": float(np.clip(4 * np.pi * area_px / per_px ** 2, 0, 1)),
            "rectangularidad": float(np.clip(area_px / rect_area, 0, 1)),
            "excentricidad": float(r.eccentricity),
            "solidez": float(r.solidity),
            "orientacion_deg": float(np.degrees(r.orientation)),
            "centro_fila": float(r.centroid[0]),
            "centro_col": float(r.centroid[1]),
            **{f"hu{i + 1}": float(hu_log[i]) for i in range(7)},
        })
    return pd.DataFrame(filas).set_index("id")


def medias(lab: np.ndarray, capas: dict[str, np.ndarray]) -> pd.DataFrame:
    idx = np.arange(1, lab.max() + 1)
    datos = {}
    for nombre, a in capas.items():
        v = np.nan_to_num(a, nan=np.nanmean(a))
        datos[nombre] = ndi.mean(v, labels=lab, index=idx)
    return pd.DataFrame(datos, index=pd.Index(idx, name="id"))


def contexto(lab: np.ndarray, bosque: np.ndarray, perdida_reciente: np.ndarray, res: float) -> pd.DataFrame:
    idx = np.arange(1, lab.max() + 1)
    d_bosque = ndi.distance_transform_edt(~bosque) * res
    d_perdida = ndi.distance_transform_edt(~perdida_reciente) * res if perdida_reciente.any() else \
        np.full(lab.shape, 1e4, dtype="float32")
    borde = find_boundaries(lab, mode="inner") & (lab > 0)
    junto_bosque = ndi.binary_dilation(bosque, structure=np.ones((3, 3), bool))
    contacto = ndi.sum(borde & junto_bosque, labels=lab, index=idx) / np.maximum(
        ndi.sum(borde, labels=lab, index=idx), 1)
    return pd.DataFrame({
        "dist_bosque_m": ndi.minimum(d_bosque, labels=lab, index=idx),
        "dist_bosque_media_m": ndi.mean(d_bosque, labels=lab, index=idx),
        "contacto_bosque": contacto,
        "dist_perdida_reciente_m": ndi.minimum(d_perdida, labels=lab, index=idx),
        "frac_perdida_reciente": ndi.mean(perdida_reciente.astype("float32"), labels=lab, index=idx),
    }, index=pd.Index(idx, name="id"))


def moda(lab: np.ndarray, categorias: np.ndarray, n_cat: int) -> np.ndarray:
    """Categoría mayoritaria por objeto (vectorizado con bincount)."""
    sel = lab > 0
    clave = lab[sel].astype(np.int64) * n_cat + categorias[sel].astype(np.int64)
    cuenta = np.bincount(clave, minlength=(lab.max() + 1) * n_cat).reshape(lab.max() + 1, n_cat)
    return cuenta[1:].argmax(axis=1)
