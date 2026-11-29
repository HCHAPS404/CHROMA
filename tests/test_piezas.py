"""Pruebas de las piezas donde un error sería silencioso."""

from __future__ import annotations

import numpy as np

from coca.malla import Malla
from coca.modelos import heuristico
from coca.objetos.segmentar import fusion_rag
from coca.pdi import fourier


def test_malla_alineada_y_cuadrada():
    m = Malla.desde_centro(-72.85, 8.75, 5, 32618)
    assert (m.ancho, m.alto) == (500, 500)
    assert m.x0 % 10 == 0 and m.y0 % 10 == 0  # coincide con la malla nativa de Sentinel-2 y del embedding
    esq = np.array(m.esquinas_wgs84())
    assert esq[0, 1] > esq[3, 1] and esq[1, 0] > esq[0, 0]  # norte arriba, este a la derecha


def test_fusion_rag_une_iguales_y_separa_distintos():
    lab = np.array([[1, 1, 2, 2], [1, 1, 2, 2], [3, 3, 4, 4], [3, 3, 4, 4]], dtype=np.int32)
    rasgos = np.zeros((4, 4, 2), dtype="float32")
    rasgos[2:, :, 0] = 1.0  # regiones 3 y 4 distintas de 1 y 2
    out = fusion_rag(lab, rasgos, umbral=0.1)
    assert out.max() == 2
    assert len(np.unique(out[:2])) == 1 and len(np.unique(out[2:])) == 1
    assert out[0, 0] != out[3, 3]


def test_fusion_rag_conserva_fondo():
    lab = np.array([[0, 1], [2, 0]], dtype=np.int32)
    out = fusion_rag(lab, np.zeros((2, 2, 1), "float32"), umbral=1.0)
    assert out[0, 0] == 0 and out[1, 1] == 0


def test_nyquist_periodo_20m():
    f = fourier.frecuencias(256, 10.0)
    assert np.isclose(np.abs(f).max(), 0.05)


def test_indice_en_rango_y_monotono():
    import pandas as pd

    base = {"area_ha": 1.0, "rectangularidad": 0.55, "contacto_bosque": 0.8, "frac_perdida_reciente": 0.6,
            "ndvi_media": 0.65}
    df = pd.DataFrame([base, {**base, "contacto_bosque": 0.0}, {**base, "ndvi_media": 0.1}])
    s = heuristico.indice(df)
    assert ((s >= 0) & (s <= 1)).all()
    assert s.iloc[0] > s.iloc[1]  # menos contacto con bosque → menor índice
    assert s.iloc[2] == 0  # sin vegetación → filtro anula el índice
