"""Endpoints de patrones: recortes de alta resolución con contorno y cola de revisión de patrones raros.

Los recortes son imagen de Esri: viven fuera del repositorio (COCA_ALTA, por defecto <COCA_DATA>/alta_res) y,
si hay clave de acceso, solo se sirven con ella (?k=…). Se dibuja el contorno del lote en el servidor.
"""

from __future__ import annotations

import io
import os
from functools import lru_cache
from pathlib import Path

from fastapi import APIRouter, HTTPException, Response
from PIL import Image, ImageDraw
from pydantic import BaseModel

from ..config import ajustes

router = APIRouter(tags=["patrones"])
CICLO = os.environ.get("COCA_CICLO_PATRONES", "c0")


def _alta() -> Path:
    return Path(os.environ.get("COCA_ALTA") or ajustes().data / "alta_res")


@lru_cache
def _tabla():
    import pandas as pd

    ruta = ajustes().runs / CICLO / "patrones" / "objetos.parquet"
    if not ruta.exists():
        return None
    cols = ["ventana", "objeto_id", "grupo", "grupo_vecino", "rareza", "margen", "raro", "motivo", "clase_auto"]
    t = pd.read_parquet(ruta, columns=[c for c in cols if c != "clase_auto"] + (["clase_auto"] if "clase_auto" in
                                                                                  pd.read_parquet(ruta).columns else []))
    return t.set_index(["ventana", "objeto_id"])


def existe_en_patrones(ventana: str, objeto_id: int) -> bool:
    t = _tabla()
    return t is not None and (ventana, objeto_id) in t.index


@lru_cache
def _meta():
    import pandas as pd

    ruta = _alta() / "meta.parquet"
    return pd.read_parquet(ruta).set_index(["ventana", "objeto_id"]) if ruta.exists() else None


@lru_cache
def _geometrias(ventana: str):
    import geopandas as gpd

    # Las ventanas del estudio viven en el ciclo base; las de consulta (coca analizar) en «adhoc».
    for ciclo in (CICLO, "adhoc"):
        ruta = ajustes().runs / ciclo / ventana / "vectores" / "objetos.geojson"
        if ruta.exists():
            return gpd.read_file(ruta).set_index("id")
    raise HTTPException(status_code=404, detail="Geometrías de la ventana no disponibles")


@router.get("/api/crops/{ventana}/{objeto_id}.jpg")
def recorte(ventana: str, objeto_id: int, contorno: int = 1, tam: int = 640, k: str | None = None) -> Response:
    esperada = os.environ.get("COCA_CLAVE")
    if esperada and k != esperada:
        raise HTTPException(status_code=401, detail="Clave de acceso incorrecta")
    ruta = _alta() / ventana / f"{objeto_id}.jpg"
    if not ruta.exists() or ".." in ventana:
        raise HTTPException(status_code=404, detail="Recorte no disponible")
    img = Image.open(ruta).convert("RGB")
    if contorno and _meta() is not None:
        from ..ingesta import alta_res as A

        m = _meta().loc[(ventana, objeto_id)]
        g = _geometrias(ventana).geometry[objeto_id]
        d = ImageDraw.Draw(img)
        for p in ([g] if g.geom_type == "Polygon" else list(g.geoms)):
            pts = [(A.a_pixel(lon, lat)[0] - m["x0"], A.a_pixel(lon, lat)[1] - m["y0"]) for lon, lat in p.exterior.coords]
            d.line(pts + [pts[0]], fill=(255, 221, 0), width=3)
    if tam != img.width:
        img = img.resize((tam, tam), Image.LANCZOS)
    buf = io.BytesIO()
    img.save(buf, "JPEG", quality=88)
    return Response(buf.getvalue(), media_type="image/jpeg", headers={"Cache-Control": "private, max-age=3600"})


class Referencia(BaseModel):
    grupo: int
    ventana: str
    objeto_id: int
    clase_asignada: str | None


class ItemRevision(BaseModel):
    ventana: str
    objeto_id: int
    bbox: list[float]
    area_ha: float
    grupo: int
    grupo_vecino: int
    rareza: float
    motivo: str
    clase_auto: str | None
    referencias: list[Referencia]


@router.get("/api/patrones/raros", response_model=list[ItemRevision])
def raros(anotador: str, n: int = 10, ventana: str | None = None) -> list[ItemRevision]:
    """Patrones raros aún sin revisar por este anotador, del más raro al menos, con prototipos de referencia."""
    import json

    from .rutas import almacen

    t = _tabla()
    if t is None:
        return []
    res = json.loads((ajustes().runs / CICLO / "patrones" / "resumen.json").read_text(encoding="utf-8"))
    protos = {g["id"]: g for g in res["grupos"]}
    quien = anotador.strip().lower()
    hechos = {(e.ventana, e.objeto_id) for e in almacen().todas() if e.modo == "revision" and e.anotador.strip().lower() == quien}
    cand = t[t["raro"]].sort_values("rareza", ascending=False)
    out: list[ItemRevision] = []
    for (v, i), f in cand.iterrows():
        if (v, int(i)) in hechos or (ventana and v != ventana):
            continue
        geo = _geometrias(v)
        b = geo.geometry[i].bounds
        refs = []
        for gid in (int(f["grupo"]), int(f["grupo_vecino"])):
            for p in protos[gid]["prototipos"][:3]:
                refs.append(Referencia(grupo=gid, ventana=p["ventana"], objeto_id=p["objeto_id"],
                                       clase_asignada=protos[gid].get("clase_asignada")))
        area = float(geo.loc[i].get("area_ha", 0) or 0)
        out.append(ItemRevision(ventana=v, objeto_id=int(i), bbox=[round(x, 6) for x in b], area_ha=area,
                                grupo=int(f["grupo"]), grupo_vecino=int(f["grupo_vecino"]), rareza=float(f["rareza"]),
                                motivo=str(f["motivo"]), clase_auto=f.get("clase_auto") if "clase_auto" in f else None,
                                referencias=refs))
        if len(out) >= n:
            break
    return out
