"""Contornos → polígonos georreferenciados (semana 11) y escritura GeoJSON."""

from __future__ import annotations

import json
from pathlib import Path

import geopandas as gpd
import numpy as np
import pandas as pd
from rasterio.features import shapes
from shapely.geometry import shape
from shapely.ops import unary_union

from ..malla import Malla


def poligonos(lab: np.ndarray, malla: Malla, tolerancia_m: float = 5.0) -> tuple[gpd.GeoDataFrame, dict]:
    partes: dict[int, list] = {}
    vertices_antes = 0
    for geom, valor in shapes(lab.astype(np.int32), mask=lab > 0, transform=malla.transform, connectivity=4):
        g = shape(geom)
        vertices_antes += len(g.exterior.coords)
        partes.setdefault(int(valor), []).append(g)
    ids = sorted(partes)
    geoms = [unary_union(partes[i]) for i in ids]
    gdf = gpd.GeoDataFrame({"id": ids}, geometry=geoms, crs=f"EPSG:{malla.epsg}").set_index("id")
    # Douglas-Peucker: tolerancia de medio píxel elimina la escalera sin deformar el lindero
    gdf["geometry"] = gdf.geometry.simplify(tolerancia_m, preserve_topology=True)
    vertices_despues = int(sum(_n_vertices(g) for g in gdf.geometry))
    return gdf, {"vertices_raster": vertices_antes, "vertices_simplificados": vertices_despues,
                 "tolerancia_m": tolerancia_m}


def _n_vertices(g) -> int:
    if g.geom_type == "Polygon":
        return len(g.exterior.coords)
    return sum(len(p.exterior.coords) for p in g.geoms)


def escribir_geojson(gdf: gpd.GeoDataFrame, ruta: Path, decimales: dict[str, int] | None = None) -> None:
    g = gdf.to_crs(4326).reset_index()
    decimales = decimales or {}
    for c in g.columns:
        if c == "geometry":
            continue
        if pd.api.types.is_float_dtype(g[c]):
            g[c] = g[c].round(decimales.get(c, 3))
    ruta.parent.mkdir(parents=True, exist_ok=True)
    datos = json.loads(g.to_json(drop_id=True))
    # Reducir precisión de coordenadas a ~0,1 m
    for f in datos["features"]:
        f["geometry"] = _redondear(f["geometry"], 6)
    ruta.write_text(json.dumps(datos, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


def _redondear(geom: dict, nd: int) -> dict:
    def r(c):
        if isinstance(c[0], (int, float)):
            return [round(c[0], nd), round(c[1], nd)]
        return [r(x) for x in c]

    return {"type": geom["type"], "coordinates": r(geom["coordinates"])}
