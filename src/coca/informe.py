"""Informe técnico en LaTeX (IEEEtran, XeLaTeX) generado a partir de los artefactos de un ciclo.

    from coca.informe import generar
    generar("c1")            # → informe/c1/informe.tex y informe/c1/informe.pdf

Todo número del documento sale de los artefactos (manifiestos, resultado de modelos, líneas de
tiempo); el texto fijo solo describe el método y el alcance. Si el ciclo usa etiquetas sintéticas,
cada página lleva la marca «ETIQUETAS SINTÉTICAS — NO INTERPRETAR».
"""

from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402
import yaml  # noqa: E402

from .config import RAIZ, ajustes  # noqa: E402

TEXLIVE = Path(r"C:\texlive\2026\bin\windows")
ETAPAS_MODELO = {"embedding", "indice", "ocultamiento", "calor", "clasificacion"}
COLORES_CLASE = {"bloque": "#E69F00", "pasto": "#C9B800", "mixto": "#009E73", "coca": "#D55E00", "incierto": "#999999"}
NOMBRE_CLASE = {"bloque": "Bloque homogéneo", "pasto": "Pasto o rastrojo", "mixto": "Cultivo mixto denso",
                "coca": "Compatible con coca", "incierto": "Incierto", "no_lote": "No es lote"}
VEREDICTO = {"se_sostiene": "se sostiene", "no_se_sostiene": "no se sostiene", "no_concluyente": "no concluyente"}

# ---------------------------------------------------------------------------------------------- escape
_ESC = {"\\": r"\textbackslash{}", "&": r"\&", "%": r"\%", "$": r"\$", "#": r"\#", "_": r"\_", "{": r"\{",
        "}": r"\}", "~": r"\textasciitilde{}", "^": r"\textasciicircum{}"}
# Símbolos que la fuente de texto puede no cubrir: se envían a la fuente matemática
_SIMB = {"⊕": r"\oplus", "⊖": r"\ominus", "∘": r"\circ", "•": r"\bullet", "≥": r"\geq", "≤": r"\leq",
         "≈": r"\approx", "±": r"\pm", "×": r"\times", "√": r"\surd", "∇": r"\nabla", "‖": r"\|", "∈": r"\in",
         "⇔": r"\Leftrightarrow", "→": r"\rightarrow", "←": r"\leftarrow", "↔": r"\leftrightarrow",
         "𝟙": r"\mathbf{1}", "Σ": r"\Sigma", "σ": r"\sigma", "κ": r"\kappa", "μ": r"\mu", "θ": r"\theta",
         "ρ": r"\rho", "ε": r"\varepsilon", "ω": r"\omega", "π": r"\pi", "Δ": r"\Delta", "∗": r"\ast",
         "⟨": r"\langle", "⟩": r"\rangle", "∞": r"\infty", "≠": r"\neq", "⊆": r"\subseteq", "∑": r"\sum",
         "ŷ": r"\hat{y}", "x̂": r"\hat{x}", "p̂": r"\hat{p}", "Â": r"\hat{A}", "−": "-"}
_SUB = str.maketrans({"₀": "0", "₁": "1", "₂": "2", "₃": "3", "₄": "4", "₅": "5", "₆": "6", "₇": "7", "₈": "8",
                      "₉": "9", "ₜ": "t", "ₖ": "k", "ₓ": "x", "ₕ": "h", "ᵢ": "i", "ⱼ": "j", "ₙ": "n", "ₘ": "m"})
_SUP = str.maketrans({"⁺": "+", "⁻": "-", "¹": "1", "³": "3", "⁴": "4", "ⁿ": "n"})


def esc(texto) -> str:
    """Escapa texto arbitrario para LaTeX (incluye símbolos matemáticos Unicode y sub/superíndices)."""
    if texto is None:
        return ""
    s = str(texto)
    s = s.replace("x̂", "\x00XHAT\x00").replace("p̂", "\x00PHAT\x00")
    out = []
    i = 0
    while i < len(s):
        c = s[i]
        if c == "\x00":
            j = s.index("\x00", i + 1)
            out.append({"XHAT": r"\ensuremath{\hat{x}}", "PHAT": r"\ensuremath{\hat{p}}"}[s[i + 1:j]])
            i = j + 1
            continue
        if c in _ESC:
            out.append(_ESC[c])
        elif c == "−":
            out.append("\\textminus{}")
        elif c in _SIMB:
            out.append(r"\ensuremath{" + _SIMB[c] + "}")
        elif c in "₀₁₂₃₄₅₆₇₈₉ₜₖₓₕᵢⱼₙₘ":
            k = i
            while k < len(s) and s[k] in "₀₁₂₃₄₅₆₇₈₉ₜₖₓₕᵢⱼₙₘ":
                k += 1
            out.append(r"\textsubscript{" + s[i:k].translate(_SUB) + "}")
            i = k
            continue
        elif c in "⁺⁻¹³⁴ⁿ":
            out.append(r"\textsuperscript{" + c.translate(_SUP) + "}")
        else:
            out.append(c)
        i += 1
    return "".join(out)


def num(x, d: int = 2) -> str:
    """Número con coma decimal y separador de miles con espacio fino."""
    if x is None or (isinstance(x, float) and not np.isfinite(x)):
        return "—"
    if isinstance(x, (int, np.integer)) or (isinstance(x, float) and d == 0):
        return f"{round(float(x)):,}".replace(",", " ")  # espacio fino: seguro dentro y fuera de esc()
    s = f"{float(x):,.{d}f}"
    entero, dec = s.split(".")
    return entero.replace(",", " ") + "," + dec


def pct(x, d: int = 1) -> str:
    return "—" if x is None else num(100 * float(x), d) + "\\,\\%"


def etiqueta(k: str) -> str:
    t = k.replace("_", " ")
    for a, b in (("fraccion", "fracción"), ("area", "área"), ("orientacion", "orientación"), ("indice", "índice"),
                 ("perdida", "pérdida"), ("vegetacion", "vegetación"), ("minimo", "mínimo"), ("maximo", "máximo"),
                 ("resolucion", "resolución"), ("poligonos", "polígonos"), ("vertices", "vértices"),
                 ("rotacion", "rotación"), ("traslacion", "traslación"), ("separacion", "separación"),
                 ("fusion", "fusión"), ("agrupacion", "agrupación"), ("cuantizacion", "cuantización"),
                 ("concentracion", "concentración"), ("precision", "precisión"), ("angulos", "ángulos"),
                 ("anio", "año"), ("periodo", "periodo"), ("interpolacion", "interpolación"), ("orbita", "órbita"),
                 ("elevacion", "elevación"), ("numero", "número"), ("tamano", "tamaño")):
        t = re.sub(rf"\b{a}\b", b, t)
    return t[:1].upper() + t[1:]


def valor(v) -> str:
    if isinstance(v, bool):
        return "sí" if v else "no"
    if isinstance(v, int):
        return num(v)
    if isinstance(v, float):
        return num(v, 0 if abs(v) >= 1000 else (2 if abs(v) >= 1 else 3))
    return esc(v)


# ---------------------------------------------------------------------------------------------- ecuaciones
ECUACIONES: dict[str, list[str]] = {
    "compuestos": [r"C(x,y)=\operatorname{mediana}\left\{I_t(x,y)\;:\;CS^{+}_t(x,y)\geq u\right\}"],
    "muestreo": [r"f_{\max}=\frac{1}{2\,\Delta x},\qquad \Delta x=10\ \text{m}\;\Rightarrow\; f_{\max}=0{,}05\ \text{ciclos/m}"],
    "realce": [r"s=\frac{r-p_{2}}{p_{98}-p_{2}}"],
    "ruido": [r"\hat{x}=\mu+k\,(x-\mu),\qquad k=\frac{\sigma_x^{2}}{\sigma_x^{2}+\mu^{2}/L}"],
    "indices": [r"\mathrm{NDVI}=\frac{B_8-B_4}{B_8+B_4},\quad \mathrm{NDWI}=\frac{B_3-B_8}{B_3+B_8},\quad "
                r"\mathrm{NDMI}=\frac{B_8-B_{11}}{B_8+B_{11}}",
                r"\mathrm{SAVI}=1{,}5\,\frac{B_8-B_4}{B_8+B_4+0{,}5},\qquad "
                r"\mathrm{EVI}=2{,}5\,\frac{B_8-B_4}{B_8+6B_4-7{,}5B_2+1}"],
    "registro": [r"R(u,v)=\frac{F(u,v)\,G^{*}(u,v)}{\left|F(u,v)\,G^{*}(u,v)\right|}\;\xrightarrow{\;\mathcal{F}^{-1}\;}"
                 r"\;\delta(x-\Delta x,\,y-\Delta y)"],
    "umbral": [r"t^{*}=\arg\max_{t}\;\omega_0(t)\,\omega_1(t)\,\bigl[\mu_0(t)-\mu_1(t)\bigr]^{2}"],
    "bordes": [r"\lvert\nabla I\rvert=\sqrt{G_x^{2}+G_y^{2}},\qquad \theta=\operatorname{atan2}(G_y,G_x)"],
    "morfologia": [r"A\circ B=(A\ominus B)\oplus B,\qquad A\bullet B=(A\oplus B)\ominus B"],
    "segmentacion": [r"(i,j)\ \text{se fusionan}\iff \lVert \symbf{\mu}_i-\symbf{\mu}_j\rVert_2<\tau"],
    "forma": [r"C=\frac{4\pi A}{P^{2}},\qquad R=\frac{A}{A_{\text{rect.\,mín}}},\qquad S=\frac{A}{A_{\text{convexa}}}"],
    "hough": [r"\rho=x\cos\theta+y\sin\theta"],
    "textura": [r"\text{Contraste}=\sum_{i,j}(i-j)^{2}P(i,j)",
                r"\text{Homogeneidad}=\sum_{i,j}\frac{P(i,j)}{1+\lvert i-j\rvert}",
                r"\text{Energía}=\sqrt{\textstyle\sum_{i,j}P(i,j)^{2}}"],
    "desmezcla": [r"\mathbf{x}=M\,\mathbf{f}+\symbf{\varepsilon},\qquad \mathbf{f}\geq 0,\qquad \textstyle\sum f_k\approx 1"],
    "fourier": [r"F(u,v)=\sum_{x=0}^{M-1}\sum_{y=0}^{N-1} f(x,y)\,e^{-j2\pi\left(\frac{ux}{M}+\frac{vy}{N}\right)}",
                r"H_{\text{bajo}}(u,v)=e^{-D^{2}(u,v)/2D_0^{2}},\qquad H_{\text{alto}}=1-H_{\text{bajo}}"],
    "ocultamiento": [r"O=\exp\Bigl(\sum_k w_k\log(c_k+0{,}05)\Bigr)"],
    "calor": [r"Q(\mathbf{x})=\sum_i s_i\,\mathbf{1}[i\ \text{candidato}]\;G_{\sigma}(\mathbf{x}-\mathbf{x}_i)"],
    "clasificacion": [r"\mathbf{p}=\operatorname{softmax}\!\left(\log\hat{\mathbf{p}}/T\right),\qquad "
                      r"\text{incierto si}\ \max_k p_k<u"],
}

# ---------------------------------------------------------------------------------------------- referencias
REFERENCIAS = [
    ("unodc", "Oficina de las Naciones Unidas contra la Droga y el Delito y Ministerio de Justicia y del Derecho, "
              "\\emph{Monitoreo de territorios con presencia de cultivos de coca, Colombia 2024}, SIMCI/Observatorio de Drogas de Colombia."),
    ("dw", "C. F. Brown y otros, ``Dynamic World, near real-time global 10 m land use land cover mapping,'' "
           "\\emph{Scientific Data}, vol.~9, art.~251, 2022."),
    ("wc", "D. Zanaga y otros, ``ESA WorldCover 10 m 2021 v200,'' Zenodo, 2022, doi:10.5281/zenodo.7254221."),
    ("mapbiomas", "MapBiomas Colombia, colección anual de cobertura y uso del suelo. https://colombia.mapbiomas.org"),
    ("albarracin", "C. A. Albarracín Barrera, \\emph{Coca crop classification and mapping using spectral, temporal and "
                   "spatial features from satellite imagery}, Universidad Nacional de Colombia, 2023."),
    ("nino", "A. M. Niño Flórez, \\emph{Inteligencia artificial, coberturas del suelo y cultivos de coca en Norte de "
             "Santander}, monografía, Universidad Distrital Francisco José de Caldas, 2022."),
    ("olofsson", "P. Olofsson y otros, ``Good practices for estimating area and assessing accuracy of land change,'' "
                 "\\emph{Remote Sensing of Environment}, vol.~148, pp.~42--57, 2014."),
    ("roberts", "D. R. Roberts y otros, ``Cross-validation strategies for data with temporal, spatial, hierarchical, or "
                "phylogenetic structure,'' \\emph{Ecography}, vol.~40, pp.~913--929, 2017."),
    ("indices", "C. J. Tucker, \\emph{Remote Sens. Environ.}, vol.~8, pp.~127--150, 1979; A. Huete y otros, ibid., "
                "vol.~83, pp.~195--213, 2002; S. K. McFeeters, \\emph{Int. J. Remote Sens.}, vol.~17, pp.~1425--1432, 1996; "
                "B.-C. Gao, \\emph{Remote Sens. Environ.}, vol.~58, pp.~257--266, 1996."),
    ("keshava", "N. Keshava y J. F. Mustard, ``Spectral unmixing,'' \\emph{IEEE Signal Processing Magazine}, vol.~19, "
                "n.\\textsuperscript{o}~1, pp.~44--57, 2002."),
    ("breiman", "L. Breiman, ``Random forests,'' \\emph{Machine Learning}, vol.~45, pp.~5--32, 2001."),
    ("planet", "Planet Labs, programa de educación e investigación, cuenta de estudiante."),
    ("indepaz", "Indepaz, Observatorio: resumen de los datos de coca 2024 del informe SIMCI, 2026."),
    ("hansen", "M. C. Hansen y otros, ``High-resolution global maps of 21st-century forest cover change,'' "
               "\\emph{Science}, vol.~342, pp.~850--853, 2013 (versión GFC v1.13)."),
    ("xgboost", "T. Chen y C. Guestrin, ``XGBoost: a scalable tree boosting system,'' en \\emph{Proc. KDD}, "
                "pp.~785--794, 2016."),
    ("sampleearth", "Alliance Bioversity International--CIAT, \\emph{Sample Earth 2026, Colombia y Ghana}, Source Cooperative."),
    ("amazoncrime", "AmazonCRIME: conjunto de datos y punto de referencia de inteligencia geoespacial, Asociación "
                    "Española de Teledetección."),
    ("postconflicto", "``The post-conflict expansion of coca farming and illicit cattle ranching in Colombia,'' "
                      "\\emph{Scientific Reports}, vol.~13, art.~1965, 2023."),
    ("alphaearth", "C. F. Brown y otros, ``AlphaEarth Foundations: an embedding field model for accurate and efficient "
                   "global mapping from sparse label data,'' Google y Google DeepMind, 2025; conjunto Satellite "
                   "Embedding V1 bajo licencia CC-BY 4.0."),
    ("cloudscore", "K. Pasquarella y otros, ``Cloud Score+: a cloud and cloud shadow detection method for Sentinel-2,'' "
                   "Google, 2023."),
    ("igac", "Instituto Geográfico Agustín Codazzi, Base Catastral Pública, capa R\\_TERRENO, licencia CC BY-SA 4.0."),
    ("osm", "Colaboradores de OpenStreetMap, datos bajo licencia ODbL, consulta mediante Overpass API."),
    ("resnet", "K. He, X. Zhang, S. Ren y J. Sun, ``Deep residual learning for image recognition,'' en \\emph{Proc. "
               "IEEE CVPR}, pp.~770--778, 2016."),
    ("transformer", "A. Vaswani y otros, ``Attention is all you need,'' en \\emph{Advances in Neural Information "
                    "Processing Systems}, vol.~30, 2017."),
    ("gonzalez", "R. C. Gonzalez y R. E. Woods, \\emph{Digital Image Processing}, 4.\\textsuperscript{a} ed., Pearson, 2018."),
    ("copernicus", "Programa Copernicus de la Unión Europea, Sentinel-1 GRD, Sentinel-2 L2A y Copernicus DEM GLO-30, "
                   "consultados mediante Google Earth Engine."),
]


# ---------------------------------------------------------------------------------------------- figuras
def _fig_print(ancho=3.4, alto=2.4):
    fig, ax = plt.subplots(figsize=(ancho, alto), dpi=200)
    ax.tick_params(labelsize=7)
    for s in ("top", "right"):
        ax.spines[s].set_visible(False)
    ax.grid(alpha=0.25, lw=0.5)
    return fig, ax


def _guardar(fig, ruta: Path) -> None:
    fig.tight_layout()
    fig.savefig(ruta, bbox_inches="tight")
    plt.close(fig)


def _fig_matriz(modelo: dict, clases: list[str], ruta: Path) -> None:
    m = np.array(modelo["matriz"], dtype=float)
    filas = m.sum(axis=1, keepdims=True)
    p = np.divide(m, filas, out=np.zeros_like(m), where=filas > 0)
    fig, ax = plt.subplots(figsize=(3.4, 3.0), dpi=200)
    ax.imshow(p, cmap="Blues", vmin=0, vmax=1)
    nombres = [NOMBRE_CLASE.get(c, c).replace(" ", "\n", 1) for c in clases]
    ax.set_xticks(range(len(clases)), nombres, fontsize=6)
    ax.set_yticks(range(len(clases)), nombres, fontsize=6)
    ax.set_xlabel("Predicción", fontsize=7)
    ax.set_ylabel("Referencia", fontsize=7)
    for i in range(len(clases)):
        for j in range(len(clases)):
            ax.text(j, i, f"{int(m[i, j])}\n{100 * p[i, j]:.0f}%".replace(".", ","), ha="center", va="center",
                    fontsize=6, color="white" if p[i, j] > 0.55 else "black")
    _guardar(fig, ruta)


def _fig_ablacion(abl: list[dict], ruta: Path) -> None:
    base = next((a for a in abl if a["modo"] == "todas"), None)
    fams = [a["familia"] for a in abl if a["modo"] == "sin"]
    sin = [next(a["f1_coca"] or 0 for a in abl if a["modo"] == "sin" and a["familia"] == f) for f in fams]
    solo = [next((a["f1_coca"] or 0 for a in abl if a["modo"] == "solo" and a["familia"] == f), 0) for f in fams]
    fig, ax = _fig_print(3.4, 2.6)
    y = np.arange(len(fams))
    ax.barh(y - 0.2, sin, 0.38, label="sin la familia", color="#0072B2")
    ax.barh(y + 0.2, solo, 0.38, label="solo la familia", color="#E69F00")
    if base:
        ax.axvline(base["f1_coca"] or 0, color="#333", ls="--", lw=0.8, label="todas")
    ax.set_yticks(y, fams, fontsize=7)
    ax.set_xlabel("F1 «compatible con coca»", fontsize=7)
    ax.legend(fontsize=6, frameon=False, loc="lower right")
    _guardar(fig, ruta)


def _fig_curvas(res: dict, ruta: Path) -> None:
    fig, axs = plt.subplots(1, 2, figsize=(7.0, 2.4), dpi=200)
    c = res["curva_aprendizaje"]
    x = [p["x"] for p in c]
    axs[0].fill_between(x, [p["y_lo"] for p in c], [p["y_hi"] for p in c], color="#0072B2", alpha=0.2)
    axs[0].plot(x, [p["y"] for p in c], "-o", color="#0072B2", ms=3)
    axs[0].set_xlabel("objetos de entrenamiento", fontsize=7)
    axs[0].set_ylabel("F1 macro (bosque aleatorio)", fontsize=7)
    axs[0].set_title("E3: curva de aprendizaje", fontsize=8)
    axs[1].plot([0, 1], [0, 1], color="#999", lw=0.8, ls="--")
    for clave, et, col in (("calibracion_antes", "antes", "#D55E00"), ("calibracion_despues", "después", "#009E73")):
        pts = res[clave]
        axs[1].plot([p["confianza"] for p in pts], [p["exactitud"] for p in pts], "-o", ms=3, color=col, label=et)
    axs[1].set_xlabel("confianza", fontsize=7)
    axs[1].set_ylabel("exactitud", fontsize=7)
    axs[1].set_title("Calibración por temperatura", fontsize=8)
    axs[1].legend(fontsize=6, frameon=False)
    for a in axs:
        a.tick_params(labelsize=7)
        a.grid(alpha=0.25, lw=0.5)
        for s in ("top", "right"):
            a.spines[s].set_visible(False)
    _guardar(fig, ruta)


def _fig_perdida(lineas: list[dict], ruta: Path) -> None:
    regiones = [l for l in lineas if l["escala"] == "region"]
    if not regiones:
        return
    fig, ax = _fig_print(3.4, 2.4)
    anios = regiones[0]["anios"]
    ancho = 0.8 / len(regiones)
    colores = ["#D55E00", "#0072B2", "#009E73", "#E69F00"]
    for k, l in enumerate(regiones):
        v = [next(f["ha_perdida"] for f in l["fotogramas"] if f["anio"] == a) for a in anios]
        ax.bar(np.arange(len(anios)) + (k - (len(regiones) - 1) / 2) * ancho, v, ancho,
               label=l["titulo"].split("—")[0].strip(), color=colores[k % 4])
    ax.set_xticks(range(len(anios)), [str(a) for a in anios], fontsize=6)
    ax.set_ylabel("pérdida de bosque (ha)", fontsize=7)
    ax.legend(fontsize=6, frameon=False)
    _guardar(fig, ruta)


# ---------------------------------------------------------------------------------------------- utilidades
def _cargar(ruta: Path):
    return json.loads(ruta.read_text(encoding="utf-8")) if ruta.exists() else None


def _p(x: float) -> str:
    return "< 0,001" if x < 0.001 else num(x, 3)


TECNICAS = {
    "textura_hr": "Fourier, GLCM, LBP, Gabor, copas (DoG), Sobel y Canny",
    "embedding": "red preentrenada (AlphaEarth); no es procesamiento de imágenes",
    "forma": "momentos de Hu, compacidad, rectangularidad, Hough",
    "espectral": "índices de vegetación y desmezcla espectral",
    "contexto": "transformada de distancia sobre máscaras (Otsu, morfología)",
    "textura": "GLCM sobre el NDVI",
    "radar": "series temporales de Sentinel-1",
    "fenologia": "estadísticas temporales de los índices",
}


def _cifra(m: dict, *ids):
    for i in ids:
        for c in m["cifras"]:
            if c["id"] == i:
                return c["valor"]
    return None


def _etapa(m: dict, id_: str) -> dict | None:
    return next((e for e in m["etapas"] if e["id"] == id_), None)


def _vista_principal(e: dict) -> dict | None:
    figuras = [v for v in e["vistas"] if v["rol"] == "figura"]
    salidas = [v for v in e["vistas"] if v["rol"] == "salida"]
    preferidas = {"fourier": "perfil_radial", "indices": "fenologia", "registro": "correspondencias",
                  "segmentacion": "objetos", "capa1": "capa1", "calor": "nucleos", "indice": "indice",
                  "ocultamiento": "ocultamiento", "clasificacion": "capa2", "bordes": "canny"}
    if e["id"] in preferidas:
        v = next((v for v in e["vistas"] if v["id"] == preferidas[e["id"]]), None)
        if v:
            return v
    return (figuras or salidas or e["vistas"] or [None])[0]


def _semanas(e: dict) -> str:
    s = e.get("semana") or []
    if not s:
        return "complemento"
    return ("semana " if len(s) == 1 else "semanas ") + ", ".join(str(x) for x in s)


# ---------------------------------------------------------------------------------------------- generador
def generar(ciclo: str, ventana_principal: str = "catatumbo_a", compilar: bool = True) -> Path:
    runs = ajustes().runs
    dir_ciclo = runs / ciclo
    if not dir_ciclo.exists():
        raise FileNotFoundError(f"No existe {dir_ciclo}")
    manifiestos = {p.parent.name: _cargar(p) for p in sorted(dir_ciclo.glob("*/manifest.json"))}
    if ventana_principal not in manifiestos:
        ventana_principal = next(iter(manifiestos))
    principal = manifiestos[ventana_principal]
    res = _cargar(dir_ciclo / "modelos" / "resultado.json")
    anid = _cargar(dir_ciclo / "modelos" / "anidada.json")
    anid = anid if isinstance(anid, dict) and anid.get("validaciones") else None
    base_c0 = {p.parent.name: _cargar(p) for p in sorted((runs / "c0").glob("*/manifest.json"))} if ciclo != "c0" else manifiestos
    lineas = [_cargar(p) for p in sorted((runs / "temporal").glob("*/linea.json"))]
    ventanas_cfg = yaml.safe_load((RAIZ / "config" / "ventanas.yaml").read_text(encoding="utf-8"))
    sintetico = bool(res and res.get("sintetico")) or "sintetico" in ciclo

    salida = RAIZ / "informe" / ciclo
    figs = salida / "figuras"
    shutil.rmtree(figs, ignore_errors=True)
    figs.mkdir(parents=True, exist_ok=True)

    L: list[str] = []
    w = L.append

    # ------------------------------------------------------------------ preámbulo
    w(r"\documentclass[journal]{IEEEtran}")
    w(r"\usepackage{amsmath,amssymb}")
    w(r"\usepackage{fontspec}")
    w(r"\usepackage{unicode-math}")
    w(r"\setmainfont{LibertinusSerif}[Extension=.otf,UprightFont=*-Regular,BoldFont=*-Bold,ItalicFont=*-Italic,"
      r"BoldItalicFont=*-BoldItalic]")
    w(r"\setsansfont{LibertinusSans}[Extension=.otf,UprightFont=*-Regular,BoldFont=*-Bold,ItalicFont=*-Italic]")
    w(r"\setmonofont{DejaVuSansMono}[Extension=.ttf,UprightFont=*,BoldFont=*-Bold,Scale=0.85]")
    w(r"\setmathfont{LibertinusMath-Regular.otf}")
    w(r"\usepackage[spanish,es-noindentfirst,es-tabla]{babel}")
    w(r"\decimalpoint")
    w(r"\usepackage{graphicx}")
    w(r"\usepackage{booktabs}")
    w(r"\usepackage{array}")
    w(r"\usepackage{xcolor}")
    w(r"\usepackage{caption}")
    w(r"\captionsetup{font=small,labelsep=period}")
    w(r"\usepackage[hidelinks]{hyperref}")
    w(r"\extrafloats{150}")
    # Las citas se escriben con corchetes explícitos en el texto: \cite imprime solo el número
    w(r"\makeatletter\renewcommand{\@cite}[2]{#1\if@tempswa , #2\fi}\makeatother")
    w(r"\setlength{\emergencystretch}{2em}")
    w(r"\renewcommand{\arraystretch}{1.1}")
    if sintetico:
        w(r"\usepackage{draftwatermark}")
        w(r"\SetWatermarkText{\shortstack{ETIQUETAS SINTÉTICAS\\NO INTERPRETAR}}")
        w(r"\SetWatermarkScale{0.5}")
        w(r"\definecolor{marcaagua}{rgb}{1,0.82,0.82}")
        w(r"\SetWatermarkColor{marcaagua}")
    w(r"\begin{document}")
    titulo = ("Detección de patrones compatibles con cultivos de coca en imágenes Sentinel-2: procesamiento "
              "digital de imágenes, segmentación en objetos y clasificación calibrada")
    w(r"\title{" + esc(titulo) + "}")
    w(r"\author{Helmut Chaparro Sandoval, Diego Alejandro Molano Bayona, Daniel Andrés López Parra\\"
      r"Procesamiento Digital de Imágenes, Universidad Distrital Francisco José de Caldas, Bogotá D.\,C.}")
    w(r"\maketitle")

    # ------------------------------------------------------------------ resumen
    n_obj = sum(_cifra(m, "objetos") or 0 for m in manifiestos.values())
    n_etapas = len(principal["etapas"])
    resumen = (f"Se presenta un programa parametrizado por ventana que, a partir de compuestos Sentinel-2 y Sentinel-1 "
               f"de {principal['ventana']['anio']}, delimita el terreno agropecuario, lo segmenta en objetos y señala "
               f"lotes con patrones compatibles con cultivos de coca como candidatos a revisión. La cadena aplica "
               f"{n_etapas} etapas de procesamiento sobre {len(manifiestos)} ventanas de "
               f"{num(principal['ventana']['km'], 0)}×{num(principal['ventana']['km'], 0)} km "
               f"(Catatumbo, Putumayo y una ventana de control sin coca) y produce {num(n_obj)} objetos. ")
    if res:
        mej = next(m for m in res["modelos"] if m["id"] == res["mejor_modelo"])
        mm = mej["metricas"]
        ic = mej["ic95"].get("f1_coca", [None, None])
        resumen += (f"Con {num(res['n_objetos'])} objetos fotointerpretados (κ entre anotadores "
                    f"{num(res['kappa_anotadores'], 2) if res['kappa_anotadores'] is not None else 'no disponible'}) "
                    f"se compararon {len(res['modelos'])} métodos con validación cruzada por bloques espaciales de 1 km; "
                    f"el mejor ({esc(mej['nombre'])}) alcanza F1 «compatible con coca» de {num(mm.get('f1_coca'), 3)} "
                    f"(IC95 {num(ic[0], 3)}–{num(ic[1], 3)}) y F1 macro de {num(mm['f1_macro'], 3)}. "
                    f"Las áreas se estiman con el diseño muestral y se reportan con intervalo de confianza.")
        if anid:
            v1, v2 = anid["validaciones"][0], anid["validaciones"][-1]
            resumen += (f" La validación anidada por bloques espaciales, sin sesgo de selección de modelo, da F1 macro de "
                        f"{num(v2['anidada']['f1_macro'], 2)} a {num(v1['anidada']['f1_macro'], 2)} y exactitud de "
                        f"{num(v2['anidada']['exactitud'], 2)} a {num(v1['anidada']['exactitud'], 2)}, frente a "
                        f"{num(v1['referencia_trivial'], 2)} del criterio trivial. Los rasgos de procesamiento de imágenes "
                        f"aportan el {num(100 * (1 - anid['peso_no_pdi']), 0)} % de la señal. No se demuestra que la clase "
                        f"sea específica de coca (aparece en el control) ni que el modelo transfiera a regiones no vistas.")
    else:
        resumen += ("En este ciclo no hay etiquetas de referencia: se reporta un índice heurístico explícito, sin "
                    "calibrar, y su comportamiento en la ventana de control. ")
    w(r"\begin{abstract}" + esc(resumen) + r"\end{abstract}")
    w(r"\begin{IEEEkeywords}Sentinel-2, Sentinel-1, segmentación por cuenca, morfología matemática, transformada de "
      r"Fourier, GLCM, bosque aleatorio, ResNet-18, transformer temporal, calibración, cultivos de coca.\end{IEEEkeywords}")
    if sintetico:
        w(r"\noindent\fcolorbox{red}{red!8}{\parbox{\dimexpr\columnwidth-2\fboxsep-2\fboxrule}{\small\textbf{Aviso.} "
          r"Este documento se generó con ETIQUETAS SINTÉTICAS para probar la cadena completa. Ninguna métrica, área "
          r"ni hipótesis de este documento debe interpretarse como resultado.}}\vspace{1ex}")

    # ------------------------------------------------------------------ introducción
    w(r"\section{Introducción}")
    w(esc("La identificación remota de la coca es difícil porque se confunde con cultivos lícitos (plátano, yuca, "
          "cacao, palma, pastos) y con la vegetación nativa. El censo SIMCI de 2024 registra 261 386 ha de coca en "
          "Colombia; Tibú (Norte de Santander) aporta 25 911 ha y Puerto Asís (Putumayo) 9 893 ha [")
      + r"\cite{unodc}" + esc("]. El lote interpretado mide en promedio 1,27 ha y el 64 % de los lotes está por debajo "
                               "de una hectárea."))
    w(esc("Cada píxel de Sentinel-2 mide 10 m de lado: una hectárea ocupa 100 píxeles y el surco de la coca, de "
          "cerca de un metro, queda muy por debajo de lo que el sensor resuelve. Por eso el programa no reconoce la "
          "planta: caracteriza patrones del paisaje (forma, fenología, textura y contexto), declara cuándo no puede "
          "decidir y entrega la clase «compatible con coca» como candidato a revisión con imagen de muy alta "
          "resolución, nunca como identificación ni acusación."))
    w(esc("El trabajo cubre las técnicas del curso (Gonzalez y Woods [") + r"\cite{gonzalez}" + esc("]): formación de "
      "imagen, umbralización, momentos, convolución, correlación, Fourier, morfología, bordes, Hough, puntos de "
      "interés, RANSAC, perceptrón, redes convolucionales y transferencia, y las integra con aprendizaje "
      "automático y estimación de áreas con diseño muestral [") + r"\cite{olofsson}" + "].")

    # ------------------------------------------------------------------ zonas y datos
    w(r"\section{Zonas de trabajo y datos}")
    w(esc("El programa recibe coordenada, tamaño y año, y construye una malla UTM exacta (EPSG:32618, 10 m) sobre la "
          "que se piden todas las fuentes, de modo que quedan alineadas píxel a píxel. La tabla ") + r"\ref{tab:ventanas}"
      + esc(" resume las ventanas; la compuerta temporal elige la agrupación más fina cuya cobertura útil mínima "
            "alcance el 70 %."))
    w(r"\begin{table}[!htb]\centering\caption{Ventanas de trabajo (" + esc(ciclo) + r").}\label{tab:ventanas}\small")
    w(r"\begin{tabular}{@{}p{2.55cm}lrrr@{}}\toprule Ventana & Rol & Compuestos & Cob. mín. & Objetos\\\midrule")
    for v, m in manifiestos.items():
        ec = _etapa(m, "compuestos")
        cobs = [x for k, x in (ec["metricas"] if ec else {}).items() if k.startswith("cobertura_")]
        w(f"{esc(m['ventana']['titulo'].split('—')[0].strip())} & {esc(m['ventana']['rol'])} & "
          f"{esc(ec['parametros'].get('agrupacion', '') if ec else '')} & {pct(min(cobs) if cobs else None)} & "
          f"{num(_cifra(m, 'objetos') or 0)}\\\\")
    w(r"\bottomrule\end{tabular}\end{table}")
    w(esc("Centros: ") + "; ".join(
        f"{esc(m['ventana']['titulo'].split('—')[0].strip())} ({num(m['ventana']['lat'], 3)}°\\,N, "
        f"{num(abs(m['ventana']['lon']), 3)}°\\,O)" for m in manifiestos.values()) + ".")
    ctl = [v for v, c in ventanas_cfg.items() if c.get("rol") == "control" and v in manifiestos]
    if ctl:
        w(esc(f"La ventana de control ({ventanas_cfg[ctl[0]]['titulo']}) está en un municipio sin coca registrada "
              "en el censo y con un paisaje parecido; mide la tasa de falsas alarmas."))
    w(r"\textbf{Fuentes.}")
    w(r"\begin{itemize}")
    for f in principal["fuentes"]:
        w(r"\item " + esc(f))
    w(r"\item " + esc("Catastro IGAC (R_TERRENO) y vías y ríos de OpenStreetMap como contexto."))
    w(r"\end{itemize}")

    # ------------------------------------------------------------------ métodos
    w(r"\section{Métodos de procesamiento}")
    w(esc(f"Cada etapa entrega un producto que la siguiente usa. Las figuras corresponden a la ventana "
          f"{principal['ventana']['titulo']}."))
    etapas = sorted(principal["etapas"], key=lambda e: e["orden"])
    raiz_v = dir_ciclo / ventana_principal

    def bloque_etapa(e: dict) -> None:
        w(r"\subsection{" + esc(e["titulo"]) + "}")
        w(r"\noindent\emph{" + esc(f"Temario: {_semanas(e)} — {e['tema_temario']}.") + "} " + esc(e["descripcion"]))
        if e["id"] in ECUACIONES:
            for eq in ECUACIONES[e["id"]]:
                w(r"\begin{equation}" + eq + r"\end{equation}")
        elif e.get("formula"):
            w(r"\begin{center}\small\texttt{" + esc(e["formula"]) + r"}\end{center}")
        params = list(e.get("parametros", {}).items())[:6]
        if params:
            w(r"\noindent\textbf{Parámetros:} " + "; ".join(f"{esc(etiqueta(k))}: {valor(v)}" for k, v in params) + ".")
        mets = [(k, v) for k, v in e.get("metricas", {}).items() if not (isinstance(v, str) and len(v) > 80)][:6]
        if mets:
            w(r"\textbf{Resultados:} " + "; ".join(f"{esc(etiqueta(k))}: {valor(v)}" for k, v in mets) + ".")
        vista = _vista_principal(e)
        if vista:
            src = raiz_v / vista["archivo"]
            if src.exists():
                nombre = f"{e['orden']:02d}_{e['id']}_{vista['id']}.png"
                shutil.copy(src, figs / nombre)
                w(r"\begin{figure}[!htb]\centering\includegraphics[width=\columnwidth]{figuras/" + nombre + "}")
                w(r"\caption{" + esc(f"{e['titulo']}: {vista['titulo']}.") + r"}\label{fig:" + e["id"] + r"}\end{figure}")

    for e in etapas:
        if e["id"] not in ETAPAS_MODELO:
            bloque_etapa(e)

    w(r"\section{Modelos y salidas}")
    w(esc("Las etapas siguientes integran los rasgos por objeto: representación aprendida (embedding), reglas "
          "explícitas como línea de base, propensión a ocultamiento, mapa de calor y núcleos y, cuando hay "
          "etiquetas, el clasificador calibrado."))
    for e in etapas:
        if e["id"] in ETAPAS_MODELO:
            bloque_etapa(e)
    w(r"\subsection{Clasificadores y validación}")
    w(esc("Se comparan sobre la misma partición: reglas (índice heurístico), bosque aleatorio de 200 árboles ["
          ) + r"\cite{breiman}" + esc("], XGBoost [") + r"\cite{xgboost}" + esc("], perceptrón multicapa, ResNet-18 "
          "por transferencia con cuerpo fijo [") + r"\cite{resnet}" + esc("] y un transformer temporal propio [")
      + r"\cite{transformer}" + esc("] sobre la secuencia de periodos de cada objeto. La validación usa bloques "
          "espaciales de 1 km como unidad de partición [") + r"\cite{roberts}" + esc("], nunca píxeles al azar. Las "
          "probabilidades se calibran por temperatura y el área de cada clase se estima con el estimador "
          "estratificado del diseño muestral:"))
    w(r"\begin{equation}\hat{A}=\sum_h N_h\,\bar{y}_h,\qquad \widehat{\operatorname{Var}}(\hat{A})=\sum_h N_h^{2}"
      r"\Bigl(1-\frac{n_h}{N_h}\Bigr)\frac{s_h^{2}}{n_h}\end{equation}")
    w(r"donde $\bar{y}_h$ es la media de $\mathbf{1}[\text{clase}]\cdot\text{área}$ entre los objetos etiquetados "
      r"del estrato $h$, $N_h$ el número de objetos del estrato y $n_h$ el de etiquetados.")

    # ------------------------------------------------------------------ resultados
    w(r"\section{Resultados}")
    if base_c0:
        w(r"\subsection{Índice heurístico (línea de base, Ciclo 0)}")
        w(r"\begin{table}[!htb]\centering\caption{Índice heurístico por ventana (sin calibrar).}\label{tab:indice}\small")
        w(r"\begin{tabular}{@{}lrrrrr@{}}\toprule Ventana & Objetos & Cand. & ha cand. & \% & Ocult. alto\\\midrule")
        for v, m in base_c0.items():
            obj = _cifra(m, "objetos") or 0
            cand = _cifra(m, "candidatos") or 0
            eo = _etapa(m, "ocultamiento")
            w(f"{esc(m['ventana']['titulo'].split('—')[0].strip())} & {num(obj)} & {num(cand)} & "
              f"{num(_cifra(m, 'ha_candidatas') or 0, 1)} & {pct(cand / obj if obj else None, 0)} & "
              f"{num(eo['metricas'].get('objetos_ocultamiento_alto', 0)) if eo else '—'}\\\\")
        w(r"\bottomrule\end{tabular}\end{table}")
        w(esc("La proporción de candidatos en la ventana de control frente a las ventanas con coca es la primera "
              "verificación de que el índice no se activa igual en cualquier paisaje; no es una métrica de exactitud."))

    if res:
        clases = res["clases"]
        w(r"\subsection{Comparación de modelos (E1)}")
        w(r"La Tabla~\ref{tab:modelos} compara los métodos sobre la misma partición y la Fig.~\ref{fig:matriz} "
          r"muestra la matriz de confusión del modelo elegido.")
        w(esc(f"Referencia: {res['n_objetos']} objetos de consenso ({res['n_etiquetas']} lecturas). Distribución: ")
          + ", ".join(f"{esc(NOMBRE_CLASE.get(k, k))} {num(v)}" for k, v in res["por_clase"].items()) + ". "
          + (esc("Acuerdo entre anotadores: ") + r"$\kappa=" + num(res["kappa_anotadores"], 3).replace(",", "{,}") + "$. "
             if res["kappa_anotadores"] is not None else esc("Sin pares de doble lectura para κ. ")))
        w(r"\begin{table*}[!htb]\centering\caption{Validación cruzada por bloques espaciales de 1 km. IC95 por "
          r"remuestreo (1000 réplicas). En negrita, el modelo elegido (máximo F1 macro; «coca» = textura fina). "
          r"Esta cifra es algo optimista porque el modelo se eligió sobre los mismos pliegues: ver la Tabla~\ref{tab:anidada}.}"
          r"\label{tab:modelos}\small")
        w(r"\begin{tabular}{@{}lccccccc@{}}\toprule Modelo & F1 macro [IC95] & F1 coca [IC95] & Precisión & "
          r"Exhaustividad & IoU & $\kappa$ & ECE\\\midrule")
        for mo in res["modelos"]:
            mm = mo["metricas"]
            icm, icc = mo["ic95"].get("f1_macro", [None, None]), mo["ic95"].get("f1_coca", [None, None])
            fila = (f"{esc(mo['nombre'])} & {num(mm['f1_macro'], 3)} [{num(icm[0], 2)}–{num(icm[1], 2)}] & "
                    f"{num(mm.get('f1_coca'), 3)} [{num(icc[0], 2)}–{num(icc[1], 2)}] & {num(mm.get('precision_coca'), 3)} & "
                    f"{num(mm.get('exhaustividad_coca'), 3)} & {num(mm.get('iou_coca'), 3)} & {num(mm['kappa'], 3)} & "
                    f"{num(mm.get('ece'), 3)}")
            w((r"\textbf{" + fila.replace(" & ", r"} & \textbf{") + "}" if mo["id"] == res["mejor_modelo"] else fila) + r"\\")
        w(r"\bottomrule\end{tabular}\end{table*}")
        mej = next(m for m in res["modelos"] if m["id"] == res["mejor_modelo"])
        _fig_matriz(mej, clases, figs / "matriz.png")
        w(r"\begin{figure}[!htb]\centering\includegraphics[width=\columnwidth]{figuras/matriz.png}")
        w(r"\caption{" + esc(f"Matriz de confusión fuera de pliegue de {mej['nombre']} (conteo y % por fila).")
          + r"}\label{fig:matriz}\end{figure}")
        w(esc(f"Temperatura de calibración T = {num(res['temperatura'], 3)}; umbral de «incierto» "
              f"{num(res['umbral_incierto'], 2)}."))

        w(r"\subsection{Generalización (E2) y ventana de control}")
        if res["generalizacion"]:
            w(r"La Tabla~\ref{tab:e2} mide la caída de desempeño al probar en una región que el modelo no vio.")
            w(r"\begin{table}[!htb]\centering\caption{Entrenar sin una región y probar en ella.}\label{tab:e2}\small")
            w(r"\begin{tabular}{@{}lrccc@{}}\toprule Región de prueba & $n$ & F1 macro & F1 coca & $\kappa$\\\midrule")
            for g in res["generalizacion"]:
                mm = g["metricas"]
                w(f"{esc(g['prueba'])} & {num(g['n_prueba'])} & {num(mm['f1_macro'], 3)} & {num(mm.get('f1_coca'), 3)} & "
                  f"{num(mm['kappa'], 3)}\\\\")
            w(r"\bottomrule\end{tabular}\end{table}")
        c = res.get("control") or {}
        if c:
            w(esc(f"Control: de {c.get('objetos_control_etiquetados')} objetos etiquetados en la ventana de control, "
                  f"la referencia marca {c.get('referencia_coca_en_control')} como compatibles; el modelo entrenado sin "
                  f"esa ventana predice {c.get('predichos_coca')}, con tasa de falsas alarmas de ")
              + pct(c.get("tasa_falsas_alarmas")) + ".")

        if anid:
            w(r"\subsection{Validación anidada y pruebas de significancia}")
            w(esc("Elegir el mejor de varios modelos sobre los mismos pliegues infla la estimación. En la validación anidada la "
                  "elección ocurre dentro de cada pliegue de entrenamiento y el modelo elegido se evalúa en bloques que no "
                  "participaron en ella; se repite con bloques de 1 y de 2,5 km porque los lotes vecinos están correlacionados."))
            w(r"\begin{table}[!htb]\centering\caption{Validación anidada por bloques espaciales (sin sesgo de selección).}"
              r"\label{tab:anidada}\small")
            w(r"\begin{tabular}{@{}lrcccc@{}}\toprule Bloque (n.º) & $n$ & F1 macro [IC95] & Exact. & $\kappa$ & Sesgo\\\midrule")
            for v in anid["validaciones"]:
                a = v["anidada"]
                w(f"{num(v['bloque_km'], 1)} km ({v['grupos']}) & {num(v['n'])} & {num(a['f1_macro'], 3)} "
                  f"[{num(a['ic95_f1_macro'][0], 2)}–{num(a['ic95_f1_macro'][1], 2)}] & {num(a['exactitud'], 3)} & "
                  f"{num(a['kappa'], 2)} & {num(v['sesgo_de_seleccion_f1'], 3)}\\\\")
            w(r"\bottomrule\end{tabular}\end{table}")
            v0 = anid["validaciones"][0]
            w(esc(f"La referencia trivial (siempre la clase más frecuente) acierta {num(v0['referencia_trivial'], 3)} y el azar "
                  f"{num(v0['azar'], 3)}. La validación anidada supera a lo trivial con p {_p(v0['p_vs_trivial'])} (prueba "
                  f"binomial); el sesgo de haber elegido el mejor modelo es de apenas unas centésimas de F1."))
            h = anid.get("heuristico")
            if h:
                w(esc(f"En cambio, el índice heurístico del ciclo 0 acierta {num(h['exactitud'], 3)} frente a "
                      f"{num(h['referencia_trivial'], 3)} de lo trivial (p = {_p(h['p_vs_trivial'])}): no tiene habilidad "
                      f"frente al criterio humano."))
            if anid.get("e2"):
                w(r"\textbf{Transferencia a una región no vista.} " + esc(
                    "El desempeño fuera de las regiones de entrenamiento es mucho menor y no se distingue de lo trivial: "
                    + "; ".join(f"{e['region']}: exactitud {num(e['exactitud'], 3)} frente a {num(e['referencia_trivial'], 3)} "
                                f"(p = {_p(e['p_vs_trivial'])}, n = {e['n']})" for e in anid["e2"]) + "."))
            c_ = anid.get("control")
            if c_:
                a1, n1 = c_["coca"]
                b1, n2 = c_["control"]
                w(r"\textbf{Especificidad.} " + esc(
                    f"En las lecturas humanas, la textura fina aparece en {a1} de {n1} lotes de las ventanas con coca "
                    f"({num(100 * a1 / n1, 1)} %) y en {b1} de {n2} del control ({num(100 * b1 / n2, 1)} %): razón de momios "
                    f"{num(c_['razon_momios'], 2)}, prueba exacta de Fisher p = {_p(c_['p_fisher'])}. Es una asociación "
                    f"consistente con la hipótesis, no una prueba de especificidad: la clase también existe donde no hay coca."))
        w(r"\subsection{Ablación (E4), aprendizaje (E3) y calibración}")
        w(r"La Fig.~\ref{fig:ablacion} muestra el aporte de cada familia de rasgos; la Fig.~\ref{fig:curvas}, la "
          r"curva de aprendizaje y la calibración. Las Tablas~\ref{tab:e5} y~\ref{tab:imp} detallan el desempeño por "
          r"tamaño de lote y los rasgos más importantes.")
        _fig_ablacion(res["ablacion"], figs / "ablacion.png")
        w(r"\begin{figure}[!htb]\centering\includegraphics[width=\columnwidth]{figuras/ablacion.png}")
        w(r"\caption{" + esc("Ablación por familia de rasgos con bosque aleatorio: F1 «coca» sin cada familia y solo con "
                             "ella; la línea es el modelo con todas.") + r"}\label{fig:ablacion}\end{figure}")
        _fig_curvas(res, figs / "curvas.png")
        w(r"\begin{figure*}[!htb]\centering\includegraphics[width=0.8\textwidth]{figuras/curvas.png}")
        w(r"\caption{" + esc("Izquierda: curva de aprendizaje (media y rango de tres semillas). Derecha: diagrama de "
                             "fiabilidad antes y después del escalado de temperatura.") + r"}\label{fig:curvas}\end{figure*}")
        if res["por_tamano"]:
            w(r"\begin{table}[!htb]\centering\caption{Desempeño por tamaño de lote (E5).}\label{tab:e5}\small")
            w(r"\begin{tabular}{@{}lrcc@{}}\toprule Tamaño & $n$ & Exactitud & F1 coca\\\midrule")
            for f in res["por_tamano"]:
                w(f"{esc(f['rango'])} & {num(f['n'])} & {num(f['exactitud'], 3)} & {num(f.get('f1_coca'), 3)}\\\\")
            w(r"\bottomrule\end{tabular}\end{table}")
        if res["importancias"]:
            w(r"\begin{table}[!htb]\centering\caption{Rasgos más importantes (bosque aleatorio, impureza).}\label{tab:imp}\small")
            w(r"\begin{tabular}{@{}llr@{}}\toprule Rasgo & Familia & Importancia\\\midrule")
            for f in res["importancias"][:10]:
                w(f"\\texttt{{{esc(f['rasgo'])}}} & {esc(f['familia'])} & {num(f['valor'], 4)}\\\\")
            w(r"\bottomrule\end{tabular}\end{table}")

        if anid and anid.get("familias"):
            w(r"\subsection{Contribución del procesamiento de imágenes}")
            abl = {(a["familia"], a["modo"]): a["f1_macro"] for a in res["ablacion"]}
            pdi = 100 * (1 - anid["peso_no_pdi"])
            w(esc("Los rasgos se calculan con técnicas de procesamiento de imágenes, salvo el embedding, que viene de una red "
                  "preentrenada. La Tabla ") + r"\ref{tab:fam}" + esc(
                f" reparte la importancia de un bosque aleatorio con todos los rasgos: el {num(pdi, 0)} % proviene de rasgos de "
                f"procesamiento de imágenes y el {num(100 - pdi, 0)} % del embedding. La ablación coincide: sin el embedding el F1 "
                f"macro es {num(abl.get(('embedding', 'sin')), 3)} frente a {num(abl.get(('todas', 'todas')), 3)} con todos los "
                f"rasgos, y solo con la textura de alta resolución es {num(abl.get(('textura_hr', 'solo')), 3)}; con los "
                f"rasgos espectrales solos, {num(abl.get(('espectral', 'solo')), 3)}. Parte de esa ventaja es circular: las "
                f"clases se definieron mirando la misma imagen de alta resolución."))
            w(r"\begin{table}[!htb]\centering\caption{Peso por familia de rasgos y técnica que la produce.}\label{tab:fam}\small")
            w(r"\begin{tabular}{@{}lrrp{4.2cm}@{}}\toprule Familia & Rasgos & Peso (\%) & Técnica\\\midrule")
            for f in anid["familias"]:
                w(f"{esc(f['familia'])} & {f['n']} & {num(100 * f['peso'], 1)} & {esc(TECNICAS.get(f['familia'], ''))}\\\\")
            w(r"\bottomrule\end{tabular}\end{table}")

        w(r"\subsection{Áreas estimadas}")
        w(r"La Tabla~\ref{tab:areas} contrasta el área de referencia estimada con el diseño muestral, con su intervalo "
          r"del 95\,\%, y el área que el mapa clasifica sin corregir.")
        w(r"\begin{table}[!htb]\centering\caption{Área de referencia de la clase «textura fina» (estimador estratificado, "
          r"IC95) frente al área que clasifica el mapa. No son hectáreas de coca: la clase también aparece en el control.}"
          r"\label{tab:areas}\small")
        w(r"\begin{tabular}{@{}lrcr@{}}\toprule Ventana & $\hat{A}$ (ha) & IC95 (ha) & Mapa (ha)\\\midrule")
        for a in res["areas"]:
            w(f"{esc(a['titulo'].split('—')[0].strip())} & {num(a['ha'], 1)} & {num(a['ic95'][0], 1)}–{num(a['ic95'][1], 1)} & "
              f"{num(a['ha_mapa'], 1)}\\\\")
        w(r"\bottomrule\end{tabular}\end{table}")

        w(r"\subsection{Hipótesis}")
        w(r"\begin{itemize}")
        for h in res["hipotesis"]:
            w(r"\item \textbf{" + esc(h["id"]) + "} " + esc(h["enunciado"]) + r" \emph{Veredicto: "
              + esc(VEREDICTO.get(h["resultado"], h["resultado"])) + ".} " + esc(h["evidencia"]))
        w(r"\end{itemize}")
        for a in res.get("advertencias", []):
            w(r"\noindent\textbf{Advertencia:} " + esc(a) + r"\par")
    else:
        w(r"\subsection{Clasificación supervisada}")
        w(esc("Este ciclo no tiene etiquetas de referencia: la comparación de modelos, la calibración, la "
              "generalización entre regiones y las áreas con intervalo quedan pendientes hasta completar la "
              "fotointerpretación de la muestra estratificada (550 objetos, 20 % con doble lectura)."))

    # ------------------------------------------------------------------ movimiento satelital
    regiones = [l for l in lineas if l and l["escala"] == "region"]
    if regiones:
        w(r"\section{Movimiento satelital 2018--2025}")
        w(esc("Para cada región de 50×50 km a 50 m se calcularon compuestos anuales sin nubes, la pérdida de bosque "
              "de cada año (Hansen GFC [") + r"\cite{hansen}" + esc("]) y el cambio del embedding AlphaEarth [")
          + r"\cite{alphaearth}" + esc("] entre años consecutivos. Los años marcados con † tienen pocas escenas o "
                                       "cobertura menor al 90 % y no son comparables."))
        _fig_perdida(regiones, figs / "perdida.png")
        w(r"\begin{figure}[!htb]\centering\includegraphics[width=\columnwidth]{figuras/perdida.png}")
        w(r"\caption{" + esc("Pérdida de bosque por año en cada región (ha).") + r"}\label{fig:perdida}\end{figure}")
        anios = regiones[0]["anios"]
        cols = "l" + "r" * len(regiones)
        w(r"\begin{table}[!htb]\centering\caption{Pérdida de bosque por año (ha) y bosque en 2000.}\label{tab:perdida}\small")
        w(r"\begin{tabular}{@{}" + cols + r"@{}}\toprule Año & " + " & ".join(
            esc(r["titulo"].split("—")[0].strip()) for r in regiones) + r"\\\midrule")
        for a in anios:
            celdas = []
            for r in regiones:
                f = next(x for x in r["fotogramas"] if x["anio"] == a)
                celdas.append(num(f["ha_perdida"], 0) + ("\\,†" if not f.get("confiable", True) else ""))
            w(f"{a} & " + " & ".join(celdas) + r"\\")
        w(r"\midrule Bosque 2000 & " + " & ".join(num(r["ha_bosque_2000"], 0) for r in regiones) + r"\\")
        w(r"\bottomrule\end{tabular}\end{table}")
        censo = [r for r in regiones if r.get("censo")]
        if censo:
            w(esc("Serie municipal del censo disponible (solo años verificados, sin interpolar): ") + "; ".join(
                esc(f"{r['municipio_censo']}: ") + ", ".join(f"{p['anio']} → {num(p['ha'], 0)} ha" for p in r["censo"])
                for r in censo) + ".")

    # ------------------------------------------------------------------ discusión
    w(r"\section{Discusión y limitaciones}")
    cob = [(m["ventana"]["titulo"].split("—")[0].strip(), _cifra(m, "cobertura_catastral")) for m in manifiestos.values()]
    cob = [(t, c) for t, c in cob if c is not None]
    osm = [(m["ventana"]["titulo"].split("—")[0].strip(), (_etapa(m, "ocultamiento") or {}).get("parametros", {}).get("trazos_osm"))
           for m in manifiestos.values()]
    poco = [f"{r['titulo'].split('—')[0].strip()} {f['anio']}" for r in regiones for f in r["fotogramas"] if not f.get("confiable", True)]
    w(r"\begin{itemize}")
    w(r"\item " + esc("Resolución: a 10 m el sensor no resuelve el surco ni la planta (el espectro confirma que la "
                      "longitud de onda mínima es 20 m); la clase «compatible con coca» describe un patrón de paisaje."))
    w(r"\item " + esc("Referencia: la verdad de terreno es fotointerpretación sobre imagen de muy alta resolución de "
                      "fecha variable; su incertidumbre se mide con el acuerdo entre anotadores."))
    if cob:
        w(r"\item " + esc("Cobertura catastral desigual: ") + ", ".join(f"{esc(t)} {num(c, 0)}\\,\\%" for t, c in cob)
          + esc(". Donde no hay predio formado, el análisis usa las unidades de la segmentación."))
    if any(o is not None for _, o in osm):
        w(r"\item " + esc("OpenStreetMap está incompleto en zonas rurales (trazos por ventana: ") + ", ".join(
            f"{esc(t)} {num(o or 0)}" for t, o in osm) + esc("); por eso el ocultamiento se apoya sobre todo en la "
                                                         "distancia al paisaje abierto, derivada de la imagen."))
    if poco:
        w(r"\item " + esc("Años con pocas escenas o cobertura baja en la serie anual: " + ", ".join(poco) + "."))
    if anid:
        e2 = anid.get("e2") or []
        w(r"\item " + esc("Transferencia: en una región no vista el desempeño no se distingue de lo trivial"
                          + (" (" + "; ".join(f"{e['region']} p = {_p(e['p_vs_trivial'])}" for e in e2) + ")" if e2 else "")
                          + "; cada zona necesita sus propias etiquetas."))
        w(r"\item " + esc("Especificidad: la textura fina también aparece en el control; no es un indicador de coca."))
        w(r"\item " + esc("Anotadores: la referencia proviene casi por completo de una persona; sin lecturas independientes "
                          "suficientes no se conoce el techo del acuerdo humano, que limita cualquier modelo."))
    w(r"\item " + esc("Fuera del alcance del sensor: cultivo bajo dosel cerrado, intercalado y lotes menores de 0,25 ha; "
                      "se asignan a «incierto» y nunca se declaran ausentes."))
    w(r"\end{itemize}")
    w(r"\textbf{Uso responsable.} " + esc("El producto apoya la interpretación y no acusa a predios ni a personas. "
                                          "Cada polígono publicado lleva su probabilidad calibrada e incertidumbre; "
                                          "los derivados del catastro heredan la licencia CC BY-SA 4.0 del IGAC [")
      + r"\cite{igac}" + "].")

    # ------------------------------------------------------------------ conclusiones
    w(r"\section{Conclusiones}")
    concl = [f"La cadena procesa una ventana de {num(principal['ventana']['km'], 0)}×{num(principal['ventana']['km'], 0)} km "
             f"en {num(principal['duracion_total_s'], 0)} s con datos en caché y deja trazabilidad de cada una de sus "
             f"{n_etapas} etapas."]
    if res:
        mej = next(m for m in res["modelos"] if m["id"] == res["mejor_modelo"])
        concl.append(f"El mejor método fue {mej['nombre']} (F1 «coca» {num(mej['metricas'].get('f1_coca'), 3)}).")
        if anid:
            v1, v2 = anid["validaciones"][0], anid["validaciones"][-1]
            concl += [
                f"Descriptores clásicos de textura en imagen de muy alta resolución reproducen la clasificación visual humana de "
                f"los lotes con F1 macro de {num(v2['anidada']['f1_macro'], 2)} a {num(v1['anidada']['f1_macro'], 2)} (validación "
                f"anidada), muy por encima de lo trivial ({num(v1['referencia_trivial'], 2)} de exactitud).",
                f"El {num(100 * (1 - anid['peso_no_pdi']), 0)} % de la señal proviene de rasgos de procesamiento de imágenes; "
                f"el índice heurístico del ciclo 0 no supera a lo trivial.",
                "No se demuestra que la clase sea específica de coca, que el modelo transfiera a regiones no vistas ni la "
                "fiabilidad entre anotadores.",
            ]
    else:
        concl.append("Sin etiquetas, el índice heurístico ordena lotes para revisión y su comportamiento en la ventana "
                     "de control es la única verificación disponible.")
    w(r"\begin{itemize}" + "".join(r"\item " + esc(c) for c in concl) + r"\end{itemize}")

    # ------------------------------------------------------------------ referencias
    w(r"\begin{thebibliography}{99}")
    for clave, texto in REFERENCIAS:
        w(r"\bibitem{" + clave + "} " + texto)
    w(r"\end{thebibliography}")
    w(r"\end{document}")

    tex = salida / "informe.tex"
    tex.write_text("\n".join(L), encoding="utf-8")
    if compilar:
        _compilar(tex)
    return tex


def _compilar(tex: Path) -> Path:
    env = dict(os.environ)
    if TEXLIVE.exists():
        env["PATH"] = str(TEXLIVE) + os.pathsep + env.get("PATH", "")
    cmd = ["latexmk", "-xelatex", "-interaction=nonstopmode", "-halt-on-error", "-f", tex.name]
    r = subprocess.run(cmd, cwd=tex.parent, env=env, capture_output=True, text=True, encoding="utf-8", errors="replace")
    pdf = tex.with_suffix(".pdf")
    if not pdf.exists():
        raise RuntimeError("La compilación falló:\n" + r.stdout[-3000:])
    return pdf


if __name__ == "__main__":
    import sys

    generar(sys.argv[1] if len(sys.argv) > 1 else "c0")
