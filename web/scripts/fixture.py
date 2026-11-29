"""Genera un fixture sintético en web/fixtures/ para desarrollar la app sin una corrida real.

Uso (desde la raíz del repo):  uv run python web/scripts/fixture.py
El manifiesto se valida contra el modelo Pydantic del contrato (coca.manifiesto).
"""

from __future__ import annotations

import json
from datetime import UTC, datetime
from pathlib import Path

import numpy as np
from PIL import Image
from pyproj import Transformer

from coca.manifiesto import Indice, Manifiesto

RAIZ = Path(__file__).resolve().parents[1] / "fixtures"
CORRIDA = RAIZ / "c0" / "fixture"

LON, LAT, KM, EPSG, RES = -72.85, 8.75, 5.0, 32618, 10.0
N = int(KM * 1000 / RES)
M = 125  # resolucion de las imagenes del fixture (se estiran a la ventana)
RAMPA_CALOR = ["#0d0887", "#7e03a8", "#cc4778", "#f89540", "#f0f921"]
RAMPA_NDVI = ["#a50026", "#f46d43", "#fee08b", "#a6d96a", "#1a9850"]


def malla():
    a_utm = Transformer.from_crs(4326, EPSG, always_xy=True)
    a_geo = Transformer.from_crs(EPSG, 4326, always_xy=True)
    cx, cy = a_utm.transform(LON, LAT)
    x0 = np.floor((cx - N * RES / 2) / RES) * RES
    y0 = np.ceil((cy + N * RES / 2) / RES) * RES
    x1, y1 = x0 + N * RES, y0 - N * RES
    esq = [list(a_geo.transform(x, y)) for x, y in [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]]
    return x0, y0, esq, a_geo


def rampa(v: np.ndarray, colores: list[str], alfa: np.ndarray | None = None) -> np.ndarray:
    rgb = np.array([[int(c[i : i + 2], 16) for i in (1, 3, 5)] for c in colores], dtype=float)
    t = np.clip(v, 0, 1) * (len(colores) - 1)
    i = np.clip(np.floor(t).astype(int), 0, len(colores) - 2)
    f = (t - i)[..., None]
    out = rgb[i] * (1 - f) + rgb[i + 1] * f
    a = np.full(v.shape, 255.0) if alfa is None else alfa * 255
    return np.dstack([out, a]).astype(np.uint8)


def guardar(img: np.ndarray, rel: str) -> str:
    ruta = CORRIDA / rel
    ruta.parent.mkdir(parents=True, exist_ok=True)
    Image.fromarray(img).save(ruta, optimize=True)
    return rel


def main():
    rng = np.random.default_rng(7)
    x0, y0, esq, a_geo = malla()
    yy, xx = np.mgrid[0:M, 0:M] / M
    campo = (np.sin(xx * 9) * np.cos(yy * 7) + rng.normal(0, 0.12, (M, M))) * 0.5 + 0.5
    ndvi = np.clip(0.25 + 0.6 * campo, -0.2, 0.95)
    rgb = np.dstack([0.25 - 0.15 * campo, 0.2 + 0.3 * campo, 0.15 + 0.05 * campo])
    rgb8 = (np.clip(rgb, 0, 1) * 255).astype(np.uint8)
    realce = (np.clip((rgb - rgb.min()) / (rgb.max() - rgb.min()), 0, 1) ** 0.8 * 255).astype(np.uint8)
    calor = np.clip(np.exp(-(((xx - 0.65) ** 2 + (yy - 0.35) ** 2) / 0.02)) + 0.6 * np.exp(-(((xx - 0.25) ** 2 + (yy - 0.7) ** 2) / 0.01)), 0, 1)

    guardar(rgb8, "etapas/compuesto/rgb.png")
    guardar(realce, "etapas/compuesto/realce.png")
    guardar(rampa((ndvi + 0.2) / 1.15, RAMPA_NDVI)[..., :3].copy(), "etapas/ndvi/ndvi.png")
    otsu = (ndvi > 0.55).astype(np.uint8) * 255
    guardar(np.dstack([otsu] * 3), "etapas/ndvi/mascara.png")
    espectro = np.log1p(np.abs(np.fft.fftshift(np.fft.fft2(ndvi - ndvi.mean()))))
    espectro = (espectro / espectro.max() * 255).astype(np.uint8)
    guardar(np.dstack([espectro] * 3), "etapas/fourier/espectro.png")

    guardar(np.dstack([rgb8, np.full((M, M), 255, np.uint8)]), "capas/rgb.png")
    guardar(rampa((ndvi + 0.2) / 1.15, RAMPA_NDVI), "capas/ndvi.png")
    guardar(rampa(calor, RAMPA_CALOR, alfa=np.clip(calor * 1.4, 0, 1)), "capas/calor.png")

    # Polígonos sintéticos (cuadrados en UTM → WGS84)
    feats = []
    for k, (cx, cy, lado, punt) in enumerate(
        [(0.65, 0.35, 120, 0.91), (0.6, 0.42, 80, 0.74), (0.25, 0.7, 100, 0.66), (0.3, 0.62, 60, 0.48), (0.8, 0.8, 150, 0.22), (0.15, 0.2, 90, 0.35)],
        start=1,
    ):
        ux, uy = x0 + cx * N * RES, y0 - cy * N * RES
        h = lado / 2
        anillo = [list(a_geo.transform(ux + dx, uy + dy)) for dx, dy in [(-h, -h), (h, -h), (h, h), (-h, h), (-h, -h)]]
        feats.append({
            "type": "Feature",
            "properties": {"id": k, "area_ha": round(lado * lado / 10000, 2), "puntaje": punt,
                           "clase": "compatible" if punt >= 0.6 else "incierto", "rectangularidad": round(0.5 + 0.4 * rng.random(), 2)},
            "geometry": {"type": "Polygon", "coordinates": [anillo]},
        })
    ruta_vec = CORRIDA / "vectores" / "lotes.geojson"
    ruta_vec.parent.mkdir(parents=True, exist_ok=True)
    ruta_vec.write_text(json.dumps({"type": "FeatureCollection", "features": feats}), encoding="utf-8")

    bbox = [min(p[0] for p in esq), min(p[1] for p in esq), max(p[0] for p in esq), max(p[1] for p in esq)]
    hist_c, hist_b = np.histogram(ndvi, bins=48, range=(-0.2, 1.0))
    creado = datetime.now(UTC).isoformat(timespec="seconds")
    m = Manifiesto.model_validate({
        "ciclo": "c0", "presupuesto": "S", "creado": creado, "duracion_total_s": 12.3,
        "ventana": {"nombre": "fixture", "titulo": "Fixture sintético — Tibú", "region": "catatumbo", "rol": "coca",
                    "lon": LON, "lat": LAT, "km": KM, "anio": 2024, "epsg": EPSG, "ancho": N, "alto": N, "resolucion_m": RES,
                    "transform": [RES, 0, x0, 0, -RES, y0], "esquinas_wgs84": esq, "bbox_wgs84": bbox},
        "etapas": [
            {"id": "compuesto", "orden": 1, "titulo": "Compuesto y realce", "grupo": "realce", "tema_temario": "Operaciones de punto y color",
             "semana": [3, 6], "descripcion": "Estiramiento por percentiles y gamma sobre el compuesto RGB. Solo para visualización.",
             "parametros": {"percentil_bajo": 2, "percentil_alto": 98, "gamma": 0.8}, "metricas": {"contraste_rms": 0.21},
             "vistas": [{"id": "rgb", "titulo": "Compuesto RGB", "archivo": "etapas/compuesto/rgb.png", "rol": "entrada"},
                        {"id": "realce", "titulo": "Realzado", "archivo": "etapas/compuesto/realce.png", "rol": "salida"}],
             "duracion_s": 1.2},
            {"id": "ndvi", "orden": 2, "titulo": "NDVI y umbral de Otsu", "grupo": "segmentacion", "tema_temario": "Umbral fijo, Otsu y adaptativo",
             "semana": [4], "descripcion": "Índice de vegetación y separación vegetación / no vegetación por Otsu.",
             "formula": "NDVI = (B8 − B4) / (B8 + B4)", "parametros": {"metodo": "otsu", "bins": 256},
             "metricas": {"umbral": 0.55, "fraccion_vegetacion": float((ndvi > 0.55).mean())},
             "vistas": [{"id": "ndvi", "titulo": "NDVI", "archivo": "etapas/ndvi/ndvi.png", "rol": "entrada"},
                        {"id": "mascara", "titulo": "Máscara Otsu", "archivo": "etapas/ndvi/mascara.png", "rol": "salida"}],
             "histogramas": [{"etiqueta": "NDVI medio anual", "bordes": [float(b) for b in hist_b], "conteos": [int(c) for c in hist_c],
                              "umbral": 0.55, "umbral_etiqueta": "Otsu"}],
             "duracion_s": 0.4},
            {"id": "fourier", "orden": 3, "titulo": "Espectro de Fourier", "grupo": "frecuencia", "tema_temario": "Transformada de Fourier 2D",
             "semana": [9, 10], "descripcion": "Magnitud logarítmica del espectro 2D del NDVI.", "formula": "F(u,v) = Σ f(x,y) e^(−j2π(ux/M + vy/N))",
             "vistas": [{"id": "espectro", "titulo": "log |F(u,v)|", "archivo": "etapas/fourier/espectro.png", "rol": "figura"}],
             "duracion_s": 0.3},
        ],
        "capas": [
            {"id": "rgb", "titulo": "Color verdadero 2024", "grupo": "base", "archivo": "capas/rgb.png", "visible": True, "opacidad": 1,
             "leyenda": {"tipo": "categorica", "titulo": "Compuesto", "entradas": [{"valor": "rgb", "color": "#4a6a3a", "etiqueta": "B4-B3-B2"}]}},
            {"id": "ndvi", "titulo": "NDVI medio", "grupo": "indices", "archivo": "capas/ndvi.png", "descripcion": "NDVI medio anual.",
             "leyenda": {"tipo": "continua", "titulo": "NDVI", "minimo": -0.2, "maximo": 0.95, "colores": RAMPA_NDVI}},
            {"id": "calor", "titulo": "Mapa de calor (heurístico)", "grupo": "patron", "archivo": "capas/calor.png",
             "descripcion": "Densidad del puntaje heurístico de patrón compatible.",
             "leyenda": {"tipo": "continua", "titulo": "Intensidad", "minimo": 0, "maximo": 1, "colores": RAMPA_CALOR}},
        ],
        "vectores": [
            {"id": "lotes", "titulo": "Lotes candidatos", "grupo": "patron", "archivo": "vectores/lotes.geojson", "campo_color": "puntaje",
             "campos": [{"id": "id", "titulo": "Objeto", "tipo": "numero", "decimales": 0},
                        {"id": "area_ha", "titulo": "Área", "tipo": "numero", "unidad": "ha", "decimales": 2},
                        {"id": "puntaje", "titulo": "Puntaje heurístico", "tipo": "numero", "decimales": 2},
                        {"id": "rectangularidad", "titulo": "Rectangularidad", "tipo": "numero", "decimales": 2},
                        {"id": "clase", "titulo": "Clase", "tipo": "texto"}],
             "leyenda": {"tipo": "continua", "titulo": "Puntaje heurístico", "minimo": 0, "maximo": 1, "colores": RAMPA_CALOR}},
        ],
        "cifras": [
            {"id": "lotes", "titulo": "Lotes candidatos", "valor": 4},
            {"id": "area", "titulo": "Área candidata", "valor": 3.21, "unidad": "ha", "nota": "Sin corregir por matriz de confusión."},
            {"id": "objetos", "titulo": "Objetos segmentados", "valor": 1243},
            {"id": "veg", "titulo": "Fracción vegetada", "valor": 0.62},
        ],
        "advertencias": [
            "Patrón compatible con coca: candidato a revisión, no identificación.",
            "Ciclo 0 sin etiquetas: no hay métricas de desempeño todavía.",
        ],
        "fuentes": ["Fixture sintético generado por web/scripts/fixture.py"],
    })
    (CORRIDA / "manifest.json").write_text(m.model_dump_json(indent=2), encoding="utf-8")
    idx = Indice.model_validate({"corridas": [{"ciclo": "c0", "ventana": "fixture", "titulo": m.ventana.titulo,
                                               "creado": creado, "ruta": "c0/fixture/manifest.json"}]})
    (RAIZ / "index.json").write_text(idx.model_dump_json(indent=2), encoding="utf-8")
    print(f"Fixture escrito en {RAIZ}")


if __name__ == "__main__":
    main()
