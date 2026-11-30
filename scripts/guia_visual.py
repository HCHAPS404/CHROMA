"""Material de apoyo visual para el etiquetado: lámina «cómo ver el patrón» y lista de ejemplos por clase.

Las imágenes (Esri) se guardan SOLO en C:/datos/pdi-coca/ejemplos; el repositorio guarda este script y el
JSON de ejemplos (runs/c0/guia_visual.json: qué lote ilustra qué clase, sin imágenes). Los ejemplos salen
de lotes FUERA de la muestra a ciegas, para no contaminarla.
"""

from __future__ import annotations

import json
from pathlib import Path

import geopandas as gpd
import numpy as np
import pandas as pd
from matplotlib import colormaps
from PIL import Image, ImageDraw, ImageFont
from scipy.spatial import cKDTree
from skimage import color as skc
from skimage import feature

from coca.ingesta import alta_res as A
from coca.pdi import fourier

R = Path("C:/datos/pdi-coca/runs/c0")
SALIDA = Path("C:/datos/pdi-coca/ejemplos")
VENTANAS = ("catatumbo_a", "catatumbo_b", "putumayo_a", "control_a")

# Ejemplos por clase (lotes fuera de la muestra a ciegas). «orientativo»: criterio visual del equipo de desarrollo, sin confirmar.
EJEMPLOS = {
    "bloque": {"lotes": [("control_a", 44), ("control_a", 2), ("control_a", 126)], "orientativo": False,
               "pista": "Puntos iguales en filas parejas (palma) o líneas paralelas de siembra. Todo se repite igual."},
    "pasto": {"lotes": None, "orientativo": False,  # se completa desde los candidatos
              "pista": "Superficie lisa, sin grano ni copas. Pintada con brocha ancha."},
    "mixto": {"lotes": [("putumayo_a", 91), ("putumayo_a", 112), ("putumayo_a", 70), ("putumayo_a", 79)], "orientativo": False,
              "pista": "Copas redondas sueltas, cada una con su sombra oscura, de tamaños distintos y sin orden."},
    "coca": {"lotes": None, "orientativo": True,
             "pista": "Verde claro granulado, sin copas ni sombras sueltas, que contrasta con lo de al lado. "
                      "EJEMPLOS ORIENTATIVOS: parecen este patrón, pero no están confirmados."},
    "incierto": {"lotes": [("catatumbo_a", 104), ("control_a", 108)], "orientativo": False,
                 "pista": "Nube o sombra tapan el lote: no se puede decidir."},
    "no_lote": {"lotes": None, "orientativo": False,
                "pista": "Bosque cerrado: copas oscuras apretadas que cubren todo el contorno."},
}


def _datos():
    meta = pd.read_parquet("C:/datos/pdi-coca/alta_res/meta.parquet").set_index(["ventana", "objeto_id"])
    geos = {v: gpd.read_file(R / v / "vectores" / "objetos.geojson").set_index("id") for v in VENTANAS}
    return meta, geos


def metricas(img: np.ndarray, mask: np.ndarray, m_px: float) -> dict:
    g = skc.rgb2gray(img.astype("float32") / 255)
    relleno = np.where(mask, g, g[mask].mean())
    blobs = feature.blob_dog(relleno, min_sigma=1.5, max_sigma=9, sigma_ratio=1.6, threshold=0.03)
    b = np.array([x for x in blobs if mask[int(x[0]), int(x[1])]]) if len(blobs) else np.zeros((0, 3))
    ha = mask.sum() * m_px ** 2 / 1e4
    out = {"copas": b, "por_ha": len(b) / max(ha, 1e-3), "sep_m": np.nan, "cv": np.nan}
    if len(b) >= 6:
        d, _ = cKDTree(b[:, :2]).query(b[:, :2], k=2)
        vec = d[:, 1] * m_px
        out["sep_m"], out["cv"] = float(vec.mean()), float(vec.std() / vec.mean())
    return out


def lamina(ejemplos: list[tuple[str, str, int]]) -> Path:
    meta, geos = _datos()
    fu = ImageFont.truetype("C:/Windows/Fonts/segoeuib.ttf", 19)
    tx = ImageFont.truetype("C:/Windows/Fonts/segoeui.ttf", 15)
    W, H = 400, 400
    hoja = Image.new("RGB", (4 * (W + 14) + 14, 1010), (13, 17, 28))
    d = ImageDraw.Draw(hoja)
    inferno = colormaps["magma"]
    frases = [["Círculos en filas regulares;", "el espectro tiene puntos", "brillantes sueltos."],
              ["Casi sin círculos;", "espectro apagado."],
              ["Círculos de tamaños muy", "distintos y sin orden;", "espectro difuso."],
              ["Verde claro mate y granulado,", "sin copas ni sombras sueltas."]]
    for c, (titulo, v, i) in enumerate(ejemplos):
        x0 = 14 + c * (W + 14)
        m = meta.loc[(v, i)]
        img = A.cargar(v, i)
        mask = A.mascara(geos[v].geometry[i], m.x0, m.y0)
        ys, xs = np.where(mask)
        cy, cx = int(ys.mean()), int(xs.mean())
        lado = 100
        y1, x1 = max(cy - lado, 0), max(cx - lado, 0)
        rec = img[y1:y1 + 2 * lado, x1:x1 + 2 * lado]
        met = metricas(img, mask, m.m_por_px)
        d.text((x0, 8), titulo, font=fu, fill=(255, 221, 0))
        # fila 1: recorte ×2 con escala de 50 m
        im1 = Image.fromarray(rec).resize((W, H), Image.LANCZOS)
        hoja.paste(im1, (x0, 38))
        dd = ImageDraw.Draw(hoja)
        largo = int(50 / m.m_por_px * 2)
        dd.rectangle((x0 + 12, 38 + H - 22, x0 + 12 + largo, 38 + H - 17), fill=(255, 255, 255))
        dd.text((x0 + 12, 38 + H - 44), "50 m", font=tx, fill=(255, 255, 255))
        # fila 2: copas detectadas
        im2 = im1.copy()
        d2 = ImageDraw.Draw(im2)
        for by, bx, s in met["copas"]:
            by2, bx2 = by - y1, bx - x1
            if 0 <= by2 < 2 * lado and 0 <= bx2 < 2 * lado:
                r = s * np.sqrt(2) * 2
                d2.ellipse((bx2 * 2 - r, by2 * 2 - r, bx2 * 2 + r, by2 * 2 + r), outline=(0, 229, 255), width=2)
        hoja.paste(im2, (x0, 38 + H + 8))
        # fila 3: espectro de Fourier + cifras
        g = skc.rgb2gray(rec.astype("float32") / 255)
        F, logmag = fourier.espectro(g[36:164, 36:164])
        e = (logmag - logmag.min()) / (logmag.max() - logmag.min() + 1e-9)
        esp = Image.fromarray((inferno(e)[..., :3] * 255).astype("uint8")).resize((190, 190), Image.NEAREST)
        hoja.paste(esp, (x0, 38 + 2 * H + 16))
        en = [b_ for b_ in met["copas"] if y1 <= b_[0] < y1 + 2 * lado and x1 <= b_[1] < x1 + 2 * lado]
        ha_rec = (2 * lado) ** 2 * m.m_por_px ** 2 / 1e4
        lineas = [f"Copas en el recuadro: {len(en)}", f"≈ {len(en) / ha_rec:.0f} por hectárea"] + frases[c]
        for k, t in enumerate(lineas):
            d.text((x0 + 200, 38 + 2 * H + 20 + k * 22), t, font=tx, fill=(226, 232, 240))
        d.text((x0, 38 + 2 * H + 16 + 194), "Espectro de Fourier (centro = lo grande)", font=tx, fill=(148, 163, 184))
    hoja.save(SALIDA / "COMO_VER_PATRONES.png")
    return SALIDA / "COMO_VER_PATRONES.png"


def completar_ejemplos(cand1: dict, cand2: dict) -> dict:
    ej = {k: dict(v) for k, v in EJEMPLOS.items()}
    ej["pasto"]["lotes"] = [tuple(x) for x in cand1["liso"][:4]]
    ej["coca"]["lotes"] = [("catatumbo_a", 372), ("catatumbo_a", 321), ("catatumbo_a", 391)]
    ej["no_lote"]["lotes"] = [tuple(x) for x in cand1["no_lote_denso"][:3]]
    return ej


if __name__ == "__main__":
    SALIDA.mkdir(parents=True, exist_ok=True)
    c1 = json.loads((SALIDA / "_candidatos.json").read_text())
    c2 = json.loads((SALIDA / "_candidatos2.json").read_text())
    ej = completar_ejemplos(c1, c2)
    out = lamina([
        ("1 · Ordenado y uniforme", *ej["bloque"]["lotes"][0]),
        ("2 · Abierto liso", *ej["pasto"]["lotes"][0]),
        ("3 · Copas grandes mezcladas", *ej["mixto"]["lotes"][0]),
        ("4 · Textura fina (orientativo)", *ej["coca"]["lotes"][0]),
    ])
    print(out)
    print({k: v["lotes"] for k, v in ej.items()})
    (R / "guia_visual.json").write_text(json.dumps(
        {k: {"lotes": [{"ventana": a, "objeto_id": b} for a, b in v["lotes"]], "orientativo": v["orientativo"], "pista": v["pista"]}
         for k, v in ej.items()}, ensure_ascii=False, indent=1), encoding="utf-8")
