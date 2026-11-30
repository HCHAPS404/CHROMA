"""La validación anidada separa la elección del modelo de su evaluación."""

from __future__ import annotations

import numpy as np
import pandas as pd

from coca.modelos import anidada as AN


def _datos(n=160, semilla=0):
    rng = np.random.default_rng(semilla)
    y = rng.choice(["pasto", "coca", "mixto"], n)
    señal = {"pasto": 0.0, "coca": 2.0, "mixto": -2.0}
    df = pd.DataFrame({"x1": [rng.normal(señal[c], 1.0) for c in y], "x2": rng.normal(size=n), "clase": y,
                       "ventana": "v", "centro_fila": rng.integers(0, 500, n), "centro_col": rng.integers(0, 500, n),
                       "indice": rng.random(n)})
    return df


def test_con_bloques_cambia_el_tamano_del_bloque():
    d = _datos()
    assert AN.con_bloques(d, 100)["bloque"].nunique() > AN.con_bloques(d, 250)["bloque"].nunique()


def test_anidada_detecta_senal_real_y_reporta_lo_esperado():
    d = _datos(200)
    r = AN.validar(d, ["x1", "x2"], ["coca", "mixto", "pasto"], px_bloque=100, k_ext=4, k_int=3)
    assert r["anidada"]["exactitud"] > 0.6 and r["p_vs_trivial"] < 0.01
    assert r["n"] == 200 and sum(r["modelos_elegidos_por_pliegue"].values()) == r["pliegues_externos"]
    assert set(r["no_anidada_mejor_de_4"]["por_candidato"]) == set(AN.CANDIDATOS)
    assert r["azar"] == 1 / 3


def test_sin_senal_no_supera_a_lo_trivial():
    d = _datos(200)
    d["x1"] = np.random.default_rng(5).normal(size=len(d))       # se destruye la señal
    r = AN.validar(d, ["x1", "x2"], ["coca", "mixto", "pasto"], px_bloque=100, k_ext=4, k_int=3)
    assert r["p_vs_trivial"] > 0.05 and r["anidada"]["kappa"] < 0.2
