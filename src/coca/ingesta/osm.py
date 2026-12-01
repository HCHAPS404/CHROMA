"""Vías y ríos de OpenStreetMap (Overpass API, ODbL) para la distancia a acceso."""

from __future__ import annotations

import json
import os
import time
import urllib.parse
import urllib.request

import geopandas as gpd
from shapely.geometry import LineString

from ..config import ajustes

OVERPASS = "https://overpass-api.de/api/interpreter"
# En el contenedor de la demostración en vivo la red se acota (Overpass frena las IP de centros de datos):
# COCA_RED_RAPIDA=1 → un intento de 25 s; si falla, el componente de acceso queda neutro, como sin red.
RAPIDA = os.environ.get("COCA_RED_RAPIDA") == "1"


def lineas(bbox_wgs84: list[float], clave: str, usar_cache: bool = True) -> gpd.GeoDataFrame:
    ruta = ajustes().cache / "osm" / f"{clave}.parquet"
    if usar_cache and ruta.exists():
        return gpd.read_parquet(ruta)
    o, s, e, n = bbox_wgs84
    consulta = (f'[out:json][timeout:90];(way["highway"]({s},{o},{n},{e});'
                f'way["waterway"~"river|canal"]({s},{o},{n},{e}););out geom;')
    datos = None
    intentos = 1 if RAPIDA else 3
    for i in range(intentos):
        try:
            req = urllib.request.Request(OVERPASS, data=urllib.parse.urlencode({"data": consulta}).encode(),
                                         headers={"User-Agent": "pdi-coca-academico/0.2"})
            with urllib.request.urlopen(req, timeout=25 if RAPIDA else 120) as r:
                datos = json.loads(r.read())
            break
        except Exception:
            if i == intentos - 1:
                raise
            time.sleep(5 * (i + 1))
    filas = []
    for el in (datos or {}).get("elements", []):
        pts = [(p["lon"], p["lat"]) for p in el.get("geometry", [])]
        if len(pts) >= 2:
            t = el.get("tags", {})
            tipo = "rio" if "waterway" in t else "via"
            filas.append({"tipo": tipo, "clase": t.get("highway") or t.get("waterway"), "geometry": LineString(pts)})
    gdf = gpd.GeoDataFrame(filas, geometry="geometry", crs=4326) if filas else \
        gpd.GeoDataFrame({"tipo": [], "clase": []}, geometry=[], crs=4326)
    ruta.parent.mkdir(parents=True, exist_ok=True)
    gdf.to_parquet(ruta)
    return gdf
