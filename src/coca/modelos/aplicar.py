"""Aplica el modelo calibrado a todas las ventanas y produce las corridas del ciclo nuevo.

Copia ``runs/<origen>/<ventana>`` a ``runs/<destino>/<ventana>`` y añade: etapa «clasificación»,
capa 2 (clases), probabilidad calibrada de «compatible con coca», incertidumbre (entropía), mapa
de calor del modelo y candidatos del modelo con sus núcleos.
"""

from __future__ import annotations

import shutil
from datetime import datetime

import geopandas as gpd
import numpy as np
import pandas as pd

from .. import config
from ..config import ajustes
from ..etapas import Registro
from ..malla import Malla
from ..manifiesto import CampoVector, CapaRaster, CapaVector, Cifra, EntradaLeyenda, Leyenda, Manifiesto
from ..objetos import grafo, poligonizar
from ..pdi import fenologia as FEN
from ..pdi import visual as vz
from ..salidas import calor
from . import datos as D
from . import evaluar as ev

COLORES_C2 = {"bloque": "#E69F00", "pasto": "#F0E442", "mixto": "#009E73", "coca": "#D55E00", "incierto": "#999999"}
NOMBRES_C2 = {"bloque": "Ordenado y uniforme", "pasto": "Abierto liso", "mixto": "Copas grandes mezcladas",
              "coca": "Compatible con coca (textura fina)", "incierto": "Incierto"}


def aplicar(modelo, temperatura: float, clases: list[str], ventanas: list[str], origen: str, destino: str,
            umbral_incierto: float, sintetico: bool) -> dict[str, float]:
    ha_mapa = {}
    for v in ventanas:
        src = ajustes().runs / origen / v
        dst = ajustes().runs / destino / v
        shutil.rmtree(dst, ignore_errors=True)
        shutil.copytree(src, dst, ignore=shutil.ignore_patterns("muestra.json"))
        man = Manifiesto.model_validate_json((dst / "manifest.json").read_text(encoding="utf-8"))
        df = pd.read_parquet(dst / "objetos.parquet")
        tex = D.textura(origen, v)
        if tex is not None:
            df = df.drop(columns=[c for c in tex.columns if c in df.columns]).join(tex, how="left")
        df = FEN.derivar(df)  # por si el modelo se congeló con la familia opcional de fenología
        r = np.load(dst / "rasters.npz")
        lab, rgb = r["lab"], r["rgb"]
        cfg = config.ventana(v)
        m = Malla.desde_centro(cfg.lon, cfg.lat, cfg.km, cfg.epsg)

        entrada = df.reset_index().rename(columns={"id": "objeto_id"})
        entrada["ventana"] = v
        p = ev.aplicar_temperatura(_alinear(modelo.proba(entrada), modelo.clases, clases), temperatura)
        conf = p.max(axis=1)
        pred = np.where(conf >= umbral_incierto, np.array(clases)[p.argmax(axis=1)], "incierto")
        p_coca = p[:, clases.index("coca")] if "coca" in clases else np.zeros(len(df))
        entropia = -(p * np.log(np.clip(p, 1e-9, 1))).sum(axis=1) / np.log(len(clases))
        df["prob_coca"] = p_coca
        df["clase_modelo"] = pred
        df["confianza"] = conf
        df["incertidumbre"] = entropia
        for k, c in enumerate(clases):
            df[f"p_{c}"] = p[:, k]

        def por_obj(vals):
            lut = np.full(lab.max() + 1, np.nan, dtype="float32")
            lut[1:] = vals
            return lut[lab]

        codigos = {c: i + 1 for i, c in enumerate(COLORES_C2)}
        c2 = np.zeros(lab.shape, np.uint8)
        lut = np.zeros(lab.max() + 1, np.uint8)
        lut[1:] = [codigos[c] for c in pred]
        c2[lab > 0] = lut[lab[lab > 0]]
        colores_cod = {codigos[c]: h for c, h in COLORES_C2.items()}

        es_cand = (pred == "coca")
        heat = calor.densidad(lab, np.where(es_cand, p_coca, 0), sigma_px=15)
        heat_vis = np.where(heat > 0.05, heat, np.nan)
        heat_rgba = vz.color(heat_vis, "inferno", 0, 1, alfa=0.85)
        heat_rgba[..., 3] = (np.clip(np.nan_to_num(heat_vis) * 1.6, 0, 0.85) * 255).astype("uint8")

        # --- etapa visible en la app
        reg = Registro(dst)
        with reg.etapa("clasificacion", "Clasificación calibrada (capa 2)", "modelo",
                       "Perceptrón, MLP, transferencia, entrenamiento y validación", [14, 15, 16],
                       "El mejor modelo de la validación por bloques espaciales se entrena con todas las etiquetas "
                       "y se aplica a cada objeto. Sus probabilidades se calibran con escalado de temperatura; si la "
                       "probabilidad máxima no alcanza el umbral, el objeto queda como «incierto». La entropía "
                       "normalizada de las probabilidades es el mapa de incertidumbre.",
                       formula=f"p = softmax(log p̂ / T),  T = {temperatura:.3f};  incierto si máx p < {umbral_incierto:.2f}") as e:
            e.vista("rgb", "Color verdadero", rgb, rol="entrada")
            e.vista("capa2", "Capa 2: clase del modelo por objeto", vz.categorica(c2, colores_cod)[..., :3])
            e.vista("prob_coca", "Probabilidad calibrada «compatible con coca»", vz.color(por_obj(p_coca), "magma", 0, 1))
            e.vista("incertidumbre", "Incertidumbre (entropía normalizada)", vz.color(por_obj(entropia), "cividis", 0, 1))
            e.histograma("Probabilidad calibrada «coca»", p_coca, bins=40, rango=(0, 1))
            e.param(modelo=getattr(modelo, "tipo", "?"), temperatura=temperatura, umbral_incierto=umbral_incierto,
                    etiquetas_sinteticas=sintetico)
            e.metrica(objetos=len(df), **{f"objetos_{c}": int((pred == c).sum()) for c in [*clases, "incierto"]})
        etapa = reg.etapas[0]
        etapa.orden = max(x.orden for x in man.etapas) + 1
        man.etapas.append(etapa)

        def png(id_, rgba):
            from PIL import Image

            Image.fromarray(rgba).save(dst / "capas" / f"{id_}.png", optimize=True)
            return f"capas/{id_}.png"

        for c in man.capas:
            if c.id == "calor":
                c.visible = False
        presentes = {codigos[c]: (NOMBRES_C2[c], h) for c, h in COLORES_C2.items() if (pred == c).any()}
        man.capas = [
            CapaRaster(id="calor_modelo", titulo="Mapa de calor del modelo", grupo="patron", archivo=png("calor_modelo", heat_rgba),
                       leyenda=Leyenda(tipo="continua", titulo="Densidad relativa", minimo=0, maximo=1, colores=vz.rampa_hex("inferno")),
                       descripcion="Densidad gaussiana (σ = 150 m) de los objetos clasificados «compatible con coca», "
                                   "ponderada por su probabilidad calibrada.", opacidad=0.85, visible=True),
            CapaRaster(id="prob_coca", titulo="Probabilidad calibrada «coca»", grupo="patron",
                       archivo=png("prob_coca", vz.color(por_obj(p_coca), "magma", 0, 1, alfa=0.9)),
                       leyenda=Leyenda(tipo="continua", titulo="P(coca)", minimo=0, maximo=1, colores=vz.rampa_hex("magma"))),
            CapaRaster(id="capa2", titulo="Capa 2: clase del modelo", grupo="patron",
                       archivo=png("capa2", vz.categorica(c2, colores_cod, 0.9)),
                       leyenda=Leyenda(tipo="categorica", titulo="Capa 2",
                                       entradas=[EntradaLeyenda(valor=k, color=h, etiqueta=n) for k, (n, h) in presentes.items()])),
            CapaRaster(id="incertidumbre", titulo="Incertidumbre del modelo", grupo="patron",
                       archivo=png("incertidumbre", vz.color(por_obj(entropia), "cividis", 0, 1, alfa=0.9)),
                       leyenda=Leyenda(tipo="continua", titulo="Entropía normalizada", minimo=0, maximo=1, colores=vz.rampa_hex("cividis"))),
        ] + man.capas

        # --- vectores del modelo
        gdf = gpd.read_file(dst / "vectores" / "objetos.geojson").set_index("id").to_crs(m.epsg)
        gdf = gdf.join(df[["prob_coca", "clase_modelo", "confianza", "incertidumbre"]])
        cand = gdf[gdf["clase_modelo"] == "coca"].copy()
        cand["indice"] = cand["prob_coca"]  # grafo.nucleos resume «indice_medio»
        cand, grupos, ginfo = grafo.nucleos(cand, distancia_m=100.0, ha_nucleo=5.0)
        campos = [CampoVector(id="prob_coca", titulo="P(coca) calibrada", tipo="numero", decimales=2),
                  CampoVector(id="clase_modelo", titulo="Clase del modelo", tipo="categoria"),
                  CampoVector(id="confianza", titulo="Confianza", tipo="numero", decimales=2),
                  CampoVector(id="incertidumbre", titulo="Incertidumbre", tipo="numero", decimales=2),
                  CampoVector(id="area_ha", titulo="Área", tipo="numero", unidad="ha", decimales=2),
                  CampoVector(id="tipo_nucleo", titulo="Tipo de grupo", tipo="categoria"),
                  CampoVector(id="nucleo", titulo="Grupo", tipo="numero", decimales=0)]
        for vec in man.vectores:
            vec.visible = False
        if not cand.empty:
            poligonizar.escribir_geojson(cand[[c.id for c in campos] + ["geometry"]], dst / "vectores" / "candidatos_modelo.geojson")
            man.vectores.insert(0, CapaVector(
                id="candidatos_modelo", titulo="Lotes «compatible con coca» (modelo)", grupo="patron",
                archivo="vectores/candidatos_modelo.geojson", campos=campos, campo_color="tipo_nucleo", visible=True,
                leyenda=Leyenda(tipo="categorica", titulo="Tipo de grupo", entradas=[
                    EntradaLeyenda(valor="aislado", color=vz.OKABE["amarillo"], etiqueta="Aislado"),
                    EntradaLeyenda(valor="agrupacion", color=vz.OKABE["naranja"], etiqueta="Agrupación"),
                    EntradaLeyenda(valor="nucleo", color=vz.OKABE["bermellon"], etiqueta="Núcleo")]),
                descripcion=f"Objetos con clase «compatible con coca» y probabilidad máxima ≥ {umbral_incierto:.2f}."))
        ha = float(cand["area_ha"].sum()) if not cand.empty else 0.0
        ha_mapa[v] = ha

        man.ciclo = destino
        man.presupuesto = "M"
        man.creado = datetime.now().isoformat(timespec="seconds")
        man.cifras = [c for c in man.cifras if c.id not in ("candidatos", "ha_candidatas", "nucleos")]
        man.cifras[1:1] = [
            Cifra(id="lotes_modelo", titulo="Lotes compatibles (modelo)", valor=int(es_cand.sum()),
                  nota=f"prob. máx ≥ {umbral_incierto:.2f}"),
            Cifra(id="ha_modelo", titulo="Área clasificada", valor=round(ha, 1), unidad="ha",
                  nota="del mapa; el área corregida está en Modelos"),
            Cifra(id="inciertos", titulo="Objetos inciertos", valor=int((pred == "incierto").sum())),
            Cifra(id="nucleos", titulo="Núcleos", valor=ginfo.get("nucleos", 0), nota=f"{ginfo.get('agrupaciones', 0)} agrupaciones"),
        ]
        man.advertencias = [a for a in man.advertencias
                            if not a.startswith(("Ciclo 0", "El índice es heurístico", "Las áreas candidatas no están"))]
        if sintetico:
            man.advertencias.insert(0, "ETIQUETAS SINTÉTICAS: esta corrida solo prueba la mecánica del Ciclo 1. No interpretar.")
        man.advertencias.insert(1 if sintetico else 0,
                                "Ciclo 1: clasificador entrenado con fotointerpretación; métricas y áreas con intervalo en «Modelos».")
        (dst / "manifest.json").write_text(man.model_dump_json(indent=1), encoding="utf-8")
        df.to_parquet(dst / "objetos.parquet")
    return ha_mapa


def _alinear(p, clases_modelo, clases):
    out = np.zeros((p.shape[0], len(clases)))
    for k, c in enumerate(clases_modelo):
        out[:, clases.index(c)] = p[:, k]
    s = out.sum(axis=1, keepdims=True)
    return out / np.where(s > 0, s, 1)


def guardar_resultado(res, destino: str) -> None:
    ruta = ajustes().runs / destino / "modelos" / "resultado.json"
    ruta.parent.mkdir(parents=True, exist_ok=True)
    ruta.write_text(res.model_dump_json(indent=1), encoding="utf-8")
