"""Grafo de vecindad entre lotes candidatos → núcleos.

Nodo = lote; arista = dos lotes a ≤ ``distancia_m``. Las componentes conexas son los grupos:
  aislado (1 lote) · agrupación (2–5 lotes) · núcleo (> 5 lotes o ≥ ``ha_nucleo`` ha).
"""

from __future__ import annotations

import geopandas as gpd
import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from shapely import STRtree


def nucleos(cand: gpd.GeoDataFrame, distancia_m: float = 100.0, ha_nucleo: float = 5.0,
            ) -> tuple[gpd.GeoDataFrame, gpd.GeoDataFrame, dict]:
    cand = cand.copy()
    if cand.empty:
        cand["nucleo"] = []
        cand["tipo_nucleo"] = []
        return cand, gpd.GeoDataFrame(geometry=[], crs=cand.crs), {"aristas": 0, "grupos": 0}
    geoms = cand.geometry.values
    arbol = STRtree(geoms)
    i, j = arbol.query(geoms, predicate="dwithin", distance=distancia_m)
    sel = i != j
    n = len(geoms)
    adj = coo_matrix((np.ones(sel.sum()), (i[sel], j[sel])), shape=(n, n))
    n_grupos, comp = connected_components(adj, directed=False)
    cand["nucleo"] = comp + 1

    resumen = cand.groupby("nucleo").agg(lotes=("area_ha", "size"), area_ha=("area_ha", "sum"),
                                         indice_medio=("indice", "mean"))

    def tipo(f):
        if f.lotes == 1:
            return "aislado"
        if f.lotes > 5 or f.area_ha >= ha_nucleo:
            return "nucleo"
        return "agrupacion"

    resumen["tipo"] = resumen.apply(tipo, axis=1)
    cand["tipo_nucleo"] = cand["nucleo"].map(resumen["tipo"])

    envolventes = (cand.dissolve(by="nucleo").geometry.convex_hull.buffer(distancia_m / 2)
                   .simplify(5.0))
    grupos = gpd.GeoDataFrame(resumen, geometry=envolventes, crs=cand.crs)
    grupos = grupos[grupos["tipo"] != "aislado"]
    info = {"aristas": int(sel.sum() // 2), "grupos": int(n_grupos),
            "aislados": int((resumen.tipo == "aislado").sum()),
            "agrupaciones": int((resumen.tipo == "agrupacion").sum()),
            "nucleos": int((resumen.tipo == "nucleo").sum())}
    return cand, grupos, info
