"""Imagen de muy alta resolución (Esri World Imagery, zoom 18 ≈ 0,6 m/px) para medir textura por lote.

Uso: análisis académico del equipo. Las teselas y los recortes se guardan SOLO en C:/datos (nunca en el
repositorio) y no se redistribuyen: Esri permite visualizar e interpretar la imagen, no republicarla.
Cada recorte es de 640×640 px centrado en el objeto; se guarda su origen en píxeles de teselas web para
poder volver a dibujar el polígono sobre él.
"""

from __future__ import annotations

import math
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import geopandas as gpd
import numpy as np
import pandas as pd
from PIL import Image, ImageDraw

from ..config import ajustes

Z = 18
LADO = 640
TESELA = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"


def a_pixel(lon: float, lat: float) -> tuple[float, float]:
    n = 2 ** Z * 256
    x = (lon + 180) / 360 * n
    y = (1 - math.log(math.tan(math.radians(lat)) + 1 / math.cos(math.radians(lat))) / math.pi) / 2 * n
    return x, y


def metros_por_pixel(lat: float) -> float:
    return 156543.03392 * math.cos(math.radians(lat)) / 2 ** Z


def _ruta_tesela(x: int, y: int) -> Path:
    return ajustes().cache / "tiles" / f"z{Z}" / str(x) / f"{y}.jpg"


def _bajar(xy: tuple[int, int]) -> bool:
    x, y = xy
    ruta = _ruta_tesela(x, y)
    if ruta.exists():
        return True
    for i in range(4):
        try:
            req = urllib.request.Request(TESELA.format(z=Z, x=x, y=y), headers={"User-Agent": "chroma-academico/0.2"})
            with urllib.request.urlopen(req, timeout=30) as r:
                datos = r.read()
            ruta.parent.mkdir(parents=True, exist_ok=True)
            ruta.write_bytes(datos)
            return True
        except Exception:
            time.sleep(1.5 * (i + 1))
    return False


def _tesela_valida(img: Image.Image) -> bool:
    """Esri devuelve una tesela gris con texto cuando no hay imagen a ese zoom: desviación muy baja."""
    a = np.asarray(img.convert("L"), dtype="float32")
    return float(a.std()) > 6.0


def _geometrias(ciclo: str, ventana: str) -> gpd.GeoDataFrame:
    return gpd.read_file(ajustes().runs / ciclo / ventana / "vectores" / "objetos.geojson").set_index("id")


def _teselas_de(g, centro_pix) -> list[tuple[int, int]]:
    cx, cy = centro_pix
    x0, y0, x1, y1 = cx - LADO / 2, cy - LADO / 2, cx + LADO / 2, cy + LADO / 2
    return [(tx, ty) for tx in range(int(x0 // 256), int(x1 // 256) + 1) for ty in range(int(y0 // 256), int(y1 // 256) + 1)]


def descargar(ciclo: str, ventanas: list[str], hilos: int = 6) -> pd.DataFrame:
    """Descarga teselas y escribe alta_res/<ventana>/<id>.jpg + meta.parquet. Reanudable (caché de teselas)."""
    from rich.console import Console  # solo al descargar: el servidor en la nube no lo tiene instalado

    con = Console()
    raiz = ajustes().data / "alta_res"
    filas = []
    for v in ventanas:
        geo = _geometrias(ciclo, v)
        centros = {i: a_pixel(g.centroid.x, g.centroid.y) for i, g in geo.geometry.items()}
        todas = sorted({t for i, c in centros.items() for t in _teselas_de(geo.geometry[i], c)})
        faltan = [t for t in todas if not _ruta_tesela(*t).exists()]
        con.print(f"{v}: {len(geo)} objetos · {len(todas)} teselas ({len(faltan)} por bajar)")
        t0 = time.time()
        with ThreadPoolExecutor(max_workers=hilos) as ex:
            ok = list(ex.map(_bajar, faltan))
        if faltan:
            con.print(f"  bajadas {sum(ok)}/{len(faltan)} en {time.time() - t0:.0f} s")
        (raiz / v).mkdir(parents=True, exist_ok=True)
        for i, g in geo.geometry.items():
            cx, cy = centros[i]
            x0, y0 = cx - LADO / 2, cy - LADO / 2
            tx0, ty0 = int(x0 // 256), int(y0 // 256)
            ts = _teselas_de(g, (cx, cy))
            ancho = (max(t[0] for t in ts) - tx0 + 1) * 256
            alto = (max(t[1] for t in ts) - ty0 + 1) * 256
            lienzo = Image.new("RGB", (ancho, alto))
            validas = 0
            for tx, ty in ts:
                ruta = _ruta_tesela(tx, ty)
                if not ruta.exists():
                    continue
                t = Image.open(ruta).convert("RGB")
                if _tesela_valida(t):
                    validas += 1
                lienzo.paste(t, ((tx - tx0) * 256, (ty - ty0) * 256))
            ox, oy = int(round(x0 - tx0 * 256)), int(round(y0 - ty0 * 256))
            lienzo.crop((ox, oy, ox + LADO, oy + LADO)).save(raiz / v / f"{i}.jpg", quality=92)
            filas.append({"ventana": v, "objeto_id": int(i), "x0": x0, "y0": y0, "lat": g.centroid.y,
                          "m_por_px": metros_por_pixel(g.centroid.y), "frac_teselas_validas": validas / max(len(ts), 1)})
    meta = pd.DataFrame(filas)
    ruta_meta = raiz / "meta.parquet"
    if ruta_meta.exists():  # conservar las ventanas ya descargadas: solo se reemplazan las que se acaban de bajar
        previa = pd.read_parquet(ruta_meta)
        meta = pd.concat([previa[~previa["ventana"].isin(ventanas)], meta], ignore_index=True)
    meta.to_parquet(ruta_meta)
    return meta


def cargar(ventana: str, objeto_id: int) -> np.ndarray:
    return np.asarray(Image.open(ajustes().data / "alta_res" / ventana / f"{objeto_id}.jpg").convert("RGB"))


def mascara(geom, x0: float, y0: float) -> np.ndarray:
    """Polígono (lon/lat) rasterizado en las coordenadas del recorte; los huecos quedan fuera."""
    m = Image.new("1", (LADO, LADO), 0)
    d = ImageDraw.Draw(m)
    for p in ([geom] if geom.geom_type == "Polygon" else list(geom.geoms)):
        ext = [(a_pixel(lon, lat)[0] - x0, a_pixel(lon, lat)[1] - y0) for lon, lat in p.exterior.coords]
        d.polygon(ext, fill=1)
        for h in p.interiors:
            d.polygon([(a_pixel(lon, lat)[0] - x0, a_pixel(lon, lat)[1] - y0) for lon, lat in h.coords], fill=0)
    return np.asarray(m, dtype=bool)
