"""Recortes de la imagen de muy alta resolución (Esri World Imagery) de objetos de la muestra, con su contorno.

Uso interno para preparar la guía visual del etiquetado. Las imágenes NO se versionan ni se publican
(licencia de Esri: visualización e interpretación). Salida: C:/datos/pdi-coca/ejemplos/<ventana>_<id>.png

    python scripts/ejemplos_visuales.py catatumbo_a:12 putumayo_a:40 ...   # objetos concretos
    python scripts/ejemplos_visuales.py --muestra 40                       # 40 de la muestra, variados
"""

from __future__ import annotations

import io
import json
import math
import sys
import urllib.request
from pathlib import Path

import geopandas as gpd
from PIL import Image, ImageDraw

RUNS = Path("C:/datos/pdi-coca/runs/c0")
SALIDA = Path("C:/datos/pdi-coca/ejemplos")
TESELA = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
Z = 18


def _a_pixel(lon: float, lat: float, z: int) -> tuple[float, float]:
    n = 2 ** z * 256
    x = (lon + 180) / 360 * n
    y = (1 - math.log(math.tan(math.radians(lat)) + 1 / math.cos(math.radians(lat))) / math.pi) / 2 * n
    return x, y


def _tesela(x: int, y: int, z: int) -> Image.Image:
    req = urllib.request.Request(TESELA.format(z=z, x=x, y=y), headers={"User-Agent": "chroma-academico/0.2"})
    with urllib.request.urlopen(req, timeout=60) as r:
        return Image.open(io.BytesIO(r.read())).convert("RGB")


def recorte(ventana: str, objeto_id: int, geo: gpd.GeoDataFrame, lado_px: int = 640) -> Path:
    g = geo.loc[objeto_id].geometry
    c = g.centroid
    cx, cy = _a_pixel(c.x, c.y, Z)
    x0, y0 = cx - lado_px / 2, cy - lado_px / 2
    tx0, ty0 = int(x0 // 256), int(y0 // 256)
    tx1, ty1 = int((x0 + lado_px) // 256), int((y0 + lado_px) // 256)
    lienzo = Image.new("RGB", ((tx1 - tx0 + 1) * 256, (ty1 - ty0 + 1) * 256))
    for tx in range(tx0, tx1 + 1):
        for ty in range(ty0, ty1 + 1):
            lienzo.paste(_tesela(tx, ty, Z), ((tx - tx0) * 256, (ty - ty0) * 256))
    ox, oy = x0 - tx0 * 256, y0 - ty0 * 256
    img = lienzo.crop((int(ox), int(oy), int(ox) + lado_px, int(oy) + lado_px))
    d = ImageDraw.Draw(img)
    partes = [g] if g.geom_type == "Polygon" else list(g.geoms)
    for p in partes:
        pts = [(_a_pixel(lon, lat, Z)[0] - x0, _a_pixel(lon, lat, Z)[1] - y0) for lon, lat in p.exterior.coords]
        d.line(pts + [pts[0]], fill=(255, 221, 0), width=3)
    # Escala: metros por píxel a esta latitud y zoom
    m_px = 156543.03392 * math.cos(math.radians(c.y)) / 2 ** Z
    largo = int(100 / m_px)
    d.rectangle((14, lado_px - 30, 14 + largo, lado_px - 24), fill=(255, 255, 255))
    d.text((14, lado_px - 46), "100 m", fill=(255, 255, 255))
    SALIDA.mkdir(parents=True, exist_ok=True)
    ruta = SALIDA / f"{ventana}_{objeto_id}.png"
    img.save(ruta)
    return ruta


def main() -> None:
    args = sys.argv[1:]
    pedidos: list[tuple[str, int]] = []
    if args and args[0] == "--muestra":
        n = int(args[1]) if len(args) > 1 else 40
        por_ventana = max(1, n // 4)
        for v in ("catatumbo_a", "catatumbo_b", "putumayo_a", "control_a"):
            m = json.loads((RUNS / v / "muestra.json").read_text(encoding="utf-8"))["objetos"]
            vistos = {}
            for o in m:  # variar estratos
                vistos.setdefault(o["estrato"], []).append(o["objeto_id"])
            elegidos = []
            while len(elegidos) < por_ventana and any(vistos.values()):
                for h in list(vistos):
                    if vistos[h] and len(elegidos) < por_ventana:
                        elegidos.append(vistos[h].pop(0))
            pedidos += [(v, i) for i in elegidos]
    else:
        pedidos = [(a.split(":")[0], int(a.split(":")[1])) for a in args]
    geos: dict[str, gpd.GeoDataFrame] = {}
    for v, i in pedidos:
        if v not in geos:
            geos[v] = gpd.read_file(RUNS / v / "vectores" / "objetos.geojson").set_index("id")
        print(recorte(v, i, geos[v]))


if __name__ == "__main__":
    main()
