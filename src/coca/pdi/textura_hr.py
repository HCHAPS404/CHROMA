"""Rasgos de textura de un lote en imagen de muy alta resolución (~0,6 m/px).

Seis familias, todas medidas DENTRO del polígono (los píxeles de fuera se descartan o se rellenan con la
media del interior) y, donde tiene sentido, comparadas con un anillo de 18 m alrededor (el «vecino»):

  color        verde cromático, brillo, saturación, matiz y su diferencia con el vecindario
  variacion    desviación local, gradiente, varianza del laplaciano, densidad de bordes (Canny)
  glcm         contraste, homogeneidad, energía, correlación a 1, 3 y 6 px (promedio de 4 direcciones)
  lbp          histogramas de patrones binarios locales uniformes (8,1) y (16,2)
  fourier      energía por banda, planitud, PERIODICIDAD (picos aislados = hileras o cuadrícula),
               concentración angular
  copas        manchas brillantes (DoG) por hectárea y su tamaño, fracción de sombra, manchas oscuras
  gabor        energía a dos frecuencias y cuatro orientaciones, y su anisotropía
"""

from __future__ import annotations

import numpy as np
from scipy import ndimage as ndi
from skimage import color as skc
from skimage import feature, filters
from skimage.feature import graycomatrix, graycoprops, local_binary_pattern

from . import fourier

NIVELES = 32
ANILLO_M = 18.0

FAMILIAS = {
    "color": ["verde_cromatico", "brillo_medio", "brillo_desv", "saturacion", "matiz", "dif_brillo_vecindario",
              "dif_verde_vecindario", "dif_saturacion_vecindario"],
    "variacion": ["desv_local", "gradiente", "laplaciano_var", "densidad_bordes"],
    "glcm": [f"glcm_{p}_{d}" for d in (1, 3, 6) for p in ("contraste", "homogeneidad", "energia", "correlacion")],
    "lbp": [f"lbp8_{i}" for i in range(10)] + [f"lbp16_{i}" for i in range(18)],
    "fourier": ["fft_banda_muy_baja", "fft_banda_baja", "fft_banda_media", "fft_banda_alta", "fft_razon_alta_baja",
                "fft_planitud", "fft_periodicidad", "fft_concentracion_angular"],
    "copas": ["copas_por_ha", "copas_tamano_medio_m", "copas_tamano_desv_m", "sombra_fraccion", "manchas_oscuras_por_ha"],
    "gabor": [f"gabor_f{f}_t{t}" for f in (1, 2) for t in range(4)] + ["gabor_anisotropia_1", "gabor_anisotropia_2"],
}
COLUMNAS = [c for cs in FAMILIAS.values() for c in cs]
FAMILIA_DE = {c: f for f, cs in FAMILIAS.items() for c in cs}


def _caja(mask: np.ndarray, margen: int = 4) -> tuple[slice, slice]:
    ys, xs = np.where(mask)
    return (slice(max(ys.min() - margen, 0), ys.max() + 1 + margen),
            slice(max(xs.min() - margen, 0), xs.max() + 1 + margen))


def rasgos(img: np.ndarray, mask: np.ndarray, m_por_px: float) -> dict[str, float]:
    """img: (H, W, 3) uint8; mask: (H, W) bool del lote en el recorte."""
    out: dict[str, float] = {}
    if mask.sum() < 40:
        return {c: np.nan for c in COLUMNAS}
    f = img.astype("float32") / 255.0
    g = skc.rgb2gray(f).astype("float32")
    hsv = skc.rgb2hsv(f)
    dist = ndi.distance_transform_edt(~mask)
    anillo = (dist > 0) & (dist <= ANILLO_M / m_por_px)
    sel = mask
    ha = sel.sum() * m_por_px ** 2 / 1e4

    # --- color
    tot = f.sum(axis=2) + 1e-6
    verde = f[..., 1] / tot
    out.update(verde_cromatico=verde[sel].mean(), brillo_medio=g[sel].mean(), brillo_desv=g[sel].std(),
               saturacion=hsv[..., 1][sel].mean(), matiz=hsv[..., 0][sel].mean())
    if anillo.sum() > 20:
        out.update(dif_brillo_vecindario=g[sel].mean() - g[anillo].mean(),
                   dif_verde_vecindario=verde[sel].mean() - verde[anillo].mean(),
                   dif_saturacion_vecindario=hsv[..., 1][sel].mean() - hsv[..., 1][anillo].mean())
    else:
        out.update(dif_brillo_vecindario=0.0, dif_verde_vecindario=0.0, dif_saturacion_vecindario=0.0)

    # --- variación local y bordes
    mu = ndi.uniform_filter(g, 7)
    desv = np.sqrt(np.maximum(ndi.uniform_filter(g * g, 7) - mu * mu, 0))
    gx, gy = ndi.sobel(g, axis=1), ndi.sobel(g, axis=0)
    out.update(desv_local=desv[sel].mean(), gradiente=np.hypot(gx, gy)[sel].mean(),
               laplaciano_var=ndi.laplace(g)[sel].var(),
               densidad_bordes=feature.canny(g, sigma=1.5)[sel].mean())

    # --- recorte a la caja del lote (con el exterior rellenado por la media del interior)
    sl = _caja(mask)
    gc, mc = g[sl], mask[sl]
    relleno = np.where(mc, gc, gc[mc].mean())

    # --- GLCM (nivel 0 = fuera del lote, descartado de la matriz)
    q = np.floor(np.clip((gc - np.percentile(g[sel], 1)) / (np.percentile(g[sel], 99) - np.percentile(g[sel], 1) + 1e-6),
                         0, 0.999999) * NIVELES).astype(np.uint8) + 1
    q = np.where(mc, q, 0)
    angulos = [0, np.pi / 4, np.pi / 2, 3 * np.pi / 4]
    for d in (1, 3, 6):
        m = graycomatrix(q, distances=[d], angles=angulos, levels=NIVELES + 1, symmetric=True)[1:, 1:].astype("float64")
        if m.sum() == 0:
            vals = dict.fromkeys(("contraste", "homogeneidad", "energia", "correlacion"), np.nan)
        else:
            vals = {n: float(np.nanmean(graycoprops(m, p)[0]))
                    for n, p in (("contraste", "contrast"), ("homogeneidad", "homogeneity"),
                                 ("energia", "energy"), ("correlacion", "correlation"))}
        for n, v in vals.items():
            out[f"glcm_{n}_{d}"] = v

    # --- LBP uniforme
    g8 = (np.clip(gc, 0, 1) * 255).astype(np.uint8)
    for P, R, nombre, nb in ((8, 1, "lbp8", 10), (16, 2, "lbp16", 18)):
        lbp = local_binary_pattern(g8, P, R, "uniform")
        h = np.bincount(lbp[mc].astype(int), minlength=nb)[:nb].astype("float64")
        h = h / max(h.sum(), 1)
        for i in range(nb):
            out[f"{nombre}_{i}"] = h[i]

    # --- Fourier
    lado = min(256, min(relleno.shape))
    cy, cx = relleno.shape[0] // 2, relleno.shape[1] // 2
    ventana = relleno[max(cy - lado // 2, 0):cy + lado // 2, max(cx - lado // 2, 0):cx + lado // 2]
    if min(ventana.shape) >= 32:
        F, _ = fourier.espectro(ventana)
        P = np.abs(F) ** 2
        n1, n2 = P.shape
        fy, fx = np.meshgrid(np.fft.fftshift(np.fft.fftfreq(n1)), np.fft.fftshift(np.fft.fftfreq(n2)), indexing="ij")
        r = np.hypot(fx, fy)
        total = P[(r > 0.005) & (r <= 0.5)].sum() + 1e-12
        bandas = [(0.005, 0.02), (0.02, 0.06), (0.06, 0.15), (0.15, 0.5)]
        e = [P[(r > a) & (r <= b)].sum() / total for a, b in bandas]
        out.update(fft_banda_muy_baja=e[0], fft_banda_baja=e[1], fft_banda_media=e[2], fft_banda_alta=e[3],
                   fft_razon_alta_baja=float(np.log((e[3] + 1e-9) / (e[0] + e[1] + 1e-9))))
        anular = (r > 0.04) & (r <= 0.45)
        perfil_bins = np.linspace(0.04, 0.45, 25)
        idx = np.clip(np.digitize(r[anular], perfil_bins) - 1, 0, 23)
        medio = np.bincount(idx, weights=P[anular], minlength=24) / np.maximum(np.bincount(idx, minlength=24), 1)
        norm = P[anular] / (medio[idx] + 1e-12)
        out["fft_periodicidad"] = float(np.log(np.percentile(norm, 99.95) + 1e-9))
        out["fft_planitud"] = float(np.exp(np.mean(np.log(medio + 1e-12))) / (np.mean(medio) + 1e-12))
        _, ang = fourier.energia_angular(F, nbins=36, fmin_frac=0.08)
        out["fft_concentracion_angular"] = float(ang.max() / ang.mean())
    else:
        out.update(dict.fromkeys(FAMILIAS["fourier"], np.nan))

    # --- copas y sombras
    blobs = feature.blob_dog(relleno, min_sigma=1.5, max_sigma=9, sigma_ratio=1.6, threshold=0.03)
    dentro = [b for b in blobs if mc[int(b[0]), int(b[1])]]
    tam = np.array([b[2] * np.sqrt(2) * 2 * m_por_px for b in dentro]) if dentro else np.array([0.0])
    oscuras = feature.blob_dog(1 - relleno, min_sigma=1.5, max_sigma=9, sigma_ratio=1.6, threshold=0.03)
    osc_dentro = sum(1 for b in oscuras if mc[int(b[0]), int(b[1])])
    med = np.median(g[sel])
    out.update(copas_por_ha=len(dentro) / max(ha, 1e-3), copas_tamano_medio_m=float(tam.mean()),
               copas_tamano_desv_m=float(tam.std()), sombra_fraccion=float((g[sel] < 0.6 * med).mean()),
               manchas_oscuras_por_ha=osc_dentro / max(ha, 1e-3))

    # --- Gabor
    ancho = min(gc.shape)
    g_in = relleno if ancho >= 24 else None
    for fi, freq in ((1, 0.12), (2, 0.28)):
        en = []
        for ti, th in enumerate(np.linspace(0, np.pi, 4, endpoint=False)):
            if g_in is None:
                en.append(np.nan)
            else:
                re, im = filters.gabor(g_in, frequency=freq, theta=th, sigma_x=3, sigma_y=3)
                en.append(float(np.hypot(re, im)[mc].mean()))
            out[f"gabor_f{fi}_t{ti}"] = en[-1]
        out[f"gabor_anisotropia_{fi}"] = float(np.nanmax(en) / (np.nanmin(en) + 1e-9)) if g_in is not None else np.nan
    return {c: float(out[c]) for c in COLUMNAS}
