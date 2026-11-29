"""Movimiento satelital: línea de tiempo anual de una ventana o de una región completa.

Por año: compuesto Sentinel-2 sin nubes (mismo estiramiento en todos los años, para que el cambio
de color sea cambio real y no de realce), pérdida de bosque de ese año (Hansen) y cambio del
embedding AlphaEarth frente al año anterior (distancia coseno). Se suma la serie municipal del
censo cuando existe. Escribe ``runs/temporal/<id>/linea.json`` y los PNG de cada fotograma.
"""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import yaml
from PIL import Image
from rich.console import Console

from ..config import RAIZ, ajustes
from ..ingesta.gee import FuenteGEE
from ..malla import Malla
from ..manifiesto import Fotograma, LineaTiempo, PuntoCenso
from ..pdi import visual as vz

con = Console()


def _png(ruta: Path, rgba: np.ndarray) -> None:
    ruta.parent.mkdir(parents=True, exist_ok=True)
    Image.fromarray(rgba).save(ruta, optimize=True)


def generar(id_: str, titulo: str, escala: str, malla: Malla, anios: list[int], municipio: str | None = None,
            ventanas: list[str] | None = None, usar_cache: bool = True) -> LineaTiempo:
    fuente = FuenteGEE(malla, f"temporal_{id_}", usar_cache=usar_cache)
    with ThreadPoolExecutor(max_workers=4) as ex:
        datos = dict(zip(anios, ex.map(fuente.anual, anios), strict=True))
    bosque = fuente.bosque_2000()
    raiz = ajustes().runs / "temporal" / id_
    ha_px = malla.res ** 2 / 10_000

    # Estiramiento común a todos los años (percentiles sobre la pila completa)
    pila = np.stack([datos[a]["s2"][:3] for a in anios])
    lo, hi = vz.percentiles(pila, (2, 98))
    cambios = np.concatenate([datos[a]["cambio"][np.isfinite(datos[a]["cambio"])] for a in anios[1:]] or [np.zeros(1)])
    c_hi = float(np.percentile(cambios, 99)) if cambios.size else 1.0

    fotos = []
    for a in anios:
        d = datos[a]
        r, g, b, nir = d["s2"]
        rgb = (np.dstack([vz.estirar(c, lo, hi) for c in (r, g, b)]) * 255).astype("uint8")
        rgba = np.dstack([rgb, np.where(np.isfinite(r), 255, 0).astype("uint8")])
        _png(raiz / f"color_{a}.png", rgba)
        p = np.nan_to_num(d["perdida"])
        perd = np.zeros((*p.shape, 4), np.uint8)
        perd[..., :3] = vz.hex_a_rgb(vz.OKABE["bermellon"])
        perd[..., 3] = (np.clip(p * 1.4, 0, 1) * 255).astype("uint8")
        _png(raiz / f"perdida_{a}.png", perd)
        cambio_rel = None
        if a != anios[0] or np.isfinite(d["cambio"]).any():
            c = d["cambio"]
            cam = vz.color(c, "magma", 0, c_hi)
            cam[..., 3] = (np.clip(np.nan_to_num(c) / c_hi, 0, 1) * 230).astype("uint8")
            _png(raiz / f"cambio_{a}.png", cam)
            cambio_rel = f"cambio_{a}.png"
        with np.errstate(invalid="ignore", divide="ignore"):
            ndvi = (nir - r) / (nir + r)
        cobertura = float(np.isfinite(r).mean())
        fotos.append(Fotograma(anio=a, color=f"color_{a}.png", perdida=f"perdida_{a}.png", cambio=cambio_rel,
                               cobertura=round(cobertura, 4), confiable=bool(int(d["escenas"]) >= 20 and cobertura >= 0.9),
                               ha_perdida=round(float(p.sum() * ha_px), 1),
                               ndvi_medio=round(float(np.nanmean(ndvi)), 4),
                               cambio_medio=round(float(np.nanmean(d["cambio"])), 5) if cambio_rel else None,
                               escenas=int(d["escenas"])))
        con.print(f"  {id_} {a}: {int(d['escenas'])} escenas · pérdida {fotos[-1].ha_perdida:.0f} ha")

    censo = []
    if municipio:
        tabla = yaml.safe_load((RAIZ / "config" / "censo.yaml").read_text(encoding="utf-8")) or {}
        censo = [PuntoCenso(**p) for p in tabla.get(municipio, [])]
    linea = LineaTiempo(
        id=id_, titulo=titulo, escala=escala, resolucion_m=malla.res, esquinas_wgs84=malla.esquinas_wgs84(),
        bbox_wgs84=malla.bbox_wgs84(), anios=anios, fotogramas=fotos,
        ha_bosque_2000=round(float(np.nansum(bosque) * ha_px), 0), municipio_censo=municipio, censo=censo,
        ventanas=ventanas or [],
        nota=("Compuestos Sentinel-2 anuales con máscara Cloud Score+; a resolución gruesa se promedian bloques de "
              "10 m (sin aliasing). Pérdida: Hansen GFC v1.13 (año de pérdida). Cambio: distancia coseno del "
              "embedding AlphaEarth entre años consecutivos. El censo solo muestra años con cifra verificada."),
    )
    (raiz / "linea.json").write_text(linea.model_dump_json(indent=1), encoding="utf-8")
    return linea
