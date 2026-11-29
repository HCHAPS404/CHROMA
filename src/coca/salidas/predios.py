"""Predios: rango de tamaño y señal de lotes candidatos por predio.

Rangos de tamaño (UPRA/IGAC): microfundio < 3 ha · minifundio 3–10 · pequeña 10–20 · mediana 20–200 ·
grande > 200. Señal por predio: sin señal · un lote · varios lotes · parte de un núcleo.
El área se calcula en la proyección UTM de la ventana (no la de Web Mercator del servicio).
"""

from __future__ import annotations

import geopandas as gpd
import numpy as np
from shapely.geometry import box

from ..malla import Malla
from ..manifiesto import CampoVector, CapaVector, Cifra, EntradaLeyenda, Leyenda, Manifiesto
from ..objetos import poligonizar
from ..pdi import visual as vz

RANGOS = [(0, 3, "microfundio"), (3, 10, "minifundio"), (10, 20, "pequeña"), (20, 200, "mediana"), (200, 1e12, "grande")]
COLORES_SENAL = {"sin_senal": ("Sin señal", "#64748b"), "un_lote": ("Un lote", vz.OKABE["amarillo"]),
                 "varios_lotes": ("Varios lotes", vz.OKABE["naranja"]), "nucleo": ("Parte de un núcleo", vz.OKABE["bermellon"])}


def actualizar_ventana(ciclo: str, ventana: str) -> dict:
    """Descarga (o lee de caché) el catastro de la ventana, lo cruza con los candidatos del ciclo y
    actualiza su manifiesto. Usa los candidatos del modelo si existen; si no, los del índice."""
    from .. import config
    from ..config import ajustes
    from ..ingesta import catastro

    cfg = config.ventana(ventana)
    m = Malla.desde_centro(cfg.lon, cfg.lat, cfg.km, cfg.epsg)
    raiz = ajustes().runs / ciclo / ventana
    man = Manifiesto.model_validate_json((raiz / "manifest.json").read_text(encoding="utf-8"))
    p = catastro.descargar(m.bbox_wgs84(), ventana)
    vec = raiz / "vectores"
    arch = vec / "candidatos_modelo.geojson" if (vec / "candidatos_modelo.geojson").exists() else vec / "candidatos.geojson"
    cand = gpd.read_file(arch) if arch.exists() else gpd.GeoDataFrame(geometry=[], crs=4326)
    if "tipo_nucleo" not in cand.columns:
        cand["tipo_nucleo"] = "aislado"
    tabla, info = cruzar(p, cand, gpd.read_file(vec / "objetos.geojson"), m)
    agregar_a_manifiesto(man, tabla, info, raiz)
    (raiz / "manifest.json").write_text(man.model_dump_json(indent=1), encoding="utf-8")
    return info


def rango(ha: float) -> str:
    return next(n for lo, hi, n in RANGOS if lo <= ha < hi)


def cruzar(predios: gpd.GeoDataFrame, cand: gpd.GeoDataFrame, objetos: gpd.GeoDataFrame, malla: Malla) -> tuple[gpd.GeoDataFrame, dict]:
    marco = box(*malla.limites_utm)
    p = predios.to_crs(malla.epsg)
    p = p[p.intersects(marco)].copy()
    p["area_ha"] = p.geometry.area / 10_000
    p["rango"] = p["area_ha"].map(rango)
    p["lotes"] = 0
    p["ha_candidatas"] = 0.0
    p["senal"] = "sin_senal"
    if not cand.empty and not p.empty:
        c = cand.to_crs(malla.epsg)[["geometry", "area_ha", "tipo_nucleo"]].reset_index(drop=True)
        c["cid"] = np.arange(len(c))
        inter = gpd.overlay(c, p.reset_index(names="pid")[["pid", "geometry"]], how="intersection", keep_geom_type=True)
        inter["ha"] = inter.geometry.area / 10_000
        inter = inter[inter["ha"] >= 0.05]  # descartar astillas de borde
        agg = inter.groupby("pid").agg(lotes=("cid", "nunique"), ha_candidatas=("ha", "sum"),
                                       nucleo=("tipo_nucleo", lambda s: (s == "nucleo").any()))
        p.loc[agg.index, "lotes"] = agg["lotes"].to_numpy()
        p.loc[agg.index, "ha_candidatas"] = agg["ha_candidatas"].to_numpy()
        p.loc[(p["lotes"] == 1), "senal"] = "un_lote"
        p.loc[(p["lotes"] > 1), "senal"] = "varios_lotes"
        p.loc[agg.index[agg["nucleo"].to_numpy()], "senal"] = "nucleo"
    p["frac_candidata"] = (p["ha_candidatas"] / p["area_ha"]).clip(0, 1)

    union = p.geometry.union_all() if not p.empty else None
    cobertura = float(union.intersection(marco).area / marco.area) if union is not None else 0.0
    obj = objetos.to_crs(malla.epsg)
    sin_catastro = 0.0
    if union is not None and not obj.empty:
        sin_catastro = float((obj.geometry.difference(union).area.sum()) / obj.geometry.area.sum())
    elif not obj.empty:
        sin_catastro = 1.0
    info = {"predios": len(p), "cobertura_catastral": cobertura, "frac_agro_sin_catastro": sin_catastro,
            "predios_con_senal": int((p["senal"] != "sin_senal").sum())}
    return p, info


def agregar_a_manifiesto(man: Manifiesto, p: gpd.GeoDataFrame, info: dict, raiz) -> None:
    campos = [CampoVector(id="codigo", titulo="Código predial", tipo="texto"),
              CampoVector(id="vereda", titulo="Vereda (código)", tipo="texto"),
              CampoVector(id="area_ha", titulo="Área del predio", tipo="numero", unidad="ha", decimales=1),
              CampoVector(id="rango", titulo="Rango de tamaño", tipo="categoria"),
              CampoVector(id="senal", titulo="Señal", tipo="categoria"),
              CampoVector(id="lotes", titulo="Lotes candidatos", tipo="numero", decimales=0),
              CampoVector(id="ha_candidatas", titulo="Área candidata", tipo="numero", unidad="ha", decimales=2),
              CampoVector(id="frac_candidata", titulo="Fracción del predio", tipo="numero", decimales=3)]
    man.vectores = [v for v in man.vectores if v.id not in ("predios", "predios_rango")]
    man.cifras = [c for c in man.cifras if c.id not in ("predios", "cobertura_catastral")]
    if p.empty:
        man.advertencias.append("Sin predios catastrales en la ventana: el análisis usa las unidades de la segmentación.")
    else:
        poligonizar.escribir_geojson(p[[c.id for c in campos] + ["geometry"]], raiz / "vectores" / "predios.geojson")
        man.vectores.append(CapaVector(
            id="predios", titulo="Predios por señal", grupo="predios", archivo="vectores/predios.geojson", campos=campos,
            campo_color="senal", leyenda=Leyenda(tipo="categorica", titulo="Señal en el predio", entradas=[
                EntradaLeyenda(valor=k, color=c, etiqueta=n) for k, (n, c) in COLORES_SENAL.items()]),
            descripcion="Catastro IGAC (R_TERRENO). Señal = lotes candidatos del ciclo dentro del predio."))
        colores_r = vz.rampa_hex("viridis", len(RANGOS))
        man.vectores.append(CapaVector(
            id="predios_rango", titulo="Predios por rango de tamaño", grupo="predios", archivo="vectores/predios.geojson",
            campos=campos, campo_color="rango", leyenda=Leyenda(tipo="categorica", titulo="Rango de tamaño", entradas=[
                EntradaLeyenda(valor=n, color=colores_r[i], etiqueta=f"{n.capitalize()} ({lo:g}–{hi:g} ha)" if hi < 1e11
                               else f"{n.capitalize()} (> {lo:g} ha)") for i, (lo, hi, n) in enumerate(RANGOS)])))
    man.cifras.append(Cifra(id="predios", titulo="Predios catastrales", valor=info["predios"],
                            nota=f"{info['predios_con_senal']} con señal"))
    man.cifras.append(Cifra(id="cobertura_catastral", titulo="Cobertura catastral", valor=round(100 * info["cobertura_catastral"], 1),
                            unidad="%", nota=f"{100 * info['frac_agro_sin_catastro']:.0f} % del área agropecuaria sin predio"))
