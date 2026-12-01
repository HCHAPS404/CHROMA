"""Mapa de calor y agregación en celdas."""

from __future__ import annotations

import geopandas as gpd
import numpy as np
from scipy import ndimage as ndi
from shapely.geometry import box

from ..malla import Malla


def densidad(lab: np.ndarray, valor_por_objeto: np.ndarray, sigma_px: float) -> np.ndarray:
    """Estimación de densidad por núcleo gaussiano del valor de los objetos candidatos.

    ``valor_por_objeto[i]`` es el peso del objeto i+1 (0 para no candidatos). El resultado se
    normaliza a [0, 1] por el máximo observado en la ventana (no es comparable entre ventanas).
    """
    peso = np.zeros(lab.max() + 1, dtype="float32")
    peso[1:] = valor_por_objeto
    campo = peso[lab]
    d = ndi.gaussian_filter(campo, sigma_px)
    return np.clip(d / max(d.max(), 1e-9), 0, 1).astype("float32")


def celdas(malla: Malla, cand: gpd.GeoDataFrame, lado_m: float) -> gpd.GeoDataFrame:
    x0, y1, x1, y0 = malla.limites_utm
    xs = np.arange(x0, x1, lado_m)
    ys = np.arange(y1, y0, lado_m)
    geoms = [box(x, y, min(x + lado_m, x1), min(y + lado_m, y0)) for x in xs for y in ys]
    g = gpd.GeoDataFrame({"celda": range(len(geoms))}, geometry=geoms, crs=f"EPSG:{malla.epsg}")
    if cand.empty:
        g["ha_candidatas"] = 0.0
        g["lotes"] = 0
    else:
        inter = gpd.overlay(cand[["geometry"]].reset_index(drop=True), g, how="intersection", keep_geom_type=True)
        inter["ha"] = inter.geometry.area / 10_000
        agg = inter.groupby("celda").agg(ha_candidatas=("ha", "sum"), lotes=("ha", "size"))
        g = g.join(agg, on="celda").fillna({"ha_candidatas": 0.0, "lotes": 0})
    area_celda_km2 = g.geometry.area / 1e6
    g["densidad_ha_km2"] = g["ha_candidatas"] / area_celda_km2
    g["lotes"] = g["lotes"].astype(int)
    return g.set_index("celda")
