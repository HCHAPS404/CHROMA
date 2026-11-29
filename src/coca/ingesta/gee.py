"""Ingesta desde Google Earth Engine sobre la malla exacta de la ventana.

Se usa ``ee.data.computePixels`` con una malla explícita (origen, píxel y CRS), de modo que
todas las fuentes llegan alineadas píxel a píxel. Cada producto se guarda en caché (.npz)
con una clave que incluye la ventana, el año y los parámetros que lo definen.
"""

from __future__ import annotations

import hashlib
import json
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from pathlib import Path

import ee
import numpy as np

from ..config import ajustes
from ..malla import Malla

BANDAS_S2 = ["B2", "B3", "B4", "B5", "B6", "B7", "B8", "B8A", "B11", "B12"]
BANDAS_DW = ["trees", "crops", "grass", "shrub_and_scrub", "bare", "water", "built"]
HANSEN = "UMD/hansen/global_forest_change_2025_v1_13"

_iniciado = False


def iniciar() -> None:
    global _iniciado
    if not _iniciado:
        ee.Initialize(project=ajustes().gee_project)
        _iniciado = True


@dataclass
class Periodo:
    nombre: str
    inicio: str
    fin: str


def periodos(anio: int, tipo: str) -> list[Periodo]:
    pasos = {"bimestral": 2, "trimestral": 3, "semestral": 6}[tipo]
    out = []
    for i, m in enumerate(range(1, 13, pasos)):
        fin_m = m + pasos
        fin = f"{anio + 1}-01-01" if fin_m > 12 else f"{anio}-{fin_m:02d}-01"
        out.append(Periodo(nombre=f"{tipo[0].upper()}{i + 1}", inicio=f"{anio}-{m:02d}-01", fin=fin))
    return out


class FuenteGEE:
    def __init__(self, malla: Malla, nombre_ventana: str, usar_cache: bool = True):
        iniciar()
        self.m = malla
        self.ventana = nombre_ventana
        self.usar_cache = usar_cache
        x0, y1, x1, y0 = malla.limites_utm
        self.roi = ee.Geometry.Rectangle([x0, y1, x1, y0], proj=f"EPSG:{malla.epsg}", geodesic=False)
        self.dir_cache = ajustes().cache / nombre_ventana
        self.dir_cache.mkdir(parents=True, exist_ok=True)

    # ---------------------------------------------------------------- bajo nivel
    def _malla_ee(self) -> dict:
        return {
            "dimensions": {"width": self.m.ancho, "height": self.m.alto},
            "affineTransform": {"scaleX": self.m.res, "shearX": 0, "translateX": self.m.x0,
                                "shearY": 0, "scaleY": -self.m.res, "translateY": self.m.y0},
            "crsCode": f"EPSG:{self.m.epsg}",
        }

    def _pixeles(self, imagen: ee.Image, bandas: list[str]) -> np.ndarray:
        """Descarga ``bandas`` como float32 (B, H, W); NaN donde la imagen está enmascarada."""
        img = imagen.select(bandas).toFloat().unmask(-9999.0)
        arr = ee.data.computePixels({"expression": img, "fileFormat": "NUMPY_NDARRAY", "grid": self._malla_ee()})
        cubo = np.stack([arr[b].astype("float32") for b in bandas])
        cubo[cubo == -9999.0] = np.nan
        return cubo

    def _cache(self, producto: str, parametros: dict, calcular) -> dict[str, np.ndarray]:
        clave = hashlib.sha1(json.dumps({"m": self.m.afin, "w": self.m.ancho, "p": producto, **parametros},
                                        sort_keys=True).encode()).hexdigest()[:12]
        ruta: Path = self.dir_cache / f"{producto}_{clave}.npz"
        if self.usar_cache and ruta.exists():
            with np.load(ruta, allow_pickle=False) as z:
                return {k: z[k] for k in z.files}
        datos = calcular()
        np.savez_compressed(ruta, **datos)
        return datos

    # ---------------------------------------------------------------- Sentinel-2
    def _coleccion_s2(self, inicio: str, fin: str, cs_umbral: float, max_nubes: float | None = None) -> ee.ImageCollection:
        cs = ee.ImageCollection("GOOGLE/CLOUD_SCORE_PLUS/V1/S2_HARMONIZED")
        s2 = (ee.ImageCollection("COPERNICUS/S2_SR_HARMONIZED")
              .filterBounds(self.roi).filterDate(inicio, fin))
        if max_nubes is not None:
            s2 = s2.filter(ee.Filter.lt("CLOUDY_PIXEL_PERCENTAGE", max_nubes))
        s2 = s2.linkCollection(cs, ["cs_cdf"])

        def enmascarar(im):
            ok = im.select("cs_cdf").gte(cs_umbral)
            # Bandas de 20 m (B5–B7, B8A, B11, B12) llevadas a la malla de 10 m por interpolación bilineal
            bandas = im.select(BANDAS_S2).resample("bilinear").divide(10000)
            return bandas.updateMask(ok).copyProperties(im, ["system:time_start"])

        return s2.map(enmascarar)

    def cobertura_s2(self, anio: int, tipo: str, cs_umbral: float) -> dict:
        """Fracción de píxeles con al menos una observación válida, por periodo."""
        ps = periodos(anio, tipo)

        def calcular():
            imgs = []
            for p in ps:
                col = self._coleccion_s2(p.inicio, p.fin, cs_umbral)
                imgs.append(col.select("B4").count().unmask(0).rename(p.nombre))
            stack = ee.Image.cat(imgs)
            conteo = self._pixeles(stack, [p.nombre for p in ps])
            escenas = ee.List([
                ee.ImageCollection("COPERNICUS/S2_SR_HARMONIZED").filterBounds(self.roi)
                .filterDate(p.inicio, p.fin).size() for p in ps
            ]).getInfo()
            return {"conteo": conteo, "escenas": np.array(escenas, dtype="int32")}

        d = self._cache("cob_s2", {"anio": anio, "tipo": tipo, "cs": cs_umbral}, calcular)
        conteo = np.nan_to_num(d["conteo"], nan=0)
        return {
            "periodos": ps,
            "conteo": conteo,
            "cobertura": [(float((conteo[i] > 0).mean())) for i in range(len(ps))],
            "escenas": d["escenas"].tolist(),
        }

    def compuestos_s2(self, anio: int, tipo: str, cs_umbral: float) -> dict[str, np.ndarray]:
        ps = periodos(anio, tipo)

        def uno(p: Periodo) -> np.ndarray:
            return self._pixeles(self._coleccion_s2(p.inicio, p.fin, cs_umbral).median(), BANDAS_S2)

        def calcular():
            with ThreadPoolExecutor(max_workers=6) as ex:
                cubos = list(ex.map(uno, ps))
            anual = self._pixeles(self._coleccion_s2(f"{anio}-01-01", f"{anio + 1}-01-01", cs_umbral).median(),
                                  BANDAS_S2)
            return {"serie": np.stack(cubos), "anual": anual}  # serie: (T, B, H, W)

        return self._cache("s2", {"anio": anio, "tipo": tipo, "cs": cs_umbral, "b": BANDAS_S2}, calcular)

    def crudo_s2(self, fecha_ini: str, fecha_fin: str) -> dict[str, np.ndarray]:
        """Una escena sin enmascarar (la menos nubosa del intervalo), para mostrar el dato crudo."""

        def calcular():
            col = (ee.ImageCollection("COPERNICUS/S2_SR_HARMONIZED").filterBounds(self.roi)
                   .filterDate(fecha_ini, fecha_fin).sort("CLOUDY_PIXEL_PERCENTAGE"))
            im = ee.Image(col.first())
            cs = (ee.ImageCollection("GOOGLE/CLOUD_SCORE_PLUS/V1/S2_HARMONIZED")
                  .filter(ee.Filter.eq("system:index", im.get("system:index"))).first())
            img = im.select(BANDAS_S2).divide(10000).addBands(ee.Image(cs).select("cs_cdf"))
            arr = self._pixeles(img, BANDAS_S2 + ["cs_cdf"])
            fecha = ee.Date(im.get("system:time_start")).format("YYYY-MM-dd").getInfo()
            return {"bandas": arr[:-1], "cs": arr[-1], "fecha": np.array(fecha)}

        return self._cache("s2crudo", {"i": fecha_ini, "f": fecha_fin}, calcular)

    # ---------------------------------------------------------------- Sentinel-1
    def compuestos_s1(self, anio: int, tipo: str) -> dict[str, np.ndarray]:
        ps = periodos(anio, tipo)

        def calcular():
            base = (ee.ImageCollection("COPERNICUS/S1_GRD").filterBounds(self.roi)
                    .filterDate(f"{anio}-01-01", f"{anio + 1}-01-01")
                    .filter(ee.Filter.eq("instrumentMode", "IW"))
                    .filter(ee.Filter.listContains("transmitterReceiverPolarisation", "VV"))
                    .filter(ee.Filter.listContains("transmitterReceiverPolarisation", "VH")))
            # Una sola geometría de observación: la órbita más frecuente (evita mezclar ángulos)
            pases = base.aggregate_histogram("orbitProperties_pass").getInfo()
            pase = max(pases, key=pases.get)
            col = base.filter(ee.Filter.eq("orbitProperties_pass", pase))

            def lineal(im):
                return ee.Image(10).pow(im.select(["VV", "VH"]).divide(10)).copyProperties(im, ["system:time_start"])

            col = col.map(lineal)

            def uno(p: Periodo):
                med = col.filterDate(p.inicio, p.fin).median()
                return self._pixeles(med, ["VV", "VH"])

            with ThreadPoolExecutor(max_workers=6) as ex:
                cubos = list(ex.map(uno, ps))
            anual = self._pixeles(col.median(), ["VV", "VH"])
            n = col.size().getInfo()
            return {"serie_lin": np.stack(cubos), "anual_lin": anual, "pase": np.array(pase),
                    "escenas": np.array(n)}

        return self._cache("s1", {"anio": anio, "tipo": tipo}, calcular)

    # ---------------------------------------------------------------- contexto
    def contexto(self, anio: int) -> dict[str, np.ndarray]:
        def calcular():
            dem_col = ee.ImageCollection("COPERNICUS/DEM/GLO30").filterBounds(self.roi)
            dem = dem_col.select("DEM").mosaic().setDefaultProjection(
                dem_col.first().select("DEM").projection()).resample("bilinear")
            hansen = ee.Image(HANSEN).select(["treecover2000", "lossyear", "gain"])
            dw = (ee.ImageCollection("GOOGLE/DYNAMICWORLD/V1").filterBounds(self.roi)
                  .filterDate(f"{anio}-01-01", f"{anio + 1}-01-01").select(BANDAS_DW).mean())
            wc = ee.ImageCollection("ESA/WorldCover/v200").first().select("Map").rename("worldcover")
            with ThreadPoolExecutor(max_workers=4) as ex:
                f_dem = ex.submit(self._pixeles, dem.rename("dem"), ["dem"])
                f_han = ex.submit(self._pixeles, hansen, ["treecover2000", "lossyear", "gain"])
                f_dw = ex.submit(self._pixeles, dw, BANDAS_DW)
                f_wc = ex.submit(self._pixeles, wc, ["worldcover"])
                return {"dem": f_dem.result()[0], "hansen": f_han.result(), "dw": f_dw.result(),
                        "worldcover": f_wc.result()[0]}

        return self._cache("ctx", {"anio": anio, "h": HANSEN}, calcular)

    # ---------------------------------------------------------------- serie anual (movimiento satelital)
    def _agregar(self, img: ee.Image, escala_nativa: float = 30) -> ee.Image:
        """Fracción por bloque para capas categóricas gruesas (Hansen, 30 m): promedio exacto por bloques."""
        if self.m.res <= escala_nativa:
            return img
        return (img.setDefaultProjection(f"EPSG:{self.m.epsg}", None, escala_nativa)
                .reduceResolution(ee.Reducer.mean(), maxPixels=256))

    def anual(self, anio: int, cs_umbral: float = 0.6) -> dict[str, np.ndarray]:
        """Compuesto anual B4, B3, B2, B8, fracciones de pérdida Hansen del año y cambio del embedding.

        A resolución gruesa, Sentinel-2 y el embedding se leen de la pirámide de Earth Engine, cuyos
        niveles son promedios por bloques 2×2 sucesivos: equivale a filtrar antes de submuestrear
        (sin aliasing) y cabe en la memoria del servidor, a diferencia de reduceResolution a 10 m.
        """
        grueso = self.m.res > 10

        def calcular():
            col = self._coleccion_s2(f"{anio}-01-01", f"{anio + 1}-01-01", cs_umbral, max_nubes=80 if grueso else None)
            s2 = self._pixeles(col.median().select(["B4", "B3", "B2", "B8"]), ["B4", "B3", "B2", "B8"])
            escenas = (ee.ImageCollection("COPERNICUS/S2_SR_HARMONIZED").filterBounds(self.roi)
                       .filterDate(f"{anio}-01-01", f"{anio + 1}-01-01").size().getInfo())
            h = ee.Image(HANSEN)
            perdida = self._pixeles(self._agregar(h.select("lossyear").eq(anio - 2000).rename("p").toFloat()), ["p"])[0]

            def emb(a):
                return (ee.ImageCollection("GOOGLE/SATELLITE_EMBEDDING/V1/ANNUAL").filterBounds(self.roi)
                        .filterDate(f"{a}-01-01", f"{a + 1}-01-01").mosaic())

            # Distancia coseno entre años consecutivos: 1 − ⟨e_t, e_{t−1}⟩/(‖e_t‖‖e_{t−1}‖). A escala
            # gruesa los vectores llegan promediados por la pirámide, de ahí la normalización explícita.
            a_, b_ = emb(anio), emb(anio - 1)
            dot = a_.multiply(b_).reduce(ee.Reducer.sum())
            nrm = a_.pow(2).reduce(ee.Reducer.sum()).sqrt().multiply(b_.pow(2).reduce(ee.Reducer.sum()).sqrt())
            dist = ee.Image(1).subtract(dot.divide(nrm)).rename("d")
            cambio = self._pixeles(dist, ["d"])[0]
            return {"s2": s2, "perdida": perdida, "cambio": cambio, "escenas": np.array(escenas)}

        return self._cache("anual", {"anio": anio, "cs": cs_umbral, "h": HANSEN}, calcular)

    def bosque_2000(self, umbral_cobertura: int = 30) -> np.ndarray:
        def calcular():
            img = ee.Image(HANSEN).select("treecover2000").gte(umbral_cobertura).rename("b").toFloat()
            return {"b": self._pixeles(self._agregar(img), ["b"])[0]}

        return self._cache("bosque2000", {"u": umbral_cobertura, "h": HANSEN}, calcular)["b"]

    # ---------------------------------------------------------------- embedding
    def embedding(self, anio: int) -> np.ndarray:
        """AlphaEarth Satellite Embedding V1 (64 dimensiones, norma 1). Devuelve (64, H, W)."""

        def calcular():
            img = (ee.ImageCollection("GOOGLE/SATELLITE_EMBEDDING/V1/ANNUAL").filterBounds(self.roi)
                   .filterDate(f"{anio}-01-01", f"{anio + 1}-01-01").mosaic())
            nombres = [f"A{i:02d}" for i in range(64)]
            grupos = [nombres[i:i + 16] for i in range(0, 64, 16)]
            with ThreadPoolExecutor(max_workers=4) as ex:
                partes = list(ex.map(lambda g: self._pixeles(img, g), grupos))
            return {"emb": np.concatenate(partes).astype("float32")}

        return self._cache("aef", {"anio": anio}, calcular)["emb"]
