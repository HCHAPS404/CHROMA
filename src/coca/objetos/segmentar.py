"""Segmentación en objetos (lotes) dentro de la máscara agropecuaria.

1. Marcadores: mínimos locales del gradiente suavizado, separados al menos ``sep`` píxeles.
2. Cuenca (watershed) sobre el gradiente multibanda reforzado con los bordes de Canny.
3. Fusión por grafo de adyacencia de regiones (RAG): se unen vecinos con media parecida.
4. Los objetos menores que ``min_px`` se absorben en el vecino que los rodea.
"""

from __future__ import annotations

import numpy as np
from scipy import ndimage as ndi
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from skimage import segmentation
from skimage.feature import peak_local_max
from skimage.measure import label as etiquetar


def segmentar(gradiente: np.ndarray, bordes: np.ndarray, mascara: np.ndarray, rasgos: np.ndarray,
              sep: int = 4, umbral_fusion: float = 0.08, min_px: int = 25) -> tuple[np.ndarray, dict]:
    """
    gradiente: (H, W) magnitud multibanda; bordes: (H, W) bool (Canny cerrado);
    mascara: (H, W) bool zona a segmentar; rasgos: (H, W, C) en [0, 1] para la fusión por RAG.
    """
    g = ndi.gaussian_filter(gradiente, 1.0)
    g_ref = g.copy()
    g_ref[bordes] = g.max()  # los bordes de Canny actúan como divisorias

    picos = peak_local_max(-g, min_distance=sep, labels=mascara.astype(int), exclude_border=False)
    marcadores = np.zeros(g.shape, dtype=np.int32)
    marcadores[tuple(picos.T)] = np.arange(1, len(picos) + 1)

    cuencas = segmentation.watershed(g_ref, marcadores, mask=mascara)
    # Componentes de la máscara sin ningún marcador (islas pequeñas) se vuelven objetos propios
    islas = etiquetar(mascara & (cuencas == 0))
    if islas.max() > 0:
        cuencas[islas > 0] = islas[islas > 0] + cuencas.max()
    n_cuencas = len(np.unique(cuencas)) - 1

    fusion = fusion_rag(_reetiquetar(cuencas), rasgos, umbral_fusion)
    n_fusion = len(np.unique(fusion)) - 1

    # Absorber objetos pequeños en su vecino
    ids, tam = np.unique(fusion[fusion > 0], return_counts=True)
    pequenos = ids[tam < min_px]
    lab = fusion.copy()
    lab[np.isin(lab, pequenos)] = 0
    expandido = segmentation.expand_labels(lab, distance=6)
    lab = np.where(mascara & (lab == 0), expandido, lab)
    resto = mascara & (lab == 0)  # pequeños aislados sin vecino: se conservan como propios
    if resto.any():
        extra = etiquetar(resto)
        lab[resto] = extra[resto] + lab.max()
    lab = _reetiquetar(lab)

    info = {"marcadores": int(len(picos)), "cuencas": n_cuencas, "tras_fusion_rag": n_fusion,
            "absorbidos_pequenos": int(len(pequenos)), "objetos_finales": int(lab.max())}
    return lab, info


def fusion_rag(lab: np.ndarray, rasgos: np.ndarray, umbral: float) -> np.ndarray:
    """Grafo de adyacencia de regiones: nodo = región, arista = regiones que se tocan (4-vecindad),
    peso = distancia euclídea entre sus vectores medios. Se eliminan las aristas con peso ≥ umbral y
    cada componente conexa restante es una región fusionada. El fondo (0) no participa."""
    n = int(lab.max())
    if n == 0:
        return lab
    idx = np.arange(1, n + 1)
    medias = np.stack([ndi.mean(rasgos[..., c], labels=lab, index=idx) for c in range(rasgos.shape[-1])], axis=1)
    pares = []
    for a, b in ((lab[:, :-1], lab[:, 1:]), (lab[:-1, :], lab[1:, :])):
        sel = (a != b) & (a > 0) & (b > 0)
        pares.append(np.stack([np.minimum(a[sel], b[sel]), np.maximum(a[sel], b[sel])], axis=1))
    pares = np.unique(np.concatenate(pares), axis=0)
    peso = np.linalg.norm(medias[pares[:, 0] - 1] - medias[pares[:, 1] - 1], axis=1)
    p = pares[peso < umbral] - 1
    adj = coo_matrix((np.ones(len(p)), (p[:, 0], p[:, 1])), shape=(n, n))
    _, comp = connected_components(adj, directed=False)
    lut = np.zeros(n + 1, dtype=np.int32)
    lut[1:] = comp + 1
    return _reetiquetar(lut[lab])


def _reetiquetar(lab: np.ndarray) -> np.ndarray:
    """Etiquetas consecutivas 1..n (0 = fondo)."""
    out, _, _ = segmentation.relabel_sequential(lab)
    return out.astype(np.int32)
