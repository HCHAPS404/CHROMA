"""Análisis de una coordenada cualquiera, de extremo a extremo, con el modelo congelado.

``analizar`` registra una ventana temporal, ejecuta el pipeline de 22 etapas (ciclo «adhoc»), descarga la imagen de alta
resolución de cada lote, mide la textura y aplica el modelo congelado. El resultado queda en ``runs/adhoc_<modelo>/<ventana>/``
con el mismo formato que las demás corridas, así que la aplicación web lo muestra sin cambios.

Es una herramienta de consulta: no entra al entrenamiento ni a la validación, y las ventanas registradas viven fuera del
repositorio. El modelo se entrenó con regiones concretas de Colombia; en otro paisaje sus resultados no están validados.
"""

from __future__ import annotations

import json
import re
import time
from pathlib import Path

import yaml

from . import config
from .config import ajustes

KM_MIN = 2.0  # varias etapas recortan 160 px (1,6 km); por debajo de 2 km no caben
KM_MAX = 6.0


def epsg_utm(lon: float, lat: float) -> int:
    """Zona UTM WGS84 que contiene la coordenada (hemisferio norte 326xx, sur 327xx)."""
    return (32600 if lat >= 0 else 32700) + int((lon + 180) // 6) + 1


def nombre_seguro(texto: str) -> str:
    s = re.sub(r"[^a-z0-9]+", "_", texto.lower().strip()).strip("_")
    return f"ad_{s or 'consulta'}"


def validar(lon: float, lat: float, km: float) -> None:
    if not (-82 <= lon <= -66 and -5 <= lat <= 13):
        raise ValueError("La coordenada queda fuera de Colombia continental (lon -82…-66, lat -5…13)")
    if not (KM_MIN <= km <= KM_MAX):
        raise ValueError(f"El lado debe estar entre {KM_MIN:g} y {KM_MAX:g} km")


def registrar(nombre: str, lon: float, lat: float, km: float, titulo: str | None = None) -> str:
    validar(lon, lat, km)
    v = nombre_seguro(nombre)
    ruta = config.ruta_adhoc()
    datos = (yaml.safe_load(ruta.read_text(encoding="utf-8")) if ruta.exists() else None) or {}
    datos[v] = {"titulo": titulo or f"Consulta — {nombre}", "region": "consulta", "lon": float(lon), "lat": float(lat),
                "km": float(km), "epsg": epsg_utm(lon, lat), "rol": "coca",
                "nota": "Ventana de consulta (coca analizar): no participa en el entrenamiento ni en la validación."}
    ruta.parent.mkdir(parents=True, exist_ok=True)
    ruta.write_text(yaml.safe_dump(datos, allow_unicode=True, sort_keys=False), encoding="utf-8")
    return v


def analizar(lon: float, lat: float, km: float = 3.0, nombre: str = "consulta", anio: int = 2024, modelo: str = "v0",
             sin_cache: bool = False, avisar=print) -> dict:
    import pandas as pd

    from .ingesta import alta_res
    from .modelos import aplicar as AP
    from .modelos import congelar as CG
    from .modelos import patrones as P
    from .pipeline import ejecutar

    t0 = time.perf_counter()
    v = registrar(nombre, lon, lat, km)
    tiempos: dict[str, float] = {}

    def paso(etiqueta, fn):
        t = time.perf_counter()
        avisar(f"[{time.strftime('%H:%M:%S')}] {etiqueta}…")
        r = fn()
        tiempos[etiqueta] = round(time.perf_counter() - t, 1)
        return r

    paso("Pipeline de 22 etapas", lambda: ejecutar(ventana=v, anio=anio, ciclo="adhoc", presupuesto="S", usar_cache=not sin_cache))
    paso("Imagen de alta resolución por lote", lambda: alta_res.descargar("adhoc", [v]))
    paso("Textura de cada lote", lambda: P.extraer("adhoc", [v], workers=4))
    m = CG.cargar(modelo)
    destino = f"adhoc_{modelo}"
    paso("Clasificación con el modelo congelado", lambda: AP.aplicar(
        m["modelo"], m["temperatura"], m["clases"], [v], "adhoc", destino, m["meta"]["umbral_incierto"], False))

    from .pipeline import _actualizar_indice

    _actualizar_indice(ajustes().runs)  # para que la aplicación web liste la corrida nueva
    df = pd.read_parquet(ajustes().runs / destino / v / "objetos.parquet")
    por_clase = df["clase_modelo"].value_counts()
    top = df.sort_values("prob_coca", ascending=False).head(5)
    ha = df.groupby("clase_modelo")["area_ha"].sum()
    resumen = {
        "ventana": v, "ciclo": destino, "lon": lon, "lat": lat, "km": km, "anio": anio, "modelo": modelo,
        "modelo_meta": m["meta"], "lotes": int(len(df)), "area_ha": float(df["area_ha"].sum()),
        "lotes_por_clase": {k: int(x) for k, x in por_clase.items()},
        "ha_por_clase": {k: round(float(x), 1) for k, x in ha.items()},
        "top_prob_textura_fina": [{"objeto_id": int(i), "prob": round(float(r.prob_coca), 3), "area_ha": float(r.area_ha)}
                                  for i, r in top.iterrows()],
        "tiempos_s": tiempos, "total_s": round(time.perf_counter() - t0, 1),
        "aviso": "Clases = texturas visuales; «textura fina» no equivale a coca confirmada. Sin validación fuera de las regiones de entrenamiento.",
    }
    (ajustes().runs / destino / v / "resumen_analisis.json").write_text(json.dumps(resumen, ensure_ascii=False, indent=1), encoding="utf-8")
    return resumen


def carpeta_resultado(v: str, modelo: str = "v0") -> Path:
    return ajustes().runs / f"adhoc_{modelo}" / v
