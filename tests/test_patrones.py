"""Pruebas de los rasgos de textura y del descubrimiento de patrones."""

from __future__ import annotations

import numpy as np

from coca.modelos import patrones as P
from coca.pdi import textura_hr as T


def _lote(textura: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    img = np.dstack([textura] * 3)
    mask = np.zeros(textura.shape, bool)
    mask[60:240, 60:240] = True
    return (np.clip(img, 0, 1) * 255).astype("uint8"), mask


def test_la_periodicidad_distingue_hileras_de_ruido():
    n = 300
    yy, xx = np.mgrid[:n, :n]
    hileras = 0.5 + 0.25 * np.sin(2 * np.pi * xx / 8) * np.sin(2 * np.pi * yy / 8)
    rng = np.random.default_rng(0)
    ruido = 0.5 + 0.1 * rng.normal(size=(n, n))
    liso = np.full((n, n), 0.5) + 0.005 * rng.normal(size=(n, n))
    ph = T.rasgos(*_lote(hileras), 0.6)["fft_periodicidad"]
    pr = T.rasgos(*_lote(ruido), 0.6)["fft_periodicidad"]
    assert ph > pr + 1.0, (ph, pr)
    # el lote liso tiene mucha menos variación local que el ruidoso
    assert T.rasgos(*_lote(liso), 0.6)["desv_local"] < T.rasgos(*_lote(ruido), 0.6)["desv_local"] / 5


def test_el_lote_mas_claro_que_su_vecino_se_detecta():
    n = 300
    base = np.full((n, n), 0.35)
    base[60:240, 60:240] = 0.60
    r = T.rasgos(*_lote(base), 0.6)
    assert r["dif_brillo_vecindario"] > 0.2


def test_rasgos_completos_y_sin_nan_en_lote_valido():
    rng = np.random.default_rng(1)
    r = T.rasgos(*_lote(0.5 + 0.1 * rng.normal(size=(300, 300))), 0.6)
    assert set(r) == set(T.COLUMNAS) and len(T.COLUMNAS) == 75
    assert not any(np.isnan(v) for v in r.values())


def test_lote_diminuto_devuelve_nan_en_vez_de_fallar():
    img = np.zeros((300, 300, 3), "uint8")
    mask = np.zeros((300, 300), bool)
    mask[5:9, 5:9] = True
    assert all(np.isnan(v) for v in T.rasgos(img, mask, 0.6).values())


def test_prototipos_son_diversos_y_tipicos():
    rng = np.random.default_rng(0)
    X = np.vstack([rng.normal(0, 0.3, (60, 2)), rng.normal(5, 0.3, (60, 2))])
    d1 = np.linalg.norm(X - X[:60].mean(axis=0), axis=1)
    idx = np.arange(60)
    p = P._prototipos(X, idx, d1, n=6)
    assert len(set(p)) == 6 and all(i in idx for i in p)
    assert p[0] == idx[np.argmin(d1[idx])]  # el primero es el más típico


def test_mapeo_por_mayoria_y_wilson():
    g = np.array([1, 1, 1, 2, 2, 2, 2, 3])
    y = np.array(["pasto", "pasto", "coca", "coca", "coca", "coca", "pasto", "bloque"])
    m = P.mapeo_por_mayoria(g, y, minimo=3)
    assert m == {1: "pasto", 2: "coca"}  # el grupo 3 tiene un solo lote: sin mapeo
    lo, hi = P.wilson(80, 100)
    assert lo < 0.8 < hi and 0.7 < lo and hi < 0.9


def test_frases_en_palabras_para_rasgos_principales():
    assert "más claro" in P.frase("dif_brillo_vecindario", True) or "más claro" in P.frase("brillo_medio", True)
    assert P.frase("fft_periodicidad", True) != P.frase("fft_periodicidad", False)
    assert P.titulo("glcm_contraste_3").startswith("Textura GLCM")
