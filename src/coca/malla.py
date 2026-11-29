"""Malla de la ventana: una cuadrícula UTM exacta compartida por todas las capas.

Todas las fuentes se piden sobre esta misma malla (mismo origen, tamaño de píxel y CRS),
así que los arreglos quedan alineados píxel a píxel sin remuestreo posterior.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
from pyproj import Transformer
from rasterio.transform import Affine


@dataclass(frozen=True)
class Malla:
    epsg: int
    x0: float  # borde oeste (m)
    y0: float  # borde norte (m)
    res: float
    ancho: int
    alto: int

    @classmethod
    def desde_centro(cls, lon: float, lat: float, km: float, epsg: int, res: float = 10.0) -> Malla:
        a_utm = Transformer.from_crs(4326, epsg, always_xy=True)
        cx, cy = a_utm.transform(lon, lat)
        n = int(round(km * 1000 / res))
        mitad = n * res / 2
        # Ajustar el origen a múltiplos del píxel: las mallas de ventanas vecinas coinciden
        x0 = np.floor((cx - mitad) / res) * res
        y0 = np.ceil((cy + mitad) / res) * res
        return cls(epsg=epsg, x0=float(x0), y0=float(y0), res=res, ancho=n, alto=n)

    @property
    def transform(self) -> Affine:
        return Affine(self.res, 0.0, self.x0, 0.0, -self.res, self.y0)

    @property
    def gdal(self) -> list[float]:
        t = self.transform
        return [t.c, t.a, t.b, t.f, t.d, t.e]

    @property
    def afin(self) -> list[float]:
        t = self.transform
        return [t.a, t.b, t.c, t.d, t.e, t.f]

    @property
    def limites_utm(self) -> tuple[float, float, float, float]:
        return (self.x0, self.y0 - self.alto * self.res, self.x0 + self.ancho * self.res, self.y0)

    def esquinas_wgs84(self) -> list[list[float]]:
        a_geo = Transformer.from_crs(self.epsg, 4326, always_xy=True)
        x1 = self.x0 + self.ancho * self.res
        y1 = self.y0 - self.alto * self.res
        pts = [(self.x0, self.y0), (x1, self.y0), (x1, y1), (self.x0, y1)]
        return [list(a_geo.transform(x, y)) for x, y in pts]

    def bbox_wgs84(self) -> list[float]:
        esq = np.array(self.esquinas_wgs84())
        return [float(esq[:, 0].min()), float(esq[:, 1].min()), float(esq[:, 0].max()), float(esq[:, 1].max())]

    def area_px_ha(self) -> float:
        return self.res * self.res / 10_000.0
