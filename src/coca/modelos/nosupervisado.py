"""Exploración no supervisada del embedding AlphaEarth (64-d por píxel).

- PCA a 3 componentes → composición RGB: píxeles con firma anual parecida tienen color parecido.
- K-medias sobre una muestra → mapa de agrupamientos del paisaje (sin etiquetas).
"""

from __future__ import annotations

import numpy as np
from sklearn.cluster import MiniBatchKMeans
from sklearn.decomposition import PCA
from sklearn.metrics import silhouette_score


def pca_rgb(emb: np.ndarray, semilla: int = 0, muestra: int = 60_000) -> tuple[np.ndarray, list[float]]:
    c, h, w = emb.shape
    x = emb.reshape(c, -1).T
    ok = np.isfinite(x).all(axis=1)
    rng = np.random.default_rng(semilla)
    idx = rng.choice(np.flatnonzero(ok), size=min(muestra, ok.sum()), replace=False)
    pca = PCA(n_components=3, random_state=semilla).fit(x[idx])
    z = np.full((x.shape[0], 3), np.nan, dtype="float32")
    z[ok] = pca.transform(x[ok])
    lo, hi = np.nanpercentile(z, (2, 98), axis=0)
    z = np.clip((z - lo) / (hi - lo), 0, 1)
    img = (np.nan_to_num(z).reshape(h, w, 3) * 255).astype("uint8")
    return img, [round(float(v), 4) for v in pca.explained_variance_ratio_]


def kmedias(emb: np.ndarray, k: int, semilla: int = 0, muestra: int = 60_000) -> tuple[np.ndarray, dict]:
    c, h, w = emb.shape
    x = emb.reshape(c, -1).T
    ok = np.isfinite(x).all(axis=1)
    rng = np.random.default_rng(semilla)
    idx = rng.choice(np.flatnonzero(ok), size=min(muestra, ok.sum()), replace=False)
    km = MiniBatchKMeans(n_clusters=k, random_state=semilla, n_init=5, batch_size=4096).fit(x[idx])
    etiquetas = np.full(x.shape[0], -1, dtype=np.int16)
    etiquetas[ok] = km.predict(x[ok])
    sub = idx[:8000]
    sil = float(silhouette_score(x[sub], km.predict(x[sub]), metric="cosine"))
    return etiquetas.reshape(h, w), {"k": k, "inercia": round(float(km.inertia_), 2), "silueta_coseno": round(sil, 4)}
