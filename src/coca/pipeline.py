"""Pipeline completo de una ventana (Ciclo 0: sin etiquetas).

Cada bloque ``with reg.etapa(...)`` es una etapa visible en la app, con sus vistas, parámetros,
métricas e histogramas. El resultado es ``runs/<ciclo>/<ventana>/`` con ``manifest.json``.
"""

from __future__ import annotations

import json
import os
import shutil
import time
from datetime import datetime
from pathlib import Path

import numpy as np
from PIL import Image
from rich.console import Console
from scipy import ndimage as ndi
from skimage import morphology

from . import config
from .config import ajustes
from .etapas import Registro
from .ingesta.gee import BANDAS_DW, BANDAS_S2, FuenteGEE, periodos
from .malla import Malla
from .manifiesto import (
    CampoVector,
    CapaRaster,
    CapaVector,
    Cifra,
    EntradaIndice,
    EntradaLeyenda,
    Indice,
    Leyenda,
    Manifiesto,
    Ventana,
)
from .modelos import heuristico, nosupervisado
from .objetos import grafo, poligonizar, rasgos, segmentar
from .pdi import desmezcla, fourier, hough, indices, registro, textura
from .pdi import operaciones as op
from .pdi import visual as vz
from .salidas import calor

con = Console()
B = {b: i for i, b in enumerate(BANDAS_S2)}

CLASES_C1 = {1: ("Bosque", vz.OKABE["verde"]), 2: ("Parcela estructurada", vz.OKABE["naranja"]),
             3: ("Mosaico no estructurado", vz.OKABE["purpura"]), 4: ("Sin vegetación o agua", vz.OKABE["celeste"])}
UMBRAL_CANDIDATO = 0.75  # ≈ tres de cuatro criterios fuertes; sin calibrar (ver sensibilidad en la etapa)
SEP_MARCADORES = 6      # px entre marcadores de la cuenca (60 m)
UMBRAL_FUSION = 0.12    # distancia máxima entre vectores medios para fusionar regiones vecinas


def _leyenda_continua(titulo, cmap, vmin, vmax, unidad=None) -> Leyenda:
    return Leyenda(tipo="continua", titulo=titulo, unidad=unidad, minimo=float(vmin), maximo=float(vmax),
                   colores=vz.rampa_hex(cmap))


def _leyenda_cat(titulo, clases: dict) -> Leyenda:
    return Leyenda(tipo="categorica", titulo=titulo,
                   entradas=[EntradaLeyenda(valor=k, color=c, etiqueta=n) for k, (n, c) in clases.items()])


def _por_objeto(lab: np.ndarray, valores: np.ndarray) -> np.ndarray:
    lut = np.full(lab.max() + 1, np.nan, dtype="float32")
    lut[1:] = valores
    return lut[lab]


def _recorte_interes(mascara: np.ndarray, tam: int) -> tuple[slice, slice]:
    dens = ndi.uniform_filter(mascara.astype("float32"), tam)
    h, w = mascara.shape
    m = tam // 2
    dens[:m, :] = dens[-m:, :] = 0
    dens[:, :m] = dens[:, -m:] = 0
    y, x = np.unravel_index(np.argmax(dens), dens.shape)
    return slice(y - m, y - m + tam), slice(x - m, x - m + tam)


def ejecutar(ventana: str, anio: int, ciclo: str, presupuesto: str, usar_cache: bool = True) -> Path:
    t_inicio = time.perf_counter()
    cfg = config.ventana(ventana)
    pres = config.presupuesto(presupuesto)
    aj = ajustes()
    m = Malla.desde_centro(cfg.lon, cfg.lat, cfg.km, cfg.epsg, aj.resolucion_m)
    raiz = aj.runs / ciclo / ventana
    for sub in ("etapas", "capas", "vectores"):
        shutil.rmtree(raiz / sub, ignore_errors=True)
    raiz.mkdir(parents=True, exist_ok=True)
    reg = Registro(raiz)
    fuente = FuenteGEE(m, ventana, usar_cache=usar_cache)
    res = m.res
    ha_px = m.area_px_ha()
    capas: list[CapaRaster] = []
    vectores: list[CapaVector] = []
    advertencias: list[str] = []

    def capa(id, titulo, grupo, rgba, leyenda, descripcion=None, opacidad=0.85, visible=False):
        ruta = raiz / "capas" / f"{id}.png"
        ruta.parent.mkdir(parents=True, exist_ok=True)
        if rgba.shape[-1] == 3:
            rgba = np.dstack([rgba, np.full(rgba.shape[:2], 255, "uint8")])
        Image.fromarray(rgba).save(ruta, optimize=True)
        capas.append(CapaRaster(id=id, titulo=titulo, grupo=grupo, archivo=f"capas/{id}.png", leyenda=leyenda,
                                descripcion=descripcion, opacidad=opacidad, visible=visible))

    con.rule(f"[bold]{cfg.titulo} · {anio} · ciclo {ciclo} · presupuesto {presupuesto}")

    # ================================================================== 1. Adquisición
    with reg.etapa("adquisicion", "Adquisición: Sentinel-2 crudo", "adquisicion",
                   "Formación de imagen, sensores, resolución, ruido y rango dinámico", [1, 2, 3],
                   "Escena Sentinel-2 L2A sin procesar. El sensor MSI mide 13 bandas con cuantización de 12 bits; "
                   "se usan 10 bandas (10 m: B2, B3, B4, B8; 20 m: B5, B6, B7, B8A, B11, B12). Las nubes y sus "
                   "sombras son el ruido dominante en el Catatumbo; Cloud Score+ estima, por píxel, qué tan "
                   "despejada está la observación.") as e:
        tipo = pres.periodos
        decision = []
        for t in ("bimestral", "trimestral", "semestral"):
            if ["bimestral", "trimestral", "semestral"].index(t) < ["bimestral", "trimestral", "semestral"].index(tipo):
                continue
            cob = fuente.cobertura_s2(anio, t, pres.cs_umbral)
            decision.append(f"{t}: mín {min(cob['cobertura']):.1%}")
            if min(cob["cobertura"]) >= pres.cobertura_minima:
                tipo = t
                break
        else:
            advertencias.append("Ninguna agrupación temporal alcanzó la cobertura mínima; se usa semestral.")
            tipo = "semestral"
        ps = periodos(anio, tipo)
        crudo = fuente.crudo_s2(f"{anio}-01-01", f"{anio}-03-01")
        bc = crudo["bandas"]
        rgb_crudo = vz.rgb(bc[B["B4"]], bc[B["B3"]], bc[B["B2"]])
        e.vista("color_verdadero", f"Escena cruda {crudo['fecha']} · color verdadero (4-3-2)", rgb_crudo, rol="entrada")
        e.vista("falso_color", "Falso color infrarrojo (8-4-3): la vegetación se ve roja",
                vz.rgb(bc[B["B8"]], bc[B["B4"]], bc[B["B3"]]))
        e.vista("cloud_score", "Cloud Score+ (0 = nube/sombra, 1 = despejado)",
                vz.color(crudo["cs"], "cividis", 0, 1))
        ys, xs = _recorte_interes(np.ones(bc[0].shape, bool), 60)
        e.vista("pixeles", "Detalle 60×60 px ampliado ×8: cada cuadro es un píxel de 10 m",
                vz.ampliar(rgb_crudo[ys, xs], 8))
        e.histograma("Reflectancia B4 (rojo)", bc[B["B4"]], rango=(0, 0.3))
        e.histograma("Reflectancia B8 (NIR)", bc[B["B8"]], rango=(0, 0.6))
        e.param(sensor="Sentinel-2 MSI, nivel L2A (reflectancia de superficie)", escena=str(crudo["fecha"]),
                bandas=", ".join(BANDAS_S2), resolucion_m=res, cuantizacion_bits=12,
                malla=f"{m.ancho}×{m.alto} px · EPSG:{m.epsg}")
        e.metrica(fraccion_nubosa_escena=float((crudo["cs"] < pres.cs_umbral).mean()),
                  area_ventana_ha=m.ancho * m.alto * ha_px)

    # ================================================================== 2. Compuestos
    with reg.etapa("compuestos", "Máscara de nubes y compuestos temporales", "adquisicion",
                   "Procesamiento de píxeles; filtros no lineales (mediana en el tiempo)", [6, 7],
                   "Cada píxel con Cloud Score+ menor al umbral se descarta en cada escena, y con las "
                   "observaciones restantes se toma la mediana temporal por periodo. La mediana es un filtro "
                   "no lineal en el eje del tiempo: elimina nubes residuales y sombras sin promediar valores "
                   "atípicos. La compuerta elige la agrupación más fina que alcance la cobertura mínima.",
                   formula="Compuesto(x, y) = mediana{ Iₜ(x, y) : CS⁺ₜ(x, y) ≥ umbral }") as e:
        s2 = fuente.compuestos_s2(anio, tipo, pres.cs_umbral)
        serie, anual = s2["serie"], s2["anual"]
        cob = fuente.cobertura_s2(anio, tipo, pres.cs_umbral)
        lo, hi = vz.percentiles(np.stack([anual[B["B4"]], anual[B["B3"]], anual[B["B2"]]]))
        e.vista("crudo", "Escena cruda (con nubes)", vz.rgb(bc[B["B4"]], bc[B["B3"]], bc[B["B2"]]), rol="entrada")
        e.vista("compuesto_p1", f"Compuesto {ps[0].nombre} ({ps[0].inicio} a {ps[0].fin})",
                (np.dstack([vz.estirar(serie[0, B[b]], lo, hi) for b in ("B4", "B3", "B2")]) * 255).astype("uint8"))
        e.vista("compuesto_anual", f"Compuesto anual {anio}",
                (np.dstack([vz.estirar(anual[B[b]], lo, hi) for b in ("B4", "B3", "B2")]) * 255).astype("uint8"))
        e.vista("observaciones", f"Observaciones válidas por píxel en {ps[0].nombre}",
                vz.color(cob["conteo"][0], "viridis", 0, max(1, float(np.nanmax(cob["conteo"][0])))))
        e.histograma(f"Observaciones válidas por píxel ({ps[0].nombre})", cob["conteo"][0],
                     bins=int(max(2, np.nanmax(cob["conteo"][0]) + 1)))
        e.param(agrupacion=tipo, periodos=len(ps), umbral_cloud_score=pres.cs_umbral,
                cobertura_minima=pres.cobertura_minima, compuerta=" → ".join(decision))
        e.metrica(**{f"cobertura_{p.nombre}": c for p, c in zip(ps, cob["cobertura"], strict=True)},
                  **{f"escenas_{p.nombre}": n for p, n in zip(ps, cob["escenas"], strict=True)})
    escenas_total = int(sum(cob["escenas"]))
    rgb_anual = (np.dstack([vz.estirar(anual[B[b]], lo, hi) for b in ("B4", "B3", "B2")]) * 255).astype("uint8")

    # ================================================================== 3. Remuestreo y aliasing
    idx_anual = indices.indices(anual)
    ndvi_anual = idx_anual["NDVI"]
    with reg.etapa("muestreo", "Remuestreo y aliasing", "realce", "Muestreo, aliasing", [10],
                   "Las bandas de 20 m se llevan a la malla de 10 m por interpolación bilineal. Para mostrar el "
                   "aliasing, el NDVI se submuestrea ×4 (a 40 m) de dos formas: tomando un píxel de cada 4 "
                   "(sin filtro) y suavizando antes con un gaussiano (antialiasing). Sin filtro previo, las "
                   "frecuencias por encima del nuevo Nyquist se pliegan y aparecen patrones falsos.",
                   formula="Nyquist: f_max = 1/(2Δx).  Δx = 10 m → 0,05 ciclos/m;  Δx = 40 m → 0,0125 ciclos/m") as e:
        f = 4
        ys, xs = _recorte_interes(np.ones(ndvi_anual.shape, bool), 160)
        rec = op.rellenar_nan(ndvi_anual[ys, xs])
        ingenuo = rec[::f, ::f]
        prefiltro = ndi.gaussian_filter(rec, sigma=0.5 * f)[::f, ::f]
        ref = rec.reshape(rec.shape[0] // f, f, rec.shape[1] // f, f).mean(axis=(1, 3))
        rmse_i = float(np.sqrt(np.mean((ingenuo - ref) ** 2)))
        rmse_p = float(np.sqrt(np.mean((prefiltro - ref) ** 2)))
        lo_n, hi_n = 0.2, 0.95
        e.vista("original", "NDVI a 10 m (recorte 160×160 px)", vz.ampliar(vz.color(rec, "viridis", lo_n, hi_n)[..., :3], 3),
                rol="entrada")
        e.vista("sin_filtro", "Submuestreo ×4 sin filtro (aliasing)",
                vz.ampliar(vz.color(ingenuo, "viridis", lo_n, hi_n)[..., :3], 3 * f))
        e.vista("con_filtro", "Submuestreo ×4 con prefiltro gaussiano",
                vz.ampliar(vz.color(prefiltro, "viridis", lo_n, hi_n)[..., :3], 3 * f))
        e.param(factor=f, sigma_prefiltro_px=0.5 * f, interpolacion_20m="bilineal")
        e.metrica(rmse_sin_filtro=rmse_i, rmse_con_filtro=rmse_p,
                  reduccion_error=f"{(1 - rmse_p / rmse_i):.0%}" if rmse_i > 0 else None)

    # ================================================================== 4. Realce
    with reg.etapa("realce", "Realce de contraste (solo visualización)", "realce",
                   "Color, rango dinámico y operaciones de punto", [3, 6],
                   "La reflectancia ocupa un rango estrecho (0–0,3), así que mostrada tal cual se ve oscura. "
                   "Se comparan tres transformaciones de punto: estiramiento lineal por percentiles 2–98, "
                   "ecualización global del histograma y CLAHE (ecualización adaptativa con límite de contraste) "
                   "sobre la luminancia en espacio Lab, para no alterar el matiz. Los índices y la clasificación "
                   "NUNCA usan la imagen realzada: el valor físico se conserva.",
                   formula="Estiramiento: s = (r − p₂)/(p₉₈ − p₂).  CLAHE: ecualización por bloques con recorte del histograma") as e:
        lineal = vz.lineal_sin_estirar(anual[B["B4"]], anual[B["B3"]], anual[B["B2"]], maximo=1.0)
        eq = op.ecualizar(rgb_anual)
        cl = op.clahe_luminancia(rgb_anual, 0.01)
        e.vista("lineal", "Reflectancia sin realzar (0–1 → 0–255)", lineal, rol="entrada")
        e.vista("percentiles", "Estiramiento por percentiles 2–98", rgb_anual)
        e.vista("ecualizacion", "Ecualización global del histograma", eq)
        e.vista("clahe", "CLAHE sobre luminancia (Lab)", cl)
        lum = lambda x: x[..., :3].astype("float32").mean(axis=2)  # noqa: E731
        e.histograma("Luminancia sin realzar", lum(lineal), bins=64, rango=(0, 255))
        e.histograma("Luminancia estirada", lum(rgb_anual), bins=64, rango=(0, 255))
        e.histograma("Luminancia CLAHE", lum(cl), bins=64, rango=(0, 255))
        e.param(percentiles="2–98", clahe_limite=0.01, espacio="CIE Lab (canal L)")
        e.metrica(rango_dinamico_usado_sin_realce=f"{lum(lineal).max() / 255:.0%}")
    capa("color_verdadero", f"Color verdadero {anio} (compuesto anual)", "base", rgb_anual,
         Leyenda(tipo="categorica", titulo="Composición 4-3-2"), "Mediana anual sin nubes, estirada 2–98 %.",
         opacidad=1.0, visible=True)
    capa("falso_color", "Falso color infrarrojo (8-4-3)", "base",
         vz.rgb(anual[B["B8"]], anual[B["B4"]], anual[B["B3"]]),
         Leyenda(tipo="categorica", titulo="Composición 8-4-3"), "Vegetación en rojo; suelo y agua en cian/oscuro.",
         opacidad=1.0)

    # ================================================================== 5. Reducción de ruido
    s1 = fuente.compuestos_s1(anio, tipo)
    vh_lin = s1["anual_lin"][1]
    with reg.etapa("ruido", "Reducción de ruido: mediana, gaussiano y Lee", "realce",
                   "Convolución; filtros lineales y no lineales", [7],
                   "Tres filtros con propósitos distintos. Mediana 3×3 (no lineal): elimina valores aislados "
                   "sin difuminar bordes. Gaussiano σ = 1 px (lineal, convolución): suaviza el NDVI antes de "
                   "extraer bordes. Lee 7×7 (adaptativo): el radar tiene ruido multiplicativo (moteado); el "
                   "filtro suaviza donde la escena es homogénea y respeta los bordes donde la varianza local es alta.",
                   formula="Lee: x̂ = μ + k(x − μ),  k = σ²ₓ / (σ²ₓ + μ²/L)") as e:
        vh_lee = op.lee(vh_lin, 7, looks=4.4)
        lo_db, hi_db = vz.percentiles(indices.a_db(vh_lin))
        e.vista("vh_crudo", "Sentinel-1 VH (dB), mediana anual sin filtrar", vz.gris(indices.a_db(vh_lin), lo_db, hi_db),
                rol="entrada")
        e.vista("vh_lee", "VH tras filtro de Lee 7×7", vz.gris(indices.a_db(vh_lee), lo_db, hi_db))
        ys, xs = _recorte_interes(np.ones(ndvi_anual.shape, bool), 100)
        nd_med = op.mediana(ndvi_anual, 3)
        nd_gau = op.gaussiano(ndvi_anual, 1.0)
        e.vista("ndvi_crudo", "NDVI (recorte ×4)", vz.ampliar(vz.color(ndvi_anual[ys, xs], "viridis", 0.2, 0.95)[..., :3], 4))
        e.vista("ndvi_mediana", "NDVI tras mediana 3×3", vz.ampliar(vz.color(nd_med[ys, xs], "viridis", 0.2, 0.95)[..., :3], 4))
        e.vista("ndvi_gauss", "NDVI tras gaussiano σ = 1", vz.ampliar(vz.color(nd_gau[ys, xs], "viridis", 0.2, 0.95)[..., :3], 4))
        e.param(mediana="3×3", gaussiano_sigma_px=1.0, lee_ventana="7×7", lee_looks=4.4,
                orbita_s1=str(s1["pase"]), escenas_s1=int(s1["escenas"]))
        e.metrica(moteado_vh_antes=op.indice_moteado(vh_lin), moteado_vh_despues=op.indice_moteado(vh_lee))

    # ================================================================== 6. Índices y fenología
    with reg.etapa("indices", "Índices espectrales y fenología", "indices",
                   "Procesamiento de píxeles (aritmética entre bandas)", [6],
                   "Seis índices normalizados por periodo y sus estadísticas anuales. La amplitud del NDVI mide "
                   "cuánto cambia el verdor en el año: un arbusto perenne cosechado varias veces no sigue la "
                   "estacionalidad de lluvias de un pasto (hipótesis H1). El radar aporta estructura del dosel "
                   "aunque haya nubes.",
                   formula=" · ".join(f"{k} = {v}" for k, v in indices.FORMULAS.items())) as e:
        idx_serie = indices.indices(serie)  # cada uno (T, H, W)
        est = {**indices.estadisticas_temporales(idx_serie["NDVI"], "ndvi"),
               **indices.estadisticas_temporales(idx_serie["NDMI"], "ndmi")}
        ndwi_media = np.nanmean(idx_serie["NDWI"], axis=0)
        vv_db = indices.a_db(s1["serie_lin"][:, 0])
        vh_db = indices.a_db(s1["serie_lin"][:, 1])
        vh_media = np.nanmean(vh_db, axis=0)
        vhvv_media = np.nanmean(vh_db - vv_db, axis=0)
        e.vista("ndvi_media", "NDVI medio anual", vz.color(est["ndvi_media"], "viridis", 0.2, 0.95), rol="entrada")
        e.vista("ndvi_amp", "Amplitud anual del NDVI (máx − mín)", vz.color(est["ndvi_amp"], "magma", 0, 0.6))
        e.vista("ndmi_media", "NDMI medio (humedad de la vegetación)", vz.color(est["ndmi_media"], "cividis", -0.1, 0.5))
        e.vista("ndwi_media", "NDWI medio (agua)", vz.color(ndwi_media, "Blues", -0.7, 0.3))
        t = idx_serie["NDVI"]
        sel = [0, len(t) // 2, len(t) - 1]
        e.vista("temporal_rgb", f"Composición temporal NDVI (R={ps[sel[0]].nombre}, G={ps[sel[1]].nombre}, "
                f"B={ps[sel[2]].nombre}): el color revela cambios en el año",
                vz.rgb(t[sel[0]], t[sel[1]], t[sel[2]], conjunto=True))
        # Perfil fenológico medio por cobertura (referencia externa: Dynamic World)
        ctx = fuente.contexto(anio)
        dw_arg = np.argmax(np.nan_to_num(ctx["dw"], nan=-1), axis=0)
        fig, ax = vz.figura(7, 3.6)
        for k, nombre, h in ((0, "Árboles", vz.OKABE["verde"]), (1, "Cultivos", vz.OKABE["naranja"]),
                             (2, "Pasto", vz.OKABE["amarillo"]), (3, "Arbustos/rastrojo", vz.OKABE["purpura"])):
            msk = dw_arg == k
            if msk.sum() < 50:
                continue
            curva = [float(np.nanmean(t[i][msk])) for i in range(len(t))]
            ax.plot([p.nombre for p in ps], curva, "-o", color=h, label=f"{nombre} ({msk.mean():.0%})", lw=2, ms=4)
        ax.set_ylabel("NDVI medio")
        ax.set_title("Perfil fenológico por cobertura (máscara de referencia: Dynamic World)", fontsize=9)
        ax.legend(fontsize=7, facecolor=vz.FONDO_FIG, labelcolor=vz.TEXTO_FIG, edgecolor="#334155")
        ax.grid(alpha=0.15)
        e.figura("fenologia", "Perfil fenológico medio por cobertura", fig)
        e.histograma("NDVI medio", est["ndvi_media"], rango=(-0.2, 1))
        e.histograma("Amplitud del NDVI", est["ndvi_amp"], rango=(0, 1))
        e.param(indices="NDVI, NDWI, NDMI, NDRE, SAVI, EVI", periodos=len(ps), radar="VV, VH, VH/VV (dB)")
        e.metrica(ndvi_medio_ventana=float(np.nanmean(est["ndvi_media"])), amp_media=float(np.nanmean(est["ndvi_amp"])))
    capa("ndvi_media", "NDVI medio anual", "indices", vz.color(est["ndvi_media"], "viridis", 0.2, 0.95),
         _leyenda_continua("NDVI medio", "viridis", 0.2, 0.95))
    capa("ndvi_amp", "Amplitud anual del NDVI", "indices", vz.color(est["ndvi_amp"], "magma", 0, 0.6),
         _leyenda_continua("Amplitud NDVI", "magma", 0, 0.6))
    capa("ndmi_media", "NDMI medio", "indices", vz.color(est["ndmi_media"], "cividis", -0.1, 0.5),
         _leyenda_continua("NDMI medio", "cividis", -0.1, 0.5))
    capa("vh_media", "Radar VH medio (dB)", "indices", vz.color(vh_media, "gray", lo_db, hi_db),
         _leyenda_continua("VH", "gray", lo_db, hi_db, "dB"))

    # ================================================================== 6b. Registro
    with reg.etapa("registro", "Registro: correlación de fase, ORB y RANSAC", "realce",
                   "Correlación, template matching; puntos de interés ORB; transformación afín, correspondencias y RANSAC",
                   [8, 12, 13],
                   "Dos comprobaciones. (1) La correlación de fase estima, con precisión subpíxel, el desplazamiento "
                   "entre el NDVI de cada periodo y el del primero: si los compuestos están bien alineados debe ser "
                   "≈ 0 px. (2) Para medir el método de registro que se usa con imágenes de otra fuente, se deforma "
                   "una copia de la banda NIR con una transformación conocida; ORB detecta puntos de interés "
                   "invariantes a rotación, se emparejan sus descriptores binarios y RANSAC estima la transformación "
                   "afín descartando correspondencias falsas. El error se mide contra la transformación real.",
                   formula="Fase: R = F·G* / |F·G*| → pico en (Δx, Δy).  RANSAC: modelo con más inliers (residuo ≤ 1,5 px)") as e:
        desps = []
        for i in range(1, len(ps)):
            d, _ = registro.fase(idx_serie["NDVI"][0], idx_serie["NDVI"][i])
            desps.append(float(np.hypot(*d)))
        nir = anual[B["B8"]]
        r = registro.demo_orb_ransac(nir, rot_deg=4.0, tras=(14.3, -9.1))
        g = lambda a: vz.gris(a, 0, 1)  # noqa: E731
        e.vista("tablero_antes", "Damero original / deformada: los bordes no coinciden",
                g(registro.tablero(r["original"], r["movida"])), rol="entrada")
        e.vista("tablero_despues", "Damero original / corregida con la transformación de RANSAC",
                g(registro.tablero(r["original"], r["corregida"])))
        fig, ax = vz.figura(9, 4.6)
        ancho = r["original"].shape[1]
        ax.imshow(np.hstack([r["original"], r["movida"]]), cmap="gray")
        inl = np.flatnonzero(r["inliers"])
        rng = np.random.default_rng(0)
        for j in rng.choice(inl, size=min(60, len(inl)), replace=False):
            p1 = r["k1"][r["pares"][j, 0]]
            p2 = r["k2"][r["pares"][j, 1]]
            ax.plot([p1[1], p2[1] + ancho], [p1[0], p2[0]], color=vz.OKABE["amarillo"], lw=0.6, alpha=0.8)
        out = np.flatnonzero(~r["inliers"])
        for j in out[:40]:
            p1 = r["k1"][r["pares"][j, 0]]
            p2 = r["k2"][r["pares"][j, 1]]
            ax.plot([p1[1], p2[1] + ancho], [p1[0], p2[0]], color=vz.OKABE["bermellon"], lw=0.5, alpha=0.6)
        ax.set_axis_off()
        ax.set_title(f"Correspondencias ORB: {r['n_inliers']} inliers (amarillo) de {r['n_pares']}; "
                     "atípicos descartados por RANSAC (rojo)", fontsize=9)
        e.figura("correspondencias", "Correspondencias ORB y selección de RANSAC", fig)
        e.param(rotacion_real_deg=r["rot_real"], traslacion_real_px=r["tras_centro_real"], orb_puntos=600,
                residuo_ransac_px=1.5)
        e.metrica(desplazamiento_max_entre_periodos_px=max(desps) if desps else 0.0,
                  rotacion_estimada_deg=r["rot_est"], traslacion_estimada_px=r["tras_est"],
                  correspondencias=r["n_pares"], inliers=r["n_inliers"],
                  error_medio_px=r["error_medio_px"], error_max_px=r["error_max_px"])

    # ================================================================== 7. Umbralización
    with reg.etapa("umbral", "Umbralización: Otsu y umbral adaptativo", "segmentacion",
                   "Segmentación binaria: umbral fijo, Otsu y adaptativo", [4],
                   "Otsu elige el umbral que maximiza la varianza entre clases del histograma del NDVI medio "
                   "(vegetación / sin vegetación). Dentro de la vegetación, un segundo Otsu sobre el NDMI separa "
                   "el dosel húmedo y continuo (bosque candidato), exigiendo además que el NDVI mínimo del año "
                   "siga por encima del umbral (el bosque no se cosecha). El agua se marca con NDWI > 0,2. El "
                   "umbral adaptativo compara cada píxel con la media gaussiana de su vecindario (51×51).",
                   formula="Otsu: t* = argmaxₜ ω₀(t)·ω₁(t)·[μ₀(t) − μ₁(t)]²") as e:
        ndvi_s = op.mediana(est["ndvi_media"], 3)
        t_otsu = op.otsu(ndvi_s)
        t_veg = float(np.clip(t_otsu, 0.25, 0.5))
        veg = ndvi_s > t_veg
        agua = ndwi_media > 0.2
        t_ndmi = op.otsu(est["ndmi_media"], veg)
        bosque_crudo = veg & (est["ndmi_media"] > t_ndmi) & (np.nan_to_num(est["ndvi_min"]) > t_veg)
        adapt = ndvi_s > op.umbral_adaptativo(ndvi_s, 51)
        e.vista("ndvi", "NDVI medio filtrado (mediana 3×3)", vz.color(ndvi_s, "viridis", 0.2, 0.95), rol="entrada")
        e.vista("vegetacion", f"Vegetación: NDVI > {t_veg:.3f} (Otsu acotado a 0,25–0,50)", vz.mascara_sobre(rgb_anual, veg, vz.OKABE["verde"]))
        e.vista("bosque_crudo", f"Bosque candidato: NDMI > {t_ndmi:.3f} y NDVI mín > {t_veg:.3f}",
                vz.mascara_sobre(rgb_anual, bosque_crudo, vz.OKABE["verde"], 0.6))
        e.vista("agua", "Agua: NDWI > 0,20", vz.mascara_sobre(rgb_anual, agua, vz.OKABE["celeste"], 0.8))
        e.vista("adaptativo", "Umbral adaptativo (gaussiano 51×51): resalta lo localmente más verde",
                vz.mascara_sobre(rgb_anual, adapt, vz.OKABE["amarillo"], 0.5))
        e.histograma("NDVI medio", ndvi_s, rango=(-0.2, 1), umbral=t_veg, umbral_etiqueta=f"Umbral {t_veg:.3f} (Otsu acotado)")
        e.histograma("NDMI medio (solo vegetación)", np.where(veg, est["ndmi_media"], np.nan), rango=(-0.2, 0.6),
                     umbral=t_ndmi, umbral_etiqueta=f"Otsu {t_ndmi:.3f}")
        e.param(umbral_partida_ndvi=0.35, otsu_ndvi=t_otsu, umbral_ndvi_usado=t_veg, otsu_ndmi=t_ndmi,
                umbral_ndwi=0.2, bloque_adaptativo=51)
        e.metrica(fraccion_vegetacion=float(veg.mean()), fraccion_bosque_candidato=float(bosque_crudo.mean()),
                  fraccion_agua=float(agua.mean()))

    # ================================================================== 8. Bordes
    with reg.etapa("bordes", "Bordes: Sobel, gradiente multibanda y Canny", "segmentacion",
                   "Bordes: Sobel y Canny; extracción de contornos", [11],
                   "Sobel estima el gradiente con dos máscaras 3×3 (horizontal y vertical); su magnitud marca "
                   "los cambios bruscos y su dirección la orientación del lindero. Un lindero entre lotes puede "
                   "verse en una banda y no en otra, así que se combina el máximo de las magnitudes de cinco "
                   "capas normalizadas. Canny (suavizado, supresión de no máximos e histéresis) produce bordes "
                   "de un píxel de grosor.",
                   formula="|∇I| = √(Gₓ² + G_y²),  θ = atan2(G_y, Gₓ);  Canny: histéresis con umbrales en cuantiles 0,75 / 0,92") as e:
        ndvi_g = op.gaussiano(est["ndvi_media"], 1.0)
        mag, ang = op.sobel(ndvi_g)
        grad = op.gradiente_multibanda([est["ndvi_media"], est["ndvi_amp"], est["ndmi_media"],
                                        anual[B["B11"]], vh_media])
        bordes = op.canny(ndvi_g, sigma=1.0, bajo=0.75, alto=0.92)
        from matplotlib.colors import hsv_to_rgb

        hsv = np.dstack([(ang + np.pi) / (2 * np.pi), np.ones_like(ang), vz.estirar(mag)])
        e.vista("ndvi_suave", "NDVI suavizado (gaussiano σ = 1)", vz.color(ndvi_g, "viridis", 0.2, 0.95), rol="entrada")
        e.vista("sobel", "Magnitud de Sobel", vz.gris(mag))
        e.vista("direccion", "Dirección del gradiente (matiz) ponderada por magnitud",
                (hsv_to_rgb(hsv) * 255).astype("uint8"))
        e.vista("multibanda", "Gradiente multibanda (máx. de 5 capas)", vz.gris(grad))
        e.vista("canny", "Bordes de Canny sobre color verdadero", vz.mascara_sobre(rgb_anual, bordes, vz.OKABE["amarillo"], 1.0))
        e.histograma("Magnitud de Sobel", mag, bins=64)
        e.param(sigma_canny=1.0, cuantil_bajo=0.75, cuantil_alto=0.92,
                capas_gradiente="NDVI medio, amplitud NDVI, NDMI medio, B11, VH")
        e.metrica(fraccion_bordes=float(bordes.mean()))

    # ================================================================== 9. Morfología
    with reg.etapa("morfologia", "Morfología matemática", "segmentacion", "Operaciones morfológicas", [10],
                   "Apertura (erosión → dilatación) quita salientes y conexiones finas; cierre (dilatación → "
                   "erosión) rellena entradas y huecos pequeños. Con un disco de radio 2 px (20 m) se limpia la "
                   "máscara de bosque, se descartan parches de bosque menores a 1 ha y objetos agropecuarios "
                   "menores a 0,25 ha (25 px). El cierre de los bordes de Canny une los cortes del lindero. El "
                   "relleno de huecos del bosque menos el bosque da los claros totalmente encerrados por bosque.",
                   formula="Apertura: A ∘ B = (A ⊖ B) ⊕ B.  Cierre: A • B = (A ⊕ B) ⊖ B.  Claros = relleno(bosque) − bosque") as e:
        bosque = op.limpiar(bosque_crudo, radio=2, min_px=100, rellenar_px=25)
        agua_l = morphology.remove_small_objects(morphology.opening(agua, morphology.disk(1)), min_size=10)
        agro = veg & ~bosque & ~agua_l
        agro = morphology.remove_small_objects(morphology.opening(agro, morphology.disk(1)), min_size=pres.min_objeto_px)
        sin_veg = (~veg | agua_l) & ~bosque
        bordes_c = morphology.closing(bordes, morphology.disk(1))
        claros = op.claros_encerrados(bosque, min_px=10, max_px=600)
        e.vista("bosque_crudo", "Bosque candidato (umbral)", vz.mascara_sobre(rgb_anual, bosque_crudo, vz.OKABE["verde"], 0.6),
                rol="entrada")
        e.vista("bosque_limpio", "Bosque tras apertura, cierre y descarte < 1 ha",
                vz.mascara_sobre(rgb_anual, bosque, vz.OKABE["verde"], 0.6))
        e.vista("agro", "Máscara agropecuaria (vegetación − bosque − agua, sin objetos < 0,25 ha)",
                vz.mascara_sobre(rgb_anual, agro, vz.OKABE["purpura"], 0.6))
        e.vista("bordes_cerrados", "Bordes de Canny tras cierre (disco r = 1)", vz.gris(bordes_c.astype("float32"), 0, 1))
        e.vista("claros", "Claros encerrados por bosque (0,1–6 ha)", vz.mascara_sobre(rgb_anual, claros, vz.OKABE["bermellon"], 0.85))
        e.param(elemento_estructurante="disco r = 2 px (20 m)", bosque_min_ha=1.0, objeto_min_ha=pres.min_objeto_px * ha_px,
                claro_min_ha=10 * ha_px, claro_max_ha=600 * ha_px)
        e.metrica(px_bosque_antes=int(bosque_crudo.sum()), px_bosque_despues=int(bosque.sum()),
                  ha_agropecuaria=float(agro.sum() * ha_px), claros_encerrados=int(ndi.label(claros)[1]))

    # ================================================================== 10. Segmentación
    with reg.etapa("segmentacion", "Segmentación en objetos (cuenca + grafo de regiones)", "objetos",
                   "Segmentación; detección de objetos e integración", [4, 16],
                   "Dentro de la máscara agropecuaria, la transformada de cuenca (watershed) inunda el gradiente "
                   "multibanda desde marcadores en sus mínimos locales; los bordes de Canny actúan como "
                   "divisorias. Luego un grafo de adyacencia de regiones (RAG) une vecinos cuyo vector medio "
                   "(NDVI, amplitud, NDMI, B11) difiere menos que el umbral. Los objetos menores a 0,25 ha se "
                   "absorben en su vecino.",
                   formula="Fusión RAG: unir (i, j) si ‖μᵢ − μⱼ‖₂ < umbral") as e:
        def norm(a):
            lo_, hi_ = np.nanpercentile(a, (2, 98))
            return np.clip((op.rellenar_nan(a) - lo_) / (hi_ - lo_ + 1e-9), 0, 1)

        rasgos_img = np.dstack([norm(est["ndvi_media"]), norm(est["ndvi_amp"]), norm(est["ndmi_media"]),
                                norm(anual[B["B11"]])])
        lab, info = segmentar.segmentar(grad, bordes_c, agro, rasgos_img, sep=SEP_MARCADORES,
                                        umbral_fusion=UMBRAL_FUSION, min_px=pres.min_objeto_px)
        rng = np.random.default_rng(1)
        paleta = (rng.uniform(0.25, 1, (lab.max() + 1, 3)) * 255).astype("uint8")
        paleta[0] = 0
        aleatorio = paleta[lab]
        ys, xs = _recorte_interes(agro, 120)
        e.vista("rgb", "Color verdadero", rgb_anual, rol="entrada")
        e.vista("objetos", f"{lab.max()} objetos (lindero en amarillo)", vz.bordes_sobre(rgb_anual, lab))
        e.vista("colores", "Objetos en colores aleatorios", aleatorio)
        e.vista("detalle", "Detalle 120×120 px ampliado ×4", vz.ampliar(vz.bordes_sobre(rgb_anual, lab)[ys, xs], 4))
        e.param(separacion_marcadores_px=SEP_MARCADORES, umbral_fusion_rag=UMBRAL_FUSION, min_objeto_px=pres.min_objeto_px)
        e.metrica(**info)

    # ================================================================== 11. Polígonos
    with reg.etapa("poligonos", "Contornos y poligonización", "objetos", "Extracción de contornos", [11],
                   "Cada objeto se convierte en un polígono georreferenciado siguiendo su contorno de píxeles. El "
                   "contorno ráster es una escalera; la simplificación de Douglas-Peucker con tolerancia de medio "
                   "píxel (5 m) elimina vértices redundantes sin deformar el lindero.",
                   formula="Douglas-Peucker: se conserva un vértice si su distancia a la cuerda supera ε = 5 m") as e:
        gdf, pinfo = poligonizar.poligonos(lab, m, tolerancia_m=5.0)
        ys, xs = _recorte_interes(agro, 50)
        fig, axs = vz.figura(9, 4.6, ncols=2)
        ext = [m.x0 + xs.start * res, m.x0 + xs.stop * res, m.y0 - ys.stop * res, m.y0 - ys.start * res]
        sub = gdf.cx[ext[0]:ext[1], ext[2]:ext[3]]
        from rasterio.features import shapes as _shapes
        from shapely.geometry import shape as _shape

        for a_, titulo in zip(axs, ("Contorno ráster (escalera)", "Simplificado Douglas-Peucker (ε = 5 m)"), strict=True):
            a_.imshow(rgb_anual[ys, xs], extent=ext)
            a_.set_title(titulo, fontsize=9)
            a_.set_xticks([])
            a_.set_yticks([])
        sub_lab = lab[ys, xs]
        from rasterio.transform import from_origin

        for geom, val in _shapes(sub_lab.astype(np.int32), mask=sub_lab > 0, transform=from_origin(ext[0], ext[3], res, res)):
            gx, gy = _shape(geom).exterior.xy
            axs[0].plot(gx, gy, color=vz.OKABE["amarillo"], lw=0.8)
        for g_ in sub.geometry:
            for p_ in ([g_] if g_.geom_type == "Polygon" else list(g_.geoms)):
                gx, gy = p_.exterior.xy
                axs[1].plot(gx, gy, color=vz.OKABE["amarillo"], lw=0.8)
                axs[1].plot(gx, gy, "o", color=vz.OKABE["bermellon"], ms=1.5)
        axs[0].set_xlim(ext[0], ext[1]); axs[0].set_ylim(ext[2], ext[3])  # noqa: E702
        axs[1].set_xlim(ext[0], ext[1]); axs[1].set_ylim(ext[2], ext[3])  # noqa: E702
        e.figura("simplificacion", "Contorno ráster frente a polígono simplificado (recorte 500×500 m)", fig)
        e.param(**pinfo)
        e.metrica(poligonos=len(gdf), reduccion_vertices=f"{1 - pinfo['vertices_simplificados'] / max(pinfo['vertices_raster'], 1):.0%}")

    # ================================================================== 12. Forma
    with reg.etapa("forma", "Propiedades geométricas y momentos invariantes", "objetos",
                   "Propiedades geométricas y momentos invariantes", [5],
                   "Por objeto: área, perímetro, compacidad (1 = círculo), rectangularidad (área sobre el "
                   "rectángulo mínimo rotado; 1 = rectángulo perfecto), excentricidad, solidez (área sobre la "
                   "envolvente convexa) y los siete momentos de Hu, invariantes a traslación, escala y rotación. "
                   "La parcela estructurada concentra rectangularidad alta; el lote irregular, baja.",
                   formula="Compacidad = 4πA/P²;  Rectangularidad = A / A_rect.mín;  Solidez = A / A_convexa") as e:
        df = rasgos.forma(lab, res)
        e.vista("rgb", "Objetos", vz.bordes_sobre(rgb_anual, lab), rol="entrada")
        e.vista("compacidad", "Compacidad por objeto", vz.color(_por_objeto(lab, df["compacidad"].to_numpy()), "viridis", 0, 0.8))
        e.vista("rectangularidad", "Rectangularidad por objeto",
                vz.color(_por_objeto(lab, df["rectangularidad"].to_numpy()), "viridis", 0.3, 1))
        e.vista("area", "Área por objeto (ha, escala 0–5)", vz.color(_por_objeto(lab, df["area_ha"].to_numpy()), "magma", 0, 5))
        e.histograma("Área (ha)", df["area_ha"].to_numpy(), bins=40, rango=(0, 10))
        e.histograma("Compacidad", df["compacidad"].to_numpy(), bins=40, rango=(0, 1))
        e.histograma("Rectangularidad", df["rectangularidad"].to_numpy(), bins=40, rango=(0, 1), umbral=0.65,
                     umbral_etiqueta="0,65 (estructurada)")
        e.metrica(area_media_ha=float(df["area_ha"].mean()), area_mediana_ha=float(df["area_ha"].median()),
                  fraccion_menor_1ha=float((df["area_ha"] < 1).mean()), rectangularidad_media=float(df["rectangularidad"].mean()))

    # ================================================================== 12b. Hough
    with reg.etapa("hough", "Transformada de Hough: rectas y orientación de linderos", "objetos",
                   "Transformada de Hough", [12],
                   "Cada píxel de borde vota por todas las rectas (ρ, θ) que pasan por él; los máximos del "
                   "acumulador son rectas. Sobre toda la ventana, el Hough probabilístico extrae los segmentos "
                   "rectos de los bordes de Canny (linderos, vías, cercas). Por objeto, se suma la energía del "
                   "acumulador por ángulo (plegado a 90°, porque linderos perpendiculares forman la misma "
                   "retícula): la concentración alta indica parcela estructurada; la baja, lote irregular.",
                   formula="ρ = x·cos θ + y·sin θ;  concentración = máx(E(θ)) / media(E(θ))") as e:
        segmentos = hough.rectas_ventana(bordes, umbral=12, largo_min=12, hueco=2)
        vis = rgb_anual.copy()
        import cv2

        for (x0_, y0_), (x1_, y1_) in segmentos:
            cv2.line(vis, (int(x0_), int(y0_)), (int(x1_), int(y1_)), vz.hex_a_rgb(vz.OKABE["amarillo"]), 1)
        df_hough = hough.orientacion_objetos(lab)
        e.vista("canny", "Bordes de Canny", vz.mascara_sobre(rgb_anual, bordes, vz.OKABE["amarillo"], 1.0), rol="entrada")
        e.vista("rectas", f"{len(segmentos)} segmentos rectos (Hough probabilístico)", vis)
        e.vista("concentracion", "Concentración de orientaciones por objeto",
                vz.color(_por_objeto(lab, df_hough["hough_concentracion"].to_numpy()), "viridis", 1, 3))
        e.histograma("Concentración de orientaciones", df_hough["hough_concentracion"].to_numpy(), bins=40, rango=(1, 4))
        largos = [np.hypot(b_[0] - a_[0], b_[1] - a_[1]) * res for a_, b_ in segmentos]
        e.param(umbral_votos=12, largo_minimo_px=12, hueco_px=2, angulos=90)
        e.metrica(segmentos=len(segmentos), largo_medio_m=float(np.mean(largos)) if largos else 0.0,
                  concentracion_media=float(df_hough["hough_concentracion"].mean()))

    # ================================================================== 13. Capa 1
    with reg.etapa("capa1", "Capa 1: terreno (4 clases) y control externo", "segmentacion",
                   "Integración de umbral, morfología y objetos", [4, 5, 10, 16],
                   "Bosque y superficie sin vegetación o agua salen de las máscaras; cada objeto agropecuario es "
                   "parcela estructurada si mide al menos 0,5 ha y su rectangularidad es ≥ 0,65, y mosaico no "
                   "estructurado en otro caso. Como control externo (nunca como entrenamiento) se compara el "
                   "bosque con Dynamic World y ESA WorldCover, que tienen otra leyenda y otra fecha.") as e:
        estructurada = ((df["area_ha"] >= 0.5) & (df["rectangularidad"] >= 0.65)).to_numpy()
        # Fragmentos de vegetación que no son bosque ni objeto (< 0,25 ha) cuentan como mosaico
        c1 = np.full(lab.shape, 3, dtype=np.uint8)
        c1[sin_veg] = 4
        c1[bosque] = 1
        clase_obj = np.where(estructurada, 2, 3)
        lut = np.zeros(lab.max() + 1, dtype=np.uint8)
        lut[1:] = clase_obj
        c1[lab > 0] = lut[lab[lab > 0]]
        df["clase_c1"] = np.where(estructurada, "Parcela estructurada", "Mosaico no estructurado")
        colores_c1 = {k: c for k, (_, c) in CLASES_C1.items()}
        dw_arboles = dw_arg == 0
        wc_arboles = ctx["worldcover"] == 10

        def concordancia(a, b):
            inter = (a & b).sum()
            return float(inter / max(a.sum(), 1)), float(inter / max(b.sum(), 1)), float(2 * inter / max(a.sum() + b.sum(), 1))

        p_dw, r_dw, d_dw = concordancia(bosque, dw_arboles)
        p_wc, r_wc, d_wc = concordancia(bosque, wc_arboles)
        e.vista("rgb", "Color verdadero", rgb_anual, rol="entrada")
        e.vista("capa1", "Capa 1: bosque · parcela estructurada · mosaico · sin vegetación o agua",
                vz.categorica(c1, colores_c1)[..., :3])
        e.vista("dw", "Control: Dynamic World, clase dominante árboles", vz.mascara_sobre(rgb_anual, dw_arboles, vz.OKABE["verde"], 0.6))
        e.vista("worldcover", "Control: ESA WorldCover 2021, árboles", vz.mascara_sobre(rgb_anual, wc_arboles, vz.OKABE["verde"], 0.6))
        areas = {f"ha_{CLASES_C1[k][0].lower().replace(' ', '_')}": float((c1 == k).sum() * ha_px) for k in CLASES_C1}
        e.param(estructurada_min_ha=0.5, estructurada_min_rect=0.65)
        e.metrica(**areas, bosque_vs_dw_dice=d_dw, bosque_vs_dw_precision=p_dw, bosque_vs_dw_exhaustividad=r_dw,
                  bosque_vs_worldcover_dice=d_wc)
    capa("capa1", "Capa 1: terreno", "terreno", vz.categorica(c1, colores_c1, 0.9), _leyenda_cat("Capa 1 · terreno", CLASES_C1),
         "Bosque, parcela estructurada, mosaico no estructurado y sin vegetación o agua.")

    # ================================================================== 13b. Textura GLCM
    with reg.etapa("textura", "Textura: matriz de coocurrencia (GLCM)", "objetos",
                   "Complemento: descriptores de textura", [5, 7],
                   "La GLCM cuenta con qué frecuencia un nivel de gris i aparece junto a un nivel j a 1 píxel de "
                   "distancia, en cuatro direcciones. Se calcula dentro de cada lote (los píxeles de fuera usan un "
                   "nivel reservado que se descarta) sobre el NDVI medio cuantizado a 32 niveles. Contraste alto: "
                   "variaciones bruscas (mosaico, rastrojo); homogeneidad y energía altas: cobertura uniforme "
                   "(potrero, bloque).",
                   formula="Contraste = Σ(i−j)²P(i,j);  Homogeneidad = ΣP(i,j)/(1+|i−j|);  Energía = √ΣP(i,j)²") as e:
        df_glcm = textura.glcm_objetos(lab, est["ndvi_media"], niveles=32)
        q = textura.cuantizar(est["ndvi_media"], 32)
        e.vista("cuantizada", "NDVI medio cuantizado a 32 niveles", vz.gris(q.astype("float32"), 1, 32), rol="entrada")
        for col, titulo, cmap, rango in (("glcm_contraste", "Contraste", "magma", None),
                                         ("glcm_homogeneidad", "Homogeneidad", "viridis", None),
                                         ("glcm_energia", "Energía", "viridis", None),
                                         ("glcm_correlacion", "Correlación", "cividis", (0, 1))):
            v = df_glcm[col].to_numpy()
            lo_, hi_ = rango or tuple(np.nanpercentile(v, (2, 98)))
            e.vista(col, f"{titulo} por objeto", vz.color(_por_objeto(lab, v), cmap, lo_, hi_))
        e.histograma("Contraste GLCM", df_glcm["glcm_contraste"].to_numpy(), bins=40)
        e.param(niveles=32, distancia_px=1, angulos="0°, 45°, 90°, 135°", imagen="NDVI medio anual")
        e.metrica(contraste_medio=float(df_glcm["glcm_contraste"].mean()),
                  homogeneidad_media=float(df_glcm["glcm_homogeneidad"].mean()))

    # ================================================================== 13c. Desmezcla
    with reg.etapa("desmezcla", "Desmezcla espectral lineal (dosel, suelo, cultivo)", "indices",
                   "Complemento: modelo lineal de mezcla", [6],
                   "Un píxel de 10 m suele contener varias coberturas. Se modela su espectro como combinación "
                   "lineal no negativa de tres miembros puros —dosel continuo, suelo desnudo y cultivo homogéneo— "
                   "elegidos automáticamente como la mediana de 15 píxeles extremos de cada tipo. Si ninguna "
                   "fracción supera 0,60 el píxel es mezcla: ahí caen el lote pequeño, el rastrojo y los cultivos "
                   "asociados.",
                   formula="x = M·f + ε,  f ≥ 0,  Σf ≈ 1  (mínimos cuadrados no negativos)") as e:
        estructurada_px = c1 == 2
        M = desmezcla.miembros_puros(anual, est["ndvi_media"], est["ndvi_amp"], est["ndmi_media"], bosque,
                                     sin_veg & ~agua_l, estructurada_px)
        frac = desmezcla.desmezclar(anual, M, mascara=agro)
        mezcla = agro & (np.nanmax(np.nan_to_num(frac, nan=0), axis=0) < 0.60)
        fr_rgb = np.dstack([np.nan_to_num(frac[1]), np.nan_to_num(frac[2]), np.nan_to_num(frac[0])])
        e.vista("rgb", "Zona agropecuaria", vz.mascara_sobre(rgb_anual, agro, vz.OKABE["purpura"], 0.4), rol="entrada")
        e.vista("fracciones", "Fracciones como color: R = suelo, G = cultivo, B = dosel",
                (np.clip(fr_rgb, 0, 1) * 255).astype("uint8"))
        e.vista("mezcla", "Píxeles de mezcla (ninguna fracción > 0,60)", vz.mascara_sobre(rgb_anual, mezcla, vz.OKABE["bermellon"], 0.7))
        fig, ax = vz.figura(7, 3.6)
        etiquetas_b = BANDAS_S2
        for k_, (nombre, h_) in enumerate(zip(desmezcla.MIEMBROS, (vz.OKABE["verde"], vz.OKABE["naranja"], vz.OKABE["amarillo"]), strict=True)):
            ax.plot(etiquetas_b, M[:, k_], "-o", color=h_, label=nombre, lw=2, ms=4)
        ax.set_ylabel("reflectancia")
        ax.set_title("Firmas espectrales de los miembros puros", fontsize=9)
        ax.legend(fontsize=8, facecolor=vz.FONDO_FIG, labelcolor=vz.TEXTO_FIG, edgecolor="#334155")
        ax.grid(alpha=0.15)
        e.figura("miembros", "Firmas de los miembros puros", fig)
        df_frac = rasgos.medias(lab, {f"frac_{n_}": frac[k_] for k_, n_ in enumerate(desmezcla.MIEMBROS)})
        df_frac["frac_mezcla"] = rasgos.medias(lab, {"m": mezcla.astype("float32")})["m"]
        e.param(miembros="dosel, suelo, cultivo", pixeles_por_miembro=15, umbral_puro=0.60, peso_suma_uno=1.0)
        e.metrica(fraccion_mezcla_agro=float(mezcla.sum() / max(agro.sum(), 1)),
                  **{f"{n_}_medio": float(np.nanmean(frac[k_])) for k_, n_ in enumerate(desmezcla.MIEMBROS)})

    # ================================================================== 14. Fourier
    with reg.etapa("fourier", "Transformada de Fourier 2D y límite de resolución", "frecuencia",
                   "Transformada de Fourier 2D y filtrado en frecuencia", [9],
                   "El espectro de magnitud muestra cómo se reparte la energía de la imagen por frecuencia y "
                   "orientación. Con píxel de 10 m la frecuencia máxima representable (Nyquist) es 0,05 ciclos/m: "
                   "ningún patrón con periodo menor a 20 m existe en la imagen. El surco de la coca (~1 m, 1 "
                   "ciclo/m) está 20 veces más allá del borde del espectro: por eso el proyecto no promete ver la "
                   "planta y caracteriza forma, fenología, textura y contexto. La energía angular revela si los "
                   "linderos tienen orientaciones dominantes. El filtrado gaussiano en frecuencia separa la "
                   "estructura gruesa (paso bajo) de los bordes y detalles (paso alto).",
                   formula="F(u,v) = ΣΣ f(x,y)·e^(−j2π(ux/M + vy/N));  H_bajo = e^(−D²/2D₀²),  H_alto = 1 − H_bajo") as e:
        ys, xs = _recorte_interes(agro, 256)
        rec = op.rellenar_nan(est["ndvi_media"][ys, xs])
        F, logmag = fourier.espectro(rec)
        fr = fourier.frecuencias(rec.shape[0], res)
        fig, ax = vz.figura(5.2, 4.6)
        ax.imshow(logmag, extent=[fr[0], fr[-1], fr[0], fr[-1]], cmap="magma", origin="lower")
        ax.set_xlabel("u (ciclos/m)")
        ax.set_ylabel("v (ciclos/m)")
        ax.set_title("Espectro de magnitud log|F(u,v)| del NDVI\nborde = Nyquist 0,05 ciclos/m (periodo 20 m)", fontsize=9)
        e.figura("espectro", "Espectro de magnitud (centrado)", fig)
        centros, pot = fourier.perfil_radial(F, res)
        fig, ax = vz.figura(7, 3.6)
        ax.semilogy(centros, pot, color=vz.OKABE["naranja"], lw=2)
        ax.axvline(0.05, color=vz.OKABE["celeste"], ls="--", lw=1.2)
        ax.text(0.05, ax.get_ylim()[1], " Nyquist 0,05 c/m\n (periodo 20 m)", color=vz.OKABE["celeste"], fontsize=8, va="top")
        ax.set_xlabel("frecuencia radial (ciclos/m)   ·   surco de coca ≈ 1 ciclo/m: fuera del gráfico ×20")
        ax.set_ylabel("potencia media")
        ax.set_title("Perfil radial de potencia", fontsize=9)
        ax.grid(alpha=0.15)
        e.figura("perfil_radial", "Perfil radial de potencia y límite de Nyquist", fig)
        ang_c, ang_e = fourier.energia_angular(F)
        fig = vz.figura(4.6, 4.6)[0]
        fig.clf()
        axp = fig.add_subplot(projection="polar", facecolor=vz.FONDO_FIG)
        th = np.radians(np.concatenate([ang_c, ang_c + 180]))
        axp.bar(th, np.concatenate([ang_e, ang_e]), width=np.radians(5), color=vz.OKABE["verde"], alpha=0.85)
        axp.tick_params(colors=vz.TEXTO_FIG, labelsize=7)
        axp.set_title("Energía espectral por orientación", color="#e2e8f0", fontsize=9)
        axp.set_yticklabels([])
        e.figura("orientacion", "Energía por orientación (rosa espectral)", fig)
        bajo = fourier.filtro_gaussiano_frecuencia(rec, 0.08, "bajo")
        alto = fourier.filtro_gaussiano_frecuencia(rec, 0.08, "alto")
        e.vista("recorte", "NDVI medio (recorte 256×256 px = 2,56 km)", vz.color(rec, "viridis", 0.2, 0.95)[..., :3], rol="entrada")
        e.vista("paso_bajo", "Paso bajo gaussiano (D₀ = 8 % del radio)", vz.color(bajo, "viridis", 0.2, 0.95)[..., :3])
        e.vista("paso_alto", "Paso alto gaussiano: bordes y textura", vz.gris(alto))
        dominante = float(ang_c[np.argmax(ang_e)])
        e.param(recorte_px=256, ventana="Hann", corte_d0=0.08)
        e.metrica(nyquist_ciclos_m=0.05, periodo_minimo_m=20.0, periodo_surco_m=1.0,
                  orientacion_dominante_deg=dominante, concentracion_angular=float(ang_e.max() / ang_e.mean()))

    # ================================================================== 15. Embedding
    with reg.etapa("embedding", "Embedding AlphaEarth y agrupamiento no supervisado", "modelo",
                   "Redes neuronales y transferencia (representación aprendida)", [14, 15],
                   "AlphaEarth Foundations es una red entrenada por Google DeepMind sobre óptico, radar y otras "
                   "fuentes que resume un año de observaciones de cada píxel de 10 m en un vector de 64 "
                   "dimensiones. Es transferencia de aprendizaje sin entrenar: el vector ya separa coberturas. "
                   "PCA a tres componentes lo vuelve color (píxeles parecidos, color parecido) y K-medias agrupa "
                   "el paisaje sin etiquetas. En el Ciclo 1 este vector entra como rasgo de los clasificadores.") as e:
        emb = fuente.embedding(anio)
        pca_img, var = nosupervisado.pca_rgb(emb)
        clus, kinfo = nosupervisado.kmedias(emb, pres.k_clusters)
        tab = [vz.rampa_hex("tab20", 20)[i] for i in range(pres.k_clusters)]
        colores_k = {i: tab[i] for i in range(pres.k_clusters)}
        e.vista("rgb", "Color verdadero", rgb_anual, rol="entrada")
        e.vista("pca", f"Embedding → PCA RGB (varianza explicada {sum(var):.0%})", pca_img)
        e.vista("clusters", f"K-medias, k = {pres.k_clusters} (vectores de norma 1)", vz.categorica(clus, colores_k)[..., :3])
        e.param(modelo="GOOGLE/SATELLITE_EMBEDDING/V1/ANNUAL", dimensiones=64, anio=anio, k=pres.k_clusters,
                muestra_px=60000, semilla=0)
        e.metrica(varianza_pca=", ".join(f"{v:.1%}" for v in var), **kinfo)
    capa("embedding_pca", "Embedding AlphaEarth (PCA RGB)", "patron", pca_img, Leyenda(tipo="categorica", titulo="PCA 1-2-3"),
         "Píxeles con firma anual parecida tienen color parecido.")
    capa("clusters", f"Agrupamientos K-medias (k = {pres.k_clusters})", "patron", vz.categorica(clus, colores_k, 0.85),
         Leyenda(tipo="categorica", titulo="Grupo", entradas=[EntradaLeyenda(valor=i, color=c, etiqueta=f"Grupo {i + 1}")
                                                             for i, c in colores_k.items()]))

    # ================================================================== 16. Índice heurístico
    lossyear = np.nan_to_num(ctx["hansen"][1], nan=0)
    a_ref = anio - 2000
    perdida_reciente = (lossyear >= a_ref - 3) & (lossyear <= a_ref + 1)
    dem = op.rellenar_nan(ctx["dem"])
    gy, gx = np.gradient(dem, res)
    pendiente = np.degrees(np.arctan(np.hypot(gx, gy))).astype("float32")
    with reg.etapa("indice", "Índice heurístico de patrón compatible (sin calibrar)", "modelo",
                   "Integración: reglas como línea de base", [16],
                   "Cuatro componentes explícitos en [0, 1], ponderados: tamaño de lote típico, borde irregular, "
                   "contacto del borde con el bosque y fracción del lote abierta recientemente (pérdida de bosque "
                   f"Hansen {2000 + a_ref - 3}–{2000 + a_ref + 1}); el resultado se multiplica por un filtro de "
                   "vegetación activa. En este frente de deforestación casi todo lote está cerca del bosque y de "
                   "alguna pérdida, así que las distancias no discriminan: se usan fracciones dentro del lote. No "
                   "es una probabilidad ni una identificación: ordena objetos para revisión. Es el método 1 "
                   "(«reglas») de la propuesta y la línea de base de los clasificadores del Ciclo 1.",
                   formula="Índice = (" + " + ".join(f"{w:.2f}·{k}" for k, w in heuristico.PESOS.items())
                   + ") × filtro_vegetación") as e:
        med = rasgos.medias(lab, {"ndvi_media": est["ndvi_media"], "ndvi_amp": est["ndvi_amp"],
                                  "ndvi_min": est["ndvi_min"], "ndmi_media": est["ndmi_media"],
                                  "vh_media_db": vh_media, "vhvv_media_db": vhvv_media,
                                  "pendiente_deg": pendiente, "elevacion_m": dem,
                                  **{f"dw_{b}": ctx["dw"][i] for i, b in enumerate(BANDAS_DW[:5])}})
        cx = rasgos.contexto(lab, bosque, perdida_reciente, res)
        df = df.join(med).join(cx).join(df_hough).join(df_glcm).join(df_frac)
        # Vector medio del embedding por objeto (rasgo de los clasificadores del Ciclo 1)
        df = df.join(rasgos.medias(lab, {f"emb_{i:02d}": emb[i] for i in range(emb.shape[0])}))
        # Serie temporal por objeto (entrada del transformer temporal del Ciclo 2): bandas S2 y radar por periodo
        capas_t = {}
        for t_ in range(serie.shape[0]):
            for b_, nombre_b in enumerate(BANDAS_S2):
                capas_t[f"t{t_}_{nombre_b}"] = serie[t_, b_]
            capas_t[f"t{t_}_VV"] = vv_db[t_]
            capas_t[f"t{t_}_VH"] = vh_db[t_]
        df = df.join(rasgos.medias(lab, capas_t))
        df["n_periodos"] = serie.shape[0]
        df["grupo_embedding"] = rasgos.moda(lab, np.clip(clus, 0, None), pres.k_clusters) + 1
        comp = heuristico.componentes(df)
        df = df.join(comp)
        df["indice"] = heuristico.indice(df)
        indice_px = _por_objeto(lab, df["indice"].to_numpy())
        e.vista("rgb", "Objetos agropecuarios", vz.bordes_sobre(rgb_anual, lab), rol="entrada")
        e.vista("indice", "Índice por objeto", vz.color(indice_px, "magma", 0, 1))
        for k in [*heuristico.PESOS, "vegetacion"]:
            e.vista(f"c_{k}", f"Componente «{k}»: {heuristico.DESCRIPCION[k]}",
                    vz.color(_por_objeto(lab, comp[f"c_{k}"].to_numpy()), "magma", 0, 1))
        e.vista("perdida", f"Pérdida de bosque Hansen {2000 + a_ref - 3}–{2000 + a_ref + 1}",
                vz.mascara_sobre(rgb_anual, perdida_reciente, vz.OKABE["bermellon"], 0.9))
        e.histograma("Índice por objeto", df["indice"].to_numpy(), bins=40, rango=(0, 1), umbral=UMBRAL_CANDIDATO,
                     umbral_etiqueta=f"candidato ≥ {UMBRAL_CANDIDATO:.2f}")
        por_grupo = df.groupby("grupo_embedding")["indice"].mean().sort_values(ascending=False)
        e.param(**{f"peso_{k}": w for k, w in heuristico.PESOS.items()}, umbral_candidato=UMBRAL_CANDIDATO,
                perdida_reciente=f"{2000 + a_ref - 3}–{2000 + a_ref + 1}")
        sensibilidad = " · ".join(
            f"{u:.2f}: {int((df['indice'] >= u).sum())} lotes / {df.loc[df['indice'] >= u, 'area_ha'].sum():.0f} ha"
            for u in (0.60, 0.70, 0.75, 0.80, 0.85))
        e.metrica(objetos=len(df), candidatos=int((df["indice"] >= UMBRAL_CANDIDATO).sum()),
                  indice_medio=float(df["indice"].mean()), sensibilidad_al_umbral=sensibilidad,
                  grupos_embedding_con_mayor_indice=", ".join(f"G{g} ({v:.2f})" for g, v in por_grupo.head(3).items()))
    capa("indice", "Índice heurístico por objeto", "patron", vz.color(indice_px, "magma", 0, 1, alfa=0.9),
         _leyenda_continua("Índice (sin calibrar)", "magma", 0, 1), "Ordena objetos para revisión. No es una probabilidad.")
    capa("perdida_hansen", "Pérdida de bosque por año (Hansen)", "contexto",
         vz.color(np.where(lossyear > 0, lossyear + 2000, np.nan), "plasma", 2001, 2000 + int(max(lossyear.max(), 2))),
         _leyenda_continua("Año de pérdida", "plasma", 2001, 2000 + int(max(lossyear.max(), 2))))
    capa("pendiente", "Pendiente del terreno", "contexto", vz.color(pendiente, "cividis", 0, 35),
         _leyenda_continua("Pendiente", "cividis", 0, 35, "°"))
    capa("dw_arboles", "Control: Dynamic World, probabilidad de árboles", "control",
         vz.color(ctx["dw"][0], "Greens", 0, 1), _leyenda_continua("P(árboles)", "Greens", 0, 1))
    wc_clases = {10: ("Árboles", "#006400"), 20: ("Arbustos", "#ffbb22"), 30: ("Pastizal", "#ffff4c"),
                 40: ("Cultivos", "#f096ff"), 50: ("Construido", "#fa0000"), 60: ("Suelo desnudo", "#b4b4b4"),
                 80: ("Agua", "#0064c8"), 90: ("Humedal", "#0096a0")}
    presentes = {k: v for k, v in wc_clases.items() if (ctx["worldcover"] == k).any()}
    capa("worldcover", "Control: ESA WorldCover 2021", "control",
         vz.categorica(np.nan_to_num(ctx["worldcover"]).astype(int), {k: c for k, (_, c) in presentes.items()}, 0.85),
         _leyenda_cat("WorldCover", presentes))

    # ================================================================== 16b. Ocultamiento
    with reg.etapa("ocultamiento", "Índice de propensión a ocultamiento", "salida",
                   "Componentes conexas, transformada de distancia e integración", [4, 10, 16],
                   "Mapa de DÓNDE MIRAR, no de qué hay. Combina, por media geométrica (deben cumplirse varios "
                   "criterios a la vez): qué tan adentro del bosque está el lote respecto al paisaje abierto "
                   "principal (componentes conexas sin bosque ≥ 50 ha y transformada de distancia), tamaño típico, "
                   "contacto con el bosque, lejanía a vías y ríos de OpenStreetMap, apertura reciente y pendiente "
                   "moderada. OpenStreetMap está muy incompleto en estas zonas rurales, por eso su peso es bajo y el "
                   "criterio principal se deriva de la propia imagen. Lo que el sensor no ve (cultivo bajo dosel "
                   "cerrado) no aparece aquí: queda como límite declarado.",
                   formula="Ocultamiento = exp(Σ wₖ·log(cₖ + 0,05)) normalizado;  d_adentro = EDT(abierto principal)") as e:
        from rasterio.features import rasterize

        from .ingesta import osm

        abierto = ~bosque
        comp_ab, n_ab = ndi.label(abierto)
        tam_ab = np.bincount(comp_ab.ravel())
        principal = np.isin(comp_ab, np.flatnonzero(tam_ab >= 5000)) & (comp_ab > 0)
        d_abierto = ndi.distance_transform_edt(~principal) * res if principal.any() else np.full(lab.shape, 1e4)
        try:
            lin = osm.lineas(m.bbox_wgs84(), ventana).to_crs(m.epsg)
        except Exception as exc:  # sin red: el componente queda neutro
            con.print(f"[yellow]OSM no disponible: {exc}")
            lin = None
        hay_osm = lin is not None and len(lin) > 0
        if hay_osm:
            vias = rasterize(((g, 1) for g in lin.geometry), out_shape=lab.shape, transform=m.transform, all_touched=True).astype(bool)
            d_via = ndi.distance_transform_edt(~vias) * res
        else:
            d_via = np.full(lab.shape, 750.0)  # neutro (0,5) cuando no hay datos
            advertencias.append("Sin vías de OpenStreetMap en la ventana: el componente de acceso del ocultamiento es neutro.")
        idx_o = np.arange(1, lab.max() + 1)
        df["dist_abierto_m"] = ndi.minimum(d_abierto, labels=lab, index=idx_o)
        df["dist_via_m"] = ndi.minimum(d_via, labels=lab, index=idx_o)
        oc = heuristico.ocultamiento(df)
        df = df.join(oc)
        oc_px = _por_objeto(lab, df["ocultamiento"].to_numpy())
        e.vista("rgb", "Color verdadero", rgb_anual, rol="entrada")
        e.vista("ocultamiento", "Propensión a ocultamiento por objeto", vz.color(oc_px, "plasma", 0, 1))
        e.vista("adentro", "Paisaje abierto principal (gris) y distancia hacia el bosque",
                vz.color(np.where(principal, np.nan, np.minimum(d_abierto, 1500)), "viridis", 0, 1500))
        vis_osm = rgb_anual.copy()
        if hay_osm:
            vis_osm[vias] = vz.hex_a_rgb(vz.OKABE["amarillo"])
        e.vista("osm", f"Vías y ríos de OpenStreetMap ({len(lin) if hay_osm else 0} trazos): cobertura incompleta", vis_osm)
        for k in heuristico.PESOS_OCULTAMIENTO:
            e.vista(f"o_{k}", f"Componente «{k}»: {heuristico.DESCRIPCION_OCULTAMIENTO[k]}",
                    vz.color(_por_objeto(lab, oc[f"o_{k}"].to_numpy()), "plasma", 0, 1))
        e.histograma("Propensión a ocultamiento", df["ocultamiento"].to_numpy(), bins=40, rango=(0, 1))
        e.param(**{f"peso_{k}": w for k, w in heuristico.PESOS_OCULTAMIENTO.items()}, abierto_principal_min_ha=50,
                trazos_osm=len(lin) if hay_osm else 0)
        e.metrica(objetos_ocultamiento_alto=int((df["ocultamiento"] >= 0.6).sum()),
                  componentes_abiertos=int(n_ab), fraccion_en_abierto_principal=float(principal.mean()))
    capa("ocultamiento", "Propensión a ocultamiento", "patron", vz.color(oc_px, "plasma", 0, 1, alfa=0.9),
         _leyenda_continua("Propensión (sin calibrar)", "plasma", 0, 1),
         "Dónde mirar: lotes pequeños adentro del bosque, lejos del paisaje abierto y de vías, abiertos hace poco.")

    # ================================================================== 17. Calor y núcleos
    with reg.etapa("calor", "Mapa de calor, núcleos y agregación", "salida",
                   "Integración: detección de objetos y salida", [16],
                   "Los objetos con índice ≥ umbral son candidatos. Su densidad espacial se estima con un núcleo "
                   "gaussiano (σ = 150 m) ponderado por el índice: el mapa de calor. Un grafo une candidatos a "
                   "≤ 100 m; cada componente conexa es aislado (1 lote), agrupación (2–5) o núcleo (> 5 lotes o "
                   "≥ 5 ha). Además se agregan las hectáreas candidatas en celdas de 500 m.",
                   formula="Calor(x) = Σᵢ índiceᵢ · 𝟙[i candidato] · G_σ(x − xᵢ);  arista (i, j) ⇔ d(i, j) ≤ 100 m") as e:
        es_cand = (df["indice"] >= UMBRAL_CANDIDATO).to_numpy()
        peso = np.where(es_cand, df["indice"].to_numpy(), 0)
        heat = calor.densidad(lab, peso, sigma_px=15)
        gdf_all = gdf.join(df)
        cand = gdf_all[gdf_all["indice"] >= UMBRAL_CANDIDATO].copy()
        cand, grupos_gdf, ginfo = grafo.nucleos(cand, distancia_m=100.0, ha_nucleo=5.0)
        celdas = calor.celdas(m, cand, 500.0)
        heat_vis = np.where(heat > 0.05, heat, np.nan)
        e.vista("rgb", "Color verdadero", rgb_anual, rol="entrada")
        heat_rgba = vz.color(heat_vis, "inferno", 0, 1, alfa=0.85)
        # Transparencia proporcional a la densidad: los valores bajos (oscuros en la rampa) no tapan la imagen
        heat_rgba[..., 3] = (np.clip(np.nan_to_num(heat_vis) * 1.6, 0, 0.85) * 255).astype("uint8")
        base = rgb_anual.astype("float32")
        a_ = heat_rgba[..., 3:4].astype("float32") / 255
        e.vista("calor", "Mapa de calor sobre color verdadero",
                (base * (1 - a_) + heat_rgba[..., :3].astype("float32") * a_).astype("uint8"))
        tipo_px = np.zeros(lab.shape, np.uint8)
        if not cand.empty:
            codigo = {"aislado": 1, "agrupacion": 2, "nucleo": 3}
            lut_t = np.zeros(lab.max() + 1, np.uint8)
            lut_t[cand.index.to_numpy()] = cand["tipo_nucleo"].map(codigo).to_numpy()
            tipo_px = lut_t[lab]
        colores_t = {1: vz.OKABE["amarillo"], 2: vz.OKABE["naranja"], 3: vz.OKABE["bermellon"]}
        vis_t = rgb_anual.copy()
        cat = vz.categorica(tipo_px, colores_t)
        sel_t = tipo_px > 0
        vis_t[sel_t] = cat[sel_t, :3]
        e.vista("nucleos", "Candidatos por tipo de grupo: aislado · agrupación · núcleo", vis_t)
        e.param(umbral_candidato=UMBRAL_CANDIDATO, sigma_calor_m=150, distancia_grafo_m=100, ha_nucleo=5.0, celda_m=500)
        e.metrica(candidatos=int(es_cand.sum()), ha_candidatas=float(cand["area_ha"].sum()) if not cand.empty else 0.0,
                  **ginfo)
    capa("calor", "Mapa de calor de candidatos", "patron", heat_rgba, _leyenda_continua("Densidad relativa", "inferno", 0, 1),
         "Densidad gaussiana (σ = 150 m) de objetos candidatos ponderada por el índice.", opacidad=0.85, visible=True)

    # ------------------------------------------------------------------ vectores
    campos_obj = [
        CampoVector(id="area_ha", titulo="Área", tipo="numero", unidad="ha", decimales=2),
        CampoVector(id="indice", titulo="Índice heurístico", tipo="numero", decimales=2),
        CampoVector(id="ocultamiento", titulo="Propensión a ocultamiento", tipo="numero", decimales=2),
        CampoVector(id="clase_c1", titulo="Capa 1", tipo="categoria"),
        CampoVector(id="rectangularidad", titulo="Rectangularidad", tipo="numero", decimales=2),
        CampoVector(id="compacidad", titulo="Compacidad", tipo="numero", decimales=2),
        CampoVector(id="ndvi_media", titulo="NDVI medio", tipo="numero", decimales=2),
        CampoVector(id="ndvi_amp", titulo="Amplitud NDVI", tipo="numero", decimales=2),
        CampoVector(id="vh_media_db", titulo="VH medio", tipo="numero", unidad="dB", decimales=1),
        CampoVector(id="dist_bosque_m", titulo="Distancia al bosque", tipo="numero", unidad="m", decimales=0),
        CampoVector(id="contacto_bosque", titulo="Contacto con bosque", tipo="numero", decimales=2),
        CampoVector(id="frac_perdida_reciente", titulo="Fracción abierta recientemente", tipo="numero", decimales=2),
        CampoVector(id="pendiente_deg", titulo="Pendiente", tipo="numero", unidad="°", decimales=1),
        CampoVector(id="grupo_embedding", titulo="Grupo del embedding", tipo="numero", decimales=0),
    ]
    cols_obj = [c.id for c in campos_obj]
    poligonizar.escribir_geojson(gdf_all[cols_obj + ["geometry"]], raiz / "vectores" / "objetos.geojson")
    vectores.append(CapaVector(id="objetos", titulo="Objetos agropecuarios", grupo="objetos", archivo="vectores/objetos.geojson",
                               campos=campos_obj, campo_color="indice",
                               leyenda=_leyenda_continua("Índice heurístico", "magma", 0, 1),
                               descripcion="Todos los lotes segmentados con sus rasgos."))
    campos_cand = campos_obj + [CampoVector(id="tipo_nucleo", titulo="Tipo de grupo", tipo="categoria"),
                                CampoVector(id="nucleo", titulo="Grupo", tipo="numero", decimales=0)]
    if not cand.empty:
        poligonizar.escribir_geojson(cand[[c.id for c in campos_cand] + ["geometry"]], raiz / "vectores" / "candidatos.geojson")
        clases_t = {"aislado": ("Aislado", vz.OKABE["amarillo"]), "agrupacion": ("Agrupación", vz.OKABE["naranja"]),
                    "nucleo": ("Núcleo", vz.OKABE["bermellon"])}
        vectores.append(CapaVector(id="candidatos", titulo="Lotes candidatos", grupo="patron",
                                   archivo="vectores/candidatos.geojson", campos=campos_cand, campo_color="tipo_nucleo",
                                   leyenda=_leyenda_cat("Tipo de grupo", clases_t), visible=True,
                                   descripcion=f"Objetos con índice ≥ {UMBRAL_CANDIDATO:.2f}: candidatos a revisión."))
    if not grupos_gdf.empty:
        grupos_gdf = grupos_gdf.reset_index()
        poligonizar.escribir_geojson(grupos_gdf, raiz / "vectores" / "nucleos.geojson")
        vectores.append(CapaVector(id="nucleos", titulo="Agrupaciones y núcleos", grupo="nucleos",
                                   archivo="vectores/nucleos.geojson", campo_color="tipo",
                                   campos=[CampoVector(id="tipo", titulo="Tipo", tipo="categoria"),
                                           CampoVector(id="lotes", titulo="Lotes", tipo="numero", decimales=0),
                                           CampoVector(id="area_ha", titulo="Área candidata", tipo="numero", unidad="ha"),
                                           CampoVector(id="indice_medio", titulo="Índice medio", tipo="numero")],
                                   leyenda=_leyenda_cat("Tipo", {"agrupacion": ("Agrupación", vz.OKABE["naranja"]),
                                                                  "nucleo": ("Núcleo", vz.OKABE["bermellon"])}),
                                   descripcion="Envolvente convexa (+50 m) de los grupos de candidatos conectados."))
    poligonizar.escribir_geojson(celdas, raiz / "vectores" / "celdas_500m.geojson")
    vmax_c = float(max(celdas["densidad_ha_km2"].max(), 1.0))
    vectores.append(CapaVector(id="celdas_500m", titulo="Hectáreas candidatas por celda de 500 m", grupo="patron",
                               archivo="vectores/celdas_500m.geojson", campo_color="densidad_ha_km2",
                               campos=[CampoVector(id="ha_candidatas", titulo="Hectáreas candidatas", tipo="numero", unidad="ha"),
                                       CampoVector(id="lotes", titulo="Lotes", tipo="numero", decimales=0),
                                       CampoVector(id="densidad_ha_km2", titulo="Densidad", tipo="numero", unidad="ha/km²", decimales=1)],
                               leyenda=_leyenda_continua("Densidad", "inferno", 0, vmax_c, "ha/km²")))

    # ------------------------------------------------------------------ manifiesto
    duracion = round(time.perf_counter() - t_inicio, 1)
    n_cand = int(es_cand.sum())
    ha_cand = float(cand["area_ha"].sum()) if not cand.empty else 0.0
    cifras = [
        Cifra(id="area", titulo="Área analizada", valor=round(m.ancho * m.alto * ha_px), unidad="ha"),
        Cifra(id="objetos", titulo="Objetos agropecuarios", valor=len(df)),
        Cifra(id="candidatos", titulo="Lotes candidatos", valor=n_cand, nota=f"índice ≥ {UMBRAL_CANDIDATO:.2f}"),
        Cifra(id="ha_candidatas", titulo="Área candidata", valor=round(ha_cand, 1), unidad="ha", nota="sin corrección por matriz"),
        Cifra(id="nucleos", titulo="Núcleos", valor=ginfo.get("nucleos", 0), nota=f"{ginfo.get('agrupaciones', 0)} agrupaciones"),
        Cifra(id="bosque", titulo="Bosque", valor=round(float(bosque.sum() * ha_px)), unidad="ha"),
        Cifra(id="escenas", titulo="Escenas Sentinel-2", valor=escenas_total, nota=f"compuestos {tipo}es"),
        Cifra(id="duracion", titulo="Tiempo de cómputo", valor=duracion, unidad="s"),
    ]
    advertencias = [
        "Ciclo 0: sin etiquetas de referencia. No hay métricas de desempeño todavía.",
        "El índice es heurístico y no está calibrado: ordena lotes para revisión, no es una probabilidad.",
        "«Compatible con coca» significa candidato a revisión. A 10 m el sensor no identifica la planta.",
        "Las áreas candidatas no están corregidas por la matriz de error (llega en el Ciclo 1).",
    ] + advertencias
    # Orden de presentación dentro de cada grupo: lo principal primero
    prioridad = {"calor": 0, "indice": 1, "clusters": 2, "embedding_pca": 3}
    capas.sort(key=lambda c: prioridad.get(c.id, 0))
    man = Manifiesto(
        ciclo=ciclo, presupuesto=presupuesto, creado=datetime.now().isoformat(timespec="seconds"), duracion_total_s=duracion,
        ventana=Ventana(nombre=cfg.nombre, titulo=cfg.titulo, region=cfg.region, rol=cfg.rol, lon=cfg.lon, lat=cfg.lat,
                        km=cfg.km, anio=anio, epsg=m.epsg, ancho=m.ancho, alto=m.alto, resolucion_m=res,
                        transform=m.afin, esquinas_wgs84=m.esquinas_wgs84(), bbox_wgs84=m.bbox_wgs84()),
        etapas=reg.etapas, capas=capas, vectores=vectores, cifras=cifras, advertencias=advertencias,
        fuentes=["Copernicus Sentinel-2 L2A y Sentinel-1 GRD (ESA), vía Google Earth Engine",
                 "Cloud Score+ (Google)", "AlphaEarth Foundations Satellite Embedding V1 (Google y Google DeepMind, CC-BY 4.0)",
                 "Hansen/UMD/Google/USGS/NASA Global Forest Change v1.13", "Dynamic World V1 (Google, WRI)",
                 "ESA WorldCover 10 m 2021 v200", "Copernicus DEM GLO-30"],
    )
    # Las etiquetas se refieren a objeto_id: si la segmentación cambió, la muestra ya no es válida
    ruta_muestra = raiz / "muestra.json"
    if ruta_muestra.exists():
        mu_obj = json.loads(ruta_muestra.read_text(encoding="utf-8"))["objetos"]
        malos = [o["objeto_id"] for o in mu_obj
                 if o["objeto_id"] not in df.index or abs(df.loc[o["objeto_id"], "area_ha"] - o["area_ha"]) > 0.011]
        if malos:
            aviso = (f"La segmentación cambió: {len(malos)} objetos de la muestra de etiquetado ya no coinciden. "
                     "Las etiquetas existentes de esta ventana NO son válidas; regenerar la muestra.")
            man.advertencias.insert(0, aviso)
            con.print(f"[bold red]{aviso}")
    (raiz / "manifest.json").write_text(man.model_dump_json(indent=1), encoding="utf-8")
    df.to_parquet(raiz / "objetos.parquet")
    # Ráster de objetos y capas base para que los ciclos siguientes pinten resultados sin recalcular
    np.savez_compressed(raiz / "rasters.npz", lab=lab, c1=c1, rgb=rgb_anual,
                        ndvi_media=est["ndvi_media"].astype("float16"), ndvi_amp=est["ndvi_amp"].astype("float16"),
                        vh_media=vh_media.astype("float16"))
    try:  # catastro y señal por predio (contexto; una falla de red no detiene el pipeline)
        from .salidas import predios as pr

        if os.environ.get("COCA_RED_RAPIDA") != "1":  # en la demostración en vivo se omite: no entra al modelo
            pr.actualizar_ventana(ciclo, ventana)
    except Exception as exc:
        con.print(f"[yellow]Predios no actualizados: {exc}")
    _actualizar_indice(aj.runs)
    con.print(f"[green]Listo en {duracion} s → {raiz}")
    con.print(f"  objetos {len(df)} · candidatos {n_cand} ({ha_cand:.1f} ha) · {ginfo}")
    return raiz


def _actualizar_indice(runs: Path) -> None:
    entradas = []
    for mf in sorted(runs.glob("*/*/manifest.json")):
        d = json.loads(mf.read_text(encoding="utf-8"))
        entradas.append(EntradaIndice(ciclo=d["ciclo"], ventana=d["ventana"]["nombre"], titulo=d["ventana"]["titulo"],
                                      creado=d["creado"], ruta=mf.relative_to(runs).as_posix()))
    modelos = [p.relative_to(runs).as_posix() for p in sorted(runs.glob("*/modelos/resultado.json"))]
    temporales = [p.relative_to(runs).as_posix() for p in sorted(runs.glob("temporal/*/linea.json"))]
    patrones = [p.relative_to(runs).as_posix() for p in sorted(runs.glob("*/patrones/resumen.json"))]
    validaciones = [p.relative_to(runs).as_posix() for p in sorted(runs.glob("*/panel_validacion.json"))]
    (runs / "index.json").write_text(
        Indice(corridas=entradas, modelos=modelos, temporales=temporales, patrones=patrones,
               validaciones=validaciones).model_dump_json(indent=1),
        encoding="utf-8")
