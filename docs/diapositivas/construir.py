"""Construye las diapositivas y el guion de la sustentación a partir de los artefactos del proyecto.

Ninguna cifra de resultados está escrita a mano: todas se leen de

  C:\\datos\\pdi-coca\\runs\\c1\\panel_validacion.json   (etiquetas, prueba externa, región fuera, binaria, alternativas)
  C:\\datos\\pdi-coca\\runs\\c1\\plantilla.json          (correspondencia con plantilla)
  C:\\datos\\pdi-coca\\modelos\\v0.json                  (modelo congelado)
  C:\\datos\\pdi-coca\\runs\\c0\\*\\manifest.json         (ventanas, etapas, lotes, parámetros)
  C:\\datos\\pdi-coca\\runs\\adhoc_v0\\*\\resumen_analisis.json (tiempos de la demostración en vivo)
  config\\ventanas.yaml del repositorio                (coordenadas del mapa)

y se rellenan los marcadores {{...}} de plantilla.html y GUION.plantilla.md. Si falta un archivo, un campo o un
marcador, el programa se detiene con un mensaje claro y no escribe nada a medias.

Uso (desde cualquier carpeta):
    C:\\datos\\pdi-coca\\.venv\\Scripts\\python.exe docs\\diapositivas\\construir.py            # HTML + PDF + GUION.md
    C:\\datos\\pdi-coca\\.venv\\Scripts\\python.exe docs\\diapositivas\\construir.py --prev     # además PNG de revisión en prev\\
    C:\\datos\\pdi-coca\\.venv\\Scripts\\python.exe docs\\diapositivas\\construir.py --sin-pdf  # solo HTML y GUION.md
"""

from __future__ import annotations

import argparse
import glob
import json
import math
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

AQUI = Path(__file__).resolve().parent
REPO = AQUI.parents[1]
DATOS = Path(r"C:\datos\pdi-coca")
CAPTURAS = DATOS / "capturas"
FIGURAS = REPO / "docs" / "guia" / "figuras"
IMG = AQUI / "img"
EDGE = Path(r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe")
PDFTOPPM = Path(r"C:\texlive\2026\bin\windows\pdftoppm.exe")
PDF = AQUI / "CHROMA_diapositivas.pdf"

# Constantes de diseño (no son resultados): tamaño de píxel de la imagen de Esri al nivel 18 y objetivo de κ de la
# propuesta v3 (§5.1, «si es menor que 0,6, la leyenda se precisa»).
PIXEL_HR_M = 0.6
OBJETIVO_KAPPA = 0.6

ACENTO = "#2dd4bf"
GRIS = "#64748b"
TEXTO = "#e6ebf2"
TEXTO2 = "#a3afc2"
TEXTO3 = "#6b778a"
LINEA = "#243044"


class Falta(Exception):
    pass


# ---------------------------------------------------------------- lectura y formato
def cargar(ruta: Path) -> dict:
    if not ruta.exists():
        raise Falta(f"No existe el archivo {ruta}")
    try:
        return json.loads(ruta.read_text(encoding="utf-8"))
    except json.JSONDecodeError as e:
        raise Falta(f"{ruta} no es JSON válido: {e}") from e


def campo(d, ruta: str, origen: str):
    """Lee d['a']['b'][0]… con ruta 'a.b.0'; si falta, falla diciendo qué y dónde."""
    actual = d
    for parte in ruta.split("."):
        if isinstance(actual, list) and parte.isdigit() and int(parte) < len(actual):
            actual = actual[int(parte)]
        elif isinstance(actual, dict) and parte in actual and actual[parte] is not None:
            actual = actual[parte]
        else:
            raise Falta(f"{origen}: falta el campo «{ruta}» (se detuvo en «{parte}»)")
    return actual


def dec(x: float, d: int = 2) -> str:
    """0.4215 → '0,42' (coma decimal)."""
    return f"{x:.{d}f}".replace(".", ",")


def pct(x: float, d: int = 0) -> str:
    """0.566 → '57 %' (espacio fino de no separación antes de %)."""
    return f"{x * 100:.{d}f}".replace(".", ",") + "\u202f%"


def ent(n: float) -> str:
    """1468 → '1.468' (como en el resto del proyecto)."""
    return f"{int(round(n)):,}".replace(",", ".")


NOMBRE_REGION = {"catatumbo": "Catatumbo", "cauca": "Cauca", "control": "Controles", "narino": "Nariño",
                 "putumayo": "Putumayo"}


def nombre_ventana(clave: str) -> str:
    base, _, letra = clave.rpartition("_")
    return f"{base.capitalize().replace('Narino', 'Nariño')} {letra.upper()}"


def nombre_persona(n: str) -> str:
    return n.split()[0].capitalize()


# ---------------------------------------------------------------- gráficos SVG (estáticos, etiquetados directamente)
def _t(x, y, s, tam=26, color=TEXTO2, anc="start", peso=400, extra=""):
    return (f'<text x="{x:.1f}" y="{y:.1f}" font-size="{tam}" fill="{color}" text-anchor="{anc}" '
            f'font-weight="{peso}" {extra}>{s}</text>')


def barras_h(filas, ancho, alto, maximo=1.0, ref=None, ref_txt="", etiqueta_w=250, fmt=dec, valor_w=110):
    """filas: [(etiqueta, valor, es_modelo)] → barras horizontales con valor al final; línea de referencia opcional."""
    n = len(filas)
    top = 48 if ref is not None else 10
    paso = (alto - 40 - top) / n
    grosor = min(36, paso * 0.62)
    x0, x1 = etiqueta_w, ancho - valor_w
    esc = lambda v: x0 + (x1 - x0) * v / maximo  # noqa: E731
    p = [f'<svg viewBox="0 0 {ancho} {alto}" width="{ancho}" height="{alto}" xmlns="http://www.w3.org/2000/svg">']
    for i, (etq, v, es_modelo) in enumerate(filas):
        y = top + i * paso + (paso - grosor) / 2
        color = ACENTO if es_modelo else GRIS
        w = max(esc(v) - x0, 4)
        p.append(f'<rect x="{x0}" y="{y:.1f}" width="{w:.1f}" height="{grosor:.1f}" rx="4" fill="{color}"/>')
        p.append(_t(x0 - 16, y + grosor / 2 + 9, etq, anc="end", color=TEXTO if es_modelo else TEXTO2))
        p.append(_t(x0 + w + 12, y + grosor / 2 + 9, fmt(v), color=TEXTO, peso=600, extra='class="num"'))
    base = top + n * paso
    p.append(f'<line x1="{x0}" y1="{base}" x2="{x1}" y2="{base}" stroke="{LINEA}" stroke-width="2"/>')
    for v in (0, maximo / 2, maximo):
        p.append(_t(esc(v), base + 32, dec(v, 1).replace(",0", "") if v in (0, maximo) else dec(v, 1), tam=22,
                    color=TEXTO3, anc="middle"))
    if ref is not None:
        xr = esc(ref)
        p.append(f'<line x1="{xr:.1f}" y1="{top - 10}" x2="{xr:.1f}" y2="{base}" stroke="{TEXTO2}" stroke-width="2" '
                 f'stroke-dasharray="6 6"/>')
        if ref_txt:
            p.append(_t(xr, top - 20, ref_txt, tam=24, color=TEXTO2, anc="middle"))
    p.append("</svg>")
    return "\n".join(p)


def barras_pareadas(grupos, ancho, alto, maximo=1.0):
    """grupos: [(etiqueta, modelo, trivial)] → dos barras por grupo (modelo arriba, trivial abajo)."""
    n = len(grupos)
    paso = (alto - 50) / n
    g = min(30, paso * 0.32)
    x0, x1 = 230, ancho - 250
    esc = lambda v: x0 + (x1 - x0) * v / maximo  # noqa: E731
    p = [f'<svg viewBox="0 0 {ancho} {alto}" width="{ancho}" height="{alto}" xmlns="http://www.w3.org/2000/svg">']
    for i, (etq, mod, triv) in enumerate(grupos):
        y = 10 + i * paso + (paso - 2 * g - 6) / 2
        p.append(_t(x0 - 18, y + g + 12, etq, anc="end", color=TEXTO, tam=28))
        p.append(f'<rect x="{x0}" y="{y:.1f}" width="{esc(mod) - x0:.1f}" height="{g:.1f}" rx="4" fill="{ACENTO}"/>')
        p.append(f'<rect x="{x0}" y="{y + g + 6:.1f}" width="{esc(triv) - x0:.1f}" height="{g:.1f}" rx="4" '
                 f'fill="{GRIS}"/>')
        p.append(_t(esc(mod) + 10, y + g - 6, pct(mod, 1), tam=22, color=TEXTO, peso=600))
        p.append(_t(esc(triv) + 10, y + 2 * g, pct(triv, 1), tam=22, color=TEXTO2))
        dif = (mod - triv) * 100
        signo = "+" if dif >= 0 else "−"
        color = ACENTO if dif >= 0 else "#f5b84c"
        p.append(_t(ancho - 4, y + g + 12, f"{signo}{dec(abs(dif), 1)} pts", tam=28, color=color, anc="end",
                    peso=600))
    base = 10 + n * paso
    p.append(f'<line x1="{x0}" y1="{base}" x2="{x1}" y2="{base}" stroke="{LINEA}" stroke-width="2"/>')
    p.append("</svg>")
    return "\n".join(p)


def columnas(filas, ancho, alto, maximo=1.0, ref=None, ref_txt=""):
    """filas: [(etiqueta, valor)] → columnas verticales con valor encima; línea de referencia horizontal."""
    n = len(filas)
    y0, y1 = alto - 60, 40
    esc = lambda v: y0 - (y0 - y1) * v / maximo  # noqa: E731
    x0, x1 = 20, ancho - 170
    paso = (x1 - x0) / n
    w = paso * 0.5
    p = [f'<svg viewBox="0 0 {ancho} {alto}" width="{ancho}" height="{alto}" xmlns="http://www.w3.org/2000/svg">']
    for i, (etq, v) in enumerate(filas):
        cx = x0 + paso * (i + 0.5)
        p.append(f'<rect x="{cx - w / 2:.1f}" y="{esc(v):.1f}" width="{w:.1f}" height="{y0 - esc(v):.1f}" rx="4" '
                 f'fill="{ACENTO}"/>')
        p.append(_t(cx, esc(v) - 14, dec(v), tam=34, color=TEXTO, anc="middle", peso=600))
        p.append(_t(cx, y0 + 40, etq, tam=26, color=TEXTO2, anc="middle"))
    p.append(f'<line x1="{x0}" y1="{y0}" x2="{ancho - 10}" y2="{y0}" stroke="{LINEA}" stroke-width="2"/>')
    if ref is not None:
        yr = esc(ref)
        p.append(f'<line x1="{x0}" y1="{yr:.1f}" x2="{ancho - 10}" y2="{yr:.1f}" stroke="{TEXTO2}" stroke-width="2" '
                 f'stroke-dasharray="6 6"/>')
        p.append(_t(ancho - 10, yr - 14, ref_txt, tam=24, color=TEXTO2, anc="end"))
    p.append("</svg>")
    return "\n".join(p)


# ---------------------------------------------------------------- mapa de Colombia (Natural Earth, dominio público)
def mapa_svg(ventanas: dict, entrenamiento: set, ancho=640, alto=760) -> str:
    import geopandas as gpd

    shp = DATOS / ".venv" / "Lib" / "site-packages" / "pyogrio" / "tests" / "fixtures" / "naturalearth_lowres" / \
        "naturalearth_lowres.shp"
    if not shp.exists():
        raise Falta(f"No se encontró el contorno de Natural Earth en {shp}")
    mundo = gpd.read_file(shp)
    col_nombre = "name" if "name" in mundo.columns else mundo.columns[0]
    lon0, lon1, lat0, lat1 = -79.6, -66.6, -4.4, 12.8
    sx = ancho / (lon1 - lon0)
    sy = alto / (lat1 - lat0)
    s = min(sx, sy)
    ox = (ancho - s * (lon1 - lon0)) / 2
    oy = (alto - s * (lat1 - lat0)) / 2
    X = lambda lon: ox + (lon - lon0) * s  # noqa: E731
    Y = lambda lat: oy + (lat1 - lat) * s  # noqa: E731

    def ruta(geom):
        polis = [geom] if geom.geom_type == "Polygon" else list(geom.geoms)
        partes = []
        for pg in polis:
            pts = list(pg.exterior.coords)
            partes.append("M" + " L".join(f"{X(a):.1f},{Y(b):.1f}" for a, b in pts) + " Z")
        return " ".join(partes)

    p = [f'<svg viewBox="0 0 {ancho} {alto}" width="{ancho}" height="{alto}" xmlns="http://www.w3.org/2000/svg">',
         f'<defs><clipPath id="marco"><rect width="{ancho}" height="{alto}"/></clipPath></defs><g clip-path="url(#marco)">']
    vecinos = ["Venezuela", "Ecuador", "Peru", "Brazil", "Panama"]
    for _, fila in mundo[mundo[col_nombre].isin(vecinos)].iterrows():
        p.append(f'<path d="{ruta(fila.geometry)}" fill="#0f1726" stroke="#1e293b" stroke-width="1.5"/>')
    col = mundo[mundo[col_nombre] == "Colombia"]
    if col.empty:
        raise Falta("Natural Earth: no aparece «Colombia» en el contorno")
    p.append(f'<path d="{ruta(col.iloc[0].geometry)}" fill="#172030" stroke="#475569" stroke-width="2"/>')
    p.append("</g>")
    # Etiquetas: desplazamiento (dx, dy, anclaje) por ventana; solo disposición gráfica.
    pos = {"catatumbo_a": (18, -14, "start"), "catatumbo_b": (18, 22, "start"), "control_a": (18, 10, "start"),
           "putumayo_a": (18, 10, "start"), "cauca_a": (-18, -6, "end"), "narino_a": (-18, 14, "end"),
           "control_b": (18, 0, "start"), "control_c": (18, 10, "start")}
    for clave, v in ventanas.items():
        x, y = X(v["lon"]), Y(v["lat"])
        if clave in entrenamiento:
            p.append(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="10" fill="{ACENTO}" stroke="#0b1220" stroke-width="3"/>')
        else:
            p.append(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="9" fill="#0b1220" stroke="{TEXTO}" stroke-width="4"/>')
        dx, dy, anc = pos.get(clave, (16, 8, "start"))
        p.append(_t(x + dx, y + dy, nombre_ventana(clave), tam=24, color=TEXTO, anc=anc, peso=500))
    p.append("</svg>")
    return "\n".join(p)


# ---------------------------------------------------------------- imágenes
def preparar_imagenes() -> None:
    from PIL import Image

    IMG.mkdir(exist_ok=True)

    def abrir(ruta: Path):
        if not ruta.exists():
            raise Falta(f"Falta la imagen {ruta}")
        return Image.open(ruta)

    for n in ["compuestos_crudo", "adquisicion_cloud_score", "compuestos_compuesto_anual", "segmentacion_objetos",
              "segmentacion_detalle", "fourier_espectro", "fourier_perfil_radial", "calor_calor"]:
        abrir(FIGURAS / f"{n}.png")  # falla con mensaje claro si no existe
        shutil.copy2(FIGURAS / f"{n}.png", IMG / f"{n}.png")
    # Plantilla: solo la fila superior (los mapas de correlación de abajo son casi blancos).
    pl = abrir(FIGURAS / "PLANTILLA_EJEMPLO.png").convert("RGB")
    pl.crop((70, 110, 540, 580)).save(IMG / "plantilla_fina.png")
    pl.crop((636, 110, 1106, 580)).save(IMG / "plantilla_liso.png")
    # Fotos de la planta (GBIF/iNaturalist): tres recortes sin los pies de foto.
    co = abrir(FIGURAS / "COCA_PLANTA_REFERENCIA.jpg").convert("RGB")
    for i, caja in enumerate([(472, 470, 787, 889), (892, 0, 1207, 419), (892, 940, 1207, 1359)], 1):
        co.crop(caja).save(IMG / f"planta_{i}.jpg", quality=90)
    # Capturas de la aplicación.
    et = abrir(CAPTURAS / "etiquetado.png").convert("RGB")
    et.crop((192, 92, 1054, 807)).save(IMG / "etiquetado_mapas.png")
    vv = abrir(CAPTURAS / "vivo.png").convert("RGB")
    vv.crop((192, 48, 1054, 468)).save(IMG / "vivo.png")


# ---------------------------------------------------------------- valores
CORTO = {  # títulos cortos de las etapas para la diapositiva del flujo (texto, no cifras)
    "adquisicion": "Sentinel-2 crudo", "compuestos": "Nubes y compuestos", "registro": "Registro ORB + RANSAC",
    "muestreo": "Remuestreo y aliasing", "realce": "Realce de contraste", "ruido": "Ruido: mediana, Lee",
    "indices": "Índices y fenología", "desmezcla": "Desmezcla espectral",
    "umbral": "Umbral de Otsu", "bordes": "Bordes: Sobel, Canny", "morfologia": "Morfología",
    "segmentacion": "Cuenca + grafo RAG", "poligonos": "Poligonización", "capa1": "Capa 1: terreno",
    "forma": "Forma y momentos", "hough": "Hough: linderos", "textura": "Textura GLCM",
    "fourier": "Fourier y Nyquist", "embedding": "Embedding y grupos",
    "indice": "Índice heurístico", "ocultamiento": "Ocultamiento", "calor": "Calor y núcleos",
}
BLOQUES = [
    ("Adquisición", ["adquisicion", "compuestos", "registro"]),
    ("Realce y filtrado", ["muestreo", "realce", "ruido"]),
    ("Índices", ["indices", "desmezcla"]),
    ("Segmentación en lotes", ["umbral", "bordes", "morfologia", "segmentacion", "poligonos", "capa1"]),
    ("Rasgos por lote", ["forma", "hough", "textura", "fourier", "embedding"]),
    ("Clasificación y salida", ["indice", "ocultamiento", "calor"]),
]


def valores() -> dict:
    import yaml

    V: dict = {}
    fp = DATOS / "runs" / "c1" / "panel_validacion.json"
    fpl = DATOS / "runs" / "c1" / "plantilla.json"
    fm = DATOS / "modelos" / "v0.json"
    panel, plant, v0 = cargar(fp), cargar(fpl), cargar(fm)
    P = lambda r: campo(panel, r, "panel_validacion.json")  # noqa: E731
    L = lambda r: campo(plant, r, "plantilla.json")  # noqa: E731
    M = lambda r: campo(v0, r, "modelos/v0.json")  # noqa: E731

    # --- manifiestos del ciclo 0
    rutas = sorted(glob.glob(str(DATOS / "runs" / "c0" / "*" / "manifest.json")))
    if not rutas:
        raise Falta("No hay runs/c0/*/manifest.json")
    man = {}
    for r in rutas:
        m = cargar(Path(r))
        man[campo(m, "ventana.nombre", r)] = m
    cifra = lambda m, cid: next((c["valor"] for c in m["cifras"] if c["id"] == cid), None)  # noqa: E731
    n_etapas = {len(campo(m, "etapas", k)) for k, m in man.items()}
    if len(n_etapas) != 1:
        raise Falta(f"Las ventanas no tienen el mismo número de etapas: {n_etapas}")
    V["n_etapas"] = n_etapas.pop()
    V["n_ventanas"] = len(man)
    lotes = {}
    for k, m in man.items():
        o = cifra(m, "objetos")
        if o is None:
            raise Falta(f"runs/c0/{k}/manifest.json: falta la cifra «objetos»")
        lotes[k] = o
    V["lotes_total"] = ent(sum(lotes.values()))
    esc = [cifra(m, "escenas") for m in man.values()]
    if None in esc:
        raise Falta("Algún manifest.json no tiene la cifra «escenas»")
    V["escenas_min"], V["escenas_max"] = min(esc), max(esc)
    regiones = sorted({campo(m, "ventana.region", k) for k, m in man.items()})
    V["n_regiones_ventanas"] = len(regiones)
    V["n_regiones_coca"] = len({m["ventana"]["region"] for m in man.values() if m["ventana"].get("rol") == "coca"})
    V["n_controles"] = sum(1 for m in man.values() if m["ventana"].get("rol") == "control")
    V["n_coca"] = V["n_ventanas"] - V["n_controles"]

    # Catatumbo A: ventana de ejemplo para las etapas
    if "catatumbo_a" not in man:
        raise Falta("Falta runs/c0/catatumbo_a/manifest.json (ventana de ejemplo)")
    ca = man["catatumbo_a"]
    et = {e["id"]: e for e in ca["etapas"]}
    E = lambda eid, r: campo(et.get(eid, {}), r, f"catatumbo_a, etapa «{eid}»")  # noqa: E731
    V["km"] = dec(campo(ca, "ventana.km", "catatumbo_a"), 0)
    V["px_ventana"] = ent(campo(ca, "ventana.ancho", "catatumbo_a") * campo(ca, "ventana.alto", "catatumbo_a"))
    V["res_s2"] = dec(campo(ca, "ventana.resolucion_m", "catatumbo_a"), 0)
    V["fecha_escena"] = E("adquisicion", "parametros.escena")
    V["nubes_escena"] = pct(E("adquisicion", "metricas.fraccion_nubosa_escena"))
    V["umbral_cs"] = dec(E("compuestos", "parametros.umbral_cloud_score"), 2)
    V["periodos"] = E("compuestos", "parametros.periodos")
    V["agrupacion"] = E("compuestos", "parametros.agrupacion")
    V["escenas_b4"] = E("compuestos", "metricas.escenas_B4")
    V["seg_marcadores"] = ent(E("segmentacion", "metricas.marcadores"))
    V["seg_cuencas"] = ent(E("segmentacion", "metricas.cuencas"))
    V["seg_rag"] = ent(E("segmentacion", "metricas.tras_fusion_rag"))
    V["seg_objetos"] = ent(E("segmentacion", "metricas.objetos_finales"))
    V["seg_sep"] = E("segmentacion", "parametros.separacion_marcadores_px")
    V["seg_umbral"] = dec(E("segmentacion", "parametros.umbral_fusion_rag"), 2)
    V["seg_min"] = E("segmentacion", "parametros.min_objeto_px")
    V["nyq_ciclos"] = dec(E("fourier", "metricas.nyquist_ciclos_m"), 2)
    V["periodo_min"] = dec(E("fourier", "metricas.periodo_minimo_m"), 0)
    surco = E("fourier", "metricas.periodo_surco_m")
    V["periodo_surco"] = dec(surco, 0)
    V["veces_nyq"] = dec(E("fourier", "metricas.periodo_minimo_m") / surco, 0)
    V["pixel_hr"] = dec(PIXEL_HR_M, 1)
    V["periodo_hr"] = dec(2 * PIXEL_HR_M, 1)
    V["fourier_recorte"] = E("fourier", "parametros.recorte_px")
    V["registro_error"] = dec(E("registro", "metricas.error_medio_px"), 3)

    # Flujo: bloques con las etapas que existan en el manifiesto
    ids = [e["id"] for e in ca["etapas"]]
    usados = [i for _, l in BLOQUES for i in l]
    sobran = set(ids) - set(usados)
    if sobran:
        raise Falta(f"Etapas sin bloque asignado en BLOQUES: {sorted(sobran)} (edite construir.py)")
    html = []
    for i, (nombre, lista) in enumerate(BLOQUES, 1):
        presentes = [x for x in lista if x in ids]
        items = "".join(f'<li><span class="num">{ids.index(x) + 1:02d}</span>{CORTO.get(x, et[x]["titulo"])}</li>'
                        for x in presentes)
        clase = " lote" if i >= 4 else ""
        html.append(f'<div class="bloque{clase}"><div class="bn num">{i}</div><h3>{nombre}</h3>'
                    f'<div class="bc">{len(presentes)} etapas</div><ul>{items}</ul></div>')
    V["svg_flujo"] = "\n".join(html)

    # Ventanas: mapa y tabla
    cfg_ruta = REPO / "config" / "ventanas.yaml"
    if not cfg_ruta.exists():
        raise Falta(f"No existe {cfg_ruta}")
    cfg = yaml.safe_load(cfg_ruta.read_text(encoding="utf-8"))
    entren = set(M("ventanas_entrenamiento"))
    prueba = list(P("prueba_externa.ventanas"))
    for k in list(entren) + prueba:
        if k not in cfg:
            raise Falta(f"config/ventanas.yaml no tiene la ventana «{k}»")
    V["n_entr"] = len(entren)
    V["n_prueba"] = len(prueba)
    V["svg_mapa"] = mapa_svg({k: cfg[k] for k in list(entren) + prueba}, entren)
    filas = []
    for grupo, claves, cls in (("Ajuste", [k for k in cfg if k in entren], "ajuste"), ("Prueba externa", prueba, "prueba")):
        filas.append(f'<tr class="grupo {cls}"><td colspan="4">{grupo}</td></tr>')
        for k in claves:
            lugar = cfg[k]["titulo"].split("—")[-1].strip()
            rol = "coca" if cfg[k].get("rol") == "coca" else "control"
            n = lotes.get(k)
            filas.append(f'<tr><td>{nombre_ventana(k)}</td><td class="lugar">{lugar}</td><td class="rol">{rol}</td>'
                         f'<td class="num r">{ent(n) if n is not None else "—"}</td></tr>')
    V["tabla_ventanas"] = "\n".join(filas)

    # --- etiquetas y acuerdo
    V["lecturas"] = ent(P("etiquetas.lecturas"))
    V["lotes_etiq"] = ent(P("etiquetas.lotes"))
    V["kappa"] = dec(P("etiquetas.kappa"))
    V["acuerdo"] = pct(P("etiquetas.acuerdo"))
    V["pares"] = ent(P("etiquetas.pares"))
    V["arbitrajes"] = ent(P("etiquetas.arbitrajes"))
    V["n_anotadores"] = len(P("etiquetas.por_anotador"))
    parejas = P("etiquetas.parejas")
    ks = [campo(x, "kappa", "parejas") for x in parejas]
    V["kappa_min"], V["kappa_max"] = dec(min(ks)), dec(max(ks))
    V["objetivo_kappa"] = dec(OBJETIVO_KAPPA, 1)
    filas_k = [(f"{nombre_persona(x['a'])} – {nombre_persona(x['b'])}", x["kappa"], True) for x in parejas]
    filas_k.append(("Todas las parejas", P("etiquetas.kappa"), False))
    V["svg_kappa"] = barras_h(filas_k, 900, 340, maximo=1.0, ref=OBJETIVO_KAPPA,
                              ref_txt=f"objetivo {dec(OBJETIVO_KAPPA, 1)}", etiqueta_w=300)
    V["parejas_n"] = ", ".join(f"{nombre_persona(x['a'])}–{nombre_persona(x['b'])} {x['n']}" for x in parejas)

    # --- modelo congelado
    V["v0_nombre"] = M("nombre")
    V["v0_modelo"] = M("modelo")
    V["v0_lotes"] = ent(M("n_lotes"))
    V["v0_etiq"] = ent(M("n_etiquetas"))
    V["v0_rasgos"] = ent(M("n_rasgos"))
    V["v0_temp"] = dec(M("temperatura"), 2)
    V["v0_umbral"] = dec(M("umbral_incierto"), 2)
    V["v0_huella"] = M("huella_etiquetas")
    V["v0_creado"] = M("creado")[:16].replace("T", " ")
    V["v0_ventanas"] = ", ".join(nombre_ventana(k) for k in M("ventanas_entrenamiento"))
    V["cv_f1"] = dec(M("cv_bloques_f1_macro"))

    # --- prueba externa
    V["pe_ventanas"] = ", ".join(nombre_ventana(k) for k in prueba)
    V["pe_n"] = ent(P("prueba_externa.global.n"))
    V["pe_f1"] = dec(P("prueba_externa.global.f1_macro"))
    ic = P("prueba_externa.global.ic95.f1_macro")
    V["pe_f1_ic"] = f"{dec(ic[0])}–{dec(ic[1])}"
    V["pe_exact"] = pct(P("prueba_externa.global.exactitud"), 1)
    V["pe_trivial"] = pct(P("prueba_externa.global.trivial"), 1)
    V["pe_kappa"] = dec(P("prueba_externa.global.kappa"))
    V["brecha"] = dec(M("cv_bloques_f1_macro") - P("prueba_externa.global.f1_macro"))
    pv = P("prueba_externa.por_ventana")
    grupos, bajo = [], 0
    for k in prueba:
        x = campo(pv, k, "prueba_externa.por_ventana")
        e_, t_ = campo(x, "exactitud", k), campo(x, "trivial", k)
        bajo += e_ < t_
        grupos.append((nombre_ventana(k), e_, t_))
    V["n_bajo_trivial"] = bajo
    V["n_sobre_trivial"] = len(prueba) - bajo
    V["svg_trivial"] = barras_pareadas(grupos, 1000, 560)
    mat = P("prueba_externa.matriz")
    clases = P("prueba_externa.clases")
    im, ic_ = clases.index("mixto"), clases.index("coca")
    errores = sum(mat[i][j] for i in range(len(mat)) for j in range(len(mat)) if i != j)
    NOMBRE_CLASE = {"bloque": "ordenado", "pasto": "abierto liso", "mixto": "copas mezcladas", "coca": "textura fina"}
    filas_m = [sum(r) for r in mat]
    V["clase_mayor"] = NOMBRE_CLASE.get(clases[filas_m.index(max(filas_m))], clases[filas_m.index(max(filas_m))])
    V["clase_mayor_pct"] = pct(max(filas_m) / sum(filas_m))
    V["pe_n_etiq"] = ent(P("prueba_externa.n_etiquetas"))
    anid = P("anidada.validaciones")
    a1 = next((x for x in anid if x.get("bloque_km") == 1.0), None)
    if a1 is None:
        raise Falta("panel_validacion.json: anidada.validaciones no tiene bloque_km = 1.0")
    V["anid_f1"] = dec(campo(a1, "anidada.f1_macro", "anidada 1 km"))
    V["anid_trivial"] = dec(campo(a1, "referencia_trivial", "anidada 1 km"))
    V["err_total"] = ent(errores)
    V["err_frontera"] = ent(mat[im][ic_] + mat[ic_][im])
    V["fa_control"] = pct(P("prueba_externa.control.falsas_alarmas"), 1)
    V["control_n"] = ent(P("prueba_externa.control.n"))
    top = {campo(x, "k", "precision_top"): x for x in P("prueba_externa.precision_top")}
    for k in (10, 25, 50, 100):
        if k not in top:
            raise Falta(f"panel_validacion.json: precision_top no tiene k = {k}")
    base = top[10]["base"]
    V["p10"] = dec(top[10]["precision"])
    V["p10_n"] = ent(top[10]["precision"] * 10)
    V["p50"] = dec(top[50]["precision"])
    V["p100"] = dec(top[100]["precision"])
    V["base"] = dec(base)
    V["base_pct"] = pct(base)
    V["p10_pct"] = pct(top[10]["precision"])
    mejoras = [top[k]["mejora"] for k in (10, 25, 50, 100)]
    V["mejora_min"], V["mejora_max"] = dec(min(mejoras), 1), dec(max(mejoras), 1)
    V["mejora_50"] = dec(top[50]["mejora"], 1)
    V["svg_top"] = columnas([(f"k = {k}", top[k]["precision"]) for k in (10, 25, 50, 100)], 820, 520,
                            ref=base, ref_txt=f"al azar {dec(base)}")

    # --- región fuera, tarea binaria
    auc = P("binaria.auc_por_region")
    filas_auc = []
    for r in sorted(auc, key=lambda r: -campo(auc[r], "lr_todo", f"binaria.auc_por_region.{r}")):
        filas_auc.append((NOMBRE_REGION.get(r, r.capitalize()), auc[r]["lr_todo"], True))
    V["svg_auc"] = barras_h(filas_auc, 820, 420, maximo=1.0, ref=0.5, ref_txt="azar 0,5", etiqueta_w=220)
    vals = [f[1] for f in filas_auc]
    V["auc_medio"] = dec(P("binaria.auc_medio.lr_todo"))
    V["auc_min"], V["auc_max"] = dec(min(vals)), dec(max(vals))
    V["auc_estables"] = dec(P("binaria.auc_medio.estables_lr"))
    V["n_regiones"] = len(auc)
    V["bin_lotes"] = ent(P("binaria.n_lotes"))
    rf = P("region_fuera.modelos.xgb.f1_macro_medio")
    V["rf_xgb_f1"] = dec(rf)

    # --- plantilla
    V["auc_pl"] = dec(L("auc_univariado.pl_dens_ha_r20"))
    V["auc_pl15"] = dec(L("auc_univariado.pl_dens_ha_r15"))
    V["pl_bin_base"] = dec(L("binaria.base"), 2)
    V["pl_bin_con"] = dec(L("binaria.base + plantilla"), 2)
    V["pl_bin_sola"] = dec(L("binaria.solo plantilla"), 2)
    V["pl_4c_base"] = dec(L("cuatro_clases.base.xgb"), 2)
    V["pl_4c_con"] = dec(L("cuatro_clases.base + plantilla.xgb"), 2)
    V["pl_n"] = ent(L("n"))

    # --- alternativas
    alts = P("alternativas")
    por_id = {campo(a, "id", "alternativas"): a for a in alts}
    V["n_alt"] = sum(1 for a in alts if a.get("veredicto") != "base")
    for aid, a in por_id.items():  # texto «resultado» de cada alternativa, para el guion
        V[f"alt_{aid}"] = campo(a, "resultado", f"alternativas.{aid}")
    filas_alt = []
    for aid in ["lineal", "estables", "fenologia", "swir", "emb_resnet", "norm", "amazoncrime"]:
        if aid not in por_id:
            raise Falta(f"panel_validacion.json: falta la alternativa «{aid}»")
        a = por_id[aid]
        bueno = a["veredicto"].startswith(("mejor", "casi", "señal"))
        filas_alt.append(f'<tr><td>{a["nombre"]}</td><td class="num">{a["resultado"]}</td>'
                         f'<td class="ver{" si" if bueno else ""}">{a["veredicto"]}</td></tr>')
    V["tabla_alt"] = "\n".join(filas_alt)

    # --- demostración en vivo
    res = sorted(glob.glob(str(DATOS / "runs" / "adhoc_v0" / "*" / "resumen_analisis.json")))
    if not res:
        raise Falta("No hay runs/adhoc_v0/*/resumen_analisis.json (zonas preparadas de la demostración)")
    tot = [campo(cargar(Path(r)), "total_s", r) for r in res]
    V["n_zonas_demo"] = len(res)
    # Solo el máximo: una zona recalculada con caché tarda segundos y no representa el análisis completo.
    V["demo_max"] = ent(math.ceil(max(tot)))
    V["demo_km"] = dec(campo(cargar(Path(res[0])), "km", res[0]), 0)
    return V


# ---------------------------------------------------------------- relleno y salida
def rellenar(texto: str, V: dict, origen: str) -> str:
    faltan = sorted({m for m in re.findall(r"\{\{\s*(\w+)\s*\}\}", texto) if m not in V})
    if faltan:
        raise Falta(f"{origen}: marcadores sin valor: {', '.join(faltan)}")
    return re.sub(r"\{\{\s*(\w+)\s*\}\}", lambda m: str(V[m.group(1)]), texto)


def imprimir_pdf(html: Path) -> None:
    if not EDGE.exists():
        raise Falta(f"No se encontró Edge en {EDGE}")
    with tempfile.TemporaryDirectory() as perfil:
        cmd = [str(EDGE), "--headless=new", "--disable-gpu", "--no-first-run", f"--user-data-dir={perfil}",
               "--run-all-compositor-stages-before-draw", "--virtual-time-budget=8000",
               f"--print-to-pdf={PDF}", "--no-pdf-header-footer", html.as_uri()]
        r = subprocess.run(cmd, capture_output=True, text=True, timeout=180)
    if not PDF.exists() or PDF.stat().st_mtime < html.stat().st_mtime:
        raise Falta(f"Edge no produjo el PDF.\n{r.stdout}\n{r.stderr}")


def vistas_previas() -> None:
    prev = AQUI / "prev"
    shutil.rmtree(prev, ignore_errors=True)
    prev.mkdir()
    subprocess.run([str(PDFTOPPM), "-png", "-r", "48", str(PDF), str(prev / "d")], check=True)


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--sin-pdf", action="store_true", help="no generar el PDF")
    ap.add_argument("--prev", action="store_true", help="generar PNG de revisión en prev/")
    a = ap.parse_args()
    try:
        V = valores()
        preparar_imagenes()
        html = rellenar((AQUI / "plantilla.html").read_text(encoding="utf-8"), V, "plantilla.html")
        guion = rellenar((AQUI / "GUION.plantilla.md").read_text(encoding="utf-8"), V, "GUION.plantilla.md")
    except Falta as e:
        print(f"ERROR: {e}", file=sys.stderr)
        return 1
    salida = AQUI / "index.html"
    salida.write_text(html, encoding="utf-8")
    (AQUI / "GUION.md").write_text(guion, encoding="utf-8")
    print(f"HTML  {salida}\nGUION {AQUI / 'GUION.md'}")
    if not a.sin_pdf:
        try:
            imprimir_pdf(salida)
        except Falta as e:
            print(f"ERROR: {e}", file=sys.stderr)
            return 1
        print(f"PDF   {PDF}")
        if a.prev:
            vistas_previas()
            print(f"PNG   {AQUI / 'prev'}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
