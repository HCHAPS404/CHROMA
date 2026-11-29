"""Catastro rural del IGAC (Base Catastral Pública, capa R_TERRENO, CC BY-SA 4.0).

FeatureServer de ArcGIS paginado por envelope. Los anillos ArcGIS siguen la regla de
orientación (exterior en sentido horario, huecos antihorario): el polígono es la unión de los
exteriores menos la unión de los huecos. Resultado en caché como GeoParquet por ventana.
"""

from __future__ import annotations

import json
import time
import urllib.parse
import urllib.request
from pathlib import Path

import geopandas as gpd
from shapely.geometry import Polygon
from shapely.ops import unary_union

from ..config import ajustes

SERVICIO = ("https://services2.arcgis.com/RVvWzU3lgJISqdke/arcgis/rest/services/"
            "CATASTRO_PUBLICO_31082026/FeatureServer/14/query")
CAMPOS = "CODIGO,VEREDA_CODIGO,codigo_municipio"


def _get(params: dict, reintentos: int = 4) -> dict:
    url = SERVICIO + "?" + urllib.parse.urlencode(params)
    for i in range(reintentos):
        try:
            with urllib.request.urlopen(url, timeout=90) as r:
                d = json.loads(r.read())
            if "error" in d:
                raise RuntimeError(d["error"])
            return d
        except Exception:
            if i == reintentos - 1:
                raise
            time.sleep(2 * (i + 1))
    return {}


def _area_firmada(anillo) -> float:
    return sum((x2 - x1) * (y2 + y1) for (x1, y1), (x2, y2) in zip(anillo[:-1], anillo[1:], strict=True))


def _geometria(anillos) -> object:
    ext, huecos = [], []
    for a in anillos:
        pts = [tuple(p[:2]) for p in a]
        if len(pts) < 4:
            continue
        (ext if _area_firmada(pts) > 0 else huecos).append(Polygon(pts).buffer(0))
    if not ext:
        return None
    g = unary_union(ext)
    if huecos:
        g = g.difference(unary_union(huecos))
    return g


def descargar(bbox_wgs84: list[float], clave: str, usar_cache: bool = True) -> gpd.GeoDataFrame:
    ruta: Path = ajustes().cache / "catastro" / f"{clave}.parquet"
    if usar_cache and ruta.exists():
        return gpd.read_parquet(ruta)
    filas, offset, pagina = [], 0, 1000
    while True:
        d = _get({"f": "json", "where": "1=1", "outFields": CAMPOS, "returnGeometry": "true", "outSR": 4326,
                  "geometry": ",".join(str(v) for v in bbox_wgs84), "geometryType": "esriGeometryEnvelope",
                  "spatialRel": "esriSpatialRelIntersects", "inSR": 4326, "resultOffset": offset,
                  "resultRecordCount": pagina, "orderByFields": "OBJECTID"})
        feats = d.get("features", [])
        for f in feats:
            g = _geometria(f.get("geometry", {}).get("rings", []))
            if g is not None and not g.is_empty:
                a = f["attributes"]
                filas.append({"codigo": a.get("CODIGO"), "vereda": a.get("VEREDA_CODIGO"),
                              "municipio": a.get("codigo_municipio"), "geometry": g})
        if len(feats) < pagina and not d.get("exceededTransferLimit"):
            break
        offset += pagina
    gdf = gpd.GeoDataFrame(filas, geometry="geometry", crs=4326) if filas else \
        gpd.GeoDataFrame({"codigo": [], "vereda": [], "municipio": []}, geometry=[], crs=4326)
    ruta.parent.mkdir(parents=True, exist_ok=True)
    gdf.to_parquet(ruta)
    return gdf
